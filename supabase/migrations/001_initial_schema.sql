-- =============================================================================
-- 001_initial_schema.sql
-- LedgerCal Personal Expense Tracker - Core Database Schema
-- Execute in Supabase SQL Editor
-- =============================================================================

-- Enable required extensions
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- -----------------------------------------------------------------------------
-- Helper trigger function to maintain updated_at timestamps
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;

-- -----------------------------------------------------------------------------
-- 1. profiles
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  user_id UUID NOT NULL UNIQUE REFERENCES auth.users(id) ON DELETE CASCADE,
  email TEXT,
  full_name TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

DROP TRIGGER IF EXISTS trg_profiles_updated_at ON public.profiles;
CREATE TRIGGER trg_profiles_updated_at
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- -----------------------------------------------------------------------------
-- 2. accounts
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.accounts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name TEXT NOT NULL CHECK (char_length(trim(name)) > 0),
  account_type TEXT NOT NULL CHECK (
    account_type IN (
      'bank_account',
      'upi',
      'cash',
      'savings_account',
      'credit_card',
      'other'
    )
  ),
  opening_balance NUMERIC(14, 2) NOT NULL DEFAULT 0.00,
  opening_balance_date DATE NOT NULL DEFAULT CURRENT_DATE,
  currency TEXT NOT NULL DEFAULT 'INR',
  is_archived BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

DROP TRIGGER IF EXISTS trg_accounts_updated_at ON public.accounts;
CREATE TRIGGER trg_accounts_updated_at
  BEFORE UPDATE ON public.accounts
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- -----------------------------------------------------------------------------
-- 3. categories
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.categories (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name TEXT NOT NULL CHECK (char_length(trim(name)) > 0),
  type TEXT NOT NULL CHECK (type IN ('income', 'expense')),
  icon TEXT NOT NULL DEFAULT 'tag',
  color TEXT NOT NULL DEFAULT '#64748b',
  is_default BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_categories_user_name_type UNIQUE (user_id, name, type)
);

-- -----------------------------------------------------------------------------
-- 4. import_batches
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.import_batches (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  file_name TEXT NOT NULL,
  file_type TEXT NOT NULL DEFAULT 'csv',
  account_id UUID REFERENCES public.accounts(id) ON DELETE SET NULL,
  import_date TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  transaction_count INTEGER NOT NULL DEFAULT 0 CHECK (transaction_count >= 0),
  status TEXT NOT NULL DEFAULT 'completed' CHECK (
    status IN ('pending', 'completed', 'partial', 'failed', 'rolled_back')
  ),
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- -----------------------------------------------------------------------------
-- 5. transactions
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.transactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  account_id UUID REFERENCES public.accounts(id) ON DELETE SET NULL,
  date DATE NOT NULL,
  description TEXT NOT NULL CHECK (char_length(trim(description)) > 0),
  amount NUMERIC(14, 2) NOT NULL CHECK (amount >= 0),
  type TEXT NOT NULL CHECK (type IN ('income', 'expense')),
  category_id UUID REFERENCES public.categories(id) ON DELETE SET NULL,
  payment_method TEXT NOT NULL DEFAULT 'UPI',
  notes TEXT DEFAULT '',
  reference_id TEXT,
  import_batch_id UUID REFERENCES public.import_batches(id) ON DELETE SET NULL,
  is_transfer BOOLEAN NOT NULL DEFAULT FALSE,
  transfer_group_id UUID,
  counterparty_account_id UUID REFERENCES public.accounts(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

DROP TRIGGER IF EXISTS trg_transactions_updated_at ON public.transactions;
CREATE TRIGGER trg_transactions_updated_at
  BEFORE UPDATE ON public.transactions
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- -----------------------------------------------------------------------------
-- 6. user_settings
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.user_settings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL UNIQUE REFERENCES auth.users(id) ON DELETE CASCADE,
  currency TEXT NOT NULL DEFAULT 'INR',
  date_format TEXT NOT NULL DEFAULT 'DD/MM/YYYY',
  theme TEXT NOT NULL DEFAULT 'light' CHECK (theme IN ('light', 'dark', 'system')),
  default_account_id UUID REFERENCES public.accounts(id) ON DELETE SET NULL,
  category_rules JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

DROP TRIGGER IF EXISTS trg_user_settings_updated_at ON public.user_settings;
CREATE TRIGGER trg_user_settings_updated_at
  BEFORE UPDATE ON public.user_settings
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- -----------------------------------------------------------------------------
-- Automatic User Provisioning Trigger
-- Seeds profile, default account, settings, and default categories on signup
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_bank_account_id UUID;
BEGIN
  -- 1. Profile
  INSERT INTO public.profiles (id, user_id, email, full_name)
  VALUES (
    NEW.id,
    NEW.id,
    NEW.email,
    COALESCE(NEW.raw_user_meta_data ->> 'full_name', '')
  )
  ON CONFLICT (user_id) DO NOTHING;

  -- 2. Default Accounts
  INSERT INTO public.accounts (user_id, name, account_type, opening_balance, opening_balance_date, currency)
  VALUES (NEW.id, 'Primary Bank Account', 'bank_account', 0.00, CURRENT_DATE, 'INR')
  RETURNING id INTO v_bank_account_id;

  INSERT INTO public.accounts (user_id, name, account_type, opening_balance, opening_balance_date, currency)
  VALUES
    (NEW.id, 'UPI Wallet', 'upi', 0.00, CURRENT_DATE, 'INR'),
    (NEW.id, 'Cash', 'cash', 0.00, CURRENT_DATE, 'INR');

  -- 3. Default User Settings
  INSERT INTO public.user_settings (user_id, currency, date_format, theme, default_account_id)
  VALUES (NEW.id, 'INR', 'DD/MM/YYYY', 'light', v_bank_account_id)
  ON CONFLICT (user_id) DO NOTHING;

  -- 4. Default Expense Categories
  INSERT INTO public.categories (user_id, name, type, icon, color, is_default)
  VALUES
    (NEW.id, 'Food', 'expense', 'utensils', '#ef4444', TRUE),
    (NEW.id, 'Groceries', 'expense', 'shopping-basket', '#f97316', TRUE),
    (NEW.id, 'Travel', 'expense', 'car', '#3b82f6', TRUE),
    (NEW.id, 'Fuel', 'expense', 'fuel', '#eab308', TRUE),
    (NEW.id, 'Shopping', 'expense', 'shopping-bag', '#ec4899', TRUE),
    (NEW.id, 'Entertainment', 'expense', 'film', '#8b5cf6', TRUE),
    (NEW.id, 'Bills & Utilities', 'expense', 'zap', '#06b6d4', TRUE),
    (NEW.id, 'Rent', 'expense', 'home', '#6366f1', TRUE),
    (NEW.id, 'Health', 'expense', 'heart-pulse', '#10b981', TRUE),
    (NEW.id, 'Education', 'expense', 'graduation-cap', '#0ea5e9', TRUE),
    (NEW.id, 'Subscriptions', 'expense', 'repeat', '#a855f7', TRUE),
    (NEW.id, 'Personal Care', 'expense', 'sparkles', '#f43f5e', TRUE),
    (NEW.id, 'Miscellaneous', 'expense', 'layers', '#64748b', TRUE),
    -- Default Income Categories
    (NEW.id, 'Salary', 'income', 'briefcase', '#16a34a', TRUE),
    (NEW.id, 'Freelance', 'income', 'laptop', '#059669', TRUE),
    (NEW.id, 'Business', 'income', 'building-2', '#0d9488', TRUE),
    (NEW.id, 'Interest', 'income', 'percent', '#22c55e', TRUE),
    (NEW.id, 'Refund', 'income', 'rotate-ccw', '#14b8a6', TRUE),
    (NEW.id, 'Other Income', 'income', 'plus-circle', '#84cc16', TRUE)
  ON CONFLICT (user_id, name, type) DO NOTHING;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_new_user();
