export type TransactionType = 'income' | 'expense';

export type AccountType =
  | 'bank_account'
  | 'upi'
  | 'cash'
  | 'savings_account'
  | 'credit_card'
  | 'other';

export type PaymentMethod =
  | 'UPI'
  | 'Debit Card'
  | 'Credit Card'
  | 'Net Banking'
  | 'Cash'
  | 'Bank Transfer'
  | 'Wallet'
  | 'Other';

export interface Profile {
  id: string;
  user_id: string;
  email: string | null;
  full_name: string | null;
  created_at: string;
  updated_at: string;
}

export interface Account {
  id: string;
  user_id: string;
  name: string;
  account_type: AccountType;
  opening_balance: number;
  opening_balance_date: string; // YYYY-MM-DD
  currency: string;
  is_archived: boolean;
  created_at: string;
  updated_at: string;
}

export interface Category {
  id: string;
  user_id: string;
  name: string;
  type: TransactionType;
  icon: string;
  color: string;
  is_default: boolean;
  created_at: string;
}

export interface Transaction {
  id: string;
  user_id: string;
  account_id: string | null;
  date: string; // YYYY-MM-DD
  description: string;
  amount: number;
  type: TransactionType;
  category_id: string | null;
  payment_method: string;
  notes: string | null;
  reference_id: string | null;
  import_batch_id: string | null;
  is_transfer: boolean;
  transfer_group_id: string | null;
  counterparty_account_id: string | null;
  created_at: string;
  updated_at: string;
}

export interface TransactionWithDetails extends Transaction {
  category?: Category | null;
  account?: Account | null;
  counterparty_account?: Account | null;
}

export interface UserSettings {
  id: string;
  user_id: string;
  currency: string;
  date_format: 'DD/MM/YYYY' | 'MM/DD/YYYY' | 'YYYY-MM-DD';
  theme: 'light' | 'dark' | 'system';
  default_account_id: string | null;
  category_rules: Record<string, string>; // normalized merchant keyword -> category_id
  created_at: string;
  updated_at: string;
}

export interface ImportBatch {
  id: string;
  user_id: string;
  file_name: string;
  file_type: string;
  account_id: string | null;
  import_date: string;
  transaction_count: number;
  status: 'pending' | 'completed' | 'partial' | 'failed' | 'rolled_back';
  metadata: Record<string, unknown>;
  created_at: string;
}

export interface DailySummary {
  date: string; // YYYY-MM-DD
  openingBalancePaise: number;
  totalCreditedPaise: number;
  totalSpentPaise: number;
  netChangePaise: number;
  closingBalancePaise: number;
  transactionCount: number;
  transactions: Transaction[];
}

export interface AccountBalanceSummary {
  account: Account;
  openingBalancePaise: number;
  periodCreditsPaise: number;
  periodDebitsPaise: number;
  currentBalancePaise: number;
}

export interface MonthlySummary {
  openingBalancePaise: number;
  currentBalancePaise: number;
  closingBalancePaise: number;
  totalSpentPaise: number;
  totalCreditedPaise: number;
  netChangePaise: number;
  accountBalances: AccountBalanceSummary[];
}

export interface CategoryGroupSummary {
  categoryId: string | null;
  categoryName: string;
  categoryColor: string;
  categoryIcon: string;
  type: TransactionType;
  totalPaise: number;
  transactions: Transaction[];
}

export type StatementFileType = 'csv' | 'excel' | 'pdf';

export interface ColumnMapping {
  dateColumn: string;
  descriptionColumn: string;
  debitColumn: string;
  creditColumn: string;
  amountColumn: string;
  typeColumn: string;
  balanceColumn: string;
  referenceColumn: string;
  paymentMethodColumn: string;
}

export interface ParsedStatementRow {
  rowIndex: number;
  date: string; // YYYY-MM-DD
  description: string;
  amount: number;
  type: TransactionType;
  categoryId: string | null;
  suggestedCategoryName: string;
  paymentMethod: string;
  referenceId: string;
  balanceAfter?: number | null;
  rawText?: string;
  parseWarning?: string;
  isDuplicate: boolean;
  duplicateReason?: string;
  duplicateMatchId?: string;
  selected: boolean;
}

export interface BackupPayload {
  version: string;
  exportedAt: string;
  userEmail: string | null;
  accounts: Account[];
  categories: Category[];
  transactions: Transaction[];
  user_settings: UserSettings | null;
  import_batches: ImportBatch[];
}
