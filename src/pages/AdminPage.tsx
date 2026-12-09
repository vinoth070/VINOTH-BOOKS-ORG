import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  BarChart3,
  BookOpen,
  ChevronLeft,
  ChevronRight,
  CreditCard,
  ExternalLink,
  FileSpreadsheet,
  FolderTree,
  HardDrive,
  Image as ImageIcon,
  LayoutDashboard,
  LogOut,
  Megaphone,
  Menu,
  MessageSquare,
  Paintbrush,
  Plus,
  Receipt,
  RefreshCw,
  Settings,
  Shield,
  Sparkles,
  Tag,
  UserCheck,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { useApp } from '../app/providers/AppProvider';
import { apiRequest } from '../services/api/client';
import { ThemeToggle } from '../components/ui/ThemeToggle';
import { AdminOverviewSection } from './admin/AdminOverviewSection';
import { AdminBooksSection } from './admin/AdminBooksSection';
import { AdminCommerceSection } from './admin/AdminCommerceSection';
import { AdminContentSystemSection } from './admin/AdminContentSystemSection';
import { AdminSupportSection } from './admin/AdminSupportSection';
import { AdminIntroStudioSection } from './admin/AdminIntroStudioSection';
import type { AnalyticsOverview } from '../types';

class IntroStudioErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { failed: boolean; message: string }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { failed: false, message: '' };
  }

  static getDerivedStateFromError(error: Error) {
    return { failed: true, message: error.message || 'Unable to render Cinematic Intro Studio.' };
  }

  render() {
    if (this.state.failed) {
      return (
        <div className="border border-red-500/40 bg-red-500/10 p-6 text-sm text-red-800 dark:text-red-300">
          <p className="font-semibold">Cinematic Intro Studio encountered an error.</p>
          <p className="mt-1 text-xs opacity-90">{this.state.message}</p>
        </div>
      );
    }
    return this.props.children;
  }
}

interface NavGroup {
  group: string;
  items: Array<{
    id: string;
    label: string;
    icon: typeof LayoutDashboard;
    roles?: Array<'owner' | 'admin' | 'editor' | 'support'>;
    badge?: number;
  }>;
}

interface PersistenceHealth {
  backend?: string;
  durable: boolean;
  hydratedFromRemote?: boolean;
  startupFailed?: boolean;
  lastError?: string;
  lastSyncedAt?: string;
}

export function AdminPage() {
  const {
    user,
    authLoading,
    membershipUpdateTick,
    supportUpdateTick,
    adminSection,
    setAdminSection,
    navigate,
    logout,
    refreshStorefront,
  } = useApp();
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [pendingMembershipCount, setPendingMembershipCount] = useState(0);
  const [awaitingSupportCount, setAwaitingSupportCount] = useState(0);
  const [quickBookCreateSignal, setQuickBookCreateSignal] = useState(0);
  const [persistenceHealth, setPersistenceHealth] = useState<PersistenceHealth | null>(null);
  const [checkingHealth, setCheckingHealth] = useState(false);

  const isStaff = user && ['owner', 'admin', 'editor', 'support'].includes(user.role);

  const checkPersistenceHealth = useCallback(async () => {
    if (!isStaff) return;
    setCheckingHealth(true);
    try {
      const response = await fetch('/api/health', { cache: 'no-store' });
      const data = (await response.json().catch(() => null)) as {
        persistence?: PersistenceHealth;
      } | null;
      if (data?.persistence) {
        setPersistenceHealth(data.persistence);
      }
    } catch {
      // Non-blocking
    } finally {
      setCheckingHealth(false);
    }
  }, [isStaff]);

  const loadPendingBadge = useCallback(async () => {
    if (!isStaff) return;
    try {
      const data = await apiRequest<AnalyticsOverview>('/api/admin/analytics?range=monthly');
      setPendingMembershipCount(data.kpis.pendingMemberships || 0);
    } catch {
      // Non-blocking
    }
    if (user && ['owner', 'admin', 'support'].includes(user.role)) {
      try {
        const sup = await apiRequest<{ counts: { awaitingReply: number } }>('/api/admin/support');
        setAwaitingSupportCount(sup.counts?.awaitingReply || 0);
      } catch {
        // Non-blocking
      }
    }
  }, [isStaff, user]);

  useEffect(() => {
    void loadPendingBadge();
  }, [loadPendingBadge, adminSection, membershipUpdateTick, supportUpdateTick]);

  useEffect(() => {
    if (!isStaff) return;
    void checkPersistenceHealth();
    const timer = window.setInterval(() => {
      void checkPersistenceHealth();
    }, 60_000);
    return () => window.clearInterval(timer);
  }, [isStaff, checkPersistenceHealth, adminSection]);

  if (authLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[var(--bg)] p-6">
        <div className="max-w-sm border border-[var(--border-strong)] bg-[var(--surface)] p-8 text-center">
          <div className="mx-auto h-7 w-7 animate-spin rounded-full border-2 border-[var(--border-strong)] border-t-[var(--accent)]" />
          <p className="mt-4 text-sm text-[var(--muted)]">Restoring administrator session...</p>
        </div>
      </div>
    );
  }

  if (!user || !isStaff) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[var(--bg)] p-6">
        <div className="max-w-md border border-[var(--border-strong)] bg-[var(--surface)] p-8 text-center">
          <Shield size={28} className="mx-auto text-[var(--accent)]" />
          <h1 className="font-editorial mt-4 text-3xl font-semibold text-[var(--text-strong)]">
            Administrator Access Required
          </h1>
          <p className="mt-2 text-sm text-[var(--muted)]">
            Sign in with an Owner, Admin, Editor, or Support account to open the VINOTH BOOKS
            Publishing Control Centre.
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            <button
              type="button"
              onClick={() => navigate('admin-login')}
              className="min-h-[44px] bg-[var(--accent)] px-6 py-3 text-xs font-semibold tracking-wider text-[#FFFCF6] uppercase"
            >
              Admin Sign In
            </button>
            <button
              type="button"
              onClick={() => navigate('home')}
              className="min-h-[44px] border border-[var(--border-strong)] px-5 py-3 text-xs font-semibold tracking-wider text-[var(--text-strong)] uppercase"
            >
              Return to Store
            </button>
          </div>
        </div>
      </div>
    );
  }

  const navGroups: NavGroup[] = [
    {
      group: 'Dashboard',
      items: [
        { id: 'overview', label: 'Overview', icon: LayoutDashboard },
        { id: 'analytics', label: 'Analytics & Charts', icon: BarChart3 },
      ],
    },
    {
      group: 'Store',
      items: [
        { id: 'books', label: 'Books & PDFs', icon: BookOpen },
        { id: 'categories', label: 'Categories & Authors', icon: FolderTree },
      ],
    },
    {
      group: 'Customers',
      items: [
        {
          id: 'membership',
          label: 'Creator Requests',
          icon: UserCheck,
          roles: ['owner', 'admin', 'support'],
          badge: pendingMembershipCount,
        },
        {
          id: 'support',
          label: 'Reader Support',
          icon: MessageSquare,
          roles: ['owner', 'admin', 'support'],
          badge: awaitingSupportCount,
        },
        {
          id: 'customers',
          label: 'All Members',
          icon: Users,
          roles: ['owner', 'admin', 'support'],
        },
        {
          id: 'add-member',
          label: 'Add New Member',
          icon: UserPlus,
          roles: ['owner', 'admin'],
        },
      ],
    },
    {
      group: 'Sales',
      items: [
        { id: 'orders', label: 'Orders', icon: Receipt, roles: ['owner', 'admin', 'support'] },
        {
          id: 'payments',
          label: 'Payments & Webhooks',
          icon: CreditCard,
          roles: ['owner', 'admin', 'support'],
        },
        { id: 'coupons', label: 'Coupons', icon: Tag, roles: ['owner', 'admin', 'editor'] },
        { id: 'reports', label: 'INR Reports', icon: FileSpreadsheet, roles: ['owner', 'admin'] },
      ],
    },
    {
      group: 'Content & Design',
      items: [
        {
          id: 'design',
          label: 'Website Design Studio',
          icon: Paintbrush,
          roles: ['owner', 'admin', 'editor'],
        },
        {
          id: 'intro-studio',
          label: 'Cinematic Intro Studio',
          icon: Sparkles,
          roles: ['owner', 'admin', 'editor'],
        },
        {
          id: 'announcements',
          label: 'Announcements',
          icon: Megaphone,
          roles: ['owner', 'admin', 'editor', 'support'],
        },
        {
          id: 'media',
          label: 'Media Library',
          icon: ImageIcon,
          roles: ['owner', 'admin', 'editor'],
        },
      ],
    },
    {
      group: 'System',
      items: [
        {
          id: 'razorpay',
          label: 'Razorpay Settings',
          icon: CreditCard,
          roles: ['owner', 'admin'],
        },
        {
          id: 'settings',
          label: 'Membership & Site',
          icon: Settings,
          roles: ['owner', 'admin'],
        },
        {
          id: 'storage',
          label: 'Storage Usage',
          icon: HardDrive,
          roles: ['owner', 'admin', 'editor'],
        },
        { id: 'staff', label: 'Staff & Roles', icon: Shield, roles: ['owner', 'admin'] },
        { id: 'audit', label: 'Audit Logs', icon: Activity, roles: ['owner', 'admin'] },
      ],
    },
  ];

  const canSee = (roles?: Array<'owner' | 'admin' | 'editor' | 'support'>) =>
    !roles || roles.includes(user.role as 'owner' | 'admin' | 'editor' | 'support');

  const selectSection = (id: string) => {
    setAdminSection(id);
    setMobileMenuOpen(false);
  };

  const renderSidebarNav = (compact: boolean) => (
    <nav className="flex-1 space-y-5 overflow-y-auto px-3 py-4">
      {navGroups.map((grp) => {
        const visibleItems = grp.items.filter((it) => canSee(it.roles));
        if (visibleItems.length === 0) return null;
        return (
          <div key={grp.group}>
            {!compact && (
              <p className="mb-1.5 px-2.5 text-[10px] font-semibold tracking-[0.18em] text-[var(--muted)] uppercase">
                {grp.group}
              </p>
            )}
            <div className="space-y-0.5">
              {visibleItems.map((item) => {
                const Icon = item.icon;
                const active = adminSection === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => selectSection(item.id)}
                    title={compact ? item.label : undefined}
                    className={`flex w-full items-center justify-between gap-2.5 px-2.5 py-2 text-left text-xs font-medium transition-colors ${
                      active
                        ? 'bg-[var(--accent)] text-[#FFFCF6]'
                        : 'text-[var(--text)] hover:bg-[var(--surface-elevated)] hover:text-[var(--text-strong)]'
                    }`}
                  >
                    <span className="flex min-w-0 items-center gap-2.5">
                      <Icon size={15} className="shrink-0" />
                      {!compact && <span className="truncate">{item.label}</span>}
                    </span>
                    {!compact && item.badge && item.badge > 0 ? (
                      <span
                        className={`font-mono-tabular px-1.5 py-0.5 text-[10px] font-bold ${
                          active
                            ? 'bg-white/20 text-white'
                            : 'bg-[var(--accent)] text-[#FFFCF6]'
                        }`}
                      >
                        {item.badge}
                      </span>
                    ) : null}
                  </button>
                );
              })}
            </div>
          </div>
        );
      })}
    </nav>
  );

  return (
    <div className="flex min-h-screen bg-[var(--bg)] text-[var(--text)]">
      {/* Desktop Collapsible Sidebar */}
      <aside
        className={`sticky top-0 hidden h-screen shrink-0 flex-col border-r border-[var(--border)] bg-[var(--surface)] transition-all duration-200 lg:flex ${
          sidebarCollapsed ? 'w-16' : 'w-64'
        }`}
      >
        <div className="flex h-16 items-center justify-between border-b border-[var(--border)] px-3.5">
          {!sidebarCollapsed && (
            <button
              type="button"
              onClick={() => navigate('home')}
              className="font-editorial truncate text-base font-bold tracking-[0.14em] text-[var(--text-strong)] uppercase"
            >
              VINOTH BOOKS
            </button>
          )}
          <button
            type="button"
            onClick={() => setSidebarCollapsed((c) => !c)}
            aria-label={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            className="flex h-8 w-8 items-center justify-center border border-[var(--border)] text-[var(--muted)] hover:text-[var(--text-strong)]"
          >
            {sidebarCollapsed ? <ChevronRight size={15} /> : <ChevronLeft size={15} />}
          </button>
        </div>

        {renderSidebarNav(sidebarCollapsed)}

        <div className="border-t border-[var(--border)] p-3">
          {!sidebarCollapsed && (
            <div className="mb-2 px-1">
              <p className="truncate text-xs font-semibold text-[var(--text-strong)]">{user.name}</p>
              <p className="font-mono-tabular truncate text-[10px] text-[var(--muted)] uppercase">
                {user.role} · INR Studio
              </p>
            </div>
          )}
          <button
            type="button"
            onClick={() => void logout()}
            className="flex w-full items-center justify-center gap-2 border border-[var(--border-strong)] py-2 text-xs font-semibold tracking-wider text-[var(--text-strong)] uppercase hover:border-[var(--accent)] hover:text-[var(--accent)]"
          >
            <LogOut size={13} />
            {!sidebarCollapsed && 'Sign Out'}
          </button>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-[100] flex lg:hidden">
          <div onClick={() => setMobileMenuOpen(false)} className="flex-1 bg-black/50" />
          <aside className="flex w-72 max-w-[85vw] flex-col border-l border-[var(--border)] bg-[var(--surface)]">
            <div className="flex h-16 items-center justify-between border-b border-[var(--border)] px-4">
              <span className="font-editorial text-base font-bold tracking-[0.14em] uppercase">
                VINOTH ADMIN
              </span>
              <button type="button" onClick={() => setMobileMenuOpen(false)}>
                <X size={18} />
              </button>
            </div>
            {renderSidebarNav(false)}
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top Studio Bar with Quick Actions & ThemeToggle */}
        <header className="sticky top-0 z-30 flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border)] bg-[var(--bg)]/92 px-4 py-3 backdrop-blur-md sm:px-8">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="flex h-9 w-9 items-center justify-center border border-[var(--border)] bg-[var(--surface)] lg:hidden"
            >
              <Menu size={17} />
            </button>
            <div>
              <p className="font-mono-tabular text-[10px] font-semibold tracking-[0.18em] text-[var(--accent)] uppercase">
                Publishing Control Centre · INR (₹)
              </p>
              <h1 className="font-editorial text-xl font-semibold text-[var(--text-strong)]">
                {navGroups
                  .flatMap((g) => g.items)
                  .find((i) => i.id === adminSection)?.label || 'Overview'}
              </h1>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {['owner', 'admin', 'editor'].includes(user.role) && (
              <button
                type="button"
                onClick={() => {
                  setAdminSection('books');
                  setQuickBookCreateSignal((s) => s + 1);
                }}
                className="inline-flex items-center gap-1.5 bg-[var(--accent)] px-3.5 py-2 text-xs font-semibold tracking-wider text-[#FFFCF6] uppercase hover:bg-[var(--accent-hover)]"
              >
                <Plus size={14} />
                Add Book
              </button>
            )}
            {pendingMembershipCount > 0 && ['owner', 'admin'].includes(user.role) && (
              <button
                type="button"
                onClick={() => setAdminSection('membership')}
                className="inline-flex items-center gap-1.5 border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs font-semibold text-amber-800 dark:text-amber-300"
              >
                <UserCheck size={14} />
                {pendingMembershipCount} Pending
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                void refreshStorefront();
                navigate('home');
              }}
              className="inline-flex items-center gap-1.5 border border-[var(--border-strong)] bg-[var(--surface)] px-3 py-2 text-xs font-semibold text-[var(--text-strong)] hover:border-[var(--accent)]"
            >
              <ExternalLink size={13} />
              <span className="hidden sm:inline">Live Store</span>
            </button>
            <ThemeToggle compact />
          </div>
        </header>

        {/* Active Section Body */}
        <main className="mx-auto w-full max-w-7xl flex-1 p-4 sm:p-8">
          {persistenceHealth &&
            (!persistenceHealth.durable ||
              Boolean(persistenceHealth.startupFailed) ||
              Boolean(persistenceHealth.lastError)) && (
              <div
                role="alert"
                className="mb-5 flex flex-wrap items-start justify-between gap-3 border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-xs text-amber-900 dark:border-amber-400/35 dark:bg-amber-500/15 dark:text-amber-200"
              >
                <div className="flex min-w-0 items-start gap-2.5">
                  <AlertTriangle size={16} className="mt-0.5 shrink-0 text-amber-600 dark:text-amber-400" />
                  <div className="min-w-0 space-y-0.5">
                    <p className="font-semibold tracking-wide uppercase">
                      {persistenceHealth.startupFailed
                        ? 'Database Hydration Unavailable'
                        : !persistenceHealth.durable
                          ? 'Non-Durable Storage Mode'
                          : 'Database Sync Warning'}
                      {persistenceHealth.backend ? ` · ${persistenceHealth.backend}` : ''}
                    </p>
                    <p className="break-words opacity-90">
                      {persistenceHealth.lastError
                        ? persistenceHealth.lastError
                        : 'Remote durable database storage is not active. Changes may not survive server restarts.'}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => void checkPersistenceHealth()}
                  disabled={checkingHealth}
                  className="inline-flex shrink-0 items-center gap-1.5 border border-amber-600/40 bg-amber-500/10 px-2.5 py-1.5 text-[11px] font-semibold tracking-wider uppercase hover:bg-amber-500/20 disabled:opacity-60 dark:border-amber-400/40"
                >
                  <RefreshCw size={12} className={checkingHealth ? 'animate-spin' : ''} />
                  {checkingHealth ? 'Checking' : 'Recheck'}
                </button>
              </div>
            )}

          {(adminSection === 'overview' || adminSection === 'analytics') && (
            <AdminOverviewSection
              mode={adminSection}
              onNavigateSection={(sec) => setAdminSection(sec)}
            />
          )}

          {(adminSection === 'books' || adminSection === 'categories') && (
            <AdminBooksSection
              mode={adminSection}
              createTrigger={quickBookCreateSignal}
            />
          )}

          {adminSection === 'support' && (
            <AdminSupportSection onSupportChanged={loadPendingBadge} />
          )}

          {(adminSection === 'customers' ||
            adminSection === 'membership' ||
            adminSection === 'add-member' ||
            adminSection === 'orders' ||
            adminSection === 'payments' ||
            adminSection === 'coupons') && (
            <AdminCommerceSection
              section={adminSection}
              onMembershipChanged={loadPendingBadge}
            />
          )}

          {adminSection === 'intro-studio' && (
            <IntroStudioErrorBoundary>
              <AdminIntroStudioSection />
            </IntroStudioErrorBoundary>
          )}

          {(adminSection === 'design' ||
            adminSection === 'announcements' ||
            adminSection === 'media' ||
            adminSection === 'razorpay' ||
            adminSection === 'settings' ||
            adminSection === 'storage' ||
            adminSection === 'staff' ||
            adminSection === 'audit' ||
            adminSection === 'reports') && (
            <AdminContentSystemSection section={adminSection} />
          )}
        </main>
      </div>
    </div>
  );
}
