import test from 'node:test';
import assert from 'node:assert/strict';
import { EXERCISES_CATALOG, WEEKLY_PLAN_BY_PROFILE } from '../data/gymieData';
import { adaptDay, buildCircuit, kit, readDaily, recentWeights } from './dailyTraining';
import { getExactExerciseClipId } from './exerciseMedia';
import { createActiveWorkoutDraft, performanceKey } from './workoutSession';

for (const kind of ['warmup', 'recovery'] as const) {
  test(kind + ' starts five timed movements in five minutes, including four breaks', () => {
    const exercises = buildCircuit(kind, EXERCISES_CATALOG);
    const draft = createActiveWorkoutDraft({
      profileKey: 'male', title: kind, dayIndex: null, exercises, lastPerformanceMap: {},
    });
    assert.equal(draft.exercises.length, 5);
    const clips = draft.exercises.map(e => getExactExerciseClipId(e.id));
    assert.deepEqual(clips, kind === 'warmup'
      ? ['ankle-mobility', 'calf-raise', 'boxing-rounds', 'push-up', 'plank']
      : ['ankle-mobility', null, null, null, null]);
    let seconds = 0;
    for (const [i, ex] of draft.exercises.entries()) {
      const rows = draft.setsByExId[ex.id];
      assert.equal(rows.length, 1);
      assert.equal(rows[0].weightKg, 0);
      assert.equal(rows[0].reps, 0);
      assert.equal(rows[0].durationSec, i ? 30 : 60);
      assert.ok(ex.cue.trim());
      assert.notEqual(performanceKey(ex), ex.id);
      seconds += rows[0].durationSec + (i < 4 ? ex.restSeconds : 0);
    }
    assert.equal(seconds, 300);
  });
}

test('every default weekly movement resolves to an exact demo for either partner', () => {
  for (const plan of Object.values(WEEKLY_PLAN_BY_PROFILE)) {
    assert.equal(plan.length, 7);
    for (const day of plan) {
      for (const id of day.exerciseIds) assert.ok(getExactExerciseClipId(id), day.title + ' ' + id);
    }
  }
});

test('adaptive plan honours equipment and excluded areas without mutating the base plan', () => {
  const day = { ...WEEKLY_PLAN_BY_PROFILE.male[0], exerciseIds: ['bb-bench'] };
  const settings = { equipment: kit, avoid: [], minutes: 30, entries: {} };
  const base = adaptDay(day, EXERCISES_CATALOG, settings);
  assert.equal(base[0].id, 'bb-bench');
  const lighter = adaptDay(day, EXERCISES_CATALOG, settings, 'Low');
  assert.equal(lighter[0].defaultSets, base[0].defaultSets - 1);
  const noKit = adaptDay(day, EXERCISES_CATALOG, { ...settings, equipment: [] });
  assert.equal(noKit[0].id, 'push-up');
  assert.deepEqual(adaptDay(day, EXERCISES_CATALOG, { ...settings, avoid: ['Chest'] }), []);
  assert.deepEqual(day.exerciseIds, ['bb-bench']);
});

test('daily records stay with their owner and only measured weights enter the seven-day trend', () => {
  // Generated boundary cases for an artificial week, with a missing or invalid value.
  const date = (day: number) => new Date(Date.UTC(2000, 0, day)).toISOString().slice(0, 10);
  const entries = Object.fromEntries([1, 2, 3, 7, 8, 9].map(day => [
    date(day), day === 7 ? {} : { weight: day === 3 ? -1 : day },
  ]));
  const store = { getItem: (key: string) => key === 'gymie_daily_v1_female' ? JSON.stringify({ entries }) : null };
  assert.deepEqual(readDaily('male', store).entries, {});
  const daily = readDaily('female', store);
  assert.deepEqual(recentWeights(daily.entries, date(8)), [2, 8].map(day => ({ date: date(day), weight: day })));
});

test('optional 3D matches 34 canonical videos and leaves unsupported variants alone', async () => {
  const { has3D, movementFor } = await import('../components/three/movements');
  const ids = Array.from(new Set(EXERCISES_CATALOG.map(e => getExactExerciseClipId(e.id)).filter(id => id !== null)));
  assert.equal(ids.filter(has3D).length, 34);
  assert.deepEqual(ids.filter(id => !has3D(id)).sort(), ['calf-extension', 'calf-raise']);
  for (const id of ['leg-press', 'wall-balls', 'skierg', 'unknown']) {
    assert.equal(movementFor(id), undefined);
  }
  assert.equal(movementFor('boxing-rounds')?.clip, 'shadow-boxing');
  assert.equal(movementFor('renegade-row')?.clip, 'kettlebell-renegade-rows');
});
