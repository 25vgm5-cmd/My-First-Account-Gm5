import {initializeApp, type FirebaseApp} from 'firebase/app';
import {browserLocalPersistence, getAuth, setPersistence, type Auth} from 'firebase/auth';
import {
  doc,
  getDocFromServer,
  getFirestore,
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
  type Firestore,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: Array<{
      providerId?: string | null;
      email?: string | null;
    }>;
  };
}

const app: FirebaseApp = initializeApp(firebaseConfig);
export const auth: Auth = getAuth(app);

void setPersistence(auth, browserLocalPersistence).catch((err) => {
  console.warn('Firebase auth persistence warning:', err);
});

let firestoreInstance: Firestore;
try {
  firestoreInstance = initializeFirestore(
    app,
    {
      localCache: persistentLocalCache({
        tabManager: persistentMultipleTabManager(),
      }),
    },
    firebaseConfig.firestoreDatabaseId
  );
} catch {
  // Fallback if Firestore was already initialized or IndexedDB persistent cache is unavailable
  firestoreInstance = getFirestore(app, firebaseConfig.firestoreDatabaseId);
}

export const db: Firestore = firestoreInstance;

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export function extractFriendlyFirestoreError(err: unknown): string {
  const raw = err instanceof Error ? errorMessage(err) : String(err);
  let parsedError = raw;
  let pathInfo = '';
  try {
    const obj = JSON.parse(raw) as Partial<FirestoreErrorInfo>;
    if (obj && typeof obj.error === 'string') {
      parsedError = obj.error;
      if (obj.path) {
        pathInfo = ` (${obj.operationType || 'op'}: ${obj.path})`;
      }
    }
  } catch {
    // Plain error message
  }

  const lower = parsedError.toLowerCase();
  if (lower.includes('permission-denied') || lower.includes('missing or insufficient permissions')) {
    return `Firestore permission denied${pathInfo}. Verify you are signed in with the right account and security rules are deployed.`;
  }
  if (lower.includes('offline') || lower.includes('unavailable') || lower.includes('network')) {
    return 'No internet connection. Changes remain saved locally and will sync automatically when back online.';
  }
  if (lower.includes('quota exceeded')) {
    return 'Firestore daily free quota exceeded. Local data remains safe; cloud sync will resume after quota resets.';
  }
  return parsedError;
}

function errorMessage(err: Error): string {
  return err.message || String(err);
}

export async function testFirestoreConnection(): Promise<boolean> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
    return true;
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    if (msg.includes('the client is offline')) {
      console.error('Please check your Firebase configuration or internet connectivity.');
      return false;
    }
    // Permission denied from server confirms online server reachability
    return true;
  }
}

void testFirestoreConnection();
