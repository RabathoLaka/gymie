import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Check, Delete, X } from 'lucide-react';
import {
  applyPlateKeypadAction,
  formatKeypadNumber,
  RIR_QUICK_PILLS,
  triggerGymHaptic,
  type PlateKeypadAction,
  type PlateKeypadMode,
} from '../utils/mobileFloorControls';
import type { EffortLevel } from '../utils/workoutSession';
import { SHEET_BACKDROP_TRANSITION, SHEET_SPRING_TRANSITION } from '../utils/screenTransitions';

interface PlateKeypadSheetProps {
  open: boolean;
  mode: PlateKeypadMode;
  label: string;
  initialValue: number;
  previousHint?: string;
  effort?: EffortLevel;
  onEffortChange?: (effort: EffortLevel) => void;
  onApply: (value: number) => void;
  onClose: () => void;
}

export const PlateKeypadSheet: React.FC<PlateKeypadSheetProps> = ({
  open,
  mode,
  label,
  initialValue,
  previousHint,
  effort,
  onEffortChange,
  onApply,
  onClose,
}) => {
  const [raw, setRaw] = useState(() => formatKeypadNumber(initialValue, mode));
  const [numeric, setNumeric] = useState(() => initialValue);

  useEffect(() => {
    if (!open) return;
    setRaw(formatKeypadNumber(initialValue, mode));
    setNumeric(initialValue);
  }, [open, initialValue, mode]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      if (e.key === 'Enter') {
        onApply(numeric);
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, numeric, onApply, onClose]);

  const dispatch = (action: PlateKeypadAction) => {
    triggerGymHaptic('tap');
    const next = applyPlateKeypadAction(raw, mode, action);
    setRaw(next.raw);
    setNumeric(next.numeric);
    onApply(next.numeric);
  };

  const quickPresets =
    mode === 'weightKg'
      ? [
          { label: '-2.5', delta: -2.5 },
          { label: '+1.25', delta: 1.25 },
          { label: '+2.5', delta: 2.5 },
          { label: '+5', delta: 5 },
        ]
      : [
          { label: '-2', delta: -2 },
          { label: '-1', delta: -1 },
          { label: '+1', delta: 1 },
          { label: '+2', delta: 2 },
        ];

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          key="plate-keypad-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={SHEET_BACKDROP_TRANSITION}
          className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/55 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
          aria-label={`${label} plate keypad`}
          onClick={(e) => {
            if (e.target === e.currentTarget) onClose();
          }}
        >
          <motion.div
            key="plate-keypad-panel"
            initial={{ opacity: 0, y: 56 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 48 }}
            transition={SHEET_SPRING_TRANSITION}
            className="w-full max-w-md rounded-t-3xl border-t border-slate-200 bg-white px-4 pt-3 pb-[calc(1rem+env(safe-area-inset-bottom,0px))] shadow-2xl dark:border-slate-800 dark:bg-[#0B1020]"
          >
            {/* Grab bar */}
            <div className="mx-auto mb-2.5 h-1.5 w-10 rounded-full bg-slate-300 dark:bg-slate-700" />

            {/* Live display header */}
            <div className="flex items-center justify-between gap-2 pb-2.5">
              <div className="min-w-0">
                <p className="truncate text-xs font-semibold text-slate-500 dark:text-slate-400">
                  {label}
                  {previousHint ? ` · Last: ${previousHint}` : ''}
                </p>
                <p className="mt-0.5 font-mono-num text-2xl font-bold text-slate-900 dark:text-white">
                  {raw}{' '}
                  <span className="text-sm font-medium text-slate-500">
                    {mode === 'weightKg' ? 'kg' : 'reps'}
                  </span>
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close keypad"
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Plate / Rep quick nudges */}
            <div className="grid grid-cols-4 gap-2 pb-2">
              {quickPresets.map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => dispatch({ type: 'nudge', delta: preset.delta })}
                  className="min-h-[44px] rounded-xl border border-blue-200 bg-blue-50 font-mono-num text-xs font-bold text-blue-700 active:scale-[0.97] transition-transform dark:border-blue-900/70 dark:bg-blue-950/40 dark:text-blue-300"
                >
                  {preset.label}
                  {mode === 'weightKg' ? ' kg' : ''}
                </button>
              ))}
            </div>

            {/* Effort / RIR 1–4 Quick Selector */}
            {effort && onEffortChange && (
              <div className="pb-2.5">
                <p className="mb-1 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                  Effort / Reps in Reserve (RIR)
                </p>
                <div className="grid grid-cols-4 gap-1.5">
                  {RIR_QUICK_PILLS.map((pill) => {
                    const selected = effort === pill.effort;
                    return (
                      <button
                        key={pill.effort}
                        type="button"
                        aria-pressed={selected}
                        onClick={() => {
                          triggerGymHaptic('tap');
                          onEffortChange(pill.effort);
                        }}
                        className={`flex min-h-[42px] flex-col items-center justify-center rounded-xl border px-1 text-center transition-colors ${
                          selected
                            ? 'border-violet-600 bg-violet-700 text-white shadow-sm'
                            : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-violet-400 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200'
                        }`}
                      >
                        <span className="font-mono-num text-[11px] font-bold leading-tight">
                          {pill.rirLabel}
                        </span>
                        <span className="text-[10px] opacity-85 leading-tight">
                          {pill.shortLabel}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Clean 3x4 Numeric Pad */}
            <div className="grid grid-cols-3 gap-2">
              {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((digit) => (
                <button
                  key={digit}
                  type="button"
                  onClick={() => dispatch({ type: 'digit', value: digit })}
                  className="min-h-[48px] rounded-xl border border-slate-200 bg-slate-50 font-mono-num text-lg font-bold text-slate-900 active:scale-[0.97] hover:border-blue-400 transition-transform dark:border-slate-800 dark:bg-slate-900 dark:text-white"
                >
                  {digit}
                </button>
              ))}

              {mode === 'weightKg' ? (
                <button
                  type="button"
                  onClick={() => dispatch({ type: 'decimal' })}
                  className="min-h-[48px] rounded-xl border border-slate-200 bg-slate-50 font-mono-num text-lg font-bold text-slate-900 active:scale-[0.97] dark:border-slate-800 dark:bg-slate-900 dark:text-white"
                >
                  .
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => dispatch({ type: 'clear' })}
                  className="min-h-[48px] rounded-xl border border-slate-200 bg-slate-50 text-xs font-bold text-slate-600 active:scale-[0.97] dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300"
                >
                  Clear
                </button>
              )}

              <button
                type="button"
                onClick={() => dispatch({ type: 'digit', value: '0' })}
                className="min-h-[48px] rounded-xl border border-slate-200 bg-slate-50 font-mono-num text-lg font-bold text-slate-900 active:scale-[0.97] dark:border-slate-800 dark:bg-slate-900 dark:text-white"
              >
                0
              </button>

              <button
                type="button"
                aria-label="Backspace"
                onClick={() => dispatch({ type: 'backspace' })}
                className="flex min-h-[48px] items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-slate-700 active:scale-[0.97] dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200"
              >
                <Delete className="h-5 w-5" />
              </button>
            </div>

            {/* Bottom action row: Clear + Done */}
            <div className="mt-2.5 grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => dispatch({ type: 'clear' })}
                className="min-h-[46px] rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-600 hover:text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
              >
                Clear
              </button>
              <button
                type="button"
                onClick={() => {
                  triggerGymHaptic('tap');
                  onApply(numeric);
                  onClose();
                }}
                className="col-span-2 inline-flex min-h-[46px] items-center justify-center gap-1.5 rounded-xl bg-blue-600 text-sm font-bold text-white shadow-sm hover:bg-blue-700 active:scale-[0.98] transition-transform"
              >
                <Check className="h-4 w-4" />
                <span>Done</span>
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
