-- =============================================================================
-- 003_indexes.sql
-- Performance Indexes for LedgerCal
-- Optimizes calendar range queries, account balances, category grouping & dedup
-- =============================================================================

-- Accounts indexes
CREATE INDEX IF NOT EXISTS idx_accounts_user_id
  ON public.accounts (user_id);

CREATE INDEX IF NOT EXISTS idx_accounts_user_active
  ON public.accounts (user_id, is_archived);

-- Categories indexes
CREATE INDEX IF NOT EXISTS idx_categories_user_type
  ON public.categories (user_id, type);

-- Import batches indexes
CREATE INDEX IF NOT EXISTS idx_import_batches_user_date
  ON public.import_batches (user_id, import_date DESC);

-- Transactions indexes
-- Primary calendar & date-range query index
CREATE INDEX IF NOT EXISTS idx_transactions_user_date
  ON public.transactions (user_id, date DESC, created_at DESC);

-- Account-filtered date range & balance calculation index
CREATE INDEX IF NOT EXISTS idx_transactions_user_account_date
  ON public.transactions (user_id, account_id, date);

-- Category-filtered analytics & reporting index
CREATE INDEX IF NOT EXISTS idx_transactions_user_category_date
  ON public.transactions (user_id, category_id, date);

-- Type & transfer filtering index
CREATE INDEX IF NOT EXISTS idx_transactions_user_type_transfer_date
  ON public.transactions (user_id, type, is_transfer, date);

-- Transfer pair lookup index
CREATE INDEX IF NOT EXISTS idx_transactions_transfer_group
  ON public.transactions (transfer_group_id)
  WHERE transfer_group_id IS NOT NULL;

-- Import batch lookup & rollback index
CREATE INDEX IF NOT EXISTS idx_transactions_import_batch
  ON public.transactions (import_batch_id)
  WHERE import_batch_id IS NOT NULL;

-- Reference ID duplicate detection index
CREATE INDEX IF NOT EXISTS idx_transactions_user_reference_id
  ON public.transactions (user_id, reference_id)
  WHERE reference_id IS NOT NULL AND reference_id <> '';

-- User settings index
CREATE INDEX IF NOT EXISTS idx_user_settings_user_id
  ON public.user_settings (user_id);
