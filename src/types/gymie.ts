export type ProfileKey = 'male' | 'female';
export type BloodType = 'O' | 'A' | 'B' | 'AB';
export type AppTab = 'home' | 'train' | 'fuel' | 'trails' | 'progress';
export type ThemeMode = 'light' | 'dark';

export interface HouseholdProfile {
  profileKey: ProfileKey;
  name: string;
  goal: string;
  bloodType: BloodType;
  targetCalories: number;
  targetProtein: number;
  targetCarbs: number;
  targetFats: number;
  vitalityPoints: number;
  vitalityGoal: number;
  weeklyWorkouts: number;
  weeklyKm: number;
  streakDays: number;
  clubBranch: string;
  clubMemberId: string;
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
    | 'Elemental Fire'
    | 'Elemental Wind'
    | 'Elemental Earth'
    | 'Elemental Water'
    | 'Virgin Active';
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
  planDayIndex?: number | null;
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
  category: 'SA Meals' | 'Kauai Smoothies' | 'Goal Smoothies' | 'Quick Snacks';
  calories: number;
  protein: number;
  carbs: number;
  fats: number;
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
  mealSlot: string;
  loggedDate: string;
  loggedAtIso?: string;
}

export interface ClubClassItem {
  id: string;
  title: string;
  clubBrand: 'Virgin Active' | 'Planet Fitness';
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

export interface TrailSession {
  id: string;
  profileKey: ProfileKey;
  trailId: string;
  trailName: string;
  activityType: 'Walk' | 'Run' | 'Hike';
  distanceKm: number;
  durationMin: number;
  caloriesBurned: number;
  avgPace: string;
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
