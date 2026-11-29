import React from 'react';
import {createPortal} from 'react-dom';
import {
  AlertTriangle,
  ArrowRightLeft,
  CheckCircle2,
  CloudUpload,
  Database,
  ShieldCheck,
} from 'lucide-react';
import {useCloud} from '../context/CloudContext';
import {useVault} from '../context/VaultContext';
import {formatMoney} from '../utils/formatters';

export const CloudMigrationModal: React.FC = () => {
  const {
    user,
    migrationPrompt,
    migrationBusy,
    migrationError,
    confirmMigrationUpload,
    resolveConflictMerge,
    resolveConflictUseCloud,
    skipOrCancelMigration,
  } = useCloud();
  const {settings} = useVault();

  if (!migrationPrompt || !user) return null;

  const {mode, localCounts, remoteCounts} = migrationPrompt;

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 overflow-y-auto">
      <div className="w-full max-w-lg rounded-2xl border app-surface p-6 shadow-2xl animate-mfa-modal my-auto space-y-5">
        <div className="flex items-start gap-3 pb-4 border-b app-border">
          <div
            className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0"
            style={{
              backgroundColor:
                mode === 'conflict' ? 'rgba(245, 158, 11, 0.14)' : 'rgba(16, 185, 129, 0.14)',
              color: mode === 'conflict' ? '#F59E0B' : 'var(--accent-primary)',
            }}
          >
            {mode === 'conflict' ? (
              <ArrowRightLeft className="w-5 h-5" />
            ) : (
              <CloudUpload className="w-5 h-5" />
            )}
          </div>
          <div>
            <h2 className="text-lg font-bold">
              {mode === 'migrate'
                ? 'Local IndexedDB Data Found — Preview Upload'
                : 'Cloud & Local Data Conflict Detected'}
            </h2>
            <p className="text-xs app-text-muted mt-0.5">
              Account: <span className="font-medium app-text-secondary">{user.email}</span>
            </p>
          </div>
        </div>

        {migrationError && (
          <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-400">
            {migrationError}
          </div>
        )}

        {mode === 'migrate' ? (
          <div className="space-y-4">
            <p className="text-xs sm:text-sm app-text-secondary">
              Your existing encrypted local vault contains records ready to upload to your personal Firebase Firestore account:
            </p>

            <div className="rounded-xl border app-border app-surface-elevated p-4 space-y-2.5 text-xs">
              <div className="flex items-center justify-between">
                <span className="app-text-muted">Transactions</span>
                <span className="font-mono-tabular font-bold text-sm">
                  {localCounts.transactions}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="app-text-muted">Categories</span>
                <span className="font-mono-tabular font-bold text-sm">
                  {localCounts.categories}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="app-text-muted">Trash Bin Entries</span>
                <span className="font-mono-tabular font-bold text-sm">{localCounts.trash}</span>
              </div>
              <div className="flex items-center justify-between pt-2 border-t app-border">
                <span className="app-text-muted">Opening Balance &amp; Preferences</span>
                <span className="font-mono-tabular font-semibold">
                  {formatMoney(
                    settings.openingBalance || 0,
                    settings.currency,
                    settings.numberFormat
                  )}{' '}
                  · {settings.currency} · {settings.dateFormat}
                </span>
              </div>
            </div>

            <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs text-emerald-400 flex items-start gap-2">
              <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5" />
              <span>
                Safe migration guarantee: Your existing local IndexedDB records will remain intact on this device after upload, and record counts are automatically verified.
              </span>
            </div>

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                disabled={migrationBusy}
                onClick={() => void skipOrCancelMigration(false)}
                className="rounded-xl border app-border px-4 py-2.5 text-xs font-medium app-text-secondary min-h-[42px] disabled:opacity-50"
              >
                Skip for Now (Local Only)
              </button>
              <button
                type="button"
                disabled={migrationBusy}
                onClick={() => void confirmMigrationUpload()}
                className="inline-flex items-center justify-center gap-2 rounded-xl px-5 py-2.5 text-xs font-semibold text-white min-h-[42px] disabled:opacity-50"
                style={{backgroundColor: 'var(--accent-primary)'}}
              >
                <CloudUpload className="w-4 h-4" />
                <span>
                  {migrationBusy ? 'Uploading & Verifying...' : 'Confirm & Upload to Cloud'}
                </span>
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-xs text-amber-400 flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>
                Both this device and your cloud account already contain financial data. Choose how you want to synchronize—nothing will be merged or overwritten without your confirmation.
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div className="rounded-xl border app-border app-surface-elevated p-3.5 space-y-1.5">
                <div className="font-semibold flex items-center gap-1.5">
                  <Database className="w-3.5 h-3.5" />
                  <span>This Device (Local)</span>
                </div>
                <div className="font-mono-tabular app-text-muted">
                  {localCounts.transactions} transactions
                </div>
                <div className="font-mono-tabular app-text-muted">
                  {localCounts.categories} categories · {localCounts.trash} trash
                </div>
              </div>

              <div className="rounded-xl border app-border app-surface-elevated p-3.5 space-y-1.5">
                <div className="font-semibold flex items-center gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />
                  <span>Cloud Account</span>
                </div>
                <div className="font-mono-tabular app-text-muted">
                  {remoteCounts.transactions} transactions
                </div>
                <div className="font-mono-tabular app-text-muted">
                  {remoteCounts.categories} categories · {remoteCounts.trash} trash
                </div>
              </div>
            </div>

            <div className="space-y-2 pt-1">
              <button
                type="button"
                disabled={migrationBusy}
                onClick={() => void resolveConflictMerge()}
                className="w-full rounded-xl px-4 py-2.5 text-xs font-semibold text-white min-h-[42px] disabled:opacity-50"
                style={{backgroundColor: 'var(--accent-primary)'}}
              >
                {migrationBusy
                  ? 'Merging Safely...'
                  : 'Merge Safely (Recommended — Combine Non-Duplicates)'}
              </button>
              <button
                type="button"
                disabled={migrationBusy}
                onClick={() => void resolveConflictUseCloud()}
                className="w-full rounded-xl border app-border px-4 py-2.5 text-xs font-medium app-text-secondary hover:opacity-80 min-h-[40px] disabled:opacity-50"
              >
                Load Cloud Account Data Only
              </button>
              <button
                type="button"
                disabled={migrationBusy}
                onClick={() => void skipOrCancelMigration(true)}
                className="w-full rounded-xl border border-rose-500/30 px-4 py-2 text-xs font-medium text-rose-400 hover:bg-rose-500/10 min-h-[38px] disabled:opacity-50"
              >
                Cancel &amp; Sign Out (Keep Devices Separate)
              </button>
            </div>
          </div>
        )}
      </div>
    </div>,
    document.body
  );
};
