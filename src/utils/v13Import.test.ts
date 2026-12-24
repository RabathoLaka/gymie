import test from 'node:test';
import assert from 'node:assert/strict';
import { migrateV13, exportGymieBackup, importGymieBackup } from './v13Import';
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
