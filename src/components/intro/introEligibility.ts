import { getPendingGoogleRedirectMode } from '../../services/firebase/client';
import type { IntroRepeatBehavior, IntroSettings } from '../../utils/introSettings';

export const INTRO_SESSION_STORAGE_KEY = 'vinoth-books-intro-seen';
export const INTRO_DAILY_STORAGE_KEY = 'vinoth-books-intro-last-seen-at';
export const INTRO_CONFIG_CACHE_KEY = 'vinoth-books-intro-config-v1';
const STORAGE_PROBE_KEY = 'vinoth-books-intro-probe';
const ONE_DAY_MS = 24 * 60 * 60 * 1000;

export type IntroSkipReason =
  | 'ssr'
  | 'disabled'
  | 'first_visit_disabled'
  | 'non_home_view'
  | 'reduced_motion'
  | 'google_redirect'
  | 'deep_link_path'
  | 'reserved_query_param'
  | 'already_seen'
  | 'storage_unavailable';

export interface IntroEligibilityResult {
  eligible: boolean;
  reason?: IntroSkipReason;
}

const RESERVED_QUERY_PARAMS = [
  'authRedirect',
  'token',
  'code',
  'state',
  'razorpay_payment_id',
  'razorpay_order_id',
  'razorpay_signature',
  'book',
  'tab',
  'skipIntro',
] as const;

export function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  try {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return false;
  }
}

/**
 * Verifies sessionStorage can be read and written safely.
 * In strict browser privacy modes where sessionStorage is unavailable or throws,
 * returns false so the intro is bypassed cleanly without ever blocking the app.
 */
function canUseSessionStorage(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const storage = window.sessionStorage;
    if (!storage) return false;
    storage.setItem(STORAGE_PROBE_KEY, '1');
    const verified = storage.getItem(STORAGE_PROBE_KEY) === '1';
    storage.removeItem(STORAGE_PROBE_KEY);
    return verified;
  } catch {
    return false;
  }
}

export function markIntroSeenInSession(): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage?.setItem(INTRO_SESSION_STORAGE_KEY, '1');
  } catch {
    // Gracefully ignore storage errors in restricted browser privacy modes
  }
}

export function markIntroSeen(repeatBehavior: IntroRepeatBehavior = 'once_per_session'): void {
  markIntroSeenInSession();
  if (typeof window === 'undefined') return;
  if (repeatBehavior === 'once_per_day') {
    try {
      window.localStorage?.setItem(INTRO_DAILY_STORAGE_KEY, String(Date.now()));
    } catch {
      // Gracefully ignore localStorage errors in restricted browser privacy modes
    }
  }
}

export function readCachedIntroSettings(): IntroSettings | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage?.getItem(INTRO_CONFIG_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as IntroSettings;
    if (parsed && typeof parsed === 'object' && typeof parsed.enabled === 'boolean' && parsed.timing) {
      return parsed;
    }
    return null;
  } catch {
    return null;
  }
}

export function writeCachedIntroSettings(settings: IntroSettings): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage?.setItem(INTRO_CONFIG_CACHE_KEY, JSON.stringify(settings));
  } catch {
    // Gracefully ignore storage errors in restricted browser privacy modes
  }
}

export function evaluateIntroEligibility(
  currentView: string,
  introSettings?: IntroSettings | null
): IntroEligibilityResult {
  if (typeof window === 'undefined') {
    return { eligible: false, reason: 'ssr' };
  }

  // Respect explicit admin disable immediately
  if (introSettings && introSettings.enabled === false) {
    return { eligible: false, reason: 'disabled' };
  }

  // Only show on the public homepage — never on admin, auth, checkout, account, or subviews
  if (currentView !== 'home') {
    return { eligible: false, reason: 'non_home_view' };
  }

  // Respect system reduced-motion preference immediately
  if (prefersReducedMotion()) {
    return { eligible: false, reason: 'reduced_motion' };
  }

  // Never interrupt Google Sign-In redirect recovery
  try {
    if (getPendingGoogleRedirectMode()) {
      return { eligible: false, reason: 'google_redirect' };
    }
  } catch {
    return { eligible: false, reason: 'google_redirect' };
  }

  // Never interrupt direct deep links or auth/payment callback parameters
  try {
    const pathname = window.location.pathname || '/';
    if (pathname !== '/' && pathname !== '/index.html') {
      return { eligible: false, reason: 'deep_link_path' };
    }

    const params = new URLSearchParams(window.location.search);
    for (const key of RESERVED_QUERY_PARAMS) {
      if (params.has(key)) {
        return { eligible: false, reason: 'reserved_query_param' };
      }
    }
  } catch {
    return { eligible: false, reason: 'deep_link_path' };
  }

  // Respect allowFirstVisit admin flag
  if (introSettings && introSettings.allowFirstVisit === false) {
    return { eligible: false, reason: 'first_visit_disabled' };
  }

  // Fail-open safeguard: if sessionStorage is unavailable or throws, bypass intro immediately
  if (!canUseSessionStorage()) {
    return { eligible: false, reason: 'storage_unavailable' };
  }

  const repeatBehavior: IntroRepeatBehavior = introSettings?.repeatBehavior ?? 'once_per_session';

  if (repeatBehavior === 'always_home') {
    return { eligible: true };
  }

  try {
    if (window.sessionStorage.getItem(INTRO_SESSION_STORAGE_KEY) === '1') {
      return { eligible: false, reason: 'already_seen' };
    }
  } catch {
    return { eligible: false, reason: 'storage_unavailable' };
  }

  if (repeatBehavior === 'once_per_day') {
    try {
      const rawLastSeen = window.localStorage?.getItem(INTRO_DAILY_STORAGE_KEY);
      if (rawLastSeen) {
        const lastSeenTs = Number(rawLastSeen);
        if (Number.isFinite(lastSeenTs) && Date.now() - lastSeenTs < ONE_DAY_MS) {
          return { eligible: false, reason: 'already_seen' };
        }
      }
    } catch {
      // If localStorage is blocked, fall back cleanly to session-based tracking
    }
  }

  return { eligible: true };
}
