import {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {authFetch} from '../lib/firebase';
import {privateBuild, accountStorage} from '../utils/accountStorage';
import type {Schedule} from '../db/pushSchedule';
import type {AppPreferences} from '../utils/appPreferences';
import type {GroupRecords} from '../utils/accountCommunity';
import type {ScheduledTrainerSession, WorkoutPlanDay} from '../types/gymie';
interface Props extends GroupRecords {
  prefs:AppPreferences;
  onChange:(value:Partial<AppPreferences>)=>void;
  sessions:ScheduledTrainerSession[];
  plan:WorkoutPlanDay[];
  hidden?:boolean;
}
const bound='pushPermissionProfile';
const unsupported='For iPhone push, install the private Gymie site from Safari and open it from the Home Screen.';
async function call(path:string,method='GET',body?:unknown) {
  const response=await authFetch('/api/push/'+path,{method,body:body?JSON.stringify(body):undefined});
  if(!response.ok)throw new Error('The private notification service is unavailable.');
  return response.json();
}
async function stopReminders() {
  const sw=await navigator.serviceWorker.getRegistration();
  const subscription=await sw?.pushManager.getSubscription();
  if(subscription){
    const endpoint=subscription.endpoint;
    try {await call('device','DELETE',{endpoint});}
    finally {await subscription.unsubscribe();}
  }
  accountStorage.removeItem(bound);
}
export function ReminderSync({prefs,profileKey,onChange,sessions,plan,workouts,trails,recovery=[],hidden}:Props) {
  const [config,setConfig]=useState<{key:string}|null>(null);
  const [message,say]=useState('');
  const [busy,setBusy]=useState(false);
  const [profile,setProfile]=useState(()=>accountStorage.getItem(bound));
  const count=[...workouts,...trails,...recovery].filter(e=>e.profileKey===profileKey).length;
  const last=useRef({key:profileKey,count});
  const schedule:Schedule=useMemo(()=>({
    timeZone:Intl.DateTimeFormat().resolvedOptions().timeZone,
    days:plan.filter(d=>!d.isRecovery && d.exerciseIds.length).map(d=>d.dayIndex),
    sessions:sessions.filter(s=>s.profileKey===profileKey&&s.status==='scheduled')
      .map(s=>s.scheduledDate+'T'+s.scheduledTime.slice(0,5)).sort().slice(0,180),
    notifyWorkoutReminders:prefs.notifyWorkoutReminders,notifyGoalUpdates:prefs.notifyGoalUpdates,
    notifyPartnerChallenges:prefs.notifyPartnerChallenges,reminderTime:prefs.reminderTime,
    reminderFrequency:prefs.reminderFrequency,quietHoursEnabled:prefs.quietHoursEnabled,
    quietHoursStart:prefs.quietHoursStart,quietHoursEnd:prefs.quietHoursEnd,
  }),[prefs,profileKey,plan,sessions]);
  const load=useCallback(async()=>{
    if(!privateBuild || !('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window))return;
    try{
      const data=await call('config');
      if(data.enabled)setConfig(data);
      else say('The private server needs Web Push keys before closed-app reminders can start.');
    }catch{say('The reminder service is offline.');}
  },[]);
  useEffect(()=>{
    void load();
    window.addEventListener('online',load);
    return ()=>window.removeEventListener('online',load);
  },[load]);
  async function enable(){
    if(!config)return;
    setBusy(true);
    try{
      if(await Notification.requestPermission()!=='granted'){say('Allow notifications for Gymie in device settings to continue.');return;}
      const sw=await navigator.serviceWorker.getRegistration();
      if(!sw?.active){say('Finish installing Gymie online, then try again.');return;}
      const sub=await sw.pushManager.getSubscription()??await sw.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:config.key});
      await call('device','PUT',{subscription:sub.toJSON(),schedule});
      accountStorage.setItem(bound,profileKey);
      onChange({notificationsEnabled:true});setProfile(profileKey);
      say('Reminders are active for this profile.');
    }catch{say('Could not connect. Check your connection and device permissions.');}
    finally{setBusy(false);}
  }
  const disconnect=useCallback(async()=>{
    setBusy(true);
    try{
      await stopReminders();setProfile(null);say('Closed-app reminders disconnected.');
    }catch{
      accountStorage.removeItem(bound);setProfile(null);
      say('Could not confirm server removal. Revoke notifications in device settings if needed.');
    }finally{setBusy(false);}
  },[]);
  useEffect(()=>{
    if(!profile||!privateBuild)return;
    if(!prefs.notificationsEnabled){void disconnect();return;}
    if(profile!==profileKey||!config)return;
    const timer=setTimeout(async()=>{
      try{
        const reg=await navigator.serviceWorker.getRegistration();
        const sub=await reg?.pushManager.getSubscription();
        if(!sub){accountStorage.removeItem(bound);setProfile(null);say('Reconnect this device to receive reminders.');return;}
        await call('device','PUT',{schedule,subscription:sub.toJSON()});
        say('Reminder schedule saved in '+schedule.timeZone+'.');
      }catch{say('Schedule update pending. Reconnect to update this device.');}
    },900);
    return ()=>clearTimeout(timer);
  },[config,profile,profileKey,prefs.notificationsEnabled,schedule,disconnect]);
  useEffect(()=>{
    const previous=last.current;last.current={key:profileKey,count};
    if(profile===profileKey && previous.key===profileKey && count>previous.count && prefs.notificationsEnabled && prefs.notifyGoalUpdates){
      void call('progress','POST').catch(()=>say('Saved locally. Progress alert could not be sent.'));
    }
  },[profileKey,profile,count,prefs.notifyGoalUpdates,prefs.notificationsEnabled]);
  if(hidden)return null;
  return <section className="my-5 space-y-3 rounded-3xl border border-slate-300 bg-white p-5 text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white">
    <h2 className="text-xl font-bold">Closed-app reminders</h2>
    {!privateBuild?<p>Web Push requires the private Gymie server. Use calendar reminders on this installation.</p>:<>
      {config&&<p>Send reminder times and notification preferences to the private server for this device. Alerts use generic text. Progress alerts use a saved activity signal. Training reminders also include coach sessions. Quiet hours apply to all alerts.</p>}
      {profile&&profile!==profileKey&&<p>Reminders are currently set for another profile on this device. Connecting here switches profiles.</p>}
      {config&&profile!==profileKey&&<button disabled={busy} className="min-h-12 rounded-xl bg-blue-700 px-4 font-bold text-white" onClick={()=>void enable()}>Connect reminders</button>}
      {profile&&<button disabled={busy} className="min-h-12 rounded-xl border border-slate-400 px-4 font-bold" onClick={()=>void disconnect()}>Disconnect reminders</button>}
      <p role="status">{message||(!config?unsupported:'')}</p>
    </>}
  </section>;
}
