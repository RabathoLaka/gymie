import React from 'react';

interface IllustrationProps {
  className?: string;
}

export const WelcomeProfileArt: React.FC<IllustrationProps> = ({ className = 'h-36 w-full' }) => (
  <svg
    viewBox="0 0 360 150"
    fill="none"
    role="img"
    aria-label="Illustration showing a personalised Gymie profile card, measurements, and connected family profiles"
    className={className}
  >
    <rect x="8" y="8" width="344" height="134" rx="22" className="fill-blue-50 dark:fill-blue-950/35" />
    <circle cx="88" cy="74" r="36" className="fill-blue-600/15 dark:fill-blue-500/20" />
    <circle cx="88" cy="60" r="14" className="fill-blue-600 dark:fill-blue-400" />
    <path
      d="M64 98C66 84 76 78 88 78C100 78 110 84 112 98"
      className="stroke-blue-600 dark:stroke-blue-400"
      strokeWidth="6"
      strokeLinecap="round"
    />
    <rect x="148" y="34" width="176" height="22" rx="11" className="fill-white dark:fill-slate-900" />
    <rect x="160" y="42" width="76" height="6" rx="3" className="fill-blue-600 dark:fill-blue-400" />
    <rect x="246" y="42" width="44" height="6" rx="3" className="fill-slate-200 dark:fill-slate-700" />

    <rect x="148" y="66" width="84" height="52" rx="14" className="fill-white dark:fill-slate-900" />
    <rect x="160" y="78" width="34" height="6" rx="3" className="fill-slate-300 dark:fill-slate-600" />
    <rect x="160" y="92" width="52" height="12" rx="6" className="fill-blue-600/20 dark:fill-blue-500/30" />

    <rect x="240" y="66" width="84" height="52" rx="14" className="fill-white dark:fill-slate-900" />
    <rect x="252" y="78" width="40" height="6" rx="3" className="fill-slate-300 dark:fill-slate-600" />
    <rect x="252" y="92" width="48" height="12" rx="6" className="fill-emerald-500/25" />
  </svg>
);

export const FitnessGoalsArt: React.FC<IllustrationProps> = ({ className = 'h-36 w-full' }) => (
  <svg
    viewBox="0 0 360 150"
    fill="none"
    role="img"
    aria-label="Illustration showing upward training progress, target rings, and balanced weekly strength and recovery"
    className={className}
  >
    <rect x="8" y="8" width="344" height="134" rx="22" className="fill-blue-50 dark:fill-blue-950/35" />
    <circle cx="92" cy="75" r="38" className="stroke-blue-200 dark:stroke-blue-900" strokeWidth="10" />
    <circle
      cx="92"
      cy="75"
      r="38"
      className="stroke-blue-600 dark:stroke-blue-400"
      strokeWidth="10"
      strokeDasharray="170 75"
      strokeLinecap="round"
    />
    <circle cx="92" cy="75" r="14" className="fill-blue-600 dark:fill-blue-400" />
    <path d="M86 75L90.5 79.5L99 70.5" stroke="white" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" />

    <rect x="156" y="32" width="168" height="86" rx="16" className="fill-white dark:fill-slate-900" />
    <rect x="176" y="82" width="18" height="22" rx="6" className="fill-blue-200 dark:fill-blue-900" />
    <rect x="204" y="68" width="18" height="36" rx="6" className="fill-blue-400" />
    <rect x="232" y="56" width="18" height="48" rx="6" className="fill-blue-500" />
    <rect x="260" y="44" width="18" height="60" rx="6" className="fill-blue-600" />
    <rect x="288" y="62" width="18" height="42" rx="6" className="fill-emerald-500" />
  </svg>
);

export const TrainingKitArt: React.FC<IllustrationProps> = ({ className = 'h-36 w-full' }) => (
  <svg
    viewBox="0 0 360 150"
    fill="none"
    role="img"
    aria-label="Illustration showing gym equipment, exercise form video cues, and tailored training schedule"
    className={className}
  >
    <rect x="8" y="8" width="344" height="134" rx="22" className="fill-blue-50 dark:fill-blue-950/35" />
    <rect x="44" y="68" width="128" height="14" rx="7" className="fill-slate-800 dark:fill-slate-200" />
    <rect x="52" y="44" width="18" height="62" rx="7" className="fill-blue-600 dark:fill-blue-400" />
    <rect x="34" y="54" width="14" height="42" rx="6" className="fill-blue-400 dark:fill-blue-500" />
    <rect x="146" y="44" width="18" height="62" rx="7" className="fill-blue-600 dark:fill-blue-400" />
    <rect x="168" y="54" width="14" height="42" rx="6" className="fill-blue-400 dark:fill-blue-500" />

    <rect x="206" y="34" width="118" height="82" rx="16" className="fill-white dark:fill-slate-900" />
    <circle cx="265" cy="64" r="18" className="fill-blue-600/15 dark:fill-blue-500/25" />
    <path d="M261 57L273 64L261 71V57Z" className="fill-blue-600 dark:fill-blue-400" />
    <rect x="226" y="92" width="78" height="8" rx="4" className="fill-slate-200 dark:fill-slate-700" />
  </svg>
);

export const NutritionSyncArt: React.FC<IllustrationProps> = ({ className = 'h-36 w-full' }) => (
  <svg
    viewBox="0 0 360 150"
    fill="none"
    role="img"
    aria-label="Illustration showing food barcode scanning, GPS routes, wearable sync, and daily hydration"
    className={className}
  >
    <rect x="8" y="8" width="344" height="134" rx="22" className="fill-blue-50 dark:fill-blue-950/35" />
    <rect x="34" y="32" width="90" height="86" rx="16" className="fill-white dark:fill-slate-900" />
    <rect x="48" y="48" width="6" height="40" rx="2" className="fill-slate-800 dark:fill-slate-200" />
    <rect x="59" y="48" width="4" height="40" rx="2" className="fill-slate-800 dark:fill-slate-200" />
    <rect x="68" y="48" width="9" height="40" rx="2" className="fill-slate-800 dark:fill-slate-200" />
    <rect x="82" y="48" width="5" height="40" rx="2" className="fill-slate-800 dark:fill-slate-200" />
    <rect x="92" y="48" width="10" height="40" rx="2" className="fill-slate-800 dark:fill-slate-200" />
    <line x1="42" y1="68" x2="114" y2="68" className="stroke-blue-600 dark:stroke-blue-400" strokeWidth="3" strokeLinecap="round" />
    <rect x="48" y="98" width="60" height="6" rx="3" className="fill-blue-200 dark:fill-blue-800" />

    <rect x="136" y="32" width="90" height="86" rx="16" className="fill-white dark:fill-slate-900" />
    <path
      d="M154 96C162 72 174 84 184 62C192 46 202 58 210 46"
      className="stroke-blue-600 dark:stroke-blue-400"
      strokeWidth="4.5"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <circle cx="154" cy="96" r="5" className="fill-emerald-500" />
    <circle cx="210" cy="46" r="5" className="fill-blue-600 dark:fill-blue-400" />

    <rect x="238" y="32" width="90" height="86" rx="16" className="fill-white dark:fill-slate-900" />
    <rect x="262" y="48" width="42" height="54" rx="12" className="stroke-blue-600 dark:stroke-blue-400" strokeWidth="4" />
    <path
      d="M270 76H276L280 65L285 84L289 76H296"
      className="stroke-emerald-500"
      strokeWidth="3"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

export const ReadyToTrainArt: React.FC<IllustrationProps> = ({ className = 'h-36 w-full' }) => (
  <svg
    viewBox="0 0 360 150"
    fill="none"
    role="img"
    aria-label="Illustration showing a ready personalised Gymie plan with AI coaching, nutrition targets, and progress reports"
    className={className}
  >
    <rect x="8" y="8" width="344" height="134" rx="22" className="fill-blue-600 dark:fill-blue-700" />
    <circle cx="310" cy="36" r="46" fill="white" fillOpacity="0.1" />
    <circle cx="62" cy="126" r="38" fill="white" fillOpacity="0.08" />

    <rect x="34" y="32" width="136" height="86" rx="16" fill="white" fillOpacity="0.16" />
    <circle cx="64" cy="60" r="14" fill="white" />
    <path d="M58 60L62.5 64.5L70.5 55.5" stroke="#2563EB" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" />
    <rect x="88" y="52" width="64" height="7" rx="3.5" fill="white" />
    <rect x="88" y="65" width="44" height="6" rx="3" fill="white" fillOpacity="0.65" />
    <rect x="50" y="90" width="102" height="12" rx="6" fill="white" fillOpacity="0.3" />

    <rect x="186" y="32" width="140" height="38" rx="12" fill="white" />
    <rect x="200" y="45" width="76" height="6" rx="3" fill="#2563EB" />
    <rect x="200" y="56" width="52" height="5" rx="2.5" fill="#94A3B8" />

    <rect x="186" y="80" width="140" height="38" rx="12" fill="white" fillOpacity="0.92" />
    <rect x="200" y="93" width="88" height="6" rx="3" fill="#0F172A" />
    <rect x="200" y="104" width="62" height="5" rx="2.5" fill="#64748B" />
  </svg>
);
