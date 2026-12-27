import type { Transition, Variants } from 'motion/react';
import type { AppTab } from '../types/gymie';

/**
 * Unified Gymie motion language combining native spring physics with
 * D3motion updated & Showcase Motion choreography principles:
 * - Crisp cubic-bezier(.22,.8,.2,1) settles and critically damped springs (zero rubbery overshoot)
 * - Zero ancestor blur filters during screen/card motion so text and icons stay razor-sharp
 * - Directional tab transitions across TAB_ORDER with shared-element nav pills
 * - Local rolling labels (240–280 ms) and short staggered entrances (45–85 ms)
 * - Full prefers-reduced-motion compliance via <MotionConfig reducedMotion="user">
 */

export const TAB_ORDER: readonly AppTab[] = ['train', 'fuel', 'trails', 'progress', 'account', 'home'];

/** D3motion confident settle curve: fast start, smooth deceleration, no rubbery bounce */
export const D3_SETTLE_EASE = [0.22, 0.8, 0.2, 1] as const;

/** D3motion local replacement curve for rolling labels and inline state swaps */
export const D3_REPLACE_EASE = [0.4, 0, 0.2, 1] as const;

/** D3motion press response (90–140 ms local compression, anchored at contact) */
export const D3_PRESS_TRANSITION: Transition = {
  duration: 0.12,
  ease: D3_SETTLE_EASE,
};

/** D3motion panel / view settle (350–440 ms shared anchor, restrained travel) */
export const D3_PANEL_TRANSITION: Transition = {
  duration: 0.36,
  ease: D3_SETTLE_EASE,
};

/** D3motion local rolling label transition (240–280 ms) */
export const D3_ROLL_TRANSITION: Transition = {
  duration: 0.26,
  ease: D3_REPLACE_EASE,
};

export const SCREEN_SPRING_TRANSITION: Transition = {
  type: 'spring',
  stiffness: 430,
  damping: 36,
  mass: 0.72,
};

export const SHEET_SPRING_TRANSITION: Transition = {
  type: 'spring',
  stiffness: 410,
  damping: 35,
  mass: 0.78,
};

export const CARD_BOUNDS_SPRING: Transition = {
  type: 'spring',
  stiffness: 500,
  damping: 38,
  mass: 0.7,
};

export const TACTILE_SPRING: Transition = {
  type: 'spring',
  stiffness: 560,
  damping: 34,
  mass: 0.55,
};

export const PLAYFUL_SPRING: Transition = {
  type: 'spring',
  stiffness: 440,
  damping: 26,
  mass: 0.65,
};

export const SHEET_BACKDROP_TRANSITION: Transition = {
  duration: 0.2,
  ease: D3_SETTLE_EASE,
};

export const STAGGER_CONTAINER_VARIANTS: Variants = {
  hidden: { opacity: 0 },
  visible: {
    opacity: 1,
    transition: {
      staggerChildren: 0.055,
      delayChildren: 0.02,
    },
  },
};

export const STAGGER_ITEM_VARIANTS: Variants = {
  hidden: {
    opacity: 0,
    y: 12,
    scale: 0.975,
  },
  visible: {
    opacity: 1,
    y: 0,
    scale: 1,
    transition: {
      type: 'spring',
      stiffness: 440,
      damping: 34,
      mass: 0.72,
    },
  },
};

export function getTabTransitionDirection(from: AppTab, to: AppTab): 1 | -1 | 0 {
  if (from === to) return 0;
  const fromIdx = TAB_ORDER.indexOf(from);
  const toIdx = TAB_ORDER.indexOf(to);
  if (fromIdx === -1 || toIdx === -1) return 0;
  return toIdx > fromIdx ? 1 : -1;
}

/**
 * Directional screen transition across bottom/desktop navigation tabs.
 * Uses compositor-only x/y/scale/opacity (no ancestor blur) so text and
 * photography stay razor-sharp at every transition midpoint.
 */
export function buildTabSlideVariants(direction: 1 | -1 | 0): Variants {
  const offset = direction === 0 ? 0 : direction * 28;
  return {
    initial: {
      opacity: 0,
      x: offset,
      y: 6,
      scale: 0.988,
    },
    animate: {
      opacity: 1,
      x: 0,
      y: 0,
      scale: 1,
      transition: {
        ...SCREEN_SPRING_TRANSITION,
        opacity: { duration: 0.2, ease: D3_SETTLE_EASE },
      },
    },
    exit: {
      opacity: 0,
      x: offset * -0.5,
      scale: 0.99,
      transition: { duration: 0.13, ease: D3_REPLACE_EASE },
    },
  };
}

/**
 * Clean vertical scene reveal for sub-panels, active workout transitions, and drawers.
 */
export function buildSceneRevealVariants(offsetY = 12): Variants {
  return {
    initial: {
      opacity: 0,
      y: offsetY,
      scale: 0.99,
    },
    animate: {
      opacity: 1,
      y: 0,
      scale: 1,
      transition: {
        ...SCREEN_SPRING_TRANSITION,
        opacity: { duration: 0.2, ease: D3_SETTLE_EASE },
      },
    },
    exit: {
      opacity: 0,
      y: -Math.round(offsetY * 0.5),
      scale: 0.99,
      transition: { duration: 0.13, ease: D3_REPLACE_EASE },
    },
  };
}

/**
 * Upward-anchored popover reveal for menus triggered from the bottom dock.
 */
export function buildUpwardMenuVariants(): Variants {
  return {
    initial: {
      opacity: 0,
      y: 10,
      scale: 0.96,
    },
    animate: {
      opacity: 1,
      y: 0,
      scale: 1,
      transition: {
        duration: 0.22,
        ease: D3_SETTLE_EASE,
      },
    },
    exit: {
      opacity: 0,
      y: 8,
      scale: 0.97,
      transition: {
        duration: 0.14,
        ease: D3_REPLACE_EASE,
      },
    },
  };
}
