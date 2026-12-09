export type IntroFontPreset =
  | 'great_vibes'
  | 'newsreader_italic'
  | 'playfair_italic'
  | 'cinzel_editorial';

export type IntroBackgroundPreset =
  | 'obsidian_gold'
  | 'midnight_gold'
  | 'royal_black'
  | 'minimal_luxury';

export type IntroLogoEntrance = 'fade_rise' | 'scale_glow' | 'soft_float';
export type IntroParticleDensity = 'low' | 'balanced' | 'rich';
export type IntroParticleSpeed = 'slow' | 'normal' | 'brisk';
export type IntroTransitionStyle = 'radial_gold' | 'cinema_zoom' | 'silk_fade';
export type IntroTransitionEasing = 'editorial' | 'smooth' | 'dramatic';
export type IntroRepeatBehavior = 'once_per_session' | 'once_per_day' | 'always_home';
export type IntroMusicDurationBehavior = 'stop_with_intro' | 'fade_on_transition';

export interface IntroTimingSettings {
  totalDurationSec: number; // 2 to 12
  logoEntranceSec: number; // 0.2 to 3
  logoHoldSec: number; // 0 to 5
  titleDelaySec: number; // 0 to 5
  titleAnimationSec: number; // 0.2 to 3
  subtitleDelaySec: number; // 0 to 6
  transitionDurationSec: number; // 0.2 to 3
  autoDismissBufferSec: number; // 0.5 to 3 (failsafe margin beyond totalDurationSec)
}

export interface IntroLogoSettings {
  useDefaultLogo: boolean;
  customLogoUrl: string;
  sizeScale: number; // 0.7 to 1.35
  entrance: IntroLogoEntrance;
  glowIntensity: number; // 0 to 1.5
  lightSweepIntensity: number; // 0 to 1.5
}

export interface IntroTypographySettings {
  brandTitle: string;
  subtitle: string;
  tagline: string;
  fontPreset: IntroFontPreset;
  fontSizeScale: number; // 0.75 to 1.3
  letterSpacingEm: number; // -0.02 to 0.2
  goldGradientIntensity: number; // 0.4 to 1.5
  textGlowIntensity: number; // 0 to 1.5
}

export interface IntroBackgroundSettings {
  preset: IntroBackgroundPreset;
  darkness: number; // 0.6 to 1.0
  goldGlowIntensity: number; // 0 to 1.5
  lightSweepIntensity: number; // 0 to 1.5
}

export interface IntroEffectsSettings {
  particlesEnabled: boolean;
  particleDensity: IntroParticleDensity;
  particleSpeed: IntroParticleSpeed;
  ambientCinematicEffects: boolean;
}

export interface IntroTransitionSettings {
  style: IntroTransitionStyle;
  easing: IntroTransitionEasing;
  fadeOutSec: number; // 0.2 to 3
  zoomIntensity: number; // 0 to 0.2
  blurIntensityPx: number; // 0 to 12
}

export interface IntroMusicSettings {
  enabled: boolean;
  trackLabel: string;
  audioUrl: string;
  volume: number; // 0 to 1
  loop: boolean;
  startDelaySec: number; // 0 to 4
  fadeInSec: number; // 0 to 3
  fadeOutSec: number; // 0 to 3
  durationBehavior: IntroMusicDurationBehavior;
}

export interface IntroSettings {
  version: number;
  enabled: boolean;
  showSkipButton: boolean;
  allowFirstVisit: boolean;
  repeatBehavior: IntroRepeatBehavior;
  timing: IntroTimingSettings;
  logo: IntroLogoSettings;
  typography: IntroTypographySettings;
  background: IntroBackgroundSettings;
  effects: IntroEffectsSettings;
  transition: IntroTransitionSettings;
  music: IntroMusicSettings;
  updatedAt: string;
  updatedBy?: string;
}

export interface IntroComputedTimeline {
  logoRevealAtMs: number;
  logoEntranceMs: number;
  titleRevealAtMs: number;
  titleAnimationMs: number;
  subtitleRevealAtMs: number;
  transitionAtMs: number;
  transitionDurationMs: number;
  completeAtMs: number;
  failsafeAtMs: number;
}

export const DEFAULT_INTRO_LOGO_PATH = '/pwa-512x512.png';
export const DEFAULT_INTRO_AUDIO_PATH = '/assets/audio/vinoth-intro-theme.mp3';

export const DEFAULT_INTRO_MUSIC: IntroMusicSettings = {
  enabled: true,
  trackLabel: 'Vinoth Overture — Soft Piano & Warm Strings (Default)',
  audioUrl: DEFAULT_INTRO_AUDIO_PATH,
  volume: 0.32,
  loop: false,
  startDelaySec: 0.2,
  fadeInSec: 0.9,
  fadeOutSec: 1.0,
  durationBehavior: 'fade_on_transition',
};

export const DEFAULT_INTRO_SETTINGS: IntroSettings = {
  version: 1,
  enabled: true,
  showSkipButton: true,
  allowFirstVisit: true,
  repeatBehavior: 'once_per_session',
  timing: {
    totalDurationSec: 4.1,
    logoEntranceSec: 0.8,
    logoHoldSec: 1.2,
    titleDelaySec: 1.5,
    titleAnimationSec: 1.05,
    subtitleDelaySec: 2.0,
    transitionDurationSec: 0.9,
    autoDismissBufferSec: 1.2,
  },
  logo: {
    useDefaultLogo: true,
    customLogoUrl: '',
    sizeScale: 1,
    entrance: 'fade_rise',
    glowIntensity: 1,
    lightSweepIntensity: 1,
  },
  typography: {
    brandTitle: 'Vinoth Books',
    subtitle: '',
    tagline: '',
    fontPreset: 'great_vibes',
    fontSizeScale: 1,
    letterSpacingEm: 0.02,
    goldGradientIntensity: 1,
    textGlowIntensity: 1,
  },
  background: {
    preset: 'obsidian_gold',
    darkness: 0.96,
    goldGlowIntensity: 1,
    lightSweepIntensity: 1,
  },
  effects: {
    particlesEnabled: true,
    particleDensity: 'balanced',
    particleSpeed: 'normal',
    ambientCinematicEffects: true,
  },
  transition: {
    style: 'radial_gold',
    easing: 'editorial',
    fadeOutSec: 0.85,
    zoomIntensity: 0.075,
    blurIntensityPx: 0,
  },
  music: { ...DEFAULT_INTRO_MUSIC },
  updatedAt: '2026-01-01T00:00:00.000Z',
};

export interface IntroVisualPresetDefinition {
  id: IntroBackgroundPreset;
  name: string;
  description: string;
  background: IntroBackgroundSettings;
  effects: IntroEffectsSettings;
  logoGlow: number;
  logoSweep: number;
  textGlow: number;
  goldGradientIntensity: number;
}

export const INTRO_VISUAL_PRESETS: readonly IntroVisualPresetDefinition[] = [
  {
    id: 'obsidian_gold',
    name: 'Obsidian Gold',
    description: 'Signature deep obsidian stage with warm champagne-gold bloom and subtle drifting motes.',
    background: { preset: 'obsidian_gold', darkness: 0.96, goldGlowIntensity: 1, lightSweepIntensity: 1 },
    effects: {
      particlesEnabled: true,
      particleDensity: 'balanced',
      particleSpeed: 'normal',
      ambientCinematicEffects: true,
    },
    logoGlow: 1,
    logoSweep: 1,
    textGlow: 1,
    goldGradientIntensity: 1,
  },
  {
    id: 'midnight_gold',
    name: 'Midnight Gold',
    description: 'Deep nocturnal navy-obsidian atmosphere with refined luminous gold accents.',
    background: { preset: 'midnight_gold', darkness: 0.92, goldGlowIntensity: 1.15, lightSweepIntensity: 1.1 },
    effects: {
      particlesEnabled: true,
      particleDensity: 'rich',
      particleSpeed: 'slow',
      ambientCinematicEffects: true,
    },
    logoGlow: 1.15,
    logoSweep: 1.15,
    textGlow: 1.1,
    goldGradientIntensity: 1.12,
  },
  {
    id: 'royal_black',
    name: 'Royal Black',
    description: 'Ultra-deep jet velvet backdrop with dramatic warm bronze depth and richer metallic sheen.',
    background: { preset: 'royal_black', darkness: 1.0, goldGlowIntensity: 0.9, lightSweepIntensity: 1.25 },
    effects: {
      particlesEnabled: true,
      particleDensity: 'balanced',
      particleSpeed: 'slow',
      ambientCinematicEffects: true,
    },
    logoGlow: 1.05,
    logoSweep: 1.2,
    textGlow: 1.15,
    goldGradientIntensity: 1.2,
  },
  {
    id: 'minimal_luxury',
    name: 'Minimal Luxury',
    description: 'Restrained editorial stillness with understated ambient halo and whisper-light motion.',
    background: { preset: 'minimal_luxury', darkness: 0.94, goldGlowIntensity: 0.65, lightSweepIntensity: 0.65 },
    effects: {
      particlesEnabled: false,
      particleDensity: 'low',
      particleSpeed: 'slow',
      ambientCinematicEffects: false,
    },
    logoGlow: 0.7,
    logoSweep: 0.65,
    textGlow: 0.75,
    goldGradientIntensity: 0.92,
  },
];

const ALLOWED_FONT_PRESETS = new Set<IntroFontPreset>([
  'great_vibes',
  'newsreader_italic',
  'playfair_italic',
  'cinzel_editorial',
]);
const ALLOWED_BG_PRESETS = new Set<IntroBackgroundPreset>([
  'obsidian_gold',
  'midnight_gold',
  'royal_black',
  'minimal_luxury',
]);
const ALLOWED_LOGO_ENTRANCES = new Set<IntroLogoEntrance>(['fade_rise', 'scale_glow', 'soft_float']);
const ALLOWED_DENSITIES = new Set<IntroParticleDensity>(['low', 'balanced', 'rich']);
const ALLOWED_SPEEDS = new Set<IntroParticleSpeed>(['slow', 'normal', 'brisk']);
const ALLOWED_TRANSITION_STYLES = new Set<IntroTransitionStyle>([
  'radial_gold',
  'cinema_zoom',
  'silk_fade',
]);
const ALLOWED_EASINGS = new Set<IntroTransitionEasing>(['editorial', 'smooth', 'dramatic']);
const ALLOWED_REPEAT = new Set<IntroRepeatBehavior>([
  'once_per_session',
  'once_per_day',
  'always_home',
]);
const ALLOWED_MUSIC_BEHAVIOR = new Set<IntroMusicDurationBehavior>([
  'stop_with_intro',
  'fade_on_transition',
]);

function clampNumber(value: unknown, fallback: number, min: number, max: number, decimals = 2): number {
  const num = typeof value === 'number' ? value : typeof value === 'string' ? Number(value) : NaN;
  if (!Number.isFinite(num)) return fallback;
  const clamped = Math.min(max, Math.max(min, num));
  const factor = Math.pow(10, decimals);
  return Math.round(clamped * factor) / factor;
}

function sanitizePlainText(value: unknown, fallback: string, maxLen: number): string {
  if (typeof value !== 'string') return fallback;
  // Strip HTML angle brackets and control characters to prevent script/HTML injection
  const cleaned = value
    .replace(/[<>]/g, '')
    .replace(/[\u0000-\u001F\u007F]/g, '')
    .trim();
  return cleaned.slice(0, maxLen);
}

function parseAllowedMediaHosts(explicit?: readonly string[]): string[] {
  if (explicit && explicit.length > 0) {
    return explicit.map((h) => h.trim().toLowerCase()).filter(Boolean);
  }
  if (typeof process !== 'undefined' && process?.env?.INTRO_MEDIA_ALLOWED_HOSTS) {
    return process.env.INTRO_MEDIA_ALLOWED_HOSTS.split(',')
      .map((h) => h.trim().toLowerCase())
      .filter(Boolean);
  }
  return [];
}

function isPrivateOrReservedIpv4(hostname: string): boolean {
  const parts = hostname.split('.');
  if (parts.length !== 4) return false;
  const nums: number[] = [];
  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part)) return false;
    const n = Number(part);
    if (!Number.isInteger(n) || n < 0 || n > 255) return false;
    nums.push(n);
  }
  const [a, b] = nums;
  // 0.0.0.0/8 (unspecified), 10.0.0.0/8 (RFC1918), 100.64.0.0/10 (CGNAT),
  // 127.0.0.0/8 (loopback), 169.254.0.0/16 (link-local / cloud metadata),
  // 172.16.0.0/12 (RFC1918), 192.168.0.0/16 (RFC1918), 192.0.0.0/24, 192.0.2.0/24,
  // 198.18.0.0/15, 198.51.100.0/24, 203.0.113.0/24, 224.0.0.0/4 (multicast), 240.0.0.0/4 (reserved)
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 100 && b >= 64 && b <= 127) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 192 && b === 0 && (nums[2] === 0 || nums[2] === 2)) return true;
  if (a === 198 && (b === 18 || b === 19)) return true;
  if (a === 198 && b === 51 && nums[2] === 100) return true;
  if (a === 203 && b === 0 && nums[2] === 113) return true;
  if (a >= 224) return true;
  return false;
}

function isIpv6OrBlockedIpLiteral(hostname: string): boolean {
  const lower = hostname.toLowerCase();
  // Bracketed or raw IPv6 literals (covers ::1, ::, fe80::, fc00::/7, fd00::/8, ::ffff:127.0.0.1, etc.)
  if (lower.startsWith('[') || lower.includes(':')) {
    const bare = lower.replace(/^\[|\]$/g, '');
    if (
      bare === '::1' ||
      bare === '::' ||
      bare.startsWith('fe8') ||
      bare.startsWith('fe9') ||
      bare.startsWith('fea') ||
      bare.startsWith('feb') ||
      bare.startsWith('fc') ||
      bare.startsWith('fd') ||
      bare.startsWith('ff') ||
      bare.startsWith('::ffff:') ||
      bare.startsWith('0:0:0:0:0:ffff:') ||
      bare.startsWith('0:0:0:0:0:0:0:')
    ) {
      return true;
    }
    // Reject all raw IPv6 host literals for external media URLs (require public DNS hostnames)
    return true;
  }

  // Reject dotted-quad private/reserved IPv4 AND numeric/hex/octal obfuscated IP literals
  if (isPrivateOrReservedIpv4(lower)) return true;
  if (/^(?:\d+|0x[0-9a-f]+)$/i.test(lower)) return true;
  if (/^\d+\.\d+(?:\.\d+)?$/.test(lower)) return true;
  return false;
}

function isForbiddenHostname(rawHostname: string): boolean {
  const normalized = rawHostname.trim().toLowerCase().replace(/\.+$/, '');
  if (!normalized) return true;
  // Block percent-encoding, backslashes, whitespace, control characters, or suspicious symbols in host
  if (/[%\\\s@<>'"`]/u.test(normalized)) return true;
  if (normalized.includes('..')) return true;

  if (
    normalized === 'localhost' ||
    normalized.endsWith('.localhost') ||
    normalized.endsWith('.local') ||
    normalized.endsWith('.internal') ||
    normalized.endsWith('.localdomain') ||
    normalized.endsWith('.home.arpa') ||
    normalized.endsWith('.lan') ||
    normalized === 'metadata' ||
    normalized === 'metadata.google.internal'
  ) {
    return true;
  }

  if (isIpv6OrBlockedIpLiteral(normalized)) {
    return true;
  }

  // Require a valid public DNS hostname with at least one dot and valid ASCII labels (punycode allowed only as valid DNS labels)
  if (!normalized.includes('.')) return true;
  const labels = normalized.split('.');
  for (const label of labels) {
    if (!label || label.length > 63 || !/^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/.test(label)) {
      return true;
    }
  }
  return false;
}

function matchesAllowedHosts(hostname: string, allowedHosts: string[]): boolean {
  if (allowedHosts.length === 0) return true;
  const normalized = hostname.trim().toLowerCase().replace(/\.+$/, '');
  for (const entry of allowedHosts) {
    const clean = entry.replace(/\.+$/, '');
    if (!clean) continue;
    if (clean.startsWith('*.')) {
      const suffix = clean.slice(1); // ".example.com"
      if (normalized.endsWith(suffix) && normalized.length > suffix.length) {
        return true;
      }
    } else if (normalized === clean) {
      return true;
    }
  }
  return false;
}

function parseSafeExternalHttpsUrl(raw: string, allowedHosts?: readonly string[]): URL | null {
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 700) return null;
  if (/[\u0000-\u001F\u007F\\]/.test(trimmed)) return null;

  // Reject raw authority with embedded '@' before path/query/hash to prevent userinfo obfuscation
  const schemeEnd = trimmed.indexOf('://');
  if (schemeEnd === -1) return null;
  const afterScheme = trimmed.slice(schemeEnd + 3);
  const authorityEnd = afterScheme.search(/[/?#]/);
  const rawAuthority = authorityEnd === -1 ? afterScheme : afterScheme.slice(0, authorityEnd);
  if (!rawAuthority || rawAuthority.includes('@') || rawAuthority.includes('%')) {
    return null;
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }

  if (parsed.protocol !== 'https:') return null;
  if (parsed.username || parsed.password) return null;
  if (isForbiddenHostname(parsed.hostname)) return null;

  const allowlist = parseAllowedMediaHosts(allowedHosts);
  if (!matchesAllowedHosts(parsed.hostname, allowlist)) return null;

  return parsed;
}

/**
 * Validates external HTTPS or safe same-origin raster image paths for logos.
 * Blocks credentials, private/loopback/metadata/internal hosts, SVG uploads, and unsafe schemes.
 */
export function isSafeIntroLogoUrl(raw: string, allowedHosts?: readonly string[]): boolean {
  const trimmed = raw.trim();
  if (!trimmed) return true;
  if (trimmed.length > 600) return false;
  if (trimmed === DEFAULT_INTRO_LOGO_PATH) return true;
  if (/^\/uploads\/public\/[a-zA-Z0-9._/-]+\.(?:png|jpe?g|webp|avif)$/i.test(trimmed)) {
    return !trimmed.includes('..') && !trimmed.includes('\\');
  }
  const parsed = parseSafeExternalHttpsUrl(trimmed, allowedHosts);
  if (!parsed) return false;
  const pathLower = parsed.pathname.toLowerCase();
  if (/\.svgz?$/i.test(pathLower)) return false;
  try {
    if (/\.svgz?$/i.test(decodeURIComponent(pathLower))) return false;
  } catch {
    return false;
  }
  return true;
}

/**
 * Validates the built-in default audio asset path or external HTTPS audio URLs (MP3, OGG, WAV) on safe public hosts.
 * Blocks arbitrary relative paths, credentials, private/loopback/metadata/internal hosts, and non-HTTPS schemes.
 */
export function isSafeIntroAudioUrl(raw: string, allowedHosts?: readonly string[]): boolean {
  const trimmed = raw.trim();
  if (!trimmed) return true;
  if (trimmed === DEFAULT_INTRO_AUDIO_PATH) return true;
  const parsed = parseSafeExternalHttpsUrl(trimmed, allowedHosts);
  if (!parsed) return false;
  const pathname = parsed.pathname.toLowerCase();
  return /\.(?:mp3|ogg|wav)$/i.test(pathname);
}

function resolveUpdatedAt(
  rawUpdatedAt: unknown,
  baseUpdatedAt: string,
  preserveUpdatedAt: boolean
): string {
  if (!preserveUpdatedAt) {
    return new Date().toISOString();
  }
  if (typeof rawUpdatedAt === 'string' && rawUpdatedAt.trim() && Number.isFinite(Date.parse(rawUpdatedAt))) {
    return rawUpdatedAt;
  }
  if (typeof baseUpdatedAt === 'string' && baseUpdatedAt.trim() && Number.isFinite(Date.parse(baseUpdatedAt))) {
    return baseUpdatedAt;
  }
  return new Date().toISOString();
}

export function sanitizeIntroSettings(
  input: unknown,
  base: IntroSettings = DEFAULT_INTRO_SETTINGS,
  updatedBy?: string,
  options?: { preserveUpdatedAt?: boolean; allowedHosts?: readonly string[] }
): IntroSettings {
  const raw = (input && typeof input === 'object' ? input : {}) as Record<string, unknown>;
  const rawTiming = (raw.timing && typeof raw.timing === 'object' ? raw.timing : {}) as Record<string, unknown>;
  const rawLogo = (raw.logo && typeof raw.logo === 'object' ? raw.logo : {}) as Record<string, unknown>;
  const rawTypo = (raw.typography && typeof raw.typography === 'object' ? raw.typography : {}) as Record<string, unknown>;
  const rawBg = (raw.background && typeof raw.background === 'object' ? raw.background : {}) as Record<string, unknown>;
  const rawFx = (raw.effects && typeof raw.effects === 'object' ? raw.effects : {}) as Record<string, unknown>;
  const rawTr = (raw.transition && typeof raw.transition === 'object' ? raw.transition : {}) as Record<string, unknown>;
  const rawMusic = (raw.music && typeof raw.music === 'object' ? raw.music : {}) as Record<string, unknown>;

  const totalDurationSec = clampNumber(rawTiming.totalDurationSec, base.timing.totalDurationSec, 2, 12, 2);
  const transitionDurationSec = clampNumber(
    rawTiming.transitionDurationSec,
    base.timing.transitionDurationSec,
    0.2,
    Math.min(3, Math.max(0.4, totalDurationSec * 0.45)),
    2
  );
  const logoEntranceSec = clampNumber(
    rawTiming.logoEntranceSec,
    base.timing.logoEntranceSec,
    0.2,
    Math.min(3, Math.max(0.4, totalDurationSec - transitionDurationSec)),
    2
  );
  const logoHoldSec = clampNumber(rawTiming.logoHoldSec, base.timing.logoHoldSec, 0, 5, 2);
  const maxTitleDelay = Math.max(0.2, totalDurationSec - transitionDurationSec - 0.35);
  const titleDelaySec = clampNumber(
    rawTiming.titleDelaySec,
    base.timing.titleDelaySec,
    0,
    Math.min(5, maxTitleDelay),
    2
  );
  const titleAnimationSec = clampNumber(
    rawTiming.titleAnimationSec,
    base.timing.titleAnimationSec,
    0.2,
    Math.min(3, Math.max(0.3, totalDurationSec - transitionDurationSec)),
    2
  );
  const subtitleDelaySec = clampNumber(
    rawTiming.subtitleDelaySec,
    base.timing.subtitleDelaySec,
    0,
    Math.min(6, Math.max(0.2, totalDurationSec - transitionDurationSec - 0.15)),
    2
  );
  const autoDismissBufferSec = clampNumber(
    rawTiming.autoDismissBufferSec,
    base.timing.autoDismissBufferSec,
    0.5,
    3,
    2
  );

  const candidateLogoUrl =
    typeof rawLogo.customLogoUrl === 'string' ? rawLogo.customLogoUrl.trim() : base.logo.customLogoUrl;
  const safeLogoUrl = isSafeIntroLogoUrl(candidateLogoUrl, options?.allowedHosts)
    ? candidateLogoUrl
    : isSafeIntroLogoUrl(base.logo.customLogoUrl, options?.allowedHosts)
      ? base.logo.customLogoUrl
      : '';

  const candidateAudioUrl =
    typeof rawMusic.audioUrl === 'string' ? rawMusic.audioUrl.trim() : base.music.audioUrl;
  const safeAudioUrl = isSafeIntroAudioUrl(candidateAudioUrl, options?.allowedHosts)
    ? candidateAudioUrl
    : isSafeIntroAudioUrl(base.music.audioUrl, options?.allowedHosts)
      ? base.music.audioUrl
      : '';

  const brandTitleClean = sanitizePlainText(rawTypo.brandTitle, base.typography.brandTitle, 48);
  const resolvedUpdatedBy =
    updatedBy ??
    (typeof raw.updatedBy === 'string' && raw.updatedBy.trim() ? sanitizePlainText(raw.updatedBy, '', 120) : base.updatedBy);

  return {
    version: 1,
    enabled: typeof raw.enabled === 'boolean' ? raw.enabled : base.enabled,
    showSkipButton: typeof raw.showSkipButton === 'boolean' ? raw.showSkipButton : base.showSkipButton,
    allowFirstVisit: typeof raw.allowFirstVisit === 'boolean' ? raw.allowFirstVisit : base.allowFirstVisit,
    repeatBehavior: ALLOWED_REPEAT.has(raw.repeatBehavior as IntroRepeatBehavior)
      ? (raw.repeatBehavior as IntroRepeatBehavior)
      : base.repeatBehavior,
    timing: {
      totalDurationSec,
      logoEntranceSec,
      logoHoldSec,
      titleDelaySec,
      titleAnimationSec,
      subtitleDelaySec,
      transitionDurationSec,
      autoDismissBufferSec,
    },
    logo: {
      useDefaultLogo: typeof rawLogo.useDefaultLogo === 'boolean' ? rawLogo.useDefaultLogo : base.logo.useDefaultLogo,
      customLogoUrl: safeLogoUrl,
      sizeScale: clampNumber(rawLogo.sizeScale, base.logo.sizeScale, 0.7, 1.35, 2),
      entrance: ALLOWED_LOGO_ENTRANCES.has(rawLogo.entrance as IntroLogoEntrance)
        ? (rawLogo.entrance as IntroLogoEntrance)
        : base.logo.entrance,
      glowIntensity: clampNumber(rawLogo.glowIntensity, base.logo.glowIntensity, 0, 1.5, 2),
      lightSweepIntensity: clampNumber(
        rawLogo.lightSweepIntensity,
        base.logo.lightSweepIntensity,
        0,
        1.5,
        2
      ),
    },
    typography: {
      brandTitle: brandTitleClean || 'Vinoth Books',
      subtitle: sanitizePlainText(rawTypo.subtitle, base.typography.subtitle, 90),
      tagline: sanitizePlainText(rawTypo.tagline, base.typography.tagline, 90),
      fontPreset: ALLOWED_FONT_PRESETS.has(rawTypo.fontPreset as IntroFontPreset)
        ? (rawTypo.fontPreset as IntroFontPreset)
        : base.typography.fontPreset,
      fontSizeScale: clampNumber(rawTypo.fontSizeScale, base.typography.fontSizeScale, 0.75, 1.3, 2),
      letterSpacingEm: clampNumber(rawTypo.letterSpacingEm, base.typography.letterSpacingEm, -0.02, 0.2, 3),
      goldGradientIntensity: clampNumber(
        rawTypo.goldGradientIntensity,
        base.typography.goldGradientIntensity,
        0.4,
        1.5,
        2
      ),
      textGlowIntensity: clampNumber(rawTypo.textGlowIntensity, base.typography.textGlowIntensity, 0, 1.5, 2),
    },
    background: {
      preset: ALLOWED_BG_PRESETS.has(rawBg.preset as IntroBackgroundPreset)
        ? (rawBg.preset as IntroBackgroundPreset)
        : base.background.preset,
      darkness: clampNumber(rawBg.darkness, base.background.darkness, 0.6, 1.0, 2),
      goldGlowIntensity: clampNumber(rawBg.goldGlowIntensity, base.background.goldGlowIntensity, 0, 1.5, 2),
      lightSweepIntensity: clampNumber(
        rawBg.lightSweepIntensity,
        base.background.lightSweepIntensity,
        0,
        1.5,
        2
      ),
    },
    effects: {
      particlesEnabled:
        typeof rawFx.particlesEnabled === 'boolean' ? rawFx.particlesEnabled : base.effects.particlesEnabled,
      particleDensity: ALLOWED_DENSITIES.has(rawFx.particleDensity as IntroParticleDensity)
        ? (rawFx.particleDensity as IntroParticleDensity)
        : base.effects.particleDensity,
      particleSpeed: ALLOWED_SPEEDS.has(rawFx.particleSpeed as IntroParticleSpeed)
        ? (rawFx.particleSpeed as IntroParticleSpeed)
        : base.effects.particleSpeed,
      ambientCinematicEffects:
        typeof rawFx.ambientCinematicEffects === 'boolean'
          ? rawFx.ambientCinematicEffects
          : base.effects.ambientCinematicEffects,
    },
    transition: {
      style: ALLOWED_TRANSITION_STYLES.has(rawTr.style as IntroTransitionStyle)
        ? (rawTr.style as IntroTransitionStyle)
        : base.transition.style,
      easing: ALLOWED_EASINGS.has(rawTr.easing as IntroTransitionEasing)
        ? (rawTr.easing as IntroTransitionEasing)
        : base.transition.easing,
      fadeOutSec: clampNumber(rawTr.fadeOutSec, base.transition.fadeOutSec, 0.2, 3, 2),
      zoomIntensity: clampNumber(rawTr.zoomIntensity, base.transition.zoomIntensity, 0, 0.2, 3),
      blurIntensityPx: clampNumber(rawTr.blurIntensityPx, base.transition.blurIntensityPx, 0, 12, 1),
    },
    music: {
      enabled: typeof rawMusic.enabled === 'boolean' ? rawMusic.enabled : base.music.enabled,
      trackLabel: sanitizePlainText(rawMusic.trackLabel, base.music.trackLabel, 80),
      audioUrl: safeAudioUrl,
      volume: clampNumber(rawMusic.volume, base.music.volume, 0, 1, 2),
      loop: typeof rawMusic.loop === 'boolean' ? rawMusic.loop : base.music.loop,
      startDelaySec: clampNumber(rawMusic.startDelaySec, base.music.startDelaySec, 0, 4, 2),
      fadeInSec: clampNumber(rawMusic.fadeInSec, base.music.fadeInSec, 0, 3, 2),
      fadeOutSec: clampNumber(rawMusic.fadeOutSec, base.music.fadeOutSec, 0, 3, 2),
      durationBehavior: ALLOWED_MUSIC_BEHAVIOR.has(rawMusic.durationBehavior as IntroMusicDurationBehavior)
        ? (rawMusic.durationBehavior as IntroMusicDurationBehavior)
        : base.music.durationBehavior,
    },
    updatedAt: resolveUpdatedAt(raw.updatedAt, base.updatedAt, Boolean(options?.preserveUpdatedAt)),
    updatedBy: resolvedUpdatedBy || undefined,
  };
}

/**
 * Derives guaranteed monotonic, non-overlapping animation milestones in milliseconds.
 * Prevents impossible timing sequences and ensures the intro ALWAYS completes cleanly.
 */
export function computeIntroTimeline(settings: IntroSettings): IntroComputedTimeline {
  const safe = settings?.timing ? settings : DEFAULT_INTRO_SETTINGS;
  const totalMs = Math.round(Math.min(12_000, Math.max(2_000, safe.timing.totalDurationSec * 1000)));
  const transitionDurationMs = Math.round(
    Math.min(Math.max(200, safe.timing.transitionDurationSec * 1000), Math.floor(totalMs * 0.45))
  );
  const transitionAtMs = Math.max(900, totalMs - transitionDurationMs);
  const logoRevealAtMs = Math.min(280, Math.round(totalMs * 0.08));
  const logoEntranceMs = Math.round(
    Math.min(Math.max(200, safe.timing.logoEntranceSec * 1000), Math.max(300, transitionAtMs - logoRevealAtMs))
  );

  const requestedTitleAtMs = Math.round(Math.max(logoRevealAtMs + 150, safe.timing.titleDelaySec * 1000));
  const titleRevealAtMs = Math.min(requestedTitleAtMs, Math.max(logoRevealAtMs + 200, transitionAtMs - 320));
  const titleAnimationMs = Math.round(
    Math.min(Math.max(200, safe.timing.titleAnimationSec * 1000), Math.max(250, transitionAtMs - titleRevealAtMs + 250))
  );

  const requestedSubAtMs = Math.round(Math.max(titleRevealAtMs + 120, safe.timing.subtitleDelaySec * 1000));
  const subtitleRevealAtMs = Math.min(requestedSubAtMs, Math.max(titleRevealAtMs + 120, transitionAtMs - 140));

  const bufferMs = Math.round(Math.min(3_000, Math.max(500, safe.timing.autoDismissBufferSec * 1000)));
  const failsafeAtMs = totalMs + bufferMs;

  return {
    logoRevealAtMs,
    logoEntranceMs,
    titleRevealAtMs,
    titleAnimationMs,
    subtitleRevealAtMs,
    transitionAtMs,
    transitionDurationMs,
    completeAtMs: totalMs,
    failsafeAtMs,
  };
}
