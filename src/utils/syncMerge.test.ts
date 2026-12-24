import test from 'node:test';
import assert from 'node:assert/strict';
import type { HouseholdProfile, LoggedWorkout, TrailSession } from '../types/gymie';
import { deriveProfileMetricsFromLogs, mergeUniqueRecords, workoutSignature } from './syncMerge';

// Generated unit fixtures on an artificial clock. No user data or actual locations.
const date = (index: number) => new Date(Date.UTC(2000, 0, index)).toISOString().slice(0, 10);
function row(i: number, profileKey: LoggedWorkout['profileKey'] = 'male'): LoggedWorkout {
  return {
    id: 'synthetic-' + i, title: 'Fixture ' + i, category: 'Test', profileKey, notes: '',
    durationMin: 1, caloriesBurned: 0, totalVolumeKg: 0, setsCompleted: 1,
    vitalityAwarded: i, loggedDate: date(i),
  };
}
test('merge preserves local records when cloud is empty or different and removes duplicates', () => {
  const local = [row(1)];
  const other = row(2, 'female');
  assert.deepEqual(mergeUniqueRecords(local, [], workoutSignature), local);
  assert.deepEqual(mergeUniqueRecords(local, [other, row(1)], workoutSignature), [other, row(1)]);
});
test('deriveProfileMetricsFromLogs starts at zero and counts only this profile and week', () => {
  const profile: HouseholdProfile = {
    profileKey: 'male', name: 'Fixture', goal: '', bloodType: 'O',
    targetCalories: 0, targetProtein: 0, targetCarbs: 0, targetFats: 0,
    vitalityPoints: 0, vitalityGoal: 0, weeklyWorkouts: 0, weeklyKm: 0,
    streakDays: 0, clubBranch: '', clubMemberId: '',
  };
  const now = new Date(2000, 0, 8, 12);
  assert.deepEqual(deriveProfileMetricsFromLogs(profile, [], [], now), {
    weeklyWorkouts: 0, weeklyKm: 0, vitalityPoints: 0, streakDays: 0,
  });
  const trail: TrailSession = {
    id: 'fixture', profileKey: profile.profileKey, trailId: 'test', trailName: 'Fixture',
    activityType: 'Walk', distanceKm: 1, durationMin: 30, caloriesBurned: 0,
    avgPace: '', loggedDate: date(6),
  };
  const workouts = [row(1), row(7), row(8), row(9), row(5, 'female')];
  assert.deepEqual(deriveProfileMetricsFromLogs(profile, workouts, [trail, {...trail, loggedDate: date(9)}], now), {
    weeklyWorkouts: 2, weeklyKm: 1, vitalityPoints: 200 + 7 + 8, streakDays: 3,
  });
});
