import { useEffect, useRef, useState } from 'react';
import type { Session } from '@google/genai';
import { authFetch } from '../lib/firebase';
import { reading } from '../utils/trainer';

type Handle={session?:Session;ctx:AudioContext;mic?:MediaStream;input?:ScriptProcessorNode;tracks:Set<AudioBufferSourceNode>;closed:boolean};
function dispose(h:Handle){
  if(h.closed)return;
  h.closed=true;
  h.mic?.getTracks().forEach(t=>t.stop());
  h.input?.disconnect();
  h.tracks.forEach(track=>track.stop());
  h.session?.close();
  void h.ctx.close().catch(()=>{});
}
function pcmBase64(input:Float32Array,rate:number){
  const buffer=new Int16Array(Math.floor(input.length*16000/rate));
  for(let i=0;i<buffer.length;i++)buffer[i]=Math.round(32767*Math.max(-1,Math.min(1,input[Math.floor(i*rate/16000)])));
  return btoa(String.fromCharCode(...new Uint8Array(buffer.buffer)));
}
export function TrainerLive({role,enabled,summary,share}:{role:string;enabled:boolean;summary:string;share:boolean}){
  const [state,setState]=useState('Disconnected');
  const [consent,setConsent]=useState(false);
  const [question,setQuestion]=useState('');
  const [captions,setCaptions]=useState('');
  const [muted,setMuted]=useState(true);
  const handle=useRef<Handle|null>(null);
  const stop=(status='Disconnected')=>{
    const h=handle.current;
    handle.current=null;
    if(h)dispose(h);
    setState(status);
    setMuted(true);
  };
  useEffect(()=>{
    const end=()=>{if(document.hidden)stop();};
    document.addEventListener('visibilitychange',end);
    return ()=>{document.removeEventListener('visibilitychange',end);stop();};
  },[role,enabled,share]);
  async function connect(){
    if(!enabled||!consent||handle.current)return;
    if(!window.AudioContext){setState('Audio is unavailable. Use text coaching.');return;}
    const h:Handle={ctx:new AudioContext(),tracks:new Set(),closed:false};
    handle.current=h;
    setState('Connecting…'); setCaptions('');
    try {
      await h.ctx.resume();
      const response=await authFetch('/api/ai/live-token',{method:'POST',body:JSON.stringify({role,consent,context:share})});
      const {token,model,error,privateData}=await response.json();
      if(h.closed)return;
      if(!response.ok||!token){stop(error||'Could not connect.');return;}
      const {GoogleGenAI,Modality}=await import('@google/genai');
      if(h.closed)return;
      const ai=new GoogleGenAI({apiKey:token,httpOptions:{apiVersion:'v1beta'}});
      let until=0;
      const session=await ai.live.connect({
        model,config:{responseModalities:[Modality.AUDIO],outputAudioTranscription:{},inputAudioTranscription:{}},
        callbacks:{
          onmessage:({serverContent:data})=>{
            if(!data||h.closed)return;
            if(data.interrupted){h.tracks.forEach(t=>t.stop());until=0;}
            const caption=data.outputTranscription?.text;
            if(caption)setCaptions(t=>(t+caption).slice(-1200));
            if(data.turnComplete)setCaptions(t=>t+'\n');
            for(const part of data.modelTurn?.parts||[]){
              const blob=part.inlineData;
              if(!blob?.data||!blob.mimeType?.startsWith('audio/pcm'))continue;
              const samples=new Int16Array(Uint8Array.from(atob(blob.data),c=>c.charCodeAt(0)).buffer);
              const source=h.ctx.createBufferSource();
              const buffer=h.ctx.createBuffer(1,samples.length,Number(blob.mimeType.match(/rate=(\d+)/)?.[1]||24000));
              buffer.copyToChannel(Float32Array.from(samples,v=>v/32768),0);
              source.buffer=buffer;source.connect(h.ctx.destination);
              h.tracks.add(source);source.onended=()=>h.tracks.delete(source);
              until=Math.max(until,h.ctx.currentTime);source.start(until);until+=buffer.duration;
            }
          },
          onclose:()=>{if(!h.closed)stop('Session ended. Reconnect to continue.');},
          onerror:()=>{if(!h.closed)stop('Live connection failed. Retry when online.');},
        },
      });
      if(h.closed){session.close();return;}
      h.session=session;setState('Live');
      if(privateData && share)session.sendRealtimeInput({text:'Explain one next step using this limited summary '+summary});
    }catch{if(!h.closed)stop('Connection unavailable. Use text coaching or reconnect.');}
  }
  async function mic(){
    const h=handle.current;
    if(!h?.session)return;
    if(h.mic){
      h.mic.getTracks().forEach(t=>t.stop());h.mic=undefined;h.input?.disconnect();
      h.session.sendRealtimeInput({audioStreamEnd:true});setMuted(true);return;
    }
    try{
      const input=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true},video:false});
      if(h.closed||h.mic){input.getTracks().forEach(t=>t.stop());return;}
      h.mic=input;
      const source=h.ctx.createMediaStreamSource(input);
      const proc=h.ctx.createScriptProcessor(4096,1,1);
      h.input=proc;
      proc.onaudioprocess=(event)=>{
        if(h.closed||h.mic!==input)return;
        try{h.session?.sendRealtimeInput({audio:{data:pcmBase64(event.inputBuffer.getChannelData(0),h.ctx.sampleRate),mimeType:'audio/pcm;rate=16000'}});}
        catch{stop('Connection interrupted.');}
      };
      source.connect(proc);proc.connect(h.ctx.destination);setMuted(false);
    }catch{stop('Check microphone permission or use text coaching.');}
  }
  const button='rounded-xl min-h-11 border px-3 font-semibold';
  return <section className="space-y-2 rounded-2xl border border-blue-300 p-3 text-sm dark:border-blue-800" aria-label="Gemini Live conversation">
    <h3 className="font-bold">Gemini Live · Voice and text</h3>
    {enabled?<>{!handle.current && <label className="flex gap-2"><input type="checkbox" checked={consent} onChange={e=>setConsent(e.target.checked)}/>Send my questions and optional microphone audio to Google. Avoid identifying or sensitive details. Unpaid requests may be reviewed.</label>}
    <div role="status">{state}</div>
    {handle.current?<div className="flex flex-wrap gap-2">
      {state==='Live' && <button type="button" className={button} onClick={mic}>{muted?'Allow microphone':'Mute microphone'}</button>}
      <button type="button" className={button} onClick={()=>stop()}>Disconnect</button>
    </div>:<button type="button" className={button+' disabled:opacity-60'} disabled={!consent} onClick={connect}>Connect to Live</button>}
    {state==='Live' && <form className="flex flex-wrap gap-2" onSubmit={e=>{e.preventDefault();if(question.trim()){handle.current?.session?.sendRealtimeInput({text:question.trim()});setQuestion('');}}}>
      <input aria-label="Question for live session" maxLength={800} value={question} onChange={e=>setQuestion(e.target.value)} placeholder="Ask by text" className="min-h-11 min-w-0 flex-1 rounded-xl border px-2 text-base"/>
      <button className={button}>Send live</button>
    </form>}
    {captions && <p className="whitespace-pre-wrap break-words" aria-label="Live captions">{captions}</p>}</>:<p>Live sessions require sign-in on a configured private server.</p>}
    <details><summary className="cursor-pointer py-2 font-semibold">Guidance and sources</summary>
    {reading.map(([name,url,note])=><p key={name} className="mb-2">{note} <a className="underline" href={url} target="_blank" rel="noopener noreferrer">{name}</a></p>)}</details>
  </section>;
}
