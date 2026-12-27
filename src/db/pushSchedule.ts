import {isWithinQuietHours, type AppPreferences} from '../utils/appPreferences.ts';
export type AlertKind='workout'|'coach'|'goal'|'partner';
export interface Schedule extends Pick<AppPreferences,'notifyWorkoutReminders'|'notifyGoalUpdates'|'notifyPartnerChallenges'|'reminderTime'|'reminderFrequency'|'quietHoursEnabled'|'quietHoursStart'|'quietHoursEnd'> {
  timeZone:string; days:number[]; sessions:string[];
}
const time=/^(?:[01]\d|2[0-3]):[0-5]\d$/;
export function validSchedule(p: any):p is Schedule {
  if(!p || typeof p.timeZone!=='string' || p.timeZone.length>80 || !['daily','weekdays','training_days'].includes(p.reminderFrequency))return false;
  try {new Intl.DateTimeFormat('en-GB',{timeZone:p.timeZone});} catch {return false;}
  return [p.notifyWorkoutReminders,p.notifyGoalUpdates,p.notifyPartnerChallenges,p.quietHoursEnabled].every(f=>typeof f==='boolean') &&
    [p.reminderTime,p.quietHoursStart,p.quietHoursEnd].every(t=>typeof t==='string'&&time.test(t)) &&
    Array.isArray(p.days)&&p.days.length<=7&&p.days.every((x:unknown)=>typeof x==='number'&&Number.isInteger(x)&&x>=0&&x<7)&&
    Array.isArray(p.sessions)&&p.sessions.length<=180&&p.sessions.every((x:unknown)=>typeof x==='string'&&x.length===16&&
      /^\d{4}-\d\d-\d\dT/.test(x)&&time.test(x.slice(11))&&Number.isFinite(Date.parse(x+'Z'))&&new Date(x+'Z').toISOString().slice(0,16)===x);
}
export function dueAlerts(p:Schedule, now:Date, pending:{goal:boolean;partner:boolean}) {
  const parts=Object.fromEntries(new Intl.DateTimeFormat('en-GB',{
    timeZone:p.timeZone,hourCycle:'h23',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',
  }).formatToParts(now).map(x=>[x.type,x.value]));
  const date=parts.year+'-'+parts.month+'-'+parts.day;
  const clock=parts.hour+':'+parts.minute;
  const weekday=(new Date(date+'T12:00:00Z').getUTCDay()+6)%7;
  const jobs:{kind:AlertKind;key:string}[]=[];
  if(isWithinQuietHours(p,new Date(2000,0,1,+parts.hour,+parts.minute))) return jobs;
  const training=p.reminderFrequency==='daily'||(p.reminderFrequency==='weekdays'?weekday<5:p.days.includes(weekday));
  if(p.notifyWorkoutReminders){
    if(p.sessions.includes(date+'T'+clock)) jobs.push({kind:'coach',key:'coach:'+date+'T'+clock});
    else if(training&&p.reminderTime===clock) jobs.push({kind:'workout',key:'workout:'+date});
  }
  if(p.notifyGoalUpdates&&pending.goal) jobs.push({kind:'goal',key:'goal:'+date});
  if(p.notifyPartnerChallenges&&pending.partner) jobs.push({kind:'partner',key:'partner:'+date});
  return jobs;
}
// Only push service origins. Reject redirects and destinations supplied by arbitrary web hosts.
export function validPushEndpoint(endpoint:unknown) {
  if(typeof endpoint!=='string'||endpoint.length>1800)return false;
  try{
    const url=new URL(endpoint);
    return url.protocol==='https:'&&!url.port&&!url.username&&!url.password&&!url.hash&&url.pathname!=='/'&&
      /^(?:fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|(?:[\w-]+\.)?push\.apple\.com|[\w-]+\.notify\.windows\.com)$/.test(url.hostname);
  }catch{return false;}
}
