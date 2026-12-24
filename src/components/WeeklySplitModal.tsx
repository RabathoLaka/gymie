import React, { useEffect, useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, Check, Plus, RotateCcw, Search, Trash2, X } from 'lucide-react';
import type { ExerciseItem, WorkoutPlanDay } from '../types/gymie';
import { getExactExerciseClipId } from '../utils/exerciseMedia';

interface WeeklySplitModalProps {
  open: boolean;
  profileName: string;
  day: WorkoutPlanDay | null;
  exercises: ExerciseItem[];
  onClose: () => void;
  onSaveDay: (
    dayIndex: number,
    patch: {
      title: string;
      focus: string;
      durationMin: number;
      exerciseIds: string[];
    },
  ) => void;
  onResetWeek: () => void;
}

export const WeeklySplitModal: React.FC<WeeklySplitModalProps> = ({
  open,
  profileName,
  day,
  exercises,
  onClose,
  onSaveDay,
  onResetWeek,
}) => {
  const [title, setTitle] = useState('');
  const [focus, setFocus] = useState('');
  const [durationMin, setDurationMin] = useState('45');
  const [exerciseIds, setExerciseIds] = useState<string[]>([]);
  const [query, setQuery] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open || !day) return;
    setTitle(day.title);
    setFocus(day.focus);
    setDurationMin(String(day.durationMin));
    setExerciseIds([...day.exerciseIds]);
    setQuery('');
    setError(null);
  }, [open, day]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const exerciseMap = useMemo(() => {
    const map = new Map<string, ExerciseItem>();
    for (const ex of exercises) map.set(ex.id, ex);
    return map;
  }, [exercises]);

  const pickerResults = useMemo(() => {
    const q = query.trim().toLowerCase();
    return exercises
      .filter((ex) => !exerciseIds.includes(ex.id))
      .filter((ex) => {
        if (!q) return true;
        return (
          ex.name.toLowerCase().includes(q) ||
          ex.muscleGroup.toLowerCase().includes(q) ||
          ex.equipment.toLowerCase().includes(q) ||
          ex.category.toLowerCase().includes(q)
        );
      })
      .slice(0, 18);
  }, [exercises, exerciseIds, query]);

  if (!open || !day) return null;

  const moveItem = (index: number, delta: -1 | 1) => {
    const nextIdx = index + delta;
    if (nextIdx < 0 || nextIdx >= exerciseIds.length) return;
    setExerciseIds((prev) => {
      const next = [...prev];
      const [moved] = next.splice(index, 1);
      next.splice(nextIdx, 0, moved);
      return next;
    });
  };

  const removeItem = (index: number) => {
    if (exerciseIds.length <= 1) {
      setError('Keep at least one movement in this day’s plan.');
      return;
    }
    setError(null);
    setExerciseIds((prev) => prev.filter((_, idx) => idx !== index));
  };

  const addItem = (id: string) => {
    setError(null);
    setExerciseIds((prev) => (prev.includes(id) ? prev : [...prev, id]));
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (exerciseIds.length === 0) {
      setError('Add at least one movement before saving.');
      return;
    }
    onSaveDay(day.dayIndex, {
      title: title.trim() || day.title,
      focus: focus.trim() || day.focus,
      durationMin: Math.max(10, Math.min(180, Math.round(Number(durationMin) || day.durationMin))),
      exerciseIds,
    });
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/75 p-0 backdrop-blur-sm sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="weekly-split-editor-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-2xl max-h-[90dvh] overflow-y-auto overscroll-contain rounded-t-3xl border border-slate-200 bg-white p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom,0px))] shadow-2xl sm:rounded-3xl sm:p-6 dark:border-slate-800 dark:bg-[#111827]">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-xs font-semibold text-blue-600 dark:text-blue-400">
              {profileName} · {day.dayName} Split
            </p>
            <h2
              id="weekly-split-editor-title"
              className="mt-1 font-display text-xl font-bold text-slate-900 dark:text-white"
            >
              Edit Day’s Training Plan
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close split editor"
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSave} className="mt-4 space-y-5">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-12">
            <div className="sm:col-span-5">
              <label htmlFor="split-day-title" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Session Title
              </label>
              <input
                id="split-day-title"
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="mt-1 w-full min-h-[44px] rounded-xl border border-slate-200 bg-slate-50 px-3 text-base sm:text-sm text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-white"
              />
            </div>
            <div className="sm:col-span-5">
              <label htmlFor="split-day-focus" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Focus Note
              </label>
              <input
                id="split-day-focus"
                type="text"
                value={focus}
                onChange={(e) => setFocus(e.target.value)}
                className="mt-1 w-full min-h-[44px] rounded-xl border border-slate-200 bg-slate-50 px-3 text-base sm:text-sm text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-white"
              />
            </div>
            <div className="sm:col-span-2">
              <label htmlFor="split-day-min" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Minutes
              </label>
              <input
                id="split-day-min"
                type="number"
                inputMode="numeric"
                min={10}
                max={180}
                value={durationMin}
                onChange={(e) => setDurationMin(e.target.value)}
                className="mt-1 w-full min-h-[44px] rounded-xl border border-slate-200 bg-slate-50 px-3 font-mono-num text-base sm:text-sm text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-white"
              />
            </div>
          </div>

          {/* Current Exercises in This Day */}
          <div>
            <p className="text-xs font-semibold text-slate-600 dark:text-slate-300">
              Scheduled Movements ({exerciseIds.length})
            </p>
            <div className="mt-2 space-y-2">
              {exerciseIds.map((id, idx) => {
                const ex = exerciseMap.get(id);
                if (!ex) return null;
                const hasClip = getExactExerciseClipId(ex.id) !== null;
                return (
                  <div
                    key={`${id}-${idx}`}
                    className="flex items-center justify-between gap-2 rounded-2xl border border-slate-200 bg-slate-50/70 px-3 py-2 dark:border-slate-800 dark:bg-slate-900/60"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-slate-900 dark:text-white">
                        {idx + 1}. {ex.name}
                      </p>
                      <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                        {ex.muscleGroup} · {ex.equipment} · {hasClip ? '1:1 Video' : 'Form Guide'}
                      </p>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() => moveItem(idx, -1)}
                        aria-label={`Move ${ex.name} up`}
                        className="flex h-11 w-11 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 disabled:opacity-35 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300"
                      >
                        <ArrowUp className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === exerciseIds.length - 1}
                        onClick={() => moveItem(idx, 1)}
                        aria-label={`Move ${ex.name} down`}
                        className="flex h-11 w-11 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 disabled:opacity-35 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300"
                      >
                        <ArrowDown className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => removeItem(idx)}
                        aria-label={`Remove ${ex.name} from ${day.dayName}`}
                        className="flex h-11 w-11 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-500 hover:border-rose-300 hover:text-rose-600 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-400 dark:hover:text-rose-400"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {error && (
            <p role="alert" className="text-xs font-medium text-rose-600 dark:text-rose-400">
              {error}
            </p>
          )}

          {/* Add Movement Picker */}
          <div className="border-t border-slate-200 pt-4 dark:border-slate-800">
            <label htmlFor="split-search-ex" className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
              Add Movement from Library
            </label>
            <div className="relative mt-1.5">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                id="split-search-ex"
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search muscle, equipment, or movement..."
                className="w-full min-h-[44px] rounded-xl border border-slate-200 bg-slate-50 pl-10 pr-3.5 text-base sm:text-sm text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-white"
              />
            </div>

            <div className="mt-2.5 grid max-h-56 grid-cols-1 gap-1.5 overflow-y-auto pr-1 sm:grid-cols-2">
              {pickerResults.map((ex) => {
                const hasClip = getExactExerciseClipId(ex.id) !== null;
                return (
                  <button
                    key={ex.id}
                    type="button"
                    onClick={() => addItem(ex.id)}
                    className="flex min-h-[48px] items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-left hover:border-blue-500 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-blue-500"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-xs font-semibold text-slate-900 dark:text-white">{ex.name}</p>
                      <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                        {ex.muscleGroup} · {hasClip ? '1:1 Video' : 'Form Guide'}
                      </p>
                    </div>
                    <Plus className="h-4 w-4 shrink-0 text-blue-600 dark:text-blue-400" />
                  </button>
                );
              })}
              {pickerResults.length === 0 && (
                <p className="col-span-full py-3 text-center text-xs text-slate-500 dark:text-slate-400">
                  No matching exercises left to add.
                </p>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-4 dark:border-slate-800">
            <button
              type="button"
              onClick={() => {
                onResetWeek();
                onClose();
              }}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl px-3 text-xs font-semibold text-slate-500 hover:bg-slate-100 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Reset Week to Defaults</span>
            </button>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="min-h-[46px] rounded-xl border border-slate-200 px-4 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="inline-flex min-h-[46px] items-center gap-1.5 rounded-xl bg-blue-600 px-5 text-xs font-semibold text-white hover:bg-blue-700"
              >
                <Check className="h-4 w-4" />
                <span>Save {day.shortDay} Plan</span>
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
