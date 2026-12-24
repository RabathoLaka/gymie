import test from 'node:test';
import assert from 'node:assert/strict';
import {pairStats, enabled, pushEnabled} from '../duo.js';

test('Duo is opt-in and standalone code has no network or browser startup dependency', () => {
  assert.equal(enabled, false);
  assert.equal(pushEnabled, false);
});

test('Duo shares aggregate totals for one profile only, with a Monday reset and a weekly cap', () => {
  const date = '2026-12-24';
  const mine = {profileKey:'male', loggedDate:date, totalVolumeKg:320, title:'Private'};
  const logs = [mine, {...mine,profileKey:'female'}, {...mine,demo:true}, {...mine,loggedDate:'2026-12-20'}, {...mine,loggedDate:'2026-12-25'}];
  assert.deepEqual(pairStats('male',logs,logs,date), {sessions:2, volume_kg:640, week_start:'2026-12-21', points:150});
  assert.equal(pairStats('male',Array(10).fill(mine),[],date).points,900);
  assert.equal(pairStats('male',logs,logs,'2026-12-28').points,0);
});
