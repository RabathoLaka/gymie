import { useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Check, Timer } from 'lucide-react';
import { formatTimer } from '../utils/fitnessMath';
import {
  EFFORT_LABELS,
  exerciseUnit,
  findActiveSetIndex,
  formatPerformance,
  measureSet,
  type ActiveSetRow,
  type ExercisePerformanceRecord,
} from '../utils/workoutSession';
import {
  CARD_BOUNDS_SPRING,
  D3_PRESS_TRANSITION,
  D3_SETTLE_EASE,
} from '../utils/screenTransitions';
import { RollingLabel } from './MotionPrimitives';
import type { ExerciseItem } from '../types/gymie';

const EFFORT_GUIDANCE: Record<ActiveSetRow['effort'], string> = {
  Easy: '3+ reps left in reserve — Gymie uses this to suggest heavier weight next session.',
  Solid: '1–2 reps in reserve — target zone for steady strength and muscle progress.',
  Hard: 'Near limit (0–1 reps left) — hold this weight and keep form sharp.',
  Max: 'All-out effort logged — take full rest before your next set.',
};

interface Props {
  exercise: ExerciseItem;
  rows: ActiveSetRow[];
  previous: ExercisePerformanceRecord | null;
  paused: boolean;
  elapsedSec: number;
  update: (index: number, patch: Partial<ActiveSetRow>) => void;
  complete: (index: number, done: boolean) => void;
  restSeconds: number;
  cycleRest: () => void;
  editValue?: (field: 'reps' | 'weightKg') => void;
}

// Allow empty and decimal text while editing on iOS. A partial value must
// never become NaN, infinity or an implicit 1 in the persisted draft.
function NumericField({ value, label, load, change, disabled }: {
  value: number; label: string; load?: boolean; change: (next: number) => void; disabled: boolean;
}) {
  const [text, setText] = useState<string | null>(null);
  return (
    <input type="text" inputMode={load ? 'decimal' : 'numeric'} aria-label={label}
      value={text ?? value} disabled={disabled} onFocus={e => e.currentTarget.select()}
      onBlur={() => setText(null)}
      onChange={e => {
        const raw = e.target.value.replace(',', '.');
        if (!(load ? /^\d{0,4}(?:\.\d{0,2})?$/ : /^\d{0,5}$/).test(raw)) return;
        setText(raw);
        if (raw && Number(raw) >= (load ? 0 : 1)) change(Number(raw));
      }}
      className="min-h-11 min-w-0 w-full rounded-xl border border-slate-200 bg-white px-0.5 text-center font-mono-num text-base font-semibold text-slate-900 focus:border-blue-600 disabled:border-transparent disabled:bg-transparent disabled:text-current dark:border-slate-700 dark:bg-slate-950 dark:text-white"
    />
  );
}

export function SetEditor({ exercise, rows, previous, paused, elapsedSec, update, complete, restSeconds, cycleRest, editValue }: Props) {
  const unit = exerciseUnit(exercise);
  const timed = unit === 'durationSec';
  const unitLabel = timed ? 'seconds' : unit === 'distanceM' ? 'metres' : 'reps';
  const step = unit === 'reps' ? 1 : 5;
  const idx = findActiveSetIndex(rows);
  const active = rows[idx];
  const remaining = active?.workEndsAtSec === undefined ? null : Math.max(0, active.workEndsAtSec - elapsedSec);
  const layout = timed
    ? 'grid-cols-[32px_minmax(0,1fr)_44px] sm:grid-cols-[44px_minmax(0,1fr)_112px_48px]'
    : 'grid-cols-[28px_minmax(0,1fr)_minmax(0,1.2fr)_44px] sm:grid-cols-[44px_minmax(0,1fr)_84px_96px_48px]';
  const adjust = 'flex size-11 shrink-0 items-center justify-center rounded-xl text-xl font-medium text-blue-700 hover:bg-blue-100 dark:text-blue-200 dark:hover:bg-blue-900';
  const changeCount = (index: number, value: number) => update(index, { [unit]: Math.min(99999, Math.max(1, value)), workEndsAtSec: undefined });
  const changeLoad = (index: number, value: number) => update(index, { weightKg: Math.min(9999.99, Math.max(0, Number(value.toFixed(2)))) });

  return (
    <>
      {active && !active.done && (
        <div data-testid="active-set-card" className="mt-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 dark:text-slate-300">
            <strong className="text-sm text-slate-900 dark:text-white">
              <RollingLabel text={`Set ${idx + 1} of ${rows.length}`} />
            </strong>
            <span className="font-medium text-violet-700 dark:text-violet-300">
              <RollingLabel text={EFFORT_LABELS[active.effort]} />
            </span>
          </div>
          <div className="grid gap-2 sm:grid-cols-2">
            {([unit, ...(timed ? [] : ['weightKg' as const])]).map(field => {
              const load = field === 'weightKg';
              const label = load ? 'kg' : unitLabel;
              const value = active[field] ?? 1;
              const change = (next: number) => load ? changeLoad(idx, next) : changeCount(idx, next);
              const delta = load ? 2.5 : step;
              const accessibleLabel = 'Set ' + (idx + 1) + ' ' + (load ? 'weight in kg' : unitLabel);
              const nudge = (sign: number) => (
                <motion.button
                  type="button"
                  whileTap={{ scale: 0.9 }}
                  transition={D3_PRESS_TRANSITION}
                  className={adjust}
                  aria-label={(sign < 0 ? 'Decrease' : 'Increase') + ' active set ' + (load ? 'load by 2.5 kg' : label + ' by ' + delta)}
                  onClick={() => change(value + sign * delta)}
                >
                  {sign < 0 ? '−' : '+'}
                </motion.button>
              );
              return (
                <div key={field} className={'flex items-center justify-between gap-1 rounded-2xl bg-blue-50 px-2 py-2 dark:bg-blue-950/40' + (timed ? ' sm:col-span-2' : '')}>
                  {nudge(-1)}
                  {editValue && (field === 'reps' || field === 'weightKg') ? (
                    <button type="button" aria-label={accessibleLabel + ', ' + value + '. Edit on keypad'}
                      onClick={() => editValue(field)}
                      className="min-h-12 min-w-0 flex-1 rounded-xl font-mono-num text-2xl font-bold text-slate-950 [overflow-wrap:anywhere] dark:text-white">
                      {value} <span className="text-sm font-medium text-slate-600 dark:text-slate-300">{label}</span>
                    </button>
                  ) : (
                    <label className="flex min-w-0 flex-1 items-center justify-center gap-2 text-xs font-semibold">
                      <span className="min-w-0 max-w-28">
                        <NumericField key={idx} value={value} label={accessibleLabel} load={load} change={change} disabled={false} />
                      </span>
                      {label}
                    </label>
                  )}
                  {nudge(1)}
                </div>
              );
            })}
          </div>
          {timed && (
            <motion.button
              type="button"
              whileTap={{ scale: 0.98 }}
              transition={D3_PRESS_TRANSITION}
              disabled={paused}
              onClick={() => update(idx, { workEndsAtSec: remaining ? undefined : elapsedSec + (active.durationSec ?? 1) })}
              className="mt-2 flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-blue-600 text-sm font-semibold text-white disabled:opacity-60"
            >
              <Timer className="size-4" />
              {remaining === null ? 'Start ' + formatTimer(active.durationSec ?? 0) : remaining === 0 ? 'Time up · Restart' : formatTimer(remaining) + ' · Stop'}
            </motion.button>
          )}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2 px-0.5 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
              <span>Effort rating (guides next weight)</span>
              <span className="font-mono-num text-violet-700 dark:text-violet-300">{EFFORT_LABELS[active.effort]}</span>
            </div>
            <div role="group" aria-label="Set effort" className="grid grid-cols-4 gap-1 rounded-2xl bg-slate-100 p-1 dark:bg-slate-800">
              {(['Easy', 'Solid', 'Hard', 'Max'] as const).map(level => {
                const selected = active.effort === level;
                return (
                  <motion.button
                    key={level}
                    type="button"
                    aria-pressed={selected}
                    whileTap={{ scale: 0.96 }}
                    transition={D3_PRESS_TRANSITION}
                    onClick={() => update(idx, { effort: level })}
                    className={`relative min-h-11 rounded-xl text-xs font-semibold transition-colors ${
                      selected
                        ? 'text-white'
                        : 'text-slate-700 hover:bg-white/70 dark:text-slate-200 dark:hover:bg-slate-700/70'
                    }`}
                  >
                    {selected && (
                      <motion.span
                        layoutId={`set-effort-pill-${exercise.id}`}
                        transition={CARD_BOUNDS_SPRING}
                        aria-hidden="true"
                        className="absolute inset-0 rounded-xl bg-violet-700 shadow-xs"
                      />
                    )}
                    <span className="relative z-10">{level}</span>
                  </motion.button>
                );
              })}
            </div>
            <AnimatePresence mode="wait" initial={false}>
              <motion.p
                key={active.effort}
                initial={{ opacity: 0, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                transition={{ duration: 0.18, ease: D3_SETTLE_EASE }}
                className="rounded-xl bg-violet-50/80 px-3 py-2 text-[11px] leading-snug font-medium text-violet-900 dark:bg-violet-950/35 dark:text-violet-200"
              >
                {EFFORT_GUIDANCE[active.effort]}
              </motion.p>
            </AnimatePresence>
          </div>
          {paused && <p role="status" className="mt-2 text-xs font-medium">Resume the timer to log a set.</p>}
        </div>
      )}

      {unit !== 'reps' && <div className="mt-4 border-t border-slate-100 pt-3.5 dark:border-slate-800">
        <p className="pb-2.5 text-xs font-bold tracking-wide text-slate-500 uppercase dark:text-slate-400">All sets &amp; previous results</p>
        <div className={`grid ${layout} items-center gap-1.5 px-1 pb-2 text-center text-[11px] font-semibold uppercase tracking-wide text-slate-500 sm:gap-2 sm:px-2 dark:text-slate-400`}>
          <span>Set</span><span className="hidden sm:block">Last</span>
          <span>{unitLabel}</span>{!timed && <span>kg</span>}<span>Done</span>
        </div>
        <div className="space-y-1.5">
          {rows.map((row, i) => {
            const lastSet = previous?.completedSets?.[i] ?? previous;
            return (
              <div key={i} className={`grid ${layout} items-center gap-1.5 rounded-2xl border px-1 py-1.5 sm:gap-2 sm:px-2 ${
                  row.done ? 'border-emerald-200 bg-emerald-50/70 dark:border-emerald-900/60 dark:bg-emerald-950/25'
                  : i === idx ? 'border-blue-500 bg-blue-50/35 dark:bg-blue-950/20' : 'border-slate-200 dark:border-slate-800'
                }`}>
                  <span className="text-center font-mono-num text-sm font-bold">{i + 1}</span>
                  <span className="hidden text-center text-xs text-slate-500 sm:block dark:text-slate-400">
                    {lastSet ? formatPerformance(measureSet(exercise, lastSet)) : '—'}
                  </span>
                  <NumericField value={row[unit] ?? 1} label={`Set ${i + 1} ${unitLabel}`} change={value => changeCount(i, value)} disabled={row.done} />
                  {!timed && <NumericField load value={row.weightKg} label={`Set ${i + 1} weight in kg`} change={value => changeLoad(i, value)} disabled={row.done} />}
                  <button type="button" onClick={() => complete(i, !row.done)} aria-pressed={row.done}
                    disabled={paused && !row.done}
                    aria-label={`${row.done ? 'Reopen' : 'Complete'} set ${i + 1} of ${exercise.name}`}
                    className={`mx-auto flex h-11 w-11 items-center justify-center rounded-full border-2 transition-colors disabled:opacity-40 ${
                      row.done ? 'border-emerald-600 bg-emerald-600 text-white' : i === idx ? 'border-blue-600 bg-blue-600 text-white' : 'border-slate-300 text-slate-500 dark:border-slate-700 dark:text-slate-300'
                    }`}>
                    <Check className="h-5 w-5" />
                  </button>
                </div>
            );
          })}
        </div>
      </div>}
    </>
  );
}
