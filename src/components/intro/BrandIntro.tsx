import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Volume2, VolumeX } from 'lucide-react';
import { useApp } from '../../app/providers/AppProvider';
import {
  DEFAULT_INTRO_LOGO_PATH,
  DEFAULT_INTRO_SETTINGS,
  computeIntroTimeline,
  isSafeIntroAudioUrl,
  isSafeIntroLogoUrl,
  type IntroParticleDensity,
  type IntroParticleSpeed,
  type IntroSettings,
  type IntroTransitionEasing,
} from '../../utils/introSettings';
import {
  evaluateIntroEligibility,
  markIntroSeen,
  markIntroSeenInSession,
  readCachedIntroSettings,
  writeCachedIntroSettings,
} from './introEligibility';

export type IntroPhase =
  | 'pending_config'
  | 'initial'
  | 'logo_reveal'
  | 'title_reveal'
  | 'transition'
  | 'skipped'
  | 'completed';

const FIRST_VISIT_BOOTSTRAP_WAIT_MS = 450;

export function resolveFirstVisitIntroBoot(params: {
  isPreview: boolean;
  currentView: string;
  previewSettings?: IntroSettings;
  siteIntroSettings?: IntroSettings | null;
  cachedIntroSettings?: IntroSettings | null;
}): { phase: 'pending_config' | 'initial' | 'completed'; settings: IntroSettings; shouldMarkSeen: boolean } {
  if (params.isPreview) {
    return {
      phase: 'initial',
      settings: params.previewSettings || DEFAULT_INTRO_SETTINGS,
      shouldMarkSeen: false,
    };
  }
  const known = params.siteIntroSettings || params.cachedIntroSettings || null;
  if (known) {
    const check = evaluateIntroEligibility(params.currentView, known);
    if (!check.eligible) {
      return { phase: 'completed', settings: known, shouldMarkSeen: false };
    }
    return { phase: 'initial', settings: known, shouldMarkSeen: true };
  }
  // No local cache and bootstrap has not resolved yet: verify static eligibility first
  const baseline = evaluateIntroEligibility(params.currentView, null);
  if (!baseline.eligible) {
    return { phase: 'completed', settings: DEFAULT_INTRO_SETTINGS, shouldMarkSeen: false };
  }
  return { phase: 'pending_config', settings: DEFAULT_INTRO_SETTINGS, shouldMarkSeen: false };
}

export interface BrandIntroProps {
  currentView: string;
  mode?: 'live' | 'preview';
  previewSettings?: IntroSettings;
  previewViewport?: 'desktop' | 'mobile';
  onPreviewComplete?: () => void;
}

interface IntroParticle {
  id: number;
  left: string;
  top: string;
  size: number;
  delaySec: number;
  baseDurationSec: number;
  tier: 'low' | 'balanced' | 'rich';
  desktopOnly?: boolean;
}

const GOLD_PARTICLES: readonly IntroParticle[] = [
  { id: 1, left: '22%', top: '62%', size: 2.5, delaySec: 0.25, baseDurationSec: 3.4, tier: 'low' },
  { id: 2, left: '36%', top: '44%', size: 2, delaySec: 0.6, baseDurationSec: 3.2, tier: 'low' },
  { id: 3, left: '64%', top: '42%', size: 2.5, delaySec: 0.45, baseDurationSec: 3.6, tier: 'low' },
  { id: 4, left: '76%', top: '58%', size: 2, delaySec: 0.85, baseDurationSec: 3.1, tier: 'low' },
  { id: 5, left: '48%', top: '34%', size: 2, delaySec: 0.5, baseDurationSec: 3.3, tier: 'low' },
  { id: 6, left: '54%', top: '66%', size: 2.5, delaySec: 0.9, baseDurationSec: 3.5, tier: 'low' },
  { id: 7, left: '16%', top: '46%', size: 2, delaySec: 0.7, baseDurationSec: 3.5, tier: 'balanced', desktopOnly: true },
  { id: 8, left: '84%', top: '44%', size: 2.5, delaySec: 0.4, baseDurationSec: 3.3, tier: 'balanced', desktopOnly: true },
  { id: 9, left: '29%', top: '72%', size: 2, delaySec: 1.0, baseDurationSec: 3.2, tier: 'balanced', desktopOnly: true },
  { id: 10, left: '71%', top: '70%', size: 2, delaySec: 0.75, baseDurationSec: 3.4, tier: 'balanced', desktopOnly: true },
  { id: 11, left: '42%', top: '26%', size: 2, delaySec: 0.35, baseDurationSec: 3.6, tier: 'balanced', desktopOnly: true },
  { id: 12, left: '60%', top: '28%', size: 2.5, delaySec: 0.95, baseDurationSec: 3.3, tier: 'balanced', desktopOnly: true },
  { id: 13, left: '12%', top: '66%', size: 2, delaySec: 0.55, baseDurationSec: 3.8, tier: 'rich', desktopOnly: true },
  { id: 14, left: '88%', top: '64%', size: 2, delaySec: 0.65, baseDurationSec: 3.7, tier: 'rich', desktopOnly: true },
  { id: 15, left: '24%', top: '30%', size: 2.5, delaySec: 0.8, baseDurationSec: 3.5, tier: 'rich' },
  { id: 16, left: '78%', top: '30%', size: 2, delaySec: 0.42, baseDurationSec: 3.4, tier: 'rich' },
  { id: 17, left: '44%', top: '76%', size: 2, delaySec: 1.1, baseDurationSec: 3.6, tier: 'rich', desktopOnly: true },
  { id: 18, left: '58%', top: '22%', size: 2, delaySec: 0.52, baseDurationSec: 3.5, tier: 'rich', desktopOnly: true },
];

function getEasingCss(easing: IntroTransitionEasing): string {
  if (easing === 'smooth') return 'cubic-bezier(0.4, 0, 0.2, 1)';
  if (easing === 'dramatic') return 'cubic-bezier(0.16, 1, 0.3, 1)';
  return 'cubic-bezier(0.22, 1, 0.36, 1)';
}

function getSpeedFactor(speed: IntroParticleSpeed): number {
  if (speed === 'slow') return 1.38;
  if (speed === 'brisk') return 0.72;
  return 1;
}

function filterParticles(density: IntroParticleDensity, forceMobile: boolean): IntroParticle[] {
  return GOLD_PARTICLES.filter((p) => {
    if (forceMobile && p.desktopOnly) return false;
    if (density === 'low') return p.tier === 'low';
    if (density === 'balanced') return p.tier === 'low' || p.tier === 'balanced';
    return true;
  });
}

class IntroErrorBoundary extends React.Component<
  { children: React.ReactNode; isPreview?: boolean },
  { failed: boolean }
> {
  constructor(props: { children: React.ReactNode; isPreview?: boolean }) {
    super(props);
    this.state = { failed: false };
  }

  static getDerivedStateFromError(): { failed: boolean } {
    return { failed: true };
  }

  componentDidCatch(): void {
    if (!this.props.isPreview) {
      markIntroSeenInSession();
    }
  }

  render() {
    if (this.state.failed) {
      return null;
    }
    return this.props.children;
  }
}

function BrandIntroOverlay({
  currentView,
  mode = 'live',
  previewSettings,
  previewViewport = 'desktop',
  onPreviewComplete,
}: BrandIntroProps) {
  const isPreview = mode === 'preview';
  const { settings: siteSettings, storeError } = useApp();

  // Keep local cached published settings synced for instant frame-0 startup on future visits
  useEffect(() => {
    if (!isPreview && siteSettings?.introSettings) {
      writeCachedIntroSettings(siteSettings.introSettings);
    }
  }, [isPreview, siteSettings?.introSettings]);

  const bootStateRef = useRef<{
    phase: 'pending_config' | 'initial' | 'completed';
    settings: IntroSettings;
    shouldMarkSeen: boolean;
  } | null>(null);
  if (!bootStateRef.current) {
    bootStateRef.current = resolveFirstVisitIntroBoot({
      isPreview,
      currentView,
      previewSettings,
      siteIntroSettings: siteSettings?.introSettings ?? null,
      cachedIntroSettings: isPreview ? null : readCachedIntroSettings(),
    });
  }

  const [liveResolvedSettings, setLiveResolvedSettings] = useState<IntroSettings>(
    () => bootStateRef.current!.settings
  );
  const activeSettings = isPreview && previewSettings ? previewSettings : liveResolvedSettings;
  const timeline = useMemo(() => computeIntroTimeline(activeSettings), [activeSettings]);

  const [phase, setPhase] = useState<IntroPhase>(() => {
    const boot = bootStateRef.current!;
    if (boot.shouldMarkSeen) {
      markIntroSeen(boot.settings.repeatBehavior);
    }
    return boot.phase;
  });

  const [subtitleVisible, setSubtitleVisible] = useState(false);
  const [logoStage, setLogoStage] = useState<'custom' | 'default' | 'monogram'>(() => {
    const customUrl = activeSettings.logo.customLogoUrl.trim();
    if (!activeSettings.logo.useDefaultLogo && customUrl && isSafeIntroLogoUrl(customUrl)) {
      return 'custom';
    }
    return 'default';
  });

  // Sync logo fallback stage if resolved settings or preview switches logo source
  useEffect(() => {
    const customUrl = activeSettings.logo.customLogoUrl.trim();
    if (!activeSettings.logo.useDefaultLogo && customUrl && isSafeIntroLogoUrl(customUrl)) {
      setLogoStage('custom');
    } else {
      setLogoStage('default');
    }
  }, [activeSettings.logo.useDefaultLogo, activeSettings.logo.customLogoUrl]);

  // Audio playback state
  const [soundBlocked, setSoundBlocked] = useState(false);
  const [audioPlaying, setAudioPlaying] = useState(false);
  const [audioMuted, setAudioMuted] = useState(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const audioRampRef = useRef<number | null>(null);
  const audioStartTimerRef = useRef<number | null>(null);
  const audioActiveRef = useRef(false);

  const overlayRef = useRef<HTMLDivElement | null>(null);
  const dismissedRef = useRef(phase === 'completed');
  const skipTimerRef = useRef<number | null>(null);
  const onPreviewCompleteRef = useRef(onPreviewComplete);
  onPreviewCompleteRef.current = onPreviewComplete;

  const clearAudioRamp = useCallback(() => {
    if (audioRampRef.current !== null) {
      window.clearInterval(audioRampRef.current);
      audioRampRef.current = null;
    }
  }, []);

  const rampAudioVolume = useCallback(
    (audio: HTMLAudioElement, targetVolume: number, durationMs: number, onDone?: () => void) => {
      clearAudioRamp();
      const clampedTarget = Math.min(1, Math.max(0, targetVolume));
      if (durationMs <= 40) {
        try {
          audio.volume = clampedTarget;
        } catch {
          // Ignore volume errors on platforms restricting audio volume
        }
        onDone?.();
        return;
      }

      const startVolume = Number.isFinite(audio.volume) ? audio.volume : 0;
      const startedAt = performance.now();
      audioRampRef.current = window.setInterval(() => {
        const elapsed = performance.now() - startedAt;
        const progress = Math.min(1, elapsed / durationMs);
        const nextVol = startVolume + (clampedTarget - startVolume) * progress;
        try {
          audio.volume = Math.min(1, Math.max(0, nextVol));
        } catch {
          // Ignore
        }
        if (progress >= 1) {
          clearAudioRamp();
          onDone?.();
        }
      }, 30);
    },
    [clearAudioRamp]
  );

  const releaseAudioElement = useCallback((audio: HTMLAudioElement) => {
    try {
      audio.pause();
      audio.currentTime = 0;
      audio.removeAttribute('src');
      audio.load();
    } catch {
      // Ignore media cleanup errors
    }
  }, []);

  const stopAndReleaseAudio = useCallback(
    (quickFadeMs = 0) => {
      if (audioStartTimerRef.current !== null) {
        window.clearTimeout(audioStartTimerRef.current);
        audioStartTimerRef.current = null;
      }
      clearAudioRamp();
      const audio = audioRef.current;
      if (!audio) return;

      const teardown = () => {
        releaseAudioElement(audio);
        if (audioRef.current === audio) {
          audioRef.current = null;
        }
        audioActiveRef.current = false;
        setAudioPlaying(false);
      };

      if (quickFadeMs > 0 && !audio.paused && audio.volume > 0.02) {
        rampAudioVolume(audio, 0, quickFadeMs, teardown);
      } else {
        teardown();
      }
    },
    [clearAudioRamp, rampAudioVolume, releaseAudioElement]
  );

  // Cleanup skip timer and audio unconditionally on unmount
  useEffect(() => {
    return () => {
      if (skipTimerRef.current !== null) {
        window.clearTimeout(skipTimerRef.current);
        skipTimerRef.current = null;
      }
      stopAndReleaseAudio(0);
    };
  }, [stopAndReleaseAudio]);

  const finishIntro = useCallback(
    (viaSkip: boolean) => {
      if (dismissedRef.current) return;
      dismissedRef.current = true;
      if (!isPreview) {
        markIntroSeen(activeSettings.repeatBehavior);
      }
      stopAndReleaseAudio(viaSkip ? 120 : 0);
      if (viaSkip) {
        setPhase('skipped');
        skipTimerRef.current = window.setTimeout(() => {
          skipTimerRef.current = null;
          setPhase('completed');
          if (isPreview) onPreviewCompleteRef.current?.();
        }, 160);
      } else {
        setPhase('completed');
        if (isPreview) onPreviewCompleteRef.current?.();
      }
    },
    [isPreview, activeSettings.repeatBehavior, stopAndReleaseAudio]
  );

  // First-ever visitor non-blocking initialization:
  // Wait briefly for existing bootstrap settings so first presentation uses published config
  // without delaying the main site; fall back safely to defaults if bootstrap is slow or errors.
  useEffect(() => {
    if (isPreview || phase !== 'pending_config' || dismissedRef.current) return;

    const activateWithSettings = (candidate: IntroSettings) => {
      if (dismissedRef.current) return;
      const check = evaluateIntroEligibility(currentView, candidate);
      if (!check.eligible) {
        dismissedRef.current = true;
        setPhase('completed');
        return;
      }
      setLiveResolvedSettings(candidate);
      markIntroSeen(candidate.repeatBehavior);
      setPhase('initial');
    };

    if (siteSettings?.introSettings) {
      activateWithSettings(siteSettings.introSettings);
      return;
    }

    if (storeError) {
      activateWithSettings(DEFAULT_INTRO_SETTINGS);
      return;
    }

    const fallbackTimer = window.setTimeout(() => {
      activateWithSettings(DEFAULT_INTRO_SETTINGS);
    }, FIRST_VISIT_BOOTSTRAP_WAIT_MS);

    return () => {
      window.clearTimeout(fallbackTimer);
    };
  }, [isPreview, phase, currentView, siteSettings?.introSettings, storeError]);

  // If published settings arrive while running and intro is disabled, dismiss immediately
  useEffect(() => {
    if (
      !isPreview &&
      phase !== 'pending_config' &&
      siteSettings?.introSettings &&
      !siteSettings.introSettings.enabled &&
      !dismissedRef.current
    ) {
      finishIntro(false);
    }
  }, [isPreview, phase, siteSettings?.introSettings, finishIntro]);

  // If the app navigates away from home while the live intro is active or pending, dismiss immediately
  useEffect(() => {
    if (!isPreview && currentView !== 'home' && !dismissedRef.current) {
      dismissedRef.current = true;
      if (phase !== 'pending_config') {
        markIntroSeen(activeSettings.repeatBehavior);
      }
      stopAndReleaseAudio(0);
      setPhase('completed');
    }
  }, [isPreview, currentView, phase, activeSettings.repeatBehavior, stopAndReleaseAudio]);

  const isSequenceReady = phase !== 'pending_config';

  // Orchestrate intro background music (only when active + enabled + valid HTTPS audio URL)
  useEffect(() => {
    if (dismissedRef.current || !isSequenceReady) return;
    const music = activeSettings.music;
    const url = music.audioUrl.trim();
    if (!music.enabled || !url || !isSafeIntroAudioUrl(url)) {
      return;
    }

    const audio = new Audio();
    audio.preload = 'auto';
    audio.loop = Boolean(music.loop);
    audio.src = url;
    try {
      audio.volume = music.fadeInSec > 0 ? 0 : Math.min(1, Math.max(0, music.volume));
    } catch {
      // Ignore
    }
    audioRef.current = audio;

    const handleError = () => {
      if (audioRef.current === audio) {
        setSoundBlocked(false);
        stopAndReleaseAudio(0);
      } else {
        releaseAudioElement(audio);
      }
    };
    audio.addEventListener('error', handleError);

    const startPlayback = () => {
      if (dismissedRef.current || audioRef.current !== audio) {
        releaseAudioElement(audio);
        return;
      }
      const playPromise = audio.play();
      if (playPromise && typeof playPromise.then === 'function') {
        playPromise
          .then(() => {
            if (dismissedRef.current || audioRef.current !== audio) {
              releaseAudioElement(audio);
              stopAndReleaseAudio(0);
              return;
            }
            audioActiveRef.current = true;
            setAudioPlaying(true);
            setSoundBlocked(false);
            const targetVol = Math.min(1, Math.max(0, music.volume));
            if (music.fadeInSec > 0) {
              rampAudioVolume(audio, targetVol, Math.round(music.fadeInSec * 1000));
            } else {
              try {
                audio.volume = targetVol;
              } catch {
                // Ignore
              }
            }
          })
          .catch((err: unknown) => {
            if (dismissedRef.current || audioRef.current !== audio) {
              releaseAudioElement(audio);
              return;
            }
            const name = err && typeof err === 'object' && 'name' in err ? String((err as { name: unknown }).name) : '';
            if (name === 'NotAllowedError') {
              setSoundBlocked(true);
            } else {
              stopAndReleaseAudio(0);
            }
          });
      }
    };

    const delayMs = Math.max(0, Math.round(music.startDelaySec * 1000));
    if (delayMs > 0) {
      audioStartTimerRef.current = window.setTimeout(() => {
        audioStartTimerRef.current = null;
        startPlayback();
      }, delayMs);
    } else {
      startPlayback();
    }

    return () => {
      audio.removeEventListener('error', handleError);
      releaseAudioElement(audio);
      stopAndReleaseAudio(0);
    };
  }, [isSequenceReady, activeSettings.music, rampAudioVolume, releaseAudioElement, stopAndReleaseAudio]);

  // Fade out music cleanly when final transition begins
  useEffect(() => {
    if (phase !== 'transition') return;
    const audio = audioRef.current;
    if (!audio || audio.paused) return;
    if (activeSettings.music.durationBehavior === 'fade_on_transition') {
      const fadeMs = Math.min(
        timeline.transitionDurationMs,
        Math.max(120, Math.round(activeSettings.music.fadeOutSec * 1000))
      );
      rampAudioVolume(audio, 0, fadeMs);
    }
  }, [phase, activeSettings.music.durationBehavior, activeSettings.music.fadeOutSec, timeline.transitionDurationMs, rampAudioVolume]);

  const handleEnableSound = useCallback(() => {
    const audio = audioRef.current;
    if (!audio || dismissedRef.current) return;
    const targetVol = Math.min(1, Math.max(0, activeSettings.music.volume));
    try {
      audio.muted = false;
      audio.volume = activeSettings.music.fadeInSec > 0 ? 0.05 : targetVol;
    } catch {
      // Ignore
    }
    audio
      .play()
      .then(() => {
        // Guard against stale promise resolving after skip, completion, dismissal, or unmount
        if (dismissedRef.current || audioRef.current !== audio) {
          releaseAudioElement(audio);
          stopAndReleaseAudio(0);
          return;
        }
        audioActiveRef.current = true;
        setAudioPlaying(true);
        setSoundBlocked(false);
        setAudioMuted(false);
        if (activeSettings.music.fadeInSec > 0) {
          rampAudioVolume(audio, targetVol, Math.round(activeSettings.music.fadeInSec * 600));
        }
      })
      .catch(() => {
        if (!dismissedRef.current && audioRef.current === audio) {
          setSoundBlocked(false);
        }
      });
  }, [activeSettings.music.volume, activeSettings.music.fadeInSec, rampAudioVolume, releaseAudioElement, stopAndReleaseAudio]);

  const handleToggleMute = useCallback(() => {
    const audio = audioRef.current;
    if (!audio) return;
    const nextMuted = !audioMuted;
    audio.muted = nextMuted;
    setAudioMuted(nextMuted);
  }, [audioMuted]);

  // Orchestrate scene timeline once when ready with strict cleanup and hard failsafe timeout
  useEffect(() => {
    if (dismissedRef.current || !isSequenceReady) return;

    const timers: number[] = [];
    const schedule = (fn: () => void, ms: number) => {
      timers.push(window.setTimeout(fn, ms));
    };

    schedule(() => {
      if (!dismissedRef.current) setPhase('logo_reveal');
    }, timeline.logoRevealAtMs);

    schedule(() => {
      if (!dismissedRef.current) setPhase('title_reveal');
    }, timeline.titleRevealAtMs);

    schedule(() => {
      if (!dismissedRef.current) setSubtitleVisible(true);
    }, timeline.subtitleRevealAtMs);

    schedule(() => {
      if (!dismissedRef.current) setPhase('transition');
    }, timeline.transitionAtMs);

    schedule(() => {
      finishIntro(false);
    }, timeline.completeAtMs);

    schedule(() => {
      finishIntro(false);
    }, timeline.failsafeAtMs);

    return () => {
      for (const id of timers) {
        window.clearTimeout(id);
      }
    };
  }, [isSequenceReady, timeline, finishIntro]);

  // Lock background scroll once while the LIVE overlay is active (never in embedded preview mode
  // or while pending_config, and never toggling across intermediate phases) and restore previous overflow safely.
  const isOverlayActive = !isPreview && phase !== 'completed' && phase !== 'pending_config';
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

  // Scoped Escape key listener attached strictly while the LIVE intro overlay is active
  useEffect(() => {
    if (isPreview || phase === 'completed' || phase === 'skipped' || phase === 'pending_config') return;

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
  }, [isPreview, phase, finishIntro]);

  if (phase === 'completed' || phase === 'pending_config') {
    return null;
  }

  const isLogoVisible =
    phase === 'logo_reveal' || phase === 'title_reveal' || phase === 'transition';
  const isTitleVisible = phase === 'title_reveal' || phase === 'transition';
  const isTransitioning = phase === 'transition';
  const isSkipped = phase === 'skipped';

  const forceMobileLayout = isPreview && previewViewport === 'mobile';
  const particles = activeSettings.effects.particlesEnabled
    ? filterParticles(activeSettings.effects.particleDensity, forceMobileLayout)
    : [];
  const speedFactor = getSpeedFactor(activeSettings.effects.particleSpeed);

  const logoSrc =
    logoStage === 'custom'
      ? activeSettings.logo.customLogoUrl.trim()
      : DEFAULT_INTRO_LOGO_PATH;

  const handleLogoError = () => {
    if (logoStage === 'custom') {
      setLogoStage('default');
    } else {
      setLogoStage('monogram');
    }
  };

  const stageStyle = {
    '--intro-darkness': String(activeSettings.background.darkness),
    '--intro-ambient-glow': String(activeSettings.background.goldGlowIntensity),
    '--intro-bg-sweep': String(activeSettings.background.lightSweepIntensity),
    '--intro-logo-dur': `${timeline.logoEntranceMs}ms`,
    '--intro-logo-scale': String(activeSettings.logo.sizeScale),
    '--intro-logo-glow': String(activeSettings.logo.glowIntensity),
    '--intro-logo-sweep': String(activeSettings.logo.lightSweepIntensity),
    '--intro-title-dur': `${timeline.titleAnimationMs}ms`,
    '--intro-title-scale': String(activeSettings.typography.fontSizeScale),
    '--intro-title-tracking': `${activeSettings.typography.letterSpacingEm}em`,
    '--intro-gold-intensity': String(activeSettings.typography.goldGradientIntensity),
    '--intro-text-glow': String(activeSettings.typography.textGlowIntensity),
    '--intro-exit-dur': `${Math.max(200, Math.round(activeSettings.transition.fadeOutSec * 1000))}ms`,
    '--intro-tr-dur': `${timeline.transitionDurationMs}ms`,
    '--intro-ease': getEasingCss(activeSettings.transition.easing),
    '--intro-zoom': String(1 + activeSettings.transition.zoomIntensity),
    '--intro-blur': `${activeSettings.transition.blurIntensityPx}px`,
  } as React.CSSProperties;

  const hasSubtitle = activeSettings.typography.subtitle.trim().length > 0;
  const hasTagline = activeSettings.typography.tagline.trim().length > 0;
  const hasAudioConfigured =
    activeSettings.music.enabled &&
    activeSettings.music.audioUrl.trim().length > 0 &&
    isSafeIntroAudioUrl(activeSettings.music.audioUrl);

  return (
    <div
      ref={overlayRef}
      role={isPreview ? 'region' : 'dialog'}
      aria-modal={isPreview ? undefined : 'true'}
      aria-label={`${activeSettings.typography.brandTitle} brand introduction`}
      style={stageStyle}
      className={`vinoth-intro-stage vinoth-intro-preset--${activeSettings.background.preset} vinoth-intro-tr--${activeSettings.transition.style} ${
        isPreview ? 'absolute inset-0 z-10' : 'fixed inset-0 z-[120]'
      } flex flex-col items-center justify-center overflow-hidden px-5 select-none ${
        forceMobileLayout ? 'vinoth-intro-stage--mobile-preview' : ''
      } ${isTransitioning ? 'vinoth-intro-stage--exit' : ''} ${
        isSkipped ? 'vinoth-intro-stage--skip' : ''
      }`}
    >
      {/* Subtle volumetric center gold ambient bloom */}
      {activeSettings.effects.ambientCinematicEffects && (
        <div
          aria-hidden="true"
          className={`vinoth-intro-ambient pointer-events-none absolute inset-0 ${
            isLogoVisible ? 'vinoth-intro-ambient--lit' : ''
          } ${isTransitioning ? 'vinoth-intro-ambient--expand' : ''}`}
        />
      )}

      {/* Subtle diagonal stage light sweep when ambient effects and intensity are active */}
      {activeSettings.effects.ambientCinematicEffects && activeSettings.background.lightSweepIntensity > 0 && (
        <div
          aria-hidden="true"
          className={`vinoth-intro-stage-sweep pointer-events-none absolute inset-0 ${
            isLogoVisible ? 'vinoth-intro-stage-sweep--active' : ''
          }`}
        />
      )}

      {/* Soft circular expanding golden reveal halo during final transition */}
      {activeSettings.transition.style === 'radial_gold' && (
        <div
          aria-hidden="true"
          className={`vinoth-intro-portal pointer-events-none absolute ${
            isTransitioning ? 'vinoth-intro-portal--open' : ''
          }`}
        />
      )}

      {/* Restrained drifting gold dust particles */}
      {particles.length > 0 && (
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
          {particles.map((p) => (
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
                animationDelay: `${p.delaySec}s`,
                animationDuration: `${(p.baseDurationSec * speedFactor).toFixed(2)}s`,
              }}
            />
          ))}
        </div>
      )}

      {/* Main Centered Brand Composition */}
      <div
        className={`vinoth-intro-composition relative z-10 flex w-full max-w-3xl flex-col items-center text-center ${
          isTransitioning ? 'vinoth-intro-composition--forward' : ''
        }`}
      >
        {/* Scene One: Brand Emblem Reveal */}
        <div
          className={`vinoth-intro-logo-wrap vinoth-intro-logo-wrap--${activeSettings.logo.entrance} relative flex items-center justify-center ${
            isLogoVisible ? 'vinoth-intro-logo-wrap--visible' : ''
          }`}
        >
          {/* Warm halo behind emblem */}
          {activeSettings.logo.glowIntensity > 0 && (
            <div
              aria-hidden="true"
              className={`vinoth-intro-logo-halo pointer-events-none absolute inset-[-18%] rounded-full ${
                isLogoVisible ? 'vinoth-intro-logo-halo--active' : ''
              }`}
            />
          )}

          <div
            className={`vinoth-intro-logo-frame vinoth-intro-logo-scaled relative aspect-square overflow-hidden ${
              forceMobileLayout ? 'w-28' : 'w-36 sm:w-48 md:w-56'
            }`}
          >
            {logoStage !== 'monogram' ? (
              <img
                src={logoSrc}
                alt={`${activeSettings.typography.brandTitle} official emblem`}
                width={512}
                height={512}
                decoding="async"
                fetchPriority="high"
                referrerPolicy={logoStage === 'custom' ? 'no-referrer' : undefined}
                onError={handleLogoError}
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
            {isLogoVisible && activeSettings.logo.lightSweepIntensity > 0 && (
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

        {/* Scene Two: Layered 3D Metallic Gold Brand Typography */}
        <div
          className={`vinoth-intro-title-wrap relative mt-2 max-w-full sm:mt-3 ${
            isTitleVisible ? 'vinoth-intro-title-wrap--visible' : ''
          }`}
        >
          <h1
            aria-label={activeSettings.typography.brandTitle}
            className={`vinoth-intro-title-stack vinoth-intro-font--${activeSettings.typography.fontPreset} relative inline-block max-w-full`}
          >
            {/* Extruded bronze 3D depth & soft golden aura layer */}
            <span aria-hidden="true" className="vinoth-intro-title-depth block">
              {activeSettings.typography.brandTitle}
            </span>
            {/* Foreground metallic champagne-to-bronze gold foil + specular sheen */}
            <span
              className={`vinoth-intro-title-foil block ${
                isTitleVisible ? 'vinoth-intro-title-foil--sheen' : ''
              }`}
            >
              {activeSettings.typography.brandTitle}
            </span>
          </h1>
        </div>

        {/* Optional Subtitle & Editorial Tagline */}
        {(hasSubtitle || hasTagline) && (
          <div
            className={`vinoth-intro-sub-wrap mt-1 flex flex-col items-center gap-1.5 px-3 ${
              subtitleVisible ? 'vinoth-intro-sub-wrap--visible' : ''
            }`}
          >
            {hasSubtitle && (
              <p className="vinoth-intro-subtitle text-xs font-medium tracking-[0.24em] text-[#ebd29a]/90 uppercase sm:text-sm">
                {activeSettings.typography.subtitle}
              </p>
            )}
            {hasTagline && (
              <p className="vinoth-intro-tagline max-w-md font-editorial text-sm italic text-[#d8c18c]/75 sm:text-base">
                {activeSettings.typography.tagline}
              </p>
            )}
          </div>
        )}
      </div>

      {/* Bottom Controls: Optional Sound Enable / Mute + Keyboard-Accessible Skip Intro */}
      <div
        className={`${
          isPreview ? 'absolute right-4 bottom-4' : 'fixed right-5 bottom-6 sm:right-8 sm:bottom-8'
        } z-20 flex items-center gap-2`}
      >
        {hasAudioConfigured && soundBlocked && (
          <button
            type="button"
            onClick={handleEnableSound}
            className="inline-flex min-h-[38px] items-center gap-1.5 border border-[#d9b366]/45 bg-[#0b0908]/85 px-3.5 py-2 text-[11px] font-medium tracking-[0.16em] text-[#f3dca6] uppercase backdrop-blur-sm transition-colors hover:border-[#f0cf85]/80 hover:bg-[#17120d]/95 hover:text-[#fff5d6] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#e8c170]"
          >
            <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
            Enable Sound
          </button>
        )}

        {hasAudioConfigured && !soundBlocked && audioPlaying && (
          <button
            type="button"
            onClick={handleToggleMute}
            aria-label={audioMuted ? 'Unmute intro music' : 'Mute intro music'}
            className="inline-flex min-h-[38px] min-w-[38px] items-center justify-center border border-[#d9b366]/35 bg-[#0b0908]/80 px-2.5 py-2 text-[#ebd298] backdrop-blur-sm transition-colors hover:border-[#f0cf85]/70 hover:text-[#fff3cf]"
          >
            {audioMuted ? (
              <VolumeX className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
            )}
          </button>
        )}

        {(activeSettings.showSkipButton || isPreview) && (
          <button
            type="button"
            onClick={() => finishIntro(true)}
            className="inline-flex min-h-[38px] items-center gap-2 border border-[#d9b366]/35 bg-[#0b0908]/80 px-4 py-2 text-[11px] font-medium tracking-[0.2em] text-[#ebd298] uppercase backdrop-blur-sm transition-colors hover:border-[#f0cf85]/70 hover:bg-[#17120d]/90 hover:text-[#fff3cf] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#e8c170]"
          >
            {isPreview ? 'Stop Preview' : 'Skip Intro'}
          </button>
        )}
      </div>
    </div>
  );
}

export function BrandIntro(props: BrandIntroProps) {
  return (
    <IntroErrorBoundary isPreview={props.mode === 'preview'}>
      <BrandIntroOverlay {...props} />
    </IntroErrorBoundary>
  );
}
