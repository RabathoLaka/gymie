import type {
  ClubBooking,
  CommunityPhoto,
  ExerciseItem,
  HouseholdProfile,
  LoggedMeal,
  LoggedWorkout,
  ProfileKey,
  TrailSession,
} from '../types/gymie';

export interface QueuedMutation {
  ownerUid?: string;
  id: string;
  endpoint: string;
  method: 'POST' | 'DELETE';
  body?: unknown;
  createdAtIso: string;
}

/**
 * Merges local records with cloud records without ever overwriting unsynced
 * local entries or wiping existing local history when cloud is empty.
 */
export function mergeUniqueRecords<T extends { id?: string }>(
  localItems: T[],
  cloudItems: T[],
  getSignature: (item: T) => string,
): T[] {
  const map = new Map<string, T>();

  // Cloud records come in first as canonical persisted entries
  for (const item of cloudItems) {
    const key = getSignature(item);
    map.set(key, item);
  }

  // Keep any local records not yet present in cloud (e.g. logged offline)
  for (const item of localItems) {
    const key = getSignature(item);
    if (!map.has(key)) {
      map.set(key, item);
    }
  }

  return Array.from(map.values());
}

export function workoutSignature(w: LoggedWorkout): string {
  if (w.id && /^\d+$/.test(w.id)) return `id:${w.id}`;
  return `sig:${w.profileKey}|${w.title}|${w.loggedDate}|${w.durationMin}|${w.setsCompleted}|${w.totalVolumeKg}`;
}

export function mealSignature(m: LoggedMeal): string {
  if (m.id && /^\d+$/.test(m.id)) return `id:${m.id}`;
  return `sig:${m.profileKey}|${m.name}|${m.loggedDate}|${m.calories}|${m.protein}|${m.mealSlot}`;
}

export function bookingSignature(b: ClubBooking): string {
  return `booking:${b.profileKey}|${b.classId}`;
}

export function photoSignature(p: CommunityPhoto): string {
  if (p.id && /^\d+$/.test(p.id)) return `id:${p.id}`;
  return `sig:${p.profileKey}|${p.authorName}|${p.caption}|${p.tag}`;
}

export function trailSignature(t: TrailSession): string {
  if (t.id && /^\d+$/.test(t.id)) return `id:${t.id}`;
  return `sig:${t.profileKey}|${t.trailId}|${t.activityType}|${t.loggedDate}|${t.distanceKm}|${t.durationMin}`;
}

export function customExerciseSignature(e: ExerciseItem): string {
  return `ex:${e.name.trim().toLowerCase()}|${e.category}`;
}

/**
 * Computes honest live profile metrics purely from actual logged workouts & trails.
 * Never fabricates baseline sessions, distance, streaks, or Vitality points.
 */
export function deriveProfileMetricsFromLogs(
  profile: HouseholdProfile,
  workouts: LoggedWorkout[],
  trails: TrailSession[],
  now: Date = new Date(),
  recovery: readonly import('../types/gymie').RecoveryLogEntry[] = [],
): Pick<HouseholdProfile, 'weeklyWorkouts' | 'weeklyKm' | 'vitalityPoints' | 'streakDays'> {
  const cutoff = new Date(now);
  cutoff.setDate(cutoff.getDate() - 6);
  const cutoffIso = `${cutoff.getFullYear()}-${String(cutoff.getMonth() + 1).padStart(2, '0')}-${String(cutoff.getDate()).padStart(2, '0')}`;

  const profileWorkouts = workouts.filter((w) => w.profileKey === profile.profileKey);
  const profileTrails = trails.filter((t) => t.profileKey === profile.profileKey);

  const todayIso = [now.getFullYear(), String(now.getMonth() + 1).padStart(2, '0'), String(now.getDate()).padStart(2, '0')].join('-');
  const withinWeek = ({ loggedDate }: { loggedDate: string }) => loggedDate >= cutoffIso && loggedDate <= todayIso;
  const recentWorkouts = profileWorkouts.filter(withinWeek);
  const recentTrails = profileTrails.filter(withinWeek);

  const weeklyWorkouts = recentWorkouts.length;
  const weeklyKm = Number(
    recentTrails.reduce((sum, s) => sum + Math.max(0, Number(s.distanceKm) || 0), 0).toFixed(2),
  );

  const workoutVitality = recentWorkouts.reduce(
    (sum, w) => sum + Math.max(0, Number(w.vitalityAwarded) || 0),
    0,
  );
  const trailVitality = recentTrails.reduce(
    (sum, t) => sum + (t.durationMin >= 30 ? 200 : t.durationMin >= 15 ? 100 : 0),
    0,
  );
  const rests=recovery.filter(entry=>entry.profileKey===profile.profileKey);
  const vitalityPoints = workoutVitality + trailVitality + rests.filter(withinWeek).reduce((n,r)=>n+Math.max(0,r.pointsAwarded||0),0);

  // Compute consecutive active days streak ending today or yesterday
  const activeDates = new Set<string>([
    ...profileWorkouts.map((w) => w.loggedDate),
    ...profileTrails.map((t) => t.loggedDate),
    ...rests.map(r=>r.loggedDate),
  ]);

  let streakDays = 0;
  const cursor = new Date(now);
  const toIso = (d: Date) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

  if (!activeDates.has(toIso(cursor))) {
    cursor.setDate(cursor.getDate() - 1);
  }

  while (activeDates.has(toIso(cursor))) {
    streakDays += 1;
    cursor.setDate(cursor.getDate() - 1);
  }

  return {
    weeklyWorkouts,
    weeklyKm,
    vitalityPoints,
    streakDays,
  };
}

export function mergeCloudProfile(
  localProfile: HouseholdProfile,
  cloudRow: Partial<HouseholdProfile>,
): HouseholdProfile {
  return {
    ...localProfile,
    name: cloudRow.name?.trim() || localProfile.name,
    goal: cloudRow.goal?.trim() || localProfile.goal,
    bloodType: cloudRow.bloodType ?? localProfile.bloodType,
    targetCalories:
      typeof cloudRow.targetCalories === 'number' && cloudRow.targetCalories > 0
        ? cloudRow.targetCalories
        : localProfile.targetCalories,
    targetProtein:
      typeof cloudRow.targetProtein === 'number' && cloudRow.targetProtein > 0
        ? cloudRow.targetProtein
        : localProfile.targetProtein,
    targetCarbs:
      typeof cloudRow.targetCarbs === 'number' && cloudRow.targetCarbs > 0
        ? cloudRow.targetCarbs
        : localProfile.targetCarbs,
    targetFats:
      typeof cloudRow.targetFats === 'number' && cloudRow.targetFats > 0
        ? cloudRow.targetFats
        : localProfile.targetFats,
    vitalityGoal:
      typeof cloudRow.vitalityGoal === 'number' && cloudRow.vitalityGoal > 0
        ? cloudRow.vitalityGoal
        : localProfile.vitalityGoal,
    clubBranch: cloudRow.clubBranch?.trim() || localProfile.clubBranch,
    clubMemberId:
      typeof cloudRow.clubMemberId === 'string' && cloudRow.clubMemberId.trim()
        ? cloudRow.clubMemberId.trim()
        : localProfile.clubMemberId,
  };
}

export function enqueueMutation(
  queue: QueuedMutation[],
  item: Omit<QueuedMutation, 'id' | 'createdAtIso'>,
  nowIso: string = new Date().toISOString(),
): QueuedMutation[] {
  const next: QueuedMutation = {
    ...item,
    id: `q-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    createdAtIso: nowIso,
  };
  return [...queue, next].slice(-50);
}

export function isSameProfileKey(value: unknown): value is ProfileKey {
  return value === 'male' || value === 'female';
}
