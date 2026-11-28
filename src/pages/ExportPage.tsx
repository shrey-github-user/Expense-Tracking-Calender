import { useMemo, useState } from 'react';
import { format } from 'date-fns';
import { Download, FileSpreadsheet, FileText } from 'lucide-react';
import { useAuth } from '@/components/auth/AuthContext';
import {
  useAccounts,
  useAllTransactions,
  useCategories,
  useUserSettings,
} from '@/hooks/useFinanceData';
import { exportService } from '@/services/exportService';
import {
  generatePdfStatement,
  type StatementExportType,
} from '@/services/pdfService';
import {
  calculateBalanceAsOfPaise,
  calculateIncomeAndExpenseTotalsPaise,
  calculateOpeningBalancePaise,
  filterTransactionsByAccount,
} from '@/utils/calculations';
import { formatCurrencyFromPaise } from '@/utils/currency';
import { formatDisplayDate, getMonthRange, todayIso } from '@/utils/date';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input, Label, Select } from '@/components/ui/input';
import { cn } from '@/lib/utils';

const EXPORT_TYPES: { value: StatementExportType; label: string; desc: string }[] = [
  {
    value: 'monthly',
    label: 'Monthly Statement',
    desc: 'Full month ledger, summary, and category breakdown',
  },
  {
    value: 'custom',
    label: 'Custom Date Range Statement',
    desc: 'Any custom start and end date range',
  },
  {
    value: 'daily',
    label: 'Daily Statement',
    desc: 'Single-day transaction statement and closing balance',
  },
  {
    value: 'account',
    label: 'Account-wise Statement',
    desc: 'Reconciled bank-style statement for one specific account',
  },
  {
    value: 'category',
    label: 'Category-wise Expense Statement',
    desc: 'Filtered to a specific expense or income category',
  },
  {
    value: 'summary',
    label: 'Income & Expense Summary',
    desc: 'Executive summary with category & payment-method tables',
  },
];

export function ExportPage() {
  const { user } = useAuth();
  const now = new Date();

  const accountsQuery = useAccounts();
  const categoriesQuery = useCategories();
  const transactionsQuery = useAllTransactions();
  const settingsQuery = useUserSettings();

  const accounts = accountsQuery.data ?? [];
  const categories = categoriesQuery.data ?? [];
  const allTransactions = transactionsQuery.data ?? [];
  const currency = settingsQuery.data?.currency ?? 'INR';
  const dateFormat = settingsQuery.data?.date_format ?? 'DD/MM/YYYY';

  const [exportType, setExportType] = useState<StatementExportType>('monthly');
  const [monthIndex, setMonthIndex] = useState(now.getMonth());
  const [year, setYear] = useState(now.getFullYear());
  const [singleDate, setSingleDate] = useState(todayIso());
  const [customStart, setCustomStart] = useState(
    getMonthRange(now.getFullYear(), now.getMonth()).start
  );
  const [customEnd, setCustomEnd] = useState(
    getMonthRange(now.getFullYear(), now.getMonth()).end
  );
  const [accountId, setAccountId] = useState<string>('all');
  const [categoryId, setCategoryId] = useState<string>('all');

  const { startDate, endDate, title, pdfFilename } = useMemo(() => {
    if (exportType === 'monthly') {
      const r = getMonthRange(year, monthIndex);
      const monthLabel = format(new Date(year, monthIndex, 1), 'MMMM_yyyy');
      const monthTitle = format(new Date(year, monthIndex, 1), 'MMMM yyyy');
      return {
        startDate: r.start,
        endDate: r.end,
        title: `Monthly Statement — ${monthTitle}`,
        pdfFilename: `Expense_Statement_${monthLabel}.pdf`,
      };
    }

    if (exportType === 'daily') {
      const dLabel = singleDate.split('-').reverse().join('-');
      return {
        startDate: singleDate,
        endDate: singleDate,
        title: `Daily Statement — ${formatDisplayDate(singleDate, dateFormat)}`,
        pdfFilename: `Daily_Statement_${dLabel}.pdf`,
      };
    }

    const s = customStart <= customEnd ? customStart : customEnd;
    const e = customStart <= customEnd ? customEnd : customStart;
    const sSlug = s.split('-').reverse().join('-');
    const eSlug = e.split('-').reverse().join('-');
    const selectedAccName =
      accountId === 'all'
        ? 'All_Accounts'
        : (accounts.find((a) => a.id === accountId)?.name ?? 'Account').replace(
            /\s+/g,
            '_'
          );

    const titleMap: Record<StatementExportType, string> = {
      monthly: 'Monthly Statement',
      custom: 'Custom Statement',
      daily: 'Daily Statement',
      account: `Account Statement — ${selectedAccName.replace(/_/g, ' ')}`,
      category: 'Category-wise Statement',
      summary: 'Income & Expense Summary',
    };

    return {
      startDate: s,
      endDate: e,
      title: titleMap[exportType],
      pdfFilename:
        exportType === 'account'
          ? `${selectedAccName}_Statement_${sSlug}_to_${eSlug}.pdf`
          : `Custom_Statement_${sSlug}_to_${eSlug}.pdf`,
    };
  }, [exportType, year, monthIndex, singleDate, customStart, customEnd, accountId, accounts, dateFormat]);

  // Exact reconciled preview metrics using the same central service
  const filteredTransactions = useMemo(() => {
    let list = filterTransactionsByAccount(allTransactions, accountId).filter(
      (tx) => tx.date >= startDate && tx.date <= endDate
    );
    if (categoryId !== 'all') {
      list = list.filter((tx) => tx.category_id === categoryId);
    }
    return list;
  }, [allTransactions, accountId, categoryId, startDate, endDate]);

  const reconciliation = useMemo(() => {
    const openingPaise = calculateOpeningBalancePaise(
      accounts,
      allTransactions,
      startDate,
      accountId
    );
    const closingPaise = calculateBalanceAsOfPaise(
      accounts,
      allTransactions,
      endDate,
      accountId
    );
    const { totalCreditedPaise, totalSpentPaise } =
      calculateIncomeAndExpenseTotalsPaise(
        allTransactions,
        startDate,
        endDate,
        accountId
      );
    return {
      openingPaise,
      closingPaise,
      totalCreditedPaise,
      totalSpentPaise,
      netChangePaise: closingPaise - openingPaise,
    };
  }, [accounts, allTransactions, startDate, endDate, accountId]);

  const monthNames = Array.from({ length: 12 }, (_, idx) =>
    format(new Date(2026, idx, 1), 'MMMM')
  );
  const yearOptions = Array.from({ length: 8 }, (_, idx) => now.getFullYear() - 5 + idx);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Export Statements</h1>
        <p className="text-sm text-muted-foreground">
          Generate bank-style A4 PDF statements, CSV spreadsheets, and Excel workbooks
          directly in your browser.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Configuration Panel */}
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>Statement Configuration</CardTitle>
            <CardDescription>
              Choose your report type, date range, account scope, and format.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {EXPORT_TYPES.map((item) => (
                <button
                  key={item.value}
                  type="button"
                  onClick={() => setExportType(item.value)}
                  className={cn(
                    'rounded-xl border p-3 text-left transition-colors',
                    exportType === item.value
                      ? 'border-primary bg-primary/5 ring-1 ring-primary'
                      : 'hover:bg-accent/50'
                  )}
                >
                  <p className="text-sm font-semibold">{item.label}</p>
                  <p className="text-xs text-muted-foreground mt-0.5">{item.desc}</p>
                </button>
              ))}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t">
              {exportType === 'monthly' && (
                <>
                  <div className="space-y-1.5">
                    <Label>Month</Label>
                    <Select
                      value={monthIndex}
                      onChange={(e) => setMonthIndex(Number(e.target.value))}
                    >
                      {monthNames.map((m, i) => (
                        <option key={m} value={i}>
                          {m}
                        </option>
                      ))}
                    </Select>
                  </div>
                  <div className="space-y-1.5">
                    <Label>Year</Label>
                    <Select
                      value={year}
                      onChange={(e) => setYear(Number(e.target.value))}
                    >
                      {yearOptions.map((y) => (
                        <option key={y} value={y}>
                          {y}
                        </option>
                      ))}
                    </Select>
                  </div>
                </>
              )}

              {exportType === 'daily' && (
                <div className="space-y-1.5 sm:col-span-2">
                  <Label>Select Date</Label>
                  <Input
                    type="date"
                    value={singleDate}
                    onChange={(e) => setSingleDate(e.target.value)}
                  />
                </div>
              )}

              {exportType !== 'monthly' && exportType !== 'daily' && (
                <>
                  <div className="space-y-1.5">
                    <Label>From Date</Label>
                    <Input
                      type="date"
                      value={customStart}
                      onChange={(e) => setCustomStart(e.target.value)}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label>To Date</Label>
                    <Input
                      type="date"
                      value={customEnd}
                      onChange={(e) => setCustomEnd(e.target.value)}
                    />
                  </div>
                </>
              )}

              <div className="space-y-1.5">
                <Label>Account Scope</Label>
                <Select
                  value={accountId}
                  onChange={(e) => setAccountId(e.target.value)}
                >
                  <option value="all">All Accounts (Combined)</option>
                  {accounts.map((acc) => (
                    <option key={acc.id} value={acc.id}>
                      {acc.name}
                    </option>
                  ))}
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label>Category Filter</Label>
                <Select
                  value={categoryId}
                  onChange={(e) => setCategoryId(e.target.value)}
                >
                  <option value="all">All Categories</option>
                  {categories.map((cat) => (
                    <option key={cat.id} value={cat.id}>
                      {cat.name} ({cat.type})
                    </option>
                  ))}
                </Select>
              </div>
            </div>

            <div className="flex flex-wrap gap-3 pt-2">
              <Button
                onClick={() =>
                  generatePdfStatement({
                    exportType,
                    title,
                    startDate,
                    endDate,
                    accountId,
                    categoryId,
                    accounts,
                    categories,
                    allTransactions,
                    currency,
                    dateFormat,
                    userEmail: user?.email,
                    filename: pdfFilename,
                  })
                }
              >
                <FileText className="h-4 w-4" />
                Download PDF Statement
              </Button>

              <Button
                variant="outline"
                onClick={() =>
                  exportService.downloadCsv(
                    filteredTransactions,
                    accounts,
                    categories,
                    pdfFilename.replace(/\.pdf$/, '.csv')
                  )
                }
              >
                <Download className="h-4 w-4" />
                Download CSV
              </Button>

              <Button
                variant="outline"
                onClick={() =>
                  exportService.downloadExcel(
                    filteredTransactions,
                    accounts,
                    categories,
                    pdfFilename.replace(/\.pdf$/, '.xlsx')
                  )
                }
              >
                <FileSpreadsheet className="h-4 w-4" />
                Download Excel (.xlsx)
              </Button>
            </div>
          </CardContent>
        </Card>

        {/* Live Reconciled Summary Preview */}
        <Card>
          <CardHeader>
            <CardTitle>Reconciled Statement Preview</CardTitle>
            <CardDescription>
              Balances match your live Calendar & Accounts calculations.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            <div className="rounded-lg bg-muted/50 p-3 space-y-1">
              <p className="text-xs text-muted-foreground">Filename</p>
              <p className="font-mono text-xs break-all font-medium">{pdfFilename}</p>
            </div>

            <div className="divide-y">
              <div className="py-2 flex justify-between">
                <span className="text-muted-foreground">Opening Balance</span>
                <span className="font-semibold tabular-nums">
                  {formatCurrencyFromPaise(reconciliation.openingPaise, { currency })}
                </span>
              </div>
              <div className="py-2 flex justify-between">
                <span className="text-muted-foreground">Total Credited</span>
                <span className="font-semibold text-income tabular-nums">
                  {formatCurrencyFromPaise(reconciliation.totalCreditedPaise, {
                    currency,
                    showSign: true,
                  })}
                </span>
              </div>
              <div className="py-2 flex justify-between">
                <span className="text-muted-foreground">Total Spent</span>
                <span className="font-semibold text-expense tabular-nums">
                  {formatCurrencyFromPaise(-reconciliation.totalSpentPaise, {
                    currency,
                  })}
                </span>
              </div>
              <div className="py-2 flex justify-between">
                <span className="text-muted-foreground">Net Change</span>
                <span
                  className={cn(
                    'font-semibold tabular-nums',
                    reconciliation.netChangePaise >= 0 ? 'text-income' : 'text-expense'
                  )}
                >
                  {formatCurrencyFromPaise(reconciliation.netChangePaise, {
                    currency,
                    showSign: true,
                  })}
                </span>
              </div>
              <div className="py-2.5 flex justify-between font-bold">
                <span>Closing Balance</span>
                <span className="tabular-nums">
                  {formatCurrencyFromPaise(reconciliation.closingPaise, { currency })}
                </span>
              </div>
              <div className="py-2 flex justify-between text-xs text-muted-foreground">
                <span>Included Transactions</span>
                <span>{filteredTransactions.length}</span>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
