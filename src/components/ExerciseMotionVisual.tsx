import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Dumbbell, Maximize2, Pause, Play } from 'lucide-react';
import type { ExerciseItem } from '../types/gymie';
import { resolveExerciseClipSources } from '../utils/exerciseMedia';

interface ExerciseMotionVisualProps {
  exercise: ExerciseItem;
  isPlaying?: boolean;
  availableClips?: ReadonlySet<string>;
  variant?: 'hero' | 'card' | 'thumb';
  playbackRate?: number;
  onInspect?: () => void;
}

export const ExerciseMotionVisual: React.FC<ExerciseMotionVisualProps> = ({
  exercise,
  isPlaying = true,
  availableClips,
  variant = 'card',
  playbackRate = 1,
  onInspect,
}) => {
  const [sourceIndex, setSourceIndex] = useState(0);
  const [prefersReducedMotion, setPrefersReducedMotion] = useState(false);
  const [manualPaused, setManualPaused] = useState<boolean | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);

  const resolvedClip = useMemo(
    () => resolveExerciseClipSources(exercise.id, availableClips),
    [exercise.id, availableClips],
  );

  useEffect(() => {
    setSourceIndex(0);
    setManualPaused(null);
  }, [exercise.id, resolvedClip?.sources.join('|')]);

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    setPrefersReducedMotion(mq.matches);
    const handler = (e: MediaQueryListEvent) => setPrefersReducedMotion(e.matches);
    mq.addEventListener('change', handler);
    return () => mq.removeEventListener('change', handler);
  }, []);

  const shouldAnimate = isPlaying && (manualPaused === null ? !prefersReducedMotion : !manualPaused) && variant !== 'thumb';
  const activeClipSrc =
    resolvedClip && sourceIndex < resolvedClip.sources.length
      ? resolvedClip.sources[sourceIndex]
      : null;
  const showVideo = Boolean(activeClipSrc);

  useEffect(() => {
    const vid = videoRef.current;
    if (!vid || !showVideo) return;
    vid.muted = true;
    vid.defaultMuted = true;
    vid.playbackRate = playbackRate;
    if (shouldAnimate) {
      vid.play().catch(() => {});
    } else {
      vid.pause();
    }
  }, [shouldAnimate, showVideo, activeClipSrc, playbackRate]);

  // Compact thumbnail variant (used on Routines cards & collapsed exercise rows)
  if (variant === 'thumb') {
    return (
      <div className="relative aspect-square w-full overflow-hidden rounded-xl bg-[#0B1020] border border-slate-800/80">
        {showVideo && activeClipSrc ? (
          <video
            key={activeClipSrc}
            ref={videoRef}
            src={activeClipSrc}
            autoPlay={shouldAnimate}
            muted
            loop
            playsInline
            preload="metadata"
            onError={() => setSourceIndex((prev) => prev + 1)}
            aria-label={`Exercise video thumbnail for ${exercise.name}`}
            className="h-full w-full object-cover"
          />
        ) : (
          <div className="flex h-full w-full flex-col items-center justify-center bg-gradient-to-br from-slate-900 to-[#111A33] p-2 text-center">
            <Dumbbell className="h-5 w-5 text-blue-400" />
            <span className="mt-1 line-clamp-2 text-[10px] font-semibold leading-tight text-slate-300">
              {exercise.muscleGroup}
            </span>
          </div>
        )}
      </div>
    );
  }

  return (
    <div
      className={`relative aspect-square overflow-hidden rounded-2xl border border-slate-200 bg-[#0B1020] dark:border-slate-800 ${
        variant === 'hero'
          ? 'mx-auto w-full max-w-[340px]'
          : 'mx-auto w-full max-w-[240px] sm:max-w-[260px]'
      }`}
    >
      {showVideo && activeClipSrc ? (
        <video
          key={activeClipSrc}
          ref={videoRef}
          src={activeClipSrc}
          autoPlay={shouldAnimate}
          muted
          loop
          playsInline
          preload="metadata"
          onError={() => setSourceIndex((prev) => prev + 1)}
          aria-label={`Exercise demonstration for ${exercise.name}`}
          className="h-full w-full object-cover"
        />
      ) : (
        <div className="flex h-full w-full flex-col justify-between bg-gradient-to-br from-[#0D1326] via-[#101935] to-[#1A1333] p-5 text-left">
          <div>
            <p className="text-[11px] font-semibold text-blue-300">
              {exercise.category} · {exercise.equipment}
            </p>
            <p className="mt-1.5 font-display text-lg font-bold leading-snug text-white">
              {exercise.name}
            </p>
            <p className="mt-1 text-xs font-medium text-violet-300">{exercise.muscleGroup}</p>
          </div>
          <p className="text-xs leading-relaxed text-slate-300">{exercise.cue}</p>
          <p className="text-[11px] text-slate-400">
            Use the form cues while the video is unavailable.
          </p>
        </div>
      )}

      {/* Quiet bottom overlay controls (only over video) */}
      {showVideo && (
        <div className="absolute bottom-2 left-2.5 right-2.5 flex items-center justify-between gap-2 rounded-xl bg-slate-950/75 px-2.5 py-1.5 text-[11px] font-medium text-slate-200 backdrop-blur-sm">
          <span className="truncate">
            MoveKit · {exercise.equipment}
          </span>
          <div className="flex items-center gap-1.5 shrink-0">
            {onInspect && (
              <button
                type="button"
                onClick={onInspect}
                aria-label={`Inspect form and common mistakes for ${exercise.name}`}
                className="flex h-11 w-11 items-center justify-center rounded-lg bg-white/10 text-white hover:bg-white/20"
              >
                <Maximize2 className="h-3.5 w-3.5" />
              </button>
            )}
            <button
              type="button"
              onClick={() => setManualPaused(shouldAnimate)}
              aria-label={shouldAnimate ? 'Pause demonstration video' : 'Play demonstration video'}
              className="flex h-11 w-11 items-center justify-center rounded-lg bg-white/10 text-white hover:bg-white/20"
            >
              {shouldAnimate ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
