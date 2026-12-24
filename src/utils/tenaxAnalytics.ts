import type { ExerciseItem, LoggedWorkout } from '../types/gymie';
import type { ExercisePerformanceRecord } from './workoutSession';

export type AnalyticsRange = '30d' | '90d' | 'all';

export interface MuscleSplitDatum {
  group: 'Legs' | 'Chest' | 'Back' | 'Shoulders' | 'Arms' | 'Core';
  count: number;
  percent: number;
  color: string;
}

export interface StrengthPoint {
  dateLabel: string;
  isoDate: string;
  weightKg: number;
  reps: number;
  est1RmKg: number;
}

export interface WorkingWeightSuggestion {
  exerciseId: string;
  exerciseName: string;
  currentKg: number;
  suggestedKg: number;
  reps: number;
  effort: ExercisePerformanceRecord['effort'];
  reason: string;
}

export interface DiscoverProgramTemplate {
  id: string;
  title: string;
  subtitle: string;
  goalLabel: string;
  levelLabel: string;
  durationMin: number;
  exerciseIds: string[];
}

export const PORTION_MULTIPLIERS = [
  { label: '½', value: 0.5 },
  { label: '1', value: 1 },
  { label: '1½', value: 1.5 },
  { label: '2', value: 2 },
] as const;

/**
 * 100% Codex-video-backed quick templates (every ID maps 1:1 to a vendored MP4).
 */
export const CURATED_PROGRAM_TEMPLATES: DiscoverProgramTemplate[] = [
  {
    id: 'tpl-upper-lower',
    title: 'Upper / Lower Strength',
    subtitle: 'Barbell & cable foundation for lean strength gains',
    goalLabel: 'Muscle gain',
    levelLabel: 'Intermediate',
    durationMin: 48,
    exerciseIds: ['bb-bench', 'cable-row', 'ex-1', 'ex-2'],
  },
  {
    id: 'tpl-full-body',
    title: 'Highveld Full Body',
    subtitle: '40-minute efficient compound session for busy weekdays',
    goalLabel: 'General fitness',
    levelLabel: 'All levels',
    durationMin: 40,
    exerciseIds: ['va-3', 'ex-3', 'lat-pulldown', 'plank'],
  },
  {
    id: 'tpl-glute-posterior',
    title: 'Glute & Posterior Chain',
    subtitle: 'Hip thrust, RDL, and unilateral sculpting with controlled tempo',
    goalLabel: 'Lower body',
    levelLabel: 'Intermediate',
    durationMin: 45,
    exerciseIds: ['ex-6', 'ex-2', 'glute-kickback', 'leg-curl'],
  },
  {
    id: 'tpl-hyrox-turf',
    title: 'HYROX & Turf Engine',
    subtitle: 'High-output conditioning paired with carries and box power',
    goalLabel: 'Conditioning',
    levelLabel: 'Advanced',
    durationMin: 38,
    exerciseIds: ['va-6', 'kb-swing', 'pf-earth', 'box-jump'],
  },
];

export function estimateOneRepMaxKg(weightKg: number, reps: number): number {
  if (!Number.isFinite(weightKg) || weightKg <= 0) return 0;
  const clampedReps = Math.max(1, Math.min(30, Math.round(reps || 1)));
  if (clampedReps === 1) return Number(weightKg.toFixed(1));
  return Number((weightKg * (1 + clampedReps / 30)).toFixed(1));
}

export function filterWorkoutsByRange(
  workouts: LoggedWorkout[],
  range: AnalyticsRange,
  nowMs = Date.now(),
): LoggedWorkout[] {
  if (range === 'all') return workouts;
  const days = range === '30d' ? 30 : 90;
  const cutoffMs = nowMs - days * 24 * 60 * 60 * 1000;
  return workouts.filter((w) => {
    const raw = w.loggedAtIso || `${w.loggedDate}T12:00:00Z`;
    const ts = Date.parse(raw);
    return Number.isFinite(ts) ? ts >= cutoffMs : true;
  });
}

function classifyMuscleBucket(
  text: string,
): 'Legs' | 'Chest' | 'Back' | 'Shoulders' | 'Arms' | 'Core' {
  const lower = text.toLowerCase();
  if (/(quad|glute|hamstring|calf|leg|squat|thrust|rdl|deadlift|lunge|ankle)/.test(lower)) {
    return 'Legs';
  }
  if (/(chest|pec|bench|push-up|push up)/.test(lower)) {
    return 'Chest';
  }
  if (/(\blats?\b|back|row|pull-up|pull up|pulldown)/.test(lower)) {
    return 'Back';
  }
  if (/(shoulder|delt|ohp|arnold|lateral raise)/.test(lower)) {
    return 'Shoulders';
  }
  if (/(bicep|tricep|curl|pushdown|arm|forearm)/.test(lower)) {
    return 'Arms';
  }
  return 'Core';
}

const BUCKET_COLORS: Record<MuscleSplitDatum['group'], string> = {
  Legs: '#2563EB',
  Chest: '#6D28D9',
  Back: '#0EA5E9',
  Shoulders: '#8B5CF6',
  Arms: '#10B981',
  Core: '#64748B',
};

export function computeMuscleGroupSplit(
  workouts: LoggedWorkout[],
  catalog: ExerciseItem[],
  range: AnalyticsRange,
  nowMs = Date.now(),
): { totalUnits: number; slices: MuscleSplitDatum[] } {
  const filtered = filterWorkoutsByRange(workouts, range, nowMs);
  const byId = new Map(catalog.map((e) => [e.id, e]));
  const counts: Record<MuscleSplitDatum['group'], number> = {
    Legs: 0,
    Chest: 0,
    Back: 0,
    Shoulders: 0,
    Arms: 0,
    Core: 0,
  };

  for (const w of filtered) {
    if (Array.isArray(w.exerciseSummaries) && w.exerciseSummaries.length > 0) {
      for (const rec of w.exerciseSummaries) {
        if (!rec.setsCompleted) continue;
        const meta = byId.get(rec.exerciseId);
        const bucket = classifyMuscleBucket(`${meta?.muscleGroup ?? ''} ${rec.exerciseName}`);
        counts[bucket] += Math.max(1, rec.setsCompleted || 1);
      }
    } else {
      if (!w.setsCompleted) continue;
      const bucket = classifyMuscleBucket(`${w.title} ${w.category} ${w.notes}`);
      counts[bucket] += Math.max(1, w.setsCompleted || 1);
    }
  }

  const totalUnits = Object.values(counts).reduce((acc, n) => acc + n, 0);
  if (totalUnits === 0) {
    return { totalUnits: 0, slices: [] };
  }

  const slices: MuscleSplitDatum[] = (Object.entries(counts) as [MuscleSplitDatum['group'], number][])
    .filter(([, count]) => count > 0)
    .sort((a, b) => b[1] - a[1])
    .map(([group, count]) => ({
      group,
      count,
      percent: Math.round((count / totalUnits) * 100),
      color: BUCKET_COLORS[group],
    }));

  return { totalUnits, slices };
}

export function extractTrackedStrengthExercises(
  workouts: LoggedWorkout[],
  range: AnalyticsRange,
  nowMs = Date.now(),
): { exerciseId: string; exerciseName: string; bestEst1RmKg: number; points: StrengthPoint[] }[] {
  const filtered = filterWorkoutsByRange(workouts, range, nowMs);
  const byEx = new Map<string, { name: string; points: StrengthPoint[] }>();

  const chronological = [...filtered].sort((a, b) => {
    const ta = Date.parse(a.loggedAtIso || `${a.loggedDate}T12:00:00Z`) || 0;
    const tb = Date.parse(b.loggedAtIso || `${b.loggedDate}T12:00:00Z`) || 0;
    return ta - tb;
  });

  for (const w of chronological) {
    if (!Array.isArray(w.exerciseSummaries)) continue;
    for (const rec of w.exerciseSummaries) {
      if (!rec.weightKg || rec.weightKg <= 0 || rec.reps <= 0) continue;
      const est = estimateOneRepMaxKg(rec.weightKg, rec.reps);
      if (est <= 0) continue;
      const existing = byEx.get(rec.exerciseId) ?? { name: rec.exerciseName, points: [] };
      const d = new Date(rec.loggedAtIso || w.loggedAtIso || `${w.loggedDate}T12:00:00Z`);
      const dateLabel = Number.isNaN(d.getTime())
        ? w.loggedDate
        : d.toLocaleDateString('en-ZA', { day: 'numeric', month: 'short' });
      existing.points.push({
        dateLabel,
        isoDate: w.loggedDate,
        weightKg: rec.weightKg,
        reps: rec.reps,
        est1RmKg: est,
      });
      byEx.set(rec.exerciseId, existing);
    }
  }

  return Array.from(byEx.entries())
    .map(([exerciseId, val]) => ({
      exerciseId,
      exerciseName: val.name,
      bestEst1RmKg: Math.max(...val.points.map((p) => p.est1RmKg)),
      points: val.points,
    }))
    .sort((a, b) => b.points.length - a.points.length || b.bestEst1RmKg - a.bestEst1RmKg);
}

export function computeWorkingWeightSuggestions(
  exerciseHistory: Record<string, ExercisePerformanceRecord>,
): WorkingWeightSuggestion[] {
  return Object.values(exerciseHistory)
    .filter((rec) => rec.weightKg > 0 && rec.reps > 0 && (rec.effort === 'Easy' || rec.effort === 'Solid'))
    .sort((a, b) => Date.parse(b.loggedAtIso) - Date.parse(a.loggedAtIso))
    .slice(0, 3)
    .map((rec) => {
      const increment = rec.effort === 'Easy' ? 5 : 2.5;
      return {
        exerciseId: rec.exerciseId,
        exerciseName: rec.exerciseName,
        currentKg: rec.weightKg,
        suggestedKg: Number((rec.weightKg + increment).toFixed(1)),
        reps: rec.reps,
        effort: rec.effort,
        reason:
          rec.effort === 'Easy'
            ? `Logged at Easy effort — ready for +${increment} kg.`
            : `Solid control across working sets — ready to progress +${increment} kg.`,
      };
    });
}

export function scaleMealMacros(
  macros: { calories: number; protein: number; carbs: number; fats: number },
  multiplier: number,
): { calories: number; protein: number; carbs: number; fats: number } {
  const safeMult = Number.isFinite(multiplier) && multiplier > 0 ? multiplier : 1;
  return {
    calories: Math.round(macros.calories * safeMult),
    protein: Math.round(macros.protein * safeMult),
    carbs: Math.round(macros.carbs * safeMult),
    fats: Math.round(macros.fats * safeMult),
  };
}

export function countThisWeekLoggedWeekdayIndices(
  workouts: LoggedWorkout[],
  now = new Date(),
): Set<number> {
  const startOfWeek = new Date(now);
  const jsDay = startOfWeek.getDay(); // 0=Sun..6=Sat
  const diffToMon = jsDay === 0 ? -6 : 1 - jsDay;
  startOfWeek.setHours(0, 0, 0, 0);
  startOfWeek.setDate(startOfWeek.getDate() + diffToMon);
  const startMs = startOfWeek.getTime();

  const doneIndices = new Set<number>();
  for (const w of workouts) {
    const ts = Date.parse(w.loggedAtIso || `${w.loggedDate}T12:00:00Z`);
    if (w.planDayIndex === null) continue; // independent class, circuit or single exercise
    if (Number.isFinite(ts) && ts >= startMs && ts <= now.getTime()) {
      if (typeof w.planDayIndex === 'number' && Number.isInteger(w.planDayIndex) && w.planDayIndex >= 0 && w.planDayIndex < 7) {
        doneIndices.add(w.planDayIndex);
        continue;
      }
      const d = new Date(ts);
      const dayIdx = d.getDay() === 0 ? 6 : d.getDay() - 1;
      doneIndices.add(dayIdx);
    }
  }
  return doneIndices;
}
