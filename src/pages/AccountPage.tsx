import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  Bookmark,
  BookOpen,
  CheckCircle2,
  Clock,
  Download,
  Feather,
  Heart,
  LifeBuoy,
  Lock,
  LogOut,
  Plus,
  Printer,
  Receipt,
  Shield,
  ShoppingBag,
  Sparkles,
  Trash2,
  User,
  X,
  XCircle,
} from 'lucide-react';
import { useApp } from '../app/providers/AppProvider';
import { apiRequest } from '../services/api/client';
import { BookCoverArtwork as BookCoverArt } from '../components/book/BookArtwork';
import { ReaderSupportPanel } from '../components/account/ReaderSupportPanel';
import { ThemeToggle } from '../components/ui/ThemeToggle';
import { formatINR } from '../utils/currency';
import type { Book, Order } from '../types';

export function AccountPage() {
  const {
    user,
    accountTab,
    setAccountTab,
    library,
    orders,
    payments,
    wishlist,
    toggleWishlist,
    favorites,
    toggleFavorite,
    readingProgress,
    openBookDetail,
    setSampleReaderBook,
    addToCart,
    logout,
    navigate,
    refreshCustomerData,
    refreshStorefront,
    refreshUser,
    categories,
    notify,
  } = useApp();

  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [invoiceOrder, setInvoiceOrder] = useState<Order | null>(null);

  // Change password state
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [pwBusy, setPwBusy] = useState(false);

  // Self-service account deletion state
  const [deleteConfirmEmail, setDeleteConfirmEmail] = useState('');
  const [deletePassword, setDeletePassword] = useState('');
  const [deleteReason, setDeleteReason] = useState('');
  const [deleteStepConfirm, setDeleteStepConfirm] = useState(false);
  const [deleteBusy, setDeleteBusy] = useState(false);

  // Book Creator Membership application state
  const [creatorPenName, setCreatorPenName] = useState('');
  const [creatorNote, setCreatorNote] = useState('');
  const [creatorApplying, setCreatorApplying] = useState(false);

  // Approved Book Creator publishing state
  const [creatorBooks, setCreatorBooks] = useState<Book[]>([]);
  const [creatorBooksLoading, setCreatorBooksLoading] = useState(false);
  const [publishingBook, setPublishingBook] = useState(false);
  const [newBookForm, setNewBookForm] = useState({
    title: '',
    subtitle: '',
    author: '',
    categoryId: '',
    description: '',
    sampleExcerpt: '',
    price: 299,
    pages: 180,
    language: 'English',
    fileFormat: 'PDF' as 'PDF' | 'EPUB',
  });

  useEffect(() => {
    if (user) {
      void refreshUser();
      void refreshCustomerData();
    }
  }, [refreshUser, refreshCustomerData, user?.id]);

  useEffect(() => {
    if (categories.length > 0 && !newBookForm.categoryId) {
      setNewBookForm((prev) => ({ ...prev, categoryId: categories[0].id }));
    }
  }, [categories, newBookForm.categoryId]);

  const isApprovedCreator =
    Boolean(user) &&
    (['owner', 'admin', 'editor', 'support'].includes(user!.role) ||
      user!.creatorMembershipStatus === 'approved');

  const loadCreatorBooks = async () => {
    if (!isApprovedCreator) return;
    setCreatorBooksLoading(true);
    try {
      const res = await apiRequest<{ books: Book[] }>('/api/creator/books');
      setCreatorBooks(res.books);
    } catch {
      // Non-blocking
    } finally {
      setCreatorBooksLoading(false);
    }
  };

  useEffect(() => {
    if (accountTab === 'membership' && isApprovedCreator) {
      void loadCreatorBooks();
    }
  }, [accountTab, isApprovedCreator]);

  if (!user) {
    return (
      <main className="relative z-10 mx-auto max-w-xl px-5 py-24 text-center">
        <User size={28} className="mx-auto text-[var(--accent)]" />
        <h1 className="font-editorial mt-4 text-3xl font-semibold text-[var(--text-strong)]">
          Sign In to Your Reader Account
        </h1>
        <p className="mt-2 text-sm text-[var(--muted)]">
          View your digital library, membership status, and INR purchase records.
        </p>
        <button
          type="button"
          onClick={() => navigate('signin')}
          className="mt-6 bg-[var(--accent)] px-7 py-3 text-xs font-semibold tracking-wider text-[#FFFCF6] uppercase"
        >
          Sign In
        </button>
      </main>
    );
  }

  const isStaff = ['owner', 'admin', 'editor', 'support'].includes(user.role);

  const handleDownloadBook = async (bookId: string, title: string) => {
    setDownloadingId(bookId);
    try {
      const res = await apiRequest<{ downloadUrl: string; filename: string }>(
        `/api/customer/books/${bookId}/download-token`,
        { method: 'POST' }
      );
      const a = document.createElement('a');
      a.href = res.downloadUrl;
      a.download = res.filename || `${title}.pdf`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      notify(`Downloading "${title}"...`, 'success');
      await refreshCustomerData();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to generate download link.', 'error');
    } finally {
      setDownloadingId(null);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwBusy(true);
    try {
      await apiRequest('/api/auth/change-password', {
        method: 'POST',
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      setCurrentPassword('');
      setNewPassword('');
      notify('Password updated successfully.', 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not update password.', 'error');
    } finally {
      setPwBusy(false);
    }
  };

  const handleDeleteAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    if (deleteConfirmEmail.trim().toLowerCase() !== user.email.toLowerCase()) {
      notify('Please type your exact account email to confirm deletion.', 'error');
      return;
    }
    if (!deleteStepConfirm) {
      setDeleteStepConfirm(true);
      return;
    }
    setDeleteBusy(true);
    try {
      const res = await apiRequest<{ ok: boolean; message: string }>('/api/auth/delete-account', {
        method: 'POST',
        body: {
          confirmEmail: deleteConfirmEmail.trim(),
          currentPassword: deletePassword || undefined,
          reason: deleteReason.trim() || undefined,
        },
      });
      notify(res.message, 'success');
      await logout();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not delete account.', 'error');
    } finally {
      setDeleteBusy(false);
    }
  };

  const handleApplyCreatorMembership = async (e: React.FormEvent) => {
    e.preventDefault();
    if (creatorNote.trim().length < 10) {
      notify(
        'Please share at least 10 characters about the books you plan to publish.',
        'error'
      );
      return;
    }
    setCreatorApplying(true);
    try {
      const res = await apiRequest<{ message: string }>(
        '/api/customer/creator-membership/apply',
        {
          method: 'POST',
          body: {
            penName: creatorPenName.trim() || user.name,
            applicationNote: creatorNote.trim(),
          },
        }
      );
      setCreatorNote('');
      notify(res.message, 'success');
      await refreshUser();
    } catch (err) {
      notify(
        err instanceof Error
          ? err.message
          : 'Could not submit Book Creator Membership application.',
        'error'
      );
    } finally {
      setCreatorApplying(false);
    }
  };

  const handlePublishCreatorBook = async (e: React.FormEvent) => {
    e.preventDefault();
    setPublishingBook(true);
    try {
      const res = await apiRequest<{ book: Book; message: string }>(
        '/api/creator/books',
        {
          method: 'POST',
          body: {
            title: newBookForm.title.trim(),
            subtitle: newBookForm.subtitle.trim(),
            author:
              newBookForm.author.trim() || user.creatorPenName || user.name,
            categoryId: newBookForm.categoryId || categories[0]?.id || '',
            description: newBookForm.description.trim(),
            sampleExcerpt: newBookForm.sampleExcerpt.trim(),
            price: Number(newBookForm.price),
            pages: Number(newBookForm.pages),
            language: newBookForm.language.trim() || 'English',
            fileFormat: newBookForm.fileFormat,
            published: true,
          },
        }
      );
      setNewBookForm({
        title: '',
        subtitle: '',
        author: '',
        categoryId: categories[0]?.id || '',
        description: '',
        sampleExcerpt: '',
        price: 299,
        pages: 180,
        language: 'English',
        fileFormat: 'PDF',
      });
      notify(res.message, 'success');
      await Promise.all([loadCreatorBooks(), refreshStorefront()]);
    } catch (err) {
      notify(
        err instanceof Error ? err.message : 'Unable to publish book.',
        'error'
      );
    } finally {
      setPublishingBook(false);
    }
  };

  const creatorStatus = isStaff
    ? 'approved'
    : user.creatorMembershipStatus || 'none';

  const totalSpent = orders
    .filter((o) => o.paymentStatus === 'paid' || o.paymentStatus === 'captured')
    .reduce((sum, o) => sum + o.totalAmount, 0);

  const tabs = [
    { id: 'overview', label: 'Overview', icon: Sparkles },
    { id: 'library', label: `My Library (${library.length})`, icon: BookOpen },
    { id: 'favorites', label: `Favorites (${favorites.length})`, icon: Bookmark },
    { id: 'membership', label: 'Membership & Creator', icon: Shield },
    { id: 'support', label: 'Help & Support', icon: LifeBuoy },
    { id: 'wishlist', label: `Wishlist (${wishlist.length})`, icon: Heart },
    { id: 'orders', label: `Orders & INR Receipts (${orders.length})`, icon: Receipt },
    { id: 'security', label: 'Security', icon: Lock },
  ];

  const statusTone =
    user.membershipStatus === 'approved'
      ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
      : user.membershipStatus === 'pending'
        ? 'border-amber-500/35 bg-amber-500/10 text-amber-800 dark:text-amber-300'
        : 'border-[var(--accent)]/40 bg-[var(--accent-soft)] text-[var(--accent)]';

  return (
    <main className="relative z-10 mx-auto max-w-7xl px-5 py-10 sm:px-8">
      {/* Header Banner */}
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[var(--border)] pb-6">
        <div>
          <span className="font-mono-tabular text-[11px] font-semibold tracking-[0.18em] text-[var(--accent)] uppercase">
            Reader Account · {user.membershipTier || 'Standard Reader'}
          </span>
          <h1 className="font-editorial mt-1 text-3xl font-semibold text-[var(--text-strong)] sm:text-4xl">
            {user.name}
          </h1>
          <div className="mt-2 flex flex-wrap items-center gap-3 text-xs text-[var(--muted)]">
            <span className="font-mono-tabular">{user.email}</span>
            <span className={`border px-2 py-0.5 font-semibold uppercase ${statusTone}`}>
              Membership: {user.membershipStatus}
            </span>
          </div>
        </div>
        <div className="flex items-center gap-2.5">
          <ThemeToggle compact />
          {isStaff && (
            <button
              type="button"
              onClick={() => navigate('admin')}
              className="inline-flex items-center gap-1.5 border border-[var(--accent)] bg-[var(--accent-soft)] px-4 py-2 text-xs font-semibold tracking-wider text-[var(--accent)] uppercase"
            >
              <Shield size={13} />
              Admin Studio
            </button>
          )}
          <button
            type="button"
            onClick={() => void logout()}
            className="inline-flex items-center gap-1.5 border border-[var(--border-strong)] bg-[var(--surface)] px-4 py-2 text-xs font-semibold tracking-wider text-[var(--text-strong)] uppercase hover:border-[var(--accent)]"
          >
            <LogOut size={13} />
            Sign Out
          </button>
        </div>
      </div>

      {/* Horizontal Tabs */}
      <div className="mt-6 flex gap-1 overflow-x-auto border-b border-[var(--border)]">
        {tabs.map((t) => {
          const Icon = t.icon;
          const active = accountTab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setAccountTab(t.id)}
              className={`inline-flex items-center gap-2 border-b-2 px-4 py-3 text-xs font-semibold tracking-wider whitespace-nowrap uppercase transition-colors ${
                active
                  ? 'border-[var(--accent)] text-[var(--text-strong)]'
                  : 'border-transparent text-[var(--muted)] hover:text-[var(--text-strong)]'
              }`}
            >
              <Icon size={14} />
              {t.label}
            </button>
          );
        })}
      </div>

      {/* Tab Content */}
      <div className="mt-8">
        {/* OVERVIEW */}
        {accountTab === 'overview' && (
          <div className="space-y-6">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <div className="border border-[var(--border)] bg-[var(--surface)] p-5">
                <p className="text-xs tracking-wider text-[var(--muted)] uppercase">Owned Editions</p>
                <p className="font-mono-tabular mt-2 text-3xl font-semibold text-[var(--text-strong)]">
                  {library.length}
                </p>
              </div>
              <div className="border border-[var(--border)] bg-[var(--surface)] p-5">
                <p className="text-xs tracking-wider text-[var(--muted)] uppercase">Total Spent (INR)</p>
                <p className="font-mono-tabular mt-2 text-3xl font-semibold text-[var(--text-strong)]">
                  {formatINR(totalSpent)}
                </p>
              </div>
              <div className="border border-[var(--border)] bg-[var(--surface)] p-5">
                <p className="text-xs tracking-wider text-[var(--muted)] uppercase">Wishlist Saved</p>
                <p className="font-mono-tabular mt-2 text-3xl font-semibold text-[var(--text-strong)]">
                  {wishlist.length}
                </p>
              </div>
              <div className="border border-[var(--border)] bg-[var(--surface)] p-5">
                <p className="text-xs tracking-wider text-[var(--muted)] uppercase">Membership</p>
                <p className="font-editorial mt-2 text-2xl font-semibold capitalize text-[var(--accent)]">
                  {user.membershipStatus}
                </p>
              </div>
            </div>

            {user.membershipStatus !== 'approved' && !isStaff && (
              <div className="flex flex-wrap items-center justify-between gap-4 border border-amber-500/35 bg-amber-500/10 p-5">
                <div className="flex items-start gap-3">
                  <Clock size={18} className="mt-0.5 shrink-0 text-amber-600 dark:text-amber-400" />
                  <div>
                    <p className="text-sm font-semibold text-[var(--text-strong)]">
                      Membership status: {user.membershipStatus}
                    </p>
                    <p className="mt-0.5 text-xs text-[var(--muted)]">
                      Purchasing ebooks requires an approved membership. View your Membership Status
                      tab for details.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setAccountTab('membership')}
                  className="bg-[var(--text-strong)] px-4 py-2 text-xs font-semibold tracking-wider text-[var(--surface)] uppercase"
                >
                  Check Status
                </button>
              </div>
            )}
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <div className="flex items-center justify-between gap-4 border border-[var(--border)] bg-[var(--surface)] p-5">
                <div>
                  <p className="text-xs font-semibold tracking-wider text-[var(--accent)] uppercase">
                    Book Creator Membership
                  </p>
                  <p className="mt-1 text-xs text-[var(--muted)]">
                    {creatorStatus === 'approved'
                      ? 'Approved — you can create and publish books on VINOTH BOOKS.'
                      : creatorStatus === 'pending'
                        ? 'Your Book Creator Membership application is awaiting admin review.'
                        : 'Want to publish your own digital books? Apply for Book Creator Membership.'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setAccountTab('membership')}
                  className="shrink-0 border border-[var(--border-strong)] px-3.5 py-2 text-xs font-semibold tracking-wider text-[var(--text-strong)] uppercase hover:border-[var(--accent)]"
                >
                  {creatorStatus === 'approved'
                    ? 'Creator Studio'
                    : creatorStatus === 'pending'
                      ? 'View Status'
                      : 'Apply'}
                </button>
              </div>
              <div className="flex items-center justify-between gap-4 border border-[var(--border)] bg-[var(--surface)] p-5">
                <div>
                  <p className="text-xs font-semibold tracking-wider text-[var(--accent)] uppercase">
                    Help &amp; Support
                  </p>
                  <p className="mt-1 text-xs text-[var(--muted)]">
                    Send a message to the VINOTH BOOKS support team and read replies here.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setAccountTab('support')}
                  className="shrink-0 bg-[var(--accent)] px-3.5 py-2 text-xs font-semibold tracking-wider text-[#FFFCF6] uppercase hover:bg-[var(--accent-hover)]"
                >
                  Open Support
                </button>
              </div>
            </div>
          </div>
        )}

        {/* MEMBERSHIP & BOOK CREATOR */}
        {accountTab === 'membership' && (
          <div className="mx-auto max-w-3xl space-y-8">
            {/* Standard Reader Standing */}
            <div className="border border-[var(--border-strong)] bg-[var(--surface)] p-7 sm:p-9">
              <div className="flex items-center gap-3">
                {user.membershipStatus === 'approved' ? (
                  <CheckCircle2 size={28} className="text-emerald-600 dark:text-emerald-400" />
                ) : user.membershipStatus === 'pending' ? (
                  <Clock size={28} className="text-amber-600 dark:text-amber-400" />
                ) : user.membershipStatus === 'rejected' ? (
                  <XCircle size={28} className="text-[var(--accent)]" />
                ) : (
                  <AlertCircle size={28} className="text-[var(--accent)]" />
                )}
                <div>
                  <p className="text-xs font-semibold tracking-[0.16em] text-[var(--muted)] uppercase">
                    Reader Account Standing
                  </p>
                  <h2 className="font-editorial text-3xl font-semibold capitalize text-[var(--text-strong)]">
                    {user.membershipStatus === 'approved' && 'Active Reader Account'}
                    {user.membershipStatus === 'pending' && 'Pending Administrator Approval'}
                    {user.membershipStatus === 'rejected' && 'Account Access Declined'}
                    {user.membershipStatus === 'suspended' && 'Reader Access Restricted'}
                  </h2>
                </div>
              </div>

              <p className="mt-4 text-sm leading-relaxed text-[var(--muted)]">
                {user.membershipStatus === 'approved' &&
                  'Your normal reader account is active without requiring admin approval. You can explore the 3D bookshelf, purchase editions in Indian Rupees (INR), bookmark Favorites, and read or download owned books anytime.'}
                {user.membershipStatus === 'pending' &&
                  'Your registration request is awaiting review by the VINOTH BOOKS editorial administrator.'}
                {user.membershipStatus === 'rejected' &&
                  'Your account application was not approved at this time. Please reach out via Help & Support.'}
                {user.membershipStatus === 'suspended' &&
                  'Your reader account access is currently restricted. Reach out via Help & Support for assistance.'}
              </p>

              <div className="mt-6 grid grid-cols-1 gap-4 border-t border-[var(--border)] pt-5 text-xs sm:grid-cols-2">
                <div>
                  <span className="text-[var(--muted)]">Account Email</span>
                  <p className="font-mono-tabular mt-0.5 font-medium text-[var(--text-strong)]">
                    {user.email}
                  </p>
                </div>
                <div>
                  <span className="text-[var(--muted)]">Membership Tier</span>
                  <p className="mt-0.5 font-medium text-[var(--text-strong)]">
                    {user.membershipTier || 'Standard Reader'}
                  </p>
                </div>
                <div>
                  <span className="text-[var(--muted)]">Registered On</span>
                  <p className="font-mono-tabular mt-0.5 text-[var(--text-strong)]">
                    {new Date(user.createdAt).toLocaleDateString('en-IN', {
                      day: 'numeric',
                      month: 'short',
                      year: 'numeric',
                    })}
                  </p>
                </div>
                <div>
                  <span className="text-[var(--muted)]">Book Creator Status</span>
                  <p className="mt-0.5 font-semibold capitalize text-[var(--accent)]">
                    {creatorStatus === 'none' ? 'Not Applied' : creatorStatus}
                  </p>
                </div>
              </div>

              <div className="mt-6 flex flex-wrap gap-3">
                <button
                  type="button"
                  onClick={() => void refreshUser()}
                  className="border border-[var(--border-strong)] px-5 py-2.5 text-xs font-semibold tracking-wider text-[var(--text-strong)] uppercase hover:border-[var(--accent)]"
                >
                  Refresh Status
                </button>
                <button
                  type="button"
                  onClick={() => navigate('explore')}
                  className="bg-[var(--accent)] px-5 py-2.5 text-xs font-semibold tracking-wider text-[#FFFCF6] uppercase"
                >
                  Explore Bookshelf
                </button>
              </div>
            </div>

            {/* Book Creator Membership Section */}
            <div className="border border-[var(--border-strong)] bg-[var(--surface)] p-7 sm:p-9">
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[var(--border)] pb-4">
                <div className="flex items-start gap-3">
                  <Feather size={22} className="mt-1 shrink-0 text-[var(--accent)]" />
                  <div>
                    <p className="font-mono-tabular text-[11px] font-semibold tracking-[0.16em] text-[var(--accent)] uppercase">
                      Optional Author &amp; Publishing Program
                    </p>
                    <h2 className="font-editorial mt-0.5 text-2xl font-semibold text-[var(--text-strong)]">
                      Book Creator Membership
                    </h2>
                    <p className="mt-1 text-xs leading-relaxed text-[var(--muted)]">
                      Admin approval is only required when you apply to become a Book Creator to
                      create and publish your own digital books on VINOTH BOOKS.
                    </p>
                  </div>
                </div>
                <span
                  className={`border px-2.5 py-1 text-[11px] font-semibold uppercase ${
                    creatorStatus === 'approved'
                      ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                      : creatorStatus === 'pending'
                        ? 'border-amber-500/40 bg-amber-500/10 text-amber-800 dark:text-amber-300'
                        : creatorStatus === 'rejected'
                          ? 'border-[var(--accent)]/40 bg-[var(--accent-soft)] text-[var(--accent)]'
                          : 'border-[var(--border-strong)] text-[var(--muted)]'
                  }`}
                >
                  {creatorStatus === 'none'
                    ? 'Standard Reader'
                    : creatorStatus === 'pending'
                      ? 'Pending Approval'
                      : creatorStatus === 'approved'
                        ? 'Approved Creator'
                        : 'Not Approved'}
                </span>
              </div>

              {/* Pending Creator Request */}
              {creatorStatus === 'pending' && (
                <div className="mt-5 space-y-4">
                  <div className="flex items-start gap-3 border border-amber-500/35 bg-amber-500/10 p-4 text-xs">
                    <Clock size={18} className="mt-0.5 shrink-0 text-amber-600 dark:text-amber-400" />
                    <div>
                      <p className="font-semibold text-[var(--text-strong)]">
                        Your Book Creator Membership request is pending administrator approval.
                      </p>
                      <p className="mt-1 text-[var(--muted)]">
                        Your normal reader access remains completely active while our editorial team
                        reviews your application.
                      </p>
                    </div>
                  </div>
                  <div className="grid grid-cols-1 gap-3 border border-[var(--border)] bg-[var(--bg)] p-4 text-xs sm:grid-cols-2">
                    <div>
                      <span className="text-[var(--muted)]">Pen / Author Name</span>
                      <p className="mt-0.5 font-semibold text-[var(--text-strong)]">
                        {user.creatorPenName || user.name}
                      </p>
                    </div>
                    <div>
                      <span className="text-[var(--muted)]">Submitted On</span>
                      <p className="font-mono-tabular mt-0.5 text-[var(--text-strong)]">
                        {user.creatorRequestedAt
                          ? new Date(user.creatorRequestedAt).toLocaleString('en-IN')
                          : 'Recently'}
                      </p>
                    </div>
                    {user.creatorApplicationNote && (
                      <div className="sm:col-span-2">
                        <span className="text-[var(--muted)]">Publishing Proposal</span>
                        <p className="mt-0.5 whitespace-pre-wrap text-[var(--text)]">
                          {user.creatorApplicationNote}
                        </p>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* Apply / Re-apply Form */}
              {(creatorStatus === 'none' || creatorStatus === 'rejected') && (
                <div className="mt-5 space-y-4">
                  {creatorStatus === 'rejected' && (
                    <div className="flex items-start gap-3 border border-[var(--accent)]/40 bg-[var(--accent-soft)] p-4 text-xs">
                      <XCircle size={18} className="mt-0.5 shrink-0 text-[var(--accent)]" />
                      <div>
                        <p className="font-semibold text-[var(--text-strong)]">
                          Previous Book Creator Membership request was not approved.
                        </p>
                        <p className="mt-1 text-[var(--muted)]">
                          Your normal reader permissions remain completely unchanged. You may update
                          your publishing details and submit a new Book Creator request below.
                        </p>
                      </div>
                    </div>
                  )}

                  <form onSubmit={handleApplyCreatorMembership} className="space-y-4">
                    <div>
                      <label className="mb-1.5 block text-xs font-semibold tracking-wider text-[var(--text-strong)] uppercase">
                        Author / Pen Name
                      </label>
                      <input
                        type="text"
                        maxLength={100}
                        value={creatorPenName}
                        onChange={(e) => setCreatorPenName(e.target.value)}
                        placeholder={user.name}
                        className="w-full border border-[var(--border-strong)] bg-[var(--bg)] px-3.5 py-2.5 text-sm text-[var(--text-strong)] focus:border-[var(--accent)] focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="mb-1.5 block text-xs font-semibold tracking-wider text-[var(--text-strong)] uppercase">
                        About the Books You Plan to Publish *
                      </label>
                      <textarea
                        required
                        minLength={10}
                        maxLength={1000}
                        rows={3}
                        value={creatorNote}
                        onChange={(e) => setCreatorNote(e.target.value)}
                        placeholder="Share your genres, writing background, or the first digital edition you intend to publish on VINOTH BOOKS..."
                        className="w-full border border-[var(--border-strong)] bg-[var(--bg)] px-3.5 py-2.5 text-sm text-[var(--text-strong)] focus:border-[var(--accent)] focus:outline-none"
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={creatorApplying}
                      className="inline-flex items-center gap-2 bg-[var(--accent)] px-6 py-2.5 text-xs font-semibold tracking-wider text-[#FFFCF6] uppercase hover:bg-[var(--accent-hover)] disabled:opacity-50"
                    >
                      <Feather size={13} />
                      {creatorApplying
                        ? 'Submitting Application...'
                        : 'Apply for Book Creator Membership'}
                    </button>
                  </form>
                </div>
              )}

              {/* Approved Book Creator Studio */}
              {creatorStatus === 'approved' && (
                <div className="mt-6 space-y-6">
                  <div className="flex items-start gap-3 border border-emerald-500/35 bg-emerald-500/10 p-4 text-xs">
                    <CheckCircle2
                      size={18}
                      className="mt-0.5 shrink-0 text-emerald-600 dark:text-emerald-400"
                    />
                    <div>
                      <p className="font-semibold text-[var(--text-strong)]">
                        Book Creator permissions active
                      </p>
                      <p className="mt-0.5 text-[var(--muted)]">
                        You can create and publish new INR digital editions directly to the VINOTH
                        BOOKS catalog below.
                      </p>
                    </div>
                  </div>

                  <form
                    onSubmit={handlePublishCreatorBook}
                    className="space-y-4 border border-[var(--border)] bg-[var(--bg)] p-5"
                  >
                    <h3 className="font-editorial text-xl font-semibold text-[var(--text-strong)]">
                      Create &amp; Publish a New Book
                    </h3>
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                      <div>
                        <label className="mb-1 block text-[11px] font-semibold uppercase">
                          Book Title *
                        </label>
                        <input
                          type="text"
                          required
                          minLength={2}
                          maxLength={160}
                          value={newBookForm.title}
                          onChange={(e) =>
                            setNewBookForm({ ...newBookForm, title: e.target.value })
                          }
                          placeholder="e.g., Echoes of Madras"
                          className="w-full border border-[var(--border-strong)] bg-[var(--surface)] px-3 py-2 text-sm"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-[11px] font-semibold uppercase">
                          Author Name
                        </label>
                        <input
                          type="text"
                          value={newBookForm.author}
                          onChange={(e) =>
                            setNewBookForm({ ...newBookForm, author: e.target.value })
                          }
                          placeholder={user.creatorPenName || user.name}
                          className="w-full border border-[var(--border-strong)] bg-[var(--surface)] px-3 py-2 text-sm"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-[11px] font-semibold uppercase">
                          Category *
                        </label>
                        <select
                          required
                          value={newBookForm.categoryId}
                          onChange={(e) =>
                            setNewBookForm({ ...newBookForm, categoryId: e.target.value })
                          }
                          className="w-full border border-[var(--border-strong)] bg-[var(--surface)] px-3 py-2 text-sm"
                        >
                          {categories.map((cat) => (
                            <option key={cat.id} value={cat.id}>
                              {cat.name}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="grid grid-cols-2 gap-3">
                        <div>
                          <label className="mb-1 block text-[11px] font-semibold uppercase">
                            Price (INR ₹) *
                          </label>
                          <input
                            type="number"
                            required
                            min={0}
                            max={100000}
                            value={newBookForm.price}
                            onChange={(e) =>
                              setNewBookForm({
                                ...newBookForm,
                                price: Number(e.target.value),
                              })
                            }
                            className="font-mono-tabular w-full border border-[var(--border-strong)] bg-[var(--surface)] px-3 py-2 text-sm"
                          />
                        </div>
                        <div>
                          <label className="mb-1 block text-[11px] font-semibold uppercase">
                            Format
                          </label>
                          <select
                            value={newBookForm.fileFormat}
                            onChange={(e) =>
                              setNewBookForm({
                                ...newBookForm,
                                fileFormat: e.target.value as 'PDF' | 'EPUB',
                              })
                            }
                            className="w-full border border-[var(--border-strong)] bg-[var(--surface)] px-3 py-2 text-sm"
                          >
                            <option value="PDF">PDF</option>
                            <option value="EPUB">EPUB</option>
                          </select>
                        </div>
                      </div>
                    </div>

                    <div>
                      <label className="mb-1 block text-[11px] font-semibold uppercase">
                        Book Description (10+ characters) *
                      </label>
                      <textarea
                        required
                        minLength={10}
                        maxLength={500}
                        rows={3}
                        value={newBookForm.description}
                        onChange={(e) =>
                          setNewBookForm({ ...newBookForm, description: e.target.value })
                        }
                        placeholder="A compelling synopsis for readers browsing the 3D bookshelf..."
                        className="w-full border border-[var(--border-strong)] bg-[var(--surface)] px-3 py-2 text-sm"
                      />
                    </div>

                    <div>
                      <label className="mb-1 block text-[11px] font-semibold uppercase">
                        Sample Excerpt (Optional)
                      </label>
                      <textarea
                        rows={3}
                        maxLength={8000}
                        value={newBookForm.sampleExcerpt}
                        onChange={(e) =>
                          setNewBookForm({ ...newBookForm, sampleExcerpt: e.target.value })
                        }
                        placeholder="Opening chapter preview..."
                        className="w-full border border-[var(--border-strong)] bg-[var(--surface)] px-3 py-2 text-sm"
                      />
                    </div>

                    <button
                      type="submit"
                      disabled={publishingBook}
                      className="inline-flex items-center gap-2 bg-[var(--accent)] px-6 py-2.5 text-xs font-semibold tracking-wider text-[#FFFCF6] uppercase hover:bg-[var(--accent-hover)] disabled:opacity-50"
                    >
                      <Plus size={14} />
                      {publishingBook ? 'Publishing...' : 'Publish Book to Storefront'}
                    </button>
                  </form>

                  {/* Creator's Published Books */}
                  <div>
                    <h3 className="font-editorial text-lg font-semibold text-[var(--text-strong)]">
                      Your Published Books ({creatorBooks.length})
                    </h3>
                    {creatorBooksLoading ? (
                      <p className="mt-2 text-xs text-[var(--muted)]">Loading your books...</p>
                    ) : creatorBooks.length === 0 ? (
                      <p className="mt-2 text-xs text-[var(--muted)]">
                        Books you publish using the form above will appear here and in the live
                        VINOTH BOOKS catalog.
                      </p>
                    ) : (
                      <div className="mt-3 space-y-2.5">
                        {creatorBooks.map((bk) => (
                          <div
                            key={bk.id}
                            className="flex flex-wrap items-center justify-between gap-3 border border-[var(--border)] bg-[var(--bg)] px-4 py-3 text-xs"
                          >
                            <div>
                              <p className="font-editorial text-base font-semibold text-[var(--text-strong)]">
                                {bk.title}
                              </p>
                              <p className="text-[var(--muted)]">
                                By {bk.author} · {bk.fileFormat} · {formatINR(bk.price)}
                              </p>
                            </div>
                            <button
                              type="button"
                              onClick={() => openBookDetail(bk)}
                              className="border border-[var(--border-strong)] px-3 py-1.5 text-[11px] font-semibold uppercase hover:border-[var(--accent)]"
                            >
                              View Edition
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {/* HELP & SUPPORT */}
        {accountTab === 'support' && <ReaderSupportPanel />}

        {/* MY LIBRARY */}
        {accountTab === 'library' && (
          <div>
            {library.length === 0 ? (
              <div className="border border-[var(--border)] bg-[var(--surface)] p-12 text-center">
                <BookOpen size={28} className="mx-auto text-[var(--muted)]" />
                <h2 className="font-editorial mt-3 text-2xl font-semibold text-[var(--text-strong)]">
                  Your Private Library is Ready
                </h2>
                <p className="mt-2 text-sm text-[var(--muted)]">
                  Purchased or complimentary editions will appear here with instant protected downloads.
                </p>
                <button
                  type="button"
                  onClick={() => navigate('explore')}
                  className="mt-5 bg-[var(--accent)] px-6 py-3 text-xs font-semibold tracking-wider text-[#FFFCF6] uppercase"
                >
                  Discover Editions
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
                {library.map((entry) => (
                  <article
                    key={entry.id}
                    className="flex flex-col border border-[var(--border)] bg-[var(--surface)] p-5"
                  >
                    <div className="flex gap-4">
                      <div className="h-28 w-20 shrink-0 overflow-hidden border border-[var(--border)]">
                        <BookCoverArt book={entry.book} className="h-full w-full" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <span className="inline-block border border-[var(--border-strong)] px-2 py-0.5 text-[10px] font-semibold tracking-wider text-[var(--muted)] uppercase">
                          {entry.accessType === 'complimentary' ? 'Complimentary' : 'Purchased'} ·{' '}
                          {entry.book.fileFormat}
                        </span>
                        <h3 className="font-editorial mt-1.5 line-clamp-2 text-lg font-semibold text-[var(--text-strong)]">
                          {entry.book.title}
                        </h3>
                        <p className="text-xs text-[var(--muted)]">{entry.book.author}</p>
                        <p className="font-mono-tabular mt-2 text-[11px] text-[var(--muted)]">
                          Downloads: {entry.downloadCount}
                        </p>
                        <div className="mt-2.5">
                          <div className="flex items-center justify-between text-[10px] text-[var(--muted)]">
                            <span>Reading Progress</span>
                            <span className="font-mono-tabular font-semibold text-[var(--accent)]">
                              {readingProgress[entry.book.id]?.percent ?? 0}%
                            </span>
                          </div>
                          <div className="mt-1 h-1.5 w-full bg-[var(--border)]">
                            <div
                              className="h-full bg-[var(--accent)] transition-all"
                              style={{ width: `${readingProgress[entry.book.id]?.percent ?? 0}%` }}
                            />
                          </div>
                        </div>
                      </div>
                    </div>
                    <div className="mt-5 flex gap-2 border-t border-[var(--border)] pt-4">
                      <button
                        type="button"
                        disabled={downloadingId === entry.book.id}
                        onClick={() => handleDownloadBook(entry.book.id, entry.book.title)}
                        className="inline-flex flex-1 items-center justify-center gap-1.5 bg-[var(--accent)] py-2.5 text-xs font-semibold tracking-wider text-[#FFFCF6] uppercase hover:bg-[var(--accent-hover)] disabled:opacity-50"
                      >
                        <Download size={14} />
                        {downloadingId === entry.book.id ? 'Preparing...' : `Download ${entry.book.fileFormat}`}
                      </button>
                      <button
                        type="button"
                        onClick={() => setSampleReaderBook(entry.book)}
                        className="border border-[var(--border-strong)] px-3.5 py-2.5 text-xs font-semibold tracking-wider text-[var(--text-strong)] uppercase"
                      >
                        Preview
                      </button>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </div>
        )}

        {/* FAVORITES (BOOKMARKED BOOKS) */}
        {accountTab === 'favorites' && (
          <div>
            {favorites.length === 0 ? (
              <div className="border border-[var(--border)] bg-[var(--surface)] p-12 text-center">
                <Bookmark size={26} className="mx-auto text-[var(--muted)]" />
                <h2 className="font-editorial mt-3 text-2xl font-semibold text-[var(--text-strong)]">
                  No Bookmarked Favorites Yet
                </h2>
                <p className="mt-2 text-sm text-[var(--muted)]">
                  Click the Bookmark button inside any book’s detail sheet to save it to your Favorites list.
                </p>
                <button
                  type="button"
                  onClick={() => navigate('explore')}
                  className="mt-5 bg-[var(--accent)] px-6 py-3 text-xs font-semibold tracking-wider text-[#FFFCF6] uppercase"
                >
                  Explore Books
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3">
                {favorites.map((book) => {
                  const prog = readingProgress[book.id];
                  const pct = prog?.percent ?? 0;
                  return (
                    <div
                      key={book.id}
                      className="flex flex-col justify-between border border-[var(--border)] bg-[var(--surface)] p-5"
                    >
                      <div className="flex gap-4">
                        <button
                          type="button"
                          onClick={() => openBookDetail(book)}
                          className="h-24 w-16 shrink-0 overflow-hidden border border-[var(--border)]"
                        >
                          <BookCoverArt book={book} className="h-full w-full" />
                        </button>
                        <div className="min-w-0 flex-1">
                          <h3 className="font-editorial line-clamp-2 text-lg font-semibold text-[var(--text-strong)]">
                            {book.title}
                          </h3>
                          <p className="text-xs text-[var(--muted)]">{book.author}</p>
                          <p className="font-mono-tabular mt-1.5 text-sm font-semibold text-[var(--text-strong)]">
                            {formatINR(book.discountPrice ?? book.price)}
                          </p>
                          <div className="mt-2">
                            <div className="flex items-center justify-between text-[10px] text-[var(--muted)]">
                              <span>Read</span>
                              <span className="font-mono-tabular font-semibold text-[var(--accent)]">
                                {pct}%
                              </span>
                            </div>
                            <div className="mt-1 h-1.5 w-full bg-[var(--border)]">
                              <div
                                className="h-full bg-[var(--accent)] transition-all"
                                style={{ width: `${pct}%` }}
                              />
                            </div>
                          </div>
                        </div>
                      </div>
                      <div className="mt-4 flex gap-2 border-t border-[var(--border)] pt-3">
                        <button
                          type="button"
                          onClick={() => openBookDetail(book)}
                          className="inline-flex flex-1 items-center justify-center gap-1.5 bg-[var(--text-strong)] py-2 text-xs font-semibold tracking-wider text-[var(--surface)] uppercase hover:bg-[var(--accent)]"
                        >
                          <BookOpen size={13} />
                          Open Book
                        </button>
                        <button
                          type="button"
                          onClick={() => void toggleFavorite(book.id)}
                          className="border border-[var(--border-strong)] px-3 py-2 text-xs text-[var(--muted)] hover:text-[var(--accent)]"
                        >
                          Remove
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* WISHLIST */}
        {accountTab === 'wishlist' && (
          <div>
            {wishlist.length === 0 ? (
              <div className="border border-[var(--border)] bg-[var(--surface)] p-12 text-center text-sm text-[var(--muted)]">
                You have not saved any books to your wishlist yet.
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3">
                {wishlist.map((book) => (
                  <div
                    key={book.id}
                    className="flex flex-col justify-between border border-[var(--border)] bg-[var(--surface)] p-5"
                  >
                    <div className="flex gap-4">
                      <button
                        type="button"
                        onClick={() => openBookDetail(book)}
                        className="h-24 w-16 shrink-0 overflow-hidden border border-[var(--border)]"
                      >
                        <BookCoverArt book={book} className="h-full w-full" />
                      </button>
                      <div className="min-w-0 flex-1">
                        <h3 className="font-editorial line-clamp-2 text-lg font-semibold text-[var(--text-strong)]">
                          {book.title}
                        </h3>
                        <p className="text-xs text-[var(--muted)]">{book.author}</p>
                        <p className="font-mono-tabular mt-2 text-sm font-semibold text-[var(--text-strong)]">
                          {formatINR(book.discountPrice ?? book.price)}
                        </p>
                      </div>
                    </div>
                    <div className="mt-4 flex gap-2 border-t border-[var(--border)] pt-3">
                      <button
                        type="button"
                        onClick={() => addToCart(book)}
                        className="inline-flex flex-1 items-center justify-center gap-1.5 bg-[var(--text-strong)] py-2 text-xs font-semibold tracking-wider text-[var(--surface)] uppercase hover:bg-[var(--accent)]"
                      >
                        <ShoppingBag size={13} />
                        Add to Bag
                      </button>
                      <button
                        type="button"
                        onClick={() => void toggleWishlist(book.id)}
                        className="border border-[var(--border-strong)] px-3 py-2 text-xs text-[var(--muted)] hover:text-[var(--accent)]"
                      >
                        Remove
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* ORDERS & INR RECEIPTS */}
        {accountTab === 'orders' && (
          <div className="space-y-4">
            {orders.length === 0 ? (
              <div className="border border-[var(--border)] bg-[var(--surface)] p-12 text-center text-sm text-[var(--muted)]">
                No orders yet. Completed Razorpay transactions will appear here with printable INR receipts.
              </div>
            ) : (
              orders.map((order) => (
                <div
                  key={order.id}
                  className="border border-[var(--border)] bg-[var(--surface)] p-5 sm:p-6"
                >
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border)] pb-4">
                    <div>
                      <p className="font-mono-tabular text-sm font-semibold text-[var(--text-strong)]">
                        {order.orderNumber}
                      </p>
                      <p className="text-xs text-[var(--muted)]">
                        {new Date(order.createdAt).toLocaleString('en-IN')} · {order.paymentMethod}
                      </p>
                      {order.razorpayPaymentId && (
                        <p className="font-mono-tabular mt-0.5 text-[11px] text-[var(--muted)]">
                          Razorpay ID: {order.razorpayPaymentId}
                        </p>
                      )}
                    </div>
                    <div className="flex items-center gap-3">
                      <span className="border border-[var(--border-strong)] px-2.5 py-1 text-[11px] font-semibold uppercase">
                        {order.paymentStatus}
                      </span>
                      <span className="font-mono-tabular text-lg font-semibold text-[var(--text-strong)]">
                        {formatINR(order.totalAmount)}
                      </span>
                      <button
                        type="button"
                        onClick={() => setInvoiceOrder(order)}
                        className="inline-flex items-center gap-1 border border-[var(--border-strong)] px-3 py-1.5 text-xs font-semibold text-[var(--text-strong)] hover:border-[var(--accent)]"
                      >
                        <Printer size={13} />
                        Invoice
                      </button>
                    </div>
                  </div>
                  <div className="mt-3 space-y-1.5 text-xs">
                    {order.items.map((item) => (
                      <div key={item.bookId} className="flex justify-between text-[var(--muted)]">
                        <span>
                          {item.title} ({item.fileFormat})
                        </span>
                        <span className="font-mono-tabular text-[var(--text-strong)]">
                          {formatINR(item.finalPrice)}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              ))
            )}
            {payments.length > 0 && (
              <p className="text-xs text-[var(--muted)]">
                Recorded Razorpay transactions: {payments.length}
              </p>
            )}
          </div>
        )}

        {/* SECURITY */}
        {accountTab === 'security' && (
          <div className="max-w-xl space-y-8">
            <div className="border border-[var(--border)] bg-[var(--surface)] p-6">
              <h2 className="font-editorial text-2xl font-semibold text-[var(--text-strong)]">
                Change Password
              </h2>
              <p className="mt-1 text-xs text-[var(--muted)]">
                Update your account password. Requires your current password.
              </p>
              <form onSubmit={handleChangePassword} className="mt-5 space-y-4">
                <div>
                  <label className="mb-1.5 block text-xs font-semibold tracking-wider uppercase">
                    Current Password
                  </label>
                  <input
                    type="password"
                    required
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                    className="w-full border border-[var(--border-strong)] bg-[var(--bg)] px-3.5 py-2.5 text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-semibold tracking-wider uppercase">
                    New Password (8+ characters)
                  </label>
                  <input
                    type="password"
                    required
                    minLength={8}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    className="w-full border border-[var(--border-strong)] bg-[var(--bg)] px-3.5 py-2.5 text-sm"
                  />
                </div>
                <button
                  type="submit"
                  disabled={pwBusy}
                  className="bg-[var(--accent)] px-6 py-3 text-xs font-semibold tracking-wider text-[#FFFCF6] uppercase disabled:opacity-50"
                >
                  {pwBusy ? 'Updating...' : 'Update Password'}
                </button>
              </form>
            </div>

            {/* In-App Account & Data Deletion */}
            <div className="border border-red-500/35 bg-[var(--surface)] p-6">
              <div className="flex items-start gap-3">
                <Trash2 size={20} className="mt-1 shrink-0 text-red-600 dark:text-red-400" />
                <div>
                  <h2 className="font-editorial text-2xl font-semibold text-[var(--text-strong)]">
                    Delete Account &amp; Personal Data
                  </h2>
                  <p className="mt-1 text-xs leading-6 text-[var(--muted)]">
                    Permanently close your VINOTH BOOKS account and erase your profile fields, wishlist, bookmarked favorites, reading progress, and active sessions. Completed INR order receipts and Razorpay references remain retained solely as required for Indian tax and accounting compliance.
                  </p>
                </div>
              </div>

              {user.role === 'owner' || user.role === 'admin' ? (
                <div className="mt-4 border border-amber-500/35 bg-amber-500/10 p-4 text-xs leading-6 text-[var(--text)]">
                  Owner and Administrator accounts cannot be self-deleted to prevent accidental store lockout. Transfer administrative ownership before closing this account.
                </div>
              ) : (
                <form onSubmit={handleDeleteAccount} className="mt-5 space-y-4">
                  <div>
                    <label
                      htmlFor="delete-confirm-email"
                      className="mb-1.5 block text-xs font-semibold tracking-wider uppercase"
                    >
                      Type Your Account Email ({user.email}) to Confirm *
                    </label>
                    <input
                      id="delete-confirm-email"
                      type="email"
                      required
                      value={deleteConfirmEmail}
                      onChange={(e) => {
                        setDeleteConfirmEmail(e.target.value);
                        setDeleteStepConfirm(false);
                      }}
                      placeholder={user.email}
                      className="w-full border border-[var(--border-strong)] bg-[var(--bg)] px-3.5 py-2.5 text-sm"
                    />
                  </div>

                  {user.authProvider === 'password' && (
                    <div>
                      <label
                        htmlFor="delete-current-password"
                        className="mb-1.5 block text-xs font-semibold tracking-wider uppercase"
                      >
                        Current Password *
                      </label>
                      <input
                        id="delete-current-password"
                        type="password"
                        required
                        value={deletePassword}
                        onChange={(e) => setDeletePassword(e.target.value)}
                        className="w-full border border-[var(--border-strong)] bg-[var(--bg)] px-3.5 py-2.5 text-sm"
                      />
                    </div>
                  )}

                  <div>
                    <label
                      htmlFor="delete-reason"
                      className="mb-1.5 block text-xs font-semibold tracking-wider uppercase"
                    >
                      Reason (Optional)
                    </label>
                    <input
                      id="delete-reason"
                      type="text"
                      maxLength={400}
                      value={deleteReason}
                      onChange={(e) => setDeleteReason(e.target.value)}
                      placeholder="Optional feedback..."
                      className="w-full border border-[var(--border-strong)] bg-[var(--bg)] px-3.5 py-2.5 text-sm"
                    />
                  </div>

                  {deleteStepConfirm && (
                    <div className="border border-red-500/40 bg-red-500/10 p-3.5 text-xs leading-6 text-red-700 dark:text-red-300">
                      This action is permanent. You will be signed out immediately and will no longer be able to access this account. Click <strong>Confirm Permanent Deletion</strong> below to proceed.
                    </div>
                  )}

                  <div className="flex flex-wrap items-center gap-3">
                    <button
                      type="submit"
                      disabled={deleteBusy}
                      className="inline-flex items-center gap-2 bg-red-700 px-5 py-2.5 text-xs font-semibold tracking-wider text-white uppercase hover:bg-red-800 disabled:opacity-50"
                    >
                      <Trash2 size={13} />
                      {deleteBusy
                        ? 'Deleting Account...'
                        : deleteStepConfirm
                          ? 'Confirm Permanent Deletion'
                          : 'Delete My Account'}
                    </button>
                    {deleteStepConfirm && !deleteBusy && (
                      <button
                        type="button"
                        onClick={() => setDeleteStepConfirm(false)}
                        className="border border-[var(--border-strong)] px-4 py-2.5 text-xs font-semibold tracking-wider text-[var(--text)] uppercase"
                      >
                        Cancel
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => navigate('account-deletion')}
                      className="text-xs text-[var(--muted)] underline hover:text-[var(--text-strong)]"
                    >
                      View full deletion policy
                    </button>
                  </div>
                </form>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Printable INR Invoice Modal */}
      {invoiceOrder && (
        <div className="fixed inset-0 z-[120] flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs">
          <div className="w-full max-w-lg border border-[var(--border-strong)] bg-[var(--surface)] p-7">
            <div className="flex items-start justify-between border-b border-[var(--border)] pb-4">
              <div>
                <span className="font-editorial text-xl font-bold tracking-[0.14em] uppercase">
                  VINOTH BOOKS
                </span>
                <p className="mt-1 text-xs text-[var(--muted)]">Official INR Digital Tax Receipt</p>
              </div>
              <button
                type="button"
                onClick={() => setInvoiceOrder(null)}
                className="p-1 text-[var(--muted)] hover:text-[var(--text-strong)]"
              >
                <X size={18} />
              </button>
            </div>
            <div className="mt-4 space-y-2 text-xs">
              <div className="flex justify-between">
                <span className="text-[var(--muted)]">Order Number</span>
                <span className="font-mono-tabular font-semibold">{invoiceOrder.orderNumber}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[var(--muted)]">Customer</span>
                <span>{invoiceOrder.customerName} ({invoiceOrder.customerEmail})</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[var(--muted)]">Razorpay Order ID</span>
                <span className="font-mono-tabular">{invoiceOrder.razorpayOrderId || '—'}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[var(--muted)]">Razorpay Payment ID</span>
                <span className="font-mono-tabular">{invoiceOrder.razorpayPaymentId || '—'}</span>
              </div>
            </div>
            <div className="mt-5 divide-y divide-[var(--border)] border-y border-[var(--border)] py-3 text-xs">
              {invoiceOrder.items.map((item) => (
                <div key={item.bookId} className="flex justify-between py-2">
                  <span>{item.title}</span>
                  <span className="font-mono-tabular font-semibold">{formatINR(item.finalPrice)}</span>
                </div>
              ))}
            </div>
            <div className="mt-4 flex justify-between text-sm font-semibold">
              <span>Total Paid (INR)</span>
              <span className="font-mono-tabular">{formatINR(invoiceOrder.totalAmount)}</span>
            </div>
            <div className="mt-6 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 bg-[var(--text-strong)] px-4 py-2 text-xs font-semibold tracking-wider text-[var(--surface)] uppercase"
              >
                <Printer size={13} />
                Print Receipt
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
