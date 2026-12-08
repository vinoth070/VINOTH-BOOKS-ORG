import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  BookOpen,
  Compass,
  Home,
  Info,
  LogOut,
  Menu,
  Search,
  Shield,
  ShoppingBag,
  User,
  UserPlus,
  X,
} from 'lucide-react';
import { useApp, type AppView } from '../../app/providers/AppProvider';
import { ThemeToggle } from '../ui/ThemeToggle';
import { PWAInstallButton } from '../pwa/PWAInstallButton';

export function Navbar() {
  const {
    view,
    navigate,
    user,
    logout,
    cart,
    setCartOpen,
    setSearchOpen,
    homepage,
  } = useApp();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [bannerDismissed, setBannerDismissed] = useState(false);

  const isStaff = user && ['owner', 'admin', 'editor', 'support'].includes(user.role);

  const navItems: Array<{
    id: AppView;
    label: string;
    accountTab?: string;
    icon: typeof Home;
  }> = [
    { id: 'home', label: 'Home', icon: Home },
    { id: 'explore', label: 'Explore', icon: Compass },
    { id: 'account', label: 'My Library', accountTab: 'library', icon: BookOpen },
    { id: 'about', label: 'About', icon: Info },
  ];

  // Close drawer on Escape key and lock background scroll while open
  useEffect(() => {
    if (!mobileOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMobileOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);

    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [mobileOpen]);

  const handleNav = (id: AppView, accountTab?: string) => {
    setMobileOpen(false);
    if (id === 'account' && !user) {
      navigate('signin');
      return;
    }
    navigate(id, accountTab ? { accountTab } : undefined);
  };

  return (
    <div className="sticky top-0 z-50 w-full">
      {/* Slim Dismissible Promotional Banner (Admin-controlled) */}
      {homepage?.promoBannerEnabled && homepage.promoBannerText && !bannerDismissed && (
        <div className="flex min-h-9 items-center justify-between border-b border-[var(--border)] bg-[var(--text-strong)] px-4 py-1.5 text-[11px] text-[var(--surface)] sm:px-8">
          <span className="hidden sm:inline" />
          <p className="truncate font-medium tracking-wide">
            {homepage.promoBannerText}
          </p>
          <button
            type="button"
            onClick={() => setBannerDismissed(true)}
            aria-label="Dismiss announcement"
            className="ml-3 flex h-7 w-7 shrink-0 items-center justify-center opacity-75 transition-opacity hover:opacity-100"
          >
            <X size={13} />
          </button>
        </div>
      )}

      {/* Editorial Top Bar */}
      <header className="border-b border-[var(--border)] bg-[var(--bg)]/88 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-3 px-3 sm:px-8 md:gap-6">
          {/* Mobile Top-Left Three-Line Hamburger Button (< md only) */}
          <div className="flex items-center md:hidden">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Open navigation menu"
              aria-expanded={mobileOpen}
              aria-controls="mobile-navigation-drawer"
              className="flex h-11 w-11 items-center justify-center rounded-sm border border-[var(--border)] bg-[var(--surface)] text-[var(--text-strong)] transition-all duration-200 hover:border-[var(--border-strong)] hover:text-[var(--accent)] active:scale-95"
            >
              <Menu size={20} strokeWidth={1.9} />
            </button>
          </div>

          {/* Zone 1: Single-line Brand Wordmark (centered on mobile, left on desktop) */}
          <button
            type="button"
            onClick={() => handleNav('home')}
            data-cursor="button"
            className="font-editorial text-lg font-bold tracking-[0.14em] text-[var(--text-strong)] uppercase whitespace-nowrap shrink-0 transition-colors hover:text-[var(--accent)] sm:text-xl"
          >
            VINOTH BOOKS
          </button>

          {/* Zone 2: Clean Single-line Text Navigation Links (Desktop md+ preserved) */}
          <nav aria-label="Primary navigation" className="hidden items-center gap-7 md:flex">
            {navItems.map((item) => {
              const active = view === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleNav(item.id, item.accountTab)}
                  data-cursor="button"
                  className={`relative py-1 text-sm font-medium whitespace-nowrap shrink-0 transition-colors ${
                    active
                      ? 'text-[var(--text-strong)]'
                      : 'text-[var(--muted)] hover:text-[var(--text-strong)]'
                  }`}
                >
                  {item.label}
                  {active && (
                    <span className="absolute right-0 -bottom-0.5 left-0 h-[1.5px] bg-[var(--accent)]" />
                  )}
                </button>
              );
            })}
            {isStaff && (
              <button
                type="button"
                onClick={() => navigate('admin')}
                data-cursor="button"
                className="inline-flex items-center gap-1.5 py-1 text-sm font-medium text-[var(--accent)] whitespace-nowrap shrink-0 hover:underline underline-offset-4"
              >
                <Shield size={13} />
                Admin
              </button>
            )}
          </nav>

          {/* Zone 3: Compact Utility Cluster & Primary Account Action */}
          <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => setSearchOpen(true)}
              aria-label="Search books"
              data-cursor="button"
              className="hidden h-10 w-10 items-center justify-center rounded-full border border-[var(--border)] bg-[var(--surface)] text-[var(--text)] transition-all duration-200 hover:border-[var(--border-strong)] hover:text-[var(--accent)] active:scale-95 md:flex"
            >
              <Search size={15} />
            </button>

            <PWAInstallButton variant="desktop" />

            <div className="hidden md:block">
              <ThemeToggle compact />
            </div>

            <button
              type="button"
              onClick={() => setCartOpen(true)}
              aria-label={`Reading bag (${cart.length} items)`}
              data-cursor="button"
              className="relative flex h-11 w-11 items-center justify-center rounded-full border border-[var(--border)] bg-[var(--surface)] text-[var(--text)] transition-all duration-200 hover:border-[var(--border-strong)] hover:text-[var(--accent)] active:scale-95 md:h-10 md:w-10"
            >
              <ShoppingBag size={16} />
              {cart.length > 0 && (
                <span className="font-mono-tabular absolute -top-1 -right-1 flex h-4.5 min-w-4.5 items-center justify-center rounded-full bg-[var(--accent)] px-1 text-[10px] font-semibold text-[#FFFCF6]">
                  {cart.length}
                </span>
              )}
            </button>

            {user ? (
              <button
                type="button"
                onClick={() => navigate('account', { accountTab: 'overview' })}
                data-cursor="button"
                className="hidden h-10 items-center gap-2 border border-[var(--border-strong)] bg-[var(--surface)] px-4 text-xs font-semibold tracking-wide text-[var(--text-strong)] whitespace-nowrap shrink-0 transition-all duration-200 hover:border-[var(--accent)] active:scale-[0.98] md:inline-flex"
              >
                <User size={14} />
                <span className="max-w-[110px] truncate">{user.name.split(' ')[0]}</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => navigate('signin')}
                data-cursor="button"
                className="hidden h-10 items-center bg-[var(--text-strong)] px-4 text-xs font-semibold tracking-[0.12em] text-[var(--surface)] uppercase whitespace-nowrap shrink-0 transition-all duration-200 hover:bg-[var(--accent)] active:scale-[0.98] md:inline-flex"
              >
                Sign In
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Smooth Animated Left Slide-Over Mobile Navigation Drawer (< md only) */}
      <AnimatePresence>
        {mobileOpen && (
          <div
            id="mobile-navigation-drawer"
            role="dialog"
            aria-modal="true"
            aria-label="Mobile navigation"
            className="fixed inset-0 z-[100] flex md:hidden"
          >
            {/* Backdrop */}
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.22, ease: 'easeOut' }}
              onClick={() => setMobileOpen(false)}
              className="fixed inset-0 bg-black/50 backdrop-blur-xs"
            />

            {/* Left Slide-In Panel */}
            <motion.aside
              initial={{ x: '-100%' }}
              animate={{ x: 0 }}
              exit={{ x: '-100%' }}
              transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
              className="relative z-10 flex h-full w-[300px] max-w-[85vw] flex-col justify-between overflow-y-auto border-r border-[var(--border-strong)] bg-[var(--surface)] p-5 shadow-2xl"
            >
              <div>
                {/* Drawer Header */}
                <div className="flex items-center justify-between border-b border-[var(--border)] pb-4">
                  <button
                    type="button"
                    onClick={() => handleNav('home')}
                    className="font-editorial text-lg font-bold tracking-[0.14em] text-[var(--text-strong)] uppercase"
                  >
                    VINOTH BOOKS
                  </button>
                  <button
                    type="button"
                    onClick={() => setMobileOpen(false)}
                    aria-label="Close navigation menu"
                    className="flex h-10 w-10 items-center justify-center rounded-sm border border-[var(--border)] text-[var(--muted)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--text-strong)]"
                  >
                    <X size={18} />
                  </button>
                </div>

                {/* Quick Utility Bar inside Mobile Drawer (Search + Theme Toggle) */}
                <div className="mt-4 flex items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => {
                      setMobileOpen(false);
                      setSearchOpen(true);
                    }}
                    className="flex min-h-[44px] flex-1 items-center gap-2.5 border border-[var(--border)] bg-[var(--bg)] px-3.5 text-xs font-medium text-[var(--muted)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--text-strong)]"
                  >
                    <Search size={15} />
                    <span>Search catalog...</span>
                  </button>
                  <ThemeToggle compact />
                </div>

                {/* Primary Navigation Links */}
                <nav aria-label="Mobile menu links" className="mt-5 flex flex-col gap-1">
                  {navItems.map((item) => {
                    const Icon = item.icon;
                    const active = view === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => handleNav(item.id, item.accountTab)}
                        className={`flex min-h-[48px] items-center gap-3 rounded-sm px-3 text-left text-[15px] font-medium transition-colors ${
                          active
                            ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                            : 'text-[var(--text)] hover:bg-[var(--surface-2)] hover:text-[var(--text-strong)]'
                        }`}
                      >
                        <Icon size={17} />
                        <span>{item.label}</span>
                      </button>
                    );
                  })}

                  {isStaff && (
                    <button
                      type="button"
                      onClick={() => {
                        setMobileOpen(false);
                        navigate('admin');
                      }}
                      className={`mt-1 flex min-h-[48px] items-center gap-3 rounded-sm px-3 text-left text-[15px] font-semibold transition-colors ${
                        view === 'admin'
                          ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                          : 'text-[var(--accent)] hover:bg-[var(--accent-soft)]'
                      }`}
                    >
                      <Shield size={17} />
                      <span>Admin Studio</span>
                    </button>
                  )}
                </nav>
              </div>

              {/* Drawer Footer: Install App, Account & Authentication Actions */}
              <div className="mt-6 space-y-3 border-t border-[var(--border)] pt-5">
                <PWAInstallButton variant="mobile" onAction={() => setMobileOpen(false)} />
                {user ? (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        setMobileOpen(false);
                        navigate('account', { accountTab: 'overview' });
                      }}
                      className="flex min-h-[48px] w-full items-center justify-between border border-[var(--border-strong)] bg-[var(--bg)] px-4 text-left transition-colors hover:border-[var(--accent)]"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-xs font-semibold text-[var(--text-strong)]">
                          {user.name}
                        </p>
                        <p className="truncate text-[11px] text-[var(--muted)]">{user.email}</p>
                      </div>
                      <User size={16} className="ml-2 shrink-0 text-[var(--muted)]" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setMobileOpen(false);
                        void logout();
                      }}
                      className="flex min-h-[44px] w-full items-center justify-center gap-2 border border-[var(--border)] text-xs font-semibold tracking-wider text-[var(--muted)] uppercase transition-colors hover:border-[var(--accent)] hover:text-[var(--accent)]"
                    >
                      <LogOut size={14} />
                      Sign Out
                    </button>
                  </>
                ) : (
                  <div className="space-y-2.5">
                    <button
                      type="button"
                      onClick={() => {
                        setMobileOpen(false);
                        navigate('signin');
                      }}
                      className="flex min-h-[46px] w-full items-center justify-center bg-[var(--accent)] px-4 text-xs font-semibold tracking-[0.14em] text-[#FFFCF6] uppercase transition-colors hover:bg-[var(--accent-hover)]"
                    >
                      Sign In
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setMobileOpen(false);
                        navigate('signup');
                      }}
                      className="flex min-h-[46px] w-full items-center justify-center gap-2 border border-[var(--border-strong)] bg-[var(--bg)] px-4 text-xs font-semibold tracking-[0.12em] text-[var(--text-strong)] uppercase transition-colors hover:border-[var(--accent)] hover:text-[var(--accent)]"
                    >
                      <UserPlus size={14} />
                      Sign Up · Request Membership
                    </button>
                  </div>
                )}

                <button
                  type="button"
                  onClick={() => {
                    setMobileOpen(false);
                    navigate('admin-login');
                  }}
                  className="flex min-h-[40px] w-full items-center justify-center gap-1.5 text-xs text-[var(--muted)] underline underline-offset-4 transition-colors hover:text-[var(--text-strong)]"
                >
                  <Shield size={12} />
                  Administrator Portal
                </button>
              </div>
            </motion.aside>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
