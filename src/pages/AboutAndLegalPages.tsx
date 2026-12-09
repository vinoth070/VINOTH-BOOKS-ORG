import React, { useState } from 'react';
import { ArrowLeft, CheckCircle2, ShieldAlert, Trash2 } from 'lucide-react';
import { useApp } from '../app/providers/AppProvider';
import { apiRequest } from '../services/api/client';

export function AboutPage() {
  const { navigate, books, categories } = useApp();

  return (
    <main className="relative z-10 mx-auto max-w-4xl px-5 py-16 sm:px-8">
      <p className="text-xs font-semibold tracking-[0.2em] text-[var(--accent)] uppercase">
        About Vinoth Books
      </p>
      <h1 className="font-editorial mt-3 text-4xl font-semibold text-[var(--text-strong)] sm:text-6xl text-balance">
        An independent digital publishing house built for unhurried readers.
      </h1>
      <p className="mt-6 text-base leading-8 text-[var(--muted)]">
        VINOTH BOOKS was conceived around a simple conviction: digital editions deserve the same editorial restraint, cover craft, and sense of permanence as fine physical paperbacks. Every volume in our catalog is curated directly, presented on our signature tactile 3D shelf, and delivered DRM-free to your personal library.
      </p>

      <div className="mt-12 grid grid-cols-1 gap-8 border-y border-[var(--border)] py-8 sm:grid-cols-3">
        <div>
          <p className="font-mono-tabular text-3xl font-semibold text-[var(--text-strong)]">
            {books.length}
          </p>
          <p className="mt-1 text-xs text-[var(--muted)]">Published Digital Editions</p>
        </div>
        <div>
          <p className="font-mono-tabular text-3xl font-semibold text-[var(--text-strong)]">
            {categories.length}
          </p>
          <p className="mt-1 text-xs text-[var(--muted)]">Curated Editorial Disciplines</p>
        </div>
        <div>
          <p className="font-mono-tabular text-3xl font-semibold text-[var(--text-strong)]">
            100%
          </p>
          <p className="mt-1 text-xs text-[var(--muted)]">DRM-Free EPUB &amp; Archival PDF</p>
        </div>
      </div>

      <div className="mt-12 space-y-6 text-sm leading-7 text-[var(--text)]">
        <h2 className="font-editorial text-2xl font-semibold text-[var(--text-strong)]">
          Our Editorial Philosophy
        </h2>
        <p className="text-[var(--muted)]">
          Rather than overwhelming readers with millions of unvetted listings, VINOTH BOOKS focuses on a focused, living shelf spanning literary fiction, computational thinking, architecture of ideas, and personal clarity. When you purchase an edition, ownership is verified server-side and linked permanently to your account.
        </p>
      </div>

      <div className="mt-10 flex flex-wrap gap-3">
        <button
          type="button"
          onClick={() => navigate('home')}
          className="bg-[var(--accent)] px-6 py-3 text-xs font-semibold tracking-[0.14em] text-[#FFFCF6] uppercase hover:bg-[var(--accent-hover)]"
        >
          Visit the 3D Bookshelf
        </button>
        <button
          type="button"
          onClick={() => navigate('explore')}
          className="border border-[var(--border-strong)] px-6 py-3 text-xs font-semibold tracking-[0.14em] text-[var(--text)] uppercase hover:border-[var(--accent)]"
        >
          Browse Catalog
        </button>
      </div>
    </main>
  );
}

export function LegalPage({ type }: { type: 'privacy' | 'terms' | 'refund' }) {
  const { navigate, homepage } = useApp();
  const contactEmail = homepage?.contactEmail || 'editorial@vinothbooks.com';

  const content = {
    privacy: {
      title: 'Privacy Policy',
      updated: 'December 2026',
      sections: [
        [
          '1. Information We Collect',
          'When you register or sign in to VINOTH BOOKS (using email/password or Google Sign-In via Firebase Authentication), we collect your display name, email address, authentication provider identifier, optional profile photo URL, and membership standing. As you use the reading room and bookstore, we store your purchased/complimentary digital library records, reading progress, saved wishlists, bookmarked favorites, optional Book Creator applications, and Help & Support correspondence.',
        ],
        [
          '2. Infrastructure, Database & Third-Party Processors',
          'VINOTH BOOKS runs on HTTPS-encrypted Render web infrastructure. Application account, catalog, library, and order records are persisted in our PostgreSQL database hosted on Supabase. Google Sign-In authentication tokens are verified through Firebase Authentication (Google LLC). INR web payments are processed by Razorpay Software Private Limited, and all payment signatures and webhooks are verified strictly on our server—VINOTH BOOKS never stores raw card numbers, UPI PINs, or CVV codes. Default cinematic intro media is served directly from our own domain; if an administrator configures an external HTTPS intro audio or logo URL, your browser fetches that media directly from the configured HTTPS host.',
        ],
        [
          '3. How We Use & Protect Your Data',
          'We use your information exclusively to authenticate your sessions (using signed HttpOnly session cookies), deliver purchased DRM-free PDF/EPUB editions via short-lived ownership-verified download tokens, sync your reading progress and bookmarks, prevent fraud, and respond to support requests. All data in transit is encrypted over TLS/HTTPS. We do not sell your personal information and do not embed third-party advertising SDKs or behavioral ad trackers.',
        ],
        [
          '4. Data Retention & Legal Accounting Obligations',
          'Personal profile fields, wishlists, favorites, and reading progress are kept while your account remains active and are erased upon verified account deletion. Essential invoice, order, and payment reference records (order numbers, timestamps, INR totals, and Razorpay transaction references) are retained solely as required to satisfy Indian tax, accounting, anti-fraud, and financial audit obligations.',
        ],
        [
          '5. Account Deletion & Your Privacy Rights',
          `Signed-in readers can permanently close their account and erase personal profile and preference data directly inside Account → Security → Delete Account. Readers who cannot sign in (or who have uninstalled the app) can submit a deletion request anytime without logging in on our dedicated Account Deletion page (/account-deletion) or by emailing ${contactEmail}.`,
        ],
      ],
    },
    terms: {
      title: 'Terms & Conditions',
      updated: 'December 2026',
      sections: [
        [
          'Digital Edition License',
          'Each verified purchase grants you a personal, non-exclusive, perpetual license to read and download the ebook across your personal reading devices.',
        ],
        [
          'Account Integrity',
          'You are responsible for safeguarding your account credentials. Protected download links are short-lived and bound strictly to verified library ownership.',
        ],
        [
          'Catalog Updates & Pricing',
          'Prices and promotional codes are validated on the server at checkout. Published editions remain accessible in your library even if later archived from public sale.',
        ],
      ],
    },
    refund: {
      title: 'Digital Refund Policy',
      updated: 'December 2026',
      sections: [
        [
          '14-Day Reader Guarantee',
          `Because digital editions are delivered instantly, we provide complimentary chapter samples on every title. If you experience a file defect or accidental duplicate charge, contact ${contactEmail} within 14 days of purchase.`,
        ],
        [
          'Verified Refund Processing',
          'Approved refunds are processed through the original payment provider and recorded in our audited transaction ledger. Upon refund completion, digital download access for the refunded order is revoked.',
        ],
      ],
    },
  }[type];

  return (
    <main className="relative z-10 mx-auto max-w-3xl px-5 py-14 sm:px-8">
      <button
        type="button"
        onClick={() => navigate('home')}
        className="inline-flex items-center gap-2 text-xs font-semibold tracking-wider text-[var(--muted)] uppercase hover:text-[var(--text-strong)]"
      >
        <ArrowLeft size={14} />
        Back to Storefront
      </button>
      <h1 className="font-editorial mt-6 text-4xl font-semibold text-[var(--text-strong)]">
        {content.title}
      </h1>
      <p className="mt-2 font-mono-tabular text-xs text-[var(--muted)]">
        Last updated {content.updated} · VINOTH BOOKS
      </p>

      <div className="mt-10 space-y-8 border-t border-[var(--border)] pt-8">
        {content.sections.map(([heading, body]) => (
          <section key={heading}>
            <h2 className="font-editorial text-2xl font-semibold text-[var(--text-strong)]">
              {heading}
            </h2>
            <p className="mt-2 text-sm leading-7 text-[var(--muted)]">{body}</p>
          </section>
        ))}
      </div>

      {type === 'privacy' && (
        <div className="mt-10 border border-[var(--border-strong)] bg-[var(--surface)] p-6">
          <h2 className="font-editorial text-xl font-semibold text-[var(--text-strong)]">
            Need to Delete Your Account or Personal Data?
          </h2>
          <p className="mt-1.5 text-sm leading-relaxed text-[var(--muted)]">
            Visit our dedicated Account Deletion page to delete your account directly or submit a web deletion request without signing in.
          </p>
          <div className="mt-4 flex flex-wrap gap-3">
            <button
              type="button"
              onClick={() => navigate('account-deletion')}
              className="inline-flex items-center gap-2 bg-[var(--accent)] px-5 py-2.5 text-xs font-semibold tracking-wider text-[#FFFCF6] uppercase hover:bg-[var(--accent-hover)]"
            >
              <Trash2 size={14} />
              Account Deletion &amp; Data Rights
            </button>
            <a
              href={`mailto:${contactEmail}`}
              className="border border-[var(--border-strong)] px-5 py-2.5 text-xs font-semibold tracking-wider text-[var(--text-strong)] uppercase hover:border-[var(--accent)]"
            >
              Email {contactEmail}
            </a>
          </div>
        </div>
      )}
    </main>
  );
}

export function AccountDeletionPage() {
  const { navigate, user, homepage, notify } = useApp();
  const contactEmail = homepage?.contactEmail || 'editorial@vinothbooks.com';

  const [email, setEmail] = useState(user?.email || '');
  const [reason, setReason] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submittedMessage, setSubmittedMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const handlePublicRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setSubmitting(true);
    try {
      const res = await apiRequest<{ ok: boolean; message: string }>(
        '/api/public/account-deletion-request',
        {
          method: 'POST',
          body: {
            email: email.trim(),
            reason: reason.trim() || undefined,
          },
        }
      );
      setSubmittedMessage(res.message);
      setReason('');
      notify('Account deletion request submitted.', 'success');
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Unable to submit account deletion request right now.';
      setErrorMessage(msg);
      notify(msg, 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main className="relative z-10 mx-auto max-w-3xl px-5 py-14 sm:px-8">
      <button
        type="button"
        onClick={() => navigate('home')}
        className="inline-flex items-center gap-2 text-xs font-semibold tracking-wider text-[var(--muted)] uppercase hover:text-[var(--text-strong)]"
      >
        <ArrowLeft size={14} />
        Back to Storefront
      </button>

      <p className="mt-6 text-xs font-semibold tracking-[0.2em] text-[var(--accent)] uppercase">
        VINOTH BOOKS · Privacy &amp; Data Deletion
      </p>
      <h1 className="font-editorial mt-2 text-4xl font-semibold text-[var(--text-strong)]">
        Account &amp; Data Deletion
      </h1>
      <p className="mt-3 text-sm leading-7 text-[var(--muted)]">
        You can permanently close your VINOTH BOOKS reader account either directly inside your Account Security settings or by submitting the web request form below without signing in.
      </p>

      {/* Signed-in immediate option */}
      {user && (
        <section className="mt-8 border border-[var(--accent)]/40 bg-[var(--accent-soft)] p-6">
          <h2 className="font-editorial text-2xl font-semibold text-[var(--text-strong)]">
            You Are Currently Signed In ({user.email})
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-[var(--text)]">
            For immediate self-service account closure, open your Account Security dashboard and confirm deletion there.
          </p>
          <button
            type="button"
            onClick={() => navigate('account', { accountTab: 'security' })}
            className="mt-4 inline-flex items-center gap-2 bg-[var(--accent)] px-5 py-2.5 text-xs font-semibold tracking-wider text-[#FFFCF6] uppercase hover:bg-[var(--accent-hover)]"
          >
            <Trash2 size={14} />
            Open Account Security Settings
          </button>
        </section>
      )}

      {/* What gets deleted vs retained */}
      <section className="mt-8 grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div className="border border-[var(--border)] bg-[var(--surface)] p-5">
          <h2 className="text-xs font-semibold tracking-[0.14em] text-[var(--text-strong)] uppercase">
            Data Deleted Immediately / Upon Verification
          </h2>
          <ul className="mt-3 space-y-2 text-xs leading-6 text-[var(--muted)]">
            <li>• Active login access, session cookies, and stored password hashes</li>
            <li>• Optional profile photo URL, phone number, and support notes</li>
            <li>• Saved wishlist items and bookmarked Favorites</li>
            <li>• Reading room progress markers and pending membership requests</li>
          </ul>
        </div>

        <div className="border border-[var(--border)] bg-[var(--surface)] p-5">
          <h2 className="text-xs font-semibold tracking-[0.14em] text-[var(--text-strong)] uppercase">
            Records Retained for Legal Compliance
          </h2>
          <ul className="mt-3 space-y-2 text-xs leading-6 text-[var(--muted)]">
            <li>• Completed INR order receipts and Razorpay transaction references required for Indian tax, GST/accounting, and financial audit compliance</li>
            <li>• Security and deletion audit log timestamps confirming your request was honored</li>
          </ul>
        </div>
      </section>

      {/* Public Web Deletion Request Form (No login required) */}
      <section className="mt-8 border border-[var(--border-strong)] bg-[var(--surface)] p-6 sm:p-8">
        <h2 className="font-editorial text-2xl font-semibold text-[var(--text-strong)]">
          Request Account Deletion via Web (No Login Required)
        </h2>
        <p className="mt-2 text-xs leading-relaxed text-[var(--muted)]">
          If you have uninstalled the app or can no longer sign in, submit the email address registered with VINOTH BOOKS below. We verify ownership and process verified web requests within 7 business days.
        </p>

        {submittedMessage ? (
          <div className="mt-6 flex items-start gap-3 border border-emerald-500/35 bg-emerald-500/10 p-4 text-sm text-[var(--text)]">
            <CheckCircle2 size={18} className="mt-0.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
            <div>
              <p className="font-semibold text-[var(--text-strong)]">Request Received</p>
              <p className="mt-1 text-xs leading-6 text-[var(--muted)]">{submittedMessage}</p>
            </div>
          </div>
        ) : (
          <form onSubmit={handlePublicRequest} className="mt-6 space-y-4">
            <div>
              <label
                htmlFor="deletion-request-email"
                className="mb-1.5 block text-xs font-semibold tracking-wider text-[var(--text-strong)] uppercase"
              >
                Registered Account Email *
              </label>
              <input
                id="deletion-request-email"
                type="email"
                required
                maxLength={160}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="reader@example.com"
                className="w-full border border-[var(--border-strong)] bg-[var(--bg)] px-3.5 py-2.5 text-sm text-[var(--text-strong)] focus:border-[var(--accent)] focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="deletion-request-reason"
                className="mb-1.5 block text-xs font-semibold tracking-wider text-[var(--text-strong)] uppercase"
              >
                Optional Note (Max 400 characters)
              </label>
              <textarea
                id="deletion-request-reason"
                rows={3}
                maxLength={400}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Optional reason or additional context for our privacy team..."
                className="w-full border border-[var(--border-strong)] bg-[var(--bg)] px-3.5 py-2.5 text-sm text-[var(--text-strong)] focus:border-[var(--accent)] focus:outline-none"
              />
            </div>

            {errorMessage && (
              <div className="flex items-start gap-2 border border-red-500/35 bg-red-500/10 p-3 text-xs text-red-700 dark:text-red-300">
                <ShieldAlert size={15} className="mt-0.5 shrink-0" />
                <span>{errorMessage}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-2 bg-[var(--accent)] px-6 py-3 text-xs font-semibold tracking-wider text-[#FFFCF6] uppercase hover:bg-[var(--accent-hover)] disabled:opacity-50"
            >
              <Trash2 size={14} />
              {submitting ? 'Submitting Request...' : 'Submit Account Deletion Request'}
            </button>
          </form>
        )}
      </section>

      {/* Google Sign-In revocation & direct contact */}
      <section className="mt-8 border-t border-[var(--border)] pt-6 text-xs leading-6 text-[var(--muted)]">
        <p className="font-semibold text-[var(--text-strong)]">
          Signed in with Google?
        </p>
        <p className="mt-1">
          In addition to closing your VINOTH BOOKS account, you can revoke Google Sign-In access at any time from your Google Account settings under Security → Third-party apps &amp; services.
        </p>
        <p className="mt-3">
          Privacy contact:{' '}
          <a
            href={`mailto:${contactEmail}`}
            className="font-mono-tabular text-[var(--text-strong)] underline hover:text-[var(--accent)]"
          >
            {contactEmail}
          </a>{' '}
          ·{' '}
          <button
            type="button"
            onClick={() => navigate('legal-privacy')}
            className="text-[var(--text-strong)] underline hover:text-[var(--accent)]"
          >
            Read full Privacy Policy
          </button>
        </p>
      </section>
    </main>
  );
}

