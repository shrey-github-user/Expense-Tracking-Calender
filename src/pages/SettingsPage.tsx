import { useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileText,
  Loader2,
  RotateCcw,
  Trash2,
  Upload,
} from 'lucide-react';
import { useAuth } from '@/components/auth/AuthContext';
import {
  useAccounts,
  useAllTransactions,
  useCategories,
  useFinanceMutations,
  useUserSettings,
} from '@/hooks/useFinanceData';
import { applyTheme } from '@/hooks/useTheme';
import { backupService } from '@/services/backupService';
import { exportService } from '@/services/exportService';
import { settingsService } from '@/services/settingsService';
import type { BackupPayload, UserSettings } from '@/types';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input, Label, Select } from '@/components/ui/input';

export function SettingsPage() {
  const { user } = useAuth();
  const userId = user?.id ?? '';
  const qc = useQueryClient();
  const navigate = useNavigate();
  const restoreInputRef = useRef<HTMLInputElement | null>(null);

  const accountsQuery = useAccounts();
  const categoriesQuery = useCategories();
  const transactionsQuery = useAllTransactions();
  const settingsQuery = useUserSettings();
  const { updateSettings } = useFinanceMutations();

  const accounts = accountsQuery.data ?? [];
  const categories = categoriesQuery.data ?? [];
  const transactions = transactionsQuery.data ?? [];
  const settings = settingsQuery.data;

  const [currency, setCurrency] = useState(settings?.currency ?? 'INR');
  const [dateFormat, setDateFormat] = useState<UserSettings['date_format']>(
    settings?.date_format ?? 'DD/MM/YYYY'
  );
  const [theme, setTheme] = useState<UserSettings['theme']>(
    settings?.theme ?? 'light'
  );
  const [defaultAccountId, setDefaultAccountId] = useState(
    settings?.default_account_id ?? ''
  );
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Backup restore state
  const [pendingBackup, setPendingBackup] = useState<BackupPayload | null>(null);
  const [restoring, setRestoring] = useState(false);

  // Reset confirmation state
  const [resetDialogOpen, setResetDialogOpen] = useState(false);
  const [resetConfirmText, setResetConfirmText] = useState('');
  const [resetting, setResetting] = useState(false);

  const handleSavePreferences = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatusMsg(null);
    setErrorMsg(null);
    try {
      applyTheme(theme);
      await updateSettings.mutateAsync({
        currency,
        date_format: dateFormat,
        theme,
        default_account_id: defaultAccountId || null,
      });
      setStatusMsg('Preferences saved.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save preferences.');
    }
  };

  const handleSelectBackupFile = async (file: File) => {
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const validated = backupService.validateBackupFile(parsed);
      setPendingBackup(validated);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Invalid backup JSON file.'
      );
    }
  };

  const handleConfirmRestore = async () => {
    if (!pendingBackup) return;
    setRestoring(true);
    setErrorMsg(null);
    try {
      await backupService.restoreBackup(userId, pendingBackup);
      qc.invalidateQueries();
      setPendingBackup(null);
      setStatusMsg(
        `Restored ${pendingBackup.accounts.length} account(s), ${pendingBackup.categories.length} category(ies), and ${pendingBackup.transactions.length} transaction(s).`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to restore backup.');
    } finally {
      setRestoring(false);
    }
  };

  const handleConfirmReset = async () => {
    if (resetConfirmText !== 'RESET') return;
    setResetting(true);
    setErrorMsg(null);
    try {
      await backupService.resetUserData(userId);
      await settingsService.ensureUserProvisioned(userId, user?.email);
      qc.invalidateQueries();
      setResetDialogOpen(false);
      setResetConfirmText('');
      setStatusMsg('All personal ledger data has been reset to defaults.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to reset data.');
    } finally {
      setResetting(false);
    }
  };

  return (
    <div className="space-y-6 max-w-4xl">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Settings & Backup</h1>
        <p className="text-sm text-muted-foreground">
          Manage display preferences, portable JSON backups, CSV/PDF exports, and data
          reset.
        </p>
      </div>

      {statusMsg && (
        <div className="flex items-center gap-2 rounded-xl border border-income/30 bg-income-muted p-3.5 text-sm text-income">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{statusMsg}</span>
        </div>
      )}

      {errorMsg && (
        <div className="flex items-center gap-2 rounded-xl border border-destructive/30 bg-destructive/10 p-3.5 text-sm text-destructive">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Preferences */}
      <Card>
        <CardHeader>
          <CardTitle>Application Preferences</CardTitle>
          <CardDescription>
            Currency, date formatting, appearance, and default account.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSavePreferences} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label htmlFor="set-currency">Primary Currency</Label>
                <Select
                  id="set-currency"
                  value={currency}
                  onChange={(e) => setCurrency(e.target.value)}
                >
                  <option value="INR">INR (₹)</option>
                  <option value="USD">USD ($)</option>
                  <option value="EUR">EUR (€)</option>
                  <option value="GBP">GBP (£)</option>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="set-date">Date Format</Label>
                <Select
                  id="set-date"
                  value={dateFormat}
                  onChange={(e) =>
                    setDateFormat(e.target.value as UserSettings['date_format'])
                  }
                >
                  <option value="DD/MM/YYYY">DD/MM/YYYY</option>
                  <option value="MM/DD/YYYY">MM/DD/YYYY</option>
                  <option value="YYYY-MM-DD">YYYY-MM-DD</option>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="set-theme">Theme</Label>
                <Select
                  id="set-theme"
                  value={theme}
                  onChange={(e) => setTheme(e.target.value as UserSettings['theme'])}
                >
                  <option value="light">Light (Default)</option>
                  <option value="dark">Dark</option>
                  <option value="system">System Preference</option>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="set-account">Default Account</Label>
                <Select
                  id="set-account"
                  value={defaultAccountId}
                  onChange={(e) => setDefaultAccountId(e.target.value)}
                >
                  <option value="">None</option>
                  {accounts.map((acc) => (
                    <option key={acc.id} value={acc.id}>
                      {acc.name}
                    </option>
                  ))}
                </Select>
              </div>
            </div>

            <Button type="submit" disabled={updateSettings.isPending}>
              {updateSettings.isPending && (
                <Loader2 className="h-4 w-4 animate-spin" />
              )}
              Save Preferences
            </Button>
          </form>
        </CardContent>
      </Card>

      {/* Data Backup & Export */}
      <Card>
        <CardHeader>
          <CardTitle>Backup & Portable Exports</CardTitle>
          <CardDescription>
            Export your complete Supabase dataset as JSON (accounts, categories,
            transactions, opening balances, and settings) or restore from a previous
            backup.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex flex-wrap gap-3">
            <Button
              onClick={() => backupService.downloadJsonBackup(userId, user?.email ?? null)}
            >
              <Download className="h-4 w-4" />
              Export Complete JSON Backup
            </Button>

            <input
              ref={restoreInputRef}
              type="file"
              accept=".json,application/json"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) handleSelectBackupFile(file);
                e.target.value = '';
              }}
            />
            <Button
              variant="outline"
              onClick={() => restoreInputRef.current?.click()}
            >
              <Upload className="h-4 w-4" />
              Restore from JSON Backup
            </Button>

            <Button
              variant="outline"
              onClick={() =>
                exportService.downloadCsv(
                  transactions,
                  accounts,
                  categories,
                  `LedgerCal_All_Transactions_${new Date().toISOString().slice(0, 10)}.csv`
                )
              }
            >
              <Download className="h-4 w-4" />
              Export Transactions CSV
            </Button>

            <Button variant="outline" onClick={() => navigate('/export')}>
              <FileText className="h-4 w-4" />
              Export PDF Statements
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* Danger Zone */}
      <Card className="border-destructive/40">
        <CardHeader>
          <CardTitle className="text-destructive">Danger Zone</CardTitle>
          <CardDescription>
            Permanently erase all transactions, custom categories, accounts, and import
            history for your account and restore default categories.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Button
            variant="destructive"
            onClick={() => setResetDialogOpen(true)}
          >
            <Trash2 className="h-4 w-4" />
            Reset Personal Data
          </Button>
        </CardContent>
      </Card>

      {/* Restore Confirmation Modal */}
      <Dialog
        open={Boolean(pendingBackup)}
        onOpenChange={(open) => {
          if (!open) setPendingBackup(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Confirm Backup Restore</DialogTitle>
            <DialogDescription>
              Restoring this backup will replace your current accounts, categories, and
              transactions with the backup contents.
            </DialogDescription>
          </DialogHeader>

          {pendingBackup && (
            <div className="space-y-4 text-sm">
              <div className="rounded-lg border bg-muted/40 p-3 space-y-1 text-xs">
                <p>
                  Backup Exported:{' '}
                  <strong>{new Date(pendingBackup.exportedAt).toLocaleString()}</strong>
                </p>
                <p>
                  Accounts: <strong>{pendingBackup.accounts.length}</strong> • Categories:{' '}
                  <strong>{pendingBackup.categories.length}</strong> • Transactions:{' '}
                  <strong>{pendingBackup.transactions.length}</strong>
                </p>
              </div>

              <div className="flex justify-end gap-2">
                <Button variant="outline" onClick={() => setPendingBackup(null)}>
                  Cancel
                </Button>
                <Button
                  variant="destructive"
                  disabled={restoring}
                  onClick={handleConfirmRestore}
                >
                  {restoring && <Loader2 className="h-4 w-4 animate-spin" />}
                  Overwrite & Restore Backup
                </Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Reset Data Confirmation Modal */}
      <Dialog open={resetDialogOpen} onOpenChange={setResetDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Reset All Personal Financial Data?</DialogTitle>
            <DialogDescription>
              This action cannot be undone unless you downloaded a JSON backup first.
              Type <strong>RESET</strong> below to confirm.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4">
            <Input
              placeholder="Type RESET to confirm"
              value={resetConfirmText}
              onChange={(e) => setResetConfirmText(e.target.value)}
            />
            <div className="flex justify-end gap-2">
              <Button
                variant="outline"
                onClick={() => {
                  setResetDialogOpen(false);
                  setResetConfirmText('');
                }}
              >
                Cancel
              </Button>
              <Button
                variant="destructive"
                disabled={resetConfirmText !== 'RESET' || resetting}
                onClick={handleConfirmReset}
              >
                {resetting ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <RotateCcw className="h-4 w-4" />
                )}
                Confirm Reset
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
