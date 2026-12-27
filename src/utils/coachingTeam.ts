import type { ExerciseItem, HouseholdProfile, LoggedWorkout, WorkoutPlanDay } from '../types/gymie';
import { getExactExerciseClipId } from './exerciseMedia';
import {
  computeMuscleGroupSplit,
  computeWorkingWeightSuggestions,
  extractTrackedStrengthExercises,
} from './tenaxAnalytics';
import type { ActiveWorkoutDraft, EffortLevel, ExercisePerformanceRecord } from './workoutSession';

export type CoachAgentRole =
  | 'head_coach'
  | 'program_architect'
  | 'physio'
  | 'nutritionist';

export type CoachingMemoryCategory = 'injury' | 'preference' | 'equipment' | 'goal';

export interface CoachingMemoryItem {
  id: string;
  category: CoachingMemoryCategory;
  note: string;
  createdAtIso: string;
}

export interface CoachAgentMeta {
  role: CoachAgentRole;
  name: string;
  title: string;
  shortDesc: string;
  accentClass: string;
}

export const COACHING_TEAM_ROLES: CoachAgentMeta[] = [
  {
    role: 'head_coach',
    name: 'Head Coach',
    title: 'Session Orchestrator',
    shortDesc: 'Mid-workout pivots, live set logging, rest timing, and routing.',
    accentClass: 'text-blue-600 dark:text-blue-400',
  },
  {
    role: 'program_architect',
    name: 'Program Architect',
    title: 'Overload & Splits',
    shortDesc: 'Analyses Est. 1RM curves, volume trends, and weekly progression.',
    accentClass: 'text-violet-700 dark:text-violet-400',
  },
  {
    role: 'physio',
    name: 'Physio & Recovery',
    title: 'Joints & Substitutions',
    shortDesc: 'Protects sore joints with safe Codex-video movement swaps.',
    accentClass: 'text-emerald-700 dark:text-emerald-400',
  },
  {
    role: 'nutritionist',
    name: 'Nutrition Coach',
    title: 'Daily Food & Protein',
    shortDesc: 'Adjusts daily calories & protein based on your real training load.',
    accentClass: 'text-sky-600 dark:text-sky-400',
  },
];

export type CoachProposedAction =
  | {
      type: 'log_active_set';
      label: string;
      weightKg: number;
      reps: number;
      effort: EffortLevel;
    }
  | {
      type: 'swap_active_exercise';
      label: string;
      exerciseId: string;
      exerciseName: string;
      reason: string;
    }
  | {
      type: 'set_rest_timer';
      label: string;
      seconds: number;
    }
  | {
      type: 'save_memory';
      label: string;
      category: CoachingMemoryCategory;
      note: string;
    }
  | {
      type: 'update_weight_target';
      label: string;
      exerciseId: string;
      exerciseName: string;
      nextKg: number;
      reason: string;
    }
  | {
      type: 'update_nutrition_targets';
      label: string;
      targetCalories: number;
      targetProtein: number;
      reason: string;
    };

export interface CoachingTeamResponse {
  activeAgent: CoachAgentRole;
  routedNote: string;
  reply: string;
  actions: CoachProposedAction[];
}

export interface WeeklyReviewReport {
  generatedAtIso: string;
  source: 'ai' | 'local';
  headline: string;
  architectVerdict: string;
  physioVerdict: string;
  nutritionVerdict: string;
  nextWeekFocus: string[];
  actions: CoachProposedAction[];
}

export interface CoachingCatalogRef {
  id: string;
  name: string;
  muscleGroup: string;
  equipment: string;
  hasCodexVideo: boolean;
}

const VALID_ROLES = new Set<CoachAgentRole>([
  'head_coach',
  'program_architect',
  'physio',
  'nutritionist',
]);

const VALID_EFFORTS = new Set<EffortLevel>(['Easy', 'Solid', 'Hard', 'Max']);
const VALID_MEMORY_CATS = new Set<CoachingMemoryCategory>([
  'injury',
  'preference',
  'equipment',
  'goal',
]);

export function parseAgentRole(value: unknown): CoachAgentRole {
  if (typeof value === 'string' && VALID_ROLES.has(value as CoachAgentRole)) {
    return value as CoachAgentRole;
  }
  return 'head_coach';
}

export function clampNum(val: unknown, min: number, max: number, fallback: number): number {
  const n = typeof val === 'number' ? val : Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

export function sanitizeMemoryNote(
  category: unknown,
  note: unknown,
): { category: CoachingMemoryCategory; note: string } | null {
  const cleanNote = typeof note === 'string' ? note.trim().replace(/\s+/g, ' ').slice(0, 180) : '';
  if (cleanNote.length < 3) return null;
  const safeCat: CoachingMemoryCategory =
    typeof category === 'string' && VALID_MEMORY_CATS.has(category as CoachingMemoryCategory)
      ? (category as CoachingMemoryCategory)
      : 'preference';
  return { category: safeCat, note: cleanNote };
}

/**
 * Strictly validates and bounds AI-proposed tool actions against the real exercise catalog
 * so hallucinated exercise IDs or out-of-range numbers can never reach application state.
 */
export function sanitizeProposedActions(
  rawActions: unknown,
  catalog: CoachingCatalogRef[],
  hasActiveWorkout: boolean,
): CoachProposedAction[] {
  if (!Array.isArray(rawActions)) return [];
  const byId = new Map(catalog.map((c) => [c.id, c]));
  const result: CoachProposedAction[] = [];

  for (const item of rawActions.slice(0, 12)) {
    if (result.length >= 5) break;
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const type = String(rec.type || '');

    if (type === 'log_active_set' && hasActiveWorkout) {
      const weightKg = Number(clampNum(rec.weightKg, 0, 500, 0).toFixed(1));
      const reps = Math.round(clampNum(rec.reps, 1, 100, 10));
      const effort: EffortLevel = VALID_EFFORTS.has(rec.effort as EffortLevel)
        ? (rec.effort as EffortLevel)
        : 'Solid';
      result.push({
        type: 'log_active_set',
        label: `Log set: ${weightKg} kg × ${reps} (${effort})`,
        weightKg,
        reps,
        effort,
      });
    } else if (type === 'swap_active_exercise' && hasActiveWorkout) {
      const exId = typeof rec.exerciseId === 'string' ? rec.exerciseId.trim() : '';
      const matched = byId.get(exId);
      if (!matched) continue;
      const reason =
        typeof rec.reason === 'string' && rec.reason.trim()
          ? rec.reason.trim().slice(0, 140)
          : 'Safer or immediately available alternative.';
      result.push({
        type: 'swap_active_exercise',
        label: `Swap to ${matched.name}${matched.hasCodexVideo ? ' (Codex 1:1)' : ''}`,
        exerciseId: matched.id,
        exerciseName: matched.name,
        reason,
      });
    } else if (type === 'set_rest_timer' && hasActiveWorkout) {
      const seconds = Math.round(clampNum(rec.seconds, 15, 300, 90));
      result.push({
        type: 'set_rest_timer',
        label: `Set rest timer to ${seconds}s`,
        seconds,
      });
    } else if (type === 'save_memory') {
      const clean = sanitizeMemoryNote(rec.category, rec.note);
      if (!clean) continue;
      result.push({
        type: 'save_memory',
        label: `Remember (${clean.category}): ${clean.note.slice(0, 48)}${clean.note.length > 48 ? '…' : ''}`,
        category: clean.category,
        note: clean.note,
      });
    } else if (type === 'update_weight_target') {
      const exId = typeof rec.exerciseId === 'string' ? rec.exerciseId.trim() : '';
      const matched = byId.get(exId);
      if (!matched) continue;
      const nextKg = Number(clampNum(rec.nextKg, 1, 500, 0).toFixed(1));
      if (nextKg <= 0) continue;
      const reason =
        typeof rec.reason === 'string' && rec.reason.trim()
          ? rec.reason.trim().slice(0, 140)
          : 'Progressive overload target for next session.';
      result.push({
        type: 'update_weight_target',
        label: `Set ${matched.name} target → ${nextKg} kg`,
        exerciseId: matched.id,
        exerciseName: matched.name,
        nextKg,
        reason,
      });
    } else if (type === 'update_nutrition_targets') {
      const targetCalories = Math.round(clampNum(rec.targetCalories, 1200, 6000, 0));
      const targetProtein = Math.round(clampNum(rec.targetProtein, 50, 350, 0));
      if (targetCalories < 1200 || targetProtein < 50) continue;
      const reason =
        typeof rec.reason === 'string' && rec.reason.trim()
          ? rec.reason.trim().slice(0, 140)
          : 'Calibrated to recent training volume and goal.';
      result.push({
        type: 'update_nutrition_targets',
        label: `Update targets: ${targetCalories} kcal · ${targetProtein} g protein`,
        targetCalories,
        targetProtein,
        reason,
      });
    }
  }

  return result;
}

export function buildCatalogRefs(exercises: ExerciseItem[]): CoachingCatalogRef[] {
  return exercises.slice(0, 80).map((ex) => ({
    id: ex.id,
    name: ex.name,
    muscleGroup: ex.muscleGroup,
    equipment: ex.equipment,
    hasCodexVideo: getExactExerciseClipId(ex.id) !== null,
  }));
}

/**
 * Compact, honest context payload sent to the server-side Gemini coaching routes.
 * Keeps payloads well under the 256kb server limit and grounds the AI in real user data only.
 */
export function buildCoachingContextPayload(params: {
  profile: HouseholdProfile;
  activeDraft: ActiveWorkoutDraft | null;
  workouts: LoggedWorkout[];
  exerciseHistory: Record<string, ExercisePerformanceRecord>;
  memories: CoachingMemoryItem[];
  todayCalories: number;
  todayProtein: number;
  weeklyPlan: WorkoutPlanDay[];
  exercises: ExerciseItem[];
}) {
  const {
    profile,
    activeDraft,
    workouts,
    exerciseHistory,
    memories,
    todayCalories,
    todayProtein,
    weeklyPlan,
    exercises,
  } = params;

  const profileWorkouts = workouts.filter((w) => w.profileKey === profile.profileKey);
  const currentEx = activeDraft
    ? activeDraft.exercises[activeDraft.currentExIndex] ?? activeDraft.exercises[0]
    : null;
  const currentRows =
    activeDraft && currentEx ? activeDraft.setsByExId[currentEx.id] ?? [] : [];
  const nextSetIndex = currentRows.findIndex((r) => !r.done);

  return {
    profile: {
      name: profile.name.slice(0, 40),
      goal: profile.goal.slice(0, 100),
      clubBranch: profile.clubBranch.slice(0, 80),
      targetCalories: profile.targetCalories,
      targetProtein: profile.targetProtein,
      weeklyWorkouts: profile.weeklyWorkouts,
      weeklyKm: profile.weeklyKm,
      streakDays: profile.streakDays,
    },
    todayMacros: {
      calories: todayCalories,
      protein: todayProtein,
    },
    activeWorkout:
      activeDraft && currentEx
        ? {
            title: activeDraft.title.slice(0, 80),
            currentExerciseId: currentEx.id,
            currentExerciseName: currentEx.name,
            currentMuscleGroup: currentEx.muscleGroup,
            currentEquipment: currentEx.equipment,
            activeSetNumber: nextSetIndex >= 0 ? nextSetIndex + 1 : currentRows.length,
            totalSetsForExercise: currentRows.length,
            plannedWeightKg: currentRows[nextSetIndex >= 0 ? nextSetIndex : 0]?.weightKg ?? 0,
            plannedReps: currentRows[nextSetIndex >= 0 ? nextSetIndex : 0]?.reps ?? 10,
            remainingExercises: activeDraft.exercises.map((e) => ({
              id: e.id,
              name: e.name,
            })),
          }
        : null,
    recentWorkouts: profileWorkouts.slice(0, 12).map((w) => ({
      title: w.title.slice(0, 80),
      date: w.loggedDate,
      durationMin: w.durationMin,
      setsCompleted: w.setsCompleted,
      totalVolumeKg: w.totalVolumeKg,
      notes: w.notes.slice(0, 180),
    })),
    workingWeights: Object.values(exerciseHistory)
      .sort((a, b) => Date.parse(b.loggedAtIso) - Date.parse(a.loggedAtIso))
      .slice(0, 15)
      .map((r) => ({
        exerciseId: r.exerciseId,
        exerciseName: r.exerciseName,
        weightKg: r.weightKg,
        reps: r.reps,
        effort: r.effort,
      })),
    memories: memories.slice(0, 20).map((m) => ({
      category: m.category,
      note: m.note.slice(0, 180),
    })),
    weeklySplit: weeklyPlan.map((d) => ({
      day: d.shortDay,
      title: d.title,
      focus: d.focus,
    })),
    catalog: buildCatalogRefs(exercises),
  };
}

/**
 * Honest deterministic End-of-Week audit built strictly from real logged workouts,
 * memories, and working weights — useful offline or before signing in, never pretending to be Gemini.
 */
export function buildDeterministicWeeklyReview(params: {
  profile: HouseholdProfile;
  workouts: LoggedWorkout[];
  exerciseHistory: Record<string, ExercisePerformanceRecord>;
  memories: CoachingMemoryItem[];
  todayCalories: number;
  todayProtein: number;
  exercises: ExerciseItem[];
}): WeeklyReviewReport {
  const { profile, workouts, exerciseHistory, memories, todayCalories, todayProtein, exercises } =
    params;
  const profileWorkouts = workouts.filter((w) => w.profileKey === profile.profileKey);
  const split = computeMuscleGroupSplit(profileWorkouts, exercises, '30d');
  const strength = extractTrackedStrengthExercises(profileWorkouts, '30d');
  const suggestions = computeWorkingWeightSuggestions(exerciseHistory);
  const injuries = memories.filter((m) => m.category === 'injury');

  const actions: CoachProposedAction[] = suggestions.slice(0, 3).map((s) => ({
    type: 'update_weight_target',
    label: `Set ${s.exerciseName} target → ${s.suggestedKg} kg`,
    exerciseId: s.exerciseId,
    exerciseName: s.exerciseName,
    nextKg: s.suggestedKg,
    reason: s.reason,
  }));

  const topGroup = split.slices[0];
  const topLift = strength[0];

  return {
    generatedAtIso: new Date().toISOString(),
    source: 'local',
    headline:
      profile.weeklyWorkouts > 0
        ? `${profile.name}: ${profile.weeklyWorkouts} session${profile.weeklyWorkouts === 1 ? '' : 's'} logged this week`
        : `${profile.name}: Clean slate — ready for your first session this week`,
    architectVerdict:
      profileWorkouts.length === 0
        ? 'No completed workouts logged yet. Start today’s planned session in Train to establish baseline working weights and Est. 1RM curves.'
        : `Tracked ${profileWorkouts.length} session(s) in the last 30 days${topGroup ? ` led by ${topGroup.group} (${topGroup.percent}%)` : ''}${topLift ? `, with ${topLift.exerciseName} peaking at ${topLift.bestEst1RmKg} kg est. 1RM` : ''}. ${suggestions.length > 0 ? `${suggestions.length} lift(s) are ready for a +2.5–5 kg overload step.` : 'Keep logging effort ratings (Easy/Solid/Hard/Max) so overload steps trigger automatically.'}`,
    physioVerdict:
      injuries.length > 0
        ? `Keeping ${injuries.length} joint/recovery note(s) active (${injuries.map((i) => i.note).join('; ')}). Swap any aggravating lift mid-session using Codex 1:1 alternatives.`
        : 'No active joint or soreness flags saved in Coaching Memory. Add any shoulder, knee, or lower-back notes so substitutions stay joint-friendly.',
    nutritionVerdict:
      todayCalories > 0
        ? `Today’s food log stands at ${todayCalories} / ${profile.targetCalories} kcal and ${todayProtein} / ${profile.targetProtein} g protein. Aim for 35–45 g of lean protein in your post-workout meal.`
        : `Daily target is ${profile.targetCalories} kcal and ${profile.targetProtein} g protein. Log meals on the Food tab to compare intake against your training.`,
    nextWeekFocus: [
      suggestions[0]
        ? `Progress ${suggestions[0].exerciseName} from ${suggestions[0].currentKg} kg to ${suggestions[0].suggestedKg} kg.`
        : 'Complete 3+ strength sessions and log your real kg, reps and effort.',
      profile.weeklyKm > 0
        ? `Keep up your outdoor walking or running (${profile.weeklyKm.toFixed(1)} km logged this week).`
        : 'Pair your lifting split with 1–2 brisk outdoor walks or runs.',
      `Hit at least ${profile.targetProtein} g protein daily to support recovery.`,
    ],
    actions,
  };
}

/**
 * Deterministic mid-workout helper for instant local commands (e.g. offline gym basement)
 * such as "swap", "rest 90", or "log 60 x 8". Always clearly flagged as local tool execution.
 */
export function findSafeLocalSwapCandidates(
  currentExercise: ExerciseItem,
  allExercises: ExerciseItem[],
  memories: CoachingMemoryItem[],
): ExerciseItem[] {
  const injuryText = memories
    .filter((m) => m.category === 'injury')
    .map((m) => m.note.toLowerCase())
    .join(' ');
  const primaryMuscleToken = currentExercise.muscleGroup.toLowerCase().split(/[/,&\s]+/)[0] || '';

  return allExercises
    .filter((ex) => ex.id !== currentExercise.id)
    .filter((ex) => {
      if (injuryText.includes('barbell') && ex.equipment.toLowerCase().includes('barbell')) {
        return false;
      }
      return (
        ex.muscleGroup.toLowerCase().includes(primaryMuscleToken) ||
        ex.category === currentExercise.category
      );
    })
    .sort((a, b) => {
      const aCodex = getExactExerciseClipId(a.id) !== null ? 0 : 1;
      const bCodex = getExactExerciseClipId(b.id) !== null ? 0 : 1;
      if (aCodex !== bCodex) return aCodex - bCodex;
      const aSameMuscle = a.muscleGroup.toLowerCase().includes(primaryMuscleToken) ? 0 : 1;
      const bSameMuscle = b.muscleGroup.toLowerCase().includes(primaryMuscleToken) ? 0 : 1;
      return aSameMuscle - bSameMuscle;
    })
    .slice(0, 3);
}
