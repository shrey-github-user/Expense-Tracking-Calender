import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  ChevronLeft,
  ChevronRight,
  Loader2,
  Plus,
  RefreshCw,
  Upload,
} from 'lucide-react';
import {
  useAccounts,
  useAllTransactions,
  useCategories,
  useUserSettings,
} from '@/hooks/useFinanceData';
import { balanceService } from '@/services/balanceService';
import type { Transaction } from '@/types';
import {
  formatLongDate,
  getMonthRange,
  getNextMonth,
  getPrevMonth,
  todayIso,
} from '@/utils/date';
import { Button } from '@/components/ui/button';
import { Select } from '@/components/ui/input';
import { SummaryCards } from '@/components/dashboard/SummaryCards';
import { MonthlyCalendarGrid } from '@/components/calendar/MonthlyCalendarGrid';
import { DailyTransactionDrawer } from '@/components/calendar/DailyTransactionDrawer';
import { TransactionFormModal } from '@/components/transactions/TransactionFormModal';

const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

export function CalendarPage() {
  const navigate = useNavigate();
  const now = new Date();

  const [year, setYear] = useState(now.getFullYear());
  const [monthIndex, setMonthIndex] = useState(now.getMonth());
  const [selectedAccountId, setSelectedAccountId] = useState<string>('all');
  const [drawerDate, setDrawerDate] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [modalDefaultDate, setModalDefaultDate] = useState<string>(todayIso());
  const [editingTx, setEditingTx] = useState<Transaction | null>(null);

  const accountsQuery = useAccounts();
  const categoriesQuery = useCategories();
  const transactionsQuery = useAllTransactions();
  const settingsQuery = useUserSettings();

  const accounts = accountsQuery.data ?? [];
  const categories = categoriesQuery.data ?? [];
  const transactions = transactionsQuery.data ?? [];
  const currency = settingsQuery.data?.currency ?? 'INR';

  const { start, end } = useMemo(
    () => getMonthRange(year, monthIndex),
    [year, monthIndex]
  );

  const today = todayIso();
  const balanceAsOfDate = useMemo(() => {
    if (drawerDate) return drawerDate;
    if (today >= start && today <= end) return today;
    return end;
  }, [drawerDate, today, start, end]);

  const monthlySummary = useMemo(
    () =>
      balanceService.computeMonthlySummary(
        accounts,
        transactions,
        start,
        end,
        balanceAsOfDate,
        selectedAccountId
      ),
    [accounts, transactions, start, end, balanceAsOfDate, selectedAccountId]
  );

  const dailyMap = useMemo(
    () =>
      balanceService.computeDailyMap(
        accounts,
        transactions,
        start,
        end,
        selectedAccountId
      ),
    [accounts, transactions, start, end, selectedAccountId]
  );

  const handlePrevMonth = () => {
    const prev = getPrevMonth(year, monthIndex);
    setYear(prev.year);
    setMonthIndex(prev.monthIndex);
  };

  const handleNextMonth = () => {
    const next = getNextMonth(year, monthIndex);
    setYear(next.year);
    setMonthIndex(next.monthIndex);
  };

  const handleToday = () => {
    const current = new Date();
    setYear(current.getFullYear());
    setMonthIndex(current.getMonth());
    setDrawerDate(todayIso());
  };

  const handleSelectCalendarDate = (iso: string) => {
    const dt = new Date(`${iso}T00:00:00`);
    if (dt.getFullYear() !== year || dt.getMonth() !== monthIndex) {
      setYear(dt.getFullYear());
      setMonthIndex(dt.getMonth());
    }
    setDrawerDate(iso);
  };

  const openQuickAdd = (date = todayIso()) => {
    setEditingTx(null);
    setModalDefaultDate(date);
    setModalOpen(true);
  };

  const openEdit = (tx: Transaction) => {
    setEditingTx(tx);
    setModalDefaultDate(tx.date);
    setModalOpen(true);
  };

  const isLoading =
    accountsQuery.isLoading ||
    categoriesQuery.isLoading ||
    transactionsQuery.isLoading;

  const queryError =
    accountsQuery.error || categoriesQuery.error || transactionsQuery.error;

  const yearOptions = useMemo(() => {
    const currentY = new Date().getFullYear();
    const list: number[] = [];
    for (let y = currentY - 6; y <= currentY + 2; y++) list.push(y);
    return list;
  }, []);

  return (
    <div className="space-y-6">
      {/* Top Toolbar */}
      <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Expense Calendar</h1>
          <p className="text-sm text-muted-foreground">
            Click any date to inspect category-grouped transactions and daily balances.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" onClick={() => navigate('/import')}>
            <Upload className="h-4 w-4" />
            Import Statement
          </Button>
          <Button onClick={() => openQuickAdd(drawerDate ?? todayIso())}>
            <Plus className="h-4 w-4" />
            Quick Add Transaction
          </Button>
        </div>
      </div>

      {/* Error State with Retry */}
      {queryError && (
        <div className="flex items-center justify-between gap-3 rounded-xl border border-destructive/30 bg-destructive/10 p-4 text-sm text-destructive">
          <div className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>
              {(queryError as Error).message || 'Failed to load financial data.'}
            </span>
          </div>
          <Button
            size="sm"
            variant="outline"
            onClick={() => {
              accountsQuery.refetch();
              categoriesQuery.refetch();
              transactionsQuery.refetch();
            }}
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Retry
          </Button>
        </div>
      )}

      {/* Navigation & Filters Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border bg-card p-3.5 shadow-sm">
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            size="icon"
            onClick={handlePrevMonth}
            aria-label="Previous month"
          >
            <ChevronLeft className="h-4 w-4" />
          </Button>
          <Select
            aria-label="Select month"
            className="w-36"
            value={monthIndex}
            onChange={(e) => setMonthIndex(Number(e.target.value))}
          >
            {MONTH_NAMES.map((m, idx) => (
              <option key={m} value={idx}>
                {m}
              </option>
            ))}
          </Select>
          <Select
            aria-label="Select year"
            className="w-24"
            value={year}
            onChange={(e) => setYear(Number(e.target.value))}
          >
            {yearOptions.map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </Select>
          <Button
            variant="outline"
            size="icon"
            onClick={handleNextMonth}
            aria-label="Next month"
          >
            <ChevronRight className="h-4 w-4" />
          </Button>
          <Button variant="secondary" size="sm" onClick={handleToday}>
            Today
          </Button>
        </div>

        <div className="flex items-center gap-2">
          <span className="text-xs font-medium text-muted-foreground whitespace-nowrap">
            Account:
          </span>
          <Select
            aria-label="Filter by account"
            className="w-full sm:w-52"
            value={selectedAccountId}
            onChange={(e) => setSelectedAccountId(e.target.value)}
          >
            <option value="all">All Accounts (Combined)</option>
            {accounts.map((acc) => (
              <option key={acc.id} value={acc.id}>
                {acc.name}
                {acc.is_archived ? ' (Archived)' : ''}
              </option>
            ))}
          </Select>
        </div>
      </div>

      {/* Summary Cards */}
      {isLoading ? (
        <div className="flex items-center justify-center py-16">
          <Loader2 className="h-7 w-7 animate-spin text-primary" />
        </div>
      ) : (
        <>
          <SummaryCards
            summary={monthlySummary}
            currency={currency}
            selectedDateLabel={formatLongDate(balanceAsOfDate)}
            isAllAccounts={selectedAccountId === 'all'}
          />

          <MonthlyCalendarGrid
            year={year}
            monthIndex={monthIndex}
            dailyMap={dailyMap}
            selectedDate={drawerDate}
            onSelectDate={handleSelectCalendarDate}
            currency={currency}
          />
        </>
      )}

      {/* Daily Transaction Side Panel */}
      <DailyTransactionDrawer
        selectedDate={drawerDate}
        summary={drawerDate ? dailyMap.get(drawerDate) : undefined}
        categories={categories}
        accounts={accounts}
        currency={currency}
        onClose={() => setDrawerDate(null)}
        onChangeDate={handleSelectCalendarDate}
        onAddTransaction={(d) => openQuickAdd(d)}
        onEditTransaction={openEdit}
      />

      {/* Add / Edit Transaction Modal */}
      <TransactionFormModal
        open={modalOpen}
        onOpenChange={setModalOpen}
        accounts={accounts}
        categories={categories}
        defaultDate={modalDefaultDate}
        defaultAccountId={selectedAccountId}
        editingTransaction={editingTx}
      />
    </div>
  );
}
