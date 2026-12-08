import React, { useEffect, useState } from 'react';
import { WifiOff } from 'lucide-react';

export const OfflineNotice: React.FC = () => {
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  if (isOnline) {
    return null;
  }

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed right-4 bottom-4 left-4 z-[130] mx-auto flex max-w-md items-center gap-2.5 border border-amber-500/50 bg-[var(--surface)] px-4 py-3 text-xs text-[var(--text-strong)] shadow-xl sm:right-auto sm:left-5"
    >
      <WifiOff size={15} className="shrink-0 text-amber-600 dark:text-amber-400" aria-hidden="true" />
      <span>
        <strong>You are offline.</strong> Live catalog, login, purchases, and downloads require an
        internet connection.
      </span>
    </div>
  );
};
