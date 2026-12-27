import {TrainerLive} from './TrainerLive';
import {trainerContext,sessionClash,wellnessTrends} from '../utils/trainer';
import {getLocalIsoDate,exerciseUnit} from '../utils/workoutSession';
import type {DailyStepEntry,RecoveryLogEntry} from '../types/gymie';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  Brain,
  Calendar,
  CalendarPlus,
  Camera,
  Check,
  Copy,
  Dumbbell,
  ExternalLink,
  HeartPulse,
  Loader2,
  Mic,
  MicOff,
  Play,
  Plus,
  Send,
  ShieldAlert,
  Sparkles,
  Trash2,
  Utensils,
  Volume2,
  Wand2,
  X,
} from 'lucide-react';
import { useOnlineStatus } from '../hooks/usePWAInstall';
import { authFetch } from '../lib/firebase';
import type {
  ExerciseItem,
  HouseholdProfile,
  LoggedWorkout,
  ScheduledTrainerSession,
  WorkoutPlanDay,
} from '../types/gymie';
import {
  buildCoachingContextPayload,
  buildDeterministicWeeklyReview,
  COACHING_TEAM_ROLES,
  findSafeLocalSwapCandidates,
  sanitizeMemoryNote,
  type CoachAgentRole,
  type CoachingMemoryCategory,
  type CoachingMemoryItem,
  type CoachingTeamResponse,
  type CoachProposedAction,
  type WeeklyReviewReport,
} from '../utils/coachingTeam';
import { speakTextAloud } from '../utils/appPreferences';
import { buildIcsReminder } from '../utils/fitnessMath';
import { buildChatGptPrompt } from '../utils/groupOnboarding';
import type { ActiveWorkoutDraft, ExercisePerformanceRecord } from '../utils/workoutSession';
import { PoseFormCheckModal } from './PoseFormCheckModal';
import { ReadAloudBar } from './ReadAloudBar';

export type CoachSheetTab = 'chat' | 'schedule' | 'review' | 'memory';

interface CoachingTeamSheetProps {
  open: boolean;
  initialTab?: CoachSheetTab;
  onClose: () => void;
  profile: HouseholdProfile;
  activeDraft: ActiveWorkoutDraft | null;
  workouts: LoggedWorkout[];
  exerciseHistory: Record<string, ExercisePerformanceRecord>;
  weeklyPlan: WorkoutPlanDay[];
  exercises: ExerciseItem[];
  todayCalories: number;
  todayProtein: number;
  memories: CoachingMemoryItem[];
  scheduledSessions?: ScheduledTrainerSession[];
  onJoinSession?:(day?:WorkoutPlanDay)=>void;
  onRescheduleSession?:(id:string,date:string,time:string)=>void;
  dailySteps?:DailyStepEntry[];
  recoveryLogs?:RecoveryLogEntry[];
  onScheduleSession?: (session: Omit<ScheduledTrainerSession, 'id'>) => void;
  onUpdateScheduledSessionStatus?: (id: string, status: ScheduledTrainerSession['status']) => void;
  onDeleteScheduledSession?: (id: string) => void;
  onAddMemory: (category: CoachingMemoryCategory, note: string) => void;
  onDeleteMemory: (id: string) => void;
  onExecuteAction: (action: CoachProposedAction) => string;
  isSignedIn: boolean;
  canWriteProfile: boolean;
  regionHint?: string;
}

interface ChatMessage {
  id: string;
  sender: 'user' | 'coach';
  text: string;
  agentRole?: CoachAgentRole;
  routedNote?: string;
  actions?: CoachProposedAction[];
}

interface BrowserSpeechRecognition {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort?: () => void;
}

type SpeechRecognitionCtor = new () => BrowserSpeechRecognition;

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

const MEMORY_CATEGORY_LABELS: Record<CoachingMemoryCategory, string> = {
  injury: 'Joint / Recovery',
  preference: 'Preference',
  equipment: 'Equipment',
  goal: 'Goal',
};

function getAgentMeta(role: CoachAgentRole) {
  return COACHING_TEAM_ROLES.find((r) => r.role === role) ?? COACHING_TEAM_ROLES[0];
}

function AgentIcon({ role, className = 'h-4 w-4' }: { role: CoachAgentRole; className?: string }) {
  if (role === 'program_architect') return <Dumbbell className={className} />;
  if (role === 'physio') return <HeartPulse className={className} />;
  if (role === 'nutritionist') return <Utensils className={className} />;
  return <Sparkles className={className} />;
}

export const CoachingTeamSheet: React.FC<CoachingTeamSheetProps> = ({
  open,
  initialTab = 'chat',
  onClose,
  profile,
  activeDraft,
  workouts,
  exerciseHistory,
  weeklyPlan,
  exercises,
  todayCalories,
  todayProtein,
  memories,
  scheduledSessions = [],
  onScheduleSession,
  onJoinSession,onRescheduleSession,dailySteps=[],recoveryLogs=[],
  onUpdateScheduledSessionStatus,
  onDeleteScheduledSession,
  onAddMemory,
  onDeleteMemory,
  onExecuteAction,
  isSignedIn,
  canWriteProfile,
  regionHint,
}) => {
  const isOnline = useOnlineStatus();
  const [tab, setTab] = useState<CoachSheetTab>(initialTab);
  const [preferredRole, setPreferredRole] = useState<'auto' | CoachAgentRole>('auto');
  const [allowContext,setAllowContext]=useState(false);
  const [agreeText,setAgreeText]=useState(false);
  const [rescheduling,setRescheduling]=useState('');
  const [moveDate,setMoveDate]=useState('');
  const [moveTime,setMoveTime]=useState('');
  const [inputText, setInputText] = useState('');
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [sending, setSending] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);
  const [appliedActionKeys, setAppliedActionKeys] = useState<Record<string, string>>({});
  const [chatGptCopied, setChatGptCopied] = useState(false);
  const [liveVoiceReplies, setLiveVoiceReplies] = useState(false);
  const [showPoseCheck, setShowPoseCheck] = useState(false);

  // Trainer on demand scheduling form state (§14)
  const [schedTrainer, setSchedTrainer] = useState<CoachAgentRole>('head_coach');
  const [schedTitle, setSchedTitle] = useState('');
  const [schedDate, setSchedDate] = useState(() => getLocalIsoDate());
  const [schedTime, setSchedTime] = useState('18:00');
  const [schedNotes, setSchedNotes] = useState('');
  const [schedDuration,setSchedDuration]=useState(45);
  const scheduledPlan=(date:string)=>weeklyPlan.find(day=>day.dayIndex===(new Date(date+'T12:00').getDay()+6)%7);
  const [schedNotice, setSchedNotice] = useState<string | null>(null);

  // Weekly Review state
  const [reviewReport, setReviewReport] = useState<WeeklyReviewReport | null>(null);
  const [reviewLoading, setReviewLoading] = useState(false);
  const [reviewError, setReviewError] = useState<string | null>(null);

  // Coaching Memory form state
  const [memoryCategory, setMemoryCategory] = useState<CoachingMemoryCategory>('injury');
  const [memoryInput, setMemoryInput] = useState('');
  const [memoryError, setMemoryError] = useState<string | null>(null);

  // Optional hands-free voice dictation (Web Speech API)
  const [listening, setListening] = useState(false);
  const speechRef = useRef<BrowserSpeechRecognition | null>(null);
  useEffect(()=>{
    function stopDictation(){
      const rec=speechRef.current;
      speechRef.current=null;
      if(rec){
        if(rec.abort)rec.abort();else rec.stop();
        setListening(false);
      }
    }
    const hidden=()=>{if(document.hidden)stopDictation();};
    document.addEventListener('visibilitychange',hidden);
    return ()=>{document.removeEventListener('visibilitychange',hidden);stopDictation();};
  },[tab,open]);
  const speechSupported = useMemo(() => getSpeechRecognitionCtor() !== null, []);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (open) {
      setTab(initialTab);
      setChatError(null);
      setReviewError(null);
      setChatGptCopied(false);
    } else {
      setAllowContext(false);
      setAgreeText(false);
      setShowPoseCheck(false);
      if(!speechRef.current) return;
      try {
        speechRef.current.stop();
      } catch {
        // Ignore stop error
      }
      setListening(false);
    }
  }, [open, initialTab]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !showPoseCheck) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose,showPoseCheck]);

  useEffect(() => {
    if (messages.length > 0) {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
    }
  }, [messages.length]);

  const currentExercise = useMemo(() => {
    if (!activeDraft || activeDraft.profileKey !== profile.profileKey) return null;
    return activeDraft.exercises[activeDraft.currentExIndex] ?? activeDraft.exercises[0] ?? null;
  }, [activeDraft, profile.profileKey]);

  const activeSetSummary = useMemo(() => {
    if (!activeDraft || !currentExercise) return null;
    const rows = activeDraft.setsByExId[currentExercise.id] ?? [];
    const nextIdx = rows.findIndex((r) => !r.done);
    const activeRow = rows[nextIdx >= 0 ? nextIdx : 0];
    return {
      setNumber: nextIdx >= 0 ? nextIdx + 1 : rows.length,
      totalSets: rows.length,
      weightKg: activeRow?.weightKg ?? 0,
      reps: activeRow?.reps ?? 10,
    };
  }, [activeDraft, currentExercise]);

  const localSwapCandidates = useMemo(() => {
    if (!currentExercise) return [];
    return findSafeLocalSwapCandidates(currentExercise, exercises, memories);
  }, [currentExercise, exercises, memories]);

  if (!open) return null;

  const trends=wellnessTrends(profile.profileKey,dailySteps,recoveryLogs,getLocalIsoDate());
  const summary=trainerContext(profile,activeDraft,workouts,{calories:todayCalories,protein:todayProtein},trends);
  const hasTargets=profile.targetCalories>0&&profile.targetProtein>0&&!profile.isPregnantOrBreastfeeding&&!(profile.ageYears!=null&&profile.ageYears<18);
  const share=allowContext && isSignedIn && canWriteProfile;
  const buildPayloadContext = () => {
    const safeExercises=exercises.filter(e=>!e.isCustom);
    const ids=new Set(safeExercises.map(e=>e.id));
    const info=buildCoachingContextPayload({
      profile,activeDraft:currentExercise && !currentExercise.isCustom && exerciseUnit(currentExercise)==='reps' ? activeDraft:null,
      workouts,exerciseHistory,memories:[],todayCalories,todayProtein,weeklyPlan,exercises:safeExercises,
    });
    if(!share)return {catalog:info.catalog};
    return {
      catalog:info.catalog, todayMacros:info.todayMacros, trends,
      profile:{...info.profile,name:'',clubBranch:'',goal:JSON.parse(summary).goal.join(', ')},
      activeWorkout:info.activeWorkout ? {...info.activeWorkout,title:'Workout',remainingExercises:[]}:null,
      recentWorkouts:info.recentWorkouts.map(w=>({...w,notes:'',title:'Workout'})),
      workingWeights:info.workingWeights.filter(w=>ids.has(w.exerciseId)).map(w=>({
        ...w,exerciseName:safeExercises.find(e=>e.id===w.exerciseId)?.name,
      })),
    };
  };
  const sharingControl=isSignedIn && canWriteProfile && <div className="space-y-2 rounded-xl border border-slate-300 p-3 text-xs dark:border-slate-700">
    <label className="flex min-h-11 items-center gap-2">
      <input type="checkbox" checked={agreeText} onChange={e=>setAgreeText(e.target.checked)} />
      Send my typed questions to the AI provider. Avoid sensitive details. Unpaid requests may be reviewed.
    </label>
    <label className="flex min-h-11 items-center gap-2">
      <input type="checkbox" checked={allowContext} onChange={e=>setAllowContext(e.target.checked)} />
      Include training history, goals, food totals and recent health summaries for this visit. Requires a private server approved for personal data.
    </label>
  </div>;
  const canBook=(date:string,time:string,duration:number,omitId='')=>{
    const start=Date.parse(date+'T'+time);
    if(!Number.isFinite(start)||start<=Date.now()){
      setSchedNotice('Choose a future date and time.');return false;
    }
    if(sessionClash(scheduledSessions.filter(s=>s.profileKey===profile.profileKey),start,duration,omitId)){
      setSchedNotice('Another session overlaps this time. Choose a different slot.');return false;
    }
    return true;
  };

  const handleCopyForChatGpt = async () => {
    if(!canWriteProfile||!window.confirm('Copy a prompt with your workout history, goals and notes to the clipboard? Review personal details before sharing.'))return;
    const promptText = buildChatGptPrompt({
      profile,
      workouts,
      exerciseHistory,
      memories,
      todayCalories,
      todayProtein,
      regionHint,
    });
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(promptText);
      } else {
        const ta = document.createElement('textarea');
        ta.value = promptText;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
      }
      setChatGptCopied(true);
      window.setTimeout(() => setChatGptCopied(false), 5000);
    } catch {
      setChatError('Could not copy automatically — please check browser clipboard permissions.');
    }
  };

  const handleToggleVoice = () => {
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) return;

    if (listening && speechRef.current) {
      try {
        speechRef.current.stop();
      } catch {
        // Ignore
      }
      setListening(false);
      return;
    }

    try {
      const rec = new Ctor();
      rec.lang = typeof navigator !== 'undefined' ? navigator.language || 'en-GB' : 'en-GB';
      rec.interimResults = false;
      rec.maxAlternatives = 1;
      rec.onresult = (event) => {
        if(speechRef.current!==rec)return;
        const transcript = event.results?.[0]?.[0]?.transcript?.trim() ?? '';
        if (transcript) {
          setInputText((prev) => (prev ? `${prev} ${transcript}` : transcript));
        }
      };
      rec.onerror = () => {
        if(speechRef.current!==rec)return;
        speechRef.current=null;
        setListening(false);
      };
      rec.onend = () => {
        if(speechRef.current!==rec)return;
        speechRef.current=null;
        setListening(false);
      };
      speechRef.current = rec;
      setListening(true);
      rec.start();
    } catch {
      setListening(false);
    }
  };

  const handleSendMessage = async (rawText: string) => {
    const trimmed = rawText.trim();
    if (!trimmed || sending) return;

    setChatError(null);

    if (!isOnline) {
      setChatError(
        'You are offline. Reconnect for live Gemini coaching, or use the Local Command Mode buttons below.',
      );
      return;
    }

    if (!isSignedIn) {
      setChatError(
        'Live Gemini Coaching Team requires private account sign-in under Account. Local Command Mode and Local Stats Audit remain available below.',
      );
      return;
    }

    if(!canWriteProfile || !agreeText) {
      setChatError('Enable question sharing for your own profile first.');return;
    }
    const userMsg: ChatMessage = {
      id: `u-${Date.now()}`,
      sender: 'user',
      text: trimmed,
    };
    setMessages((prev) => [...prev, userMsg]);
    setInputText('');
    setSending(true);

    try {
      const res = await authFetch('/api/ai/coaching-team', {
        method: 'POST',
        body: JSON.stringify({
          message: trimmed,
          preferredRole,
          allowContext:share,context:buildPayloadContext(),
        }),
      });
      const data = (await res.json().catch(() => ({}))) as Partial<CoachingTeamResponse> & {
        error?: string;
      };
      if (!res.ok) {
        setChatError(data.error || `Coaching Team request failed (HTTP ${res.status}).`);
        return;
      }

      const coachMsg: ChatMessage = {
        id: `c-${Date.now()}`,
        sender: 'coach',
        agentRole: data.activeAgent ?? 'head_coach',
        routedNote: data.routedNote || 'Handled by Gymie Coaching Team',
        text: data.reply || 'No reply text returned.',
        actions: Array.isArray(data.actions) ? data.actions : [],
      };
      setMessages((prev) => [...prev, coachMsg]);
      if (liveVoiceReplies && coachMsg.text) {
        speakTextAloud(coachMsg.text, { rate: 1.0, lang: 'en-GB' });
      }
    } catch {
      setChatError('Network error reaching the AI Coaching Team. Check your connection and try again.');
    } finally {
      setSending(false);
    }
  };

  const handleRunAiWeeklyReview = async () => {
    setReviewError(null);
    if (!isOnline) {
      setReviewError('You are offline — run the Local Stats Audit below or reconnect for Gemini AI review.');
      return;
    }
    if (!isSignedIn) {
      setReviewError(
        'Sign in with an authorised private account for live Gemini AI review, or run the Local Stats Audit below.',
      );
      return;
    }

    if(!share){setReviewError('Allow your private summary for an AI review, or choose Local Stats Audit.');return;}
    setReviewLoading(true);
    try {
      const res = await authFetch('/api/ai/weekly-review', {
        method: 'POST',
        body: JSON.stringify({ allowContext:share,context:buildPayloadContext() }),
      });
      const data = (await res.json().catch(() => ({}))) as Partial<WeeklyReviewReport> & {
        error?: string;
      };
      if (!res.ok) {
        setReviewError(data.error || `AI Weekly Review failed (HTTP ${res.status}).`);
        return;
      }
      setReviewReport(data as WeeklyReviewReport);
    } catch {
      setReviewError('Network error running AI Weekly Review. Try again or use Local Stats Audit.');
    } finally {
      setReviewLoading(false);
    }
  };

  const handleRunLocalAudit = () => {
    setReviewError(null);
    const start=new Date();
    start.setDate(start.getDate()-29);
    const firstDate=getLocalIsoDate(start);
    const today=getLocalIsoDate();
    const localReport = buildDeterministicWeeklyReview({
      profile,
      workouts:workouts.filter(w=>w.loggedDate>=firstDate && w.loggedDate<=today),
      exerciseHistory,
      memories,
      todayCalories,
      todayProtein,
      exercises,
    });
    localReport.nutritionVerdict=hasTargets
      ? 'Logged today · '+todayCalories+' / '+profile.targetCalories+' kcal and '+todayProtein+' / '+profile.targetProtein+' g protein.'
      : 'Personal targets are off. Review meals in Food or check your profile in Account.';
    if(!hasTargets)localReport.nextWeekFocus=localReport.nextWeekFocus.filter(s=>!s.includes('protein daily'));
    setReviewReport(localReport);
  };

  const handleTriggerAction = (key: string, action: CoachProposedAction) => {
    if (!canWriteProfile || (!key.startsWith('local-') && !isSignedIn)) {
      setAppliedActionKeys((prev) => ({
        ...prev,
        [key]: 'Read-only partner view — switch to your own account to edit targets.',
      }));
      return;
    }
    if(action.type==='update_nutrition_targets'&&!hasTargets){
      setAppliedActionKeys(prev=>({...prev,[key]:'Personal nutrition targets are off. Review your profile in Account.'}));
      return;
    }
    if(action.type==='log_active_set' && (!currentExercise || exerciseUnit(currentExercise)!=='reps' || activeDraft?.pausedAtMs!==null)){
      setAppliedActionKeys(prev=>({...prev,[key]:'Resume a repetition-based exercise before logging.'}));
      return;
    }
    const current=action.type==='log_active_set'||action.type==='swap_active_exercise' ? ' Current exercise · '+(currentExercise?.name||'none')+'. ' : ' ';
    if(!window.confirm('Apply this change?'+current+action.label))return;
    const confirmation = onExecuteAction(action);
    setAppliedActionKeys((prev) => ({ ...prev, [key]: confirmation }));
  };

  const handleSaveMemorySubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if(!canWriteProfile){setMemoryError('Switch to your own account to save a note.');return;}
    const clean = sanitizeMemoryNote(memoryCategory, memoryInput);
    if (!clean) {
      setMemoryError('Enter at least 3 characters (e.g. "Left shoulder tight on overhead barbell press").');
      return;
    }
    setMemoryError(null);
    onAddMemory(clean.category, clean.note);
    setMemoryInput('');
  };

  const quickPrompts = currentExercise && !currentExercise.isCustom && share && exerciseUnit(currentExercise)==='reps'
    ? [
        `The equipment for ${currentExercise.name} is busy — suggest a video-backed swap.`,
        `Log my current set (${activeSetSummary?.weightKg ?? 0} kg × ${activeSetSummary?.reps ?? 10}, Solid) and start rest.`,
        `My joint feels tight on ${currentExercise.name} — give a safer alternative and remember this.`,
        'Set my rest timer to 90 seconds.',
      ]
    : [
        'Review my recent working weights and suggest next increases.',
        'Check today’s calories and protein against my training goal.',
        'Suggest a quick high-protein dinner using everyday local groceries.',
        'Remember that I prefer dumbbell alternatives when racks are busy.',
      ];

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/65 backdrop-blur-sm sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Gymie AI Coaching Team"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex max-h-[92dvh] w-full max-w-2xl flex-col overflow-hidden rounded-t-3xl border border-slate-200 bg-white shadow-2xl sm:rounded-3xl dark:border-slate-800 dark:bg-[#0D1322]">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-slate-200 px-5 py-4 dark:border-slate-800">
          <div className="flex items-center gap-3 min-w-0">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-blue-600 to-violet-700 text-white">
              <Sparkles className="h-5 w-5" />
            </span>
            <div className="min-w-0">
              <h2 className="truncate font-display text-base font-bold text-slate-900 sm:text-lg dark:text-white">
                AI Personal Trainer Team
              </h2>
              <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                {profile.name} · 4 specialists · live workout tools &amp; memory
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close AI Coaching Team"
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* 4-Tab Switcher (Head Coach · Schedule & Live · Weekly Review · Memory) */}
        <div className="border-b border-slate-200 px-5 py-2.5 dark:border-slate-800">
          <div
            role="tablist"
            aria-label="Coaching Team sections"
            className="grid grid-cols-2 sm:grid-cols-4 gap-1 rounded-2xl bg-slate-100 p-1 dark:bg-slate-900"
          >
            {(
              [
                ['chat', 'Live Coach'],
                ['schedule', `Schedule (${scheduledSessions.filter((s) => s.profileKey === profile.profileKey && s.status === 'scheduled').length})`],
                ['review', 'Review'],
                ['memory', `Memory (${memories.length})`],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={tab === key}
                onClick={() => setTab(key)}
                className={`min-h-11 rounded-xl px-1.5 text-[11px] font-semibold transition-colors sm:text-xs ${
                  tab === key
                    ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-800 dark:text-white'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
          {/* TAB 1: HEAD COACH & 4-AGENT ORCHESTRATOR */}
          {tab === 'chat' && (
            <>
              {/* Live Session Controls + Spoken Voice Mode + Camera Form Check (§13, §14, §29) */}
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-blue-200 bg-blue-50/75 px-3.5 py-2.5 text-xs dark:border-blue-900/60 dark:bg-blue-950/30">
                <div className="min-w-0">
                  <p className="font-semibold text-blue-700 dark:text-blue-300">
                    {currentExercise && activeSetSummary
                      ? `Live Session · ${currentExercise.name} (Set ${activeSetSummary.setNumber}/${activeSetSummary.totalSets})`
                      : 'Live AI Personal Trainer & Health Guidance'}
                  </p>
                  <p className="text-[11px] text-slate-600 dark:text-slate-300">
                    For education only. See WHO, NHS and ACSM sources under Guidance and sources.
                  </p>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    aria-pressed={liveVoiceReplies}
                    onClick={() => setLiveVoiceReplies((v) => !v)}
                    className={`inline-flex min-h-11 items-center gap-1 rounded-xl border px-2.5 text-[11px] font-bold ${
                      liveVoiceReplies
                        ? 'border-blue-600 bg-blue-600 text-white'
                        : 'border-slate-200 bg-white text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200'
                    }`}
                  >
                    <Volume2 className="h-3.5 w-3.5" />
                    <span>Voice {liveVoiceReplies ? 'On' : 'Off'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowPoseCheck(true)}
                    className="inline-flex min-h-11 items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 text-[11px] font-bold text-slate-800 hover:border-blue-400 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                  >
                    <Camera className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
                    <span>Form Check</span>
                  </button>
                </div>
              </div>

              {/* Evidence-Backed Health & Recovery Quick Prompts (§34) */}
              <div className="flex gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
                {[
                  'Guide me through a 5-min warm-up for today',
                  'How does muscle soreness affect recovery planning?',
                  'How much sleep & water do I need for strength recovery?',
                  'When should joint pain be checked by a doctor?',
                ].map((q) => (
                  <button
                    key={q}
                    type="button"
                    onClick={() => setInputText(q)}
                    className="shrink-0 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-[11px] font-semibold text-slate-700 hover:border-blue-400 hover:text-blue-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
                  >
                    {q}
                  </button>
                ))}
              </div>

              {/* Specialist Routing Selector */}
              <div className="flex gap-1.5 overflow-x-auto no-scrollbar pb-1">
                <button
                  type="button"
                  onClick={() => setPreferredRole('auto')}
                  className={`min-h-11 shrink-0 rounded-xl px-3 text-xs font-semibold transition-colors ${
                    preferredRole === 'auto'
                      ? 'bg-slate-900 text-white dark:bg-blue-600'
                      : 'border border-slate-200 bg-white text-slate-700 hover:border-blue-400 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                  }`}
                >
                  Auto Route
                </button>
                {COACHING_TEAM_ROLES.map((agent) => (
                  <button
                    key={agent.role}
                    type="button"
                    onClick={() => setPreferredRole(agent.role)}
                    className={`inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-xl px-3 text-xs font-semibold transition-colors ${
                      preferredRole === agent.role
                        ? 'bg-blue-600 text-white'
                        : 'border border-slate-200 bg-white text-slate-700 hover:border-blue-400 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                    }`}
                  >
                    <AgentIcon role={agent.role} className="h-3.5 w-3.5" />
                    <span>{agent.name}</span>
                  </button>
                ))}
              </div>

              {sharingControl}
              <TrainerLive role={preferredRole} enabled={isOnline&&isSignedIn&&canWriteProfile} share={share} summary={summary}/>
              {/* ChatGPT Integration Bridge (works offline & without sign-in) */}
              <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-2xl border border-slate-200 bg-slate-50/90 px-3.5 py-2.5 dark:border-slate-800 dark:bg-slate-900/70">
                <div className="min-w-0">
                  <p className="text-xs font-bold text-slate-900 dark:text-white">
                    Use with ChatGPT
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    {chatGptCopied
                      ? 'Copied your live stats, weights & notes — paste straight into ChatGPT.'
                      : 'Copy a prompt with your lifts, food targets and private notes. Review it before sharing.'}
                  </p>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    disabled={!canWriteProfile} onClick={handleCopyForChatGpt}
                    className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-slate-900 px-3 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-700"
                  >
                    {chatGptCopied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                    <span>{chatGptCopied ? 'Copied!' : 'Copy for ChatGPT'}</span>
                  </button>
                  <a
                    href="https://chatgpt.com"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-11 items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-700 hover:border-blue-500 hover:text-blue-600 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
                  >
                    <span>Open</span>
                    <ExternalLink className="h-3 w-3" />
                  </a>
                </div>
              </div>

              {/* Transparent Local Command Mode when offline or signed out */}
              {(!isOnline || !isSignedIn) && (
                <div className="rounded-2xl border border-slate-200 bg-slate-50 p-3.5 text-xs dark:border-slate-800 dark:bg-slate-900/60">
                  <p className="font-semibold text-slate-800 dark:text-slate-200">
                    Local Command Mode ·{' '}
                    {!isOnline
                      ? 'Offline'
                      : 'Sign in under Account for live in-app AI, or use Copy for ChatGPT above'}
                  </p>
                  {currentExercise ? (
                    <div className="mt-2.5 flex flex-wrap gap-2">
                      {localSwapCandidates.map((cand) => {
                        const key = `local-swap-${cand.id}`;
                        const doneMsg = appliedActionKeys[key];
                        return (
                          <button
                            key={cand.id}
                            type="button"
                            disabled={Boolean(doneMsg)}
                            onClick={() =>
                              handleTriggerAction(key, {
                                type: 'swap_active_exercise',
                                label: `Swap to ${cand.name}`,
                                exerciseId: cand.id,
                                exerciseName: cand.name,
                                reason: 'Local Codex-video safe swap.',
                              })
                            }
                            className={`min-h-11 rounded-xl px-3 text-xs font-semibold transition-colors ${
                              doneMsg
                                ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                                : 'border border-slate-200 bg-white text-slate-800 hover:border-blue-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100'
                            }`}
                          >
                            {doneMsg ? `Swapped → ${cand.name}` : `Swap → ${cand.name}`}
                          </button>
                        );
                      })}
                      <button
                        type="button"
                        onClick={() =>
                          handleTriggerAction(`local-rest-90`, {
                            type: 'set_rest_timer',
                            label: 'Set rest timer to 90s',
                            seconds: 90,
                          })
                        }
                        className="min-h-11 rounded-xl border border-violet-200 bg-violet-50 px-3 text-xs font-semibold text-violet-800 hover:bg-violet-100 dark:border-violet-800 dark:bg-violet-950/40 dark:text-violet-200"
                      >
                        Start 90s Rest
                      </button>
                    </div>
                  ) : (
                    <p className="mt-1 text-slate-600 dark:text-slate-400">
                      You can still save Coaching Memory notes or run a Local Stats Audit in the Weekly Review tab without signing in.
                    </p>
                  )}
                </div>
              )}

              {/* Quick Prompts when chat is empty */}
              {messages.length === 0 && (
                <div className="space-y-2.5">
                  <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    Try a live coaching command or question:
                  </p>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    {quickPrompts.map((prompt) => (
                      <button
                        key={prompt}
                        type="button"
                        onClick={() => handleSendMessage(prompt)}
                        className="min-h-[44px] rounded-2xl border border-slate-200 bg-slate-50/70 p-3 text-left text-xs font-medium text-slate-700 hover:border-blue-400 hover:text-blue-700 dark:border-slate-800 dark:bg-slate-900/60 dark:text-slate-200 dark:hover:border-blue-500"
                      >
                        {prompt}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Conversation Thread */}
              {messages.length > 0 && (
                <div className="space-y-3">
                  {messages.map((msg) => {
                    if (msg.sender === 'user') {
                      return (
                        <div key={msg.id} className="flex justify-end">
                          <div className="max-w-[85%] rounded-2xl rounded-br-md bg-blue-600 px-4 py-2.5 text-sm text-white">
                            {msg.text}
                          </div>
                        </div>
                      );
                    }
                    const meta = getAgentMeta(msg.agentRole ?? 'head_coach');
                    return (
                      <div
                        key={msg.id}
                        className="rounded-2xl border border-slate-200 bg-slate-50/80 p-4 dark:border-slate-800 dark:bg-slate-900/75"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className={`flex items-center gap-1.5 text-xs font-bold ${meta.accentClass}`}>
                            <AgentIcon role={meta.role} className="h-3.5 w-3.5" />
                            <span>{meta.name}</span>
                          </div>
                          {msg.routedNote && (
                            <span className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                              {msg.routedNote}
                            </span>
                          )}
                        </div>
                        <p className="mt-2 whitespace-pre-line text-sm leading-relaxed text-slate-800 dark:text-slate-100">
                          {msg.text}
                        </p>
                        <div className="mt-2.5">
                          <ReadAloudBar text={msg.text} label="Listen" compact />
                        </div>

                        {/* Executable 1-Tap Tool Action Cards */}
                        {msg.actions && msg.actions.length > 0 && (
                          <div className="mt-3 space-y-2 border-t border-slate-200 pt-3 dark:border-slate-800">
                            {msg.actions.map((action, idx) => {
                              const actionKey = `${msg.id}-${idx}`;
                              const appliedText = appliedActionKeys[actionKey];
                              return (
                                <div
                                  key={actionKey}
                                  className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-3 py-2.5 dark:border-slate-700 dark:bg-[#0D1322]"
                                >
                                  <div className="min-w-0">
                                    <p className="text-xs font-bold text-slate-900 dark:text-white">
                                      {action.label}
                                    </p>
                                    {'reason' in action && action.reason && (
                                      <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                                        {action.reason}
                                      </p>
                                    )}
                                    {appliedText && (
                                      <p className="mt-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                                        {appliedText}
                                      </p>
                                    )}
                                  </div>
                                  <button
                                    type="button"
                                    disabled={Boolean(appliedText)}
                                    onClick={() => handleTriggerAction(actionKey, action)}
                                    className={`inline-flex min-h-11 shrink-0 items-center gap-1 rounded-xl px-3.5 text-xs font-semibold transition-colors ${
                                      appliedText
                                        ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                                        : 'bg-blue-600 text-white hover:bg-blue-700'
                                    }`}
                                  >
                                    {appliedText ? (
                                      <>
                                        <Check className="h-3.5 w-3.5" />
                                        <span>Applied</span>
                                      </>
                                    ) : (
                                      <span>Apply</span>
                                    )}
                                  </button>
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    );
                  })}
                  <div ref={messagesEndRef} />
                </div>
              )}

              {chatError && (
                <div
                  role="alert"
                  className="rounded-2xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-200"
                >
                  {chatError}
                </div>
              )}
            </>
          )}

          {/* TAB 2: TRAINER ON DEMAND SCHEDULING & LIVE SESSIONS (§13 & §14) */}
          {tab === 'schedule' && (
            <div className="space-y-4">
              <div className="rounded-2xl border border-slate-200 bg-slate-50/75 p-4 dark:border-slate-800 dark:bg-slate-900/60">
                <div className="flex items-center gap-2">
                  <Calendar className="h-4 w-4 text-blue-600 dark:text-blue-400" />
                  <p className="text-xs font-extrabold text-slate-900 dark:text-white">
                    Book an On-Demand AI Personal Trainer Session
                  </p>
                </div>
                <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
                  Choose a specialist trainer, pick a date and time, add session goals, and export a calendar reminder. Launch any scheduled session straight into Live Coach mode.
                </p>

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!canWriteProfile || !schedTitle.trim() || !canBook(schedDate,schedTime,schedDuration)) return;
                    const meta = getAgentMeta(schedTrainer);
                    onScheduleSession?.({
                      profileKey: profile.profileKey,
                      trainerRole: schedTrainer,
                      trainerName: meta.name,
                      title: schedTitle.trim(),
                      scheduledDate: schedDate,
                      scheduledTime: schedTime,
                      durationMin: schedDuration,
                      status: 'scheduled',
                      notes: schedNotes.trim(),
                    });
                    setSchedNotice(`Scheduled "${schedTitle.trim()}" on ${schedDate} at ${schedTime}.`);
                  }}
                  className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2"
                >
                  <select
                    value={schedTrainer}
                    onChange={(e) => setSchedTrainer(e.target.value as CoachAgentRole)}
                    aria-label="Choose AI trainer specialist"
                    className="min-h-11 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                  >
                    {COACHING_TEAM_ROLES.map((r) => (
                      <option key={r.role} value={r.role}>
                        {r.name} — {r.title}
                      </option>
                    ))}
                  </select>
                  <input
                    type="text"
                    required
                    value={schedTitle}
                    onChange={(e) => setSchedTitle(e.target.value)}
                    aria-label="Session title" maxLength={100} placeholder="Session title"
                    className="min-h-11 rounded-xl border border-slate-200 bg-white px-3 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                  />
                  <label className="flex items-center gap-3 text-sm font-bold sm:col-span-2">Duration
                    <select value={schedDuration} onChange={e=>setSchedDuration(Number(e.target.value))} className="min-h-11 rounded-xl border px-3 text-base dark:bg-slate-950">
                      {[10,15,30,45,60,90].map(n=><option value={n} key={n}>{n} min</option>)}
                    </select>
                  </label>
                  <input
                    type="date" required min={getLocalIsoDate()}
                    value={schedDate}
                    onChange={(e) => setSchedDate(e.target.value)}
                    aria-label="Session date"
                    className="min-h-11 rounded-xl border border-slate-200 bg-white px-3 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                  />
                  <input
                    type="time" required
                    value={schedTime}
                    onChange={(e) => setSchedTime(e.target.value)}
                    aria-label="Session time"
                    className="min-h-11 rounded-xl border border-slate-200 bg-white px-3 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                  />
                  <input
                    type="text"
                    value={schedNotes}
                    onChange={(e) => setSchedNotes(e.target.value)}
                    aria-label="Focus or recovery notes" maxLength={300} placeholder="Focus or recovery notes"
                    className="min-h-11 rounded-xl border border-slate-200 bg-white px-3 text-xs text-slate-900 sm:col-span-2 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                  />
                  <button
                    type="submit"
                    disabled={!canWriteProfile}
                    className="min-h-11 rounded-xl bg-blue-600 px-4 text-xs font-bold text-white hover:bg-blue-700 disabled:opacity-50 sm:col-span-2"
                  >
                    Schedule Trainer Session
                  </button>
                </form>

                {schedNotice && (
                  <p role="status" className="mt-2.5 text-xs font-medium text-emerald-700 dark:text-emerald-300">
                    {schedNotice}
                  </p>
                )}
              </div>

              {/* Scheduled Sessions List */}
              <div className="space-y-2.5">
                <h3 className="text-xs font-bold tracking-wider text-slate-500 uppercase dark:text-slate-400">
                  Upcoming &amp; Past Sessions
                </h3>
                {scheduledSessions.filter((s) => s.profileKey === profile.profileKey).length === 0 ? (
                  <p className="rounded-2xl border border-dashed border-slate-200 p-4 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
                    No sessions booked yet. Schedule a guided strength, mobility, or nutrition check-in above.
                  </p>
                ) : (
                  scheduledSessions
                    .filter((s) => s.profileKey === profile.profileKey)
                    .map((sess) => {
                      const trainerMeta = getAgentMeta(sess.trainerRole);
                      const routine=sess.trainerRole==='nutritionist'?undefined:scheduledPlan(sess.scheduledDate);
                      return (
                        <div
                          key={sess.id}
                          className="rounded-2xl border border-slate-200 bg-white p-3.5 dark:border-slate-800 dark:bg-slate-900/70"
                        >
                          <div className="flex flex-wrap items-start justify-between gap-2">
                            <div>
                              <p className="text-xs font-extrabold text-slate-900 dark:text-white">{sess.title}</p>
                              <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                                {trainerMeta.name} · {sess.scheduledDate} at {sess.scheduledTime} · {sess.durationMin} min ·{' '}
                                <span className="capitalize">{sess.status}</span>
                              </p>
                              {routine && <details className="mt-1 text-xs">
                                <summary className="cursor-pointer py-2 font-semibold">Week plan · {routine.title}</summary>
                                {routine.exerciseIds.map(id=>exercises.find(e=>e.id===id)?.name).filter(Boolean).join(' · ') || routine.focus}
                              </details>}
                              {sess.notes && (
                                <p className="mt-1 text-[11px] text-slate-600 dark:text-slate-300">{sess.notes}</p>
                              )}
                            </div>
                            <div className="flex flex-wrap items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => {
                                  setPreferredRole(sess.trainerRole);
                                  setLiveVoiceReplies(false);
                                  setInputText(sess.trainerRole==='nutritionist'
                                    ? 'Help me plan a balanced meal for a training day.'
                                    : 'Guide a '+sess.durationMin+' minute session with warm-up, main movements and recovery.');
                                  setTab('chat');
                                }}
                                className="inline-flex min-h-11 items-center gap-1 rounded-xl bg-blue-600 px-3 text-[11px] font-bold text-white hover:bg-blue-700"
                              >
                                <Play className="h-3 w-3" />
                                <span>Open coach</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  const [hourStr, minStr] = (sess.scheduledTime || '07:30').split(':');
                                  const ics = buildIcsReminder({
                                    title: 'Gymie coaching session',
                                    location: 'Gymie Live AI Coach',
                                    description: trainerMeta.name+' · Open Coaching in Gymie',
                                    startIsoDate: sess.scheduledDate,
                                    startHour: Number(hourStr),
                                    startMinute: Number(minStr),
                                    durationMin: sess.durationMin,
                                  });
                                  const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
                                  const url = URL.createObjectURL(blob);
                                  const a = document.createElement('a');
                                  a.href = url;
                                  a.download = `gymie-session-${sess.scheduledDate}.ics`;
                                  a.click();
                                  URL.revokeObjectURL(url);
                                }}
                                aria-label="Download calendar reminder"
                                className="inline-flex min-h-11 items-center gap-1 rounded-xl border border-slate-200 px-2.5 text-[11px] font-semibold text-slate-700 dark:border-slate-700 dark:text-slate-200"
                              >
                                <CalendarPlus className="h-3.5 w-3.5" />
                                <span>.ics</span>
                              </button>
                              {canWriteProfile && sess.status==='scheduled' && onJoinSession && routine && <button type="button" className="min-h-11 rounded-xl bg-blue-700 px-3 font-bold text-white" onClick={()=>onJoinSession(routine)}>{currentExercise?'Resume workout':'Start day’s workout'}</button>}
                              {canWriteProfile && sess.status==='scheduled' && onRescheduleSession && <button type="button" className="min-h-11 rounded-xl border px-3" onClick={()=>{setMoveDate(sess.scheduledDate);setMoveTime(sess.scheduledTime);setRescheduling(sess.id);setSchedNotice(null);}}>Reschedule</button>}
                              {rescheduling===sess.id && <form onSubmit={e=>{
                                e.preventDefault();
                                if(!canWriteProfile||!canBook(moveDate,moveTime,sess.durationMin,sess.id))return;
                                onRescheduleSession?.(sess.id,moveDate,moveTime);setRescheduling('');setSchedNotice('Session moved. Download an updated reminder to replace any earlier calendar entry.');
                              }} className="flex w-full flex-wrap gap-2">
                                <input type="date" required aria-label="New session date" className="min-h-11 max-w-full rounded-lg border px-1" min={getLocalIsoDate()} value={moveDate} onChange={e=>setMoveDate(e.target.value)}/>
                                <input type="time" required aria-label="New session time" className="min-h-11 max-w-full rounded-lg border px-1" value={moveTime} onChange={e=>setMoveTime(e.target.value)}/>
                                <button className="min-h-11 px-3 font-bold">Move session</button>
                                <button type="button" className="min-h-11 px-3" onClick={()=>setRescheduling('')}>Cancel</button>
                                {schedNotice && <p role="status">{schedNotice}</p>}
                              </form>}
                              {canWriteProfile && sess.status === 'scheduled' && (
                                <button
                                  type="button"
                                  onClick={() => {if(window.confirm('Mark this appointment complete? Your workouts are logged separately.'))onUpdateScheduledSessionStatus?.(sess.id, 'completed');}}
                                  className="min-h-11 rounded-xl border border-emerald-200 bg-emerald-50 px-2.5 text-[11px] font-bold text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300"
                                >
                                  Done
                                </button>
                              )}
                              <button
                                type="button"
                                disabled={!canWriteProfile} onClick={() => {if(window.confirm('Remove this scheduled session?'))onDeleteScheduledSession?.(sess.id);}}
                                aria-label="Remove scheduled session"
                                className="flex h-11 w-11 items-center justify-center rounded-lg text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </div>
                        </div>
                      );
                    })
                )}
              </div>

              <div className="flex items-start gap-2 rounded-2xl border border-slate-200 bg-slate-50 p-3 text-[11px] text-slate-600 dark:border-slate-800 dark:bg-slate-900/50 dark:text-slate-300">
                <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-blue-600 dark:text-blue-400" />
                <p>
                  Gymie AI Trainers provide evidence-informed training, recovery, and nutrition education — never clinical diagnoses or medical prescriptions.
                </p>
              </div>
            </div>
          )}

          {/* TAB 3: END-OF-WEEK REVIEW */}
          {tab === 'review' && (
            <div className="space-y-4">
              <div className="rounded-2xl border border-slate-200 bg-slate-50/75 p-4 dark:border-slate-800 dark:bg-slate-900/60">
                <p className="text-xs font-semibold text-slate-900 dark:text-white">
                  Multi-Specialist End-of-Week Audit for {profile.name}
                </p>
                <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                  Review saved workouts, working weights and food targets. Automated AI summaries exclude your saved notes.
                </p>
                {sharingControl}
                <div className="mt-3 flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={reviewLoading}
                    onClick={handleRunAiWeeklyReview}
                    className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-blue-600 px-4 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
                  >
                    {reviewLoading ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Wand2 className="h-4 w-4" />
                    )}
                    <span>{reviewLoading ? 'Analysing Week…' : 'Run AI Weekly Review'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleRunLocalAudit}
                    className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 text-xs font-semibold text-slate-800 hover:border-blue-400 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                  >
                    <Activity className="h-4 w-4 text-violet-600 dark:text-violet-400" />
                    <span>Local Stats Audit</span>
                  </button>
                </div>
              </div>

              {reviewError && (
                <div
                  role="alert"
                  className="rounded-2xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-200"
                >
                  {reviewError}
                </div>
              )}

              {reviewReport && (
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
                      {reviewReport.headline}
                    </h3>
                    <span className="shrink-0 font-mono-num text-[11px] font-semibold text-blue-600 dark:text-blue-400">
                      {reviewReport.source === 'ai' ? 'Gemini AI Review' : 'Local Stats Audit'}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 gap-3">
                    <div className="rounded-2xl border border-slate-200 bg-white p-3.5 dark:border-slate-800 dark:bg-slate-900/60">
                      <p className="flex items-center gap-1.5 text-xs font-bold text-violet-700 dark:text-violet-400">
                        <Dumbbell className="h-3.5 w-3.5" />
                        <span>Program Architect</span>
                      </p>
                      <p className="mt-1.5 text-xs leading-relaxed text-slate-700 dark:text-slate-200">
                        {reviewReport.architectVerdict}
                      </p>
                    </div>

                    <div className="rounded-2xl border border-slate-200 bg-white p-3.5 dark:border-slate-800 dark:bg-slate-900/60">
                      <p className="flex items-center gap-1.5 text-xs font-bold text-emerald-700 dark:text-emerald-400">
                        <HeartPulse className="h-3.5 w-3.5" />
                        <span>Physio &amp; Recovery</span>
                      </p>
                      <p className="mt-1.5 text-xs leading-relaxed text-slate-700 dark:text-slate-200">
                        {reviewReport.physioVerdict}
                      </p>
                    </div>

                    <div className="rounded-2xl border border-slate-200 bg-white p-3.5 dark:border-slate-800 dark:bg-slate-900/60">
                      <p className="flex items-center gap-1.5 text-xs font-bold text-sky-600 dark:text-sky-400">
                        <Utensils className="h-3.5 w-3.5" />
                        <span>Nutrition Analyst</span>
                      </p>
                      <p className="mt-1.5 text-xs leading-relaxed text-slate-700 dark:text-slate-200">
                        {reviewReport.nutritionVerdict}
                      </p>
                    </div>
                  </div>

                  {reviewReport.nextWeekFocus.length > 0 && (
                    <div className="rounded-2xl border border-slate-200 bg-slate-50/75 p-4 dark:border-slate-800 dark:bg-slate-900/50">
                      <p className="text-xs font-bold text-slate-900 dark:text-white">
                        Next Week’s Focus
                      </p>
                      <ul className="mt-2 space-y-1.5 text-xs text-slate-700 dark:text-slate-200">
                        {reviewReport.nextWeekFocus.map((item, idx) => (
                          <li key={idx} className="flex items-start gap-2">
                            <span className="font-mono-num font-bold text-blue-600 dark:text-blue-400">
                              {idx + 1}.
                            </span>
                            <span>{item}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {reviewReport.actions.length > 0 && (
                    <div className="space-y-2">
                      <p className="text-xs font-bold text-slate-900 dark:text-white">
                        Proposed Adjustments
                      </p>
                      {reviewReport.actions.map((action, idx) => {
                        const key = `${reviewReport.source==='local'?'local-':''}review-${reviewReport.generatedAtIso}-${idx}`;
                        const appliedText = appliedActionKeys[key];
                        return (
                          <div
                            key={key}
                            className="flex items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white px-3.5 py-2.5 dark:border-slate-800 dark:bg-slate-900/75"
                          >
                            <div className="min-w-0">
                              <p className="text-xs font-bold text-slate-900 dark:text-white">
                                {action.label}
                              </p>
                              {'reason' in action && action.reason && (
                                <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                                  {action.reason}
                                </p>
                              )}
                              {appliedText && (
                                <p className="mt-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                                  {appliedText}
                                </p>
                              )}
                            </div>
                            <button
                              type="button"
                              disabled={Boolean(appliedText)}
                              onClick={() => handleTriggerAction(key, action)}
                              className={`inline-flex min-h-11 shrink-0 items-center gap-1 rounded-xl px-3.5 text-xs font-semibold ${
                                appliedText
                                  ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                                  : 'bg-emerald-600 text-white hover:bg-emerald-700'
                              }`}
                            >
                              {appliedText ? 'Applied' : 'Apply'}
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* TAB 3: PERSISTENT COACHING MEMORY */}
          {tab === 'memory' && (
            <div className="space-y-4">
              <form
                onSubmit={handleSaveMemorySubmit}
                className="rounded-2xl border border-slate-200 bg-slate-50/75 p-4 space-y-3 dark:border-slate-800 dark:bg-slate-900/60"
              >
                <div className="flex items-center gap-2">
                  <Brain className="h-4 w-4 text-violet-600 dark:text-violet-400" />
                  <p className="text-xs font-bold text-slate-900 dark:text-white">
                    Save a Note for {profile.name}’s Coaching Team
                  </p>
                </div>
                <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
                  {(Object.keys(MEMORY_CATEGORY_LABELS) as CoachingMemoryCategory[]).map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setMemoryCategory(cat)}
                      className={`min-h-11 rounded-xl px-2 text-xs font-semibold transition-colors ${
                        memoryCategory === cat
                          ? 'bg-slate-900 text-white dark:bg-blue-600'
                          : 'border border-slate-200 bg-white text-slate-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                      }`}
                    >
                      {MEMORY_CATEGORY_LABELS[cat]}
                    </button>
                  ))}
                </div>
                <div className="flex gap-2">
                  <label htmlFor="coaching-memory-input" className="sr-only">
                    Coaching memory note
                  </label>
                  <input
                    id="coaching-memory-input" disabled={!canWriteProfile} maxLength={180}
                    type="text"
                    value={memoryInput}
                    onChange={(e) => setMemoryInput(e.target.value)}
                    placeholder="e.g. Right knee prefers goblet squats over barbell back squats"
                    className="flex-1 min-h-[44px] rounded-xl border border-slate-200 bg-white px-3.5 text-base sm:text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-[#0D1322] dark:text-white"
                  />
                  <button
                    type="submit" disabled={!canWriteProfile}
                    className="inline-flex min-h-[44px] shrink-0 items-center gap-1 rounded-xl bg-blue-600 px-4 text-xs font-semibold text-white hover:bg-blue-700"
                  >
                    <Plus className="h-4 w-4" />
                    <span>Save</span>
                  </button>
                </div>
                {memoryError && (
                  <p role="alert" className="text-xs text-rose-600 dark:text-rose-400">
                    {memoryError}
                  </p>
                )}
              </form>

              {memories.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-slate-200 p-5 text-center text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
                  No saved coaching memories for {profile.name} yet. Add preferences, joint notes or equipment limits for local suggestions. AI summaries exclude your saved notes.
                </div>
              ) : (
                <ul className="space-y-2">
                  {memories.map((mem) => (
                    <li
                      key={mem.id}
                      className="flex items-start justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-3.5 dark:border-slate-800 dark:bg-slate-900/60"
                    >
                      <div className="min-w-0">
                        <p className="text-[11px] font-semibold uppercase tracking-wide text-blue-600 dark:text-blue-400">
                          {MEMORY_CATEGORY_LABELS[mem.category]}
                        </p>
                        <p className="mt-0.5 text-xs leading-relaxed text-slate-800 dark:text-slate-100">
                          {mem.note}
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={!canWriteProfile} onClick={() => {if(window.confirm('Delete this coaching note?'))onDeleteMemory(mem.id);}}
                        aria-label={`Remove memory: ${mem.note}`}
                        className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/40 dark:hover:text-rose-400"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>

        {/* Footer Input Bar for Chat Tab (Safe-Area Aware + Optional Voice Mic) */}
        {tab === 'chat' && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleSendMessage(inputText);
            }}
            className="border-t border-slate-200 bg-white px-4 py-3 pb-[calc(0.75rem+env(safe-area-inset-bottom,0px))] dark:border-slate-800 dark:bg-[#0D1322]"
          >
            <div className="flex items-center gap-2">
              {speechSupported && (
                <button
                  type="button"
                  onClick={()=>{if(listening||window.confirm("Allow dictation? Your browser may process microphone audio online."))handleToggleVoice();}}
                  aria-label={listening ? 'Stop voice dictation' : 'Dictate command by voice'}
                  className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border transition-colors ${
                    listening
                      ? 'border-rose-500 bg-rose-50 text-rose-600 dark:bg-rose-950/50 dark:text-rose-400'
                      : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-blue-400 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200'
                  }`}
                >
                  {listening ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
                </button>
              )}
              <label htmlFor="coaching-team-input" className="sr-only">
                Ask your AI Personal Trainer Team
              </label>
              <input
                id="coaching-team-input"
                type="text" maxLength={800}
                value={inputText}
                onChange={(e) => setInputText(e.target.value)}
                placeholder={
                  listening
                    ? 'Listening… speak your workout command'
                    : currentExercise
                      ? `Command Head Coach (e.g. "swap ${currentExercise.name}")`
                      : 'Ask your Coaching Team about overload, joints, or nutrition…'
                }
                className="flex-1 min-h-[44px] rounded-xl border border-slate-200 bg-slate-50 px-3.5 text-base sm:text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              />
              <button
                type="submit"
                disabled={sending || !inputText.trim()}
                aria-label="Send message to AI Coaching Team"
                className="inline-flex h-11 min-w-[44px] shrink-0 items-center justify-center gap-1.5 rounded-xl bg-blue-600 px-3.5 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
              >
                {sending ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Send className="h-4 w-4" />
                )}
              </button>
            </div>
          </form>
        )}
      </div>

      <PoseFormCheckModal
        open={showPoseCheck}
        exercise={currentExercise}
        onClose={() => setShowPoseCheck(false)}
      />
    </div>
  );
};
