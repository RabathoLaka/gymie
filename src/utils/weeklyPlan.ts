import type { ProfileKey, WorkoutPlanDay } from '../types/gymie';

export type WeeklyPlanByProfile = Record<ProfileKey, WorkoutPlanDay[]>;

export function cloneWeeklyPlans(plans: WeeklyPlanByProfile): WeeklyPlanByProfile {
  return {
    male: plans.male.map((d) => ({ ...d, exerciseIds: [...d.exerciseIds] })),
    female: plans.female.map((d) => ({ ...d, exerciseIds: [...d.exerciseIds] })),
  };
}

export function mergeSavedWeeklyPlans(
  defaults: WeeklyPlanByProfile,
  saved?: Partial<WeeklyPlanByProfile> | null,
): WeeklyPlanByProfile {
  const base = cloneWeeklyPlans(defaults);
  if (!saved) return base;

  for (const key of ['male', 'female'] as const) {
    const candidate = saved[key];
    if (!Array.isArray(candidate) || candidate.length !== 7) continue;
    base[key] = base[key].map((defDay, idx) => {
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
  const targetList = next[profileKey];
  if (dayIndex < 0 || dayIndex >= targetList.length) return next;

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
  next[profileKey] = defaults[profileKey].map((d) => ({ ...d, exerciseIds: [...d.exerciseIds] }));
  return next;
}
