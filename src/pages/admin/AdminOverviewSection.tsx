import { useEffect, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  BookOpen,
  Clock,
  Download,
  IndianRupee,
  RefreshCw,
  RotateCcw,
  TrendingUp,
  UserCheck,
  Users,
} from 'lucide-react';
import { apiRequest } from '../../services/api/client';
import { formatINR } from '../../utils/currency';
import type { AnalyticsOverview } from '../../types';

const PIE_COLORS = ['#2D8A61', '#C43D30', '#D49A3A', '#6D655E', '#3A6B8A'];

export function AdminOverviewSection({
  mode,
  onNavigateSection,
}: {
  mode: 'overview' | 'analytics';
  onNavigateSection: (section: string) => void;
}) {
  const [range, setRange] = useState<'weekly' | 'monthly' | 'yearly'>('monthly');
  const [data, setData] = useState<AnalyticsOverview | null>(null);
  const [loading, setLoading] = useState(true);

  const load = async (nextRange: 'weekly' | 'monthly' | 'yearly') => {
    setLoading(true);
    try {
      const res = await apiRequest<AnalyticsOverview>(`/api/admin/analytics?range=${nextRange}`);
      setData(res);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load(range);
  }, [range]);

  if (loading && !data) {
    return (
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {Array.from({ length: 8 }).map((_, i) => (
          <div key={i} className="h-28 animate-pulse border border-[var(--border)] bg-[var(--surface)]" />
        ))}
      </div>
    );
  }

  if (!data) {
    return (
      <div className="border border-[var(--border)] bg-[var(--surface)] p-8 text-center text-sm text-[var(--muted)]">
        Unable to load analytics data.
      </div>
    );
  }

  const { kpis } = data;

  const kpiCards = [
    {
      label: 'Total Revenue (INR)',
      value: formatINR(kpis.totalRevenue),
      sub: `Today: ${formatINR(kpis.todaySales)}`,
      icon: IndianRupee,
      action: () => onNavigateSection('payments'),
    },
    {
      label: 'Paid Orders',
      value: String(kpis.successfulPayments),
      sub: `Total orders: ${kpis.totalOrders} · Conv. ${kpis.conversionRate}%`,
      icon: TrendingUp,
      action: () => onNavigateSection('orders'),
    },
    {
      label: 'Pending Payments',
      value: formatINR(kpis.pendingPaymentsAmount),
      sub: `${kpis.pendingPayments} pending · ${kpis.failedPayments} failed`,
      icon: Clock,
      action: () => onNavigateSection('payments'),
    },
    {
      label: 'Refunds Issued',
      value: formatINR(kpis.refundedAmount),
      sub: `${kpis.refundsCount} refunded transaction${kpis.refundsCount === 1 ? '' : 's'}`,
      icon: RotateCcw,
      action: () => onNavigateSection('payments'),
    },
    {
      label: 'Pending Memberships',
      value: String(kpis.pendingMemberships),
      sub: `${kpis.approvedMemberships} approved · ${kpis.suspendedMemberships} suspended`,
      icon: UserCheck,
      highlight: kpis.pendingMemberships > 0,
      action: () => onNavigateSection('membership'),
    },
    {
      label: 'Total Members',
      value: String(kpis.totalCustomers),
      sub: 'Registered & invited readers',
      icon: Users,
      action: () => onNavigateSection('customers'),
    },
    {
      label: 'Catalog Editions',
      value: `${kpis.publishedBooks} / ${kpis.totalBooks}`,
      sub: `${kpis.publishedBooks} live · ${kpis.draftBooks} drafts`,
      icon: BookOpen,
      action: () => onNavigateSection('books'),
    },
    {
      label: 'Protected Downloads',
      value: String(kpis.totalDownloads),
      sub: 'Verified member PDF/EPUB deliveries',
      icon: Download,
      action: () => onNavigateSection('storage'),
    },
  ];

  return (
    <div className="space-y-8">
      {/* Range & Refresh Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-xs text-[var(--muted)]">
            {mode === 'overview'
              ? 'Live store KPIs, Razorpay INR revenue, membership approvals, and catalog performance.'
              : 'Detailed revenue velocity, payment distribution, membership growth, and bestseller charts in INR.'}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <div className="inline-flex border border-[var(--border-strong)] bg-[var(--surface)]">
            {(['weekly', 'monthly', 'yearly'] as const).map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => setRange(r)}
                className={`px-3 py-1.5 text-xs font-semibold tracking-wider uppercase transition-colors ${
                  range === r
                    ? 'bg-[var(--accent)] text-[#FFFCF6]'
                    : 'text-[var(--muted)] hover:text-[var(--text-strong)]'
                }`}
              >
                {r}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => void load(range)}
            className="flex h-8 w-8 items-center justify-center border border-[var(--border-strong)] bg-[var(--surface)] text-[var(--muted)] hover:text-[var(--text-strong)]"
            aria-label="Refresh analytics"
          >
            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
          </button>
        </div>
      </div>

      {/* KPI Grid */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {kpiCards.map((card) => {
          const Icon = card.icon;
          return (
            <button
              key={card.label}
              type="button"
              onClick={card.action}
              className={`border p-5 text-left transition-colors ${
                card.highlight
                  ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
                  : 'border-[var(--border)] bg-[var(--surface)] hover:border-[var(--border-strong)]'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold tracking-wider text-[var(--muted)] uppercase">
                  {card.label}
                </span>
                <Icon size={16} className="text-[var(--accent)]" />
              </div>
              <p className="font-mono-tabular mt-2.5 text-2xl font-bold text-[var(--text-strong)]">
                {card.value}
              </p>
              <p className="mt-1 text-xs text-[var(--muted)]">{card.sub}</p>
            </button>
          );
        })}
      </div>

      {/* Primary Charts Row */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="border border-[var(--border)] bg-[var(--surface)] p-5 lg:col-span-8">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="font-editorial text-xl font-semibold text-[var(--text-strong)]">
              INR Revenue &amp; Order Velocity
            </h2>
            <span className="font-mono-tabular text-xs text-[var(--muted)] uppercase">
              {range}
            </span>
          </div>
          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={data.revenueSeries}>
                <defs>
                  <linearGradient id="vbRevenueGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#C43D30" stopOpacity={0.35} />
                    <stop offset="95%" stopColor="#C43D30" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(128,120,112,0.18)" />
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: 'var(--muted)' }} />
                <YAxis
                  tick={{ fontSize: 11, fill: 'var(--muted)' }}
                  tickFormatter={(v) => `₹${v}`}
                />
                <Tooltip
                  formatter={(value: unknown) => [formatINR(Number(value || 0)), 'Revenue']}
                  contentStyle={{
                    backgroundColor: 'var(--surface)',
                    borderColor: 'var(--border-strong)',
                    fontSize: '12px',
                  }}
                />
                <Area
                  type="monotone"
                  dataKey="revenue"
                  stroke="#C43D30"
                  strokeWidth={2}
                  fill="url(#vbRevenueGrad)"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="border border-[var(--border)] bg-[var(--surface)] p-5 lg:col-span-4">
          <h2 className="font-editorial mb-4 text-xl font-semibold text-[var(--text-strong)]">
            Payment &amp; Membership Split
          </h2>
          <div className="h-52 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={
                    data.membershipDistribution.some((m) => m.count > 0)
                      ? data.membershipDistribution
                      : [{ status: 'No members yet', count: 1 }]
                  }
                  dataKey="count"
                  nameKey="status"
                  cx="50%"
                  cy="50%"
                  innerRadius={45}
                  outerRadius={76}
                  paddingAngle={3}
                >
                  {data.membershipDistribution.map((_, idx) => (
                    <Cell key={idx} fill={PIE_COLORS[idx % PIE_COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip />
              </PieChart>
            </ResponsiveContainer>
          </div>
          <div className="mt-3 grid grid-cols-2 gap-2 text-xs">
            {data.membershipDistribution.map((m, idx) => (
              <div key={m.status} className="flex items-center justify-between border border-[var(--border)] px-2.5 py-1.5">
                <span className="flex items-center gap-1.5 capitalize text-[var(--muted)]">
                  <span
                    className="h-2 w-2 rounded-full"
                    style={{ backgroundColor: PIE_COLORS[idx % PIE_COLORS.length] }}
                  />
                  {m.status}
                </span>
                <span className="font-mono-tabular font-semibold text-[var(--text-strong)]">
                  {m.count}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Top Books & Category Performance */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="border border-[var(--border)] bg-[var(--surface)] p-5 lg:col-span-6">
          <h2 className="font-editorial mb-4 text-xl font-semibold text-[var(--text-strong)]">
            Top Performing Editions (INR)
          </h2>
          <div className="space-y-3">
            {data.topBooks.slice(0, 6).map((b, i) => (
              <div
                key={b.bookId}
                className="flex items-center justify-between border border-[var(--border)] bg-[var(--surface-elevated)] px-3.5 py-2.5 text-xs"
              >
                <div className="min-w-0 pr-3">
                  <p className="truncate font-semibold text-[var(--text-strong)]">
                    {i + 1}. {b.title}
                  </p>
                  <p className="text-[var(--muted)]">
                    {b.author} · {b.sales} copies
                  </p>
                </div>
                <span className="font-mono-tabular shrink-0 font-semibold text-[var(--accent)]">
                  {formatINR(b.revenue)}
                </span>
              </div>
            ))}
          </div>
        </div>

        <div className="border border-[var(--border)] bg-[var(--surface)] p-5 lg:col-span-6">
          <h2 className="font-editorial mb-4 text-xl font-semibold text-[var(--text-strong)]">
            Category Revenue Breakdown
          </h2>
          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.categoryPerformance}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(128,120,112,0.18)" />
                <XAxis dataKey="category" tick={{ fontSize: 10, fill: 'var(--muted)' }} />
                <YAxis tick={{ fontSize: 11, fill: 'var(--muted)' }} tickFormatter={(v) => `₹${v}`} />
                <Tooltip
                  formatter={(value: unknown) => [formatINR(Number(value || 0)), 'Revenue']}
                  contentStyle={{
                    backgroundColor: 'var(--surface)',
                    borderColor: 'var(--border-strong)',
                    fontSize: '12px',
                  }}
                />
                <Bar dataKey="revenue" fill="#C43D30" radius={[2, 2, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>
    </div>
  );
}
