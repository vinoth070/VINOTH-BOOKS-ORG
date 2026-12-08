import React, { useEffect, useState } from 'react';
import {
  Ban,
  BookOpen,
  CheckCircle2,
  Clipboard,
  Gift,
  Plus,
  RotateCcw,
  Search,
  ShieldCheck,
  Tag,
  Trash2,
  UserCheck,
  UserPlus,
  Webhook,
  XCircle,
} from 'lucide-react';
import { useApp } from '../../app/providers/AppProvider';
import { apiRequest } from '../../services/api/client';
import { formatINR } from '../../utils/currency';
import type {
  Book,
  Coupon,
  MembershipEvent,
  MembershipRequest,
  Order,
  PaymentRecord,
  PaymentWebhookEvent,
  PublicUser,
} from '../../types';

interface CustomerRow extends PublicUser {
  orderCount: number;
  libraryCount: number;
  ownedBookIds: string[];
  totalSpent: number;
}

export function AdminCommerceSection({
  section,
  onMembershipChanged,
}: {
  section: 'customers' | 'membership' | 'add-member' | 'orders' | 'payments' | 'coupons';
  onMembershipChanged: () => void;
}) {
  const { notify, membershipUpdateTick } = useApp();

  const [customers, setCustomers] = useState<CustomerRow[]>([]);
  const [requests, setRequests] = useState<MembershipRequest[]>([]);
  const [events, setEvents] = useState<MembershipEvent[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [payments, setPayments] = useState<PaymentRecord[]>([]);
  const [webhooks, setWebhooks] = useState<PaymentWebhookEvent[]>([]);
  const [coupons, setCoupons] = useState<Coupon[]>([]);
  const [books, setBooks] = useState<Book[]>([]);
  const [loading, setLoading] = useState(true);

  const [search, setSearch] = useState('');
  const [memberFilter, setMemberFilter] = useState<'all' | 'pending' | 'approved' | 'rejected' | 'suspended'>('all');
  const [decisionNote, setDecisionNote] = useState<Record<string, string>>({});

  // Admin Add Member form (NEVER collects plaintext password!)
  const [newMember, setNewMember] = useState({
    name: '',
    email: '',
    phone: '',
    membershipStatus: 'approved' as 'approved' | 'pending',
    membershipTier: 'Invited Reader',
    internalNote: '',
  });
  const [createdInvite, setCreatedInvite] = useState<{
    email: string;
    inviteUrl: string;
    expiresInHours: number;
  } | null>(null);
  const [creatingMember, setCreatingMember] = useState(false);

  // Complimentary Ebook Access modal
  const [compTarget, setCompTarget] = useState<CustomerRow | null>(null);
  const [compBookId, setCompBookId] = useState('');
  const [compReason, setCompReason] = useState('Editorial review copy');

  // New Coupon form
  const [couponForm, setCouponForm] = useState({
    code: '',
    description: '',
    discountType: 'percentage' as 'percentage' | 'fixed',
    discountValue: 15,
    minOrderAmount: 299,
    usageLimit: 100,
    expiresAt: new Date(Date.now() + 90 * 86400_000).toISOString().slice(0, 10),
  });

  const loadData = async () => {
    setLoading(true);
    try {
      if (section === 'customers' || section === 'membership' || section === 'add-member') {
        const [cRes, bRes] = await Promise.all([
          apiRequest<{
            customers: CustomerRow[];
            membershipRequests: MembershipRequest[];
            membershipEvents: MembershipEvent[];
          }>('/api/admin/customers'),
          apiRequest<{ books: Book[] }>('/api/admin/books'),
        ]);
        setCustomers(cRes.customers);
        setRequests(cRes.membershipRequests);
        setEvents(cRes.membershipEvents);
        setBooks(bRes.books);
      } else if (section === 'orders') {
        const res = await apiRequest<{ orders: Order[] }>('/api/admin/orders');
        setOrders(res.orders);
      } else if (section === 'payments') {
        const res = await apiRequest<{
          payments: PaymentRecord[];
          webhookEvents: PaymentWebhookEvent[];
        }>('/api/admin/payments');
        setPayments(res.payments);
        setWebhooks(res.webhookEvents || []);
      } else if (section === 'coupons') {
        const res = await apiRequest<{ coupons: Coupon[] }>('/api/admin/coupons');
        setCoupons(res.coupons);
      }
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to load records.', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadData();
  }, [section, membershipUpdateTick]);

  const handleMembershipDecision = async (
    userId: string,
    decision: 'approve' | 'reject' | 'suspend' | 'restore',
    scope?: 'creator' | 'account'
  ) => {
    try {
      const res = await apiRequest<{ message: string }>(`/api/admin/membership/${userId}/decision`, {
        method: 'POST',
        body: { decision, scope, internalNote: decisionNote[userId] || undefined },
      });
      notify(res.message, 'success');
      onMembershipChanged();
      await loadData();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Action failed.', 'error');
    }
  };

  const handleCreateMember = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreatingMember(true);
    try {
      const res = await apiRequest<{
        user: PublicUser;
        invitePath: string;
        expiresInHours: number;
      }>('/api/admin/members/create', {
        method: 'POST',
        body: newMember,
      });
      const fullUrl = `${window.location.origin}${res.invitePath}`;
      setCreatedInvite({
        email: res.user.email,
        inviteUrl: fullUrl,
        expiresInHours: res.expiresInHours,
      });
      setNewMember({
        name: '',
        email: '',
        phone: '',
        membershipStatus: 'approved',
        membershipTier: 'Invited Reader',
        internalNote: '',
      });
      notify(`Member ${res.user.email} created. Copy their password-setup link below.`, 'success');
      onMembershipChanged();
      await loadData();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to create member.', 'error');
    } finally {
      setCreatingMember(false);
    }
  };

  const handleGrantComplimentary = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!compTarget || !compBookId) return;
    try {
      const res = await apiRequest<{ message: string }>(
        `/api/admin/members/${compTarget.id}/complimentary`,
        {
          method: 'POST',
          body: { bookId: compBookId, reason: compReason },
        }
      );
      notify(res.message, 'success');
      setCompTarget(null);
      setCompBookId('');
      await loadData();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to grant access.', 'error');
    }
  };

  const handleRefund = async (payment: PaymentRecord) => {
    try {
      const res = await apiRequest<{ message: string }>(`/api/admin/payments/${payment.id}/refund`, {
        method: 'POST',
        body: { reason: 'Admin initiated INR refund', revokeAccess: true },
      });
      notify(res.message, 'success');
      await loadData();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Refund failed.', 'error');
    }
  };

  const handleCreateCoupon = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest('/api/admin/coupons', {
        method: 'POST',
        body: {
          ...couponForm,
          code: couponForm.code.toUpperCase(),
          discountValue: Number(couponForm.discountValue),
          minOrderAmount: Number(couponForm.minOrderAmount),
          usageLimit: Number(couponForm.usageLimit),
          expiresAt: new Date(couponForm.expiresAt).toISOString(),
        },
      });
      setCouponForm({ ...couponForm, code: '', description: '' });
      notify('INR Coupon created.', 'success');
      await loadData();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to create coupon.', 'error');
    }
  };

  /* -------------------- ADD NEW MEMBER -------------------- */
  if (section === 'add-member') {
    return (
      <div className="mx-auto max-w-2xl space-y-6">
        <div className="border border-[var(--border-strong)] bg-[var(--surface)] p-6 sm:p-8">
          <div className="flex items-center gap-2 text-xs font-semibold tracking-[0.16em] text-[var(--accent)] uppercase">
            <UserPlus size={15} />
            Secure Member Provisioning
          </div>
          <h2 className="font-editorial mt-1 text-3xl font-semibold text-[var(--text-strong)]">
            Add New Reader Member
          </h2>
          <p className="mt-2 text-xs leading-relaxed text-[var(--muted)]">
            Administrators never enter or view customer passwords. Creating a member issues a
            secure, single-use 72-hour setup link so the reader sets their own private password.
            Approving membership does <strong>not</strong> grant paid ebooks automatically.
          </p>

          <form onSubmit={handleCreateMember} className="mt-6 space-y-4">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-semibold uppercase">Full Name *</label>
                <input
                  type="text"
                  required
                  value={newMember.name}
                  onChange={(e) => setNewMember({ ...newMember, name: e.target.value })}
                  placeholder="Meera Krishnan"
                  className="w-full border border-[var(--border-strong)] bg-[var(--bg)] px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold uppercase">Email Address *</label>
                <input
                  type="email"
                  required
                  value={newMember.email}
                  onChange={(e) => setNewMember({ ...newMember, email: e.target.value })}
                  placeholder="meera@example.com"
                  className="w-full border border-[var(--border-strong)] bg-[var(--bg)] px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold uppercase">Phone (Optional)</label>
                <input
                  type="tel"
                  value={newMember.phone}
                  onChange={(e) => setNewMember({ ...newMember, phone: e.target.value })}
                  placeholder="+91 98765 43210"
                  className="w-full border border-[var(--border-strong)] bg-[var(--bg)] px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold uppercase">Initial Status</label>
                <select
                  value={newMember.membershipStatus}
                  onChange={(e) =>
                    setNewMember({
                      ...newMember,
                      membershipStatus: e.target.value as 'approved' | 'pending',
                    })
                  }
                  className="w-full border border-[var(--border-strong)] bg-[var(--bg)] px-3 py-2 text-sm"
                >
                  <option value="approved">Approved Immediately</option>
                  <option value="pending">Pending Review</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold uppercase">Membership Tier</label>
                <input
                  type="text"
                  value={newMember.membershipTier}
                  onChange={(e) => setNewMember({ ...newMember, membershipTier: e.target.value })}
                  className="w-full border border-[var(--border-strong)] bg-[var(--bg)] px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold uppercase">Internal Admin Note</label>
                <input
                  type="text"
                  value={newMember.internalNote}
                  onChange={(e) => setNewMember({ ...newMember, internalNote: e.target.value })}
                  placeholder="Private staff note (never shown to member)"
                  className="w-full border border-[var(--border-strong)] bg-[var(--bg)] px-3 py-2 text-sm"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={creatingMember}
              className="inline-flex items-center gap-2 bg-[var(--accent)] px-6 py-3 text-xs font-semibold tracking-wider text-[#FFFCF6] uppercase disabled:opacity-50"
            >
              <UserPlus size={14} />
              {creatingMember ? 'Creating Member...' : 'Create Member & Generate Setup Link'}
            </button>
          </form>

          {createdInvite && (
            <div className="mt-6 border border-emerald-500/40 bg-emerald-500/10 p-4 text-xs">
              <p className="font-semibold text-emerald-800 dark:text-emerald-300">
                Single-Use Invitation Link Ready for {createdInvite.email} (valid {createdInvite.expiresInHours}h)
              </p>
              <div className="mt-2 flex gap-2">
                <input
                  type="text"
                  readOnly
                  value={createdInvite.inviteUrl}
                  className="font-mono-tabular flex-1 border border-[var(--border-strong)] bg-[var(--surface)] px-2.5 py-1.5 text-[11px]"
                />
                <button
                  type="button"
                  onClick={() => {
                    void navigator.clipboard.writeText(createdInvite.inviteUrl);
                    notify('Invitation link copied to clipboard.', 'success');
                  }}
                  className="inline-flex items-center gap-1 bg-[var(--text-strong)] px-3 py-1.5 font-semibold text-[var(--surface)] uppercase"
                >
                  <Clipboard size={12} />
                  Copy
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    );
  }

  /* -------------------- BOOK CREATOR MEMBERSHIP REQUESTS -------------------- */
  if (section === 'membership') {
    const pendingCreatorRequests = requests.filter(
      (r) => r.status === 'pending' && r.requestType === 'creator_membership'
    );
    const pendingCreatorUserIds = new Set(pendingCreatorRequests.map((r) => r.userId));
    const fallbackPendingCreators = customers
      .filter(
        (c) =>
          c.role === 'customer' &&
          c.creatorMembershipStatus === 'pending' &&
          !pendingCreatorUserIds.has(c.id)
      )
      .map(
        (c): MembershipRequest => ({
          id: `fallback_${c.id}`,
          userId: c.id,
          name: c.name,
          email: c.email,
          phone: c.phone,
          emailVerified: c.emailVerified,
          status: 'pending',
          requestType: 'creator_membership',
          penName: c.creatorPenName || c.name,
          applicationNote: c.creatorApplicationNote,
          requestedAt: c.creatorRequestedAt || c.createdAt,
          source: 'creator_application',
        })
      );

    const creatorQueue = [...pendingCreatorRequests, ...fallbackPendingCreators];
    const reviewedCreatorRequests = requests.filter(
      (r) => r.requestType === 'creator_membership' && r.status !== 'pending'
    );

    return (
      <div className="space-y-8">
        <div className="border border-[var(--border-strong)] bg-[var(--surface)] p-6">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] pb-4">
            <div>
              <span className="font-mono-tabular text-[10px] font-semibold tracking-[0.16em] text-[var(--accent)] uppercase">
                Book Creator Membership Queue
              </span>
              <h2 className="font-editorial mt-0.5 text-2xl font-semibold text-[var(--text-strong)]">
                Pending Book Creator Membership Requests ({creatorQueue.length})
              </h2>
              <p className="mt-1 text-xs text-[var(--muted)]">
                Normal reader sign-in and registration do not require admin approval. Only readers
                who explicitly apply to become a Book Creator appear here. Approving grants
                permission to create and publish books; rejecting keeps their normal reader account
                unchanged.
              </p>
            </div>
          </div>

          {creatorQueue.length === 0 ? (
            <div className="py-10 text-center text-sm text-[var(--muted)]">
              No pending Book Creator Membership requests right now.
            </div>
          ) : (
            <div className="mt-4 space-y-3">
              {creatorQueue.map((reqItem) => {
                const member = customers.find((c) => c.id === reqItem.userId);
                return (
                  <div
                    key={reqItem.id}
                    className="flex flex-col justify-between gap-4 border border-[var(--border)] bg-[var(--surface-elevated)] p-4 lg:flex-row lg:items-center"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="border border-[var(--accent)]/40 bg-[var(--accent-soft)] px-2 py-0.5 text-[10px] font-semibold tracking-wider text-[var(--accent)] uppercase">
                          Book Creator Membership Request
                        </span>
                        <p className="font-semibold text-[var(--text-strong)]">{reqItem.name}</p>
                        <span className="font-mono-tabular text-xs text-[var(--muted)]">
                          {reqItem.email}
                        </span>
                        {reqItem.phone && (
                          <span className="font-mono-tabular text-xs text-[var(--muted)]">
                            · {reqItem.phone}
                          </span>
                        )}
                      </div>
                      {reqItem.penName && reqItem.penName !== reqItem.name && (
                        <p className="mt-1 text-xs text-[var(--text)]">
                          Pen / Author Name:{' '}
                          <strong className="text-[var(--text-strong)]">{reqItem.penName}</strong>
                        </p>
                      )}
                      {reqItem.applicationNote && (
                        <p className="mt-1.5 border-l-2 border-[var(--accent)]/50 pl-3 text-xs leading-relaxed text-[var(--text)]">
                          {reqItem.applicationNote}
                        </p>
                      )}
                      <p className="mt-1.5 text-[11px] text-[var(--muted)]">
                        Submitted {new Date(reqItem.requestedAt).toLocaleString('en-IN')} · Email:{' '}
                        {(member?.emailVerified ?? reqItem.emailVerified)
                          ? 'Verified'
                          : 'Unverified'}
                      </p>
                      <input
                        type="text"
                        value={decisionNote[reqItem.userId] || ''}
                        onChange={(e) =>
                          setDecisionNote({ ...decisionNote, [reqItem.userId]: e.target.value })
                        }
                        placeholder="Optional internal note (private to staff)..."
                        className="mt-2 w-full max-w-md border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1 text-xs"
                      />
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          void handleMembershipDecision(reqItem.userId, 'approve', 'creator')
                        }
                        className="inline-flex items-center gap-1.5 bg-emerald-600 px-4 py-2 text-xs font-semibold tracking-wider text-white uppercase hover:bg-emerald-700"
                      >
                        <CheckCircle2 size={13} />
                        Approve Creator
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          void handleMembershipDecision(reqItem.userId, 'reject', 'creator')
                        }
                        className="inline-flex items-center gap-1.5 border border-[var(--accent)] px-4 py-2 text-xs font-semibold tracking-wider text-[var(--accent)] uppercase hover:bg-[var(--accent-soft)]"
                      >
                        <XCircle size={13} />
                        Reject
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Recent Membership Audit Timeline */}
        <div className="border border-[var(--border)] bg-[var(--surface)] p-6">
          <h3 className="font-editorial text-xl font-semibold text-[var(--text-strong)]">
            Recent Membership Decisions ({reviewedCreatorRequests.length} Creator Decisions ·{' '}
            {events.length} Events)
          </h3>
          <div className="mt-4 space-y-2 text-xs">
            {events.length === 0 ? (
              <p className="text-[var(--muted)]">No membership decisions logged yet.</p>
            ) : (
              events.slice(0, 12).map((ev) => (
                <div
                  key={ev.id}
                  className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] py-2"
                >
                  <span>
                    <strong className="text-[var(--text-strong)]">{ev.actorEmail}</strong>{' '}
                    transitioned member <span className="font-mono-tabular">{ev.userId}</span> from{' '}
                    <span className="uppercase">{ev.fromStatus}</span> →{' '}
                    <strong className="text-[var(--accent)] uppercase">{ev.toStatus}</strong>
                    {ev.note ? ` · "${ev.note}"` : ''}
                  </span>
                  <span className="font-mono-tabular text-[11px] text-[var(--muted)]">
                    {new Date(ev.createdAt).toLocaleString('en-IN')}
                  </span>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    );
  }

  /* -------------------- ALL CUSTOMERS / MEMBERS -------------------- */
  if (section === 'customers') {
    const filtered = customers.filter((c) => {
      const q = search.trim().toLowerCase();
      const matchQ =
        !q || c.name.toLowerCase().includes(q) || c.email.toLowerCase().includes(q);
      if (!matchQ) return false;
      if (memberFilter !== 'all' && c.membershipStatus !== memberFilter) return false;
      return true;
    });

    return (
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="relative min-w-[220px] flex-1 max-w-sm">
            <Search size={14} className="absolute top-1/2 left-3 -translate-y-1/2 text-[var(--muted)]" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search members by name or email..."
              className="w-full border border-[var(--border-strong)] bg-[var(--surface)] py-2 pr-3 pl-9 text-xs"
            />
          </div>
          <div className="inline-flex border border-[var(--border-strong)] bg-[var(--surface)]">
            {(['all', 'approved', 'pending', 'rejected', 'suspended'] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setMemberFilter(st)}
                className={`px-3 py-2 text-[11px] font-semibold uppercase ${
                  memberFilter === st
                    ? 'bg-[var(--text-strong)] text-[var(--surface)]'
                    : 'text-[var(--muted)]'
                }`}
              >
                {st}
              </button>
            ))}
          </div>
        </div>

        <div className="overflow-x-auto border border-[var(--border)] bg-[var(--surface)]">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-[var(--border)] bg-[var(--surface-elevated)] text-[10px] tracking-wider text-[var(--muted)] uppercase">
              <tr>
                <th className="px-4 py-3">Member</th>
                <th className="px-4 py-3">Role &amp; Status</th>
                <th className="px-4 py-3">Library</th>
                <th className="px-4 py-3">Total Spent (INR)</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border)]">
              {loading ? (
                <tr>
                  <td colSpan={5} className="p-8 text-center text-[var(--muted)]">
                    Loading members...
                  </td>
                </tr>
              ) : (
                filtered.map((m) => (
                  <tr key={m.id} className="hover:bg-[var(--surface-elevated)]/50">
                    <td className="px-4 py-3">
                      <p className="font-semibold text-[var(--text-strong)]">{m.name}</p>
                      <p className="font-mono-tabular text-[11px] text-[var(--muted)]">
                        {m.email} {m.passwordSetupPending ? '· Invite Pending' : ''}
                      </p>
                    </td>
                    <td className="px-4 py-3">
                      <span className="mr-1.5 border border-[var(--border-strong)] px-2 py-0.5 text-[10px] font-semibold uppercase">
                        {m.role}
                      </span>
                      <span className="mr-1.5 border border-[var(--border)] px-2 py-0.5 text-[10px] font-semibold text-[var(--accent)] uppercase">
                        {m.membershipStatus}
                      </span>
                      {m.role === 'customer' && m.creatorMembershipStatus === 'approved' && (
                        <span className="border border-emerald-500/40 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 uppercase dark:text-emerald-300">
                          Book Creator
                        </span>
                      )}
                      {m.role === 'customer' && m.creatorMembershipStatus === 'pending' && (
                        <span className="border border-amber-500/40 bg-amber-500/10 px-2 py-0.5 text-[10px] font-semibold text-amber-800 uppercase dark:text-amber-300">
                          Creator Pending
                        </span>
                      )}
                    </td>
                    <td className="font-mono-tabular px-4 py-3">
                      {m.libraryCount} books ({m.orderCount} orders)
                    </td>
                    <td className="font-mono-tabular px-4 py-3 font-semibold text-[var(--text-strong)]">
                      {formatINR(m.totalSpent)}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex justify-end gap-1.5">
                        {m.role !== 'owner' && m.membershipStatus !== 'approved' && (
                          <button
                            type="button"
                            onClick={() => void handleMembershipDecision(m.id, 'approve')}
                            className="inline-flex items-center gap-1 border border-emerald-500/40 px-2.5 py-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300"
                          >
                            <UserCheck size={12} /> Approve
                          </button>
                        )}
                        {m.membershipStatus === 'approved' && (
                          <button
                            type="button"
                            onClick={() => {
                              setCompTarget(m);
                              setCompBookId(books[0]?.id || '');
                            }}
                            className="inline-flex items-center gap-1 border border-[var(--border-strong)] px-2.5 py-1 text-[11px] font-semibold hover:border-[var(--accent)]"
                            title="Grant complimentary ebook access (audited)"
                          >
                            <Gift size={12} /> Complimentary
                          </button>
                        )}
                        {m.role !== 'owner' && m.membershipStatus !== 'suspended' && (
                          <button
                            type="button"
                            onClick={() => void handleMembershipDecision(m.id, 'suspend')}
                            className="inline-flex items-center gap-1 border border-[var(--border-strong)] px-2.5 py-1 text-[11px] text-[var(--muted)] hover:text-[var(--accent)]"
                          >
                            <Ban size={12} /> Suspend
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Complimentary Ebook Access Modal */}
        {compTarget && (
          <div className="fixed inset-0 z-[120] flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs">
            <form
              onSubmit={handleGrantComplimentary}
              className="w-full max-w-md border border-[var(--border-strong)] bg-[var(--surface)] p-6"
            >
              <div className="flex items-center gap-2 text-xs font-semibold text-[var(--accent)] uppercase">
                <BookOpen size={14} />
                Audited Complimentary Access
              </div>
              <h3 className="font-editorial mt-1 text-2xl font-semibold text-[var(--text-strong)]">
                Grant Book to {compTarget.name}
              </h3>
              <p className="mt-1 text-xs text-[var(--muted)]">
                Separately grants one edition without creating a payment record. Logged in Audit Logs.
              </p>
              <div className="mt-4 space-y-3">
                <div>
                  <label className="mb-1 block text-xs font-semibold uppercase">Select Book</label>
                  <select
                    required
                    value={compBookId}
                    onChange={(e) => setCompBookId(e.target.value)}
                    className="w-full border border-[var(--border-strong)] bg-[var(--bg)] px-3 py-2 text-xs"
                  >
                    {books
                      .filter((b) => !compTarget.ownedBookIds.includes(b.id))
                      .map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.title} ({formatINR(b.price)})
                        </option>
                      ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold uppercase">Audit Reason *</label>
                  <input
                    type="text"
                    required
                    minLength={3}
                    value={compReason}
                    onChange={(e) => setCompReason(e.target.value)}
                    className="w-full border border-[var(--border-strong)] bg-[var(--bg)] px-3 py-2 text-xs"
                  />
                </div>
              </div>
              <div className="mt-5 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setCompTarget(null)}
                  className="border border-[var(--border-strong)] px-4 py-2 text-xs font-semibold uppercase"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="bg-[var(--accent)] px-4 py-2 text-xs font-semibold text-white uppercase"
                >
                  Grant Access
                </button>
              </div>
            </form>
          </div>
        )}
      </div>
    );
  }

  /* -------------------- ORDERS -------------------- */
  if (section === 'orders') {
    return (
      <div className="overflow-x-auto border border-[var(--border)] bg-[var(--surface)]">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-[var(--border)] bg-[var(--surface-elevated)] text-[10px] tracking-wider text-[var(--muted)] uppercase">
            <tr>
              <th className="px-4 py-3">Order</th>
              <th className="px-4 py-3">Customer</th>
              <th className="px-4 py-3">Items</th>
              <th className="px-4 py-3">Razorpay IDs</th>
              <th className="px-4 py-3">Total (INR)</th>
              <th className="px-4 py-3">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--border)]">
            {orders.length === 0 ? (
              <tr>
                <td colSpan={6} className="p-8 text-center text-[var(--muted)]">
                  No orders recorded yet.
                </td>
              </tr>
            ) : (
              orders.map((o) => (
                <tr key={o.id}>
                  <td className="px-4 py-3">
                    <p className="font-mono-tabular font-semibold text-[var(--text-strong)]">
                      {o.orderNumber}
                    </p>
                    <p className="text-[11px] text-[var(--muted)]">
                      {new Date(o.createdAt).toLocaleString('en-IN')}
                    </p>
                  </td>
                  <td className="px-4 py-3">
                    <p className="font-medium text-[var(--text-strong)]">{o.customerName}</p>
                    <p className="font-mono-tabular text-[11px] text-[var(--muted)]">
                      {o.customerEmail}
                    </p>
                  </td>
                  <td className="px-4 py-3 text-[11px]">
                    {o.items.map((it) => it.title).join(', ')}
                  </td>
                  <td className="font-mono-tabular px-4 py-3 text-[11px] text-[var(--muted)]">
                    <p>{o.razorpayOrderId || '—'}</p>
                    {o.razorpayPaymentId && <p>{o.razorpayPaymentId}</p>}
                  </td>
                  <td className="font-mono-tabular px-4 py-3 font-semibold text-[var(--text-strong)]">
                    {formatINR(o.totalAmount)}
                    <span className="block text-[10px] font-normal text-[var(--muted)]">
                      {o.amountPaise} paise
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    <span className="border border-[var(--border-strong)] px-2 py-0.5 text-[10px] font-semibold uppercase">
                      {o.paymentStatus}
                    </span>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    );
  }

  /* -------------------- PAYMENTS & WEBHOOKS -------------------- */
  if (section === 'payments') {
    return (
      <div className="space-y-8">
        <div className="overflow-x-auto border border-[var(--border)] bg-[var(--surface)]">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-[var(--border)] bg-[var(--surface-elevated)] text-[10px] tracking-wider text-[var(--muted)] uppercase">
              <tr>
                <th className="px-4 py-3">Order / Provider</th>
                <th className="px-4 py-3">Customer</th>
                <th className="px-4 py-3">Razorpay Payment ID</th>
                <th className="px-4 py-3">Amount (INR)</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Refund</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border)]">
              {payments.length === 0 ? (
                <tr>
                  <td colSpan={6} className="p-8 text-center text-[var(--muted)]">
                    No payment transactions yet.
                  </td>
                </tr>
              ) : (
                payments.map((p) => (
                  <tr key={p.id}>
                    <td className="px-4 py-3">
                      <p className="font-mono-tabular font-semibold text-[var(--text-strong)]">
                        {p.orderNumber}
                      </p>
                      <p className="text-[11px] text-[var(--muted)]">{p.paymentMethod}</p>
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-medium text-[var(--text-strong)]">{p.customerName}</p>
                      <p className="font-mono-tabular text-[11px] text-[var(--muted)]">
                        {p.customerEmail}
                      </p>
                    </td>
                    <td className="font-mono-tabular px-4 py-3 text-[11px] text-[var(--muted)]">
                      {p.razorpayPaymentId || p.providerReference || 'Pending'}
                    </td>
                    <td className="font-mono-tabular px-4 py-3 font-semibold text-[var(--text-strong)]">
                      {formatINR(p.amount)}
                    </td>
                    <td className="px-4 py-3">
                      <span className="border border-[var(--border-strong)] px-2 py-0.5 text-[10px] font-semibold uppercase">
                        {p.status}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right">
                      {p.status === 'captured' ? (
                        <button
                          type="button"
                          onClick={() => void handleRefund(p)}
                          className="inline-flex items-center gap-1 border border-[var(--accent)] px-2.5 py-1 text-[11px] font-semibold text-[var(--accent)] uppercase hover:bg-[var(--accent-soft)]"
                        >
                          <RotateCcw size={12} /> Refund INR
                        </button>
                      ) : p.refundReference ? (
                        <span className="font-mono-tabular text-[10px] text-[var(--muted)]">
                          {p.refundReference}
                        </span>
                      ) : (
                        <span className="text-[var(--muted)]">—</span>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Webhook Event Log */}
        <div className="border border-[var(--border)] bg-[var(--surface)] p-6">
          <div className="flex items-center gap-2">
            <Webhook size={16} className="text-[var(--accent)]" />
            <h3 className="font-editorial text-xl font-semibold text-[var(--text-strong)]">
              Razorpay Webhook Verification Log ({webhooks.length})
            </h3>
          </div>
          {webhooks.length === 0 ? (
            <p className="mt-3 text-xs text-[var(--muted)]">
              No webhook deliveries received yet. Configure <code>/api/webhooks/razorpay</code> in
              your Razorpay Dashboard to log captured, failed, and refunded events automatically.
            </p>
          ) : (
            <div className="mt-4 space-y-2 text-xs">
              {webhooks.map((w) => (
                <div
                  key={w.id}
                  className="flex flex-wrap items-center justify-between gap-2 border border-[var(--border)] bg-[var(--surface-elevated)] px-3.5 py-2.5"
                >
                  <div>
                    <span className="font-mono-tabular font-semibold text-[var(--text-strong)]">
                      {w.eventType}
                    </span>{' '}
                    <span className="text-[var(--muted)]">· {w.summary}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="inline-flex items-center gap-1 text-[11px] text-emerald-700 dark:text-emerald-300">
                      <ShieldCheck size={12} />
                      {w.signatureVerified ? 'HMAC Verified' : 'Rejected'}
                    </span>
                    <span className="font-mono-tabular text-[10px] text-[var(--muted)]">
                      {new Date(w.createdAt).toLocaleString('en-IN')}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    );
  }

  /* -------------------- COUPONS -------------------- */
  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
      <form
        onSubmit={handleCreateCoupon}
        className="space-y-3 border border-[var(--border)] bg-[var(--surface)] p-6 lg:col-span-5"
      >
        <div className="flex items-center gap-2 text-xs font-semibold text-[var(--accent)] uppercase">
          <Tag size={14} /> Create INR Coupon
        </div>
        <input
          type="text"
          required
          value={couponForm.code}
          onChange={(e) => setCouponForm({ ...couponForm, code: e.target.value.toUpperCase() })}
          placeholder="CODE (e.g. DIWALI20)"
          className="font-mono-tabular w-full border border-[var(--border-strong)] bg-[var(--bg)] px-3 py-2 text-sm uppercase"
        />
        <input
          type="text"
          required
          value={couponForm.description}
          onChange={(e) => setCouponForm({ ...couponForm, description: e.target.value })}
          placeholder="Description"
          className="w-full border border-[var(--border-strong)] bg-[var(--bg)] px-3 py-2 text-sm"
        />
        <div className="grid grid-cols-2 gap-3">
          <select
            value={couponForm.discountType}
            onChange={(e) =>
              setCouponForm({ ...couponForm, discountType: e.target.value as 'percentage' | 'fixed' })
            }
            className="border border-[var(--border-strong)] bg-[var(--bg)] px-3 py-2 text-xs"
          >
            <option value="percentage">Percentage (%)</option>
            <option value="fixed">Flat INR (₹)</option>
          </select>
          <input
            type="number"
            required
            min={1}
            value={couponForm.discountValue}
            onChange={(e) => setCouponForm({ ...couponForm, discountValue: Number(e.target.value) })}
            className="font-mono-tabular border border-[var(--border-strong)] bg-[var(--bg)] px-3 py-2 text-xs"
          />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="mb-1 block text-[10px] font-semibold uppercase">Min Order (₹)</label>
            <input
              type="number"
              min={0}
              value={couponForm.minOrderAmount}
              onChange={(e) => setCouponForm({ ...couponForm, minOrderAmount: Number(e.target.value) })}
              className="font-mono-tabular w-full border border-[var(--border-strong)] bg-[var(--bg)] px-3 py-2 text-xs"
            />
          </div>
          <div>
            <label className="mb-1 block text-[10px] font-semibold uppercase">Usage Limit</label>
            <input
              type="number"
              min={1}
              value={couponForm.usageLimit}
              onChange={(e) => setCouponForm({ ...couponForm, usageLimit: Number(e.target.value) })}
              className="font-mono-tabular w-full border border-[var(--border-strong)] bg-[var(--bg)] px-3 py-2 text-xs"
            />
          </div>
        </div>
        <button
          type="submit"
          className="inline-flex w-full items-center justify-center gap-1.5 bg-[var(--accent)] py-2.5 text-xs font-semibold tracking-wider text-white uppercase"
        >
          <Plus size={14} /> Add Coupon
        </button>
      </form>

      <div className="space-y-3 lg:col-span-7">
        {coupons.map((c) => (
          <div
            key={c.id}
            className="flex items-center justify-between border border-[var(--border)] bg-[var(--surface)] p-4 text-xs"
          >
            <div>
              <p className="font-mono-tabular text-sm font-bold text-[var(--text-strong)]">
                {c.code}{' '}
                <span className="font-normal text-[var(--accent)]">
                  ({c.discountType === 'percentage' ? `${c.discountValue}% OFF` : `${formatINR(c.discountValue)} OFF`})
                </span>
              </p>
              <p className="text-[var(--muted)]">
                {c.description} · Min {formatINR(c.minOrderAmount)} · Used {c.usageCount}/{c.usageLimit}
              </p>
            </div>
            <button
              type="button"
              onClick={async () => {
                await apiRequest(`/api/admin/coupons/${c.id}`, { method: 'DELETE' });
                await loadData();
              }}
              className="text-[var(--muted)] hover:text-[var(--accent)]"
            >
              <Trash2 size={15} />
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}
