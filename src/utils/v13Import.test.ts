import test from 'node:test';
import assert from 'node:assert/strict';
import { migrateV13, exportGymieBackup, importGymieBackup, recoverLegacyRoute } from './v13Import';
import { getElapsedSessionSeconds, countDraftProgress } from './workoutSession';

function local() {
  const entries = new Map<string, string>();
  return {
    entries, getItem: (k: string) => entries.get(k) ?? null,
    setItem: (k: string, v: string) => { entries.set(k, v); },
    removeItem: (k: string) => { entries.delete(k); },
    read: (k: string) => JSON.parse(entries.get(k) || 'null'),
  };
}
const before = 'gymie_v7_state', after = 'gymie_v14_state', draft = 'gymie_active_workout_v1';
const history = 'gymie_exercise_history_v1';
const daily = 'gymie_daily_v1_female';
// Build the legacy storage shape entirely in memory, using a fixed test clock.
const day = (offset: number) => new Date(Date.UTC(2000, 0, 6 + offset)).toISOString().slice(0, 10);
const date = day(0);
const sampleSet = (w: number, r: number, done = false) => ({w, r, done});
const fixture = JSON.stringify({
  theme: 'dark', activeProfile: 'female', profiles: {
    male: { name: 'Fixture A', history: [{ date, source: 'gps', name: 'Fixture route', km: 1, dur: 6 }] },
    female: {
      name: 'Fixture B', profileSet: true, adaptive: { goal: 'Strength', gym: 'Home' },
      history: [{ date, name: 'Fixture session', dur: 1, sets: 3, vol: 10, exercises: [
        { id: 'bb-squat', sets: [sampleSet(5, 2, true), sampleSet(0, 3, true)] },
        { id: 'pull-up', sets: [{ w: 0, r: 6 }] },
      ] }],
      foodHistory: { [date]: { plate: [{ mealId: 'pap-chicken', qty: 2, mult: .5, mods: ['m-avo'] }] } },
      plate: [{ mealId: 'mine', qty: 1 }], customMeals: [{ id: 'mine', name: 'Fixture food', kcal: 204, p: 11 }],
      foodDate: day(1), bookedClasses: [date + '-tt1'],
      customExercises: [{ id: 'custom-123', name: 'Pull', eq: 'Cable' }],
    },
  },
  communityPhotos: [{ profileId: 'female', img: 'data:image/jpeg;base64,YWJj', caption: 'Fixture' }],
  activeSession: {
    owner: 'female', title: 'Fixture draft', startedAt: 1000, pausedAt: 31000, focusIdx: 1,
    exercises: [
      { id: 'bb-squat', sets: [sampleSet(2.5, 4, true), sampleSet(5, 3)] },
      { id: 'plank', timed: true, sets: [{ w: 0, r: 45 }] },
    ],
  },
  rest: { active: true, until: 47000, total: 30 },
});

test('v13 preserves completed sets, dates, household roles, food portions and resumable timers', () => {
  const db = local();
  db.setItem(before, fixture);
  assert.equal(migrateV13(db).status, 'migrated');
  const state = db.read(after), active = db.read(draft);
  assert.equal(state.theme, 'dark');
  assert.equal(state.profiles.female.clubBranch, 'Home');
  assert.equal(state.activeProfileKey, 'female');
  assert.equal(state.workouts.length, 1);
  assert.equal(state.workouts[0].profileKey, 'female');
  assert.equal(state.workouts[0].totalVolumeKg, 10);
  assert.equal(state.trailSessions[0].avgPace, '6:00 /km');
  assert.equal(state.trailSessions[0].profileKey, 'male');
  assert.equal(state.communityPhotos[0].profileKey, 'female');
  assert.equal(state.meals[0].calories, 204);
  assert.equal(state.meals[1].calories, 780);
  assert.equal(state.meals[1].protein, 48);
  assert.equal(state.bookings[0].status, 'planned');
  assert.equal(state.customExercises[0].name, 'Pull');
  assert.equal(db.read(history).female['ex-1'].completedSets.length, 2);
  assert.equal(db.read(history).female['ex-4'].reps, 6);
  assert.equal(getElapsedSessionSeconds(active), 30);
  assert.equal(active.setsByExId.plank[0].durationSec, 45);
  assert.equal(active.restEndsAtMs, 47000);
  assert.equal(active.profileKey, 'female');
  assert.equal(countDraftProgress(active).totalVolumeKg, 10);
  assert.equal(migrateV13(db).status, 'existing');
  assert.equal(db.getItem(before), fixture);
});

test('v2 fallback, invalid source and failed multi-key write preserve the original data', () => {
  const db = local();
  assert.equal(migrateV13(db).status, 'none');
  db.setItem('gymie_v2_state', 'bad');
  assert.equal(migrateV13(db).status, 'error');
  db.setItem('gymie_v2_state', fixture);
  assert.equal(migrateV13({ ...db, setItem: (key, value) => {
    if (key === history) throw Error('quota');
    db.setItem(key, value);
  } }).status, 'error');
  assert.equal(db.entries.size, 1);
  db.setItem(draft, 'untouched');
  assert.equal(migrateV13(db).status, 'migrated');
  assert.equal(db.getItem(draft), 'untouched');
});

test('portable state restores both accounts without session credentials or uploads', () => {
  const original = local(), target = local();
  original.setItem(before, fixture);
  original.setItem('gymie_sync_queue_v1', 'private');
  original.setItem(daily, JSON.stringify({ minutes: 45, equipment: [], avoid: [], entries: { [date]: { energy: 'Low' } } }));
  migrateV13(original);
  const backup = exportGymieBackup(original);
  assert.ok(!backup.includes('private'));
  importGymieBackup(backup, target);
  assert.equal(migrateV13(target).status, 'existing');
  assert.equal(target.read(after).workouts[0].exerciseSummaries[0].completedSets.length, 2);
  assert.equal(target.read(draft).setsByExId.plank[0].durationSec, 45);
  assert.equal(target.read(daily).entries[date].energy, 'Low');
  target.setItem(daily, JSON.stringify({ minutes: 15, equipment: [], avoid: [], entries: { [date]: { energy: 'High' } } }));
  const state = target.read(after);
  state.profiles.female.name = 'Existing';
  target.setItem(after, JSON.stringify(state));
  assert.match(importGymieBackup(backup, target), /Added 0.*skipped/);
  assert.equal(target.read(after).profiles.female.name, 'Existing');
  assert.equal(target.read(daily).entries[date].energy, 'High');
});

test('malformed role, remote photo, invalid draft and unsafe keys fail without writing', () => {
  const db = local(), target = local();
  db.setItem(before, fixture);
  migrateV13(db);
  const raw = exportGymieBackup(db);
  for (const bad of [raw.replace('"profileKey":"female"', '"profileKey":"guest"'),
    raw.replace('data:image/jpeg;base64,YWJj','https://invalid.test/photo'),
    raw.replace('"currentExIndex":1','"currentExIndex":29'), raw.replace('"history"', '"__proto__"')]) {
    assert.throws(() => importGymieBackup(bad, target));
    assert.equal(target.entries.size, 0);
  }
});

test('storage-keyed Studio import preserves roles and detaches numeric foreign cloud IDs', () => {
  const db = local(), target = local();
  db.setItem(before, fixture);
  migrateV13(db);
  const original = db.read(after);
  original.meals[0].id = '21';
  importGymieBackup(JSON.stringify({
    [after]: JSON.stringify(original),
    [draft]: db.read(draft),
    gymie_sync_queue_v1: [{ method: 'DELETE' }],
  }), target);
  assert.equal(target.read(after).meals[0].id, 'restored-cloud-21');
  assert.equal(target.read(after).meals[0].profileKey, 'female');
  assert.equal(target.getItem('gymie_sync_queue_v1'), null);
});

const extraKey='member-3';
const accountPrefs='gymie_app_preferences_v1';
const routeKey='gymie_active_route_draft_v2';
const fakeRoute={activityType:'Walk',distanceKm:0,startedAtMs:1,accumulatedPausedMs:0,pausedAtMs:null,points:[{lat:0,lng:0,timestampMs:1}]};
function modern() {
  const db=local();
  db.setItem(before,fixture);
  migrateV13(db);
  const state=db.read(after);
  state.profiles[extraKey]={...state.profiles.female,profileKey:extraKey,name:'Fixture C',targetFibre:8,bodyWeightKg:1};
  state.activeProfileKey=extraKey;
  state.bodyMetrics=[{id:'fixture-metric',weightKg:1,loggedDate:date,profileKey:extraKey}];
  state.workouts[0].setsByExId={'ex-1':db.read(history).female['ex-1'].completedSets};
  db.setItem(after,JSON.stringify(state));
  db.setItem('gymie_meal_plan_v1_'+extraKey,JSON.stringify([{...state.meals[0],profileKey:extraKey,fibre:7,goalFitLabel:'Good fit'}]));
  db.setItem(accountPrefs,JSON.stringify({notificationsEnabled:true,spotifyConnected:true,appleMusicConnected:true,accentId:'ocean',highContrast:true}));
  db.setItem('gymie_daily_steps_v1',JSON.stringify([{loggedDate:date,profileKey:extraKey,steps:0,stepsAvailable:false,source:'device_sensor',sleepHours:1}]));
  db.setItem('gymie_ex_rest_prefs_v1_'+extraKey,JSON.stringify({'Warm-Up/ex-1':42}));
  db.setItem('gymie_coach_memory_v1',JSON.stringify({[extraKey]:[{id:'example',category:'goal',note:'Fixture',createdAtIso:date}]}));
  db.setItem(routeKey,JSON.stringify(fakeRoute));
  return db;
}

test('expanded backup retains new slots, set details, meals and health logs without connections or consent',()=>{
  const original=modern(), target=local();
  const file=exportGymieBackup(original);
  assert.equal(file.includes('notificationsEnabled'),false);
  assert.equal(file.includes('spotifyConnected'),false);
  target.setItem(accountPrefs,JSON.stringify({appleMusicConnected:true,notificationsEnabled:false}));
  importGymieBackup(file,target);
  const state=target.read(after);
  assert.equal(state.profiles[extraKey].targetFibre,8);
  assert.equal(state.bodyMetrics[0].profileKey,extraKey);
  assert.equal(state.workouts[0].setsByExId['ex-1'].length,2);
  assert.equal(target.read('gymie_meal_plan_v1_'+extraKey)[0].fibre,7);
  assert.equal(target.read('gymie_daily_steps_v1')[0].stepsAvailable,false);
  assert.equal(target.read('gymie_ex_rest_prefs_v1_'+extraKey)['Warm-Up/ex-1'],42);
  assert.equal(target.read('gymie_coach_memory_v1')[extraKey].length,1);
  assert.ok(target.read(routeKey+'_'+extraKey).pausedAtMs);
  assert.deepEqual(target.read(accountPrefs),{accentId:'ocean',highContrast:true,appleMusicConnected:true,notificationsEnabled:false});
  assert.match(importGymieBackup(file,target),/Added 0/);
});

test('Studio personal exports merge supporting logs, leave sharing off and preserve existing data',()=>{
  const target=local();
  const dailyLog={profileKey:extraKey,loggedDate:date};
  const data={...modern().read(after),theme:undefined,customExercises:undefined,bookings:undefined,
    hydrationLogs:[{...dailyLog,id:'h',waterMl:1,coffeeCups:0}],
    recoveryLogs:[{...dailyLog,id:'r',activityType:'rest_day',label:'Fixture',durationMin:1,pointsAwarded:0}],
    dailySteps:[{...dailyLog,steps:4,source:'manual'}],
    personalGoals:[{profileKey:extraKey,id:'g',category:'cardio',title:'Fixture',baselineValue:0,targetValue:1,unit:'km',reviewDate:day(2),createdAtIso:date}],
    scheduledSessions:[{id:'s',profileKey:extraKey,trainerRole:'physio',trainerName:'Fixture',title:'Fixture',durationMin:1,scheduledDate:day(1),scheduledTime:'01:00',status:'scheduled'}],
    challenges:[{id:'c',createdByKey:extraKey,title:'Fixture',metric:'steps',unit:'steps',targetValue:1,startDate:date,endDate:day(2),rewardBadge:'Fixture',participantKeys:[extraKey],shareOptInKeys:[extraKey],isShared:true}],
    preferences:{accentId:'indigo',notificationsEnabled:true}};
  target.setItem('gymie_daily_steps_v1',JSON.stringify([{...dailyLog,steps:1,source:'manual'}]));
  importGymieBackup(JSON.stringify(data),target);
  assert.equal(target.read('gymie_daily_steps_v1')[0].steps,1);
  for(const key of ['hydration_logs','recovery_logs','scheduled_sessions','personal_goals','challenges'])assert.equal(target.read('gymie_'+key+'_v1').length,1);
  assert.equal(target.read('gymie_challenges_v1')[0].isShared,false);
  assert.deepEqual(target.read('gymie_challenges_v1')[0].shareOptInKeys,[]);
  assert.equal(target.read(accountPrefs).notificationsEnabled,undefined);
  assert.match(importGymieBackup(JSON.stringify(data),target),/Added 0/);
  const prior=Array.from(target.entries);
  data.scheduledSessions[0].scheduledTime='25:61';
  assert.throws(()=>importGymieBackup(JSON.stringify(data),target));
  assert.deepEqual(Array.from(target.entries),prior);
});

test('private export reads only working copy and rejects unrelated keys, routes and malformed roles',()=>{
  const original=modern(), target=local();
  const file={format:'gymie-account-15',local:{...Object.fromEntries(original.entries),sync:'yes'},cloud:{extra:true}};
  importGymieBackup(JSON.stringify(file),target);
  assert.equal(target.getItem('sync'),null);
  assert.equal(target.getItem('cloud'),null);
  const bad={...file,local:{...file.local,[routeKey]:{...fakeRoute,points:[{lat:1000,lng:0,timestampMs:1}]}}};
  assert.throws(()=>importGymieBackup(JSON.stringify(bad),target));
  const foreign={...file,local:{...file.local,gymie_daily_steps_v1:[{profileKey:'member-6',loggedDate:date,source:'manual',steps:1}]}};
  assert.throws(()=>importGymieBackup(JSON.stringify(foreign),target));
});

test('old route recovery scopes to the current profile, stays paused and leaves conflicts intact',()=>{
  const original=modern();
  recoverLegacyRoute(original);
  const own=routeKey+'_'+extraKey;
  const saved=original.getItem(own);
  assert.ok(original.read(own).pausedAtMs);
  assert.equal(original.getItem(routeKey),null);
  original.setItem(routeKey,JSON.stringify(fakeRoute));
  assert.throws(()=>recoverLegacyRoute(original));
  assert.equal(original.getItem(own),saved);
  assert.ok(original.getItem(routeKey));
  original.removeItem(own);
  original.setItem(routeKey,JSON.stringify({...fakeRoute,profileKey:'male'}));
  assert.throws(()=>recoverLegacyRoute(original));
  assert.equal(original.getItem(own),null);
});

test('existing records and preferences win while a missing profile is added, quota rollback is atomic',()=>{
  const original=modern(), target=local();
  target.setItem(before,fixture);
  migrateV13(target);
  target.setItem(accountPrefs,JSON.stringify({highContrast:false,accentId:'emerald',spotifyConnected:true}));
  const raw=exportGymieBackup(original);
  const prior=Array.from(target.entries);
  assert.throws(()=>importGymieBackup(raw,{...target,setItem:(k,v)=>{
    if(k==='gymie_daily_steps_v1')throw Error('quota');
    target.setItem(k,v);
  }}));
  assert.deepEqual(Array.from(target.entries),prior);
  importGymieBackup(raw,target);
  assert.equal(target.read(accountPrefs).spotifyConnected,true);
  assert.equal(target.read(accountPrefs).accentId,'emerald');
  assert.equal(target.read(accountPrefs).highContrast,false);
  assert.equal(target.read(after).workouts.length,1);
  assert.equal(target.read(after).profiles[extraKey].name,'Fixture C');
  assert.equal(target.read(after).activeProfileKey,'female');
  assert.equal(target.read(after).bodyMetrics.length,1);
});
