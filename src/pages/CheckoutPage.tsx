import { useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  BookOpen,
  Building2,
  CheckCircle2,
  Clock,
  CreditCard,
  Lock,
  ShieldCheck,
  Smartphone,
  Tag,
  Trash2,
  XCircle,
} from 'lucide-react';
import { useApp } from '../app/providers/AppProvider';
import { apiRequest } from '../services/api/client';
import { BookCoverArtwork as BookCoverArt } from '../components/book/BookArtwork';
import { ThemeToggle } from '../components/ui/ThemeToggle';
import { formatINR, rupeesToPaise } from '../utils/currency';
import type { Order, PaymentRecord } from '../types';

declare global {
  interface Window {
    Razorpay?: new (options: Record<string, unknown>) => {
      open: () => void;
      on: (event: string, cb: (resp: Record<string, unknown>) => void) => void;
    };
  }
}

function loadRazorpayScript(): Promise<boolean> {
  return new Promise((resolve) => {
    if (window.Razorpay) {
      resolve(true);
      return;
    }
    const existing = document.querySelector<HTMLScriptElement>(
      'script[src="https://checkout.razorpay.com/v1/checkout.js"]'
    );
    if (existing) {
      existing.addEventListener('load', () => resolve(Boolean(window.Razorpay)));
      existing.addEventListener('error', () => resolve(false));
      return;
    }
    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.async = true;
    script.onload = () => resolve(Boolean(window.Razorpay));
    script.onerror = () => resolve(false);
    document.body.appendChild(script);
  });
}

interface CreatedRazorpayOrder {
  provider: 'razorpay' | 'razorpay_test_sandbox';
  mode: 'test' | 'live';
  keyId?: string;
  razorpayOrderId: string;
  orderId: string;
  orderNumber: string;
  subtotal: number;
  discountAmount: number;
  totalAmount: number;
  amountPaise: number;
  currency: 'INR';
  verificationToken?: string;
  prefill: { name: string; email: string; contact: string };
}

export function CheckoutPage() {
  const {
    user,
    cart,
    removeFromCart,
    clearCart,
    navigate,
    refreshCustomerData,
    refreshStorefront,
    notify,
  } = useApp();

  const [couponInput, setCouponInput] = useState('');
  const [appliedCoupon, setAppliedCoupon] = useState<{
    code: string;
    discountAmount: number;
    description: string;
  } | null>(null);
  const [couponBusy, setCouponBusy] = useState(false);

  const [sandboxMethod, setSandboxMethod] = useState<'UPI' | 'Card' | 'NetBanking'>('UPI');
  const [upiId, setUpiId] = useState('reader@upi');
  const [bankName, setBankName] = useState('HDFC Bank');

  const [step, setStep] = useState<'review' | 'sandbox' | 'complete'>('review');
  const [activeOrder, setActiveOrder] = useState<CreatedRazorpayOrder | null>(null);
  const [completedOrder, setCompletedOrder] = useState<Order | null>(null);
  const [completedPayment, setCompletedPayment] = useState<PaymentRecord | null>(null);

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isStaff = user ? ['owner', 'admin', 'editor', 'support'].includes(user.role) : false;
  const isApprovedMember = Boolean(user && (isStaff || user.membershipStatus === 'approved'));

  const subtotal = useMemo(
    () =>
      Number(
        cart.reduce((sum, item) => sum + (item.book.discountPrice ?? item.book.price), 0).toFixed(2)
      ),
    [cart]
  );
  const discount = appliedCoupon?.discountAmount || 0;
  const total = Math.max(0, Number((subtotal - discount).toFixed(2)));
  const totalPaise = rupeesToPaise(total);

  const handleApplyCoupon = async () => {
    if (!couponInput.trim() || cart.length === 0) return;
    setCouponBusy(true);
    setError(null);
    try {
      const res = await apiRequest<{
        valid: boolean;
        coupon: { code: string; description: string };
        discountAmount: number;
      }>('/api/checkout/validate-coupon', {
        method: 'POST',
        body: JSON.stringify({
          code: couponInput.trim(),
          bookIds: cart.map((c) => c.book.id),
        }),
      });
      setAppliedCoupon({
        code: res.coupon.code,
        discountAmount: res.discountAmount,
        description: res.coupon.description,
      });
      notify(`Coupon ${res.coupon.code} applied (-${formatINR(res.discountAmount)}).`, 'success');
    } catch (err) {
      setAppliedCoupon(null);
      setError(err instanceof Error ? err.message : 'Unable to apply coupon.');
    } finally {
      setCouponBusy(false);
    }
  };

  const handleStartPayment = async () => {
    setError(null);
    setBusy(true);
    try {
      const created = await apiRequest<CreatedRazorpayOrder>('/api/payments/razorpay/create-order', {
        method: 'POST',
        body: JSON.stringify({
          bookIds: cart.map((c) => c.book.id),
          couponCode: appliedCoupon?.code,
        }),
      });
      setActiveOrder(created);

      if (created.provider === 'razorpay' && created.keyId) {
        const scriptOk = await loadRazorpayScript();
        if (!scriptOk || !window.Razorpay) {
          throw new Error('Could not load Razorpay Checkout script. Check your network connection.');
        }

        const rzp = new window.Razorpay({
          key: created.keyId,
          amount: created.amountPaise,
          currency: 'INR',
          name: 'VINOTH BOOKS',
          description: `Order ${created.orderNumber} (${cart.length} digital edition${cart.length > 1 ? 's' : ''})`,
          order_id: created.razorpayOrderId,
          prefill: created.prefill,
          theme: { color: '#C43D30' },
          modal: {
            ondismiss: () => {
              setBusy(false);
              notify('Razorpay checkout was closed before payment completed.', 'info');
            },
          },
          handler: async (response: Record<string, string>) => {
            try {
              const verified = await apiRequest<{
                order: Order;
                payment: PaymentRecord;
                message: string;
              }>('/api/payments/razorpay/verify', {
                method: 'POST',
                body: JSON.stringify({
                  orderId: created.orderId,
                  razorpay_order_id: response.razorpay_order_id,
                  razorpay_payment_id: response.razorpay_payment_id,
                  razorpay_signature: response.razorpay_signature,
                  paymentMethod: 'Razorpay Checkout',
                }),
              });
              setCompletedOrder(verified.order);
              setCompletedPayment(verified.payment);
              clearCart();
              await Promise.all([refreshCustomerData(), refreshStorefront()]);
              setStep('complete');
              notify(verified.message, 'success');
            } catch (verifyErr) {
              setError(
                verifyErr instanceof Error
                  ? verifyErr.message
                  : 'Payment signature verification failed.'
              );
            } finally {
              setBusy(false);
            }
          },
        });

        rzp.on('payment.failed', (resp: Record<string, unknown>) => {
          const errObj = resp.error as { description?: string } | undefined;
          setError(errObj?.description || 'Payment failed in Razorpay Checkout. Please retry.');
          setBusy(false);
        });

        rzp.open();
        return;
      }

      // Razorpay Test Mode Sandbox (when live/test API keys are not yet attached in Secrets)
      setStep('sandbox');
      setBusy(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to initialize Razorpay checkout.');
      setBusy(false);
    }
  };

  const handleSandboxVerify = async (simulateFailure = false) => {
    if (!activeOrder) return;
    setError(null);
    setBusy(true);
    try {
      const methodDetail =
        sandboxMethod === 'UPI'
          ? `UPI (${upiId || 'reader@upi'})`
          : sandboxMethod === 'NetBanking'
            ? `NetBanking (${bankName})`
            : 'Card (Test Visa •••• 1111)';

      const verified = await apiRequest<{
        order: Order;
        payment: PaymentRecord;
        message: string;
      }>('/api/payments/razorpay/verify', {
        method: 'POST',
        body: JSON.stringify({
          orderId: activeOrder.orderId,
          verificationToken: activeOrder.verificationToken,
          paymentMethod: methodDetail,
          simulateFailure,
        }),
      });
      setCompletedOrder(verified.order);
      setCompletedPayment(verified.payment);
      clearCart();
      await Promise.all([refreshCustomerData(), refreshStorefront()]);
      setStep('complete');
      notify(verified.message, 'success');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Payment could not be verified.');
      if (simulateFailure) {
        await refreshCustomerData();
      }
    } finally {
      setBusy(false);
    }
  };

  if (!user) {
    return (
      <main className="relative z-10 mx-auto max-w-2xl px-5 py-24 text-center">
        <Lock size={28} className="mx-auto text-[var(--accent)]" />
        <h1 className="font-editorial mt-4 text-3xl font-semibold text-[var(--text-strong)]">
          Sign In Required for Checkout
        </h1>
        <p className="mt-2 text-sm text-[var(--muted)]">
          Purchases are permanently bound to your approved VINOTH BOOKS membership and private library.
        </p>
        <div className="mt-6 flex justify-center gap-3">
          <button
            type="button"
            onClick={() => navigate('signin')}
            className="bg-[var(--accent)] px-6 py-3 text-xs font-semibold tracking-wider text-[#FFFCF6] uppercase"
          >
            Sign In
          </button>
          <button
            type="button"
            onClick={() => navigate('signup')}
            className="border border-[var(--border-strong)] px-6 py-3 text-xs font-semibold tracking-wider text-[var(--text-strong)] uppercase"
          >
            Request Membership
          </button>
        </div>
      </main>
    );
  }

  if (!isApprovedMember) {
    return (
      <main className="relative z-10 mx-auto max-w-2xl px-5 py-20">
        <div className="border border-[var(--border-strong)] bg-[var(--surface)] p-8 text-center">
          <Clock size={32} className="mx-auto text-[var(--accent)]" />
          <h1 className="font-editorial mt-4 text-3xl font-semibold text-[var(--text-strong)]">
            {user.membershipStatus === 'pending'
              ? 'Membership Approval Pending'
              : 'Approved Membership Required'}
          </h1>
          <p className="mx-auto mt-3 max-w-lg text-sm leading-relaxed text-[var(--muted)]">
            {user.membershipStatus === 'pending'
              ? 'Your reader membership request is currently awaiting administrator review. Once approved, you can complete INR purchases via Razorpay and access your downloads.'
              : 'Your membership status does not currently allow checkout. Check your Membership Status page or contact editorial support.'}
          </p>
          <div className="mt-6 flex justify-center gap-3">
            <button
              type="button"
              onClick={() => navigate('account', { accountTab: 'membership' })}
              className="bg-[var(--accent)] px-6 py-3 text-xs font-semibold tracking-wider text-[#FFFCF6] uppercase"
            >
              View Membership Status
            </button>
            <button
              type="button"
              onClick={() => navigate('explore')}
              className="border border-[var(--border-strong)] px-6 py-3 text-xs font-semibold tracking-wider text-[var(--text-strong)] uppercase"
            >
              Continue Browsing
            </button>
          </div>
        </div>
      </main>
    );
  }

  if (step === 'complete' && completedOrder) {
    return (
      <main className="relative z-10 mx-auto max-w-2xl px-5 py-16">
        <div className="border border-[var(--border-strong)] bg-[var(--surface)] p-8 sm:p-10">
          <div className="flex items-center gap-3 text-emerald-600 dark:text-emerald-400">
            <CheckCircle2 size={26} />
            <span className="text-xs font-semibold tracking-[0.16em] uppercase">
              Payment Verified · Editions Unlocked
            </span>
          </div>

          <h1 className="font-editorial mt-3 text-4xl font-semibold text-[var(--text-strong)]">
            Thank You for Collecting with VINOTH BOOKS
          </h1>
          <p className="mt-2 text-sm text-[var(--muted)]">
            Your Razorpay INR payment was verified on the server and your editions are ready in My Library.
          </p>

          <div className="mt-6 grid grid-cols-1 gap-3 border-y border-[var(--border)] py-5 text-xs sm:grid-cols-2">
            <div>
              <span className="text-[var(--muted)]">Order Number</span>
              <p className="font-mono-tabular mt-0.5 font-semibold text-[var(--text-strong)]">
                {completedOrder.orderNumber}
              </p>
            </div>
            <div>
              <span className="text-[var(--muted)]">Total Paid (INR)</span>
              <p className="font-mono-tabular mt-0.5 font-semibold text-[var(--text-strong)]">
                {formatINR(completedOrder.totalAmount)} ({completedOrder.amountPaise} paise)
              </p>
            </div>
            <div>
              <span className="text-[var(--muted)]">Razorpay Order ID</span>
              <p className="font-mono-tabular mt-0.5 text-[var(--text-strong)]">
                {completedOrder.razorpayOrderId || completedOrder.paymentReference}
              </p>
            </div>
            <div>
              <span className="text-[var(--muted)]">Razorpay Payment ID</span>
              <p className="font-mono-tabular mt-0.5 text-[var(--text-strong)]">
                {completedPayment?.razorpayPaymentId || completedOrder.razorpayPaymentId || 'Verified'}
              </p>
            </div>
          </div>

          <div className="mt-5 space-y-2.5">
            {completedOrder.items.map((item) => (
              <div
                key={item.bookId}
                className="flex items-center justify-between border border-[var(--border)] bg-[var(--surface-elevated)] px-4 py-3 text-sm"
              >
                <div>
                  <p className="font-medium text-[var(--text-strong)]">{item.title}</p>
                  <p className="text-xs text-[var(--muted)]">
                    {item.author} · {item.fileFormat}
                  </p>
                </div>
                <span className="font-mono-tabular text-xs font-semibold text-[var(--text-strong)]">
                  {formatINR(item.finalPrice)}
                </span>
              </div>
            ))}
          </div>

          <div className="mt-7 flex flex-wrap gap-3">
            <button
              type="button"
              onClick={() => navigate('account', { accountTab: 'library' })}
              className="inline-flex flex-1 items-center justify-center gap-2 bg-[var(--accent)] px-6 py-3.5 text-xs font-semibold tracking-wider text-[#FFFCF6] uppercase"
            >
              <BookOpen size={15} />
              Open My Library
            </button>
            <button
              type="button"
              onClick={() => navigate('account', { accountTab: 'orders' })}
              className="border border-[var(--border-strong)] px-5 py-3.5 text-xs font-semibold tracking-wider text-[var(--text-strong)] uppercase"
            >
              View Invoice
            </button>
          </div>
        </div>
      </main>
    );
  }

  return (
    <main className="relative z-10 mx-auto max-w-6xl px-5 py-10 sm:px-8">
      <div className="mb-8 flex flex-wrap items-center justify-between gap-4 border-b border-[var(--border)] pb-5">
        <div>
          <button
            type="button"
            onClick={() => (step === 'sandbox' ? setStep('review') : navigate('explore'))}
            className="inline-flex items-center gap-1.5 text-xs font-semibold tracking-wider text-[var(--muted)] uppercase hover:text-[var(--text-strong)]"
          >
            <ArrowLeft size={14} />
            {step === 'sandbox' ? 'Back to Order Review' : 'Back to Catalog'}
          </button>
          <h1 className="font-editorial mt-2 text-3xl font-semibold text-[var(--text-strong)] sm:text-4xl">
            Secure Razorpay INR Checkout
          </h1>
        </div>
        <div className="flex items-center gap-3">
          <span className="inline-flex items-center gap-1.5 border border-[var(--border-strong)] bg-[var(--surface)] px-3 py-1.5 text-xs text-[var(--muted)]">
            <ShieldCheck size={14} className="text-[var(--accent)]" />
            Server-Verified INR Paise
          </span>
          <ThemeToggle compact />
        </div>
      </div>

      {cart.length === 0 ? (
        <div className="border border-[var(--border)] bg-[var(--surface)] p-12 text-center">
          <p className="font-editorial text-2xl text-[var(--text-strong)]">Your reading bag is empty</p>
          <p className="mt-2 text-sm text-[var(--muted)]">
            Select an edition from the 3D bookshelf or catalog to proceed to checkout.
          </p>
          <button
            type="button"
            onClick={() => navigate('explore')}
            className="mt-5 bg-[var(--accent)] px-6 py-3 text-xs font-semibold tracking-wider text-[#FFFCF6] uppercase"
          >
            Browse Catalog
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
          {/* Left Column: Items or Razorpay Sandbox Payment Sheet */}
          <div className="space-y-6 lg:col-span-7">
            {step === 'review' ? (
              <>
                <div className="border border-[var(--border)] bg-[var(--surface)] p-6">
                  <h2 className="font-editorial text-xl font-semibold text-[var(--text-strong)]">
                    Selected Editions ({cart.length})
                  </h2>
                  <div className="mt-4 divide-y divide-[var(--border)]">
                    {cart.map(({ book }) => {
                      const effPrice = book.discountPrice ?? book.price;
                      return (
                        <div key={book.id} className="flex items-center gap-4 py-4">
                          <div className="h-20 w-14 shrink-0 overflow-hidden border border-[var(--border)]">
                            <BookCoverArt book={book} className="h-full w-full" />
                          </div>
                          <div className="min-w-0 flex-1">
                            <p className="font-editorial truncate text-lg font-semibold text-[var(--text-strong)]">
                              {book.title}
                            </p>
                            <p className="text-xs text-[var(--muted)]">
                              {book.author} · {book.fileFormat} · {book.pages} pages
                            </p>
                          </div>
                          <div className="text-right">
                            <p className="font-mono-tabular text-sm font-semibold text-[var(--text-strong)]">
                              {formatINR(effPrice)}
                            </p>
                            <button
                              type="button"
                              onClick={() => removeFromCart(book.id)}
                              className="mt-1 inline-flex items-center gap-1 text-[11px] text-[var(--muted)] hover:text-[var(--accent)]"
                            >
                              <Trash2 size={12} />
                              Remove
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Coupon Box */}
                <div className="border border-[var(--border)] bg-[var(--surface)] p-6">
                  <div className="flex items-center gap-2 text-xs font-semibold tracking-wider text-[var(--text-strong)] uppercase">
                    <Tag size={14} className="text-[var(--accent)]" />
                    Editorial Coupon Code
                  </div>
                  <div className="mt-3 flex gap-2">
                    <input
                      type="text"
                      value={couponInput}
                      onChange={(e) => setCouponInput(e.target.value.toUpperCase())}
                      placeholder="Try VINOTH15 or FIRSTREAD"
                      className="font-mono-tabular flex-1 border border-[var(--border-strong)] bg-[var(--bg)] px-3.5 py-2.5 text-sm text-[var(--text-strong)] uppercase focus:border-[var(--accent)] focus:outline-none"
                    />
                    <button
                      type="button"
                      disabled={couponBusy}
                      onClick={handleApplyCoupon}
                      className="border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-5 py-2.5 text-xs font-semibold tracking-wider text-[var(--text-strong)] uppercase hover:border-[var(--accent)] disabled:opacity-50"
                    >
                      {couponBusy ? 'Checking...' : 'Apply'}
                    </button>
                  </div>
                  {appliedCoupon && (
                    <div className="mt-3 flex items-center justify-between border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-700 dark:text-emerald-300">
                      <span>
                        <strong>{appliedCoupon.code}</strong> — {appliedCoupon.description} (-
                        {formatINR(appliedCoupon.discountAmount)})
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setAppliedCoupon(null);
                          setCouponInput('');
                        }}
                        className="underline"
                      >
                        Remove
                      </button>
                    </div>
                  )}
                </div>
              </>
            ) : (
              /* Razorpay Test Mode Sandbox Payment Sheet */
              <div className="border border-[var(--border-strong)] bg-[var(--surface)] p-6 sm:p-7">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] pb-4">
                  <div>
                    <span className="font-mono-tabular text-[10px] font-semibold tracking-[0.18em] text-[var(--accent)] uppercase">
                      Razorpay Test Mode Sandbox · INR
                    </span>
                    <h2 className="font-editorial mt-1 text-2xl font-semibold text-[var(--text-strong)]">
                      Complete Test Payment
                    </h2>
                  </div>
                  <div className="text-right">
                    <p className="font-mono-tabular text-lg font-bold text-[var(--text-strong)]">
                      {formatINR(activeOrder?.totalAmount ?? total)}
                    </p>
                    <p className="font-mono-tabular text-[11px] text-[var(--muted)]">
                      {activeOrder?.razorpayOrderId}
                    </p>
                  </div>
                </div>

                <p className="mt-4 border border-[var(--border)] bg-[var(--surface-elevated)] p-3.5 text-xs leading-relaxed text-[var(--muted)]">
                  Live Razorpay API keys are not yet attached in server Secrets, so checkout is
                  operating in <strong className="text-[var(--text-strong)]">Razorpay Test Mode</strong>{' '}
                  with server-side HMAC-SHA256 signature verification and exact integer paise (
                  <span className="font-mono-tabular">{activeOrder?.amountPaise ?? totalPaise}</span>{' '}
                  paise).
                </p>

                {/* Payment Method Selector */}
                <div className="mt-5 grid grid-cols-3 gap-2.5">
                  {(
                    [
                      { id: 'UPI', label: 'UPI / QR', icon: Smartphone },
                      { id: 'Card', label: 'Debit / Credit', icon: CreditCard },
                      { id: 'NetBanking', label: 'NetBanking', icon: Building2 },
                    ] as const
                  ).map((m) => {
                    const Icon = m.icon;
                    const active = sandboxMethod === m.id;
                    return (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => setSandboxMethod(m.id)}
                        className={`flex flex-col items-center gap-1.5 border p-3.5 text-xs font-semibold transition-colors ${
                          active
                            ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                            : 'border-[var(--border)] bg-[var(--bg)] text-[var(--muted)] hover:text-[var(--text-strong)]'
                        }`}
                      >
                        <Icon size={17} />
                        {m.label}
                      </button>
                    );
                  })}
                </div>

                <div className="mt-5 space-y-3 border border-[var(--border)] bg-[var(--bg)] p-4">
                  {sandboxMethod === 'UPI' && (
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-[var(--text-strong)]">
                        Test UPI ID
                      </label>
                      <input
                        type="text"
                        value={upiId}
                        onChange={(e) => setUpiId(e.target.value)}
                        className="font-mono-tabular w-full border border-[var(--border-strong)] bg-[var(--surface)] px-3 py-2 text-sm text-[var(--text-strong)]"
                      />
                    </div>
                  )}
                  {sandboxMethod === 'Card' && (
                    <div className="text-xs text-[var(--muted)]">
                      <p className="font-semibold text-[var(--text-strong)]">Razorpay Test Visa Card</p>
                      <p className="font-mono-tabular mt-1">4111 •••• •••• 1111 · Exp 12/29 · CVV 123</p>
                    </div>
                  )}
                  {sandboxMethod === 'NetBanking' && (
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-[var(--text-strong)]">
                        Select Indian Bank (Test)
                      </label>
                      <select
                        value={bankName}
                        onChange={(e) => setBankName(e.target.value)}
                        className="w-full border border-[var(--border-strong)] bg-[var(--surface)] px-3 py-2 text-sm text-[var(--text-strong)]"
                      >
                        <option value="HDFC Bank">HDFC Bank</option>
                        <option value="ICICI Bank">ICICI Bank</option>
                        <option value="State Bank of India">State Bank of India</option>
                        <option value="Axis Bank">Axis Bank</option>
                      </select>
                    </div>
                  )}
                </div>

                <div className="mt-6 flex flex-col gap-3 sm:flex-row">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleSandboxVerify(false)}
                    className="flex-1 bg-[var(--accent)] py-3.5 text-xs font-semibold tracking-[0.14em] text-[#FFFCF6] uppercase transition-colors hover:bg-[var(--accent-hover)] disabled:opacity-50"
                  >
                    {busy
                      ? 'Verifying Signature...'
                      : `Pay ${formatINR(activeOrder?.totalAmount ?? total)} (Verify Test Payment)`}
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleSandboxVerify(true)}
                    className="inline-flex items-center justify-center gap-1.5 border border-[var(--border-strong)] px-4 py-3.5 text-xs font-semibold tracking-wider text-[var(--muted)] uppercase hover:border-[var(--accent)] hover:text-[var(--accent)] disabled:opacity-50"
                  >
                    <XCircle size={14} />
                    Simulate Failure
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Right Column: Order Summary */}
          <aside className="lg:col-span-5">
            <div className="sticky top-24 border border-[var(--border-strong)] bg-[var(--surface)] p-6">
              <h2 className="font-editorial text-xl font-semibold text-[var(--text-strong)]">
                Order Summary
              </h2>
              <div className="mt-4 space-y-2.5 border-b border-[var(--border)] pb-4 text-sm">
                <div className="flex justify-between text-[var(--muted)]">
                  <span>Member</span>
                  <span className="font-medium text-[var(--text-strong)]">{user.name}</span>
                </div>
                <div className="flex justify-between text-[var(--muted)]">
                  <span>Subtotal</span>
                  <span className="font-mono-tabular text-[var(--text-strong)]">
                    {formatINR(subtotal)}
                  </span>
                </div>
                {discount > 0 && (
                  <div className="flex justify-between text-emerald-600 dark:text-emerald-400">
                    <span>Coupon ({appliedCoupon?.code})</span>
                    <span className="font-mono-tabular">-{formatINR(discount)}</span>
                  </div>
                )}
                <div className="flex justify-between text-[var(--muted)]">
                  <span>Digital Delivery</span>
                  <span className="text-[var(--text-strong)]">Instant (DRM-Free)</span>
                </div>
              </div>

              <div className="mt-4 flex items-baseline justify-between">
                <span className="text-sm font-semibold text-[var(--text-strong)]">Total Payable</span>
                <div className="text-right">
                  <span className="font-mono-tabular text-2xl font-bold text-[var(--text-strong)]">
                    {formatINR(total)}
                  </span>
                  <p className="font-mono-tabular text-[11px] text-[var(--muted)]">
                    INR · {totalPaise.toLocaleString('en-IN')} paise
                  </p>
                </div>
              </div>

              {error && (
                <div className="mt-4 flex items-start gap-2 border border-[var(--accent)]/40 bg-[var(--accent-soft)] p-3 text-xs text-[var(--accent)]">
                  <AlertCircle size={15} className="mt-0.5 shrink-0" />
                  <span>{error}</span>
                </div>
              )}

              {step === 'review' && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleStartPayment}
                  className="mt-6 flex w-full items-center justify-center gap-2 bg-[var(--accent)] py-4 text-xs font-semibold tracking-[0.14em] text-[#FFFCF6] uppercase transition-colors hover:bg-[var(--accent-hover)] disabled:opacity-50"
                >
                  <Lock size={14} />
                  {busy ? 'Creating Razorpay Order...' : `Proceed to Pay ${formatINR(total)}`}
                </button>
              )}

              <p className="mt-4 text-center text-[11px] leading-relaxed text-[var(--muted)]">
                Prices are calculated strictly on the server in Indian Rupees (INR). Access to
                protected PDF/EPUB files unlocks only after cryptographic payment verification.
              </p>
            </div>
          </aside>
        </div>
      )}
    </main>
  );
}
