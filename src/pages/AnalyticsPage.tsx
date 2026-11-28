import { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
  Area,
  AreaChart,
} from 'recharts';
import { format, parseISO, subMonths } from 'date-fns';
import { Loader2 } from 'lucide-react';
import {
  useAccounts,
  useAllTransactions,
  useCategories,
  useUserSettings,
} from '@/hooks/useFinanceData';
import {
  buildDailySummaryMap,
  calculateBalanceAsOfPaise,
  calculateIncomeAndExpenseTotalsPaise,
  filterTransactionsByAccount,
  groupTransactionsByCategory,
} from '@/utils/calculations';
import { formatCurrencyFromPaise, fromPaise, toPaise } from '@/utils/currency';
import { getMonthRange } from '@/utils/date';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input, Select } from '@/components/ui/input';
import { cn } from '@/lib/utils';

type RangePreset = 'this_month' | 'last_month' | 'last_3_months' | 'this_year' | 'custom';

export function AnalyticsPage() {
  const now = new Date();
  const [preset, setPreset] = useState<RangePreset>('this_month');
  const [selectedYear, setSelectedYear] = useState(now.getFullYear());
  const [selectedMonth, setSelectedMonth] = useState(now.getMonth());
  const [customStart, setCustomStart] = useState(
    getMonthRange(now.getFullYear(), now.getMonth()).start
  );
  const [customEnd, setCustomEnd] = useState(
    getMonthRange(now.getFullYear(), now.getMonth()).end
  );
  const [accountId, setAccountId] = useState('all');
  const [categoryId, setCategoryId] = useState('all');

  const accountsQuery = useAccounts();
  const categoriesQuery = useCategories();
  const transactionsQuery = useAllTransactions();
  const settingsQuery = useUserSettings();

  const accounts = accountsQuery.data ?? [];
  const categories = categoriesQuery.data ?? [];
  const transactions = transactionsQuery.data ?? [];
  const currency = settingsQuery.data?.currency ?? 'INR';

  const { startDate, endDate } = useMemo(() => {
    if (preset === 'this_month') {
      const r = getMonthRange(selectedYear, selectedMonth);
      return { startDate: r.start, endDate: r.end };
    }
    if (preset === 'last_month') {
      const prev = subMonths(new Date(selectedYear, selectedMonth, 1), 1);
      const r = getMonthRange(prev.getFullYear(), prev.getMonth());
      return { startDate: r.start, endDate: r.end };
    }
    if (preset === 'last_3_months') {
      const s = subMonths(new Date(selectedYear, selectedMonth, 1), 2);
      const start = getMonthRange(s.getFullYear(), s.getMonth()).start;
      const end = getMonthRange(selectedYear, selectedMonth).end;
      return { startDate: start, endDate: end };
    }
    if (preset === 'this_year') {
      return {
        startDate: `${selectedYear}-01-01`,
        endDate: `${selectedYear}-12-31`,
      };
    }
    return {
      startDate: customStart <= customEnd ? customStart : customEnd,
      endDate: customStart <= customEnd ? customEnd : customStart,
    };
  }, [preset, selectedYear, selectedMonth, customStart, customEnd]);

  const scopedTransactions = useMemo(() => {
    return filterTransactionsByAccount(transactions, accountId).filter((tx) => {
      if (tx.date < startDate || tx.date > endDate) return false;
      if (categoryId !== 'all' && tx.category_id !== categoryId) return false;
      return true;
    });
  }, [transactions, accountId, categoryId, startDate, endDate]);

  // Period totals (non-transfer)
  const periodTotals = useMemo(
    () =>
      calculateIncomeAndExpenseTotalsPaise(
        scopedTransactions,
        startDate,
        endDate,
        accountId
      ),
    [scopedTransactions, startDate, endDate, accountId]
  );

  // Month-over-Month comparison for the selected month vs previous month
  const momComparison = useMemo(() => {
    const currRange = getMonthRange(selectedYear, selectedMonth);
    const prevDate = subMonths(new Date(selectedYear, selectedMonth, 1), 1);
    const prevRange = getMonthRange(prevDate.getFullYear(), prevDate.getMonth());

    const curr = calculateIncomeAndExpenseTotalsPaise(
      transactions,
      currRange.start,
      currRange.end,
      accountId
    );
    const prev = calculateIncomeAndExpenseTotalsPaise(
      transactions,
      prevRange.start,
      prevRange.end,
      accountId
    );

    const spendDeltaPct =
      prev.totalSpentPaise > 0
        ? ((curr.totalSpentPaise - prev.totalSpentPaise) / prev.totalSpentPaise) * 100
        : null;

    return {
      currLabel: format(new Date(selectedYear, selectedMonth, 1), 'MMM yyyy'),
      prevLabel: format(prevDate, 'MMM yyyy'),
      currSpentPaise: curr.totalSpentPaise,
      prevSpentPaise: prev.totalSpentPaise,
      currCreditedPaise: curr.totalCreditedPaise,
      prevCreditedPaise: prev.totalCreditedPaise,
      spendDeltaPct,
    };
  }, [transactions, selectedYear, selectedMonth, accountId]);

  // Category-wise spending
  const expenseCategories = useMemo(() => {
    return groupTransactionsByCategory(scopedTransactions, categories).filter(
      (g) => g.type === 'expense'
    );
  }, [scopedTransactions, categories]);

  const categoryChartData = useMemo(
    () =>
      expenseCategories.map((g) => ({
        name: g.categoryName,
        value: fromPaise(g.totalPaise),
        totalPaise: g.totalPaise,
        color: g.categoryColor,
      })),
    [expenseCategories]
  );

  // Daily spending trend
  const dailyTrendData = useMemo(() => {
    const dailyMap = buildDailySummaryMap(
      accounts,
      scopedTransactions,
      startDate,
      endDate,
      accountId
    );
    return Array.from(dailyMap.values()).map((d) => ({
      dateLabel: format(parseISO(d.date), 'dd MMM'),
      isoDate: d.date,
      spent: fromPaise(d.totalSpentPaise),
      income: fromPaise(d.totalCreditedPaise),
      spentPaise: d.totalSpentPaise,
    }));
  }, [accounts, scopedTransactions, startDate, endDate, accountId]);

  // Highest spending days
  const highestSpendingDays = useMemo(() => {
    return [...dailyTrendData]
      .filter((d) => d.spentPaise > 0)
      .sort((a, b) => b.spentPaise - a.spentPaise)
      .slice(0, 5);
  }, [dailyTrendData]);

  // 6-Month Income vs Expense & Closing Balance Trend
  const sixMonthSeries = useMemo(() => {
    const base = new Date(selectedYear, selectedMonth, 1);
    const items = [];
    for (let i = 5; i >= 0; i--) {
      const d = subMonths(base, i);
      const { start, end } = getMonthRange(d.getFullYear(), d.getMonth());
      const filteredForCat =
        categoryId === 'all'
          ? transactions
          : transactions.filter((t) => t.category_id === categoryId);
      const totals = calculateIncomeAndExpenseTotalsPaise(
        filteredForCat,
        start,
        end,
        accountId
      );
      const closingPaise = calculateBalanceAsOfPaise(
        accounts,
        transactions,
        end,
        accountId
      );
      items.push({
        month: format(d, 'MMM yy'),
        Income: fromPaise(totals.totalCreditedPaise),
        Expense: fromPaise(totals.totalSpentPaise),
        Balance: fromPaise(closingPaise),
      });
    }
    return items;
  }, [accounts, transactions, selectedYear, selectedMonth, accountId, categoryId]);

  const isLoading =
    accountsQuery.isLoading ||
    categoriesQuery.isLoading ||
    transactionsQuery.isLoading;

  const yearOptions = Array.from({ length: 8 }, (_, idx) => now.getFullYear() - 5 + idx);
  const monthNames = Array.from({ length: 12 }, (_, idx) =>
    format(new Date(2026, idx, 1), 'MMMM')
  );

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Financial Analytics</h1>
        <p className="text-sm text-muted-foreground">
          Live charts and spending insights calculated directly from your Supabase ledger.
        </p>
      </div>

      {/* Filters */}
      <Card>
        <CardContent className="p-4 flex flex-wrap items-center gap-3">
          <Select
            aria-label="Range preset"
            className="w-44"
            value={preset}
            onChange={(e) => setPreset(e.target.value as RangePreset)}
          >
            <option value="this_month">Selected Month</option>
            <option value="last_month">Previous Month</option>
            <option value="last_3_months">Last 3 Months</option>
            <option value="this_year">Full Year</option>
            <option value="custom">Custom Date Range</option>
          </Select>

          {preset !== 'custom' ? (
            <>
              {preset !== 'this_year' && (
                <Select
                  aria-label="Month"
                  className="w-36"
                  value={selectedMonth}
                  onChange={(e) => setSelectedMonth(Number(e.target.value))}
                >
                  {monthNames.map((m, i) => (
                    <option key={m} value={i}>
                      {m}
                    </option>
                  ))}
                </Select>
              )}
              <Select
                aria-label="Year"
                className="w-24"
                value={selectedYear}
                onChange={(e) => setSelectedYear(Number(e.target.value))}
              >
                {yearOptions.map((y) => (
                  <option key={y} value={y}>
                    {y}
                  </option>
                ))}
              </Select>
            </>
          ) : (
            <div className="flex items-center gap-2">
              <Input
                type="date"
                className="w-40"
                value={customStart}
                onChange={(e) => setCustomStart(e.target.value)}
              />
              <span className="text-xs text-muted-foreground">to</span>
              <Input
                type="date"
                className="w-40"
                value={customEnd}
                onChange={(e) => setCustomEnd(e.target.value)}
              />
            </div>
          )}

          <Select
            aria-label="Account"
            className="w-48"
            value={accountId}
            onChange={(e) => setAccountId(e.target.value)}
          >
            <option value="all">All Accounts</option>
            {accounts.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </Select>

          <Select
            aria-label="Category"
            className="w-48"
            value={categoryId}
            onChange={(e) => setCategoryId(e.target.value)}
          >
            <option value="all">All Categories</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </Select>
        </CardContent>
      </Card>

      {isLoading ? (
        <div className="flex items-center justify-center py-16">
          <Loader2 className="h-7 w-7 animate-spin text-primary" />
        </div>
      ) : (
        <>
          {/* Overview KPI Row */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <Card>
              <CardContent className="p-5">
                <p className="text-xs text-muted-foreground">Period Total Credited</p>
                <p className="text-xl font-bold text-income mt-1 tabular-nums">
                  {formatCurrencyFromPaise(periodTotals.totalCreditedPaise, { currency })}
                </p>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-5">
                <p className="text-xs text-muted-foreground">Period Total Spent</p>
                <p className="text-xl font-bold text-expense mt-1 tabular-nums">
                  {formatCurrencyFromPaise(periodTotals.totalSpentPaise, { currency })}
                </p>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-5">
                <p className="text-xs text-muted-foreground">Net Cashflow</p>
                <p
                  className={cn(
                    'text-xl font-bold mt-1 tabular-nums',
                    periodTotals.netIncomeExpensePaise >= 0
                      ? 'text-income'
                      : 'text-expense'
                  )}
                >
                  {formatCurrencyFromPaise(periodTotals.netIncomeExpensePaise, {
                    currency,
                    showSign: true,
                  })}
                </p>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-5">
                <p className="text-xs text-muted-foreground">
                  MoM Spending ({momComparison.currLabel} vs {momComparison.prevLabel})
                </p>
                <p
                  className={cn(
                    'text-xl font-bold mt-1 tabular-nums',
                    momComparison.spendDeltaPct === null
                      ? 'text-foreground'
                      : momComparison.spendDeltaPct <= 0
                        ? 'text-income'
                        : 'text-expense'
                  )}
                >
                  {momComparison.spendDeltaPct === null
                    ? 'No prior baseline'
                    : `${momComparison.spendDeltaPct > 0 ? '+' : ''}${momComparison.spendDeltaPct.toFixed(1)}%`}
                </p>
              </CardContent>
            </Card>
          </div>

          {/* Charts Row 1: Income vs Expense + Category Pie */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <Card>
              <CardHeader>
                <CardTitle>Income vs Expense (6-Month Overview)</CardTitle>
                <CardDescription>
                  Excludes internal transfers and credit card bill repayments.
                </CardDescription>
              </CardHeader>
              <CardContent className="h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={sixMonthSeries}>
                    <CartesianGrid strokeDasharray="3 3" opacity={0.25} />
                    <XAxis dataKey="month" fontSize={12} />
                    <YAxis fontSize={12} />
                    <Tooltip
                      formatter={(val: number) =>
                        formatCurrencyFromPaise(toPaise(val), { currency })
                      }
                    />
                    <Legend />
                    <Bar dataKey="Income" fill="#16a34a" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="Expense" fill="#dc2626" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Category-wise Spending</CardTitle>
                <CardDescription>
                  Distribution across expense categories in the selected period.
                </CardDescription>
              </CardHeader>
              <CardContent className="h-72">
                {categoryChartData.length === 0 ? (
                  <div className="h-full flex items-center justify-center text-sm text-muted-foreground">
                    No expense data in this period.
                  </div>
                ) : (
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={categoryChartData}
                        dataKey="value"
                        nameKey="name"
                        innerRadius={58}
                        outerRadius={95}
                        paddingAngle={2}
                      >
                        {categoryChartData.map((entry) => (
                          <Cell key={entry.name} fill={entry.color} />
                        ))}
                      </Pie>
                      <Tooltip
                        formatter={(val: number) =>
                          formatCurrencyFromPaise(toPaise(val), { currency })
                        }
                      />
                      <Legend />
                    </PieChart>
                  </ResponsiveContainer>
                )}
              </CardContent>
            </Card>
          </div>

          {/* Charts Row 2: Daily Spending Trend + Monthly Balance Trend */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <Card>
              <CardHeader>
                <CardTitle>Daily Spending Trend</CardTitle>
                <CardDescription>
                  Day-by-day outflow across the selected period.
                </CardDescription>
              </CardHeader>
              <CardContent className="h-72">
                {dailyTrendData.length === 0 ? (
                  <div className="h-full flex items-center justify-center text-sm text-muted-foreground">
                    No daily data in this range.
                  </div>
                ) : (
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={dailyTrendData}>
                      <CartesianGrid strokeDasharray="3 3" opacity={0.25} />
                      <XAxis dataKey="dateLabel" fontSize={11} />
                      <YAxis fontSize={12} />
                      <Tooltip
                        formatter={(val: number) =>
                          formatCurrencyFromPaise(toPaise(val), { currency })
                        }
                      />
                      <Area
                        type="monotone"
                        dataKey="spent"
                        name="Daily Spend"
                        stroke="#dc2626"
                        fill="#dc2626"
                        fillOpacity={0.15}
                      />
                    </AreaChart>
                  </ResponsiveContainer>
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Monthly Balance Trend</CardTitle>
                <CardDescription>
                  Reconciled month-end balance progression over 6 months.
                </CardDescription>
              </CardHeader>
              <CardContent className="h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={sixMonthSeries}>
                    <CartesianGrid strokeDasharray="3 3" opacity={0.25} />
                    <XAxis dataKey="month" fontSize={12} />
                    <YAxis fontSize={12} />
                    <Tooltip
                      formatter={(val: number) =>
                        formatCurrencyFromPaise(toPaise(val), { currency })
                      }
                    />
                    <Line
                      type="monotone"
                      dataKey="Balance"
                      stroke="#2563eb"
                      strokeWidth={2.5}
                      dot={{ r: 4 }}
                    />
                  </LineChart>
                </ResponsiveContainer>
              </CardContent>
            </Card>
          </div>

          {/* Row 3: Highest Spending Categories & Highest Spending Days */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <Card>
              <CardHeader>
                <CardTitle>Highest Spending Categories</CardTitle>
              </CardHeader>
              <CardContent>
                {expenseCategories.length === 0 ? (
                  <p className="text-sm text-muted-foreground">No expenses recorded.</p>
                ) : (
                  <div className="space-y-3">
                    {expenseCategories.slice(0, 6).map((cat) => {
                      const pct =
                        periodTotals.totalSpentPaise > 0
                          ? (cat.totalPaise / periodTotals.totalSpentPaise) * 100
                          : 0;
                      return (
                        <div key={cat.categoryName} className="space-y-1">
                          <div className="flex items-center justify-between text-sm">
                            <span className="font-medium">{cat.categoryName}</span>
                            <span className="font-semibold text-expense tabular-nums">
                              {formatCurrencyFromPaise(cat.totalPaise, { currency })} (
                              {pct.toFixed(1)}%)
                            </span>
                          </div>
                          <div className="h-2 rounded-full bg-muted overflow-hidden">
                            <div
                              className="h-full rounded-full"
                              style={{
                                width: `${Math.min(100, pct)}%`,
                                backgroundColor: cat.categoryColor,
                              }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Highest Spending Days</CardTitle>
              </CardHeader>
              <CardContent>
                {highestSpendingDays.length === 0 ? (
                  <p className="text-sm text-muted-foreground">No spending days recorded.</p>
                ) : (
                  <div className="divide-y">
                    {highestSpendingDays.map((day) => (
                      <div
                        key={day.isoDate}
                        className="py-2.5 flex items-center justify-between text-sm"
                      >
                        <span>{format(parseISO(day.isoDate), 'dd MMM yyyy (EEE)')}</span>
                        <span className="font-semibold text-expense tabular-nums">
                          {formatCurrencyFromPaise(day.spentPaise, { currency })}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>
          </div>
        </>
      )}
    </div>
  );
}
