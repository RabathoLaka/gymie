import type { Transition, Variants } from 'motion/react';
import type { AppTab } from '../types/gymie';

/**
 * Native-grade React spring motion language for Gymie:
 * - Critically tuned springs (snappy, fluid, never sluggish or bouncy-clunky)
 * - Directional tab transitions with soft optical focus-in (compositor-only)
 * - Shared-element layoutId transitions for nav pills, day bars, and segmented controls
 * - Orchestrated stagger cascades for routine grids, meal cards, and nudge tiles
 * - Full prefers-reduced-motion compliance via <MotionConfig reducedMotion="user">
 */

export const TAB_ORDER: readonly AppTab[] = ['train', 'fuel', 'trails', 'progress', 'account', 'home'];

export const SCREEN_SPRING_TRANSITION: Transition = {
  type: 'spring',
  stiffness: 430,
  damping: 35,
  mass: 0.72,
};

export const SHEET_SPRING_TRANSITION: Transition = {
  type: 'spring',
  stiffness: 410,
  damping: 34,
  mass: 0.78,
};

export const CARD_BOUNDS_SPRING: Transition = {
  type: 'spring',
  stiffness: 500,
  damping: 36,
  mass: 0.7,
};

export const TACTILE_SPRING: Transition = {
  type: 'spring',
  stiffness: 560,
  damping: 32,
  mass: 0.55,
};

export const PLAYFUL_SPRING: Transition = {
  type: 'spring',
  stiffness: 440,
  damping: 20,
  mass: 0.65,
};

export const SHEET_BACKDROP_TRANSITION: Transition = {
  duration: 0.2,
  ease: [0.16, 1, 0.3, 1],
};

export const STAGGER_CONTAINER_VARIANTS: Variants = {
  hidden: { opacity: 0 },
  visible: {
    opacity: 1,
    transition: {
      staggerChildren: 0.045,
      delayChildren: 0.02,
    },
  },
};

export const STAGGER_ITEM_VARIANTS: Variants = {
  hidden: {
    opacity: 0,
    y: 14,
    scale: 0.96,
  },
  visible: {
    opacity: 1,
    y: 0,
    scale: 1,
    transition: {
      type: 'spring',
      stiffness: 440,
      damping: 30,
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

export function buildTabSlideVariants(direction: 1 | -1 | 0): Variants {
  const offset = direction === 0 ? 0 : direction * 28;
  return {
    initial: {
      opacity: 0,
      x: offset,
      y: 6,
      scale: 0.985,
      filter: 'blur(3px)',
    },
    animate: {
      opacity: 1,
      x: 0,
      y: 0,
      scale: 1,
      filter: 'blur(0px)',
      transition: {
        ...SCREEN_SPRING_TRANSITION,
        opacity: { duration: 0.18, ease: [0.16, 1, 0.3, 1] },
        filter: { duration: 0.2, ease: [0.16, 1, 0.3, 1] },
      },
    },
    exit: {
      opacity: 0,
      x: offset * -0.5,
      scale: 0.985,
      filter: 'blur(2px)',
      transition: { duration: 0.14, ease: [0.32, 0, 0.67, 0] },
    },
  };
}
