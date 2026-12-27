import { useEffect, useRef, useState } from 'react';
import { Camera, X } from 'lucide-react';
import type { PoseLandmarker } from '@mediapipe/tasks-vision';
import type { ExerciseItem } from '../types/gymie';
import { poseCue, tracksPose } from '../utils/trainer';
import { loadAppPreferences, speakTextAloud, stopSpeechAloud } from '../utils/appPreferences';

interface Props {
  open: boolean;
  exercise: ExerciseItem | null;
  onClose: () => void;
  onOpenReferenceGuide?: () => void;
}

// The model and WebAssembly runtime load on demand. Frames stay in this tab.
const assets='https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.5.0/wasm';
const model='https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task';
export function PoseFormCheckModal({open,exercise,onClose,onOpenReferenceGuide}:Props) {
  const dialog=useRef<HTMLDialogElement>(null);
  const video=useRef<HTMLVideoElement>(null);
  const overlay=useRef<HTMLCanvasElement>(null);
  const [running,setRunning]=useState(false);
  const [facing,setFacing]=useState<'user'|'environment'>('user');
  const [spoken,setSpoken]=useState(false);
  const [cue,setCue]=useState('');
  const [error,setError]=useState('');
  const id=exercise?.id;
  const supported=Boolean(id && tracksPose(id));
  useEffect(()=>{
    if(!open) return;
    const sheet=dialog.current!;
    sheet.showModal();
    return ()=>{sheet.close();setRunning(false);setError('');setCue('');};
  },[open,id]);
  useEffect(()=>{
    if (!running||!open||!supported||!id) return;
    let stopped=false, stream:MediaStream|undefined, detector:PoseLandmarker|undefined, raf=0;
    let lastTime=-1, lastFrame=0, candidate='',samples=0;
    const el=video.current!;
    const canvas=overlay.current!;
    const stop=()=>{
      stopped=true;
      cancelAnimationFrame(raf);
      stream?.getTracks().forEach(t=>t.stop());
      el.srcObject=null;
      detector?.close(); detector=undefined;
    };
    const fail=()=>{
      if(stopped)return;
      stop();
      setError('Unable to start form check. Check camera permission, connection and browser support. The form guide still works.');
      setRunning(false);
    };
    function frame(now:number){
      if(stopped)return;
      if (el.readyState>=2 && now-lastFrame>125 && el.currentTime!==lastTime && detector){
        lastFrame=now;lastTime=el.currentTime;
        try {
          const points=detector.detectForVideo(el,now).landmarks[0]||[];
          const ctx=canvas.getContext('2d');
          canvas.width=el.videoWidth;canvas.height=el.videoHeight;
          for(const p of points) if(p.visibility>=0.75 && ctx){
            ctx.fillStyle='#87fcff';ctx.strokeStyle='#081832';ctx.lineWidth=2;
            ctx.beginPath();ctx.arc(p.x*canvas.width,p.y*canvas.height,4,0,Math.PI*2);ctx.fill();ctx.stroke();
          }
          const next=poseCue(id!,points,el.videoWidth/el.videoHeight);
          if(candidate===next)samples++;else {candidate=next;samples=1;}
          if(samples===3 || next.startsWith('Step back'))setCue(next);
        }catch{fail();return;}
      }
      raf=requestAnimationFrame(frame);
    }
    async function start(){
      try {
        setCue('Loading the pose model…');
        const {FilesetResolver, PoseLandmarker}=await import('@mediapipe/tasks-vision');
        if(stopped)return;
        const wasm=await FilesetResolver.forVisionTasks(assets);
        if(stopped)return;
        detector=await PoseLandmarker.createFromOptions(wasm,{baseOptions:{modelAssetPath:model},runningMode:'VIDEO',numPoses:1,minPoseDetectionConfidence:0.7,minPosePresenceConfidence:0.7,minTrackingConfidence:0.7});
        if(stopped){stop();return;}
        setCue('Waiting for camera permission…');
        stream=await navigator.mediaDevices.getUserMedia({audio:false,video:{facingMode:facing,width:{ideal:640},height:{ideal:480}}});
        if(stopped){stop();return;}
        stream.getVideoTracks()[0]?.addEventListener('ended',fail);
        el.srcObject=stream;await el.play();
        if(!stopped)raf=requestAnimationFrame(frame);
      } catch {fail();}
    }
    void start();
    const hide=()=>{if(document.hidden){stop();setRunning(false);}};
    document.addEventListener('visibilitychange',hide);
    return ()=>{document.removeEventListener('visibilitychange',hide);stop();};
  },[open,running,supported,id,facing]);
  useEffect(()=>{
    if(!spoken||!running||!cue)return;
    const timer=setTimeout(()=>speakTextAloud(cue,{rate:loadAppPreferences().speechRate}),850);
    return ()=>{clearTimeout(timer);stopSpeechAloud();};
  },[spoken,cue,running]);
  if(!open)return null;
  return <dialog ref={dialog} onCancel={onClose} onKeyDown={e=>e.stopPropagation()} aria-labelledby="form-camera-title" className="fixed inset-0 m-auto w-[min(94vw,31rem)] max-h-[90dvh] overflow-y-auto rounded-3xl bg-white p-5 text-sm text-slate-950 shadow-xl backdrop:bg-slate-950/70 dark:bg-slate-900 dark:text-white">
    <div className="flex items-center justify-between gap-2">
      <h2 id="form-camera-title" className="font-display text-lg font-bold">{exercise?.name || 'Camera form check'}</h2>
      <button onClick={onClose} className="grid size-11 place-items-center" aria-label="Close form check"><X size={20}/></button>
    </div>
    {!supported?<p>{id?'This movement has no verified camera cues. Follow the demonstration and written instructions.':'Start a supported exercise to check your form, such as a plank or goblet squat.'}</p>:<>
      <p>Place your phone side-on at hip height. Keep your whole body visible. Change the angle or step back if the points drift.</p>
      {!running?<div className="mt-4 space-y-3">
        <p>Gymie downloads a pose model and checks landmarks on this device. Camera frames are neither recorded nor sent. Cues are approximate and cannot confirm safe technique.</p>
        <button type="button" onClick={()=>{setError('');setRunning(true);}} className="inline-flex min-h-12 items-center gap-2 rounded-xl bg-blue-700 px-4 font-semibold text-white"><Camera size={18}/>Allow camera and start</button>
      </div>:<>
        <div className="relative mt-3 rounded-xl bg-black">
          <video ref={video} autoPlay playsInline muted className="w-full max-h-[44dvh] object-contain" />
          <canvas ref={overlay} aria-hidden className="absolute inset-0 h-full w-full object-contain" />
        </div>
        <p role="status" className="mt-3 font-bold">{cue}</p>
        <div className="flex flex-wrap gap-3">
          <button className="min-h-11" onClick={()=>setFacing(facing==='user'?'environment':'user')}>Flip camera</button>
          <button className="min-h-11" aria-pressed={spoken} onClick={()=>setSpoken(!spoken)}>Speech {spoken?'on':'off'}</button>
          <button className="min-h-11 font-bold" onClick={()=>setRunning(false)}>Stop camera</button>
        </div>
      </>}
    </>}
    {error && <p className="mt-3" role="alert">{error}</p>}
    {exercise && <p className="mt-4">{exercise.cue}</p>}
    {exercise && onOpenReferenceGuide && <button className="min-h-11 font-bold" onClick={()=>{onClose();onOpenReferenceGuide();}}>See form guide</button>}
  </dialog>;
}
