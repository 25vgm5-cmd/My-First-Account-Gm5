import {type User} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import type {
  AppSettings,
  AutoBackupRecord,
  Category,
  CloudMigrationCounts,
  Transaction,
  TrashItem,
} from '../types/finance';
import {
  DEFAULT_ADD_ENTRY_MODE,
  DEFAULT_CUSTOM_THEME,
  DEFAULT_FONT_ZOOM,
  normalizeAddEntryMode,
  normalizeCustomTheme,
  normalizeFontZoom,
} from '../types/finance';
import {findDuplicateTransaction, getTodayISO} from '../utils/formatters';
import {db, handleFirestoreError, OperationType} from './config';

export interface CloudUserProfile {
  uid: string;
  email?: string;
  displayName?: string;
  photoURL?: string;
  migratedAt?: number;
  migratedCounts?: CloudMigrationCounts;
  createdAt: number;
  updatedAt: number;
}

export interface CloudVaultSnapshot {
  profile: CloudUserProfile | null;
  transactions: Transaction[];
  categories: Category[];
  settings: AppSettings | null;
  trash: TrashItem[];
  backups: AutoBackupRecord[];
}

export function sanitizeFirestoreId(raw: string, fallbackPrefix = 'id'): string {
  const cleaned = String(raw || '')
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .slice(0, 128);
  return cleaned.length > 0 ? cleaned : `${fallbackPrefix}_${Date.now()}`;
}

function clampIsoDate(raw?: string): string {
  if (raw && /^\d{4}-\d{2}-\d{2}$/.test(raw)) return raw;
  return getTodayISO();
}

function safeTimestamp(raw: unknown, fallback = 0): number {
  const n = Number(raw);
  return Number.isFinite(n) && n >= 0 ? Math.round(n) : fallback;
}

function safeFiniteNumber(raw: unknown, fallback = 0): number {
  const n = Number(raw);
  return Number.isFinite(n) ? n : fallback;
}

const VALID_LANGUAGES = new Set(['en', 'ta', 'tanglish']);
const VALID_CURRENCIES = new Set(['INR', 'USD', 'EUR', 'GBP', 'SGD', 'AED', 'MYR']);
const VALID_THEMES = new Set(['dark', 'gray', 'custom']);
const VALID_DATE_FORMATS = new Set(['DD-MM-YYYY', 'DD/MM/YYYY', 'MM/DD/YYYY', 'YYYY-MM-DD', 'DD MMM YYYY']);
const VALID_NUMBER_FORMATS = new Set(['indian', 'international']);

export function toFirestoreTransaction(uid: string, tx: Transaction) {
  const id = sanitizeFirestoreId(tx.id, 'TXN');
  const rawAmt = safeFiniteNumber(tx.amount, 0);
  const amount = Math.round(rawAmt * 100) / 100;
  const createdAt = safeTimestamp(tx.createdAt, 0);
  const updatedAt = safeTimestamp(tx.updatedAt, createdAt || Date.now());
  return {
    id,
    ownerId: uid,
    date: clampIsoDate(tx.date),
    amount: amount > 0 ? Math.min(amount, 1_000_000_000) : 0.01,
    categoryId: sanitizeFirestoreId(tx.categoryId, 'cat'),
    type: tx.type === 'income' ? 'income' : 'expense',
    notes: String(tx.notes || '').slice(0, 500),
    createdAt,
    updatedAt,
  };
}

export function toFirestoreCategory(uid: string, cat: Category) {
  const id = sanitizeFirestoreId(cat.id, 'cat');
  const cleanName = String(cat.name || 'Category').trim().slice(0, 60) || 'Category';
  return {
    id,
    ownerId: uid,
    name: cleanName,
    type: cat.type === 'income' ? 'income' : 'expense',
    isFixed: Boolean(cat.isFixed),
    createdAt: safeTimestamp(cat.createdAt, 0),
    updatedAt: Date.now(),
  };
}

export function toFirestoreSettings(uid: string, settings: AppSettings) {
  const ignoredList = Array.isArray(settings.ignoredDuplicateIds)
    ? settings.ignoredDuplicateIds
        .filter((v): v is string => typeof v === 'string' && v.length > 0)
        .slice(-500)
    : [];

  const openingBal = safeFiniteNumber(settings.openingBalance, 0);
  const autoLock = Math.round(safeFiniteNumber(settings.autoLockMinutes, 5));
  const schemaVer = Math.round(safeFiniteNumber(settings.schemaVersion, 1));

  return {
    id: 'app_settings',
    ownerId: uid,
    language: VALID_LANGUAGES.has(settings.language) ? settings.language : 'en',
    currency: VALID_CURRENCIES.has(settings.currency) ? settings.currency : 'EUR',
    theme: VALID_THEMES.has(settings.theme) ? settings.theme : 'dark',
    customTheme: normalizeCustomTheme(settings.customTheme || DEFAULT_CUSTOM_THEME),
    dateFormat: VALID_DATE_FORMATS.has(settings.dateFormat) ? settings.dateFormat : 'DD-MM-YYYY',
    timeFormat: settings.timeFormat === '24h' ? '24h' : '12h',
    numberFormat: VALID_NUMBER_FORMATS.has(settings.numberFormat) ? settings.numberFormat : 'international',
    openingBalance: Math.max(-1_000_000_000, Math.min(1_000_000_000, openingBal)),
    openingBalanceDate: clampIsoDate(settings.openingBalanceDate),
    autoLockMinutes: Math.max(0, Math.min(120, autoLock)),
    confirmOnSensitiveActions: Boolean(settings.confirmOnSensitiveActions),
    autoMonthlyBackupEnabled: Boolean(settings.autoMonthlyBackupEnabled),
    schemaVersion: Math.max(1, schemaVer),
    fontZoom: normalizeFontZoom(settings.fontZoom || DEFAULT_FONT_ZOOM),
    addEntryMode: normalizeAddEntryMode(settings.addEntryMode || DEFAULT_ADD_ENTRY_MODE),
    ignoredDuplicateIds: ignoredList,
    updatedAt: safeTimestamp(settings.updatedAt, Date.now()),
  };
}

export function toFirestoreTrash(uid: string, item: TrashItem) {
  const id = sanitizeFirestoreId(item.id, 'trash');
  const deletedAt = safeTimestamp(item.deletedAt, 0);
  return {
    id,
    ownerId: uid,
    transaction: {
      ...item.transaction,
      id: sanitizeFirestoreId(item.transaction.id, 'TXN'),
      categoryId: sanitizeFirestoreId(item.transaction.categoryId, 'cat'),
      notes: String(item.transaction.notes || '').slice(0, 500),
    },
    deletedAt,
    updatedAt: deletedAt || Date.now(),
  };
}

export function toFirestoreBackup(uid: string, rec: AutoBackupRecord) {
  if (!rec.ciphertext || !rec.iv || rec.ciphertext.length > 800_000) {
    return null;
  }
  const id = sanitizeFirestoreId(rec.id, 'backup');
  const monthKey = /^\d{4}-\d{2}$/.test(rec.monthKey)
    ? rec.monthKey
    : new Date().toISOString().slice(0, 7);
  const createdAt = safeTimestamp(rec.createdAt, 0);
  return {
    id,
    ownerId: uid,
    monthKey,
    createdAt,
    transactionCount: Math.max(0, Math.round(safeFiniteNumber(rec.transactionCount, 0))),
    iv: String(rec.iv).slice(0, 128),
    ciphertext: rec.ciphertext,
    updatedAt: createdAt || Date.now(),
  };
}

export async function ensureUserProfileDoc(user: User): Promise<CloudUserProfile> {
  const path = `users/${user.uid}`;
  const ref = doc(db, 'users', user.uid);
  try {
    const snap = await getDoc(ref);
    const now = Date.now();
    if (!snap.exists()) {
      const profile: CloudUserProfile = {
        uid: user.uid,
        ...(user.email ? {email: user.email.slice(0, 320)} : {}),
        ...(user.displayName ? {displayName: user.displayName.slice(0, 120)} : {}),
        ...(user.photoURL ? {photoURL: user.photoURL.slice(0, 512)} : {}),
        createdAt: now,
        updatedAt: now,
      };
      await setDoc(ref, profile);
      return profile;
    }

    const existingData = snap.data() as CloudUserProfile;
    const patch: Partial<CloudUserProfile> = {
      updatedAt: now,
      ...(user.email ? {email: user.email.slice(0, 320)} : {}),
      ...(user.displayName ? {displayName: user.displayName.slice(0, 120)} : {}),
      ...(user.photoURL ? {photoURL: user.photoURL.slice(0, 512)} : {}),
    };
    await updateDoc(ref, patch);
    return {...existingData, ...patch};
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function inspectCloudVault(uid: string): Promise<CloudVaultSnapshot> {
  const base = `users/${uid}`;
  try {
    const [profileSnap, txSnap, catSnap, settingsSnap, trashSnap, backupSnap] = await Promise.all([
      getDoc(doc(db, 'users', uid)),
      getDocs(query(collection(db, `${base}/transactions`), where('ownerId', '==', uid))),
      getDocs(query(collection(db, `${base}/categories`), where('ownerId', '==', uid))),
      getDoc(doc(db, `${base}/settings`, 'app_settings')),
      getDocs(query(collection(db, `${base}/trash`), where('ownerId', '==', uid))),
      getDocs(query(collection(db, `${base}/backups`), where('ownerId', '==', uid))),
    ]);

    const profile = profileSnap.exists() ? (profileSnap.data() as CloudUserProfile) : null;
    const transactions = txSnap.docs
      .map((d) => d.data() as Transaction)
      .sort((a, b) => (a.date !== b.date ? b.date.localeCompare(a.date) : b.createdAt - a.createdAt));
    const categories = catSnap.docs
      .map((d) => d.data() as Category)
      .sort((a, b) => {
        if (a.isFixed !== b.isFixed) return a.isFixed ? 1 : -1;
        return a.createdAt - b.createdAt;
      });
    const settings = settingsSnap.exists() ? (settingsSnap.data() as AppSettings) : null;
    const trash = trashSnap.docs
      .map((d) => d.data() as TrashItem)
      .sort((a, b) => b.deletedAt - a.deletedAt);
    const backups = backupSnap.docs
      .map((d) => d.data() as AutoBackupRecord)
      .sort((a, b) => b.createdAt - a.createdAt);

    return {profile, transactions, categories, settings, trash, backups};
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, base);
  }
}

interface BatchWriteOp {
  ref: ReturnType<typeof doc>;
  data: Record<string, unknown>;
}

async function commitChunkedBatches(ops: BatchWriteOp[], path: string): Promise<void> {
  const CHUNK_SIZE = 400;
  try {
    for (let i = 0; i < ops.length; i += CHUNK_SIZE) {
      const chunk = ops.slice(i, i + CHUNK_SIZE);
      const batch = writeBatch(db);
      for (const op of chunk) {
        batch.set(op.ref, op.data);
      }
      await batch.commit();
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function migrateLocalVaultToCloud(
  user: User,
  localData: {
    settings: AppSettings;
    categories: Category[];
    transactions: Transaction[];
    trash: TrashItem[];
    autoBackups: AutoBackupRecord[];
  }
): Promise<{
  uploadedTransactions: number;
  uploadedCategories: number;
  uploadedTrash: number;
  verifiedTransactions: number;
  verifiedCategories: number;
}> {
  const uid = user.uid;
  const base = `users/${uid}`;
  await ensureUserProfileDoc(user);

  const ops: BatchWriteOp[] = [];
  for (const cat of localData.categories) {
    const payload = toFirestoreCategory(uid, cat);
    ops.push({
      ref: doc(db, `${base}/categories`, payload.id),
      data: payload,
    });
  }
  for (const tx of localData.transactions) {
    const payload = toFirestoreTransaction(uid, tx);
    ops.push({
      ref: doc(db, `${base}/transactions`, payload.id),
      data: payload,
    });
  }
  for (const tr of localData.trash) {
    const payload = toFirestoreTrash(uid, tr);
    ops.push({
      ref: doc(db, `${base}/trash`, payload.id),
      data: payload,
    });
  }
  for (const b of localData.autoBackups) {
    const payload = toFirestoreBackup(uid, b);
    if (payload) {
      ops.push({
        ref: doc(db, `${base}/backups`, payload.id),
        data: payload,
      });
    }
  }

  const settingsPayload = toFirestoreSettings(uid, {
    ...localData.settings,
    updatedAt: localData.settings.updatedAt || Date.now(),
  });
  ops.push({
    ref: doc(db, `${base}/settings`, 'app_settings'),
    data: settingsPayload,
  });

  await commitChunkedBatches(ops, base);

  // Verify uploaded counts match original records
  try {
    const [txSnap, catSnap] = await Promise.all([
      getDocs(query(collection(db, `${base}/transactions`), where('ownerId', '==', uid))),
      getDocs(query(collection(db, `${base}/categories`), where('ownerId', '==', uid))),
    ]);

    const migratedCounts: CloudMigrationCounts = {
      transactions: localData.transactions.length,
      categories: localData.categories.length,
      trash: localData.trash.length,
      hasSettings: true,
    };

    await updateDoc(doc(db, 'users', uid), {
      migratedAt: Date.now(),
      migratedCounts,
      updatedAt: Date.now(),
    });

    return {
      uploadedTransactions: localData.transactions.length,
      uploadedCategories: localData.categories.length,
      uploadedTrash: localData.trash.length,
      verifiedTransactions: txSnap.size,
      verifiedCategories: catSnap.size,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, base);
  }
}

export async function mergeLocalAndCloudVault(
  user: User,
  localData: {
    settings: AppSettings;
    categories: Category[];
    transactions: Transaction[];
    trash: TrashItem[];
    autoBackups: AutoBackupRecord[];
  },
  cloudSnapshot: CloudVaultSnapshot
): Promise<{
  mergedSettings: AppSettings;
  mergedCategories: Category[];
  mergedTransactions: Transaction[];
  mergedTrash: TrashItem[];
  uploadedNewTransactions: number;
  uploadedNewCategories: number;
}> {
  const uid = user.uid;
  const base = `users/${uid}`;
  await ensureUserProfileDoc(user);

  const ops: BatchWriteOp[] = [];

  // 1. Merge Categories (map local category IDs to cloud equivalents if name+type match)
  const mergedCatsMap = new Map<string, Category>();
  for (const c of cloudSnapshot.categories) {
    mergedCatsMap.set(c.id, c);
  }
  const catIdRemap = new Map<string, string>();
  let uploadedNewCategories = 0;

  for (const localCat of localData.categories) {
    const lower = localCat.name.trim().toLowerCase();
    const existingById = mergedCatsMap.get(localCat.id);
    if (existingById) {
      catIdRemap.set(localCat.id, existingById.id);
      continue;
    }
    const existingByName = Array.from(mergedCatsMap.values()).find(
      (c) =>
        c.type === localCat.type &&
        (c.name.trim().toLowerCase() === lower || (localCat.isFixed && c.isFixed))
    );
    if (existingByName) {
      catIdRemap.set(localCat.id, existingByName.id);
    } else {
      const payload = toFirestoreCategory(uid, localCat);
      mergedCatsMap.set(localCat.id, localCat);
      catIdRemap.set(localCat.id, localCat.id);
      ops.push({ref: doc(db, `${base}/categories`, payload.id), data: payload});
      uploadedNewCategories++;
    }
  }

  // 2. Merge Trash
  const mergedTrashMap = new Map<string, TrashItem>();
  for (const tr of cloudSnapshot.trash) mergedTrashMap.set(tr.id, tr);
  for (const tr of localData.trash) {
    if (!mergedTrashMap.has(tr.id)) {
      mergedTrashMap.set(tr.id, tr);
      const payload = toFirestoreTrash(uid, tr);
      ops.push({ref: doc(db, `${base}/trash`, payload.id), data: payload});
    }
  }
  const trashedTxDeletedAt = new Map<string, number>();
  for (const tr of mergedTrashMap.values()) {
    const prev = trashedTxDeletedAt.get(tr.transaction.id) || 0;
    if (tr.deletedAt > prev) trashedTxDeletedAt.set(tr.transaction.id, tr.deletedAt);
  }

  // 3. Merge Transactions (ID match with newer updatedAt + duplicate guard)
  const mergedTxMap = new Map<string, Transaction>();
  for (const tx of cloudSnapshot.transactions) {
    const deletedAt = trashedTxDeletedAt.get(tx.id);
    if (deletedAt && deletedAt >= (tx.updatedAt || tx.createdAt)) continue;
    mergedTxMap.set(tx.id, tx);
  }
  let uploadedNewTransactions = 0;

  for (const localTx of localData.transactions) {
    const deletedAt = trashedTxDeletedAt.get(localTx.id);
    if (deletedAt && deletedAt >= (localTx.updatedAt || localTx.createdAt)) continue;

    const mappedCategoryId = catIdRemap.get(localTx.categoryId) || localTx.categoryId;
    const normalizedLocal: Transaction = {...localTx, categoryId: mappedCategoryId};

    const existingCloud = mergedTxMap.get(localTx.id);
    if (existingCloud) {
      if ((normalizedLocal.updatedAt || 0) > (existingCloud.updatedAt || 0)) {
        mergedTxMap.set(localTx.id, normalizedLocal);
        const payload = toFirestoreTransaction(uid, normalizedLocal);
        ops.push({ref: doc(db, `${base}/transactions`, payload.id), data: payload});
        uploadedNewTransactions++;
      }
      continue;
    }

    const dup = findDuplicateTransaction(
      {
        date: normalizedLocal.date,
        amount: normalizedLocal.amount,
        type: normalizedLocal.type,
        notes: normalizedLocal.notes,
      },
      Array.from(mergedTxMap.values())
    );
    if (!dup) {
      mergedTxMap.set(normalizedLocal.id, normalizedLocal);
      const payload = toFirestoreTransaction(uid, normalizedLocal);
      ops.push({ref: doc(db, `${base}/transactions`, payload.id), data: payload});
      uploadedNewTransactions++;
    }
  }

  // 4. Settings: newest timestamp wins
  const cloudSettingsTs = cloudSnapshot.settings?.updatedAt || 0;
  const localSettingsTs = localData.settings.updatedAt || 0;
  const mergedSettings: AppSettings =
    cloudSnapshot.settings && cloudSettingsTs >= localSettingsTs
      ? {
          ...localData.settings,
          ...cloudSnapshot.settings,
          ignoredDuplicateIds: Array.from(
            new Set([
              ...(localData.settings.ignoredDuplicateIds || []),
              ...(cloudSnapshot.settings.ignoredDuplicateIds || []),
            ])
          ).slice(-500),
        }
      : {
          ...localData.settings,
          ignoredDuplicateIds: Array.from(
            new Set([
              ...(cloudSnapshot.settings?.ignoredDuplicateIds || []),
              ...(localData.settings.ignoredDuplicateIds || []),
            ])
          ).slice(-500),
          updatedAt: Math.max(localSettingsTs, Date.now()),
        };

  ops.push({
    ref: doc(db, `${base}/settings`, 'app_settings'),
    data: toFirestoreSettings(uid, mergedSettings),
  });

  if (ops.length > 0) {
    await commitChunkedBatches(ops, base);
  }

  await updateDoc(doc(db, 'users', uid), {
    migratedAt: Date.now(),
    migratedCounts: {
      transactions: mergedTxMap.size,
      categories: mergedCatsMap.size,
      trash: mergedTrashMap.size,
      hasSettings: true,
    },
    updatedAt: Date.now(),
  });

  const mergedCategories = Array.from(mergedCatsMap.values()).sort((a, b) => {
    if (a.isFixed !== b.isFixed) return a.isFixed ? 1 : -1;
    return a.createdAt - b.createdAt;
  });
  const mergedTransactions = Array.from(mergedTxMap.values()).sort((a, b) =>
    a.date !== b.date ? b.date.localeCompare(a.date) : b.createdAt - a.createdAt
  );
  const mergedTrash = Array.from(mergedTrashMap.values()).sort(
    (a, b) => b.deletedAt - a.deletedAt
  );

  return {
    mergedSettings,
    mergedCategories,
    mergedTransactions,
    mergedTrash,
    uploadedNewTransactions,
    uploadedNewCategories,
  };
}

export async function pushTransactionToCloud(uid: string, tx: Transaction): Promise<void> {
  const payload = toFirestoreTransaction(uid, tx);
  const path = `users/${uid}/transactions/${payload.id}`;
  try {
    await setDoc(doc(db, `users/${uid}/transactions`, payload.id), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function pushBatchTransactionsToCloud(
  uid: string,
  txList: Transaction[]
): Promise<void> {
  if (txList.length === 0) return;
  const path = `users/${uid}/transactions`;
  const ops = txList.map((tx) => {
    const payload = toFirestoreTransaction(uid, tx);
    return {
      ref: doc(db, path, payload.id),
      data: payload,
    };
  });
  await commitChunkedBatches(ops, path);
}

export async function deleteTransactionFromCloud(uid: string, txId: string): Promise<void> {
  const id = sanitizeFirestoreId(txId, 'TXN');
  const path = `users/${uid}/transactions/${id}`;
  try {
    await deleteDoc(doc(db, `users/${uid}/transactions`, id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function pushCategoryToCloud(uid: string, cat: Category): Promise<void> {
  const payload = toFirestoreCategory(uid, cat);
  const path = `users/${uid}/categories/${payload.id}`;
  try {
    await setDoc(doc(db, `users/${uid}/categories`, payload.id), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function deleteCategoryFromCloud(uid: string, catId: string): Promise<void> {
  const id = sanitizeFirestoreId(catId, 'cat');
  const path = `users/${uid}/categories/${id}`;
  try {
    await deleteDoc(doc(db, `users/${uid}/categories`, id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function pushSettingsToCloud(uid: string, settings: AppSettings): Promise<void> {
  const payload = toFirestoreSettings(uid, settings);
  const path = `users/${uid}/settings/app_settings`;
  try {
    await setDoc(doc(db, `users/${uid}/settings`, 'app_settings'), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function pushTrashToCloud(uid: string, item: TrashItem): Promise<void> {
  const payload = toFirestoreTrash(uid, item);
  const path = `users/${uid}/trash/${payload.id}`;
  try {
    await setDoc(doc(db, `users/${uid}/trash`, payload.id), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function deleteTrashFromCloud(uid: string, trashId: string): Promise<void> {
  const id = sanitizeFirestoreId(trashId, 'trash');
  const path = `users/${uid}/trash/${id}`;
  try {
    await deleteDoc(doc(db, `users/${uid}/trash`, id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function pushBackupToCloud(uid: string, rec: AutoBackupRecord): Promise<void> {
  const payload = toFirestoreBackup(uid, rec);
  if (!payload) return;
  const path = `users/${uid}/backups/${payload.id}`;
  try {
    await setDoc(doc(db, `users/${uid}/backups`, payload.id), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export interface CloudListenersCallbacks {
  onTransactionsSnapshot: (
    txs: Transaction[],
    meta: {hasPendingWrites: boolean; fromCache: boolean}
  ) => void;
  onCategoriesSnapshot: (cats: Category[], meta: {hasPendingWrites: boolean}) => void;
  onSettingsSnapshot: (settings: AppSettings | null, meta: {hasPendingWrites: boolean}) => void;
  onTrashSnapshot: (trash: TrashItem[], meta: {hasPendingWrites: boolean}) => void;
  onSyncError: (err: unknown) => void;
}

export function subscribeToCloudVault(uid: string, callbacks: CloudListenersCallbacks): Unsubscribe {
  const base = `users/${uid}`;

  const unsubTx = onSnapshot(
    query(collection(db, `${base}/transactions`), where('ownerId', '==', uid)),
    {includeMetadataChanges: true},
    (snap) => {
      const list = snap.docs
        .map((d) => {
          const data = d.data() as Transaction & {ownerId?: string};
          return {
            id: data.id,
            date: data.date,
            amount: data.amount,
            categoryId: data.categoryId,
            type: data.type,
            notes: data.notes || '',
            createdAt: data.createdAt,
            updatedAt: data.updatedAt,
          } satisfies Transaction;
        })
        .sort((a, b) => (a.date !== b.date ? b.date.localeCompare(a.date) : b.createdAt - a.createdAt));
      callbacks.onTransactionsSnapshot(list, {
        hasPendingWrites: snap.metadata.hasPendingWrites,
        fromCache: snap.metadata.fromCache,
      });
    },
    (err) => {
      try {
        handleFirestoreError(err, OperationType.LIST, `${base}/transactions`);
      } catch (wrapped) {
        callbacks.onSyncError(wrapped);
      }
    }
  );

  const unsubCat = onSnapshot(
    query(collection(db, `${base}/categories`), where('ownerId', '==', uid)),
    {includeMetadataChanges: true},
    (snap) => {
      const list = snap.docs
        .map((d) => {
          const data = d.data() as Category & {ownerId?: string};
          return {
            id: data.id,
            name: data.name,
            type: data.type,
            isFixed: Boolean(data.isFixed),
            createdAt: data.createdAt,
          } satisfies Category;
        })
        .sort((a, b) => {
          if (a.isFixed !== b.isFixed) return a.isFixed ? 1 : -1;
          return a.createdAt - b.createdAt;
        });
      callbacks.onCategoriesSnapshot(list, {hasPendingWrites: snap.metadata.hasPendingWrites});
    },
    (err) => {
      try {
        handleFirestoreError(err, OperationType.LIST, `${base}/categories`);
      } catch (wrapped) {
        callbacks.onSyncError(wrapped);
      }
    }
  );

  const unsubSettings = onSnapshot(
    doc(db, `${base}/settings`, 'app_settings'),
    {includeMetadataChanges: true},
    (snap) => {
      if (!snap.exists()) {
        callbacks.onSettingsSnapshot(null, {hasPendingWrites: snap.metadata.hasPendingWrites});
        return;
      }
      const raw = snap.data() as AppSettings & {ownerId?: string; id?: string};
      const clean: AppSettings = {
        language: raw.language,
        currency: raw.currency,
        theme: raw.theme,
        customTheme: raw.customTheme,
        dateFormat: raw.dateFormat,
        timeFormat: raw.timeFormat,
        numberFormat: raw.numberFormat,
        openingBalance: raw.openingBalance,
        openingBalanceDate: raw.openingBalanceDate,
        autoLockMinutes: raw.autoLockMinutes,
        confirmOnSensitiveActions: raw.confirmOnSensitiveActions,
        autoMonthlyBackupEnabled: raw.autoMonthlyBackupEnabled,
        schemaVersion: raw.schemaVersion,
        fontZoom: raw.fontZoom,
        addEntryMode: raw.addEntryMode ? normalizeAddEntryMode(raw.addEntryMode) : undefined,
        ignoredDuplicateIds: raw.ignoredDuplicateIds,
        updatedAt: raw.updatedAt,
      };
      callbacks.onSettingsSnapshot(clean, {hasPendingWrites: snap.metadata.hasPendingWrites});
    },
    (err) => {
      try {
        handleFirestoreError(err, OperationType.GET, `${base}/settings/app_settings`);
      } catch (wrapped) {
        callbacks.onSyncError(wrapped);
      }
    }
  );

  const unsubTrash = onSnapshot(
    query(collection(db, `${base}/trash`), where('ownerId', '==', uid)),
    {includeMetadataChanges: true},
    (snap) => {
      const list = snap.docs
        .map((d) => {
          const data = d.data() as TrashItem & {ownerId?: string};
          return {
            id: data.id,
            transaction: data.transaction,
            deletedAt: data.deletedAt,
          } satisfies TrashItem;
        })
        .sort((a, b) => b.deletedAt - a.deletedAt);
      callbacks.onTrashSnapshot(list, {hasPendingWrites: snap.metadata.hasPendingWrites});
    },
    (err) => {
      try {
        handleFirestoreError(err, OperationType.LIST, `${base}/trash`);
      } catch (wrapped) {
        callbacks.onSyncError(wrapped);
      }
    }
  );

  return () => {
    unsubTx();
    unsubCat();
    unsubSettings();
    unsubTrash();
  };
}

export async function clearRemoteTransactionsAndTrash(
  uid: string,
  txIds: string[],
  trashIds: string[]
): Promise<void> {
  const base = `users/${uid}`;
  const refs = [
    ...txIds.map((id) => doc(db, `${base}/transactions`, sanitizeFirestoreId(id, 'TXN'))),
    ...trashIds.map((id) => doc(db, `${base}/trash`, sanitizeFirestoreId(id, 'trash'))),
  ];
  const CHUNK_SIZE = 400;
  try {
    for (let i = 0; i < refs.length; i += CHUNK_SIZE) {
      const batch = writeBatch(db);
      for (const r of refs.slice(i, i + CHUNK_SIZE)) {
        batch.delete(r);
      }
      await batch.commit();
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, base);
  }
}
