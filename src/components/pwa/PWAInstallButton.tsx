import React, { useEffect, useState } from 'react';
import { Download, MoreVertical, Share, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  variant?: 'desktop' | 'mobile';
  onAction?: () => void;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  variant = 'desktop',
  onAction,
}) => {
  const {
    canPromptNative,
    isInstalled,
    isIOS,
    isAndroidBrowser,
    isPrompting,
    promptInstall,
  } = usePWAInstall();

  const [guideOpen, setGuideOpen] = useState(false);

  useEffect(() => {
    if (!guideOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setGuideOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [guideOpen]);

  // Never show the Install App button when already running in standalone / installed mode
  if (isInstalled) {
    return null;
  }

  // Show button when native install prompt is available, OR on iOS Safari / Android browsers
  // where accurate manual Add to Home Screen instructions apply.
  const canShowManualGuide = isIOS || isAndroidBrowser;
  if (!canPromptNative && !canShowManualGuide) {
    return null;
  }

  const handleClick = async () => {
    if (canPromptNative) {
      await promptInstall();
      onAction?.();
      return;
    }
    setGuideOpen(true);
  };

  return (
    <>
      {variant === 'desktop' ? (
        <button
          type="button"
          onClick={() => void handleClick()}
          disabled={isPrompting}
          aria-label="Install VINOTH BOOKS app"
          data-cursor="button"
          className="hidden h-10 items-center gap-1.5 border border-[var(--border-strong)] bg-[var(--surface)] px-3 text-xs font-semibold tracking-wide text-[var(--text-strong)] whitespace-nowrap shrink-0 transition-all duration-200 hover:border-[var(--accent)] hover:text-[var(--accent)] active:scale-[0.98] disabled:opacity-60 md:inline-flex"
        >
          <Download size={14} aria-hidden="true" />
          <span>{isPrompting ? 'Installing...' : 'Install App'}</span>
        </button>
      ) : (
        <button
          type="button"
          onClick={() => void handleClick()}
          disabled={isPrompting}
          aria-label="Install VINOTH BOOKS app"
          className="flex min-h-[44px] w-full items-center justify-center gap-2 border border-[var(--border-strong)] bg-[var(--bg)] px-4 text-xs font-semibold tracking-[0.12em] text-[var(--text-strong)] uppercase transition-colors hover:border-[var(--accent)] hover:text-[var(--accent)] disabled:opacity-60"
        >
          <Download size={15} aria-hidden="true" />
          <span>{isPrompting ? 'Installing...' : 'Install App'}</span>
        </button>
      )}

      {guideOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="pwa-install-guide-title"
          className="fixed inset-0 z-[140] flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs"
          onClick={() => setGuideOpen(false)}
        >
          <div
            className="w-full max-w-sm border border-[var(--border-strong)] bg-[var(--surface)] p-6 text-left shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 border-b border-[var(--border)] pb-3.5">
              <div className="flex items-center gap-2.5">
                <img
                  src="/pwa-192x192.png"
                  alt="VINOTH BOOKS"
                  width={36}
                  height={36}
                  className="h-9 w-9 rounded-sm border border-[var(--border)] object-cover"
                />
                <div>
                  <h3
                    id="pwa-install-guide-title"
                    className="font-editorial text-lg font-semibold text-[var(--text-strong)]"
                  >
                    Install VINOTH BOOKS
                  </h3>
                  <p className="text-[11px] text-[var(--muted)]">
                    {isIOS ? 'iPhone / iPad Safari' : 'Android Browser'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setGuideOpen(false)}
                aria-label="Close installation instructions"
                className="flex h-8 w-8 items-center justify-center text-[var(--muted)] hover:text-[var(--text-strong)]"
              >
                <X size={16} />
              </button>
            </div>

            {isIOS ? (
              <ol className="mt-4 space-y-3 text-xs leading-relaxed text-[var(--text)]">
                <li className="flex items-start gap-2.5">
                  <span className="font-mono-tabular flex h-5 w-5 shrink-0 items-center justify-center border border-[var(--border-strong)] text-[10px] font-semibold">
                    1
                  </span>
                  <span>
                    Tap the{' '}
                    <strong className="inline-flex items-center gap-1 text-[var(--text-strong)]">
                      <Share size={12} aria-hidden="true" /> Share
                    </strong>{' '}
                    button in the Safari toolbar.
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="font-mono-tabular flex h-5 w-5 shrink-0 items-center justify-center border border-[var(--border-strong)] text-[10px] font-semibold">
                    2
                  </span>
                  <span>
                    Scroll down and tap{' '}
                    <strong className="text-[var(--text-strong)]">Add to Home Screen</strong>.
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="font-mono-tabular flex h-5 w-5 shrink-0 items-center justify-center border border-[var(--border-strong)] text-[10px] font-semibold">
                    3
                  </span>
                  <span>
                    Tap <strong className="text-[var(--text-strong)]">Add</strong> to launch VINOTH
                    BOOKS directly from your Home Screen.
                  </span>
                </li>
              </ol>
            ) : (
              <ol className="mt-4 space-y-3 text-xs leading-relaxed text-[var(--text)]">
                <li className="flex items-start gap-2.5">
                  <span className="font-mono-tabular flex h-5 w-5 shrink-0 items-center justify-center border border-[var(--border-strong)] text-[10px] font-semibold">
                    1
                  </span>
                  <span>
                    Open the browser menu{' '}
                    <strong className="inline-flex items-center gap-0.5 text-[var(--text-strong)]">
                      <MoreVertical size={12} aria-hidden="true" /> (three dots)
                    </strong>{' '}
                    at the top right of Chrome.
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="font-mono-tabular flex h-5 w-5 shrink-0 items-center justify-center border border-[var(--border-strong)] text-[10px] font-semibold">
                    2
                  </span>
                  <span>
                    Select{' '}
                    <strong className="text-[var(--text-strong)]">
                      Install app
                    </strong>{' '}
                    or <strong className="text-[var(--text-strong)]">Add to Home screen</strong>.
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="font-mono-tabular flex h-5 w-5 shrink-0 items-center justify-center border border-[var(--border-strong)] text-[10px] font-semibold">
                    3
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <Smartphone size={12} className="shrink-0 text-[var(--accent)]" aria-hidden="true" />
                    Confirm to add VINOTH BOOKS to your Android Home Screen.
                  </span>
                </li>
              </ol>
            )}

            <button
              type="button"
              onClick={() => setGuideOpen(false)}
              className="mt-5 flex min-h-[42px] w-full items-center justify-center bg-[var(--text-strong)] text-xs font-semibold tracking-wider text-[var(--surface)] uppercase hover:bg-[var(--accent)]"
            >
              Got It
            </button>
          </div>
        </div>
      )}
    </>
  );
};
