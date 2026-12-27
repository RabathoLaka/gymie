import React, { useState } from 'react';
import { getActiveUser, authFetch } from '../lib/firebase';
import { accountStorage, privateBuild } from '../utils/accountStorage';
import { importGymieBackup } from '../utils/v13Import';
import { INITIAL_PROFILES } from '../data/gymieData';

interface Preview {
  activeProfileKey:'male'|'female'; profiles:number; workouts:number; meals:number;
  bookings:number; trailSessions:number; communityPhotos:number;
}
const button='min-h-11 px-3 rounded-xl border border-blue-600 text-blue-700 dark:text-blue-300 disabled:opacity-50';
export function LegacyImport(){
  const [preview,showPreview]=useState<Preview|null>(null);
  const [photos,setPhotos]=useState(false);
  const [busy,setBusy]=useState(false);
  const [message,say]=useState('');
  const currentUser = getActiveUser();
  if(!privateBuild || !currentUser?.emailVerified) return null;
  const uid=currentUser.uid;

  async function read(accept:boolean) {
    if(busy || uid!==getActiveUser()?.uid)return;
    if(accept && (!preview || !window.confirm('Merge only this Studio profile into this device and reload Gymie? Sync will pause until you enable it again. Existing records and active sessions stay on this device.')))return;
    setBusy(true);say('');
    try {
      const res=await authFetch('/api/legacy/studio',accept?{
        method:'POST',body:JSON.stringify({confirm:true,profile:preview?.activeProfileKey,photos}),
        signal:AbortSignal.timeout(30000)
      }:{signal:AbortSignal.timeout(15000)});
      if(!res.ok) {
        say(res.status===403?'Import requires the original two Studio partner assignments on this server.':'Studio records are unavailable. Please retry later.');
        return;
      }
      const data=await res.json();
      if(getActiveUser()?.uid!==uid)return;
      if(!accept){
        showPreview(data);setPhotos(false);return;
      }
      const key=preview?.activeProfileKey;
      if (!key || data.activeProfileKey!==key || Object.keys(data.profiles).some(p=>p!==key)) throw Error();
      for (const kind of ['workouts','meals','bookings','trailSessions','communityPhotos']) {
        if(!photos && kind==='communityPhotos') {delete data[kind]; continue;}
        if(!Array.isArray(data[kind]) || data[kind].some((r:{profileKey:string})=>r.profileKey!==key))throw Error();
      }
      // A profile row was optional in Studio. Reuse only this slot when just logs exist.
      if(!data.profiles[key]) {
        const saved=JSON.parse(accountStorage.getItem('gymie_v14_state')||'{}');
        data.profiles[key]=saved.profiles?.[key]??INITIAL_PROFILES[key];
      }
      const payload=JSON.stringify({format:'gymie-15',state:data});
      const previous=accountStorage.getItem('sync');
      accountStorage.setItem('sync','no');
      let report:string;
      try { report=importGymieBackup(payload); }
      catch (e) {
        if(previous==='yes')accountStorage.setItem('sync','yes');
        throw e;
      }
      window.alert(report+' Review your records in Account before resuming sync.');
      location.reload();
    } catch {
      say('Could not merge these records. Check the network and device storage, or import your Studio backup instead.');
    } finally { setBusy(false); }
  }
  return <details className="mt-4 rounded-2xl border border-slate-300 dark:border-slate-700 p-4 space-y-3">
    <summary className="min-h-11 cursor-pointer font-semibold">Import my earlier Studio records</summary>
    <p className="text-sm">Read your assigned profile from this server’s earlier Studio database. The original stays untouched. Shared exercises without individual ownership stay there.</p>
    <button type="button" className={button} disabled={busy} onClick={()=>void read(false)}>Preview my records</button>
    {preview&&<>
      <p className="text-sm">Profile {preview.activeProfileKey==='male'?'1':'2'} · {preview.workouts} workouts · {preview.meals} meals · {preview.trailSessions} routes · {preview.bookings} class plans · {preview.communityPhotos} photos.</p>
      {preview.communityPhotos>0&&<label className="flex gap-2 items-center min-h-11 text-sm">
        <input type="checkbox" disabled={busy} checked={photos} onChange={e=>setPhotos(e.target.checked)}/>
        Include my supported photos on this device
      </label>}
      <p className="text-sm">Existing matching records take priority. Sync pauses after import. Check the results before turning it back on.</p>
      <div className="flex flex-wrap gap-2">
        <button type="button" className={button} disabled={busy||!(preview.workouts+preview.meals+preview.trailSessions+preview.bookings+preview.profiles+(photos?preview.communityPhotos:0))} onClick={()=>void read(true)}>Merge my records</button>
        <button type="button" className={button} disabled={busy} onClick={()=>{showPreview(null);say('')}}>Cancel</button>
      </div>
    </>}
    <p role="status" className="text-sm">{busy?'Checking Studio…':message}</p>
  </details>;
}
