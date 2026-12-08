import { useState } from 'react';
import {
  Menu,
  Search,
  Shield,
  ShoppingBag,
  User,
  X,
} from 'lucide-react';
import { useApp, type AppView } from '../../app/providers/AppProvider';
import { ThemeToggle } from '../ui/ThemeToggle';

export function Navbar() {
  const {
    view,
    navigate,
    user,
    cart,
    setCartOpen,
    setSearchOpen,
    homepage,
  } = useApp();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [bannerDismissed, setBannerDismissed] = useState(false);

  const isStaff = user && ['owner', 'admin', 'editor', 'support'].includes(user.role);

  const navItems: Array<{ id: AppView; label: string; accountTab?: string }> = [
    { id: 'home', label: 'Home' },
    { id: 'explore', label: 'Explore' },
    { id: 'account', label: 'My Library', accountTab: 'library' },
    { id: 'about', label: 'About' },
  ];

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
        <div className="flex h-9 items-center justify-between border-b border-[var(--border)] bg-[var(--text-strong)] px-4 text-[11px] text-[var(--surface)] sm:px-8">
          <span className="hidden sm:inline" />
          <p className="truncate font-medium tracking-wide">
            {homepage.promoBannerText}
          </p>
          <button
            type="button"
            onClick={() => setBannerDismissed(true)}
            aria-label="Dismiss announcement"
            className="ml-3 opacity-75 transition-opacity hover:opacity-100"
          >
            <X size={13} />
          </button>
        </div>
      )}

      {/* Three-Zone Editorial Top Bar */}
      <header className="border-b border-[var(--border)] bg-[var(--bg)]/88 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-6 px-4 sm:px-8">
          {/* Zone 1: Single-line Brand Wordmark */}
          <button
            type="button"
            onClick={() => handleNav('home')}
            data-cursor="button"
            className="font-editorial text-xl font-bold tracking-[0.14em] text-[var(--text-strong)] uppercase whitespace-nowrap shrink-0 transition-colors hover:text-[var(--accent)]"
          >
            VINOTH BOOKS
          </button>

          {/* Zone 2: Clean Single-line Text Navigation Links */}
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
              className="flex h-10 w-10 items-center justify-center rounded-full border border-[var(--border)] bg-[var(--surface)] text-[var(--text)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--accent)]"
            >
              <Search size={15} />
            </button>

            <ThemeToggle compact />

            <button
              type="button"
              onClick={() => setCartOpen(true)}
              aria-label={`Reading bag (${cart.length} items)`}
              data-cursor="button"
              className="relative flex h-10 w-10 items-center justify-center rounded-full border border-[var(--border)] bg-[var(--surface)] text-[var(--text)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--accent)]"
            >
              <ShoppingBag size={15} />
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
                className="hidden h-10 items-center gap-2 border border-[var(--border-strong)] bg-[var(--surface)] px-4 text-xs font-semibold tracking-wide text-[var(--text-strong)] whitespace-nowrap shrink-0 transition-colors hover:border-[var(--accent)] sm:inline-flex"
              >
                <User size={14} />
                <span className="max-w-[110px] truncate">{user.name.split(' ')[0]}</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => navigate('signin')}
                data-cursor="button"
                className="hidden h-10 items-center bg-[var(--text-strong)] px-4 text-xs font-semibold tracking-[0.12em] text-[var(--surface)] uppercase whitespace-nowrap shrink-0 transition-colors hover:bg-[var(--accent)] sm:inline-flex"
              >
                Sign In
              </button>
            )}

            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Open menu"
              className="flex h-10 w-10 items-center justify-center border border-[var(--border)] bg-[var(--surface)] text-[var(--text)] md:hidden"
            >
              <Menu size={18} />
            </button>
          </div>
        </div>
      </header>

      {/* Mobile Navigation Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-[100] flex md:hidden">
          <div
            onClick={() => setMobileOpen(false)}
            className="flex-1 bg-black/45 backdrop-blur-xs"
          />
          <aside className="flex w-72 max-w-[85vw] flex-col justify-between border-l border-[var(--border)] bg-[var(--surface)] p-6">
            <div>
              <div className="flex items-center justify-between border-b border-[var(--border)] pb-4">
                <span className="font-editorial text-lg font-bold tracking-[0.14em] uppercase">
                  VINOTH BOOKS
                </span>
                <button
                  type="button"
                  onClick={() => setMobileOpen(false)}
                  aria-label="Close navigation menu"
                  className="p-1.5 text-[var(--muted)] hover:text-[var(--text)]"
                >
                  <X size={18} />
                </button>
              </div>
              <nav className="mt-6 flex flex-col gap-2">
                {navItems.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleNav(item.id, item.accountTab)}
                    className={`py-2.5 text-left text-base font-medium ${
                      view === item.id ? 'text-[var(--accent)]' : 'text-[var(--text)]'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
                {isStaff && (
                  <button
                    type="button"
                    onClick={() => {
                      setMobileOpen(false);
                      navigate('admin');
                    }}
                    className="py-2.5 text-left text-base font-medium text-[var(--accent)]"
                  >
                    Admin Studio
                  </button>
                )}
              </nav>
            </div>

            <div className="space-y-3 border-t border-[var(--border)] pt-4">
              {user ? (
                <button
                  type="button"
                  onClick={() => {
                    setMobileOpen(false);
                    navigate('account', { accountTab: 'overview' });
                  }}
                  className="w-full border border-[var(--border-strong)] py-2.5 text-xs font-semibold tracking-wider uppercase"
                >
                  Account · {user.name}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setMobileOpen(false);
                    navigate('signin');
                  }}
                  className="w-full bg-[var(--accent)] py-3 text-xs font-semibold tracking-wider text-[#FFFCF6] uppercase"
                >
                  Sign In / Create Account
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setMobileOpen(false);
                  navigate('admin-login');
                }}
                className="w-full text-center text-xs text-[var(--muted)] underline underline-offset-4"
              >
                Administrator Portal
              </button>
            </div>
          </aside>
        </div>
      )}
    </div>
  );
}
