import test from 'node:test';
import assert from 'node:assert/strict';
import { WEEKLY_PLAN_BY_PROFILE } from '../data/gymieData';
import {
  mergeSavedWeeklyPlans,
  resetProfileWeeklyPlan,
  updateWeeklyPlanDay,
} from './weeklyPlan';

test('updateWeeklyPlanDay edits one partner day without mutating defaults or the other partner', () => {
  const updated = updateWeeklyPlanDay(WEEKLY_PLAN_BY_PROFILE, 'male', 0, {
    title: 'Fixture plan 0',
    durationMin: 60,
    exerciseIds: ['bb-bench', 'lat-pulldown', 'db-row'],
  });

  assert.equal(updated.male[0].title, 'Fixture plan 0');
  assert.equal(updated.male[0].durationMin, 60);
  assert.deepEqual(updated.male[0].exerciseIds, ['bb-bench', 'lat-pulldown', 'db-row']);
  assert.notEqual(WEEKLY_PLAN_BY_PROFILE.male[0].title, 'Fixture plan 0');
  assert.deepEqual(updated.female[0], WEEKLY_PLAN_BY_PROFILE.female[0]);
});

test('mergeSavedWeeklyPlans safely hydrates custom plans and guards invalid empty exercise arrays', () => {
  const saved = updateWeeklyPlanDay(WEEKLY_PLAN_BY_PROFILE, 'female', 2, {
    title: 'Fixture plan 1',
    exerciseIds: ['cycling-sprint', 'ex-6', 'calf-extension'],
  });
  saved.female[0].exerciseIds = []; // corrupted empty array should fall back to default

  const hydrated = mergeSavedWeeklyPlans(WEEKLY_PLAN_BY_PROFILE, saved);
  assert.equal(hydrated.female[2].title, 'Fixture plan 1');
  assert.deepEqual(hydrated.female[2].exerciseIds, ['cycling-sprint', 'ex-6', 'calf-extension']);
  assert.deepEqual(hydrated.female[0].exerciseIds, WEEKLY_PLAN_BY_PROFILE.female[0].exerciseIds);
});

test('resetProfileWeeklyPlan restores only the selected partner split', () => {
  let plans = updateWeeklyPlanDay(WEEKLY_PLAN_BY_PROFILE, 'male', 1, { title: 'Fixture plan 2' });
  plans = updateWeeklyPlanDay(plans, 'female', 1, { title: 'Fixture plan 3' });

  const resetMale = resetProfileWeeklyPlan(plans, WEEKLY_PLAN_BY_PROFILE, 'male');
  assert.equal(resetMale.male[1].title, WEEKLY_PLAN_BY_PROFILE.male[1].title);
  assert.equal(resetMale.female[1].title, 'Fixture plan 3');
});
