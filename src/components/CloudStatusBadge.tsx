import React from 'react';
import {AlertCircle, Cloud, CloudOff, LogOut, RefreshCw} from 'lucide-react';
import {useCloud} from '../context/CloudContext';
import type {CloudSyncState} from '../types/finance';

const STATE_UI: Record<
  CloudSyncState,
  {label: string; dotColor: string; textColor: string}
> = {
  disconnected: {label: 'Cloud Sign In', dotColor: '#64748B', textColor: 'var(--text-secondary)'},
  connected: {label: 'Connected', dotColor: '#38BDF8', textColor: '#38BDF8'},
  syncing: {label: 'Syncing...', dotColor: '#F59E0B', textColor: '#F59E0B'},
  synced: {label: 'Synced', dotColor: '#10B981', textColor: '#10B981'},
  offline: {label: 'Offline', dotColor: '#94A3B8', textColor: '#94A3B8'},
  error: {label: 'Sync Error', dotColor: '#F43F5E', textColor: '#F43F5E'},
};

export const CloudStatusSidebarCard: React.FC = () => {
  const {user, syncState, openAuthModal, signOutCloud} = useCloud();
  const ui = STATE_UI[syncState];

  if (!user) {
    return (
      <button
        type="button"
        onClick={openAuthModal}
        title="Sign in or create a Cloud account to sync across devices"
        className="w-full inline-flex items-center justify-center gap-2 rounded-lg border app-border app-surface-elevated px-3 py-2 text-xs font-medium app-text-secondary hover:opacity-85 active:scale-[0.98] transition-all min-h-[40px]"
      >
        <Cloud className="w-3.5 h-3.5" style={{color: 'var(--accent-primary)'}} />
        <span>Cloud Sync · Sign In</span>
      </button>
    );
  }

  return (
    <div className="rounded-lg border app-border app-surface-elevated p-3 space-y-2">
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={openAuthModal}
          className="inline-flex items-center gap-1.5 text-xs font-semibold hover:underline"
          style={{color: ui.textColor}}
          title="Open Cloud Account & Sync settings"
        >
          {syncState === 'syncing' ? (
            <RefreshCw className="w-3 h-3 animate-spin shrink-0" />
          ) : syncState === 'offline' ? (
            <CloudOff className="w-3 h-3 shrink-0" />
          ) : syncState === 'error' ? (
            <AlertCircle className="w-3 h-3 shrink-0" />
          ) : (
            <span
              className="w-2 h-2 rounded-full shrink-0"
              style={{backgroundColor: ui.dotColor}}
            />
          )}
          <span>{ui.label}</span>
        </button>

        <button
          type="button"
          onClick={() => void signOutCloud()}
          title="Sign out of Cloud Sync"
          className="p-1 rounded app-text-muted hover:text-rose-400 transition-colors"
          aria-label="Logout"
        >
          <LogOut className="w-3.5 h-3.5" />
        </button>
      </div>

      <button
        type="button"
        onClick={openAuthModal}
        className="w-full text-left text-[11px] app-text-muted truncate block hover:opacity-80"
        title={user.email || user.uid}
      >
        {user.displayName || user.email}
      </button>
    </div>
  );
};

export const CloudStatusCompactButton: React.FC = () => {
  const {user, syncState, openAuthModal} = useCloud();
  const ui = STATE_UI[syncState];

  return (
    <button
      type="button"
      onClick={openAuthModal}
      title={user ? `${ui.label} (${user.email})` : 'Cloud Sync · Sign In'}
      className="p-1.5 rounded-lg border app-border app-text-secondary active:scale-95 transition-transform min-w-[36px] min-h-[36px] flex items-center justify-center relative"
      aria-label={user ? `Cloud status: ${ui.label}` : 'Sign in to Cloud Sync'}
    >
      {syncState === 'syncing' ? (
        <RefreshCw className="w-4 h-4 animate-spin" style={{color: ui.textColor}} />
      ) : syncState === 'offline' ? (
        <CloudOff className="w-4 h-4" style={{color: ui.textColor}} />
      ) : syncState === 'error' ? (
        <AlertCircle className="w-4 h-4" style={{color: ui.textColor}} />
      ) : (
        <Cloud
          className="w-4 h-4"
          style={user ? {color: ui.textColor} : undefined}
        />
      )}
      {user && (
        <span
          className="absolute top-1 right-1 w-1.5 h-1.5 rounded-full"
          style={{backgroundColor: ui.dotColor}}
        />
      )}
    </button>
  );
};
