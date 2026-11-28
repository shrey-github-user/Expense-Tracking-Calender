import Papa from 'papaparse';
import * as XLSX from 'xlsx';
import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { createWorker } from 'tesseract.js';
import { supabase } from '@/lib/supabase';
import type {
  Category,
  ColumnMapping,
  ImportBatch,
  ParsedStatementRow,
  StatementFileType,
  Transaction,
  TransactionType,
} from '@/types';
import { parseFlexibleDate } from '@/utils/date';
import { fromPaise, toPaise } from '@/utils/currency';
import { inferPaymentMethod, suggestCategory } from '@/utils/categorizer';
import { findDuplicatesInRows } from '@/utils/duplicateDetection';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

export interface RawExtractedTable {
  headers: string[];
  rows: Record<string, string>[];
  fileType: StatementFileType;
  usedOcr: boolean;
  warnings: string[];
  rawTextPreview?: string;
}

function cleanAmountString(val: unknown): number {
  if (typeof val === 'number') return isFinite(val) ? val : 0;
  if (val === null || val === undefined) return 0;
  const str = String(val)
    .replace(/[₹$€£,\s]/g, '')
    .replace(/\(([^)]+)\)/, '-$1')
    .replace(/(cr|dr)$/i, '')
    .trim();
  if (!str) return 0;
  const num = Number(str);
  return isFinite(num) ? num : 0;
}

function findHeaderMatch(headers: string[], candidates: string[]): string {
  const normalized = headers.map((h) => ({
    original: h,
    lower: h.toLowerCase().replace(/[^a-z0-9]/g, ''),
  }));
  for (const cand of candidates) {
    const cNorm = cand.toLowerCase().replace(/[^a-z0-9]/g, '');
    const exact = normalized.find((h) => h.lower === cNorm);
    if (exact) return exact.original;
  }
  for (const cand of candidates) {
    const cNorm = cand.toLowerCase().replace(/[^a-z0-9]/g, '');
    const partial = normalized.find((h) => h.lower.includes(cNorm));
    if (partial) return partial.original;
  }
  return '';
}

export function autoDetectColumnMapping(headers: string[]): ColumnMapping {
  return {
    dateColumn: findHeaderMatch(headers, [
      'date',
      'txndate',
      'transactiondate',
      'valuedate',
      'postingdate',
    ]),
    descriptionColumn: findHeaderMatch(headers, [
      'description',
      'narration',
      'particulars',
      'details',
      'remarks',
      'merchant',
      'memo',
    ]),
    debitColumn: findHeaderMatch(headers, [
      'debit',
      'withdrawal',
      'withdrawalamt',
      'dr',
      'paidout',
      'spent',
    ]),
    creditColumn: findHeaderMatch(headers, [
      'credit',
      'deposit',
      'depositamt',
      'cr',
      'paidin',
      'received',
    ]),
    amountColumn: findHeaderMatch(headers, ['amount', 'txnamount', 'value']),
    typeColumn: findHeaderMatch(headers, ['type', 'txntype', 'drcr', 'crdr']),
    balanceColumn: findHeaderMatch(headers, [
      'balance',
      'closingbalance',
      'runningbalance',
      'availablebalance',
    ]),
    referenceColumn: findHeaderMatch(headers, [
      'reference',
      'refno',
      'referenceno',
      'referenceid',
      'chqrefno',
      'utr',
      'txnid',
    ]),
    paymentMethodColumn: findHeaderMatch(headers, [
      'paymentmethod',
      'mode',
      'channel',
      'method',
    ]),
  };
}

/**
 * Parses lines of extracted PDF text (selectable or OCR) into tabular rows
 * matching common bank statement line patterns:
 * <Date> <Description...> <Amount(s)> [Dr/Cr] [Balance]
 */
function parsePdfTextLinesToTable(
  lines: string[],
  usedOcr: boolean
): RawExtractedTable {
  const headers = [
    'Date',
    'Description',
    'Debit',
    'Credit',
    'Type',
    'Balance',
    'Reference',
  ];
  const rows: Record<string, string>[] = [];
  const warnings: string[] = [];

  if (usedOcr) {
    warnings.push(
      'This PDF appears to be scanned. OCR was performed locally in your browser — please review all dates and amounts carefully before importing.'
    );
  }

  const dateStartRegex =
    /^(\d{1,2}[\/-]\d{1,2}[\/-]\d{2,4}|\d{4}-\d{2}-\d{2}|\d{1,2}\s+[A-Za-z]{3}\s+\d{2,4})\b/;
  const amountTokenRegex =
    /(?:₹|Rs\.?|INR)?\s*-?\d{1,3}(?:,\d{2,3})*(?:\.\d{1,2})?(?:\s*(?:Cr|Dr|CR|DR))?/g;

  for (const rawLine of lines) {
    const line = rawLine.replace(/\s+/g, ' ').trim();
    if (!line) continue;

    const dateMatch = line.match(dateStartRegex);
    if (!dateMatch) continue;

    const dateStr = dateMatch[1];
    const rest = line.slice(dateMatch[0].length).trim();
    if (!rest) continue;

    // Extract numeric money tokens near the end of the line
    const moneyMatches = [...rest.matchAll(amountTokenRegex)].filter((m) => {
      const token = m[0].trim();
      // Ignore short integer tokens unless they have decimals or currency or commas
      return /\.\d{2}/.test(token) || /,/.test(token) || /(Cr|Dr|₹|Rs)/i.test(token);
    });

    if (moneyMatches.length === 0) continue;

    const firstMoneyIdx = moneyMatches[0].index ?? rest.length;
    const description = rest.slice(0, firstMoneyIdx).trim() || 'Bank Statement Entry';

    const firstToken = moneyMatches[0][0].trim();
    const lastToken = moneyMatches[moneyMatches.length - 1][0].trim();

    let debit = '';
    let credit = '';
    let balance = '';
    let type = 'expense';

    if (moneyMatches.length >= 2) {
      balance = String(Math.abs(cleanAmountString(lastToken)));
    }

    const amtValue = cleanAmountString(firstToken);
    if (/\bcr\b/i.test(firstToken) || /\b(salary|credit|refund|deposit|neft cr|imps cr)\b/i.test(line)) {
      credit = String(Math.abs(amtValue));
      type = 'income';
    } else if (/\bdr\b/i.test(firstToken)) {
      debit = String(Math.abs(amtValue));
      type = 'expense';
    } else if (amtValue < 0) {
      debit = String(Math.abs(amtValue));
      type = 'expense';
    } else {
      debit = String(Math.abs(amtValue));
      type = 'expense';
    }

    const refMatch = description.match(/\b([A-Z0-9]{10,22}|\d{10,16})\b/);

    rows.push({
      Date: dateStr,
      Description: description,
      Debit: debit,
      Credit: credit,
      Type: type,
      Balance: balance,
      Reference: refMatch ? refMatch[1] : '',
    });
  }

  if (rows.length === 0) {
    warnings.push(
      'Could not automatically detect standard transaction lines in this PDF. Try exporting CSV or Excel from your bank portal for highest accuracy.'
    );
  }

  return {
    headers,
    rows,
    fileType: 'pdf',
    usedOcr,
    warnings,
    rawTextPreview: lines.slice(0, 40).join('\n'),
  };
}

export async function parseStatementFile(file: File): Promise<RawExtractedTable> {
  const name = file.name.toLowerCase();

  // 1. CSV via PapaParse
  if (name.endsWith('.csv') || file.type === 'text/csv') {
    const text = await file.text();
    const parsed = Papa.parse<Record<string, string>>(text, {
      header: true,
      skipEmptyLines: 'greedy',
      transformHeader: (h) => h.trim(),
    });

    const headers = (parsed.meta.fields ?? []).filter(Boolean);
    const warnings: string[] = [];
    if (parsed.errors.length > 0) {
      warnings.push(
        `CSV parser noted ${parsed.errors.length} formatting warning(s). Please verify preview rows.`
      );
    }

    return {
      headers,
      rows: parsed.data,
      fileType: 'csv',
      usedOcr: false,
      warnings,
    };
  }

  // 2. Excel (.xlsx / .xls) via SheetJS
  if (name.endsWith('.xlsx') || name.endsWith('.xls')) {
    const buffer = await file.arrayBuffer();
    const workbook = XLSX.read(buffer, { type: 'array', cellDates: true });
    const firstSheetName = workbook.SheetNames[0];
    if (!firstSheetName) {
      throw new Error('The Excel workbook contains no sheets.');
    }
    const sheet = workbook.Sheets[firstSheetName];
    const matrix = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
      header: 1,
      defval: '',
      raw: true,
    });

    // Find the first row that looks like a table header (at least 2 non-empty cells)
    let headerRowIndex = 0;
    for (let i = 0; i < Math.min(matrix.length, 25); i++) {
      const nonEmpty = (matrix[i] ?? []).filter(
        (c) => String(c ?? '').trim().length > 0
      );
      if (nonEmpty.length >= 3) {
        headerRowIndex = i;
        break;
      }
    }

    const rawHeaders = (matrix[headerRowIndex] ?? []).map((cell, idx) => {
      const val = String(cell ?? '').trim();
      return val || `Column_${idx + 1}`;
    });

    const rows: Record<string, string>[] = [];
    for (let i = headerRowIndex + 1; i < matrix.length; i++) {
      const rowArr = matrix[i] ?? [];
      const hasContent = rowArr.some((c) => String(c ?? '').trim().length > 0);
      if (!hasContent) continue;

      const obj: Record<string, string> = {};
      rawHeaders.forEach((h, idx) => {
        const cell = rowArr[idx];
        if (cell instanceof Date) {
          obj[h] = cell.toISOString().slice(0, 10);
        } else if (typeof cell === 'number') {
          obj[h] = String(cell);
        } else {
          obj[h] = String(cell ?? '').trim();
        }
      });
      rows.push(obj);
    }

    return {
      headers: rawHeaders,
      rows,
      fileType: 'excel',
      usedOcr: false,
      warnings: [],
    };
  }

  // 3. PDF via PDF.js + Tesseract.js OCR fallback
  if (name.endsWith('.pdf') || file.type === 'application/pdf') {
    const buffer = await file.arrayBuffer();
    const pdf = await pdfjsLib.getDocument({ data: buffer }).promise;
    const allLines: string[] = [];
    let totalTextLength = 0;

    for (let pageNum = 1; pageNum <= pdf.numPages; pageNum++) {
      const page = await pdf.getPage(pageNum);
      const textContent = await page.getTextContent();

      // Group text items by approximate Y coordinate to reconstruct rows
      const lineBuckets = new Map<number, { x: number; text: string }[]>();
      for (const item of textContent.items) {
        if (!('str' in item)) continue;
        const text = item.str.trim();
        if (!text) continue;
        totalTextLength += text.length;
        const y = Math.round(item.transform[5] / 3) * 3;
        const x = item.transform[4];
        const bucket = lineBuckets.get(y) ?? [];
        bucket.push({ x, text });
        lineBuckets.set(y, bucket);
      }

      const sortedYs = Array.from(lineBuckets.keys()).sort((a, b) => b - a);
      for (const y of sortedYs) {
        const parts = (lineBuckets.get(y) ?? [])
          .sort((a, b) => a.x - b.x)
          .map((p) => p.text);
        allLines.push(parts.join(' '));
      }
    }

    // If selectable text is sparse (< 40 chars/page), run OCR with Tesseract.js
    if (totalTextLength < pdf.numPages * 40) {
      const ocrLines: string[] = [];
      const worker = await createWorker('eng');
      try {
        const maxOcrPages = Math.min(pdf.numPages, 10);
        for (let pageNum = 1; pageNum <= maxOcrPages; pageNum++) {
          const page = await pdf.getPage(pageNum);
          const viewport = page.getViewport({ scale: 2.0 });
          const canvas = document.createElement('canvas');
          canvas.width = viewport.width;
          canvas.height = viewport.height;
          const ctx = canvas.getContext('2d');
          if (!ctx) continue;
          await page.render({ canvasContext: ctx, viewport }).promise;
          const result = await worker.recognize(canvas);
          const lines = result.data.text.split(/\r?\n/).filter((l) => l.trim());
          ocrLines.push(...lines);
        }
      } finally {
        await worker.terminate();
      }
      return parsePdfTextLinesToTable(ocrLines, true);
    }

    return parsePdfTextLinesToTable(allLines, false);
  }

  throw new Error(
    'Unsupported file format. Please upload a .csv, .xlsx, .xls, or .pdf bank statement.'
  );
}

export function mapRawRowsToPreview(
  rawRows: Record<string, string>[],
  mapping: ColumnMapping,
  categories: Category[],
  learnedRules: Record<string, string>,
  existingTransactions: Transaction[]
): ParsedStatementRow[] {
  const preliminary: Omit<
    ParsedStatementRow,
    'isDuplicate' | 'duplicateReason' | 'duplicateMatchId' | 'selected'
  >[] = [];

  rawRows.forEach((raw, idx) => {
    const rawDate = mapping.dateColumn ? raw[mapping.dateColumn] : '';
    const numericOrStrDate =
      rawDate && /^\d{5}$/.test(rawDate.trim()) ? Number(rawDate.trim()) : rawDate;
    const parsedDate = parseFlexibleDate(numericOrStrDate);

    const description =
      (mapping.descriptionColumn ? raw[mapping.descriptionColumn] : '')?.trim() ||
      'Imported Transaction';

    const debitVal = mapping.debitColumn
      ? cleanAmountString(raw[mapping.debitColumn])
      : 0;
    const creditVal = mapping.creditColumn
      ? cleanAmountString(raw[mapping.creditColumn])
      : 0;
    const singleAmtVal = mapping.amountColumn
      ? cleanAmountString(raw[mapping.amountColumn])
      : 0;
    const rawTypeVal = mapping.typeColumn
      ? String(raw[mapping.typeColumn] ?? '').toLowerCase()
      : '';

    let amountPaise = 0;
    let txType: TransactionType = 'expense';

    if (debitVal > 0 || creditVal > 0) {
      if (creditVal > 0 && debitVal === 0) {
        amountPaise = toPaise(creditVal);
        txType = 'income';
      } else {
        amountPaise = toPaise(Math.abs(debitVal));
        txType = 'expense';
      }
    } else if (singleAmtVal !== 0) {
      amountPaise = toPaise(Math.abs(singleAmtVal));
      if (
        rawTypeVal.includes('cr') ||
        rawTypeVal.includes('credit') ||
        rawTypeVal.includes('income') ||
        rawTypeVal.includes('deposit')
      ) {
        txType = 'income';
      } else if (
        rawTypeVal.includes('dr') ||
        rawTypeVal.includes('debit') ||
        rawTypeVal.includes('expense') ||
        rawTypeVal.includes('withdraw')
      ) {
        txType = 'expense';
      } else {
        txType = singleAmtVal > 0 && rawTypeVal === '' && !mapping.debitColumn
          ? 'expense'
          : singleAmtVal < 0
            ? 'expense'
            : 'income';
      }
    }

    // Skip summary/header noise rows that have neither valid date nor positive amount
    if (!parsedDate && amountPaise === 0) return;

    const amount = fromPaise(amountPaise);
    const warnings: string[] = [];
    if (!parsedDate) warnings.push('Unrecognized date — verify before importing');
    if (amount <= 0) warnings.push('Zero or invalid amount');

    const suggested = suggestCategory(description, txType, categories, learnedRules);
    const paymentMethod =
      (mapping.paymentMethodColumn ? raw[mapping.paymentMethodColumn]?.trim() : '') ||
      inferPaymentMethod(description);

    const referenceId = mapping.referenceColumn
      ? String(raw[mapping.referenceColumn] ?? '').trim()
      : '';

    const balanceAfter = mapping.balanceColumn
      ? cleanAmountString(raw[mapping.balanceColumn])
      : null;

    preliminary.push({
      rowIndex: idx + 1,
      date: parsedDate ?? new Date().toISOString().slice(0, 10),
      description,
      amount,
      type: txType,
      categoryId: suggested.categoryId,
      suggestedCategoryName: suggested.categoryName,
      paymentMethod,
      referenceId,
      balanceAfter,
      parseWarning: warnings.length > 0 ? warnings.join('; ') : undefined,
    });
  });

  const duplicateChecks = findDuplicatesInRows(
    preliminary.map((r) => ({
      date: r.date,
      amount: r.amount,
      description: r.description,
      referenceId: r.referenceId,
      type: r.type,
    })),
    existingTransactions
  );

  return preliminary.map((row, idx) => {
    const dup = duplicateChecks[idx];
    return {
      ...row,
      isDuplicate: dup.isDuplicate,
      duplicateReason: dup.reason,
      duplicateMatchId: dup.matchedTransactionId,
      selected: !dup.isDuplicate && row.amount > 0 && !row.parseWarning,
    };
  });
}

export const importService = {
  async listBatches(userId: string): Promise<ImportBatch[]> {
    const { data, error } = await supabase
      .from('import_batches')
      .select('*')
      .eq('user_id', userId)
      .order('import_date', { ascending: false })
      .limit(20);

    if (error) throw new Error(error.message);
    return (data ?? []) as ImportBatch[];
  },

  async createBatch(
    userId: string,
    payload: {
      file_name: string;
      file_type: string;
      account_id: string | null;
      transaction_count: number;
      status: ImportBatch['status'];
      metadata?: Record<string, unknown>;
    }
  ): Promise<ImportBatch> {
    const { data, error } = await supabase
      .from('import_batches')
      .insert({
        user_id: userId,
        file_name: payload.file_name,
        file_type: payload.file_type,
        account_id: payload.account_id,
        transaction_count: payload.transaction_count,
        status: payload.status,
        metadata: payload.metadata ?? {},
      })
      .select()
      .single();

    if (error) throw new Error(error.message);
    return data as ImportBatch;
  },
};
