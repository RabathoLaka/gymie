import { useEffect, useRef, useState } from 'react';
import { createDuo, enabled, pushEnabled } from '../../duo.js';
import type { CommunityPhoto, HouseholdProfile, LoggedWorkout, ProfileKey, TrailSession } from '../types/gymie';

type Props = {
  visible?: boolean;
  activeProfileKey: ProfileKey;
  profiles: Record<ProfileKey, HouseholdProfile>;
  communityPhotos: CommunityPhoto[];
  workouts: LoggedWorkout[];
  trailSessions: TrailSession[];
};
type Score = { sessions:number; volume_kg:number; points:number };
type Board = {
  own: Score; other?: Score;
  connected: boolean; pending: boolean; live: boolean;
  photos: {id:string; caption:string; own:boolean; url?:string}[];
};

const button = 'min-h-11 rounded-xl bg-blue-600 px-3 py-2 text-sm font-bold text-white disabled:opacity-60';
const input = 'block w-full min-w-0 rounded-xl border border-slate-300 bg-transparent p-3 text-base dark:border-slate-700';
const daysOfWeek = ['Mon','Tue','Wed','Thu','Fri','Sat','Sun'];

export function DuoPanel(props:Props) {
  return enabled ? <Pair key={props.activeProfileKey} {...props}/> : null;
}
function Pair({visible=true, activeProfileKey, profiles, communityPhotos, workouts, trailSessions}:Props) {
  const client = useRef<ReturnType<typeof createDuo> | null>(null);
  const [board,setBoard] = useState<Board|null>(null);
  const [notice,setNotice] = useState('');
  const [busy,setBusy] = useState(false);
  const [times,setTimes] = useState(['07:00']);
  const [days,setDays] = useState([0,1,2,3,4]);
  useEffect(() => {
    const active = createDuo(activeProfileKey, setBoard, setNotice);
    client.current = active;
    return () => { client.current=null; active.dispose() };
  },[activeProfileKey]);
  useEffect(() => client.current?.update(workouts, trailSessions, visible), [workouts,trailSessions,visible]);

  if (!visible) return null;
  const local = communityPhotos.filter(p => p.profileKey === activeProfileKey &&
    /^data:image\/(?:png|jpe?g|webp);base64,/i.test(p.imageData));
  return <section className="mt-5 space-y-3 rounded-2xl border border-slate-200 p-4 text-sm dark:border-slate-800">
    <h2 className="text-lg font-bold">Private partner sync</h2>
    {board ? <>
      <div className="flex flex-wrap items-center gap-2">
        <p role="status">{board.pending ? 'Sync pending. Check your connection.' :
          !board.connected ? 'Connecting…' : board.live ? 'Connected in real time.' : 'Refreshing every minute.'}</p>
        <button className={button} onClick={()=>client.current?.retry()}>Refresh</button>
        <button className="min-h-11 px-2" onClick={()=>{ client.current?.logout(); setNotice('Signed out.'); }}>Sign out</button>
      </div>
      <p>Each workout adds 100 points and each trail adds 50, up to 900 per week. Session and load totals cover all workouts.</p>
      {[board.own,board.other].map((row,i)=>row ?
        <p key={i}><strong>{i ? 'Partner' : 'You'} · {row.points} pts</strong> · {row.sessions} sessions · {row.volume_kg} kg</p> :
        <p key={i}>Waiting for your partner’s first sync.</p>)}
      {board.photos.length>0 && <div className="grid grid-cols-2 gap-3">
        {board.photos.map(p=><figure key={p.id}>
          {p.url ? <img className="aspect-square w-full rounded-xl object-cover" src={p.url} loading="lazy" alt={p.caption}/> : 'Photo unavailable'}
          <figcaption className="break-words">{p.own ? 'You' : 'Partner'} · {p.caption}</figcaption>
          {p.own && <button className="min-h-11 px-3 text-rose-600 dark:text-rose-400" onClick={()=>client.current?.remove(p.id)}>Unshare</button>}
        </figure>)}
      </div>}
      {local.length>0 && <details>
        <summary className="cursor-pointer py-3 font-semibold">Share a local photo</summary>
        {local.map(p=><div key={p.id} className="flex flex-wrap items-center gap-2 py-2">
          <img src={p.imageData} className="h-14 w-14 rounded-lg object-cover" alt="" loading="lazy"/>
          <span className="min-w-0 flex-1 break-words">{p.caption}</span>
          <button className={button} onClick={()=>client.current?.share(p)}>Share with partner</button>
        </div>)}
      </details>}
    </> : <details>
      <summary className="cursor-pointer py-3 font-semibold">Connect {profiles[activeProfileKey].name}</summary>
      <p>Use your assigned Supabase account to share weekly points, total workouts and total kg. Photos are shared individually. Your most recent shared totals and photos stay available to your partner after sign out.</p>
      <form className="mt-3 space-y-3" onSubmit={async e=>{
        e.preventDefault();
        if (busy || !client.current) return;
        const fields=new FormData(e.currentTarget);
        e.currentTarget.reset();
        setNotice('');
        setBusy(true);
        try { await client.current.login(String(fields.get('email')),String(fields.get('password'))); }
        finally { setBusy(false); }
      }}>
        <label className="block">Email<input className={input} type="email" name="email" autoComplete="username" required/></label>
        <label className="block">Password<input className={input} type="password" name="password" autoComplete="current-password" required/></label>
        <button className={button} disabled={busy}>{busy ? 'Connecting…' : 'Sign in and share scores'}</button>
      </form>
    </details>}
    {pushEnabled && ('serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window ?
      <details>
        <summary className="cursor-pointer py-3 font-semibold">Workout notifications</summary>
        <p>Choose training days and times in Johannesburg time. Reminders continue after sign out until you stop them.</p>
        {board && <>
          <div className="my-3 flex flex-wrap gap-2">{daysOfWeek.map((label,i)=>
            <button key={label} aria-pressed={days.includes(i)} className={days.includes(i) ? button : 'min-h-11 rounded-xl border px-3'}
              onClick={()=>setDays(old=>old.includes(i)?old.filter(day=>day!==i):[...old,i])}>{label}</button>)}</div>
          {times.map((time,i)=><div key={i} className="mb-2 flex items-center gap-2">
            <input type="time" className={input} aria-label={'Reminder '+(i+1)} value={time}
              onChange={e=>setTimes(times.map((t,j)=>j===i ? e.target.value : t))}/>
            {times.length>1 && <button className="min-h-11" onClick={()=>setTimes(times.filter((_,j)=>j!==i))}>Remove</button>}
          </div>)}
          {times.length<8 && <button className="min-h-11 px-2" onClick={()=>setTimes([...times,''])}>Add time</button>}
          <button className={button} onClick={()=>client.current?.push(true,[...new Set(times)],days)}>Apply push schedule</button>
        </>}
        <button className="min-h-11 px-2 text-rose-600 dark:text-rose-400" onClick={()=>client.current?.push(false,[],[])}>Stop on this phone</button>
      </details> : <p>Open Gymie from your iPhone Home Screen to enable notifications.</p>)}
    <p role="status">{notice}</p>
  </section>;
}
