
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
  | 'legal-refund';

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
const GOOGLE_REDIRECT_MODE_KEY = 'vinoth-books-google-redirect-mode';

function detectInitialInvite(): { view: AppView; token: string | null } {
  try {
    const params = new URLSearchParams(window.location.search);
    const token = params.get('token');

    if (window.location.pathname.startsWith('/invite') && token) {
      return { view: 'invite', token };
    }

    const savedMode = sessionStorage.getItem(GOOGLE_REDIRECT_MODE_KEY);

    if (
      savedMode === 'signin' ||
      savedMode === 'signup' ||
      savedMode === 'admin-login'
    ) {
      sessionStorage.removeItem(GOOGLE_REDIRECT_MODE_KEY);
      return { view: savedMode, token: null };
    }
  } catch {
    // Ignore storage errors
  }

  return { view: 'home', token: null };
}

export function AppProvider({ children }: { children: React.ReactNode }) {
  const initialInvite = detectInitialInvite();
  const [view, setView] = useState<AppView>(initialInvite.view);
  const [inviteToken, setInviteToken] = useState<string | null>(initialInvite.token);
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
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    []
  );

  const refreshStorefront = useCallback(async () => {
    try {
      setStoreError(null);
      const data = await apiRequest<{
        books: Book[];
        categories: Category[];
        homepage: HomepageContent;
        announcements: Announcement[];
        settings: SiteSettings;
      }>('/api/public/bootstrap');
      setBooks(data.books);
      setCategories(data.categories);
      setHomepage(data.homepage);
      setAnnouncements(data.announcements);
      setSettings(data.settings);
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
        library: LibraryBookRecord[];
        ownedBookIds: string[];
        orders: Order[];
        payments: PaymentRecord[];
        wishlist: Book[];
        wishlistIds: string[];
        favorites?: Book[];
        favoriteIds?: string[];
        readingProgress?: ReadingProgressRecord[];
      }>('/api/customer/dashboard');
      setLibrary(data.library);
      setOwnedBookIds(data.ownedBookIds);
      setOrders(data.orders);
      setPayments(data.payments);
      setWishlist(data.wishlist);
      setWishlistIds(data.wishlistIds);
      setFavorites(data.favorites || []);
      setFavoriteIds(data.favoriteIds || []);
      const progressMap: Record<string, ReadingProgressRecord> = {};
      for (const rec of data.readingProgress || []) {
        progressMap[rec.bookId] = rec;
      }
      setReadingProgress(progressMap);
    } catch {
      // Unauthenticated or suspended
    }
  }, []);

  const refreshUser = useCallback(async () => {
    try {
      const data = await apiRequest<{ user: PublicUser }>('/api/auth/me');
      setUser(data.user);
    } catch {
      setUser(null);
    }
  }, []);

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
  }, [refreshStorefront, refreshAuthStatus]);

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
