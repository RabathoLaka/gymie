import React, { useEffect } from 'react';
import { motion } from 'motion/react';
import { ArrowRight } from 'lucide-react';
import { BRAND_ASSETS } from '../data/gymieData';
import { PLAYFUL_SPRING, TACTILE_SPRING } from '../utils/screenTransitions';

interface SplashScreenProps {
  onDismiss: () => void;
  subtitle?: string;
}

const BRAND_LETTERS = ['G', 'y', 'm', 'i', 'e', '.'] as const;

export const SplashScreen: React.FC<SplashScreenProps> = ({
  onDismiss,
  subtitle = 'Train · Eat · Track Together',
}) => {
  useEffect(() => {
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const timer = window.setTimeout(onDismiss, prefersReduced ? 400 : 1950);
    return () => window.clearTimeout(timer);
  }, [onDismiss]);

  return (
    <motion.div
      key="gymie-splash-overlay"
      initial={{ opacity: 1 }}
      exit={{ opacity: 0, scale: 1.04, filter: 'blur(6px)' }}
      transition={{ duration: 0.34, ease: [0.16, 1, 0.3, 1] }}
      role="dialog"
      aria-label="Gymie launch splash screen"
      onClick={onDismiss}
      className="fixed inset-0 z-[70] flex cursor-pointer flex-col items-center justify-between overflow-hidden bg-[#F8FAFC] px-6 py-14 text-slate-900 dark:bg-[#0B1120] dark:text-white"
    >
      <motion.div
        initial={{ opacity: 0, y: -10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.08, duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
        className="pt-safe text-[11px] font-bold tracking-[0.28em] text-blue-600 uppercase dark:text-blue-400"
      >
        GYMIE
      </motion.div>

      <div className="relative flex flex-col items-center gap-6 text-center">
        {/* Expanding soft royal-blue concentric ripple rings behind the crest */}
        <div className="relative flex items-center justify-center">
          <span
            aria-hidden="true"
            className="animate-gymie-ripple pointer-events-none absolute h-28 w-28 rounded-[2.2rem] border border-blue-500/35"
          />
          <span
            aria-hidden="true"
            style={{ animationDelay: '0.65s' }}
            className="animate-gymie-ripple pointer-events-none absolute h-28 w-28 rounded-[2.2rem] border border-blue-400/25"
          />

          <motion.div
            initial={{ opacity: 0, scale: 0.72, y: 24, rotate: -6 }}
            animate={{ opacity: 1, scale: 1, y: 0, rotate: 0 }}
            transition={PLAYFUL_SPRING}
            className="relative flex h-28 w-28 items-center justify-center overflow-hidden rounded-[2rem] border border-blue-200/80 bg-white p-2 shadow-[0_20px_52px_rgba(37,99,235,0.2)] dark:border-slate-800 dark:bg-[#111827] dark:shadow-[0_0_64px_rgba(37,99,235,0.28)]"
          >
            <img
              src={BRAND_ASSETS.logo}
              alt="Gymie emblem"
              referrerPolicy="no-referrer"
              className="h-full w-full rounded-[1.5rem] object-cover"
            />
            {/* Crisp light sheen sweep across the emblem */}
            <span
              aria-hidden="true"
              className="animate-gymie-sheen pointer-events-none absolute inset-y-0 left-0 w-1/2 bg-gradient-to-r from-transparent via-white/70 to-transparent"
            />
          </motion.div>
        </div>

        {/* Staggered spring lettermark reveal */}
        <div>
          <h1
            aria-label="Gymie."
            className="flex items-baseline justify-center font-display text-4xl font-extrabold tracking-tight text-slate-950 sm:text-5xl dark:text-white"
          >
            {BRAND_LETTERS.map((char, idx) => (
              <motion.span
                key={`${char}-${idx}`}
                initial={{ opacity: 0, y: 18, scale: 0.85 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                transition={{
                  type: 'spring',
                  stiffness: 460,
                  damping: 26,
                  delay: 0.14 + idx * 0.045,
                }}
                className={char === '.' ? 'text-blue-600 dark:text-blue-400' : undefined}
              >
                {char}
              </motion.span>
            ))}
          </h1>
          <motion.p
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.42, duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
            className="mt-2 text-sm font-medium text-slate-500 dark:text-slate-400"
          >
            {subtitle}
          </motion.p>
        </div>

        {/* Smooth spring progress rail */}
        <div className="h-1.5 w-44 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
          <motion.div
            initial={{ scaleX: 0 }}
            animate={{ scaleX: 1 }}
            transition={{ duration: 1.7, ease: [0.16, 1, 0.3, 1] }}
            className="h-full w-full origin-left rounded-full bg-gradient-to-r from-blue-600 via-sky-500 to-blue-600"
          />
        </div>
      </div>

      <motion.button
        type="button"
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.48, ...TACTILE_SPRING }}
        whileHover={{ scale: 1.03, y: -1 }}
        whileTap={{ scale: 0.96 }}
        onClick={(e) => {
          e.stopPropagation();
          onDismiss();
        }}
        className="inline-flex min-h-[48px] items-center gap-2 rounded-full bg-blue-600 px-6 text-xs font-bold text-white shadow-lg shadow-blue-600/20 hover:bg-blue-700 pb-safe"
      >
        <span>Tap to enter</span>
        <ArrowRight className="h-3.5 w-3.5" />
      </motion.button>
    </motion.div>
  );
};
