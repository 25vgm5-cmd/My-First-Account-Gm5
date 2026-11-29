import React, {useState} from 'react';
import {createPortal} from 'react-dom';
import {
  AlertCircle,
  CheckCircle2,
  Cloud,
  CloudOff,
  Eye,
  EyeOff,
  LogOut,
  Mail,
  RefreshCw,
  ShieldCheck,
  X,
} from 'lucide-react';
import {useCloud} from '../context/CloudContext';
import {useVault} from '../context/VaultContext';

type AuthTab = 'login' | 'register' | 'reset';

export const CloudAuthModal: React.FC = () => {
  const {
    user,
    syncState,
    syncError,
    lastSyncedAt,
    authModalOpen,
    closeAuthModal,
    signInEmail,
    signUpEmail,
    signInGoogle,
    sendResetEmail,
    signOutCloud,
    syncNow,
    reopenMigrationCheck,
  } = useCloud();
  const {status: vaultStatus, transactions, categories} = useVault();

  const [tab, setTab] = useState<AuthTab>('login');
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  if (!authModalOpen) return null;

  const resetMessages = () => {
    setError('');
    setNotice('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    resetMessages();

    if (!email.trim()) {
      setError('Please enter your email address.');
      return;
    }

    if (tab === 'reset') {
      setBusy(true);
      try {
        await sendResetEmail(email);
        setNotice(`Password reset link sent to ${email.trim()}. Check your inbox (and spam folder).`);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to send password reset email.');
      } finally {
        setBusy(false);
      }
      return;
    }

    if (!password) {
      setError('Please enter your password.');
      return;
    }

    if (tab === 'register') {
      if (password.length < 6) {
        setError('Password must be at least 6 characters.');
        return;
      }
      if (password !== confirmPassword) {
        setError('Passwords do not match.');
        return;
      }
    }

    setBusy(true);
    try {
      if (tab === 'login') {
        await signInEmail(email, password);
      } else {
        await signUpEmail(email, password, displayName);
      }
      setPassword('');
      setConfirmPassword('');
      closeAuthModal();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleGoogleSignIn = async () => {
    resetMessages();
    setBusy(true);
    try {
      await signInGoogle();
      closeAuthModal();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Google sign-in failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleLogout = async () => {
    resetMessages();
    setBusy(true);
    try {
      await signOutCloud();
      setNotice('Signed out of Cloud Sync. Your local encrypted data stays safe on this device.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to sign out.');
    } finally {
      setBusy(false);
    }
  };

  const statusMeta: Record<
    typeof syncState,
    {label: string; color: string; bg: string}
  > = {
    disconnected: {label: 'Signed Out', color: 'var(--text-muted)', bg: 'transparent'},
    connected: {label: 'Connected', color: '#38BDF8', bg: 'rgba(56, 189, 248, 0.12)'},
    syncing: {label: 'Syncing...', color: '#F59E0B', bg: 'rgba(245, 158, 11, 0.12)'},
    synced: {label: 'Synced', color: '#10B981', bg: 'rgba(16, 185, 129, 0.12)'},
    offline: {label: 'Offline (Queued)', color: '#94A3B8', bg: 'rgba(148, 163, 184, 0.14)'},
    error: {label: 'Sync Error', color: '#F43F5E', bg: 'rgba(244, 63, 94, 0.12)'},
  };

  const activeMeta = statusMeta[syncState];

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 overflow-y-auto">
      <div className="w-full max-w-md rounded-2xl border app-surface p-6 shadow-2xl animate-mfa-modal my-auto">
        <div className="flex items-start justify-between gap-3 pb-4 border-b app-border">
          <div className="flex items-center gap-2.5">
            <div
              className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0"
              style={{backgroundColor: 'rgba(16, 185, 129, 0.14)', color: 'var(--accent-primary)'}}
            >
              <Cloud className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold">
                {user ? 'Cloud Account & Sync' : 'MyFirst Account Cloud'}
              </h2>
              <p className="text-xs app-text-muted">
                {user
                  ? 'Private multi-device Firebase synchronization'
                  : 'Sign in or register to sync securely across devices'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={closeAuthModal}
            className="p-2 rounded-lg min-w-[38px] min-h-[38px] flex items-center justify-center app-text-muted hover:opacity-80"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {error && (
          <div className="mt-4 rounded-xl border border-rose-500/40 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-400 flex items-start gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        {notice && (
          <div className="mt-4 rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-3.5 py-2.5 text-xs text-emerald-400 flex items-start gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{notice}</span>
          </div>
        )}

        {user ? (
          <div className="mt-5 space-y-4">
            {/* Authenticated User Profile Card */}
            <div className="rounded-xl border app-border app-surface-elevated p-4 flex items-center gap-3.5">
              {user.photoURL ? (
                <img
                  src={user.photoURL}
                  alt={user.displayName || user.email || 'Profile'}
                  className="w-11 h-11 rounded-full object-cover border app-border shrink-0"
                  referrerPolicy="no-referrer"
                />
              ) : (
                <div
                  className="w-11 h-11 rounded-full flex items-center justify-center font-bold text-white shrink-0"
                  style={{backgroundColor: 'var(--accent-primary)'}}
                >
                  {(user.displayName || user.email || 'U').slice(0, 1).toUpperCase()}
                </div>
              )}
              <div className="min-w-0 flex-1">
                <div className="text-sm font-semibold truncate">
                  {user.displayName || 'MyFirst Account User'}
                </div>
                <div className="text-xs app-text-muted truncate flex items-center gap-1 mt-0.5">
                  <Mail className="w-3 h-3 shrink-0" />
                  <span className="truncate">{user.email}</span>
                </div>
                <div className="text-[10px] font-mono-tabular app-text-muted mt-1 truncate">
                  UID: {user.uid}
                </div>
              </div>
            </div>

            {/* Live Cloud Sync Status */}
            <div className="rounded-xl border app-border p-4 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium app-text-secondary">Synchronization Status</span>
                <span
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold"
                  style={{color: activeMeta.color, backgroundColor: activeMeta.bg}}
                >
                  {syncState === 'syncing' ? (
                    <RefreshCw className="w-3 h-3 animate-spin" />
                  ) : syncState === 'offline' ? (
                    <CloudOff className="w-3 h-3" />
                  ) : (
                    <span
                      className="w-2 h-2 rounded-full"
                      style={{backgroundColor: activeMeta.color}}
                    />
                  )}
                  {activeMeta.label}
                </span>
              </div>

              {vaultStatus === 'unlocked' && (
                <div className="text-xs app-text-muted font-mono-tabular flex items-center justify-between">
                  <span>Synced Ledger</span>
                  <span>
                    {transactions.length} txns · {categories.length} categories
                  </span>
                </div>
              )}

              {lastSyncedAt && (
                <div className="text-xs app-text-muted font-mono-tabular flex items-center justify-between">
                  <span>Last Synced</span>
                  <span>{new Date(lastSyncedAt).toLocaleTimeString()}</span>
                </div>
              )}

              {syncError && (
                <div className="mt-2 rounded-lg border border-rose-500/40 bg-rose-500/10 p-2.5 text-[11px] text-rose-400">
                  {syncError}
                </div>
              )}
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                disabled={busy}
                onClick={() => void syncNow()}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl border app-border px-3 py-2.5 text-xs font-semibold app-text-secondary hover:opacity-80 min-h-[42px] disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${syncState === 'syncing' ? 'animate-spin' : ''}`} />
                <span>Sync Now</span>
              </button>

              {vaultStatus === 'unlocked' ? (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    closeAuthModal();
                    void reopenMigrationCheck();
                  }}
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl border app-border px-3 py-2.5 text-xs font-semibold app-text-secondary hover:opacity-80 min-h-[42px] disabled:opacity-50"
                >
                  <ShieldCheck className="w-3.5 h-3.5" />
                  <span>Migration Check</span>
                </button>
              ) : (
                <div className="rounded-xl border app-border px-3 py-2.5 text-[11px] app-text-muted flex items-center justify-center text-center">
                  Unlock vault to sync
                </div>
              )}
            </div>

            <div className="pt-3 border-t app-border flex items-center justify-between gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleLogout()}
                className="inline-flex items-center gap-1.5 rounded-xl border border-rose-500/40 px-4 py-2 text-xs font-semibold text-rose-400 hover:bg-rose-500/10 min-h-[40px] disabled:opacity-50"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Logout</span>
              </button>
              <button
                type="button"
                onClick={closeAuthModal}
                className="rounded-xl border app-border px-4 py-2 text-xs font-medium min-h-[40px]"
              >
                Close
              </button>
            </div>
          </div>
        ) : (
          <div className="mt-5 space-y-4">
            {/* Mode Switcher */}
            <div className="grid grid-cols-3 rounded-xl border app-border p-1 app-surface-elevated text-xs">
              <button
                type="button"
                onClick={() => {
                  resetMessages();
                  setTab('login');
                }}
                className={`py-2 rounded-lg font-medium transition-colors ${
                  tab === 'login' ? 'app-surface font-semibold shadow-sm' : 'app-text-muted'
                }`}
              >
                Sign In
              </button>
              <button
                type="button"
                onClick={() => {
                  resetMessages();
                  setTab('register');
                }}
                className={`py-2 rounded-lg font-medium transition-colors ${
                  tab === 'register' ? 'app-surface font-semibold shadow-sm' : 'app-text-muted'
                }`}
              >
                Register
              </button>
              <button
                type="button"
                onClick={() => {
                  resetMessages();
                  setTab('reset');
                }}
                className={`py-2 rounded-lg font-medium transition-colors ${
                  tab === 'reset' ? 'app-surface font-semibold shadow-sm' : 'app-text-muted'
                }`}
              >
                Reset Key
              </button>
            </div>

            {tab !== 'reset' && (
              <>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleGoogleSignIn()}
                  className="w-full inline-flex items-center justify-center gap-2.5 rounded-xl border app-border app-surface-elevated px-4 py-2.5 text-sm font-semibold hover:opacity-90 active:scale-[0.99] transition-all min-h-[44px] disabled:opacity-50"
                >
                  <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                    <path
                      fill="#EA4335"
                      d="M12 10.2v3.9h5.5c-.24 1.25-.96 2.31-2.04 3.02l3.3 2.56c1.92-1.77 3.04-4.38 3.04-7.48 0-.72-.06-1.42-.18-2.09H12z"
                    />
                    <path
                      fill="#4285F4"
                      d="M12 22c2.7 0 4.96-.9 6.62-2.42l-3.3-2.56c-.9.6-2.05.96-3.32.96-2.55 0-4.71-1.72-5.48-4.04H3.12v2.64A9.99 9.99 0 0 0 12 22z"
                    />
                    <path
                      fill="#FBBC05"
                      d="M6.52 13.94A5.99 5.99 0 0 1 6.2 12c0-.67.12-1.33.32-1.94V7.42H3.12A9.99 9.99 0 0 0 2 12c0 1.61.39 3.13 1.12 4.58l3.4-2.64z"
                    />
                    <path
                      fill="#34A853"
                      d="M12 6.02c1.47 0 2.79.5 3.83 1.5l2.87-2.87C16.95 2.99 14.7 2 12 2A9.99 9.99 0 0 0 3.12 7.42l3.4 2.64C7.29 7.74 9.45 6.02 12 6.02z"
                    />
                  </svg>
                  <span>Continue with Google</span>
                </button>

                <div className="relative flex items-center py-0.5">
                  <div className="flex-grow border-t app-border" />
                  <span className="px-3 text-[11px] app-text-muted">or with Email &amp; Password</span>
                  <div className="flex-grow border-t app-border" />
                </div>
              </>
            )}

            <form onSubmit={handleSubmit} className="space-y-3.5">
              {tab === 'register' && (
                <div>
                  <label className="block text-xs font-medium app-text-secondary mb-1">
                    Full Name (Optional)
                  </label>
                  <input
                    type="text"
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder="e.g. Gopi"
                    className="w-full rounded-xl border app-input px-3.5 py-2.5 text-sm min-h-[42px]"
                  />
                </div>
              )}

              <div>
                <label className="block text-xs font-medium app-text-secondary mb-1">
                  Email Address
                </label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="w-full rounded-xl border app-input px-3.5 py-2.5 text-sm min-h-[42px]"
                />
              </div>

              {tab !== 'reset' && (
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-xs font-medium app-text-secondary">
                      Password
                    </label>
                    {tab === 'login' && (
                      <button
                        type="button"
                        onClick={() => {
                          resetMessages();
                          setTab('reset');
                        }}
                        className="text-[11px] font-medium hover:underline"
                        style={{color: 'var(--accent-primary)'}}
                      >
                        Forgot Password?
                      </button>
                    )}
                  </div>
                  <div className="relative">
                    <input
                      type={showPassword ? 'text' : 'password'}
                      required
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder={tab === 'register' ? 'Minimum 6 characters' : 'Enter password'}
                      className="w-full rounded-xl border app-input px-3.5 pr-10 py-2.5 text-sm min-h-[42px]"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 app-text-muted"
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>
              )}

              {tab === 'register' && (
                <div>
                  <label className="block text-xs font-medium app-text-secondary mb-1">
                    Confirm Password
                  </label>
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Re-enter password"
                    className="w-full rounded-xl border app-input px-3.5 py-2.5 text-sm min-h-[42px]"
                  />
                </div>
              )}

              <button
                type="submit"
                disabled={busy}
                className="w-full rounded-xl py-2.5 px-4 text-sm font-semibold text-white min-h-[44px] disabled:opacity-50 active:scale-[0.99] transition-transform"
                style={{backgroundColor: 'var(--accent-primary)'}}
              >
                {busy
                  ? 'Please wait...'
                  : tab === 'login'
                    ? 'Sign In & Sync'
                    : tab === 'register'
                      ? 'Create Cloud Account'
                      : 'Send Password Reset Email'}
              </button>
            </form>

            <div className="pt-2 border-t app-border flex items-center justify-between gap-2 text-xs">
              <span className="app-text-muted">Prefer offline only?</span>
              <button
                type="button"
                onClick={closeAuthModal}
                className="font-medium app-text-secondary hover:underline"
              >
                Continue Offline (Local Vault)
              </button>
            </div>
          </div>
        )}
      </div>
    </div>,
    document.body
  );
};
