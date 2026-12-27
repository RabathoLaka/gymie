// Keep each authenticated user's offline working copy in a distinct namespace.
// Only the static build uses the existing device storage without an identity.
export const privateBuild = import.meta.env?.VITE_HOUSEHOLD_SERVER === 'true';
let owner = '';
export const storagePrefix = (uid: string) => 'gymie-private:' + encodeURIComponent(uid) + ':';
export function bindAccount(uid: string) { owner = uid; }
function prefix() {
  if (!privateBuild) return '';
  if (!owner) throw new Error('Sign in first to open private records.');
  return storagePrefix(owner);
}
const keys = () => Object.keys(window.localStorage).filter(k => k.startsWith(prefix())).map(k => k.slice(prefix().length));
export const accountStorage: Storage = {
  get length() { return keys().length; },
  key(index: number) { return keys()[index] ?? null; },
  getItem(key: string) { return window.localStorage.getItem(prefix() + key); },
  setItem(key: string, value: string) {
    const k = prefix() + key;
    if (window.localStorage.getItem(k) === value) return;
    window.localStorage.setItem(k, value);
    if (privateBuild && allowedKey(key)) markChanges();
  },
  removeItem(key: string) {
    const k = prefix() + key;
    if (window.localStorage.getItem(k) === null) return;
    window.localStorage.removeItem(k);
    if (privateBuild && allowedKey(key)) markChanges();
  },
  clear() {
    if (!privateBuild) throw new Error('Clear account records individually.');
    for (const key of keys()) window.localStorage.removeItem(prefix() + key);
  }
};
function markChanges() {
  window.localStorage.setItem(prefix() + 'dirty', crypto.randomUUID());
  window.dispatchEvent(new Event('gymie-private-update'));
}
export type AccountSnapshot = Record<string, string>;
const synced = /^gymie_(?:(?:v14_state|active_route_draft_v2(?:_(?:male|female|member-\d+))?)|(?:active_workout|exercise_history|coach_memory|device_prefs|hydration_logs|recovery_logs|challenges|personal_goals|scheduled_sessions|daily_steps|app_preferences|ex_rest_prefs|fav_meals|onboarding_draft|rest_sound|daily|meal_plan|meal_draft|active_trail|active_route_draft|health|health_logs|goals|measurements)_v1(?:_(?:male|female|member-\d+))?)$/;
export const allowedKey = (k: string) => synced.test(k);
export function validSnapshot(data: unknown): data is AccountSnapshot {
  if (!data || Array.isArray(data) || typeof data !== 'object') return false;
  const entries = Object.entries(data);
  if (!entries.length || entries.length > 160) return false;
  return entries.every(([key, value]) => {
    if (!allowedKey(key) || typeof value !== 'string') return false;
    try {
      const doc = JSON.parse(value);
      if (key === 'gymie_v14_state') return doc?.profiles && ['meals','workouts','trailSessions'].every(k => Array.isArray(doc[k]));
      return true;
    } catch { return false; }
  });
}
export function readSnapshot(): AccountSnapshot {
  return Object.fromEntries(keys().filter(allowedKey).map(k => [k, accountStorage.getItem(k)!]));
}
export function storeSnapshot(snapshot: AccountSnapshot, revision: number) {
  if (!validSnapshot(snapshot)) throw new Error('Unrecognised account backup.');
  const before = readSnapshot();
  const replace = (data: AccountSnapshot) => {
    for (const k of keys().filter(allowedKey)) window.localStorage.removeItem(prefix() + k);
    for (const [k, v] of Object.entries(data)) window.localStorage.setItem(prefix() + k, v);
  };
  try {
    replace(snapshot);
    accountStorage.setItem('revision', String(revision));
    accountStorage.removeItem('dirty');
  } catch (error) { replace(before); throw error; }
}
