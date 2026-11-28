import { supabase } from '@/lib/supabase';
import type { Transaction, TransactionType } from '@/types';

export interface CreateTransactionInput {
  account_id: string | null;
  date: string;
  description: string;
  amount: number;
  type: TransactionType;
  category_id: string | null;
  payment_method: string;
  notes?: string;
  reference_id?: string | null;
  import_batch_id?: string | null;
}

export interface CreateTransferInput {
  from_account_id: string;
  to_account_id: string;
  date: string;
  amount: number;
  description: string;
  payment_method: string;
  notes?: string;
}

export interface TransactionQueryFilters {
  startDate?: string;
  endDate?: string;
  accountId?: string | 'all';
  categoryId?: string | 'all';
  type?: TransactionType | 'all';
  search?: string;
  excludeTransfers?: boolean;
  page?: number;
  pageSize?: number;
}

export const transactionService = {
  /**
   * Fetches transactions up to an optional endDate for accurate historical balance calculation.
   * Uses explicit column selection and date ordering.
   */
  async listAllUpToDate(
    userId: string,
    endDate?: string
  ): Promise<Transaction[]> {
    const PAGE = 1000;
    let from = 0;
    const results: Transaction[] = [];

    while (true) {
      let query = supabase
        .from('transactions')
        .select('*')
        .eq('user_id', userId)
        .order('date', { ascending: false })
        .order('created_at', { ascending: false })
        .range(from, from + PAGE - 1);

      if (endDate) {
        query = query.lte('date', endDate);
      }

      const { data, error } = await query;
      if (error) throw new Error(error.message);
      const batch = (data ?? []) as Transaction[];
      results.push(...batch);
      if (batch.length < PAGE) break;
      from += PAGE;
    }

    return results;
  },

  /**
   * Paginated query for the Transactions Ledger screen.
   */
  async listPaginated(
    userId: string,
    filters: TransactionQueryFilters
  ): Promise<{ rows: Transaction[]; totalCount: number }> {
    const page = filters.page ?? 1;
    const pageSize = filters.pageSize ?? 25;
    const from = (page - 1) * pageSize;
    const to = from + pageSize - 1;

    let query = supabase
      .from('transactions')
      .select('*', { count: 'exact' })
      .eq('user_id', userId)
      .order('date', { ascending: false })
      .order('created_at', { ascending: false })
      .range(from, to);

    if (filters.startDate) query = query.gte('date', filters.startDate);
    if (filters.endDate) query = query.lte('date', filters.endDate);
    if (filters.accountId && filters.accountId !== 'all') {
      query = query.eq('account_id', filters.accountId);
    }
    if (filters.categoryId && filters.categoryId !== 'all') {
      query = query.eq('category_id', filters.categoryId);
    }
    if (filters.type && filters.type !== 'all') {
      query = query.eq('type', filters.type);
    }
    if (filters.excludeTransfers) {
      query = query.eq('is_transfer', false);
    }
    if (filters.search && filters.search.trim()) {
      const term = filters.search.trim();
      query = query.or(
        `description.ilike.%${term}%,notes.ilike.%${term}%,reference_id.ilike.%${term}%`
      );
    }

    const { data, count, error } = await query;
    if (error) throw new Error(error.message);
    return {
      rows: (data ?? []) as Transaction[],
      totalCount: count ?? 0,
    };
  },

  async listByDateRange(
    userId: string,
    startDate: string,
    endDate: string,
    accountId?: string | 'all'
  ): Promise<Transaction[]> {
    let query = supabase
      .from('transactions')
      .select('*')
      .eq('user_id', userId)
      .gte('date', startDate)
      .lte('date', endDate)
      .order('date', { ascending: true })
      .order('created_at', { ascending: true });

    if (accountId && accountId !== 'all') {
      query = query.eq('account_id', accountId);
    }

    const { data, error } = await query;
    if (error) throw new Error(error.message);
    return (data ?? []) as Transaction[];
  },

  async create(
    userId: string,
    input: CreateTransactionInput
  ): Promise<Transaction> {
    const { data, error } = await supabase
      .from('transactions')
      .insert({
        user_id: userId,
        account_id: input.account_id || null,
        date: input.date,
        description: input.description.trim(),
        amount: Math.abs(Number(input.amount)),
        type: input.type,
        category_id: input.category_id || null,
        payment_method: input.payment_method || 'UPI',
        notes: input.notes?.trim() ?? '',
        reference_id: input.reference_id?.trim() || null,
        import_batch_id: input.import_batch_id || null,
        is_transfer: false,
      })
      .select()
      .single();

    if (error) throw new Error(error.message);
    return data as Transaction;
  },

  /**
   * Creates a linked pair of transfer transactions (debit on source account, credit on destination account).
   * Both share `transfer_group_id` and `is_transfer = true`, ensuring:
   * - Individual account balances and credit card liabilities update accurately.
   * - Combined net balance stays neutral.
   * - Income and expense totals exclude internal transfers.
   */
  async createTransfer(
    userId: string,
    input: CreateTransferInput
  ): Promise<Transaction[]> {
    if (input.from_account_id === input.to_account_id) {
      throw new Error('Source and destination accounts must be different.');
    }

    const groupId = crypto.randomUUID();
    const amount = Math.abs(Number(input.amount));

    const rows = [
      {
        user_id: userId,
        account_id: input.from_account_id,
        counterparty_account_id: input.to_account_id,
        date: input.date,
        description: input.description.trim() || 'Account Transfer',
        amount,
        type: 'expense' as const,
        category_id: null,
        payment_method: input.payment_method || 'Bank Transfer',
        notes: input.notes?.trim() ?? '',
        is_transfer: true,
        transfer_group_id: groupId,
      },
      {
        user_id: userId,
        account_id: input.to_account_id,
        counterparty_account_id: input.from_account_id,
        date: input.date,
        description: input.description.trim() || 'Account Transfer',
        amount,
        type: 'income' as const,
        category_id: null,
        payment_method: input.payment_method || 'Bank Transfer',
        notes: input.notes?.trim() ?? '',
        is_transfer: true,
        transfer_group_id: groupId,
      },
    ];

    const { data, error } = await supabase
      .from('transactions')
      .insert(rows)
      .select();

    if (error) throw new Error(error.message);
    return (data ?? []) as Transaction[];
  },

  async bulkInsert(
    userId: string,
    items: CreateTransactionInput[]
  ): Promise<Transaction[]> {
    if (items.length === 0) return [];
    const payload = items.map((item) => ({
      user_id: userId,
      account_id: item.account_id || null,
      date: item.date,
      description: item.description.trim(),
      amount: Math.abs(Number(item.amount)),
      type: item.type,
      category_id: item.category_id || null,
      payment_method: item.payment_method || 'Bank Transfer',
      notes: item.notes?.trim() ?? '',
      reference_id: item.reference_id?.trim() || null,
      import_batch_id: item.import_batch_id || null,
      is_transfer: false,
    }));

    const { data, error } = await supabase
      .from('transactions')
      .insert(payload)
      .select();

    if (error) throw new Error(error.message);
    return (data ?? []) as Transaction[];
  },

  async update(
    userId: string,
    transactionId: string,
    input: Partial<CreateTransactionInput>
  ): Promise<Transaction> {
    const payload: Record<string, unknown> = {};
    if (input.account_id !== undefined) payload.account_id = input.account_id;
    if (input.date !== undefined) payload.date = input.date;
    if (input.description !== undefined) payload.description = input.description.trim();
    if (input.amount !== undefined) payload.amount = Math.abs(Number(input.amount));
    if (input.type !== undefined) payload.type = input.type;
    if (input.category_id !== undefined) payload.category_id = input.category_id;
    if (input.payment_method !== undefined) payload.payment_method = input.payment_method;
    if (input.notes !== undefined) payload.notes = input.notes.trim();
    if (input.reference_id !== undefined) payload.reference_id = input.reference_id;

    const { data, error } = await supabase
      .from('transactions')
      .update(payload)
      .eq('id', transactionId)
      .eq('user_id', userId)
      .select()
      .single();

    if (error) throw new Error(error.message);

    // If this transaction is part of a transfer pair, synchronize shared fields (date, amount, description, notes)
    const updated = data as Transaction;
    if (updated.is_transfer && updated.transfer_group_id) {
      const syncPayload: Record<string, unknown> = {};
      if (input.date !== undefined) syncPayload.date = input.date;
      if (input.amount !== undefined) syncPayload.amount = Math.abs(Number(input.amount));
      if (input.description !== undefined) syncPayload.description = input.description.trim();
      if (input.notes !== undefined) syncPayload.notes = input.notes.trim();
      if (Object.keys(syncPayload).length > 0) {
        await supabase
          .from('transactions')
          .update(syncPayload)
          .eq('user_id', userId)
          .eq('transfer_group_id', updated.transfer_group_id)
          .neq('id', updated.id);
      }
    }

    return updated;
  },

  async remove(userId: string, transaction: Transaction): Promise<void> {
    if (transaction.is_transfer && transaction.transfer_group_id) {
      const { error } = await supabase
        .from('transactions')
        .delete()
        .eq('user_id', userId)
        .eq('transfer_group_id', transaction.transfer_group_id);
      if (error) throw new Error(error.message);
      return;
    }

    const { error } = await supabase
      .from('transactions')
      .delete()
      .eq('id', transaction.id)
      .eq('user_id', userId);

    if (error) throw new Error(error.message);
  },
};
