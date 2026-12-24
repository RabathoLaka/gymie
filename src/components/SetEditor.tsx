import React, { useState } from 'react';
import { Check, Hourglass, Timer } from 'lucide-react';
import { formatTimer } from '../utils/fitnessMath';
import { EFFORT_LABELS, exerciseUnit, findActiveSetIndex, formatPerformance, measureSet, type ActiveSetRow, type ExercisePerformanceRecord } from '../utils/workoutSession';
import type { ExerciseItem } from '../types/gymie';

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

export function SetEditor({ exercise, rows, previous, paused, elapsedSec, update, complete, restSeconds, cycleRest }: Props) {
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
  const adjust = 'min-h-11 rounded-xl border border-slate-200 bg-white px-1 text-xs font-semibold dark:border-slate-700 dark:bg-slate-900';
  const changeCount = (index: number, value: number) => update(index, { [unit]: Math.min(99999, Math.max(1, value)), workEndsAtSec: undefined });
  const changeLoad = (index: number, value: number) => update(index, { weightKg: Math.min(9999.99, Math.max(0, Number(value.toFixed(2)))) });

  return (
    <>
      {active && !active.done && (
        <div data-testid="active-set-card" className="mt-3 rounded-2xl border border-blue-200 bg-blue-50/45 p-2 sm:p-3.5 dark:border-blue-900/70 dark:bg-blue-950/20">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-1 text-xs text-blue-900 dark:text-blue-200">
            <strong>Set {idx + 1} · {formatPerformance(active)}</strong>
            <span>{EFFORT_LABELS[active.effort]}</span>
          </div>
          <div className={`grid gap-1 ${timed ? 'grid-cols-2' : 'grid-cols-2 min-[390px]:grid-cols-4'}`}>
            {([-1, 1] as const).map(sign => <button key={sign} type="button" className={adjust}
              aria-label={`${sign < 0 ? 'Decrease' : 'Increase'} active set ${unitLabel} by ${step}`}
              onClick={() => changeCount(idx, (active[unit] ?? 1) + sign * step)}>
              {sign < 0 ? '−' : '+'}{step} {timed ? 's' : unit === 'distanceM' ? 'm' : 'rep'}
            </button>)}
            {!timed && ([-1, 1] as const).map(sign => <button key={sign} type="button" className={adjust}
              aria-label={`${sign < 0 ? 'Decrease' : 'Increase'} active set load by 2.5 kg`}
              onClick={() => changeLoad(idx, active.weightKg + sign * 2.5)}>
              {sign < 0 ? '−' : '+'}2.5 kg
            </button>)}
          </div>
          {timed && (
            <button type="button" disabled={paused}
              onClick={() => update(idx, { workEndsAtSec: remaining ? undefined : elapsedSec + (active.durationSec ?? 1) })}
              className="mt-2 flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-blue-600 text-sm font-semibold text-white disabled:opacity-60">
              <Timer className="size-4" />
              {remaining === null ? 'Start ' + formatTimer(active.durationSec ?? 0) : remaining === 0 ? 'Time up · Restart' : formatTimer(remaining) + ' · Stop'}
            </button>
          )}
          <div className="mt-2 grid grid-cols-4 gap-1">
            {(['Easy', 'Solid', 'Hard', 'Max'] as const).map(level => (
              <button key={level} type="button" aria-pressed={active.effort === level}
                onClick={() => update(idx, { effort: level })}
                className={`min-h-11 rounded-xl text-xs font-semibold ${active.effort === level ? 'bg-violet-700 text-white' : 'border border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-900'}`}>
                {level}
              </button>
            ))}
          </div>
          {paused && <p role="status" className="mt-2 text-xs font-medium">Resume the timer to log a set.</p>}
        </div>
      )}

      <div className="mt-4">
        <div className={`grid ${layout} items-center gap-1.5 px-1 pb-2 text-center text-[11px] font-semibold uppercase tracking-wide text-slate-500 sm:gap-2 sm:px-2 dark:text-slate-400`}>
          <span>Set</span><span className="hidden sm:block">Last</span>
          <span>{unitLabel}</span>{!timed && <span>kg</span>}<span>Done</span>
        </div>
        {rows.map((row, i) => {
          const lastSet = previous?.completedSets?.[i] ?? previous;
          return (
            <React.Fragment key={i}>
              <div className={`grid ${layout} items-center gap-1.5 rounded-2xl border px-1 py-1.5 sm:gap-2 sm:px-2 ${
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
              {i < rows.length - 1 && (
                <div className="flex justify-center">
                  <button type="button" onClick={cycleRest} className="inline-flex min-h-11 items-center gap-1.5 px-3 text-xs font-semibold text-violet-700 dark:text-violet-300">
                    <Hourglass className="h-3.5 w-3.5" />
                    <span>{restSeconds}s rest</span>
                  </button>
                </div>
              )}
            </React.Fragment>
          );
        })}
      </div>
    </>
  );
}
