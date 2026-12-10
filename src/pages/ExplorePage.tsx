import { useEffect, useRef, useState } from 'react';
import { Search, SlidersHorizontal } from 'lucide-react';
import type { Book } from '../types';
import { useApp } from '../app/providers/AppProvider';
import { apiRequest } from '../services/api/client';
import { formatINR } from '../utils/currency';
import { BookCoverArtwork } from '../components/book/BookArtwork';
import { BookTiltCard } from '../components/book/BookTiltCard';

export function ExplorePage() {
  const {
    books: storefrontBooks,
    categories,
    openBookDetail,
    addToCart,
    startBuyNow,
    ownedBookIds,
  } = useApp();
  const [queryText, setQueryText] = useState('');
  const [categoryId, setCategoryId] = useState('all');
  const [sort, setSort] = useState('featured');
  const [books, setBooks] = useState<Book[]>([]);
  const [loading, setLoading] = useState(true);
  const lastFilterKeyRef = useRef('');

  const catalogSyncKey = storefrontBooks
    .map((b) => `${b.id}:${b.updatedAt}:${b.coverUrl || ''}`)
    .join('|');

  useEffect(() => {
    const filterKey = `${queryText.trim()}|${categoryId}|${sort}`;
    const isFilterChange = lastFilterKeyRef.current !== filterKey;
    lastFilterKeyRef.current = filterKey;

    let cancelled = false;
    const timer = window.setTimeout(() => {
      if (isFilterChange) setLoading(true);
      const params = new URLSearchParams();
      if (queryText.trim()) params.set('q', queryText.trim());
      if (categoryId !== 'all') params.set('category', categoryId);
      params.set('sort', sort);
      void apiRequest<{ books: Book[] }>(`/api/public/books?${params.toString()}`)
        .then((res) => {
          if (!cancelled) setBooks(res.books);
        })
        .catch(() => {
          if (!cancelled) setBooks([]);
        })
        .finally(() => {
          if (!cancelled) setLoading(false);
        });
    }, isFilterChange ? 150 : 40);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [queryText, categoryId, sort, catalogSyncKey]);

  return (
    <main className="relative z-10 mx-auto max-w-7xl px-4 py-12 sm:px-8">
      <header className="border-b border-[var(--border)] pb-8">
        <p className="text-xs font-semibold tracking-[0.18em] text-[var(--accent)] uppercase">
          Complete Digital Catalog
        </p>
        <h1 className="font-editorial mt-2 text-4xl font-semibold text-[var(--text-strong)] sm:text-5xl">
          Explore the Collection
        </h1>
        <p className="mt-2 max-w-2xl text-sm text-[var(--muted)]">
          Filter curated editions by discipline, search by author or theme, and preview sample chapters before adding them to your library.
        </p>

        {/* Search & Filter Toolbar */}
        <div className="mt-8 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="relative flex-1 max-w-md">
            <Search size={15} className="absolute top-1/2 left-3.5 -translate-y-1/2 text-[var(--muted)]" />
            <input
              type="text"
              value={queryText}
              onChange={(e) => setQueryText(e.target.value)}
              placeholder="Search title, author, or keyword..."
              className="h-11 w-full border border-[var(--border)] bg-[var(--surface)] pr-4 pl-10 text-sm text-[var(--text)] placeholder:text-[var(--muted)] focus:border-[var(--accent)] focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-2 border border-[var(--border)] bg-[var(--surface)] px-3">
              <SlidersHorizontal size={14} className="text-[var(--muted)]" />
              <select
                aria-label="Filter by category"
                value={categoryId}
                onChange={(e) => setCategoryId(e.target.value)}
                className="h-10 bg-transparent text-xs font-medium text-[var(--text)] focus:outline-none"
              >
                <option value="all">All Categories</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>

            <select
              aria-label="Sort books"
              value={sort}
              onChange={(e) => setSort(e.target.value)}
              className="h-10 border border-[var(--border)] bg-[var(--surface)] px-3 text-xs font-medium text-[var(--text)] focus:border-[var(--accent)] focus:outline-none"
            >
              <option value="featured">Curated Featured</option>
              <option value="newest">Newest Published</option>
              <option value="price_asc">Price: Low to High</option>
              <option value="price_desc">Price: High to Low</option>
            </select>
          </div>
        </div>
      </header>

      {loading ? (
        <div className="mt-10 grid grid-cols-1 gap-8 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="space-y-3">
              <div className="aspect-[3/4] animate-pulse bg-[var(--surface-2)]" />
              <div className="h-5 w-2/3 animate-pulse bg-[var(--surface-2)]" />
              <div className="h-4 w-1/3 animate-pulse bg-[var(--surface-2)]" />
            </div>
          ))}
        </div>
      ) : books.length === 0 ? (
        <div className="py-20 text-center">
          <p className="font-editorial text-3xl text-[var(--text-strong)]">No matching books</p>
          <p className="mt-2 text-sm text-[var(--muted)]">
            Clear your search or try another category.
          </p>
          <button
            type="button"
            onClick={() => {
              setQueryText('');
              setCategoryId('all');
            }}
            className="mt-5 border border-[var(--border-strong)] px-5 py-2.5 text-xs font-semibold tracking-wider uppercase hover:border-[var(--accent)]"
          >
            Reset Filters
          </button>
        </div>
      ) : (
        <div className="mt-10 grid grid-cols-1 gap-x-8 gap-y-12 sm:grid-cols-2 lg:grid-cols-3">
          {books.map((book) => {
            const owned = ownedBookIds.includes(book.id);
            const price = book.discountPrice ?? book.price;
            const hasDiscount = typeof book.discountPrice === 'number' && book.discountPrice < book.price;
            return (
              <article key={book.id} className="group flex flex-col">
                <BookTiltCard
                  ariaLabel={`Inspect ${book.title} by ${book.author}`}
                  onClick={(e) => openBookDetail(book, e.currentTarget.getBoundingClientRect())}
                >
                  <BookCoverArtwork book={book} size="card" />
                </BookTiltCard>
                <div className="mt-4 flex items-center justify-between text-xs text-[var(--muted)]">
                  <span>{book.categoryName} · {book.fileFormat}</span>
                  <span className="font-mono-tabular">{book.publicationDate.slice(0, 4)}</span>
                </div>
                <button
                  type="button"
                  onClick={() => openBookDetail(book, null)}
                  className="font-editorial mt-1 text-left text-2xl font-semibold text-[var(--text-strong)] hover:text-[var(--accent)]"
                >
                  {book.title}
                </button>
                <p className="text-xs text-[var(--muted)]">{book.author}</p>
                <p className="mt-2 text-sm leading-relaxed text-[var(--muted)] line-clamp-2">
                  {book.description}
                </p>
                <div className="mt-auto flex items-center justify-between border-t border-[var(--border)] pt-4 mt-4">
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
                  <div className="flex items-center gap-3">
                    {owned ? (
                      <span className="text-xs font-semibold text-[var(--success)]">In Library</span>
                    ) : (
                      <>
                        <button
                          type="button"
                          onClick={() => addToCart(book)}
                          className="text-xs font-medium text-[var(--muted)] hover:text-[var(--text-strong)]"
                        >
                          Add to Bag
                        </button>
                        <button
                          type="button"
                          onClick={() => startBuyNow(book)}
                          className="bg-[var(--accent)] px-3.5 py-1.5 text-[11px] font-semibold tracking-wider text-[#FFFCF6] uppercase hover:bg-[var(--accent-hover)]"
                        >
                          Buy Now
                        </button>
                      </>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </main>
  );
}
