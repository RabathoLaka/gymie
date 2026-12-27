import React, { useEffect, useState, useSyncExternalStore } from 'react';
import { ChevronDown, ChevronUp, ExternalLink, Music2, Pause, Play, SkipBack, SkipForward, Volume2 } from 'lucide-react';
import { accountStorage, privateBuild } from '../utils/accountStorage';
import { musicSelection, type Provider } from '../utils/musicTransport';
import { connectMusic, disconnectMusic, initialiseMusic, musicSnapshot, subscribeMusic, transport } from '../lib/musicSession';

const KEY='gymie_music_bar_prefs_v1';
const providers={spotify:'Spotify',apple:'Apple Music'};
const sites={spotify:'https://open.spotify.com/',apple:'https://music.apple.com/'};
const button='inline-flex items-center justify-center gap-2 min-h-11 min-w-11 rounded-xl border border-slate-300 dark:border-slate-700 px-3 text-sm font-semibold disabled:opacity-50';
const primary='inline-flex items-center justify-center min-h-11 rounded-xl bg-blue-600 px-4 text-white text-sm font-bold disabled:opacity-50';
function preferences(){
  try {
    const saved=JSON.parse(accountStorage.getItem(KEY)||'{}');
    return {provider:saved.providerFilter==='apple'?'apple' as const:'spotify' as const,
      customUrl:musicSelection(saved.customUrl)?.href||'',
      volume: Number.isInteger(saved.volume)&&saved.volume<=100&&saved.volume>=0 ? Number(saved.volume) : 50};
  } catch { return {provider:'spotify' as const,customUrl:'',volume:50}; }
}
export function MusicBar(){
  const session=useSyncExternalStore(subscribeMusic,musicSnapshot,musicSnapshot);
  const [prefs,setPrefs]=useState(preferences);
  const [expanded,setExpanded]=useState(false);
  const [editing,setEditing]=useState('');
  const [problem,setProblem]=useState('');
  const [embed,setEmbed]=useState(false);
  const {provider,volume,customUrl}=prefs;
  const saved=musicSelection(customUrl);
  const selected=saved?.provider===provider?saved:null;
  const connected=session[provider];
  const canLink=provider==='spotify'?session.spotifyId:session.appleAvailable;
  useEffect(()=>{ if(privateBuild)void initialiseMusic(); },[]);
  function change(next:Partial<typeof prefs>){
    const value={...prefs,...next};
    setPrefs(value);
    try {accountStorage.setItem(KEY,JSON.stringify({providerFilter:value.provider,volume:value.volume,customUrl:value.customUrl}));}
    catch {setProblem('Music preferences could not be saved.');}
  }
  function choose(next:Provider){
    setEmbed(false);setProblem('');change({provider:next});
  }
  function save(event:React.FormEvent){
    event.preventDefault();
    const parsed=musicSelection(editing);
    if(!parsed){setProblem('Paste a playlist, album or song link from music.apple.com or open.spotify.com.');return;}
    setProblem('');setEmbed(false);setEditing('');
    change({provider:parsed.provider,customUrl:parsed.href});
  }
  return <section aria-label="Workout music" className="space-y-3 rounded-2xl border border-slate-200 bg-white p-3 text-slate-900 dark:bg-[#111827] dark:text-white dark:border-slate-700">
    <button type="button" className="flex min-h-11 w-full items-center gap-3 text-left" aria-expanded={expanded} onClick={()=>setExpanded(v=>!v)}>
      <span className="rounded-xl bg-blue-600 p-2.5 text-white"><Music2 size={20}/></span>
      <span className="flex-1"><strong className="block text-sm">Workout music</strong>
        <span className="text-xs">{providers[provider]} · {connected?'Linked':embed?'Player open':'Music options'}</span>
      </span>
      {expanded?<ChevronUp size={18}/>:<ChevronDown size={18}/>}
    </button>
    {connected&&<div className="flex flex-wrap gap-2" role="group" aria-label={providers[provider]+' playback'}>
      {([['previous','Previous',SkipBack],['play','Play or resume',Play],['pause','Pause',Pause],['next','Next',SkipForward]] as const).map(([action,label,Icon])=>
        <button type="button" key={action} className={button} aria-label={label} title={label} disabled={session.busy} onClick={()=>void transport(provider,action,volume)}><Icon size={18}/></button>)}
      <label className="flex flex-1 min-w-24 items-center gap-2 text-xs">
        <Volume2 size={18}/><input aria-label="Requested volume" type="range" min="0" max="100" value={volume}
          className="h-11 min-w-0 w-full" onChange={e=>change({volume:Number(e.target.value)})}/>{volume}%
      </label>
      <button type="button" className={button} disabled={session.busy} onClick={()=>void transport(provider,'volume',volume)}>Set volume</button>
    </div>}
    {session.message&&(connected||expanded)&&<p className="text-xs" role="status">{session.message}</p>}
    <div hidden={!expanded} className="space-y-3">
      <div className="flex flex-wrap gap-2" role="group" aria-label="Music service">
        {(['spotify','apple'] as const).map(p=><button type="button" key={p} aria-pressed={provider===p} disabled={session.busy}
          className={provider===p?primary:button} onClick={()=>choose(p)}>{providers[p]}</button>)}
      </div>
      <p className="text-xs leading-relaxed">{canLink?(provider==='spotify'?'Controls the active Spotify Premium device. Start a queue in Spotify first.':'MusicKit plays in Gymie with Apple Music permission and a supported subscription.'):'Use the official player or app. Direct controls require a configured private Gymie server.'} Your timer and set log stay available. Use device buttons if volume control is restricted.</p>
      <div className="flex flex-wrap gap-2">
        {canLink&&<button type="button" className={button} disabled={session.busy}
          onClick={()=>{setEmbed(false);void (connected?disconnectMusic(provider):connectMusic(provider));}}>
          {connected?'Disconnect':provider==='apple'&&!session.prepared?'Prepare':'Connect'} {providers[provider]}
        </button>}
        <a className={button} target="_blank" rel="noreferrer noopener" href={selected?.href||sites[provider]}>Open {providers[provider]} <ExternalLink size={15}/></a>
      </div>
      <form className="space-y-2" onSubmit={save}>
        <label className="block text-xs">Your playlist, album or song link
          <input type="url" required maxLength={1024} value={editing} onChange={e=>setEditing(e.target.value)}
            placeholder={sites[provider]} className="block mt-1 min-h-11 w-full rounded-xl px-3 text-base bg-slate-100 dark:bg-slate-900"/>
        </label>
        <button type="submit" className={button}>Save link</button>
      </form>
      {problem&&<p role="alert" className="text-sm">{problem}</p>}
      {selected&&<>
        <p className="break-all text-xs">{selected.href}</p>
        <div className="flex gap-2 flex-wrap">
          {connected&&<button type="button" className={primary} disabled={session.busy} onClick={()=>{setEmbed(false);void transport(provider,'play',volume,selected)}}>Play selection</button>}
          <button type="button" className={button} aria-expanded={embed} onClick={()=>setEmbed(!embed)}>{embed?'Close':'Load'} official player</button>
          <button type="button" className={button} onClick={()=>{setEmbed(false);change({customUrl:''})}}>Clear</button>
        </div>
        {embed&&<iframe title={providers[provider]+' official player'} src={selected.embed} width="100%" height="260"
          className="rounded-xl" allow="encrypted-media; fullscreen; picture-in-picture" referrerPolicy="no-referrer"/>}
      </>}
    </div>
  </section>;
}
