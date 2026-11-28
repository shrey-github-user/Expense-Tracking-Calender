import { supabase } from '@/lib/supabase';
import type { Account, AccountType } from '@/types';

export interface CreateAccountInput {
  name: string;
  account_type: AccountType;
  opening_balance: number;
  opening_balance_date: string;
  currency?: string;
}

export interface UpdateAccountInput extends Partial<CreateAccountInput> {
  is_archived?: boolean;
}

export const accountService = {
  async list(userId: string): Promise<Account[]> {
    const { data, error } = await supabase
      .from('accounts')
      .select('*')
      .eq('user_id', userId)
      .order('created_at', { ascending: true });

    if (error) throw new Error(error.message);
    return (data ?? []) as Account[];
  },

  async create(userId: string, input: CreateAccountInput): Promise<Account> {
    const { data, error } = await supabase
      .from('accounts')
      .insert({
        user_id: userId,
        name: input.name.trim(),
        account_type: input.account_type,
        opening_balance: Number(input.opening_balance) || 0,
        opening_balance_date: input.opening_balance_date,
        currency: input.currency ?? 'INR',
      })
      .select()
      .single();

    if (error) throw new Error(error.message);
    return data as Account;
  },

  async update(
    userId: string,
    accountId: string,
    input: UpdateAccountInput
  ): Promise<Account> {
    const payload: Record<string, unknown> = {};
    if (input.name !== undefined) payload.name = input.name.trim();
    if (input.account_type !== undefined) payload.account_type = input.account_type;
    if (input.opening_balance !== undefined) {
      payload.opening_balance = Number(input.opening_balance) || 0;
    }
    if (input.opening_balance_date !== undefined) {
      payload.opening_balance_date = input.opening_balance_date;
    }
    if (input.currency !== undefined) payload.currency = input.currency;
    if (input.is_archived !== undefined) payload.is_archived = input.is_archived;

    const { data, error } = await supabase
      .from('accounts')
      .update(payload)
      .eq('id', accountId)
      .eq('user_id', userId)
      .select()
      .single();

    if (error) throw new Error(error.message);
    return data as Account;
  },

  async remove(userId: string, accountId: string): Promise<void> {
    const { error } = await supabase
      .from('accounts')
      .delete()
      .eq('id', accountId)
      .eq('user_id', userId);

    if (error) throw new Error(error.message);
  },
};
