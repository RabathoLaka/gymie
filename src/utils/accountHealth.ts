import type {DailyStepEntry, ProfileKey} from '../types/gymie';

export function healthEntry(value: unknown, owner: ProfileKey, today: string): DailyStepEntry | null {
  if (!value || typeof value !== 'object') return null;
  const record = value as Record<string,unknown>;
  if (record.date !== today) return null;
  function measured(k: string, max = Number.MAX_SAFE_INTEGER, min = 0) {
    const n = record[k];
    return typeof n === 'number' && Number.isFinite(n) && n >= min && n <= max ? n : undefined;
  }
  const steps = measured('steps');
  const activeCaloriesKcal = measured('activeCaloriesKcal');
  const restingHeartRateBpm = measured('restingHeartRateBpm', 400, 1);
  const sleepHours = measured('sleepHours', 25);
  if ([steps, activeCaloriesKcal, restingHeartRateBpm, sleepHours].every(n => n === undefined)) return null;
  return {
    profileKey:owner, loggedDate:today, source:'apple_health_import',
    steps: Math.round(steps ?? 0), stepsAvailable: steps !== undefined,
    activeCaloriesKcal, restingHeartRateBpm, sleepHours,
  };
}
