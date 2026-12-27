import React, { useState } from 'react';
import { AnimatePresence, motion, type TargetAndTransition } from 'motion/react';
import { BellOff, BellRing, Check, Share2, X } from 'lucide-react';
import type { HouseholdProfile, ProfileKey } from '../types/gymie';
import { triggerGymHaptic, type GymHapticPattern } from '../utils/mobileFloorControls';
import {
  CARD_BOUNDS_SPRING,
  PLAYFUL_SPRING,
  STAGGER_CONTAINER_VARIANTS,
  STAGGER_ITEM_VARIANTS,
  TACTILE_SPRING,
} from '../utils/screenTransitions';
import { SwipeableSheet } from './MotionPrimitives';

interface PartnerNudgeModalProps {
  open: boolean;
  onClose: () => void;
  activeProfile: HouseholdProfile;
  profiles: Record<string, HouseholdProfile>;
  memberKeys: ProfileKey[];
}

type NudgeCardId =
  | 'nudge'
  | 'splash'
  | 'highfive'
  | 'pr'
  | 'hydrate'
  | 'gymtime'
  | 'stretch'
  | 'restday';

interface NudgeCardDef {
  id: NudgeCardId;
  title: string;
  subtitle: string;
  haptic: GymHapticPattern;
  shareText: (from: string, to: string) => string;
}

// Distinct expressive character physics for each of the 8 kettlebell cards
const CARD_ACTIVE_MOTION: Record<NudgeCardId, TargetAndTransition> = {
  nudge: {
    y: [-10, 2, 0],
    x: [0, -5, 5, -3, 3, 0],
    rotate: [0, -6, 6, -3, 0],
    transition: { duration: 0.55, ease: [0.16, 1, 0.3, 1] },
  },
  splash: {
    y: [0, -11, 2, -5, 0],
    scale: [1, 1.09, 0.95, 1.04, 1],
    transition: { duration: 0.62, ease: [0.16, 1, 0.3, 1] },
  },
  highfive: {
    scale: [1, 0.9, 1.14, 0.98, 1],
    rotate: [0, -7, 7, -3, 0],
    transition: { duration: 0.52, ease: [0.16, 1, 0.3, 1] },
  },
  pr: {
    y: [0, -12, 0, -6, 0],
    rotate: [0, -10, 10, -5, 0],
    scale: [1, 1.1, 1.02, 1],
    transition: { duration: 0.68, ease: [0.16, 1, 0.3, 1] },
  },
  hydrate: {
    y: [0, -8, 1, -4, 0],
    scale: [1, 1.06, 0.98, 1],
    transition: { duration: 0.65, ease: 'easeInOut' },
  },
  gymtime: {
    rotate: [0, -14, 14, -10, 10, -4, 0],
    scale: [1, 1.08, 1.08, 1],
    transition: { duration: 0.58, ease: 'easeInOut' },
  },
  stretch: {
    scaleX: [1, 1.13, 0.94, 1.05, 1],
    scaleY: [1, 0.91, 1.08, 0.97, 1],
    transition: { duration: 0.72, ease: 'easeInOut' },
  },
  restday: {
    rotate: [0, -7, 5, -3, 0],
    y: [0, -4, 0],
    transition: { duration: 0.85, ease: 'easeInOut' },
  },
};

// All 8 animated kettlebell nudge cards with distinct haptic patterns
const NUDGE_CARDS: readonly NudgeCardDef[] = [
  {
    id: 'nudge',
    title: 'Nudge',
    subtitle: 'Drops from above and shakes the phone — time to train!',
    haptic: 'set_complete',
    shareText: (from, to) => `${from} nudged ${to} on Gymie: Time to get our session in!`,
  },
  {
    id: 'splash',
    title: 'Water Splash',
    subtitle: 'A cool splash to wake up your training partner.',
    haptic: 'rest_done',
    shareText: (from, to) => `${from} sent a wake-up splash to ${to} on Gymie — grab your water bottle!`,
  },
  {
    id: 'highfive',
    title: 'High Five',
    subtitle: 'Two kettlebells clash with a spark after a solid workout.',
    haptic: 'finish',
    shareText: (from, to) => `${from} sent a Gymie High Five to ${to} — crushed today's workout!`,
  },
  {
    id: 'pr',
    title: 'New PB!',
    subtitle: 'Confetti burst celebrating a personal best lift.',
    haptic: 'pr',
    shareText: (from, to) => `${from} celebrated a New PB with ${to} on Gymie!`,
  },
  {
    id: 'hydrate',
    title: 'Hydrate',
    subtitle: 'Friendly reminder to drink water and top up protein.',
    haptic: 'tap',
    shareText: (from, to) => `${from} sent a Hydrate reminder to ${to} on Gymie — grab a big glass of water!`,
  },
  {
    id: 'gymtime',
    title: 'Gym Time',
    subtitle: 'Bags packed? Ready to head out together.',
    haptic: 'set_complete',
    shareText: (from, to) => `${from} pinged ${to} on Gymie: Gym bags packed? Let's go!`,
  },
  {
    id: 'stretch',
    title: 'Stretch & Mobility',
    subtitle: 'Quick 5-minute loosen-up after heavy lifting.',
    haptic: 'rest_done',
    shareText: (from, to) => `${from} sent a Stretch & Mobility check-in to ${to} on Gymie.`,
  },
  {
    id: 'restday',
    title: 'Rest & Recover',
    subtitle: 'Earned rest day — steady walk and good sleep.',
    haptic: 'tap',
    shareText: (from, to) => `${from} sent a Rest & Recover card to ${to} on Gymie — well earned!`,
  },
];

const KettlebellIllustration: React.FC<{ id: NudgeCardId }> = ({ id }) => {
  if (id === 'splash') {
    return (
      <svg viewBox="0 0 120 120" className="h-20 w-20">
        <circle cx="60" cy="34" r="20" fill="#38BDF8" />
        <circle cx="34" cy="24" r="3" fill="#38BDF8" />
        <circle cx="88" cy="22" r="3.5" fill="#2563EB" />
        <rect x="40" y="54" width="40" height="44" rx="18" fill="#1E293B" />
        <path d="M46 58 C46 42, 74 42, 74 58" fill="none" stroke="#1E293B" strokeWidth="7" strokeLinecap="round" />
        <rect x="57" y="42" width="6" height="24" rx="3" fill="#38BDF8" />
        <circle cx="53" cy="76" r="3.2" fill="#FFFFFF" />
        <circle cx="67" cy="76" r="3.2" fill="#FFFFFF" />
      </svg>
    );
  }
  if (id === 'highfive') {
    return (
      <svg viewBox="0 0 120 120" className="h-20 w-20">
        <path d="M60 22 L63 32 L72 35 L63 38 L60 48 L57 38 L48 35 L57 32 Z" fill="#2563EB" />
        <line x1="42" y1="22" x2="48" y2="28" stroke="#38BDF8" strokeWidth="3" strokeLinecap="round" />
        <line x1="78" y1="22" x2="72" y2="28" stroke="#38BDF8" strokeWidth="3" strokeLinecap="round" />
        <g transform="rotate(-14 38 78)">
          <rect x="20" y="60" width="34" height="36" rx="15" fill="#1E293B" />
          <path d="M26 62 C26 48, 48 48, 48 62" fill="none" stroke="#1E293B" strokeWidth="6" strokeLinecap="round" />
          <circle cx="32" cy="78" r="2.6" fill="#FFFFFF" />
          <circle cx="42" cy="78" r="2.6" fill="#FFFFFF" />
        </g>
        <g transform="rotate(14 82 78)">
          <rect x="66" y="60" width="34" height="36" rx="15" fill="#2563EB" />
          <path d="M72 62 C72 48, 94 48, 94 62" fill="none" stroke="#2563EB" strokeWidth="6" strokeLinecap="round" />
          <circle cx="78" cy="78" r="2.6" fill="#FFFFFF" />
          <circle cx="88" cy="78" r="2.6" fill="#FFFFFF" />
        </g>
      </svg>
    );
  }
  if (id === 'pr') {
    return (
      <svg viewBox="0 0 120 120" className="h-20 w-20">
        <rect x="42" y="10" width="36" height="18" rx="9" fill="#2563EB" />
        <text x="60" y="23" textAnchor="middle" fontSize="11" fontWeight="800" fill="#FFFFFF">
          PB
        </text>
        <rect x="22" y="44" width="6" height="10" rx="2" fill="#38BDF8" transform="rotate(-20 25 49)" />
        <rect x="92" y="42" width="6" height="10" rx="2" fill="#2563EB" transform="rotate(25 95 47)" />
        <circle cx="28" cy="84" r="3" fill="#6366F1" />
        <circle cx="94" cy="82" r="3" fill="#38BDF8" />
        <rect x="38" y="44" width="44" height="44" rx="18" fill="#1E293B" />
        <path d="M46 88 C46 102, 74 102, 74 88" fill="none" stroke="#1E293B" strokeWidth="7" strokeLinecap="round" />
        <circle cx="52" cy="64" r="3.2" fill="#FFFFFF" />
        <circle cx="68" cy="64" r="3.2" fill="#FFFFFF" />
      </svg>
    );
  }
  if (id === 'hydrate') {
    return (
      <svg viewBox="0 0 120 120" className="h-20 w-20">
        <path d="M60 16 C48 34, 44 42, 44 50 A16 16 0 0 0 76 50 C76 42, 72 34, 60 16 Z" fill="#38BDF8" />
        <rect x="38" y="62" width="44" height="38" rx="16" fill="#2563EB" />
        <circle cx="52" cy="80" r="3" fill="#FFFFFF" />
        <circle cx="68" cy="80" r="3" fill="#FFFFFF" />
      </svg>
    );
  }
  if (id === 'gymtime') {
    return (
      <svg viewBox="0 0 120 120" className="h-20 w-20">
        <circle cx="60" cy="64" r="30" fill="#1E293B" />
        <circle cx="60" cy="64" r="22" fill="#2563EB" />
        <line x1="60" y1="64" x2="60" y2="50" stroke="#FFFFFF" strokeWidth="3.5" strokeLinecap="round" />
        <line x1="60" y1="64" x2="72" y2="68" stroke="#FFFFFF" strokeWidth="3.5" strokeLinecap="round" />
        <rect x="52" y="24" width="16" height="8" rx="4" fill="#38BDF8" />
      </svg>
    );
  }
  if (id === 'stretch') {
    return (
      <svg viewBox="0 0 120 120" className="h-20 w-20">
        <path d="M26 78 Q60 30 94 78" fill="none" stroke="#38BDF8" strokeWidth="6" strokeLinecap="round" />
        <rect x="42" y="56" width="36" height="36" rx="16" fill="#2563EB" />
        <circle cx="54" cy="74" r="3" fill="#FFFFFF" />
        <circle cx="66" cy="74" r="3" fill="#FFFFFF" />
      </svg>
    );
  }
  if (id === 'restday') {
    return (
      <svg viewBox="0 0 120 120" className="h-20 w-20">
        <path d="M74 24 A18 18 0 1 0 92 42 A14 14 0 1 1 74 24 Z" fill="#6366F1" />
        <rect x="34" y="56" width="52" height="38" rx="18" fill="#1E293B" />
        <path d="M44 58 C44 42, 76 42, 76 58" fill="none" stroke="#1E293B" strokeWidth="7" strokeLinecap="round" />
        <path d="M48 75 Q52 79 56 75" fill="none" stroke="#FFFFFF" strokeWidth="3" strokeLinecap="round" />
        <path d="M64 75 Q68 79 72 75" fill="none" stroke="#FFFFFF" strokeWidth="3" strokeLinecap="round" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 120 120" className="h-20 w-20">
      <rect x="32" y="54" width="56" height="40" rx="18" fill="#2563EB" />
      <path d="M42 56 C42 36, 78 36, 78 56" fill="none" stroke="#2563EB" strokeWidth="8" strokeLinecap="round" />
      <circle cx="52" cy="74" r="3.5" fill="#FFFFFF" />
      <circle cx="68" cy="74" r="3.5" fill="#FFFFFF" />
      <line x1="18" y1="74" x2="26" y2="74" stroke="#38BDF8" strokeWidth="3" strokeLinecap="round" />
      <line x1="94" y1="74" x2="102" y2="74" stroke="#38BDF8" strokeWidth="3" strokeLinecap="round" />
      <line x1="22" y1="86" x2="29" y2="82" stroke="#38BDF8" strokeWidth="3" strokeLinecap="round" />
      <line x1="98" y1="86" x2="91" y2="82" stroke="#38BDF8" strokeWidth="3" strokeLinecap="round" />
    </svg>
  );
};

export const PartnerNudgeModal: React.FC<PartnerNudgeModalProps> = ({
  open,
  onClose,
  activeProfile,
  profiles,
  memberKeys,
}) => {
  const others = memberKeys.filter((k) => k !== activeProfile.profileKey);
  const [recipientKey, setRecipientKey] = useState<ProfileKey>(
    others[0] ?? activeProfile.profileKey,
  );
  const [selectedId, setSelectedId] = useState<NudgeCardId>('nudge');
  const [pulseSeed, setPulseSeed] = useState(0);
  const [muted, setMuted] = useState(false);
  const [sentNotice, setSentNotice] = useState<string | null>(null);

  const recipientName = profiles[recipientKey]?.name ?? 'your partner';
  const selectedCard = NUDGE_CARDS.find((c) => c.id === selectedId) ?? NUDGE_CARDS[0];

  const handleSend = async () => {
    if (!muted) triggerGymHaptic(selectedCard.haptic);
    setPulseSeed((n) => n + 1);
    const message = selectedCard.shareText(activeProfile.name, recipientName);
    setSentNotice(`Sent "${selectedCard.title}" to ${recipientName}!`);

    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({ title: `Gymie · ${selectedCard.title}`, text: message });
      } catch {
        // User cancelled share sheet; in-app nudge still confirmed
      }
    }
  };

  return (
    <SwipeableSheet
      open={open}
      onClose={onClose}
      ariaLabel="Nudge your training partner"
      panelClassName="max-h-[92dvh] overflow-y-auto rounded-t-3xl border border-slate-200 bg-white px-5 pt-2 pb-[calc(1.25rem+env(safe-area-inset-bottom,0px))] text-slate-900 shadow-2xl sm:rounded-3xl sm:pt-5 dark:border-slate-800 dark:bg-[#111827] dark:text-white"
    >
      {/* Top Row: Vibrate/Mute | Card for Name | Close */}
      <div className="flex items-center justify-between gap-2">
        <motion.button
          type="button"
          whileTap={{ scale: 0.92 }}
          transition={TACTILE_SPRING}
          onClick={() => setMuted((m) => !m)}
          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-full px-2 text-xs font-semibold text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
        >
          {muted ? <BellOff className="h-4 w-4" /> : <BellRing className="h-4 w-4 text-blue-600 dark:text-blue-400" />}
          <span>{muted ? 'Muted' : 'Vibrate'}</span>
        </motion.button>
        <p className="text-sm font-bold text-slate-950 dark:text-white">
          Card for {recipientName}
        </p>
        <motion.button
          type="button"
          whileTap={{ scale: 0.92 }}
          transition={TACTILE_SPRING}
          onClick={onClose}
          className="inline-flex min-h-[40px] items-center gap-1 rounded-full px-2 text-xs font-semibold text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
        >
          <span>Close</span>
          <X className="h-4 w-4" />
        </motion.button>
      </div>

      {/* Recipient Switcher (up to 6 people) with Shared-Element Pill */}
      {memberKeys.length > 1 && (
        <div className="mt-3 flex gap-1.5 overflow-x-auto no-scrollbar">
          {memberKeys
            .filter((k) => k !== activeProfile.profileKey)
            .map((k) => {
              const p = profiles[k];
              if (!p) return null;
              const active = recipientKey === k;
              return (
                <button
                  key={k}
                  type="button"
                  onClick={() => {
                    setRecipientKey(k);
                    setSentNotice(null);
                  }}
                  className={`relative min-h-[36px] rounded-full px-3.5 text-xs font-bold whitespace-nowrap transition-colors ${
                    active
                      ? 'text-white'
                      : 'border border-slate-200 bg-slate-50 text-slate-700 hover:border-blue-300 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200'
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="nudge-recipient-pill"
                      transition={CARD_BOUNDS_SPRING}
                      aria-hidden="true"
                      className="absolute inset-0 rounded-full bg-blue-600 shadow-sm"
                    />
                  )}
                  <span className="relative z-10">{p.name}</span>
                </button>
              );
            })}
        </div>
      )}

      {/* 8 Animated Kettlebell Cards (Staggered 2-Column Grid with Unique Motion per Card) */}
      <motion.div
        variants={STAGGER_CONTAINER_VARIANTS}
        initial="hidden"
        animate="visible"
        className="mt-4 grid grid-cols-2 gap-3"
      >
        {NUDGE_CARDS.map((card) => {
          const selected = selectedId === card.id;
          return (
            <motion.button
              key={card.id}
              type="button"
              variants={STAGGER_ITEM_VARIANTS}
              whileHover={{ y: -3 }}
              whileTap={{ scale: 0.955 }}
              transition={TACTILE_SPRING}
              onClick={() => {
                setSelectedId(card.id);
                setPulseSeed((n) => n + 1);
                setSentNotice(null);
                if (!muted) triggerGymHaptic(card.haptic);
              }}
              className={`flex flex-col items-center justify-between rounded-2xl border p-3.5 text-left transition-colors ${
                selected
                  ? 'border-blue-600 bg-blue-50/80 shadow-[0_10px_24px_rgba(37,99,235,0.14)] dark:border-blue-500 dark:bg-blue-950/40'
                  : 'border-slate-200 bg-slate-50 hover:border-blue-300 dark:border-slate-800 dark:bg-slate-900/70 dark:hover:border-slate-700'
              }`}
            >
              <motion.div
                key={selected ? `${card.id}-${pulseSeed}` : card.id}
                animate={selected ? CARD_ACTIVE_MOTION[card.id] : { y: 0, rotate: 0, scale: 1 }}
                className="my-1.5 flex items-center justify-center"
              >
                <KettlebellIllustration id={card.id} />
              </motion.div>
              <div className="w-full">
                <p className="text-sm font-extrabold text-slate-950 dark:text-white">
                  {card.title}
                </p>
                <p className="mt-0.5 text-[11px] leading-snug text-slate-500 dark:text-slate-400">
                  {card.subtitle}
                </p>
              </div>
            </motion.button>
          );
        })}
      </motion.div>

      <AnimatePresence>
        {sentNotice && (
          <motion.p
            key="nudge-sent-toast"
            initial={{ opacity: 0, y: 8, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -4, scale: 0.96 }}
            transition={PLAYFUL_SPRING}
            className="mt-3 flex items-center justify-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50 px-3 py-2 text-xs font-bold text-blue-700 dark:border-blue-900/60 dark:bg-blue-950/40 dark:text-blue-300"
          >
            <Check className="h-4 w-4" />
            <span>{sentNotice}</span>
          </motion.p>
        )}
      </AnimatePresence>

      <motion.button
        type="button"
        whileHover={{ scale: 1.01 }}
        whileTap={{ scale: 0.97 }}
        transition={TACTILE_SPRING}
        onClick={handleSend}
        className="mt-4 flex min-h-[54px] w-full items-center justify-center gap-2 rounded-full bg-blue-600 text-sm font-extrabold text-white shadow-lg shadow-blue-600/20 hover:bg-blue-700 transition-colors"
      >
        <Share2 className="h-4 w-4" />
        <span>Send {selectedCard.title}</span>
      </motion.button>
    </SwipeableSheet>
  );
};
