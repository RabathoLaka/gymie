import type { ProfileKey } from '../types/gymie';

function clampInt(value: unknown, min: number, max: number, fallback: number): number {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.round(n)));
}

function clampFloat(value: unknown, min: number, max: number, fallback: number): number {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Number(Math.min(max, Math.max(min, n)).toFixed(2));
}

function cleanText(value: unknown, maxLen: number, fallback = ''): string {
  if (typeof value !== 'string') return fallback;
  return value.replace(/[\u0000-\u001F\u007F]/g, '').trim().slice(0, maxLen) || fallback;
}

export function parseProfileKey(value: unknown): ProfileKey | null {
  if (typeof value === 'string' && /^(?:male|female|member-[3-6])$/.test(value)) return value as ProfileKey;
  return null;
}

export function parseIsoDate(value: unknown): string {
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value.trim())) {
    return value.trim();
  }
  return new Date().toISOString().slice(0, 10);
}

export function isSafeImageDataOrAsset(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > 4_000_000) return false;
  // Allow raster base64 data URIs (never SVG to prevent script injection)
  if (/^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(trimmed)) {
    return true;
  }
  if (['./assets/community.jpg','./assets/studio.webp','./assets/trail.webp','./assets/food.webp'].includes(trimmed)) return true;
  // Allow relative or local app bundled asset images only
  if (/^\.?\/src\/assets\/images\/[A-Za-z0-9_.-]+\.(jpg|jpeg|png|webp)$/.test(trimmed)) {
    return true;
  }
  return false;
}

export function validateProfilePayload(body: Record<string, unknown>) {
  const name = cleanText(body.name, 40);
  if (!name) return { ok: false as const, error: 'Profile name is required.' };
  const rawBt = typeof body.bloodType === 'string' ? body.bloodType.trim().toUpperCase() : 'O';
  const bloodType = ['O', 'A', 'B', 'AB'].includes(rawBt) ? rawBt : 'O';

  return {
    ok: true as const,
    data: {
      name,
      goal: cleanText(body.goal, 100, 'Strength & Consistency'),
      bloodType,
      targetCalories: clampInt(body.targetCalories, 1000, 6000, 2200),
      targetProtein: clampInt(body.targetProtein, 40, 350, 150),
      targetCarbs: clampInt(body.targetCarbs, 20, 700, 220),
      targetFats: clampInt(body.targetFats, 20, 220, 70),
      vitalityPoints: clampInt(body.vitalityPoints, 0, 50000, 0),
      vitalityGoal: clampInt(body.vitalityGoal, 100, 5000, 900),
      weeklyWorkouts: clampInt(body.weeklyWorkouts, 0, 30, 0),
      weeklyKm: clampFloat(body.weeklyKm, 0, 500, 0),
      streakDays: clampInt(body.streakDays, 0, 3650, 0),
      clubBranch: cleanText(body.clubBranch, 80, ''),
      clubMemberId: cleanText(body.clubMemberId, 40, ''),
    },
  };
}

export function validateWorkoutPayload(body: Record<string, unknown>) {
  const profileKey = parseProfileKey(body.profileKey);
  const title = cleanText(body.title, 120);
  if (!profileKey) return { ok: false as const, error: 'Valid profileKey is required.' };
  if (!title) return { ok: false as const, error: 'Workout title is required.' };

  return {
    ok: true as const,
    data: {
      profileKey,
      title,
      category: cleanText(body.category, 60, 'Strength'),
      durationMin: clampInt(body.durationMin, 1, 480, 30),
      caloriesBurned: clampInt(body.caloriesBurned, 0, 5000, 0),
      totalVolumeKg: clampInt(body.totalVolumeKg, 0, 250000, 0),
      setsCompleted: clampInt(body.setsCompleted, 0, 200, 0),
      vitalityAwarded: clampInt(body.vitalityAwarded, 0, 500, 0),
      notes: cleanText(body.notes, 500, ''),
      loggedDate: parseIsoDate(body.loggedDate),
    },
  };
}

export function validateMealPayload(body: Record<string, unknown>) {
  const profileKey = parseProfileKey(body.profileKey);
  const name = cleanText(body.name, 120);
  if (!profileKey) return { ok: false as const, error: 'Valid profileKey is required.' };
  if (!name) return { ok: false as const, error: 'Meal name is required.' };

  return {
    ok: true as const,
    data: {
      profileKey,
      name,
      source: cleanText(body.source, 60, 'Counter'),
      calories: clampInt(body.calories, 0, 5000, 0),
      protein: clampInt(body.protein, 0, 300, 0),
      carbs: clampInt(body.carbs, 0, 600, 0),
      fats: clampInt(body.fats, 0, 250, 0),
      mealSlot: cleanText(body.mealSlot, 40, 'Meal'),
      loggedDate: parseIsoDate(body.loggedDate),
    },
  };
}

export function validateClubPlanPayload(body: Record<string, unknown>) {
  const profileKey = parseProfileKey(body.profileKey);
  const classId = cleanText(body.classId, 40);
  const classTitle = cleanText(body.classTitle, 100);
  if (!profileKey || !classId || !classTitle) {
    return { ok: false as const, error: 'profileKey, classId, and classTitle are required.' };
  }
  const rawStatus = typeof body.status === 'string' ? body.status : 'planned';
  const status = ['planned', 'booked', 'waitlist'].includes(rawStatus) ? rawStatus : 'planned';

  return {
    ok: true as const,
    data: {
      profileKey,
      classId,
      classTitle,
      clubBrand: cleanText(body.clubBrand, 60, 'Virgin Active'),
      dayLabel: cleanText(body.dayLabel, 40, 'Today'),
      timeLabel: cleanText(body.timeLabel, 20, '06:00'),
      instructor: cleanText(body.instructor, 60, 'Club Instructor'),
      status,
    },
  };
}

export function validateCustomExercisePayload(body: Record<string, unknown>) {
  const name = cleanText(body.name, 90);
  if (!name) return { ok: false as const, error: 'Exercise name is required.' };

  return {
    ok: true as const,
    data: {
      name,
      muscleGroup: cleanText(body.muscleGroup, 60, 'Full Body'),
      equipment: cleanText(body.equipment, 60, 'Bodyweight'),
      category: cleanText(body.category, 40, 'Strength'),
      defaultSets: clampInt(body.defaultSets, 1, 12, 4),
      defaultReps: cleanText(body.defaultReps, 24, '10-12'),
      cue: cleanText(body.cue, 240, 'Control the eccentric tempo and brace steadily.'),
    },
  };
}

export function validateTrailSessionPayload(body: Record<string, unknown>) {
  const profileKey = parseProfileKey(body.profileKey);
  const trailId = cleanText(body.trailId, 60);
  const trailName = cleanText(body.trailName, 100);
  if (!profileKey || !trailId || !trailName) {
    return { ok: false as const, error: 'profileKey, trailId, and trailName are required.' };
  }
  const rawActivity = typeof body.activityType === 'string' ? body.activityType : 'Walk';
  const activityType = ['Walk', 'Run', 'Hike', 'Cycle'].includes(rawActivity) ? rawActivity : 'Walk';

  return {
    ok: true as const,
    data: {
      profileKey,
      trailId,
      trailName,
      activityType,
      distanceKm: clampFloat(body.distanceKm, 0, 200, 0),
      durationMin: clampInt(body.durationMin, 1, 960, 1),
      caloriesBurned: clampInt(body.caloriesBurned, 0, 8000, 0),
      avgPace: cleanText(body.avgPace, 24, '0:00 /km'),
      loggedDate: parseIsoDate(body.loggedDate),
    },
  };
}

export function validateBarcode(rawCode: unknown): string | null {
  const code = String(rawCode ?? '').replace(/[^0-9]/g, '');
  if (code.length < 6 || code.length > 14) return null;
  return code;
}
