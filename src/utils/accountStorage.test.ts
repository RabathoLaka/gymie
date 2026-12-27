import test from 'node:test';
import assert from 'node:assert/strict';
import {allowedKey,storagePrefix,validSnapshot} from './accountStorage';
import {validGoal,progressFor,type GroupRecords,type GroupGoal} from './accountCommunity';
import {parseProfileKey} from './serverValidation';

test('private storage namespacing has distinct keys even for punctuation',()=>{
  assert.notEqual(storagePrefix('a:b'),storagePrefix('a%3Ab'));
  assert.notEqual(storagePrefix('x'),storagePrefix('X'));
});
test('sync accepts specific Gymie data and never credentials or private queues',()=>{
  for (const k of ['gymie_active_route_draft_v2_male','gymie_active_trail_v1_member-3','gymie_active_route_draft_v2','gymie_daily_v1_member-4','gymie_recovery_logs_v1','gymie_active_workout_v1','gymie_meal_plan_v1_male']) assert.ok(allowedKey(k));
  for (const k of ['gymie_sync_queue_v1','gymie_secrets','auth','token','gymie_music_bar_prefs_v1','gymie_v2_state','__proto__']) assert.equal(allowedKey(k),false);
  assert.equal(validSnapshot({gymie_daily_steps_v1:'[]'}),true);
  assert.equal(validSnapshot({gymie_v14_state:'{}'}),false);
  assert.equal(validSnapshot({gymie_v14_state:'broken json'}),false);
  assert.equal(validSnapshot({}),false);
});
test('individual and shared challenge totals count only real records in the selected period',()=>{
  const date=(d:number)=>new Date(Date.UTC(2000,0,d)).toISOString().slice(0,10);
  const rows=Array.from({length:7},(_,i)=>({loggedDate:date(i+1),profileKey:i===3?'female':'male',distanceKm:1}));
  const records={profileKey:'male',workouts:rows,trails:rows,recovery:rows.concat(rows)} as unknown as GroupRecords;
  const goal:GroupGoal={title:'Test',metric:'sessions',target:1,starts:date(2),ends:date(6)};
  assert.equal(validGoal(goal),true);
  assert.equal(validGoal({...goal,ends:date(1)}),false);
  assert.equal(validGoal({...goal,target:-1}),false);
  for(const metric of ['sessions','distance','recovery'] as const){
    assert.equal(progressFor({...goal,metric},records,date(5)),3);
    assert.equal(progressFor({...goal,metric},records,date(7)),4);
  }
});
test('Studio slots remain supported in the authenticated routes',()=>{
  assert.equal(parseProfileKey('member-6'),'member-6');
  assert.equal(parseProfileKey('member-7'),null);
  assert.equal(parseProfileKey('admin'),null);
});

import {healthEntry} from './accountHealth';
test('bridge rejects unavailable or stale samples and distinguishes a measured zero from missing steps',()=>{
  const date = new Date(Date.UTC(2000,0,1)).toISOString().slice(0,10);
  assert.equal(healthEntry({date},'male',date), null);
  assert.equal(healthEntry({date,steps:-1},'male',date), null);
  assert.equal(healthEntry({date,steps:1},'female',''), null);
  assert.equal(healthEntry({date,steps:0},'male',date)?.stepsAvailable, true);
  assert.equal(healthEntry({date,activeCaloriesKcal:0},'female',date)?.stepsAvailable, false);
  assert.equal(healthEntry({date,activeCaloriesKcal:0},'female',date)?.profileKey,'female');
});
