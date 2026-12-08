import { useEffect, useRef, useState } from 'react';
import { Minus, Plus, X } from 'lucide-react';
import type { Book } from '../../types';
import { useApp } from '../../app/providers/AppProvider';
import { formatINR } from '../../utils/currency';

export function SampleReaderModal({
  book,
  isFullOwned = false,
  onClose,
}: {
  book: Book;
  isFullOwned?: boolean;
  onClose: () => void;
}) {
  const { startBuyNow, ownedBookIds, readingProgress, updateReadingProgress } = useApp();
  const [fontSize, setFontSize] = useState(19);
  const owned = isFullOwned || ownedBookIds.includes(book.id);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const lastSavedPageRef = useRef<number>(readingProgress[book.id]?.currentPage ?? 0);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const handleScroll = () => {
    const el = scrollRef.current;
    if (!el) return;
    const maxScroll = Math.max(1, el.scrollHeight - el.clientHeight);
    const ratio = Math.min(1, Math.max(0, el.scrollTop / maxScroll));
    const totalPages = book.pages || 1;
    const maxTrackablePage = owned ? totalPages : Math.max(1, Math.round(totalPages * 0.2));
    const computedPage = Math.max(1, Math.round(ratio * maxTrackablePage));
    if (computedPage > lastSavedPageRef.current) {
      lastSavedPageRef.current = computedPage;
      void updateReadingProgress(book.id, computedPage, totalPages);
    }
  };

  const paragraphs = (book.sampleExcerpt || book.fullDescription).split(/\n\n+/);
  const currentPercent = readingProgress[book.id]?.percent ?? 0;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Reading ${book.title}`}
      className="fixed inset-0 z-[105] flex flex-col bg-[var(--surface)] text-[var(--text)]"
    >
      <header className="flex items-center justify-between border-b border-[var(--border)] px-5 py-3.5 sm:px-8">
        <div className="min-w-0">
          <p className="text-[11px] font-semibold tracking-[0.14em] text-[var(--accent)] uppercase">
            {owned ? 'Digital Library Reader' : 'Complimentary Sample Excerpt'} · {currentPercent}% read
          </p>
          <h2 className="font-editorial truncate text-xl font-semibold text-[var(--text-strong)]">
            {book.title} — {book.author}
          </h2>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setFontSize((s) => Math.max(15, s - 2))}
            aria-label="Decrease reading font size"
            className="flex h-9 w-9 items-center justify-center border border-[var(--border)] text-[var(--text)] hover:border-[var(--border-strong)]"
          >
            <Minus size={14} />
          </button>
          <span className="font-mono-tabular w-10 text-center text-xs text-[var(--muted)]">
            {fontSize}px
          </span>
          <button
            type="button"
            onClick={() => setFontSize((s) => Math.min(27, s + 2))}
            aria-label="Increase reading font size"
            className="flex h-9 w-9 items-center justify-center border border-[var(--border)] text-[var(--text)] hover:border-[var(--border-strong)]"
          >
            <Plus size={14} />
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close reader"
            className="ml-2 flex h-9 w-9 items-center justify-center border border-[var(--border)] text-[var(--text)] hover:border-[var(--accent)] hover:text-[var(--accent)]"
          >
            <X size={16} />
          </button>
        </div>
      </header>

      <div ref={scrollRef} onScroll={handleScroll} className="flex-1 overflow-y-auto px-5 py-12 sm:px-8">
        <article className="mx-auto max-w-2xl">
          <p className="font-mono-tabular text-xs tracking-widest text-[var(--muted)] uppercase">
            VINOTH BOOKS · {book.editionLabel}
          </p>
          <h1 className="font-editorial mt-3 text-4xl font-semibold text-[var(--text-strong)]">
            {book.title}
          </h1>
          <p className="mt-1 text-sm text-[var(--muted)]">By {book.author}</p>

          <div
            className="font-editorial mt-10 space-y-6 leading-[1.8] text-[var(--text)]"
            style={{ fontSize: `${fontSize}px` }}
          >
            {paragraphs.map((p, idx) => (
              <p key={idx} className={idx === 0 ? 'font-semibold text-[var(--text-strong)]' : ''}>
                {p}
              </p>
            ))}
            {owned && (
              <p className="border-t border-[var(--border)] pt-6 text-base text-[var(--muted)]">
                {book.fullDescription}
              </p>
            )}
          </div>

          {!owned && (
            <div className="mt-12 border-t border-[var(--border)] pt-8 text-center">
              <p className="font-editorial text-2xl text-[var(--text-strong)]">
                Continue reading the complete {book.pages}-page edition
              </p>
              <p className="mt-1 text-sm text-[var(--muted)]">
                Instant access to DRM-free {book.fileFormat} in your permanent library.
              </p>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  startBuyNow(book);
                }}
                className="mt-5 inline-flex h-11 items-center bg-[var(--accent)] px-7 text-xs font-semibold tracking-[0.14em] text-[#FFFCF6] uppercase transition-colors hover:bg-[var(--accent-hover)]"
              >
                Buy Now — {formatINR(book.discountPrice ?? book.price)}
              </button>
            </div>
          )}
        </article>
      </div>
    </div>
  );
}
