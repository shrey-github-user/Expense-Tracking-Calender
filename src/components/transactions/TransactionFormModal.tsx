import { useEffect, useState } from 'react';
import { AlertCircle, ArrowLeftRight, Loader2 } from 'lucide-react';
import type { Account, Category, Transaction, TransactionType } from '@/types';
import { useFinanceMutations } from '@/hooks/useFinanceData';
import { todayIso } from '@/utils/date';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input, Label, Select, Textarea } from '@/components/ui/input';
import { cn } from '@/lib/utils';

const PAYMENT_METHODS = [
  'UPI',
  'Debit Card',
  'Credit Card',
  'Net Banking',
  'Cash',
  'Bank Transfer',
  'Wallet',
  'Other',
];

interface TransactionFormModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  accounts: Account[];
  categories: Category[];
  defaultDate?: string;
  defaultAccountId?: string | null;
  editingTransaction?: Transaction | null;
}

export function TransactionFormModal({
  open,
  onOpenChange,
  accounts,
  categories,
  defaultDate,
  defaultAccountId,
  editingTransaction,
}: TransactionFormModalProps) {
  const { createTransaction, createTransfer, updateTransaction } =
    useFinanceMutations();

  const isEditing = Boolean(editingTransaction);
  const [mode, setMode] = useState<'expense' | 'income' | 'transfer'>('expense');
  const [description, setDescription] = useState('');
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState(defaultDate || todayIso());
  const [accountId, setAccountId] = useState('');
  const [toAccountId, setToAccountId] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('UPI');
  const [notes, setNotes] = useState('');
  const [error, setError] = useState<string | null>(null);

  const activeAccounts = accounts.filter((a) => !a.is_archived);

  useEffect(() => {
    if (!open) return;
    setError(null);

    if (editingTransaction) {
      setMode(editingTransaction.type);
      setDescription(editingTransaction.description);
      setAmount(String(editingTransaction.amount));
      setDate(editingTransaction.date);
      setAccountId(
        editingTransaction.account_id ?? activeAccounts[0]?.id ?? ''
      );
      setToAccountId(editingTransaction.counterparty_account_id ?? '');
      setCategoryId(editingTransaction.category_id ?? '');
      setPaymentMethod(editingTransaction.payment_method || 'UPI');
      setNotes(editingTransaction.notes ?? '');
      return;
    }

    const fallbackAccount =
      (defaultAccountId && defaultAccountId !== 'all'
        ? defaultAccountId
        : null) ??
      activeAccounts[0]?.id ??
      '';
    const secondAccount =
      activeAccounts.find((a) => a.id !== fallbackAccount)?.id ?? '';

    setMode('expense');
    setDescription('');
    setAmount('');
    setDate(defaultDate || todayIso());
    setAccountId(fallbackAccount);
    setToAccountId(secondAccount);
    setPaymentMethod('UPI');
    setNotes('');

    const defaultExpenseCat =
      categories.find((c) => c.type === 'expense')?.id ?? '';
    setCategoryId(defaultExpenseCat);
  }, [open, editingTransaction, defaultDate, defaultAccountId, accounts, categories]);

  // Keep category synced with income/expense mode when switching tabs
  useEffect(() => {
    if (mode === 'transfer') return;
    const matchingCats = categories.filter((c) => c.type === mode);
    if (!matchingCats.some((c) => c.id === categoryId)) {
      setCategoryId(matchingCats[0]?.id ?? '');
    }
  }, [mode, categories, categoryId]);

  const filteredCategories = categories.filter(
    (c) => c.type === (mode === 'transfer' ? 'expense' : mode)
  );

  const submitting =
    createTransaction.isPending ||
    createTransfer.isPending ||
    updateTransaction.isPending;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const parsedAmount = Number(amount);
    if (!isFinite(parsedAmount) || parsedAmount <= 0) {
      setError('Please enter a valid positive amount.');
      return;
    }

    if (!date) {
      setError('Please select a date.');
      return;
    }

    try {
      if (isEditing && editingTransaction) {
        await updateTransaction.mutateAsync({
          id: editingTransaction.id,
          patch: {
            description: description.trim() || 'Transaction',
            amount: parsedAmount,
            type: mode === 'transfer' ? editingTransaction.type : (mode as TransactionType),
            date,
            account_id: accountId || null,
            category_id: editingTransaction.is_transfer ? null : categoryId || null,
            payment_method: paymentMethod,
            notes,
          },
        });
      } else if (mode === 'transfer') {
        if (!accountId || !toAccountId) {
          setError('Please select both source and destination accounts.');
          return;
        }
        if (accountId === toAccountId) {
          setError('Source and destination accounts cannot be the same.');
          return;
        }
        await createTransfer.mutateAsync({
          from_account_id: accountId,
          to_account_id: toAccountId,
          date,
          amount: parsedAmount,
          description: description.trim() || 'Account Transfer',
          payment_method: paymentMethod,
          notes,
        });
      } else {
        if (!description.trim()) {
          setError('Please enter a description.');
          return;
        }
        await createTransaction.mutateAsync({
          description: description.trim(),
          amount: parsedAmount,
          type: mode,
          date,
          account_id: accountId || null,
          category_id: categoryId || null,
          payment_method: paymentMethod,
          notes,
        });
      }

      onOpenChange(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save transaction.');
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            {isEditing
              ? editingTransaction?.is_transfer
                ? 'Edit Transfer'
                : 'Edit Transaction'
              : 'Add Transaction'}
          </DialogTitle>
          <DialogDescription>
            {mode === 'transfer'
              ? 'Transfers adjust account balances (including credit card repayments) without inflating income or expenses.'
              : 'Record an income or expense entry directly to your ledger.'}
          </DialogDescription>
        </DialogHeader>

        {!editingTransaction?.is_transfer && (
          <div className="grid grid-cols-3 gap-1.5 rounded-lg bg-muted p-1 mb-4">
            <button
              type="button"
              onClick={() => setMode('expense')}
              className={cn(
                'rounded-md py-1.5 text-xs font-medium transition-colors',
                mode === 'expense'
                  ? 'bg-card text-expense shadow-sm'
                  : 'text-muted-foreground hover:text-foreground'
              )}
            >
              Expense
            </button>
            <button
              type="button"
              onClick={() => setMode('income')}
              className={cn(
                'rounded-md py-1.5 text-xs font-medium transition-colors',
                mode === 'income'
                  ? 'bg-card text-income shadow-sm'
                  : 'text-muted-foreground hover:text-foreground'
              )}
            >
              Income
            </button>
            {!isEditing && (
              <button
                type="button"
                onClick={() => setMode('transfer')}
                className={cn(
                  'rounded-md py-1.5 text-xs font-medium transition-colors flex items-center justify-center gap-1',
                  mode === 'transfer'
                    ? 'bg-card text-primary shadow-sm'
                    : 'text-muted-foreground hover:text-foreground'
                )}
              >
                <ArrowLeftRight className="h-3.5 w-3.5" />
                Transfer
              </button>
            )}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          {error && (
            <div className="flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-xs text-destructive">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="tx-amount">Amount (₹)</Label>
              <Input
                id="tx-amount"
                type="number"
                step="0.01"
                min="0.01"
                required
                placeholder="0.00"
                className="font-mono"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="tx-date">Date</Label>
              <Input
                id="tx-date"
                type="date"
                required
                value={date}
                onChange={(e) => setDate(e.target.value)}
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="tx-desc">Description</Label>
            <Input
              id="tx-desc"
              type="text"
              required={mode !== 'transfer'}
              placeholder={
                mode === 'transfer'
                  ? 'e.g., Credit Card Bill Payment / Savings Transfer'
                  : mode === 'income'
                    ? 'e.g., Monthly Salary, Freelance Invoice'
                    : 'e.g., Lunch at cafe, Metro pass, Groceries'
              }
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </div>

          {mode === 'transfer' ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="tx-from-account">From Account</Label>
                <Select
                  id="tx-from-account"
                  value={accountId}
                  onChange={(e) => setAccountId(e.target.value)}
                  required
                >
                  <option value="">Select source…</option>
                  {activeAccounts.map((acc) => (
                    <option key={acc.id} value={acc.id}>
                      {acc.name}
                    </option>
                  ))}
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="tx-to-account">To Account</Label>
                <Select
                  id="tx-to-account"
                  value={toAccountId}
                  onChange={(e) => setToAccountId(e.target.value)}
                  required
                >
                  <option value="">Select destination…</option>
                  {activeAccounts.map((acc) => (
                    <option key={acc.id} value={acc.id}>
                      {acc.name}
                    </option>
                  ))}
                </Select>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {!editingTransaction?.is_transfer && (
                <div className="space-y-1.5">
                  <Label htmlFor="tx-category">Category</Label>
                  <Select
                    id="tx-category"
                    value={categoryId}
                    onChange={(e) => setCategoryId(e.target.value)}
                  >
                    <option value="">Uncategorized</option>
                    {filteredCategories.map((cat) => (
                      <option key={cat.id} value={cat.id}>
                        {cat.name}
                      </option>
                    ))}
                  </Select>
                </div>
              )}

              <div className="space-y-1.5">
                <Label htmlFor="tx-account">Account</Label>
                <Select
                  id="tx-account"
                  value={accountId}
                  onChange={(e) => setAccountId(e.target.value)}
                >
                  <option value="">Unassigned</option>
                  {activeAccounts.map((acc) => (
                    <option key={acc.id} value={acc.id}>
                      {acc.name}
                    </option>
                  ))}
                </Select>
              </div>
            </div>
          )}

          <div className="space-y-1.5">
            <Label htmlFor="tx-method">Payment Method</Label>
            <Select
              id="tx-method"
              value={paymentMethod}
              onChange={(e) => setPaymentMethod(e.target.value)}
            >
              {PAYMENT_METHODS.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </Select>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="tx-notes">Notes (optional)</Label>
            <Textarea
              id="tx-notes"
              placeholder="Add reference details or remarks…"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={submitting}>
              {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
              {isEditing ? 'Save Changes' : mode === 'transfer' ? 'Record Transfer' : 'Add Transaction'}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
