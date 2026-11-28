import Papa from 'papaparse';
import * as XLSX from 'xlsx';
import type { Account, Category, Transaction } from '@/types';

function triggerDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function buildExportRows(
  transactions: Transaction[],
  accounts: Account[],
  categories: Category[]
) {
  const accountMap = new Map(accounts.map((a) => [a.id, a.name]));
  const categoryMap = new Map(categories.map((c) => [c.id, c.name]));

  return transactions.map((tx) => ({
    Date: tx.date,
    Description: tx.description,
    Type: tx.is_transfer
      ? tx.type === 'income'
        ? 'Transfer In'
        : 'Transfer Out'
      : tx.type === 'income'
        ? 'Income'
        : 'Expense',
    Category: tx.is_transfer
      ? 'Internal Transfer'
      : tx.category_id
        ? categoryMap.get(tx.category_id) ?? 'Uncategorized'
        : 'Uncategorized',
    Account: tx.account_id ? accountMap.get(tx.account_id) ?? 'Unassigned' : 'Unassigned',
    Amount: Number(tx.amount),
    PaymentMethod: tx.payment_method,
    ReferenceID: tx.reference_id ?? '',
    Notes: tx.notes ?? '',
  }));
}

export const exportService = {
  downloadCsv(
    transactions: Transaction[],
    accounts: Account[],
    categories: Category[],
    filename: string
  ) {
    const rows = buildExportRows(transactions, accounts, categories);
    const csv = Papa.unparse(rows);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    triggerDownload(blob, filename);
  },

  downloadExcel(
    transactions: Transaction[],
    accounts: Account[],
    categories: Category[],
    filename: string
  ) {
    const rows = buildExportRows(transactions, accounts, categories);
    const worksheet = XLSX.utils.json_to_sheet(rows);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, 'Transactions');
    const wbOut = XLSX.write(workbook, { bookType: 'xlsx', type: 'array' });
    const blob = new Blob([wbOut], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    });
    triggerDownload(blob, filename);
  },

  downloadJson(data: unknown, filename: string) {
    const json = JSON.stringify(data, null, 2);
    const blob = new Blob([json], { type: 'application/json;charset=utf-8;' });
    triggerDownload(blob, filename);
  },
};
