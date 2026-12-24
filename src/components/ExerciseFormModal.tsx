import React, { useEffect, useState } from 'react';
import { CheckCircle2, Gauge, X, XCircle } from 'lucide-react';
import type { ExerciseItem } from '../types/gymie';
import { getExerciseFormGuide } from '../utils/exerciseCoaching';
import { Exercise3D } from './three/Exercise3D';
import { getExactExerciseClipId } from '../utils/exerciseMedia';
import { ExerciseMotionVisual } from './ExerciseMotionVisual';

interface ExerciseFormModalProps {
  open: boolean;
  exercise: ExerciseItem | null;
  availableClips?: ReadonlySet<string>;
  onClose: () => void;
}

export const ExerciseFormModal: React.FC<ExerciseFormModalProps> = ({
  open,
  exercise,
  availableClips,
  onClose,
}) => {
  const [showMistake, setShowMistake] = useState(false);
  const [selectedCueId, setSelectedCueId] = useState<string>('');
  const [viewing3D, setViewing3D] = useState(false);
  const [slowMo, setSlowMo] = useState(false);

  const guide = exercise ? getExerciseFormGuide(exercise) : null;

  useEffect(() => {
    if (!open || !guide) return;
    setShowMistake(false);
    setSlowMo(false);
    setSelectedCueId(guide.focusCues[0]?.id ?? '');
  }, [open, exercise?.id]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !viewing3D) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose, viewing3D]);

  if (!open || !exercise || !guide) return null;

  const activeCue =
    guide.focusCues.find((c) => c.id === selectedCueId) ?? guide.focusCues[0];

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/80 p-0 backdrop-blur-sm sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="exercise-form-inspector-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-lg max-h-[92dvh] overflow-y-auto overscroll-contain rounded-t-3xl border border-slate-200 bg-white pb-[calc(1.5rem+env(safe-area-inset-bottom,0px))] shadow-2xl sm:rounded-3xl dark:border-slate-800 dark:bg-[#0D1322]">
        {/* Top 1:1 Codex Video Showcase with clean floating close & tempo controls */}
        <div className="relative bg-[#0B1020] px-5 pt-5 pb-4">
          <div className="flex items-center justify-between gap-2 pb-3">
            <span className="text-xs font-medium text-blue-300">
              {exercise.category} · {exercise.equipment}
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                aria-pressed={slowMo}
                onClick={() => setSlowMo((v) => !v)}
                className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-full px-3 text-xs font-semibold transition-colors ${
                  slowMo
                    ? 'bg-blue-600 text-white'
                    : 'bg-white/10 text-slate-200 hover:bg-white/20'
                }`}
              >
                <Gauge className="h-3.5 w-3.5" />
                <span>{slowMo ? '0.7× Tempo' : '1.0×'}</span>
              </button>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close form guide"
                className="flex h-10 w-10 items-center justify-center rounded-full bg-white/10 text-white hover:bg-white/20"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
          </div>

          <ExerciseMotionVisual
            exercise={exercise}
            availableClips={availableClips}
            variant="hero"
            isPlaying={!viewing3D}
            playbackRate={slowMo ? 0.7 : 1}
          />
          <Exercise3D id={getExactExerciseClipId(exercise.id) ?? ''} onOpenChange={setViewing3D} />
        </div>

        {/* Tenax-inspired Clean Editorial Exercise Breakdown */}
        <div className="space-y-5 p-5 sm:p-6">
          <div>
            <h2
              id="exercise-form-inspector-title"
              className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-white"
            >
              {exercise.name}
            </h2>
            <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
              <strong className="font-semibold text-slate-900 dark:text-slate-200">
                {guide.primaryMuscles}
              </strong>
              <span aria-hidden="true"> · </span>
              <span>{guide.secondaryMuscles}</span>
              <span aria-hidden="true"> · </span>
              <span>{exercise.equipment}</span>
            </p>
          </div>

          {/* Numbered HOW TO Card (Tenax Screen 10) */}
          <section className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-900/60">
            <p className="text-[11px] font-semibold tracking-wider text-slate-500 uppercase dark:text-slate-400">
              How to perform
            </p>
            <ol className="mt-3 space-y-2.5">
              {guide.howToSteps.map((step, idx) => (
                <li key={idx} className="flex items-start gap-3 text-xs leading-relaxed text-slate-700 sm:text-sm dark:text-slate-200">
                  <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-slate-900 font-mono-num text-[11px] font-bold text-white dark:bg-blue-600">
                    {idx + 1}
                  </span>
                  <span>{step}</span>
                </li>
              ))}
            </ol>
          </section>

          {/* Scannable COMMON MISTAKES Card (Tenax Screen 10) */}
          <section className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-900/60">
            <p className="text-[11px] font-semibold tracking-wider text-slate-500 uppercase dark:text-slate-400">
              Common mistakes
            </p>
            <ul className="mt-3 space-y-2">
              {guide.commonMistakes.map((mistake, idx) => (
                <li key={idx} className="flex items-start gap-2.5 text-xs leading-relaxed text-slate-700 sm:text-sm dark:text-slate-300">
                  <span aria-hidden="true" className="mt-0.5 font-mono-num text-xs font-bold text-rose-600 dark:text-rose-400">
                    ×
                  </span>
                  <span>{mistake}</span>
                </li>
              ))}
            </ul>
          </section>

          {/* Interactive Joint Focus Comparison */}
          <div className="space-y-2.5 border-t border-slate-200 pt-4 dark:border-slate-800">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                Inspect joint cues
              </p>
              <button
                type="button"
                aria-pressed={showMistake}
                onClick={() => setShowMistake((v) => !v)}
                className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-xl px-3 text-xs font-semibold transition-colors ${
                  showMistake
                    ? 'bg-rose-600 text-white'
                    : 'border border-slate-200 bg-white text-slate-700 hover:border-rose-400 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200'
                }`}
              >
                {showMistake ? <XCircle className="h-3.5 w-3.5" /> : <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />}
                <span>{showMistake ? 'Showing Mistake' : 'Compare Mistake'}</span>
              </button>
            </div>

            <div className="flex gap-1.5 overflow-x-auto no-scrollbar pb-1" role="tablist" aria-label="Form focus areas">
              {guide.focusCues.map((cue) => {
                const active = activeCue?.id === cue.id;
                return (
                  <button
                    key={cue.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setSelectedCueId(cue.id)}
                    className={`min-h-[44px] rounded-xl px-3.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                      active
                        ? showMistake
                          ? 'bg-rose-600 text-white'
                          : 'bg-blue-600 text-white'
                        : 'border border-slate-200 bg-slate-50 text-slate-700 hover:border-blue-400 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200'
                    }`}
                  >
                    {cue.label}
                  </button>
                );
              })}
            </div>

            {activeCue && (
              <p
                className={`rounded-2xl px-3.5 py-3 text-xs leading-relaxed ${
                  showMistake
                    ? 'bg-rose-50 text-rose-900 dark:bg-rose-950/35 dark:text-rose-200'
                    : 'bg-emerald-50 text-emerald-900 dark:bg-emerald-950/35 dark:text-emerald-200'
                }`}
              >
                <strong>{activeCue.label}:</strong>{' '}
                {showMistake ? activeCue.commonMistake : activeCue.goodForm}
              </p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
