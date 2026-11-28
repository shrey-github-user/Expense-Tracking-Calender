import { describe, expect, it } from 'vitest';
import type { Account, Category, Transaction } from '@/types';
import {
  buildDailySummaryMap,
  calculateBalanceAsOfPaise,
  calculateIncomeAndExpenseTotalsPaise,
  calculateOpeningBalancePaise,
  calculatePeriodSummary,
  groupTransactionsByCategory,
} from '@/utils/calculations';
import { formatCurrencyFromPaise, fromPaise, toPaise } from '@/utils/currency';

const mockAccounts: Account[] = [
  {
    id: 'acc-bank',
    user_id: 'user-1',
    name: 'HDFC Bank',
    account_type: 'bank_account',
    opening_balance: 10000,
    opening_balance_date: '2026-10-01',
    currency: 'INR',
    is_archived: false,
    created_at: '2026-10-01T00:00:00Z',
    updated_at: '2026-10-01T00:00:00Z',
  },
  {
    id: 'acc-cc',
    user_id: 'user-1',
    name: 'ICICI Credit Card',
    account_type: 'credit_card',
    opening_balance: 0,
    opening_balance_date: '2026-10-01',
    currency: 'INR',
    is_archived: false,
    created_at: '2026-10-01T00:00:00Z',
    updated_at: '2026-10-01T00:00:00Z',
  },
];

const mockCategories: Category[] = [
  {
    id: 'cat-food',
    user_id: 'user-1',
    name: 'Food',
    type: 'expense',
    icon: 'utensils',
    color: '#ef4444',
    is_default: true,
    created_at: '',
  },
  {
    id: 'cat-salary',
    user_id: 'user-1',
    name: 'Salary',
    type: 'income',
    icon: 'briefcase',
    color: '#16a34a',
    is_default: true,
    created_at: '',
  },
];

const mockTransactions: Transaction[] = [
  // Historical transaction in October
  {
    id: 'tx-1',
    user_id: 'user-1',
    account_id: 'acc-bank',
    date: '2026-10-15',
    description: 'October Salary',
    amount: 50000,
    type: 'income',
    category_id: 'cat-salary',
    payment_method: 'Bank Transfer',
    notes: '',
    reference_id: 'SALOCT',
    import_batch_id: null,
    is_transfer: false,
    transfer_group_id: null,
    counterparty_account_id: null,
    created_at: '2026-10-15T10:00:00Z',
    updated_at: '2026-10-15T10:00:00Z',
  },
  // November Food x3 on same day
  {
    id: 'tx-2',
    user_id: 'user-1',
    account_id: 'acc-bank',
    date: '2026-11-16',
    description: 'Lunch',
    amount: 250.5,
    type: 'expense',
    category_id: 'cat-food',
    payment_method: 'UPI',
    notes: '',
    reference_id: null,
    import_batch_id: null,
    is_transfer: false,
    transfer_group_id: null,
    counterparty_account_id: null,
    created_at: '2026-11-16T13:00:00Z',
    updated_at: '2026-11-16T13:00:00Z',
  },
  {
    id: 'tx-3',
    user_id: 'user-1',
    account_id: 'acc-cc',
    date: '2026-11-16',
    description: 'Dinner',
    amount: 400.25,
    type: 'expense',
    category_id: 'cat-food',
    payment_method: 'Credit Card',
    notes: '',
    reference_id: null,
    import_batch_id: null,
    is_transfer: false,
    transfer_group_id: null,
    counterparty_account_id: null,
    created_at: '2026-11-16T20:00:00Z',
    updated_at: '2026-11-16T20:00:00Z',
  },
  // Credit card bill payment (linked transfer: must NOT inflate income/expense)
  {
    id: 'tx-4a',
    user_id: 'user-1',
    account_id: 'acc-bank',
    counterparty_account_id: 'acc-cc',
    date: '2026-11-20',
    description: 'Credit Card Payment',
    amount: 400.25,
    type: 'expense',
    category_id: null,
    payment_method: 'Net Banking',
    notes: '',
    reference_id: null,
    import_batch_id: null,
    is_transfer: true,
    transfer_group_id: 'grp-1',
    created_at: '2026-11-20T09:00:00Z',
    updated_at: '2026-11-20T09:00:00Z',
  },
  {
    id: 'tx-4b',
    user_id: 'user-1',
    account_id: 'acc-cc',
    counterparty_account_id: 'acc-bank',
    date: '2026-11-20',
    description: 'Credit Card Payment',
    amount: 400.25,
    type: 'income',
    category_id: null,
    payment_method: 'Net Banking',
    notes: '',
    reference_id: null,
    import_batch_id: null,
    is_transfer: true,
    transfer_group_id: 'grp-1',
    created_at: '2026-11-20T09:00:00Z',
    updated_at: '2026-11-20T09:00:00Z',
  },
];

describe('Monetary precision utilities', () => {
  it('converts decimal rupees to exact integer paise without floating-point drift', () => {
    expect(toPaise(19.99)).toBe(1999);
    expect(toPaise('0.1') + toPaise('0.2')).toBe(30);
    expect(fromPaise(toPaise('0.1') + toPaise('0.2'))).toBe(0.3);
    expect(formatCurrencyFromPaise(125050, { currency: 'INR' })).toBe('₹1,250.50');
  });
});

describe('Financial balance & transfer reconciliation', () => {
  it('calculates historical opening balance accurately before November', () => {
    // 10,000 opening + 50,000 Oct salary = 60,000
    const openPaise = calculateOpeningBalancePaise(
      mockAccounts,
      mockTransactions,
      '2026-11-01',
      'all'
    );
    expect(fromPaise(openPaise)).toBe(60000);
  });

  it('excludes internal transfers and credit card repayments from income/expense totals', () => {
    const totals = calculateIncomeAndExpenseTotalsPaise(
      mockTransactions,
      '2026-11-01',
      '2026-11-30',
      'all'
    );
    // Only 250.50 + 400.25 = 650.75 should be spent; transfer of 400.25 must be excluded
    expect(fromPaise(totals.totalSpentPaise)).toBe(650.75);
    expect(fromPaise(totals.totalCreditedPaise)).toBe(0);
  });

  it('tracks individual account balances and credit card liability repayment accurately', () => {
    const bankBal = calculateBalanceAsOfPaise(
      mockAccounts,
      mockTransactions,
      '2026-11-30',
      'acc-bank'
    );
    const ccBal = calculateBalanceAsOfPaise(
      mockAccounts,
      mockTransactions,
      '2026-11-30',
      'acc-cc'
    );
    const combined = calculateBalanceAsOfPaise(
      mockAccounts,
      mockTransactions,
      '2026-11-30',
      'all'
    );

    // Bank: 10000 + 50000 - 250.50 - 400.25 = 59349.25
    expect(fromPaise(bankBal)).toBe(59349.25);
    // Credit card: 0 - 400.25 (dinner) + 400.25 (repayment) = 0
    expect(fromPaise(ccBal)).toBe(0);
    // Combined: 60000 - 650.75 = 59349.25
    expect(fromPaise(combined)).toBe(59349.25);
  });

  it('ensures next day opening balance equals previous day closing balance', () => {
    const dailyMap = buildDailySummaryMap(
      mockAccounts,
      mockTransactions,
      '2026-11-15',
      '2026-11-17',
      'all'
    );
    const d15 = dailyMap.get('2026-11-15')!;
    const d16 = dailyMap.get('2026-11-16')!;
    const d17 = dailyMap.get('2026-11-17')!;

    expect(d16.openingBalancePaise).toBe(d15.closingBalancePaise);
    expect(d17.openingBalancePaise).toBe(d16.closingBalancePaise);
    expect(fromPaise(d16.totalSpentPaise)).toBe(650.75);
  });

  it('groups multiple same-day transactions under a single category with combined total', () => {
    const nov16Txs = mockTransactions.filter((t) => t.date === '2026-11-16');
    const grouped = groupTransactionsByCategory(nov16Txs, mockCategories);
    expect(grouped).toHaveLength(1);
    expect(grouped[0].categoryName).toBe('Food');
    expect(grouped[0].transactions).toHaveLength(2);
    expect(fromPaise(grouped[0].totalPaise)).toBe(650.75);
  });

  it('reconciles monthly summary opening + net change = closing balance', () => {
    const summary = calculatePeriodSummary(
      mockAccounts,
      mockTransactions,
      '2026-11-01',
      '2026-11-30',
      '2026-11-30',
      'all'
    );
    expect(summary.openingBalancePaise + summary.netChangePaise).toBe(
      summary.closingBalancePaise
    );
  });
});
