import React, {useEffect, useState} from 'react';
import {createPortal} from 'react-dom';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  Sparkles,
  WifiOff,
  X,
} from 'lucide-react';
import {useCloud} from '../context/CloudContext';
import {useOnlineStatus} from '../hooks/useOnlineStatus';
import {usePWAInstall} from '../hooks/usePWAInstall';
import {useAppUpdate} from '../pwa/pwaUpdateManager';

export const PWAInstallButton: React.FC<{
  compact?: boolean;
  alwaysShow?: boolean;
}> = ({compact = false, alwaysShow = false}) => {
  const {isInstallable, isInstalled, isIOS, isIPad, isInIframe, install} = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);
  const [copiedUrl, setCopiedUrl] = useState(false);

  if (isInstalled) {
    if (!alwaysShow) return null;
    return (
      <span className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs font-medium text-emerald-500 whitespace-nowrap shrink-0">
        <CheckCircle2 className="w-4 h-4 shrink-0" />
        <span>Installed on Device</span>
      </span>
    );
  }

  const handleClick = async () => {
    if (isInstallable) {
      const outcome = await install();
      if (outcome === 'accepted') {
        return;
      }
    }
    setShowGuide(true);
  };

  const handleCopyUrl = async () => {
    const targetUrl = typeof window !== 'undefined' ? window.location.origin : '';
    try {
      await navigator.clipboard.writeText(targetUrl);
      setCopiedUrl(true);
      window.setTimeout(() => setCopiedUrl(false), 2500);
    } catch {
      try {
        const input = document.createElement('textarea');
        input.value = targetUrl;
        input.style.position = 'fixed';
        input.style.opacity = '0';
        document.body.appendChild(input);
        input.select();
        document.execCommand('copy');
        document.body.removeChild(input);
        setCopiedUrl(true);
        window.setTimeout(() => setCopiedUrl(false), 2500);
      } catch {
        setCopiedUrl(false);
      }
    }
  };

  const canShareSheet =
    typeof navigator !== 'undefined' && typeof navigator.share === 'function' && !isInIframe;

  const handleOpenShareSheet = async () => {
    if (!canShareSheet) return;
    try {
      await navigator.share({
        title: 'MyFirst Account',
        url: window.location.origin,
      });
    } catch {
      // User dismissed share sheet
    }
  };

  // Show in sidebar/header whenever native prompt is ready or on iOS/iPadOS;
  // in Preferences (alwaysShow), always render so users can install or view instructions anytime.
  if (!isInstallable && !isIOS && !alwaysShow) {
    return null;
  }

  const directAppUrl = typeof window !== 'undefined' ? window.location.origin : '/';

  return (
    <>
      <button
        type="button"
        onClick={() => void handleClick()}
        title={
          isInstallable
            ? 'Install MyFirst Account directly on this device'
            : 'Open instructions to install MyFirst Account on this phone, iPad, or computer'
        }
        className={`inline-flex items-center justify-center gap-2 rounded-lg px-3.5 py-2 text-xs font-semibold transition-all whitespace-nowrap shrink-0 min-h-[40px] ${
          isInstallable
            ? 'text-white shadow-sm hover:opacity-90'
            : 'border app-border app-text-secondary hover:border-emerald-500/50'
        }`}
        style={isInstallable ? {backgroundColor: 'var(--accent-primary)'} : undefined}
      >
        <Download className="w-4 h-4 shrink-0" />
        <span>
          {compact
            ? 'Install'
            : isInstallable
              ? 'Install App Now'
              : 'Install App to Device'}
        </span>
      </button>

      {showGuide &&
        typeof document !== 'undefined' &&
        createPortal(
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 overflow-y-auto">
            <div className="animate-mfa-modal w-full max-w-md rounded-2xl border app-surface p-6 shadow-2xl space-y-4 my-auto">
              <div className="flex items-center justify-between gap-3">
                <h3 className="text-base font-bold flex items-center gap-2">
                  <Smartphone className="w-4 h-4" style={{color: 'var(--accent-primary)'}} />
                  <span>{isIPad ? 'Install on iPad' : 'Install App to Device'}</span>
                </h3>
                <button
                  type="button"
                  onClick={() => setShowGuide(false)}
                  className="p-2 rounded-lg app-text-muted hover:opacity-75 min-w-[36px] min-h-[36px] flex items-center justify-center"
                  aria-label="Close install guide"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {isInIframe ? (
                <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-300 space-y-2.5">
                  <p className="leading-relaxed">
                    You are currently viewing inside a preview frame, so Chrome/Safari blocks
                    installation here. Open the app in its own browser tab first, then tap{' '}
                    <strong>Install App Now</strong>.
                  </p>
                  <div className="flex flex-wrap items-center gap-2">
                    <a
                      href={directAppUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-semibold text-white hover:opacity-90"
                      style={{backgroundColor: 'var(--accent-primary)'}}
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      <span>Open in New Tab</span>
                    </a>
                    <button
                      type="button"
                      onClick={handleCopyUrl}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-amber-500/40 bg-amber-500/15 px-3 py-1.5 font-semibold text-amber-200 hover:bg-amber-500/25"
                    >
                      {copiedUrl ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                      <span>{copiedUrl ? 'App URL Copied!' : 'Copy App URL'}</span>
                    </button>
                  </div>
                </div>
              ) : (
                !isIOS && (
                  <div className="rounded-xl border border-sky-500/30 bg-sky-500/10 p-3 text-xs text-sky-300 leading-relaxed">
                    One-click browser popup isn&apos;t shown right now (this happens if the prompt
                    was recently dismissed, you&apos;re in Incognito/Private mode, or the app is
                    already installed in this browser profile). Use your browser&apos;s built-in
                    install option below:
                  </div>
                )
              )}

              {isIOS ? (
                <div className="space-y-3">
                  <ol className="space-y-2 text-xs sm:text-sm app-text-secondary list-decimal list-inside">
                    <li>
                      Open this app directly in <strong>Safari</strong> on your{' '}
                      {isIPad ? 'iPad' : 'iPhone or iPad'} (not inside Chrome or preview frame).
                    </li>
                    <li>
                      Tap the <strong>Share</strong> icon (square with upward arrow{' '}
                      {isIPad ? 'at the top-right address bar' : 'in the Safari toolbar'}).
                    </li>
                    <li>
                      Scroll down and tap <strong>Add to Home Screen</strong> → <strong>Add</strong>.
                    </li>
                  </ol>
                  {canShareSheet && (
                    <button
                      type="button"
                      onClick={() => void handleOpenShareSheet()}
                      className="w-full rounded-lg border border-emerald-500/40 bg-emerald-500/10 py-2.5 text-xs font-semibold text-emerald-400 hover:bg-emerald-500/20 min-h-[40px]"
                    >
                      Open Safari Share Menu
                    </button>
                  )}
                </div>
              ) : (
                <div className="space-y-3 text-xs app-text-secondary">
                  <div className="rounded-xl border app-border app-surface-elevated p-3 space-y-1">
                    <div className="font-semibold">Android (Chrome / Edge)</div>
                    <p className="app-text-muted">
                      Open directly in Chrome (not Incognito), tap <strong>⋮</strong> (top-right
                      menu), and tap <strong>Install app</strong> or{' '}
                      <strong>Add to Home screen</strong>. Or download the native Android APK from
                      GitHub Releases.
                    </p>
                  </div>
                  <div className="rounded-xl border app-border app-surface-elevated p-3 space-y-1">
                    <div className="font-semibold">Desktop (Chrome / Edge)</div>
                    <p className="app-text-muted">
                      Click the <strong>Install</strong> icon on the right side of the address bar,
                      or open browser menu <strong>⋮</strong> →{' '}
                      <strong>Cast, save, and share → Install page as app</strong>.
                    </p>
                  </div>
                  <div className="rounded-xl border app-border app-surface-elevated p-3 space-y-1">
                    <div className="font-semibold">iPhone / iPad (Safari)</div>
                    <p className="app-text-muted">
                      Open in <strong>Safari</strong> → tap <strong>Share</strong> (top-right on
                      iPad) → <strong>Add to Home Screen</strong>.
                    </p>
                  </div>
                </div>
              )}

              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="w-full rounded-lg py-2.5 text-xs font-semibold text-white min-h-[40px]"
                style={{backgroundColor: 'var(--accent-primary)'}}
              >
                Got it
              </button>
            </div>
          </div>,
          document.body
        )}
    </>
  );
};

export const SafeUpdateHeaderBanner: React.FC = () => {
  const {
    updateAvailable,
    applyingUpdate,
    bannerDismissed,
    hasUnsavedWork,
    applySafeUpdate,
    dismissBanner,
  } = useAppUpdate();
  const {syncState, migrationBusy} = useCloud();
  const [confirmUnsaved, setConfirmUnsaved] = useState(false);

  const cloudBusy = syncState === 'syncing' || migrationBusy;

  useEffect(() => {
    if (!hasUnsavedWork) {
      setConfirmUnsaved(false);
    }
  }, [hasUnsavedWork]);

  if (!updateAvailable || bannerDismissed) return null;

  const handleSafeUpdateClick = () => {
    if (cloudBusy || applyingUpdate) return;
    if (hasUnsavedWork && !confirmUnsaved) {
      setConfirmUnsaved(true);
      return;
    }
    void applySafeUpdate();
  };

  return (
    <div
      role="status"
      aria-live="polite"
      className="no-print border-b border-emerald-500/35 bg-emerald-500/10 px-3.5 sm:px-6 py-2.5"
    >
      <div className="max-w-6xl mx-auto flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex items-start sm:items-center gap-2.5 min-w-0">
          <div className="w-7 h-7 rounded-lg bg-emerald-500/15 text-emerald-400 flex items-center justify-center shrink-0 mt-0.5 sm:mt-0">
            {cloudBusy || hasUnsavedWork ? (
              <AlertTriangle className="w-4 h-4 text-amber-400" />
            ) : (
              <Sparkles className="w-4 h-4" />
            )}
          </div>
          <div className="min-w-0 text-xs">
            <div className="font-semibold flex flex-wrap items-center gap-1.5">
              <span className="text-emerald-400">New App Update Ready</span>
              <span className="app-text-muted font-normal">·</span>
              <span className="inline-flex items-center gap-1 text-[11px] app-text-secondary font-medium">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                <span>
                  {cloudBusy
                    ? 'Cloud sync in progress — update paused safely until sync completes.'
                    : hasUnsavedWork
                      ? confirmUnsaved
                        ? 'Unsaved transaction input detected! Tap Confirm Update to reload anyway, or save entry first.'
                        : 'Unsaved entry in progress — save it first, then tap Safe Update.'
                      : 'Safe to update anytime — your local & cloud records will stay intact.'}
                </span>
              </span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0 ml-auto">
          <button
            type="button"
            disabled={cloudBusy || applyingUpdate}
            onClick={handleSafeUpdateClick}
            className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold text-white transition-opacity disabled:opacity-50 min-h-[32px]"
            style={{
              backgroundColor: confirmUnsaved ? '#D97706' : 'var(--accent-primary)',
            }}
          >
            <RefreshCw className={`w-3.5 h-3.5 ${applyingUpdate ? 'animate-spin' : ''}`} />
            <span>
              {applyingUpdate
                ? 'Updating...'
                : cloudBusy
                  ? 'Waiting for Sync...'
                  : confirmUnsaved
                    ? 'Confirm Update'
                    : 'Safe Update'}
            </span>
          </button>
          <button
            type="button"
            disabled={applyingUpdate}
            onClick={() => {
              setConfirmUnsaved(false);
              dismissBanner();
            }}
            className="rounded-lg border app-border px-2.5 py-1.5 text-xs font-medium app-text-secondary hover:opacity-80 min-h-[32px]"
            title="Remind later (keep working safely)"
          >
            Later
          </button>
        </div>
      </div>
    </div>
  );
};

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div className="no-print fixed bottom-20 lg:bottom-4 left-4 z-40 flex items-center gap-2 rounded-lg border border-amber-500/40 bg-amber-600 px-3 py-2 text-xs font-medium text-white shadow-lg">
      <WifiOff className="w-3.5 h-3.5 shrink-0" />
      <span>Offline Mode — Local encrypted vault active</span>
    </div>
  );
};
