import type {
  EquipmentSetup,
  ExerciseDifficulty,
  ExerciseItem,
  ExperienceLevel,
  GoalPresetId,
  HouseholdProfile,
  LoggedWorkout,
  ProfileKey,
  WorkoutPlanDay,
} from '../types/gymie';
import type { CoachingMemoryItem } from './coachingTeam';
import type { ExercisePerformanceRecord } from './workoutSession';

export const MAX_GROUP_MEMBERS = 6;

export const PROFILE_KEY_SLOTS: readonly ProfileKey[] = [
  'male',
  'female',
  'member-3',
  'member-4',
  'member-5',
  'member-6',
];

export const GOAL_PRESETS: {
  id: GoalPresetId;
  label: string;
  summary: string;
  goalText: string;
}[] = [
  {
    id: 'build_muscle',
    label: 'Build Muscle',
    summary: 'Hypertrophy splits, steady weight progression & higher protein.',
    goalText: 'Build Muscle & Lean Strength',
  },
  {
    id: 'lose_fat',
    label: 'Lose Fat & Tone',
    summary: 'Strength training paired with gentle calorie deficit & brisk walking.',
    goalText: 'Lose Fat & Stay Strong',
  },
  {
    id: 'get_stronger',
    label: 'Get Stronger',
    summary: 'Heavy compound lifts, longer rests & progressive overload.',
    goalText: 'Strength & Personal Bests',
  },
  {
    id: 'general_fitness',
    label: 'General Fitness & Stamina',
    summary: 'Balanced strength, cardio conditioning & everyday energy.',
    goalText: 'All-Round Fitness & Consistency',
  },
];

export const EXPERIENCE_OPTIONS: {
  id: ExperienceLevel;
  label: string;
  summary: string;
}[] = [
  { id: 'beginner', label: 'Beginner', summary: 'New to lifting or getting back into a routine.' },
  { id: 'intermediate', label: 'Intermediate', summary: 'Comfortable with weights and training 3–5×/week.' },
  { id: 'advanced', label: 'Advanced', summary: 'Experienced lifter chasing structured progression.' },
];

export const EQUIPMENT_OPTIONS: {
  id: EquipmentSetup;
  label: string;
  summary: string;
}[] = [
  { id: 'full_gym', label: 'Full Gym', summary: 'Barbells, racks, cables, machines & dumbbells.' },
  { id: 'dumbbells', label: 'Dumbbells & Bench', summary: 'Home or hotel setup with free weights.' },
  { id: 'kettlebells', label: 'Kettlebells & Bands', summary: 'Functional strength & conditioning kit.' },
  { id: 'home_bodyweight', label: 'Bodyweight / Home', summary: 'Minimal space, mat & wall exercises.' },
];

export interface RecommendedSyncSource {
  id: string;
  name: string;
  category: 'Health & Wearables' | 'Outdoor & Cardio' | 'Schedule & AI';
  whyWorthSyncing: string;
  howItWorksInWebApp: string;
  priority: 'Essential' | 'Recommended' | 'Optional';
}

export const RECOMMENDED_APP_SYNCS: RecommendedSyncSource[] = [
  {
    id: 'apple-health',
    name: 'Apple Health (iPhone & Apple Watch)',
    category: 'Health & Wearables',
    whyWorthSyncing:
      'Pulls daily steps, active calories, heart-rate workouts, sleep consistency and bodyweight into one picture.',
    howItWorksInWebApp:
      'Web apps cannot read iOS HealthKit directly for privacy reasons. Export a CSV via Apple Shortcuts or Health Auto Export and upload it in 1 tap below.',
    priority: 'Essential',
  },
  {
    id: 'google-health-connect',
    name: 'Health Connect / Google Fit',
    category: 'Health & Wearables',
    whyWorthSyncing:
      'Syncs Android smartwatch workouts, step counts and resting heart rate alongside gym logs.',
    howItWorksInWebApp:
      'Export workout history as CSV from Google Takeout or Health Sync and import directly here.',
    priority: 'Recommended',
  },
  {
    id: 'garmin-strava',
    name: 'Garmin Connect & Strava',
    category: 'Outdoor & Cardio',
    whyWorthSyncing:
      'Ideal for outdoor runs, hikes, cycling sprints and Zone 2 aerobic tracking alongside gym lifting.',
    howItWorksInWebApp:
      'Export your Garmin or Strava activities CSV and upload under Connected Apps to credit weekly distance and activity points.',
    priority: 'Recommended',
  },
  {
    id: 'smart-scales',
    name: 'Smart Scales (Withings / Renpho / Garmin)',
    category: 'Health & Wearables',
    whyWorthSyncing:
      'Weekly bodyweight trends matter far more than a single day’s scale reading when adjusting food targets.',
    howItWorksInWebApp:
      'Log quick weigh-ins inside Progress > Body Metrics (or import CSV) to see your moving trend.',
    priority: 'Recommended',
  },
  {
    id: 'calendar-ics',
    name: 'Apple Calendar & Google Calendar',
    category: 'Schedule & AI',
    whyWorthSyncing:
      'Booking training sessions into your calendar doubles weekly adherence for busy households and groups.',
    howItWorksInWebApp:
      'Tap .ics on any studio class or planned workout to drop a 30-minute reminder straight into your calendar.',
    priority: 'Recommended',
  },
  {
    id: 'chatgpt',
    name: 'ChatGPT Personal Coach Bridge',
    category: 'Schedule & AI',
    whyWorthSyncing:
      'Use your own ChatGPT account with your real working weights, goals, equipment and joint notes already formatted.',
    howItWorksInWebApp:
      'Tap "Copy for ChatGPT" in the AI Coach drawer anytime to paste your live training summary straight into ChatGPT.',
    priority: 'Optional',
  },
];

export function getNextAvailableProfileKey(
  existingKeys: Iterable<string>,
): ProfileKey | null {
  const taken = new Set(existingKeys);
  for (const slot of PROFILE_KEY_SLOTS) {
    if (!taken.has(slot)) return slot;
  }
  return null;
}

export function recommendNutritionTargets(params: {
  goalId: GoalPresetId;
  bodyWeightKg?: number;
  sexOption?: 'unspecified' | 'male' | 'female';
}): { targetCalories: number; targetProtein: number; targetCarbs: number; targetFats: number } {
  const fallbackWeight =
    params.sexOption === 'male' ? 82 : params.sexOption === 'female' ? 64 : 74;
  const weightKg = Math.min(
    180,
    Math.max(42, Number(params.bodyWeightKg) || fallbackWeight),
  );

  const kcalPerKg =
    params.goalId === 'build_muscle'
      ? 33
      : params.goalId === 'lose_fat'
        ? 25
        : params.goalId === 'get_stronger'
          ? 32
          : 29;

  const proteinPerKg =
    params.goalId === 'lose_fat' ? 2.1 : params.goalId === 'build_muscle' ? 2.0 : 1.8;

  const targetCalories = Math.round((weightKg * kcalPerKg) / 10) * 10;
  const targetProtein = Math.round(weightKg * proteinPerKg);
  const targetFats = Math.round((targetCalories * 0.27) / 9);
  const remainingKcal = Math.max(200, targetCalories - targetProtein * 4 - targetFats * 9);
  const targetCarbs = Math.round(remainingKcal / 4);

  return { targetCalories, targetProtein, targetCarbs, targetFats };
}

export function createGroupMemberProfile(params: {
  profileKey: ProfileKey;
  name: string;
  goalId?: GoalPresetId;
  experienceLevel?: ExperienceLevel;
  equipment?: EquipmentSetup;
  weeklyDaysTarget?: number;
  bodyWeightKg?: number;
  sexOption?: 'unspecified' | 'male' | 'female';
  trainingLocation?: string;
}): HouseholdProfile {
  const goalId = params.goalId ?? 'general_fitness';
  const preset = GOAL_PRESETS.find((g) => g.id === goalId) ?? GOAL_PRESETS[3];
  const targets = recommendNutritionTargets({
    goalId,
    bodyWeightKg: params.bodyWeightKg,
    sexOption: params.sexOption,
  });

  return {
    profileKey: params.profileKey,
    name: params.name.trim().slice(0, 40) || 'Member',
    goal: preset.goalText,
    bloodType: 'O',
    ...targets,
    vitalityPoints: 0,
    vitalityGoal: 900,
    weeklyWorkouts: 0,
    weeklyKm: 0,
    streakDays: 0,
    clubBranch: params.trainingLocation?.trim().slice(0, 60) || 'My Gym',
    clubMemberId: '',
    experienceLevel: params.experienceLevel ?? 'intermediate',
    equipment: params.equipment ?? 'full_gym',
    weeklyDaysTarget: Math.min(6, Math.max(2, Math.round(params.weeklyDaysTarget ?? 4))),
    bodyWeightKg: params.bodyWeightKg,
    sexOption: params.sexOption ?? 'unspecified',
  };
}

/**
 * Generates a tailored 7-day weekly split using 100% Codex 1:1 MP4-backed exercises
 * matched to the person's available equipment, experience, and goal.
 */
export function buildTailoredWeeklyPlan(params: {
  goalId: GoalPresetId;
  experienceLevel: ExperienceLevel;
  equipment: EquipmentSetup;
  weeklyDaysTarget?: number;
}): WorkoutPlanDay[] {
  const { equipment, experienceLevel, goalId } = params;
  const durationBase = experienceLevel === 'beginner' ? 35 : experienceLevel === 'advanced' ? 55 : 45;

  if (equipment === 'home_bodyweight') {
    return [
      { dayIndex: 0, shortDay: 'Mon', dayName: 'Monday', title: 'Push & Core', focus: 'Chest, Shoulders & Abs', durationMin: durationBase, programTag: 'Home Bodyweight', exerciseIds: ['push-up', 'plank', 'box-jump', 'ankle-mobility'] },
      { dayIndex: 1, shortDay: 'Tue', dayName: 'Tuesday', title: 'Lower Body & Balance', focus: 'Legs, Calves & Ankles', durationMin: durationBase, programTag: 'Home Bodyweight', exerciseIds: ['ankle-mobility', 'va-3', 'calf-raise', 'plank'] },
      { dayIndex: 2, shortDay: 'Wed', dayName: 'Wednesday', title: 'Active Recovery', focus: 'Mobility & Light Movement', durationMin: 25, programTag: 'Recovery Day', isRecovery: true, exerciseIds: ['ankle-mobility', 'calf-raise', 'plank'] },
      { dayIndex: 3, shortDay: 'Thu', dayName: 'Thursday', title: 'Full Body Circuit', focus: 'Stamina & Core Control', durationMin: durationBase, programTag: 'Conditioning', exerciseIds: ['push-up', 'box-jump', 'va-3', 'plank'] },
      { dayIndex: 4, shortDay: 'Fri', dayName: 'Friday', title: 'Strength & Tempo', focus: 'Controlled Reps & Stability', durationMin: durationBase, programTag: 'Home Bodyweight', exerciseIds: ['va-3', 'push-up', 'calf-raise', 'plank'] },
      { dayIndex: 5, shortDay: 'Sat', dayName: 'Saturday', title: 'Outdoor Walk or Run', focus: 'Steady Aerobic Base', durationMin: 40, programTag: 'Outdoor Cardio', isRecovery: true, exerciseIds: ['ankle-mobility', 'calf-raise', 'plank'] },
      { dayIndex: 6, shortDay: 'Sun', dayName: 'Sunday', title: 'Mobility & Reset', focus: 'Ankles, Hips & Core', durationMin: 25, programTag: 'Recovery Day', isRecovery: true, exerciseIds: ['ankle-mobility', 'va-3', 'plank'] },
    ];
  }

  if (equipment === 'dumbbells' || equipment === 'kettlebells') {
    const isKb = equipment === 'kettlebells';
    return [
      { dayIndex: 0, shortDay: 'Mon', dayName: 'Monday', title: 'Push Day', focus: 'Chest, Shoulders & Arms', durationMin: durationBase, programTag: isKb ? 'Kettlebell & Free Weights' : 'Dumbbell Strength', exerciseIds: ['db-bench', 'ex-3', 'arnold-press', 'db-lat-raise', 'push-up'] },
      { dayIndex: 1, shortDay: 'Tue', dayName: 'Tuesday', title: 'Leg Day', focus: 'Quads, Glutes & Hamstrings', durationMin: durationBase + 5, programTag: 'Lower Body', exerciseIds: ['ankle-mobility', 'va-3', 'kb-swing', 'calf-raise', 'plank'] },
      { dayIndex: 2, shortDay: 'Wed', dayName: 'Wednesday', title: 'Conditioning & Core', focus: 'Heart Rate & Trunk Stability', durationMin: 35, programTag: 'Conditioning', exerciseIds: ['kb-swing', 'va-7', 'pf-earth', 'push-up', 'plank'] },
      { dayIndex: 3, shortDay: 'Thu', dayName: 'Thursday', title: 'Mobility & Reset', focus: 'Ankles, Tempo & Recovery', durationMin: 30, programTag: 'Recovery Day', isRecovery: true, exerciseIds: ['ankle-mobility', 'va-3', 'calf-raise', 'plank'] },
      { dayIndex: 4, shortDay: 'Fri', dayName: 'Friday', title: 'Pull Day', focus: 'Back, Shoulders & Biceps', durationMin: durationBase, programTag: 'Upper Pull', exerciseIds: ['db-row', 'va-7', 'pf-earth', 'db-curl', 'plank'] },
      { dayIndex: 5, shortDay: 'Sat', dayName: 'Saturday', title: 'Full Body Power', focus: 'Swings, Carries & Conditioning', durationMin: 40, programTag: 'Functional', exerciseIds: ['kb-swing', 'pf-earth', 'db-bench', 'va-3', 'plank'] },
      { dayIndex: 6, shortDay: 'Sun', dayName: 'Sunday', title: 'Active Recovery', focus: 'Easy Movement & Stretch', durationMin: 30, programTag: 'Recovery Day', isRecovery: true, exerciseIds: ['ankle-mobility', 'calf-raise', 'plank'] },
    ];
  }

  // Full gym split tailored to goal
  const legHeadline =
    goalId === 'lose_fat' ? 'Glutes, Legs & Tone' : 'Leg Day';
  return [
    { dayIndex: 0, shortDay: 'Mon', dayName: 'Monday', title: 'Push Day', focus: 'Chest, Shoulders & Triceps', durationMin: durationBase, programTag: 'Upper Push', exerciseIds: ['bb-bench', 'ex-3', 'arnold-press', 'db-lat-raise', 'tricep-push'] },
    { dayIndex: 1, shortDay: 'Tue', dayName: 'Tuesday', title: 'Pull Day', focus: 'Back, Lats & Biceps', durationMin: durationBase, programTag: 'Upper Pull', exerciseIds: ['ex-4', 'lat-pulldown', 'cable-row', 'db-row', 'preacher-curl'] },
    { dayIndex: 2, shortDay: 'Wed', dayName: 'Wednesday', title: 'Conditioning & Core', focus: 'Intervals, Turf & Core', durationMin: 38, programTag: 'Conditioning', exerciseIds: ['kb-swing', 'va-6', 'box-jump', 'cycling-sprint', 'plank'] },
    { dayIndex: 3, shortDay: 'Thu', dayName: 'Thursday', title: legHeadline, focus: 'Quads, Glutes & Hamstrings', durationMin: durationBase + 5, programTag: 'Lower Strength', exerciseIds: ['ankle-mobility', 'ex-1', 'ex-2', 'ex-6', 'leg-ext', 'calf-extension'] },
    { dayIndex: 4, shortDay: 'Fri', dayName: 'Friday', title: 'Upper Day', focus: 'Balanced Chest, Back & Arms', durationMin: durationBase, programTag: 'Upper Hypertrophy', exerciseIds: ['db-bench', 'mach-ohp', 'lat-pulldown', 'pec-deck', 'db-curl', 'tricep-push'] },
    { dayIndex: 5, shortDay: 'Sat', dayName: 'Saturday', title: 'Outdoor & Carry Prep', focus: 'Carries, Glutes & Stamina', durationMin: 45, programTag: 'Functional', exerciseIds: ['ankle-mobility', 'va-3', 'pf-earth', 'glute-kickback', 'calf-raise'] },
    { dayIndex: 6, shortDay: 'Sun', dayName: 'Sunday', title: 'Recovery & Mobility', focus: 'Joint Reset & Light Cardio', durationMin: 30, programTag: 'Recovery Day', isRecovery: true, exerciseIds: ['ankle-mobility', 'va-3', 'cycling-sprint', 'plank'] },
  ];
}

export function inferExerciseDifficulty(ex: ExerciseItem): ExerciseDifficulty {
  if (ex.difficulty) return ex.difficulty;
  const text = `${ex.name} ${ex.equipment} ${ex.category}`.toLowerCase();
  if (/(barbell|deadlift|weighted pull|plyometric|box jump|hyrox|sled|renegade|bulgarian)/.test(text)) {
    return 'Advanced';
  }
  if (/(machine|cable|ankle|stretch|warm-up|plank|calf|pec deck|leg extension|curl|push-up)/.test(text)) {
    return 'Beginner';
  }
  return 'Intermediate';
}

export function inferExerciseDurationMin(ex: ExerciseItem): number {
  const workSec = Math.max(30, ex.defaultSets * 45);
  const restSec = Math.max(0, (ex.defaultSets - 1) * ex.restSeconds);
  return Math.max(3, Math.round((workSec + restSec) / 60));
}

export function detectRegionalContext(): {
  timeZone: string;
  cityHint: string;
  locale: string;
} {
  try {
    const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
    const locale = typeof navigator !== 'undefined' ? navigator.language || 'en-GB' : 'en-GB';
    const rawCity = timeZone.includes('/') ? timeZone.split('/').pop() || '' : '';
    const cityHint = rawCity.replace(/_/g, ' ').trim();
    return { timeZone, cityHint, locale };
  } catch {
    return { timeZone: 'UTC', cityHint: '', locale: 'en-GB' };
  }
}

export function buildChatGptPrompt(params: {
  profile: HouseholdProfile;
  workouts: LoggedWorkout[];
  exerciseHistory: Record<string, ExercisePerformanceRecord>;
  memories: CoachingMemoryItem[];
  todayCalories: number;
  todayProtein: number;
  regionHint?: string;
}): string {
  const { profile, workouts, exerciseHistory, memories, todayCalories, todayProtein, regionHint } =
    params;

  const recent = workouts
    .filter((w) => w.profileKey === profile.profileKey)
    .slice(0, 6)
    .map(
      (w) =>
        `- ${w.loggedDate}: ${w.title} (${w.durationMin} min, ${w.setsCompleted} sets, ${w.totalVolumeKg} kg volume)`,
    );

  const lifts = Object.values(exerciseHistory)
    .filter((r) => r.weightKg > 0)
    .sort((a, b) => Date.parse(b.loggedAtIso) - Date.parse(a.loggedAtIso))
    .slice(0, 8)
    .map((r) => `- ${r.exerciseName}: ${r.weightKg} kg × ${r.reps} reps (${r.effort})`);

  const memLines = memories.slice(0, 10).map((m) => `- [${m.category}] ${m.note}`);

  return [
    `Act as my personal strength, recovery and nutrition coach. Use plain UK English and metric units (kg, km).`,
    ``,
    `My Profile:`,
    `- Name: ${profile.name}`,
    `- Goal: ${profile.goal}`,
    `- Experience: ${profile.experienceLevel ?? 'intermediate'} | Equipment: ${profile.equipment ?? 'full_gym'}`,
    `- Daily food targets: ${profile.targetCalories} kcal, ${profile.targetProtein} g protein`,
    `- Eaten so far today: ${todayCalories} kcal, ${todayProtein} g protein`,
    regionHint ? `- Local area (for supermarket/food ideas): ${regionHint}` : '',
    ``,
    `Recent Workouts:`,
    recent.length > 0 ? recent.join('\n') : '- None logged yet (fresh start).',
    ``,
    `Current Working Weights:`,
    lifts.length > 0 ? lifts.join('\n') : '- Not logged yet.',
    ``,
    `Injuries, Preferences & Notes:`,
    memLines.length > 0 ? memLines.join('\n') : '- None noted.',
    ``,
    `Please review my progress and give me: (1) any weight increases or exercise swaps for my next session, (2) a simple high-protein meal idea using everyday local groceries, and (3) one recovery tip.`,
  ]
    .filter((line) => line !== undefined)
    .join('\n');
}
