import { ArrowDownRight, ArrowUpRight, Landmark, Wallet } from 'lucide-react';
import type { MonthlySummary } from '@/types';
import { formatCurrencyFromPaise } from '@/utils/currency';
import { Card, CardContent } from '@/components/ui/card';
import { cn } from '@/lib/utils';

interface SummaryCardsProps {
  summary: MonthlySummary;
  currency?: string;
  selectedDateLabel: string;
  isAllAccounts: boolean;
}

export function SummaryCards({
  summary,
  currency = 'INR',
  selectedDateLabel,
  isAllAccounts,
}: SummaryCardsProps) {
  const cards = [
    {
      title: 'Opening Balance',
      subtitle: 'Start of selected month',
      value: formatCurrencyFromPaise(summary.openingBalancePaise, { currency }),
      icon: Landmark,
      valueClass:
        summary.openingBalancePaise < 0 ? 'text-expense' : 'text-foreground',
      iconBg: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300',
    },
    {
      title: 'Current Balance',
      subtitle: `Up to ${selectedDateLabel}`,
      value: formatCurrencyFromPaise(summary.currentBalancePaise, { currency }),
      icon: Wallet,
      valueClass:
        summary.currentBalancePaise >= 0 ? 'text-income' : 'text-expense',
      iconBg: 'bg-primary/10 text-primary',
    },
    {
      title: 'Total Spent',
      subtitle: 'Debits this month',
      value: formatCurrencyFromPaise(summary.totalSpentPaise, { currency }),
      icon: ArrowDownRight,
      valueClass: 'text-expense',
      iconBg: 'bg-expense-muted text-expense',
    },
    {
      title: 'Total Credited',
      subtitle: 'Credits this month',
      value: formatCurrencyFromPaise(summary.totalCreditedPaise, { currency }),
      icon: ArrowUpRight,
      valueClass: 'text-income',
      iconBg: 'bg-income-muted text-income',
    },
  ];

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {cards.map((card) => {
          const Icon = card.icon;
          return (
            <Card key={card.title} className="overflow-hidden">
              <CardContent className="p-5 flex items-start justify-between gap-3">
                <div className="space-y-1 min-w-0">
                  <p className="text-xs font-medium text-muted-foreground">
                    {card.title}
                  </p>
                  <p
                    className={cn(
                      'text-xl sm:text-2xl font-bold tracking-tight tabular-nums truncate',
                      card.valueClass
                    )}
                  >
                    {card.value}
                  </p>
                  <p className="text-[11px] text-muted-foreground">{card.subtitle}</p>
                </div>
                <div
                  className={cn(
                    'flex h-10 w-10 shrink-0 items-center justify-center rounded-xl',
                    card.iconBg
                  )}
                >
                  <Icon className="h-5 w-5" />
                </div>
              </CardContent>
            </Card>
          );
        })}
      </div>

      {/* Individual account breakdown strip when viewing Combined / All Accounts */}
      {isAllAccounts && summary.accountBalances.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 rounded-xl border bg-card px-4 py-2.5 text-xs">
          <span className="font-medium text-muted-foreground mr-1">
            Account Balances:
          </span>
          {summary.accountBalances
            .filter((ab) => !ab.account.is_archived)
            .map((ab) => (
              <div
                key={ab.account.id}
                className="inline-flex items-center gap-1.5 rounded-lg bg-muted/70 px-2.5 py-1"
              >
                <span className="font-medium text-foreground">
                  {ab.account.name}
                </span>
                <span
                  className={cn(
                    'font-mono font-semibold tabular-nums',
                    ab.currentBalancePaise >= 0 ? 'text-income' : 'text-expense'
                  )}
                >
                  {formatCurrencyFromPaise(ab.currentBalancePaise, { currency })}
                </span>
              </div>
            ))}
        </div>
      )}
    </div>
  );
}
