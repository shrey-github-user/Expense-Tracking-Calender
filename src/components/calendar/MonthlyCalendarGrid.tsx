import { ArrowLeftRight } from 'lucide-react';
import type { DailySummary } from '@/types';
import { formatCurrencyFromPaise } from '@/utils/currency';
import { getCalendarGridDays, toIsoDate, todayIso } from '@/utils/date';
import { cn } from '@/lib/utils';

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

interface MonthlyCalendarGridProps {
  year: number;
  monthIndex: number;
  dailyMap: Map<string, DailySummary>;
  selectedDate: string | null;
  onSelectDate: (isoDate: string) => void;
  currency?: string;
}

export function MonthlyCalendarGrid({
  year,
  monthIndex,
  dailyMap,
  selectedDate,
  onSelectDate,
  currency = 'INR',
}: MonthlyCalendarGridProps) {
  const days = getCalendarGridDays(year, monthIndex);
  const today = todayIso();

  return (
    <div className="rounded-xl border bg-card shadow-sm overflow-hidden">
      {/* Weekday Header */}
      <div className="grid grid-cols-7 border-b bg-muted/40">
        {WEEKDAYS.map((day) => (
          <div
            key={day}
            className="py-2.5 px-2 text-center text-xs font-semibold uppercase tracking-wider text-muted-foreground"
          >
            {day}
          </div>
        ))}
      </div>

      {/* Calendar Cells */}
      <div className="grid grid-cols-7 divide-x divide-y border-t-0">
        {days.map((dateObj) => {
          const iso = toIsoDate(dateObj);
          const inCurrentMonth = dateObj.getMonth() === monthIndex;
          const isToday = iso === today;
          const isSelected = iso === selectedDate;
          const summary = dailyMap.get(iso);

          const hasTransfers =
            summary?.transactions.some((tx) => tx.is_transfer) ?? false;

          return (
            <button
              key={iso}
              type="button"
              onClick={() => onSelectDate(iso)}
              className={cn(
                'group relative min-h-[82px] sm:min-h-[108px] p-1.5 sm:p-2.5 text-left transition-colors flex flex-col justify-between focus:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                !inCurrentMonth && 'bg-muted/25 text-muted-foreground/50',
                inCurrentMonth && 'hover:bg-accent/50',
                isSelected && 'bg-primary/5 ring-2 ring-inset ring-primary'
              )}
            >
              <div className="flex items-center justify-between w-full">
                <span
                  className={cn(
                    'inline-flex h-6 w-6 sm:h-7 sm:w-7 items-center justify-center rounded-full text-xs sm:text-sm font-medium tabular-nums',
                    isToday
                      ? 'bg-primary text-primary-foreground font-semibold'
                      : inCurrentMonth
                        ? 'text-foreground'
                        : 'text-muted-foreground/60'
                  )}
                >
                  {dateObj.getDate()}
                </span>

                <div className="flex items-center gap-1">
                  {hasTransfers && (
                    <span
                      title="Includes internal transfer"
                      className="hidden sm:inline-flex items-center text-indigo-500"
                    >
                      <ArrowLeftRight className="h-3 w-3" />
                    </span>
                  )}
                  {summary && summary.transactionCount > 0 && (
                    <span className="hidden md:inline-flex items-center rounded-full bg-muted px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">
                      {summary.transactionCount}
                    </span>
                  )}
                </div>
              </div>

              {summary && inCurrentMonth && (
                <div className="mt-1 space-y-0.5 w-full overflow-hidden">
                  {summary.totalCreditedPaise > 0 && (
                    <p className="truncate text-[10px] sm:text-xs font-semibold text-income tabular-nums">
                      +{' '}
                      {formatCurrencyFromPaise(summary.totalCreditedPaise, {
                        currency,
                        compact: true,
                      })}
                    </p>
                  )}
                  {summary.totalSpentPaise > 0 && (
                    <p className="truncate text-[10px] sm:text-xs font-semibold text-expense tabular-nums">
                      -{' '}
                      {formatCurrencyFromPaise(summary.totalSpentPaise, {
                        currency,
                        compact: true,
                      })}
                    </p>
                  )}
                </div>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}
