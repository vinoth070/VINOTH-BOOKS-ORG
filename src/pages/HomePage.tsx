import { useMemo, useState } from 'react';
import { ArrowUpRight, RefreshCw } from 'lucide-react';
import { useApp } from '../app/providers/AppProvider';
import { formatINR } from '../utils/currency';
import { Bookshelf3D } from '../components/bookshelf/Bookshelf3D';
import { BookCoverArtwork } from '../components/book/BookArtwork';

export function HomePage() {
  const {
    books,
    categories,
    homepage,
    announcements,
    storeLoading,
    storeError,
    refreshStorefront,
    openBookDetail,
    addToCart,
    navigate,
  } = useApp();

  const [selectedCategoryId, setSelectedCategoryId] = useState('all');

  const safeBooks = useMemo(() => (Array.isArray(books) ? books : []), [books]);
  const safeCategories = useMemo(() => (Array.isArray(categories) ? categories : []), [categories]);
  const safeAnnouncements = useMemo(
    () => (Array.isArray(announcements) ? announcements : []),
    [announcements]
  );

  const shelfBooks = useMemo(() => {
    if (selectedCategoryId === 'all') return safeBooks;
    return safeBooks.filter((b) => b.categoryId === selectedCategoryId);
  }, [safeBooks, selectedCategoryId]);

  const featuredBooks = useMemo(() => {
    const curated = safeBooks.filter((b) => b.featured);
    return (curated.length >= 3 ? curated : safeBooks).slice(0, 6);
  }, [safeBooks]);

  return (
    <main className="relative z-10">
      {/* Editorial Hero Header */}
      <section className="mx-auto max-w-5xl px-4 pt-10 pb-5 text-center sm:px-6 sm:pt-14">
        <p className="text-[11px] font-semibold tracking-[0.22em] text-[var(--accent)] uppercase">
          {homepage?.heroLabel || 'The Vinoth Books Collection'}
        </p>
        <h1 className="font-editorial mx-auto mt-3 max-w-4xl text-4xl font-semibold tracking-tight text-[var(--text-strong)] sm:text-6xl lg:text-[4.25rem] lg:leading-[1.03] text-balance">
          {homepage?.heroHeading || 'A World of Stories, One Page at a Time.'}
        </h1>
        <p className="mx-auto mt-4 max-w-xl text-sm leading-relaxed text-[var(--muted)] sm:text-base">
          {homepage?.heroSubtitle ||
            'Discover thoughtfully curated digital books, explore enduring ideas, and build your personal reading library.'}
        </p>
      </section>

      {/* Error State Recovery */}
      {storeError ? (
        <div className="mx-auto my-12 max-w-md border border-[var(--border-strong)] bg-[var(--surface)] p-8 text-center">
          <p className="font-editorial text-2xl text-[var(--text-strong)]">
            Catalog Temporarily Unavailable
          </p>
          <p className="mt-2 text-sm text-[var(--muted)]">{storeError}</p>
          <button
            type="button"
            onClick={() => void refreshStorefront()}
            className="mt-5 inline-flex items-center gap-2 bg-[var(--accent)] px-5 py-2.5 text-xs font-semibold tracking-wider text-[#FFFCF6] uppercase"
          >
            <RefreshCw size={14} />
            Retry Connection
          </button>
        </div>
      ) : (
        /* Core Interactive 3D Bookshelf */
        <Bookshelf3D
          books={shelfBooks}
          categories={safeCategories}
          selectedCategoryId={selectedCategoryId}
          onSelectCategory={setSelectedCategoryId}
          onOpenBook={openBookDetail}
          loading={storeLoading}
          shelfHeightScale={homepage?.shelfHeightScale ?? 1}
          shelfShadowIntensity={homepage?.shelfShadowIntensity ?? 1}
          spotlightEnabled={homepage?.shelfSpotlightEnabled ?? true}
        />
      )}

      {/* Active Editorial Announcement Strip (if configured) */}
      {safeAnnouncements.length > 0 && (
        <section className="mx-auto mt-16 max-w-6xl px-4 sm:px-8">
          <div className="flex flex-col items-start justify-between gap-4 border-y border-[var(--border)] py-5 sm:flex-row sm:items-center">
            <div>
              <p className="text-[11px] font-semibold tracking-[0.16em] text-[var(--accent)] uppercase">
                {safeAnnouncements[0].title}
              </p>
              <p className="mt-1 text-sm text-[var(--text)]">{safeAnnouncements[0].message}</p>
            </div>
            <button
              type="button"
              onClick={() => navigate('explore')}
              data-cursor="button"
              className="inline-flex items-center gap-1.5 text-xs font-semibold tracking-[0.14em] text-[var(--text-strong)] uppercase whitespace-nowrap shrink-0 hover:text-[var(--accent)]"
            >
              Browse Full Catalog
              <ArrowUpRight size={14} />
            </button>
          </div>
        </section>
      )}

      {/* Curated Featured Editions (3-column uniform grid) */}
      {(homepage?.showFeaturedSection ?? true) && featuredBooks.length > 0 && (
        <section className="mx-auto mt-20 max-w-7xl px-4 sm:px-8">
          <div className="flex flex-col items-start justify-between gap-4 border-b border-[var(--border)] pb-5 sm:flex-row sm:items-end">
            <div>
              <p className="text-xs font-semibold tracking-[0.16em] text-[var(--muted)] uppercase">
                Curated Reading List
              </p>
              <h2 className="font-editorial mt-1 text-3xl font-semibold text-[var(--text-strong)] sm:text-4xl">
                Featured Digital Editions
              </h2>
            </div>
            <button
              type="button"
              onClick={() => navigate('explore')}
              data-cursor="button"
              className="text-xs font-semibold tracking-[0.14em] text-[var(--text-strong)] uppercase underline decoration-[var(--border-strong)] underline-offset-4 hover:text-[var(--accent)]"
            >
              View All {safeBooks.length} Editions
            </button>
          </div>

          <div className="mt-10 grid grid-cols-1 gap-x-8 gap-y-12 sm:grid-cols-2 lg:grid-cols-3">
            {featuredBooks.map((book) => {
              const price = book.discountPrice ?? book.price;
              const hasDiscount = typeof book.discountPrice === 'number' && book.discountPrice < book.price;
              return (
                <article
                  key={book.id}
                  className="group flex flex-col"
                >
                  <button
                    type="button"
                    onClick={(e) => openBookDetail(book, e.currentTarget.getBoundingClientRect())}
                    data-cursor="open-book"
                    className="relative aspect-[3/4] w-full overflow-hidden bg-[var(--surface-2)] shadow-[var(--shadow-sm)] transition-transform duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] group-hover:-translate-y-1"
                  >
                    <BookCoverArtwork book={book} size="card" />
                  </button>

                  <div className="mt-4 flex items-center justify-between gap-2 text-xs text-[var(--muted)]">
                    <span>
                      {book.categoryName} · {book.fileFormat}
                    </span>
                    <span className="font-mono-tabular">{book.pages} pp.</span>
                  </div>

                  <button
                    type="button"
                    onClick={() => openBookDetail(book, null)}
                    className="font-editorial mt-1.5 text-left text-2xl font-semibold text-[var(--text-strong)] transition-colors group-hover:text-[var(--accent)]"
                  >
                    {book.title}
                  </button>
                  <p className="text-xs font-medium text-[var(--muted)]">{book.author}</p>

                  <div className="mt-4 flex items-center justify-between border-t border-[var(--border)] pt-3.5">
                    <div className="flex items-baseline gap-2">
                      <span className="font-mono-tabular text-base font-semibold text-[var(--text-strong)]">
                        {formatINR(price)}
                      </span>
                      {hasDiscount && (
                        <span className="font-mono-tabular text-xs text-[var(--muted)] line-through">
                          {formatINR(book.price)}
                        </span>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => addToCart(book)}
                      data-cursor="button"
                      className="text-xs font-semibold tracking-[0.12em] text-[var(--text-strong)] uppercase transition-colors hover:text-[var(--accent)]"
                    >
                      Add to Bag
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        </section>
      )}

      {/* Editorial Craftsmanship / Publishing House Manifesto */}
      {(homepage?.showManifestoSection ?? true) && (
        <section className="mx-auto mt-24 max-w-6xl px-4 sm:px-8">
          <div className="grid grid-cols-1 gap-10 border-t border-[var(--border)] pt-14 lg:grid-cols-12">
            <div className="lg:col-span-5">
              <p className="text-xs font-semibold tracking-[0.16em] text-[var(--accent)] uppercase">
                The Publishing Standard
              </p>
              <h2 className="font-editorial mt-2 text-3xl font-semibold leading-tight text-[var(--text-strong)] sm:text-4xl text-balance">
                Crafted like print. Owned forever in digital form.
              </h2>
            </div>
            <div className="grid grid-cols-1 gap-8 sm:grid-cols-3 lg:col-span-7">
              <div>
                <p className="font-mono-tabular text-xs text-[var(--muted)]">01.</p>
                <h3 className="font-editorial mt-2 text-xl font-semibold text-[var(--text-strong)]">
                  Archival Typography
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-[var(--muted)]">
                  Every volume is typeset with balanced margins, clean EPUB reflow, and crisp archival PDF editions.
                </p>
              </div>
              <div>
                <p className="font-mono-tabular text-xs text-[var(--muted)]">02.</p>
                <h3 className="font-editorial mt-2 text-xl font-semibold text-[var(--text-strong)]">
                  Permanent Library
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-[var(--muted)]">
                  Verified purchases unlock instantly in My Library with protected, DRM-free access across all your devices.
                </p>
              </div>
              <div>
                <p className="font-mono-tabular text-xs text-[var(--muted)]">03.</p>
                <h3 className="font-editorial mt-2 text-xl font-semibold text-[var(--text-strong)]">
                  Direct Publishing
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-[var(--muted)]">
                  No algorithmic clutter—only deliberate works selected for lasting clarity and craftsmanship.
                </p>
              </div>
            </div>
          </div>
        </section>
      )}
    </main>
  );
}
