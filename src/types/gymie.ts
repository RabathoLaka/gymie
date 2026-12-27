export type ProfileKey =
  | 'male'
  | 'female'
  | 'member-3'
  | 'member-4'
  | 'member-5'
  | 'member-6';

export type BloodType = 'O' | 'A' | 'B' | 'AB';
export type AppTab = 'home' | 'train' | 'fuel' | 'trails' | 'progress' | 'account';
export type TabId = AppTab;
export type ThemeMode = 'light' | 'dark';

export type ExperienceLevel = 'beginner' | 'intermediate' | 'advanced';
export type EquipmentSetup = 'full_gym' | 'dumbbells' | 'home_bodyweight' | 'kettlebells';
export type GoalPresetId = 'build_muscle' | 'lose_fat' | 'get_stronger' | 'general_fitness';
export type ExerciseDifficulty = 'Beginner' | 'Intermediate' | 'Advanced';
export type ActivityLevel = 'sedentary' | 'light' | 'moderate' | 'active' | 'very_active';
export type MealGoalFitLevel =
  | 'Excellent fit'
  | 'Good fit'
  | 'Partial fit'
  | 'Needs adjustment'
  | 'Outside target';

export interface HouseholdProfile {
  profileKey: ProfileKey;
  name: string;
  goal: string;
  bloodType: BloodType;
  targetCalories: number;
  targetProtein: number;
  targetCarbs: number;
  targetFats: number;
  targetFibre?: number;
  vitalityPoints: number;
  vitalityGoal: number;
  weeklyWorkouts: number;
  weeklyKm: number;
  streakDays: number;
  clubBranch: string;
  clubMemberId: string;
  experienceLevel?: ExperienceLevel;
  equipment?: EquipmentSetup;
  weeklyDaysTarget?: number;
  ageYears?: number;
  heightCm?: number;
  bodyWeightKg?: number;
  sexOption?: 'unspecified' | 'male' | 'female';
  activityLevel?: ActivityLevel;
  isPregnantOrBreastfeeding?: boolean;
}

export interface BodyMetricEntry {
  id: string;
  profileKey: ProfileKey;
  weightKg: number;
  bodyFatPct?: number;
  loggedDate: string;
  note?: string;
}

export interface MealIngredientEntry {
  id: string;
  name: string;
  grams: number;
  caloriesPer100g: number;
  proteinPer100g: number;
  carbsPer100g: number;
  fatsPer100g: number;
  fibrePer100g: number;
}

export interface HydrationLogEntry {
  id: string;
  profileKey: ProfileKey;
  loggedDate: string;
  waterMl: number;
  coffeeCups: number;
  updatedAtIso?: string;
}

export interface RecoveryLogEntry {
  id: string;
  profileKey: ProfileKey;
  loggedDate: string;
  activityType: 'mobility' | 'stretch' | 'sleep_checkin' | 'rest_day' | 'easy_walk';
  label: string;
  durationMin: number;
  sleepHours?: number;
  readinessScore?: number; // 1-5
  pointsAwarded: number;
  notes?: string;
}

export interface ChallengeItem {
  id: string;
  title: string;
  metric: 'workouts' | 'distance_km' | 'recovery_days' | 'steps';
  targetValue: number;
  unit: string;
  startDate: string;
  endDate: string;
  createdByKey: ProfileKey;
  participantKeys: ProfileKey[];
  shareOptInKeys: ProfileKey[];
  rewardBadge: string;
  isShared: boolean;
}

export interface PersonalGoalItem {
  id: string;
  profileKey: ProfileKey;
  category: 'training' | 'cardio' | 'nutrition' | 'recovery' | 'body';
  title: string;
  baselineValue: number;
  targetValue: number;
  unit: string;
  reviewDate: string;
  createdAtIso: string;
}

export interface ScheduledTrainerSession {
  id: string;
  profileKey: ProfileKey;
  trainerRole: 'head_coach' | 'program_architect' | 'physio' | 'nutritionist';
  trainerName: string;
  title: string;
  scheduledDate: string;
  scheduledTime: string;
  durationMin: number;
  status: 'scheduled' | 'completed' | 'cancelled';
  notes?: string;
}

export interface DailyStepEntry {
  stepsAvailable?: boolean;
  profileKey: ProfileKey;
  loggedDate: string;
  steps: number;
  source: 'manual' | 'device_sensor' | 'apple_health_import' | 'health_connect_import' | 'wearable_csv';
  activeCaloriesKcal?: number;
  restingHeartRateBpm?: number;
  sleepHours?: number;
}

export interface ExerciseItem {
  id: string;
  name: string;
  muscleGroup: string;
  equipment: string;
  category:
    | 'Strength'
    | 'Hypertrophy'
    | 'Warm-Up'
    | 'Stretch'
    | 'Conditioning'
    | 'Studio & Classes';
  difficulty?: ExerciseDifficulty;
  defaultSets: number;
  defaultReps: string;
  restSeconds: number;
  cue: string;
  motionType: 'squat' | 'press' | 'hinge' | 'pull' | 'core' | 'cardio' | 'mobility';
  isCustom?: boolean;
}

export interface WorkoutPlanDay {
  dayIndex: number;
  shortDay: string;
  dayName: string;
  title: string;
  focus: string;
  durationMin: number;
  programTag: string;
  isRecovery?: boolean;
  exerciseIds: string[];
}

export interface LoggedWorkout {
  planDayIndex?:number|null;
  cadence?:number;
  setsByExId?:Record<string,import('../utils/workoutSession').ActiveSetRow[]>;
  id: string;
  profileKey: ProfileKey;
  title: string;
  category: string;
  durationMin: number;
  caloriesBurned: number;
  totalVolumeKg: number;
  setsCompleted: number;
  vitalityAwarded: number;
  notes: string;
  loggedDate: string;
  loggedAtIso?: string;
  source?: 'gymie' | 'apple_health' | 'health_connect' | 'garmin' | 'csv';
  heartRateAvgBpm?: number | null;
  exerciseSummaries?: {
    exerciseId: string;
    exerciseName: string;
    weightKg: number;
    reps: number;
    effort: 'Easy' | 'Solid' | 'Hard' | 'Max';
    setsCompleted: number;
    loggedAtIso: string;
  }[];
}

export interface MealCatalogItem {
  id: string;
  name: string;
  brand: string;
  category: 'Everyday Meals' | 'Cafe Smoothies' | 'Goal Smoothies' | 'Quick Snacks';
  calories: number;
  protein: number;
  carbs: number;
  fats: number;
  fibre?: number;
  serving: string;
  barcode?: string;
  focusNote?: string;
}

export interface LoggedMeal {
  id: string;
  profileKey: ProfileKey;
  name: string;
  source: string;
  calories: number;
  protein: number;
  carbs: number;
  fats: number;
  fibre?: number;
  mealSlot: string;
  loggedDate: string;
  loggedAtIso?: string;
  goalFitLabel?: MealGoalFitLevel;
  ingredients?: MealIngredientEntry[];
}

export interface ClubClassItem {
  id: string;
  title: string;
  clubBrand: 'Strength & HIIT' | 'Mind & Body' | 'Combat & Turf';
  branch: string;
  dayOffset: number;
  dayLabel: string;
  timeLabel: string;
  durationMin: number;
  instructor: string;
  pillar: string;
  bookingChannelNote: string;
}

export interface ClubBooking {
  id?: string;
  profileKey: ProfileKey;
  classId: string;
  classTitle: string;
  clubBrand: string;
  dayLabel: string;
  timeLabel: string;
  instructor: string;
  status: 'planned' | 'booked' | 'waitlist';
  updatedAtIso?: string;
}

export interface CoachAgent {
  id: 'thabo' | 'lerato' | 'maya' | 'ndlovu';
  name: string;
  role: string;
  specialty: string;
  greeting: string;
  samplePrompts: string[];
  accentBg: string;
}

export interface JournalArticle {
  id: string;
  category: 'smoothies' | 'recipes' | 'blood_types' | 'gear' | 'walking';
  categoryLabel: string;
  title: string;
  summary: string;
  readTime: string;
  weekLabel: string;
  highlights: string[];
  body: string[];
  macros?: { calories: number; protein: number; carbs: number; fats: number };
}

export interface JhbTrail {
  id: string;
  name: string;
  area: string;
  coords: [number, number];
  routePath: [number, number][];
  distanceKm: number;
  elevationM: number;
  difficulty: 'Easy' | 'Easy-Moderate' | 'Moderate' | 'Challenging';
  zone2Minutes: number;
  parkingNote: string;
  highlights: string;
}

export type TrailActivityType = 'Hike' | 'Run' | 'Walk' | 'Cycle';

export interface TrailSession {
  id: string;
  profileKey: ProfileKey;
  trailId: string;
  trailName: string;
  activityType: TrailActivityType;
  distanceKm: number;
  durationMin: number;
  movingSeconds?: number;
  caloriesBurned: number;
  avgPace: string;
  elevationGainM?: number | null;
  steps?: number | null;
  recordedPoints?: [number, number][];
  loggedDate: string;
  loggedAtIso?: string;
  source?: 'gps' | 'manual';
}

export interface CommunityPhoto {
  id: string;
  profileKey: ProfileKey;
  authorName: string;
  caption: string;
  imageData: string;
  tag: string;
  likes: number;
  createdAt: string;
  createdAtIso?: string;
}

export interface MusicTrack {
  id: string;
  title: string;
  artist: string;
  provider: 'apple' | 'spotify';
  playlistUrl: string;
  embedUrl: string;
  bpm: number;
}
