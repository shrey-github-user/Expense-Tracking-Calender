import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  AlertCircle,
  ArrowLeftRight,
  ChevronLeft,
  ChevronRight,
  Download,
  Edit2,
  Loader2,
  Plus,
  RefreshCw,
  Search,
  Trash2,
} from 'lucide-react';
import { useAuth } from '@/components/auth/AuthContext';
import {
  useAccounts,
  useCategories,
  useFinanceMutations,
  useUserSettings,
} from '@/hooks/useFinanceData';
import { transactionService } from '@/services/transactionService';
import { exportService } from '@/services/exportService';
import type { Transaction, TransactionType } from '@/types';
import { formatCurrency } from '@/utils/currency';
import { formatDisplayDate } from '@/utils/date';
import { CategoryIcon } from '@/components/categories/CategoryIcon';
import { TransactionFormModal } from '@/components/transactions/TransactionFormModal';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent } from '@/components/ui/card';
import { Input, Select } from '@/components/ui/input';
import { cn } from '@/lib/utils';

const PAGE_SIZE = 25;

export function TransactionsPage() {
  const { user } = useAuth();
  const userId = user?.id ?? '';

  const [search, setSearch] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [accountId, setAccountId] = useState('all');
  const [categoryId, setCategoryId] = useState('all');
  const [typeFilter, setTypeFilter] = useState<TransactionType | 'all'>('all');
  const [excludeTransfers, setExcludeTransfers] = useState(false);
  const [page, setPage] = useState(1);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingTx, setEditingTx] = useState<Transaction | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const accountsQuery = useAccounts();
  const categoriesQuery = useCategories();
  const settingsQuery = useUserSettings();
  const { deleteTransaction } = useFinanceMutations();

  const accounts = accountsQuery.data ?? [];
  const categories = categoriesQuery.data ?? [];
  const currency = settingsQuery.data?.currency ?? 'INR';
  const dateFormat = settingsQuery.data?.date_format ?? 'DD/MM/YYYY';

  const accountMap = new Map(accounts.map((a) => [a.id, a]));
  const categoryMap = new Map(categories.map((c) => [c.id, c]));

  const listQuery = useQuery({
    queryKey: [
      'transactions',
      'paginated',
      userId,
      { search, startDate, endDate, accountId, categoryId, typeFilter, excludeTransfers, page },
    ],
    queryFn: () =>
      transactionService.listPaginated(userId, {
        search,
        startDate: startDate || undefined,
        endDate: endDate || undefined,
        accountId,
        categoryId,
        type: typeFilter,
        excludeTransfers,
        page,
        pageSize: PAGE_SIZE,
      }),
    enabled: Boolean(userId),
  });

  const rows = listQuery.data?.rows ?? [];
  const totalCount = listQuery.data?.totalCount ?? 0;
  const totalPages = Math.max(1, Math.ceil(totalCount / PAGE_SIZE));

  const resetFilters = () => {
    setSearch('');
    setStartDate('');
    setEndDate('');
    setAccountId('all');
    setCategoryId('all');
    setTypeFilter('all');
    setExcludeTransfers(false);
    setPage(1);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Transactions</h1>
          <p className="text-sm text-muted-foreground">
            Search, filter, edit, or export your complete transaction history.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            disabled={rows.length === 0}
            onClick={() =>
              exportService.downloadCsv(
                rows,
                accounts,
                categories,
                `LedgerCal_Transactions_Page${page}.csv`
              )
            }
          >
            <Download className="h-4 w-4" />
            Export View (CSV)
          </Button>
          <Button
            onClick={() => {
              setEditingTx(null);
              setModalOpen(true);
            }}
          >
            <Plus className="h-4 w-4" />
            Add Transaction
          </Button>
        </div>
      </div>

      {/* Filters */}
      <Card>
        <CardContent className="p-4 space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
            <div className="relative lg:col-span-2">
              <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
              <Input
                placeholder="Search description, notes, ref…"
                className="pl-9"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
              />
            </div>

            <Select
              aria-label="Account filter"
              value={accountId}
              onChange={(e) => {
                setAccountId(e.target.value);
                setPage(1);
              }}
            >
              <option value="all">All Accounts</option>
              {accounts.map((acc) => (
                <option key={acc.id} value={acc.id}>
                  {acc.name}
                </option>
              ))}
            </Select>

            <Select
              aria-label="Category filter"
              value={categoryId}
              onChange={(e) => {
                setCategoryId(e.target.value);
                setPage(1);
              }}
            >
              <option value="all">All Categories</option>
              {categories.map((cat) => (
                <option key={cat.id} value={cat.id}>
                  {cat.name} ({cat.type})
                </option>
              ))}
            </Select>

            <Select
              aria-label="Type filter"
              value={typeFilter}
              onChange={(e) => {
                setTypeFilter(e.target.value as TransactionType | 'all');
                setPage(1);
              }}
            >
              <option value="all">All Types</option>
              <option value="expense">Expense</option>
              <option value="income">Income</option>
            </Select>

            <div className="flex items-center gap-2">
              <Button variant="outline" className="w-full" onClick={resetFilters}>
                Reset
              </Button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <div className="flex items-center gap-2">
              <span className="text-xs text-muted-foreground">From:</span>
              <Input
                type="date"
                className="w-40 h-8 text-xs"
                value={startDate}
                onChange={(e) => {
                  setStartDate(e.target.value);
                  setPage(1);
                }}
              />
            </div>
            <div className="flex items-center gap-2">
              <span className="text-xs text-muted-foreground">To:</span>
              <Input
                type="date"
                className="w-40 h-8 text-xs"
                value={endDate}
                onChange={(e) => {
                  setEndDate(e.target.value);
                  setPage(1);
                }}
              />
            </div>
            <label className="inline-flex items-center gap-2 text-xs text-muted-foreground cursor-pointer ml-auto">
              <input
                type="checkbox"
                checked={excludeTransfers}
                onChange={(e) => {
                  setExcludeTransfers(e.target.checked);
                  setPage(1);
                }}
                className="rounded border-input"
              />
              Hide internal transfers
            </label>
          </div>
        </CardContent>
      </Card>

      {/* Error */}
      {listQuery.error && (
        <div className="flex items-center justify-between rounded-xl border border-destructive/30 bg-destructive/10 p-4 text-sm text-destructive">
          <div className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4" />
            <span>{(listQuery.error as Error).message}</span>
          </div>
          <Button size="sm" variant="outline" onClick={() => listQuery.refetch()}>
            <RefreshCw className="h-3.5 w-3.5" />
            Retry
          </Button>
        </div>
      )}

      {/* Table */}
      <Card className="overflow-hidden">
        {listQuery.isLoading ? (
          <div className="flex items-center justify-center py-16">
            <Loader2 className="h-6 w-6 animate-spin text-primary" />
          </div>
        ) : rows.length === 0 ? (
          <div className="text-center py-14 space-y-2 px-4">
            <p className="text-sm font-medium">No transactions match your filters</p>
            <p className="text-xs text-muted-foreground">
              Try clearing your filters or record a new transaction.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-muted/50 border-b text-xs uppercase tracking-wider text-muted-foreground">
                <tr>
                  <th className="px-4 py-3 text-left font-medium">Date</th>
                  <th className="px-4 py-3 text-left font-medium">Description</th>
                  <th className="px-4 py-3 text-left font-medium">Category</th>
                  <th className="px-4 py-3 text-left font-medium">Account</th>
                  <th className="px-4 py-3 text-left font-medium">Method</th>
                  <th className="px-4 py-3 text-right font-medium">Amount</th>
                  <th className="px-4 py-3 text-right font-medium">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {rows.map((tx) => {
                  const cat = tx.category_id ? categoryMap.get(tx.category_id) : null;
                  const acc = tx.account_id ? accountMap.get(tx.account_id) : null;
                  const confirming = confirmDeleteId === tx.id;

                  return (
                    <tr key={tx.id} className="hover:bg-accent/30 transition-colors">
                      <td className="px-4 py-3 whitespace-nowrap text-xs text-muted-foreground tabular-nums">
                        {formatDisplayDate(tx.date, dateFormat)}
                      </td>
                      <td className="px-4 py-3 max-w-[260px]">
                        <p className="font-medium truncate">{tx.description}</p>
                        {tx.notes && (
                          <p className="text-xs text-muted-foreground truncate">
                            {tx.notes}
                          </p>
                        )}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        {tx.is_transfer ? (
                          <Badge variant="outline" className="gap-1">
                            <ArrowLeftRight className="h-3 w-3" />
                            Transfer
                          </Badge>
                        ) : (
                          <div className="inline-flex items-center gap-2">
                            <span
                              className="flex h-6 w-6 items-center justify-center rounded-md text-white"
                              style={{ backgroundColor: cat?.color ?? '#64748b' }}
                            >
                              <CategoryIcon
                                name={cat?.icon ?? 'tag'}
                                className="h-3 w-3"
                              />
                            </span>
                            <span className="text-xs font-medium">
                              {cat?.name ?? 'Uncategorized'}
                            </span>
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap text-xs text-muted-foreground">
                        {acc?.name ?? 'Unassigned'}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap text-xs text-muted-foreground">
                        {tx.payment_method}
                      </td>
                      <td
                        className={cn(
                          'px-4 py-3 whitespace-nowrap text-right font-semibold tabular-nums',
                          tx.is_transfer
                            ? 'text-indigo-500'
                            : tx.type === 'income'
                              ? 'text-income'
                              : 'text-expense'
                        )}
                      >
                        {tx.type === 'income' ? '+' : '-'}{' '}
                        {formatCurrency(tx.amount, { currency })}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap text-right">
                        {confirming ? (
                          <div className="inline-flex items-center gap-1">
                            <Button
                              size="sm"
                              variant="destructive"
                              className="h-7 px-2 text-xs"
                              onClick={() => {
                                deleteTransaction.mutate(tx);
                                setConfirmDeleteId(null);
                              }}
                            >
                              Confirm
                            </Button>
                            <Button
                              size="sm"
                              variant="ghost"
                              className="h-7 px-2 text-xs"
                              onClick={() => setConfirmDeleteId(null)}
                            >
                              Cancel
                            </Button>
                          </div>
                        ) : (
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => {
                                setEditingTx(tx);
                                setModalOpen(true);
                              }}
                              className="rounded-md p-1.5 text-muted-foreground hover:bg-accent hover:text-foreground"
                              aria-label="Edit transaction"
                            >
                              <Edit2 className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(tx.id)}
                              className="rounded-md p-1.5 text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                              aria-label="Delete transaction"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {/* Pagination Footer */}
        {totalCount > 0 && (
          <div className="flex items-center justify-between border-t px-4 py-3 text-xs text-muted-foreground">
            <span>
              Showing {(page - 1) * PAGE_SIZE + 1}–
              {Math.min(page * PAGE_SIZE, totalCount)} of {totalCount} transactions
            </span>
            <div className="flex items-center gap-1.5">
              <Button
                size="sm"
                variant="outline"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
              >
                <ChevronLeft className="h-3.5 w-3.5" />
                Prev
              </Button>
              <span className="px-2 font-medium text-foreground">
                {page} / {totalPages}
              </span>
              <Button
                size="sm"
                variant="outline"
                disabled={page >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              >
                Next
                <ChevronRight className="h-3.5 w-3.5" />
              </Button>
            </div>
          </div>
        )}
      </Card>

      <TransactionFormModal
        open={modalOpen}
        onOpenChange={setModalOpen}
        accounts={accounts}
        categories={categories}
        editingTransaction={editingTx}
      />
    </div>
  );
}
