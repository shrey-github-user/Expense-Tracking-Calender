import { describe, expect, it } from 'vitest';
import type { Category, Transaction } from '@/types';
import { suggestCategory } from '@/utils/categorizer';
import { parseFlexibleDate } from '@/utils/date';
import { detectDuplicateTransaction, findDuplicatesInRows } from '@/utils/duplicateDetection';
import { backupService } from '@/services/backupService';

const sampleCategories: Category[] = [
  { id: 'c-food', user_id: 'u1', name: 'Food', type: 'expense', icon: 'utensils', color: '#ef4444', is_default: true, created_at: '' },
  { id: 'c-travel', user_id: 'u1', name: 'Travel', type: 'expense', icon: 'car', color: '#3b82f6', is_default: true, created_at: '' },
  { id: 'c-fuel', user_id: 'u1', name: 'Fuel', type: 'expense', icon: 'fuel', color: '#eab308', is_default: true, created_at: '' },
  { id: 'c-shop', user_id: 'u1', name: 'Shopping', type: 'expense', icon: 'shopping-bag', color: '#ec4899', is_default: true, created_at: '' },
  { id: 'c-bills', user_id: 'u1', name: 'Bills & Utilities', type: 'expense', icon: 'zap', color: '#06b6d4', is_default: true, created_at: '' },
  { id: 'c-misc', user_id: 'u1', name: 'Miscellaneous', type: 'expense', icon: 'layers', color: '#64748b', is_default: true, created_at: '' },
  { id: 'c-sal', user_id: 'u1', name: 'Salary', type: 'income', icon: 'briefcase', color: '#16a34a', is_default: true, created_at: '' },
];

describe('Statement date parsing & categorisation', () => {
  it('parses Indian DD/MM/YYYY, DD-MMM-YYYY, ISO, and Excel serial dates', () => {
    expect(parseFlexibleDate('16/11/2026')).toBe('2026-11-16');
    expect(parseFlexibleDate('16-Nov-2026')).toBe('2026-11-16');
    expect(parseFlexibleDate('2026-11-16')).toBe('2026-11-16');
    expect(parseFlexibleDate(46342)).toBe('2026-11-16');
  });

  it('categorizes common Indian merchants and respects learned user overrides', () => {
    expect(suggestCategory('UPI/ZOMATO ORDER', 'expense', sampleCategories).categoryName).toBe('Food');
    expect(suggestCategory('UBER TRIP BLR', 'expense', sampleCategories).categoryName).toBe('Travel');
    expect(suggestCategory('INDIAN OIL PETROL PUMP', 'expense', sampleCategories).categoryName).toBe('Fuel');
    expect(suggestCategory('AMAZON PAY INDIA', 'expense', sampleCategories).categoryName).toBe('Shopping');
    expect(suggestCategory('BESCOM ELECTRICITY BILL', 'expense', sampleCategories).categoryName).toBe('Bills & Utilities');

    // Learned override takes priority over built-in rules
    const learned = { 'local kirana': 'c-food' };
    expect(
      suggestCategory('UPI/LOCAL KIRANA STORE', 'expense', sampleCategories, learned).categoryId
    ).toBe('c-food');
  });
});

describe('Duplicate detection', () => {
  const existing: Transaction[] = [
    {
      id: 't1',
      user_id: 'u1',
      account_id: 'a1',
      date: '2026-11-10',
      description: 'UPI-SWIGGY-ORDER',
      amount: 450,
      type: 'expense',
      category_id: 'c-food',
      payment_method: 'UPI',
      notes: '',
      reference_id: 'UTR99887766',
      import_batch_id: null,
      is_transfer: false,
      transfer_group_id: null,
      counterparty_account_id: null,
      created_at: '',
      updated_at: '',
    },
  ];

  it('detects duplicate by exact reference_id or matching date + amount + type', () => {
    const refDup = detectDuplicateTransaction(
      {
        date: '2026-11-11',
        amount: 450,
        description: 'SWIGGY',
        referenceId: 'UTR99887766',
        type: 'expense',
      },
      existing
    );
    expect(refDup.isDuplicate).toBe(true);

    const amtDup = detectDuplicateTransaction(
      {
        date: '2026-11-10',
        amount: 450,
        description: 'SWIGGY ORDER',
        type: 'expense',
      },
      existing
    );
    expect(amtDup.isDuplicate).toBe(true);

    const unique = detectDuplicateTransaction(
      {
        date: '2026-11-10',
        amount: 550,
        description: 'BLINKIT',
        type: 'expense',
      },
      existing
    );
    expect(unique.isDuplicate).toBe(false);
  });

  it('detects intra-batch duplicates within the same uploaded statement', () => {
    const results = findDuplicatesInRows(
      [
        { date: '2026-11-12', amount: 100, description: 'METRO', type: 'expense' },
        { date: '2026-11-12', amount: 100, description: 'METRO', type: 'expense' },
      ],
      []
    );
    expect(results[0].isDuplicate).toBe(false);
    expect(results[1].isDuplicate).toBe(true);
  });
});

describe('Backup validation', () => {
  it('validates valid backup JSON and rejects malformed payloads', () => {
    const valid = backupService.validateBackupFile({
      version: '1.0',
      exportedAt: '2026-11-29T00:00:00Z',
      accounts: [
        { id: 'a1', name: 'Bank', account_type: 'bank_account', opening_balance: 100, opening_balance_date: '2026-01-01' },
      ],
      categories: [
        { id: 'c1', name: 'Food', type: 'expense' },
      ],
      transactions: [
        { date: '2026-11-01', description: 'Coffee', amount: 50, type: 'expense' },
      ],
    });
    expect(valid.accounts).toHaveLength(1);
    expect(valid.transactions).toHaveLength(1);

    expect(() => backupService.validateBackupFile({ foo: 'bar' })).toThrow();
  });
});
