import React, { useEffect } from 'react';
import { BRAND_ASSETS } from '../data/gymieData';

interface SplashScreenProps {
  onDismiss: () => void;
}

export const SplashScreen: React.FC<SplashScreenProps> = ({ onDismiss }) => {
  useEffect(() => {
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const timer = window.setTimeout(onDismiss, prefersReduced ? 150 : 900);
    return () => window.clearTimeout(timer);
  }, [onDismiss]);

  return (
    <button
      type="button"
      onClick={onDismiss}
      aria-label="Enter Gymie"
      className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-[#090D16] px-6 text-white"
    >
      <div className="flex flex-col items-center gap-6">
        <div className="relative h-24 w-24 overflow-hidden rounded-3xl border border-blue-500/30 shadow-2xl shadow-blue-900/40 sm:h-28 sm:w-28">
          <img
            src={BRAND_ASSETS.logo}
            alt="Gymie Kinetic Emblem"
            referrerPolicy="no-referrer"
            className="h-full w-full object-cover"
          />
        </div>
        <div className="text-center">
          <p className="font-display text-3xl font-bold tracking-tight text-white">Gymie</p>
          <p className="mt-1.5 text-sm text-slate-400">Train together</p>
        </div>
        <div className="h-1 w-32 overflow-hidden rounded-full bg-slate-800">
          <div className="gymie-launch-bar h-full w-full origin-left bg-gradient-to-r from-blue-600 to-violet-600" />
        </div>
      </div>
    </button>
  );
};
