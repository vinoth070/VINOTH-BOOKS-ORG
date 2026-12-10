import { useEffect, useRef, useState } from 'react';
import { Search, X } from 'lucide-react';
import type { Book } from '../../types';
import { useApp } from '../../app/providers/AppProvider';
import { apiRequest } from '../../services/api/client';
import { formatINR } from '../../utils/currency';
import { BookCoverArtwork } from '../book/BookArtwork';

const RECENT_KEY = 'vinoth-books-recent-searches';

export function SearchOverlay() {
  const { books: storefrontBooks, searchOpen, setSearchOpen, openBookDetail } = useApp();
  const [queryText, setQueryText] = useState('');
  const [results, setResults] = useState<Book[]>([]);
  const [loading, setLoading] = useState(false);
  const [recent, setRecent] = useState<string[]>([]);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const catalogSyncKey = storefrontBooks
    .map((b) => `${b.id}:${b.updatedAt}:${b.coverUrl || ''}`)
    .join('|');

  useEffect(() => {
    if (!searchOpen) return;
    try {
      const saved = JSON.parse(localStorage.getItem(RECENT_KEY) || '[]') as string[];
      if (Array.isArray(saved)) setRecent(saved.slice(0, 5));
    } catch {
      // Ignore
    }
    window.setTimeout(() => inputRef.current?.focus(), 40);

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSearchOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [searchOpen, setSearchOpen]);

  // Debounced backend search query
  useEffect(() => {
    if (!searchOpen) return;
    let cancelled = false;
    const trimmed = queryText.trim();
    const timer = window.setTimeout(() => {
      setLoading(true);
      const url = trimmed
        ? `/api/public/books?q=${encodeURIComponent(trimmed)}`
        : '/api/public/books?sort=featured';
      void apiRequest<{ books: Book[] }>(url)
        .then((res) => {
          if (!cancelled) setResults(res.books.slice(0, 8));
        })
        .catch(() => {
          if (!cancelled) setResults([]);
        })
        .finally(() => {
          if (!cancelled) setLoading(false);
        });
    }, 180);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [queryText, searchOpen, catalogSyncKey]);

  if (!searchOpen) return null;

  const saveRecent = (term: string) => {
    const clean = term.trim();
    if (!clean) return;
    const next = [clean, ...recent.filter((r) => r.toLowerCase() !== clean.toLowerCase())].slice(0, 5);
    setRecent(next);
    try {
      localStorage.setItem(RECENT_KEY, JSON.stringify(next));
    } catch {
      // Ignore
    }
  };

  const selectBook = (book: Book) => {
    if (queryText.trim()) saveRecent(queryText);
    setSearchOpen(false);
    openBookDetail(book, null);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Search books catalog"
      className="fixed inset-0 z-[95] flex items-start justify-center bg-black/55 px-4 pt-16 backdrop-blur-xs sm:pt-24"
      onClick={() => setSearchOpen(false)}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-2xl overflow-hidden border border-[var(--border-strong)] bg-[var(--surface)] shadow-[var(--shadow)]"
      >
        <div className="flex items-center gap-3 border-b border-[var(--border)] px-5 py-4">
          <Search size={18} className="shrink-0 text-[var(--muted)]" />
          <input
            ref={inputRef}
            type="text"
            value={queryText}
            onChange={(e) => setQueryText(e.target.value)}
            placeholder="Search by title, author, category, or keyword..."
            className="w-full bg-transparent text-base text-[var(--text-strong)] placeholder:text-[var(--muted)] focus:outline-none"
          />
          {queryText && (
            <button
              type="button"
              onClick={() => setQueryText('')}
              className="text-xs text-[var(--muted)] hover:text-[var(--text)]"
            >
              Clear
            </button>
          )}
          <button
            type="button"
            onClick={() => setSearchOpen(false)}
            aria-label="Close search"
            className="p-1 text-[var(--muted)] hover:text-[var(--text)]"
          >
            <X size={18} />
          </button>
        </div>

        {recent.length > 0 && !queryText && (
          <div className="flex flex-wrap items-center gap-3 border-b border-[var(--border)] px-5 py-2.5 text-xs">
            <span className="text-[var(--muted)]">Recent:</span>
            {recent.map((term) => (
              <button
                key={term}
                type="button"
                onClick={() => setQueryText(term)}
                className="font-medium text-[var(--text)] underline decoration-[var(--border-strong)] underline-offset-4 hover:text-[var(--accent)]"
              >
                {term}
              </button>
            ))}
          </div>
        )}

        <div className="max-h-[60vh] overflow-y-auto p-3">
          {loading ? (
            <div className="space-y-2 p-2">
              {Array.from({ length: 3 }).map((_, i) => (
                <div key={i} className="h-16 animate-pulse bg-[var(--surface-2)]" />
              ))}
            </div>
          ) : results.length === 0 ? (
            <div className="py-12 text-center">
              <p className="font-editorial text-2xl text-[var(--text-strong)]">
                No matching editions found
              </p>
              <p className="mt-1 text-sm text-[var(--muted)]">
                Try searching by author surname, topic, or browse the full bookshelf.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-[var(--border)]">
              {results.map((book) => (
                <button
                  key={book.id}
                  type="button"
                  onClick={() => selectBook(book)}
                  className="flex w-full items-center gap-4 px-3 py-3 text-left transition-colors hover:bg-[var(--surface-2)]"
                >
                  <div className="h-14 w-10 shrink-0 overflow-hidden shadow-xs">
                    <BookCoverArtwork book={book} size="thumb" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="font-editorial truncate text-lg font-semibold text-[var(--text-strong)]">
                      {book.title}
                    </p>
                    <p className="truncate text-xs text-[var(--muted)]">
                      {book.author} · {book.categoryName} · {book.fileFormat}
                    </p>
                  </div>
                  <span className="font-mono-tabular text-sm font-semibold text-[var(--text-strong)]">
                    {formatINR(book.discountPrice ?? book.price)}
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
