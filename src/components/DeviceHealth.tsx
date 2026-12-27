import {useCallback,useEffect,useRef,useState} from 'react';
import type {DailyStepEntry,ProfileKey} from '../types/gymie';
import {healthEntry} from '../utils/accountHealth';
import {accountStorage} from '../utils/accountStorage';
import {getLocalIsoDate} from '../utils/workoutSession';

type Bridge = {postMessage(data:{action:'connect'|'read'|'disconnect';connection:string}):Promise<unknown>};
function bridge(): Bridge | undefined {
  return (window as Window & {webkit?:{messageHandlers?:{gymieHealth?:Bridge}}}).webkit?.messageHandlers?.gymieHealth;
}
interface Props {profileKey:ProfileKey; onReading:(entry:DailyStepEntry)=>void; hidden?:boolean}
const key = 'deviceHealthConnection'; // Never include this device-only binding in a backup.
function saved(owner:ProfileKey):string | null {
  try {
    const value=JSON.parse(accountStorage.getItem(key) || 'null');
    return value?.owner===owner && typeof value.connection==='string' ? value.connection : null;
  } catch {return null;}
}
export function DeviceHealth({profileKey,onReading,hidden=false}:Props) {
  const [message,say]=useState('');
  const [latest,setLatest]=useState<DailyStepEntry|null>(null);
  const [busy,setBusy]=useState(false);
  const [connected,setConnected]=useState(false);
  const inProgress=useRef(false);
  const generation=useRef(0);
  const record=useRef(onReading);
  record.current=onReading;
  const refresh=useCallback(async(action:'connect'|'read'|'disconnect')=>{
    const client=bridge();
    if(!client || inProgress.current) return;
    const id=generation.current;
    setBusy(true); inProgress.current=true;
    try {
      const connection=action==='connect'?crypto.randomUUID():saved(profileKey);
      if(!connection)return;
      if(action==='disconnect') {
        accountStorage.removeItem(key);setLatest(null);setConnected(false);
        await client.postMessage({action,connection});
        if(id===generation.current)say('Automatic reads stopped. Remove Health access in iPhone Settings to revoke permissions.');
        return;
      }
      const response=await client.postMessage({action,connection});
      if (id!==generation.current) return;
      if(action==='connect')accountStorage.setItem(key,JSON.stringify({owner:profileKey,connection}));
      if(saved(profileKey)!==connection)return;
      setConnected(true);
      const entry=healthEntry(response,profileKey,getLocalIsoDate());
      setLatest(entry);
      if(!entry){say('No readings available today. Check your device and Health permissions.');return;}
      record.current(entry);
      say('Updated from Apple Health at '+new Date().toLocaleTimeString('en-GB',{hour:'2-digit',minute:'2-digit'})+'.');
    } catch {
      if(id===generation.current)say('Health is unavailable. Check your permissions or reconnect this profile.');
    } finally {
      if(id===generation.current){setBusy(false); inProgress.current=false;}
    }
  },[profileKey]);
  useEffect(()=>{
    generation.current++;
    inProgress.current=false;setBusy(false);say('');setLatest(null);
    setConnected(!!saved(profileKey));
    if(!bridge())return;
    const update=()=>{if(!document.hidden && saved(profileKey))void refresh('read');};
    update();
    const timer=window.setInterval(update,15*60000);
    document.addEventListener('visibilitychange',update);
    window.addEventListener('pageshow',update);
    return ()=>{
      generation.current++;
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange',update);
      window.removeEventListener('pageshow',update);
    };
  },[profileKey,refresh]);
  const button='min-h-12 rounded-xl border border-blue-600 px-4 font-bold text-blue-800 dark:text-blue-200 disabled:opacity-60';
  if(hidden)return null;
  return <section className="my-5 space-y-3 rounded-3xl border border-slate-300 bg-white p-5 text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white">
    <h2 className="text-xl font-bold">Apple Health</h2>
    {!bridge() ? <p>Automatic readings require the signed Gymie iPhone app. In this browser, use manual tracking or an existing import.</p> : <>
      <p>Connect only your own profile. Gymie reads daily steps, active energy, resting heart rate and sleep when open. Readings are included in your private sync if enabled.</p>
      <div className="flex flex-wrap gap-2">
        <button className={button} disabled={busy} onClick={()=>void refresh('connect')}>{connected?'Review connection':'Connect Apple Health'}</button>
        {connected&&<><button className={button} disabled={busy} onClick={()=>void refresh('read')}>Refresh</button>
          <button className={button} disabled={busy} onClick={()=>void refresh('disconnect')}>Disconnect</button></>}
      </div>
      <p role="status">{busy?'Checking Health…':message}</p>
      {latest?.profileKey===profileKey&&<dl className="grid grid-cols-2 gap-3">
        <div><dt>Steps</dt><dd>{latest.stepsAvailable?latest.steps.toLocaleString('en-GB'):'Unavailable'}</dd></div>
        <div><dt>Active energy</dt><dd>{latest.activeCaloriesKcal==null?'Unavailable':latest.activeCaloriesKcal+' kcal'}</dd></div>
        <div><dt>Resting heart rate</dt><dd>{latest.restingHeartRateBpm==null?'Unavailable':latest.restingHeartRateBpm+' bpm'}</dd></div>
        <div><dt>Sleep</dt><dd>{latest.sleepHours==null?'Unavailable':latest.sleepHours.toFixed(1)+' h'}</dd></div>
      </dl>}
    </>}
  </section>;
}
