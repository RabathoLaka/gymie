import type { ExerciseItem, LoggedWorkout, ProfileKey } from '../types/gymie';

export type EffortLevel = 'Easy' | 'Solid' | 'Hard' | 'Max';

interface SetMeasurement {
  durationSec?: number;
  distanceM?: number;
}

export interface ActiveSetRow extends SetMeasurement {
  // Deadline in elapsed, unpaused session seconds, retained across app restarts.
  workEndsAtSec?: number;
  weightKg: number;
  reps: number;
  effort: EffortLevel;
  done: boolean;
  completedAtIso?: string;
}

export interface ExercisePerformanceRecord extends SetMeasurement {
  targetKg?: number;
  completedSets?: ActiveSetRow[];
  exerciseId: string;
  exerciseName: string;
  weightKg: number;
  reps: number;
  effort: EffortLevel;
  setsCompleted: number;
  loggedAtIso: string;
}

export interface ActiveWorkoutUndoSnapshot {
  label: string;
  currentExIndex: number;
  exercises?: ExerciseItem[];
  setsByExId: Record<string, ActiveSetRow[]>;
  restEndsAtMs: number | null;
  restDurationSec: number;
}

export interface ActiveWorkoutDraft {
  sessionId: string;
  profileKey: ProfileKey;
  title: string;
  dayIndex: number | null;
  exercises: ExerciseItem[];
  currentExIndex: number;
  setsByExId: Record<string, ActiveSetRow[]>;
  startedAtMs: number;
  pausedAtMs: number | null;
  accumulatedPausedMs: number;
  restEndsAtMs: number | null;
  restDurationSec: number;
  lastUndo: ActiveWorkoutUndoSnapshot | null;
  updatedAtMs: number;
}

export interface CompletedWorkoutSummary {
  title: string;
  profileKey: ProfileKey;
  durationMin: number;
  totalVolumeKg: number;
  setsCompleted: number;
  exercisesCompleted: number;
  caloriesBurned: number;
  vitalityAwarded: number;
  completedAtIso: string;
  exerciseSummaries: ExercisePerformanceRecord[];
}

export const EFFORT_LABELS: Record<EffortLevel, string> = {
  Easy: 'Easy (RPE 6)',
  Solid: 'Solid (RPE 7–8)',
  Hard: 'Hard (RPE 9)',
  Max: 'Max (RPE 10)',
};

export function getLocalIsoDate(date: Date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function formatShortTimestamp(isoString: string, now: Date = new Date()): string {
  const parsed = new Date(isoString);
  if (Number.isNaN(parsed.getTime())) return isoString;

  const today = getLocalIsoDate(now);
  const target = getLocalIsoDate(parsed);
  const time = parsed.toLocaleTimeString('en-ZA', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });

  if (today === target) {
    return `Today · ${time}`;
  }
  const dayLabel = parsed.toLocaleDateString('en-ZA', {
    day: 'numeric',
    month: 'short',
  });
  return `${dayLabel} · ${time}`;
}

export function parseDefaultReps(defaultReps: string): number {
  const match = defaultReps.match(/\d+/);
  if (!match) return 10;
  const val = Number(match[0]);
  return Number.isFinite(val) && val > 0 ? Math.min(60, val) : 10;
}

export type SetUnit = 'durationSec' | 'distanceM' | 'reps';

export function exerciseUnit(exercise: ExerciseItem): SetUnit {
  const target = exercise.defaultReps;
  if (/\d\s*(?:s|secs?|seconds?|mins?|minutes?)\b/i.test(target)) return 'durationSec';
  if (/\d\s*(?:m|metres?|meters?)\b/i.test(target)) return 'distanceM';
  return 'reps';
}

// Timed circuits reuse the same video IDs as strength work. Their history
// and rest preferences must never replace the load for a normal working set.
export function performanceKey(exercise: ExerciseItem): string {
  return (exercise.category === 'Warm-Up' || exercise.category === 'Stretch') &&
      exercise.defaultSets === 1 && exercise.restSeconds === 30 && exerciseUnit(exercise) === 'durationSec'
    ? exercise.category + '/' + exercise.id
    : exercise.id;
}

export function formatPerformance(set: SetMeasurement & { reps: number; weightKg: number }): string {
  const load = set.weightKg > 0 ? set.weightKg + ' kg' : '';
  if (set.durationSec) return set.durationSec + ' s';
  if (set.distanceM) return set.distanceM + ' m' + (load ? ' · ' + load : '');
  return load ? load + ' × ' + set.reps : set.reps + (set.reps === 1 ? ' rep' : ' reps');
}

// Support old sessions where the only number field was called reps.
// A previous three-minute round should never become a three-second interval.
export function measureSet<T extends SetMeasurement & { reps: number; weightKg: number }>(
  exercise: ExerciseItem, row: T,
): T & SetMeasurement {
  const unit = exerciseUnit(exercise);
  if (unit === 'reps') return row;
  const target = Number(exercise.defaultReps.match(/\d+/)?.[0]) || 1;
  if (unit === 'distanceM') return { ...row, reps: 0, distanceM: row.distanceM || row.reps || target };
  const multiplier = /min/i.test(exercise.defaultReps) ? 60 : 1;
  const seconds = row.durationSec || (row.reps || target) * multiplier;
  return { ...row, weightKg: 0, reps: 0, durationSec: seconds };
}

export function buildInitialSetsForExercise(
  exercise: ExerciseItem,
  lastPerf?: ExercisePerformanceRecord | null,
): ActiveSetRow[] {
  const count = Math.max(1, Math.min(12, exercise.defaultSets || 3));
  const unit = exerciseUnit(exercise);
  return Array.from({ length: count }, (_, index) => {
    const previous = performanceKey(exercise) === exercise.id
      ? lastPerf?.completedSets?.[index] ?? lastPerf
      : null;
    const compatible = previous && !(
      (previous.durationSec && unit !== 'durationSec') || (previous.distanceM && unit !== 'distanceM')
    );
    const initial: ActiveSetRow = {
      weightKg: compatible ? (lastPerf?.targetKg ?? previous.weightKg) : 0,
      reps: compatible ? previous.reps : unit === 'reps' ? parseDefaultReps(exercise.defaultReps) : 0,
      effort: compatible ? previous.effort : 'Solid',
      done: false,
    };
    if (compatible && previous.durationSec) initial.durationSec = previous.durationSec;
    if (compatible && previous.distanceM) initial.distanceM = previous.distanceM;
    return measureSet(exercise, initial);
  });
}

export function createActiveWorkoutDraft(params: {
  profileKey: ProfileKey;
  title: string;
  dayIndex: number | null;
  exercises: ExerciseItem[];
  lastPerformanceMap: Record<string, ExercisePerformanceRecord>;
  nowMs?: number;
}): ActiveWorkoutDraft {
  const now = params.nowMs ?? Date.now();
  const setsByExId: Record<string, ActiveSetRow[]> = {};
  // Rows are keyed by exercise ID, so a duplicate would count one set twice.
  const exercises = [...new Map(params.exercises.map(ex => [ex.id, ex])).values()];
  for (const ex of exercises) {
    setsByExId[ex.id] = buildInitialSetsForExercise(ex, params.lastPerformanceMap[ex.id] ?? null);
  }

  return {
    sessionId: `ws-${now}`,
    profileKey: params.profileKey,
    title: params.title,
    dayIndex: params.dayIndex,
    exercises,
    currentExIndex: 0,
    setsByExId,
    startedAtMs: now,
    pausedAtMs: null,
    accumulatedPausedMs: 0,
    restEndsAtMs: null,
    restDurationSec: 0,
    lastUndo: null,
    updatedAtMs: now,
  };
}

export function getElapsedSessionSeconds(draft: ActiveWorkoutDraft, nowMs: number = Date.now()): number {
  const effectiveNow = draft.pausedAtMs !== null ? draft.pausedAtMs : nowMs;
  const activeMs = effectiveNow - draft.startedAtMs - draft.accumulatedPausedMs;
  return Math.max(0, Math.floor(activeMs / 1000));
}

export function getRestRemainingSeconds(draft: ActiveWorkoutDraft, nowMs: number = Date.now()): number {
  if (!draft.restEndsAtMs) return 0;
  const remainingMs = draft.restEndsAtMs - (draft.pausedAtMs ?? nowMs);
  return remainingMs > 0 ? Math.ceil(remainingMs / 1000) : 0;
}

export function toggleDraftPause(draft: ActiveWorkoutDraft, nowMs: number = Date.now()): ActiveWorkoutDraft {
  if (draft.pausedAtMs !== null) {
    const pausedDuration = Math.max(0, nowMs - draft.pausedAtMs);
    return {
      ...draft,
      pausedAtMs: null,
      restEndsAtMs: draft.restEndsAtMs ? draft.restEndsAtMs + pausedDuration : null,
      lastUndo: draft.lastUndo?.restEndsAtMs
        ? { ...draft.lastUndo, restEndsAtMs: draft.lastUndo.restEndsAtMs + pausedDuration }
        : draft.lastUndo,
      accumulatedPausedMs: draft.accumulatedPausedMs + pausedDuration,
      updatedAtMs: nowMs,
    };
  }
  return {
    ...draft,
    pausedAtMs: nowMs,
    updatedAtMs: nowMs,
  };
}

export function findActiveSetIndex(rows: ActiveSetRow[]): number {
  const nextIdx = rows.findIndex((row) => !row.done);
  return nextIdx === -1 ? Math.max(0, rows.length - 1) : nextIdx;
}

export function cloneSetsMap(setsByExId: Record<string, ActiveSetRow[]>): Record<string, ActiveSetRow[]> {
  const cloned: Record<string, ActiveSetRow[]> = {};
  for (const [id, rows] of Object.entries(setsByExId)) {
    cloned[id] = rows.map((r) => ({ ...r }));
  }
  return cloned;
}

export function completeOrToggleSet(
  draft: ActiveWorkoutDraft,
  exercise: ExerciseItem,
  setIndex: number,
  done: boolean,
  nowMs: number = Date.now(),
  restSecondsOverride?: number,
): ActiveWorkoutDraft {
  const existingRows = draft.setsByExId[exercise.id] ?? buildInitialSetsForExercise(exercise);
  if (!existingRows[setIndex] || existingRows[setIndex].done === done) return draft;
  if (done && draft.pausedAtMs !== null) return draft;

  const undoSnapshot: ActiveWorkoutUndoSnapshot = {
    label: done ? `Completed set #${setIndex + 1} (${exercise.name})` : `Reopened set #${setIndex + 1}`,
    currentExIndex: draft.currentExIndex,
    setsByExId: cloneSetsMap(draft.setsByExId),
    restEndsAtMs: draft.restEndsAtMs,
    restDurationSec: draft.restDurationSec,
  };

  const completedWeight = existingRows[setIndex].weightKg;
  const updatedRows = existingRows.map((row, idx) => {
    if (idx === setIndex) {
      return {
        ...measureSet(exercise, row),
        workEndsAtSec: undefined,
        done,
        completedAtIso: done ? new Date(nowMs).toISOString() : undefined,
      };
    }
    if (done && completedWeight > 0 && idx > setIndex && !row.done && row.weightKg === 0) {
      return { ...row, weightKg: completedWeight };
    }
    return row;
  });

  const startRest = done && draft.exercises.some((item) =>
    (item.id === exercise.id ? updatedRows : draft.setsByExId[item.id])?.some(r => !r.done),
  );
  const restSec = startRest
    ? Math.max(15, Math.round(restSecondsOverride ?? exercise.restSeconds ?? 60))
    : 0;

  return {
    ...draft,
    setsByExId: {
      ...draft.setsByExId,
      [exercise.id]: updatedRows,
    },
    restEndsAtMs: startRest ? nowMs + restSec * 1000 : null,
    restDurationSec: restSec,
    lastUndo: undoSnapshot,
    updatedAtMs: nowMs,
  };
}

export function removeLastSetFromDraft(
  draft: ActiveWorkoutDraft,
  exercise: ExerciseItem,
  nowMs: number = Date.now(),
): ActiveWorkoutDraft {
  const existingRows = draft.setsByExId[exercise.id] ?? [];
  if (existingRows.length <= 1 || existingRows.at(-1)?.done) return draft;

  const undoSnapshot: ActiveWorkoutUndoSnapshot = {
    label: `Removed set #${existingRows.length} (${exercise.name})`,
    currentExIndex: draft.currentExIndex,
    setsByExId: cloneSetsMap(draft.setsByExId),
    restEndsAtMs: draft.restEndsAtMs,
    restDurationSec: draft.restDurationSec,
  };

  return {
    ...draft,
    setsByExId: {
      ...draft.setsByExId,
      [exercise.id]: existingRows.slice(0, -1),
    },
    lastUndo: undoSnapshot,
    updatedAtMs: nowMs,
  };
}

export function undoLastWorkoutAction(draft: ActiveWorkoutDraft, nowMs: number = Date.now()): ActiveWorkoutDraft {
  if (!draft.lastUndo) return draft;
  return {
    ...draft,
    exercises: draft.lastUndo.exercises ? [...draft.lastUndo.exercises] : draft.exercises,
    currentExIndex: draft.lastUndo.currentExIndex,
    setsByExId: cloneSetsMap(draft.lastUndo.setsByExId),
    restEndsAtMs: draft.lastUndo.restEndsAtMs,
    restDurationSec: draft.lastUndo.restDurationSec,
    lastUndo: null,
    updatedAtMs: nowMs,
  };
}

export function swapExerciseInDraft(
  draft: ActiveWorkoutDraft,
  exerciseIndex: number,
  replacement: ExerciseItem,
  lastPerf?: ExercisePerformanceRecord | null,
  nowMs: number = Date.now(),
): ActiveWorkoutDraft {
  if (exerciseIndex < 0 || exerciseIndex >= draft.exercises.length) return draft;
  const previous = draft.exercises[exerciseIndex];
  if (draft.exercises.some(ex => ex.id === replacement.id)) return draft;
  if (draft.setsByExId[previous.id]?.some(row => row.done)) return draft;

  const undoSnapshot: ActiveWorkoutUndoSnapshot = {
    label: `Swapped ${previous.name} → ${replacement.name}`,
    currentExIndex: draft.currentExIndex,
    exercises: [...draft.exercises],
    setsByExId: cloneSetsMap(draft.setsByExId),
    restEndsAtMs: draft.restEndsAtMs,
    restDurationSec: draft.restDurationSec,
  };

  const nextExercises = draft.exercises.map((item, idx) =>
    idx === exerciseIndex ? replacement : item,
  );
  const nextSetsByExId = cloneSetsMap(draft.setsByExId);
  if (!nextSetsByExId[replacement.id]) {
    nextSetsByExId[replacement.id] = buildInitialSetsForExercise(replacement, lastPerf ?? null);
  }

  return {
    ...draft,
    exercises: nextExercises,
    setsByExId: nextSetsByExId,
    lastUndo: undoSnapshot,
    updatedAtMs: nowMs,
  };
}

export function addExerciseToDraft(
  draft: ActiveWorkoutDraft,
  exercise: ExerciseItem,
  lastPerf?: ExercisePerformanceRecord | null,
  nowMs: number = Date.now(),
): ActiveWorkoutDraft {
  const existingIdx = draft.exercises.findIndex((item) => item.id === exercise.id);
  if (existingIdx !== -1) {
    return {
      ...draft,
      currentExIndex: existingIdx,
      updatedAtMs: nowMs,
    };
  }

  const undoSnapshot: ActiveWorkoutUndoSnapshot = {
    label: `Added ${exercise.name} to workout`,
    currentExIndex: draft.currentExIndex,
    exercises: [...draft.exercises],
    setsByExId: cloneSetsMap(draft.setsByExId),
    restEndsAtMs: draft.restEndsAtMs,
    restDurationSec: draft.restDurationSec,
  };

  const nextExercises = [...draft.exercises, exercise];
  const nextSetsByExId = cloneSetsMap(draft.setsByExId);
  if (!nextSetsByExId[exercise.id]) {
    nextSetsByExId[exercise.id] = buildInitialSetsForExercise(exercise, lastPerf ?? null);
  }

  return {
    ...draft,
    exercises: nextExercises,
    currentExIndex: nextExercises.length - 1,
    setsByExId: nextSetsByExId,
    lastUndo: undoSnapshot,
    updatedAtMs: nowMs,
  };
}

export function removeExerciseFromDraft(
  draft: ActiveWorkoutDraft,
  exerciseIndex: number,
  nowMs: number = Date.now(),
): ActiveWorkoutDraft {
  if (draft.exercises.length <= 1) return draft;
  if (exerciseIndex < 0 || exerciseIndex >= draft.exercises.length) return draft;

  const removed = draft.exercises[exerciseIndex];
  if (draft.setsByExId[removed.id]?.some(row => row.done)) return draft;
  const undoSnapshot: ActiveWorkoutUndoSnapshot = {
    label: `Removed ${removed.name}`,
    currentExIndex: draft.currentExIndex,
    exercises: [...draft.exercises],
    setsByExId: cloneSetsMap(draft.setsByExId),
    restEndsAtMs: draft.restEndsAtMs,
    restDurationSec: draft.restDurationSec,
  };

  const nextExercises = draft.exercises.filter((_, idx) => idx !== exerciseIndex);
  const nextIndex = exerciseIndex < draft.currentExIndex
    ? draft.currentExIndex - 1
    : Math.min(draft.currentExIndex, nextExercises.length - 1);

  return {
    ...draft,
    exercises: nextExercises,
    currentExIndex: Math.max(0, nextIndex),
    lastUndo: undoSnapshot,
    updatedAtMs: nowMs,
  };
}

export function countDraftProgress(draft: ActiveWorkoutDraft): {
  completedSets: number;
  totalSets: number;
  totalVolumeKg: number;
} {
  let completedSets = 0;
  let totalSets = 0;
  let totalVolumeKg = 0;

  for (const ex of draft.exercises) {
    const rows = draft.setsByExId[ex.id] ?? [];
    totalSets += rows.length;
    for (const row of rows) {
      if (row.done) {
        completedSets += 1;
        if (exerciseUnit(ex) === 'reps') {
          totalVolumeKg += Math.max(0, row.weightKg) * Math.max(0, row.reps);
        }
      }
    }
  }

  return { completedSets, totalSets, totalVolumeKg: Math.round(totalVolumeKg * 100) / 100 };
}

export function buildExercisePerformanceSummaries(
  draft: ActiveWorkoutDraft,
  completedAtIso: string,
): ExercisePerformanceRecord[] {
  const summaries: ExercisePerformanceRecord[] = [];
  for (const ex of draft.exercises) {
    const rows = (draft.setsByExId[ex.id] ?? []).filter((r) => r.done).map(row => measureSet(ex, row));
    if (rows.length === 0) continue;

    // Pick top working set (highest weight, tie-broken by reps)
    const topSet = rows.reduce((best, cur) => {
      if (cur.weightKg > best.weightKg) return cur;
      if (cur.weightKg === best.weightKg &&
          (cur.durationSec ?? cur.distanceM ?? cur.reps) > (best.durationSec ?? best.distanceM ?? best.reps)) return cur;
      return best;
    }, rows[0]);

    summaries.push({
      exerciseId: performanceKey(ex),
      exerciseName: ex.name,
      weightKg: topSet.weightKg,
      reps: topSet.reps,
      durationSec: topSet.durationSec,
      distanceM: topSet.distanceM,
      completedSets: rows,
      effort: topSet.effort,
      setsCompleted: rows.length,
      loggedAtIso: topSet.completedAtIso ?? completedAtIso,
    });
  }
  return summaries;
}

export function getLastPerformanceForProfile(
  workouts: LoggedWorkout[],
  profileKey: ProfileKey,
  persistedHistory: Record<string, ExercisePerformanceRecord>,
): Record<string, ExercisePerformanceRecord> {
  const result: Record<string, ExercisePerformanceRecord> = { ...persistedHistory };
  // Also backfill from structured setSummaries on logged workouts if present
  const profileWorkouts = workouts.filter((w) => w.profileKey === profileKey);
  for (const w of profileWorkouts) {
    if (!Array.isArray(w.exerciseSummaries)) continue;
    for (const rec of w.exerciseSummaries) {
      const existing = result[rec.exerciseId];
      if (!existing || rec.loggedAtIso > existing.loggedAtIso) {
        result[rec.exerciseId] = rec;
      }
    }
  }
  return result;
}
