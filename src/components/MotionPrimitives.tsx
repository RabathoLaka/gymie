import React, { useEffect, useState } from 'react';
import {
  AnimatePresence,
  motion,
  useMotionValue,
  useReducedMotion,
  useSpring,
  type PanInfo,
} from 'motion/react';
import {
  D3_ROLL_TRANSITION,
  D3_SETTLE_EASE,
  SHEET_BACKDROP_TRANSITION,
  SHEET_SPRING_TRANSITION,
  TACTILE_SPRING,
} from '../utils/screenTransitions';

/**
 * Smooth spring-interpolated numeric counter for calories, macros,
 * workout stats, and serving scaling — zero layout shift via tabular-nums.
 */
interface AnimatedNumberProps {
  value: number;
  decimals?: number;
  suffix?: string;
  prefix?: string;
  className?: string;
  formatLocale?: boolean;
}

export const AnimatedNumber: React.FC<AnimatedNumberProps> = ({
  value,
  decimals = 0,
  suffix = '',
  prefix = '',
  className = '',
  formatLocale = false,
}) => {
  const prefersReduced = useReducedMotion();
  const safeTarget = Number.isFinite(value) ? value : 0;
  const mv = useMotionValue(safeTarget);
  const spring = useSpring(mv, { stiffness: 260, damping: 28, mass: 0.65 });
  const [display, setDisplay] = useState<number>(safeTarget);

  useEffect(() => {
    if (prefersReduced) {
      mv.jump(safeTarget);
      setDisplay(safeTarget);
      return;
    }
    mv.set(safeTarget);
  }, [mv, prefersReduced, safeTarget]);

  useEffect(() => {
    const unsub = spring.on('change', (latest) => {
      if (decimals > 0) {
        const factor = Math.pow(10, decimals);
        setDisplay(Math.round(latest * factor) / factor);
      } else {
        setDisplay(Math.round(latest));
      }
    });
    return () => unsub();
  }, [spring, decimals]);

  const formatted =
    decimals > 0
      ? display.toFixed(decimals)
      : formatLocale
        ? display.toLocaleString()
        : String(display);

  return (
    <span className={`tabular-nums ${className}`}>
      {prefix}
      {formatted}
      {suffix}
    </span>
  );
};

/**
 * D3motion local rolling label: clips strictly to the label baseline so the
 * previous string rises out as the new one enters below without shifting the
 * surrounding button, icon, or card geometry.
 */
interface RollingLabelProps {
  text: string;
  className?: string;
}

export const RollingLabel: React.FC<RollingLabelProps> = ({
  text,
  className = '',
}) => {
  const prefersReduced = useReducedMotion();

  if (prefersReduced) {
    return <span className={`inline-block ${className}`}>{text}</span>;
  }

  return (
    <span className={`relative inline-grid overflow-hidden align-middle ${className}`}>
      <AnimatePresence mode="popLayout" initial={false}>
        <motion.span
          key={text}
          initial={{ y: '85%', opacity: 0 }}
          animate={{ y: '0%', opacity: 1 }}
          exit={{ y: '-85%', opacity: 0 }}
          transition={D3_ROLL_TRANSITION}
          className="col-start-1 row-start-1 block"
        >
          {text}
        </motion.span>
      </AnimatePresence>
    </span>
  );
};

/**
 * GPU-composited spring progress bar using scaleX (no layout reflow).
 */
interface SpringProgressBarProps {
  percent: number;
  barClassName?: string;
  trackClassName?: string;
  heightClassName?: string;
}

export const SpringProgressBar: React.FC<SpringProgressBarProps> = ({
  percent,
  barClassName = 'bg-blue-600',
  trackClassName = 'bg-slate-100 dark:bg-slate-800',
  heightClassName = 'h-2.5',
}) => {
  const clamped = Math.max(0, Math.min(100, Number.isFinite(percent) ? percent : 0));
  return (
    <div className={`${heightClassName} w-full overflow-hidden rounded-full ${trackClassName}`}>
      <motion.div
        initial={{ scaleX: 0 }}
        animate={{ scaleX: clamped / 100 }}
        transition={{ type: 'spring', stiffness: 190, damping: 26, mass: 0.7 }}
        className={`h-full w-full origin-left rounded-full ${barClassName}`}
      />
    </div>
  );
};

/**
 * Smooth spring-animated collapsible container for drawers, forms, rest controls, and tips.
 */
interface CollapsibleSectionProps {
  open: boolean;
  children: React.ReactNode;
  className?: string;
}

export const CollapsibleSection: React.FC<CollapsibleSectionProps> = ({
  open,
  children,
  className = '',
}) => {
  return (
    <AnimatePresence initial={false}>
      {open && (
        <motion.div
          key="collapsible-body"
          initial={{ opacity: 0, height: 0, y: -4 }}
          animate={{ opacity: 1, height: 'auto', y: 0 }}
          exit={{ opacity: 0, height: 0, y: -4 }}
          transition={{
            height: { duration: 0.28, ease: D3_SETTLE_EASE },
            opacity: { duration: 0.18, ease: D3_SETTLE_EASE },
            y: { duration: 0.24, ease: D3_SETTLE_EASE },
          }}
          className={`overflow-hidden ${className}`}
        >
          {children}
        </motion.div>
      )}
    </AnimatePresence>
  );
};

/**
 * Native iOS-feel draggable bottom sheet with grab handle & velocity swipe-to-dismiss.
 */
interface SwipeableSheetProps {
  open: boolean;
  onClose: () => void;
  ariaLabel: string;
  maxWidthClass?: string;
  panelClassName?: string;
  testId?: string;
  children: React.ReactNode;
}

export const SwipeableSheet: React.FC<SwipeableSheetProps> = ({
  open,
  onClose,
  ariaLabel,
  maxWidthClass = 'max-w-md',
  panelClassName = '',
  testId,
  children,
}) => {
  const handleDragEnd = (_: MouseEvent | TouchEvent | PointerEvent, info: PanInfo) => {
    if (info.offset.y > 110 || info.velocity.y > 480) {
      onClose();
    }
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          key="swipeable-sheet-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={SHEET_BACKDROP_TRANSITION}
          role="dialog"
          aria-modal="true"
          aria-label={ariaLabel}
          onClick={(e) => {
            if (e.target === e.currentTarget) onClose();
          }}
          className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/55 p-0 backdrop-blur-md sm:items-center sm:p-4"
        >
          <motion.div
            key="swipeable-sheet-panel"
            data-testid={testId}
            initial={{ opacity: 0, y: 64, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 56, scale: 0.96 }}
            transition={SHEET_SPRING_TRANSITION}
            drag="y"
            dragConstraints={{ top: 0, bottom: 0 }}
            dragElastic={{ top: 0.05, bottom: 0.45 }}
            onDragEnd={handleDragEnd}
            className={`relative w-full ${maxWidthClass} ${panelClassName}`}
          >
            {/* Interactive drag handle bar */}
            <div
              aria-hidden="true"
              className="mx-auto mt-2.5 mb-1 h-1.5 w-11 shrink-0 cursor-grab rounded-full bg-slate-300/90 active:cursor-grabbing dark:bg-slate-700 sm:hidden"
            />
            {children}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};

/**
 * Tactile spring hover/press card wrapper.
 */
interface TactileMotionProps {
  children: React.ReactNode;
  className?: string;
  onClick?: () => void;
  lift?: number;
}

export const TactileMotion: React.FC<TactileMotionProps> = ({
  children,
  className = '',
  onClick,
  lift = -3,
}) => {
  return (
    <motion.div
      whileHover={{ y: lift }}
      whileTap={{ scale: 0.975 }}
      transition={TACTILE_SPRING}
      onClick={onClick}
      className={className}
    >
      {children}
    </motion.div>
  );
};
