import { accountStorage as localStorage } from './accountStorage';
import { APP_PREFS_STORAGE_KEY, DEFAULT_APP_PREFERENCES } from './appPreferences';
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
type History = Record<string, Record<string, ExercisePerformanceRecord>>;
type Data = {
  profiles: Record<string, HouseholdProfile>;
  activeProfileKey: ProfileKey;
  theme: ThemeMode;
  workouts: LoggedWorkout[];
  trailSessions: TrailSession[];
  meals: LoggedMeal[];
  communityPhotos: CommunityPhoto[];
  bookings: ClubBooking[];
  customExercises: ExerciseItem[];
  bodyMetrics?: Row[];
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
    const storage = store ?? localStorage;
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

function optional(item: Row, text = '', numbers = '', flags = ''): Row {
  const present = (names:string) => names.split(' ').filter(k => k && item[k]!=null).join(' ');
  const out = fields(item,present(text),present(numbers));
  for (const key of present(flags).split(' ').filter(Boolean)) {
    requireValid(typeof item[key] === 'boolean');
    out[key] = item[key];
  }
  return out;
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
  requireValid(safeId(str(result.exerciseId).replace(/^(Warm-Up|Stretch)\//,'')) && ['Easy','Solid','Hard','Max'].includes(str(result.effort)));
  const rec = row(item);
  return {
    ...result, exerciseId: result.exerciseId, ...optional(rec, "", "targetKg durationSec"),
    distanceM: num(rec.distanceM) || undefined,
    completedSets: rec.completedSets ? records(rec.completedSets, checkedSet) : undefined,
  };
}

function checkedExercise(item: Row) {
  requireValid(safeId(item.id));
  const clean = fields(item, 'id name muscleGroup equipment category defaultReps cue motionType', 'defaultSets restSeconds');
  requireValid(num(clean.defaultSets) <= 100 && num(clean.restSeconds) <= 86400);
  return { ...clean, ...optional(item,"difficulty"), isCustom: item.isCustom === true };
}

function checkedMeal(m: Row) {
  return {...dated(m), ...fields(m, 'name source mealSlot', 'calories protein carbs fats'),
    ...optional(m,'goalFitLabel','fibre'),
    ingredients:records(m.ingredients??[], r => fields(r,'id name','grams caloriesPer100g proteinPer100g carbsPer100g fatsPer100g fibrePer100g'))};
}
function setHistory(value:unknown) {
  if(value == null)return undefined;
  requireValid(isRow(value));
  return Object.fromEntries(Object.entries(value).map(([id,sets])=>{
    requireValid(safeId(id));
    return [id,records(sets,checkedSet)];
  }));
}
function checkedState(input: unknown): Data {
  const source = row(input), profiles = row(source.profiles);
  requireValid(parseProfileKey(source.activeProfileKey) && (source.theme == null || source.theme === 'light' || source.theme === 'dark'));
  const keys = Object.keys(profiles).map(parseProfileKey).filter((k):k is ProfileKey=>!!k);
  requireValid(keys.length===Object.keys(profiles).length && keys.includes(source.activeProfileKey as ProfileKey));
  const cleanProfiles = Object.fromEntries(keys.map(key => {
    const p = row(profiles[key]);
    requireValid(p.profileKey === key);
    const extras = optional(p,'experienceLevel equipment activityLevel sexOption',
      'ageYears bodyWeightKg heightCm targetFibre weeklyDaysTarget','isPregnantOrBreastfeeding');
    const enums = {
      experienceLevel:['beginner','intermediate','advanced'],equipment:['full_gym','dumbbells','home_bodyweight','kettlebells'],
      activityLevel:['sedentary','light','moderate','active','very_active'],sexOption:['unspecified','male','female'],
    };
    for (const [k,values] of Object.entries(enums)) if(k in extras)requireValid(values.includes(str(extras[k])));
    requireValid(['A','B','AB','O'].includes(str(p.bloodType)));
    return [key, { ...(INITIAL_PROFILES[key] ?? INITIAL_PROFILES.male),profileKey:key, ...fields(p, 'name goal bloodType clubBranch clubMemberId',
      'targetCalories targetProtein targetCarbs targetFats vitalityGoal'), ...extras }];
  }));
  const data = {
    profiles: cleanProfiles, activeProfileKey: source.activeProfileKey, theme: source.theme ?? "light", designThemeVersion:3,
    bodyMetrics:records(source.bodyMetrics??[],m=>({...dated(m),...fields(m,"","weightKg"),...optional(m,"note","bodyFatPct")})),
    workouts: records(source.workouts, w => ({
      planDayIndex: w.planDayIndex === null ? null : (Number.isInteger(w.planDayIndex) ? num(w.planDayIndex) : undefined),
      ...dated(w), ...fields(w, 'title category notes', 'durationMin totalVolumeKg caloriesBurned setsCompleted vitalityAwarded'),
      ...optional(w,"source","cadence heartRateAvgBpm"),setsByExId:setHistory(w.setsByExId),
      exerciseSummaries: records(w.exerciseSummaries ?? [], performance),
    })),
    meals: records(source.meals,checkedMeal),
    trailSessions: records(source.trailSessions, t => {
      requireValid(['Walk','Run','Hike','Cycle'].includes(str(t.activityType)));
      return { ...dated(t), ...fields(t, 'trailId trailName activityType avgPace', 'durationMin distanceKm caloriesBurned'),
        ...optional(t,'','movingSeconds elevationGainM steps'),
        source: t.source === 'gps' ? 'gps' : 'manual',
        recordedPoints:list(t.recordedPoints).filter(pt=>Array.isArray(pt)&&pt.length===2&&pt.every(Number.isFinite)&&Math.abs(pt[0])<=90&&Math.abs(pt[1])<=180) };
    }),
    communityPhotos: records(source.communityPhotos??[], p => {
      requireValid(isSafeImageDataOrAsset(p.imageData));
      return { ...identity(p), ...optional(p,"createdAtIso"), ...fields(p, 'authorName caption tag createdAt', 'likes'), imageData: p.imageData };
    }),
    bookings: records(source.bookings??[], b => {
      requireValid(['planned','waitlist','booked'].includes(str(b.status)) && safeId(b.classId));
      return { ...owner(b), ...optional(b,"updatedAtIso"), ...fields(b, 'classId classTitle dayLabel timeLabel instructor clubBrand status') };
    }),
    customExercises: records(source.customExercises??[], e => {
      requireValid(safeId(e.id) && /^(custom-|cloud-ex-)/.test(e.id));
      return checkedExercise(e);
    }),
    weeklyPlans: mergeSavedWeeklyPlans(WEEKLY_PLAN_BY_PROFILE, row(source.weeklyPlans) as Partial<WeeklyPlanByProfile>),
    weeklyPlansCustomized: source.weeklyPlansCustomized === true,
    weeklyPlansVersion: 3,
  };
  for (const collection of [data.workouts,data.meals,data.trailSessions,data.communityPhotos,data.bookings,data.bodyMetrics]) {
    requireValid(collection.every(entry=>keys.includes(owner(entry).profileKey)));
  }
  for (const [key, plan] of Object.entries(data.weeklyPlans)) {
    requireValid(!!parseProfileKey(key) && plan.every(d=>d.exerciseIds.every(safeId)));
  }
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

const parsed = (x: unknown) => typeof x === 'string' ? read(x) : x;
const collections = ['workouts','meals','trailSessions','bookings','communityPhotos','customExercises','bodyMetrics'] as const;
const supplemental = {
  hydrationLogs:'gymie_hydration_logs_v1', recoveryLogs:'gymie_recovery_logs_v1',
  dailySteps:'gymie_daily_steps_v1', personalGoals:'gymie_personal_goals_v1',
  challenges:'gymie_challenges_v1', scheduledSessions:'gymie_scheduled_sessions_v1',
};
const MEMORY = 'gymie_coach_memory_v1';
const validTime = (value:unknown) => typeof value==='string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
function preferences(value:unknown) {
  requireValid(isRow(value));
  const clean:Row = {};
  const options:Record<string,unknown[]> = {
    accentId:['royal','ocean','emerald','indigo'], textScale:[100,115,130],
    locale:['en-GB','en-US','en-ZA'],speechRate:[.85,1,1.25],preferredMusicService:['apple','spotify'],
    reminderFrequency:['daily','training_days','weekdays'],
  };
  for(const [name,example] of Object.entries(DEFAULT_APP_PREFERENCES)) {
    const val=value[name];
    if(val == null || ['notificationsEnabled','appleMusicConnected','spotifyConnected'].includes(name))continue;
    if(options[name])requireValid(options[name].includes(val));
    else if(name==='musicVolume')requireValid(num(val,-1)>=0 && num(val)<=100);
    else if(typeof example==='boolean')requireValid(typeof val==='boolean');
    else requireValid(validTime(val));
    clean[name]=val;
  }
  return clean;
}

function extraRecords(name:string, value:unknown, keys:string[]) {
  return records(value, r => {
    if(name==='challenges') {
      requireValid(safeId(r.id) && keys.includes(str(r.createdByKey)) && Array.isArray(r.participantKeys) &&
        r.participantKeys.every(k=>keys.includes(k)) && validDay(r.startDate) && validDay(r.endDate) && r.startDate<=r.endDate &&
        ['workouts','distance_km','recovery_days','steps'].includes(str(r.metric)));
      return {...fields(r,'id title metric unit startDate endDate createdByKey rewardBadge','targetValue'),
        participantKeys:r.participantKeys, isShared:false,shareOptInKeys:[]};
    }
    requireValid(keys.includes(owner(r).profileKey));
    if(name==='dailySteps') {
      requireValid(validDay(r.loggedDate) && ['manual','device_sensor','apple_health_import','health_connect_import','wearable_csv'].includes(str(r.source)));
      return {...owner(r),...fields(r,'loggedDate source','steps'),...optional(r,'','activeCaloriesKcal restingHeartRateBpm sleepHours','stepsAvailable')};
    }
    if(name==='hydrationLogs') return {...dated(r),...fields(r,'','waterMl coffeeCups'),...optional(r,'updatedAtIso')};
    if(name==='recoveryLogs') {
      requireValid(['mobility','stretch','sleep_checkin','rest_day','easy_walk'].includes(str(r.activityType)));
      return {...dated(r),...fields(r,'activityType label','durationMin pointsAwarded'),...optional(r,'notes','sleepHours readinessScore')};
    }
    if(name==='personalGoals') {
      requireValid(validDay(r.reviewDate) && ['training','cardio','nutrition','recovery','body'].includes(str(r.category)));
      return {...identity(r),...fields(r,'category title unit reviewDate createdAtIso','baselineValue targetValue')};
    }
    requireValid(name==='scheduledSessions' && validDay(r.scheduledDate) && validTime(r.scheduledTime) &&
      ['head_coach','program_architect','physio','nutritionist'].includes(str(r.trainerRole)) &&
      ['scheduled','completed','cancelled'].includes(str(r.status)));
    return {...identity(r),...fields(r,'trainerRole trainerName title scheduledDate scheduledTime status','durationMin'),...optional(r,'notes')};
  });
}

const LEGACY_ROUTE='gymie_active_route_draft_v2';
// Only read the current account's namespace. Old Studio never recorded a verified
// owner for unscoped data, so a private sign-in cannot establish its provenance.
export function recoverLegacyRoute(storage:Store=localStorage) {
  const route=read(storage.getItem(LEGACY_ROUTE));
  const state=row(read(storage.getItem(STATE)));
  const key=parseProfileKey(state.activeProfileKey);
  requireValid(key && isRow(row(state.profiles)[key]) && route!=null &&
    (row(route).profileKey==null || row(route).profileKey===key));
  const dest=LEGACY_ROUTE+'_'+key;
  if(storage.getItem(dest) || storage.getItem('gymie_active_trail_v1_'+key))
    throw new Error('You already have a saved route for this profile. It has been kept.');
  const clean=checkedRoute(route);
  write(storage,new Map([[dest,{...clean,pausedAtMs:row(clean).pausedAtMs??Date.now(),newSegment:true}]]));
  storage.removeItem(LEGACY_ROUTE);
}
function checkedRoute(value:unknown) {
  const route=row(value);
  requireValid(['Walk','Run','Cycle','Hike'].includes(str(route.activityType)));
  const points=records(route.points??[],p=>{
    requireValid(typeof p.lat==='number' && Math.abs(p.lat)<=90 && typeof p.lng==='number' && Math.abs(p.lng)<=180);
    return {lat:p.lat,lng:p.lng,...fields(p,'','timestampMs'),...optional(p,'','accuracyM speedMps','startsSegment'),
      altitudeM:typeof p.altitudeM==='number'&&Number.isFinite(p.altitudeM)?p.altitudeM:null};
  });
  return {...fields(route,'activityType','startedAtMs accumulatedPausedMs distanceKm'),
    ...optional(route,'trailId trailName','stepsCount pausedAtMs'),points};
}

// The same allowlist is applied both when writing a file and when bringing one in.
// No restored setting can sign in, connect a device, enable push or consent to sharing.
function extrasFor(keys:string[], readKey:(key:string,alias?:string)=>unknown, activeProfileKey:string) {
  const out:Row={};
  for(const [name,key] of Object.entries(supplemental)) {
    const value=readKey(key,name);
    if(value!=null)out[key]=extraRecords(name,value,keys);
  }
  const prefs=readKey(APP_PREFS_STORAGE_KEY,'preferences');
  if(prefs!=null)out[APP_PREFS_STORAGE_KEY]=preferences(prefs);
  const memories=readKey(MEMORY,'coachingMemories');
  if(memories!=null) {
    requireValid(isRow(memories));
    out[MEMORY]=Object.fromEntries(keys.filter(k=>memories[k]!=null).map(k=>[k,records(memories[k],m=>{
      requireValid(safeId(m.id) && ['injury','preference','equipment','goal'].includes(str(m.category)));
      return fields(m,'id category note createdAtIso');
    })]));
  }
  for(const key of keys) {
    const mealKey='gymie_meal_plan_v1_'+key, meals=readKey(mealKey);
    if(meals!=null)out[mealKey]=records(meals,r=>{requireValid(r.profileKey===key); return checkedMeal(r);});
    const favKey='gymie_fav_meals_v1_'+key, fav=readKey(favKey);
    if(fav!=null) { requireValid(Array.isArray(fav) && fav.every(safeId)); out[favKey]=fav; }
    const restKey='gymie_ex_rest_prefs_v1_'+key, rest=readKey(restKey)??readKey('gymie_ex_rest_prefs_v1');
    if(rest!=null) {
      requireValid(isRow(rest) && Object.entries(rest).every(([id,sec])=>safeId(id.replace(/^(Warm-Up|Stretch)\//,''))&&num(sec,-1)>=0&&num(sec)<=86400));
      out[restKey]=rest;
    }
    const routeKey='gymie_active_route_draft_v2_'+key, route=readKey(routeKey)??readKey('gymie_active_trail_v1_'+key)
      ??(key===activeProfileKey?readKey('gymie_active_route_draft_v2'):undefined);
    if(route!=null && row(route).profileKey!=null)requireValid(row(route).profileKey===key);
    if(route!=null)out[routeKey]=checkedRoute(route);
  }
  return out;
}

export function exportGymieBackup(storage:Store=localStorage):string {
  const state=checkedState(read(storage.getItem(STATE)));
  const keys=Object.keys(state.profiles) as ProfileKey[];
  const history=row(read(storage.getItem(HISTORY)));
  const draft=read(storage.getItem(DRAFT));
  return JSON.stringify({
    format:'gymie-15',state,
    history:Object.fromEntries(keys.map(key=>[key,Object.fromEntries(Object.entries(row(history[key])).map(([id,item])=>[id,performance(item)]))])),
    draft:draft==null?undefined:checkedDraft(draft),
    daily:Object.fromEntries(keys.map(key=>[key,readDaily(key,storage)])),
    extras:extrasFor(keys,key=>read(storage.getItem(key)),state.activeProfileKey),
  });
}

export function importGymieBackup(json:string,storage:Store=localStorage):string {
  requireValid(typeof json==='string' && json.length<=32_000_000);
  const root=row(read(json));
  requireValid(root.format===undefined || ['gymie-14','gymie-15','gymie-account-15'].includes(str(root.format)));
  const source=root.format==='gymie-account-15'?row(root.local):root;
  const incoming=checkedState(parsed(source.state??source[STATE]??source));
  const keys=Object.keys(incoming.profiles) as ProfileKey[];
  const local=read(storage.getItem(STATE));
  const target=row(local);
  if(local!==undefined)checkedState(target);
  const changes=new Map<string,unknown>();
  const extras=extrasFor(keys,(key,alias)=>parsed(row(source.extras)[key]??source[key]??(alias?source[alias]:undefined)),incoming.activeProfileKey);
  const draft=parsed(source.draft??source[DRAFT]);
  let skippedDraft=false;
  if(draft!=null) {
    const checked=checkedDraft(draft);
    requireValid(keys.includes(checked.profileKey));
    skippedDraft=!!(storage.getItem(DRAFT)||storage.getItem(PENDING));
    if(!skippedDraft)changes.set(DRAFT,checked);
  }
  const history=row(parsed(source.history??source[HISTORY]));
  const existingHistory=row(read(storage.getItem(HISTORY)));
  for(const key of keys) {
    const current=row(existingHistory[key]);
    for(const [id,rec] of Object.entries(row(history[key]))) {
      const clean=performance(rec);
      requireValid(clean.exerciseId===id);
      if(!Object.hasOwn(current,id))current[id]=clean;
    }
    existingHistory[key]=current;
    const daily=row(source.daily)[key]??parsed(source[dailyKey(key)]);
    if(daily==null)continue;
    requireValid(isRow(daily)&&isRow(daily.entries)&&Array.isArray(daily.equipment)&&Array.isArray(daily.avoid));
    requireValid(Object.entries(daily.entries).every(([date,entry])=>validDay(date)&&isRow(entry)));
    const incomingDaily=readDaily(key,{getItem:name=>name===dailyKey(key)?JSON.stringify(daily):null});
    const saved=storage.getItem(dailyKey(key))||storage.getItem('gymie_v7_state')||storage.getItem('gymie_v2_state')?readDaily(key,storage):null;
    changes.set(dailyKey(key),{...(saved??incomingDaily),entries:{...incomingDaily.entries,...saved?.entries}});
  }
  changes.set(HISTORY,existingHistory);
  let added=0;
  function merge(key:string,old:unknown,items:unknown[]) {
    requireValid(old==null||Array.isArray(old));
    const unique=(x:unknown)=>{
      const item=row(x), prefix=str(item.profileKey)+'/';
      if(key==='bookings')return prefix+str(item.classId);
      if(key===supplemental.dailySteps||key===supplemental.hydrationLogs)return prefix+str(item.loggedDate);
      return prefix+str(item.id).replace(/^restored-cloud-(\d+)$/, '$1');
    };
    const seen=new Set(list(old).map(unique));
    const additions=items.filter(item=>{
      const id=unique(item);
      if(seen.has(id))return false;
      seen.add(id);
      return true;
    });
    added+=additions.length;
    return [...additions,...list(old)];
  }
  const prefs=row(read(storage.getItem(PREFS)));
  const fresh=local===undefined||(!prefs.setupDone && !prefs.onboardingV2Done && !target.weeklyPlansCustomized &&
    !storage.getItem(DRAFT)&&!storage.getItem('gymie_v7_state')&&!storage.getItem('gymie_v2_state') &&
    collections.every(k=>!list(target[k]).length) &&
    Object.entries(row(target.profiles)).every(([k,p])=>OWNERS.some(o=>o===k &&
      Object.entries(row(p)).every(([field,value])=>row(INITIAL_PROFILES[o])[field]===value))));
  const result:Row=fresh?{...incoming}:{...target,
    profiles:{...incoming.profiles,...row(target.profiles)},
    weeklyPlans:{...incoming.weeklyPlans,...row(target.weeklyPlans)}};
  for(const k of collections)result[k]=merge(k,target[k],list(incoming[k]));
  changes.set(STATE,result);
  if(fresh)changes.set(PREFS,{...prefs,defaultProfileKey:incoming.activeProfileKey,setupDone:true,onboardingV2Done:true});
  for(const [key,value] of Object.entries(extras)) {
    const old=read(storage.getItem(key));
    if(key.startsWith('gymie_active_route_draft_v2_')) {
      const profile=key.slice('gymie_active_route_draft_v2_'.length);
      if(!old && !storage.getItem('gymie_active_route_draft_v2') && !storage.getItem('gymie_active_trail_v1_'+profile))changes.set(key,{...row(value),pausedAtMs:row(value).pausedAtMs??Date.now(),newSegment:true});
    } else if(key===MEMORY) {
      const notes=row(old);
      for(const [profile,items] of Object.entries(row(value)))notes[profile]=merge(key,notes[profile],list(items));
      changes.set(key,notes);
    } else if(key.startsWith('gymie_fav_meals_v1_')) {
      changes.set(key,[...new Set([...list(old),...list(value)])]);
    } else if(Array.isArray(value))changes.set(key,merge(key,old,value));
    else if(key===APP_PREFS_STORAGE_KEY && Object.entries(DEFAULT_APP_PREFERENCES).every(([k,v])=>row(old)[k]==null||row(old)[k]===v))
      changes.set(key,{...row(old),...row(value)});
    else changes.set(key,{...row(value),...row(old)});
  }
  write(storage,changes);
  return 'Added '+added+' records on this device.'+
    (skippedDraft?' Your current workout was kept. The backup draft was skipped.':'');
}
