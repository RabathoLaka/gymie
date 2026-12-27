import React, { useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { ArrowLeft, ArrowRight, Check, X } from 'lucide-react';
import { accountStorage } from '../utils/accountStorage';
import { loadAppPreferences, type AppPreferences } from '../utils/appPreferences';
import type {
  ActivityLevel,
  EquipmentSetup,
  ExperienceLevel,
  GoalPresetId,
  HouseholdProfile,
  LoggedWorkout,
  ProfileKey,
} from '../types/gymie';
import {
  buildTailoredWeeklyPlan,
  EQUIPMENT_OPTIONS,
  EXPERIENCE_OPTIONS,
  GOAL_PRESETS,
} from '../utils/groupOnboarding';
import {
  ACTIVITY_LEVEL_OPTIONS,
  calculatePersonalisedEnergyTargets,
} from '../utils/userEnergyModel';
import { triggerGymHaptic } from '../utils/mobileFloorControls';
import { SCREEN_SPRING_TRANSITION } from '../utils/screenTransitions';
import {
  FitnessGoalsArt,
  NutritionSyncArt,
  ReadyToTrainArt,
  TrainingKitArt,
  WelcomeProfileArt,
} from './OnboardingIllustrations';

export interface OnboardingResult {
  ownerKey: ProfileKey;
  name: string;
  goalId: GoalPresetId;
  goalText: string;
  experienceLevel: ExperienceLevel;
  equipment: EquipmentSetup;
  weeklyDaysTarget: number;
  ageYears?: number;
  heightCm?: number;
  bodyWeightKg?: number;
  sexOption: 'unspecified' | 'male' | 'female';
  activityLevel: ActivityLevel;
  isPregnantOrBreastfeeding?: boolean;
  trainingLocation: string;
  targetCalories: number;
  targetProtein: number;
  targetCarbs: number;
  targetFats: number;
  targetFibre: number;
  applyTailoredPlan: boolean;
}

interface FirstRunSetupModalProps {
  open: boolean;
  hasExistingPlan?: boolean;
  appPreferences?: AppPreferences;
  onUpdateAppPreferences?: (prefs: Partial<AppPreferences>) => void;
  profiles: Record<string, HouseholdProfile>;
  memberKeys: ProfileKey[];
  initialProfileKey: ProfileKey;
  onClose: () => void;
  onReturnToAccount?: () => void;
  onAddMember: (name: string) => ProfileKey | null;
  onImportWorkouts: (rows: Omit<LoggedWorkout, 'id'>[]) => void;
  onSaveSetup: (params: OnboardingResult) => void;
  onOpenChatGptAddon?: () => void;
}

const steps = [
  { title: 'Your profile', art: WelcomeProfileArt },
  { title: 'Goal and activity', art: FitnessGoalsArt },
  { title: 'Training routine', art: TrainingKitArt },
  { title: 'Workout preferences', art: NutritionSyncArt },
  { title: 'Review and save', art: ReadyToTrainArt },
];

const choiceStyle = 'flex min-h-12 w-full items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-3 text-left text-sm text-slate-900 aria-pressed:border-blue-600 aria-pressed:bg-blue-50 dark:border-slate-700 dark:bg-slate-900 dark:text-white dark:aria-pressed:border-blue-400 dark:aria-pressed:bg-blue-950/50';
const field = 'mt-1 min-h-12 min-w-0 w-full rounded-xl border border-slate-300 bg-white px-3 text-base font-normal dark:border-slate-600 dark:bg-slate-900';
const panel = 'space-y-3 rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-700 dark:bg-slate-900';
const hint = 'text-sm leading-relaxed text-slate-600 dark:text-slate-300';
const toggle = 'flex min-h-12 items-center gap-3 text-sm font-semibold';
const box = 'size-5 shrink-0 accent-blue-700';
const cueOptions = [
  ['spokenCuesEnabled','Speak set and rest updates'],
  ['restTimerChimeEnabled','Play a chime when rest ends'],
  ['closedCaptionsEnabled','Request captions on supported videos'],
  ['hapticsEnabled','Vibrate on supported devices'],
] as const;
type CueKey = (typeof cueOptions)[number][0];
type SetupDraft = {
  step: number;
  name: string;
  ageInput: string;
  heightInput: string;
  bodyWeightInput: string;
  sexOption: OnboardingResult['sexOption'];
  activityLevel: ActivityLevel | '';
  isPregnantOrBreastfeeding: boolean;
  goalId: GoalPresetId;
  experienceLevel: ExperienceLevel;
  equipment: EquipmentSetup;
  weeklyDaysTarget: number;
  trainingLocation: string;
  cues: Pick<AppPreferences,CueKey>;
};

function validNumber(raw:string,min:number,max:number,decimal=false) {
  const n=Number(raw);
  return Number.isFinite(n) && n>=min && n<=max && (decimal || Number.isInteger(n));
}
function measuresValid(d:SetupDraft) {
  return !!d.name.trim() && validNumber(d.ageInput,13,105) &&
    validNumber(d.heightInput,120,240,true) && validNumber(d.bodyWeightInput,35,260,true);
}
function firstDraft(profile: HouseholdProfile, key:string, prefs: AppPreferences): SetupDraft {
  const goal = GOAL_PRESETS.find(g=>[g.label,g.goalText].includes(profile.goal));
  const defaults: SetupDraft = {
    step: 0,
    name: /^Member [1-6]$/.test(profile.name) ? '' : profile.name,
    ageInput: profile.ageYears ? String(profile.ageYears) : '',
    heightInput: profile.heightCm ? String(profile.heightCm) : '',
    bodyWeightInput: profile.bodyWeightKg ? String(profile.bodyWeightKg) : '',
    sexOption: profile.sexOption ?? 'unspecified',
    activityLevel: profile.activityLevel ?? '',
    isPregnantOrBreastfeeding: !!profile.isPregnantOrBreastfeeding,
    goalId: goal?.id ?? 'general_fitness',
    experienceLevel: profile.experienceLevel ?? 'beginner',
    equipment: profile.equipment ?? 'full_gym',
    weeklyDaysTarget: profile.weeklyDaysTarget ?? 4,
    trainingLocation: profile.clubBranch ?? '',
    cues: {
      spokenCuesEnabled:prefs.spokenCuesEnabled,
      restTimerChimeEnabled:prefs.restTimerChimeEnabled,
      closedCaptionsEnabled:prefs.closedCaptionsEnabled,
      hapticsEnabled:prefs.hapticsEnabled,
    },
  };
  try {
    const raw=accountStorage.getItem(key);
    if(!raw)return defaults;
    const d: SetupDraft=JSON.parse(raw);
    if(!Number.isInteger(d.step)||d.step<0||d.step>=steps.length||
      ![d.name,d.ageInput,d.heightInput,d.bodyWeightInput,d.trainingLocation].every(s=>typeof s==='string')||
      !GOAL_PRESETS.some(g=>g.id===d.goalId)||!EXPERIENCE_OPTIONS.some(e=>e.id===d.experienceLevel)||
      !EQUIPMENT_OPTIONS.some(e=>e.id===d.equipment)||![2,3,4,5,6].includes(d.weeklyDaysTarget)||
      !['unspecified','female','male'].includes(d.sexOption)||typeof d.isPregnantOrBreastfeeding!=='boolean'||
      cueOptions.some(([id])=>typeof d.cues?.[id]!=='boolean'))return defaults;
    if(!measuresValid(d))d.step=0;
    if(!ACTIVITY_LEVEL_OPTIONS.some(a=>a.id===d.activityLevel)){d.activityLevel='';d.step=Math.min(d.step,1);}
    return d;
  }catch{return defaults;}
}

function Choices<T extends string>({label, options, selected, select}:{
  label:string; options:ReadonlyArray<{id:T;label:string;summary?:string;detail?:string}>;selected:T|'';
  select:(id:T)=>void;
}) {
  return <fieldset className="min-w-0">
    <legend className="mb-2 text-sm font-bold">{label}</legend>
    <div className="grid gap-2 sm:grid-cols-2">
      {options.map(o=><button type="button" key={o.id} aria-pressed={selected===o.id} className={choiceStyle} onClick={()=>select(o.id)}>
        <span><strong>{o.label}</strong><span className="mt-1 block text-xs leading-relaxed text-slate-600 dark:text-slate-300">{o.summary ?? o.detail}</span></span>
        {selected===o.id && <Check aria-hidden size={18} className="shrink-0 text-blue-700 dark:text-blue-300"/>}
      </button>)}
    </div>
  </fieldset>;
}

export function FirstRunSetupModal(props:FirstRunSetupModalProps) {
  if(!props.open || !props.profiles[props.initialProfileKey])return null;
  return <PersonalSetup key={props.initialProfileKey} {...props}/>;
}

function PersonalSetup({profiles,initialProfileKey,hasExistingPlan=true,onSaveSetup,onClose,appPreferences,onUpdateAppPreferences}:FirstRunSetupModalProps) {
  const profile=profiles[initialProfileKey];
  const storageKey='gymie_onboarding_local_v2_'+initialProfileKey;
  const [d,setDraft]=useState(()=>firstDraft(profile,storageKey,appPreferences??loadAppPreferences()));
  const patch=(next:Partial<SetupDraft>)=>setDraft(prev=>({...prev,...next}));
  const [replacePlan,setReplacePlan]=useState(false);
  const [usePlan,setUsePlan]=useState(true);
  const [useEstimates,setUseEstimates]=useState(!(hasExistingPlan&&profile.targetCalories>0));
  const [error,setError]=useState('');
  const [draftFailed,setDraftFailed]=useState(false);
  const dialog=useRef<HTMLDialogElement>(null);
  const scroll=useRef<HTMLDivElement>(null);
  const heading=useRef<HTMLHeadingElement>(null);
  const step=d.step;
  const Illustration=steps[step].art;
  useEffect(()=>{
    const el=dialog.current!;
    el.showModal();
    const previous=document.body.style.overflow;
    document.body.style.overflow='hidden';
    return ()=>{el.close();document.body.style.overflow=previous;};
  },[]);
  useEffect(()=>{
    scroll.current?.scrollTo(0,0);
    heading.current?.focus({preventScroll:true});
    setError('');
  },[step]);
  useEffect(()=>{
    // Unfinished measurements stay on this device and are scoped to this account.
    try{accountStorage.setItem(storageKey,JSON.stringify(d));setDraftFailed(false);}
    catch{setDraftFailed(true);}
  },[d,storageKey]);

  const age=Number(d.ageInput);
  const protectedProfile=(age>0&&age<18)||d.isPregnantOrBreastfeeding;
  const goalId=protectedProfile&&d.goalId==='lose_fat'?'general_fitness':d.goalId;
  const goal=GOAL_PRESETS.find(g=>g.id===goalId)!;
  const notice=protectedProfile
    ? 'Automatic calorie and nutrient targets are off for under-18s and during pregnancy or breastfeeding. Ask a registered dietitian or clinician for personal guidance.'
    : '';
  const estimate=step===4 && !protectedProfile && measuresValid(d) && d.activityLevel
    ? calculatePersonalisedEnergyTargets({ageYears:age,heightCm:Number(d.heightInput),bodyWeightKg:Number(d.bodyWeightInput),
        sexOption:d.sexOption,activityLevel:d.activityLevel,goalId,isPregnantOrBreastfeeding:d.isPregnantOrBreastfeeding})
    : null;
  const preview=step===4 ? buildTailoredWeeklyPlan({goalId,equipment:d.equipment,experienceLevel:d.experienceLevel,weeklyDaysTarget:d.weeklyDaysTarget}) : [];
  const next=(e:React.FormEvent)=>{
    e.preventDefault();
    if(!measuresValid(d)){patch({step:0});setError('Enter your name, age, height and weight, or choose Later.');return;}
    if(step>=1&&!d.activityLevel){patch({step:1});setError('Choose your usual activity level.');return;}
    triggerGymHaptic('tap');
    if(step<4){patch({step:step+1});return;}
    if(!d.activityLevel)return;
    const targets=estimate && (useEstimates || !(profile.targetCalories>0)) ? estimate :
      estimate ? profile : null;
    onSaveSetup({
      ownerKey:initialProfileKey,name:d.name.trim(),goalId,goalText:goal.label,
      experienceLevel:d.experienceLevel,equipment:d.equipment,weeklyDaysTarget:d.weeklyDaysTarget,
      ageYears:age,heightCm:Number(d.heightInput),bodyWeightKg:Number(d.bodyWeightInput),sexOption:d.sexOption,
      isPregnantOrBreastfeeding:d.isPregnantOrBreastfeeding,activityLevel:d.activityLevel,
      trainingLocation:d.trainingLocation.trim(),applyTailoredPlan:hasExistingPlan?replacePlan:usePlan,
      targetCalories:targets?.targetCalories??0,targetProtein:targets?.targetProtein??0,
      targetCarbs:targets?.targetCarbs??0,targetFats:targets?.targetFats??0,targetFibre:targets?.targetFibre??0,
    });
    onUpdateAppPreferences?.(Object.fromEntries(cueOptions.map(([id])=>[id,d.cues[id]])));
    try{accountStorage.removeItem(storageKey);}catch{/* Storage was unavailable. */}
  };

  return <dialog ref={dialog} onCancel={e=>{e.preventDefault();onClose();}} aria-labelledby="setup-heading"
      className="fixed inset-0 m-0 h-dvh max-h-dvh w-full max-w-full overflow-hidden bg-[#F8FAFC] p-0 text-slate-950 backdrop:bg-slate-950/50 dark:bg-[#0B1120] dark:text-white">
    <form onSubmit={next} className="mx-auto flex h-full w-full max-w-xl flex-col">
      <header className="px-4 pt-[calc(0.5rem+env(safe-area-inset-top,0px))]">
        <div className="flex items-center justify-between gap-2">
          {step>0&&<button type="button" className="grid size-11 shrink-0 place-items-center rounded-full border" onClick={()=>patch({step:step-1})} aria-label="Previous step"><ArrowLeft size={18}/></button>}
          <h2 id="setup-heading" tabIndex={-1} ref={heading} className="flex-1 text-sm font-semibold focus:outline-none">Step {step+1} of {steps.length} · {steps[step].title}</h2>
          <button type="button" onClick={onClose} className="inline-flex min-h-11 items-center gap-1 px-2 text-sm font-semibold">Later<X aria-hidden size={16}/></button>
        </div>
        <div className="my-2 flex gap-1" aria-hidden>{steps.map((s,i)=><span key={s.title} className={'h-1 flex-1 rounded '+(i<=step?'bg-blue-600':'bg-slate-200 dark:bg-slate-700')}/>)}</div>
      </header>
      <div ref={scroll} className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-5">
        <motion.div key={step} className="space-y-4" initial={{opacity:0,x:12}} animate={{opacity:1,x:0}} transition={SCREEN_SPRING_TRANSITION}>
          <div aria-hidden><Illustration className="h-[clamp(4rem,15dvh,8rem)] w-full"/></div>
          {step===0&&<>
            <h3 className="font-display text-3xl font-extrabold">Welcome to Gymie</h3>
            <p className={hint}>Your details help estimate energy use and personalise your plan. Choose Later to use Gymie without estimates. Resume setup in Account.</p>
            <div className="grid min-w-0 grid-cols-2 gap-3 text-sm font-semibold">
              <label className="col-span-2">Display name<input id="onb-name" className={field} autoComplete="nickname" maxLength={40} required pattern=".*\S.*" value={d.name} onChange={e=>patch({name:e.target.value})}/></label>
              <label>Age in years<input id="onb-age" className={field} required type="number" inputMode="numeric" placeholder="13–105" min={13} max={105} step={1} value={d.ageInput} onChange={e=>patch({ageInput:e.target.value})}/></label>
              <label>Height in cm<input id="onb-height" className={field} required type="number" inputMode="decimal" placeholder="120–240" min={120} max={240} step="any" value={d.heightInput} onChange={e=>patch({heightInput:e.target.value})}/></label>
              <label>Weight in kg<input id="onb-weight" className={field} required type="number" inputMode="decimal" placeholder="35–260" min={35} max={260} step="any" value={d.bodyWeightInput} onChange={e=>patch({bodyWeightInput:e.target.value})}/></label>
              <label>Sex (optional)<select className={field} value={d.sexOption} onChange={e=>patch({sexOption:e.target.value as SetupDraft['sexOption']})}>
                <option value="unspecified">Skip</option><option value="female">Female</option><option value="male">Male</option>
              </select></label>
            </div>
            <label className={toggle}><input type="checkbox" className={box} checked={d.isPregnantOrBreastfeeding} onChange={e=>patch({isPregnantOrBreastfeeding:e.target.checked})}/>Currently pregnant or breastfeeding</label>
          </>}
          {step===1&&<>
            <h3 className="font-display text-3xl font-extrabold">What’s your goal?</h3>
            <Choices label="Training focus" options={GOAL_PRESETS.filter(g=>!protectedProfile||g.id!=='lose_fat')} selected={goalId} select={id=>patch({goalId:id})}/>
            <Choices label="Usual activity" options={ACTIVITY_LEVEL_OPTIONS} selected={d.activityLevel} select={id=>{setError('');patch({activityLevel:id});}}/>
          </>}
          {step===2&&<>
            <h3 className="font-display text-3xl font-extrabold">Your training week</h3>
            <Choices label="Experience" options={EXPERIENCE_OPTIONS} selected={d.experienceLevel} select={id=>patch({experienceLevel:id})}/>
            <Choices label="Available equipment" options={EQUIPMENT_OPTIONS} selected={d.equipment} select={id=>patch({equipment:id})}/>
            <fieldset><legend className="mb-2 text-sm font-semibold">Weekly workout goal</legend>
              <div className="grid grid-cols-5 gap-2">{[2,3,4,5,6].map(n=><button type="button" key={n} aria-pressed={d.weeklyDaysTarget===n} aria-label={n+' workouts a week'} className={choiceStyle+' justify-center'} onClick={()=>patch({weeklyDaysTarget:n})}>{n}</button>)}</div>
            </fieldset>
            <label className="block text-sm font-semibold">Usual gym or location (optional)<input type="text" className={field} maxLength={80} value={d.trainingLocation} onChange={e=>patch({trainingLocation:e.target.value})}/></label>
          </>}
          {step===3&&<>
            <h3 className="font-display text-3xl font-extrabold">Choose your workout cues</h3>
            <p className={hint}>Adjust these in Account at any time. Sound, vibration and captions depend on your device and the video.</p>
            {onUpdateAppPreferences&&<div className={panel}>{cueOptions.map(([id,label])=>
              <label key={id} className={toggle}><input className={box} type="checkbox" checked={d.cues[id]} onChange={e=>patch({cues:{...d.cues,[id]:e.target.checked}})}/>{label}</label>)}</div>}
            <p className={hint}>Use Food for meals and Routes for outdoor activities. Manage health data and reminders separately in Account. Setup doesn’t connect devices or request camera, location or microphone access.</p>
          </>}
          {step===4&&<>
            <h3 className="break-words font-display text-3xl font-extrabold">Ready, {d.name.trim()}?</h3>
            <div className={panel}>
              <h4 className="font-bold">{goal.label} · {d.weeklyDaysTarget} workouts a week</h4>
              <p className={hint}>Suggested weekly routine</p>
              <ul className="space-y-2 text-sm">{preview.map(day=><li className="flex items-baseline gap-3" key={day.dayIndex}><strong className="w-9 shrink-0 text-blue-700 dark:text-blue-300">{day.shortDay}</strong><span>{day.title}</span></li>)}</ul>
              {hasExistingPlan?<label className={toggle}><input className={box} type="checkbox" checked={replacePlan} onChange={e=>setReplacePlan(e.target.checked)}/>Replace my current routine with this plan</label>
                :<label className={toggle}><input className={box} type="checkbox" checked={usePlan} onChange={e=>setUsePlan(e.target.checked)}/>Use this routine</label>}
            </div>
            {estimate&&<div className={panel}>
              <h4 className="font-bold">Estimated daily targets</h4>
              <p className="text-base font-semibold">{estimate.targetCalories} kcal · {estimate.targetProtein} g protein · {estimate.targetFibre} g fibre</p>
              <p className={hint}>{estimate.methodologyNote}</p>
              {hasExistingPlan&&profile.targetCalories>0&&<label className={toggle}><input type="checkbox" className={box} checked={useEstimates} onChange={e=>setUseEstimates(e.target.checked)}/>Replace my current targets with these estimates</label>}
            </div>}
          </>}
          {notice&&<p role="status" className="rounded-2xl bg-amber-50 p-4 text-sm text-amber-950 dark:bg-amber-950 dark:text-amber-100">{notice}</p>}
          {draftFailed&&<p role="alert" className={hint}>This device could not save your progress. Finish setup before leaving to keep these changes.</p>}
        </motion.div>
      </div>
      <footer className="border-t border-slate-200 px-4 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom,0px))] dark:border-slate-700">
        {error&&<p role="alert" className="mb-2 text-sm font-semibold text-red-700 dark:text-red-300">{error}</p>}
        <button type="submit" className="inline-flex min-h-13 w-full items-center justify-center gap-2 rounded-2xl bg-blue-600 px-4 text-base font-bold text-white">{step===4?'Save and open Gymie':'Continue'}<ArrowRight size={18} aria-hidden/></button>
      </footer>
    </form>
  </dialog>;
}
