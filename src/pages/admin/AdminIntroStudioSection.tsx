import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Image as ImageIcon,
  Monitor,
  Music,
  Palette,
  Pause,
  Play,
  RotateCcw,
  Save,
  Send,
  Sliders,
  Smartphone,
  Sparkles,
  Square,
  Trash2,
  Type,
  Volume2,
  Wand2,
} from 'lucide-react';
import { useApp } from '../../app/providers/AppProvider';
import { apiRequest } from '../../services/api/client';
import { BrandIntro } from '../../components/intro/BrandIntro';
import {
  DEFAULT_INTRO_AUDIO_PATH,
  DEFAULT_INTRO_LOGO_PATH,
  DEFAULT_INTRO_MUSIC,
  DEFAULT_INTRO_SETTINGS,
  INTRO_VISUAL_PRESETS,
  computeIntroTimeline,
  isSafeIntroAudioUrl,
  isSafeIntroLogoUrl,
  type IntroBackgroundPreset,
  type IntroFontPreset,
  type IntroLogoEntrance,
  type IntroMusicDurationBehavior,
  type IntroParticleDensity,
  type IntroParticleSpeed,
  type IntroRepeatBehavior,
  type IntroSettings,
  type IntroTransitionEasing,
  type IntroTransitionStyle,
} from '../../utils/introSettings';

type StudioTab =
  | 'general'
  | 'timing'
  | 'logo'
  | 'typography'
  | 'visuals'
  | 'transition'
  | 'music';

interface IntroAdminResponse {
  published: IntroSettings;
  draft: IntroSettings | null;
  defaults?: IntroSettings;
  status: 'draft' | 'published' | 'disabled';
  audioStorageMode?: string;
  message?: string;
}

const FONT_OPTIONS: Array<{
  id: IntroFontPreset;
  name: string;
  subtitle: string;
  sampleStyle: React.CSSProperties;
}> = [
  {
    id: 'great_vibes',
    name: 'Great Vibes',
    subtitle: 'Signature connected gold calligraphy',
    sampleStyle: { fontFamily: '"Great Vibes", Georgia, serif', fontSize: '1.65rem' },
  },
  {
    id: 'newsreader_italic',
    name: 'Newsreader Italic',
    subtitle: 'Refined literary publishing italic',
    sampleStyle: { fontFamily: '"Newsreader", Georgia, serif', fontStyle: 'italic', fontSize: '1.35rem' },
  },
  {
    id: 'playfair_italic',
    name: 'Playfair Italic',
    subtitle: 'High-contrast luxury house serif',
    sampleStyle: { fontFamily: '"Playfair Display", Georgia, serif', fontStyle: 'italic', fontSize: '1.3rem' },
  },
  {
    id: 'cinzel_editorial',
    name: 'Cinzel Engraved',
    subtitle: 'Monumental classic publisher capitals',
    sampleStyle: { fontFamily: '"Cinzel", Georgia, serif', fontSize: '1.1rem', letterSpacing: '0.1em' },
  },
];

const TIMING_PRESETS: Array<{
  name: string;
  desc: string;
  values: Partial<IntroSettings['timing']>;
}> = [
  {
    name: 'Crisp (2.8s)',
    desc: 'Fast, punchy opening',
    values: {
      totalDurationSec: 2.8,
      logoEntranceSec: 0.55,
      logoHoldSec: 0.7,
      titleDelaySec: 0.95,
      titleAnimationSec: 0.75,
      subtitleDelaySec: 1.35,
      transitionDurationSec: 0.65,
      autoDismissBufferSec: 1.0,
    },
  },
  {
    name: 'Editorial Default (4.1s)',
    desc: 'Balanced publishing house rhythm',
    values: { ...DEFAULT_INTRO_SETTINGS.timing },
  },
  {
    name: 'Grand Cinema (6.5s)',
    desc: 'Unrushed theatrical showcase',
    values: {
      totalDurationSec: 6.5,
      logoEntranceSec: 1.2,
      logoHoldSec: 1.8,
      titleDelaySec: 2.3,
      titleAnimationSec: 1.5,
      subtitleDelaySec: 3.3,
      transitionDurationSec: 1.3,
      autoDismissBufferSec: 1.5,
    },
  },
];

function SliderField({
  label,
  value,
  min,
  max,
  step,
  unit,
  hint,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  unit?: string;
  hint?: string;
  onChange: (next: number) => void;
}) {
  return (
    <div className="space-y-1.5 border border-[var(--border)] bg-[var(--surface-2)]/50 p-3">
      <div className="flex items-center justify-between gap-2">
        <label className="text-xs font-semibold text-[var(--text-strong)]">{label}</label>
        <div className="flex items-center gap-1">
          <input
            type="number"
            min={min}
            max={max}
            step={step}
            value={value}
            onChange={(e) => {
              const parsed = Number(e.target.value);
              if (Number.isFinite(parsed)) {
                onChange(Math.min(max, Math.max(min, parsed)));
              }
            }}
            className="font-mono-tabular w-20 border border-[var(--border-strong)] bg-[var(--surface)] px-2 py-1 text-right text-xs text-[var(--text-strong)]"
          />
          {unit && <span className="font-mono-tabular text-[11px] text-[var(--muted)]">{unit}</span>}
        </div>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="w-full accent-[var(--accent)]"
      />
      {hint && <p className="text-[11px] text-[var(--muted)]">{hint}</p>}
    </div>
  );
}

function ToggleRow({
  label,
  description,
  checked,
  onChange,
}: {
  label: string;
  description: string;
  checked: boolean;
  onChange: (next: boolean) => void;
}) {
  return (
    <label className="flex cursor-pointer items-start justify-between gap-4 border border-[var(--border)] bg-[var(--surface-2)]/40 p-3.5 transition-colors hover:border-[var(--border-strong)]">
      <div className="min-w-0">
        <p className="text-sm font-semibold text-[var(--text-strong)]">{label}</p>
        <p className="mt-0.5 text-xs text-[var(--muted)]">{description}</p>
      </div>
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="mt-1 h-4 w-4 shrink-0 accent-[var(--accent)]"
      />
    </label>
  );
}

export function AdminIntroStudioSection() {
  const { user, notify, refreshStorefront } = useApp();
  const canManageLive = user?.role === 'owner' || user?.role === 'admin';

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [restoring, setRestoring] = useState(false);
  const [confirmRestore, setConfirmRestore] = useState(false);
  const [confirmDiscard, setConfirmDiscard] = useState(false);

  const [published, setPublished] = useState<IntroSettings>(DEFAULT_INTRO_SETTINGS);
  const [savedDraft, setSavedDraft] = useState<IntroSettings | null>(null);
  const [editor, setEditor] = useState<IntroSettings>(DEFAULT_INTRO_SETTINGS);
  const [lastActionNotice, setLastActionNotice] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<StudioTab>('general');
  const [previewSource, setPreviewSource] = useState<'draft' | 'published'>('draft');
  const [previewViewport, setPreviewViewport] = useState<'desktop' | 'mobile'>('desktop');
  const [previewPlaying, setPreviewPlaying] = useState(false);
  const [previewRunKey, setPreviewRunKey] = useState(0);

  // Logo inline preview validation & dimension feedback
  const [logoPreviewFailed, setLogoPreviewFailed] = useState(false);
  const [logoDimensions, setLogoDimensions] = useState<{ width: number; height: number } | null>(null);

  // Isolated Admin Music Preview player state
  const isMountedRef = useRef(true);
  const musicPreviewRef = useRef<HTMLAudioElement | null>(null);
  const musicPreviewCleanupRef = useRef<(() => void) | null>(null);
  const [musicPreviewPlaying, setMusicPreviewPlaying] = useState(false);
  const [musicPreviewLoading, setMusicPreviewLoading] = useState(false);
  const [musicPreviewAutoplayBlocked, setMusicPreviewAutoplayBlocked] = useState(false);
  const [musicPreviewError, setMusicPreviewError] = useState<string | null>(null);

  const stopMusicPreview = useCallback(() => {
    if (musicPreviewCleanupRef.current) {
      musicPreviewCleanupRef.current();
      musicPreviewCleanupRef.current = null;
    }
    const audio = musicPreviewRef.current;
    musicPreviewRef.current = null;
    if (audio) {
      try {
        audio.pause();
        audio.currentTime = 0;
        audio.removeAttribute('src');
        audio.load();
      } catch {
        // Ignore cleanup errors
      }
    }
    if (isMountedRef.current) {
      setMusicPreviewPlaying(false);
      setMusicPreviewLoading(false);
    }
  }, []);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      stopMusicPreview();
    };
  }, [stopMusicPreview]);

  useEffect(() => {
    setLogoPreviewFailed(false);
    setLogoDimensions(null);
  }, [editor.logo.customLogoUrl, editor.logo.useDefaultLogo]);

  const loadSettings = useCallback(async () => {
    setLoading(true);
    setErrorMessage(null);
    try {
      const data = await apiRequest<IntroAdminResponse>('/api/admin/intro-settings');
      const nextPublished = data.published || DEFAULT_INTRO_SETTINGS;
      const nextDraft = data.draft || null;
      setPublished(nextPublished);
      setSavedDraft(nextDraft);
      setEditor(nextDraft || nextPublished);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Unable to load intro settings.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadSettings();
  }, [loadSettings]);

  const hasUnsavedChanges = useMemo(() => {
    const baseline = savedDraft || published;
    return JSON.stringify({ ...editor, updatedAt: '' }) !== JSON.stringify({ ...baseline, updatedAt: '' });
  }, [editor, savedDraft, published]);

  const statusBadge = useMemo(() => {
    if (hasUnsavedChanges) {
      return {
        label: 'Draft (Unsaved)',
        className: 'border-amber-500/40 bg-amber-500/15 text-amber-800 dark:text-amber-300',
      };
    }
    if (savedDraft) {
      return {
        label: 'Saved Draft',
        className: 'border-sky-500/40 bg-sky-500/15 text-sky-800 dark:text-sky-300',
      };
    }
    if (!published.enabled) {
      return {
        label: 'Disabled',
        className: 'border-[var(--border-strong)] bg-[var(--surface-2)] text-[var(--muted)]',
      };
    }
    return {
      label: 'Published',
      className: 'border-emerald-500/40 bg-emerald-500/15 text-emerald-800 dark:text-emerald-300',
    };
  }, [hasUnsavedChanges, savedDraft, published.enabled]);

  const previewConfig = previewSource === 'published' ? published : editor;
  const computedTimeline = useMemo(() => computeIntroTimeline(editor), [editor]);

  const logoUrlValid = useMemo(
    () => !editor.logo.customLogoUrl.trim() || isSafeIntroLogoUrl(editor.logo.customLogoUrl),
    [editor.logo.customLogoUrl]
  );

  const audioUrlValid = useMemo(
    () => !editor.music.audioUrl.trim() || isSafeIntroAudioUrl(editor.music.audioUrl),
    [editor.music.audioUrl]
  );

  const handleStartPreview = () => {
    stopMusicPreview();
    setPreviewRunKey((k) => k + 1);
    setPreviewPlaying(true);
  };

  const handleStopPreview = () => {
    setPreviewPlaying(false);
  };

  const handleSaveDraft = async () => {
    setErrorMessage(null);
    if (!logoUrlValid) {
      setErrorMessage('Custom logo URL must be a valid HTTPS URL or /uploads/public/ image path.');
      return;
    }
    if (!audioUrlValid) {
      setErrorMessage('Intro music URL must be a valid HTTPS link ending in .mp3, .ogg, or .wav.');
      return;
    }
    setSaving(true);
    try {
      const data = await apiRequest<IntroAdminResponse>('/api/admin/intro-settings/draft', {
        method: 'PUT',
        body: editor,
      });
      setPublished(data.published);
      setSavedDraft(data.draft);
      if (data.draft) setEditor(data.draft);
      setLastActionNotice('Draft saved safely. Live visitors continue seeing the published intro until you publish.');
      notify('Intro draft saved', 'success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to save intro draft.';
      setErrorMessage(msg);
      notify(msg, 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDiscardDraft = async () => {
    setErrorMessage(null);
    if (!savedDraft) {
      setEditor(published);
      setConfirmDiscard(false);
      setLastActionNotice('Unsaved edits reverted to published settings.');
      return;
    }
    if (!canManageLive) {
      setErrorMessage('Only Owner or Admin accounts can discard a saved draft.');
      setConfirmDiscard(false);
      return;
    }
    setSaving(true);
    try {
      const data = await apiRequest<IntroAdminResponse>('/api/admin/intro-settings/draft', {
        method: 'DELETE',
      });
      setPublished(data.published);
      setSavedDraft(null);
      setEditor(data.published);
      setConfirmDiscard(false);
      setLastActionNotice('Unpublished draft discarded.');
      notify('Intro draft discarded', 'info');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to discard draft.';
      setErrorMessage(msg);
      notify(msg, 'error');
    } finally {
      setSaving(false);
    }
  };

  const handlePublish = async () => {
    setErrorMessage(null);
    if (!canManageLive) {
      setErrorMessage('Only Owner or Admin accounts can publish live intro changes.');
      return;
    }
    if (!logoUrlValid) {
      setErrorMessage('Custom logo URL must be a safe public HTTPS URL or /uploads/public/ PNG/JPG/WEBP/AVIF path.');
      return;
    }
    if (!audioUrlValid) {
      setErrorMessage('Intro music URL must be a safe public HTTPS link ending in .mp3, .ogg, or .wav.');
      return;
    }
    setPublishing(true);
    try {
      const data = await apiRequest<IntroAdminResponse>('/api/admin/intro-settings/publish', {
        method: 'POST',
        body: editor,
      });
      setPublished(data.published);
      setSavedDraft(null);
      setEditor(data.published);
      setLastActionNotice('Published live to all visitors and synced to Supabase.');
      notify('Cinematic Intro published live', 'success');
      void refreshStorefront();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to publish intro settings.';
      setErrorMessage(msg);
      notify(msg, 'error');
    } finally {
      setPublishing(false);
    }
  };

  const handleRestoreDefaults = async () => {
    if (!canManageLive) {
      setErrorMessage('Only Owner or Admin accounts can restore live default settings.');
      return;
    }
    setRestoring(true);
    setErrorMessage(null);
    stopMusicPreview();
    try {
      const data = await apiRequest<IntroAdminResponse>('/api/admin/intro-settings/restore-defaults', {
        method: 'POST',
      });
      setPublished(data.published);
      setSavedDraft(null);
      setEditor(data.published);
      setConfirmRestore(false);
      setLastActionNotice('Restored factory default Cinematic Intro settings and published.');
      notify('Intro settings restored to defaults', 'success');
      void refreshStorefront();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to restore default intro settings.';
      setErrorMessage(msg);
      notify(msg, 'error');
    } finally {
      setRestoring(false);
    }
  };

  const handleToggleMusicPreview = () => {
    setMusicPreviewError(null);
    setMusicPreviewAutoplayBlocked(false);
    if (musicPreviewPlaying || musicPreviewLoading) {
      stopMusicPreview();
      return;
    }
    const url = editor.music.audioUrl.trim();
    if (!url || !isSafeIntroAudioUrl(url)) {
      setMusicPreviewError(
        'Choose the built-in default track or enter a safe public HTTPS .mp3, .ogg, or .wav URL before previewing.'
      );
      return;
    }
    // Prevent intro preview audio and admin music preview from playing simultaneously
    setPreviewPlaying(false);
    stopMusicPreview();
    setMusicPreviewLoading(true);
    const audio = new Audio();
    audio.preload = 'auto';
    audio.src = url;
    audio.loop = editor.music.loop;
    try {
      audio.volume = Math.min(1, Math.max(0, editor.music.volume));
    } catch {
      // Ignore
    }
    const handleEnded = () => {
      if (isMountedRef.current && musicPreviewRef.current === audio && !audio.loop) {
        setMusicPreviewPlaying(false);
        setMusicPreviewLoading(false);
      }
    };
    const handleError = () => {
      if (isMountedRef.current && musicPreviewRef.current === audio) {
        setMusicPreviewError('Unable to load or decode this audio track. Verify the file is reachable and try again.');
        stopMusicPreview();
      }
    };
    audio.addEventListener('ended', handleEnded);
    audio.addEventListener('error', handleError);
    musicPreviewCleanupRef.current = () => {
      audio.removeEventListener('ended', handleEnded);
      audio.removeEventListener('error', handleError);
    };
    musicPreviewRef.current = audio;
    audio
      .play()
      .then(() => {
        // Guard against stale promise resolving after stop, pause, replay, or unmount
        if (!isMountedRef.current || musicPreviewRef.current !== audio) {
          audio.removeEventListener('ended', handleEnded);
          audio.removeEventListener('error', handleError);
          try {
            audio.pause();
            audio.currentTime = 0;
            audio.removeAttribute('src');
            audio.load();
          } catch {
            // Ignore
          }
          return;
        }
        setMusicPreviewLoading(false);
        setMusicPreviewPlaying(true);
      })
      .catch((err: unknown) => {
        if (isMountedRef.current && musicPreviewRef.current === audio) {
          const isNotAllowed = err instanceof Error && err.name === 'NotAllowedError';
          if (isNotAllowed) {
            setMusicPreviewAutoplayBlocked(true);
          } else {
            setMusicPreviewError('Audio preview could not start. Check URL reachability and browser audio permissions.');
          }
          stopMusicPreview();
        }
      });
  };

  // Keep live music preview volume synced with slider
  useEffect(() => {
    if (musicPreviewRef.current) {
      try {
        musicPreviewRef.current.volume = Math.min(1, Math.max(0, editor.music.volume));
        musicPreviewRef.current.loop = editor.music.loop;
      } catch {
        // Ignore
      }
    }
  }, [editor.music.volume, editor.music.loop]);

  const applyVisualPreset = (presetId: IntroBackgroundPreset) => {
    const preset = INTRO_VISUAL_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    setEditor((prev) => ({
      ...prev,
      background: { ...preset.background },
      effects: { ...preset.effects },
      logo: {
        ...prev.logo,
        glowIntensity: preset.logoGlow,
        lightSweepIntensity: preset.logoSweep,
      },
      typography: {
        ...prev.typography,
        textGlowIntensity: preset.textGlow,
        goldGradientIntensity: preset.goldGradientIntensity,
      },
    }));
  };

  if (loading) {
    return (
      <div className="border border-[var(--border)] bg-[var(--surface)] p-10 text-center">
        <div className="mx-auto h-6 w-6 animate-spin rounded-full border-2 border-[var(--border-strong)] border-t-[var(--accent)]" />
        <p className="mt-3 text-sm text-[var(--muted)]">Loading Cinematic Intro Studio...</p>
      </div>
    );
  }

  const tabs: Array<{ id: StudioTab; label: string; icon: typeof Sliders }> = [
    { id: 'general', label: 'General', icon: Sliders },
    { id: 'timing', label: 'Timing', icon: Clock },
    { id: 'logo', label: 'Logo', icon: ImageIcon },
    { id: 'typography', label: 'Typography', icon: Type },
    { id: 'visuals', label: 'Background & FX', icon: Palette },
    { id: 'transition', label: 'Transition', icon: Wand2 },
    { id: 'music', label: 'Intro Music', icon: Music },
  ];

  // Visual timeline percentages
  const totalMs = computedTimeline.completeAtMs;
  const pct = (ms: number) => `${Math.max(2, Math.min(100, (ms / totalMs) * 100)).toFixed(1)}%`;

  const resolvedLogoPreviewSrc =
    !editor.logo.useDefaultLogo && editor.logo.customLogoUrl.trim() && logoUrlValid && !logoPreviewFailed
      ? editor.logo.customLogoUrl.trim()
      : DEFAULT_INTRO_LOGO_PATH;

  return (
    <div className="space-y-6">
      {/* Studio Header & Action Bar */}
      <div className="border border-[var(--border-strong)] bg-[var(--surface)] p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2.5">
              <Sparkles size={18} className="text-[var(--accent)]" />
              <h2 className="font-editorial text-2xl font-semibold text-[var(--text-strong)]">
                Cinematic Intro Studio
              </h2>
              <span
                className={`border px-2.5 py-0.5 text-[11px] font-semibold tracking-wider uppercase ${statusBadge.className}`}
              >
                {statusBadge.label}
              </span>
            </div>
            <p className="text-xs text-[var(--muted)]">
              Customize timing, emblem, gold typography, ambient effects, transitions, and optional background music.
              {published.updatedAt && (
                <span className="ml-1.5 font-mono-tabular">
                  · Last published {new Date(published.updatedAt).toLocaleString()}
                </span>
              )}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleStartPreview}
              className="inline-flex min-h-[38px] items-center gap-1.5 border border-[var(--border-strong)] bg-[var(--surface-2)] px-3.5 py-2 text-xs font-semibold tracking-wider text-[var(--text-strong)] uppercase hover:border-[var(--accent)]"
            >
              <Play size={13} />
              Preview Intro
            </button>

            <button
              type="button"
              onClick={() => void handleSaveDraft()}
              disabled={saving || publishing}
              className="inline-flex min-h-[38px] items-center gap-1.5 border border-[var(--border-strong)] bg-[var(--surface)] px-3.5 py-2 text-xs font-semibold tracking-wider text-[var(--text-strong)] uppercase hover:border-[var(--accent)] disabled:opacity-50"
            >
              <Save size={13} />
              {saving ? 'Saving...' : 'Save Draft'}
            </button>

            {((savedDraft && canManageLive) || (!savedDraft && hasUnsavedChanges)) &&
              (!confirmDiscard ? (
                <button
                  type="button"
                  onClick={() => setConfirmDiscard(true)}
                  disabled={saving || publishing}
                  className="inline-flex min-h-[38px] items-center gap-1.5 border border-[var(--border)] px-3 py-2 text-xs font-semibold tracking-wider text-[var(--muted)] uppercase hover:border-red-500/50 hover:text-red-600 disabled:opacity-50"
                >
                  <Trash2 size={13} />
                  {savedDraft ? 'Discard Draft' : 'Revert Edits'}
                </button>
              ) : (
                <div className="flex items-center gap-1.5 border border-red-500/40 bg-red-500/10 px-2 py-1">
                  <span className="text-[11px] font-semibold text-red-700 dark:text-red-300">
                    {savedDraft ? 'Discard saved draft?' : 'Revert unsaved edits?'}
                  </span>
                  <button
                    type="button"
                    onClick={() => void handleDiscardDraft()}
                    disabled={saving || publishing}
                    className="bg-red-600 px-2.5 py-1 text-[11px] font-semibold text-white uppercase hover:bg-red-700 disabled:opacity-50"
                  >
                    Confirm
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDiscard(false)}
                    className="border border-[var(--border-strong)] bg-[var(--surface)] px-2 py-1 text-[11px] font-semibold text-[var(--muted)] uppercase"
                  >
                    Cancel
                  </button>
                </div>
              ))}

            {canManageLive && (
              <button
                type="button"
                onClick={() => void handlePublish()}
                disabled={publishing || saving}
                className="inline-flex min-h-[38px] items-center gap-1.5 bg-[var(--accent)] px-4 py-2 text-xs font-semibold tracking-wider text-[#FFFCF6] uppercase hover:bg-[var(--accent-hover)] disabled:opacity-50"
              >
                <Send size={13} />
                {publishing ? 'Publishing...' : 'Publish Changes'}
              </button>
            )}
          </div>
        </div>

        {/* Clear Publish / Draft Status Summary Strip */}
        <div className="mt-4 grid grid-cols-1 gap-2 border-t border-[var(--border)] pt-3.5 text-xs sm:grid-cols-3">
          <div className="border border-[var(--border)] bg-[var(--surface-2)]/40 px-3 py-2">
            <span className="text-[10px] font-semibold tracking-wider text-[var(--muted)] uppercase">
              Live Published Version
            </span>
            <p className="mt-0.5 font-semibold text-[var(--text-strong)]">
              {published.enabled ? 'Active for Visitors' : 'Disabled'} ·{' '}
              {published.music.enabled && published.music.audioUrl ? 'Music On' : 'Music Off'}
            </p>
          </div>
          <div className="border border-[var(--border)] bg-[var(--surface-2)]/40 px-3 py-2">
            <span className="text-[10px] font-semibold tracking-wider text-[var(--muted)] uppercase">
              Saved Draft
            </span>
            <p className="mt-0.5 font-semibold text-[var(--text-strong)]">
              {savedDraft ? 'Unpublished Draft Stored' : 'Matches Live Published'}
            </p>
          </div>
          <div className="border border-[var(--border)] bg-[var(--surface-2)]/40 px-3 py-2">
            <span className="text-[10px] font-semibold tracking-wider text-[var(--muted)] uppercase">
              Editor State
            </span>
            <p className="mt-0.5 font-semibold text-[var(--text-strong)]">
              {hasUnsavedChanges ? 'Unsaved Local Changes' : 'All Changes Saved'}
            </p>
          </div>
        </div>

        {!canManageLive && (
          <div className="mt-4 border border-[var(--border-strong)] bg-[var(--surface-2)]/60 px-3.5 py-2.5 text-xs text-[var(--muted)]">
            Editor access: you can preview changes and save drafts. Only an Owner or Admin can publish live, discard saved drafts, or restore factory defaults.
          </div>
        )}

        {errorMessage && (
          <div
            role="alert"
            className="mt-4 flex items-center gap-2 border border-red-500/40 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-700 dark:text-red-300"
          >
            <AlertCircle size={15} className="shrink-0" />
            <span>{errorMessage}</span>
          </div>
        )}

        {lastActionNotice && !errorMessage && (
          <div className="mt-4 flex items-center gap-2 border border-emerald-500/35 bg-emerald-500/10 px-3.5 py-2.5 text-xs text-emerald-800 dark:text-emerald-300">
            <CheckCircle2 size={15} className="shrink-0" />
            <span>{lastActionNotice}</span>
          </div>
        )}
      </div>

      {/* Live Embedded Preview Stage (Isolated from Production & SessionStorage) */}
      <div className="border border-[var(--border-strong)] bg-[var(--surface)]">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border)] px-4 py-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-semibold tracking-wider text-[var(--text-strong)] uppercase">
              Live Preview Stage
            </span>
            <div className="flex border border-[var(--border-strong)] text-[11px]">
              <button
                type="button"
                onClick={() => {
                  setPreviewSource('draft');
                  if (previewPlaying) setPreviewRunKey((k) => k + 1);
                }}
                className={`px-2.5 py-1 font-semibold uppercase ${
                  previewSource === 'draft'
                    ? 'bg-[var(--text-strong)] text-[var(--surface)]'
                    : 'text-[var(--muted)] hover:text-[var(--text-strong)]'
                }`}
              >
                Draft Config
              </button>
              <button
                type="button"
                onClick={() => {
                  setPreviewSource('published');
                  if (previewPlaying) setPreviewRunKey((k) => k + 1);
                }}
                className={`px-2.5 py-1 font-semibold uppercase ${
                  previewSource === 'published'
                    ? 'bg-[var(--text-strong)] text-[var(--surface)]'
                    : 'text-[var(--muted)] hover:text-[var(--text-strong)]'
                }`}
              >
                Published Live
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex border border-[var(--border-strong)]">
              <button
                type="button"
                onClick={() => setPreviewViewport('desktop')}
                className={`inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold uppercase ${
                  previewViewport === 'desktop'
                    ? 'bg-[var(--text-strong)] text-[var(--surface)]'
                    : 'text-[var(--muted)] hover:text-[var(--text-strong)]'
                }`}
              >
                <Monitor size={12} />
                Desktop
              </button>
              <button
                type="button"
                onClick={() => setPreviewViewport('mobile')}
                className={`inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold uppercase ${
                  previewViewport === 'mobile'
                    ? 'bg-[var(--text-strong)] text-[var(--surface)]'
                    : 'text-[var(--muted)] hover:text-[var(--text-strong)]'
                }`}
              >
                <Smartphone size={12} />
                Mobile
              </button>
            </div>

            {!previewPlaying ? (
              <button
                type="button"
                onClick={handleStartPreview}
                className="inline-flex items-center gap-1.5 bg-[var(--accent)] px-3 py-1.5 text-[11px] font-semibold tracking-wider text-[#FFFCF6] uppercase"
              >
                <Play size={12} />
                Play
              </button>
            ) : (
              <>
                <button
                  type="button"
                  onClick={handleStartPreview}
                  className="inline-flex items-center gap-1.5 border border-[var(--border-strong)] px-2.5 py-1.5 text-[11px] font-semibold uppercase text-[var(--text-strong)]"
                >
                  <RotateCcw size={12} />
                  Replay
                </button>
                <button
                  type="button"
                  onClick={handleStopPreview}
                  className="inline-flex items-center gap-1.5 border border-red-500/40 bg-red-500/10 px-2.5 py-1.5 text-[11px] font-semibold uppercase text-red-700 dark:text-red-300"
                >
                  <Square size={12} />
                  Stop
                </button>
              </>
            )}
          </div>
        </div>

        {/* Preview Stage Frame */}
        <div className="flex justify-center bg-[#090807] p-4 sm:p-6">
          <div
            className={`relative overflow-hidden border border-[#d6ab5a]/25 bg-[#050404] transition-all duration-300 ${
              previewViewport === 'mobile'
                ? 'h-[520px] w-full max-w-[340px]'
                : 'h-[360px] w-full sm:h-[420px]'
            }`}
          >
            {previewPlaying ? (
              <BrandIntro
                key={`${previewSource}-${previewViewport}-${previewRunKey}`}
                currentView="home"
                mode="preview"
                previewSettings={previewConfig}
                previewViewport={previewViewport}
                onPreviewComplete={() => setPreviewPlaying(false)}
              />
            ) : (
              <div className="flex h-full flex-col items-center justify-center px-6 text-center text-[#e8d29c]">
                <img
                  src={resolvedLogoPreviewSrc}
                  alt="Emblem preview"
                  referrerPolicy={resolvedLogoPreviewSrc !== DEFAULT_INTRO_LOGO_PATH ? 'no-referrer' : undefined}
                  className="h-20 w-20 object-contain opacity-85"
                />
                <p className="mt-3 font-editorial text-xl text-[#f5e1b0]">
                  {previewConfig.typography.brandTitle}
                </p>
                {previewConfig.typography.subtitle && (
                  <p className="mt-1 text-[11px] tracking-[0.22em] text-[#d9bd7c]/80 uppercase">
                    {previewConfig.typography.subtitle}
                  </p>
                )}
                <p className="mt-3 max-w-md text-xs text-[#b8a57a]">
                  Click <strong>Play</strong> to watch the real cinematic intro sequence in isolated preview mode.
                  Preview never writes to visitor session storage or alters live settings.
                </p>
                <button
                  type="button"
                  onClick={handleStartPreview}
                  className="mt-4 inline-flex items-center gap-2 border border-[#d9b366]/50 bg-[#17120c] px-4 py-2 text-xs font-semibold tracking-[0.18em] text-[#f5dfa4] uppercase hover:border-[#f0cf85]"
                >
                  <Play size={13} />
                  Launch {previewSource === 'draft' ? 'Draft' : 'Published'} Preview
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Live Visual Timeline Bar */}
        <div className="border-t border-[var(--border)] bg-[var(--surface-2)]/50 px-4 py-3">
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[var(--muted)]">
            <span className="font-semibold tracking-wider text-[var(--text-strong)] uppercase">
              Computed Sequence Timeline
            </span>
            <span className="font-mono-tabular">
              Logo {(computedTimeline.logoRevealAtMs / 1000).toFixed(2)}s · Title{' '}
              {(computedTimeline.titleRevealAtMs / 1000).toFixed(2)}s · Subtitle{' '}
              {(computedTimeline.subtitleRevealAtMs / 1000).toFixed(2)}s · Exit{' '}
              {(computedTimeline.transitionAtMs / 1000).toFixed(2)}s · Total{' '}
              {(computedTimeline.completeAtMs / 1000).toFixed(2)}s (Failsafe{' '}
              {(computedTimeline.failsafeAtMs / 1000).toFixed(2)}s)
            </span>
          </div>
          <div className="mt-2 flex h-2.5 w-full overflow-hidden border border-[var(--border-strong)] bg-[var(--surface)]">
            <div
              title="Logo Reveal"
              style={{ width: pct(computedTimeline.titleRevealAtMs) }}
              className="h-full bg-[#c99b42]/75"
            />
            <div
              title="Title & Hold"
              style={{ width: pct(Math.max(0, computedTimeline.transitionAtMs - computedTimeline.titleRevealAtMs)) }}
              className="h-full bg-[#e6be6a]"
            />
            <div
              title="Final Transition"
              style={{ width: pct(computedTimeline.transitionDurationMs) }}
              className="h-full bg-[var(--accent)]/85"
            />
          </div>
        </div>
      </div>

      {/* Category Sub-Navigation */}
      <div className="flex flex-wrap gap-1.5 border-b border-[var(--border)] pb-3">
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`inline-flex items-center gap-1.5 border px-3.5 py-2 text-xs font-semibold tracking-wider uppercase transition-colors ${
                active
                  ? 'border-[var(--accent)] bg-[var(--accent)] text-[#FFFCF6]'
                  : 'border-[var(--border-strong)] bg-[var(--surface)] text-[var(--text-strong)] hover:border-[var(--accent)]'
              }`}
            >
              <Icon size={13} />
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Tab Body */}
      <div className="border border-[var(--border-strong)] bg-[var(--surface)] p-5">
        {activeTab === 'general' && (
          <div className="space-y-5">
            <div>
              <h3 className="font-editorial text-xl font-semibold text-[var(--text-strong)]">
                A. General Intro Behavior
              </h3>
              <p className="mt-1 text-xs text-[var(--muted)]">
                Control whether the intro appears for visitors, how often it replays, and whether Skip Intro is shown.
              </p>
            </div>

            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              <ToggleRow
                label="Enable Cinematic Intro"
                description="Turn off to bypass the intro completely and open the live homepage immediately."
                checked={editor.enabled}
                onChange={(enabled) => setEditor((p) => ({ ...p, enabled }))}
              />
              <ToggleRow
                label="Show Skip Intro Button"
                description="Displays a keyboard-accessible Skip Intro button in the bottom-right corner."
                checked={editor.showSkipButton}
                onChange={(showSkipButton) => setEditor((p) => ({ ...p, showSkipButton }))}
              />
              <ToggleRow
                label="Allow on First Visit"
                description="Permits the intro to play automatically when a visitor lands on the homepage."
                checked={editor.allowFirstVisit}
                onChange={(allowFirstVisit) => setEditor((p) => ({ ...p, allowFirstVisit }))}
              />
              <div className="border border-[var(--border)] bg-[var(--surface-2)]/40 p-3.5">
                <label className="block text-sm font-semibold text-[var(--text-strong)]">
                  Repeat Behavior
                </label>
                <p className="mt-0.5 text-xs text-[var(--muted)]">
                  Reduced motion, deep links, auth callbacks, and privacy modes always bypass safely.
                </p>
                <select
                  value={editor.repeatBehavior}
                  onChange={(e) =>
                    setEditor((p) => ({ ...p, repeatBehavior: e.target.value as IntroRepeatBehavior }))
                  }
                  className="mt-2.5 w-full border border-[var(--border-strong)] bg-[var(--surface)] px-3 py-2 text-xs font-medium text-[var(--text-strong)]"
                >
                  <option value="once_per_session">Once per browser session (Recommended)</option>
                  <option value="once_per_day">Once per 24 hours per browser</option>
                  <option value="always_home">Every direct homepage visit</option>
                </select>
              </div>
            </div>

            {/* Restore Defaults Safeguard (Owner/Admin only) */}
            {canManageLive && (
              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border)] pt-4">
                <div>
                  <p className="text-sm font-semibold text-[var(--text-strong)]">Restore Factory Defaults</p>
                  <p className="text-xs text-[var(--muted)]">
                    Resets all timing, visuals, typography, logo, and music settings to the original VINOTH BOOKS baseline.
                  </p>
                </div>
                {!confirmRestore ? (
                  <button
                    type="button"
                    onClick={() => setConfirmRestore(true)}
                    className="inline-flex items-center gap-1.5 border border-[var(--border-strong)] px-3.5 py-2 text-xs font-semibold tracking-wider text-[var(--text-strong)] uppercase hover:border-red-500/60 hover:text-red-600"
                  >
                    <RotateCcw size={13} />
                    Restore Defaults
                  </button>
                ) : (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void handleRestoreDefaults()}
                      disabled={restoring}
                      className="bg-red-600 px-3.5 py-2 text-xs font-semibold tracking-wider text-white uppercase hover:bg-red-700 disabled:opacity-50"
                    >
                      {restoring ? 'Restoring...' : 'Confirm Reset & Publish'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmRestore(false)}
                      className="border border-[var(--border-strong)] px-3 py-2 text-xs font-semibold uppercase text-[var(--muted)]"
                    >
                      Cancel
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {activeTab === 'timing' && (
          <div className="space-y-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h3 className="font-editorial text-xl font-semibold text-[var(--text-strong)]">
                  B. Advanced Timing Controls
                </h3>
                <p className="mt-1 text-xs text-[var(--muted)]">
                  Fine-tune every milestone. Impossible overlaps are automatically safeguarded by the timeline engine.
                </p>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {TIMING_PRESETS.map((preset) => (
                  <button
                    key={preset.name}
                    type="button"
                    onClick={() =>
                      setEditor((p) => ({
                        ...p,
                        timing: { ...p.timing, ...preset.values },
                      }))
                    }
                    className="border border-[var(--border-strong)] bg-[var(--surface-2)] px-2.5 py-1.5 text-[11px] font-semibold text-[var(--text-strong)] hover:border-[var(--accent)]"
                  >
                    {preset.name}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              <SliderField
                label="Total Intro Duration"
                value={editor.timing.totalDurationSec}
                min={2}
                max={12}
                step={0.1}
                unit="sec"
                hint="Hard bounds: 2.0s to 12.0s."
                onChange={(v) => setEditor((p) => ({ ...p, timing: { ...p.timing, totalDurationSec: v } }))}
              />
              <SliderField
                label="Logo Entrance Duration"
                value={editor.timing.logoEntranceSec}
                min={0.2}
                max={3}
                step={0.05}
                unit="sec"
                onChange={(v) => setEditor((p) => ({ ...p, timing: { ...p.timing, logoEntranceSec: v } }))}
              />
              <SliderField
                label="Logo Hold Duration"
                value={editor.timing.logoHoldSec}
                min={0}
                max={5}
                step={0.1}
                unit="sec"
                onChange={(v) => setEditor((p) => ({ ...p, timing: { ...p.timing, logoHoldSec: v } }))}
              />
              <SliderField
                label="Brand Title Reveal Delay"
                value={editor.timing.titleDelaySec}
                min={0}
                max={5}
                step={0.05}
                unit="sec"
                onChange={(v) => setEditor((p) => ({ ...p, timing: { ...p.timing, titleDelaySec: v } }))}
              />
              <SliderField
                label="Title Animation Duration"
                value={editor.timing.titleAnimationSec}
                min={0.2}
                max={3}
                step={0.05}
                unit="sec"
                onChange={(v) => setEditor((p) => ({ ...p, timing: { ...p.timing, titleAnimationSec: v } }))}
              />
              <SliderField
                label="Subtitle / Tagline Delay"
                value={editor.timing.subtitleDelaySec}
                min={0}
                max={6}
                step={0.1}
                unit="sec"
                onChange={(v) => setEditor((p) => ({ ...p, timing: { ...p.timing, subtitleDelaySec: v } }))}
              />
              <SliderField
                label="Final Transition Duration"
                value={editor.timing.transitionDurationSec}
                min={0.2}
                max={3}
                step={0.05}
                unit="sec"
                onChange={(v) => setEditor((p) => ({ ...p, timing: { ...p.timing, transitionDurationSec: v } }))}
              />
              <SliderField
                label="Auto-Dismiss Failsafe Buffer"
                value={editor.timing.autoDismissBufferSec}
                min={0.5}
                max={3}
                step={0.1}
                unit="sec"
                hint="Guaranteed hard dismissal margin beyond total duration."
                onChange={(v) => setEditor((p) => ({ ...p, timing: { ...p.timing, autoDismissBufferSec: v } }))}
              />
            </div>
          </div>
        )}

        {activeTab === 'logo' && (
          <div className="space-y-5">
            <div>
              <h3 className="font-editorial text-xl font-semibold text-[var(--text-strong)]">
                C. Brand Emblem & Logo Customization
              </h3>
              <p className="mt-1 text-xs text-[var(--muted)]">
                Keep the official VINOTH BOOKS emblem or configure a validated HTTPS logo image with automatic fallback.
              </p>
            </div>

            <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
              <div className="flex flex-col items-center justify-center border border-[var(--border-strong)] bg-[#090807] p-6 text-center lg:col-span-4">
                <div className="vinoth-intro-logo-frame relative h-32 w-32 overflow-hidden">
                  <img
                    src={resolvedLogoPreviewSrc}
                    alt="Intro logo preview"
                    referrerPolicy={resolvedLogoPreviewSrc !== DEFAULT_INTRO_LOGO_PATH ? 'no-referrer' : undefined}
                    onLoad={(e) => {
                      const img = e.currentTarget;
                      if (img.naturalWidth > 0 && img.naturalHeight > 0) {
                        setLogoDimensions({ width: img.naturalWidth, height: img.naturalHeight });
                      }
                    }}
                    onError={() => {
                      setLogoPreviewFailed(true);
                      setLogoDimensions(null);
                    }}
                    className="h-full w-full object-contain"
                  />
                </div>
                <p className="mt-3 text-[11px] font-semibold tracking-wider text-[#e8cb88] uppercase">
                  {editor.logo.useDefaultLogo || !editor.logo.customLogoUrl.trim()
                    ? 'Default Official Emblem'
                    : logoPreviewFailed
                      ? 'Fallback Active (Default Logo)'
                      : 'Custom Logo Preview'}
                </p>
                {logoDimensions && (
                  <p className="mt-1 font-mono-tabular text-[10px] text-[#b8a57a]">
                    {logoDimensions.width} × {logoDimensions.height} px
                    {logoDimensions.width < 128 || logoDimensions.height < 128
                      ? ' · Low resolution (recommend 256×256+)'
                      : ' · Crisp resolution'}
                  </p>
                )}
              </div>

              <div className="space-y-3 lg:col-span-8">
                <ToggleRow
                  label="Use Default VINOTH BOOKS Logo"
                  description="Uses the protected built-in /pwa-512x512.png emblem."
                  checked={editor.logo.useDefaultLogo}
                  onChange={(useDefaultLogo) =>
                    setEditor((p) => ({ ...p, logo: { ...p.logo, useDefaultLogo } }))
                  }
                />

                <div className="border border-[var(--border)] bg-[var(--surface-2)]/40 p-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <label className="text-xs font-semibold text-[var(--text-strong)]">
                      Custom Logo Image URL (Optional)
                    </label>
                    <button
                      type="button"
                      onClick={() =>
                        setEditor((p) => ({
                          ...p,
                          logo: { ...p.logo, useDefaultLogo: true, customLogoUrl: '' },
                        }))
                      }
                      className="text-[11px] font-semibold text-[var(--accent)] underline"
                    >
                      Reset to Default Logo
                    </button>
                  </div>
                  <input
                    type="url"
                    value={editor.logo.customLogoUrl}
                    disabled={editor.logo.useDefaultLogo}
                    placeholder="https://cdn.example.com/vinoth-logo.png"
                    onChange={(e) =>
                      setEditor((p) => ({ ...p, logo: { ...p.logo, customLogoUrl: e.target.value } }))
                    }
                    className="mt-2 w-full border border-[var(--border-strong)] bg-[var(--surface)] px-3 py-2 text-xs text-[var(--text-strong)] disabled:opacity-50"
                  />
                  {!logoUrlValid && (
                    <p className="mt-1.5 text-[11px] text-red-600 dark:text-red-400">
                      Must be a valid HTTPS URL or /uploads/public/ image path.
                    </p>
                  )}
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <SliderField
                    label="Logo Size Scale"
                    value={editor.logo.sizeScale}
                    min={0.7}
                    max={1.35}
                    step={0.05}
                    unit="x"
                    onChange={(v) => setEditor((p) => ({ ...p, logo: { ...p.logo, sizeScale: v } }))}
                  />
                  <div className="border border-[var(--border)] bg-[var(--surface-2)]/50 p-3">
                    <label className="block text-xs font-semibold text-[var(--text-strong)]">
                      Logo Entrance Style
                    </label>
                    <select
                      value={editor.logo.entrance}
                      onChange={(e) =>
                        setEditor((p) => ({
                          ...p,
                          logo: { ...p.logo, entrance: e.target.value as IntroLogoEntrance },
                        }))
                      }
                      className="mt-2 w-full border border-[var(--border-strong)] bg-[var(--surface)] px-2.5 py-2 text-xs text-[var(--text-strong)]"
                    >
                      <option value="fade_rise">Fade & Editorial Rise (Default)</option>
                      <option value="scale_glow">Cinematic Scale & Glow</option>
                      <option value="soft_float">Soft Ascending Float</option>
                    </select>
                  </div>
                  <SliderField
                    label="Logo Glow Intensity"
                    value={editor.logo.glowIntensity}
                    min={0}
                    max={1.5}
                    step={0.05}
                    onChange={(v) => setEditor((p) => ({ ...p, logo: { ...p.logo, glowIntensity: v } }))}
                  />
                  <SliderField
                    label="Golden Light Sweep"
                    value={editor.logo.lightSweepIntensity}
                    min={0}
                    max={1.5}
                    step={0.05}
                    onChange={(v) =>
                      setEditor((p) => ({ ...p, logo: { ...p.logo, lightSweepIntensity: v } }))
                    }
                  />
                </div>
              </div>
            </div>
          </div>
        )}

        {activeTab === 'typography' && (
          <div className="space-y-5">
            <div>
              <h3 className="font-editorial text-xl font-semibold text-[var(--text-strong)]">
                D. Brand Text & Gold Typography
              </h3>
              <p className="mt-1 text-xs text-[var(--muted)]">
                All text fields are plain-text sanitized automatically to prevent script or markup injection.
              </p>
            </div>

            <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
              <div className="border border-[var(--border)] bg-[var(--surface-2)]/40 p-3">
                <label className="block text-xs font-semibold text-[var(--text-strong)]">
                  Main Brand Title
                </label>
                <input
                  type="text"
                  maxLength={48}
                  value={editor.typography.brandTitle}
                  onChange={(e) =>
                    setEditor((p) => ({
                      ...p,
                      typography: { ...p.typography, brandTitle: e.target.value },
                    }))
                  }
                  placeholder="Vinoth Books"
                  className="mt-2 w-full border border-[var(--border-strong)] bg-[var(--surface)] px-3 py-2 text-sm text-[var(--text-strong)]"
                />
              </div>
              <div className="border border-[var(--border)] bg-[var(--surface-2)]/40 p-3">
                <label className="block text-xs font-semibold text-[var(--text-strong)]">
                  Subtitle (Optional)
                </label>
                <input
                  type="text"
                  maxLength={90}
                  value={editor.typography.subtitle}
                  onChange={(e) =>
                    setEditor((p) => ({
                      ...p,
                      typography: { ...p.typography, subtitle: e.target.value },
                    }))
                  }
                  placeholder="e.g. CURATED DIGITAL PUBLISHING"
                  className="mt-2 w-full border border-[var(--border-strong)] bg-[var(--surface)] px-3 py-2 text-sm text-[var(--text-strong)]"
                />
              </div>
              <div className="border border-[var(--border)] bg-[var(--surface-2)]/40 p-3">
                <label className="block text-xs font-semibold text-[var(--text-strong)]">
                  Tagline (Optional)
                </label>
                <input
                  type="text"
                  maxLength={90}
                  value={editor.typography.tagline}
                  onChange={(e) =>
                    setEditor((p) => ({
                      ...p,
                      typography: { ...p.typography, tagline: e.target.value },
                    }))
                  }
                  placeholder="e.g. Crafted like print. Owned forever."
                  className="mt-2 w-full border border-[var(--border-strong)] bg-[var(--surface)] px-3 py-2 text-sm text-[var(--text-strong)]"
                />
              </div>
            </div>

            <div>
              <p className="mb-2 text-xs font-semibold tracking-wider text-[var(--text-strong)] uppercase">
                Curated Font Family
              </p>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {FONT_OPTIONS.map((font) => {
                  const selected = editor.typography.fontPreset === font.id;
                  return (
                    <button
                      key={font.id}
                      type="button"
                      onClick={() =>
                        setEditor((p) => ({
                          ...p,
                          typography: { ...p.typography, fontPreset: font.id },
                        }))
                      }
                      className={`border p-3.5 text-left transition-colors ${
                        selected
                          ? 'border-[var(--accent)] bg-[var(--accent)]/10'
                          : 'border-[var(--border-strong)] bg-[var(--surface-2)]/40 hover:border-[var(--accent)]'
                      }`}
                    >
                      <p style={font.sampleStyle} className="truncate text-[var(--text-strong)]">
                        {editor.typography.brandTitle || 'Vinoth Books'}
                      </p>
                      <p className="mt-2 text-xs font-semibold text-[var(--text-strong)]">{font.name}</p>
                      <p className="text-[11px] text-[var(--muted)]">{font.subtitle}</p>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              <SliderField
                label="Font Size Scale"
                value={editor.typography.fontSizeScale}
                min={0.75}
                max={1.3}
                step={0.05}
                unit="x"
                onChange={(v) =>
                  setEditor((p) => ({ ...p, typography: { ...p.typography, fontSizeScale: v } }))
                }
              />
              <SliderField
                label="Letter Spacing"
                value={editor.typography.letterSpacingEm}
                min={-0.02}
                max={0.2}
                step={0.01}
                unit="em"
                onChange={(v) =>
                  setEditor((p) => ({ ...p, typography: { ...p.typography, letterSpacingEm: v } }))
                }
              />
              <SliderField
                label="Gold Gradient Intensity"
                value={editor.typography.goldGradientIntensity}
                min={0.4}
                max={1.5}
                step={0.05}
                onChange={(v) =>
                  setEditor((p) => ({ ...p, typography: { ...p.typography, goldGradientIntensity: v } }))
                }
              />
              <SliderField
                label="Text Glow Intensity"
                value={editor.typography.textGlowIntensity}
                min={0}
                max={1.5}
                step={0.05}
                onChange={(v) =>
                  setEditor((p) => ({ ...p, typography: { ...p.typography, textGlowIntensity: v } }))
                }
              />
            </div>
          </div>
        )}

        {activeTab === 'visuals' && (
          <div className="space-y-5">
            <div>
              <h3 className="font-editorial text-xl font-semibold text-[var(--text-strong)]">
                E. Background & Visual Atmosphere
              </h3>
              <p className="mt-1 text-xs text-[var(--muted)]">
                Select a curated luxury preset or fine-tune backdrop darkness, metallic glow, and floating gold motes.
              </p>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {INTRO_VISUAL_PRESETS.map((preset) => {
                const selected = editor.background.preset === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => applyVisualPreset(preset.id)}
                    className={`border p-3.5 text-left transition-colors ${
                      selected
                        ? 'border-[var(--accent)] bg-[var(--accent)]/10'
                        : 'border-[var(--border-strong)] bg-[var(--surface-2)]/40 hover:border-[var(--accent)]'
                    }`}
                  >
                    <div
                      className={`vinoth-intro-preset--${preset.id} mb-2.5 h-10 w-full border border-[#d6ab5a]/30`}
                    />
                    <p className="text-xs font-semibold text-[var(--text-strong)]">{preset.name}</p>
                    <p className="mt-1 text-[11px] leading-snug text-[var(--muted)]">
                      {preset.description}
                    </p>
                  </button>
                );
              })}
            </div>

            <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
              <SliderField
                label="Background Darkness"
                value={editor.background.darkness}
                min={0.6}
                max={1.0}
                step={0.02}
                onChange={(v) =>
                  setEditor((p) => ({ ...p, background: { ...p.background, darkness: v } }))
                }
              />
              <SliderField
                label="Ambient Gold Glow"
                value={editor.background.goldGlowIntensity}
                min={0}
                max={1.5}
                step={0.05}
                onChange={(v) =>
                  setEditor((p) => ({ ...p, background: { ...p.background, goldGlowIntensity: v } }))
                }
              />
              <SliderField
                label="Stage Light Sweep"
                value={editor.background.lightSweepIntensity}
                min={0}
                max={1.5}
                step={0.05}
                onChange={(v) =>
                  setEditor((p) => ({ ...p, background: { ...p.background, lightSweepIntensity: v } }))
                }
              />
            </div>

            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              <ToggleRow
                label="Floating Gold Particles"
                description="GPU-only restrained embers (automatically reduced on narrow mobile viewports)."
                checked={editor.effects.particlesEnabled}
                onChange={(particlesEnabled) =>
                  setEditor((p) => ({ ...p, effects: { ...p.effects, particlesEnabled } }))
                }
              />
              <ToggleRow
                label="Ambient Cinematic Effects"
                description="Enables the soft volumetric center halo and slow atmospheric light pass."
                checked={editor.effects.ambientCinematicEffects}
                onChange={(ambientCinematicEffects) =>
                  setEditor((p) => ({ ...p, effects: { ...p.effects, ambientCinematicEffects } }))
                }
              />
              <div className="border border-[var(--border)] bg-[var(--surface-2)]/50 p-3">
                <label className="block text-xs font-semibold text-[var(--text-strong)]">
                  Particle Density
                </label>
                <select
                  value={editor.effects.particleDensity}
                  disabled={!editor.effects.particlesEnabled}
                  onChange={(e) =>
                    setEditor((p) => ({
                      ...p,
                      effects: { ...p.effects, particleDensity: e.target.value as IntroParticleDensity },
                    }))
                  }
                  className="mt-2 w-full border border-[var(--border-strong)] bg-[var(--surface)] px-2.5 py-2 text-xs text-[var(--text-strong)] disabled:opacity-50"
                >
                  <option value="low">Low (6 particles)</option>
                  <option value="balanced">Balanced (12 desktop / 6 mobile)</option>
                  <option value="rich">Rich (18 desktop / 8 mobile)</option>
                </select>
              </div>
              <div className="border border-[var(--border)] bg-[var(--surface-2)]/50 p-3">
                <label className="block text-xs font-semibold text-[var(--text-strong)]">
                  Particle Drift Speed
                </label>
                <select
                  value={editor.effects.particleSpeed}
                  disabled={!editor.effects.particlesEnabled}
                  onChange={(e) =>
                    setEditor((p) => ({
                      ...p,
                      effects: { ...p.effects, particleSpeed: e.target.value as IntroParticleSpeed },
                    }))
                  }
                  className="mt-2 w-full border border-[var(--border-strong)] bg-[var(--surface)] px-2.5 py-2 text-xs text-[var(--text-strong)] disabled:opacity-50"
                >
                  <option value="slow">Slow & Meditative</option>
                  <option value="normal">Normal Editorial Drift</option>
                  <option value="brisk">Brisk Shimmer</option>
                </select>
              </div>
            </div>
          </div>
        )}

        {activeTab === 'transition' && (
          <div className="space-y-5">
            <div>
              <h3 className="font-editorial text-xl font-semibold text-[var(--text-strong)]">
                F. Exit Transition to Live Homepage
              </h3>
              <p className="mt-1 text-xs text-[var(--muted)]">
                Configure how the intro dissolves smoothly to reveal the live VINOTH BOOKS storefront.
              </p>
            </div>

            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              <div className="border border-[var(--border)] bg-[var(--surface-2)]/50 p-3">
                <label className="block text-xs font-semibold text-[var(--text-strong)]">
                  Transition Style
                </label>
                <select
                  value={editor.transition.style}
                  onChange={(e) =>
                    setEditor((p) => ({
                      ...p,
                      transition: { ...p.transition, style: e.target.value as IntroTransitionStyle },
                    }))
                  }
                  className="mt-2 w-full border border-[var(--border-strong)] bg-[var(--surface)] px-2.5 py-2 text-xs text-[var(--text-strong)]"
                >
                  <option value="radial_gold">Radial Gold Portal Reveal (Default)</option>
                  <option value="cinema_zoom">Cinema Forward Zoom Dissolve</option>
                  <option value="silk_fade">Minimal Silk Cross-Fade</option>
                </select>
              </div>
              <div className="border border-[var(--border)] bg-[var(--surface-2)]/50 p-3">
                <label className="block text-xs font-semibold text-[var(--text-strong)]">
                  Motion Easing Curve
                </label>
                <select
                  value={editor.transition.easing}
                  onChange={(e) =>
                    setEditor((p) => ({
                      ...p,
                      transition: { ...p.transition, easing: e.target.value as IntroTransitionEasing },
                    }))
                  }
                  className="mt-2 w-full border border-[var(--border-strong)] bg-[var(--surface)] px-2.5 py-2 text-xs text-[var(--text-strong)]"
                >
                  <option value="editorial">Editorial Quintic Ease (Default)</option>
                  <option value="smooth">Smooth Standard Ease</option>
                  <option value="dramatic">Dramatic Deceleration</option>
                </select>
              </div>
              <SliderField
                label="Fade-Out Duration"
                value={editor.transition.fadeOutSec}
                min={0.2}
                max={3}
                step={0.05}
                unit="sec"
                onChange={(v) =>
                  setEditor((p) => ({ ...p, transition: { ...p.transition, fadeOutSec: v } }))
                }
              />
              <SliderField
                label="Zoom Intensity"
                value={editor.transition.zoomIntensity}
                min={0}
                max={0.2}
                step={0.005}
                onChange={(v) =>
                  setEditor((p) => ({ ...p, transition: { ...p.transition, zoomIntensity: v } }))
                }
              />
              <SliderField
                label="Exit Blur Intensity"
                value={editor.transition.blurIntensityPx}
                min={0}
                max={12}
                step={0.5}
                unit="px"
                onChange={(v) =>
                  setEditor((p) => ({ ...p, transition: { ...p.transition, blurIntensityPx: v } }))
                }
              />
            </div>
          </div>
        )}

        {activeTab === 'music' && (
          <div className="space-y-5">
            {(() => {
              const trimmedUrl = editor.music.audioUrl.trim();
              const isDefaultTrack = trimmedUrl === DEFAULT_INTRO_AUDIO_PATH;
              const musicStatus = !editor.music.enabled || !trimmedUrl
                ? {
                    label: 'Music Disabled',
                    className: 'border-[var(--border-strong)] bg-[var(--surface-2)] text-[var(--muted)]',
                  }
                : isDefaultTrack
                  ? {
                      label: 'Default Music',
                      className: 'border-emerald-500/40 bg-emerald-500/15 text-emerald-800 dark:text-emerald-300',
                    }
                  : {
                      label: 'Custom Music',
                      className: 'border-sky-500/40 bg-sky-500/15 text-sky-800 dark:text-sky-300',
                    };

              return (
                <>
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2.5">
                        <h3 className="font-editorial text-xl font-semibold text-[var(--text-strong)]">
                          G. Intro Background Music System
                        </h3>
                        <span
                          className={`border px-2.5 py-0.5 text-[11px] font-semibold tracking-wider uppercase ${musicStatus.className}`}
                        >
                          {musicStatus.label}
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-[var(--muted)]">
                        Includes the built-in original <strong>Vinoth Overture</strong> (soft piano &amp; warm strings) ready out of the box, or replace it with any trusted public HTTPS audio URL.
                      </p>
                    </div>
                  </div>

                  <div className="border border-sky-500/35 bg-sky-500/10 px-4 py-3 text-xs text-sky-900 dark:text-sky-200">
                    <p className="font-semibold uppercase tracking-wide">Built-In Default Track &amp; Browser Autoplay Safeguards</p>
                    <p className="mt-1 opacity-90">
                      The default VINOTH BOOKS theme (<code>{DEFAULT_INTRO_AUDIO_PATH}</code>) is an original locally served instrumental asset with zero external CDN dependency. Custom tracks must be safe public HTTPS URLs (<code>.mp3</code>, <code>.ogg</code>, <code>.wav</code>). If a visitor&apos;s browser blocks autoplay with sound, the intro still plays smoothly and offers a subtle <strong>Enable Sound</strong> button. Audio always stops cleanly on skip, completion, or navigation.
                    </p>
                  </div>

                  <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                    <ToggleRow
                      label="Enable Intro Music"
                      description="Plays the active default or custom track softly during the opening sequence."
                      checked={editor.music.enabled}
                      onChange={(enabled) =>
                        setEditor((p) => ({ ...p, music: { ...p.music, enabled } }))
                      }
                    />
                    <ToggleRow
                      label="Loop Track During Intro"
                      description="Repeats short tracks seamlessly until the intro completes or fades out."
                      checked={editor.music.loop}
                      onChange={(loop) =>
                        setEditor((p) => ({ ...p, music: { ...p.music, loop } }))
                      }
                    />
                  </div>

                  <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                    <div className="border border-[var(--border)] bg-[var(--surface-2)]/40 p-3.5">
                      <div className="flex items-center justify-between gap-2">
                        <label className="text-xs font-semibold text-[var(--text-strong)]">
                          Audio Track Source (Built-in Default or HTTPS URL)
                        </label>
                        {!isDefaultTrack && (
                          <button
                            type="button"
                            onClick={() => {
                              stopMusicPreview();
                              setMusicPreviewError(null);
                              setMusicPreviewAutoplayBlocked(false);
                              setEditor((p) => ({
                                ...p,
                                music: {
                                  ...p.music,
                                  enabled: true,
                                  audioUrl: DEFAULT_INTRO_AUDIO_PATH,
                                  trackLabel: DEFAULT_INTRO_MUSIC.trackLabel,
                                },
                              }));
                            }}
                            className="text-[11px] font-semibold text-[var(--accent)] underline"
                          >
                            Use Default Track
                          </button>
                        )}
                      </div>
                      <input
                        type="text"
                        value={editor.music.audioUrl}
                        placeholder="https://cdn.example.com/audio/vinoth-overture.mp3"
                        onChange={(e) => {
                          setMusicPreviewError(null);
                          setMusicPreviewAutoplayBlocked(false);
                          setEditor((p) => ({ ...p, music: { ...p.music, audioUrl: e.target.value } }));
                        }}
                        className="mt-2 w-full border border-[var(--border-strong)] bg-[var(--surface)] px-3 py-2 text-xs text-[var(--text-strong)]"
                      />
                      <p className="mt-1.5 text-[11px] text-[var(--muted)]">
                        {isDefaultTrack
                          ? 'Using the verified built-in VINOTH BOOKS instrumental theme. Paste any public HTTPS .mp3/.ogg/.wav URL to replace it.'
                          : 'Accepted custom formats: public HTTPS URLs ending in .mp3, .ogg, or .wav.'}
                      </p>
                      {!audioUrlValid && (
                        <p className="mt-1 text-[11px] text-red-600 dark:text-red-400">
                          Must be the built-in default track or a safe public HTTPS link ending in .mp3, .ogg, or .wav.
                        </p>
                      )}
                    </div>

                    <div className="border border-[var(--border)] bg-[var(--surface-2)]/40 p-3.5">
                      <label className="block text-xs font-semibold text-[var(--text-strong)]">
                        Track Label (Admin Reference)
                      </label>
                      <input
                        type="text"
                        maxLength={80}
                        value={editor.music.trackLabel}
                        placeholder="e.g. Vinoth Overture — Soft Piano & Warm Strings"
                        onChange={(e) =>
                          setEditor((p) => ({ ...p, music: { ...p.music, trackLabel: e.target.value } }))
                        }
                        className="mt-2 w-full border border-[var(--border-strong)] bg-[var(--surface)] px-3 py-2 text-xs text-[var(--text-strong)]"
                      />
                      <p className="mt-1.5 text-[11px] text-[var(--muted)]">
                        Internal label shown in the Admin Studio so editors recognize the active track.
                      </p>
                    </div>
                  </div>

                  {/* Inline Music Preview Controls */}
                  <div className="flex flex-wrap items-center justify-between gap-3 border border-[var(--border-strong)] bg-[var(--surface-2)]/50 p-3.5">
                    <div className="flex items-center gap-2.5">
                      <Volume2 size={16} className="shrink-0 text-[var(--accent)]" />
                      <div>
                        <p className="text-xs font-semibold text-[var(--text-strong)]">
                          {editor.music.trackLabel || (isDefaultTrack ? DEFAULT_INTRO_MUSIC.trackLabel : 'Custom Intro Audio Track')}
                        </p>
                        <p className="text-[11px] text-[var(--muted)]">
                          {trimmedUrl
                            ? `Volume ${Math.round(editor.music.volume * 100)}% · ${
                                musicPreviewLoading
                                  ? 'Loading audio...'
                                  : musicPreviewPlaying
                                    ? 'Playing preview'
                                    : 'Ready to preview'
                              }`
                            : 'No audio track configured'}
                        </p>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={handleToggleMusicPreview}
                        disabled={!trimmedUrl || !audioUrlValid || musicPreviewLoading}
                        className="inline-flex items-center gap-1.5 bg-[var(--accent)] px-3.5 py-2 text-xs font-semibold tracking-wider text-[#FFFCF6] uppercase disabled:opacity-45"
                      >
                        {musicPreviewPlaying ? <Pause size={13} /> : <Play size={13} />}
                        {musicPreviewLoading
                          ? 'Loading...'
                          : musicPreviewPlaying
                            ? 'Pause Preview'
                            : 'Preview Music'}
                      </button>
                      {(musicPreviewPlaying || musicPreviewLoading) && (
                        <button
                          type="button"
                          onClick={stopMusicPreview}
                          className="inline-flex items-center gap-1.5 border border-red-500/40 bg-red-500/10 px-3 py-2 text-xs font-semibold uppercase text-red-700 dark:text-red-300"
                        >
                          <Square size={12} />
                          Stop Preview
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          stopMusicPreview();
                          setMusicPreviewError(null);
                          setMusicPreviewAutoplayBlocked(false);
                          setEditor((p) => ({
                            ...p,
                            music: { ...DEFAULT_INTRO_MUSIC },
                          }));
                        }}
                        className="border border-[var(--border-strong)] px-3 py-2 text-xs font-semibold uppercase text-[var(--text-strong)] hover:border-[var(--accent)]"
                      >
                        Restore Default Music
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          stopMusicPreview();
                          setMusicPreviewError(null);
                          setMusicPreviewAutoplayBlocked(false);
                          setEditor((p) => ({
                            ...p,
                            music: { ...p.music, enabled: false, audioUrl: '', trackLabel: '' },
                          }));
                        }}
                        className="border border-[var(--border)] px-3 py-2 text-xs font-semibold uppercase text-[var(--muted)] hover:border-red-500/50 hover:text-red-600"
                      >
                        Disable &amp; Clear
                      </button>
                    </div>
                  </div>

                  {musicPreviewAutoplayBlocked && (
                    <div className="border border-amber-500/40 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-800 dark:text-amber-300">
                      Browser autoplay policy paused audio startup. Click <strong>Preview Music</strong> directly to hear the track. Visitors automatically see a clean <strong>Enable Sound</strong> control when browsers mute autoplay.
                    </div>
                  )}

                  {musicPreviewError && (
                    <p role="alert" className="text-xs text-red-600 dark:text-red-400">
                      {musicPreviewError}
                    </p>
                  )}

                  <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                    <SliderField
                      label={`Music Volume (${Math.round(editor.music.volume * 100)}%)`}
                      value={editor.music.volume}
                      min={0}
                      max={1}
                      step={0.05}
                      hint={`${Math.round(editor.music.volume * 100)}% output level — 25% to 40% is recommended for a calm editorial intro.`}
                      onChange={(v) => setEditor((p) => ({ ...p, music: { ...p.music, volume: v } }))}
                    />
                    <div className="border border-[var(--border)] bg-[var(--surface-2)]/50 p-3">
                      <label className="block text-xs font-semibold text-[var(--text-strong)]">
                        End-of-Intro Behavior
                      </label>
                      <select
                        value={editor.music.durationBehavior}
                        onChange={(e) =>
                          setEditor((p) => ({
                            ...p,
                            music: {
                              ...p.music,
                              durationBehavior: e.target.value as IntroMusicDurationBehavior,
                            },
                          }))
                        }
                        className="mt-2 w-full border border-[var(--border-strong)] bg-[var(--surface)] px-2.5 py-2 text-xs text-[var(--text-strong)]"
                      >
                        <option value="fade_on_transition">Fade out smoothly during final transition (Recommended)</option>
                        <option value="stop_with_intro">Stop immediately when intro completes</option>
                      </select>
                      <p className="mt-1.5 text-[11px] text-[var(--muted)]">
                        Music never lingers on the storefront after the intro completes or is skipped.
                      </p>
                    </div>
                    <SliderField
                      label="Start Delay"
                      value={editor.music.startDelaySec}
                      min={0}
                      max={4}
                      step={0.1}
                      unit="sec"
                      hint="Wait briefly before fading music in as the logo appears."
                      onChange={(v) => setEditor((p) => ({ ...p, music: { ...p.music, startDelaySec: v } }))}
                    />
                    <SliderField
                      label="Fade-In Duration"
                      value={editor.music.fadeInSec}
                      min={0}
                      max={3}
                      step={0.1}
                      unit="sec"
                      hint="Smooth volume ramp-in to avoid abrupt sound starts."
                      onChange={(v) => setEditor((p) => ({ ...p, music: { ...p.music, fadeInSec: v } }))}
                    />
                    <SliderField
                      label="Fade-Out Duration"
                      value={editor.music.fadeOutSec}
                      min={0}
                      max={3}
                      step={0.1}
                      unit="sec"
                      hint="Smooth fade-out synced with the golden reveal transition."
                      onChange={(v) => setEditor((p) => ({ ...p, music: { ...p.music, fadeOutSec: v } }))}
                    />
                  </div>
                </>
              );
            })()}
          </div>
        )}
      </div>
    </div>
  );
}
