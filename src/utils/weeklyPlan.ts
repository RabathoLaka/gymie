import type { ProfileKey, WorkoutPlanDay } from '../types/gymie';

export type WeeklyPlanByProfile = Record<string, WorkoutPlanDay[]>;

export function cloneWeeklyPlans(plans: WeeklyPlanByProfile): WeeklyPlanByProfile {
  const out: WeeklyPlanByProfile = {};
  for (const [key, days] of Object.entries(plans)) {
    if (Array.isArray(days)) {
      out[key] = days.map((d) => ({ ...d, exerciseIds: [...d.exerciseIds] }));
    }
  }
  return out;
}

export function getPlanForProfile(
  plans: WeeklyPlanByProfile,
  profileKey: ProfileKey,
  fallbackDays?: WorkoutPlanDay[],
): WorkoutPlanDay[] {
  const direct = plans[profileKey];
  if (Array.isArray(direct) && direct.length === 7) return direct;
  if (fallbackDays && fallbackDays.length === 7) return fallbackDays;
  return plans.male ?? plans.female ?? [];
}

export function mergeSavedWeeklyPlans(
  defaults: WeeklyPlanByProfile,
  saved?: Partial<WeeklyPlanByProfile> | null,
): WeeklyPlanByProfile {
  const base = cloneWeeklyPlans(defaults);
  if (!saved) return base;

  const keys = new Set([...Object.keys(base), ...Object.keys(saved)]);
  for (const key of keys) {
    const candidate = saved[key];
    if (!Array.isArray(candidate) || candidate.length !== 7) continue;
    const refDays = base[key] ?? base.male ?? [];
    if (refDays.length !== 7) continue;
    base[key] = refDays.map((defDay, idx) => {
      const row = candidate[idx];
      if (!row || typeof row !== 'object') return defDay;
      const exerciseIds = Array.isArray(row.exerciseIds)
        ? row.exerciseIds.filter((id): id is string => typeof id === 'string' && id.trim().length > 0)
        : defDay.exerciseIds;
      return {
        ...defDay,
        title: typeof row.title === 'string' && row.title.trim() ? row.title.trim().slice(0, 80) : defDay.title,
        focus: typeof row.focus === 'string' && row.focus.trim() ? row.focus.trim().slice(0, 100) : defDay.focus,
        programTag:
          typeof row.programTag === 'string' && row.programTag.trim()
            ? row.programTag.trim().slice(0, 50)
            : defDay.programTag,
        durationMin:
          typeof row.durationMin === 'number' && Number.isFinite(row.durationMin)
            ? Math.max(10, Math.min(180, Math.round(row.durationMin)))
            : defDay.durationMin,
        isRecovery: typeof row.isRecovery === 'boolean' ? row.isRecovery : defDay.isRecovery,
        exerciseIds: exerciseIds.length > 0 ? exerciseIds : defDay.exerciseIds,
      };
    });
  }

  return base;
}

export function updateWeeklyPlanDay(
  plans: WeeklyPlanByProfile,
  profileKey: ProfileKey,
  dayIndex: number,
  patch: Partial<Pick<WorkoutPlanDay, 'title' | 'focus' | 'durationMin' | 'programTag' | 'isRecovery' | 'exerciseIds'>>,
): WeeklyPlanByProfile {
  const next = cloneWeeklyPlans(plans);
  if (!next[profileKey] && next.male) {
    next[profileKey] = next.male.map((d) => ({ ...d, exerciseIds: [...d.exerciseIds] }));
  }
  const targetList = next[profileKey];
  if (!targetList || dayIndex < 0 || dayIndex >= targetList.length) return next;

  const existing = targetList[dayIndex];
  const cleanedIds =
    patch.exerciseIds !== undefined
      ? patch.exerciseIds.filter((id) => typeof id === 'string' && id.trim().length > 0)
      : existing.exerciseIds;

  targetList[dayIndex] = {
    ...existing,
    title: patch.title !== undefined && patch.title.trim() ? patch.title.trim().slice(0, 80) : existing.title,
    focus: patch.focus !== undefined && patch.focus.trim() ? patch.focus.trim().slice(0, 100) : existing.focus,
    programTag:
      patch.programTag !== undefined && patch.programTag.trim()
        ? patch.programTag.trim().slice(0, 50)
        : existing.programTag,
    durationMin:
      patch.durationMin !== undefined && Number.isFinite(patch.durationMin)
        ? Math.max(10, Math.min(180, Math.round(patch.durationMin)))
        : existing.durationMin,
    isRecovery: patch.isRecovery !== undefined ? patch.isRecovery : existing.isRecovery,
    exerciseIds: cleanedIds.length > 0 ? cleanedIds : existing.exerciseIds,
  };

  return next;
}

export function resetProfileWeeklyPlan(
  plans: WeeklyPlanByProfile,
  defaults: WeeklyPlanByProfile,
  profileKey: ProfileKey,
): WeeklyPlanByProfile {
  const next = cloneWeeklyPlans(plans);
  const fallback = defaults[profileKey] ?? defaults.male ?? [];
  next[profileKey] = fallback.map((d) => ({ ...d, exerciseIds: [...d.exerciseIds] }));
  return next;
}
