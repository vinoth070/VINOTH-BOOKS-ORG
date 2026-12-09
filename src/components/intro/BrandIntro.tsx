import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  evaluateIntroEligibility,
  markIntroSeenInSession,
} from './introEligibility';

export type IntroPhase =
  | 'initial'
  | 'logo_reveal'
  | 'title_reveal'
  | 'transition'
  | 'skipped'
  | 'completed';

interface IntroParticle {
  id: number;
  left: string;
  top: string;
  size: number;
  delay: string;
  duration: string;
  desktopOnly?: boolean;
}

const GOLD_PARTICLES: readonly IntroParticle[] = [
  { id: 1, left: '22%', top: '62%', size: 2.5, delay: '0.25s', duration: '3.4s' },
  { id: 2, left: '36%', top: '44%', size: 2, delay: '0.6s', duration: '3.2s' },
  { id: 3, left: '64%', top: '42%', size: 2.5, delay: '0.45s', duration: '3.6s' },
  { id: 4, left: '76%', top: '58%', size: 2, delay: '0.85s', duration: '3.1s' },
  { id: 5, left: '48%', top: '34%', size: 2, delay: '0.5s', duration: '3.3s' },
  { id: 6, left: '54%', top: '66%', size: 2.5, delay: '0.9s', duration: '3.5s' },
  { id: 7, left: '16%', top: '46%', size: 2, delay: '0.7s', duration: '3.5s', desktopOnly: true },
  { id: 8, left: '84%', top: '44%', size: 2.5, delay: '0.4s', duration: '3.3s', desktopOnly: true },
  { id: 9, left: '29%', top: '72%', size: 2, delay: '1.0s', duration: '3.2s', desktopOnly: true },
  { id: 10, left: '71%', top: '70%', size: 2, delay: '0.75s', duration: '3.4s', desktopOnly: true },
  { id: 11, left: '42%', top: '26%', size: 2, delay: '0.35s', duration: '3.6s', desktopOnly: true },
  { id: 12, left: '60%', top: '28%', size: 2.5, delay: '0.95s', duration: '3.3s', desktopOnly: true },
];

// Timeline milestones (~4.1s total experience, 5.2s hard failsafe)
const T_LOGO_REVEAL_MS = 280;
const T_TITLE_REVEAL_MS = 1480;
const T_TRANSITION_MS = 3150;
const T_COMPLETE_MS = 4050;
const T_FAILSAFE_MS = 5200;

class IntroErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { failed: boolean }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { failed: false };
  }

  static getDerivedStateFromError(): { failed: boolean } {
    return { failed: true };
  }

  componentDidCatch(): void {
    markIntroSeenInSession();
  }

  render() {
    if (this.state.failed) {
      return null;
    }
    return this.props.children;
  }
}

function BrandIntroOverlay({ currentView }: { currentView: string }) {
  const [phase, setPhase] = useState<IntroPhase>(() => {
    const check = evaluateIntroEligibility(currentView);
    if (!check.eligible) {
      return 'completed';
    }
    // Mark session seen immediately so refreshes or remounts never replay
    markIntroSeenInSession();
    return 'initial';
  });

  const [logoFailed, setLogoFailed] = useState(false);
  const overlayRef = useRef<HTMLDivElement | null>(null);
  const dismissedRef = useRef(phase === 'completed');
  const skipTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (skipTimerRef.current !== null) {
        window.clearTimeout(skipTimerRef.current);
        skipTimerRef.current = null;
      }
    };
  }, []);

  const finishIntro = useCallback((viaSkip: boolean) => {
    if (dismissedRef.current) return;
    dismissedRef.current = true;
    markIntroSeenInSession();
    if (viaSkip) {
      setPhase('skipped');
      skipTimerRef.current = window.setTimeout(() => {
        skipTimerRef.current = null;
        setPhase('completed');
      }, 160);
    } else {
      setPhase('completed');
    }
  }, []);

  // If the app navigates away from home while the intro is active (e.g., auth redirect resolved),
  // dismiss immediately without blocking navigation.
  useEffect(() => {
    if (currentView !== 'home' && !dismissedRef.current) {
      dismissedRef.current = true;
      markIntroSeenInSession();
      setPhase('completed');
    }
  }, [currentView]);

  // Orchestrate scene timeline once with strict cleanup and hard failsafe timeout
  useEffect(() => {
    if (dismissedRef.current) return;

    const timers: number[] = [];
    const schedule = (fn: () => void, ms: number) => {
      timers.push(window.setTimeout(fn, ms));
    };

    schedule(() => {
      if (!dismissedRef.current) setPhase('logo_reveal');
    }, T_LOGO_REVEAL_MS);

    schedule(() => {
      if (!dismissedRef.current) setPhase('title_reveal');
    }, T_TITLE_REVEAL_MS);

    schedule(() => {
      if (!dismissedRef.current) setPhase('transition');
    }, T_TRANSITION_MS);

    schedule(() => {
      finishIntro(false);
    }, T_COMPLETE_MS);

    schedule(() => {
      finishIntro(false);
    }, T_FAILSAFE_MS);

    return () => {
      for (const id of timers) {
        window.clearTimeout(id);
      }
    };
  }, [finishIntro]);

  // Lock background scroll once while the overlay is active (never toggling across intermediate phases)
  // and restore the exact previous overflow value safely on dismissal, completion, or unmount.
  const isOverlayActive = phase !== 'completed';
  useEffect(() => {
    if (!isOverlayActive) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      if (document.body.style.overflow === 'hidden') {
        document.body.style.overflow = prevOverflow;
      }
    };
  }, [isOverlayActive]);

  // Scoped Escape key listener attached strictly while the intro overlay is active
  // and removed immediately once skipped, completed, or unmounted.
  useEffect(() => {
    if (phase === 'completed' || phase === 'skipped') return;

    const handleOverlayEscape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      if (!overlayRef.current || dismissedRef.current) return;
      event.preventDefault();
      event.stopPropagation();
      finishIntro(true);
    };

    window.addEventListener('keydown', handleOverlayEscape);
    return () => {
      window.removeEventListener('keydown', handleOverlayEscape);
    };
  }, [phase, finishIntro]);

  if (phase === 'completed') {
    return null;
  }

  const isLogoVisible =
    phase === 'logo_reveal' || phase === 'title_reveal' || phase === 'transition';
  const isTitleVisible = phase === 'title_reveal' || phase === 'transition';
  const isTransitioning = phase === 'transition';
  const isSkipped = phase === 'skipped';

  return (
    <div
      ref={overlayRef}
      role="dialog"
      aria-modal="true"
      aria-label="VINOTH BOOKS brand introduction"
      className={`vinoth-intro-stage fixed inset-0 z-[120] flex flex-col items-center justify-center overflow-hidden px-5 select-none ${
        isTransitioning ? 'vinoth-intro-stage--exit' : ''
      } ${isSkipped ? 'vinoth-intro-stage--skip' : ''}`}
    >
      {/* Subtle volumetric center gold ambient bloom */}
      <div
        aria-hidden="true"
        className={`vinoth-intro-ambient pointer-events-none absolute inset-0 ${
          isLogoVisible ? 'vinoth-intro-ambient--lit' : ''
        } ${isTransitioning ? 'vinoth-intro-ambient--expand' : ''}`}
      />

      {/* Soft circular expanding golden reveal halo during final transition */}
      <div
        aria-hidden="true"
        className={`vinoth-intro-portal pointer-events-none absolute ${
          isTransitioning ? 'vinoth-intro-portal--open' : ''
        }`}
      />

      {/* Restrained drifting gold dust particles (fewer rendered on narrow mobile viewports) */}
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
        {GOLD_PARTICLES.map((p) => (
          <span
            key={p.id}
            className={`vinoth-intro-particle absolute rounded-full ${
              p.desktopOnly ? 'hidden sm:block' : 'block'
            }`}
            style={{
              left: p.left,
              top: p.top,
              width: `${p.size}px`,
              height: `${p.size}px`,
              animationDelay: p.delay,
              animationDuration: p.duration,
            }}
          />
        ))}
      </div>

      {/* Main Centered Brand Composition */}
      <div
        className={`vinoth-intro-composition relative z-10 flex w-full max-w-3xl flex-col items-center text-center ${
          isTransitioning ? 'vinoth-intro-composition--forward' : ''
        }`}
      >
        {/* Scene One: Existing VINOTH BOOKS Logo Reveal */}
        <div
          className={`vinoth-intro-logo-wrap relative flex items-center justify-center ${
            isLogoVisible ? 'vinoth-intro-logo-wrap--visible' : ''
          }`}
        >
          {/* Warm halo behind emblem */}
          <div
            aria-hidden="true"
            className={`vinoth-intro-logo-halo pointer-events-none absolute inset-[-18%] rounded-full ${
              isLogoVisible ? 'vinoth-intro-logo-halo--active' : ''
            }`}
          />

          <div className="vinoth-intro-logo-frame relative aspect-square w-36 overflow-hidden sm:w-48 md:w-56">
            {!logoFailed ? (
              <img
                src="/pwa-512x512.png"
                alt="VINOTH BOOKS official emblem"
                width={512}
                height={512}
                decoding="async"
                fetchPriority="high"
                onError={() => setLogoFailed(true)}
                className="vinoth-intro-logo-img h-full w-full object-contain"
              />
            ) : (
              <div className="flex h-full w-full items-center justify-center rounded-full border border-[#d6ab5a]/35 bg-[#0c0a08]/90">
                <span className="font-editorial text-4xl font-semibold tracking-[0.2em] text-[#e7c47a] sm:text-5xl">
                  VB
                </span>
              </div>
            )}

            {/* Gentle single-pass golden light sweep across emblem */}
            {isLogoVisible && (
              <div
                aria-hidden="true"
                className="vinoth-intro-logo-sweep pointer-events-none absolute inset-0"
              />
            )}
          </div>
        </div>

        {/* Hairline decorative gold rule */}
        <div
          aria-hidden="true"
          className={`vinoth-intro-rule mt-3 h-px w-24 sm:mt-4 sm:w-36 ${
            isTitleVisible ? 'vinoth-intro-rule--visible' : ''
          }`}
        />

        {/* Scene Two: Layered 3D Metallic Gold Calligraphic Brand Typography */}
        <div
          className={`vinoth-intro-title-wrap relative mt-2 max-w-full sm:mt-3 ${
            isTitleVisible ? 'vinoth-intro-title-wrap--visible' : ''
          }`}
        >
          <h1
            aria-label="VINOTH BOOKS"
            className="vinoth-intro-title-stack relative inline-block max-w-full"
          >
            {/* Extruded bronze 3D depth & soft golden aura layer */}
            <span aria-hidden="true" className="vinoth-intro-title-depth block">
              Vinoth Books
            </span>
            {/* Foreground metallic champagne-to-bronze gold foil + specular sheen */}
            <span
              className={`vinoth-intro-title-foil block ${
                isTitleVisible ? 'vinoth-intro-title-foil--sheen' : ''
              }`}
            >
              Vinoth Books
            </span>
          </h1>
        </div>
      </div>

      {/* Keyboard-Accessible Skip Intro Control */}
      <button
        type="button"
        onClick={() => finishIntro(true)}
        className="fixed right-5 bottom-6 z-20 inline-flex min-h-[40px] items-center gap-2 border border-[#d9b366]/35 bg-[#0b0908]/80 px-4 py-2 text-[11px] font-medium tracking-[0.2em] text-[#ebd298] uppercase backdrop-blur-sm transition-colors hover:border-[#f0cf85]/70 hover:bg-[#17120d]/90 hover:text-[#fff3cf] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#e8c170] sm:right-8 sm:bottom-8"
      >
        Skip Intro
      </button>
    </div>
  );
}

export function BrandIntro({ currentView }: { currentView: string }) {
  return (
    <IntroErrorBoundary>
      <BrandIntroOverlay currentView={currentView} />
    </IntroErrorBoundary>
  );
}
