import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, BookOpen } from 'lucide-react';
import type { Book, Category } from '../../types';
import { formatINR } from '../../utils/currency';
import { BookCoverArtwork, BookSpineArtwork } from '../book/BookArtwork';

interface Bookshelf3DProps {
  books: Book[];
  categories: Category[];
  selectedCategoryId: string;
  onSelectCategory: (categoryId: string) => void;
  onOpenBook: (book: Book, originRect?: DOMRect | null) => void;
  loading?: boolean;
  shelfHeightScale?: number;
  shelfShadowIntensity?: number;
  spotlightEnabled?: boolean;
}

function smoothShelfStep(r: number): number {
  if (Math.abs(r) < 1) {
    return (r + Math.sin(Math.PI * r) / Math.PI) / 2;
  }
  return Math.sign(r) * 0.5;
}

function shelfPosition(r: number, ws: number, gap: number, d: number): number {
  const B = smoothShelfStep(r);
  return r * (ws + gap) + (d - ws + 1.6 * gap) * B;
}

function smoothstep(x: number): number {
  const clamped = Math.max(0, Math.min(1, x));
  return clamped * clamped * (3 - 2 * clamped);
}

function mod(n: number, m: number): number {
  return ((n % m) + m) % m;
}

export function Bookshelf3D({
  books,
  categories,
  selectedCategoryId,
  onSelectCategory,
  onOpenBook,
  loading = false,
  shelfHeightScale = 1,
  shelfShadowIntensity = 1,
  spotlightEnabled = true,
}: Bookshelf3DProps) {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const slotRefs = useRef<(HTMLDivElement | null)[]>([]);
  const coverRefs = useRef<(HTMLDivElement | null)[]>([]);
  const captionTitleRef = useRef<HTMLDivElement | null>(null);
  const captionMetaRef = useRef<HTMLDivElement | null>(null);
  const captionDescRef = useRef<HTMLDivElement | null>(null);
  const navBarRef = useRef<HTMLDivElement | null>(null);
  const indicatorRef = useRef<HTMLSpanElement | null>(null);

  const count = books.length;
  const virtualCount = count * 3;

  const [activeIndex, setActiveIndex] = useState(0);
  const [captionBook, setCaptionBook] = useState<Book | null>(books[0] || null);
  const lastDirRef = useRef<1 | -1>(1);

  const animRef = useRef({
    scroll: 0,
    target: 0,
    hoverVirtual: -1,
    activeLogical: 0,
    tiltX: 0,
    tiltY: 0,
    targetTiltX: 0,
    targetTiltY: 0,
    isDragging: false,
    dragMoved: false,
    dragStartX: 0,
    dragStartTarget: 0,
    H: 360,
    ws: 360 * 0.19,
    d: 360 * 0.56,
    gap: 360 * 0.03,
    stageWidth: 1200,
    shadowScale: shelfShadowIntensity,
    lifts: new Float32Array(120),
    reducedMotion: false,
  });

  useEffect(() => {
    animRef.current.shadowScale = shelfShadowIntensity;
  }, [shelfShadowIntensity]);

  // Reset shelf smoothly when category book list changes
  useEffect(() => {
    const s = animRef.current;
    s.scroll = 0;
    s.target = 0;
    s.activeLogical = 0;
    s.hoverVirtual = -1;
    s.lifts = new Float32Array(Math.max(virtualCount + 4, 36));
    setActiveIndex(0);
    setCaptionBook(books[0] || null);
  }, [books, virtualCount]);

  // Masked Web Animations API text slide when active book changes
  const animateCaptionTransition = useCallback((nextBook: Book, dir: 1 | -1) => {
    setCaptionBook(nextBook);
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced) return;

    const els = [captionTitleRef.current, captionMetaRef.current, captionDescRef.current];
    els.forEach((el, idx) => {
      if (!el || typeof el.animate !== 'function') return;
      el.animate(
        [
          { transform: `translate3d(0, ${dir * 105}%, 0)` },
          { transform: 'translate3d(0, 0%, 0)' },
        ],
        {
          duration: 620,
          delay: idx * 55,
          easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)',
          fill: 'both',
        }
      );
    });
  }, []);

  // Measure shelf dimensions with ResizeObserver & admin height scale
  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;

    const measure = () => {
      const rect = stage.getBoundingClientRect();
      const computed = getComputedStyle(document.documentElement).getPropertyValue('--shelf-h');
      const probe = document.createElement('div');
      probe.style.height = computed || '360px';
      probe.style.position = 'absolute';
      probe.style.visibility = 'hidden';
      stage.appendChild(probe);
      const baseH = Math.max(220, Math.min(440, probe.getBoundingClientRect().height || 340));
      stage.removeChild(probe);

      const scaledH = Math.max(210, Math.min(460, baseH * shelfHeightScale));
      const H = rect.width < 640 ? Math.min(scaledH, 275) : scaledH;
      const ws = H * 0.19;
      const d = H * 0.56;
      const gap = H * 0.03;

      animRef.current.H = H;
      animRef.current.ws = ws;
      animRef.current.d = d;
      animRef.current.gap = gap;
      animRef.current.stageWidth = rect.width || window.innerWidth;

      stage.style.setProperty('--H', `${H}px`);
      stage.style.setProperty('--ws', `${ws}px`);
      stage.style.setProperty('--d', `${d}px`);
    };

    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(stage);
    return () => ro.disconnect();
  }, [count, shelfHeightScale]);

  // Single central requestAnimationFrame motion engine
  useEffect(() => {
    if (count === 0) return;

    const mqReduced = window.matchMedia('(prefers-reduced-motion: reduce)');
    animRef.current.reducedMotion = mqReduced.matches;
    const onMqChange = (e: MediaQueryListEvent) => {
      animRef.current.reducedMotion = e.matches;
    };
    mqReduced.addEventListener('change', onMqChange);

    let rafId = 0;
    let previousTime = performance.now();

    const animate = (now: number) => {
      if (document.hidden) {
        previousTime = now;
        rafId = requestAnimationFrame(animate);
        return;
      }

      const dt = Math.min((now - previousTime) / 1000, 0.05);
      previousTime = now;

      const s = animRef.current;

      // 1. Update shelf spring
      if (s.reducedMotion) {
        s.scroll = s.target;
      } else {
        const k = s.isDragging ? 18 : 5.2;
        const ease = 1 - Math.exp(-k * dt);
        s.scroll += (s.target - s.scroll) * ease;
        if (!s.isDragging && Math.abs(s.target - s.scroll) < 0.0006) {
          s.scroll = s.target;
        }
      }

      // 2. Smooth pointer tilt
      const tiltEase = s.reducedMotion ? 1 : 1 - Math.exp(-7 * dt);
      s.tiltX += (s.targetTiltX - s.tiltX) * tiltEase;
      s.tiltY += (s.targetTiltY - s.tiltY) * tiltEase;

      // 3. Detect logical active book changes
      const nearestTarget = Math.round(s.target);
      const nextLogical = mod(nearestTarget, count);
      if (nextLogical !== s.activeLogical) {
        const delta = s.target - s.scroll;
        lastDirRef.current = delta >= 0 ? 1 : -1;
        s.activeLogical = nextLogical;
        setActiveIndex(nextLogical);
        const nb = books[nextLogical];
        if (nb) animateCaptionTransition(nb, lastDirRef.current);
      }

      // 4. Update each virtual book cuboid transform & cull off-screen
      const { H, ws, d, gap, stageWidth, shadowScale } = s;
      const liftEase = s.reducedMotion ? 1 : 1 - Math.exp(-12 * dt);
      const baseScroll = mod(s.scroll, count) + count;
      const cullHalf = stageWidth * 0.5 + d * 1.4;

      for (let v = 0; v < virtualCount; v++) {
        const el = slotRefs.current[v];
        if (!el) continue;

        let r = v - baseScroll;
        const span = count * 3;
        if (r > span / 2) r -= span;
        if (r < -span / 2) r += span;

        const x = shelfPosition(r, ws, gap, d);

        if (Math.abs(x) > cullHalf) {
          if (el.style.visibility !== 'hidden') {
            el.style.visibility = 'hidden';
          }
          continue;
        }
        if (el.style.visibility === 'hidden') {
          el.style.visibility = 'visible';
        }

        const absR = Math.abs(r);
        const openness = smoothstep(Math.max(0, 1 - absR));

        const liftTarget = !s.reducedMotion && s.hoverVirtual === v && openness < 0.55 ? 1 : 0;
        const currentLift = s.lifts[v] || 0;
        const nextLift = currentLift + (liftTarget - currentLift) * liftEase;
        s.lifts[v] = nextLift;

        const rotateY = -90 * openness + (s.reducedMotion ? 0 : s.tiltY * openness);
        const rotateX = s.reducedMotion ? 0 : s.tiltX * openness;
        const rotateZ = -4.5 * openness;

        const translateZ = openness * 0.2 * H + nextLift * 0.06 * H;
        const translateY = -openness * 0.025 * H - nextLift * 0.045 * H;

        el.style.transform = `translate3d(${x.toFixed(2)}px, ${translateY.toFixed(2)}px, ${translateZ.toFixed(2)}px) rotateZ(${rotateZ.toFixed(2)}deg) rotateX(${rotateX.toFixed(2)}deg) rotateY(${rotateY.toFixed(2)}deg)`;

        const zIdx = Math.round(500 - absR * 30 + openness * 120 + nextLift * 15);
        el.style.zIndex = String(zIdx);

        el.style.setProperty('--spine-shade', openness.toFixed(3));
        el.style.setProperty('--cover-shade', (1 - openness).toFixed(3));
        el.style.setProperty(
          '--shadow-opacity',
          Math.min(1, (0.36 + openness * 0.36 + nextLift * 0.14) * shadowScale).toFixed(3)
        );
      }

      rafId = requestAnimationFrame(animate);
    };

    rafId = requestAnimationFrame(animate);

    return () => {
      cancelAnimationFrame(rafId);
      mqReduced.removeEventListener('change', onMqChange);
    };
  }, [books, count, virtualCount, animateCaptionTransition]);

  const stepShelf = useCallback(
    (delta: number) => {
      if (count === 0) return;
      lastDirRef.current = delta >= 0 ? 1 : -1;
      animRef.current.target = Math.round(animRef.current.target) + delta;
    },
    [count]
  );

  const openCurrentBook = useCallback(() => {
    const activeBook = books[activeIndex];
    if (!activeBook) return;
    const centerVirtual = count + activeIndex;
    const coverEl = coverRefs.current[centerVirtual] || slotRefs.current[centerVirtual];
    const rect = coverEl ? coverEl.getBoundingClientRect() : null;
    onOpenBook(activeBook, rect);
  }, [books, activeIndex, count, onOpenBook]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) return;
      if (e.key === 'ArrowRight') {
        e.preventDefault();
        stepShelf(1);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        stepShelf(-1);
      } else if (e.key === 'Enter' && document.activeElement === stageRef.current) {
        e.preventDefault();
        openCurrentBook();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [stepShelf, openCurrentBook]);

  const wheelAccRef = useRef(0);
  const wheelTimerRef = useRef<number | null>(null);
  const onWheel = useCallback(
    (e: React.WheelEvent<HTMLDivElement>) => {
      if (count <= 1) return;
      const dominant = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
      if (Math.abs(dominant) < 4) return;
      wheelAccRef.current += dominant;
      if (Math.abs(wheelAccRef.current) >= 48) {
        const dir = wheelAccRef.current > 0 ? 1 : -1;
        stepShelf(dir);
        wheelAccRef.current = 0;
      }
      if (wheelTimerRef.current) window.clearTimeout(wheelTimerRef.current);
      wheelTimerRef.current = window.setTimeout(() => {
        wheelAccRef.current = 0;
      }, 140);
    },
    [count, stepShelf]
  );

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    const s = animRef.current;
    s.isDragging = true;
    s.dragMoved = false;
    s.dragStartX = e.clientX;
    s.dragStartTarget = s.target;
  };

  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const s = animRef.current;
    const stage = stageRef.current;
    if (stage) {
      const rect = stage.getBoundingClientRect();
      const nx = ((e.clientX - rect.left) / rect.width - 0.5) * 2;
      const ny = ((e.clientY - rect.top) / rect.height - 0.5) * 2;
      s.targetTiltY = Math.max(-10, Math.min(10, nx * 9));
      s.targetTiltX = Math.max(-7, Math.min(7, -ny * 6.5));
    }

    if (!s.isDragging) return;
    const dx = e.clientX - s.dragStartX;
    if (Math.abs(dx) > 6) {
      s.dragMoved = true;
    }
    const pixelsPerBook = Math.max(68, s.ws * 1.45);
    s.target = s.dragStartTarget - dx / pixelsPerBook;
  };

  const endDrag = () => {
    const s = animRef.current;
    if (!s.isDragging) return;
    s.isDragging = false;
    s.target = Math.round(s.target);
  };

  const onPointerLeave = () => {
    animRef.current.targetTiltX = 0;
    animRef.current.targetTiltY = 0;
    animRef.current.hoverVirtual = -1;
    endDrag();
  };

  const handleBookClick = (virtualIndex: number, book: Book) => {
    const s = animRef.current;
    if (s.dragMoved) return;

    const baseScroll = mod(s.scroll, count) + count;
    let r = virtualIndex - baseScroll;
    const span = count * 3;
    if (r > span / 2) r -= span;
    if (r < -span / 2) r += span;

    if (Math.abs(r) < 0.38) {
      const coverEl = coverRefs.current[virtualIndex] || slotRefs.current[virtualIndex];
      onOpenBook(book, coverEl ? coverEl.getBoundingClientRect() : null);
    } else {
      lastDirRef.current = r >= 0 ? 1 : -1;
      s.target = Math.round(s.scroll + r);
    }
  };

  const categoryItems = useMemo(
    () => [{ id: 'all', name: 'All Books' }, ...categories.map((c) => ({ id: c.id, name: c.name }))],
    [categories]
  );

  useEffect(() => {
    const container = navBarRef.current;
    const indicator = indicatorRef.current;
    if (!container || !indicator) return;
    const activeBtn = container.querySelector<HTMLButtonElement>(
      `[data-cat-id="${selectedCategoryId}"]`
    );
    if (!activeBtn) return;
    indicator.style.width = `${activeBtn.offsetWidth}px`;
    indicator.style.transform = `translate3d(${activeBtn.offsetLeft}px, 0, 0)`;
  }, [selectedCategoryId, categoryItems]);

  const virtualBooks = useMemo(() => {
    const list: Array<{ virtualIndex: number; book: Book; itemIndex: number }> = [];
    for (let copy = 0; copy < 3; copy++) {
      for (let i = 0; i < books.length; i++) {
        list.push({
          virtualIndex: copy * books.length + i,
          book: books[i],
          itemIndex: i,
        });
      }
    }
    return list;
  }, [books]);

  const displayedBook = captionBook || books[activeIndex] || null;
  const activePrice = displayedBook
    ? displayedBook.discountPrice && displayedBook.discountPrice < displayedBook.price
      ? displayedBook.discountPrice
      : displayedBook.price
    : 0;

  return (
    <section aria-label="Interactive 3D Bookshelf" className="relative z-10 w-full">
      {/* Category Filter Navigation */}
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <div className="flex items-center justify-center">
          <div
            ref={navBarRef}
            role="tablist"
            aria-label="Book categories"
            className="relative flex max-w-full items-center gap-1 overflow-x-auto border-b border-[var(--border)] pb-2.5"
          >
            {categoryItems.map((cat) => {
              const isSelected = selectedCategoryId === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  role="tab"
                  aria-selected={isSelected}
                  data-cat-id={cat.id}
                  data-cursor="button"
                  onClick={() => onSelectCategory(cat.id)}
                  className={`px-3.5 py-1.5 text-xs font-medium tracking-wide whitespace-nowrap shrink-0 transition-colors duration-200 ${
                    isSelected
                      ? 'text-[var(--text-strong)]'
                      : 'text-[var(--muted)] hover:text-[var(--text)]'
                  }`}
                >
                  {cat.name}
                </button>
              );
            })}
            <span
              ref={indicatorRef}
              aria-hidden="true"
              className="pointer-events-none absolute bottom-0 left-0 h-[2px] bg-[var(--accent)] transition-[transform,width] duration-300 ease-[cubic-bezier(0.2,0.8,0.2,1)]"
            />
          </div>
        </div>
      </div>

      {/* 3D Bookshelf Stage */}
      {loading ? (
        <div className="mx-auto flex h-[380px] max-w-5xl items-end justify-center gap-3 px-6 pb-10">
          {Array.from({ length: 9 }).map((_, idx) => (
            <div
              key={idx}
              className={`animate-pulse rounded-xs bg-[var(--surface-2)] ${
                idx === 4 ? 'h-[310px] w-[190px]' : 'h-[290px] w-[54px]'
              }`}
            />
          ))}
        </div>
      ) : count === 0 ? (
        <div className="mx-auto flex h-[320px] max-w-xl flex-col items-center justify-center px-6 text-center">
          <BookOpen size={28} strokeWidth={1.5} className="mb-3 text-[var(--muted)]" />
          <p className="font-editorial text-2xl text-[var(--text-strong)]">
            No editions in this shelf yet
          </p>
          <p className="mt-1.5 text-sm text-[var(--muted)]">
            Select another category or view the full curated collection.
          </p>
          <button
            type="button"
            onClick={() => onSelectCategory('all')}
            className="mt-5 border border-[var(--border-strong)] bg-[var(--surface)] px-5 py-2 text-xs font-semibold tracking-wider uppercase transition-colors hover:border-[var(--accent)] hover:text-[var(--accent)]"
          >
            View All Books
          </button>
        </div>
      ) : (
        <div className="relative mx-auto w-full max-w-[1600px]">
          <button
            type="button"
            onClick={() => stepShelf(-1)}
            aria-label="Previous book"
            data-cursor="button"
            className="absolute top-1/2 left-3 z-40 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full border border-[var(--border)] bg-[var(--surface)]/90 text-[var(--text)] shadow-[var(--shadow-sm)] backdrop-blur-xs transition-all duration-200 hover:border-[var(--accent)] hover:text-[var(--accent)] sm:left-6"
          >
            <ArrowLeft size={17} strokeWidth={1.75} />
          </button>
          <button
            type="button"
            onClick={() => stepShelf(1)}
            aria-label="Next book"
            data-cursor="button"
            className="absolute top-1/2 right-3 z-40 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full border border-[var(--border)] bg-[var(--surface)]/90 text-[var(--text)] shadow-[var(--shadow-sm)] backdrop-blur-xs transition-all duration-200 hover:border-[var(--accent)] hover:text-[var(--accent)] sm:right-6"
          >
            <ArrowRight size={17} strokeWidth={1.75} />
          </button>

          <div
            ref={stageRef}
            tabIndex={0}
            role="region"
            aria-label="3D interactive bookshelf. Use left and right arrow keys to browse and Enter to open the selected book."
            onWheel={onWheel}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={endDrag}
            onPointerCancel={endDrag}
            onPointerLeave={onPointerLeave}
            className="bookshelf-stage focus:outline-none"
          >
            {spotlightEnabled && <div className="shelf-active-spotlight" />}
            <div className="shelf-ledge" />
            <div className="bookshelf-world">
              {virtualBooks.map(({ virtualIndex, book, itemIndex }) => {
                const isSelectedLogical = itemIndex === activeIndex;
                const isPriority = itemIndex === activeIndex || Math.abs(itemIndex - activeIndex) <= 1;
                return (
                  <div
                    key={`${virtualIndex}_${book.id}`}
                    ref={(el) => {
                      slotRefs.current[virtualIndex] = el;
                    }}
                    onPointerEnter={() => {
                      animRef.current.hoverVirtual = virtualIndex;
                    }}
                    onPointerLeave={() => {
                      if (animRef.current.hoverVirtual === virtualIndex) {
                        animRef.current.hoverVirtual = -1;
                      }
                    }}
                    onClick={() => handleBookClick(virtualIndex, book)}
                    data-cursor={isSelectedLogical ? 'open-book' : 'spine'}
                    aria-label={`${book.title} by ${book.author}`}
                    className="book-slot"
                  >
                    <div className="book-face book-spine">
                      <BookSpineArtwork book={book} />
                    </div>
                    <div
                      ref={(el) => {
                        coverRefs.current[virtualIndex] = el;
                      }}
                      className="book-face book-cover"
                    >
                      <BookCoverArtwork book={book} size="shelf" priority={isPriority} />
                    </div>
                    <div className="book-face book-back" />
                    <div className="book-face book-pages" />
                    <div className="book-face book-top-edge" />
                    <div className="book-floor-shadow" />
                  </div>
                );
              })}
            </div>
          </div>

          {displayedBook && (
            <div className="mx-auto mt-1 max-w-2xl px-4 text-center sm:px-6">
              <div className="overflow-hidden">
                <div ref={captionTitleRef}>
                  <button
                    type="button"
                    onClick={openCurrentBook}
                    data-cursor="button"
                    className="font-editorial text-3xl font-semibold tracking-tight text-[var(--text-strong)] transition-colors hover:text-[var(--accent)] sm:text-4xl text-balance"
                  >
                    {displayedBook.title}
                  </button>
                </div>
              </div>

              <div className="mt-2 overflow-hidden">
                <div
                  ref={captionMetaRef}
                  className="flex flex-wrap items-center justify-center gap-2 text-xs text-[var(--muted)]"
                >
                  <span className="font-medium text-[var(--text)]">{displayedBook.author}</span>
                  <span aria-hidden="true">·</span>
                  <span>{displayedBook.categoryName || 'Edition'}</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono-tabular">
                    {displayedBook.publicationDate.slice(0, 4)}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono-tabular font-semibold text-[var(--text-strong)]">
                    {formatINR(activePrice)}
                  </span>
                </div>
              </div>

              <div className="mt-3 overflow-hidden">
                <div ref={captionDescRef}>
                  <p className="mx-auto max-w-xl text-sm leading-relaxed text-[var(--muted)] line-clamp-2">
                    {displayedBook.description}
                  </p>
                </div>
              </div>

              <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
                <button
                  type="button"
                  onClick={openCurrentBook}
                  data-cursor="button"
                  className="inline-flex h-10 items-center gap-2 bg-[var(--accent)] px-6 text-xs font-semibold tracking-[0.12em] text-[#FFFCF6] uppercase transition-colors duration-200 hover:bg-[var(--accent-hover)] whitespace-nowrap shrink-0"
                >
                  Open Edition — {formatINR(activePrice)}
                </button>
                <span className="font-mono-tabular text-xs text-[var(--muted)]">
                  {String(activeIndex + 1).padStart(2, '0')} / {String(count).padStart(2, '0')}
                </span>
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
