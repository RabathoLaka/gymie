import { loadAppPreferences } from './appPreferences';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { ExerciseItem } from '../types/gymie';
import type { CoachingMemoryItem } from './coachingTeam';
import type { ActiveSetRow, EffortLevel, ExercisePerformanceRecord } from './workoutSession';
import { getExactExerciseClipId } from './exerciseMedia';

export type PlateKeypadMode = 'weightKg' | 'reps';

export type PlateKeypadAction =
  | { type: 'digit'; value: string }
  | { type: 'decimal' }
  | { type: 'nudge'; delta: number }
  | { type: 'backspace' }
  | { type: 'clear' }
  | { type: 'set'; value: number };

export interface PlateKeypadResult {
  raw: string;
  numeric: number;
}

export interface RirMeta {
  effort: EffortLevel;
  rirLabel: string;
  shortLabel: string;
  description: string;
}

export const RIR_QUICK_PILLS: readonly RirMeta[] = [
  { effort: 'Easy', rirLabel: 'RIR 4', shortLabel: 'Easy', description: '4+ reps in reserve' },
  { effort: 'Solid', rirLabel: 'RIR 2', shortLabel: 'Solid', description: '2–3 reps in reserve' },
  { effort: 'Hard', rirLabel: 'RIR 1', shortLabel: 'Hard', description: '1 rep in reserve' },
  { effort: 'Max', rirLabel: 'RIR 0', shortLabel: 'Max', description: '0 reps left' },
];

export function getRirLabelForEffort(effort: EffortLevel): string {
  return RIR_QUICK_PILLS.find((p) => p.effort === effort)?.rirLabel ?? 'RIR 2';
}

export function clampKeypadNumeric(value: number, mode: PlateKeypadMode): number {
  if (!Number.isFinite(value)) return mode === 'reps' ? 1 : 0;
  if (mode === 'reps') {
    return Math.max(1, Math.min(200, Math.round(value)));
  }
  return Math.max(0, Math.min(600, Number(value.toFixed(2))));
}

export function formatKeypadNumber(value: number, mode: PlateKeypadMode): string {
  const clamped = clampKeypadNumeric(value, mode);
  if (mode === 'reps') return String(clamped);
  return Number.isInteger(clamped) ? String(clamped) : String(Number(clamped.toFixed(2)));
}

/**
 * Pure reducer for Gymie's custom plate numeric keypad (avoids iOS/Android OS keyboard covering set history).
 */
export function applyPlateKeypadAction(
  currentRaw: string,
  mode: PlateKeypadMode,
  action: PlateKeypadAction,
): PlateKeypadResult {
  const cleanRaw = currentRaw.trim();
  const currentNum = Number.parseFloat(cleanRaw);
  const safeCurrent = Number.isFinite(currentNum) ? currentNum : 0;

  if (action.type === 'clear') {
    return { raw: '0', numeric: mode === 'reps' ? 1 : 0 };
  }

  if (action.type === 'set') {
    const clamped = clampKeypadNumeric(action.value, mode);
    return { raw: formatKeypadNumber(clamped, mode), numeric: clamped };
  }

  if (action.type === 'nudge') {
    const nextVal = clampKeypadNumeric(safeCurrent + action.delta, mode);
    return { raw: formatKeypadNumber(nextVal, mode), numeric: nextVal };
  }

  if (action.type === 'backspace') {
    if (cleanRaw.length <= 1) {
      return { raw: '0', numeric: mode === 'reps' ? 1 : 0 };
    }
    const sliced = cleanRaw.slice(0, -1);
    const parsed = Number.parseFloat(sliced);
    if (!Number.isFinite(parsed)) {
      return { raw: '0', numeric: mode === 'reps' ? 1 : 0 };
    }
    return {
      raw: sliced.endsWith('.') ? sliced : formatKeypadNumber(parsed, mode),
      numeric: clampKeypadNumeric(parsed, mode),
    };
  }

  if (action.type === 'decimal') {
    if (mode === 'reps') {
      return { raw: formatKeypadNumber(safeCurrent || 1, 'reps'), numeric: clampKeypadNumeric(safeCurrent || 1, 'reps') };
    }
    if (cleanRaw.includes('.')) {
      return { raw: cleanRaw, numeric: clampKeypadNumeric(safeCurrent, 'weightKg') };
    }
    const prefix = cleanRaw === '' ? '0' : cleanRaw;
    return { raw: `${prefix}.`, numeric: clampKeypadNumeric(safeCurrent, 'weightKg') };
  }

  // Digit entry
  const digit = action.value.replace(/[^0-9]/g, '').slice(0, 1);
  if (!digit) {
    return { raw: cleanRaw || '0', numeric: clampKeypadNumeric(safeCurrent, mode) };
  }

  // Limit to 2 decimal places when entering kg
  if (mode === 'weightKg' && cleanRaw.includes('.')) {
    const [, frac = ''] = cleanRaw.split('.');
    if (frac.length >= 2) {
      return { raw: cleanRaw, numeric: clampKeypadNumeric(safeCurrent, 'weightKg') };
    }
  }

  const nextRaw = cleanRaw === '0' ? digit : `${cleanRaw}${digit}`;
  const parsed = Number.parseFloat(nextRaw);
  if (!Number.isFinite(parsed)) {
    return { raw: '0', numeric: mode === 'reps' ? 1 : 0 };
  }

  const max = mode === 'reps' ? 200 : 600;
  if (parsed > max) {
    return { raw: String(max), numeric: max };
  }

  return {
    raw: nextRaw,
    numeric: mode === 'reps' ? Math.max(1, Math.round(parsed)) : Number(parsed.toFixed(2)),
  };
}

/**
 * Pure parser for hold-to-talk (walkie-talkie) gym-floor voice commands.
 * Examples:
 *  - "85 for 6, felt heavy"
 *  - "60 kg for 10 easy"
 *  - "swap to cables" / "swap next exercise to dumbbell"
 *  - "add 15 seconds" / "90 seconds rest" / "skip rest"
 *  - "complete set" / "done"
 */
export interface ParsedFloorVoiceCommand {
  transcript: string;
  weightKg?: number;
  reps?: number;
  effort?: EffortLevel;
  completeSet?: boolean;
  restSeconds?: number;
  restDeltaSeconds?: number;
  skipRest?: boolean;
  swapQuery?: string;
  summary: string;
}

export function parseFloorVoiceCommand(rawTranscript: string): ParsedFloorVoiceCommand {
  const transcript = rawTranscript.trim().replace(/\s+/g, ' ');
  const lower = transcript.toLowerCase();

  const result: ParsedFloorVoiceCommand = {
    transcript,
    summary: '',
  };

  // 1. Parse weight & reps: e.g. "85 for 6", "62.5 kg for 8", "80 x 10", "80 by 10"
  const weightRepsMatch = lower.match(
    /(\d+(?:\.\d{1,2})?)\s*(?:kg|kilos?|kilograms?)?\s*(?:for|x|by|times)\s*(\d{1,3})\b/,
  );
  if (weightRepsMatch) {
    result.weightKg = clampKeypadNumeric(Number.parseFloat(weightRepsMatch[1]), 'weightKg');
    result.reps = clampKeypadNumeric(Number.parseInt(weightRepsMatch[2], 10), 'reps');
  } else {
    const kgOnly = lower.match(/(\d+(?:\.\d{1,2})?)\s*(?:kg|kilos?|kilograms?)\b/);
    if (kgOnly) {
      result.weightKg = clampKeypadNumeric(Number.parseFloat(kgOnly[1]), 'weightKg');
    }
    const repsOnly = lower.match(/(\d{1,3})\s*(?:reps?|repetitions?)\b/);
    if (repsOnly) {
      result.reps = clampKeypadNumeric(Number.parseInt(repsOnly[1], 10), 'reps');
    }
  }

  // 2. Parse effort / RIR keywords
  if (/\b(max|failure|all[\s-]?out|rir\s*0)\b/.test(lower)) {
    result.effort = 'Max';
  } else if (/\b(heavy|hard|tough|grind|rir\s*1)\b/.test(lower)) {
    result.effort = 'Hard';
  } else if (/\b(easy|light|warm[\s-]?up|rir\s*[34])\b/.test(lower)) {
    result.effort = 'Easy';
  } else if (/\b(solid|good|moderate|smooth|rir\s*2)\b/.test(lower)) {
    result.effort = 'Solid';
  }

  // 3. Parse rest timer commands
  if (/\b(skip\s*rest|stop\s*rest|end\s*rest|cancel\s*rest)\b/.test(lower)) {
    result.skipRest = true;
  } else if (/\b(add|plus|\+)\s*(\d{1,3})\s*(?:s|sec|secs|seconds?)?\b/.test(lower)) {
    const m = lower.match(/\b(?:add|plus|\+)\s*(\d{1,3})\s*(?:s|sec|secs|seconds?)?\b/);
    if (m) {
      result.restDeltaSeconds = Math.max(5, Math.min(180, Number.parseInt(m[1], 10)));
    }
  } else if (/\b(?:rest\s*(\d{1,3})|(\d{1,3})\s*(?:s|sec|secs|seconds?)\s*rest)\b/.test(lower)) {
    const m = lower.match(/\b(?:rest\s*(\d{1,3})|(\d{1,3})\s*(?:s|sec|secs|seconds?)\s*rest)\b/);
    const secs = Number.parseInt(m?.[1] || m?.[2] || '60', 10);
    if (Number.isFinite(secs)) {
      result.restSeconds = Math.max(15, Math.min(300, secs));
    }
  }

  // 4. Parse swap request
  const swapMatch = lower.match(
    /\b(?:swap|switch|change|replace)(?:\s+(?:this|next|current))?(?:\s+(?:exercise|movement))?\s+(?:to|for|with)\s+([a-z0-9\s-]{2,40})/,
  );
  if (swapMatch) {
    result.swapQuery = swapMatch[1].trim().replace(/[.,!?]+$/, '');
  }

  // 5. Parse explicit set completion
  if (
    /\b(complete\s*set|log\s*set|done|finished\s*set|mark\s*done)\b/.test(lower) ||
    (result.weightKg !== undefined && result.reps !== undefined)
  ) {
    result.completeSet = true;
  }

  const parts: string[] = [];
  if (result.weightKg !== undefined && result.reps !== undefined) {
    parts.push(`Log ${result.weightKg} kg × ${result.reps}${result.effort ? ` (${result.effort})` : ''}`);
  } else if (result.weightKg !== undefined) {
    parts.push(`Set weight to ${result.weightKg} kg`);
  } else if (result.reps !== undefined) {
    parts.push(`Set reps to ${result.reps}`);
  } else if (result.completeSet) {
    parts.push('Complete active set');
  }

  if (result.skipRest) parts.push('Skip rest timer');
  if (result.restDeltaSeconds) parts.push(`Add +${result.restDeltaSeconds}s rest`);
  if (result.restSeconds) parts.push(`Start ${result.restSeconds}s rest`);
  if (result.swapQuery) parts.push(`Swap to ${result.swapQuery}`);

  result.summary = parts.length > 0 ? parts.join(' · ') : `Ask Coaching Team: "${transcript}"`;
  return result;
}

export type FloorSuggestionAction =
  | { type: 'nudge_weight'; nextWeightKg: number }
  | { type: 'extend_rest'; deltaSeconds: number }
  | { type: 'swap_exercise'; exercise: ExerciseItem }
  | {
      type: 'voice_apply';
      parsed: ParsedFloorVoiceCommand;
      swapCandidate?: ExerciseItem;
    };

export interface LiveFloorSuggestion {
  id: string;
  agent: 'Head Coach' | 'Physio';
  headline: string;
  detail: string;
  actionLabel: string;
  action: FloorSuggestionAction;
}

function findBestSwapCandidate(
  current: ExerciseItem,
  catalog: ExerciseItem[],
  query: string,
): ExerciseItem | null {
  const q = query.trim().toLowerCase();
  if (!q) return null;
  const words = q.split(/\s+/).filter((w) => w.length >= 2);
  const scored = catalog
    .filter((ex) => ex.id !== current.id)
    .map((ex) => {
      const hay = `${ex.name} ${ex.equipment} ${ex.muscleGroup} ${ex.category}`.toLowerCase();
      let score = 0;
      if (hay.includes(q)) score += 6;
      for (const w of words) {
        if (hay.includes(w)) score += 2;
      }
      if (ex.motionType === current.motionType) score += 2;
      if (getExactExerciseClipId(ex.id) !== null) score += 1;
      return { ex, score };
    })
    .filter((item) => item.score > 1)
    .sort((a, b) => b.score - a.score);

  return scored[0]?.ex ?? null;
}

/**
 * Generates a real, context-grounded 1-line Head Coach or Physio suggestion
 * directly above the floor dock (never invents logs or history).
 */
export function buildLiveFloorSuggestion(params: {
  exercise: ExerciseItem;
  rows: ActiveSetRow[];
  activeRowIdx: number;
  lastPerf: ExercisePerformanceRecord | null;
  restSecondsLeft: number;
  memories: CoachingMemoryItem[];
  catalog: ExerciseItem[];
}): LiveFloorSuggestion | null {
  const { exercise, rows, activeRowIdx, lastPerf, restSecondsLeft, memories, catalog } = params;
  const activeRow = rows[activeRowIdx];
  if (!activeRow) return null;

  // 1. Physio check: does an injury memory conflict with current exercise?
  const injuryNotes = memories.filter((m) => m.category === 'injury');
  for (const mem of injuryNotes) {
    const noteLower = mem.note.toLowerCase();
    const exText = `${exercise.name} ${exercise.muscleGroup} ${exercise.equipment}`.toLowerCase();
    const jointConflict =
      (noteLower.includes('shoulder') && /(press|overhead|bench|dip|fly|pull-up)/.test(exText)) ||
      (noteLower.includes('knee') && /(squat|lunge|jump|leg extension)/.test(exText)) ||
      (noteLower.includes('back') && /(deadlift|barbell row|good morning|squat)/.test(exText)) ||
      (noteLower.includes('wrist') && /(barbell|push-up|front squat)/.test(exText));

    if (jointConflict) {
      const safeAlt =
        catalog.find(
          (c) =>
            c.id !== exercise.id &&
            c.motionType === exercise.motionType &&
            !/barbell|jump/i.test(`${c.name} ${c.equipment}`) &&
            getExactExerciseClipId(c.id) !== null,
        ) ??
        catalog.find(
          (c) =>
            c.id !== exercise.id &&
            c.motionType === exercise.motionType &&
            !/barbell|jump/i.test(`${c.name} ${c.equipment}`),
        );

      if (safeAlt) {
        return {
          id: `physio-swap-${exercise.id}-${safeAlt.id}`,
          agent: 'Physio',
          headline: `Swap ${exercise.name} → ${safeAlt.name}?`,
          detail: `Matches your saved note (“${mem.note}”) with a gentler ${safeAlt.equipment.toLowerCase()} option.`,
          actionLabel: 'Swap',
          action: { type: 'swap_exercise', exercise: safeAlt },
        };
      }
    }
  }

  // 2. Head Coach check: tough previous set while resting -> suggest +15s rest
  const prevRow = activeRowIdx > 0 ? rows[activeRowIdx - 1] : null;
  if (
    restSecondsLeft > 0 &&
    prevRow?.done &&
    (prevRow.effort === 'Hard' || prevRow.effort === 'Max')
  ) {
    return {
      id: `coach-rest-${exercise.id}-${activeRowIdx}`,
      agent: 'Head Coach',
      headline: `Tough last set (${prevRow.effort}) — add +15s rest?`,
      detail: 'A short extra recovery window helps keep rep quality high on your next working set.',
      actionLabel: '+15s Rest',
      action: { type: 'extend_rest', deltaSeconds: 15 },
    };
  }

  // 3. Head Coach check: progressive overload from real last performance
  if (
    !activeRow.done &&
    lastPerf &&
    lastPerf.weightKg > 0 &&
    (lastPerf.effort === 'Easy' || lastPerf.effort === 'Solid') &&
    Math.abs(activeRow.weightKg - lastPerf.weightKg) < 0.01
  ) {
    const step = lastPerf.effort === 'Easy' ? 2.5 : 1.25;
    const nextWeightKg = Number((lastPerf.weightKg + step).toFixed(2));
    return {
      id: `coach-overload-${exercise.id}-${nextWeightKg}`,
      agent: 'Head Coach',
      headline: `Last time felt ${lastPerf.effort.toLowerCase()} — try ${nextWeightKg} kg (+${step})?`,
      detail: `Last logged: ${lastPerf.weightKg} kg × ${lastPerf.reps} (${lastPerf.effort}). Small plate step keeps progression steady.`,
      actionLabel: `Use ${nextWeightKg} kg`,
      action: { type: 'nudge_weight', nextWeightKg },
    };
  }

  return null;
}

export function buildVoiceActionSuggestion(
  transcript: string,
  currentExercise: ExerciseItem,
  catalog: ExerciseItem[],
): LiveFloorSuggestion {
  const parsed = parseFloorVoiceCommand(transcript);
  const swapCandidate = parsed.swapQuery
    ? findBestSwapCandidate(currentExercise, catalog, parsed.swapQuery) ?? undefined
    : undefined;

  const isSwapOnly = Boolean(parsed.swapQuery && parsed.weightKg === undefined && parsed.reps === undefined);

  return {
    id: `voice-${Date.now()}`,
    agent: isSwapOnly ? 'Physio' : 'Head Coach',
    headline: swapCandidate
      ? `${parsed.summary} (${swapCandidate.name})`
      : parsed.summary,
    detail: `Heard: “${parsed.transcript}”. Tap Apply to update your live set immediately, or Keep Original to ignore.`,
    actionLabel: 'Apply',
    action: {
      type: 'voice_apply',
      parsed,
      swapCandidate,
    },
  };
}

export type GymHapticPattern = 'tap' | 'set_complete' | 'pr' | 'rest_done' | 'finish';

const HAPTIC_PATTERNS: Record<GymHapticPattern, number | number[]> = {
  tap: 12,
  set_complete: [24, 38, 28],
  pr: [28, 45, 38, 45, 68],
  rest_done: [110, 55, 110],
  finish: [35, 45, 65],
};

export function triggerGymHaptic(pattern: GymHapticPattern): void {
  try {
    if (typeof window === 'undefined' || typeof navigator === 'undefined') return;
    if(!loadAppPreferences().hapticsEnabled)return;
    const prefersReduced =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced) return;
    if (typeof navigator.vibrate === 'function') {
      navigator.vibrate(HAPTIC_PATTERNS[pattern]);
    }
  } catch {
    // Haptics unsupported on this browser
  }
}

/**
 * Plays a gentle two-note Web Audio chime when rest completes without pausing
 * background Spotify or Apple Music playback.
 */
export function playGentleRestChime(): void {
  triggerGymHaptic('rest_done');
  const prefs=loadAppPreferences();
  if(!prefs.workoutSoundsEnabled||!prefs.restTimerChimeEnabled)return;
  try {
    const AudioCtx =
      typeof window !== 'undefined'
        ? window.AudioContext ||
          (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
        : undefined;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;
    [587.33, 880].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + i * 0.14);
      gain.gain.setValueAtTime(0.001, now + i * 0.14);
      gain.gain.exponentialRampToValueAtTime(0.11, now + i * 0.14 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.14 + 0.18);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + i * 0.14);
      osc.stop(now + i * 0.14 + 0.2);
    });
    window.setTimeout(() => {
      ctx.close().catch(() => {});
    }, 600);
  } catch {
    // AudioContext blocked prior to gesture or unavailable
  }
}

interface WakeLockSentinelLike {
  released?: boolean;
  release: () => Promise<void>;
  addEventListener?: (type: 'release', listener: () => void) => void;
}

/**
 * Keeps the screen awake during active workouts using the Screen Wake Lock API,
 * automatically re-acquiring when returning to the browser tab.
 */
export function useScreenWakeLock(shouldKeepAwake: boolean) {
  const supported =
    typeof navigator !== 'undefined' &&
    'wakeLock' in navigator &&
    typeof (navigator as unknown as { wakeLock?: { request?: unknown } }).wakeLock?.request ===
      'function';

  const [enabled, setEnabled] = useState(true);
  const [isLocked, setIsLocked] = useState(false);
  const sentinelRef = useRef<WakeLockSentinelLike | null>(null);

  const releaseLock = useCallback(async () => {
    const current = sentinelRef.current;
    sentinelRef.current = null;
    if (current) {
      try {
        await current.release();
      } catch {
        // Ignore release errors
      }
    }
    setIsLocked(false);
  }, []);

  const requestLock = useCallback(async () => {
    if (!supported || !shouldKeepAwake || !enabled) return;
    if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
    try {
      const wakeLockApi = (
        navigator as unknown as {
          wakeLock: { request: (type: 'screen') => Promise<WakeLockSentinelLike> };
        }
      ).wakeLock;
      const sentinel = await wakeLockApi.request('screen');
      sentinelRef.current = sentinel;
      setIsLocked(true);
      sentinel.addEventListener?.('release', () => {
        setIsLocked(false);
      });
    } catch {
      setIsLocked(false);
    }
  }, [enabled, shouldKeepAwake, supported]);

  useEffect(() => {
    if (!supported || !shouldKeepAwake || !enabled) {
      void releaseLock();
      return;
    }

    void requestLock();

    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        void requestLock();
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      document.removeEventListener('visibilitychange', onVisibilityChange);
      void releaseLock();
    };
  }, [enabled, releaseLock, requestLock, shouldKeepAwake, supported]);

  return {
    supported,
    enabled,
    setEnabled,
    isLocked,
  };
}
