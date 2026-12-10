import { useEffect, useState } from 'react';
import type { Book, CoverStylePreset } from '../../types';

export function getVersionedImageUrl(url: string | undefined, updatedAt?: string): string {
  const trimmed = (url || '').trim();
  if (!trimmed) return '';
  if (/^(blob:|data:|javascript:)/i.test(trimmed)) return '';

  const isVersionable =
    trimmed.startsWith('/uploads/public/') || /^https:\/\//i.test(trimmed);
  if (!isVersionable || !updatedAt) return trimmed;

  // Never alter signed URLs whose cryptographic signature covers query parameters
  if (/[?&](token|signature|x-amz-signature|x-goog-signature)=/i.test(trimmed)) {
    return trimmed;
  }

  const ts = Date.parse(updatedAt);
  if (!Number.isFinite(ts) || ts <= 0) return trimmed;

  const [baseAndQuery, hash = ''] = trimmed.split('#');
  const [base, query = ''] = baseAndQuery.split('?');
  const params = new URLSearchParams(query);
  params.set('v', String(ts));
  const qs = params.toString();
  return `${base}${qs ? `?${qs}` : ''}${hash ? `#${hash}` : ''}`;
}

interface PaletteSpec {
  bg: string;
  fg: string;
  accent: string;
  band: string;
  motif: 'arch' | 'waves' | 'compass' | 'grid' | 'botanical' | 'monolith';
}

const STYLE_PALETTES: Record<CoverStylePreset, PaletteSpec> = {
  archway: { bg: '#DFC597', fg: '#1D1712', accent: '#A83B23', band: '#F5EFE2', motif: 'arch' },
  lighthouse: { bg: '#1D2C49', fg: '#F4EDE1', accent: '#D2372A', band: '#152036', motif: 'waves' },
  algorithm: { bg: '#2B2E30', fg: '#EFE4C2', accent: '#D2372A', band: '#1D1F21', motif: 'compass' },
  library: { bg: '#311A18', fg: '#F5E7CE', accent: '#C89A54', band: '#231110', motif: 'arch' },
  architecture: { bg: '#D4C8B4', fg: '#1E1A17', accent: '#C2462D', band: '#EAE2D4', motif: 'grid' },
  notebook: { bg: '#224F7A', fg: '#F6F0E5', accent: '#C89B54', band: '#1A3E61', motif: 'botanical' },
  'geometric-crimson': { bg: '#A92D24', fg: '#FCF6EC', accent: '#F0C786', band: '#89221A', motif: 'grid' },
  'editorial-navy': { bg: '#1D2939', fg: '#F2ECE2', accent: '#D2372A', band: '#141D29', motif: 'compass' },
  'monolith-ink': { bg: '#201D1B', fg: '#F0E9DD', accent: '#D6A456', band: '#151311', motif: 'monolith' },
  'minimal-ochre': { bg: '#C78A42', fg: '#1D1611', accent: '#8E281C', band: '#E5CEAA', motif: 'arch' },
  'botanical-slate': { bg: '#374642', fg: '#F3EDE2', accent: '#D2372A', band: '#2A3633', motif: 'botanical' },
  'linen-sage': { bg: '#556353', fg: '#F6F0E6', accent: '#D2372A', band: '#414D40', motif: 'waves' },
};

function resolveCategoryDefaultPalette(book: Book): PaletteSpec {
  if (book.coverStyle && STYLE_PALETTES[book.coverStyle]) {
    return STYLE_PALETTES[book.coverStyle];
  }
  const cat = (book.categoryName || book.categoryId || '').toLowerCase();
  if (cat.includes('fiction')) return STYLE_PALETTES['geometric-crimson'];
  if (cat.includes('tech')) return STYLE_PALETTES.algorithm;
  if (cat.includes('program')) return STYLE_PALETTES['editorial-navy'];
  if (cat.includes('business')) return STYLE_PALETTES['botanical-slate'];
  if (cat.includes('edu')) return STYLE_PALETTES['linen-sage'];
  return STYLE_PALETTES['minimal-ochre'];
}

function CoverMotifSvg({ motif, accent, fg }: { motif: PaletteSpec['motif']; accent: string; fg: string }) {
  if (motif === 'compass') {
    return (
      <svg viewBox="0 0 180 180" className="h-full w-full" aria-hidden="true">
        <circle cx="90" cy="90" r="68" fill="none" stroke={fg} strokeOpacity="0.24" strokeWidth="1" />
        <circle cx="90" cy="90" r="46" fill="none" stroke={accent} strokeOpacity="0.78" strokeWidth="1.25" />
        <circle cx="90" cy="90" r="24" fill="none" stroke={fg} strokeOpacity="0.35" strokeWidth="1" />
        <line x1="20" y1="90" x2="160" y2="90" stroke={fg} strokeOpacity="0.22" strokeWidth="0.9" />
        <line x1="90" y1="20" x2="90" y2="160" stroke={fg} strokeOpacity="0.22" strokeWidth="0.9" />
        <path d="M90 28 L138 118 L42 118 Z" fill="none" stroke={fg} strokeOpacity="0.45" strokeWidth="1.1" />
        <circle cx="90" cy="90" r="4" fill={accent} />
      </svg>
    );
  }
  if (motif === 'grid') {
    return (
      <svg viewBox="0 0 180 180" className="h-full w-full" aria-hidden="true">
        <rect x="24" y="24" width="132" height="132" fill="none" stroke={fg} strokeOpacity="0.28" strokeWidth="1" />
        <rect x="44" y="44" width="92" height="92" fill="none" stroke={accent} strokeOpacity="0.82" strokeWidth="1.2" />
        <rect x="66" y="66" width="48" height="48" fill={accent} fillOpacity="0.22" stroke={fg} strokeOpacity="0.4" />
        <line x1="24" y1="90" x2="156" y2="90" stroke={fg} strokeOpacity="0.2" />
        <line x1="90" y1="24" x2="90" y2="156" stroke={fg} strokeOpacity="0.2" />
      </svg>
    );
  }
  if (motif === 'monolith') {
    return (
      <svg viewBox="0 0 180 180" className="h-full w-full" aria-hidden="true">
        <rect x="52" y="22" width="76" height="136" fill="none" stroke={fg} strokeOpacity="0.35" strokeWidth="1.1" />
        <line x1="28" y1="90" x2="152" y2="90" stroke={accent} strokeWidth="1.5" />
        <circle cx="90" cy="60" r="18" fill="none" stroke={accent} strokeWidth="1.2" />
        <circle cx="90" cy="120" r="18" fill={fg} fillOpacity="0.12" stroke={fg} strokeOpacity="0.45" />
      </svg>
    );
  }
  if (motif === 'botanical') {
    return (
      <svg viewBox="0 0 180 180" className="h-full w-full" aria-hidden="true">
        <path d="M90 154 C90 112 90 68 90 26" stroke={fg} strokeOpacity="0.55" strokeWidth="1.2" fill="none" />
        <path d="M90 120 C62 114 48 92 48 68 C72 72 86 92 90 120 Z" fill={accent} fillOpacity="0.26" stroke={fg} strokeOpacity="0.4" />
        <path d="M90 100 C118 94 132 72 132 48 C108 52 94 72 90 100 Z" fill={fg} fillOpacity="0.14" stroke={fg} strokeOpacity="0.4" />
        <circle cx="90" cy="30" r="4" fill={accent} />
      </svg>
    );
  }
  if (motif === 'waves') {
    return (
      <svg viewBox="0 0 180 180" className="h-full w-full" aria-hidden="true">
        {[46, 68, 90, 112, 134].map((y, idx) => (
          <path
            key={y}
            d={`M18 ${y} Q 54 ${y - 14} 90 ${y} T 162 ${y}`}
            fill="none"
            stroke={idx === 2 ? accent : fg}
            strokeOpacity={idx === 2 ? 0.85 : 0.34}
            strokeWidth={idx === 2 ? 1.6 : 1}
          />
        ))}
        <circle cx="90" cy="32" r="9" fill={accent} fillOpacity="0.85" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 180 180" className="h-full w-full" aria-hidden="true">
      <path
        d="M44 156 L44 82 A46 46 0 0 1 136 82 L136 156"
        fill="none"
        stroke={fg}
        strokeOpacity="0.5"
        strokeWidth="1.4"
      />
      <path
        d="M62 156 L62 86 A28 28 0 0 1 118 86 L118 156"
        fill={accent}
        fillOpacity="0.22"
        stroke={accent}
        strokeWidth="1.2"
      />
      <line x1="26" y1="156" x2="154" y2="156" stroke={fg} strokeOpacity="0.4" strokeWidth="1.1" />
    </svg>
  );
}

export function BookCoverArtwork({
  book,
  size = 'shelf',
  className = '',
  priority = false,
}: {
  book: Book;
  size?: 'shelf' | 'card' | 'detail' | 'thumb';
  className?: string;
  priority?: boolean;
}) {
  const [imgFailed, setImgFailed] = useState(false);
  const palette = resolveCategoryDefaultPalette(book);
  const resolvedCoverSrc = getVersionedImageUrl(book.coverUrl, book.updatedAt);

  useEffect(() => {
    setImgFailed(false);
  }, [resolvedCoverSrc]);

  const hasImage = Boolean(resolvedCoverSrc && !imgFailed);

  const titleClasses =
    size === 'detail'
      ? 'text-[1.7rem] leading-[1.06]'
      : size === 'shelf'
        ? 'text-[1.08rem] leading-[1.1]'
        : size === 'thumb'
          ? 'text-[0.65rem] leading-[1.1]'
          : 'text-[1.15rem] leading-[1.12]';

  if (hasImage) {
    return (
      <div
        className={`relative h-full w-full overflow-hidden select-none ${className}`}
        style={{ backgroundColor: palette.bg }}
      >
        <img
          key={resolvedCoverSrc}
          src={resolvedCoverSrc}
          alt={`${book.title} by ${book.author} book cover`}
          referrerPolicy="no-referrer"
          loading={priority ? 'eager' : 'lazy'}
          decoding="async"
          onError={() => setImgFailed(true)}
          className="h-full w-full object-cover"
        />
        <div
          className="absolute inset-0"
          style={{
            background:
              'linear-gradient(180deg, rgba(16,13,11,0.52) 0%, rgba(16,13,11,0.06) 34%, rgba(16,13,11,0.12) 60%, rgba(16,13,11,0.84) 100%)',
          }}
        />
        <div className="absolute inset-x-0 top-0 flex items-center justify-between px-3.5 pt-3 text-[9px] font-semibold tracking-[0.2em] text-[#F7F1E5]/90 uppercase">
          <span>VINOTH</span>
          <span className="font-mono-tabular">{book.editionLabel || 'EDITION'}</span>
        </div>
        <div className="absolute inset-x-0 bottom-0 p-3.5 text-[#FCF8F0]">
          <p className="mb-1 text-[9px] font-medium tracking-[0.16em] text-[#F5E8D6]/85 uppercase truncate">
            {book.author}
          </p>
          <h4 className={`font-editorial font-semibold tracking-tight text-balance ${titleClasses}`}>
            {book.title}
          </h4>
        </div>
        <div className="pointer-events-none absolute inset-y-0 left-0 w-2.5 bg-gradient-to-r from-black/28 via-white/10 to-transparent" />
      </div>
    );
  }

  // Deliberate branded VINOTH BOOKS default clothbound cover edition (never a grey box!)
  return (
    <div
      className={`relative flex h-full w-full flex-col justify-between overflow-hidden select-none ${className}`}
      style={{ backgroundColor: palette.bg, color: palette.fg }}
    >
      <div
        className="pointer-events-none absolute inset-0 opacity-[0.07]"
        style={{
          backgroundImage:
            'repeating-linear-gradient(0deg, currentColor 0px, transparent 1px, transparent 4px), repeating-linear-gradient(90deg, currentColor 0px, transparent 1px, transparent 4px)',
        }}
      />
      <div
        className="relative z-10 flex items-center justify-between border-b px-3.5 py-2.5 text-[9px] font-semibold tracking-[0.2em] uppercase"
        style={{ borderColor: 'rgba(255,255,255,0.16)', backgroundColor: palette.band }}
      >
        <span>VINOTH BOOKS</span>
        <span className="font-mono-tabular opacity-80">{book.editionLabel || 'ED.'}</span>
      </div>

      <div className="relative z-10 mx-auto flex w-[74%] flex-1 flex-col items-center justify-center py-2">
        <div className="h-full max-h-[150px] w-full">
          <CoverMotifSvg motif={palette.motif} accent={palette.accent} fg={palette.fg} />
        </div>
        {size !== 'thumb' && book.categoryName && (
          <span className="mt-1 text-[8px] font-semibold tracking-[0.22em] uppercase opacity-75">
            {book.categoryName}
          </span>
        )}
      </div>

      <div
        className="relative z-10 border-t px-3.5 py-3"
        style={{ borderColor: 'rgba(255,255,255,0.16)', backgroundColor: palette.band }}
      >
        <p className="mb-1 text-[9px] font-medium tracking-[0.16em] uppercase opacity-75 truncate">
          {book.author}
        </p>
        <h4 className={`font-editorial font-semibold tracking-tight text-balance ${titleClasses}`}>
          {book.title}
        </h4>
      </div>

      <div className="pointer-events-none absolute inset-y-0 left-0 w-2.5 bg-gradient-to-r from-black/24 via-white/10 to-transparent" />
    </div>
  );
}

export function BookSpineArtwork({ book }: { book: Book }) {
  const [imgFailed, setImgFailed] = useState(false);
  const palette = resolveCategoryDefaultPalette(book);
  const resolvedSpineSrc = getVersionedImageUrl(book.spineUrl, book.updatedAt);

  useEffect(() => {
    setImgFailed(false);
  }, [resolvedSpineSrc]);

  if (resolvedSpineSrc && !imgFailed) {
    return (
      <div className="relative h-full w-full overflow-hidden" style={{ backgroundColor: book.spineColor || palette.bg }}>
        <img
          key={resolvedSpineSrc}
          src={resolvedSpineSrc}
          alt={`${book.title} spine`}
          referrerPolicy="no-referrer"
          loading="lazy"
          onError={() => setImgFailed(true)}
          className="h-full w-full object-cover"
        />
      </div>
    );
  }

  return (
    <div
      className="relative flex h-full w-full flex-col items-center justify-between overflow-hidden px-1 py-3 select-none"
      style={{
        backgroundColor: book.spineColor || palette.bg,
        color: book.spineTextColor || palette.fg,
      }}
    >
      <div className="flex w-full flex-col items-center gap-1.5">
        <span
          className="h-1 w-full rounded-[1px]"
          style={{ backgroundColor: book.spineAccentColor || palette.accent }}
        />
        <span className="font-mono-tabular text-[8px] font-medium tracking-[0.14em] opacity-80">
          {(book.editionLabel || 'VB').replace('NO. ', '')}
        </span>
      </div>

      <div
        className="flex flex-1 items-center justify-center overflow-hidden py-2"
        style={{ writingMode: 'vertical-rl', textOrientation: 'mixed' }}
      >
        <span className="font-editorial max-h-full truncate text-[14px] font-semibold tracking-[0.04em]">
          {book.title}
        </span>
      </div>

      <div className="flex w-full flex-col items-center gap-1.5">
        <span className="max-w-full truncate text-[7px] font-semibold tracking-[0.14em] uppercase opacity-75">
          {book.author.split(' ').slice(-1)[0]}
        </span>
        <span
          className="h-0.5 w-3/5 opacity-70"
          style={{ backgroundColor: book.spineAccentColor || palette.accent }}
        />
        <span className="text-[7px] font-bold tracking-[0.2em] opacity-65">VB</span>
      </div>
    </div>
  );
}
