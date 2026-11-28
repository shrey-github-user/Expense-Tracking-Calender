import { useState } from 'react';
import { AlertCircle, Edit2, Loader2, Plus, Trash2 } from 'lucide-react';
import { useAuth } from '@/components/auth/AuthContext';
import { useCategories, useFinanceMutations } from '@/hooks/useFinanceData';
import { categoryService } from '@/services/categoryService';
import type { Category, TransactionType } from '@/types';
import {
  AVAILABLE_CATEGORY_ICONS,
  CategoryIcon,
} from '@/components/categories/CategoryIcon';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input, Label, Select } from '@/components/ui/input';
import { cn } from '@/lib/utils';

const COLOR_SWATCHES = [
  '#ef4444',
  '#f97316',
  '#eab308',
  '#16a34a',
  '#10b981',
  '#06b6d4',
  '#3b82f6',
  '#6366f1',
  '#8b5cf6',
  '#ec4899',
  '#f43f5e',
  '#64748b',
];

export function CategoriesPage() {
  const { user } = useAuth();
  const userId = user?.id ?? '';
  const categoriesQuery = useCategories();
  const { createCategory, updateCategory, deleteCategory } = useFinanceMutations();

  const categories = categoriesQuery.data ?? [];
  const expenseCategories = categories.filter((c) => c.type === 'expense');
  const incomeCategories = categories.filter((c) => c.type === 'income');

  // Create / Edit modal state
  const [formOpen, setFormOpen] = useState(false);
  const [editingCat, setEditingCat] = useState<Category | null>(null);
  const [name, setName] = useState('');
  const [type, setType] = useState<TransactionType>('expense');
  const [color, setColor] = useState('#3b82f6');
  const [icon, setIcon] = useState('tag');
  const [formError, setFormError] = useState<string | null>(null);

  // Safe Delete + Reassign modal state
  const [deletingCat, setDeletingCat] = useState<Category | null>(null);
  const [linkedTxCount, setLinkedTxCount] = useState(0);
  const [reassignTargetId, setReassignTargetId] = useState('');
  const [checkingDelete, setCheckingDelete] = useState(false);

  const openCreate = (defaultType: TransactionType = 'expense') => {
    setEditingCat(null);
    setName('');
    setType(defaultType);
    setColor(defaultType === 'income' ? '#16a34a' : '#3b82f6');
    setIcon('tag');
    setFormError(null);
    setFormOpen(true);
  };

  const openEdit = (cat: Category) => {
    setEditingCat(cat);
    setName(cat.name);
    setType(cat.type);
    setColor(cat.color);
    setIcon(cat.icon);
    setFormError(null);
    setFormOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!name.trim()) {
      setFormError('Category name is required.');
      return;
    }

    try {
      if (editingCat) {
        await updateCategory.mutateAsync({
          id: editingCat.id,
          patch: { name: name.trim(), color, icon },
        });
      } else {
        await createCategory.mutateAsync({
          name: name.trim(),
          type,
          color,
          icon,
        });
      }
      setFormOpen(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Failed to save category.');
    }
  };

  const initiateDelete = async (cat: Category) => {
    setCheckingDelete(true);
    setDeletingCat(cat);
    try {
      const count = await categoryService.getTransactionCount(userId, cat.id);
      setLinkedTxCount(count);
      const fallback = categories.find(
        (c) => c.type === cat.type && c.id !== cat.id
      );
      setReassignTargetId(fallback?.id ?? '');
    } finally {
      setCheckingDelete(false);
    }
  };

  const confirmDelete = async () => {
    if (!deletingCat) return;
    await deleteCategory.mutateAsync({
      categoryId: deletingCat.id,
      reassignToCategoryId: linkedTxCount > 0 ? reassignTargetId || null : null,
    });
    setDeletingCat(null);
  };

  const renderSection = (
    title: string,
    list: Category[],
    sectionType: TransactionType
  ) => (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between pb-3">
        <div className="flex items-center gap-2">
          <CardTitle>{title}</CardTitle>
          <Badge variant={sectionType === 'income' ? 'income' : 'expense'}>
            {list.length}
          </Badge>
        </div>
        <Button size="sm" variant="outline" onClick={() => openCreate(sectionType)}>
          <Plus className="h-3.5 w-3.5" />
          Add {sectionType === 'income' ? 'Income' : 'Expense'} Category
        </Button>
      </CardHeader>
      <CardContent>
        {list.length === 0 ? (
          <p className="text-sm text-muted-foreground py-6 text-center">
            No {sectionType} categories defined.
          </p>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {list.map((cat) => (
              <div
                key={cat.id}
                className="flex items-center justify-between rounded-xl border bg-background/60 px-3.5 py-2.5"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-white"
                    style={{ backgroundColor: cat.color }}
                  >
                    <CategoryIcon name={cat.icon} className="h-4 w-4" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-sm font-medium truncate">{cat.name}</p>
                    <p className="text-[11px] text-muted-foreground capitalize">
                      {cat.type}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => openEdit(cat)}
                    className="rounded-md p-1.5 text-muted-foreground hover:bg-accent hover:text-foreground"
                    title="Edit category"
                  >
                    <Edit2 className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => initiateDelete(cat)}
                    className="rounded-md p-1.5 text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                    title="Delete category"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Categories</h1>
          <p className="text-sm text-muted-foreground">
            Customize income and expense categories with icons and colors.
          </p>
        </div>
        <Button onClick={() => openCreate('expense')}>
          <Plus className="h-4 w-4" />
          New Category
        </Button>
      </div>

      {categoriesQuery.isLoading ? (
        <div className="flex items-center justify-center py-12">
          <Loader2 className="h-6 w-6 animate-spin text-primary" />
        </div>
      ) : (
        <div className="space-y-6">
          {renderSection('Expense Categories', expenseCategories, 'expense')}
          {renderSection('Income Categories', incomeCategories, 'income')}
        </div>
      )}

      {/* Create / Edit Category Dialog */}
      <Dialog open={formOpen} onOpenChange={setFormOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {editingCat ? 'Edit Category' : 'Create Category'}
            </DialogTitle>
            <DialogDescription>
              Categories are private to your account and organize daily calendar views.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSave} className="space-y-4">
            {formError && (
              <div className="flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-xs text-destructive">
                <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                <span>{formError}</span>
              </div>
            )}

            <div className="space-y-1.5">
              <Label htmlFor="cat-name">Category Name</Label>
              <Input
                id="cat-name"
                required
                placeholder="e.g., Dining Out, Investments"
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </div>

            {!editingCat && (
              <div className="space-y-1.5">
                <Label htmlFor="cat-type">Type</Label>
                <Select
                  id="cat-type"
                  value={type}
                  onChange={(e) => setType(e.target.value as TransactionType)}
                >
                  <option value="expense">Expense</option>
                  <option value="income">Income</option>
                </Select>
              </div>
            )}

            <div className="space-y-1.5">
              <Label>Color</Label>
              <div className="flex flex-wrap gap-2">
                {COLOR_SWATCHES.map((swatch) => (
                  <button
                    key={swatch}
                    type="button"
                    onClick={() => setColor(swatch)}
                    className={cn(
                      'h-7 w-7 rounded-full border-2 transition-transform',
                      color === swatch
                        ? 'scale-110 border-foreground'
                        : 'border-transparent'
                    )}
                    style={{ backgroundColor: swatch }}
                    aria-label={`Color ${swatch}`}
                  />
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <Label>Icon</Label>
              <div className="grid grid-cols-7 gap-1.5 max-h-40 overflow-y-auto rounded-lg border p-2">
                {AVAILABLE_CATEGORY_ICONS.map((iconName) => (
                  <button
                    key={iconName}
                    type="button"
                    onClick={() => setIcon(iconName)}
                    className={cn(
                      'flex h-9 w-full items-center justify-center rounded-md border transition-colors',
                      icon === iconName
                        ? 'border-primary bg-primary/10 text-primary'
                        : 'border-transparent hover:bg-accent'
                    )}
                    title={iconName}
                  >
                    <CategoryIcon name={iconName} className="h-4 w-4" />
                  </button>
                ))}
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setFormOpen(false)}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={createCategory.isPending || updateCategory.isPending}
              >
                {(createCategory.isPending || updateCategory.isPending) && (
                  <Loader2 className="h-4 w-4 animate-spin" />
                )}
                {editingCat ? 'Save Category' : 'Create Category'}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* Safe Delete + Reassign Dialog */}
      <Dialog
        open={Boolean(deletingCat)}
        onOpenChange={(open) => {
          if (!open) setDeletingCat(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete &ldquo;{deletingCat?.name}&rdquo;?</DialogTitle>
            <DialogDescription>
              {checkingDelete
                ? 'Checking existing transactions…'
                : linkedTxCount > 0
                  ? `${linkedTxCount} transaction(s) currently use this category. Reassign them before deleting.`
                  : 'No transactions currently use this category. It can be safely deleted.'}
            </DialogDescription>
          </DialogHeader>

          {!checkingDelete && (
            <div className="space-y-4">
              {linkedTxCount > 0 && (
                <div className="space-y-1.5">
                  <Label htmlFor="reassign-cat">Reassign transactions to</Label>
                  <Select
                    id="reassign-cat"
                    value={reassignTargetId}
                    onChange={(e) => setReassignTargetId(e.target.value)}
                  >
                    <option value="">Leave uncategorized</option>
                    {categories
                      .filter(
                        (c) =>
                          c.type === deletingCat?.type && c.id !== deletingCat?.id
                      )
                      .map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                  </Select>
                </div>
              )}

              <div className="flex justify-end gap-2">
                <Button variant="outline" onClick={() => setDeletingCat(null)}>
                  Cancel
                </Button>
                <Button
                  variant="destructive"
                  disabled={deleteCategory.isPending}
                  onClick={confirmDelete}
                >
                  {deleteCategory.isPending && (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  )}
                  Delete Category
                </Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
