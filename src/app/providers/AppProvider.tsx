
import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import type {
  Announcement,
  Book,
  CartItem,
  Category,
  HomepageContent,
  LibraryEntry,
  Order,
  PaymentRecord,
  PublicUser,
  ReadingProgressRecord,
  SiteSettings,
} from '../../types';
import { apiRequest, setAuthToken } from '../../services/api/client';
import {
  consumeGoogleRedirectResult,
  getActiveFirebaseIdToken,
  getPendingGoogleRedirectMode,
  signOutFirebase,
  subscribePublishedBooksSignal,
} from '../../services/firebase/client';

export type AppView =
  | 'home'
  | 'explore'
  | 'about'
  | 'signin'
  | 'signup'
  | 'forgot-password'
  | 'invite'
  | 'account'
  | 'checkout'
  | 'admin'
  | 'admin-login'
  | 'legal-privacy'
  | 'legal-terms'
  | 'legal-refund'
  | 'account-deletion';

export interface LibraryBookRecord extends LibraryEntry {
  book: Book;
}

export interface ToastNotice {
  id: string;
  tone: 'info' | 'success' | 'error';
  message: string;
}

interface AppContextValue {
  view: AppView;
  navigate: (next: AppView, opts?: { accountTab?: string; adminSection?: string }) => void;
  accountTab: string;
  setAccountTab: (tab: string) => void;
  adminSection: string;
  setAdminSection: (section: string) => void;
  inviteToken: string | null;

  books: Book[];
  categories: Category[];
  homepage: HomepageContent | null;
  announcements: Announcement[];
  settings: SiteSettings | null;
  storeLoading: boolean;
  storeError: string | null;
  refreshStorefront: () => Promise<void>;

  user: PublicUser | null;
  authLoading: boolean;
  authError: string | null;
  clearAuthError: () => void;
  membershipUpdateTick: number;
  supportUpdateTick: number;
  authStatus: {
    ownerClaimed: boolean;
    ownerEmail: string;
    envPasscodeConfigured: boolean;
    registrationsOpen: boolean;
    requireApproval: boolean;
  } | null;
  setAuthenticatedSession: (token: string, user: PublicUser) => void;
  logout: () => Promise<void>;
  refreshUser: () => Promise<void>;
  refreshCustomerData: () => Promise<void>;

  library: LibraryBookRecord[];
  ownedBookIds: string[];
  orders: Order[];
  payments: PaymentRecord[];
  wishlist: Book[];
  wishlistIds: string[];
  toggleWishlist: (bookId: string) => Promise<void>;
  favorites: Book[];
  favoriteIds: string[];
  toggleFavorite: (bookId: string) => Promise<void>;
  readingProgress: Record<string, ReadingProgressRecord>;
  updateReadingProgress: (bookId: string, currentPage: number, totalPages: number) => Promise<void>;

  cart: CartItem[];
  cartOpen: boolean;
  setCartOpen: (open: boolean) => void;
  addToCart: (book: Book) => boolean;
  removeFromCart: (bookId: string) => void;
  clearCart: () => void;
  pendingCheckoutBook: Book | null;
  setPendingCheckoutBook: (book: Book | null) => void;
  startBuyNow: (book: Book) => void;

  searchOpen: boolean;
  setSearchOpen: (open: boolean) => void;
  activeDetailBook: Book | null;
  detailOriginRect: DOMRect | null;
  openBookDetail: (book: Book, originRect?: DOMRect | null) => void;
  closeBookDetail: () => void;
  sampleReaderBook: Book | null;
  setSampleReaderBook: (book: Book | null) => void;

  toasts: ToastNotice[];
  notify: (message: string, tone?: 'info' | 'success' | 'error') => void;
  dismissToast: (id: string) => void;
}

const AppContext = createContext<AppContextValue | null>(null);

const CART_STORAGE_KEY = 'vinoth-books-cart-ids';

function isStaffRole(role: PublicUser['role']): boolean {
  return ['owner', 'admin', 'editor', 'support'].includes(role);
}

function detectInitialRoute(): { view: AppView; token: string | null } {
  try {
    const params = new URLSearchParams(window.location.search);
    const token = params.get('token');

    const pathname = window.location.pathname.replace(/\/+$/, '') || '/';

    if (pathname.startsWith('/invite') && token) {
      return { view: 'invite', token };
    }
    if (pathname === '/privacy' || pathname === '/privacy-policy') {
      return { view: 'legal-privacy', token: null };
    }
    if (pathname === '/terms' || pathname === '/terms-and-conditions') {
      return { view: 'legal-terms', token: null };
    }
    if (pathname === '/refund' || pathname === '/refund-policy') {
      return { view: 'legal-refund', token: null };
    }
    if (pathname === '/account-deletion' || pathname === '/delete-account') {
      return { view: 'account-deletion', token: null };
    }

    // Non-destructive read: AppProvider's single-execution bootstrap will consume & clear this once
    const pendingGoogleMode = getPendingGoogleRedirectMode();
    if (pendingGoogleMode) {
      return { view: pendingGoogleMode, token: null };
    }
  } catch {
    // Ignore storage/URL errors
  }

  return { view: 'home', token: null };
}

let appAuthBootstrapPromise: Promise<void> | null = null;

export function AppProvider({ children }: { children: React.ReactNode }) {
  const initialRoute = detectInitialRoute();
  const [view, setView] = useState<AppView>(initialRoute.view);
  const [inviteToken, setInviteToken] = useState<string | null>(initialRoute.token);
  const [accountTab, setAccountTab] = useState('library');
  const [adminSection, setAdminSection] = useState('overview');

  const [books, setBooks] = useState<Book[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [homepage, setHomepage] = useState<HomepageContent | null>(null);
  const [announcements, setAnnouncements] = useState<Announcement[]>([]);
  const [settings, setSettings] = useState<SiteSettings | null>(null);
  const [storeLoading, setStoreLoading] = useState(true);
  const [storeError, setStoreError] = useState<string | null>(null);

  const [user, setUser] = useState<PublicUser | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [authError, setAuthError] = useState<string | null>(null);
  const [membershipUpdateTick, setMembershipUpdateTick] = useState(0);
  const [supportUpdateTick, setSupportUpdateTick] = useState(0);
  const [authStatus, setAuthStatus] = useState<AppContextValue['authStatus']>(null);

  const [library, setLibrary] = useState<LibraryBookRecord[]>([]);
  const [ownedBookIds, setOwnedBookIds] = useState<string[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [payments, setPayments] = useState<PaymentRecord[]>([]);
  const [wishlist, setWishlist] = useState<Book[]>([]);
  const [wishlistIds, setWishlistIds] = useState<string[]>([]);
  const [favorites, setFavorites] = useState<Book[]>([]);
  const [favoriteIds, setFavoriteIds] = useState<string[]>([]);
  const [readingProgress, setReadingProgress] = useState<Record<string, ReadingProgressRecord>>({});

  const [cart, setCart] = useState<CartItem[]>([]);
  const [cartOpen, setCartOpen] = useState(false);
  const [pendingCheckoutBook, setPendingCheckoutBook] = useState<Book | null>(null);

  const [searchOpen, setSearchOpen] = useState(false);
  const [activeDetailBook, setActiveDetailBook] = useState<Book | null>(null);
  const [detailOriginRect, setDetailOriginRect] = useState<DOMRect | null>(null);
  const [sampleReaderBook, setSampleReaderBook] = useState<Book | null>(null);

  const [toasts, setToasts] = useState<ToastNotice[]>([]);
  const restoredCartRef = useRef(false);
  const userRef = useRef<PublicUser | null>(null);

  useEffect(() => {
    userRef.current = user;
  }, [user]);

  const notify = useCallback((message: string, tone: 'info' | 'success' | 'error' = 'info') => {
    const id = `t_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev.slice(-3), { id, tone, message }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4600);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const navigate = useCallback(
    (next: AppView, opts?: { accountTab?: string; adminSection?: string }) => {
      if (opts?.accountTab) setAccountTab(opts.accountTab);
      if (opts?.adminSection) setAdminSection(opts.adminSection);
      if (next !== 'invite') {
        setInviteToken(null);
      }
      setActiveDetailBook(null);
      setView(next);
      try {
        const legalPathMap: Partial<Record<AppView, string>> = {
          'legal-privacy': '/privacy',
          'legal-terms': '/terms',
          'legal-refund': '/refund',
          'account-deletion': '/account-deletion',
        };
        const targetPath = legalPathMap[next];
        const currentPath = window.location.pathname.replace(/\/+$/, '') || '/';
        if (targetPath && currentPath !== targetPath) {
          window.history.replaceState(null, '', targetPath);
        } else if (
          !targetPath &&
          next !== 'invite' &&
          [
            '/privacy',
            '/privacy-policy',
            '/terms',
            '/terms-and-conditions',
            '/refund',
            '/refund-policy',
            '/account-deletion',
            '/delete-account',
          ].includes(currentPath)
        ) {
          window.history.replaceState(null, '', '/');
        }
      } catch {
        // Ignore history API restrictions in embedded frames
      }
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    []
  );

  const refreshStorefront = useCallback(async () => {
    try {
      setStoreError(null);
      const data = await apiRequest<{
        books?: Book[];
        categories?: Category[];
        homepage?: HomepageContent;
        announcements?: Announcement[];
        settings?: SiteSettings;
      }>('/api/public/bootstrap');
      if (!data || !Array.isArray(data.books)) {
        throw new Error('Storefront catalog is temporarily unavailable. Please retry.');
      }
      setBooks(data.books);
      setCategories(Array.isArray(data.categories) ? data.categories : []);
      setHomepage(data.homepage ?? null);
      setAnnouncements(Array.isArray(data.announcements) ? data.announcements : []);
      setSettings(data.settings ?? null);
    } catch (err) {
      setStoreError(err instanceof Error ? err.message : 'Unable to load storefront catalog.');
    } finally {
      setStoreLoading(false);
    }
  }, []);

  const refreshAuthStatus = useCallback(async () => {
    try {
      const status = await apiRequest<NonNullable<AppContextValue['authStatus']>>('/api/auth/setup-status');
      setAuthStatus(status);
    } catch {
      // Non-blocking
    }
  }, []);

  const refreshCustomerData = useCallback(async () => {
    try {
      const data = await apiRequest<{
        library?: LibraryBookRecord[];
        ownedBookIds?: string[];
        orders?: Order[];
        payments?: PaymentRecord[];
        wishlist?: Book[];
        wishlistIds?: string[];
        favorites?: Book[];
        favoriteIds?: string[];
        readingProgress?: ReadingProgressRecord[];
      }>('/api/customer/dashboard');
      setLibrary(Array.isArray(data.library) ? data.library : []);
      setOwnedBookIds(Array.isArray(data.ownedBookIds) ? data.ownedBookIds : []);
      setOrders(Array.isArray(data.orders) ? data.orders : []);
      setPayments(Array.isArray(data.payments) ? data.payments : []);
      setWishlist(Array.isArray(data.wishlist) ? data.wishlist : []);
      setWishlistIds(Array.isArray(data.wishlistIds) ? data.wishlistIds : []);
      setFavorites(Array.isArray(data.favorites) ? data.favorites : []);
      setFavoriteIds(Array.isArray(data.favoriteIds) ? data.favoriteIds : []);
      const progressMap: Record<string, ReadingProgressRecord> = {};
      for (const rec of Array.isArray(data.readingProgress) ? data.readingProgress : []) {
        progressMap[rec.bookId] = rec;
      }
      setReadingProgress(progressMap);
    } catch {
      // Unauthenticated or suspended
    }
  }, []);

  const clearAuthError = useCallback(() => {
    setAuthError(null);
  }, []);

  const refreshUser = useCallback(async () => {
    try {
      const data = await apiRequest<{ user: PublicUser }>('/api/auth/me');
      setUser(data.user);
    } catch {
      setUser(null);
    }
  }, []);

  // Single-execution startup authentication & mobile Google redirect completion
  useEffect(() => {
    let active = true;

    const runBootstrap = async () => {
      try {
        // 1. Check if returning from a Firebase Google redirect (runs exactly once per page load)
        const { result: redirectResult, mode: redirectMode } = await consumeGoogleRedirectResult();

        if (redirectResult) {
          const loginContext = redirectMode === 'admin-login' ? 'admin' : 'customer';
          const res = await apiRequest<{
            token: string;
            user: PublicUser;
            membershipRequestCreated?: boolean;
          }>('/api/auth/google', {
            method: 'POST',
            body: { idToken: redirectResult.idToken, loginContext },
          });

          if (!active) return;
          setAuthToken(res.token);
          setUser(res.user);
          setAuthError(null);
          void refreshAuthStatus();
          void refreshCustomerData();

          if (redirectMode === 'admin-login' && isStaffRole(res.user.role)) {
            notify(`Signed in to Admin Studio as ${res.user.name}.`, 'success');
            navigate('admin');
          } else if (!isStaffRole(res.user.role) && res.user.membershipStatus !== 'approved') {
            notify(
              res.user.membershipStatus === 'pending'
                ? 'Signed in with Google. Your membership request has been submitted for administrator approval.'
                : `Signed in as ${res.user.name}. Check your membership status below.`,
              'info'
            );
            navigate('account', { accountTab: 'membership' });
          } else {
            notify(`Signed in with Google as ${res.user.name}.`, 'success');
            navigate('account', { accountTab: 'library' });
          }
          return;
        }

        // 2. Otherwise restore existing session from HttpOnly cookie
        try {
          const me = await apiRequest<{ user: PublicUser }>('/api/auth/me');
          if (!active) return;
          setUser(me.user);
          void refreshCustomerData();
          return;
        } catch {
          // No active cookie session; check if Firebase still holds a live Google session
        }

        // 3. Fallback: recover active Firebase Google session if mobile browser cleared cookie
        const fbIdToken = await getActiveFirebaseIdToken();
        if (fbIdToken && active) {
          try {
            const res = await apiRequest<{ token: string; user: PublicUser }>('/api/auth/google', {
              method: 'POST',
              body: { idToken: fbIdToken, loginContext: 'customer' },
            });
            if (!active) return;
            setAuthToken(res.token);
            setUser(res.user);
            void refreshCustomerData();
          } catch {
            // Silent fallback failure: keep user logged out cleanly without looping
          }
        }
      } catch (err) {
        if (!active) return;
        const message =
          err instanceof Error ? err.message : 'Unable to complete Google Sign-In. Please try again.';
        setAuthError(message);
        notify(message, 'error');
        // If admin-login Google verification failed, clear Firebase user to avoid stale state
        await signOutFirebase();
      } finally {
        if (active) {
          setAuthLoading(false);
        }
      }
    };

    if (!appAuthBootstrapPromise) {
      appAuthBootstrapPromise = runBootstrap();
    } else {
      void appAuthBootstrapPromise.finally(() => {
        if (active) setAuthLoading(false);
      });
    }

    return () => {
      active = false;
    };
  }, [navigate, notify, refreshAuthStatus, refreshCustomerData]);

  useEffect(() => {
    void refreshStorefront();
    void refreshAuthStatus();

    const unsubFirestore = subscribePublishedBooksSignal(() => {
      void refreshStorefront();
    });

    let eventSource: EventSource | null = null;
    try {
      eventSource = new EventSource('/api/public/events');
      eventSource.onmessage = (evt) => {
        try {
          const parsed = JSON.parse(evt.data) as { type?: string };
          if (
            parsed.type === 'catalog' ||
            parsed.type === 'homepage' ||
            parsed.type === 'settings' ||
            parsed.type === 'announcements'
          ) {
            void refreshStorefront();
            void refreshAuthStatus();
            if (parsed.type === 'catalog' && userRef.current) {
              void refreshCustomerData();
            }
          } else if (parsed.type === 'membership') {
            setMembershipUpdateTick((prev) => prev + 1);
            void refreshUser();
          } else if (parsed.type === 'support') {
            setSupportUpdateTick((prev) => prev + 1);
          }
        } catch {
          // Ignore malformed event
        }
      };
    } catch {
      // Fallback gracefully if EventSource unavailable
    }

    return () => {
      unsubFirestore();
      eventSource?.close();
    };
  }, [refreshStorefront, refreshAuthStatus, refreshUser, refreshCustomerData]);

  useEffect(() => {
    if (restoredCartRef.current || books.length === 0) return;
    restoredCartRef.current = true;
    try {
      const raw = localStorage.getItem(CART_STORAGE_KEY);
      if (raw) {
        const ids = JSON.parse(raw) as string[];
        if (Array.isArray(ids)) {
          const matched = ids
            .map((id) => books.find((b) => b.id === id))
            .filter((b): b is Book => Boolean(b))
            .map((book) => ({ book, addedAt: new Date().toISOString() }));
          if (matched.length > 0) setCart(matched);
        }
      }
    } catch {
      // Ignore invalid cart storage
    }
  }, [books]);

  useEffect(() => {
    if (books.length === 0) return;
    setCart((prev) =>
      prev
        .map((item) => {
          const fresh = books.find((b) => b.id === item.book.id && b.published && b.available);
          return fresh ? { ...item, book: fresh } : null;
        })
        .filter((x): x is CartItem => Boolean(x))
    );
    setActiveDetailBook((prev) => {
      if (!prev) return prev;
      const fresh = books.find((b) => b.id === prev.id);
      if (!fresh) return prev;
      if (fresh.updatedAt === prev.updatedAt && fresh.coverUrl === prev.coverUrl) {
        return prev;
      }
      return fresh;
    });
  }, [books]);

  useEffect(() => {
    try {
      localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(cart.map((c) => c.book.id)));
    } catch {
      // Ignore
    }
  }, [cart]);

  const setAuthenticatedSession = useCallback(
    (token: string, nextUser: PublicUser) => {
      setAuthToken(token);
      setUser(nextUser);
      void refreshAuthStatus();
      void refreshCustomerData();
    },
    [refreshAuthStatus, refreshCustomerData]
  );

  const logout = useCallback(async () => {
    try {
      await apiRequest('/api/auth/logout', { method: 'POST' });
    } catch {
      // Continue client sign-out even if server logout fails
    }
    await signOutFirebase();
    setAuthToken(null);
    setUser(null);
    setLibrary([]);
    setOwnedBookIds([]);
    setOrders([]);
    setPayments([]);
    setWishlist([]);
    setWishlistIds([]);
    setFavorites([]);
    setFavoriteIds([]);
    setReadingProgress({});
    notify('You have been signed out.', 'info');
    navigate('home');
  }, [notify, navigate]);

  const addToCart = useCallback(
    (book: Book): boolean => {
      if (ownedBookIds.includes(book.id)) {
        notify(`"${book.title}" is already in your library.`, 'info');
        return false;
      }
      if (!book.available || !book.published) {
        notify(`"${book.title}" is currently unavailable.`, 'error');
        return false;
      }
      let added = false;
      setCart((prev) => {
        if (prev.some((i) => i.book.id === book.id)) {
          return prev;
        }
        added = true;
        return [...prev, { book, addedAt: new Date().toISOString() }];
      });
      if (added) {
        notify(`Added "${book.title}" to your reading bag.`, 'success');
      } else {
        notify(`"${book.title}" is already in your reading bag.`, 'info');
      }
      return added;
    },
    [ownedBookIds, notify]
  );

  const removeFromCart = useCallback((bookId: string) => {
    setCart((prev) => prev.filter((item) => item.book.id !== bookId));
  }, []);

  const clearCart = useCallback(() => {
    setCart([]);
  }, []);

  const startBuyNow = useCallback(
    (book: Book) => {
      if (ownedBookIds.includes(book.id)) {
        setActiveDetailBook(null);
        notify(`You already own "${book.title}". Opening My Library.`, 'info');
        navigate('account', { accountTab: 'library' });
        return;
      }
      setCart((prev) =>
        prev.some((i) => i.book.id === book.id)
          ? prev
          : [...prev, { book, addedAt: new Date().toISOString() }]
      );
      setActiveDetailBook(null);
      if (!user) {
        setPendingCheckoutBook(book);
        notify('Sign in with an approved membership to complete your purchase.', 'info');
        navigate('signin');
        return;
      }
      const isStaff = ['owner', 'admin', 'editor', 'support'].includes(user.role);
      if (!isStaff && user.membershipStatus !== 'approved') {
        notify(
          user.membershipStatus === 'pending'
            ? 'Your membership request is awaiting administrator approval before purchasing.'
            : 'Your membership must be approved before purchasing editions.',
          'error'
        );
        navigate('account', { accountTab: 'membership' });
        return;
      }
      navigate('checkout');
    },
    [ownedBookIds, user, notify, navigate]
  );

  const toggleWishlist = useCallback(
    async (bookId: string) => {
      if (!user) {
        notify('Please sign in to save books to your wishlist.', 'info');
        navigate('signin');
        return;
      }
      const isSaved = wishlistIds.includes(bookId);
      try {
        if (isSaved) {
          await apiRequest(`/api/customer/wishlist/${bookId}`, { method: 'DELETE' });
          notify('Removed from your wishlist.', 'info');
        } else {
          await apiRequest(`/api/customer/wishlist/${bookId}`, { method: 'POST' });
          notify('Saved to your wishlist.', 'success');
        }
        await refreshCustomerData();
      } catch (err) {
        notify(err instanceof Error ? err.message : 'Unable to update wishlist.', 'error');
      }
    },
    [user, wishlistIds, notify, navigate, refreshCustomerData]
  );

  const toggleFavorite = useCallback(
    async (bookId: string) => {
      if (!user) {
        notify('Please sign in to bookmark books to your Favorites.', 'info');
        navigate('signin');
        return;
      }
      const isFavorited = favoriteIds.includes(bookId);
      try {
        if (isFavorited) {
          await apiRequest(`/api/customer/favorites/${bookId}`, { method: 'DELETE' });
          notify('Removed from your Favorites.', 'info');
        } else {
          await apiRequest(`/api/customer/favorites/${bookId}`, { method: 'POST' });
          notify('Bookmarked to your Favorites list.', 'success');
        }
        await refreshCustomerData();
      } catch (err) {
        notify(err instanceof Error ? err.message : 'Unable to update Favorites.', 'error');
      }
    },
    [user, favoriteIds, notify, navigate, refreshCustomerData]
  );

  const updateReadingProgress = useCallback(
    async (bookId: string, currentPage: number, totalPages: number) => {
      const safeTotal = Math.max(1, Math.round(totalPages));
      const safePage = Math.min(safeTotal, Math.max(0, Math.round(currentPage)));
      const percent = Math.min(100, Math.max(0, Math.round((safePage / safeTotal) * 100)));
      const optimistic: ReadingProgressRecord = {
        userId: user?.id || 'guest',
        bookId,
        currentPage: safePage,
        totalPages: safeTotal,
        percent,
        updatedAt: new Date().toISOString(),
      };
      setReadingProgress((prev) => ({ ...prev, [bookId]: optimistic }));
      if (!user) return;
      try {
        const res = await apiRequest<{ progress: ReadingProgressRecord }>(
          `/api/customer/reading-progress/${bookId}`,
          {
            method: 'PUT',
            body: { currentPage: safePage, totalPages: safeTotal },
          }
        );
        setReadingProgress((prev) => ({ ...prev, [bookId]: res.progress }));
      } catch {
        // Keep local optimistic value without interrupting reading flow
      }
    },
    [user]
  );

  const openBookDetail = useCallback((book: Book, originRect?: DOMRect | null) => {
    setDetailOriginRect(originRect || null);
    setActiveDetailBook(book);
  }, []);

  const closeBookDetail = useCallback(() => {
    setActiveDetailBook(null);
    setDetailOriginRect(null);
  }, []);

  return (
    <AppContext.Provider
      value={{
        view,
        navigate,
        accountTab,
        setAccountTab,
        adminSection,
        setAdminSection,
        inviteToken,
        books,
        categories,
        homepage,
        announcements,
        settings,
        storeLoading,
        storeError,
        refreshStorefront,
        user,
        authLoading,
        authError,
        clearAuthError,
        membershipUpdateTick,
        supportUpdateTick,
        authStatus,
        setAuthenticatedSession,
        logout,
        refreshUser,
        refreshCustomerData,
        library,
        ownedBookIds,
        orders,
        payments,
        wishlist,
        wishlistIds,
        toggleWishlist,
        favorites,
        favoriteIds,
        toggleFavorite,
        readingProgress,
        updateReadingProgress,
        cart,
        cartOpen,
        setCartOpen,
        addToCart,
        removeFromCart,
        clearCart,
        pendingCheckoutBook,
        setPendingCheckoutBook,
        startBuyNow,
        searchOpen,
        setSearchOpen,
        activeDetailBook,
        detailOriginRect,
        openBookDetail,
        closeBookDetail,
        sampleReaderBook,
        setSampleReaderBook,
        toasts,
        notify,
        dismissToast,
      }}
    >
      {children}
    </AppContext.Provider>
  );
}

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used within AppProvider');
  return ctx;
}
