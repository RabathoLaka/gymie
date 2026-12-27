import { ArrowLeft, ArrowRight, Eye, EyeOff, LockKeyhole, Mail, MailCheck, UserRound } from 'lucide-react';
import { BRAND_ASSETS } from '../data/gymieData';
import React, {createContext, useContext, useEffect, useState} from 'react';
import type {User} from 'firebase/auth';
import {auth,authFetch,connectHousehold,logOut,observeUser,providerLogin,registerWithEmail,reloadCurrentUser,requestPasswordReset,resendVerificationEmail,signInWithEmail} from '../lib/firebase';
import {accountStorage as store, bindAccount, privateBuild, readSnapshot, storagePrefix, storeSnapshot, type AccountSnapshot} from '../utils/accountStorage';
import {progressFor, usernamePattern, validGoal, type Group, type GroupGoal, type GroupRecords} from '../utils/accountCommunity';
import {getLocalIsoDate} from '../utils/workoutSession';

const primary='min-h-12 rounded-2xl bg-blue-700 px-4 py-3 font-bold text-white disabled:opacity-60';
const secondary='min-h-11 rounded-xl border border-slate-400 px-3 py-2 font-semibold text-slate-800 dark:text-white';
const authSecondary='min-h-11 rounded-xl border border-slate-300 bg-white px-3 py-2 font-semibold text-slate-900';
const field='block w-full min-w-0 min-h-12 rounded-xl border border-slate-400 bg-white px-3 py-2 text-base text-slate-950 dark:bg-slate-900 dark:text-white';
const panel='my-5 space-y-4 rounded-3xl border border-slate-300 bg-white p-5 text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white';
const notice='text-sm leading-6 text-slate-700 dark:text-slate-200';
type Copy = {revision:number;snapshot:AccountSnapshot|null;username?:string;profile?:string};
const offline = 'Unable to reach your account. Your local copy is safe.';
// Hold the original Firebase session as well as the UID. Signing out and back
// into the same profile must invalidate pending responses from the old session.
function isCurrent(owner:User|null):owner is User {
  return !!owner && owner.emailVerified && auth?.currentUser===owner && auth.currentUser.uid===owner.uid;
}
function requireCurrent(owner:User|null):asserts owner is User {
  if(!isCurrent(owner))throw new Error('Account changed. Try again.');
}
async function api(owner:User|null,path:string,method='GET',data?:unknown) {
  requireCurrent(owner);
  const response=await authFetch('/api/account'+path,{method,body:data===undefined?undefined:JSON.stringify(data)});
  requireCurrent(owner);
  const result=await response.json().catch(()=>null);
  requireCurrent(owner);
  if (!response.ok) throw new Error(result?.error || offline);
  return result;
}
function saveJson(data:unknown, filename:string) {
  const a=document.createElement('a');
  a.href=URL.createObjectURL(new Blob([JSON.stringify(data)],{type:'application/json'}));
  a.download=filename+'.json';
  a.click();
  setTimeout(()=>URL.revokeObjectURL(a.href),30000);
}
function formatAuthError(error: any, providerLabel?: string): string {
  switch (error?.code) {
    case 'auth/popup-blocked':
      return 'Allow the sign-in window or open Gymie in Safari.';
    case 'auth/popup-closed-by-user':
    case 'auth/cancelled-popup-request':
      return 'Sign-in was cancelled before finishing. Try again when ready.';
    case 'auth/operation-not-allowed':
      return providerLabel
        ? `${providerLabel} sign-in has not been enabled on this Firebase project yet. Enable it under Authentication → Sign-in method or use an enabled option.`
        : 'This sign-in provider has not been enabled on this Firebase project yet. Enable it under Authentication → Sign-in method or use another sign-in option.';
    case 'auth/unauthorized-domain':
      return 'This preview domain is not authorised for sign-in yet. Add this host under Firebase Authentication → Settings → Authorised domains.';
    case 'auth/account-exists-with-different-credential':
      return 'An account with this email already exists using a different sign-in method.';
    case 'auth/too-many-requests':
      return 'Too many sign-in attempts. Wait a moment and try again.';
    case 'auth/network-request-failed':
      return 'Unable to reach the sign-in service. Check your connection and try again.';
    default:
      return 'Check your details or try another sign-in option.';
  }
}
function Login({user,check,error}:{user:User|null;check:(user:User)=>Promise<void>;error:string}) {
  const [mode,change]=useState<'register'|'login'|'recover'>('login');
  const [message,say]=useState('');
  const [busy,setBusy]=useState(false);
  const [reveal, setReveal]=useState(false);
  const [resetSent, setResetSent]=useState(false);
  const go=(page:typeof mode)=>{
    say('');
    setResetSent(false);
    setReveal(false);
    change(page);
  };
  const submit=async (run:()=>Promise<unknown>, providerLabel?:string)=>{
    setBusy(true);say('');
    try {await run();}
    catch(e:any) {
      say(formatAuthError(e, providerLabel));
    } finally {setBusy(false);}
  };
  const recovery=mode==='recover';
  const registering=mode==='register';
  const title=user?(user.emailVerified?'Account access':'Check your inbox'):
    registering?'Create your account':recovery?(resetSent?'Check your inbox':'Reset your password'):'Welcome back';
  return <main className="gy-auth">
    <div className="gy-auth-frame">
      <div className="gy-auth-picture" aria-hidden="true">
        <img src={BRAND_ASSETS.virtualStudio} alt="" fetchPriority="high" />
      </div>
      <section className="gy-auth-sheet" aria-labelledby="auth-heading">
        <div className="gy-auth-brand">
          {recovery || user && !user.emailVerified ?
            <span>{resetSent || user ? <MailCheck size={38}/> : <LockKeyhole size={36}/>}</span>
            : <img src={BRAND_ASSETS.logo} width="48" height="48" alt=""/>}
          <span className="font-display">Gymie<span className="text-gymie-accent">.</span></span>
        </div>
        <h1 id="auth-heading">{title}</h1>
      {user ? <>
        <p>{user.emailVerified?'Use an invited sign-in to access your records.':'Open the verification link we sent to '+(user.email||'your email address')+', then return here.'}</p>
        <div className="flex flex-wrap justify-center gap-2">
          <button className={primary} disabled={busy} onClick={()=>submit(async()=>{
            if (await reloadCurrentUser() && isCurrent(user)) await check(user);
            else say('Your email has not been verified yet.');
          })}>{user.emailVerified?'Try again':'I verified my email'}</button>
          {!user.emailVerified&&<button className={authSecondary} disabled={busy} onClick={()=>submit(async()=>{await resendVerificationEmail();say('Verification link sent.');})}>Resend link</button>}
          <button className={authSecondary} onClick={()=>void logOut()}>Use another account</button>
        </div>
      </>:<>
        {resetSent ? <div className="gy-auth-reset" role="status">
          <p>If this email is registered, we sent a link to reset your password.</p>
          <button className="gy-auth-submit" onClick={()=>go('login')}>Back to sign in <ArrowRight size={18}/></button>
          <button type="button" onClick={()=>go('recover')}>Use another email</button>
        </div> : <>
        <p className="gy-auth-intro">{recovery?'Enter your email to receive a reset link.':
          'Use an invited account. Sync stays off until you choose to share your records.'}</p>
        <form key={mode} onSubmit={e=>{
          e.preventDefault();
          const form=new FormData(e.currentTarget);
          const email=String(form.get('email')).trim(),password=String(form.get('password')||'');
          void submit(async()=>{
            if(mode==='recover'){
              await requestPasswordReset(email);
              setResetSent(true);
            } else if(mode==='login') await signInWithEmail(email,password);
            else {
              const username=String(form.get('username')||'').trim().toLowerCase();
              if(!usernamePattern.test(username)) return say('Use 3 to 24 letters, digits or underscores. Start with a letter or digit.');
              if (password!==form.get('confirm')) return say('The passwords must match.');
              await registerWithEmail(email,password,username);
            }
          }, 'Email and password');
        }}>
          {registering&&<label>Username
            <span><UserRound size={17} aria-hidden/><input name="username" autoComplete="username" required maxLength={24} autoCapitalize="none" spellCheck={false} placeholder="Choose a username"/></span>
          </label>}
          <label>{mode==='login'?'Email or username':registering?'Invited email address':'Email address'}
            <span><Mail size={17} aria-hidden/><input name="email" type={mode==='login'?'text':'email'} autoComplete={mode==='login'?'username':'email'} autoCapitalize="none" spellCheck={false} required/></span>
          </label>
          {!recovery&&<label>Password
            <span><LockKeyhole size={17} aria-hidden/>
              <input name="password" type={reveal?'text':'password'} minLength={registering?8:1} autoComplete={registering?'new-password':'current-password'} placeholder={registering?'At least 8 characters':undefined} required/>
            </span>
          </label>}
          {registering&&<label>Confirm password<span><LockKeyhole size={17} aria-hidden/><input name="confirm" type={reveal?'text':'password'} autoComplete="new-password" required/></span></label>}
          {!recovery&&<div className="gy-auth-options">
            <button type="button" aria-pressed={reveal} onClick={()=>setReveal(v=>!v)}>
              {reveal?<EyeOff size={16} aria-hidden/>:<Eye size={16} aria-hidden/>}{reveal?'Hide':'Show'} password
            </button>
            {!registering&&<button type="button" disabled={busy} onClick={()=>go('recover')}>Forgot password?</button>}
          </div>}
          <button type="submit" className="gy-auth-submit" disabled={busy}>
            {recovery?'Send reset link':registering?'Register and verify':'Sign in'} <ArrowRight size={18} aria-hidden/>
          </button>
        </form>
        {!recovery&&<>
          <p className="gy-auth-divider">Or continue with</p>
          <div className="gy-providers">{(['Google','Apple','Facebook'] as const).map(provider=>
            <button key={provider} type="button" disabled={busy} onClick={()=>submit(()=>providerLogin(provider), provider)}>{provider}</button>)}</div>
        </>}
        <button type="button" className="gy-switch" disabled={busy} onClick={()=>go(mode==='login'?'register':'login')}>
          {mode==='login'?<>New to Gymie? <strong>Create account</strong></>:<><ArrowLeft size={16} aria-hidden/>Back to sign in</>}
        </button>
        </>}
      </>}
      <p className="gy-auth-status" role="status">{busy?'Please wait…':message||error}</p>
      </section>
    </div>
  </main>;
}
const SyncContext=createContext({owner:null as User|null,message:'',sync:async()=>{},allow:(_enabled:boolean)=>{},enabled:false});
function Workspace({children,user}:{children:React.ReactNode;user:User}) {
  const [enabled,setEnabled]=useState(()=>store.getItem('sync')==='yes');
  const [message,say]=useState('');
  const working=React.useRef(false);
  const sync=React.useCallback(async()=>{
    if (working.current || !isCurrent(user) || store.getItem('sync')!=='yes') return;
    working.current=true;
    try {
      const marker=store.getItem('dirty');
      const revision=Number(store.getItem('revision')||0);
      if (!marker) {
        const remote:Copy=await api(user,'/snapshot');
        if(!isCurrent(user)||store.getItem('sync')!=='yes')return;
        say(remote.revision!==revision?'Another device has changes. Review the cloud copy.':'Up to date.');
      } else {
        const result=await api(user,'/snapshot','PUT',{revision,snapshot:readSnapshot()});
        if(!isCurrent(user))return;
        // A cloud restore or another tab may already have advanced this device.
        if(Number(store.getItem('revision')||0)!==revision)return;
        store.setItem('revision',String(result.revision));
        const unchanged=store.getItem('dirty')===marker;
        if(unchanged)store.removeItem('dirty');
        if(store.getItem('sync')==='yes')say(unchanged?'Saved privately.':'More changes are waiting to sync.');
      }
    } catch (e) {if(isCurrent(user) && store.getItem('sync')==='yes')say(e instanceof Error?e.message:offline);}
    finally {working.current=false;}
  },[user]);
  useEffect(()=>{
    if (!enabled) return;
    let timer:number;
    function schedule(){window.clearTimeout(timer);timer=window.setTimeout(()=>void sync(),2500);}
    schedule();
    window.addEventListener('gymie-private-update',schedule);
    window.addEventListener('online',schedule);
    const id=window.setInterval(()=>{if(!document.hidden&&navigator.onLine)void sync();},90000);
    return ()=>{window.clearTimeout(timer);window.clearInterval(id);window.removeEventListener('gymie-private-update',schedule);window.removeEventListener('online',schedule);};
  },[enabled,sync]);
  const allow=(on:boolean)=>{
    if(!isCurrent(user))return;
    store.setItem('sync',on?'yes':'no');
    setEnabled(on);say(on?'Sync enabled on this device.':'Sync paused. Existing cloud copies stay private.');
  };
  return <SyncContext.Provider value={{owner:user,message,sync,enabled,allow}}>{children}</SyncContext.Provider>;
}
function PrivateGate({children}:{children:React.ReactNode}) {
  const [user,setUser]=useState<User|null>(null);
  const [phase,setPhase]=useState<'loading'|'login'|'ready'|'unavailable'>('loading');
  const [error,say]=useState('');
  // Switch to the loading screen first so the outgoing workspace can flush
  // its drafts into its original namespace before another account is bound.
  const [attempt,retry]=useState(0);
  const generation=React.useRef(0);
  const check=React.useCallback(async(person:User|null)=>{
    if(auth?.currentUser!==person)return;
    generation.current++;
    setPhase('loading');setUser(person);say('');
    retry(n=>n+1);
  },[]);
  useEffect(()=>{
    if(!attempt)return;
    const request=generation.current;
    let live=true;
    const current=()=>live && request===generation.current && isCurrent(user);
    bindAccount('');
    if(!user?.emailVerified){setPhase('login');return;}
    const verify=async(person:User)=>{
      try {
        if(!current())return;
        if(!navigator.onLine) {
          bindAccount(person.uid);
          if(Number(store.getItem('approvedUntil')||0)<=Date.now()) throw new Error('Go online to verify this device.');
        } else {
          const copy:Copy=await api(person,'/snapshot');
          if(!current())return;
          bindAccount(person.uid);
          if(copy.snapshot && !Object.keys(readSnapshot()).length)storeSnapshot(copy.snapshot,copy.revision);
          if(!store.getItem('gymie_device_prefs_v1') && copy.profile) {
            store.setItem('gymie_device_prefs_v1',JSON.stringify({setupDone:false,defaultProfileKey:copy.profile}));
          }
          if(!copy.username && person.providerData.some(p=>p.providerId==='password') &&
              person.displayName && usernamePattern.test(person.displayName)) {
            await api(person,'/username','PUT',{username:person.displayName}).catch(()=>{});
          }
          if(!current())return;
          store.setItem('approvedUntil',String(Date.now()+86400000));
        }
        setPhase('ready');
      } catch(e) {
        if(!current())return;
        bindAccount('');
        setPhase('login');say(e instanceof Error?e.message:offline);
      }
    };
    void verify(user);
    return ()=>{live=false;};
  },[attempt,user]);
  useEffect(()=>{
    let stop:(()=>void)|undefined, live=true;
    void connectHousehold().then(ok=>{
      if(!live)return;
      if(!ok){setPhase('unavailable');return;}
      stop=observeUser(person=>{if(live)void check(person);});
    }).catch(()=>{if(live)setPhase('unavailable');});
    return ()=>{live=false;stop?.();};
  },[check]);
  if(phase==='loading')return <main className="gy-auth flex items-center justify-center px-5"><p className="rounded-3xl border border-slate-200 bg-white px-6 py-5 text-slate-900 shadow-sm" role="status">Opening your account…</p></main>;
  if(phase==='unavailable')return <main className="gy-auth flex items-center justify-center px-5"><section className="max-w-md space-y-4 rounded-3xl border border-slate-200 bg-white p-6 text-slate-900 shadow-sm"><div className="gy-auth-brand"><img src={BRAND_ASSETS.logo} width="44" height="44" alt=""/><span className="font-display">Gymie<span className="text-gymie-accent">.</span></span></div><h1 className="text-xl font-bold text-center">Private sign-in is unavailable</h1><p className="text-sm text-slate-600 text-center">Check the network and this host’s account configuration. Your records are untouched.</p><button className={primary+' w-full'} onClick={()=>location.reload()}>Retry</button></section></main>;
  if(phase==='ready'&&user)return <Workspace key={user.uid} user={user}>{children}</Workspace>;
  return <Login user={user} check={check} error={error}/>;
}
export function AccountGate({children}:{children:React.ReactNode}) {
  return privateBuild?<PrivateGate>{children}</PrivateGate>:<>{children}</>;
}

function GroupControls({records}:{records:GroupRecords}) {
  const {owner}=useContext(SyncContext);
  const [groups,setGroups]=useState<Group[]>([]);
  const [alias,setAlias]=useState('');
  const [msg,say]=useState('');
  const [busy,wait]=useState(false);
  const today=getLocalIsoDate();
  async function refresh(body?:Record<string,unknown>) {
    wait(true);say('');
    try {
      if(body)await api(owner,'/groups','POST',body);
      const next=await api(owner,'/groups');
      if(!isCurrent(owner))return;
      setGroups(next);
      if(body)say('Challenge updated.');
    } catch(e) {say(e instanceof Error?e.message:offline);}
    finally {wait(false);}
  }
  useEffect(()=>{void refresh();},[]);
  return <details className={panel}>
    <summary className="cursor-pointer py-3 text-lg font-bold">Private challenges</summary>
    <p className={notice}>Start solo or invite any number of authorised members. Only a nickname, your selected total and goal badge can appear on the board. Sharing is off until you choose it.</p>
    <form className="space-y-3" onSubmit={e=>{
      e.preventDefault();
      const data=new FormData(e.currentTarget);
      const goal:GroupGoal={title:String(data.get('title')),starts:String(data.get('starts')),ends:String(data.get('ends')),target:Number(data.get('target')),metric:data.get('metric') as GroupGoal['metric']};
      if(!validGoal(goal))return say('Check your challenge dates, name and target.');
      void refresh({...goal,action:'create'});
    }}>
      <label className="block">Challenge name<input className={field} name="title" required minLength={2} maxLength={70}/></label>
      <label className="block">Measure<select className={field} name="metric"><option value="sessions">Saved sessions</option><option value="distance">Route kilometres</option><option value="recovery">Recovery days</option></select></label>
      <label className="block">Target<input className={field} type="number" name="target" min={1} max={9999} required/></label>
      <label className="block">Starts<input className={field} type="date" name="starts" defaultValue={today} required/></label>
      <label className="block">Ends<input className={field} type="date" name="ends" defaultValue={getLocalIsoDate(new Date(Date.now()+6*86400000))} required/></label>
      <button className={primary} disabled={busy}>Create challenge</button>
    </form>
    <form className="space-y-2" onSubmit={e=>{e.preventDefault();void refresh({action:'join',invitation:String(new FormData(e.currentTarget).get('code')).trim()});}}>
      <label className="block">Invitation code<input className={field} name="code" required autoCapitalize="none"/></label>
      <button className={secondary} disabled={busy}>Join privately</button>
    </form>
    <label className="block">Board nickname<input className={field} value={alias} maxLength={24} onChange={e=>setAlias(e.target.value)}/></label>
    <button className={secondary} disabled={busy} onClick={()=>void refresh()}>Refresh comparisons</button>
    <p role="status">{msg}</p>
    {groups.map(g=>{
      const value=progressFor(g,records,today);
      const action=(name:string,payload:Record<string,unknown>={})=>void refresh({id:g.id,action:name,...payload});
      return <article key={g.id} className="space-y-3 border-t border-slate-300 pt-4">
        <h3 className="break-words text-lg font-bold">{g.title}</h3>
        <p>{g.starts} to {g.ends}</p>
        <p>{value} / {g.target} {g.metric==='distance'?'km':g.metric==='recovery'?'recovery days':'sessions'} {value>=g.target?' · Goal badge earned':''}</p>
        <progress className="w-full" aria-label={g.title} value={Math.min(g.target,value)} max={g.target}/>
        {g.invitation&&<label className="block">Share this invite only with chosen members<input readOnly className={field} onFocus={e=>e.target.select()} value={g.invitation}/></label>}
        <div className="flex flex-wrap gap-2">
          {g.host&&<button disabled={busy} className={secondary} onClick={()=>action(g.invitation?'revoke':'invite')}>{g.invitation?'Revoke invite':'Create private invite'}</button>}
          <button className={secondary} disabled={busy||!alias.trim()} onClick={()=>action('share',{alias,progress:value,milestone:value>=g.target})}>Share {value} with group</button>
          {g.progress!=null&&<button className={secondary} disabled={busy} onClick={()=>action('hide')}>Withdraw my total</button>}
          <button className={secondary} disabled={busy} onClick={()=>{if(confirm(g.host?'Close the challenge and remove its shared totals for everyone?':'Leave and withdraw your total?'))action(g.host?'close':'leave');}}>{g.host?'Close challenge':'Leave'}</button>
        </div>
        {g.progress!=null?<ol>{g.board.map((person,i)=><li className="break-words" key={i}>{person.alias} · {person.progress} {person.milestone}</li>)}</ol>:<p className={notice}>Share a total to see comparisons. No raw records are shared.</p>}
      </article>;
    })}
  </details>;
}
export function AccountAccess(records:GroupRecords) {
  const {owner,sync,enabled,allow,message}=useContext(SyncContext);
  const [noticeText,say]=useState('');
  const [username,setUsername]=useState('');
  const [busy,setBusy]=useState(false);
  const [phrase,setPhrase]=useState('');
  async function run(fn:()=>Promise<unknown>){
    setBusy(true);say('');
    try{requireCurrent(owner);await fn();}catch(e){say(e instanceof Error?e.message:offline);}finally{setBusy(false);}
  }
  async function forgetDevice() {
    requireCurrent(owner);
    const prefix=storagePrefix(owner.uid);
    await logOut();
    if(auth?.currentUser)return;
    // The account alias is unbound at sign-out. Remove only this captured UID,
    // never whichever account happens to be bound after an asynchronous logout.
    for(const key of Object.keys(window.localStorage)) {
      if(key.startsWith(prefix))window.localStorage.removeItem(key);
    }
    location.reload();
  }
  if(!privateBuild)return <section className={panel}><h2 className="text-lg font-bold">On this device</h2><p className={notice}>This installation stores your records locally. Verified sign-in, device sync and group invitations require the private Gymie server. Back up before changing device.</p></section>;
  return <>
    <section className={panel}>
      <h2 className="text-xl font-bold">Private account</h2>
      <p className="break-all">{owner?.email}</p>
      <form onSubmit={e=>{e.preventDefault();void run(async()=>{
        const saved=await api(owner,'/username','PUT',{username});
        say('Sign-in username saved as '+saved.username+'.');
      });}}>
        <label>Set or change username<input value={username} autoComplete="username" required minLength={3} maxLength={24} onChange={e=>setUsername(e.target.value)} className={field}/></label>
        <button className={secondary+' mt-2'} disabled={busy}>Save username</button>
      </form>
      <p className={notice}>Sync includes all profiles in this account, training, photos, health, nutrition, saved locations, coaching notes and unfinished sessions. Only enable it for records you have permission to upload.</p>
      <label className="flex min-h-12 items-center gap-3"><input type="checkbox" className="h-5 w-5" checked={enabled} onChange={e=>allow(e.target.checked)}/>Sync this device to my private account</label>
      <p role="status">{message}</p>
      <div className="flex flex-wrap gap-2">
        {enabled&&<button className={primary} disabled={busy} onClick={()=>void sync()}>Sync now</button>}
        <button className={secondary} disabled={busy} onClick={()=>void run(async()=>{
          const marker=store.getItem('dirty'), revision=store.getItem('revision');
          const data:Copy=await api(owner,'/snapshot');
          requireCurrent(owner);
          if(marker!==store.getItem('dirty') || revision!==store.getItem('revision'))
            return say('Your records changed while loading. Review the cloud copy again.');
          if(!data.snapshot)return say('No saved cloud copy.');
          if(!confirm('Replace this device’s private records, including any active session, with cloud revision '+data.revision+'? Save a backup first.'))return;
          requireCurrent(owner);
          storeSnapshot(data.snapshot,data.revision);location.reload();
        })}>Review cloud copy</button>
        <button className={secondary} disabled={busy} onClick={()=>void run(async()=>{
          if(!confirm('Download a private file containing your health, location and account data? Store it securely.'))return;
          const cloud:Copy=await api(owner,'/snapshot');
          const groups:Group[]=await api(owner,'/groups');
          requireCurrent(owner);
          const ownMemberships=groups.map(({board,invitation,...own})=>own);
          saveJson({format:'gymie-account-15',local:readSnapshot(),cloud,ownMemberships},'gymie-private-export');
        })}>Export my account</button>
        <button className={secondary} disabled={busy} onClick={()=>void run(logOut)}>Sign out</button>
      </div>
      <details>
        <summary className="cursor-pointer py-3 font-semibold">Remove records</summary>
        <p className={notice}>Clear only this device, or delete your private account, all its synced records and challenges you host. Account deletion requires a recent sign-in. Backups and copies on other devices must be removed separately.</p>
        <button className={secondary+' my-3'} disabled={busy} onClick={()=>void run(async()=>{
          if(!confirm('Remove the offline records for this account on this device and sign out?')) return;
          allow(false);await forgetDevice();
        })}>Clear this device</button>
        <label className="block">Type DELETE to remove your account<input value={phrase} onChange={e=>setPhrase(e.target.value)} className={field}/></label>
        <button className="mt-2 min-h-12 rounded-xl bg-red-700 px-4 font-bold text-white disabled:opacity-50" disabled={busy||phrase!=='DELETE'} onClick={()=>void run(async()=>{
          if(!confirm('Permanently delete this account? This cannot be undone.'))return;
          allow(false);await api(owner,'','DELETE',{confirm:phrase});await forgetDevice();
        })}>Delete account permanently</button>
      </details>
      <p role="status">{noticeText}</p>
    </section>
    <GroupControls records={records}/>
  </>;
}
