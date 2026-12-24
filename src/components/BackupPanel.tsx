import {useState} from 'react';
import {exportGymieBackup, importGymieBackup} from '../utils/v13Import';

export function BackupPanel({signedIn}:{signedIn:boolean}) {
  const [message, status] = useState('');
  const button = 'inline-flex min-h-11 items-center rounded-xl px-4 text-sm font-semibold border border-blue-600 text-blue-700 dark:text-blue-300 cursor-pointer';
  function save() {
    try {
      const link = document.createElement('a');
      link.download = 'gymie-private-' + new Date().toISOString().slice(0, 10) + '.json';
      link.href = URL.createObjectURL(new Blob([exportGymieBackup()], {type:'application/json'}));
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 30000);
    } catch { status('Cannot read this browser’s storage. Keep this window open.'); }
  }
  async function restore(file: File) {
    try {
      if (file.size > 12 * 1024 * 1024) throw new Error('Choose a Gymie backup under 12 MB.');
      if (!confirm('Merge saved records into this browser and reload Gymie? Only use your own private Gymie backup.')) return;
      const message = importGymieBackup(await file.text());
      window.alert(message);
      location.reload();
    } catch (e) { status(e instanceof Error ? e.message : 'Could not import this file.'); }
  }
  return <details className="mt-5 rounded-2xl border border-slate-200 p-4 dark:border-slate-800">
    <summary className="cursor-pointer py-3 font-bold">Transfer or back up Gymie</summary>
    <p className="mb-4 text-sm">Save a private copy before moving devices. The file can include both profiles, workout history and photos. Keep it in a secure folder.</p>
    <div className="flex flex-wrap gap-2">
      <button className={button} onClick={save}>Save backup</button>
      {signedIn ? <p>Sign out before restoring a private backup.</p> : <label className={button+' focus-within:ring-2'}>Import backup<input className="sr-only" type="file" accept=".json,application/json" onChange={e=>{const file=e.target.files?.[0];e.target.value=''; if(file)void restore(file)}} /></label>}
    </div>
    <p role="status" className="mt-2 text-sm">{message}</p>
  </details>
}
