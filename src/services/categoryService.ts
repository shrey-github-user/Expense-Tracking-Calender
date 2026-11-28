import { supabase } from '@/lib/supabase';
import type { Category, TransactionType } from '@/types';

export interface CreateCategoryInput {
  name: string;
  type: TransactionType;
  icon: string;
  color: string;
}

export interface UpdateCategoryInput {
  name?: string;
  icon?: string;
  color?: string;
}

export const DEFAULT_CATEGORIES_SEED: CreateCategoryInput[] = [
  { name: 'Food', type: 'expense', icon: 'utensils', color: '#ef4444' },
  { name: 'Groceries', type: 'expense', icon: 'shopping-basket', color: '#f97316' },
  { name: 'Travel', type: 'expense', icon: 'car', color: '#3b82f6' },
  { name: 'Fuel', type: 'expense', icon: 'fuel', color: '#eab308' },
  { name: 'Shopping', type: 'expense', icon: 'shopping-bag', color: '#ec4899' },
  { name: 'Entertainment', type: 'expense', icon: 'film', color: '#8b5cf6' },
  { name: 'Bills & Utilities', type: 'expense', icon: 'zap', color: '#06b6d4' },
  { name: 'Rent', type: 'expense', icon: 'home', color: '#6366f1' },
  { name: 'Health', type: 'expense', icon: 'heart-pulse', color: '#10b981' },
  { name: 'Education', type: 'expense', icon: 'graduation-cap', color: '#0ea5e9' },
  { name: 'Subscriptions', type: 'expense', icon: 'repeat', color: '#a855f7' },
  { name: 'Personal Care', type: 'expense', icon: 'sparkles', color: '#f43f5e' },
  { name: 'Miscellaneous', type: 'expense', icon: 'layers', color: '#64748b' },
  { name: 'Salary', type: 'income', icon: 'briefcase', color: '#16a34a' },
  { name: 'Freelance', type: 'income', icon: 'laptop', color: '#059669' },
  { name: 'Business', type: 'income', icon: 'building-2', color: '#0d9488' },
  { name: 'Interest', type: 'income', icon: 'percent', color: '#22c55e' },
  { name: 'Refund', type: 'income', icon: 'rotate-ccw', color: '#14b8a6' },
  { name: 'Other Income', type: 'income', icon: 'plus-circle', color: '#84cc16' },
];

export const categoryService = {
  async list(userId: string): Promise<Category[]> {
    const { data, error } = await supabase
      .from('categories')
      .select('*')
      .eq('user_id', userId)
      .order('type', { ascending: true })
      .order('name', { ascending: true });

    if (error) throw new Error(error.message);
    return (data ?? []) as Category[];
  },

  async create(userId: string, input: CreateCategoryInput): Promise<Category> {
    const { data, error } = await supabase
      .from('categories')
      .insert({
        user_id: userId,
        name: input.name.trim(),
        type: input.type,
        icon: input.icon || 'tag',
        color: input.color || '#64748b',
        is_default: false,
      })
      .select()
      .single();

    if (error) throw new Error(error.message);
    return data as Category;
  },

  async update(
    userId: string,
    categoryId: string,
    input: UpdateCategoryInput
  ): Promise<Category> {
    const payload: Record<string, unknown> = {};
    if (input.name !== undefined) payload.name = input.name.trim();
    if (input.icon !== undefined) payload.icon = input.icon;
    if (input.color !== undefined) payload.color = input.color;

    const { data, error } = await supabase
      .from('categories')
      .update(payload)
      .eq('id', categoryId)
      .eq('user_id', userId)
      .select()
      .single();

    if (error) throw new Error(error.message);
    return data as Category;
  },

  /**
   * Reassigns all transactions from `categoryId` to `reassignToCategoryId` (if provided)
   * before deleting the category.
   */
  async removeWithReassign(
    userId: string,
    categoryId: string,
    reassignToCategoryId?: string | null
  ): Promise<void> {
    if (reassignToCategoryId) {
      const { error: reassignError } = await supabase
        .from('transactions')
        .update({ category_id: reassignToCategoryId })
        .eq('user_id', userId)
        .eq('category_id', categoryId);

      if (reassignError) throw new Error(reassignError.message);
    }

    const { error } = await supabase
      .from('categories')
      .delete()
      .eq('id', categoryId)
      .eq('user_id', userId);

    if (error) throw new Error(error.message);
  },

  async getTransactionCount(userId: string, categoryId: string): Promise<number> {
    const { count, error } = await supabase
      .from('transactions')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', userId)
      .eq('category_id', categoryId);

    if (error) throw new Error(error.message);
    return count ?? 0;
  },
};
