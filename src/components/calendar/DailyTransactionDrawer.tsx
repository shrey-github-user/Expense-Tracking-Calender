import { useState } from 'react';
import {
  ArrowLeftRight,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Edit2,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import type { Account, Category, DailySummary, Transaction } from '@/types';
import { useFinanceMutations } from '@/hooks/useFinanceData';
import { formatCurrency, formatCurrencyFromPaise } from '@/utils/currency';
import { formatLongDate } from '@/utils/date';
import { groupTransactionsByCategory } from '@/utils/calculations';
import { CategoryIcon } from '@/components/categories/CategoryIcon';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';

interface DailyTransactionDrawerProps {
  selectedDate: string | null;
  summary: DailySummary | undefined;
  categories: Category[];
  accounts: Account[];
  currency?: string;
  onClose: () => void;
  onChangeDate: (nextIso: string) => void;
  onAddTransaction: (date: string) => void;
  onEditTransaction: (tx: Transaction) => void;
}

export function DailyTransactionDrawer({
  selectedDate,
  summary,
  categories,
  accounts,
  currency = 'INR',
  onClose,
  onChangeDate,
  onAddTransaction,
  onEditTransaction,
}: DailyTransactionDrawerProps) {
  const { deleteTransaction } = useFinanceMutations();
  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>({});
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  if (!selectedDate) return null;

  const accountMap = new Map(accounts.map((a) => [a.id, a.name]));
  const dayTxs = summary?.transactions ?? [];
  const grouped = groupTransactionsByCategory(dayTxs, categories, {
    includeTransfers: true,
  });

  const shiftDate = (delta: number) => {
    const dt = new Date(`${selectedDate}T00:00:00`);
    dt.setDate(dt.getDate() + delta);
    const yyyy = dt.getFullYear();
    const mm = String(dt.getMonth() + 1).padStart(2, '0');
    const dd = String(dt.getDate()).padStart(2, '0');
    onChangeDate(`${yyyy}-${mm}-${dd}`);
  };

  const toggleGroup = (key: string) => {
    setCollapsedGroups((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  return (
    <div className="fixed inset-0 z-40 flex justify-end">
      <div
        className="fixed inset-0 bg-black/30 backdrop-blur-[1px]"
        onClick={onClose}
      />
      <aside className="relative z-10 w-full max-w-md bg-card border-l shadow-2xl flex flex-col h-full">
        {/* Header */}
        <div className="flex items-center justify-between border-b px-5 py-4">
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="icon"
              onClick={() => shiftDate(-1)}
              aria-label="Previous day"
            >
              <ChevronLeft className="h-4 w-4" />
            </Button>
            <div>
              <h2 className="text-base font-semibold leading-tight">
                {formatLongDate(selectedDate)}
              </h2>
              <p className="text-xs text-muted-foreground">
                {dayTxs.length} {dayTxs.length === 1 ? 'entry' : 'entries'}
              </p>
            </div>
            <Button
              variant="outline"
              size="icon"
              onClick={() => shiftDate(1)}
              aria-label="Next day"
            >
              <ChevronRight className="h-4 w-4" />
            </Button>
          </div>
          <Button variant="ghost" size="icon" onClick={onClose} aria-label="Close panel">
            <X className="h-4 w-4" />
          </Button>
        </div>

        {/* Daily Metrics */}
        <div className="grid grid-cols-3 gap-2 border-b bg-muted/30 p-4">
          <div className="rounded-lg bg-card border p-2.5">
            <p className="text-[11px] text-muted-foreground">Received</p>
            <p className="text-sm font-bold text-income tabular-nums">
              {formatCurrencyFromPaise(summary?.totalCreditedPaise ?? 0, {
                currency,
                showSign: true,
              })}
            </p>
          </div>
          <div className="rounded-lg bg-card border p-2.5">
            <p className="text-[11px] text-muted-foreground">Spent</p>
            <p className="text-sm font-bold text-expense tabular-nums">
              {formatCurrencyFromPaise(-(summary?.totalSpentPaise ?? 0), {
                currency,
              })}
            </p>
          </div>
          <div className="rounded-lg bg-card border p-2.5">
            <p className="text-[11px] text-muted-foreground">Net</p>
            <p
              className={cn(
                'text-sm font-bold tabular-nums',
                (summary?.netChangePaise ?? 0) >= 0 ? 'text-income' : 'text-expense'
              )}
            >
              {formatCurrencyFromPaise(summary?.netChangePaise ?? 0, {
                currency,
                showSign: true,
              })}
            </p>
          </div>
        </div>

        {/* Opening / Closing Balance Bar */}
        {summary && (
          <div className="flex items-center justify-between border-b px-5 py-2 text-xs text-muted-foreground bg-card">
            <span>
              Day Opening:{' '}
              <strong className="font-mono text-foreground">
                {formatCurrencyFromPaise(summary.openingBalancePaise, { currency })}
              </strong>
            </span>
            <span>
              Day Closing:{' '}
              <strong className="font-mono text-foreground">
                {formatCurrencyFromPaise(summary.closingBalancePaise, { currency })}
              </strong>
            </span>
          </div>
        )}

        {/* Grouped Transactions */}
        <div className="flex-1 overflow-y-auto p-4 space-y-3">
          {grouped.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-14 text-center space-y-3">
              <p className="text-sm font-medium text-foreground">
                No transactions on this date
              </p>
              <p className="text-xs text-muted-foreground max-w-xs">
                Record an expense, income, or transfer for {formatLongDate(selectedDate)}.
              </p>
              <Button size="sm" onClick={() => onAddTransaction(selectedDate)}>
                <Plus className="h-4 w-4" />
                Add Transaction
              </Button>
            </div>
          ) : (
            grouped.map((group) => {
              const groupKey = `${group.type}-${group.categoryId ?? group.categoryName}`;
              const isCollapsed = Boolean(collapsedGroups[groupKey]);
              const isTransferGroup = group.transactions.some((t) => t.is_transfer);

              return (
                <div
                  key={groupKey}
                  className="rounded-xl border bg-background/60 overflow-hidden"
                >
                  <button
                    type="button"
                    onClick={() => toggleGroup(groupKey)}
                    className="w-full flex items-center justify-between px-3.5 py-2.5 bg-muted/40 hover:bg-muted/70 transition-colors"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-white"
                        style={{ backgroundColor: group.categoryColor }}
                      >
                        <CategoryIcon name={group.categoryIcon} className="h-3.5 w-3.5" />
                      </span>
                      <div className="text-left min-w-0">
                        <p className="text-sm font-semibold truncate">
                          {group.categoryName}
                        </p>
                        <p className="text-[11px] text-muted-foreground">
                          {group.transactions.length}{' '}
                          {group.transactions.length === 1 ? 'item' : 'items'}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <span
                        className={cn(
                          'text-sm font-bold tabular-nums',
                          isTransferGroup
                            ? 'text-indigo-500'
                            : group.type === 'income'
                              ? 'text-income'
                              : 'text-expense'
                        )}
                      >
                        {group.type === 'income' ? '+' : '-'}{' '}
                        {formatCurrencyFromPaise(group.totalPaise, { currency })}
                      </span>
                      <ChevronDown
                        className={cn(
                          'h-4 w-4 text-muted-foreground transition-transform',
                          isCollapsed && '-rotate-90'
                        )}
                      />
                    </div>
                  </button>

                  {!isCollapsed && (
                    <div className="divide-y">
                      {group.transactions.map((tx) => {
                        const accName = tx.account_id
                          ? accountMap.get(tx.account_id)
                          : null;
                        const counterpartyName = tx.counterparty_account_id
                          ? accountMap.get(tx.counterparty_account_id)
                          : null;
                        const confirming = confirmDeleteId === tx.id;

                        return (
                          <div
                            key={tx.id}
                            className="px-3.5 py-2.5 flex items-start justify-between gap-2 hover:bg-accent/30 transition-colors"
                          >
                            <div className="min-w-0 space-y-1">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <p className="text-sm font-medium text-foreground truncate">
                                  {tx.description}
                                </p>
                                {tx.is_transfer && (
                                  <Badge variant="outline" className="text-[10px] gap-1">
                                    <ArrowLeftRight className="h-2.5 w-2.5" />
                                    {tx.type === 'expense'
                                      ? `To ${counterpartyName ?? 'Account'}`
                                      : `From ${counterpartyName ?? 'Account'}`}
                                  </Badge>
                                )}
                              </div>
                              <div className="flex items-center gap-2 text-[11px] text-muted-foreground flex-wrap">
                                {accName && <span>{accName}</span>}
                                <span>•</span>
                                <span>{tx.payment_method}</span>
                              </div>
                              {tx.notes && (
                                <p className="text-xs text-muted-foreground italic">
                                  {tx.notes}
                                </p>
                              )}
                            </div>

                            <div className="flex items-center gap-1 shrink-0">
                              <span
                                className={cn(
                                  'text-sm font-semibold tabular-nums mr-1',
                                  tx.is_transfer
                                    ? 'text-indigo-500'
                                    : tx.type === 'income'
                                      ? 'text-income'
                                      : 'text-expense'
                                )}
                              >
                                {formatCurrency(tx.amount, { currency })}
                              </span>

                              {confirming ? (
                                <div className="flex items-center gap-1">
                                  <Button
                                    size="sm"
                                    variant="destructive"
                                    className="h-7 px-2 text-xs"
                                    onClick={() => {
                                      deleteTransaction.mutate(tx);
                                      setConfirmDeleteId(null);
                                    }}
                                  >
                                    Delete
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
                                <>
                                  <button
                                    type="button"
                                    onClick={() => onEditTransaction(tx)}
                                    className="rounded-md p-1.5 text-muted-foreground hover:bg-accent hover:text-foreground"
                                    title="Edit transaction"
                                    aria-label="Edit transaction"
                                  >
                                    <Edit2 className="h-3.5 w-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteId(tx.id)}
                                    className="rounded-md p-1.5 text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                                    title="Delete transaction"
                                    aria-label="Delete transaction"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                  </button>
                                </>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>

        {/* Footer CTA */}
        <div className="border-t p-4 bg-card">
          <Button
            className="w-full"
            onClick={() => onAddTransaction(selectedDate)}
          >
            <Plus className="h-4 w-4" />
            Add Transaction on {formatLongDate(selectedDate)}
          </Button>
        </div>
      </aside>
    </div>
  );
}
