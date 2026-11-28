import { supabase } from '@/lib/supabase';
import type { UserSettings } from '@/types';
import { DEFAULT_CATEGORIES_SEED } from './categoryService';

export const settingsService = {
  async get(userId: string): Promise<UserSettings | null> {
    const { data, error } = await supabase
      .from('user_settings')
      .select('*')
      .eq('user_id', userId)
      .maybeSingle();

    if (error) throw new Error(error.message);
    return (data as UserSettings | null) ?? null;
  },

  async update(
    userId: string,
    patch: Partial<
      Pick<
        UserSettings,
        'currency' | 'date_format' | 'theme' | 'default_account_id' | 'category_rules'
      >
    >
  ): Promise<UserSettings> {
    const { data, error } = await supabase
      .from('user_settings')
      .upsert(
        {
          user_id: userId,
          ...patch,
        },
        { onConflict: 'user_id' }
      )
      .select()
      .single();

    if (error) throw new Error(error.message);
    return data as UserSettings;
  },

  async learnCategoryRule(
    userId: string,
    merchantKey: string,
    categoryId: string,
    existingRules: Record<string, string>
  ): Promise<UserSettings | null> {
    if (!merchantKey || !categoryId) return null;
    if (existingRules[merchantKey] === categoryId) return null;
    const nextRules = { ...existingRules, [merchantKey]: categoryId };
    return this.update(userId, { category_rules: nextRules });
  },

  /**
   * Idempotent safeguard in case a user signed up before triggers were installed.
   * Ensures profile, default accounts, categories, and settings exist.
   */
  async ensureUserProvisioned(userId: string, email?: string | null): Promise<void> {
    // Profile
    const { data: profile } = await supabase
      .from('profiles')
      .select('id')
      .eq('user_id', userId)
      .maybeSingle();

    if (!profile) {
      await supabase.from('profiles').upsert(
        {
          id: userId,
          user_id: userId,
          email: email ?? null,
        },
        { onConflict: 'user_id' }
      );
    }

    // Categories
    const { count: catCount } = await supabase
      .from('categories')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', userId);

    if ((catCount ?? 0) === 0) {
      await supabase.from('categories').upsert(
        DEFAULT_CATEGORIES_SEED.map((c) => ({
          user_id: userId,
          name: c.name,
          type: c.type,
          icon: c.icon,
          color: c.color,
          is_default: true,
        })),
        { onConflict: 'user_id,name,type' }
      );
    }

    // Accounts
    const { data: existingAccounts } = await supabase
      .from('accounts')
      .select('id')
      .eq('user_id', userId)
      .limit(1);

    let defaultAccountId: string | null = existingAccounts?.[0]?.id ?? null;

    if (!defaultAccountId) {
      const today = new Date().toISOString().slice(0, 10);
      const { data: createdAccs } = await supabase
        .from('accounts')
        .insert([
          {
            user_id: userId,
            name: 'Primary Bank Account',
            account_type: 'bank_account',
            opening_balance: 0,
            opening_balance_date: today,
            currency: 'INR',
          },
          {
            user_id: userId,
            name: 'UPI Wallet',
            account_type: 'upi',
            opening_balance: 0,
            opening_balance_date: today,
            currency: 'INR',
          },
          {
            user_id: userId,
            name: 'Cash',
            account_type: 'cash',
            opening_balance: 0,
            opening_balance_date: today,
            currency: 'INR',
          },
        ])
        .select('id');
      defaultAccountId = createdAccs?.[0]?.id ?? null;
    }

    // Settings
    const existingSettings = await this.get(userId);
    if (!existingSettings) {
      await this.update(userId, {
        currency: 'INR',
        date_format: 'DD/MM/YYYY',
        theme: 'light',
        default_account_id: defaultAccountId,
        category_rules: {},
      });
    }
  },
};
