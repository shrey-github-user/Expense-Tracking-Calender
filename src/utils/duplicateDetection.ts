import type { Transaction, TransactionType } from '@/types';
import { toPaise } from './currency';

export interface DuplicateCheckInput {
  date: string;
  amount: number;
  description: string;
  referenceId?: string | null;
  type: TransactionType;
}

export interface DuplicateCheckResult {
  isDuplicate: boolean;
  reason?: string;
  matchedTransactionId?: string;
}

export function normalizeDescription(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function tokenSimilarity(a: string, b: string): number {
  const normA = normalizeDescription(a);
  const normB = normalizeDescription(b);
  if (!normA || !normB) return 0;
  if (normA === normB) return 1;
  if (normA.includes(normB) || normB.includes(normA)) return 0.9;

  const setA = new Set(normA.split(' ').filter((w) => w.length > 1));
  const setB = new Set(normB.split(' ').filter((w) => w.length > 1));
  if (setA.size === 0 || setB.size === 0) return 0;

  let intersection = 0;
  for (const token of setA) {
    if (setB.has(token)) intersection++;
  }
  return intersection / Math.max(setA.size, setB.size);
}

/**
 * Checks if an incoming statement row matches an existing transaction
 * based on Reference ID, or (Date + Amount + Type + Description similarity).
 */
export function detectDuplicateTransaction(
  candidate: DuplicateCheckInput,
  existingTransactions: Transaction[]
): DuplicateCheckResult {
  const candidatePaise = toPaise(candidate.amount);
  const candidateRef = candidate.referenceId?.trim().toLowerCase() ?? '';

  for (const existing of existingTransactions) {
    // 1. Exact Reference ID match (if non-empty)
    const existingRef = existing.reference_id?.trim().toLowerCase() ?? '';
    if (candidateRef && existingRef && candidateRef === existingRef) {
      return {
        isDuplicate: true,
        reason: `Matching Reference ID (${existing.reference_id})`,
        matchedTransactionId: existing.id,
      };
    }

    // 2. Same Date, Amount (in paise), and Transaction Type
    if (
      existing.date === candidate.date &&
      toPaise(existing.amount) === candidatePaise &&
      existing.type === candidate.type
    ) {
      const sim = tokenSimilarity(candidate.description, existing.description);
      if (sim >= 0.6) {
        return {
          isDuplicate: true,
          reason: `Same date, amount, type & similar description ("${existing.description}")`,
          matchedTransactionId: existing.id,
        };
      }
      // Even if descriptions differ slightly in bank exports, same date + exact paise + type is a potential match
      return {
        isDuplicate: true,
        reason: `Possible duplicate: same date, amount & type ("${existing.description}")`,
        matchedTransactionId: existing.id,
      };
    }
  }

  return { isDuplicate: false };
}

/**
 * Also checks duplicates within the same imported file batch itself.
 */
export function findDuplicatesInRows<T extends DuplicateCheckInput>(
  rows: T[],
  existingTransactions: Transaction[]
): DuplicateCheckResult[] {
  const seenSynthetic: Transaction[] = [...existingTransactions];

  return rows.map((row, idx) => {
    const result = detectDuplicateTransaction(row, seenSynthetic);
    if (!result.isDuplicate) {
      seenSynthetic.push({
        id: `batch-row-${idx}`,
        user_id: '',
        account_id: null,
        date: row.date,
        description: row.description,
        amount: row.amount,
        type: row.type,
        category_id: null,
        payment_method: '',
        notes: null,
        reference_id: row.referenceId ?? null,
        import_batch_id: null,
        is_transfer: false,
        transfer_group_id: null,
        counterparty_account_id: null,
        created_at: '',
        updated_at: '',
      });
    }
    return result;
  });
}
