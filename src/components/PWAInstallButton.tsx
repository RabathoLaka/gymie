import React, { useEffect, useState } from 'react';
import { Download, Smartphone, WifiOff, X } from 'lucide-react';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWAInstall';

export const PWAInstallButton: React.FC<{ compact?: boolean }> = ({ compact = false }) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  useEffect(() => {
    if (!showGuide) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setShowGuide(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [showGuide]);

  if (isInstalled) {
    return null;
  }

  const handleClick = async () => {
    if (isInstallable) {
      await install();
    } else {
      setShowGuide(true);
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        className={`inline-flex items-center justify-center gap-2 rounded-xl font-medium transition-colors whitespace-nowrap shrink-0 min-h-[44px] ${
          compact
            ? 'border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2 text-xs text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800'
            : 'bg-blue-600 px-4 py-2.5 text-sm text-white hover:bg-blue-700'
        }`}
      >
        {isIOS ? <Smartphone className="h-4 w-4" /> : <Download className="h-4 w-4" />}
        <span>{isInstallable ? 'Install Gymie App' : isIOS ? 'Add to iPhone Home Screen' : 'Install PWA Guide'}</span>
      </button>

      {showGuide && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/65 p-0 backdrop-blur-sm sm:items-center sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="pwa-install-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowGuide(false);
          }}
        >
          <div className="w-full max-w-md max-h-[88dvh] overflow-y-auto overscroll-contain rounded-t-3xl border border-slate-200 bg-white p-6 pb-[calc(1.5rem+env(safe-area-inset-bottom,0px))] shadow-xl sm:rounded-3xl sm:pb-6 dark:border-slate-800 dark:bg-[#111827]">
            <div className="flex items-center justify-between gap-4">
              <h3 id="pwa-install-title" className="text-lg font-semibold text-slate-900 dark:text-white">
                Install Gymie on Your Phone
              </h3>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                aria-label="Close install guide"
                className="flex h-11 w-11 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="mt-4 space-y-3 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
              <p>
                <strong>iPhone / iPad Safari:</strong> Tap the <strong>Share</strong> icon in Safari’s toolbar, scroll down, and tap <strong>Add to Home Screen</strong>.
              </p>
              <p>
                <strong>Android / Chrome:</strong> Open the browser menu (three dots) and select <strong>Install app</strong> or <strong>Add to Home screen</strong>.
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Once installed, Gymie opens full-screen and preserves active workouts offline and across reloads.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="mt-5 w-full min-h-[46px] rounded-xl bg-blue-600 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 transition-colors"
            >
              Got It
            </button>
          </div>
        </div>
      )}
    </>
  );
};

export const OfflineIndicator: React.FC<{ pendingSyncCount?: number }> = ({
  pendingSyncCount = 0,
}) => {
  const isOnline = useOnlineStatus();
  if (isOnline && pendingSyncCount === 0) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-[calc(4.5rem+env(safe-area-inset-bottom,0px))] left-3 right-3 z-40 mx-auto flex max-w-md items-center justify-center gap-2 rounded-xl border border-amber-500/30 bg-amber-600 px-3.5 py-2 text-xs font-medium text-white shadow-lg md:bottom-5 md:left-auto md:right-5 md:mx-0"
    >
      <WifiOff className="h-3.5 w-3.5 shrink-0" />
      <span>
        {!isOnline
          ? 'Offline — workouts and logs are saved safely on this device'
          : `${pendingSyncCount} local update(s) queued to sync`}
      </span>
    </div>
  );
};
