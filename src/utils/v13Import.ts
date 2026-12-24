import { EXERCISES_CATALOG, INITIAL_PROFILES, WEEKLY_PLAN_BY_PROFILE } from '../data/gymieData';
import type {
  ClubBooking, CommunityPhoto, ExerciseItem, HouseholdProfile, LoggedMeal, LoggedWorkout,
  ProfileKey, TrailSession, ThemeMode,
} from '../types/gymie';
import { EXACT_EXERCISE_CLIP_MAP } from './exerciseMedia';
import { readDaily, dailyKey } from './dailyTraining';
import { formatPace } from './fitnessMath';
import { parseProfileKey, isSafeImageDataOrAsset } from './serverValidation';
import { mergeSavedWeeklyPlans, type WeeklyPlanByProfile } from './weeklyPlan';
import { createActiveWorkoutDraft, getLocalIsoDate, type ActiveWorkoutDraft, type ExercisePerformanceRecord } from './workoutSession';
import { SA_MEALS, FOOD_MODS, VA_TIMETABLE } from './v13Foods';

const STATE = 'gymie_v14_state';
const HISTORY = 'gymie_exercise_history_v1';
const DRAFT = 'gymie_active_workout_v1';
const PENDING = 'gymie_restore_draft_v1';
const PREFS = 'gymie_device_prefs_v1';
const OWNERS = ['male', 'female'] as const;
type Store = Pick<Storage, 'setItem' | 'getItem' | 'removeItem'>;
type Row = Record<string, unknown>;
type History = Record<ProfileKey, Record<string, ExercisePerformanceRecord>>;
type Data = {
  profiles: Record<ProfileKey, HouseholdProfile>;
  activeProfileKey: ProfileKey;
  theme: ThemeMode;
  workouts: LoggedWorkout[];
  trailSessions: TrailSession[];
  meals: LoggedMeal[];
  communityPhotos: CommunityPhoto[];
  bookings: ClubBooking[];
  customExercises: ExerciseItem[];
  weeklyPlans?: WeeklyPlanByProfile;
  weeklyPlansCustomized?: boolean;
  weeklyPlansVersion?: number;
};
const isRow = (x: unknown): x is Row => !!x && typeof x === 'object' && !Array.isArray(x);
const row = (x: unknown): Row => isRow(x) ? x : {};
const list = (x: unknown): unknown[] => Array.isArray(x) ? x : [];
const str = (x: unknown, fallback = '') => typeof x === 'string' && x.trim() ? x.trim() : fallback;
const num = (x: unknown, fallback = 0) => typeof x === 'number' && Number.isFinite(x) && x >= 0 ? x : fallback;
const validDay = (x: unknown): x is string =>
  typeof x === 'string' && /^\d{4}-\d\d-\d\d$/.test(x) && Number.isFinite(Date.parse(x)) &&
  new Date(x).toISOString().slice(0, 10) === x;
const safeId = (x: unknown): x is string =>
  typeof x === 'string' && /^[a-zA-Z0-9][a-zA-Z0-9_.:-]{0,127}$/.test(x) && !(x in Object.prototype);

function requireValid(ok: unknown): asserts ok {
  if (!ok) throw new Error('Invalid Gymie data. Check the original file and try again.');
}

function read(raw: string | null): unknown {
  if (raw === null) return undefined;
  try {
    return JSON.parse(raw, (key, value) => {
      requireValid(!['constructor', '__proto__', 'prototype'].includes(key));
      return value;
    });
  } catch {
    throw new Error('Unable to read Gymie data. Your saved data is unchanged.');
  }
}

// Validate every record before writing. Roll back successful writes if a later key exceeds quota.
function write(storage: Store, changes: Map<string, unknown>) {
  const undo = new Map<string, string | null>();
  try {
    for (const [key, value] of changes) {
      const previous = storage.getItem(key);
      storage.setItem(key, JSON.stringify(value));
      undo.set(key, previous);
    }
  } catch {
    for (const [key, previous] of [...undo].reverse()) {
      if (previous === null) storage.removeItem(key);
      else storage.setItem(key, previous);
    }
    throw new Error('There is not enough browser storage. The original Gymie data is unchanged.');
  }
}

// The v13 app calculated targets at render time. Reproduce its last values once.
function oldProfile(key: ProfileKey, p: Row, diet: string): HouseholdProfile {
  const profile = { ...INITIAL_PROFILES[key] };
  const settings = row(p.adaptive);
  profile.name = str(p.name, profile.name);
  profile.goal = str(settings.goal, profile.goal);
  profile.clubBranch = str(p.clubBranch, str(settings.gym, profile.clubBranch));
  profile.clubMemberId = str(p.clubMemberId);
  const blood = str(p.bloodType).replace(/[+-]$/, '');
  if (blood === 'O' || blood === 'A' || blood === 'B' || blood === 'AB') profile.bloodType = blood;
  if (num(p.weightKg) && num(p.heightCm) && num(p.age)) {
    const plans = new Map([
      ['lean', [2.1, .25, -250]], ['mass', [2, .26, 350]], ['if168', [2, .28, -200]],
      ['keto', [1.8, .65, -200]], ['plant', [1.7, .26, 0]],
    ]);
    const [protein, fat, delta] = plans.get(diet) ?? [1.9, .27, 0];
    const bmr = 10 * num(p.weightKg) + 6.25 * num(p.heightCm) - 5 * num(p.age) + (p.sex === 'female' ? -161 : 5);
    const goal = settings.goal === 'Bulking' ? 300 : settings.goal === 'Cutting' ? -350 : 0;
    profile.targetCalories = Math.max(1350, Math.round(bmr * (num(settings.days) >= 5 ? 1.65 : 1.5) + goal + delta));
    profile.targetProtein = Math.round(num(p.weightKg) * protein);
    profile.targetFats = Math.round(profile.targetCalories * fat / 9);
    profile.targetCarbs = diet === 'keto' ? 35 :
      Math.max(80, Math.round((profile.targetCalories - profile.targetProtein * 4 - profile.targetFats * 9) / 4));
  }
  return profile;
}

function addMeals(data: Data, key: ProfileKey, p: Row) {
  const menu = [...SA_MEALS, ...list(p.customMeals).filter(isRow)];
  const days = Object.entries(row(p.foodHistory));
  if (list(p.plate).length) days.push([str(p.foodDate, getLocalIsoDate()), p]);
  for (const [day, meal] of days) {
    if (!validDay(day)) continue;
    for (const item of list(row(meal).plate).filter(isRow)) {
      const base = menu.find(m => m.id === item.mealId);
      if (!base) continue;
      const mods = FOOD_MODS.filter(m => list(item.mods).includes(m.id));
      const total = (field: 'kcal'|'p'|'c'|'f') => Math.round(
        (num(base[field]) * (num(item.mult) || 1) + mods.reduce((sum, m) => sum + m[field], 0)) *
        Math.max(1, num(item.qty)));
      data.meals.push({
        id: 'v13-meal-' + key + '-' + data.meals.length, name: str(base.name, 'Meal'),
        source: 'Gymie v13', profileKey: key, loggedDate: day, mealSlot: str(base.slot, 'Meal'),
        calories: total('kcal'), protein: total('p'), carbs: total('c'), fats: total('f'),
      });
    }
  }
}

const aliases = new Map(Object.entries(EXACT_EXERCISE_CLIP_MAP).map(([newId, oldId]) => [String(oldId), newId]));
const legacyNames = new Map([
  ['leg-press','45° Machine Leg Press'], ['wall-balls','Wall Balls'], ['skierg-row','SkiErg / Rower Sprint'],
  ['standing-hamstring','Standing hamstring stretch'], ['wall-calf-stretch','Wall calf stretch'],
  ['hip-flexor-stretch','Hip flexor stretch'], ['chest-opener','Seated chest opener'],
]);

function identify(item: Row, data: Data): ExerciseItem {
  const id = str(item.id);
  requireValid(safeId(id));
  const found = [...EXERCISES_CATALOG, ...data.customExercises].find(ex => ex.id === (aliases.get(id) ?? id));
  if (found) return found;
  return {
    id, name: str(item.name, legacyNames.get(id) ?? id.replaceAll('-', ' ')), category: 'Strength',
    muscleGroup: str(item.muscle, 'Full body'), equipment: str(item.eq, str(item.equip, 'Other')),
    defaultSets: num(item.sets, 3), defaultReps: String(num(item.reps, 10)),
    cue: str(list(item.cues)[0]), restSeconds: num(item.rest, 60), motionType: 'core', isCustom: true,
  };
}

function addHistory(data: Data, history: History, key: ProfileKey, p: Row) {
  for (const [idx, h] of list(p.history).filter(isRow).entries()) {
    if (!validDay(h.date)) continue;
    const id = 'v13-' + key + '-' + idx;
    const durationMin = num(h.dur, Math.round(num(h.durationSeconds, num(h.elapsed)) / 60));
    const title = str(h.name, 'Workout');
    const activity = title.match(/^(walk|run|hik)/i)?.[1].toLowerCase();
    if (h.source === 'gps' || (activity && num(h.km))) {
      data.trailSessions.push({
        id, profileKey: key, loggedDate: h.date, trailId: 'v13-outdoor', trailName: title,
        activityType: activity === 'run' ? 'Run' : activity === 'hik' ? 'Hike' : 'Walk',
        durationMin, distanceKm: num(h.km), caloriesBurned: num(h.calories),
        avgPace: formatPace(num(h.durationSeconds, durationMin * 60), num(h.km)),
        source: h.source === 'gps' ? 'gps' : 'manual',
      });
      continue;
    }
    const exerciseSummaries: ExercisePerformanceRecord[] = [];
    for (const item of list(h.exercises).filter(isRow)) {
      const sets = list(item.sets).filter(isRow).filter(s => s.done !== false);
      if (!safeId(item.id) || !sets.length) continue;
      const ex = identify(item, data);
      const top = sets.reduce((best, s) => num(s.w) > num(best.w) ||
        (s.w === best.w && num(s.r) > num(best.r)) ? s : best);
      const rec: ExercisePerformanceRecord = {
        exerciseId: ex.id, exerciseName: str(item.name, ex.name), weightKg: num(top.w),
        reps: item.timed ? 0 : num(top.r), durationSec: item.timed ? num(top.r) : undefined,
        completedSets: sets.map(s => ({
          weightKg: num(s.w), reps: item.timed ? 0 : num(s.r), effort: 'Solid', done: true,
          durationSec: item.timed ? num(s.r) : undefined,
        })),
        effort: 'Solid', setsCompleted: sets.length,
        loggedAtIso: h.date + 'T00:00:00.000Z',
      };
      exerciseSummaries.push(rec);
      // A timed warm-up should never seed a working set with seconds as reps.
      if (!history[key][ex.id] || history[key][ex.id].loggedAtIso <= rec.loggedAtIso) {
        history[key][ex.id] = rec;
      }
    }
    data.workouts.push({
      id, profileKey: key, title, category: h.source === 'csv' ? 'Watch' : 'Gymie v13',
      durationMin, loggedDate: h.date, setsCompleted: num(h.sets), totalVolumeKg: num(h.vol),
      caloriesBurned: num(h.calories), vitalityAwarded: 0,
      notes: num(h.km) ? num(h.km) + ' km' : 'Imported from Gymie v13',
      exerciseSummaries,
    });
  }
}

function draftFromV13(data: Data, session: Row, rest: Row): ActiveWorkoutDraft {
  const items = list(session.exercises);
  requireValid(items.length && items.every(isRow));
  const owner = session.owner == null ? data.activeProfileKey : parseProfileKey(session.owner);
  requireValid(owner);
  const now = Date.now();
  const ids = new Set<string>();
  const exercises = items.map((item, idx) => {
    const ex = { ...identify(item, data) };
    if (ids.has(ex.id)) ex.id = 'repeat-' + idx + '-' + ex.id;
    ids.add(ex.id);
    if (item.timed) ex.defaultReps = String(num(row(list(item.sets)[0]).r, 30)) + 's';
    return ex;
  });
  const draft = createActiveWorkoutDraft({
    title: str(session.title, 'Workout'), dayIndex: null, exercises, profileKey: owner,
    lastPerformanceMap: {}, nowMs: now,
  });
  draft.pausedAtMs = num(session.pausedAt) || null;
  draft.startedAtMs = num(session.startedAt) || (draft.pausedAtMs ?? now) - num(session.elapsed) * 1000;
  draft.currentExIndex = Math.min(exercises.length - 1, Math.floor(num(session.focusIdx)));
  for (const [idx, ex] of exercises.entries()) {
    const sets = list(items[idx].sets).filter(isRow);
    if (sets.length) draft.setsByExId[ex.id] = sets.map(s => ({
      weightKg: num(s.w), reps: items[idx].timed ? 0 : Math.max(1, num(s.r)),
      durationSec: items[idx].timed ? num(s.r) : undefined, effort: 'Solid', done: s.done === true,
    }));
  }
  if (rest.active) {
    draft.restEndsAtMs = num(rest.until) || ((draft.pausedAtMs ?? now) + num(rest.sec) * 1000);
    draft.restDurationSec = num(rest.total, num(rest.sec));
  }
  return draft;
}

function convert(source: unknown) {
  const src = row(source), old = row(src.profiles);
  requireValid(isRow(old.male) || isRow(old.female));
  const history: History = { male: {}, female: {} };
  const data: Data = {
    activeProfileKey: parseProfileKey(src.activeProfile) ?? 'male',
    profiles: { male: { ...INITIAL_PROFILES.male }, female: { ...INITIAL_PROFILES.female } },
    theme: src.theme === 'dark' ? 'dark' : 'light',
    meals: [], workouts: [], trailSessions: [], customExercises: [], communityPhotos: [], bookings: [],
  };
  for (const key of OWNERS) {
    const p = row(old[key]);
    data.profiles[key] = oldProfile(key, p, str(src.diet));
    for (const ex of list(p.customExercises).filter(isRow)) {
      if (safeId(ex.id) && ex.id.startsWith('custom-')) data.customExercises.push(identify(ex, data));
    }
    addMeals(data, key, p);
    addHistory(data, history, key, p);
    for (const classId of list(p.bookedClasses)) {
      if (typeof classId !== 'string' || !validDay(classId.slice(0,10))) continue;
      const c = VA_TIMETABLE.find(c => c.id === classId.slice(11));
      if (c) data.bookings.push({
        classId, profileKey: key, classTitle: c.title, dayLabel: classId.slice(0, 10),
        timeLabel: c.time, instructor: c.coach, clubBrand: c.club, status: 'planned',
      });
    }
  }
  for (const photo of list(src.communityPhotos).filter(isRow)) {
    const key = parseProfileKey(photo.profileId);
    if (!key || !isSafeImageDataOrAsset(photo.img)) continue;
    data.communityPhotos.push({
      id: 'v13-photo-' + key + '-' + data.communityPhotos.length, profileKey: key,
      authorName: str(photo.author, data.profiles[key].name), caption: str(photo.caption),
      imageData: photo.img, tag: 'Gymie', likes: 0, createdAt: 'Imported',
    });
  }
  for (const entries of [data.workouts, data.trailSessions, data.meals]) {
    entries.reverse().sort((a, b) => b.loggedDate.localeCompare(a.loggedDate));
  }
  const draft = isRow(src.activeSession) ? draftFromV13(data, src.activeSession, row(src.rest)) : undefined;
  return { data, draft, history, setupDone: !!row(old[data.activeProfileKey]).profileSet };
}

export function migrateV13(store?: Store): { status: 'none'|'existing'|'migrated'|'error'; message: string } {
  try {
    const storage = store ?? window.localStorage;
    const pending = storage.getItem(PENDING);
    if (pending && storage.getItem(DRAFT) === null) {
      storage.setItem(DRAFT, pending);
      storage.removeItem(PENDING);
    }
    if (storage.getItem(STATE) !== null) return { status: 'existing', message: '' };
    const raw = storage.getItem('gymie_v7_state') || storage.getItem('gymie_v2_state');
    if (!raw) return { status: 'none', message: '' };
    const { data, draft, history, setupDone } = convert(read(raw));
    const changes = new Map<string, unknown>([[STATE, data]]);
    if (!storage.getItem(PREFS)) changes.set(PREFS, { setupDone, defaultProfileKey: data.activeProfileKey });
    if (!storage.getItem(HISTORY)) changes.set(HISTORY, history);
    if (draft && !storage.getItem(DRAFT)) changes.set(DRAFT, draft);
    write(storage, changes);
    return { status: 'migrated', message: 'Your Gymie history is on this device. The original v13 data is still saved.' };
  } catch {
    return { status: 'error', message: 'Gymie could not transfer your saved data. Your original records remain on this device. Check available browser storage.' };
  }
}

// Portable JSON for the two origins. Never import a sync queue, backend settings,
// device identity, generated articles or arbitrary localStorage keys from a file.
function fields(item: unknown, text: string, numbers = ''): Row {
  requireValid(isRow(item));
  const clean: Row = {};
  for (const k of text.split(' ').filter(Boolean)) {
    requireValid(typeof item[k] === 'string' && item[k].length <= 10000);
    clean[k] = item[k];
  }
  for (const k of numbers.split(' ').filter(Boolean)) {
    requireValid(num(item[k], -1) >= 0);
    clean[k] = item[k];
  }
  return clean;
}

function records(value: unknown, parse: (entry: Row) => Row): Row[] {
  requireValid(Array.isArray(value));
  return value.map(item => {
    requireValid(isRow(item));
    return parse(item);
  });
}

function owner(item: Row) {
  const profileKey = parseProfileKey(item.profileKey);
  requireValid(profileKey);
  return { profileKey };
}

function identity(item: Row) {
  requireValid(safeId(item.id));
  // A numeric ID belongs to the originating database and cannot identify
  // a row on the receiving device for updates, likes or deletions.
  return { id: /^\d+$/.test(item.id) ? 'restored-cloud-' + item.id : item.id, ...owner(item) };
}

function dated(item: Row) {
  requireValid(validDay(item.loggedDate));
  const stamp = str(item.loggedAtIso);
  return { ...identity(item), loggedDate: item.loggedDate, loggedAtIso: stamp || undefined };
}

function checkedSet(s: Row) {
  requireValid(typeof s.done === 'boolean' && ['Easy','Solid','Hard','Max'].includes(str(s.effort)));
  return {
    ...fields(s, 'effort', 'weightKg reps'), done: s.done, completedAtIso: str(s.completedAtIso) || undefined,
    durationSec: num(s.durationSec) || undefined, distanceM: num(s.distanceM) || undefined,
    workEndsAtSec: num(s.workEndsAtSec) || undefined,
  };
}

function performance(item: unknown) {
  const result = fields(item, 'exerciseId exerciseName effort loggedAtIso', 'weightKg reps setsCompleted');
  requireValid(safeId(result.exerciseId) && ['Easy','Solid','Hard','Max'].includes(str(result.effort)));
  const rec = row(item);
  return {
    ...result, exerciseId: result.exerciseId, targetKg: num(rec.targetKg) || undefined, durationSec: num(rec.durationSec) || undefined,
    distanceM: num(rec.distanceM) || undefined,
    completedSets: rec.completedSets ? records(rec.completedSets, checkedSet) : undefined,
  };
}

function checkedExercise(item: Row) {
  requireValid(safeId(item.id));
  const clean = fields(item, 'id name muscleGroup equipment category defaultReps cue motionType', 'defaultSets restSeconds');
  requireValid(num(clean.defaultSets) <= 100 && num(clean.restSeconds) <= 86400);
  return { ...clean, isCustom: item.isCustom === true };
}

function checkedState(input: unknown): Data {
  const source = row(input), profiles = row(source.profiles);
  requireValid(parseProfileKey(source.activeProfileKey) && (source.theme === 'light' || source.theme === 'dark'));
  const cleanProfiles = Object.fromEntries(OWNERS.map(key => {
    const p = row(profiles[key]);
    requireValid(p.profileKey === key);
    return [key, { ...INITIAL_PROFILES[key], ...fields(p, 'name goal bloodType clubBranch clubMemberId',
      'targetCalories targetProtein targetCarbs targetFats vitalityGoal') }];
  }));
  const data = {
    profiles: cleanProfiles, activeProfileKey: source.activeProfileKey, theme: source.theme,
    workouts: records(source.workouts, w => ({
      planDayIndex: w.planDayIndex === null ? null : (Number.isInteger(w.planDayIndex) ? num(w.planDayIndex) : undefined),
      ...dated(w), ...fields(w, 'title category notes', 'durationMin totalVolumeKg caloriesBurned setsCompleted vitalityAwarded'),
      exerciseSummaries: records(w.exerciseSummaries ?? [], performance),
    })),
    meals: records(source.meals, m => ({ ...dated(m), ...fields(m, 'name source mealSlot', 'calories protein carbs fats') })),
    trailSessions: records(source.trailSessions, t => {
      requireValid(['Walk','Run','Hike'].includes(str(t.activityType)));
      return { ...dated(t), ...fields(t, 'trailId trailName activityType avgPace', 'durationMin distanceKm caloriesBurned'),
        source: t.source === 'gps' ? 'gps' : 'manual' };
    }),
    communityPhotos: records(source.communityPhotos, p => {
      requireValid(isSafeImageDataOrAsset(p.imageData));
      return { ...identity(p), ...fields(p, 'authorName caption tag createdAt', 'likes'), imageData: p.imageData };
    }),
    bookings: records(source.bookings, b => {
      requireValid(['planned','waitlist','booked'].includes(str(b.status)) && safeId(b.classId));
      return { ...owner(b), ...fields(b, 'classId classTitle dayLabel timeLabel instructor clubBrand status') };
    }),
    customExercises: records(source.customExercises, e => {
      requireValid(safeId(e.id) && /^(custom-|cloud-ex-)/.test(e.id));
      return checkedExercise(e);
    }),
    weeklyPlans: mergeSavedWeeklyPlans(WEEKLY_PLAN_BY_PROFILE, row(source.weeklyPlans)),
    weeklyPlansCustomized: source.weeklyPlansCustomized === true,
    weeklyPlansVersion: 2,
  };
  return data as unknown as Data;
}

function checkedDraft(raw: unknown) {
  const d = row(raw);
  const exercises = records(d.exercises, checkedExercise);
  const setsByExId: Row = {};
  requireValid(exercises.length && Number.isInteger(d.currentExIndex) && num(d.currentExIndex, -1) >= 0 &&
    num(d.currentExIndex) < exercises.length);
  for (const ex of exercises) {
    const id = str(ex.id);
    const sets = records(row(d.setsByExId)[id], checkedSet);
    requireValid(sets.length > 0);
    setsByExId[id] = sets;
  }
  return {
    ...owner(d), ...fields(d, 'sessionId title', 'startedAtMs accumulatedPausedMs restDurationSec currentExIndex updatedAtMs'),
    exercises, setsByExId, dayIndex: d.dayIndex === null ? null : num(d.dayIndex),
    pausedAtMs: num(d.pausedAtMs) || null, restEndsAtMs: num(d.restEndsAtMs) || null, lastUndo: null,
  };
}

export function exportGymieBackup(storage: Store = window.localStorage): string {
  const state = read(storage.getItem(STATE));
  requireValid(state);
  return JSON.stringify({
    format: 'gymie-14', state: checkedState(state), history: read(storage.getItem(HISTORY)),
    draft: read(storage.getItem(DRAFT)),
    daily: Object.fromEntries(OWNERS.map(key => [key, readDaily(key, storage)])),
  });
}

const parsed = (x: unknown) => typeof x === 'string' ? read(x) : x;

export function importGymieBackup(json: string, storage: Store = window.localStorage): string {
  requireValid(typeof json === 'string' && json.length <= 15_000_000);
  const source = row(read(json));
  requireValid(source.format === undefined || source.format === 'gymie-14');
  const incoming = checkedState(parsed(source.state ?? source[STATE] ?? source));
  const draft = parsed(source.draft ?? source[DRAFT]);
  const history = row(parsed(source.history ?? source[HISTORY]));
  const local = read(storage.getItem(STATE));
  const changes = new Map<string, unknown>();
  for (const key of OWNERS) {
    const daily = row(source.daily)[key];
    if (!daily) continue;
    requireValid(isRow(daily) && isRow(daily.entries) && Array.isArray(daily.equipment) && Array.isArray(daily.avoid));
    const entries = Object.entries(daily.entries);
    requireValid(entries.every(([date, entry]) => validDay(date) && isRow(entry)));
    const incomingDaily = readDaily(key, { getItem: name => name === dailyKey(key) ? JSON.stringify(daily) : null });
    const saved = storage.getItem(dailyKey(key));
    const current = saved || storage.getItem('gymie_v7_state') || storage.getItem('gymie_v2_state')
      ? readDaily(key, storage) : null;
    changes.set(dailyKey(key), {
      ...(current ?? incomingDaily),
      entries: { ...incomingDaily.entries, ...current?.entries },
    });
  }
  let skippedDraft = false;
  if (draft != null) {
    const checked = checkedDraft(draft);
    skippedDraft = !!(storage.getItem(DRAFT) || storage.getItem(PENDING));
    if (!skippedDraft) changes.set(PENDING, checked);
  }
  const existingHistory = row(read(storage.getItem(HISTORY)));
  for (const key of OWNERS) {
    const current = row(existingHistory[key]);
    for (const [id, rec] of Object.entries(row(history[key]))) {
      const clean = performance(rec);
      requireValid(clean.exerciseId === id);
      if (!Object.hasOwn(current, id)) current[id] = clean;
    }
    existingHistory[key] = current;
  }
  changes.set(HISTORY, existingHistory);
  const collections = ['workouts','meals','trailSessions','bookings','communityPhotos','customExercises'] as const;
  let added = 0;
  if (local !== undefined) {
    const target = row(local);
    checkedState(target);
    // A freshly opened PWA writes defaults before its first setup. Only replace those defaults.
    const empty = !row(read(storage.getItem(PREFS))).setupDone &&
      !storage.getItem(DRAFT) && !target.weeklyPlansCustomized &&
      !storage.getItem('gymie_v7_state') && !storage.getItem('gymie_v2_state') &&
      collections.every(k => !list(target[k]).length) &&
      OWNERS.every(k => row(row(target.profiles)[k]).name === INITIAL_PROFILES[k].name);
    if (!empty) {
      for (const k of collections) {
        const old = list(target[k]);
        const unique = (x: unknown) => {
          if (k === 'bookings') return str(row(x).profileKey) + '/' + str(row(x).classId);
          return str(row(x).id).replace(/^restored-cloud-(\d+)$/, '$1');
        };
        const seen = new Set(old.map(unique));
        const additions = incoming[k].filter(x => {
          if (seen.has(unique(x))) return false;
          seen.add(unique(x));
          return true;
        });
        added += additions.length;
        target[k] = [...additions, ...old];
      }
      changes.set(STATE, target);
    }
  }
  if (!changes.has(STATE)) {
    changes.set(STATE, incoming);
    changes.set(PREFS, { defaultProfileKey: incoming.activeProfileKey, setupDone: true });
    added = collections.reduce((sum, k) => sum + incoming[k].length, 0);
  }
  write(storage, changes);
  return 'Added ' + added + ' records on this device.' +
    (skippedDraft ? ' Your current workout was kept. The backup draft was skipped.' : '');
}
