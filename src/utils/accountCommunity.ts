import type { LoggedWorkout, ProfileKey, RecoveryLogEntry, TrailSession } from '../types/gymie';

export type GroupMetric = 'sessions' | 'distance' | 'recovery';
export interface GroupGoal {
  title:string; metric:GroupMetric; target:number; starts:string; ends:string;
}
export interface Group extends GroupGoal {
  id:string; host:boolean; invitation?: string | null; alias?:string; progress?:number|null; milestone?:string;
  board: {alias:string; progress:number; milestone?:string}[];
}
export interface GroupRecords { profileKey:ProfileKey; workouts:LoggedWorkout[]; trails:TrailSession[]; recovery?:RecoveryLogEntry[]; }
function day(raw:unknown): raw is string {
  return typeof raw === 'string' && /^\d{4}-\d\d-\d\d$/.test(raw) && Number.isFinite(Date.parse(raw)) &&
    new Date(raw).toISOString().slice(0,10) === raw;
}
export function validGoal(v: any): v is GroupGoal {
  return !!v && typeof v.title === 'string' && v.title.trim().length >= 2 && v.title.length <= 70 &&
    ['sessions','distance','recovery'].includes(v.metric) && Number.isInteger(v.target) &&
    v.target > 0 && v.target <= 9999 && day(v.starts) && day(v.ends) && v.ends >= v.starts;
}
export function progressFor(g: GroupGoal, data: GroupRecords, today: string) {
  const included = (e: {profileKey:ProfileKey; loggedDate:string}) =>
    e.profileKey === data.profileKey && e.loggedDate >= g.starts && e.loggedDate <= g.ends && e.loggedDate <= today;
  if (g.metric === 'sessions') return data.workouts.filter(included).length;
  if (g.metric === 'recovery') return new Set((data.recovery ?? []).filter(included).map(r => r.loggedDate)).size;
  return Math.round(data.trails.filter(included).reduce((s,r)=>s + Math.max(0,Number(r.distanceKm)||0),0)*100)/100;
}
export const usernamePattern = /^[a-z0-9][a-z0-9_]{2,23}$/;
