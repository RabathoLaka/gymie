import { useEffect, useRef, useState } from 'react';
import { Mic } from 'lucide-react';
import { parseCommand, type TrainerCommand } from '../utils/trainer';
import { speakTextAloud, stopSpeechAloud, loadAppPreferences } from '../utils/appPreferences';

interface Recognition {
  lang:string;
  continuous:boolean;
  interimResults:boolean;
  onerror:()=>void;
  onend:()=>void;
  onresult:(e:{resultIndex:number;results:ArrayLike<ArrayLike<{transcript:string}>>})=>void;
  start():void;
  abort():void;
}

interface Props {
  sessionKey:string;
  run:(command:TrainerCommand)=>string;
}
export function VoiceWorkout({sessionKey,run}:Props) {
  const [enabled,setEnabled]=useState(false);
  const [message,setMessage]=useState('');
  const [pending,setPending]=useState<TrainerCommand>();
  const current=useRef({sessionKey,run});
  current.current={sessionKey,run};
  const recognition=useRef<Recognition|null>(null);
  const confirmation=useRef<{command:TrainerCommand;session:string;expires:number}|null>(null);
  const timer=useRef<ReturnType<typeof setTimeout>|undefined>(undefined);
  function clear(){
    confirmation.current=null;setPending(undefined);clearTimeout(timer.current);
  }
  function say(text:string){
    setMessage(text);speakTextAloud(text,{rate:loadAppPreferences().speechRate});
  }
  function stop(){
    clear();
    const rec=recognition.current;
    recognition.current=null;
    rec?.abort();
    setEnabled(false);setMessage('');stopSpeechAloud();
  }
  useEffect(()=>{
    const hide=()=>{if(document.hidden)stop();};
    document.addEventListener('visibilitychange',hide);
    return ()=>{document.removeEventListener('visibilitychange',hide);stop();};
  },[]);
  function command(c:TrainerCommand){
    const pendingAction=confirmation.current;
    clear();
    if(c==='cancel')return say('Cancelled.');
    if(c==='confirm'){
      if(!pendingAction||Date.now()>pendingAction.expires||pendingAction.session!==current.current.sessionKey)return say('Please repeat your request.');
      return say(current.current.run(pendingAction.command));
    }
    if(c==='pause workout'||c==='resume workout')return say(current.current.run(c));
    confirmation.current={command:c,session:current.current.sessionKey,expires:Date.now()+12000};
    setPending(c);
    timer.current=setTimeout(()=>{clear();setMessage('Request expired.');},12000);
    say('You asked to '+c+'. Say confirm or cancel.');
  }
  function start(){
    const w=window as unknown as {SpeechRecognition?:new()=>Recognition;webkitSpeechRecognition?:new()=>Recognition};
    const Ctor=w.SpeechRecognition||w.webkitSpeechRecognition;
    if(!Ctor){setMessage('Speech recognition unavailable. Use the workout buttons.');return;}
    try{
      const rec=new Ctor();recognition.current=rec;
      rec.lang='en-GB';rec.continuous=true;rec.interimResults=false;
      rec.onresult=e=>{
        if(recognition.current!==rec)return;
        const c=parseCommand(e.results[e.resultIndex][0].transcript);
        if(c)command(c);else setMessage('Try an exact command from the list.');
      };
      rec.onend=rec.onerror=()=>{
        if(recognition.current!==rec)return;
        stop();setMessage('Microphone stopped. Tap to restart.');
      };
      rec.start();setEnabled(true);
    }catch{stop();setMessage('Check microphone permission.');}
  }
  return <details className="rounded-2xl border border-slate-300 bg-white px-3 text-sm dark:border-slate-700 dark:bg-slate-900" onToggle={e=>{if(!e.currentTarget.open&&recognition.current)stop();}}>
    <summary className="cursor-pointer py-3 font-bold"><Mic className="mr-2 inline" size={16}/>Hands-free controls {enabled?'· Listening':''}</summary>
    <p>Say “Start workout”, “Pause workout”, “Resume workout”, “Log set” or “Finish workout”. Logging uses the displayed values. Finish opens your review. Your browser may process speech online.</p>
    <button type="button" className="mr-3 min-h-11 font-bold text-blue-800 dark:text-blue-200" onClick={enabled?stop:start}>{enabled?'Stop listening':'Allow microphone'}</button>
    {pending && <><button className="mr-3 min-h-11" onClick={()=>command('confirm')}>Confirm</button><button className="min-h-11" onClick={()=>command('cancel')}>Cancel</button></>}
    <p role="status">{message}</p>
  </details>;
}
