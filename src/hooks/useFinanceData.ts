import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '@/components/auth/AuthContext';
import { accountService, type CreateAccountInput, type UpdateAccountInput } from '@/services/accountService';
import { categoryService, type CreateCategoryInput, type UpdateCategoryInput } from '@/services/categoryService';
import { transactionService, type CreateTransactionInput, type CreateTransferInput } from '@/services/transactionService';
import { balanceService } from '@/services/balanceService';
import { settingsService } from '@/services/settingsService';
import { importService } from '@/services/importService';
import type { Transaction, UserSettings } from '@/types';

export const queryKeys = {
  accounts: (userId: string) => ['accounts', userId] as const,
  categories: (userId: string) => ['categories', userId] as const,
  transactionsAll: (userId: string) => ['transactions', 'all', userId] as const,
  settings: (userId: string) => ['settings', userId] as const,
  importBatches: (userId: string) => ['importBatches', userId] as const,
};

export function useAccounts() {
  const { user } = useAuth();
  const userId = user?.id ?? '';

  return useQuery({
    queryKey: queryKeys.accounts(userId),
    queryFn: () => accountService.list(userId),
    enabled: Boolean(userId),
  });
}

export function useCategories() {
  const { user } = useAuth();
  const userId = user?.id ?? '';

  return useQuery({
    queryKey: queryKeys.categories(userId),
    queryFn: () => categoryService.list(userId),
    enabled: Boolean(userId),
  });
}

export function useAllTransactions() {
  const { user } = useAuth();
  const userId = user?.id ?? '';

  return useQuery({
    queryKey: queryKeys.transactionsAll(userId),
    queryFn: () => balanceService.fetchAllTransactionsForBalances(userId),
    enabled: Boolean(userId),
  });
}

export function useUserSettings() {
  const { user } = useAuth();
  const userId = user?.id ?? '';

  return useQuery({
    queryKey: queryKeys.settings(userId),
    queryFn: () => settingsService.get(userId),
    enabled: Boolean(userId),
  });
}

export function useImportBatches() {
  const { user } = useAuth();
  const userId = user?.id ?? '';

  return useQuery({
    queryKey: queryKeys.importBatches(userId),
    queryFn: () => importService.listBatches(userId),
    enabled: Boolean(userId),
  });
}

export function useFinanceMutations() {
  const { user } = useAuth();
  const userId = user?.id ?? '';
  const qc = useQueryClient();

  const invalidateTransactions = () => {
    qc.invalidateQueries({ queryKey: ['transactions'] });
  };

  const createTransaction = useMutation({
    mutationFn: (input: CreateTransactionInput) =>
      transactionService.create(userId, input),
    onSuccess: invalidateTransactions,
  });

  const createTransfer = useMutation({
    mutationFn: (input: CreateTransferInput) =>
      transactionService.createTransfer(userId, input),
    onSuccess: invalidateTransactions,
  });

  const updateTransaction = useMutation({
    mutationFn: ({
      id,
      patch,
    }: {
      id: string;
      patch: Partial<CreateTransactionInput>;
    }) => transactionService.update(userId, id, patch),
    onSuccess: invalidateTransactions,
  });

  const deleteTransaction = useMutation({
    mutationFn: (tx: Transaction) => transactionService.remove(userId, tx),
    onMutate: async (tx) => {
      await qc.cancelQueries({ queryKey: queryKeys.transactionsAll(userId) });
      const prev = qc.getQueryData<Transaction[]>(queryKeys.transactionsAll(userId));
      if (prev) {
        qc.setQueryData<Transaction[]>(
          queryKeys.transactionsAll(userId),
          prev.filter((item) =>
            tx.is_transfer && tx.transfer_group_id
              ? item.transfer_group_id !== tx.transfer_group_id
              : item.id !== tx.id
          )
        );
      }
      return { prev };
    },
    onError: (_err, _tx, ctx) => {
      if (ctx?.prev) {
        qc.setQueryData(queryKeys.transactionsAll(userId), ctx.prev);
      }
    },
    onSettled: invalidateTransactions,
  });

  const createAccount = useMutation({
    mutationFn: (input: CreateAccountInput) => accountService.create(userId, input),
    onSuccess: () => qc.invalidateQueries({ queryKey: queryKeys.accounts(userId) }),
  });

  const updateAccount = useMutation({
    mutationFn: ({ id, patch }: { id: string; patch: UpdateAccountInput }) =>
      accountService.update(userId, id, patch),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: queryKeys.accounts(userId) });
      invalidateTransactions();
    },
  });

  const deleteAccount = useMutation({
    mutationFn: (accountId: string) => accountService.remove(userId, accountId),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: queryKeys.accounts(userId) });
      invalidateTransactions();
    },
  });

  const createCategory = useMutation({
    mutationFn: (input: CreateCategoryInput) => categoryService.create(userId, input),
    onSuccess: () => qc.invalidateQueries({ queryKey: queryKeys.categories(userId) }),
  });

  const updateCategory = useMutation({
    mutationFn: ({ id, patch }: { id: string; patch: UpdateCategoryInput }) =>
      categoryService.update(userId, id, patch),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: queryKeys.categories(userId) });
      invalidateTransactions();
    },
  });

  const deleteCategory = useMutation({
    mutationFn: ({
      categoryId,
      reassignToCategoryId,
    }: {
      categoryId: string;
      reassignToCategoryId?: string | null;
    }) => categoryService.removeWithReassign(userId, categoryId, reassignToCategoryId),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: queryKeys.categories(userId) });
      invalidateTransactions();
    },
  });

  const updateSettings = useMutation({
    mutationFn: (
      patch: Partial<
        Pick<
          UserSettings,
          'currency' | 'date_format' | 'theme' | 'default_account_id' | 'category_rules'
        >
      >
    ) => settingsService.update(userId, patch),
    onSuccess: () => qc.invalidateQueries({ queryKey: queryKeys.settings(userId) }),
  });

  return {
    createTransaction,
    createTransfer,
    updateTransaction,
    deleteTransaction,
    createAccount,
    updateAccount,
    deleteAccount,
    createCategory,
    updateCategory,
    deleteCategory,
    updateSettings,
  };
}
