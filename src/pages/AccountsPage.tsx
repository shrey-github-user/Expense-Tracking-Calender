import { useMemo, useState } from 'react';
import {
  AlertCircle,
  Archive,
  ArrowLeftRight,
  Banknote,
  CreditCard,
  Edit2,
  Landmark,
  Loader2,
  PiggyBank,
  Plus,
  Smartphone,
  Trash2,
  Wallet,
} from 'lucide-react';
import {
  useAccounts,
  useAllTransactions,
  useCategories,
  useFinanceMutations,
  useUserSettings,
} from '@/hooks/useFinanceData';
import type { Account, AccountType } from '@/types';
import { calculateBalanceAsOfPaise } from '@/utils/calculations';
import { formatCurrencyFromPaise } from '@/utils/currency';
import { formatDisplayDate, todayIso } from '@/utils/date';
import { TransactionFormModal } from '@/components/transactions/TransactionFormModal';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input, Label, Select } from '@/components/ui/input';
import { cn } from '@/lib/utils';

const ACCOUNT_TYPE_OPTIONS: { value: AccountType; label: string }[] = [
  { value: 'bank_account', label: 'Bank Account' },
  { value: 'upi', label: 'UPI' },
  { value: 'cash', label: 'Cash' },
  { value: 'savings_account', label: 'Savings Account' },
  { value: 'credit_card', label: 'Credit Card' },
  { value: 'other', label: 'Other' },
];

function getAccountTypeIcon(type: AccountType) {
  switch (type) {
    case 'bank_account':
      return Landmark;
    case 'upi':
      return Smartphone;
    case 'cash':
      return Banknote;
    case 'savings_account':
      return PiggyBank;
    case 'credit_card':
      return CreditCard;
    default:
      return Wallet;
  }
}

export function AccountsPage() {
  const accountsQuery = useAccounts();
  const transactionsQuery = useAllTransactions();
  const categoriesQuery = useCategories();
  const settingsQuery = useUserSettings();
  const { createAccount, updateAccount, deleteAccount } = useFinanceMutations();

  const accounts = accountsQuery.data ?? [];
  const transactions = transactionsQuery.data ?? [];
  const categories = categoriesQuery.data ?? [];
  const currency = settingsQuery.data?.currency ?? 'INR';
  const dateFormat = settingsQuery.data?.date_format ?? 'DD/MM/YYYY';

  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingAccount, setEditingAccount] = useState<Account | null>(null);
  const [transferModalOpen, setTransferModalOpen] = useState(false);
  const [selectedAccountId, setSelectedAccountId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // Account form state
  const [name, setName] = useState('');
  const [accountType, setAccountType] = useState<AccountType>('bank_account');
  const [openingBalance, setOpeningBalance] = useState('0');
  const [openingDate, setOpeningDate] = useState(todayIso());
  const [formError, setFormError] = useState<string | null>(null);

  const today = todayIso();

  const balancesById = useMemo(() => {
    const map = new Map<string, number>();
    for (const acc of accounts) {
      map.set(
        acc.id,
        calculateBalanceAsOfPaise([acc], transactions, today, acc.id)
      );
    }
    return map;
  }, [accounts, transactions, today]);

  const combinedBalancePaise = useMemo(
    () => calculateBalanceAsOfPaise(accounts, transactions, today, 'all'),
    [accounts, transactions, today]
  );

  const creditCardLiabilityPaise = useMemo(() => {
    return accounts
      .filter((a) => a.account_type === 'credit_card')
      .reduce((sum, acc) => {
        const bal = balancesById.get(acc.id) ?? 0;
        return bal < 0 ? sum + Math.abs(bal) : sum;
      }, 0);
  }, [accounts, balancesById]);

  const openCreate = () => {
    setEditingAccount(null);
    setName('');
    setAccountType('bank_account');
    setOpeningBalance('0');
    setOpeningDate(todayIso());
    setFormError(null);
    setDialogOpen(true);
  };

  const openEdit = (acc: Account) => {
    setEditingAccount(acc);
    setName(acc.name);
    setAccountType(acc.account_type);
    setOpeningBalance(String(acc.opening_balance));
    setOpeningDate(acc.opening_balance_date);
    setFormError(null);
    setDialogOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (!name.trim()) {
      setFormError('Account name is required.');
      return;
    }

    const parsedOpening = Number(openingBalance);
    if (!isFinite(parsedOpening)) {
      setFormError('Please enter a valid opening balance.');
      return;
    }

    try {
      if (editingAccount) {
        await updateAccount.mutateAsync({
          id: editingAccount.id,
          patch: {
            name: name.trim(),
            account_type: accountType,
            opening_balance: parsedOpening,
            opening_balance_date: openingDate,
          },
        });
      } else {
        await createAccount.mutateAsync({
          name: name.trim(),
          account_type: accountType,
          opening_balance: parsedOpening,
          opening_balance_date: openingDate,
          currency,
        });
      }
      setDialogOpen(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Failed to save account.');
    }
  };

  const selectedAccount = accounts.find((a) => a.id === selectedAccountId) ?? null;
  const selectedAccountTxs = useMemo(() => {
    if (!selectedAccountId) return [];
    return transactions
      .filter((t) => t.account_id === selectedAccountId)
      .slice(0, 20);
  }, [transactions, selectedAccountId]);

  const saving = createAccount.isPending || updateAccount.isPending;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Financial Accounts</h1>
          <p className="text-sm text-muted-foreground">
            Manage bank accounts, UPI wallets, cash, savings, and credit cards.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            onClick={() => setTransferModalOpen(true)}
            disabled={accounts.length < 2}
          >
            <ArrowLeftRight className="h-4 w-4" />
            Transfer / Pay Card
          </Button>
          <Button onClick={openCreate}>
            <Plus className="h-4 w-4" />
            Add Account
          </Button>
        </div>
      </div>

      {/* Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        <Card>
          <CardContent className="p-5">
            <p className="text-xs font-medium text-muted-foreground">
              Combined Net Balance (All Accounts)
            </p>
            <p
              className={cn(
                'text-2xl font-bold mt-1 tabular-nums',
                combinedBalancePaise >= 0 ? 'text-income' : 'text-expense'
              )}
            >
              {formatCurrencyFromPaise(combinedBalancePaise, { currency })}
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-5">
            <p className="text-xs font-medium text-muted-foreground">Active Accounts</p>
            <p className="text-2xl font-bold mt-1 tabular-nums">
              {accounts.filter((a) => !a.is_archived).length}
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-5">
            <p className="text-xs font-medium text-muted-foreground">
              Credit Card Outstanding Liability
            </p>
            <p
              className={cn(
                'text-2xl font-bold mt-1 tabular-nums',
                creditCardLiabilityPaise > 0 ? 'text-expense' : 'text-foreground'
              )}
            >
              {formatCurrencyFromPaise(creditCardLiabilityPaise, { currency })}
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Account Cards */}
      {accountsQuery.isLoading ? (
        <div className="flex items-center justify-center py-12">
          <Loader2 className="h-6 w-6 animate-spin text-primary" />
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {accounts.map((acc) => {
            const Icon = getAccountTypeIcon(acc.account_type);
            const balancePaise = balancesById.get(acc.id) ?? 0;
            const typeLabel =
              ACCOUNT_TYPE_OPTIONS.find((t) => t.value === acc.account_type)?.label ??
              acc.account_type;
            const txCount = transactions.filter((t) => t.account_id === acc.id).length;
            const confirming = confirmDeleteId === acc.id;

            return (
              <Card
                key={acc.id}
                className={cn(
                  'transition-all cursor-pointer hover:border-primary/40',
                  selectedAccountId === acc.id && 'ring-2 ring-primary',
                  acc.is_archived && 'opacity-65'
                )}
                onClick={() => setSelectedAccountId(acc.id)}
              >
                <CardHeader className="pb-3 flex flex-row items-start justify-between gap-2">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
                      <Icon className="h-5 w-5" />
                    </div>
                    <div className="min-w-0">
                      <CardTitle className="truncate">{acc.name}</CardTitle>
                      <div className="flex items-center gap-1.5 mt-1">
                        <Badge variant="secondary" className="text-[10px]">
                          {typeLabel}
                        </Badge>
                        {acc.is_archived && (
                          <Badge variant="outline" className="text-[10px]">
                            Archived
                          </Badge>
                        )}
                      </div>
                    </div>
                  </div>

                  <div
                    className="flex items-center gap-1 shrink-0"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <button
                      type="button"
                      onClick={() => openEdit(acc)}
                      className="rounded-md p-1.5 text-muted-foreground hover:bg-accent hover:text-foreground"
                      title="Edit account"
                    >
                      <Edit2 className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        updateAccount.mutate({
                          id: acc.id,
                          patch: { is_archived: !acc.is_archived },
                        })
                      }
                      className="rounded-md p-1.5 text-muted-foreground hover:bg-accent hover:text-foreground"
                      title={acc.is_archived ? 'Unarchive account' : 'Archive account'}
                    >
                      <Archive className="h-3.5 w-3.5" />
                    </button>
                    {confirming ? (
                      <Button
                        size="sm"
                        variant="destructive"
                        className="h-7 px-2 text-xs"
                        onClick={() => {
                          deleteAccount.mutate(acc.id);
                          setConfirmDeleteId(null);
                          if (selectedAccountId === acc.id) setSelectedAccountId(null);
                        }}
                      >
                        Delete
                      </Button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(acc.id)}
                        className="rounded-md p-1.5 text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                        title="Delete account"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </CardHeader>

                <CardContent className="space-y-2">
                  <div>
                    <p className="text-xs text-muted-foreground">
                      {acc.account_type === 'credit_card' && balancePaise < 0
                        ? 'Current Liability (Payable)'
                        : 'Current Balance'}
                    </p>
                    <p
                      className={cn(
                        'text-xl font-bold tabular-nums',
                        balancePaise >= 0 ? 'text-income' : 'text-expense'
                      )}
                    >
                      {formatCurrencyFromPaise(balancePaise, { currency })}
                    </p>
                  </div>
                  <div className="flex items-center justify-between text-xs text-muted-foreground pt-2 border-t">
                    <span>
                      Opening: {formatCurrencyFromPaise(Math.round(acc.opening_balance * 100), { currency })}
                    </span>
                    <span>{txCount} txns</span>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      {/* Selected Account Transactions */}
      {selectedAccount && (
        <Card>
          <CardHeader>
            <CardTitle>
              Recent Transactions — {selectedAccount.name}
            </CardTitle>
          </CardHeader>
          <CardContent>
            {selectedAccountTxs.length === 0 ? (
              <p className="text-sm text-muted-foreground py-4">
                No transactions recorded for this account yet.
              </p>
            ) : (
              <div className="divide-y">
                {selectedAccountTxs.map((tx) => (
                  <div
                    key={tx.id}
                    className="py-2.5 flex items-center justify-between gap-2 text-sm"
                  >
                    <div className="min-w-0">
                      <p className="font-medium truncate">{tx.description}</p>
                      <p className="text-xs text-muted-foreground">
                        {formatDisplayDate(tx.date, dateFormat)} • {tx.payment_method}
                        {tx.is_transfer ? ' • Internal Transfer' : ''}
                      </p>
                    </div>
                    <span
                      className={cn(
                        'font-semibold tabular-nums shrink-0',
                        tx.is_transfer
                          ? 'text-indigo-500'
                          : tx.type === 'income'
                            ? 'text-income'
                            : 'text-expense'
                      )}
                    >
                      {tx.type === 'income' ? '+' : '-'}{' '}
                      {formatCurrencyFromPaise(Math.round(tx.amount * 100), { currency })}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* Create / Edit Account Dialog */}
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {editingAccount ? 'Edit Account' : 'Create Financial Account'}
            </DialogTitle>
            <DialogDescription>
              For credit cards, enter a negative opening balance if you already owe a
              bill, or 0 for a fresh statement cycle.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSave} className="space-y-4">
            {formError && (
              <div className="flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-xs text-destructive">
                <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                <span>{formError}</span>
              </div>
            )}

            <div className="space-y-1.5">
              <Label htmlFor="acc-name">Account Name</Label>
              <Input
                id="acc-name"
                required
                placeholder="e.g., HDFC Savings, ICICI Credit Card, Cash"
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="acc-type">Account Type</Label>
              <Select
                id="acc-type"
                value={accountType}
                onChange={(e) => setAccountType(e.target.value as AccountType)}
              >
                {ACCOUNT_TYPE_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </Select>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="acc-opening">Opening Balance ({currency})</Label>
                <Input
                  id="acc-opening"
                  type="number"
                  step="0.01"
                  required
                  className="font-mono"
                  value={openingBalance}
                  onChange={(e) => setOpeningBalance(e.target.value)}
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="acc-date">Opening Balance Date</Label>
                <Input
                  id="acc-date"
                  type="date"
                  required
                  value={openingDate}
                  onChange={(e) => setOpeningDate(e.target.value)}
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setDialogOpen(false)}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={saving}>
                {saving && <Loader2 className="h-4 w-4 animate-spin" />}
                {editingAccount ? 'Save Account' : 'Create Account'}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* Transfer / Credit Card Payment Modal */}
      <TransactionFormModal
        open={transferModalOpen}
        onOpenChange={setTransferModalOpen}
        accounts={accounts}
        categories={categories}
      />
    </div>
  );
}
