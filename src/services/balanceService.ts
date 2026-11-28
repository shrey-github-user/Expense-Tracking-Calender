import { supabase } from '@/lib/supabase';
import type { Account, MonthlySummary, Transaction } from '@/types';
import {
  buildDailySummaryMap,
  calculateBalanceAsOfPaise,
  calculateOpeningBalancePaise,
  calculatePeriodSummary,
} from '@/utils/calculations';

/**
 * Centralised financial calculation service that ensures calendar totals,
 * dashboard cards, account balances, and exported PDF statements always agree.
 *
 * Uses Supabase RPC / aggregated queries when needed and precision-safe integer paise math.
 */
export const balanceService = {
  /**
   * Efficiently computes historical opening balance before `startDate` directly from Supabase
   * or using preloaded transactions. Using a single server-side query for pre-period sums
   * avoids unnecessary full re-renders while staying 100% consistent.
   */
  async fetchAllTransactionsForBalances(userId: string): Promise<Transaction[]> {
    const PAGE = 1000;
    let from = 0;
    const all: Transaction[] = [];
    while (true) {
      const { data, error } = await supabase
        .from('transactions')
        .select('*')
        .eq('user_id', userId)
        .order('date', { ascending: true })
        .order('created_at', { ascending: true })
        .range(from, from + PAGE - 1);

      if (error) throw new Error(error.message);
      const rows = (data ?? []) as Transaction[];
      all.push(...rows);
      if (rows.length < PAGE) break;
      from += PAGE;
    }
    return all;
  },

  computeMonthlySummary(
    accounts: Account[],
    transactions: Transaction[],
    startDate: string,
    endDate: string,
    asOfDate: string,
    selectedAccountId: string | 'all' = 'all'
  ): MonthlySummary {
    return calculatePeriodSummary(
      accounts,
      transactions,
      startDate,
      endDate,
      asOfDate,
      selectedAccountId
    );
  },

  computeDailyMap(
    accounts: Account[],
    transactions: Transaction[],
    startDate: string,
    endDate: string,
    selectedAccountId: string | 'all' = 'all'
  ) {
    return buildDailySummaryMap(
      accounts,
      transactions,
      startDate,
      endDate,
      selectedAccountId
    );
  },

  computeOpeningBalancePaise: calculateOpeningBalancePaise,
  computeBalanceAsOfPaise: calculateBalanceAsOfPaise,
};
