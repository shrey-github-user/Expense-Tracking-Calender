import { useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  CheckCircle2,
  FileSpreadsheet,
  FileText,
  Loader2,
  ShieldCheck,
  Upload,
} from 'lucide-react';
import { useAuth } from '@/components/auth/AuthContext';
import {
  useAccounts,
  useAllTransactions,
  useCategories,
  useImportBatches,
  useUserSettings,
} from '@/hooks/useFinanceData';
import {
  autoDetectColumnMapping,
  importService,
  mapRawRowsToPreview,
  parseStatementFile,
  type RawExtractedTable,
} from '@/services/importService';
import { settingsService } from '@/services/settingsService';
import { transactionService } from '@/services/transactionService';
import type { ColumnMapping, ParsedStatementRow, TransactionType } from '@/types';
import { extractMerchantKey } from '@/utils/categorizer';
import { formatCurrency } from '@/utils/currency';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input, Label, Select } from '@/components/ui/input';
import { cn } from '@/lib/utils';

type Step = 'upload' | 'mapping' | 'preview' | 'done';

export function ImportPage() {
  const { user } = useAuth();
  const userId = user?.id ?? '';
  const qc = useQueryClient();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const accountsQuery = useAccounts();
  const categoriesQuery = useCategories();
  const transactionsQuery = useAllTransactions();
  const settingsQuery = useUserSettings();
  const batchesQuery = useImportBatches();

  const accounts = accountsQuery.data ?? [];
  const categories = categoriesQuery.data ?? [];
  const existingTransactions = transactionsQuery.data ?? [];
  const settings = settingsQuery.data;
  const currency = settings?.currency ?? 'INR';
  const learnedRules = settings?.category_rules ?? {};

  const [step, setStep] = useState<Step>('upload');
  const [dragActive, setDragActive] = useState(false);
  const [parsing, setParsing] = useState(false);
  const [parseError, setParseError] = useState<string | null>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [targetAccountId, setTargetAccountId] = useState<string>('');
  const [extracted, setExtracted] = useState<RawExtractedTable | null>(null);
  const [mapping, setMapping] = useState<ColumnMapping>({
    dateColumn: '',
    descriptionColumn: '',
    debitColumn: '',
    creditColumn: '',
    amountColumn: '',
    typeColumn: '',
    balanceColumn: '',
    referenceColumn: '',
    paymentMethodColumn: '',
  });
  const [previewRows, setPreviewRows] = useState<ParsedStatementRow[]>([]);
  const [importing, setImporting] = useState(false);
  const [importedCount, setImportedCount] = useState(0);

  const resolvedTargetAccountId =
    targetAccountId || settings?.default_account_id || accounts[0]?.id || '';

  const handleFile = async (file: File) => {
    setParseError(null);
    setParsing(true);
    setSelectedFile(file);

    try {
      const table = await parseStatementFile(file);
      if (table.headers.length === 0 && table.rows.length === 0) {
        throw new Error(
          table.warnings[0] || 'No structured rows could be extracted from this file.'
        );
      }
      const detected = autoDetectColumnMapping(table.headers);
      setExtracted(table);
      setMapping(detected);
      setStep('mapping');
    } catch (err) {
      setParseError(err instanceof Error ? err.message : 'Failed to parse statement.');
    } finally {
      setParsing(false);
    }
  };

  const handleGeneratePreview = () => {
    if (!extracted) return;
    const rows = mapRawRowsToPreview(
      extracted.rows,
      mapping,
      categories,
      learnedRules,
      existingTransactions
    );
    setPreviewRows(rows);
    setStep('preview');
  };

  const updateRow = (
    idx: number,
    patch: Partial<ParsedStatementRow>,
    learnCategory = false
  ) => {
    setPreviewRows((prev) =>
      prev.map((row, i) => {
        if (i !== idx) return row;
        const updated = { ...row, ...patch };
        if (learnCategory && patch.categoryId) {
          const key = extractMerchantKey(updated.description);
          if (key) {
            settingsService
              .learnCategoryRule(userId, key, patch.categoryId, learnedRules)
              .then(() => qc.invalidateQueries({ queryKey: ['settings', userId] }))
              .catch(() => {});
          }
        }
        return updated;
      })
    );
  };

  const selectedRows = previewRows.filter((r) => r.selected);
  const duplicateRowsCount = previewRows.filter((r) => r.isDuplicate).length;

  const handleConfirmImport = async () => {
    if (!selectedFile || selectedRows.length === 0) return;
    setImporting(true);
    setParseError(null);

    try {
      const batch = await importService.createBatch(userId, {
        file_name: selectedFile.name,
        file_type: extracted?.fileType ?? 'csv',
        account_id: resolvedTargetAccountId || null,
        transaction_count: selectedRows.length,
        status: 'completed',
        metadata: {
          usedOcr: extracted?.usedOcr ?? false,
          totalParsedRows: previewRows.length,
          duplicatesSkipped: previewRows.filter((r) => r.isDuplicate && !r.selected)
            .length,
        },
      });

      await transactionService.bulkInsert(
        userId,
        selectedRows.map((row) => ({
          account_id: resolvedTargetAccountId || null,
          date: row.date,
          description: row.description,
          amount: row.amount,
          type: row.type,
          category_id: row.categoryId,
          payment_method: row.paymentMethod || 'Bank Transfer',
          reference_id: row.referenceId || null,
          import_batch_id: batch.id,
        }))
      );

      setImportedCount(selectedRows.length);
      qc.invalidateQueries({ queryKey: ['transactions'] });
      qc.invalidateQueries({ queryKey: ['importBatches', userId] });
      setStep('done');
    } catch (err) {
      setParseError(err instanceof Error ? err.message : 'Failed to import transactions.');
    } finally {
      setImporting(false);
    }
  };

  const resetImporter = () => {
    setStep('upload');
    setSelectedFile(null);
    setExtracted(null);
    setPreviewRows([]);
    setParseError(null);
    setImportedCount(0);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Import Bank Statements</h1>
          <p className="text-sm text-muted-foreground">
            100% browser-side parsing for CSV, Excel (.xlsx/.xls), and PDF statements.
            Your files never leave your device.
          </p>
        </div>
        <Badge variant="outline" className="gap-1.5 w-fit">
          <ShieldCheck className="h-3.5 w-3.5 text-income" />
          Zero Third-Party Upload
        </Badge>
      </div>

      {/* Stepper Indicator */}
      <div className="flex items-center gap-2 text-xs font-medium flex-wrap">
        {[
          { key: 'upload', label: '1. Upload Statement' },
          { key: 'mapping', label: '2. Map Columns' },
          { key: 'preview', label: '3. Review & Deduplicate' },
          { key: 'done', label: '4. Imported' },
        ].map((s, idx) => (
          <div
            key={s.key}
            className={cn(
              'rounded-full px-3 py-1 border',
              step === s.key
                ? 'bg-primary text-primary-foreground border-primary'
                : 'bg-card text-muted-foreground'
            )}
          >
            {s.label}
            {idx < 3 && <span className="sr-only"> → </span>}
          </div>
        ))}
      </div>

      {parseError && (
        <div className="flex items-start gap-2 rounded-xl border border-destructive/30 bg-destructive/10 p-4 text-sm text-destructive">
          <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
          <span>{parseError}</span>
        </div>
      )}

      {/* Step 1: Upload */}
      {step === 'upload' && (
        <Card>
          <CardHeader>
            <CardTitle>Select Target Account & Statement File</CardTitle>
            <CardDescription>
              Supports CSV, Excel (.xlsx / .xls), selectable-text PDF, and scanned PDF
              (via local Tesseract OCR).
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-5">
            <div className="max-w-sm space-y-1.5">
              <Label htmlFor="import-account">Target Account</Label>
              <Select
                id="import-account"
                value={resolvedTargetAccountId}
                onChange={(e) => setTargetAccountId(e.target.value)}
              >
                <option value="">Unassigned</option>
                {accounts.map((acc) => (
                  <option key={acc.id} value={acc.id}>
                    {acc.name}
                  </option>
                ))}
              </Select>
            </div>

            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragActive(true);
              }}
              onDragLeave={() => setDragActive(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragActive(false);
                const dropped = e.dataTransfer.files[0];
                if (dropped) handleFile(dropped);
              }}
              className={cn(
                'flex flex-col items-center justify-center rounded-xl border-2 border-dashed p-10 text-center transition-colors cursor-pointer',
                dragActive
                  ? 'border-primary bg-primary/5'
                  : 'border-border hover:border-primary/50 hover:bg-accent/30'
              )}
              onClick={() => fileInputRef.current?.click()}
            >
              <input
                ref={fileInputRef}
                type="file"
                accept=".csv,.xlsx,.xls,.pdf"
                className="hidden"
                onChange={(e) => {
                  const chosen = e.target.files?.[0];
                  if (chosen) handleFile(chosen);
                }}
              />

              {parsing ? (
                <div className="space-y-3 flex flex-col items-center">
                  <Loader2 className="h-10 w-10 animate-spin text-primary" />
                  <p className="text-sm font-medium">
                    Extracting statement rows locally in your browser…
                  </p>
                  <p className="text-xs text-muted-foreground">
                    Scanned PDFs may take a few seconds for local OCR.
                  </p>
                </div>
              ) : (
                <div className="space-y-3 flex flex-col items-center">
                  <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-primary/10 text-primary">
                    <Upload className="h-6 w-6" />
                  </div>
                  <div>
                    <p className="text-sm font-semibold">
                      Drop your bank statement here, or click to browse
                    </p>
                    <p className="text-xs text-muted-foreground mt-1">
                      Accepted formats: .CSV, .XLSX, .XLS, .PDF
                    </p>
                  </div>
                  <div className="flex items-center gap-3 text-xs text-muted-foreground pt-1">
                    <span className="inline-flex items-center gap-1">
                      <FileSpreadsheet className="h-3.5 w-3.5" /> CSV / Excel
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <FileText className="h-3.5 w-3.5" /> Text & Scanned PDF
                    </span>
                  </div>
                </div>
              )}
            </div>
          </CardContent>
        </Card>
      )}

      {/* Step 2: Column Mapping */}
      {step === 'mapping' && extracted && (
        <Card>
          <CardHeader>
            <CardTitle>Map Statement Columns ({selectedFile?.name})</CardTitle>
            <CardDescription>
              Found {extracted.rows.length} rows and {extracted.headers.length} columns.
              Verify how columns map to LedgerCal fields.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-5">
            {extracted.warnings.length > 0 && (
              <div className="rounded-lg border border-amber-300 bg-amber-50 dark:bg-amber-950/40 dark:border-amber-800 p-3 text-xs text-amber-800 dark:text-amber-300 space-y-1">
                {extracted.warnings.map((w, i) => (
                  <p key={i} className="flex items-start gap-2">
                    <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                    <span>{w}</span>
                  </p>
                ))}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {(
                [
                  { key: 'dateColumn', label: 'Date Column *' },
                  { key: 'descriptionColumn', label: 'Description / Narration *' },
                  { key: 'debitColumn', label: 'Debit / Withdrawal Column' },
                  { key: 'creditColumn', label: 'Credit / Deposit Column' },
                  { key: 'amountColumn', label: 'Single Amount Column (if no Dr/Cr)' },
                  { key: 'typeColumn', label: 'Type Column (Cr/Dr)' },
                  { key: 'referenceColumn', label: 'Reference / UTR Number' },
                  { key: 'paymentMethodColumn', label: 'Payment Method / Mode' },
                  { key: 'balanceColumn', label: 'Running Balance Column' },
                ] as const
              ).map((field) => (
                <div key={field.key} className="space-y-1.5">
                  <Label>{field.label}</Label>
                  <Select
                    value={mapping[field.key]}
                    onChange={(e) =>
                      setMapping((prev) => ({
                        ...prev,
                        [field.key]: e.target.value,
                      }))
                    }
                  >
                    <option value="">— Not mapped —</option>
                    {extracted.headers.map((h) => (
                      <option key={h} value={h}>
                        {h}
                      </option>
                    ))}
                  </Select>
                </div>
              ))}
            </div>

            {extracted.rows.length > 0 && (
              <div className="space-y-2">
                <p className="text-xs font-medium text-muted-foreground">
                  Sample Raw Rows (first 3):
                </p>
                <div className="overflow-x-auto rounded-lg border">
                  <table className="w-full text-xs">
                    <thead className="bg-muted/50 border-b">
                      <tr>
                        {extracted.headers.map((h) => (
                          <th key={h} className="px-3 py-2 text-left font-medium">
                            {h}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y">
                      {extracted.rows.slice(0, 3).map((r, i) => (
                        <tr key={i}>
                          {extracted.headers.map((h) => (
                            <td key={h} className="px-3 py-1.5 truncate max-w-[180px]">
                              {r[h]}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            <div className="flex items-center justify-between pt-2">
              <Button variant="outline" onClick={resetImporter}>
                Choose Another File
              </Button>
              <Button onClick={handleGeneratePreview}>
                Preview & Detect Duplicates
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Step 3: Editable Preview + Categorisation + Duplicate Detection */}
      {step === 'preview' && (
        <Card>
          <CardHeader className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <CardTitle>
                Preview & Confirm ({selectedRows.length} of {previewRows.length} selected)
              </CardTitle>
              <CardDescription>
                Edit any date, description, amount, type, or category. Category edits
                are automatically remembered for future imports.
              </CardDescription>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {duplicateRowsCount > 0 && (
                <Badge variant="warning">
                  {duplicateRowsCount} potential duplicate(s) skipped by default
                </Badge>
              )}
              <Button
                size="sm"
                variant="outline"
                onClick={() =>
                  setPreviewRows((prev) =>
                    prev.map((r) => ({ ...r, selected: !r.isDuplicate }))
                  )
                }
              >
                Select All Non-Duplicates
              </Button>
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            {previewRows.length === 0 ? (
              <div className="py-10 text-center text-sm text-muted-foreground">
                No valid transaction rows matched your column mapping. Go back and
                adjust column assignments.
              </div>
            ) : (
              <div className="overflow-x-auto rounded-xl border">
                <table className="w-full text-xs">
                  <thead className="bg-muted/50 border-b text-[11px] uppercase text-muted-foreground">
                    <tr>
                      <th className="px-3 py-2.5 text-left">Import</th>
                      <th className="px-3 py-2.5 text-left">Date</th>
                      <th className="px-3 py-2.5 text-left">Description</th>
                      <th className="px-3 py-2.5 text-left">Type</th>
                      <th className="px-3 py-2.5 text-left">Category</th>
                      <th className="px-3 py-2.5 text-right">Amount ({currency})</th>
                      <th className="px-3 py-2.5 text-left">Status / Ref</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {previewRows.map((row, idx) => {
                      const typeCats = categories.filter((c) => c.type === row.type);
                      return (
                        <tr
                          key={row.rowIndex}
                          className={cn(
                            row.isDuplicate && 'bg-amber-50/60 dark:bg-amber-950/20',
                            !row.selected && 'opacity-70'
                          )}
                        >
                          <td className="px-3 py-2">
                            <input
                              type="checkbox"
                              checked={row.selected}
                              onChange={(e) =>
                                updateRow(idx, { selected: e.target.checked })
                              }
                            />
                          </td>
                          <td className="px-3 py-2">
                            <Input
                              type="date"
                              className="h-7 w-32 text-xs px-2"
                              value={row.date}
                              onChange={(e) =>
                                updateRow(idx, { date: e.target.value })
                              }
                            />
                          </td>
                          <td className="px-3 py-2 min-w-[200px]">
                            <Input
                              type="text"
                              className="h-7 text-xs px-2"
                              value={row.description}
                              onChange={(e) =>
                                updateRow(idx, { description: e.target.value })
                              }
                            />
                          </td>
                          <td className="px-3 py-2">
                            <Select
                              className="h-7 w-24 text-xs px-1.5"
                              value={row.type}
                              onChange={(e) => {
                                const nextType = e.target.value as TransactionType;
                                const nextCat =
                                  categories.find((c) => c.type === nextType)?.id ??
                                  null;
                                updateRow(idx, {
                                  type: nextType,
                                  categoryId: nextCat,
                                });
                              }}
                            >
                              <option value="expense">Expense</option>
                              <option value="income">Income</option>
                            </Select>
                          </td>
                          <td className="px-3 py-2">
                            <Select
                              className="h-7 w-36 text-xs px-1.5"
                              value={row.categoryId ?? ''}
                              onChange={(e) =>
                                updateRow(
                                  idx,
                                  { categoryId: e.target.value || null },
                                  true
                                )
                              }
                            >
                              <option value="">Uncategorized</option>
                              {typeCats.map((c) => (
                                <option key={c.id} value={c.id}>
                                  {c.name}
                                </option>
                              ))}
                            </Select>
                          </td>
                          <td className="px-3 py-2">
                            <Input
                              type="number"
                              step="0.01"
                              className="h-7 w-24 text-right font-mono text-xs px-2 ml-auto"
                              value={row.amount}
                              onChange={(e) =>
                                updateRow(idx, { amount: Number(e.target.value) || 0 })
                              }
                            />
                          </td>
                          <td className="px-3 py-2 min-w-[160px]">
                            {row.isDuplicate ? (
                              <Badge
                                variant="warning"
                                className="text-[10px]"
                                title={row.duplicateReason}
                              >
                                Duplicate: {row.duplicateReason?.slice(0, 32)}…
                              </Badge>
                            ) : row.parseWarning ? (
                              <Badge variant="warning" className="text-[10px]">
                                {row.parseWarning}
                              </Badge>
                            ) : (
                              <span className="text-[11px] text-muted-foreground">
                                {row.referenceId
                                  ? `Ref: ${row.referenceId}`
                                  : formatCurrency(row.amount, { currency })}
                              </span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
              <Button variant="outline" onClick={() => setStep('mapping')}>
                Back to Column Mapping
              </Button>
              <Button
                disabled={selectedRows.length === 0 || importing}
                onClick={handleConfirmImport}
              >
                {importing && <Loader2 className="h-4 w-4 animate-spin" />}
                Confirm & Import {selectedRows.length} Transaction(s)
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Step 4: Done */}
      {step === 'done' && (
        <Card>
          <CardContent className="p-8 text-center space-y-4">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-income-muted text-income">
              <CheckCircle2 className="h-6 w-6" />
            </div>
            <h2 className="text-lg font-semibold">
              Imported {importedCount} Transaction(s) Successfully
            </h2>
            <p className="text-sm text-muted-foreground max-w-md mx-auto">
              Your calendar, account balances, and analytics have been automatically
              updated.
            </p>
            <div className="flex justify-center gap-2 pt-2">
              <Button variant="outline" onClick={resetImporter}>
                Import Another Statement
              </Button>
              <Button onClick={() => (window.location.href = '/calendar')}>
                View Calendar
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Recent Import Batches */}
      {(batchesQuery.data?.length ?? 0) > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>Recent Import History</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="divide-y text-sm">
              {batchesQuery.data?.map((batch) => (
                <div
                  key={batch.id}
                  className="py-2.5 flex items-center justify-between gap-2"
                >
                  <div>
                    <p className="font-medium">{batch.file_name}</p>
                    <p className="text-xs text-muted-foreground">
                      {new Date(batch.import_date).toLocaleString()} •{' '}
                      {batch.file_type.toUpperCase()}
                    </p>
                  </div>
                  <Badge variant="secondary">
                    {batch.transaction_count} transactions
                  </Badge>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
