import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Bookmark,
  BookOpen,
  Check,
  Heart,
  Minus,
  Plus,
  ShoppingBag,
  Star,
} from 'lucide-react';
import type { Book, Review } from '../../types';
import { useApp } from '../../app/providers/AppProvider';
import { apiRequest } from '../../services/api/client';
import { formatINR } from '../../utils/currency';
import { BookCoverArtwork } from './BookArtwork';

interface BookDetailModalProps {
  book: Book;
  originRect: DOMRect | null;
  onClose: () => void;
}

export function BookDetailModal({ book, originRect, onClose }: BookDetailModalProps) {
  const {
    user,
    ownedBookIds,
    wishlistIds,
    favoriteIds,
    readingProgress,
    addToCart,
    startBuyNow,
    toggleWishlist,
    toggleFavorite,
    updateReadingProgress,
    setSampleReaderBook,
    navigate,
    notify,
    settings,
  } = useApp();

  const sheetRef = useRef<HTMLDivElement | null>(null);
  const artRef = useRef<HTMLDivElement | null>(null);
  const linesRef = useRef<HTMLDivElement | null>(null);

  const [reviews, setReviews] = useState<Review[]>([]);
  const [reviewsLoading, setReviewsLoading] = useState(true);
  const [reviewRating, setReviewRating] = useState(5);
  const [reviewTitle, setReviewTitle] = useState('');
  const [reviewComment, setReviewComment] = useState('');
  const [submittingReview, setSubmittingReview] = useState(false);

  const isOwned = ownedBookIds.includes(book.id);
  const isWishlisted = wishlistIds.includes(book.id);
  const isFavorited = favoriteIds.includes(book.id);
  const progress = readingProgress[book.id];
  const currentPage = progress?.currentPage ?? 0;
  const totalPages = progress?.totalPages || book.pages || 1;
  const progressPercent = progress?.percent ?? 0;
  const hasDiscount =
    typeof book.discountPrice === 'number' && book.discountPrice < book.price;
  const effectivePrice = hasDiscount ? book.discountPrice! : book.price;

  // Paper-sheet Web Animations API opening reveal from book cover center
  useEffect(() => {
    const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const sheet = sheetRef.current;
    const art = artRef.current;
    const lines = linesRef.current;

    if (!prefersReduced && sheet && typeof sheet.animate === 'function') {
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const cx = originRect ? originRect.left + originRect.width / 2 : vw / 2;
      const cy = originRect ? originRect.top + originRect.height / 2 : vh / 2;
      const scaleX = originRect ? Math.max(0.14, originRect.width / vw) : 0.28;
      const scaleY = originRect ? Math.max(0.2, originRect.height / vh) : 0.36;

      sheet.style.transformOrigin = `${cx}px ${cy}px`;
      sheet.animate(
        [
          {
            transform: `scale(${scaleX.toFixed(3)}, ${scaleY.toFixed(3)}) rotate(-4.5deg)`,
            borderRadius: '10px',
          },
          {
            transform: 'scale(0.92, 0.96) rotate(-0.8deg)',
            borderRadius: '4px',
            offset: 0.62,
          },
          {
            transform: 'scale(1, 1) rotate(0deg)',
            borderRadius: '0px',
          },
        ],
        {
          duration: 1050,
          easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)',
          fill: 'both',
        }
      );

      if (art && typeof art.animate === 'function') {
        art.animate(
          [
            { clipPath: 'inset(100% 0% 0% 0%)' },
            { clipPath: 'inset(0% 0% 0% 0%)' },
          ],
          {
            duration: 920,
            delay: 260,
            easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)',
            fill: 'both',
          }
        );
      }

      if (lines) {
        const children = Array.from(lines.querySelectorAll<HTMLElement>('[data-reveal-line]'));
        children.forEach((el, idx) => {
          el.animate(
            [
              { transform: 'translate3d(0, 38px, 0)', clipPath: 'inset(0 0 100% 0)' },
              { transform: 'translate3d(0, 0, 0)', clipPath: 'inset(0 0 0% 0)' },
            ],
            {
              duration: 900,
              delay: 220 + idx * 65,
              easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)',
              fill: 'both',
            }
          );
        });
      }
    }

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);

    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [originRect, onClose]);

  useEffect(() => {
    let active = true;
    setReviewsLoading(true);
    void apiRequest<{ book: Book; reviews: Review[] }>(`/api/public/books/${book.id}`)
      .then((res) => {
        if (active) setReviews(res.reviews);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setReviewsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [book.id]);

  const handleReviewSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) {
      onClose();
      notify('Please sign in to submit a reader review.', 'info');
      navigate('signin');
      return;
    }
    setSubmittingReview(true);
    try {
      const res = await apiRequest<{ review: Review }>('/api/customer/reviews', {
        method: 'POST',
        body: {
          bookId: book.id,
          rating: reviewRating,
          title: reviewTitle,
          comment: reviewComment,
        },
      });
      setReviews((prev) => [res.review, ...prev]);
      setReviewTitle('');
      setReviewComment('');
      notify('Thank you. Your review has been published.', 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to post review.', 'error');
    } finally {
      setSubmittingReview(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`${book.title} book details`}
      className="fixed inset-0 z-[90] overflow-y-auto bg-[var(--bg)]/80 backdrop-blur-xs"
    >
      <div
        ref={sheetRef}
        className="min-h-screen w-full bg-[var(--surface)] text-[var(--text)]"
      >
        {/* Top Detail Header */}
        <div className="sticky top-0 z-20 flex items-center justify-between border-b border-[var(--border)] bg-[var(--surface)]/95 px-5 py-4 backdrop-blur-md sm:px-10">
          <button
            type="button"
            onClick={onClose}
            data-cursor="button"
            className="inline-flex items-center gap-2 text-xs font-semibold tracking-[0.14em] text-[var(--text)] uppercase transition-colors hover:text-[var(--accent)]"
          >
            <ArrowLeft size={15} />
            Back to Bookshelf
          </button>
          <span className="font-mono-tabular text-xs text-[var(--muted)]">
            {book.editionLabel} · {book.fileFormat}
          </span>
        </div>

        {/* Editorial Two-Column Detail Canvas */}
        <div className="mx-auto max-w-6xl px-5 py-10 sm:px-10 lg:py-16">
          <div className="grid grid-cols-1 items-start gap-12 lg:grid-cols-12 lg:gap-16">
            {/* Left Column: Complete Book Information & Contiguous Purchase Module */}
            <div ref={linesRef} className="order-2 lg:order-1 lg:col-span-7">
              <div data-reveal-line className="flex flex-wrap items-center gap-2 text-xs text-[var(--muted)]">
                <span className="font-semibold text-[var(--accent)]">
                  {book.categoryName || 'Curated Edition'}
                </span>
                <span aria-hidden="true">·</span>
                <span>{book.language}</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono-tabular">{book.pages} pages</span>
                <span aria-hidden="true">·</span>
                <span>{book.fileFormat} Digital Edition</span>
              </div>

              <h1
                data-reveal-line
                className="font-editorial mt-4 text-4xl font-semibold tracking-tight text-[var(--text-strong)] sm:text-5xl lg:text-[3.6rem] lg:leading-[1.04] text-balance"
              >
                {book.title}
              </h1>

              {book.subtitle && (
                <p
                  data-reveal-line
                  className="font-editorial mt-2 text-xl italic text-[var(--muted)] sm:text-2xl"
                >
                  {book.subtitle}
                </p>
              )}

              <p data-reveal-line className="mt-4 text-sm font-medium text-[var(--text)]">
                By <span className="underline decoration-[var(--border-strong)] underline-offset-4">{book.author}</span>
              </p>

              {/* Contiguous Purchase Module */}
              <div
                data-reveal-line
                className="mt-8 border-y border-[var(--border)] py-6"
              >
                <div className="flex flex-wrap items-baseline justify-between gap-4">
                  <div className="flex items-baseline gap-3">
                    <span className="font-mono-tabular text-3xl font-semibold text-[var(--text-strong)]">
                      {formatINR(effectivePrice)}
                    </span>
                    {hasDiscount && (
                      <span className="font-mono-tabular text-base text-[var(--muted)] line-through">
                        {formatINR(book.price)}
                      </span>
                    )}
                    <span className="text-xs text-[var(--muted)]">INR</span>
                  </div>
                  <span className="text-xs font-medium text-[var(--muted)]">
                    {isOwned
                      ? 'In Your Library'
                      : book.available
                        ? 'Instant Digital Access'
                        : 'Currently Unavailable'}
                  </span>
                </div>

                <div className="mt-6 flex flex-wrap items-center gap-3">
                  {isOwned ? (
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        navigate('account', { accountTab: 'library' });
                      }}
                      data-cursor="button"
                      className="inline-flex h-12 items-center gap-2 bg-[var(--text-strong)] px-7 text-xs font-semibold tracking-[0.14em] text-[var(--surface)] uppercase transition-opacity hover:opacity-90 whitespace-nowrap shrink-0"
                    >
                      <Check size={15} />
                      Open in My Library
                    </button>
                  ) : book.available ? (
                    <>
                      <button
                        type="button"
                        onClick={() => startBuyNow(book)}
                        data-cursor="button"
                        className="inline-flex h-12 items-center gap-2 bg-[var(--accent)] px-8 text-xs font-semibold tracking-[0.14em] text-[#FFFCF6] uppercase transition-colors hover:bg-[var(--accent-hover)] whitespace-nowrap shrink-0"
                      >
                        Buy Now — {formatINR(effectivePrice)}
                      </button>
                      <button
                        type="button"
                        onClick={() => addToCart(book)}
                        data-cursor="button"
                        className="inline-flex h-12 items-center gap-2 border border-[var(--border-strong)] bg-transparent px-6 text-xs font-semibold tracking-[0.12em] text-[var(--text)] uppercase transition-colors hover:border-[var(--text)] whitespace-nowrap shrink-0"
                      >
                        <ShoppingBag size={14} />
                        Add to Cart
                      </button>
                    </>
                  ) : null}

                  {book.sampleExcerpt && (
                    <button
                      type="button"
                      onClick={() => setSampleReaderBook(book)}
                      data-cursor="button"
                      className="inline-flex h-12 items-center gap-2 border border-[var(--border)] bg-[var(--bg)] px-5 text-xs font-semibold tracking-[0.12em] text-[var(--text)] uppercase transition-colors hover:border-[var(--accent)] hover:text-[var(--accent)] whitespace-nowrap shrink-0"
                    >
                      <BookOpen size={14} />
                      Read Sample
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => void toggleFavorite(book.id)}
                    data-cursor="button"
                    aria-label={isFavorited ? 'Remove bookmark from Favorites' : 'Bookmark to Favorites'}
                    aria-pressed={isFavorited}
                    className={`inline-flex h-12 items-center gap-2 border px-4 text-xs font-semibold tracking-[0.1em] uppercase transition-colors whitespace-nowrap shrink-0 ${
                      isFavorited
                        ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                        : 'border-[var(--border)] text-[var(--muted)] hover:border-[var(--border-strong)] hover:text-[var(--text)]'
                    }`}
                  >
                    <Bookmark size={14} fill={isFavorited ? 'currentColor' : 'none'} />
                    {isFavorited ? 'Bookmarked' : 'Bookmark'}
                  </button>

                  <button
                    type="button"
                    onClick={() => void toggleWishlist(book.id)}
                    data-cursor="button"
                    aria-label={isWishlisted ? 'Remove from wishlist' : 'Add to wishlist'}
                    className={`inline-flex h-12 items-center gap-2 border px-4 text-xs font-semibold tracking-[0.1em] uppercase transition-colors whitespace-nowrap shrink-0 ${
                      isWishlisted
                        ? 'border-[var(--accent)] text-[var(--accent)]'
                        : 'border-[var(--border)] text-[var(--muted)] hover:border-[var(--border-strong)] hover:text-[var(--text)]'
                    }`}
                  >
                    <Heart size={14} fill={isWishlisted ? 'currentColor' : 'none'} />
                    {isWishlisted ? 'Saved' : 'Wishlist'}
                  </button>
                </div>

                {/* Visual Reading Progress Indicator */}
                <div className="mt-6 border border-[var(--border)] bg-[var(--bg)] p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="font-semibold tracking-[0.12em] text-[var(--text-strong)] uppercase">
                      Reading Progress
                    </span>
                    <div className="flex items-center gap-3">
                      <span className="font-mono-tabular text-[var(--muted)]">
                        Page {currentPage} of {totalPages}
                      </span>
                      <span className="font-mono-tabular font-semibold text-[var(--accent)]">
                        {progressPercent}%
                      </span>
                    </div>
                  </div>

                  <div
                    role="progressbar"
                    aria-label={`Reading progress for ${book.title}`}
                    aria-valuenow={progressPercent}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    className="mt-2.5 h-2 w-full overflow-hidden bg-[var(--border)]"
                  >
                    <div
                      className="h-full bg-[var(--accent)] transition-all duration-300 ease-out"
                      style={{ width: `${progressPercent}%` }}
                    />
                  </div>

                  <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
                    <input
                      type="range"
                      min={0}
                      max={totalPages}
                      value={currentPage}
                      aria-label="Set current reading page"
                      onChange={(e) =>
                        void updateReadingProgress(book.id, Number(e.target.value), totalPages)
                      }
                      className="min-w-[140px] flex-1 accent-[var(--accent)]"
                    />
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() =>
                          void updateReadingProgress(book.id, Math.max(0, currentPage - 10), totalPages)
                        }
                        aria-label="Go back 10 pages"
                        className="inline-flex h-7 items-center gap-1 border border-[var(--border-strong)] bg-[var(--surface)] px-2 text-[11px] font-medium text-[var(--text)] hover:border-[var(--accent)]"
                      >
                        <Minus size={11} /> 10p
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          void updateReadingProgress(
                            book.id,
                            Math.min(totalPages, currentPage + 10),
                            totalPages
                          )
                        }
                        aria-label="Advance 10 pages"
                        className="inline-flex h-7 items-center gap-1 border border-[var(--border-strong)] bg-[var(--surface)] px-2 text-[11px] font-medium text-[var(--text)] hover:border-[var(--accent)]"
                      >
                        <Plus size={11} /> 10p
                      </button>
                    </div>
                  </div>
                </div>
              </div>

              {/* Synopsis & Editorial Details */}
              <div data-reveal-line className="mt-8 space-y-4">
                <h2 className="font-editorial text-2xl font-semibold text-[var(--text-strong)]">
                  About This Edition
                </h2>
                <p className="text-base leading-relaxed text-[var(--text)]">
                  {book.description}
                </p>
                <p className="text-sm leading-7 text-[var(--muted)]">
                  {book.fullDescription}
                </p>
              </div>

              {/* Bibliographic Specification Grid */}
              <dl
                data-reveal-line
                className="mt-8 grid grid-cols-2 gap-x-8 gap-y-4 border-t border-[var(--border)] pt-6 text-xs sm:grid-cols-3"
              >
                <div>
                  <dt className="text-[var(--muted)]">Published</dt>
                  <dd className="mt-1 font-mono-tabular font-medium text-[var(--text-strong)]">
                    {book.publicationDate}
                  </dd>
                </div>
                <div>
                  <dt className="text-[var(--muted)]">Length</dt>
                  <dd className="mt-1 font-mono-tabular font-medium text-[var(--text-strong)]">
                    {book.pages} pages
                  </dd>
                </div>
                <div>
                  <dt className="text-[var(--muted)]">Format</dt>
                  <dd className="mt-1 font-medium text-[var(--text-strong)]">
                    DRM-Free {book.fileFormat}
                  </dd>
                </div>
                <div>
                  <dt className="text-[var(--muted)]">Language</dt>
                  <dd className="mt-1 font-medium text-[var(--text-strong)]">{book.language}</dd>
                </div>
                {book.isbn && (
                  <div>
                    <dt className="text-[var(--muted)]">ISBN</dt>
                    <dd className="mt-1 font-mono-tabular font-medium text-[var(--text-strong)]">
                      {book.isbn}
                    </dd>
                  </div>
                )}
                <div>
                  <dt className="text-[var(--muted)]">Preview</dt>
                  <dd className="mt-1 font-medium text-[var(--text-strong)]">
                    {book.sampleExcerpt ? 'Chapter Excerpt Available' : 'Not available'}
                  </dd>
                </div>
              </dl>

              {/* Reader Reviews Section */}
              {(settings?.enableReviews ?? true) && (
                <div className="mt-12 border-t border-[var(--border)] pt-8">
                  <div className="flex items-baseline justify-between">
                    <h2 className="font-editorial text-2xl font-semibold text-[var(--text-strong)]">
                      Reader Notes
                    </h2>
                    <span className="font-mono-tabular text-xs text-[var(--muted)]">
                      {reviews.length} {reviews.length === 1 ? 'review' : 'reviews'}
                    </span>
                  </div>

                  {reviewsLoading ? (
                    <div className="mt-4 h-16 animate-pulse rounded bg-[var(--surface-2)]" />
                  ) : reviews.length === 0 ? (
                    <p className="mt-3 text-sm text-[var(--muted)]">
                      No reader notes recorded for this edition yet. Be the first to share your thoughts.
                    </p>
                  ) : (
                    <div className="mt-5 divide-y divide-[var(--border)]">
                      {reviews.map((r) => (
                        <article key={r.id} className="py-4">
                          <div className="flex items-center justify-between gap-2 text-xs">
                            <div className="flex items-center gap-2">
                              <span className="font-semibold text-[var(--text-strong)]">
                                {r.userName}
                              </span>
                              {r.verifiedPurchase && (
                                <span className="text-[var(--success)]">Verified Reader</span>
                              )}
                            </div>
                            <span className="font-mono-tabular text-[var(--muted)]">
                              {r.rating}/5 · {r.createdAt.slice(0, 10)}
                            </span>
                          </div>
                          <h3 className="mt-1.5 text-sm font-semibold text-[var(--text-strong)]">
                            {r.title}
                          </h3>
                          <p className="mt-1 text-sm leading-relaxed text-[var(--muted)]">
                            {r.comment}
                          </p>
                        </article>
                      ))}
                    </div>
                  )}

                  {/* Add Review Form */}
                  <form onSubmit={handleReviewSubmit} className="mt-6 space-y-3 border-t border-[var(--border)] pt-6">
                    <p className="text-xs font-semibold tracking-wider text-[var(--muted)] uppercase">
                      Write a Reader Note
                    </p>
                    <div className="flex items-center gap-1.5">
                      {[1, 2, 3, 4, 5].map((star) => (
                        <button
                          key={star}
                          type="button"
                          onClick={() => setReviewRating(star)}
                          aria-label={`Rate ${star} stars`}
                          className={`p-1 transition-colors ${
                            star <= reviewRating ? 'text-[var(--accent)]' : 'text-[var(--border-strong)]'
                          }`}
                        >
                          <Star size={16} fill={star <= reviewRating ? 'currentColor' : 'none'} />
                        </button>
                      ))}
                    </div>
                    <input
                      type="text"
                      required
                      value={reviewTitle}
                      onChange={(e) => setReviewTitle(e.target.value)}
                      placeholder="Headline for your note"
                      className="w-full border border-[var(--border)] bg-[var(--bg)] px-3.5 py-2.5 text-sm text-[var(--text)] placeholder:text-[var(--muted)] focus:border-[var(--accent)] focus:outline-none"
                    />
                    <textarea
                      required
                      rows={3}
                      value={reviewComment}
                      onChange={(e) => setReviewComment(e.target.value)}
                      placeholder="Share what stood out to you about this edition..."
                      className="w-full border border-[var(--border)] bg-[var(--bg)] px-3.5 py-2.5 text-sm text-[var(--text)] placeholder:text-[var(--muted)] focus:border-[var(--accent)] focus:outline-none"
                    />
                    <button
                      type="submit"
                      disabled={submittingReview}
                      className="border border-[var(--border-strong)] bg-[var(--surface-2)] px-5 py-2 text-xs font-semibold tracking-wider uppercase transition-colors hover:border-[var(--accent)] hover:text-[var(--accent)] disabled:opacity-50"
                    >
                      {submittingReview ? 'Publishing...' : 'Publish Note'}
                    </button>
                  </form>
                </div>
              )}
            </div>

            {/* Right Column: Large Book Cover Presentation */}
            <div className="order-1 lg:sticky lg:top-24 lg:order-2 lg:col-span-5">
              <div
                ref={artRef}
                className="mx-auto aspect-[3/4] w-full max-w-[380px] overflow-hidden rounded-[3px] shadow-[var(--shadow)]"
              >
                <BookCoverArtwork book={book} size="detail" priority />
              </div>
              {book.tags.length > 0 && (
                <p className="mt-5 text-center text-xs text-[var(--muted)]">
                  {book.tags.join(' · ')}
                </p>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
