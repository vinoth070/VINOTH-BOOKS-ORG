
import { initializeApp, type FirebaseApp } from 'firebase/app';
import {
  browserLocalPersistence,
  browserSessionPersistence,
  getAuth,
  getRedirectResult,
  GoogleAuthProvider,
  setPersistence,
  signInWithPopup,
  signInWithRedirect,
  signOut as fbSignOut,
  type Auth,
} from 'firebase/auth';
import {
  getFirestore,
  doc,
  getDocFromServer,
  setDoc,
  deleteDoc,
  collection,
  onSnapshot,
  query,
  where,
  limit,
  type Firestore,
  type Unsubscribe,
} from 'firebase/firestore';
import firebaseConfig from '../../../firebase-applet-config.json';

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
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

let app: FirebaseApp | null = null;
let dbInstance: Firestore | null = null;
let authInstance: Auth | null = null;
let persistenceReadyPromise: Promise<void> = Promise.resolve();

try {
  app = initializeApp(firebaseConfig);
  dbInstance = getFirestore(app, firebaseConfig.firestoreDatabaseId);
  authInstance = getAuth(app);
  persistenceReadyPromise = setPersistence(authInstance, browserLocalPersistence).catch(() =>
    authInstance ? setPersistence(authInstance, browserSessionPersistence).catch(() => {}) : Promise.resolve()
  );
} catch (error) {
  console.error('Firebase initialization warning:', error);
}

export const db = dbInstance;
export const auth = authInstance;

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth?.currentUser?.uid,
      email: auth?.currentUser?.email,
      emailVerified: auth?.currentUser?.emailVerified,
      isAnonymous: auth?.currentUser?.isAnonymous,
      tenantId: auth?.currentUser?.tenantId,
      providerInfo:
        auth?.currentUser?.providerData?.map((provider) => ({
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

export async function testFirestoreConnection(): Promise<boolean> {
  if (!db) return false;

  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
    return true;
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
      return false;
    }
    return true;
  }
}

export type GoogleSignInResult = {
  idToken: string;
  uid: string;
  email: string;
  name: string;
  photoURL?: string;
  emailVerified: boolean;
};

export type GoogleRedirectMode = 'signin' | 'signup' | 'admin-login';

const GOOGLE_REDIRECT_MODE_KEY = 'vinoth-books-google-redirect-mode';
const GOOGLE_REDIRECT_QUERY_PARAM = 'authRedirect';

function isValidRedirectMode(val: string | null): val is GoogleRedirectMode {
  return val === 'signin' || val === 'signup' || val === 'admin-login';
}

export function getPendingGoogleRedirectMode(): GoogleRedirectMode | null {
  if (typeof window === 'undefined') return null;
  try {
    const params = new URLSearchParams(window.location.search);
    const fromUrl = params.get(GOOGLE_REDIRECT_QUERY_PARAM);
    if (isValidRedirectMode(fromUrl)) return fromUrl;
  } catch {
    // Ignore URL errors
  }
  try {
    const fromStorage = sessionStorage.getItem(GOOGLE_REDIRECT_MODE_KEY);
    if (isValidRedirectMode(fromStorage)) return fromStorage;
  } catch {
    // Ignore storage errors
  }
  return null;
}

export function markPendingGoogleRedirectMode(mode: GoogleRedirectMode): void {
  if (typeof window === 'undefined') return;
  try {
    sessionStorage.setItem(GOOGLE_REDIRECT_MODE_KEY, mode);
  } catch {
    // Ignore storage errors
  }
  try {
    const url = new URL(window.location.href);
    url.searchParams.set(GOOGLE_REDIRECT_QUERY_PARAM, mode);
    window.history.replaceState({}, '', url.toString());
  } catch {
    // Ignore history errors
  }
}

export function clearPendingGoogleRedirectMode(): void {
  if (typeof window === 'undefined') return;
  try {
    sessionStorage.removeItem(GOOGLE_REDIRECT_MODE_KEY);
  } catch {
    // Ignore storage errors
  }
  try {
    const url = new URL(window.location.href);
    if (url.searchParams.has(GOOGLE_REDIRECT_QUERY_PARAM)) {
      url.searchParams.delete(GOOGLE_REDIRECT_QUERY_PARAM);
      const nextUrl = url.pathname + (url.searchParams.toString() ? `?${url.searchParams.toString()}` : '') + url.hash;
      window.history.replaceState({}, '', nextUrl);
    }
  } catch {
    // Ignore history errors
  }
}

async function createGoogleResult(
  user: {
    getIdToken: (forceRefresh?: boolean) => Promise<string>;
    uid: string;
    email: string | null;
    displayName: string | null;
    photoURL: string | null;
    emailVerified: boolean;
  },
  forceRefresh = false
): Promise<GoogleSignInResult> {
  const idToken = await user.getIdToken(forceRefresh);
  return {
    idToken,
    uid: user.uid,
    email: user.email || '',
    name: user.displayName || user.email?.split('@')[0] || 'Reader',
    photoURL: user.photoURL || undefined,
    emailVerified: user.emailVerified,
  };
}

function getFirebaseErrorCode(err: unknown): string {
  if (err && typeof err === 'object' && 'code' in err && typeof (err as { code?: unknown }).code === 'string') {
    return (err as { code: string }).code;
  }
  return '';
}

function formatGoogleAuthError(err: unknown): Error {
  const code = getFirebaseErrorCode(err);
  if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
    return new Error('Google sign-in was cancelled before completion.');
  }
  if (code === 'auth/unauthorized-domain') {
    return new Error(
      'This website domain is not yet authorized in Firebase Authentication. Add this domain under Firebase Console -> Authentication -> Settings -> Authorized domains.'
    );
  }
  if (code === 'auth/network-request-failed') {
    return new Error('Network error while contacting Google Sign-In. Please check your connection and try again.');
  }
  if (err instanceof Error) return err;
  return new Error('Google sign-in failed. Please try again.');
}

/**
 * Initiates Google Sign-In cleanly across both desktop and mobile browsers.
 * Uses popup-first (modern iOS Safari & Android Chrome handle user-initiated popups
 * reliably without third-party redirect storage loss), falling back to redirect ONLY
 * when popups are blocked or unsupported in the current browser/webview.
 */
export async function signInWithGoogleFirebase(
  mode: GoogleRedirectMode = 'signin'
): Promise<{ redirecting: true } | ({ redirecting: false } & GoogleSignInResult)> {
  if (!auth) {
    throw new Error('Firebase Authentication is not available in this environment.');
  }

  await persistenceReadyPromise;

  const provider = new GoogleAuthProvider();
  provider.addScope('email');
  provider.addScope('profile');
  provider.setCustomParameters({ prompt: 'select_account' });

  try {
    const result = await signInWithPopup(auth, provider);
    clearPendingGoogleRedirectMode();
    return {
      redirecting: false,
      ...(await createGoogleResult(result.user, true)),
    };
  } catch (err) {
    const code = getFirebaseErrorCode(err);
    const shouldFallbackToRedirect =
      code === 'auth/popup-blocked' ||
      code === 'auth/operation-not-supported-in-this-environment' ||
      code === 'auth/web-storage-unsupported';

    if (shouldFallbackToRedirect) {
      markPendingGoogleRedirectMode(mode);
      await signInWithRedirect(auth, provider);
      return { redirecting: true };
    }

    clearPendingGoogleRedirectMode();
    throw formatGoogleAuthError(err);
  }
}

let redirectConsumed = false;
let redirectConsumePromise: Promise<{
  result: GoogleSignInResult | null;
  mode: GoogleRedirectMode | null;
}> | null = null;

/**
 * Processes any pending Google redirect result ONCE per page load.
 * Also handles mobile browsers where third-party storage partitioning causes
 * getRedirectResult() to return null even though auth.currentUser is signed in.
 */
export function consumeGoogleRedirectResult(): Promise<{
  result: GoogleSignInResult | null;
  mode: GoogleRedirectMode | null;
}> {
  if (!auth) return Promise.resolve({ result: null, mode: null });
  if (redirectConsumePromise) return redirectConsumePromise;

  const pendingMode = getPendingGoogleRedirectMode();

  redirectConsumePromise = (async () => {
    if (redirectConsumed) return { result: null, mode: pendingMode };
    redirectConsumed = true;

    await persistenceReadyPromise;
    if (typeof auth.authStateReady === 'function') {
      await auth.authStateReady();
    }

    try {
      const redirectCred = await getRedirectResult(auth);
      if (redirectCred?.user) {
        const googleUser = await createGoogleResult(redirectCred.user, true);
        clearPendingGoogleRedirectMode();
        return { result: googleUser, mode: pendingMode || 'signin' };
      }

      // Mobile Safari / Chrome storage-partitioning fallback:
      // If a redirect was initiated AND Firebase auth already holds a signed-in Google user,
      // complete backend authentication once using a fresh ID token.
      if (pendingMode && auth.currentUser) {
        const googleUser = await createGoogleResult(auth.currentUser, true);
        clearPendingGoogleRedirectMode();
        return { result: googleUser, mode: pendingMode };
      }

      clearPendingGoogleRedirectMode();
      return { result: null, mode: pendingMode };
    } catch (err) {
      clearPendingGoogleRedirectMode();
      throw formatGoogleAuthError(err);
    }
  })();

  return redirectConsumePromise;
}

export async function getActiveFirebaseIdToken(): Promise<string | null> {
  if (!auth) return null;
  await persistenceReadyPromise;
  if (typeof auth.authStateReady === 'function') {
    await auth.authStateReady();
  }
  if (!auth.currentUser) return null;
  try {
    return await auth.currentUser.getIdToken();
  } catch {
    return null;
  }
}

export async function signOutFirebase(): Promise<void> {
  clearPendingGoogleRedirectMode();
  if (auth) {
    try {
      await fbSignOut(auth);
    } catch {
      // Ignore Firebase sign-out errors if user signed in via email/password
    }
  }
}

export async function syncPublicBookToFirestore(book: {
  id: string;
  title: string;
  author: string;
  categoryId: string;
  description: string;
  price: number;
  currency: string;
  published: boolean;
  available: boolean;
  featured: boolean;
  updatedAt: string;
}): Promise<void> {
  if (!db || !auth?.currentUser) return;

  const path = `books/${book.id}`;

  try {
    await setDoc(doc(db, 'books', book.id), {
      id: book.id,
      title: book.title.slice(0, 180),
      author: book.author.slice(0, 120),
      categoryId: book.categoryId,
      description: book.description.slice(0, 1000),
      price: Number(book.price),
      currency: book.currency.slice(0, 8),
      published: Boolean(book.published),
      available: Boolean(book.available),
      featured: Boolean(book.featured),
      updatedAt: book.updatedAt.slice(0, 64),
    });
  } catch (err) {
    console.warn(`Optional Firestore mirror skipped for ${path}:`, err);
  }
}

export async function removePublicBookFromFirestore(bookId: string): Promise<void> {
  if (!db || !auth?.currentUser) return;

  try {
    await deleteDoc(doc(db, 'books', bookId));
  } catch (err) {
    console.warn(`Optional Firestore delete mirror skipped for books/${bookId}:`, err);
  }
}

export function subscribePublishedBooksSignal(onChange: () => void): Unsubscribe {
  if (!db) return () => {};

  const q = query(collection(db, 'books'), where('published', '==', true), limit(50));
  let initial = true;

  return onSnapshot(
    q,
    () => {
      if (initial) {
        initial = false;
        return;
      }
      onChange();
    },
    (error) => {
      console.warn('Firestore live sync listener notice:', error.message);
    }
  );
}

void testFirestoreConnection();
