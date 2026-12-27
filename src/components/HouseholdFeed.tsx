import { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronDown, UsersRound } from 'lucide-react';
import { authFetch, getActiveUser } from '../lib/firebase';
import { privateBuild } from '../utils/accountStorage';

type Member = {
  name:string; days:number; workouts:number; km:number; recovery:number;
  nutrition:null|{calories:number;protein:number};
  sessions:{day:string;activity:string;minutes:number;sets:number}[];
  photoCount:number; photos:{image:string;caption:string}[];
};
type Feed={configured:boolean;sharing:boolean;self:Member|null;partner:Member|null;revision:number};
const control='inline-flex items-center justify-center rounded-xl font-semibold min-h-11 px-3 text-sm bg-blue-50 text-blue-800 dark:bg-blue-950 dark:text-blue-100';

export function HouseholdFeed() {
  const owner=getActiveUser()?.uid;
  if(!privateBuild||!owner)return null;
  return <SharedRecords key={owner} uid={owner}/>;
}
function SharedRecords({uid}:{uid:string}){
  const [data,setData]=useState<Feed|null>(null);
  const [expanded,expand]=useState(false);
  const [photos,showPhotos]=useState(false);
  const [issue,say]=useState('');
  const [busy,saving]=useState(false);
  const request=useRef<AbortController|null>(null);
  const load=useCallback(async()=>{
    const current=new AbortController();
    request.current?.abort();
    request.current=current;
    try{
      const res=await authFetch('/api/account/household'+(photos?'?photos=1':''),{signal:current.signal});
      if(!res.ok)throw Error();
      const next:Feed=await res.json();
      if(current.signal.aborted||getActiveUser()?.uid!==uid)return;
      setData(next);say('');
    }catch{
      if(!current.signal.aborted)say('Could not refresh household records. Reconnect to try again.');
    }
  },[uid,photos]);
  useEffect(()=>{
    const resume=()=>{if(!document.hidden&&!busy)void load()};
    resume();
    const timer=window.setInterval(resume,20000);
    document.addEventListener('visibilitychange',resume);
    window.addEventListener('online',resume);
    window.addEventListener('gymie-cloud-saved',resume);
    return ()=>{
      request.current?.abort();window.clearInterval(timer);
      document.removeEventListener('visibilitychange',resume);
      window.removeEventListener('online',resume);
      window.removeEventListener('gymie-cloud-saved',resume);
    };
  },[busy,load]);
  const share=async()=>{
    if(!data||busy)return;
    saving(true);request.current?.abort();
    try{
      const response=await authFetch('/api/account/partner-sharing',{method:'PUT',body:JSON.stringify({enabled:!data.sharing})});
      const result=await response.json();
      if(!response.ok)throw Error(result.error);
      if(getActiveUser()?.uid===uid)setData({...data,sharing:result.sharing});
    }catch{say('Your sharing setting could not be saved. Try again after sync.');}
    finally{saving(false);}
  };
  if(data&&!data.configured)return null;
  const partner=data?.partner;
  return <section aria-label="Household progress" className="rounded-3xl bg-white p-4 sm:p-5 dark:bg-slate-900">
    <div className="flex items-center gap-2 text-sm font-semibold">
      <UsersRound size={18} aria-hidden className="text-gymie-accent"/>
      <h2 className="text-lg font-extrabold">Together</h2>
      <span className="ml-auto text-xs text-slate-500 dark:text-slate-300">Last 7 days</span>
    </div>
    {issue&&<p role="status" className="mt-2 text-sm">{issue} <button className={control} onClick={()=>void load()}>Retry</button></p>}
    {!data&&!issue&&<p role="status" className="py-2 text-sm">Opening shared records…</p>}
    {data&&<>
      <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">Days with a workout, outdoor session or recovery</p>
      <ol className="mt-3 space-y-3">
        {[{member:data.self,name:'You'},{member:partner,name:partner?.name||'Partner'}].sort((a,b)=>(b.member?.days??0)-(a.member?.days??0)).map(({member,name},i)=>
          member&&<li key={i} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1">
            <strong className="truncate">{name}</strong><span className="tabular-nums font-bold">{member.days} / 7</span>
            <div className="col-span-2 rounded-full bg-slate-100 dark:bg-slate-800"><div className="h-2 rounded-full" style={{width:(member.days/7*100)+'%',background:member===data.self?'var(--gymie-accent)':'#8456e8'}}/></div>
            <span className="col-span-2 text-xs text-slate-600 dark:text-slate-300">{member.workouts} workouts · {member.km} km · {member.recovery} recovery days</span>
          </li>)}
      </ol>
      {!partner&&<p className="text-sm py-3">Your partner’s activity will appear after they sign in and share their first records.</p>}
      {partner&&<button className="flex w-full min-h-12 items-center justify-between gap-2 text-sm font-bold text-blue-700 dark:text-blue-300" aria-expanded={expanded}
        onClick={()=>{expand(!expanded);showPhotos(false)}}>Activity &amp; photos <ChevronDown size={18} aria-hidden/></button>}
      {partner&&expanded&&<div className="pb-3 text-sm">
        {partner.nutrition&&<p className="mb-2">Food today · {partner.nutrition.calories} kcal · {partner.nutrition.protein} g protein</p>}
        {partner.sessions.map((s,i)=><div key={i} className="flex flex-wrap justify-between gap-1 border-t border-slate-100 py-2 dark:border-slate-700">
          <span className="break-words">{s.activity}</span><span>{s.day.slice(5).split('-').reverse().join('/')} · {s.minutes} min{s.sets>0?' · '+s.sets+' sets':''}</span></div>)}
        {partner.photoCount>0&&!photos&&<button className={control} onClick={()=>showPhotos(true)}>View shared photos ({partner.photoCount})</button>}
        {photos&&<div className="grid grid-cols-2 gap-3">{partner.photos.map((photo,i)=><figure key={i}><img className="aspect-square w-full rounded-2xl object-cover" alt={photo.caption||'Community workout'} src={photo.image} loading="lazy"/><figcaption className="mt-1 break-words">{photo.caption}</figcaption></figure>)}</div>}
      </div>}
      <details className="border-t border-slate-100 dark:border-slate-700">
        <summary className="min-h-11 py-3 cursor-pointer text-sm font-semibold">Partner sharing · {data.sharing?'On':'Off'}</summary>
        <p className="mb-2 text-sm">Share your weekly activity, workout titles, food totals and community photos with your partner. GPS tracks, health measurements, private notes and chats stay out of this view.</p>
        <button disabled={busy} className={control} onClick={()=>void share()}>{busy?'Saving…':data.sharing?'Stop sharing':'Share with partner'}</button>
      </details>
    </>}
  </section>;
}
