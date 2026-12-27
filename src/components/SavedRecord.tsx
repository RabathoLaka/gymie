import {useEffect,useRef} from 'react';
import type {HouseholdProfile,LoggedWorkout,RecoveryLogEntry,BodyMetricEntry,HydrationLogEntry,DailyStepEntry,ExerciseItem} from '../types/gymie';

type Editable=LoggedWorkout|RecoveryLogEntry|BodyMetricEntry|HydrationLogEntry;
interface Props {
  id:string;profile:HouseholdProfile;workouts:LoggedWorkout[];recovery:RecoveryLogEntry[];
  health:DailyStepEntry[];body:BodyMetricEntry[];hydration:HydrationLogEntry[];exercises:ExerciseItem[];
  canRepeat:boolean;onRepeat:(name:string,items:ExerciseItem[],day:number|null)=>void;
  onClose:()=>void;onCoach:()=>void;onDevices:()=>void;onUpdate:(record:Editable)=>void;
}
const action='min-h-12 px-4 rounded-xl font-bold border border-slate-400';
const input='mt-1 block w-full rounded-xl border border-slate-400 bg-transparent p-3 text-base font-normal';

export function SavedRecord(p:Props){
  const modal=useRef<HTMLDialogElement>(null);
  useEffect(()=>{const d=modal.current!;d.showModal();return ()=>d.close()},[]);
  const owner=p.profile.profileKey;
  const match=(r:Editable)=>r.profileKey===owner&&r.id===p.id;
  const workout=p.workouts.find(match), rest=p.recovery.find(match), measure=p.body.find(match), drinks=p.hydration.find(match);
  const device=p.health.find(d=>d.profileKey===owner&&'sensor-'+d.loggedDate===p.id);
  const ids=Object.keys(workout?.setsByExId||{});
  if(!ids.length)ids.push(...(workout?.exerciseSummaries||[]).map(e=>e.exerciseId));
  const routine=ids.map(id=>p.exercises.find(e=>e.id===id)).filter((e):e is ExerciseItem=>!!e);
  const entry=workout||rest||measure||drinks;
  const title=workout?.title||rest?.label||(measure?'Body measurements':drinks?'Drinks':'Daily activity');
  const close=p.onClose;
  return <dialog ref={modal} onCancel={close} className="m-auto max-h-[87dvh] w-[94%] max-w-lg overflow-y-auto rounded-3xl bg-white p-5 text-slate-950 backdrop:bg-slate-950/60 dark:bg-slate-900 dark:text-white" aria-labelledby="saved-title">
    <div className="flex items-center justify-between gap-3">
      <p className="font-semibold">{entry?.loggedDate||device?.loggedDate}</p>
      <button className={action} onClick={close}>Back to report</button>
    </div>
    <h2 id="saved-title" className="my-4 text-2xl font-bold">{title}</h2>
    {workout&&<>
      <p>{workout.durationMin} min · {workout.setsCompleted} {workout.setsCompleted===1?'set':'sets'} · {workout.totalVolumeKg} kg lifted</p>
      <p className="mb-4 text-sm">Heart rate {workout.heartRateAvgBpm?workout.heartRateAvgBpm+' bpm':'unavailable'} · Cadence {workout.cadence?workout.cadence+' spm':'unavailable'}</p>
      {ids.map(id=>{
        const previous=workout.exerciseSummaries?.find(e=>e.exerciseId===id);
        const sets=workout.setsByExId?.[id]?.filter(s=>s.done);
        return <section className="mb-3 rounded-xl bg-slate-100 p-3 dark:bg-slate-800" key={id}>
          <h3 className="font-bold">{previous?.exerciseName||routine.find(e=>e.id===id)?.name||'Archived exercise'}</h3>
          {sets?.length?sets.map((s,n)=><p key={n}>Set {n+1} · {s.durationSec?s.durationSec+' s':s.distanceM?s.distanceM+' m':s.reps+' reps'}{s.weightKg>0?' · '+s.weightKg+' kg':''} · {s.effort}</p>):previous?<p>{previous.setsCompleted} sets · {previous.weightKg} kg × {previous.reps} · {previous.effort}</p>:<p>No sets logged</p>}
        </section>
      })}
      {routine.length>0&&<button className={action+' mb-4'} disabled={!p.canRepeat} onClick={()=>{close();p.onRepeat(workout.title,routine,workout.planDayIndex??null)}}>
        {!p.canRepeat?'Finish the active workout before repeating':routine.length===ids.length?'Repeat workout':'Repeat available exercises'}
      </button>}
    </>}
    {rest&&<p>{rest.durationMin} min · {rest.pointsAwarded} Momentum points {rest.sleepHours!=null?' · '+rest.sleepHours+' h asleep':''}</p>}
    {device&&<div className="space-y-2">
      <p>Source · {device.source.replaceAll('_',' ')}</p>
      <p>Steps · {device.stepsAvailable===false?'Unavailable':device.steps}</p>
      <p>Active energy · {device.activeCaloriesKcal!=null?device.activeCaloriesKcal+' kcal':'Unavailable'}</p>
      <p>Sleep · {device.sleepHours!=null?device.sleepHours+' h':'Unavailable'}</p>
      <p>Resting heart rate · {device.restingHeartRateBpm!=null?device.restingHeartRateBpm+' bpm':'Unavailable'}</p>
      <button className={action} onClick={()=>{close();p.onDevices()}}>Manage devices</button>
    </div>}
    {entry&&<form className="mt-2 space-y-3" onSubmit={e=>{
      e.preventDefault();
      const data=new FormData(e.currentTarget);
      const notes=String(data.get('notes')||'').trim();
      if(workout)p.onUpdate({...workout,title:String(data.get('title')||'').trim()||workout.title,notes});
      if(rest)p.onUpdate({...rest,notes,durationMin:Number(data.get('duration'))});
      if(measure)p.onUpdate({...measure,weightKg:Number(data.get('weight')),note:notes});
      if(drinks)p.onUpdate({...drinks,waterMl:Number(data.get('water')),coffeeCups:Number(data.get('coffee')),updatedAtIso:new Date().toISOString()});
      close();
    }}>
      {workout&&<label className="block font-semibold">Workout name<input required maxLength={100} className={input} name="title" defaultValue={workout.title}/></label>}
      {rest&&<label className="block">Minutes<input className={input} name="duration" required type="number" min="0" max="1440" defaultValue={rest.durationMin}/></label>}
      {measure&&<label className="block">Weight in kg<input required type="number" min="1" max="600" step="0.1" className={input} name="weight" defaultValue={measure.weightKg}/></label>}
      {drinks?<><label className="block">Water in ml<input className={input} name="water" type="number" min="0" max="30000" required defaultValue={drinks.waterMl}/></label>
        <label className="block">Cups of coffee<input className={input} name="coffee" type="number" min="0" max="100" required defaultValue={drinks.coffeeCups}/></label></>:
        <label className="block">Notes<textarea className={input} name="notes" maxLength={4000} rows={3} defaultValue={workout?.notes||rest?.notes||measure?.note}/></label>}
      <button className="min-h-12 w-full rounded-xl bg-blue-700 px-4 font-bold text-white">Save changes</button>
    </form>}
    <button className={action+' mt-3 w-full'} onClick={()=>{close();p.onCoach()}}>Ask a coach</button>
  </dialog>;
}
