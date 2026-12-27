import {getLocalIsoDate} from './workoutSession';
import type {
  BodyMetricEntry,
  ChallengeItem,
  DailyStepEntry,
  HouseholdProfile,
  HydrationLogEntry,
  LoggedMeal,
  LoggedWorkout,
  PersonalGoalItem,
  ProfileKey,
  RecoveryLogEntry,
  TabId,
  TrailSession,
} from '../types/gymie';
import type { ExercisePerformanceRecord } from './workoutSession';

export type ReportRangeKey = 'today' | '7d' | '30d' | '90d' | 'all';

export interface UnifiedReportPeriodSummary {
  range: ReportRangeKey;
  rangeLabel: string;
  workoutsCount: number;
  totalVolumeKg: number;
  totalTrainingMin: number;
  routesCount: number;
  routesDistanceKm: number;
  routesElevationM: number;
  avgDailyCaloriesConsumed: number | null;
  avgDailyProteinG: number | null;
  avgDailyFibreG: number | null;
  totalActiveExerciseKcal: number;
  avgDailyWaterMl: number | null;
  avgDailyCoffeeCups: number | null;
  avgDailySteps: number | null;
  avgSleepHours: number | null;
  avgRestingHeartRateBpm: number | null;
  recoveryActionsCount: number;
  recoveryPointsEarned: number;
  latestWeightKg: number | null;
  weightDeltaKg: number | null;
  dailyEnergySeries: Array<{
    date: string;
    label: string;
    consumedKcal: number;
    activeKcal: number;
    targetKcal: number;
  }>;
  drillDownItems: Array<{
    id: string;
    type: 'workout' | 'route' | 'meal' | 'recovery' | 'health' | 'body' | 'hydration';
    date: string;
    title: string;
    subtitle: string;
    originTab: TabId;
  }>;
}

function getCutoffIsoDate(range: ReportRangeKey, nowDate: Date): string | null {
  if (range === 'all') return null;
  const days = range==='today'?1:range === '7d' ? 7 : range === '30d' ? 30 : 90;
  const d = new Date(nowDate);
  d.setDate(d.getDate() - (days - 1));
  return getLocalIsoDate(d);
}

/**
 * Unifies workouts, Routes activities, meals/macros/fibre, hydration/coffee,
 * body metrics, wearable/step/sleep records, and planned recovery into a single reporting model (§06 & §40).
 * Always distinguishes unavailable measurements (null) from zero.
 */
export function buildUnifiedHealthReport(params: {
  range: ReportRangeKey;
  profile: HouseholdProfile;
  workouts: readonly LoggedWorkout[];
  trailSessions: readonly TrailSession[];
  meals: readonly LoggedMeal[];
  hydrationLogs: readonly HydrationLogEntry[];
  recoveryLogs: readonly RecoveryLogEntry[];
  bodyMetrics: readonly BodyMetricEntry[];
  dailySteps: readonly DailyStepEntry[];
  now?: Date;
}): UnifiedReportPeriodSummary {
  const {
    range,
    profile,
    workouts,
    trailSessions,
    meals,
    hydrationLogs,
    recoveryLogs,
    bodyMetrics,
    dailySteps,
    now = new Date(),
  } = params;

  const cutoff = getCutoffIsoDate(range, now);
  const inRange = (iso: string) => iso<=getLocalIsoDate(now) && (!cutoff || iso >= cutoff);

  const pWorkouts = workouts.filter((w) => w.profileKey === profile.profileKey && inRange(w.loggedDate));
  const pTrails = trailSessions.filter((t) => t.profileKey === profile.profileKey && inRange(t.loggedDate));
  const pMeals = meals.filter((m) => m.profileKey === profile.profileKey && inRange(m.loggedDate));
  const pHydration = hydrationLogs.filter(
    (h) => h.profileKey === profile.profileKey && inRange(h.loggedDate),
  );
  const pRecovery = recoveryLogs.filter(
    (r) => r.profileKey === profile.profileKey && inRange(r.loggedDate),
  );
  const pBody = bodyMetrics
    .filter((b) => b.profileKey === profile.profileKey && inRange(b.loggedDate))
    .sort((a, b) => a.loggedDate.localeCompare(b.loggedDate));
  const pSteps = dailySteps.filter((s) => s.profileKey === profile.profileKey && inRange(s.loggedDate));

  // Group meals by day so daily averages reflect real logged days
  const mealsByDay = new Map<string, { kcal: number; protein: number; fibre: number }>();
  for (const m of pMeals) {
    const cur = mealsByDay.get(m.loggedDate) ?? { kcal: 0, protein: 0, fibre: 0 };
    cur.kcal += m.calories || 0;
    cur.protein += m.protein || 0;
    cur.fibre += m.fibre || 0;
    mealsByDay.set(m.loggedDate, cur);
  }

  const mealDays = mealsByDay.size;
  const avgDailyCaloriesConsumed =
    mealDays > 0
      ? Math.round(Array.from(mealsByDay.values()).reduce((s, d) => s + d.kcal, 0) / mealDays)
      : null;
  const avgDailyProteinG =
    mealDays > 0
      ? Math.round(Array.from(mealsByDay.values()).reduce((s, d) => s + d.protein, 0) / mealDays)
      : null;
  const avgDailyFibreG =
    mealDays > 0
      ? Math.round(Array.from(mealsByDay.values()).reduce((s, d) => s + d.fibre, 0) / mealDays)
      : null;

  // A full-day measurement replaces estimated sessions for that day, even when measured activity is zero.
  const activeByDay=new Map<string,number>();
  const seen=new Set<string>();
  for(const activity of [...pWorkouts,...pTrails]){
    if(seen.has(activity.id))continue;
    seen.add(activity.id);
    activeByDay.set(activity.loggedDate,(activeByDay.get(activity.loggedDate)??0)+Math.max(0,activity.caloriesBurned||0));
  }
  for(const day of pSteps) {
    const kcal=day.activeCaloriesKcal;
    if(typeof kcal==='number' && Number.isFinite(kcal) && kcal>=0)activeByDay.set(day.loggedDate,Math.round(kcal));
  }
  const totalActiveExerciseKcal=[...activeByDay.values()].reduce((a,b)=>a+b,0);
  const availableSteps=pSteps.filter(s=>s.stepsAvailable!==false);

  const avgDailyWaterMl =
    pHydration.length > 0
      ? Math.round(pHydration.reduce((s, h) => s + h.waterMl, 0) / pHydration.length)
      : null;
  const avgDailyCoffeeCups =
    pHydration.length > 0
      ? Number(
          (pHydration.reduce((s, h) => s + h.coffeeCups, 0) / pHydration.length).toFixed(1),
        )
      : null;

  const avgDailySteps =
    availableSteps.length > 0
      ? Math.round(availableSteps.reduce((s, d) => s + d.steps, 0) / availableSteps.length)
      : null;

  const sleepSamples = [
    ...pSteps.map((s) => s.sleepHours).filter((v): v is number => typeof v === 'number' && v > 0),
    ...pRecovery
      .map((r) => r.sleepHours)
      .filter((v): v is number => typeof v === 'number' && v > 0),
  ];
  const avgSleepHours =
    sleepSamples.length > 0
      ? Number((sleepSamples.reduce((a, b) => a + b, 0) / sleepSamples.length).toFixed(1))
      : null;

  const hrSamples = [
    ...pSteps
      .map((s) => s.restingHeartRateBpm)
      .filter((v): v is number => typeof v === 'number' && v > 30),
  ];
  const avgRestingHeartRateBpm =
    hrSamples.length > 0
      ? Math.round(hrSamples.reduce((a, b) => a + b, 0) / hrSamples.length)
      : null;

  const latestWeightKg =
    pBody.length > 0 ? pBody[pBody.length - 1].weightKg : profile.bodyWeightKg ?? null;
  const weightDeltaKg =
    pBody.length >= 2
      ? Number((pBody[pBody.length - 1].weightKg - pBody[0].weightKg).toFixed(1))
      : null;

  // Build 7-day energy comparison bars (consumed vs active burned vs target)
  const dailyEnergySeries: UnifiedReportPeriodSummary['dailyEnergySeries'] = [];
  for (let i = range==='today'?0:6; i >= 0; i--) {
    const d = new Date(now);
    d.setDate(d.getDate() - i);
    const iso = getLocalIsoDate(d);
    const label = d.toLocaleDateString('en-GB', { weekday: 'short' });
    const dayMeal = mealsByDay.get(iso);
    const activeKcal = activeByDay.get(iso)??0;
    dailyEnergySeries.push({
      date: iso,
      label,
      consumedKcal: dayMeal?.kcal ?? 0,
      activeKcal,
      targetKcal: profile.targetCalories,
    });
  }

  // Chronological drill-down list connecting originating entries
  const drillDownItems: UnifiedReportPeriodSummary['drillDownItems'] = [
    ...pWorkouts.map((w) => ({
      id: w.id,
      type: 'workout' as const,
      date: w.loggedDate,
      title: w.title,
      subtitle: `${w.durationMin} min · ${w.setsCompleted} ${w.setsCompleted===1?'set':'sets'} · ${w.totalVolumeKg.toLocaleString('en-GB')} kg`,
      originTab: 'train' as TabId,
    })),
    ...pTrails.map((t) => ({
      id: t.id,
      type: 'route' as const,
      date: t.loggedDate,
      title: t.trailName,
      subtitle: `${t.activityType} · ${t.distanceKm.toFixed(2)} km · ${t.durationMin} min`,
      originTab: 'trails' as TabId,
    })),
    ...pRecovery.map((r) => ({
      id: r.id,
      type: 'recovery' as const,
      date: r.loggedDate,
      title: r.label,
      subtitle: `Planned recovery · ${r.durationMin} min · +${r.pointsAwarded} pts`,
      originTab: 'progress' as TabId,
    })),
    ...pSteps.map(d=>({
      id:'sensor-'+d.loggedDate,type:'health' as const,date:d.loggedDate,title:'Daily activity',
      subtitle:d.stepsAvailable===false?'Health measurements':d.steps.toLocaleString('en-GB')+' steps',originTab:'progress' as TabId,
    })),
    ...pBody.map(d=>({id:d.id,type:'body' as const,date:d.loggedDate,title:'Body measurements',subtitle:d.weightKg+' kg',originTab:'progress' as TabId})),
    ...pHydration.map(d=>({id:d.id,type:'hydration' as const,date:d.loggedDate,title:'Drinks',subtitle:d.waterMl+' ml water · '+d.coffeeCups+' cups of coffee',originTab:'progress' as TabId})),
    ...pMeals.map((m) => ({
      id: m.id,
      type: 'meal' as const,
      date: m.loggedDate,
      title: m.name,
      subtitle: `${m.calories} kcal · ${m.protein}g P · ${m.fibre ?? 0}g fibre`,
      originTab: 'fuel' as TabId,
    })),
  ].sort((a, b) => b.date.localeCompare(a.date));

  const rangeLabel = range==='today'?'Today':
    range === '7d'
      ? 'Last 7 days'
      : range === '30d'
        ? 'Last 30 days'
        : range === '90d'
          ? 'Last 90 days'
          : 'All saved history';

  return {
    range,
    rangeLabel,
    workoutsCount: pWorkouts.length,
    totalVolumeKg: pWorkouts.reduce((s, w) => s + (w.totalVolumeKg || 0), 0),
    totalTrainingMin: pWorkouts.reduce((s, w) => s + (w.durationMin || 0), 0),
    routesCount: pTrails.length,
    routesDistanceKm: Number(pTrails.reduce((s, t) => s + (t.distanceKm || 0), 0).toFixed(2)),
    routesElevationM: pTrails.reduce((s, t) => s + (t.elevationGainM ?? 0), 0),
    avgDailyCaloriesConsumed,
    avgDailyProteinG,
    avgDailyFibreG,
    totalActiveExerciseKcal,
    avgDailyWaterMl,
    avgDailyCoffeeCups,
    avgDailySteps,
    avgSleepHours,
    avgRestingHeartRateBpm,
    recoveryActionsCount: pRecovery.length,
    recoveryPointsEarned: pRecovery.reduce((s, r) => s + r.pointsAwarded, 0),
    latestWeightKg,
    weightDeltaKg,
    dailyEnergySeries,
    drillDownItems,
  };
}

/* ============================================================================
 * RECOVERY REWARDS, BADGES & GROUP CHALLENGES (§12 & §15)
 * ============================================================================ */

export interface EarnedBadge {
  id: string;
  title: string;
  description: string;
  category: 'training' | 'recovery' | 'outdoor' | 'consistency';
  earned: boolean;
  progressText: string;
  progressPercent: number;
}

export function evaluateGymieBadges(params: {
  workoutsCount: number;
  recoveryCount: number;
  routesDistanceKm: number;
  streakDays: number;
}): EarnedBadge[] {
  const { workoutsCount, recoveryCount, routesDistanceKm, streakDays } = params;
  return [
    {
      id: 'first-session',
      title: 'First Lift Logged',
      description: 'Complete and save your first strength session.',
      category: 'training',
      earned: workoutsCount >= 1,
      progressText: `${Math.min(1, workoutsCount)} / 1 session`,
      progressPercent: Math.min(100, Math.round((workoutsCount / 1) * 100)),
    },
    {
      id: 'rest-day-pro',
      title: 'Smart Recovery Pro',
      description: 'Log 2 planned rest, stretch, or sleep check-in actions (rest days count!).',
      category: 'recovery',
      earned: recoveryCount >= 2,
      progressText: `${Math.min(2, recoveryCount)} / 2 recovery days`,
      progressPercent: Math.min(100, Math.round((recoveryCount / 2) * 100)),
    },
    {
      id: 'route-explorer',
      title: '10 km Route Explorer',
      description: 'Cover 10 km across hiking, running, walking, or cycling.',
      category: 'outdoor',
      earned: routesDistanceKm >= 10,
      progressText: `${Math.min(10, Number(routesDistanceKm.toFixed(1)))} / 10 km`,
      progressPercent: Math.min(100, Math.round((routesDistanceKm / 10) * 100)),
    },
    {
      id: 'momentum-builder',
      title: '7-Day Balanced Streak',
      description: 'Maintain 7 days of balanced training and planned recovery.',
      category: 'consistency',
      earned: streakDays >= 7,
      progressText: `${Math.min(7, streakDays)} / 7 days`,
      progressPercent: Math.min(100, Math.round((streakDays / 7) * 100)),
    },
  ];
}

export function computeChallengeProgressForMember(params: {
  challenge: ChallengeItem;
  profileKey: ProfileKey;
  workouts: readonly LoggedWorkout[];
  trailSessions: readonly TrailSession[];
  recoveryLogs: readonly RecoveryLogEntry[];
  dailySteps: readonly DailyStepEntry[];
}): { current: number; pct: number; completed: boolean } {
  const { challenge, profileKey, workouts, trailSessions, recoveryLogs, dailySteps } = params;
  const inWindow = (iso: string) => iso >= challenge.startDate && iso <= challenge.endDate;

  let current = 0;
  if (challenge.metric === 'workouts') {
    current = workouts.filter((w) => w.profileKey === profileKey && inWindow(w.loggedDate)).length;
  } else if (challenge.metric === 'distance_km') {
    current = Number(
      trailSessions
        .filter((t) => t.profileKey === profileKey && inWindow(t.loggedDate))
        .reduce((sum, t) => sum + (t.distanceKm || 0), 0)
        .toFixed(1),
    );
  } else if (challenge.metric === 'recovery_days') {
    const days = new Set(
      recoveryLogs
        .filter((r) => r.profileKey === profileKey && inWindow(r.loggedDate))
        .map((r) => r.loggedDate),
    );
    current = days.size;
  } else if (challenge.metric === 'steps') {
    current = dailySteps
      .filter((s) => s.profileKey === profileKey && inWindow(s.loggedDate))
      .reduce((sum, s) => sum + s.steps, 0);
  }

  const target = Math.max(1, challenge.targetValue);
  const pct = Math.min(100, Math.round((current / target) * 100));
  return { current, pct, completed: current >= target };
}

/* ============================================================================
 * ADAPTIVE PROGRAMME RECOMMENDATIONS (§31 — User-Reviewed, Never Silent)
 * ============================================================================ */

export interface AdaptiveTrainingRecommendation {
  id: string;
  exerciseId: string;
  exerciseName: string;
  currentLoadKg: number;
  proposedLoadKg: number;
  proposedReps: string;
  rationale: string;
  direction: 'increase' | 'hold' | 'deload';
}

export function buildAdaptiveTrainingRecommendations(params: {
  exerciseHistory: Record<string, ExercisePerformanceRecord>;
  recentRecoveryLogs: readonly RecoveryLogEntry[];
  goalText: string;
}): AdaptiveTrainingRecommendation[] {
  const { exerciseHistory, recentRecoveryLogs, goalText } = params;
  const latestReadiness = recentRecoveryLogs
    .map((r) => r.readinessScore)
    .filter((v): v is number => typeof v === 'number')
    .slice(-1)[0];
  const lowReadiness = typeof latestReadiness === 'number' && latestReadiness <= 2;

  const recs: AdaptiveTrainingRecommendation[] = [];

  for (const [exerciseId, perf] of Object.entries(exerciseHistory)) {
    if (!perf || !Number.isFinite(perf.weightKg) || perf.weightKg <= 0) continue;

    if (lowReadiness && (perf.effort === 'Hard' || perf.effort === 'Max')) {
      const deloadKg = Math.max(2.5, Math.round((perf.weightKg * 0.9) / 2.5) * 2.5);
      recs.push({
        id: `adapt-${exerciseId}-deload`,
        exerciseId,
        exerciseName: perf.exerciseName,
        currentLoadKg: perf.weightKg,
        proposedLoadKg: deloadKg,
        proposedReps: `${Math.max(6, perf.reps)}`,
        rationale:
          'Recent readiness check-in was low after a hard set. A 10% technique-focused reduction protects recovery (ACSM guidance).',
        direction: 'deload',
      });
    } else if (perf.effort === 'Easy' || perf.effort === 'Solid') {
      const step = perf.effort === 'Easy' ? 5 : 2.5;
      const nextKg = Number((perf.weightKg + step).toFixed(2));
      recs.push({
        id: `adapt-${exerciseId}-inc`,
        exerciseId,
        exerciseName: perf.exerciseName,
        currentLoadKg: perf.weightKg,
        proposedLoadKg: nextKg,
        proposedReps: goalText.toLowerCase().includes('strong') ? '6-8' : '8-10',
        rationale: `Last logged ${perf.weightKg} kg × ${perf.reps} (${perf.effort}). A +${step} kg step keeps progressive overload steady.`,
        direction: 'increase',
      });
    }
  }

  return recs.slice(0, 4);
}

/* ============================================================================
 * PERSONAL GOAL PROGRESS EVALUATOR (§18)
 * ============================================================================ */

export function evaluatePersonalGoalProgress(params: {
  goal: PersonalGoalItem;
  summary7d: UnifiedReportPeriodSummary;
  profile: HouseholdProfile;
}): { currentValue: number; pct: number; nextAction: string } {
  const { goal, summary7d, profile } = params;

  let currentValue = goal.baselineValue;
  let nextAction = 'Log your next session to keep building momentum.';

  if (goal.category === 'training') {
    currentValue = summary7d.workoutsCount;
    const rem = Math.max(0, goal.targetValue - currentValue);
    nextAction =
      rem === 0
        ? 'Weekly training target met — schedule a planned recovery day or review target.'
        : `${rem} more workout${rem === 1 ? '' : 's'} this week to hit your target.`;
  } else if (goal.category === 'cardio') {
    currentValue = summary7d.routesDistanceKm;
    const rem = Math.max(0, Number((goal.targetValue - currentValue).toFixed(1)));
    nextAction =
      rem === 0
        ? 'Distance target achieved! Consider a gentle progression next week.'
        : `${rem} km remaining this week in Routes.`;
  } else if (goal.category === 'recovery') {
    currentValue = summary7d.recoveryActionsCount;
    nextAction =
      currentValue >= goal.targetValue
        ? 'Recovery goal met — your streak and readiness are protected.'
        : 'Log a mobility stretch, easy walk, or sleep check-in on your rest day.';
  } else if (goal.category === 'nutrition') {
    currentValue = summary7d.avgDailyProteinG ?? 0;
    nextAction =
      currentValue >= goal.targetValue
        ? 'Average protein is right on target.'
        : `Aim for ~${Math.max(10, goal.targetValue - currentValue)} g more protein across meals.`;
  } else if (goal.category === 'body') {
    currentValue = summary7d.latestWeightKg ?? profile.bodyWeightKg ?? goal.baselineValue;
    nextAction = 'Log weekly morning body weight under similar conditions for clean trend tracking.';
  }

  const target = Math.max(1, goal.targetValue);
  const pct =
    goal.category === 'body' && goal.targetValue < goal.baselineValue
      ? Math.max(
          0,
          Math.min(
            100,
            Math.round(
              ((goal.baselineValue - currentValue) /
                Math.max(0.5, goal.baselineValue - goal.targetValue)) *
                100,
            ),
          ),
        )
      : Math.max(0, Math.min(100, Math.round((currentValue / target) * 100)));

  return { currentValue, pct, nextAction };
}
