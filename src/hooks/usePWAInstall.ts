import { useCallback, useEffect, useState } from 'react';

export interface BeforeInstallPromptEvent extends Event {
  readonly platforms: string[];
  readonly userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
  prompt: () => Promise<void>;
}

type Listener = () => void;

let deferredInstallPrompt: BeforeInstallPromptEvent | null = null;
let installedFlag = false;
let listenersInitialized = false;
const subscribers = new Set<Listener>();

function notifySubscribers() {
  subscribers.forEach((cb) => cb());
}

function detectStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  const mediaStandalone =
    window.matchMedia?.('(display-mode: standalone)').matches ||
    window.matchMedia?.('(display-mode: fullscreen)').matches ||
    window.matchMedia?.('(display-mode: minimal-ui)').matches;
  const iosStandalone =
    (window.navigator as Navigator & { standalone?: boolean }).standalone === true;
  return Boolean(mediaStandalone || iosStandalone);
}

function detectPlatform(): { isIOS: boolean; isAndroidBrowser: boolean } {
  if (typeof window === 'undefined') {
    return { isIOS: false, isAndroidBrowser: false };
  }
  const ua = window.navigator.userAgent.toLowerCase();
  const isIPadOS =
    navigator.platform === 'MacIntel' &&
    typeof navigator.maxTouchPoints === 'number' &&
    navigator.maxTouchPoints > 1;
  const isIOS = /iphone|ipad|ipod/.test(ua) || isIPadOS;
  const isAndroidBrowser =
    /android/.test(ua) &&
    (/chrome/.test(ua) || /edga/.test(ua) || /samsungbrowser/.test(ua) || /opr\//.test(ua));
  return { isIOS, isAndroidBrowser };
}

function ensureGlobalListeners() {
  if (typeof window === 'undefined' || listenersInitialized) return;
  listenersInitialized = true;
  installedFlag = detectStandalone();

  window.addEventListener('beforeinstallprompt', (event: Event) => {
    event.preventDefault();
    deferredInstallPrompt = event as BeforeInstallPromptEvent;
    notifySubscribers();
  });

  window.addEventListener('appinstalled', () => {
    installedFlag = true;
    deferredInstallPrompt = null;
    notifySubscribers();
  });

  const standaloneMedia = window.matchMedia?.('(display-mode: standalone)');
  if (standaloneMedia && typeof standaloneMedia.addEventListener === 'function') {
    standaloneMedia.addEventListener('change', (e) => {
      if (e.matches) {
        installedFlag = true;
        deferredInstallPrompt = null;
        notifySubscribers();
      }
    });
  }
}

// Initialize early so we never miss a fast beforeinstallprompt event before React mounts
ensureGlobalListeners();

export function usePWAInstall() {
  const [canPromptNative, setCanPromptNative] = useState<boolean>(
    () => Boolean(deferredInstallPrompt) && !installedFlag
  );
  const [isInstalled, setIsInstalled] = useState<boolean>(() => installedFlag || detectStandalone());
  const [isPrompting, setIsPrompting] = useState(false);
  const [{ isIOS, isAndroidBrowser }] = useState(detectPlatform);

  useEffect(() => {
    ensureGlobalListeners();

    const sync = () => {
      const standaloneNow = installedFlag || detectStandalone();
      setIsInstalled(standaloneNow);
      setCanPromptNative(Boolean(deferredInstallPrompt) && !standaloneNow);
    };

    sync();
    subscribers.add(sync);
    return () => {
      subscribers.delete(sync);
    };
  }, []);

  const promptInstall = useCallback(async (): Promise<'accepted' | 'dismissed' | 'unavailable'> => {
    if (!deferredInstallPrompt || isPrompting) {
      return 'unavailable';
    }
    setIsPrompting(true);
    try {
      const promptEvent = deferredInstallPrompt;
      await promptEvent.prompt();
      const choice = await promptEvent.userChoice;
      deferredInstallPrompt = null;
      if (choice.outcome === 'accepted') {
        installedFlag = true;
        notifySubscribers();
        return 'accepted';
      }
      notifySubscribers();
      return 'dismissed';
    } catch {
      deferredInstallPrompt = null;
      notifySubscribers();
      return 'unavailable';
    } finally {
      setIsPrompting(false);
    }
  }, [isPrompting]);

  return {
    canPromptNative,
    isInstalled,
    isIOS,
    isAndroidBrowser,
    isPrompting,
    promptInstall,
  };
}
