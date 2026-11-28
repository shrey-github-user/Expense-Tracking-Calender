import type {
  Account,
  AccountBalanceSummary,
  Category,
  CategoryGroupSummary,
  DailySummary,
  MonthlySummary,
  Transaction,
} from '@/types';
import { toPaise } from './currency';

/**
 * Filter transactions by accountId ('all' keeps everything).
 */
export function filterTransactionsByAccount(
  transactions: Transaction[],
  accountId: string | 'all'
): Transaction[] {
  if (!accountId || accountId === 'all') return transactions;
  return transactions.filter((t) => t.account_id === accountId);
}

/**
 * Returns net signed balance impact in paise of a transaction for balance calculation.
 * Note: transfers DO affect individual account balances (+ on receiving account, - on sending account),
 * and cancel out to 0 across all accounts when both sides are present.
 */
export function getSignedBalanceDeltaPaise(tx: Transaction): number {
  const amt = toPaise(tx.amount);
  return tx.type === 'income' ? amt : -amt;
}

/**
 * Calculates opening balance in paise at the start of `startDate` (i.e. all activity strictly before `startDate`).
 */
export function calculateOpeningBalancePaise(
  accounts: Account[],
  transactions: Transaction[],
  startDate: string,
  accountId: string | 'all' = 'all'
): number {
  const targetAccounts =
    accountId === 'all'
      ? accounts
      : accounts.filter((a) => a.id === accountId);

  const baseOpeningPaise = targetAccounts.reduce(
    (sum, acc) => sum + toPaise(acc.opening_balance),
    0
  );

  const relevantTx = filterTransactionsByAccount(transactions, accountId).filter(
    (tx) => tx.date < startDate
  );

  const historicalDeltaPaise = relevantTx.reduce(
    (sum, tx) => sum + getSignedBalanceDeltaPaise(tx),
    0
  );

  return baseOpeningPaise + historicalDeltaPaise;
}

/**
 * Calculates balance up to and including `asOfDate`.
 */
export function calculateBalanceAsOfPaise(
  accounts: Account[],
  transactions: Transaction[],
  asOfDate: string,
  accountId: string | 'all' = 'all'
): number {
  const targetAccounts =
    accountId === 'all'
      ? accounts
      : accounts.filter((a) => a.id === accountId);

  const baseOpeningPaise = targetAccounts.reduce(
    (sum, acc) => sum + toPaise(acc.opening_balance),
    0
  );

  const relevantTx = filterTransactionsByAccount(transactions, accountId).filter(
    (tx) => tx.date <= asOfDate
  );

  const deltaPaise = relevantTx.reduce(
    (sum, tx) => sum + getSignedBalanceDeltaPaise(tx),
    0
  );

  return baseOpeningPaise + deltaPaise;
}

/**
 * Computes period income and expense totals in paise, EXCLUDING internal transfers
 * so transfers and credit card repayments never inflate income/expenses.
 */
export function calculateIncomeAndExpenseTotalsPaise(
  transactions: Transaction[],
  startDate: string,
  endDate: string,
  accountId: string | 'all' = 'all'
): { totalCreditedPaise: number; totalSpentPaise: number; netIncomeExpensePaise: number } {
  const filtered = filterTransactionsByAccount(transactions, accountId).filter(
    (tx) => tx.date >= startDate && tx.date <= endDate && !tx.is_transfer
  );

  let totalCreditedPaise = 0;
  let totalSpentPaise = 0;

  for (const tx of filtered) {
    const amt = toPaise(tx.amount);
    if (tx.type === 'income') {
      totalCreditedPaise += amt;
    } else {
      totalSpentPaise += amt;
    }
  }

  return {
    totalCreditedPaise,
    totalSpentPaise,
    netIncomeExpensePaise: totalCreditedPaise - totalSpentPaise,
  };
}

/**
 * Computes comprehensive summary for a month or custom date range,
 * including per-account balances and combined balances.
 */
export function calculatePeriodSummary(
  accounts: Account[],
  transactions: Transaction[],
  startDate: string,
  endDate: string,
  asOfDate: string,
  selectedAccountId: string | 'all' = 'all'
): MonthlySummary {
  const openingBalancePaise = calculateOpeningBalancePaise(
    accounts,
    transactions,
    startDate,
    selectedAccountId
  );

  const currentBalancePaise = calculateBalanceAsOfPaise(
    accounts,
    transactions,
    asOfDate,
    selectedAccountId
  );

  const closingBalancePaise = calculateBalanceAsOfPaise(
    accounts,
    transactions,
    endDate,
    selectedAccountId
  );

  const { totalCreditedPaise, totalSpentPaise } = calculateIncomeAndExpenseTotalsPaise(
    transactions,
    startDate,
    endDate,
    selectedAccountId
  );

  // Net balance change across the period (includes transfers for single-account view)
  const periodTxsForNet = filterTransactionsByAccount(transactions, selectedAccountId).filter(
    (tx) => tx.date >= startDate && tx.date <= endDate
  );
  const netChangePaise = periodTxsForNet.reduce(
    (sum, tx) => sum + getSignedBalanceDeltaPaise(tx),
    0
  );

  const accountBalances: AccountBalanceSummary[] = accounts.map((acc) => {
    const accOpening = calculateOpeningBalancePaise([acc], transactions, startDate, acc.id);
    const accCurrent = calculateBalanceAsOfPaise([acc], transactions, asOfDate, acc.id);
    const accPeriodTxs = transactions.filter(
      (tx) => tx.account_id === acc.id && tx.date >= startDate && tx.date <= endDate
    );
    let periodCreditsPaise = 0;
    let periodDebitsPaise = 0;
    for (const tx of accPeriodTxs) {
      const amt = toPaise(tx.amount);
      if (tx.type === 'income') periodCreditsPaise += amt;
      else periodDebitsPaise += amt;
    }

    return {
      account: acc,
      openingBalancePaise: accOpening,
      periodCreditsPaise,
      periodDebitsPaise,
      currentBalancePaise: accCurrent,
    };
  });

  return {
    openingBalancePaise,
    currentBalancePaise,
    closingBalancePaise,
    totalSpentPaise,
    totalCreditedPaise,
    netChangePaise,
    accountBalances,
  };
}

/**
 * Builds day-by-day map for a month/range ensuring:
 * Closing Balance(day N) = Opening Balance(day N) + Credits - Debits
 * Opening Balance(day N+1) = Closing Balance(day N)
 */
export function buildDailySummaryMap(
  accounts: Account[],
  transactions: Transaction[],
  startDate: string,
  endDate: string,
  accountId: string | 'all' = 'all'
): Map<string, DailySummary> {
  const map = new Map<string, DailySummary>();
  const scoped = filterTransactionsByAccount(transactions, accountId).filter(
    (tx) => tx.date >= startDate && tx.date <= endDate
  );

  // Group transactions by date
  const byDate = new Map<string, Transaction[]>();
  for (const tx of scoped) {
    const list = byDate.get(tx.date) ?? [];
    list.push(tx);
    byDate.set(tx.date, list);
  }

  // Generate consecutive dates between startDate and endDate
  const start = new Date(`${startDate}T00:00:00`);
  const end = new Date(`${endDate}T00:00:00`);
  let runningOpening = calculateOpeningBalancePaise(
    accounts,
    transactions,
    startDate,
    accountId
  );

  const cursor = new Date(start);
  while (cursor <= end) {
    const yyyy = cursor.getFullYear();
    const mm = String(cursor.getMonth() + 1).padStart(2, '0');
    const dd = String(cursor.getDate()).padStart(2, '0');
    const iso = `${yyyy}-${mm}-${dd}`;

    const dayTxs = byDate.get(iso) ?? [];
    let totalCreditedPaise = 0;
    let totalSpentPaise = 0;
    let balanceDeltaPaise = 0;

    for (const tx of dayTxs) {
      const amt = toPaise(tx.amount);
      balanceDeltaPaise += tx.type === 'income' ? amt : -amt;
      if (!tx.is_transfer) {
        if (tx.type === 'income') totalCreditedPaise += amt;
        else totalSpentPaise += amt;
      }
    }

    const closingBalancePaise = runningOpening + balanceDeltaPaise;
    map.set(iso, {
      date: iso,
      openingBalancePaise: runningOpening,
      totalCreditedPaise,
      totalSpentPaise,
      netChangePaise: totalCreditedPaise - totalSpentPaise,
      closingBalancePaise,
      transactionCount: dayTxs.length,
      transactions: dayTxs,
    });

    runningOpening = closingBalancePaise;
    cursor.setDate(cursor.getDate() + 1);
  }

  return map;
}

/**
 * Groups transactions for a day or report by Category, keeping income and expense distinct.
 */
export function groupTransactionsByCategory(
  transactions: Transaction[],
  categories: Category[],
  options?: { includeTransfers?: boolean }
): CategoryGroupSummary[] {
  const includeTransfers = options?.includeTransfers ?? false;
  const categoryMap = new Map(categories.map((c) => [c.id, c]));
  const groups = new Map<string, CategoryGroupSummary>();

  for (const tx of transactions) {
    if (!includeTransfers && tx.is_transfer) continue;

    const cat = tx.category_id ? categoryMap.get(tx.category_id) : undefined;
    const key = tx.is_transfer
      ? `transfer-${tx.type}`
      : `${tx.type}-${cat?.id ?? 'uncategorized'}`;

    let group = groups.get(key);
    if (!group) {
      group = {
        categoryId: cat?.id ?? null,
        categoryName: tx.is_transfer
          ? tx.type === 'income'
            ? 'Transfer In'
            : 'Transfer Out'
          : cat?.name ?? (tx.type === 'income' ? 'Other Income' : 'Uncategorized'),
        categoryColor: tx.is_transfer
          ? '#6366f1'
          : cat?.color ?? (tx.type === 'income' ? '#16a34a' : '#64748b'),
        categoryIcon: tx.is_transfer ? 'arrow-left-right' : cat?.icon ?? 'tag',
        type: tx.type,
        totalPaise: 0,
        transactions: [],
      };
      groups.set(key, group);
    }

    group.totalPaise += toPaise(tx.amount);
    group.transactions.push(tx);
  }

  return Array.from(groups.values()).sort((a, b) => {
    if (a.type !== b.type) return a.type === 'expense' ? -1 : 1;
    return b.totalPaise - a.totalPaise;
  });
}
