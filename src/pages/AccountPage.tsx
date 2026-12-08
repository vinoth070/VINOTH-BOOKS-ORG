import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  Bookmark,
  BookOpen,
  CheckCircle2,
  Clock,
  Download,
  Heart,
  Lock,
  LogOut,
  Printer,
  Receipt,
  Shield,
  ShoppingBag,
  Sparkles,
  User,
  X,
  XCircle,
} from 'lucide-react';
import { useApp } from '../app/providers/AppProvider';
import { apiRequest } from '../services/api/client';
import { BookCoverArtwork as BookCoverArt } from '../components/book/BookArtwork';
import { ThemeToggle } from '../components/ui/ThemeToggle';
import { formatINR } from '../utils/currency';
import type { Order } from '../types';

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
    refreshUser,
    notify,
  } = useApp();

  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [invoiceOrder, setInvoiceOrder] = useState<Order | null>(null);

  // Change password state
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [pwBusy, setPwBusy] = useState(false);

  useEffect(() => {
    if (user) {
      void refreshUser();
      void refreshCustomerData();
    }
  }, [refreshUser, refreshCustomerData, user?.id]);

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

  const totalSpent = orders
    .filter((o) => o.paymentStatus === 'paid' || o.paymentStatus === 'captured')
    .reduce((sum, o) => sum + o.totalAmount, 0);

  const tabs = [
    { id: 'overview', label: 'Overview', icon: Sparkles },
    { id: 'library', label: `My Library (${library.length})`, icon: BookOpen },
    { id: 'favorites', label: `Favorites (${favorites.length})`, icon: Bookmark },
    { id: 'membership', label: 'Membership Status', icon: Shield },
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
          </div>
        )}

        {/* MEMBERSHIP STATUS */}
        {accountTab === 'membership' && (
          <div className="mx-auto max-w-2xl border border-[var(--border-strong)] bg-[var(--surface)] p-7 sm:p-9">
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
                  Membership Standing
                </p>
                <h2 className="font-editorial text-3xl font-semibold capitalize text-[var(--text-strong)]">
                  {user.membershipStatus === 'approved' && 'Approved Reader Member'}
                  {user.membershipStatus === 'pending' && 'Pending Administrator Approval'}
                  {user.membershipStatus === 'rejected' && 'Membership Application Declined'}
                  {user.membershipStatus === 'suspended' && 'Membership Access Restricted'}
                </h2>
              </div>
            </div>

            <p className="mt-4 text-sm leading-relaxed text-[var(--muted)]">
              {user.membershipStatus === 'approved' &&
                'Your membership is active and approved. You can purchase any edition in Indian Rupees (INR) via Razorpay, write verified reviews, and download owned PDF/EPUB files anytime from My Library.'}
              {user.membershipStatus === 'pending' &&
                'Your registration request has been queued for review by the VINOTH BOOKS editorial administrator. You may freely explore the 3D bookshelf and read sample excerpts while awaiting approval.'}
              {user.membershipStatus === 'rejected' &&
                'Your membership application was not approved at this time. If you believe this was in error, please contact our editorial desk.'}
              {user.membershipStatus === 'suspended' &&
                'Your reader account access is currently restricted. Reach out to editorial support for assistance.'}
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
                <span className="text-[var(--muted)]">Email Verification</span>
                <p className="mt-0.5 text-[var(--text-strong)]">
                  {user.emailVerified ? 'Verified' : 'Pending Verification'}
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
        )}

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
          <div className="max-w-lg border border-[var(--border)] bg-[var(--surface)] p-6">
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
