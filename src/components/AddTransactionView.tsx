import React, {useEffect, useMemo, useState} from 'react';
import {
  AlertTriangle,
  Briefcase,
  CheckCircle2,
  FolderPlus,
  Gift,
  Laptop,
  Pencil,
  Plus,
  Receipt,
  Save,
  ShoppingBag,
  Tag,
  Trash2,
  TrendingUp,
  Utensils,
  Wallet,
  X,
} from 'lucide-react';
import {useVault} from '../context/VaultContext';
import {t} from '../i18n/translations';
import {useRegisterUnsavedWork} from '../pwa/pwaUpdateManager';
import {
  type ActiveTab,
  normalizeAddEntryMode,
  type Transaction,
  type TransactionType,
} from '../types/finance';
import {
  CURRENCY_META,
  findDuplicateTransaction,
  formatDateDisplay,
  formatMoney,
  getDefaultCategoryId,
  getTodayISO,
  validateTransactionInput,
} from '../utils/formatters';

interface AddTransactionViewProps {
  defaultType?: TransactionType;
  onNavigate: (tab: ActiveTab) => void;
}

type EntryMode = 'quick' | 'guided';
type GuidedStep = 1 | 2 | 3;

function getYesterdayISO(): string {
  const d = new Date();
  d.setDate(d.getDate() - 1);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function getCategoryIcon(name: string) {
  const n = name.toLowerCase();
  if (n.includes('salary') || n.includes('wage')) return Briefcase;
  if (n.includes('freelance') || n.includes('bonus')) return Laptop;
  if (n.includes('invest') || n.includes('interest') || n.includes('dividend')) return TrendingUp;
  if (n.includes('gift') || n.includes('refund')) return Gift;
  if (n.includes('food') || n.includes('grocer') || n.includes('dining')) return Utensils;
  if (n.includes('shop') || n.includes('cloth')) return ShoppingBag;
  if (n.includes('bill') || n.includes('rent') || n.includes('util') || n.includes('elec'))
    return Receipt;
  if (n.includes('cash') || n.includes('wallet')) return Wallet;
  return Tag;
}

export const AddTransactionView: React.FC<AddTransactionViewProps> = ({
  defaultType = 'expense',
  onNavigate,
}) => {
  const {
    settings,
    categories,
    transactions,
    addTransaction,
    updateTransaction,
    deleteTransaction,
  } = useVault();

  // Load user-configured default mode per device from Preferences (defaults: Mobile -> Guided, PC -> Quick)
  const [entryMode, setEntryMode] = useState<EntryMode>(() => {
    const modes = normalizeAddEntryMode(settings.addEntryMode);
    return typeof window !== 'undefined' && window.innerWidth < 1024 ? modes.mobile : modes.desktop;
  });
  const [guidedStep, setGuidedStep] = useState<GuidedStep>(1);

  const [type, setType] = useState<TransactionType>(defaultType);
  const [date, setDate] = useState(getTodayISO());
  const [amount, setAmount] = useState('');
  const [incomeCategoryId, setIncomeCategoryId] = useState(() =>
    getDefaultCategoryId(categories, 'income')
  );
  const [expenseCategoryId, setExpenseCategoryId] = useState(() =>
    getDefaultCategoryId(categories, 'expense')
  );
  const [notes, setNotes] = useState('');
  const [guidedDescription, setGuidedDescription] = useState('');
  const [guidedNotes, setGuidedNotes] = useState('');
  const [paymentMode, setPaymentMode] = useState('');

  const [editingTxId, setEditingTxId] = useState<string | null>(null);
  const [errors, setErrors] = useState<string[]>([]);
  const [duplicateMatch, setDuplicateMatch] = useState<Transaction | null>(null);
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState('');

  const hasUnsavedDraft = Boolean(
    saving ||
      editingTxId ||
      amount.trim() ||
      notes.trim() ||
      guidedDescription.trim() ||
      guidedNotes.trim()
  );
  useRegisterUnsavedWork('add-transaction-page', hasUnsavedDraft);

  const categoryId = type === 'income' ? incomeCategoryId : expenseCategoryId;
  const setActiveCategoryId = (nextId: string) => {
    if (type === 'income') setIncomeCategoryId(nextId);
    else setExpenseCategoryId(nextId);
  };

  const filteredCategories = useMemo(
    () => categories.filter((c) => c.type === type),
    [categories, type]
  );

  const catMap = useMemo(() => new Map(categories.map((c) => [c.id, c.name])), [categories]);

  const latestEntry = useMemo(
    () => [...transactions].sort((a, b) => b.createdAt - a.createdAt)[0] || null,
    [transactions]
  );

  useEffect(() => {
    setType(defaultType);
    setErrors([]);
    setDuplicateMatch(null);
    setEditingTxId(null);
    setGuidedStep(1);
  }, [defaultType]);

  useEffect(() => {
    if (hasUnsavedDraft) return;
    const modes = normalizeAddEntryMode(settings.addEntryMode);
    setEntryMode(
      typeof window !== 'undefined' && window.innerWidth < 1024 ? modes.mobile : modes.desktop
    );
  }, [settings.addEntryMode, hasUnsavedDraft]);

  // Only fill default if categoryId is missing or deleted, never overwrite a valid user selection
  useEffect(() => {
    const incValid = categories.some((c) => c.type === 'income' && c.id === incomeCategoryId);
    if (!incValid) {
      setIncomeCategoryId(getDefaultCategoryId(categories, 'income'));
    }
    const expValid = categories.some((c) => c.type === 'expense' && c.id === expenseCategoryId);
    if (!expValid) {
      setExpenseCategoryId(getDefaultCategoryId(categories, 'expense'));
    }
  }, [categories, incomeCategoryId, expenseCategoryId]);

  const resetFormFields = () => {
    setEditingTxId(null);
    setDate(getTodayISO());
    setAmount('');
    setNotes('');
    setGuidedDescription('');
    setGuidedNotes('');
    setPaymentMode('');
    setGuidedStep(1);
    setDuplicateMatch(null);
    setErrors([]);
    setIncomeCategoryId(getDefaultCategoryId(categories, 'income'));
    setExpenseCategoryId(getDefaultCategoryId(categories, 'expense'));
  };

  const handleSwitchMode = (nextMode: EntryMode) => {
    if (nextMode === entryMode) return;
    if (nextMode === 'guided') {
      if (!guidedDescription && notes) {
        setGuidedDescription(notes);
      }
      setGuidedStep(1);
    } else if (!notes && (guidedDescription || guidedNotes || paymentMode)) {
      const combined = [
        guidedDescription.trim(),
        guidedNotes.trim(),
        paymentMode ? `[${paymentMode}]` : '',
      ]
        .filter(Boolean)
        .join(' · ');
      setNotes(combined);
    }
    setErrors([]);
    setDuplicateMatch(null);
    setEntryMode(nextMode);
  };

  const handleStartEditLatest = () => {
    if (!latestEntry) return;
    const defaultInc = getDefaultCategoryId(categories, 'income');
    const defaultExp = getDefaultCategoryId(categories, 'expense');
    setEditingTxId(latestEntry.id);
    setType(latestEntry.type);
    setDate(latestEntry.date);
    setAmount(String(latestEntry.amount));
    setIncomeCategoryId(latestEntry.type === 'income' ? latestEntry.categoryId : defaultInc);
    setExpenseCategoryId(latestEntry.type === 'expense' ? latestEntry.categoryId : defaultExp);
    setNotes(latestEntry.notes);
    setGuidedDescription(latestEntry.notes);
    setGuidedNotes('');
    setPaymentMode('');
    setGuidedStep(1);
    setErrors([]);
    setDuplicateMatch(null);
    setSavedNotice('');
  };

  const handleDeleteLatest = async () => {
    if (!latestEntry) return;
    setErrors([]);
    setSavedNotice('');
    try {
      await deleteTransaction(latestEntry.id);
      if (editingTxId === latestEntry.id) {
        resetFormFields();
      }
      setSavedNotice('Last recorded entry moved to Trash.');
    } catch (err) {
      setErrors([err instanceof Error ? err.message : 'Unable to delete transaction.']);
    }
  };

  const resolveCombinedNotes = () => {
    if (entryMode === 'quick') {
      return notes.trim();
    }
    return [
      guidedDescription.trim(),
      guidedNotes.trim(),
      paymentMode ? `[${paymentMode}]` : '',
    ]
      .filter(Boolean)
      .join(' · ');
  };

  const performSave = async () => {
    setSaving(true);
    setSavedNotice('');
    try {
      const numericAmount = parseFloat(amount);
      const catName = catMap.get(categoryId) || 'Others';
      const finalNotes = resolveCombinedNotes();

      if (editingTxId) {
        await updateTransaction(editingTxId, {
          date,
          amount: numericAmount,
          categoryId,
          type,
          notes: finalNotes,
        });
        setSavedNotice(
          `Updated ${type === 'income' ? 'Income' : 'Expense'}: ${catName} (${formatMoney(numericAmount, settings.currency, settings.numberFormat)})`
        );
      } else {
        await addTransaction({
          date,
          amount: numericAmount,
          categoryId,
          type,
          notes: finalNotes,
        });
        setSavedNotice(
          `Saved ${type === 'income' ? 'Income' : 'Expense'}: ${catName} (${formatMoney(numericAmount, settings.currency, settings.numberFormat)})`
        );
      }
      resetFormFields();
    } catch (err) {
      setErrors([err instanceof Error ? err.message : 'Unable to save transaction.']);
    } finally {
      setSaving(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (entryMode === 'guided' && guidedStep < 3) {
      handleGuidedNext();
      return;
    }
    setErrors([]);
    setSavedNotice('');

    const validation = validateTransactionInput({date, amount, categoryId, type});
    if (!validation.isValid) {
      setErrors(validation.errors);
      return;
    }

    const numericAmount = parseFloat(amount);
    const finalNotes = resolveCombinedNotes();
    if (!duplicateMatch) {
      const dup = findDuplicateTransaction(
        {date, amount: numericAmount, type, notes: finalNotes},
        transactions,
        editingTxId || undefined
      );
      if (dup) {
        setDuplicateMatch(dup);
        return;
      }
    }

    await performSave();
  };

  const handleGuidedNext = () => {
    setErrors([]);
    setSavedNotice('');
    if (guidedStep === 1) {
      const numericAmount = parseFloat(amount);
      if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
        setErrors(['Please enter a valid amount greater than 0.']);
        return;
      }
      setGuidedStep(2);
      return;
    }
    if (guidedStep === 2) {
      if (!categoryId) {
        setErrors(['Please select a category.']);
        return;
      }
      if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
        setErrors(['Please select a valid date.']);
        return;
      }
      setGuidedStep(3);
    }
  };

  const todayISO = getTodayISO();
  const yesterdayISO = getYesterdayISO();

  return (
    <div className="space-y-5">
      <div className="app-sticky-header -mt-6 pt-6 -mx-4 px-4 sm:-mx-6 sm:px-6 lg:-mx-8 lg:px-8 pb-4 border-b app-border">
        <h1 className="text-xl sm:text-2xl font-bold tracking-tight">
          {t(settings.language, 'addTransaction')}
        </h1>
        <p className="mt-1 text-xs sm:text-sm app-text-muted">
          All amounts are encrypted individually before saving to IndexedDB.
        </p>
      </div>

      <form
        onSubmit={handleSubmit}
        className="max-w-3xl mx-auto rounded-xl border app-surface p-4 sm:p-6 space-y-4"
      >
        {/* Latest Added Entry (Last 1) + inline Quick Form / Guided Mode toggle */}
        <div className="rounded-xl border app-border app-surface-elevated overflow-hidden">
          <div className="px-4 py-2.5 border-b app-border flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-xs sm:text-sm font-semibold">Latest Added Entries</h2>
              <p className="text-[11px] app-text-muted">Last 1 recorded transaction</p>
            </div>
            <div className="inline-flex p-1 rounded-xl border app-border app-surface shrink-0">
              <button
                type="button"
                onClick={() => handleSwitchMode('quick')}
                className={`px-3 py-1 rounded-lg text-xs font-semibold transition-colors min-h-[32px] ${
                  entryMode === 'quick'
                    ? 'app-surface-elevated text-[var(--text-primary)] shadow-sm border app-border'
                    : 'app-text-muted hover:opacity-85'
                }`}
              >
                Quick Form
              </button>
              <button
                type="button"
                onClick={() => handleSwitchMode('guided')}
                className={`px-3 py-1 rounded-lg text-xs font-semibold transition-colors min-h-[32px] ${
                  entryMode === 'guided'
                    ? 'app-surface-elevated text-[var(--text-primary)] shadow-sm border app-border'
                    : 'app-text-muted hover:opacity-85'
                }`}
              >
                Guided Mode
              </button>
            </div>
          </div>

          {!latestEntry ? (
            <div className="px-4 py-3 text-xs app-text-muted">
              {t(settings.language, 'noTransactions')}
            </div>
          ) : (
            <div className="px-4 py-3 flex items-center justify-between gap-3 app-zoom-list-sm">
              <div className="min-w-0">
                <div className="font-medium truncate">
                  {latestEntry.notes || catMap.get(latestEntry.categoryId) || 'Others'}
                </div>
                <div className="app-zoom-list-xs app-text-muted font-mono-tabular mt-0.5 truncate">
                  {formatDateDisplay(latestEntry.date, settings.dateFormat)} ·{' '}
                  {catMap.get(latestEntry.categoryId) || 'Others'}
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <span
                  className="font-semibold font-mono-tabular mr-1"
                  style={{
                    color:
                      latestEntry.type === 'income' ? 'var(--income-text)' : 'var(--expense-text)',
                  }}
                >
                  {formatMoney(latestEntry.amount, settings.currency, settings.numberFormat, {
                    type: latestEntry.type,
                  })}
                </span>
                <button
                  type="button"
                  onClick={handleStartEditLatest}
                  title="Edit last entry without Master Password"
                  aria-label="Edit last entry"
                  className={`p-1.5 rounded-lg border transition-colors min-w-[34px] min-h-[34px] flex items-center justify-center ${
                    editingTxId === latestEntry.id
                      ? 'border-emerald-500 bg-emerald-500/15 text-emerald-400'
                      : 'app-border app-text-secondary hover:opacity-80'
                  }`}
                >
                  <Pencil className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => void handleDeleteLatest()}
                  title="Delete last entry without Master Password"
                  aria-label="Delete last entry"
                  className="p-1.5 rounded-lg border app-border text-rose-400 hover:bg-rose-500/10 min-w-[34px] min-h-[34px] flex items-center justify-center"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}
        </div>

        {savedNotice && (
          <div className="flex items-center gap-2 rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-3.5 py-2.5 text-xs text-emerald-400">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{savedNotice}</span>
          </div>
        )}

        {editingTxId && (
          <div className="flex items-center justify-between gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3.5 py-2 text-xs text-amber-300">
            <span>Editing last recorded entry (no Master Password required).</span>
            <button
              type="button"
              onClick={resetFormFields}
              className="inline-flex items-center gap-1 rounded-lg border border-amber-500/40 px-2.5 py-1 text-[11px] font-medium text-amber-200 hover:opacity-80 shrink-0"
            >
              <X className="w-3 h-3" />
              <span>Cancel Edit</span>
            </button>
          </div>
        )}

        {entryMode === 'quick' ? (
          <>
            {/* Quick Form: Classification Segmented Control */}
            <div>
              <label className="block text-xs font-medium app-text-secondary mb-1.5">
                {t(settings.language, 'classification')}
              </label>
              <div className="grid grid-cols-2 gap-1 p-1 rounded-lg border app-border app-surface-elevated">
                <button
                  type="button"
                  onClick={() => {
                    setType('income');
                    setDuplicateMatch(null);
                  }}
                  className={`py-2.5 text-sm font-semibold rounded-md transition-colors min-h-[42px] ${
                    type === 'income' ? 'bg-emerald-600 text-white' : 'app-text-muted'
                  }`}
                >
                  {t(settings.language, 'income')}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setType('expense');
                    setDuplicateMatch(null);
                  }}
                  className={`py-2.5 text-sm font-semibold rounded-md transition-colors min-h-[42px] ${
                    type === 'expense' ? 'bg-rose-600 text-white' : 'app-text-muted'
                  }`}
                >
                  {t(settings.language, 'expenses')}
                </button>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium app-text-secondary mb-1.5">
                {t(settings.language, 'date')}
              </label>
              <input
                type="date"
                value={date}
                onChange={(e) => {
                  setDate(e.target.value);
                  setDuplicateMatch(null);
                }}
                className="w-full rounded-lg border app-input px-3 py-2.5 text-sm font-mono-tabular min-h-[44px]"
                required
              />
            </div>

            <div className="grid grid-cols-2 gap-3 sm:gap-4">
              <div className="min-w-0">
                <label className="block text-xs font-medium app-text-secondary mb-1.5 truncate">
                  {t(settings.language, 'category')}
                </label>
                <select
                  value={categoryId}
                  onChange={(e) => setActiveCategoryId(e.target.value)}
                  className="w-full rounded-lg border app-input px-3 py-2.5 text-sm min-h-[44px]"
                  required
                >
                  {filteredCategories.map((cat) => (
                    <option key={cat.id} value={cat.id}>
                      {cat.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="min-w-0">
                <label className="block text-xs font-medium app-text-secondary mb-1.5 truncate">
                  {t(settings.language, 'amount')} ({CURRENCY_META[settings.currency].symbol})
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  value={amount}
                  onChange={(e) => {
                    setAmount(e.target.value);
                    setDuplicateMatch(null);
                  }}
                  placeholder="0.00"
                  className="w-full rounded-lg border app-input px-3 py-2.5 text-sm font-mono-tabular min-h-[44px]"
                  required
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium app-text-secondary mb-1.5">
                {t(settings.language, 'notes')}
              </label>
              <textarea
                rows={3}
                value={notes}
                onChange={(e) => {
                  setNotes(e.target.value);
                  setDuplicateMatch(null);
                }}
                placeholder="Merchant, description, or reference..."
                className="w-full rounded-lg border app-input px-3 py-2.5 text-sm resize-none"
              />
            </div>
          </>
        ) : (
          /* Guided Mode: 3-Step Flow */
          <div className="space-y-4">
            {/* Step Indicator Header */}
            <div className="flex items-center justify-between pb-3 border-b app-border">
              <span className="text-xs font-medium app-text-muted">
                Guided Step {guidedStep} of 3
              </span>
              <div className="flex items-center gap-1.5">
                {[1, 2, 3].map((stepNum) => (
                  <span
                    key={stepNum}
                    className={`h-2 rounded-full transition-all ${
                      guidedStep === stepNum ? 'w-6' : 'w-2 opacity-35'
                    }`}
                    style={{
                      backgroundColor:
                        guidedStep === stepNum ? 'var(--accent-primary)' : 'var(--text-muted)',
                    }}
                  />
                ))}
              </div>
            </div>

            {guidedStep === 1 && (
              <div className="space-y-4">
                <div className="grid grid-cols-2 gap-1 p-1 rounded-xl border app-border app-surface-elevated">
                  <button
                    type="button"
                    onClick={() => {
                      setType('expense');
                      setDuplicateMatch(null);
                    }}
                    className={`py-2.5 text-sm font-semibold rounded-lg transition-colors min-h-[44px] ${
                      type === 'expense' ? 'bg-rose-600 text-white' : 'app-text-muted'
                    }`}
                  >
                    − {t(settings.language, 'expenses')}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setType('income');
                      setDuplicateMatch(null);
                    }}
                    className={`py-2.5 text-sm font-semibold rounded-lg transition-colors min-h-[44px] ${
                      type === 'income' ? 'bg-emerald-600 text-white' : 'app-text-muted'
                    }`}
                  >
                    + {t(settings.language, 'income')}
                  </button>
                </div>

                <div>
                  <label className="block text-xs font-medium app-text-secondary mb-1.5">
                    {t(settings.language, 'amount')} ({CURRENCY_META[settings.currency].symbol.trim()})
                  </label>
                  <div className="flex items-center gap-2.5 rounded-xl border app-input px-4 py-2 min-h-[54px]">
                    <span className="text-base font-semibold font-mono-tabular app-text-muted shrink-0">
                      {CURRENCY_META[settings.currency].symbol.trim()}
                    </span>
                    <input
                      type="number"
                      step="0.01"
                      min="0.01"
                      value={amount}
                      onChange={(e) => {
                        setAmount(e.target.value);
                        setErrors([]);
                        setDuplicateMatch(null);
                      }}
                      placeholder="0.00"
                      className="w-full bg-transparent text-xl font-bold font-mono-tabular focus:outline-none"
                      autoFocus
                    />
                  </div>
                </div>
              </div>
            )}

            {guidedStep === 2 && (
              <div className="space-y-4">
                <div>
                  <div className="flex items-center justify-between gap-2 mb-2">
                    <label className="text-xs font-medium app-text-secondary">
                      {t(settings.language, 'category')}
                    </label>
                    <button
                      type="button"
                      onClick={() => onNavigate('preferences')}
                      className="inline-flex items-center gap-1 text-xs font-medium hover:underline"
                      style={{color: 'var(--accent-primary)'}}
                    >
                      <FolderPlus className="w-3.5 h-3.5" />
                      <span>Manage Categories</span>
                    </button>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    {filteredCategories.map((cat) => {
                      const CatIcon = getCategoryIcon(cat.name);
                      const selected = categoryId === cat.id;
                      return (
                        <button
                          key={cat.id}
                          type="button"
                          onClick={() => setActiveCategoryId(cat.id)}
                          className={`flex items-center gap-2.5 rounded-xl border px-3 py-2.5 text-left transition-colors min-h-[46px] ${
                            selected
                              ? 'border-emerald-500 bg-emerald-500/12'
                              : 'app-border app-surface-elevated hover:opacity-90'
                          }`}
                        >
                          <span
                            className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${
                              selected ? 'bg-emerald-500/20 text-emerald-400' : 'app-surface'
                            }`}
                          >
                            <CatIcon className="w-3.5 h-3.5" />
                          </span>
                          <span className="text-xs font-medium truncate">{cat.name}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between gap-2 mb-1.5">
                    <label className="text-xs font-medium app-text-secondary">
                      {t(settings.language, 'date')} ({settings.dateFormat})
                    </label>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          setDate(todayISO);
                          setDuplicateMatch(null);
                        }}
                        className={`px-2.5 py-1 rounded-md border text-[11px] font-medium transition-colors ${
                          date === todayISO
                            ? 'border-emerald-500 bg-emerald-500/15 text-emerald-400'
                            : 'app-border app-text-muted'
                        }`}
                      >
                        Today
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setDate(yesterdayISO);
                          setDuplicateMatch(null);
                        }}
                        className={`px-2.5 py-1 rounded-md border text-[11px] font-medium transition-colors ${
                          date === yesterdayISO
                            ? 'border-emerald-500 bg-emerald-500/15 text-emerald-400'
                            : 'app-border app-text-muted'
                        }`}
                      >
                        Yesterday
                      </button>
                    </div>
                  </div>
                  <input
                    type="date"
                    value={date}
                    onChange={(e) => {
                      setDate(e.target.value);
                      setDuplicateMatch(null);
                    }}
                    className="w-full rounded-xl border app-input px-3.5 py-2.5 text-sm font-mono-tabular min-h-[44px]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium app-text-secondary mb-1.5">
                    Payment Mode (Optional)
                  </label>
                  <select
                    value={paymentMode}
                    onChange={(e) => setPaymentMode(e.target.value)}
                    className="w-full rounded-xl border app-input px-3.5 py-2.5 text-sm min-h-[44px]"
                  >
                    <option value="">Not specified</option>
                    <option value="Card">Card</option>
                    <option value="Cash">Cash</option>
                    <option value="UPI">UPI</option>
                    <option value="Bank Transfer">Bank Transfer</option>
                  </select>
                </div>
              </div>
            )}

            {guidedStep === 3 && (
              <div className="space-y-3.5">
                <div className="rounded-xl border app-border app-surface-elevated px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs">
                  <span className="app-text-muted truncate">
                    {catMap.get(categoryId) || 'Others'} · {formatDateDisplay(date, settings.dateFormat)}
                    {paymentMode ? ` · ${paymentMode}` : ''}
                  </span>
                  <span
                    className="font-bold font-mono-tabular shrink-0"
                    style={{
                      color: type === 'income' ? 'var(--income-text)' : 'var(--expense-text)',
                    }}
                  >
                    {formatMoney(parseFloat(amount) || 0, settings.currency, settings.numberFormat, {
                      type,
                    })}
                  </span>
                </div>

                <div>
                  <label className="block text-xs font-medium app-text-secondary mb-1.5">
                    Description (Optional)
                  </label>
                  <input
                    type="text"
                    value={guidedDescription}
                    onChange={(e) => {
                      setGuidedDescription(e.target.value);
                      setDuplicateMatch(null);
                    }}
                    placeholder="e.g. Weekly groceries, Electricity bill"
                    className="w-full rounded-xl border app-input px-3.5 py-2.5 text-sm min-h-[44px]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium app-text-secondary mb-1.5">
                    Notes (Optional)
                  </label>
                  <textarea
                    rows={3}
                    value={guidedNotes}
                    onChange={(e) => {
                      setGuidedNotes(e.target.value);
                      setDuplicateMatch(null);
                    }}
                    placeholder="Add merchant reference, invoice ID, or note..."
                    className="w-full rounded-xl border app-input px-3.5 py-2.5 text-sm resize-none"
                  />
                </div>
              </div>
            )}
          </div>
        )}

        {errors.length > 0 && (
          <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-400 space-y-1">
            {errors.map((err, i) => (
              <div key={i}>{err}</div>
            ))}
          </div>
        )}

        {duplicateMatch && (
          <div className="rounded-xl border border-amber-500/50 bg-amber-500/10 p-3.5 text-xs space-y-2">
            <div className="flex items-center gap-2 font-semibold text-amber-400">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>Potential Duplicate Detected</span>
            </div>
            <p className="app-text-secondary">
              Similar entry exists on {formatDateDisplay(duplicateMatch.date, settings.dateFormat)} ·{' '}
              <span className="font-mono-tabular">
                {formatMoney(duplicateMatch.amount, settings.currency, settings.numberFormat)}
              </span>{' '}
              {duplicateMatch.notes ? `· "${duplicateMatch.notes}"` : ''}
            </p>
            <div className="flex items-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => void performSave()}
                className="rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white min-h-[36px]"
              >
                Save Anyway
              </button>
              <button
                type="button"
                onClick={() => setDuplicateMatch(null)}
                className="rounded-lg border app-border px-3 py-1.5 text-xs font-medium min-h-[36px]"
              >
                Edit Entry
              </button>
            </div>
          </div>
        )}

        {entryMode === 'quick' ? (
          <div className="pt-2 flex items-center justify-end gap-3">
            <button
              type="button"
              onClick={() => (editingTxId ? resetFormFields() : onNavigate('dashboard'))}
              className="rounded-lg border app-border px-4 py-2.5 text-sm font-medium min-h-[44px]"
            >
              {t(settings.language, 'cancel')}
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 rounded-lg px-5 py-2.5 text-sm font-semibold text-white min-h-[44px] disabled:opacity-60"
              style={{backgroundColor: 'var(--accent-primary)'}}
            >
              {editingTxId ? <Save className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
              <span>
                {saving
                  ? 'Encrypting...'
                  : editingTxId
                    ? 'Update Entry'
                    : t(settings.language, 'save')}
              </span>
            </button>
          </div>
        ) : (
          <div className="pt-2 flex items-center justify-between gap-3">
            {guidedStep > 1 ? (
              <button
                type="button"
                onClick={() => {
                  setErrors([]);
                  setGuidedStep((s) => (s === 3 ? 2 : 1));
                }}
                className="rounded-xl border app-border px-4 py-2.5 text-sm font-medium min-h-[44px]"
              >
                Back
              </button>
            ) : (
              <div />
            )}

            {guidedStep < 3 ? (
              <button
                type="button"
                onClick={handleGuidedNext}
                className="inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-sm font-semibold text-white min-h-[44px]"
                style={{backgroundColor: 'var(--accent-primary)'}}
              >
                Next Step
              </button>
            ) : (
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-sm font-semibold text-white min-h-[44px] disabled:opacity-60"
                style={{backgroundColor: 'var(--accent-primary)'}}
              >
                {editingTxId ? <Save className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
                <span>
                  {saving ? 'Encrypting...' : editingTxId ? 'Update Entry' : 'Save Entry'}
                </span>
              </button>
            )}
          </div>
        )}
      </form>
    </div>
  );
};
