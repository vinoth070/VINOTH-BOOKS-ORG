
import { initializeApp, type FirebaseApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signInWithRedirect,
  getRedirectResult,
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

try {
  app = initializeApp(firebaseConfig);
  dbInstance = getFirestore(app, firebaseConfig.firestoreDatabaseId);
  authInstance = getAuth(app);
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

function isMobileBrowser(): boolean {
  if (typeof window === 'undefined') return false;

  return (
    /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent) ||
    window.matchMedia('(max-width: 767px)').matches
  );
}

function createGoogleResult(user: {
  getIdToken: () => Promise<string>;
  uid: string;
  email: string | null;
  displayName: string | null;
  photoURL: string | null;
  emailVerified: boolean;
}): Promise<GoogleSignInResult> {
  return user.getIdToken().then((idToken) => ({
    idToken,
    uid: user.uid,
    email: user.email || '',
    name: user.displayName || user.email?.split('@')[0] || 'Reader',
    photoURL: user.photoURL || undefined,
    emailVerified: user.emailVerified,
  }));
}

export async function signInWithGoogleFirebase(): Promise<
  { redirecting: true } | ({ redirecting: false } & GoogleSignInResult)
> {
  if (!auth) {
    throw new Error('Firebase Authentication is not available in this environment.');
  }

  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });

  if (isMobileBrowser()) {
    await signInWithRedirect(auth, provider);
    return { redirecting: true };
  }

  const result = await signInWithPopup(auth, provider);

  return {
    redirecting: false,
    ...(await createGoogleResult(result.user)),
  };
}

let redirectResultPromise: Promise<GoogleSignInResult | null> | null = null;

export function getGoogleRedirectResult(): Promise<GoogleSignInResult | null> {
  if (!auth) return Promise.resolve(null);

  if (!redirectResultPromise) {
    redirectResultPromise = getRedirectResult(auth)
      .then(async (result) => {
        if (!result) return null;
        return createGoogleResult(result.user);
      })
      .catch((error) => {
        redirectResultPromise = null;
        throw error;
      });
  }

  return redirectResultPromise;
}

export async function signOutFirebase(): Promise<void> {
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
