import {useState} from 'react';
import {getActiveUser} from '../lib/firebase';
import {accountStorage as localStorage, privateBuild} from '../utils/accountStorage';
import {exportGymieBackup, importGymieBackup, recoverLegacyRoute} from '../utils/v13Import';

export function BackupPanel({signedIn}:{signedIn:boolean}) {
  const [message,status]=useState('');
  const button='inline-flex min-h-11 items-center rounded-xl px-4 text-sm font-semibold border border-blue-600 text-blue-700 dark:text-blue-300 cursor-pointer';
  // Capture the authenticated owner before opening a file picker or reading a large backup.
  const owner=getActiveUser()?.uid;
  function checkAccess(importing=false) {
    const active = getActiveUser();
    if(privateBuild && (!owner || active?.uid!==owner || !active?.emailVerified))
      throw new Error('Sign in again to access your records.');
    if(importing && ((privateBuild && localStorage.getItem('sync')==='yes') || (!privateBuild && signedIn)))
      throw new Error('Pause cloud sync before importing. You can review your records here before enabling it again.');
  }
  let hasLegacyRoute=false;
  try { hasLegacyRoute=!!localStorage.getItem('gymie_active_route_draft_v2'); } catch { /* Device storage unavailable. */ }
  function recover() {
    try {
      checkAccess(true);
      if(!confirm('Does the old route on this device belong to the active profile? Restore it paused, including saved GPS points?'))return;
      recoverLegacyRoute(localStorage);
      location.reload();
    } catch(e) { status(e instanceof Error?e.message:'Could not restore this route.'); }
  }
  function save() {
    try {
      checkAccess();
      const link=document.createElement('a');
      link.download='gymie-private-'+new Date().toISOString().slice(0,10)+'.json';
      link.href=URL.createObjectURL(new Blob([exportGymieBackup(localStorage)],{type:'application/json'}));
      link.click();
      setTimeout(()=>URL.revokeObjectURL(link.href),30000);
      status('Backup prepared. Check your Downloads folder.');
    } catch(e) { status(e instanceof Error?e.message:'Cannot read this device’s records. Keep this window open.'); }
  }
  async function restore(file:File) {
    try {
      checkAccess(true);
      if(file.size>32_000_000)throw new Error('Choose a Gymie JSON file under 32 MB.');
      const text=await file.text();
      if(!confirm('Do you own this backup and have permission to restore every profile it contains? Merge its records into '+(privateBuild?'your signed-in account on this device':'this device')+' and reload Gymie? Existing entries take priority.'))return;
      checkAccess(true);
      const result=importGymieBackup(text,localStorage);
      window.alert(result);
      location.reload();
    } catch(e) { status(e instanceof Error?e.message:'Could not import this file.'); }
  }
  return <details className="mt-5 rounded-2xl border border-slate-200 p-4 dark:border-slate-800">
    <summary className="cursor-pointer py-3 font-bold">Transfer or back up Gymie</summary>
    <p className="mb-4 text-sm">Save your device records before moving. The unencrypted file can include all profiles, club IDs, health data, GPS routes and photos. Store it privately.</p>
    <p className="mb-4 text-sm">To restore a Gymie or AI Studio JSON export, {privateBuild?'pause sync first, then ':''}choose your own file. Device permissions and sharing stay unchanged.</p>
    <div className="flex flex-wrap gap-2">
      <button type="button" className={button} onClick={save}>Save backup</button>
      <label className={button+' focus-within:ring-2'}>Import backup<input className="sr-only" type="file" accept=".json,application/json" onChange={e=>{const file=e.target.files?.[0];e.target.value='';if(file)void restore(file)}} /></label>
      {hasLegacyRoute&&<button type="button" className={button} onClick={recover}>Recover old route</button>}
    </div>
    <p role="status" className="mt-2 text-sm">{message}</p>
  </details>
}
