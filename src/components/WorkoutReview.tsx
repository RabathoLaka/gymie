import React, { useEffect, useRef, useState } from 'react';
import { countDraftProgress, getElapsedSessionSeconds, type ActiveWorkoutDraft } from '../utils/workoutSession';

interface Props {
  draft: ActiveWorkoutDraft;
  mode: 'finish' | 'discard';
  close: () => void;
  save: (minutes: number) => void;
  discard: () => void;
}

export function WorkoutReview({ draft, mode, close, save, discard }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [elapsed] = useState(() => Math.max(1, Math.round(getElapsedSessionSeconds(draft) / 60)));
  const [minutes, setMinutes] = useState(() => elapsed > 180 ? '' : String(elapsed));
  const { completedSets, totalSets, totalVolumeKg } = countDraftProgress(draft);
  const finish = mode === 'finish';

  useEffect(() => {
    const sheet = dialog.current!;
    sheet.showModal();
    return () => sheet.close();
  }, []);

  return (
    <dialog ref={dialog} aria-labelledby="review-title" onCancel={close}
      className="fixed inset-0 m-auto max-h-[90dvh] w-[min(25rem,92vw)] overflow-auto rounded-3xl bg-white p-5 text-sm text-slate-900 shadow-2xl backdrop:bg-slate-950/70 dark:bg-slate-900 dark:text-white">
      <h2 id="review-title" className="font-display text-xl font-bold">{finish ? 'Review workout' : 'Discard this workout?'}</h2>
      <p className="mt-2 font-medium">{draft.title}</p>
      <p className="mt-1 text-xs">{completedSets} of {totalSets} sets complete · {totalVolumeKg.toLocaleString()} kg lifted</p>
      {finish ? (
        <form className="mt-4 space-y-3" onSubmit={(event) => { event.preventDefault(); save(Number(minutes)); }}>
          {elapsed > 180 && <p className="rounded-xl bg-amber-100 p-3 text-amber-950">The timer ran for {elapsed} minutes. Check how long you actually trained.</p>}
          <label className="block">
            Training time in minutes
            <input type="number" value={minutes} onChange={e => setMinutes(e.target.value)}
              required inputMode="numeric" min={1} max={480} step={1} onFocus={e => e.currentTarget.select()}
              className="mt-2 min-h-12 w-full rounded-xl border border-slate-300 px-3 text-base font-bold dark:border-slate-600" />
          </label>
          {completedSets < totalSets && <p className="text-xs">{completedSets ? 'Only completed sets will be saved.' : 'No sets logged. Save the time only for cardio or mobility.'}</p>}
          <button type="submit" className="min-h-12 w-full rounded-xl bg-blue-600 font-semibold text-white">
            {completedSets ? 'Save workout' : 'Save time-only session'}
          </button>
        </form>
      ) : (
        <>
          <p className="my-4">This clears this draft and its sets. Saved workouts stay in your history.</p>
          <button type="button" className="min-h-12 w-full rounded-xl bg-rose-700 font-semibold text-white" onClick={discard}>Discard workout</button>
        </>
      )}
      <button type="button" onClick={close} className="mt-2 min-h-12 w-full rounded-xl border border-slate-300 font-semibold dark:border-slate-600">Keep training</button>
    </dialog>
  );
}
