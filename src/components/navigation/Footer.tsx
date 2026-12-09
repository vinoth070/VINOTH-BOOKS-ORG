import { useApp } from '../../app/providers/AppProvider';

export function Footer() {
  const { homepage, navigate, user } = useApp();
  const year = new Date().getFullYear();

  return (
    <footer className="relative z-10 mt-24 border-t border-[var(--border)] bg-[var(--surface)] text-[var(--text)]">
      <div className="mx-auto max-w-7xl px-5 py-16 sm:px-8">
        <div className="grid grid-cols-1 gap-12 md:grid-cols-12">
          <div className="md:col-span-5">
            <span className="font-editorial text-2xl font-bold tracking-[0.14em] text-[var(--text-strong)] uppercase">
              VINOTH BOOKS
            </span>
            <p className="mt-4 max-w-sm text-sm leading-relaxed text-[var(--muted)]">
              {homepage?.footerDescription ||
                'An independent digital publishing house crafting collectible electronic editions for deliberate readers worldwide.'}
            </p>
            <p className="mt-5 font-mono-tabular text-xs text-[var(--muted)]">
              {homepage?.contactEmail || 'editorial@vinothbooks.com'}
            </p>
          </div>

          <div className="md:col-span-2">
            <h3 className="text-xs font-semibold tracking-[0.14em] text-[var(--text-strong)] uppercase">
              Explore
            </h3>
            <ul className="mt-4 space-y-2.5 text-sm text-[var(--muted)]">
              <li>
                <button onClick={() => navigate('home')} className="hover:text-[var(--text-strong)]">
                  3D Bookshelf
                </button>
              </li>
              <li>
                <button onClick={() => navigate('explore')} className="hover:text-[var(--text-strong)]">
                  Full Catalog
                </button>
              </li>
              <li>
                <button onClick={() => navigate('about')} className="hover:text-[var(--text-strong)]">
                  Publishing House
                </button>
              </li>
              <li>
                <button
                  onClick={() => navigate(user ? 'account' : 'signin', { accountTab: 'library' })}
                  className="hover:text-[var(--text-strong)]"
                >
                  My Library
                </button>
              </li>
            </ul>
          </div>

          <div className="md:col-span-3">
            <h3 className="text-xs font-semibold tracking-[0.14em] text-[var(--text-strong)] uppercase">
              Reader Policies
            </h3>
            <ul className="mt-4 space-y-2.5 text-sm text-[var(--muted)]">
              <li>
                <button onClick={() => navigate('legal-privacy')} className="hover:text-[var(--text-strong)]">
                  Privacy Policy
                </button>
              </li>
              <li>
                <button onClick={() => navigate('legal-terms')} className="hover:text-[var(--text-strong)]">
                  Terms &amp; Conditions
                </button>
              </li>
              <li>
                <button onClick={() => navigate('legal-refund')} className="hover:text-[var(--text-strong)]">
                  Digital Refund Policy
                </button>
              </li>
              <li>
                <button onClick={() => navigate('account-deletion')} className="hover:text-[var(--text-strong)]">
                  Account Deletion
                </button>
              </li>
            </ul>
          </div>

          <div className="md:col-span-2">
            <h3 className="text-xs font-semibold tracking-[0.14em] text-[var(--text-strong)] uppercase">
              Publishing Studio
            </h3>
            <ul className="mt-4 space-y-2.5 text-sm text-[var(--muted)]">
              <li>
                <button
                  onClick={() =>
                    navigate(
                      user && ['owner', 'admin', 'editor', 'support'].includes(user.role)
                        ? 'admin'
                        : 'admin-login'
                    )
                  }
                  className="hover:text-[var(--accent)]"
                >
                  Admin Portal
                </button>
              </li>
              <li>
                <button onClick={() => navigate('signin')} className="hover:text-[var(--text-strong)]">
                  Reader Sign In
                </button>
              </li>
              <li>
                <button onClick={() => navigate('signup')} className="hover:text-[var(--text-strong)]">
                  Create Account
                </button>
              </li>
            </ul>
          </div>
        </div>

        <div className="mt-14 flex flex-col items-start justify-between gap-4 border-t border-[var(--border)] pt-6 text-xs text-[var(--muted)] sm:flex-row sm:items-center">
          <p>
            {homepage?.copyrightText || `© ${year} VINOTH BOOKS. All editorial rights reserved.`}
          </p>
          <p>INR (₹) Razorpay Verified · DRM-Free Digital Editions</p>
        </div>
      </div>
    </footer>
  );
}
