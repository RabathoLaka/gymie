import test from 'node:test';
import assert from 'node:assert/strict';
import { EXERCISES_CATALOG } from '../data/gymieData';
import {
  cycleRestPreset,
  getExerciseFormGuide,
  resolveExerciseRestSeconds,
  setExerciseRestPreference,
} from './exerciseCoaching';

test('per-exercise rest preferences remember custom rest time and clamp safely', () => {
  const bench = EXERCISES_CATALOG.find((e) => e.id === 'bb-bench')!;
  assert.equal(resolveExerciseRestSeconds(bench, {}), 120);

  const updated = setExerciseRestPreference({}, 'bb-bench', 90);
  assert.equal(resolveExerciseRestSeconds(bench, updated), 90);

  const clampedLow = setExerciseRestPreference(updated, 'bb-bench', 5);
  assert.equal(resolveExerciseRestSeconds(bench, clampedLow), 15);

  const clampedHigh = setExerciseRestPreference(updated, 'bb-bench', 999);
  assert.equal(resolveExerciseRestSeconds(bench, clampedHigh), 300);
});

test('cycleRestPreset steps cleanly through rest presets and wraps around', () => {
  assert.equal(cycleRestPreset(30), 45);
  assert.equal(cycleRestPreset(60), 90);
  assert.equal(cycleRestPreset(120), 150);
  assert.equal(cycleRestPreset(150), 30);
});

test('getExerciseFormGuide returns primary/secondary muscles and interactive good-form vs mistake cues', () => {
  const squat = EXERCISES_CATALOG.find((e) => e.id === 'ex-1')!;
  const guide = getExerciseFormGuide(squat);
  assert.equal(guide.primaryMuscles, 'Quadriceps & Glutes');
  assert.match(guide.secondaryMuscles, /Hamstrings.*Calves.*Core/);
  assert.ok(guide.focusCues.length >= 3);
  for (const cue of guide.focusCues) {
    assert.ok(cue.goodForm.length > 10);
    assert.ok(cue.commonMistake.length > 10);
  }
});
