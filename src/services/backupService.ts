import { supabase } from '@/lib/supabase';
import type {
  Account,
  BackupPayload,
  Category,
  ImportBatch,
  Transaction,
  UserSettings,
} from '@/types';
import { exportService } from './exportService';

export const backupService = {
  async createBackupPayload(
    userId: string,
    userEmail: string | null
  ): Promise<BackupPayload> {
    const [accountsRes, categoriesRes, txRes, settingsRes, batchesRes] =
      await Promise.all([
        supabase.from('accounts').select('*').eq('user_id', userId),
        supabase.from('categories').select('*').eq('user_id', userId),
        supabase
          .from('transactions')
          .select('*')
          .eq('user_id', userId)
          .order('date', { ascending: true }),
        supabase.from('user_settings').select('*').eq('user_id', userId).maybeSingle(),
        supabase.from('import_batches').select('*').eq('user_id', userId),
      ]);

    if (accountsRes.error) throw new Error(accountsRes.error.message);
    if (categoriesRes.error) throw new Error(categoriesRes.error.message);
    if (txRes.error) throw new Error(txRes.error.message);
    if (settingsRes.error) throw new Error(settingsRes.error.message);
    if (batchesRes.error) throw new Error(batchesRes.error.message);

    return {
      version: '1.0',
      exportedAt: new Date().toISOString(),
      userEmail,
      accounts: (accountsRes.data ?? []) as Account[],
      categories: (categoriesRes.data ?? []) as Category[],
      transactions: (txRes.data ?? []) as Transaction[],
      user_settings: (settingsRes.data as UserSettings | null) ?? null,
      import_batches: (batchesRes.data ?? []) as ImportBatch[],
    };
  },

  async downloadJsonBackup(userId: string, userEmail: string | null): Promise<void> {
    const payload = await this.createBackupPayload(userId, userEmail);
    const dateStamp = new Date().toISOString().slice(0, 10);
    exportService.downloadJson(payload, `LedgerCal_Backup_${dateStamp}.json`);
  },

  validateBackupFile(raw: unknown): BackupPayload {
    if (!raw || typeof raw !== 'object') {
      throw new Error('Invalid backup JSON structure.');
    }
    const obj = raw as Partial<BackupPayload>;
    if (
      !Array.isArray(obj.accounts) ||
      !Array.isArray(obj.categories) ||
      !Array.isArray(obj.transactions)
    ) {
      throw new Error(
        'Backup file must include accounts, categories, and transactions arrays.'
      );
    }

    for (const acc of obj.accounts) {
      if (!acc.id || !acc.name || !acc.account_type) {
        throw new Error('Backup contains an invalid account record.');
      }
    }
    for (const cat of obj.categories) {
      if (!cat.id || !cat.name || (cat.type !== 'income' && cat.type !== 'expense')) {
        throw new Error('Backup contains an invalid category record.');
      }
    }
    for (const tx of obj.transactions) {
      if (!tx.date || !tx.description || typeof tx.amount !== 'number') {
        throw new Error('Backup contains an invalid transaction record.');
      }
    }

    return {
      version: obj.version ?? '1.0',
      exportedAt: obj.exportedAt ?? new Date().toISOString(),
      userEmail: obj.userEmail ?? null,
      accounts: obj.accounts,
      categories: obj.categories,
      transactions: obj.transactions,
      user_settings: obj.user_settings ?? null,
      import_batches: Array.isArray(obj.import_batches) ? obj.import_batches : [],
    };
  },

  /**
   * Clears all user financial records (transactions, import_batches, categories, accounts)
   * while preserving the auth user and profile.
   */
  async resetUserData(userId: string): Promise<void> {
    const delTx = await supabase.from('transactions').delete().eq('user_id', userId);
    if (delTx.error) throw new Error(delTx.error.message);

    const delBatches = await supabase
      .from('import_batches')
      .delete()
      .eq('user_id', userId);
    if (delBatches.error) throw new Error(delBatches.error.message);

    const delSettings = await supabase
      .from('user_settings')
      .delete()
      .eq('user_id', userId);
    if (delSettings.error) throw new Error(delSettings.error.message);

    const delCats = await supabase.from('categories').delete().eq('user_id', userId);
    if (delCats.error) throw new Error(delCats.error.message);

    const delAccs = await supabase.from('accounts').delete().eq('user_id', userId);
    if (delAccs.error) throw new Error(delAccs.error.message);
  },

  /**
   * Restores a validated backup, remapping user_id to the current authenticated user
   * and preserving relational integrity across accounts, categories, import batches, and transactions.
   */
  async restoreBackup(userId: string, backup: BackupPayload): Promise<void> {
    await this.resetUserData(userId);

    const accountIdMap = new Map<string, string>();
    if (backup.accounts.length > 0) {
      for (const acc of backup.accounts) {
        const newId = crypto.randomUUID();
        accountIdMap.set(acc.id, newId);
      }
      const { error } = await supabase.from('accounts').insert(
        backup.accounts.map((acc) => ({
          id: accountIdMap.get(acc.id),
          user_id: userId,
          name: acc.name,
          account_type: acc.account_type,
          opening_balance: Number(acc.opening_balance) || 0,
          opening_balance_date: acc.opening_balance_date,
          currency: acc.currency || 'INR',
          is_archived: Boolean(acc.is_archived),
        }))
      );
      if (error) throw new Error(error.message);
    }

    const categoryIdMap = new Map<string, string>();
    if (backup.categories.length > 0) {
      for (const cat of backup.categories) {
        const newId = crypto.randomUUID();
        categoryIdMap.set(cat.id, newId);
      }
      const { error } = await supabase.from('categories').insert(
        backup.categories.map((cat) => ({
          id: categoryIdMap.get(cat.id),
          user_id: userId,
          name: cat.name,
          type: cat.type,
          icon: cat.icon || 'tag',
          color: cat.color || '#64748b',
          is_default: Boolean(cat.is_default),
        }))
      );
      if (error) throw new Error(error.message);
    }

    const batchIdMap = new Map<string, string>();
    if (backup.import_batches.length > 0) {
      for (const b of backup.import_batches) {
        batchIdMap.set(b.id, crypto.randomUUID());
      }
      const { error } = await supabase.from('import_batches').insert(
        backup.import_batches.map((b) => ({
          id: batchIdMap.get(b.id),
          user_id: userId,
          file_name: b.file_name,
          file_type: b.file_type || 'csv',
          account_id: b.account_id ? accountIdMap.get(b.account_id) ?? null : null,
          import_date: b.import_date,
          transaction_count: b.transaction_count,
          status: b.status || 'completed',
          metadata: b.metadata || {},
        }))
      );
      if (error) throw new Error(error.message);
    }

    if (backup.transactions.length > 0) {
      const transferGroupMap = new Map<string, string>();
      const CHUNK = 500;
      for (let i = 0; i < backup.transactions.length; i += CHUNK) {
        const slice = backup.transactions.slice(i, i + CHUNK);
        const { error } = await supabase.from('transactions').insert(
          slice.map((tx) => {
            let mappedGroup: string | null = null;
            if (tx.transfer_group_id) {
              if (!transferGroupMap.has(tx.transfer_group_id)) {
                transferGroupMap.set(tx.transfer_group_id, crypto.randomUUID());
              }
              mappedGroup = transferGroupMap.get(tx.transfer_group_id) ?? null;
            }
            return {
              user_id: userId,
              account_id: tx.account_id ? accountIdMap.get(tx.account_id) ?? null : null,
              counterparty_account_id: tx.counterparty_account_id
                ? accountIdMap.get(tx.counterparty_account_id) ?? null
                : null,
              date: tx.date,
              description: tx.description,
              amount: Math.abs(Number(tx.amount)),
              type: tx.type,
              category_id: tx.category_id
                ? categoryIdMap.get(tx.category_id) ?? null
                : null,
              payment_method: tx.payment_method || 'UPI',
              notes: tx.notes ?? '',
              reference_id: tx.reference_id ?? null,
              import_batch_id: tx.import_batch_id
                ? batchIdMap.get(tx.import_batch_id) ?? null
                : null,
              is_transfer: Boolean(tx.is_transfer),
              transfer_group_id: mappedGroup,
            };
          })
        );
        if (error) throw new Error(error.message);
      }
    }

    if (backup.user_settings) {
      const s = backup.user_settings;
      await supabase.from('user_settings').upsert(
        {
          user_id: userId,
          currency: s.currency || 'INR',
          date_format: s.date_format || 'DD/MM/YYYY',
          theme: s.theme || 'light',
          default_account_id: s.default_account_id
            ? accountIdMap.get(s.default_account_id) ?? null
            : null,
          category_rules: {},
        },
        { onConflict: 'user_id' }
      );
    }
  },
};
