import { ArrowLeft } from 'lucide-react';
import { useApp } from '../app/providers/AppProvider';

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
  const { navigate } = useApp();

  const content = {
    privacy: {
      title: 'Privacy Policy',
      updated: 'September 2026',
      sections: [
        [
          'Information We Collect',
          'We collect only the account details required to provide your personal reading library and process verified digital orders: your name, email address, order references, and saved wishlist selections.',
        ],
        [
          'Payment Security',
          'Payment transactions are verified strictly on the server. VINOTH BOOKS never stores raw credit card numbers or CVV codes on our servers.',
        ],
        [
          'Data Rights & Account Deletion',
          'You may update your profile or submit an account deletion request at any time from your Account Security dashboard. Essential billing records are retained solely as required for tax and accounting compliance.',
        ],
      ],
    },
    terms: {
      title: 'Terms & Conditions',
      updated: 'September 2026',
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
      updated: 'September 2026',
      sections: [
        [
          '14-Day Reader Guarantee',
          'Because digital editions are delivered instantly, we provide complimentary chapter samples on every title. If you experience a file defect or accidental duplicate charge, contact editorial@vinothbooks.com within 14 days of purchase.',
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
    </main>
  );
}
