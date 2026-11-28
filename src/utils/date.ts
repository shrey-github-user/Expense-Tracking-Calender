import {
  addMonths,
  endOfMonth,
  format,
  isValid,
  parse,
  parseISO,
  startOfMonth,
  startOfWeek,
  endOfWeek,
  eachDayOfInterval,
  subMonths,
} from 'date-fns';

export function toIsoDate(date: Date): string {
  return format(date, 'yyyy-MM-dd');
}

export function todayIso(): string {
  return format(new Date(), 'yyyy-MM-dd');
}

export function formatDisplayDate(
  isoDate: string,
  dateFormat: 'DD/MM/YYYY' | 'MM/DD/YYYY' | 'YYYY-MM-DD' = 'DD/MM/YYYY'
): string {
  if (!isoDate) return '';
  const d = parseISO(isoDate);
  if (!isValid(d)) return isoDate;
  if (dateFormat === 'MM/DD/YYYY') return format(d, 'MM/dd/yyyy');
  if (dateFormat === 'YYYY-MM-DD') return format(d, 'yyyy-MM-dd');
  return format(d, 'dd/MM/yyyy');
}

export function formatLongDate(isoDate: string): string {
  const d = parseISO(isoDate);
  if (!isValid(d)) return isoDate;
  return format(d, 'd MMMM yyyy');
}

export function formatMonthYear(year: number, monthIndex: number): string {
  return format(new Date(year, monthIndex, 1), 'MMMM yyyy');
}

export function getMonthRange(year: number, monthIndex: number): {
  start: string;
  end: string;
} {
  const base = new Date(year, monthIndex, 1);
  return {
    start: toIsoDate(startOfMonth(base)),
    end: toIsoDate(endOfMonth(base)),
  };
}

export function getCalendarGridDays(year: number, monthIndex: number): Date[] {
  const monthStart = startOfMonth(new Date(year, monthIndex, 1));
  const monthEnd = endOfMonth(monthStart);
  const gridStart = startOfWeek(monthStart, { weekStartsOn: 0 }); // Sun-Sat
  const gridEnd = endOfWeek(monthEnd, { weekStartsOn: 0 });
  return eachDayOfInterval({ start: gridStart, end: gridEnd });
}

export function getPrevMonth(year: number, monthIndex: number): {
  year: number;
  monthIndex: number;
} {
  const d = subMonths(new Date(year, monthIndex, 1), 1);
  return { year: d.getFullYear(), monthIndex: d.getMonth() };
}

export function getNextMonth(year: number, monthIndex: number): {
  year: number;
  monthIndex: number;
} {
  const d = addMonths(new Date(year, monthIndex, 1), 1);
  return { year: d.getFullYear(), monthIndex: d.getMonth() };
}

/**
 * Parses heterogeneous bank statement dates (DD/MM/YYYY, DD-MM-YY, YYYY-MM-DD,
 * Excel serial dates, DD MMM YYYY, etc.) into YYYY-MM-DD.
 */
export function parseFlexibleDate(raw: unknown): string | null {
  if (raw === null || raw === undefined || raw === '') return null;

  // Excel serial number (days since 1899-12-30)
  if (typeof raw === 'number' && raw > 20000 && raw < 80000) {
    const excelEpoch = new Date(Date.UTC(1899, 11, 30));
    const dt = new Date(excelEpoch.getTime() + raw * 86400000);
    if (isValid(dt)) {
      return dt.toISOString().slice(0, 10);
    }
  }

  if (raw instanceof Date && isValid(raw)) {
    return toIsoDate(raw);
  }

  const str = String(raw)
    .trim()
    .replace(/\s+/g, ' ')
    .replace(/,/g, '');

  if (!str) return null;

  // ISO format directly
  if (/^\d{4}-\d{2}-\d{2}$/.test(str)) {
    const d = parseISO(str);
    return isValid(d) ? str : null;
  }

  const candidateFormats = [
    'dd/MM/yyyy',
    'd/M/yyyy',
    'dd-MM-yyyy',
    'd-M-yyyy',
    'dd/MM/yy',
    'd/M/yy',
    'dd-MM-yy',
    'd-M-yy',
    'dd MMM yyyy',
    'd MMM yyyy',
    'dd-MMM-yyyy',
    'd-MMM-yyyy',
    'dd MMM yy',
    'dd-MMM-yy',
    'yyyy/MM/dd',
    'MM/dd/yyyy',
    'M/d/yyyy',
    'yyyy-MM-dd HH:mm:ss',
    'dd/MM/yyyy HH:mm:ss',
    'dd-MM-yyyy HH:mm:ss',
  ];

  for (const fmt of candidateFormats) {
    const parsed = parse(str, fmt, new Date());
    if (isValid(parsed) && parsed.getFullYear() >= 1990 && parsed.getFullYear() <= 2100) {
      return toIsoDate(parsed);
    }
  }

  // Fallback native Date parse
  const native = new Date(str);
  if (isValid(native) && native.getFullYear() >= 1990 && native.getFullYear() <= 2100) {
    return toIsoDate(native);
  }

  return null;
}
