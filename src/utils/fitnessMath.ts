import type { LoggedMeal, ProfileKey } from '../types/gymie';

export interface MacroTotals {
  calories: number;
  protein: number;
  carbs: number;
  fats: number;
}

export function sumMealMacros(meals: Pick<LoggedMeal, 'calories' | 'protein' | 'carbs' | 'fats'>[]): MacroTotals {
  return meals.reduce<MacroTotals>(
    (acc, meal) => ({
      calories: acc.calories + Math.max(0, Math.round(meal.calories)),
      protein: acc.protein + Math.max(0, Math.round(meal.protein)),
      carbs: acc.carbs + Math.max(0, Math.round(meal.carbs)),
      fats: acc.fats + Math.max(0, Math.round(meal.fats)),
    }),
    { calories: 0, protein: 0, carbs: 0, fats: 0 },
  );
}

export interface WeeklyMomentumStatus {
  level: 'Building' | 'Steady' | 'Strong' | 'Peak';
  pct: number;
  summary: string;
}

/**
 * Ownable Gymie Weekly Momentum score grounded in WHO/ACSM weekly movement guidelines
 * (150+ active minutes and 2+ strength sessions per week → 900 weekly target).
 */
export function calculateMomentumAward(
  durationMin: number,
  intensity: 'light' | 'moderate' | 'high',
): number {
  if (durationMin < 15) return 0;
  if (intensity === 'high' && durationMin >= 30) return 300;
  if (durationMin >= 30) return 200;
  return 100;
}

export function getWeeklyMomentumLevel(points: number, goal = 900): WeeklyMomentumStatus {
  const safeGoal = Math.max(100, Math.round(goal));
  const safePoints = Math.max(0, Math.round(points));
  const pct = Math.min(100, Math.round((safePoints / safeGoal) * 100));

  if (safePoints >= safeGoal) {
    return {
      level: 'Peak',
      pct,
      summary: 'Weekly movement goal hit — great consistency.',
    };
  }
  if (pct >= 65) {
    return {
      level: 'Strong',
      pct,
      summary: 'Strong week — one more session reaches your weekly goal.',
    };
  }
  if (pct >= 30) {
    return {
      level: 'Steady',
      pct,
      summary: 'Good rhythm started — keep building through the week.',
    };
  }
  return {
    level: 'Building',
    pct,
    summary: 'Log workouts or brisk walks to build weekly momentum.',
  };
}

/** @deprecated Alias kept for existing storage/API compatibility — use calculateMomentumAward. */
export const calculateVitalityAward = calculateMomentumAward;

export function calculateZone2Range(age: number): { minBpm: number; maxBpm: number; maxHr: number } {
  const safeAge = Math.min(85, Math.max(16, Math.round(age)));
  const maxHr = 220 - safeAge;
  return {
    maxHr,
    minBpm: Math.round(maxHr * 0.6),
    maxBpm: Math.round(maxHr * 0.7),
  };
}

export function calculateTrailCalories(
  activityType: 'Walk' | 'Run' | 'Hike' | 'Cycle',
  distanceKm: number,
  bodyWeightKg: number,
): number {
  const safeDistance = Math.max(0, distanceKm);
  const safeWeight = Math.max(40, bodyWeightKg);
  const factor =
    activityType === 'Run'
      ? 1.03
      : activityType === 'Hike'
        ? 0.85
        : activityType === 'Cycle'
          ? 0.48
          : 0.62;
  return Math.round(safeDistance * safeWeight * factor);
}

export function haversineDistanceKm(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number,
): number {
  const R = 6371;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Number((R * c).toFixed(3));
}

export function formatPace(durationSeconds: number, distanceKm: number): string {
  if (distanceKm < 0.05 || durationSeconds <= 0) return '0:00 /km';
  const secPerKm = Math.round(durationSeconds / distanceKm);
  const mins = Math.floor(secPerKm / 60);
  const secs = secPerKm % 60;
  return `${mins}:${secs.toString().padStart(2, '0')} /km`;
}

export function formatTimer(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
}

export interface ParsedHealthImportRow {
  date: string;
  title: string;
  durationMin: number;
  caloriesBurned: number;
  distanceKm: number;
}

export function parseHealthCsv(csvText: string): ParsedHealthImportRow[] {
  const lines = csvText
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

  if (lines.length < 2) return [];

  const headers = lines[0].toLowerCase().split(',').map((h) => h.trim());
  const dateIdx = headers.findIndex((h) => h.includes('date'));
  const titleIdx = headers.findIndex((h) => h.includes('activity') || h.includes('title') || h.includes('workout'));
  const durIdx = headers.findIndex((h) => h.includes('duration') || h.includes('min'));
  const calIdx = headers.findIndex((h) => h.includes('cal'));
  const distIdx = headers.findIndex((h) => h.includes('dist') || h.includes('km'));

  const rows: ParsedHealthImportRow[] = [];

  for (let i = 1; i < lines.length; i++) {
    const cols = lines[i].split(',').map((c) => c.trim());
    if (cols.length < 2) continue;

    const date = dateIdx >= 0 && cols[dateIdx] ? cols[dateIdx] : new Date().toISOString().slice(0, 10);
    const title = titleIdx >= 0 && cols[titleIdx] ? cols[titleIdx] : 'Imported Session';
    const durationMin = Math.max(10, Math.round(Number(durIdx >= 0 ? cols[durIdx] : 40) || 40));
    const caloriesBurned = Math.max(50, Math.round(Number(calIdx >= 0 ? cols[calIdx] : 300) || 300));
    const distanceKm = Math.max(0, Number(distIdx >= 0 ? cols[distIdx] : 0) || 0);

    rows.push({ date, title, durationMin, caloriesBurned, distanceKm });
  }

  return rows;
}

export function buildIcsReminder(params: {
  title: string;
  location: string;
  description: string;
  startIsoDate: string; // YYYY-MM-DD
  startHour: number;
  startMinute: number;
  durationMin: number;
}): string {
  const cleanDate = params.startIsoDate.replace(/-/g, '');
  const pad = (n: number) => n.toString().padStart(2, '0');
  const startMinutesTotal = params.startHour * 60 + params.startMinute;
  const endMinutesTotal = startMinutesTotal + params.durationMin;
  const endHour = Math.floor(endMinutesTotal / 60) % 24;
  const endMinute = endMinutesTotal % 60;

  const dtStart = `${cleanDate}T${pad(params.startHour)}${pad(params.startMinute)}00`;
  const dtEnd = `${cleanDate}T${pad(endHour)}${pad(endMinute)}00`;
  const uid = `gymie-${cleanDate}-${params.startHour}${params.startMinute}@gymie.local`;

  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Gymie Fitness App//EN',
    'CALSCALE:GREGORIAN',
    'BEGIN:VEVENT',
    `UID:${uid}`,
    `DTSTART:${dtStart}`,
    `DTEND:${dtEnd}`,
    `SUMMARY:${params.title}`,
    `LOCATION:${params.location}`,
    `DESCRIPTION:${params.description}`,
    'BEGIN:VALARM',
    'TRIGGER:-PT30M',
    'ACTION:DISPLAY',
    `DESCRIPTION:Gymie Session Reminder: ${params.title}`,
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR',
  ].join('\r\n');
}

export function getEvidenceNutritionSummary(params: {
  targetCalories: number;
  targetProtein: number;
  goal: string;
}): {
  title: string;
  foodFocus: string;
  trainingSplit: string;
  evidenceNote: string;
} {
  return {
    title: `${params.targetCalories} kcal · ${params.targetProtein} g protein daily target`,
    foodFocus:
      'Build meals around everyday lean protein (chicken, fish, eggs, Greek yoghurt, lean beef or biltong), colourful veg and whole-food carbs timed around workouts.',
    trainingSplit: `Focus: ${params.goal} — pair steady strength training with brisk walks and good sleep.`,
    evidenceNote:
      'Results respond to total daily calories, 1.6–2.2 g/kg protein, daily hydration and foods you enjoy and digest well — not blood type.',
  };
}

export function getDuoLeaderboardScore(params: {
  weeklyWorkouts: number;
  vitalityPoints: number;
  weeklyKm: number;
  streakDays: number;
  profileKey: ProfileKey;
}): number {
  return Math.round(
    params.weeklyWorkouts * 120 +
      params.vitalityPoints * 0.6 +
      params.weeklyKm * 18 +
      params.streakDays * 15,
  );
}
