import { getExactExerciseClipId } from './exerciseMedia';
import { countDraftProgress, type ActiveWorkoutDraft } from './workoutSession';
import type { HouseholdProfile, LoggedWorkout } from '../types/gymie';

export const reading = [
  ['WHO · Physical activity','https://www.who.int/news-room/fact-sheets/detail/physical-activity','Build movement into your week. Walking, cycling and strength work all count.'],
  ['NHS · The Eatwell Guide','https://www.nhs.uk/live-well/eat-well/food-guidelines-and-food-labels/the-eatwell-guide/','Consider the balance of different food groups over a day or week.'],
  ['NHS · Chest pain','https://www.nhs.uk/symptoms/chest-pain/','Stop exercising and get urgent medical help for sudden persistent chest pain or chest pain with breathlessness.'],
  ['ACSM · Resistance training','https://pubmed.ncbi.nlm.nih.gov/19204579/','Tailor progression to training experience and goals. Review technique before increasing resistance.'],
] as const;

export function trainerContext(profile:HouseholdProfile, draft:ActiveWorkoutDraft|null, history:LoggedWorkout[], food?:{calories?:number;protein?:number},health?:Record<string,number>) {
  if(draft?.profileKey!==profile.profileKey) draft=null;
  const exercise=draft?.exercises[draft.currentExIndex];
  const numeric=(n?:number)=>Number.isFinite(n)?n:undefined;
  const last=history.filter(w=>w.profileKey===profile.profileKey).sort((a,b)=>b.loggedDate.localeCompare(a.loggedDate))[0];
  const set=exercise && draft?.setsByExId[exercise.id]?.filter(r=>r.done).at(-1);
  // Only allow listed categories and numbers. Never forward names, IDs, notes or location.
  const goal=['strength','muscle','endurance','mobility','recovery','weight','fitness'].filter(s=>String(profile.goal || '').toLowerCase().includes(s));
  const trends=Object.fromEntries(Object.entries(health||{}).filter(([k,v])=>['sleepHours','steps','restingHeartRate','activeEnergy'].includes(k)&&Number.isFinite(v)));
  return JSON.stringify({
    goal,training:exercise && !exercise.isCustom ? getExactExerciseClipId(exercise.id) : undefined,
    completed:draft ? countDraftProgress(draft).completedSets : undefined, effort:set&&['Easy','Solid','Hard','Max'].includes(set.effort)?set.effort:undefined,
    lastSetKg:numeric(set?.weightKg), lastReps:numeric(set?.reps), previousMinutes:numeric(last?.durationMin),
    previousSets:numeric(last?.setsCompleted), calorieTarget:numeric(profile.targetCalories), proteinTarget:numeric(profile.targetProtein),
    consumedKcal:numeric(food?.calories), proteinG:numeric(food?.protein), trends,
  });
}

export const commands=['start workout','pause workout','resume workout','log set','finish workout','confirm','cancel'] as const;
export type TrainerCommand=typeof commands[number];
export function parseCommand(raw:string) {
  const value=raw.toLowerCase().trim().replace(/^gymie[, ]+/, '').replace(/[.!?]+$/,'').trim();
  return commands.find(c=>value===c);
}

export type Point={x:number;y:number;visibility?:number};
const straight=['push-up','plank','renegade-row'];
const squat=['bb-squat','goblet-squat','hack-squat'];
const hinge=['rdl','bb-deadlift'];
const curl=['preacher-curl','db-curl'];
const press=['arnold-press','mach-ohp'];
export function tracksPose(id:string){
  const clip=getExactExerciseClipId(id);
  return !!clip && [...straight,...squat,...hinge,...curl,...press].includes(clip);
}
export function jointAngle(a:Point,b:Point,c:Point) {
  const ux=a.x-b.x,uy=a.y-b.y,vx=c.x-b.x,vy=c.y-b.y;
  const length=Math.hypot(ux,uy)*Math.hypot(vx,vy);
  if(length<0.0001)return NaN;
  return Math.acos(Math.max(-1,Math.min(1,(ux*vx+uy*vy)/length)))*180/Math.PI;
}
export function poseCue(id:string,points:Point[],aspect=1):string {
  const clip=getExactExerciseClipId(id);
  if(!clip || !tracksPose(id))return 'Use the demonstration for this movement.';
  const joints=straight.includes(clip)?[11,23,27]:squat.includes(clip)?[23,25,27]:hinge.includes(clip)?[11,23,25]:[11,13,15];
  const sides=[0,1].map(i=>joints.map(j=>points[j+i]));
  function quality(side:Point[]){
    return Math.min(...side.map(p=>p && p.x>0 && p.x<1 && p.y>0 && p.y<1 ? p.visibility||0:0));
  }
  const [best]=sides.sort((a,b)=>quality(b)-quality(a));
  const frame='Step back and show your whole side in good light.';
  if(quality(best)<0.75)return frame;
  const [a,b,c]=best.map(p=>({...p,x:p.x*aspect}));
  const angle=jointAngle(a,b,c);
  if(!Number.isFinite(angle))return frame;
  if(straight.includes(clip))return angle<155?'Check that your hips line up with your shoulders and ankles.':'Hold a long line through the body.';
  if(squat.includes(clip))return angle<115?'Keep the whole foot planted as you rise.':'Sit back and bend at the knees as comfortably as you can.';
  if(hinge.includes(clip))return angle<135?'Keep the load close as you stand.':'Move your hips back with a neutral spine.';
  if(curl.includes(clip))return angle<80?'Lower slowly and avoid swinging.':'Keep your upper arm steady as you curl.';
  return angle>150?'Lower under control.':'Keep your wrists over the elbows as you press.';
}

export function sessionClash(sessions:import('../types/gymie').ScheduledTrainerSession[], start:number,minutes:number,omit='') {
  return sessions.some(session=>{
    if(session.id===omit||session.status!=='scheduled')return false;
    const other=Date.parse(session.scheduledDate+'T'+session.scheduledTime);
    return start < other+60000*session.durationMin && other < start+60000*minutes;
  });
}

export function wellnessTrends(owner:HouseholdProfile['profileKey'], stepRows:import('../types/gymie').DailyStepEntry[],
  recoveryRows:import('../types/gymie').RecoveryLogEntry[],day:string) {
  const recent=(entry:{profileKey:string;loggedDate:string})=>{
    const gap=(Date.parse(day)-Date.parse(entry.loggedDate))/86400000;
    return entry.profileKey===owner && gap>=0 && gap<7;
  };
  const days=stepRows.filter(recent);
  const sleepByDay=new Map(recoveryRows.filter(recent).map(r=>[r.loggedDate,r.sleepHours]));
  for(const d of days)if(d.sleepHours!=null)sleepByDay.set(d.loggedDate,d.sleepHours);
  const average=(rows:(number|undefined)[])=>{
    const measured=rows.filter((v):v is number=>typeof v==='number'&&Number.isFinite(v)&&v>=0);
    if(measured.length)return Math.round(measured.reduce((s,v)=>s+v,0)*10/measured.length)/10;
  };
  const data={
    steps:average(days.filter(d=>d.stepsAvailable!==false).map(d=>d.steps)),
    sleepHours:average(Array.from(sleepByDay.values())),
    restingHeartRate:average(days.map(d=>d.restingHeartRateBpm)),
    activeEnergy:average(days.map(d=>d.activeCaloriesKcal)),
  };
  return Object.fromEntries(Object.entries(data).filter(([,v])=>v!==undefined)) as Record<string,number>;
}
