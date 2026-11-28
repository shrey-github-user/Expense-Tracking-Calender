/**
 * Precision-safe monetary utilities using integer paise (1 INR = 100 paise).
 * Avoids IEEE-754 floating-point drift across balances, statements, and analytics.
 */

export function toPaise(amount: number | string | null | undefined): number {
  if (amount === null || amount === undefined || amount === '') return 0;
  const cleaned =
    typeof amount === 'string'
      ? amount.replace(/[₹$,\s]/g, '').trim()
      : String(amount);
  if (!cleaned || isNaN(Number(cleaned))) return 0;
  // Use string splitting to avoid float multiplication rounding bugs
  const negative = cleaned.startsWith('-');
  const unsigned = negative ? cleaned.slice(1) : cleaned;
  const [wholePart = '0', fracPart = ''] = unsigned.split('.');
  const whole = parseInt(wholePart.replace(/\D/g, '') || '0', 10);
  const paddedFrac = (fracPart.replace(/\D/g, '') + '00').slice(0, 2);
  const frac = parseInt(paddedFrac, 10);
  const paise = whole * 100 + frac;
  return negative ? -paise : paise;
}

export function fromPaise(paise: number): number {
  return Number((Math.round(paise) / 100).toFixed(2));
}

export function formatCurrencyFromPaise(
  paise: number,
  options?: {
    currency?: string;
    showSign?: boolean;
    compact?: boolean;
    asciiOnly?: boolean;
  }
): string {
  const currency = options?.currency ?? 'INR';
  const showSign = options?.showSign ?? false;
  const compact = options?.compact ?? false;
  const asciiOnly = options?.asciiOnly ?? false;

  const isNegative = paise < 0;
  const absAmount = Math.abs(Math.round(paise)) / 100;

  let formatted: string;
  if (compact && absAmount >= 100000) {
    if (currency === 'INR') {
      if (absAmount >= 10000000) {
        formatted = `${(absAmount / 10000000).toFixed(2)}Cr`;
      } else {
        formatted = `${(absAmount / 100000).toFixed(2)}L`;
      }
    } else {
      formatted = new Intl.NumberFormat('en-US', {
        notation: 'compact',
        maximumFractionDigits: 1,
      }).format(absAmount);
    }
  } else {
    const locale = currency === 'INR' ? 'en-IN' : 'en-US';
    formatted = new Intl.NumberFormat(locale, {
      minimumFractionDigits: absAmount % 1 === 0 ? 0 : 2,
      maximumFractionDigits: 2,
    }).format(absAmount);
  }

  const symbol =
    currency === 'INR'
      ? asciiOnly
        ? 'Rs. '
        : '₹'
      : currency === 'USD'
        ? '$'
        : currency === 'EUR'
          ? '€'
          : currency === 'GBP'
            ? '£'
            : `${currency} `;

  const sign = isNegative ? '-' : showSign && paise > 0 ? '+' : '';
  return `${sign}${symbol}${formatted}`;
}

export function formatCurrency(
  amount: number,
  options?: {
    currency?: string;
    showSign?: boolean;
    compact?: boolean;
    asciiOnly?: boolean;
  }
): string {
  return formatCurrencyFromPaise(toPaise(amount), options);
}

/**
 * Formats an amount for jsPDF standard fonts (Helvetica) which lack the ₹ glyph.
 */
export function formatPdfCurrencyFromPaise(
  paise: number,
  currency = 'INR',
  showSign = false
): string {
  const isNegative = paise < 0;
  const absAmount = Math.abs(Math.round(paise)) / 100;
  const locale = currency === 'INR' ? 'en-IN' : 'en-US';
  const formatted = new Intl.NumberFormat(locale, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(absAmount);

  const prefix = currency === 'INR' ? 'INR ' : `${currency} `;
  const sign = isNegative ? '-' : showSign && paise > 0 ? '+' : '';
  return `${sign}${prefix}${formatted}`;
}
