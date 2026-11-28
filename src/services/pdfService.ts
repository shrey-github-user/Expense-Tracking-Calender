import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import type { Account, Category, Transaction } from '@/types';
import { formatDisplayDate } from '@/utils/date';
import {
  formatPdfCurrencyFromPaise,
  toPaise,
} from '@/utils/currency';
import {
  calculateBalanceAsOfPaise,
  calculateIncomeAndExpenseTotalsPaise,
  calculateOpeningBalancePaise,
  filterTransactionsByAccount,
  groupTransactionsByCategory,
} from '@/utils/calculations';

export type StatementExportType =
  | 'monthly'
  | 'custom'
  | 'daily'
  | 'account'
  | 'category'
  | 'summary';

export interface PdfStatementOptions {
  exportType: StatementExportType;
  title: string;
  startDate: string;
  endDate: string;
  accountId: string | 'all';
  categoryId?: string | 'all';
  accounts: Account[];
  categories: Category[];
  allTransactions: Transaction[];
  currency?: string;
  dateFormat?: 'DD/MM/YYYY' | 'MM/DD/YYYY' | 'YYYY-MM-DD';
  userEmail?: string | null;
  filename?: string;
}

export function generatePdfStatement(options: PdfStatementOptions): void {
  const {
    title,
    startDate,
    endDate,
    accountId,
    categoryId = 'all',
    accounts,
    categories,
    allTransactions,
    currency = 'INR',
    dateFormat = 'DD/MM/YYYY',
    userEmail,
    filename,
  } = options;

  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 14;

  const accountMap = new Map(accounts.map((a) => [a.id, a]));
  const categoryMap = new Map(categories.map((c) => [c.id, c]));

  const selectedAccountName =
    accountId === 'all'
      ? 'All Accounts'
      : accountMap.get(accountId)?.name ?? 'Selected Account';

  // Period transactions sorted chronologically
  let periodTxs = filterTransactionsByAccount(allTransactions, accountId)
    .filter((tx) => tx.date >= startDate && tx.date <= endDate)
    .sort((a, b) => a.date.localeCompare(b.date) || a.created_at.localeCompare(b.created_at));

  if (categoryId && categoryId !== 'all') {
    periodTxs = periodTxs.filter((tx) => tx.category_id === categoryId);
  }

  // Exact reconciled balances using centralised calculation utilities
  const openingBalancePaise = calculateOpeningBalancePaise(
    accounts,
    allTransactions,
    startDate,
    accountId
  );
  const closingBalancePaise = calculateBalanceAsOfPaise(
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
  const netChangePaise = closingBalancePaise - openingBalancePaise;

  // -------------------------------------------------------------------------
  // Header Band
  // -------------------------------------------------------------------------
  doc.setFillColor(15, 23, 42); // Slate 900
  doc.rect(0, 0, pageWidth, 34, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(17);
  doc.text('LedgerCal', margin, 13);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(203, 213, 225);
  doc.text('Personal Financial Statement', margin, 19);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(255, 255, 255);
  doc.text(title, pageWidth - margin, 13, { align: 'right' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(203, 213, 225);
  doc.text(
    `Generated: ${formatDisplayDate(new Date().toISOString().slice(0, 10), dateFormat)}`,
    pageWidth - margin,
    19,
    { align: 'right' }
  );
  if (userEmail) {
    doc.text(`Account Holder: ${userEmail}`, pageWidth - margin, 25, {
      align: 'right',
    });
  }
  doc.text(`Account Scope: ${selectedAccountName}`, margin, 25);
  doc.text(
    `Period: ${formatDisplayDate(startDate, dateFormat)} to ${formatDisplayDate(endDate, dateFormat)}`,
    margin,
    30
  );

  // -------------------------------------------------------------------------
  // Financial Summary Cards Grid
  // -------------------------------------------------------------------------
  let cursorY = 42;
  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.text('Financial Summary', margin, cursorY);
  cursorY += 4;

  const summaryItems = [
    {
      label: 'Opening Balance',
      value: formatPdfCurrencyFromPaise(openingBalancePaise, currency),
      color: [15, 23, 42] as [number, number, number],
    },
    {
      label: 'Total Credited',
      value: formatPdfCurrencyFromPaise(totalCreditedPaise, currency, true),
      color: [22, 163, 74] as [number, number, number],
    },
    {
      label: 'Total Spent',
      value: formatPdfCurrencyFromPaise(-totalSpentPaise, currency),
      color: [220, 38, 38] as [number, number, number],
    },
    {
      label: 'Net Change',
      value: formatPdfCurrencyFromPaise(netChangePaise, currency, true),
      color:
        netChangePaise >= 0
          ? ([22, 163, 74] as [number, number, number])
          : ([220, 38, 38] as [number, number, number]),
    },
    {
      label: 'Closing Balance',
      value: formatPdfCurrencyFromPaise(closingBalancePaise, currency),
      color: [15, 23, 42] as [number, number, number],
    },
  ];

  const boxWidth = (pageWidth - margin * 2 - 8) / 5;
  summaryItems.forEach((item, idx) => {
    const x = margin + idx * (boxWidth + 2);
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(226, 232, 240);
    doc.roundedRect(x, cursorY, boxWidth, 16, 1.5, 1.5, 'FD');

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text(item.label, x + 2.5, cursorY + 5.5);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.8);
    doc.setTextColor(...item.color);
    doc.text(item.value, x + 2.5, cursorY + 12.2);
  });

  cursorY += 23;

  // -------------------------------------------------------------------------
  // Transaction Table
  // -------------------------------------------------------------------------
  if (options.exportType !== 'summary') {
    doc.setTextColor(15, 23, 42);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    doc.text(`Transaction Ledger (${periodTxs.length} entries)`, margin, cursorY);
    cursorY += 3;

    const tableBody = periodTxs.map((tx) => {
      const catName = tx.is_transfer
        ? 'Internal Transfer'
        : tx.category_id
          ? categoryMap.get(tx.category_id)?.name ?? 'Uncategorized'
          : 'Uncategorized';
      const typeLabel = tx.is_transfer
        ? tx.type === 'income'
          ? 'Transfer In'
          : 'Transfer Out'
        : tx.type === 'income'
          ? 'Income'
          : 'Expense';
      const amtPaise =
        tx.type === 'income' ? toPaise(tx.amount) : -toPaise(tx.amount);
      return [
        formatDisplayDate(tx.date, dateFormat),
        tx.description,
        catName,
        typeLabel,
        formatPdfCurrencyFromPaise(amtPaise, currency, true),
      ];
    });

    autoTable(doc, {
      startY: cursorY,
      head: [['Date', 'Description', 'Category', 'Type', 'Amount']],
      body:
        tableBody.length > 0
          ? tableBody
          : [['—', 'No transactions recorded in this period', '—', '—', '—']],
      showHead: 'everyPage',
      margin: { left: margin, right: margin, bottom: 18 },
      styles: {
        font: 'helvetica',
        fontSize: 8.5,
        cellPadding: 2.5,
        lineColor: [226, 232, 240],
        lineWidth: 0.1,
        textColor: [30, 41, 59],
      },
      headStyles: {
        fillColor: [241, 245, 249],
        textColor: [15, 23, 42],
        fontStyle: 'bold',
        lineWidth: 0.2,
      },
      alternateRowStyles: {
        fillColor: [250, 251, 252],
      },
      columnStyles: {
        0: { cellWidth: 24 },
        1: { cellWidth: 'auto' },
        2: { cellWidth: 34 },
        3: { cellWidth: 24 },
        4: { cellWidth: 34, halign: 'right', fontStyle: 'bold' },
      },
      didParseCell(data) {
        if (data.section === 'body' && (data.column.index === 3 || data.column.index === 4)) {
          const rawRow = data.row.raw;
          const typeText = Array.isArray(rawRow) ? String(rawRow[3] ?? '') : '';
          if (typeText === 'Income') {
            data.cell.styles.textColor = [22, 163, 74];
          } else if (typeText === 'Expense') {
            data.cell.styles.textColor = [220, 38, 38];
          } else if (typeText.startsWith('Transfer')) {
            data.cell.styles.textColor = [99, 102, 241];
          }
        }
      },
    });

    cursorY = (doc as jsPDF & { lastAutoTable?: { finalY: number } }).lastAutoTable
      ?.finalY
      ? ((doc as jsPDF & { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 10)
      : cursorY + 20;
  }

  // -------------------------------------------------------------------------
  // Breakdown Sections (Expense Categories, Income Categories, Payment Methods)
  // -------------------------------------------------------------------------
  const nonTransferTxs = periodTxs.filter((t) => !t.is_transfer);
  const grouped = groupTransactionsByCategory(nonTransferTxs, categories);
  const expenseGroups = grouped.filter((g) => g.type === 'expense');
  const incomeGroups = grouped.filter((g) => g.type === 'income');

  const paymentMap = new Map<string, { credits: number; debits: number; count: number }>();
  for (const tx of nonTransferTxs) {
    const method = tx.payment_method || 'Other';
    const curr = paymentMap.get(method) ?? { credits: 0, debits: 0, count: 0 };
    const amt = toPaise(tx.amount);
    if (tx.type === 'income') curr.credits += amt;
    else curr.debits += amt;
    curr.count += 1;
    paymentMap.set(method, curr);
  }

  const ensureSpace = (needed: number) => {
    if (cursorY + needed > pageHeight - 20) {
      doc.addPage();
      cursorY = 18;
    }
  };

  if (expenseGroups.length > 0) {
    ensureSpace(35);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.setTextColor(15, 23, 42);
    doc.text('Category-wise Expense Summary', margin, cursorY);
    cursorY += 3;

    autoTable(doc, {
      startY: cursorY,
      head: [['Expense Category', 'Transactions', 'Share', 'Total Spent']],
      body: expenseGroups.map((g) => {
        const share =
          totalSpentPaise > 0
            ? `${((g.totalPaise / totalSpentPaise) * 100).toFixed(1)}%`
            : '0.0%';
        return [
          g.categoryName,
          String(g.transactions.length),
          share,
          formatPdfCurrencyFromPaise(g.totalPaise, currency),
        ];
      }),
      margin: { left: margin, right: margin, bottom: 18 },
      styles: { fontSize: 8.5, cellPadding: 2.2 },
      headStyles: { fillColor: [254, 242, 242], textColor: [153, 27, 27] },
      columnStyles: {
        1: { halign: 'right', cellWidth: 28 },
        2: { halign: 'right', cellWidth: 24 },
        3: { halign: 'right', cellWidth: 38, fontStyle: 'bold', textColor: [220, 38, 38] },
      },
    });
    cursorY =
      (doc as jsPDF & { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 8;
  }

  if (incomeGroups.length > 0) {
    ensureSpace(35);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.setTextColor(15, 23, 42);
    doc.text('Income Category Summary', margin, cursorY);
    cursorY += 3;

    autoTable(doc, {
      startY: cursorY,
      head: [['Income Category', 'Transactions', 'Share', 'Total Credited']],
      body: incomeGroups.map((g) => {
        const share =
          totalCreditedPaise > 0
            ? `${((g.totalPaise / totalCreditedPaise) * 100).toFixed(1)}%`
            : '0.0%';
        return [
          g.categoryName,
          String(g.transactions.length),
          share,
          formatPdfCurrencyFromPaise(g.totalPaise, currency),
        ];
      }),
      margin: { left: margin, right: margin, bottom: 18 },
      styles: { fontSize: 8.5, cellPadding: 2.2 },
      headStyles: { fillColor: [240, 253, 244], textColor: [22, 101, 52] },
      columnStyles: {
        1: { halign: 'right', cellWidth: 28 },
        2: { halign: 'right', cellWidth: 24 },
        3: { halign: 'right', cellWidth: 38, fontStyle: 'bold', textColor: [22, 163, 74] },
      },
    });
    cursorY =
      (doc as jsPDF & { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 8;
  }

  if (paymentMap.size > 0) {
    ensureSpace(35);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.setTextColor(15, 23, 42);
    doc.text('Payment Method Breakdown', margin, cursorY);
    cursorY += 3;

    autoTable(doc, {
      startY: cursorY,
      head: [['Payment Method', 'Count', 'Credits', 'Debits']],
      body: Array.from(paymentMap.entries()).map(([method, stats]) => [
        method,
        String(stats.count),
        formatPdfCurrencyFromPaise(stats.credits, currency),
        formatPdfCurrencyFromPaise(stats.debits, currency),
      ]),
      margin: { left: margin, right: margin, bottom: 18 },
      styles: { fontSize: 8.5, cellPadding: 2.2 },
      headStyles: { fillColor: [241, 245, 249], textColor: [15, 23, 42] },
      columnStyles: {
        1: { halign: 'right', cellWidth: 22 },
        2: { halign: 'right', cellWidth: 36, textColor: [22, 163, 74] },
        3: { halign: 'right', cellWidth: 36, textColor: [220, 38, 38] },
      },
    });
    cursorY =
      (doc as jsPDF & { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 8;
  }

  // Closing Balance Reconciliation Footer Box
  ensureSpace(22);
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(203, 213, 225);
  doc.roundedRect(margin, cursorY, pageWidth - margin * 2, 14, 1.5, 1.5, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(15, 23, 42);
  doc.text('Reconciled Closing Balance', margin + 4, cursorY + 8.5);
  doc.text(
    formatPdfCurrencyFromPaise(closingBalancePaise, currency),
    pageWidth - margin - 4,
    cursorY + 8.5,
    { align: 'right' }
  );

  // -------------------------------------------------------------------------
  // Page numbers & footer on every page
  // -------------------------------------------------------------------------
  const totalPages = doc.getNumberOfPages();
  for (let i = 1; i <= totalPages; i++) {
    doc.setPage(i);
    doc.setDrawColor(226, 232, 240);
    doc.line(margin, pageHeight - 12, pageWidth - margin, pageHeight - 12);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(100, 116, 139);
    doc.text(
      'Generated locally in browser via LedgerCal — Private Personal Finance Statement',
      margin,
      pageHeight - 7
    );
    doc.text(
      `Page ${i} of ${totalPages}`,
      pageWidth - margin,
      pageHeight - 7,
      { align: 'right' }
    );
  }

  const fallbackFilename = `LedgerCal_Statement_${startDate}_to_${endDate}.pdf`;
  doc.save(filename || fallbackFilename);
}
