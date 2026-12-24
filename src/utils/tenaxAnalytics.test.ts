import test from 'node:test';
import assert from 'node:assert/strict';
import { EXERCISES_CATALOG } from '../data/gymieData';
import { getExactExerciseClipId } from './exerciseMedia';
import {
  CURATED_PROGRAM_TEMPLATES,
  countThisWeekLoggedWeekdayIndices,
  computeMuscleGroupSplit,
  computeWorkingWeightSuggestions,
  estimateOneRepMaxKg,
  extractTrackedStrengthExercises,
  scaleMealMacros,
} from './tenaxAnalytics';
import type { LoggedWorkout } from '../types/gymie';
import type { ExercisePerformanceRecord } from './workoutSession';

test('estimateOneRepMaxKg computes Epley 1RM accurately and handles 1-rep lifts', () => {
  assert.equal(estimateOneRepMaxKg(80, 1), 80);
  assert.equal(estimateOneRepMaxKg(60, 10), 80);
  assert.equal(estimateOneRepMaxKg(0, 10), 0);
});

test('computeMuscleGroupSplit returns empty on clean history and accurate buckets on synthetic sets', () => {
  const empty = computeMuscleGroupSplit([], EXERCISES_CATALOG, '90d');
  assert.equal(empty.totalUnits, 0);
  assert.equal(empty.slices.length, 0);

  const clock = Date.UTC(2000, 0, 6);
  const nowIso = new Date(clock).toISOString();
  const exerciseSummaries = ['bb-bench', 'ex-1'].map((exerciseId, index) => ({
    exerciseId, exerciseName: 'Fixture ' + index,
    weightKg: 10 * (index + 1), reps: 3, effort: 'Solid' as const,
    setsCompleted: 4, loggedAtIso: nowIso,
  }));
  const workouts: LoggedWorkout[] = [{
    id: 'fixture', profileKey: 'male', title: 'Fixture', category: 'Fixture',
    durationMin: 0, caloriesBurned: 0, totalVolumeKg: 0, setsCompleted: 8,
    vitalityAwarded: 0, notes: '', loggedDate: nowIso.slice(0, 10),
    loggedAtIso: nowIso, exerciseSummaries,
  }];

  const split = computeMuscleGroupSplit(workouts, EXERCISES_CATALOG, '30d', clock);
  assert.equal(split.totalUnits, 8);
  assert.equal(split.slices.length, 2);
  assert.equal(split.slices.find((s) => s.group === 'Chest')?.percent, 50);
  assert.equal(split.slices.find((s) => s.group === 'Legs')?.percent, 50);

  const curves = extractTrackedStrengthExercises(workouts, '30d', clock);
  assert.equal(curves.length, 2);
  assert.ok(curves.some((c) => c.exerciseId === 'bb-bench' && c.bestEst1RmKg === 11));
});

test('computeWorkingWeightSuggestions proposes +2.5 kg for Solid and +5 kg for Easy lifts only', () => {
  function fixture(index: number, effort: ExercisePerformanceRecord['effort']): ExercisePerformanceRecord {
    return {
      exerciseId: 'fixture-' + index, exerciseName: 'Fixture ' + index,
      weightKg: index * 10, reps: 1, effort, setsCompleted: 1,
      loggedAtIso: new Date(Date.UTC(2000, 0, index)).toISOString(),
    };
  }
  const suggestions = computeWorkingWeightSuggestions({
    'fixture-1': fixture(1, 'Solid'),
    'fixture-2': fixture(2, 'Easy'),
    'fixture-3': fixture(3, 'Max'),
  });

  assert.equal(suggestions.length, 2);
  assert.equal(suggestions[0].exerciseId, 'fixture-2');
  assert.equal(suggestions[0].suggestedKg, 25);
  assert.equal(suggestions[1].exerciseId, 'fixture-1');
  assert.equal(suggestions[1].suggestedKg, 12.5);
});

test('scaleMealMacros scales macros cleanly across portion multipliers', () => {
  const scaled = scaleMealMacros({ calories: 500, protein: 30, carbs: 45, fats: 16 }, 1.5);
  assert.deepEqual(scaled, { calories: 750, protein: 45, carbs: 68, fats: 24 });
});

test('every curated Discover template uses 100% exact Codex MP4 clips', () => {
  for (const tpl of CURATED_PROGRAM_TEMPLATES) {
    assert.ok(tpl.exerciseIds.length === 4);
    for (const id of tpl.exerciseIds) {
      assert.ok(getExactExerciseClipId(id), `Template ${tpl.id} exercise ${id} missing exact Codex clip`);
    }
  }
});


test('doing Monday on Thursday checks off the selected routine, never a standalone circuit', () => {
  const thursday = new Date(2000, 0, 6, 12, 1);
  const workout = {loggedAtIso: new Date(2000, 0, 6, 11).toISOString(), planDayIndex: 0} as LoggedWorkout;
  assert.deepEqual([...countThisWeekLoggedWeekdayIndices([workout, {...workout, planDayIndex:null}], thursday)], [0]);
});
