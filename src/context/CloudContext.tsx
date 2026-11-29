import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';
import {onAuthStateChanged, type User} from 'firebase/auth';
import type {Unsubscribe} from 'firebase/firestore';
import {
  loginWithEmail,
  loginWithGoogle,
  logoutFirebase,
  registerWithEmail,
  requestPasswordReset,
} from '../firebase/authHelpers';
import {
  clearRemoteTransactionsAndTrash,
  deleteCategoryFromCloud,
  deleteTransactionFromCloud,
  deleteTrashFromCloud,
  ensureUserProfileDoc,
  inspectCloudVault,
  mergeLocalAndCloudVault,
  migrateLocalVaultToCloud,
  pushBackupToCloud,
  pushBatchTransactionsToCloud,
  pushCategoryToCloud,
  pushSettingsToCloud,
  pushTransactionToCloud,
  pushTrashToCloud,
  subscribeToCloudVault,
  type CloudVaultSnapshot,
} from '../firebase/cloudSync';
import {auth, extractFriendlyFirestoreError, testFirestoreConnection} from '../firebase/config';
import type {AppSettings, CloudMigrationCounts, CloudSyncState} from '../types/finance';
import {useVault} from './VaultContext';

const MIGRATED_UIDS_KEY = 'mfa_cloud_migrated_uids';

function loadMigratedUids(): Record<string, number> {
  try {
    const raw = localStorage.getItem(MIGRATED_UIDS_KEY);
    if (!raw) return {};
    return JSON.parse(raw) as Record<string, number>;
  } catch {
    return {};
  }
}

function saveMigratedUid(uid: string): void {
  try {
    const current = loadMigratedUids();
    current[uid] = Date.now();
    localStorage.setItem(MIGRATED_UIDS_KEY, JSON.stringify(current));
  } catch {
    // Ignore storage issues
  }
}

export interface MigrationPromptState {
  mode: 'migrate' | 'conflict';
  localCounts: CloudMigrationCounts;
  remoteCounts: CloudMigrationCounts;
  remoteSnapshot: CloudVaultSnapshot;
}

interface CloudContextValue {
  user: User | null;
  authLoading: boolean;
  syncState: CloudSyncState;
  syncError: string | null;
  lastSyncedAt: number | null;
  isOnline: boolean;
  authModalOpen: boolean;
  openAuthModal: () => void;
  closeAuthModal: () => void;
  migrationPrompt: MigrationPromptState | null;
  migrationBusy: boolean;
  migrationResult: string | null;
  migrationError: string | null;
  dismissMigrationResult: () => void;
  cloudPrefillSettings: AppSettings | null;
  signInEmail: (email: string, password: string) => Promise<void>;
  signUpEmail: (email: string, password: string, displayName?: string) => Promise<void>;
  signInGoogle: () => Promise<void>;
  sendResetEmail: (email: string) => Promise<void>;
  signOutCloud: () => Promise<void>;
  confirmMigrationUpload: () => Promise<void>;
  resolveConflictMerge: () => Promise<void>;
  resolveConflictUseCloud: () => Promise<void>;
  skipOrCancelMigration: (signOutIfConflict?: boolean) => Promise<void>;
  syncNow: () => Promise<void>;
  reopenMigrationCheck: () => Promise<void>;
}

const CloudContext = createContext<CloudContextValue | null>(null);

export const CloudProvider: React.FC<{children: React.ReactNode}> = ({children}) => {
  const {
    status: vaultStatus,
    settings,
    categories,
    transactions,
    trash,
    autoBackups,
    registerSyncSink,
    applyRemoteCloudState,
  } = useVault();

  const [user, setUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [isOnline, setIsOnline] = useState<boolean>(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [syncState, setSyncState] = useState<CloudSyncState>('disconnected');
  const [syncError, setSyncError] = useState<string | null>(null);
  const [lastSyncedAt, setLastSyncedAt] = useState<number | null>(null);

  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [migrationPrompt, setMigrationPrompt] = useState<MigrationPromptState | null>(null);
  const [migrationBusy, setMigrationBusy] = useState(false);
  const [migrationResult, setMigrationResult] = useState<string | null>(null);
  const [migrationError, setMigrationError] = useState<string | null>(null);
  const [cloudPrefillSettings, setCloudPrefillSettings] = useState<AppSettings | null>(null);

  const unsubCloudRef = useRef<Unsubscribe | null>(null);
  const activeUidRef = useRef<string | null>(null);
  const pausedConflictUidRef = useRef<string | null>(null);

  // Keep latest vault arrays accessible inside async callbacks without stale closures
  const latestVaultRef = useRef({
    settings,
    categories,
    transactions,
    trash,
    autoBackups,
  });
  latestVaultRef.current = {settings, categories, transactions, trash, autoBackups};

  useEffect(() => {
    const handleOnline = () => {
      setIsOnline(true);
      setSyncState((prev) => (prev === 'offline' ? (activeUidRef.current ? 'syncing' : 'connected') : prev));
    };
    const handleOffline = () => {
      setIsOnline(false);
      setSyncState((prev) => (prev === 'disconnected' ? 'disconnected' : 'offline'));
    };
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (firebaseUser) => {
      setUser(firebaseUser);
      setAuthLoading(false);
      if (!firebaseUser) {
        if (unsubCloudRef.current) {
          unsubCloudRef.current();
          unsubCloudRef.current = null;
        }
        activeUidRef.current = null;
        pausedConflictUidRef.current = null;
        registerSyncSink(null);
        setMigrationPrompt(null);
        setCloudPrefillSettings(null);
        setSyncState('disconnected');
        setSyncError(null);
      } else {
        setSyncState(navigator.onLine ? 'connected' : 'offline');
      }
    });
    return () => unsub();
  }, [registerSyncSink]);

  const attachRealtimeSync = useCallback(
    (currentUser: User) => {
      if (unsubCloudRef.current) {
        unsubCloudRef.current();
        unsubCloudRef.current = null;
      }

      const uid = currentUser.uid;
      activeUidRef.current = uid;
      setSyncError(null);
      setSyncState(navigator.onLine ? 'syncing' : 'offline');

      const wrapSyncWrite = (fn: () => Promise<void>) => {
        setSyncState(navigator.onLine ? 'syncing' : 'offline');
        void fn()
          .then(() => {
            if (activeUidRef.current === uid) {
              setSyncState(navigator.onLine ? 'synced' : 'offline');
              setSyncError(null);
              setLastSyncedAt(Date.now());
            }
          })
          .catch((err) => {
            const msg = extractFriendlyFirestoreError(err);
            setSyncError(msg);
            setSyncState(navigator.onLine ? 'error' : 'offline');
          });
      };

      registerSyncSink({
        onTransactionUpsert: (tx) => wrapSyncWrite(() => pushTransactionToCloud(uid, tx)),
        onTransactionsBatchUpsert: (txs) =>
          wrapSyncWrite(() => pushBatchTransactionsToCloud(uid, txs)),
        onTransactionDelete: (txId) => wrapSyncWrite(() => deleteTransactionFromCloud(uid, txId)),
        onCategoryUpsert: (cat) => wrapSyncWrite(() => pushCategoryToCloud(uid, cat)),
        onCategoryDelete: (catId) => wrapSyncWrite(() => deleteCategoryFromCloud(uid, catId)),
        onSettingsUpdate: (nextSettings) =>
          wrapSyncWrite(() => pushSettingsToCloud(uid, nextSettings)),
        onTrashUpsert: (item) => wrapSyncWrite(() => pushTrashToCloud(uid, item)),
        onTrashDelete: (trashId) => wrapSyncWrite(() => deleteTrashFromCloud(uid, trashId)),
        onBackupUpsert: (rec) => wrapSyncWrite(() => pushBackupToCloud(uid, rec)),
        onClearAllTransactions: (txIds, trashIds) =>
          wrapSyncWrite(() => clearRemoteTransactionsAndTrash(uid, txIds, trashIds)),
      });

      unsubCloudRef.current = subscribeToCloudVault(uid, {
        onTransactionsSnapshot: (remoteTxs, meta) => {
          void applyRemoteCloudState({transactions: remoteTxs});
          if (!navigator.onLine) {
            setSyncState('offline');
          } else if (meta.hasPendingWrites) {
            setSyncState('syncing');
          } else {
            setSyncState('synced');
            setSyncError(null);
            setLastSyncedAt(Date.now());
          }
        },
        onCategoriesSnapshot: (remoteCats) => {
          if (remoteCats.length > 0) {
            void applyRemoteCloudState({categories: remoteCats});
          }
        },
        onSettingsSnapshot: (remoteSettings) => {
          if (remoteSettings) {
            void applyRemoteCloudState({settings: remoteSettings});
          }
        },
        onTrashSnapshot: (remoteTrash) => {
          void applyRemoteCloudState({trash: remoteTrash});
        },
        onSyncError: (err) => {
          const msg = extractFriendlyFirestoreError(err);
          setSyncError(msg);
          setSyncState(navigator.onLine ? 'error' : 'offline');
        },
      });
    },
    [applyRemoteCloudState, registerSyncSink]
  );

  const evaluateInitialCloudHandshake = useCallback(
    async (currentUser: User, forcePrompt = false) => {
      const uid = currentUser.uid;
      setSyncState(navigator.onLine ? 'syncing' : 'offline');
      setSyncError(null);

      try {
        await ensureUserProfileDoc(currentUser);
        const remote = await inspectCloudVault(uid);
        if (remote.settings) {
          setCloudPrefillSettings(remote.settings);
        }

        // If local vault is not unlocked yet (needs_setup or locked), hold off writing IndexedDB
        if (vaultStatus !== 'unlocked') {
          setSyncState(navigator.onLine ? 'connected' : 'offline');
          return;
        }

        const local = latestVaultRef.current;
        const localCounts: CloudMigrationCounts = {
          transactions: local.transactions.length,
          categories: local.categories.length,
          trash: local.trash.length,
          hasSettings: true,
        };
        const remoteCounts: CloudMigrationCounts = {
          transactions: remote.transactions.length,
          categories: remote.categories.length,
          trash: remote.trash.length,
          hasSettings: Boolean(remote.settings),
        };

        const migratedMap = loadMigratedUids();
        const alreadyLinked =
          !forcePrompt && (Boolean(migratedMap[uid]) || Boolean(remote.profile?.migratedAt));

        const hasMeaningfulLocalData =
          local.transactions.length > 0 ||
          local.trash.length > 0 ||
          local.settings.openingBalance !== 0 ||
          local.categories.length > 11;

        if (!alreadyLinked && hasMeaningfulLocalData) {
          if (remote.transactions.length === 0 && !remote.profile?.migratedAt) {
            // Safe first-time migration preview
            setMigrationError(null);
            setMigrationPrompt({
              mode: 'migrate',
              localCounts,
              remoteCounts,
              remoteSnapshot: remote,
            });
            setSyncState('connected');
            return;
          }
          // Cloud ALSO has data -> explicit conflict resolution before merging
          setMigrationError(null);
          setMigrationPrompt({
            mode: 'conflict',
            localCounts,
            remoteCounts,
            remoteSnapshot: remote,
          });
          setSyncState('connected');
          return;
        }

        // Cloud already has data & local was fresh OR already linked to this uid
        if (remote.transactions.length > 0 || remote.categories.length > 0 || remote.settings) {
          await applyRemoteCloudState({
            transactions: remote.transactions,
            categories: remote.categories,
            settings: remote.settings,
            trash: remote.trash,
          });
        } else {
          // Brand new cloud + fresh local defaults -> seed settings & categories once
          await migrateLocalVaultToCloud(currentUser, local);
        }

        saveMigratedUid(uid);
        attachRealtimeSync(currentUser);
        setLastSyncedAt(Date.now());
      } catch (err) {
        const msg = extractFriendlyFirestoreError(err);
        setSyncError(msg);
        setSyncState(navigator.onLine ? 'error' : 'offline');
      }
    },
    [applyRemoteCloudState, attachRealtimeSync, vaultStatus]
  );

  // Trigger cloud handshake automatically once BOTH Firebase user & unlocked Vault are ready
  useEffect(() => {
    if (!user || authLoading) return;
    if (pausedConflictUidRef.current === user.uid) return;

    if (vaultStatus === 'needs_setup') {
      // Pre-fetch cloud preferences for OnboardingWizard prefill
      void inspectCloudVault(user.uid)
        .then((snap) => {
          if (snap.settings) setCloudPrefillSettings(snap.settings);
          setSyncState(navigator.onLine ? 'connected' : 'offline');
        })
        .catch(() => {
          setSyncState(navigator.onLine ? 'connected' : 'offline');
        });
      return;
    }

    if (vaultStatus === 'unlocked' && activeUidRef.current !== user.uid && !migrationPrompt) {
      void evaluateInitialCloudHandshake(user);
    }

    if (vaultStatus === 'locked' && unsubCloudRef.current) {
      unsubCloudRef.current();
      unsubCloudRef.current = null;
      activeUidRef.current = null;
      registerSyncSink(null);
    }
  }, [
    user,
    authLoading,
    vaultStatus,
    migrationPrompt,
    evaluateInitialCloudHandshake,
    registerSyncSink,
  ]);

  useEffect(() => {
    return () => {
      if (unsubCloudRef.current) {
        unsubCloudRef.current();
      }
    };
  }, []);

  const confirmMigrationUpload = useCallback(async () => {
    if (!user || vaultStatus !== 'unlocked') return;
    setMigrationBusy(true);
    setMigrationError(null);
    setSyncState('syncing');
    try {
      const local = latestVaultRef.current;
      const res = await migrateLocalVaultToCloud(user, local);
      saveMigratedUid(user.uid);
      setMigrationPrompt(null);
      setMigrationResult(
        `Verified cloud upload: ${res.verifiedTransactions}/${res.uploadedTransactions} transactions and ${res.verifiedCategories} categories synced. Local IndexedDB data preserved.`
      );
      attachRealtimeSync(user);
      setSyncState('synced');
      setLastSyncedAt(Date.now());
    } catch (err) {
      const msg = extractFriendlyFirestoreError(err);
      setMigrationError(msg);
      setSyncError(msg);
      setSyncState(navigator.onLine ? 'error' : 'offline');
    } finally {
      setMigrationBusy(false);
    }
  }, [user, vaultStatus, attachRealtimeSync]);

  const resolveConflictMerge = useCallback(async () => {
    if (!user || !migrationPrompt || vaultStatus !== 'unlocked') return;
    setMigrationBusy(true);
    setMigrationError(null);
    setSyncState('syncing');
    try {
      const local = latestVaultRef.current;
      const res = await mergeLocalAndCloudVault(user, local, migrationPrompt.remoteSnapshot);
      await applyRemoteCloudState({
        transactions: res.mergedTransactions,
        categories: res.mergedCategories,
        settings: res.mergedSettings,
        trash: res.mergedTrash,
        replaceAll: true,
      });
      saveMigratedUid(user.uid);
      setMigrationPrompt(null);
      setMigrationResult(
        `Safely merged local & cloud data (${res.uploadedNewTransactions} local entries uploaded, ${res.mergedTransactions.length} total synced).`
      );
      attachRealtimeSync(user);
      setSyncState('synced');
      setLastSyncedAt(Date.now());
    } catch (err) {
      const msg = extractFriendlyFirestoreError(err);
      setMigrationError(msg);
      setSyncError(msg);
      setSyncState(navigator.onLine ? 'error' : 'offline');
    } finally {
      setMigrationBusy(false);
    }
  }, [user, migrationPrompt, vaultStatus, applyRemoteCloudState, attachRealtimeSync]);

  const resolveConflictUseCloud = useCallback(async () => {
    if (!user || !migrationPrompt || vaultStatus !== 'unlocked') return;
    setMigrationBusy(true);
    setMigrationError(null);
    setSyncState('syncing');
    try {
      const remote = migrationPrompt.remoteSnapshot;
      await applyRemoteCloudState({
        transactions: remote.transactions,
        categories: remote.categories,
        settings: remote.settings,
        trash: remote.trash,
        replaceAll: true,
      });
      saveMigratedUid(user.uid);
      setMigrationPrompt(null);
      setMigrationResult(
        `Loaded ${remote.transactions.length} cloud transactions for ${user.email || 'your account'}.`
      );
      attachRealtimeSync(user);
      setSyncState('synced');
      setLastSyncedAt(Date.now());
    } catch (err) {
      const msg = extractFriendlyFirestoreError(err);
      setMigrationError(msg);
      setSyncError(msg);
      setSyncState(navigator.onLine ? 'error' : 'offline');
    } finally {
      setMigrationBusy(false);
    }
  }, [user, migrationPrompt, vaultStatus, applyRemoteCloudState, attachRealtimeSync]);

  const skipOrCancelMigration = useCallback(
    async (signOutAfter = false) => {
      if (user) {
        pausedConflictUidRef.current = user.uid;
      }
      setMigrationPrompt(null);
      setMigrationError(null);
      if (signOutAfter) {
        await logoutFirebase();
      } else {
        setSyncState('connected');
      }
    },
    [user]
  );

  const syncNow = useCallback(async () => {
    if (!user) {
      setAuthModalOpen(true);
      return;
    }
    setSyncState(navigator.onLine ? 'syncing' : 'offline');
    setSyncError(null);
    try {
      const reachable = await testFirestoreConnection();
      if (!reachable) {
        setSyncState('offline');
        setSyncError('Device appears offline. Cloud sync will resume automatically online.');
        return;
      }
      if (vaultStatus === 'unlocked') {
        const remote = await inspectCloudVault(user.uid);
        await applyRemoteCloudState({
          transactions: remote.transactions,
          categories: remote.categories,
          settings: remote.settings,
          trash: remote.trash,
        });
        if (activeUidRef.current !== user.uid) {
          attachRealtimeSync(user);
        }
        setSyncState('synced');
        setLastSyncedAt(Date.now());
      }
    } catch (err) {
      const msg = extractFriendlyFirestoreError(err);
      setSyncError(msg);
      setSyncState(navigator.onLine ? 'error' : 'offline');
    }
  }, [user, vaultStatus, applyRemoteCloudState, attachRealtimeSync]);

  const reopenMigrationCheck = useCallback(async () => {
    if (!user) return;
    pausedConflictUidRef.current = null;
    await evaluateInitialCloudHandshake(user, true);
  }, [user, evaluateInitialCloudHandshake]);

  const value: CloudContextValue = {
    user,
    authLoading,
    syncState,
    syncError,
    lastSyncedAt,
    isOnline,
    authModalOpen,
    openAuthModal: () => setAuthModalOpen(true),
    closeAuthModal: () => setAuthModalOpen(false),
    migrationPrompt,
    migrationBusy,
    migrationResult,
    migrationError,
    dismissMigrationResult: () => setMigrationResult(null),
    cloudPrefillSettings,
    signInEmail: async (email, password) => {
      pausedConflictUidRef.current = null;
      await loginWithEmail(email, password);
    },
    signUpEmail: async (email, password, displayName) => {
      pausedConflictUidRef.current = null;
      await registerWithEmail(email, password, displayName);
    },
    signInGoogle: async () => {
      pausedConflictUidRef.current = null;
      await loginWithGoogle();
    },
    sendResetEmail: async (email) => {
      await requestPasswordReset(email);
    },
    signOutCloud: async () => {
      await logoutFirebase();
    },
    confirmMigrationUpload,
    resolveConflictMerge,
    resolveConflictUseCloud,
    skipOrCancelMigration,
    syncNow,
    reopenMigrationCheck,
  };

  return <CloudContext.Provider value={value}>{children}</CloudContext.Provider>;
};

export function useCloud(): CloudContextValue {
  const ctx = useContext(CloudContext);
  if (!ctx) throw new Error('useCloud must be used within CloudProvider');
  return ctx;
}
