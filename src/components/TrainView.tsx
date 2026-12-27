import { accountStorage as localStorage } from '../utils/accountStorage';
import { VoiceWorkout } from './VoiceWorkout';
import { ReadAloudBar } from './ReadAloudBar';
import { PoseFormCheckModal } from './PoseFormCheckModal';
import { WorkoutReview } from './WorkoutReview';
import { SetEditor } from './SetEditor';
import { buildCircuit } from '../utils/dailyTraining';
import { calculateMetActiveCalories } from '../utils/userEnergyModel';
import { loadAppPreferences, speakTextAloud } from '../utils/appPreferences';
import { exerciseUnit, performanceKey, formatPerformance, measureSet } from '../utils/workoutSession';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowLeft,
  ArrowLeftRight,
  ArrowRight,
  CalendarPlus,
  Check,
  CheckCircle2,
  ChevronDown,
  Copy,
  Download,
  Dumbbell,
  Eye,
  Flame,
  History,
  Hourglass,
  Mic,
  Minus,
  MoreHorizontal,
  Pause,
  Pencil,
  Play,
  Plus,
  RotateCcw,
  Search,
  ShieldCheck,
  Shuffle,
  Sparkles,
  StickyNote,
  Sun,
  Timer,
  Trash2,
  Volume2,
  VolumeX,
  Wind,
  X,
} from 'lucide-react';
import { CLUB_TIMETABLE } from '../data/gymieData';
import type {
  AppTab,
  ClubBooking,
  ClubClassItem,
  ExerciseItem,
  HouseholdProfile,
  LoggedWorkout,
  WorkoutPlanDay,
} from '../types/gymie';
import { buildIcsReminder, calculateMomentumAward, formatTimer } from '../utils/fitnessMath';
import {
  addExerciseToDraft,
  buildExercisePerformanceSummaries,
  buildInitialSetsForExercise,
  completeOrToggleSet,
  countDraftProgress,
  findActiveSetIndex,
  formatShortTimestamp,
  getElapsedSessionSeconds,
  getLocalIsoDate,
  getRestRemainingSeconds,
  removeExerciseFromDraft,
  removeLastSetFromDraft,
  swapExerciseInDraft,
  toggleDraftPause,
  undoLastWorkoutAction,
  type ActiveSetRow,
  type ActiveWorkoutDraft,
  type CompletedWorkoutSummary,
  type EffortLevel,
  type ExercisePerformanceRecord,
} from '../utils/workoutSession';
import {
  cycleRestPreset,
  getExerciseFormGuide,
  resolveExerciseRestSeconds,
  setExerciseRestPreference,
} from '../utils/exerciseCoaching';
import { getExactExerciseClipId } from '../utils/exerciseMedia';
import {
  CURATED_PROGRAM_TEMPLATES,
  type DiscoverProgramTemplate,
} from '../utils/tenaxAnalytics';
import {
  inferExerciseDifficulty,
  inferExerciseDurationMin,
} from '../utils/groupOnboarding';
import type { CoachingMemoryItem } from '../utils/coachingTeam';
import {
  buildLiveFloorSuggestion,
  buildVoiceActionSuggestion,
  getRirLabelForEffort,
  playGentleRestChime,
  triggerGymHaptic,
  useScreenWakeLock,
  type LiveFloorSuggestion,
  type PlateKeypadMode,
} from '../utils/mobileFloorControls';
import {
  buildSceneRevealVariants,
  buildUpwardMenuVariants,
  CARD_BOUNDS_SPRING,
  D3_PRESS_TRANSITION,
  D3_SETTLE_EASE,
  SHEET_BACKDROP_TRANSITION,
  SHEET_SPRING_TRANSITION,
  STAGGER_CONTAINER_VARIANTS,
  STAGGER_ITEM_VARIANTS,
  TACTILE_SPRING,
} from '../utils/screenTransitions';
import { ExerciseFormModal } from './ExerciseFormModal';
import { ExerciseMotionVisual } from './ExerciseMotionVisual';
import { CollapsibleSection, RollingLabel } from './MotionPrimitives';
import { MusicBar } from './MusicBar';
import { PlateKeypadSheet } from './PlateKeypadSheet';

interface TrainViewProps {
  profile: HouseholdProfile;
  exercises: ExerciseItem[];
  weeklyPlan: WorkoutPlanDay[];
  selectedDayIdx: number;
  onSelectDay?: (dayIndex: number) => void;
  onEditPlanDay?: (dayIndex: number) => void;
  activeDraft: ActiveWorkoutDraft | null;
  lastPerformanceMap: Record<string, ExercisePerformanceRecord>;
  availableClips: Set<string>;
  onStartSession: (title: string, items: ExerciseItem[], dayIndex: number | null) => void;
  onUpdateDraft: (updater: (draft: ActiveWorkoutDraft) => ActiveWorkoutDraft) => void;
  onFinishDraft: (
    workout: Omit<LoggedWorkout, 'id'>,
    summary: CompletedWorkoutSummary,
  ) => void;
  onDiscardDraft: () => void;
  bookings: ClubBooking[];
  onUpdateClubPlan: (
    item: ClubClassItem,
    status: 'planned' | 'booked' | 'waitlist',
    remove?: boolean,
  ) => void;
  onAddCustomExercise: (ex: Omit<ExerciseItem, 'id'>) => void;
  onCompleteRecovery: (workout: Omit<LoggedWorkout, 'id'>) => void;
  onApplyTemplateToDay?: (dayIndex: number, template: DiscoverProgramTemplate) => void;
  onOpenCoachTeam?: (tab?: 'chat' | 'review' | 'memory') => void;
  onOpenChatGptAddon?: () => void;
  memories?: CoachingMemoryItem[];
  onNavigate: (tab: AppTab) => void;
}

const REST_SOUND_KEY = 'gymie_rest_sound_v1';
const EXERCISE_REST_PREFS_KEY = 'gymie_ex_rest_prefs_v1';

function getTodayWeekdayIndex(): number {
  const jsDay = new Date().getDay();
  return jsDay === 0 ? 6 : jsDay - 1;
}

function setCount(value: number) {
  return value === 1 ? '1 set' : value + ' sets';
}

function playRestCompleteCue() {
  playGentleRestChime();
}

const RECOVERY_MODALITIES = [
  { id: 'sauna', name: 'Dry sauna' },
  { id: 'steam', name: 'Steam room' },
  { id: 'ice', name: 'Cold plunge' },
  { id: 'gun', name: 'Massage gun' },
];

export const TrainView: React.FC<TrainViewProps> = ({
  profile,
  exercises,
  weeklyPlan,
  selectedDayIdx,
  onSelectDay,
  onEditPlanDay,
  activeDraft,
  lastPerformanceMap,
  availableClips,
  onStartSession,
  onUpdateDraft,
  onFinishDraft,
  onDiscardDraft,
  bookings,
  onUpdateClubPlan,
  onAddCustomExercise,
  onCompleteRecovery,
  onApplyTemplateToDay,
  onOpenCoachTeam,
  onOpenChatGptAddon,
  memories = [],
  onNavigate,
}) => {
  const [subTab, setSubTab] = useState<'player' | 'classes' | 'library' | 'recovery'>('player');
  const [routineTab, setRoutineTab] = useState<'my' | 'discover'>('my');
  const [showPlayer, setShowPlayer] = useState(Boolean(activeDraft));
  const [review,setReview] = useState<'finish'|'discard'|null>(null);
  const [poseOpen,setPoseOpen] = useState(false);
  const prefsKey=EXERCISE_REST_PREFS_KEY+'_'+profile.profileKey;
  const lastDraftStartedAtRef = useRef<number | null>(activeDraft?.startedAtMs ?? null);
  const [storyThemeIdx, setStoryThemeIdx] = useState(0);
  const storyCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [finishWarning, setFinishWarning] = useState<string | null>(null);
  const [savedSummary, setSavedSummary] = useState<CompletedWorkoutSummary | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [inspectExercise, setInspectExercise] = useState<ExerciseItem | null>(null);

  // Per-exercise remembered rest preferences
  const [restPrefsByExId, setRestPrefsByExId] = useState<Record<string, number>>(() => {
    try {
      const raw = localStorage.getItem(prefsKey) ?? localStorage.getItem(EXERCISE_REST_PREFS_KEY);
      return raw ? (JSON.parse(raw) as Record<string, number>) : {};
    } catch {
      return {};
    }
  });

  // Library filter & Custom Exercise state
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('Video Demos');
  const [muscleFilter, setMuscleFilter] = useState<string>('All');
  const [difficultyFilter, setDifficultyFilter] = useState<'All' | 'Beginner' | 'Intermediate' | 'Advanced'>('All');
  const [durationFilter, setDurationFilter] = useState<'Any' | 'Quick' | 'Standard' | 'Extended'>('Any');
  const [showCustomForm, setShowCustomForm] = useState(false);
  const [customName, setCustomName] = useState('');
  const [customMuscle, setCustomMuscle] = useState('Full Body');
  const [customEquipment, setCustomEquipment] = useState('Dumbbells');
  const [customCategory, setCustomCategory] = useState<ExerciseItem['category']>('Strength');
  const [customCue, setCustomCue] = useState('');
  const [customError, setCustomError] = useState<string | null>(null);

  // Studio class category filter
  const [clubFilter, setClubFilter] = useState<'All' | 'Strength & HIIT' | 'Mind & Body' | 'Combat & Turf'>('All');

  // Recovery Suite wall-clock timer
  const [recoveryDurations,setRecoveryDurations] = useState<Record<string,string>>({});
  const [activeRecoveryId, setActiveRecoveryId] = useState<string | null>(null);
  const [recoveryEndsAtMs, setRecoveryEndsAtMs] = useState<number | null>(null);

  // Mid-workout Swap / Add Movement sheet
  const [pickerMode, setPickerMode] = useState<'swap' | 'add' | null>(null);
  const [pickerSearch, setPickerSearch] = useState('');
  const [pickerCategory, setPickerCategory] = useState<string>('Codex Videos');

  // Custom mobile plate keypad target (keeps OS keyboard from hiding previous-set history)
  const [keypadTarget, setKeypadTarget] = useState<{
    exercise: ExerciseItem;
    rowIndex: number;
    mode: PlateKeypadMode;
    value: number;
    previousHint?: string;
  } | null>(null);

  // Consolidated dock '...' floor menu, per-exercise notes, floating undo toast, and coach/physio banners
  const [undoToastVisible, setUndoToastVisible] = useState(false);
  const [floorMenuOpen, setFloorMenuOpen] = useState(false);
  const [noteEditorOpen, setNoteEditorOpen] = useState(false);
  const [exerciseNotesByExId, setExerciseNotesByExId] = useState<Record<string, string>>({});
  const [dismissedSuggestionIds, setDismissedSuggestionIds] = useState<Set<string>>(() => new Set());
  const [activeCoachCard, setActiveCoachCard] = useState<LiveFloorSuggestion | null>(null);

  // Walkie-Talkie Hold-to-Talk voice state (Web Speech API + tap fallback command input)
  const [voiceListening, setVoiceListening] = useState(false);
  const [voiceLiveTranscript, setVoiceLiveTranscript] = useState('');
  const [voiceManualOpen, setVoiceManualOpen] = useState(false);
  const [voiceManualInput, setVoiceManualInput] = useState('');
  const speechRecRef = useRef<{ stop: () => void; abort?: () => void } | null>(null);
  const latestTranscriptRef = useRef('');
  const holdAgreed = useRef(false);
  useEffect(()=>{
    function releaseMicrophone(){
      const session=speechRecRef.current;
      speechRecRef.current=null;
      session?.abort?.();
      latestTranscriptRef.current='';
      setVoiceListening(false);
      setVoiceLiveTranscript('');
    }
    const hidden=()=>{if(document.hidden)releaseMicrophone();};
    document.addEventListener('visibilitychange',hidden);
    return ()=>{document.removeEventListener('visibilitychange',hidden);releaseMicrophone();};
  },[activeDraft?.sessionId,activeDraft?.currentExIndex,subTab]);

  // Rest-complete subtle chime & haptic toggle
  const [restSoundEnabled, setRestSoundEnabled] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem(REST_SOUND_KEY);
      return saved === null ? true : saved === '1';
    } catch {
      return true;
    }
  });
  const prevRestSecRef = useRef<number>(0);

  // Live 1-second wall-clock tick (recovers accurately after Safari iOS backgrounding)
  useEffect(() => {
    if(!activeDraft && !recoveryEndsAtMs)return;
    const tick = () => setNowMs(Date.now());
    const id = window.setInterval(tick, 1000);
    const onVisible = () => {
      if (document.visibilityState === 'visible') tick();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [activeDraft?.sessionId,recoveryEndsAtMs]);

  useEffect(() => {
    try {
      localStorage.setItem(prefsKey, JSON.stringify(restPrefsByExId));
    } catch {
      // Ignore storage quota errors
    }
  }, [restPrefsByExId]);

  useEffect(() => {
    if (!savedSummary) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSavedSummary(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [savedSummary]);

  const todayWeekdayIdx = getTodayWeekdayIndex();
  const draftMatchesProfile =
    activeDraft && activeDraft.profileKey === profile.profileKey ? activeDraft : null;
  const scheduledDay = weeklyPlan[selectedDayIdx] ?? weeklyPlan[0];

  // Auto-dismiss transient floating notifications so they inform and glide away cleanly
  useEffect(() => {
    if (!statusNotice) return;
    const timer = window.setTimeout(() => setStatusNotice(null), 3800);
    return () => window.clearTimeout(timer);
  }, [statusNotice]);

  const undoStampKey = draftMatchesProfile?.lastUndo
    ? `${draftMatchesProfile.lastUndo.label}-${draftMatchesProfile.updatedAtMs}`
    : null;
  useEffect(() => {
    if (!undoStampKey) {
      setUndoToastVisible(false);
      return;
    }
    setUndoToastVisible(true);
    const timer = window.setTimeout(() => setUndoToastVisible(false), 4500);
    return () => window.clearTimeout(timer);
  }, [undoStampKey]);

  useEffect(() => {
    const nextStartedAt = activeDraft?.startedAtMs ?? null;
    if (nextStartedAt !== null && nextStartedAt !== lastDraftStartedAtRef.current) {
      setShowPlayer(true);
      setSubTab('player');
    } else if (nextStartedAt === null) {
      setShowPlayer(false);
    }
    lastDraftStartedAtRef.current = nextStartedAt;
  }, [activeDraft?.startedAtMs]);

  const currentExercise = draftMatchesProfile
    ? draftMatchesProfile.exercises[draftMatchesProfile.currentExIndex] ?? draftMatchesProfile.exercises[0]
    : null;

  const playerRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (showPlayer && currentExercise && subTab === 'player') {
      playerRef.current?.scrollIntoView({ block: 'start' });
    }
  }, [showPlayer, currentExercise?.id, subTab]);

  const elapsedSec = draftMatchesProfile ? getElapsedSessionSeconds(draftMatchesProfile, nowMs) : 0;
  const restSecondsLeft = draftMatchesProfile ? getRestRemainingSeconds(draftMatchesProfile, nowMs) : 0;
  const progress = draftMatchesProfile
    ? countDraftProgress(draftMatchesProfile)
    : { completedSets: 0, totalSets: 0, totalVolumeKg: 0 };

  const wakeLock = useScreenWakeLock(
    Boolean(draftMatchesProfile && draftMatchesProfile.pausedAtMs === null),
  );

  const recoverySecondsLeft = recoveryEndsAtMs
    ? Math.max(0, Math.ceil((recoveryEndsAtMs - nowMs) / 1000))
    : 0;

  useEffect(() => {
    try {
      localStorage.setItem(REST_SOUND_KEY, restSoundEnabled ? '1' : '0');
    } catch {
      // Ignore storage quota errors
    }
  }, [restSoundEnabled]);

  useEffect(() => {
    const prev = prevRestSecRef.current;
    prevRestSecRef.current = restSecondsLeft;
    if (
      prev > 0 &&
      restSecondsLeft === 0 &&
      draftMatchesProfile?.restEndsAtMs &&
      draftMatchesProfile.pausedAtMs === null
    ) {
      if (restSoundEnabled) playRestCompleteCue();
      else triggerGymHaptic('rest_done');
      if(loadAppPreferences().spokenCuesEnabled)speakTextAloud('Rest complete.');
      setStatusNotice('Rest complete. Start the next set when ready.');
    }
  }, [restSecondsLeft, restSoundEnabled, draftMatchesProfile]);

  useEffect(() => {
    if (!pickerMode) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPickerMode(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [pickerMode]);

  const exercisesWithCodexFirst = useMemo(() => {
    return [...exercises].sort((a, b) => {
      const aHas = getExactExerciseClipId(a.id) !== null ? 0 : 1;
      const bHas = getExactExerciseClipId(b.id) !== null ? 0 : 1;
      if (aHas !== bHas) return aHas - bHas;
      return a.name.localeCompare(b.name);
    });
  }, [exercises]);

  const pickerExercises = useMemo(() => {
    const q = pickerSearch.trim().toLowerCase();
    return exercisesWithCodexFirst.filter((ex) => {
      const matchCat =
        pickerCategory === 'All' ||
        (pickerCategory === 'Codex Videos'
          ? getExactExerciseClipId(ex.id) !== null
          : ex.category === pickerCategory);
      const matchQ =
        !q ||
        ex.name.toLowerCase().includes(q) ||
        ex.muscleGroup.toLowerCase().includes(q) ||
        ex.equipment.toLowerCase().includes(q);
      return matchCat && matchQ;
    });
  }, [exercisesWithCodexFirst, pickerCategory, pickerSearch]);

  const handlePickWorkoutExercise = (chosen: ExerciseItem) => {
    if (!draftMatchesProfile || !pickerMode) return;
    const ts = Date.now();
    const perf = lastPerformanceMap[chosen.id] ?? null;
    if (pickerMode === 'swap') {
      onUpdateDraft((d) => swapExerciseInDraft(d, d.currentExIndex, chosen, perf, ts));
    } else {
      onUpdateDraft((d) => addExerciseToDraft(d, chosen, perf, ts));
    }
    setPickerMode(null);
    setPickerSearch('');
  };

  const startPlanDay = (day: WorkoutPlanDay) => {
    const resolved = day.exerciseIds
      .map((id) => exercises.find((e) => e.id === id))
      .filter((e): e is ExerciseItem => Boolean(e));
    onStartSession(
      day.title,
      resolved.length > 0 ? resolved : exercisesWithCodexFirst.slice(0, 4),
      day.dayIndex,
    );
    setShowPlayer(true);
    setSubTab('player');
    setFinishWarning(null);
    setStatusNotice(null);
  };

  const updateExerciseSetFields = (
    exercise: ExerciseItem,
    index: number,
    patch: Partial<ActiveSetRow>,
  ) => {
    onUpdateDraft((draft) => {
      const rows =
        draft.setsByExId[exercise.id] ??
        buildInitialSetsForExercise(exercise, lastPerformanceMap[performanceKey(exercise)] ?? null);
      const nextRows = rows.map((row, idx) => (idx === index ? { ...measureSet(exercise,row), ...patch } : row));
      return {
        ...draft,
        setsByExId: { ...draft.setsByExId, [exercise.id]: nextRows },
        restEndsAtMs: patch.workEndsAtSec ? null : draft.restEndsAtMs, lastUndo: null,
        updatedAtMs: Date.now(),
      };
    });
  };

  const handleCompleteSetForExercise = (exercise: ExerciseItem, index: number, done: boolean) => {
    if(draftMatchesProfile?.pausedAtMs!=null){setStatusNotice('Resume the session to log sets.');return;}
    if(done && loadAppPreferences().spokenCuesEnabled)speakTextAloud('Set complete.');
    setFinishWarning(null);
    const ts = Date.now();
    setNowMs(ts);
    if (done) {
      const prevPerf = lastPerformanceMap[performanceKey(exercise)];
      const currentRow = draftMatchesProfile?.setsByExId[exercise.id]?.[index];
      const isPersonalBest =
        Boolean(prevPerf && currentRow && currentRow.weightKg > prevPerf.weightKg);
      triggerGymHaptic(isPersonalBest ? 'pr' : 'set_complete');
    } else {
      triggerGymHaptic('tap');
    }
    const rememberedRest = resolveExerciseRestSeconds({...exercise,id:performanceKey(exercise)}, restPrefsByExId);
    onUpdateDraft((draft) =>
      completeOrToggleSet(draft, exercise, index, done, ts, rememberedRest),
    );
  };

  const handleCycleExerciseRest = (exercise: ExerciseItem) => {
    const currentRest = resolveExerciseRestSeconds({...exercise,id:performanceKey(exercise)}, restPrefsByExId);
    const nextRest = cycleRestPreset(currentRest);
    setRestPrefsByExId((prev) => setExerciseRestPreference(prev, performanceKey(exercise), nextRest));
    setStatusNotice(`Rest for ${exercise.name} saved at ${formatTimer(nextRest)}.`);
  };

  const addSetRowForExercise = (exercise: ExerciseItem) => {
    const perf = lastPerformanceMap[performanceKey(exercise)] ?? null;
    onUpdateDraft((draft) => {
      const rows = draft.setsByExId[exercise.id] ?? [];
      const last = rows[rows.length - 1] ?? {
        weightKg: perf?.weightKg ?? 0,
        reps: perf?.reps ?? 10,
        effort: 'Solid' as EffortLevel,
        done: false,
      };
      return {
        ...draft,
        setsByExId: {
          ...draft.setsByExId,
          [exercise.id]: [...rows, { ...last, done: false, completedAtIso: undefined, workEndsAtSec: undefined }],
        },
        updatedAtMs: Date.now(),
      };
    });
  };

  const removeLastSetRowForExercise = (exercise: ExerciseItem) => {
    onUpdateDraft((draft) => removeLastSetFromDraft(draft, exercise, Date.now()));
  };

  const setRestTimer = (seconds: number) => {
    const ts = Date.now();
    setNowMs(ts);
    onUpdateDraft((draft) => ({
      ...draft,
      restEndsAtMs: seconds > 0 ? ts + seconds * 1000 : null,
      restDurationSec: seconds,
      updatedAtMs: ts,
    }));
  };

  const adjustRestTimer = (deltaSec: number) => {
    const nextSec = Math.max(0, restSecondsLeft + deltaSec);
    setRestTimer(nextSec);
  };

  const handleAddWarmupSet = (exercise: ExerciseItem) => {
    const perf = lastPerformanceMap[performanceKey(exercise)] ?? null;
    triggerGymHaptic('tap');
    onUpdateDraft((draft) => {
      const rows =
        draft.setsByExId[exercise.id] ?? buildInitialSetsForExercise(exercise, perf);
      const workingWeight = rows[0]?.weightKg ?? perf?.weightKg ?? 0;
      const warmupKg =
        workingWeight >= 5 ? Math.max(2.5, Math.round((workingWeight * 0.5) / 2.5) * 2.5) : 0;
      const warmupRow: ActiveSetRow = {
        weightKg: warmupKg,
        reps: Math.max(6, Math.min(12, rows[0]?.reps ?? 8)),
        effort: 'Easy',
        done: false,
      };
      return {
        ...draft,
        setsByExId: { ...draft.setsByExId, [exercise.id]: [warmupRow, ...rows] },
        updatedAtMs: Date.now(),
      };
    });
    setStatusNotice(`Added warm-up set at 50% load for ${exercise.name}.`);
    setFloorMenuOpen(false);
  };

  const liveFloorSuggestion = useMemo<LiveFloorSuggestion | null>(() => {
    if (!draftMatchesProfile || !currentExercise) return null;
    const curRows =
      draftMatchesProfile.setsByExId[currentExercise.id] ??
      buildInitialSetsForExercise(currentExercise, lastPerformanceMap[performanceKey(currentExercise)] ?? null);
    const activeIdx = findActiveSetIndex(curRows);
    const suggestion = buildLiveFloorSuggestion({
      exercise: currentExercise,
      rows: curRows,
      activeRowIdx: activeIdx,
      lastPerf: lastPerformanceMap[performanceKey(currentExercise)] ?? null,
      restSecondsLeft,
      memories,
      catalog: exercises,
    });
    if (!suggestion || dismissedSuggestionIds.has(suggestion.id)) return null;
    return suggestion;
  }, [
    currentExercise,
    dismissedSuggestionIds,
    draftMatchesProfile,
    exercises,
    lastPerformanceMap,
    memories,
    restSecondsLeft,
  ]);

  const handleApplyFloorSuggestion = (suggestion: LiveFloorSuggestion) => {
    if (!draftMatchesProfile || !currentExercise) return;
    const curRows =
      draftMatchesProfile.setsByExId[currentExercise.id] ??
      buildInitialSetsForExercise(currentExercise, lastPerformanceMap[performanceKey(currentExercise)] ?? null);
    const activeIdx = findActiveSetIndex(curRows);
    const act = suggestion.action;

    if (act.type === 'nudge_weight') {
      triggerGymHaptic('tap');
      updateExerciseSetFields(currentExercise, activeIdx, { weightKg: act.nextWeightKg });
      setStatusNotice(`Updated Set #${activeIdx + 1} to ${act.nextWeightKg} kg.`);
    } else if (act.type === 'extend_rest') {
      triggerGymHaptic('tap');
      adjustRestTimer(act.deltaSeconds);
      setStatusNotice(`Added +${act.deltaSeconds}s to rest timer.`);
    } else if (act.type === 'swap_exercise') {
      triggerGymHaptic('tap');
      const perf = lastPerformanceMap[act.exercise.id] ?? null;
      onUpdateDraft((d) => swapExerciseInDraft(d, d.currentExIndex, act.exercise, perf, Date.now()));
      setStatusNotice(`Swapped to ${act.exercise.name}.`);
    } else if (act.type === 'voice_apply') {
      const { parsed, swapCandidate } = act;
      const patch: Partial<ActiveSetRow> = {};
      if (parsed.weightKg !== undefined) patch.weightKg = parsed.weightKg;
      if (parsed.reps !== undefined) patch.reps = parsed.reps;
      if (parsed.effort !== undefined) patch.effort = parsed.effort;

      if (Object.keys(patch).length > 0 && parsed.completeSet) {
        const ts = Date.now();
        setNowMs(ts);
        triggerGymHaptic('set_complete');
        const rememberedRest = resolveExerciseRestSeconds(currentExercise, restPrefsByExId);
        onUpdateDraft((draft) => {
          const rows =
            draft.setsByExId[currentExercise.id] ??
            buildInitialSetsForExercise(currentExercise, lastPerformanceMap[performanceKey(currentExercise)] ?? null);
          const idx = findActiveSetIndex(rows);
          const patched = rows.map((r, i) => (i === idx ? { ...r, ...patch } : r));
          const updatedDraft: ActiveWorkoutDraft = {
            ...draft,
            setsByExId: { ...draft.setsByExId, [currentExercise.id]: patched },
            updatedAtMs: ts,
          };
          return completeOrToggleSet(updatedDraft, currentExercise, idx, true, ts, rememberedRest);
        });
      } else if (Object.keys(patch).length > 0) {
        triggerGymHaptic('tap');
        updateExerciseSetFields(currentExercise, activeIdx, patch);
      } else if (parsed.completeSet) {
        handleCompleteSetForExercise(currentExercise, activeIdx, true);
      }

      if (parsed.skipRest) setRestTimer(0);
      if (parsed.restDeltaSeconds) adjustRestTimer(parsed.restDeltaSeconds);
      if (parsed.restSeconds) setRestTimer(parsed.restSeconds);

      if (swapCandidate) {
        const perf = lastPerformanceMap[swapCandidate.id] ?? null;
        onUpdateDraft((d) => swapExerciseInDraft(d, d.currentExIndex, swapCandidate, perf, Date.now()));
      } else if (parsed.swapQuery) {
        setPickerCategory('All');
        setPickerSearch(parsed.swapQuery);
        setPickerMode('swap');
      }

      if (
        Object.keys(patch).length === 0 &&
        !parsed.completeSet &&
        !parsed.skipRest &&
        !parsed.restDeltaSeconds &&
        !parsed.restSeconds &&
        !parsed.swapQuery &&
        onOpenCoachTeam
      ) {
        onOpenCoachTeam('chat');
      } else {
        setStatusNotice(`Applied: ${parsed.summary}`);
      }
    }

    setDismissedSuggestionIds((prev) => new Set(prev).add(suggestion.id));
    setActiveCoachCard(null);
  };

  const handleProcessVoiceTranscript = (rawText: string) => {
    const clean = rawText.trim();
    if (!clean || !currentExercise) return;
    const suggestion = buildVoiceActionSuggestion(clean, currentExercise, exercises);
    setActiveCoachCard(suggestion);
    setVoiceLiveTranscript('');
    setVoiceManualInput('');
    setVoiceManualOpen(false);
  };

  const startHoldToTalk = () => {
    if (!currentExercise) return;
    triggerGymHaptic('tap');
    const SpeechRecCtor =
      typeof window !== 'undefined'
        ? (window as unknown as {
            SpeechRecognition?: new () => {
              lang: string;
              interimResults: boolean;
              continuous: boolean;
              onresult: ((e: { results: ArrayLike<{ 0?: { transcript?: string } }> }) => void) | null;
              onerror: (() => void) | null;
              onend: (() => void) | null;
              start: () => void;
              stop: () => void;
              abort: () => void;
            };
            webkitSpeechRecognition?: new () => {
              lang: string;
              interimResults: boolean;
              continuous: boolean;
              onresult: ((e: { results: ArrayLike<{ 0?: { transcript?: string } }> }) => void) | null;
              onerror: (() => void) | null;
              onend: (() => void) | null;
              start: () => void;
              stop: () => void;
              abort: () => void;
            };
          }).SpeechRecognition ||
          (window as unknown as {
            webkitSpeechRecognition?: new () => {
              lang: string;
              interimResults: boolean;
              continuous: boolean;
              onresult: ((e: { results: ArrayLike<{ 0?: { transcript?: string } }> }) => void) | null;
              onerror: (() => void) | null;
              onend: (() => void) | null;
              start: () => void;
              stop: () => void;
              abort: () => void;
            };
          }).webkitSpeechRecognition
        : undefined;

    if (!SpeechRecCtor) {
      setVoiceManualOpen(true);
      return;
    }

    if(!holdAgreed.current){
      holdAgreed.current=window.confirm('Allow hold-to-talk? Your browser may process speech online. Hold the microphone again to speak.');
      if(!holdAgreed.current)setVoiceManualOpen(true);
      return;
    }
    if(speechRecRef.current)return;
    try {
      const rec = new SpeechRecCtor();
      rec.lang = loadAppPreferences().locale;
      rec.interimResults = true;
      rec.continuous = false;
      latestTranscriptRef.current = '';
      setVoiceLiveTranscript('');
      setVoiceListening(true);

      rec.onresult = (event) => {
        if(speechRecRef.current!==rec)return;
        let combined = '';
        for (let i = 0; i < event.results.length; i += 1) {
          combined += event.results[i]?.[0]?.transcript ?? '';
        }
        latestTranscriptRef.current = combined.trim();
        setVoiceLiveTranscript(latestTranscriptRef.current);
      };
      rec.onerror = () => {
        if(speechRecRef.current!==rec)return;
        speechRecRef.current=null;
        setVoiceListening(false);
        setVoiceManualOpen(true);
      };
      rec.onend = () => {
        if(speechRecRef.current!==rec)return;
        speechRecRef.current=null;
        setVoiceListening(false);
        const captured = latestTranscriptRef.current.trim();
        latestTranscriptRef.current = '';
        if (captured) {
          handleProcessVoiceTranscript(captured);
        }
      };

      speechRecRef.current = rec;
      rec.start();
    } catch {
      speechRecRef.current=null;
      setVoiceListening(false);
      setVoiceManualOpen(true);
    }
  };

  const stopHoldToTalk = () => {
    try {
      speechRecRef.current?.stop();
    } catch {
      setVoiceListening(false);
    }
  };

  const handleFinishSession = (durationMin:number) => {
    if (!draftMatchesProfile) return;
    const stats = countDraftProgress(draftMatchesProfile);
    const finishedAt = new Date();
    const completedAtIso = finishedAt.toISOString();
    const exerciseSummaries = buildExercisePerformanceSummaries(draftMatchesProfile, completedAtIso);
    const vitalityAwarded = calculateMomentumAward(
      durationMin,
      stats.completedSets >= 8 ? 'high' : stats.completedSets >= 4 ? 'moderate' : 'light',
    );
    triggerGymHaptic('finish');
    const caloriesBurned = calculateMetActiveCalories({activityCategory:currentExercise?.category||'Strength',durationMin,
      bodyWeightKg:profile.bodyWeightKg,effortScale:exerciseSummaries.at(-1)?.effort}) ?? 0;
    setReview(null);

    const summary: CompletedWorkoutSummary = {
      title: draftMatchesProfile.title,
      profileKey: profile.profileKey,
      durationMin,
      totalVolumeKg: stats.totalVolumeKg,
      setsCompleted: stats.completedSets,
      exercisesCompleted: exerciseSummaries.length,
      caloriesBurned,
      vitalityAwarded,
      completedAtIso,
      exerciseSummaries,
    };

    onFinishDraft(
      {
        profileKey: profile.profileKey,
        title: draftMatchesProfile.title,
        planDayIndex:draftMatchesProfile.dayIndex,
        setsByExId:draftMatchesProfile.setsByExId,
        category: currentExercise?.category || 'Strength',
        durationMin,
        caloriesBurned,
        totalVolumeKg: stats.totalVolumeKg,
        setsCompleted: stats.completedSets,
        vitalityAwarded,
        notes:
          exerciseSummaries.length > 0
            ? exerciseSummaries
                .map((s) => `${s.exerciseName}: ${formatPerformance(s)} (${s.effort})`)
                .join(' · ')
            : `Time-only session (${durationMin} min).`,
        loggedDate: getLocalIsoDate(finishedAt),
        loggedAtIso: completedAtIso,
        exerciseSummaries,
      },
      summary,
    );

    setFinishWarning(null);
    setSavedSummary(summary);
  };

  const launchWarmUp = () => {
    const warmups=buildCircuit('warmup',exercises);
    onStartSession('5-Min Warm-Up & Activation', warmups, null);
    setShowPlayer(true);
    setSubTab('player');
    setFinishWarning(null);
  };

  const launchTemplate = (tpl: DiscoverProgramTemplate) => {
    const resolved = tpl.exerciseIds
      .map((id) => exercises.find((e) => e.id === id))
      .filter((e): e is ExerciseItem => Boolean(e));
    onStartSession(tpl.title, resolved.length > 0 ? resolved : exercisesWithCodexFirst.slice(0, 4), null);
    setShowPlayer(true);
    setSubTab('player');
    setFinishWarning(null);
    setStatusNotice(null);
  };

  const downloadSummaryStoryPng = (summary: CompletedWorkoutSummary, themeIndex: number) => {
    const canvas = storyCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    canvas.width = 720;
    canvas.height = 960;

    if (themeIndex === 0) {
      // Obsidian Rings
      const grad = ctx.createLinearGradient(0, 0, 720, 960);
      grad.addColorStop(0, '#090D16');
      grad.addColorStop(0.55, '#111B33');
      grad.addColorStop(1, '#1E1144');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 720, 960);

      ctx.strokeStyle = 'rgba(96, 165, 250, 0.14)';
      ctx.lineWidth = 2;
      [140, 220, 300, 380].forEach((r) => {
        ctx.beginPath();
        ctx.arc(560, 220, r, 0, Math.PI * 2);
        ctx.stroke();
      });
    } else if (themeIndex === 1) {
      // Studio Ruled Ledger
      ctx.fillStyle = '#F8FAFC';
      ctx.fillRect(0, 0, 720, 960);
      ctx.strokeStyle = '#E2E8F0';
      ctx.lineWidth = 1;
      for (let y = 120; y < 900; y += 56) {
        ctx.beginPath();
        ctx.moveTo(48, y);
        ctx.lineTo(672, y);
        ctx.stroke();
      }
    } else {
      // Royal Violet Gradient
      const grad = ctx.createLinearGradient(0, 0, 720, 960);
      grad.addColorStop(0, '#2563EB');
      grad.addColorStop(0.55, '#4F46E5');
      grad.addColorStop(1, '#6D28D9');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 720, 960);
    }

    const isLight = themeIndex === 1;
    const fgPrimary = isLight ? '#0F172A' : '#FFFFFF';
    const fgMuted = isLight ? '#64748B' : '#CBD5E1';
    const fgAccent = isLight ? '#2563EB' : '#93C5FD';

    ctx.fillStyle = fgAccent;
    ctx.font = '700 20px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(`GYMIE · ${profile.name.toUpperCase()} · SESSION COMPLETE`, 52, 86);

    ctx.fillStyle = fgPrimary;
    ctx.font = '700 46px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(summary.title.slice(0, 26), 52, 158);

    ctx.fillStyle = fgMuted;
    ctx.font = '500 22px "DM Sans", sans-serif';
    ctx.fillText(formatShortTimestamp(summary.completedAtIso), 52, 200);

    const stats = [
      { label: 'DURATION', value: `${summary.durationMin} min` },
      { label: 'SETS LOGGED', value: `${summary.setsCompleted}` },
      { label: 'TOTAL VOLUME', value: `${summary.totalVolumeKg.toLocaleString()} kg` },
      { label: 'MOMENTUM', value: `+${summary.vitalityAwarded}` },
    ];

    stats.forEach((s, idx) => {
      const col = idx % 2;
      const row = Math.floor(idx / 2);
      const x = 52 + col * 316;
      const y = 250 + row * 150;

      ctx.fillStyle = isLight ? 'rgba(15,23,42,0.04)' : 'rgba(255,255,255,0.09)';
      ctx.fillRect(x, y, 296, 128);
      ctx.strokeStyle = isLight ? '#CBD5E1' : 'rgba(255,255,255,0.16)';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(x, y, 296, 128);

      ctx.fillStyle = fgMuted;
      ctx.font = '600 17px "DM Sans", sans-serif';
      ctx.fillText(s.label, x + 22, y + 42);

      ctx.fillStyle = fgPrimary;
      ctx.font = '700 34px "JetBrains Mono", monospace';
      ctx.fillText(s.value, x + 22, y + 96);
    });

    if (summary.exerciseSummaries.length > 0) {
      ctx.fillStyle = fgAccent;
      ctx.font = '700 18px "Plus Jakarta Sans", sans-serif';
      ctx.fillText('TOP WORKING SETS', 52, 608);

      summary.exerciseSummaries.slice(0, 5).forEach((rec, i) => {
        const y = 656 + i * 44;
        ctx.fillStyle = fgPrimary;
        ctx.font = '600 22px "DM Sans", sans-serif';
        ctx.fillText(rec.exerciseName.slice(0, 26), 52, y);

        ctx.fillStyle = fgMuted;
        ctx.font = '600 22px "JetBrains Mono", monospace';
        const val = `${formatPerformance(rec)}`;
        const metrics = ctx.measureText(val);
        ctx.fillText(val, 668 - metrics.width, y);
      });
    }

    ctx.fillStyle = fgMuted;
    ctx.font = '500 18px "DM Sans", sans-serif';
    ctx.fillText('Gymie · Metric Training Log', 52, 912);

    const a = document.createElement('a');
    a.href = canvas.toDataURL('image/png');
    a.download = `gymie-session-${summary.completedAtIso.slice(0, 10)}.png`;
    a.click();
  };

  const launchRecoveryStretch = () => {
    const stretches=buildCircuit('recovery',exercises);
    onStartSession('5-Min Recovery & Mobility', stretches, null);
    setShowPlayer(true);
    setSubTab('player');
    setFinishWarning(null);
  };

  const downloadClassIcs = (item: ClubClassItem) => {
    const [hourStr, minStr] = item.timeLabel.split(':');
    const date = new Date();
    date.setDate(date.getDate() + item.dayOffset);
    const ics = buildIcsReminder({
      title: `${item.clubBrand}: ${item.title}`,
      location: `${item.clubBrand} ${item.branch}`,
      description: `Instructor: ${item.instructor} · Personal class plan in Gymie (${item.bookingChannelNote})`,
      startIsoDate: getLocalIsoDate(date),
      startHour: Number(hourStr) || 7,
      startMinute: Number(minStr) || 0,
      durationMin: item.durationMin,
    });
    const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `gymie-${item.id}.ics`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleCreateCustomExercise = (e: React.FormEvent) => {
    e.preventDefault();
    if (!customName.trim()) {
      setCustomError('Enter an exercise name before saving.');
      return;
    }
    setCustomError(null);
    onAddCustomExercise({
      name: customName.trim(),
      muscleGroup: customMuscle.trim() || 'Full Body',
      equipment: customEquipment.trim() || 'Bodyweight',
      category: customCategory,
      defaultSets: 4,
      defaultReps: '10-12',
      restSeconds: 75,
      cue: customCue.trim() || 'Control the eccentric tempo and maintain stable posture.',
      motionType: customCategory === 'Strength' ? 'squat' : 'press',
      isCustom: true,
    });
    setCustomName('');
    setCustomCue('');
    setShowCustomForm(false);
    setStatusNotice(`Added "${customName.trim()}" to your exercise library.`);
  };

  const codexCount = useMemo(
    () => exercises.filter((e) => getExactExerciseClipId(e.id) !== null).length,
    [exercises],
  );

  const filteredExercises = useMemo(() => {
    return exercisesWithCodexFirst.filter((ex) => {
      const matchCategory =
        categoryFilter === 'All' ||
        (categoryFilter === 'Video Demos'
          ? getExactExerciseClipId(ex.id) !== null
          : ex.category === categoryFilter);
      const mLower = ex.muscleGroup.toLowerCase();
      const matchMuscle =
        muscleFilter === 'All' ||
        (muscleFilter === 'Legs & Glutes' && /(quad|glute|hamstring|calf|leg|ankle)/.test(mLower)) ||
        (muscleFilter === 'Chest' && /(chest|pec)/.test(mLower)) ||
        (muscleFilter === 'Back' && /(lat|back|rhomboid|trap|posterior)/.test(mLower)) ||
        (muscleFilter === 'Shoulders' && /(shoulder|delt)/.test(mLower)) ||
        (muscleFilter === 'Arms' && /(bicep|tricep|arm)/.test(mLower)) ||
        (muscleFilter === 'Core' && /(core|ab|trunk)/.test(mLower)) ||
        (muscleFilter === 'Mobility' && /(hip|spine|ankle|mobility|calf)/.test(mLower));
      const diff = inferExerciseDifficulty(ex);
      const matchDiff = difficultyFilter === 'All' || diff === difficultyFilter;
      const mins = inferExerciseDurationMin(ex);
      const matchDuration =
        durationFilter === 'Any' ||
        (durationFilter === 'Quick' && mins <= 6) ||
        (durationFilter === 'Standard' && mins > 6 && mins <= 10) ||
        (durationFilter === 'Extended' && mins > 10);
      const q = searchQuery.trim().toLowerCase();
      const matchSearch =
        !q ||
        ex.name.toLowerCase().includes(q) ||
        ex.muscleGroup.toLowerCase().includes(q) ||
        ex.equipment.toLowerCase().includes(q);
      return matchCategory && matchMuscle && matchDiff && matchDuration && matchSearch;
    });
  }, [exercisesWithCodexFirst, categoryFilter, muscleFilter, difficultyFilter, durationFilter, searchQuery]);

  const filteredTimetable = CLUB_TIMETABLE.filter(
    (c) => clubFilter === 'All' || c.clubBrand === clubFilter,
  );

  const leadMovement = (day: WorkoutPlanDay) =>
    day.exerciseIds.map(id => exercises.find(item => item.id === id)).find(Boolean) ?? exercisesWithCodexFirst[0];
  const featuredMovement = currentExercise ?? leadMovement(scheduledDay);
  const subNavBar = (
    <nav aria-label="Train sections" className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-slate-200 dark:border-slate-800">
      {([
        ['player', 'Routines'],
        ['classes', 'Studio Classes'],
        ['library', 'Library'],
        ['recovery', 'Recovery'],
      ] as const).map(([key, label]) => {
        const active = subTab === key && (key !== 'player' || routineTab === 'my');
        return (
          <motion.button key={key} type="button"
            whileTap={{ scale: 0.96 }}
            transition={D3_PRESS_TRANSITION}
            aria-current={active ? 'page' : undefined}
            onClick={() => {
              setSubTab(key);
              if (key === 'player') {
                setShowPlayer(false);
                setRoutineTab('my');
              }
            }}
            className="relative min-h-11 text-xs font-bold text-slate-600 transition-colors hover:text-blue-700 aria-[current=page]:text-blue-700 sm:text-sm dark:text-slate-300 dark:hover:text-blue-300 dark:aria-[current=page]:text-blue-300"
          >
            {label}
            {active && (
              <motion.span
                layoutId="train-subtab-indicator"
                transition={CARD_BOUNDS_SPRING}
                aria-hidden="true"
                className="absolute inset-x-0 bottom-0 h-0.5 rounded-full bg-blue-600 dark:bg-blue-400"
              />
            )}
          </motion.button>
        );
      })}
      <motion.button type="button"
        whileTap={{ scale: 0.96 }}
        transition={D3_PRESS_TRANSITION}
        aria-current={subTab === 'player' && routineTab === 'discover' ? 'page' : undefined}
        onClick={() => {
          setSubTab('player');
          setShowPlayer(false);
          setRoutineTab(subTab === 'player' && routineTab === 'discover' ? 'my' : 'discover');
        }}
        className="inline-flex min-h-11 items-center gap-1.5 text-xs font-bold text-violet-700 sm:ml-auto sm:text-sm dark:text-violet-300"
      >
        <Sparkles aria-hidden="true" className="size-4" />
        {subTab === 'player' && routineTab === 'discover' ? 'Back to My Routines' : 'Discover'}
      </motion.button>
      {(subTab !== 'player' || routineTab === 'discover') && <details className="relative">
        <summary className="min-h-11 cursor-pointer py-3 text-xs font-semibold sm:text-sm">Quick start</summary>
        <div className="flex flex-wrap gap-x-4">
          <button type="button" onClick={launchWarmUp} className="min-h-11 text-sm font-semibold text-blue-700 dark:text-blue-300">5-min warm-up</button>
          <button type="button" onClick={launchRecoveryStretch} className="min-h-11 text-sm font-semibold text-blue-700 dark:text-blue-300">Mobility</button>
        </div>
      </details>}
    </nav>
  );

  return (
    <div className={showPlayer && subTab === 'player' ? 'space-y-4 pb-52 sm:pb-48' : 'space-y-5'}>
      <div role="status" className="sr-only">{draftMatchesProfile && (setCount(progress.completedSets)+' complete. '+(draftMatchesProfile.pausedAtMs!==null?'Paused.':restSecondsLeft?'Resting.':'Training.'))}</div>
      {draftMatchesProfile && review && <WorkoutReview draft={draftMatchesProfile} mode={review} close={()=>setReview(null)} save={handleFinishSession} discard={()=>{setReview(null);onDiscardDraft();}}/>}
      <PoseFormCheckModal open={poseOpen} exercise={currentExercise} onClose={()=>setPoseOpen(false)} onOpenReferenceGuide={()=>setInspectExercise(currentExercise)}/>

      {/* Floating auto-dismissing notifications (status + undo) — never sit permanently in page flow */}
      <div
        aria-live="polite"
        className="pointer-events-none fixed top-[calc(4rem+env(safe-area-inset-top,0px))] left-1/2 z-40 flex w-[min(26rem,calc(100%-1.5rem))] -translate-x-1/2 flex-col gap-2"
      >
        <AnimatePresence>
          {statusNotice && (
            <motion.div
              key={`status-${statusNotice}`}
              role="status"
              data-testid="floating-status-toast"
              initial={{ opacity: 0, y: -16, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -12, scale: 0.96 }}
              transition={{ duration: 0.24, ease: D3_SETTLE_EASE }}
              className="pointer-events-auto flex items-center justify-between gap-2.5 rounded-2xl border border-blue-200/90 bg-white/95 px-4 py-2.5 text-xs font-semibold text-slate-900 shadow-[0_12px_32px_rgba(15,23,42,0.16)] backdrop-blur-xl dark:border-blue-800/70 dark:bg-[#0F172A]/95 dark:text-blue-100"
            >
              <span className="min-w-0 flex-1 leading-snug">{statusNotice}</span>
              <button
                type="button"
                onClick={() => setStatusNotice(null)}
                aria-label="Dismiss notice"
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </motion.div>
          )}
          {showPlayer && subTab === 'player' && undoToastVisible && draftMatchesProfile?.lastUndo && (
            <motion.div
              key={`undo-${undoStampKey}`}
              role="status"
              data-testid="floating-undo-toast"
              initial={{ opacity: 0, y: -16, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -12, scale: 0.96 }}
              transition={{ duration: 0.24, ease: D3_SETTLE_EASE }}
              className="pointer-events-auto flex items-center justify-between gap-2.5 rounded-2xl border border-blue-200/90 bg-[#0B1020]/95 px-3.5 py-2 text-xs text-white shadow-[0_12px_32px_rgba(15,23,42,0.24)] backdrop-blur-xl dark:border-blue-800/70"
            >
              <span className="min-w-0 flex-1 truncate font-medium text-slate-100">
                {draftMatchesProfile.lastUndo.label}
              </span>
              <div className="flex shrink-0 items-center gap-1">
                <motion.button
                  type="button"
                  whileTap={{ scale: 0.94 }}
                  transition={D3_PRESS_TRANSITION}
                  onClick={() => {
                    setUndoToastVisible(false);
                    onUpdateDraft((d) => undoLastWorkoutAction(d, Date.now()));
                  }}
                  className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl bg-blue-600 px-3 text-xs font-bold text-white hover:bg-blue-500"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>Undo</span>
                </motion.button>
                <button
                  type="button"
                  onClick={() => setUndoToastVisible(false)}
                  aria-label="Dismiss undo notification"
                  className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-white/10 hover:text-white"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Keep sub-navigation at the top when browsing secondary tabs (Classes, Library, Recovery) */}
      {subTab !== 'player' && subNavBar}

      {subTab === 'player' && (
        <AnimatePresence mode="wait" initial={false}>
          {!showPlayer || !draftMatchesProfile || !currentExercise ? (
            <motion.div
              key="routine-overview"
              variants={buildSceneRevealVariants(10)}
              initial="initial"
              animate="animate"
              exit="exit"
              className="space-y-6"
            >
              <div className="grid grid-cols-7 gap-1.5 sm:gap-3" role="group" aria-label="Weekly routine days">
                {weeklyPlan.map(day => {
                  const selected = day.dayIndex === scheduledDay.dayIndex;
                  const today = day.dayIndex === todayWeekdayIdx;
                  const date = new Date();
                  date.setDate(date.getDate() + day.dayIndex - todayWeekdayIdx);
                  return (
                    <motion.button key={day.dayIndex} type="button" aria-pressed={selected}
                      aria-current={today ? 'date' : undefined}
                      aria-label={date.toLocaleDateString(undefined, {weekday: 'long', day: 'numeric', month: 'long'}) + ', ' + day.title}
                      whileTap={{ scale: 0.96 }} transition={TACTILE_SPRING}
                      onClick={() => { triggerGymHaptic('tap'); onSelectDay?.(day.dayIndex); }}
                      className="relative flex min-h-16 flex-col items-center justify-center gap-1 rounded-2xl bg-white text-slate-700 hover:bg-blue-50 aria-[current=date]:text-blue-700 aria-pressed:!text-white dark:bg-[#111827] dark:text-slate-300 dark:hover:bg-slate-800 dark:aria-[current=date]:text-blue-300"
                    >
                      {selected && <motion.span layoutId="train-day-pill" transition={CARD_BOUNDS_SPRING} aria-hidden="true"
                        className="absolute inset-0 rounded-2xl bg-blue-600" />}
                      <span className="relative font-mono-num text-base font-bold">{date.getDate()}</span>
                      <span className="relative text-[11px] font-medium">{today ? 'Today' : day.shortDay}</span>
                    </motion.button>
                  );
                })}
              </div>

              {routineTab === 'my' ? (
                <>
                  {draftMatchesProfile && (
                    <section
                      className="rounded-3xl border border-blue-200 bg-blue-50/90 p-4 sm:p-5 dark:border-blue-900/60 dark:bg-blue-950/45"
                      aria-label="Workout in progress"
                    >
                      <div className="flex items-center justify-between gap-3 sm:gap-5">
                        <div className="min-w-0 flex-1">
                          <p className="text-xs font-bold text-blue-700 dark:text-blue-300">
                            {draftMatchesProfile.pausedAtMs === null ? 'Workout in progress' : 'Workout paused'}
                          </p>
                          <h1 className="mt-1 font-display text-lg font-extrabold leading-tight text-slate-950 [overflow-wrap:anywhere] sm:text-xl dark:text-white">
                            {draftMatchesProfile.title}
                          </h1>
                          <p className="mt-1 font-mono-num text-xs text-slate-600 dark:text-slate-300">
                            {formatTimer(elapsedSec)} · {progress.completedSets}/{setCount(progress.totalSets)}
                            {currentExercise ? ` · ${currentExercise.name}` : ''}
                          </p>
                        </div>
                        {featuredMovement && (
                          <div className="w-16 shrink-0 sm:w-20">
                            <ExerciseMotionVisual
                              exercise={featuredMovement}
                              isPlaying={draftMatchesProfile.pausedAtMs === null}
                              availableClips={availableClips}
                              variant="thumb"
                            />
                          </div>
                        )}
                      </div>
                      <progress
                        aria-label="Workout sets completed"
                        className="mt-3 block h-1.5 w-full overflow-hidden rounded-full accent-blue-600"
                        value={progress.completedSets}
                        max={progress.totalSets || 1}
                      />
                      <div className="mt-3 flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            triggerGymHaptic('tap');
                            if (draftMatchesProfile.pausedAtMs !== null) {
                              onUpdateDraft((d) => toggleDraftPause(d, Date.now()));
                            }
                            setShowPlayer(true);
                          }}
                          className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-2xl bg-blue-600 px-4 text-sm font-bold text-white hover:bg-blue-700 sm:max-w-64"
                        >
                          <Play aria-hidden="true" className="size-4 fill-current" />
                          Resume workout
                        </button>
                      </div>
                    </section>
                  )}

                  {/* Mobile-first 3×2 One-Hand Routine Thumbnail Grid (+ ADD ROUTINE & NEW WORKOUT) */}
                  {(() => {
                    const trainingDays = weeklyPlan.filter((d) => !d.isRecovery);
                    const featuredDays =
                      trainingDays.length >= 4
                        ? trainingDays.slice(0, 4)
                        : weeklyPlan.slice(0, 4);
                    const featuredSet = new Set(featuredDays.map((d) => d.dayIndex));
                    const remainingDays = weeklyPlan.filter((d) => !featuredSet.has(d.dayIndex));
                    return (
                      <>
                        <motion.div
                          data-testid="talktofit-routine-grid"
                          variants={STAGGER_CONTAINER_VARIANTS}
                          initial="hidden"
                          animate="visible"
                          className="grid grid-cols-3 gap-2.5 sm:gap-3.5"
                        >
                          {featuredDays.map((day) => {
                            const leadExercise = leadMovement(day);
                            const isToday = day.dayIndex === todayWeekdayIdx;
                            const isSelected = day.dayIndex === selectedDayIdx;
                            return (
                              <motion.div
                                key={day.dayIndex}
                                variants={STAGGER_ITEM_VARIANTS}
                                whileHover={{ y: -4 }}
                                whileTap={{ scale: 0.968 }}
                                transition={TACTILE_SPRING}
                                className={`group relative flex min-h-[205px] flex-col justify-between overflow-hidden rounded-[22px] border p-3 transition-colors sm:min-h-[268px] sm:rounded-[26px] sm:p-4 ${
                                  isSelected
                                    ? 'border-blue-600 bg-gradient-to-b from-blue-50/90 via-white to-white text-slate-950 shadow-[0_12px_28px_rgba(37,99,235,0.14)] dark:border-blue-500 dark:from-blue-950/45 dark:via-[#111827] dark:to-[#111827] dark:text-white'
                                    : 'border-slate-200 bg-white text-slate-950 hover:border-blue-300 hover:shadow-[0_10px_24px_rgba(15,23,42,0.06)] dark:border-slate-800 dark:bg-[#111827] dark:text-white dark:hover:border-blue-700'
                                }`}
                              >
                                <div className="flex items-start justify-between gap-1">
                                  <div className="min-w-0">
                                    <p className="font-mono-num text-[9px] font-extrabold tracking-wider text-slate-500 uppercase sm:text-[11px] dark:text-slate-400">
                                      {day.exerciseIds.length} EXERCISES
                                    </p>
                                    <p className="mt-0.5 font-mono-num text-[9px] font-extrabold tracking-wider text-blue-600 uppercase sm:text-[11px] dark:text-blue-400">
                                      {isToday ? 'TODAY' : day.shortDay}
                                    </p>
                                  </div>
                                  {onEditPlanDay && (
                                    <motion.button
                                      type="button"
                                      whileHover={{ scale: 1.08 }}
                                      whileTap={{ scale: 0.9 }}
                                      transition={TACTILE_SPRING}
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        onEditPlanDay(day.dayIndex);
                                      }}
                                      aria-label={`Edit ${day.dayName} routine`}
                                      className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-500 hover:bg-blue-50 hover:text-blue-600 sm:h-8 sm:w-8 sm:rounded-xl dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-blue-950/60 dark:hover:text-blue-400"
                                    >
                                      <Pencil className="h-3 w-3 sm:h-3.5 sm:w-3.5" />
                                    </motion.button>
                                  )}
                                </div>

                                {leadExercise && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      triggerGymHaptic('tap');
                                      onSelectDay?.(day.dayIndex);
                                      startPlanDay(day);
                                    }}
                                    aria-label={`Start ${day.title}`}
                                    className="my-1.5 mx-auto w-20 sm:my-2 sm:w-28 focus:outline-none transition-transform duration-300 group-hover:scale-[1.04]"
                                  >
                                    <ExerciseMotionVisual
                                      exercise={leadExercise}
                                      isPlaying={isSelected || isToday}
                                      availableClips={availableClips}
                                      variant="thumb"
                                    />
                                  </button>
                                )}

                                <button
                                  type="button"
                                  onClick={() => {
                                    triggerGymHaptic('tap');
                                    onSelectDay?.(day.dayIndex);
                                    startPlanDay(day);
                                  }}
                                  className="text-left focus:outline-none"
                                >
                                  <h2 className="font-display text-[14px] font-black uppercase leading-[1.08] tracking-tight text-slate-950 sm:text-xl dark:text-white">
                                    {day.title}
                                  </h2>
                                </button>
                              </motion.div>
                            );
                          })}

                          {/* Tile 5: + ADD ROUTINE */}
                          <motion.button
                            type="button"
                            variants={STAGGER_ITEM_VARIANTS}
                            whileHover={{ y: -4 }}
                            whileTap={{ scale: 0.965 }}
                            transition={TACTILE_SPRING}
                            onClick={() => {
                              triggerGymHaptic('tap');
                              if (onEditPlanDay) {
                                onEditPlanDay(selectedDayIdx);
                              } else {
                                setSubTab('library');
                              }
                            }}
                            className="group flex min-h-[205px] flex-col justify-between rounded-[22px] border border-blue-200 bg-blue-50/70 p-3 text-left transition-colors hover:border-blue-500 hover:bg-blue-50 hover:shadow-[0_10px_24px_rgba(37,99,235,0.12)] sm:min-h-[268px] sm:rounded-[26px] sm:p-4 dark:border-blue-900/60 dark:bg-blue-950/30 dark:hover:border-blue-500"
                          >
                            <span className="flex h-8 w-8 items-center justify-center text-blue-600 transition-transform duration-300 group-hover:rotate-90 sm:h-10 sm:w-10 dark:text-blue-400">
                              <Plus className="h-7 w-7 stroke-[2.2] sm:h-9 sm:w-9" />
                            </span>
                            <p className="font-display text-[15px] font-black uppercase leading-[1.05] tracking-tight text-blue-700 sm:text-2xl dark:text-blue-300">
                              ADD
                              <br />
                              ROUTINE
                            </p>
                          </motion.button>

                          {/* Tile 6: NEW WORKOUT (Solid Royal Blue Primary Action Tile) */}
                          <motion.button
                            type="button"
                            variants={STAGGER_ITEM_VARIANTS}
                            whileHover={{ y: -4 }}
                            whileTap={{ scale: 0.965 }}
                            transition={TACTILE_SPRING}
                            onClick={() => {
                              triggerGymHaptic('tap');
                              const starter = exercisesWithCodexFirst.slice(0, 4);
                              onStartSession('Quick Custom Workout', starter, null);
                              setShowPlayer(true);
                              setFinishWarning(null);
                              setStatusNotice(null);
                            }}
                            className="group relative overflow-hidden flex min-h-[205px] flex-col justify-between rounded-[22px] border border-blue-600 bg-blue-600 p-3 text-left text-white shadow-[0_12px_28px_rgba(37,99,235,0.28)] transition-colors hover:bg-blue-700 sm:min-h-[268px] sm:rounded-[26px] sm:p-4"
                          >
                            <span
                              aria-hidden="true"
                              className="pointer-events-none absolute inset-y-0 -left-1/3 w-1/2 bg-gradient-to-r from-transparent via-white/20 to-transparent opacity-0 group-hover:opacity-100 animate-gymie-sheen"
                            />
                            <span className="relative z-10 flex h-8 w-8 items-center justify-center text-white transition-transform duration-300 group-hover:scale-110 group-hover:-rotate-12 sm:h-10 sm:w-10">
                              <Dumbbell className="h-6 w-6 sm:h-7 sm:w-7" />
                            </span>
                            <p className="relative z-10 font-display text-[15px] font-black uppercase leading-[1.05] tracking-tight text-white sm:text-2xl">
                              NEW
                              <br />
                              WORKOUT
                            </p>
                          </motion.button>
                        </motion.div>

                        {/* Secondary Workout Navigation (Classes, Library, Recovery, Discover, Warm-Up, Mobility) neatly below the 3×2 grid */}
                        {subNavBar}

                        {onOpenChatGptAddon && (
                          <motion.button
                            type="button"
                            whileHover={{ y: -2 }}
                            whileTap={{ scale: 0.985 }}
                            transition={TACTILE_SPRING}
                            onClick={() => {
                              triggerGymHaptic('tap');
                              onOpenChatGptAddon();
                            }}
                            className="group flex w-full items-center justify-between gap-4 rounded-3xl border border-slate-200 bg-white p-4 text-left shadow-xs transition-colors hover:border-blue-400 hover:shadow-[0_10px_24px_rgba(37,99,235,0.09)] dark:border-slate-800 dark:bg-[#111827]"
                          >
                            <div className="flex items-center gap-3.5 min-w-0">
                              <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-sky-400 via-blue-500 to-teal-400 text-white shadow-sm transition-transform duration-300 group-hover:scale-105 group-hover:rotate-6">
                                <Sparkles className="h-6 w-6" />
                              </span>
                              <div className="min-w-0">
                                <p className="text-[11px] font-extrabold tracking-wider text-blue-600 uppercase dark:text-blue-400">
                                  @Gymie × ChatGPT Add-On
                                </p>
                                <p className="mt-0.5 font-display text-base font-extrabold text-slate-900 dark:text-white">
                                  Auto-build my weekly routines &amp; rest days
                                </p>
                                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                                  Uses your history, weights &amp; goal — or paste a ChatGPT plan straight in.
                                </p>
                              </div>
                            </div>
                            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-blue-50 text-blue-600 group-hover:bg-blue-600 group-hover:text-white transition-all duration-300 group-hover:translate-x-0.5 dark:bg-blue-950/50 dark:text-blue-400">
                              <ArrowRight className="h-5 w-5" />
                            </span>
                          </motion.button>
                        )}

                        {remainingDays.length > 0 && (
                          <div className="rounded-3xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#111827]">
                            <div className="flex items-center justify-between gap-2">
                              <p className="text-xs font-extrabold tracking-wider text-slate-500 uppercase dark:text-slate-400">
                                Rest &amp; Extra Days This Week
                              </p>
                              <span className="text-[11px] text-slate-400 dark:text-slate-500">
                                Tap to start or edit
                              </span>
                            </div>
                            <div className="mt-2.5 grid grid-cols-1 gap-2 sm:grid-cols-3">
                              {remainingDays.map((day) => {
                                const dayPreview = leadMovement(day);
                                return (
                                  <button
                                    key={day.dayIndex}
                                    type="button"
                                    onClick={() => {
                                      onSelectDay?.(day.dayIndex);
                                      startPlanDay(day);
                                    }}
                                    className="flex items-center justify-between gap-2.5 rounded-2xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-left transition-colors hover:border-blue-400 dark:border-slate-800 dark:bg-slate-900/60"
                                  >
                                    {dayPreview && (
                                      <div className="w-11 shrink-0">
                                        <ExerciseMotionVisual
                                          exercise={dayPreview}
                                          isPlaying={false}
                                          availableClips={availableClips}
                                          variant="thumb"
                                        />
                                      </div>
                                    )}
                                    <div className="min-w-0 flex-1">
                                      <p className="font-mono-num text-[10px] font-extrabold text-blue-600 uppercase dark:text-blue-400">
                                        {day.shortDay} · {day.isRecovery ? 'RECOVERY' : `${day.exerciseIds.length} EX`}
                                      </p>
                                      <p className="truncate text-xs font-bold text-slate-900 dark:text-white">
                                        {day.title}
                                      </p>
                                    </div>
                                    <Play className="h-3.5 w-3.5 shrink-0 text-blue-600 dark:text-blue-400" />
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        )}
                      </>
                    );
                  })()}
                </>
              ) : (
                <>
                  {subNavBar}
                  {/* Discover Curated Templates with 4-Column Codex Video Strip */}
                  <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                    {CURATED_PROGRAM_TEMPLATES.map((tpl, idx) => {
                      const tplExercises = tpl.exerciseIds
                        .map((id) => exercises.find((e) => e.id === id))
                        .filter((e): e is ExerciseItem => Boolean(e))
                        .slice(0, 4);
                      return (
                        <div
                          key={tpl.id}
                          className="flex flex-col justify-between rounded-3xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#111827]"
                        >
                          <div>
                            <p className="text-xs font-medium text-blue-600 dark:text-blue-400">
                              {tpl.goalLabel} · {tpl.levelLabel} ·{' '}
                              <span className="font-mono-num">{tpl.durationMin} min</span> ·{' '}
                              <span className="font-mono-num">{tplExercises.length} exercises</span>
                            </p>
                            <h2 className="mt-1 font-display text-lg font-bold text-slate-900 dark:text-white">
                              {tpl.title}
                            </h2>
                            <p className="mt-1 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                              {tpl.subtitle}
                            </p>

                            <div className="mt-4 grid grid-cols-4 gap-2">
                              {tplExercises.map((ex) => (
                                <div key={ex.id} className="min-w-0">
                                  <ExerciseMotionVisual
                                    exercise={ex}
                                    isPlaying={idx === 0}
                                    availableClips={availableClips}
                                    variant="thumb"
                                  />
                                  <p className="mt-1 truncate text-[10px] font-medium text-slate-600 dark:text-slate-300">
                                    {ex.name}
                                  </p>
                                </div>
                              ))}
                            </div>
                          </div>

                          <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3.5 dark:border-slate-800">
                            <button
                              type="button"
                              onClick={() => launchTemplate(tpl)}
                              className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-blue-600 px-4 text-xs font-semibold text-white hover:bg-blue-700"
                            >
                              <Play className="h-3.5 w-3.5" />
                              <span>Start Now</span>
                            </button>
                            {onApplyTemplateToDay && (
                              <button
                                type="button"
                                onClick={() => {
                                  onApplyTemplateToDay(selectedDayIdx, tpl);
                                  setRoutineTab('my');
                                  setStatusNotice(
                                    `Copied "${tpl.title}" into ${scheduledDay.dayName}.`,
                                  );
                                }}
                                className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 text-xs font-semibold text-slate-700 hover:border-blue-400 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                              >
                                <Copy className="h-3.5 w-3.5" />
                                <span>Copy to {scheduledDay.shortDay}</span>
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </>
              )}
            </motion.div>
          ) : (
            <motion.div
              key="active-player"
              ref={playerRef}
              variants={buildSceneRevealVariants(10)}
              initial="initial"
              animate="animate"
              exit="exit"
              className="scroll-mt-20 space-y-4"
            >
              {finishWarning && (
                <div
                  role="alert"
                  className="rounded-2xl border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-200"
                >
                  <p>{finishWarning}</p>
                  <button
                    type="button"
                    onClick={() => setReview('finish')}
                    className="mt-2 min-h-[44px] rounded-xl bg-amber-600 px-3.5 text-xs font-semibold text-white hover:bg-amber-700"
                  >
                    Save time-only session ({Math.max(1, Math.round(elapsedSec / 60))} min)
                  </button>
                </div>
              )}

              <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 lg:items-start">
                {/* Keep the active movement first without changing exercise indices. */}
                <div className="space-y-3 lg:col-span-8">
                  {draftMatchesProfile.exercises
                    .map((item, exIdx) => ({ item, exIdx }))
                    .sort((a, b) => Number(b.item === currentExercise) - Number(a.item === currentExercise))
                    .map(({ item, exIdx }) => {
                    const isExpanded = item === currentExercise;
                    const rows = (draftMatchesProfile.setsByExId[item.id] ?? buildInitialSetsForExercise(item, lastPerformanceMap[performanceKey(item)] ?? null)).map(r=>measureSet(item,r));
                    const doneCount = rows.filter((r) => r.done).length;
                    const allDone = rows.length > 0 && doneCount === rows.length;
                    const exPerf = lastPerformanceMap[performanceKey(item)] ?? null;
                    const rememberedRest = resolveExerciseRestSeconds({...item,id:performanceKey(item)}, restPrefsByExId);
                    const activeRowIdx = findActiveSetIndex(rows);
                    const activeRow = rows[activeRowIdx] ?? null;

                    if (!isExpanded) {
                      return (
                        <div
                          key={`${item.id}-${exIdx}`}
                          className="flex items-center gap-2 rounded-2xl bg-white px-4 py-3 hover:bg-blue-50 dark:bg-[#111827] dark:hover:bg-slate-800"
                        >
                          <button
                            type="button"
                            onClick={() =>
                              onUpdateDraft((d) => ({
                                ...d,
                                currentExIndex: exIdx,
                                updatedAtMs: Date.now(),
                              }))
                            }
                            className="flex flex-1 min-w-0 items-center gap-3 text-left"
                          >
                            <div className="w-12 shrink-0">
                              <ExerciseMotionVisual
                                exercise={item}
                                isPlaying={false}
                                availableClips={availableClips}
                                variant="thumb"
                              />
                            </div>
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-2">
                                <span
                                  className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border ${
                                    allDone
                                      ? 'border-emerald-500 bg-emerald-500 text-white'
                                      : doneCount > 0
                                        ? 'border-blue-500 text-blue-600 dark:text-blue-400'
                                        : 'border-slate-300 dark:border-slate-700'
                                  }`}
                                >
                                  {allDone && <Check className="h-3 w-3" />}
                                </span>
                                <p className="truncate text-sm font-bold text-slate-900 dark:text-white">
                                  {item.name}
                                </p>
                              </div>
                              <p className="mt-0.5 font-mono-num text-xs text-slate-500 dark:text-slate-400">
                                {rows.length} × {rows[0] ? formatPerformance(rows[0]) : item.defaultReps}
                                 · {doneCount}/{rows.length} done
                              </p>
                            </div>
                            <ChevronDown className="h-4 w-4 shrink-0 text-slate-400" />
                          </button>

                          {draftMatchesProfile.exercises.length > 1 && (
                            <button
                              type="button"
                              aria-label={`Remove ${item.name} from workout`}
                              onClick={() =>
                                onUpdateDraft((d) => removeExerciseFromDraft(d, exIdx, Date.now()))
                              }
                              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/30 dark:hover:text-rose-400"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          )}
                        </div>
                      );
                    }

                    // Keep the set and logging action together, with the full guide immediately below.
                    return (
                      <article
                        key={`${item.id}-${exIdx}`}
                        data-testid="active-exercise-card"
                        className="rounded-3xl bg-white p-4 sm:p-6 dark:bg-[#111827]"
                      >
                        {/* Exercise details get a full row on a phone. */}
                        <div className="flex items-start justify-between gap-3">
                          <div className="w-full min-w-0 flex-1">
                            <p className="text-xs font-medium text-blue-600 dark:text-blue-400">
                              Movement {exIdx + 1} of {draftMatchesProfile.exercises.length} · {item.muscleGroup} ·{' '}
                              {item.equipment}
                            </p>
                            <h1 className="mt-0.5 max-w-full [overflow-wrap:anywhere] font-display text-xl font-bold text-slate-900 sm:text-2xl dark:text-white">
                              {item.name}
                            </h1>
                          </div>

                          <button type="button" onClick={() => handleCycleExerciseRest(item)}
                            aria-label={`Rest timer for ${item.name}: ${formatTimer(rememberedRest)}. Tap to adjust and remember.`}
                            className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-xl bg-violet-50 px-2.5 font-mono-num text-xs font-bold text-violet-800 hover:bg-violet-100 dark:bg-violet-950/45 dark:text-violet-200">
                            <Timer className="size-4" />{formatTimer(rememberedRest)}
                          </button>
                        </div>
                        <div role="progressbar" aria-label="Sets completed for this movement" aria-valuemin={0}
                          aria-valuemax={rows.length} aria-valuenow={doneCount} className="mt-4 flex gap-1.5">
                          {rows.map((row, i) => (
                            <span
                              aria-hidden="true"
                              key={i}
                              className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800"
                            >
                              <motion.span
                                initial={false}
                                animate={{ scaleX: row.done ? 1 : 0 }}
                                transition={{ duration: 0.28, ease: D3_SETTLE_EASE }}
                                className="block h-full w-full origin-left rounded-full bg-blue-600"
                              />
                            </span>
                          ))}
                        </div>

                        {allDone && <p role="status" className="mt-3 flex items-center gap-2 text-sm font-semibold text-emerald-700 dark:text-emerald-300">
                          <CheckCircle2 className="size-5" />{setCount(doneCount)} complete
                        </p>}

                        {/* Live Looping Exercise Demonstration Video + Always-Open Machine Setup RIGHT AT THE TOP */}
                        {(() => {
                          const formGuide = getExerciseFormGuide(item);
                          const videoShouldPlay =
                            draftMatchesProfile.pausedAtMs === null &&
                            !review &&
                            !poseOpen &&
                            !inspectExercise &&
                            !pickerMode;
                          return (
                            <div
                              data-testid="exercise-demo-section"
                              className="mt-4 space-y-3 rounded-2xl border border-slate-100 bg-slate-50/75 p-3 sm:p-4 dark:border-slate-800 dark:bg-slate-900/55"
                            >
                              <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-12 sm:items-center">
                                <div className="sm:col-span-5">
                                  <ExerciseMotionVisual
                                    exercise={item}
                                    isPlaying={videoShouldPlay}
                                    availableClips={availableClips}
                                    variant="card"
                                    onInspect={() => setInspectExercise(item)}
                                  />
                                </div>
                                <div className="sm:col-span-7 flex flex-col justify-between gap-2.5">
                                  <div>
                                    <p className="text-xs font-semibold text-slate-900 dark:text-white">
                                      Exercise Demonstration · Target {item.defaultSets} × {item.defaultReps}
                                    </p>
                                    <p className="mt-1 text-xs leading-relaxed text-slate-600 sm:text-sm dark:text-slate-300">
                                      {formGuide.overview}
                                    </p>
                                    <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                                      Target: {formGuide.primaryMuscles} · Secondary: {formGuide.secondaryMuscles}
                                    </p>
                                  </div>
                                  <div className="space-y-2">
                                    <div className="grid grid-cols-2 gap-2">
                                      <motion.button
                                        type="button"
                                        whileTap={{ scale: 0.97 }}
                                        transition={D3_PRESS_TRANSITION}
                                        onClick={() => setInspectExercise(item)}
                                        className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl bg-slate-900 px-3 text-xs font-semibold text-white hover:bg-blue-600 dark:bg-slate-800 dark:hover:bg-blue-600"
                                      >
                                        <Eye className="h-3.5 w-3.5 shrink-0" />
                                        <span className="truncate">Full Setup &amp; Form</span>
                                      </motion.button>
                                      <motion.button
                                        type="button"
                                        whileTap={{ scale: 0.97 }}
                                        transition={D3_PRESS_TRANSITION}
                                        onClick={() => setPoseOpen(true)}
                                        className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-blue-700 hover:border-blue-400 dark:border-slate-700 dark:bg-slate-950 dark:text-blue-300"
                                      >
                                        <span className="truncate">Camera guidance</span>
                                      </motion.button>
                                    </div>
                                    <ReadAloudBar
                                      text={item.cue}
                                      label="Read instructions"
                                      compact
                                      defaultRate={loadAppPreferences().speechRate}
                                    />
                                  </div>
                                </div>
                              </div>

                              {/* Machine / Equipment Setup — Always Open & Immediately Readable */}
                              <div className="rounded-xl border border-blue-200/80 bg-white p-3.5 text-xs space-y-2 dark:border-blue-900/60 dark:bg-slate-950/75">
                                <p className="font-semibold text-slate-900 dark:text-white">
                                  Before you start · {item.equipment} Setup
                                </p>
                                <ul className="space-y-1 text-slate-600 dark:text-slate-300">
                                  {formGuide.machineSetup.map((line, i) => (
                                    <li key={i} className="flex items-start gap-2">
                                      <span className="font-mono-num font-bold text-blue-600 dark:text-blue-400">
                                        {i + 1}.
                                      </span>
                                      <span>{line}</span>
                                    </li>
                                  ))}
                                </ul>
                                <div className="grid grid-cols-1 gap-1.5 border-t border-slate-100 pt-2 text-[11px] text-slate-600 sm:grid-cols-2 dark:border-slate-800 dark:text-slate-300">
                                  <p>
                                    <strong className="text-slate-900 dark:text-white">Breathing:</strong>{' '}
                                    {formGuide.breathingCue}
                                  </p>
                                  <p>
                                    <strong className="text-slate-900 dark:text-white">Beginner tip:</strong>{' '}
                                    {formGuide.noviceTip}
                                  </p>
                                </div>
                              </div>
                            </div>
                          );
                        })()}

                        <SetEditor exercise={item} rows={rows} previous={exPerf} paused={draftMatchesProfile.pausedAtMs !== null}
                          elapsedSec={elapsedSec} update={(i, patch) => updateExerciseSetFields(item, i, patch)}
                          complete={(i, done) => handleCompleteSetForExercise(item, i, done)}
                          restSeconds={rememberedRest} cycleRest={() => handleCycleExerciseRest(item)}
                          editValue={exerciseUnit(item) === 'reps' && activeRow ? mode => {
                            triggerGymHaptic('tap');
                            setKeypadTarget({
                              exercise: item, rowIndex: activeRowIdx, mode, value: activeRow[mode],
                              previousHint: exPerf ? (mode === 'reps' ? exPerf.reps + ' reps' : exPerf.weightKg + ' kg') : undefined,
                            });
                          } : undefined}
                        />
                        {exerciseUnit(item)==='reps' && <div className="mt-4 border-t border-slate-100 pt-3.5 dark:border-slate-800">
                        <p className="text-xs font-bold tracking-wide text-slate-500 uppercase dark:text-slate-400">All sets &amp; previous results</p>
                        <div
                          data-testid="last-performance-section"
                          className="mt-3.5 flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-slate-50 px-3.5 py-2.5 text-xs dark:bg-slate-900"
                        >
                          <div className="flex items-center gap-2 text-slate-700 dark:text-slate-300">
                            <History className="h-4 w-4 text-violet-600 dark:text-violet-400 shrink-0" />
                            {exPerf ? (
                              <span>
                                Last time:{' '}
                                <strong className="font-mono-num text-slate-900 dark:text-white">
                                  {exPerf.weightKg} kg × {exPerf.reps}
                                </strong>{' '}
                                · {exPerf.effort} ({formatShortTimestamp(exPerf.loggedAtIso)})
                              </span>
                            ) : (
                              <span>
                                First logged session for this movement — enter your working kg, reps &amp; effort.
                              </span>
                            )}
                          </div>
                          {exPerf && activeRow && !allDone && (
                            <button
                              type="button"
                              onClick={() =>
                                updateExerciseSetFields(item, activeRowIdx, {
                                  weightKg: exPerf.weightKg,
                                  reps: exPerf.reps,
                                  effort: exPerf.effort,
                                })
                              }
                              className="min-h-[44px] rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-blue-600 hover:border-blue-500 dark:border-slate-700 dark:bg-slate-950 dark:text-blue-400"
                            >
                              Use {exPerf.weightKg} kg × {exPerf.reps}
                            </button>
                          )}
                        </div>

                        {/* Set history and keypad editing */}
                        <div className="mt-4">
                          <div className="grid grid-cols-[28px_minmax(0,1fr)_50px_60px_44px] items-center gap-1 px-1 pb-2 text-[11px] font-semibold uppercase tracking-wide text-slate-400 sm:grid-cols-[44px_minmax(0,1fr)_84px_96px_48px] sm:gap-2">
                            <span className="text-center">Set</span>
                            <span>Last</span>
                            <span className="text-center">Reps</span>
                            <span className="text-center">kg</span>
                            <span className="text-center">Done</span>
                          </div>

                          <div className="space-y-1.5">
                            {rows.map((row, rowIdx) => {
                              const isCurrent = !allDone && rowIdx === activeRowIdx;
                              return (
                                <React.Fragment key={rowIdx}>
                                  <div
                                    className={`rounded-2xl border px-1 py-1.5 transition-all sm:px-2 ${
                                      row.done
                                        ? 'border-emerald-200 bg-emerald-50/70 opacity-65 dark:border-emerald-900/60 dark:bg-emerald-950/25'
                                        : isCurrent
                                          ? 'border-blue-500 bg-blue-50/40 ring-1 ring-blue-500/20 dark:border-blue-500/80 dark:bg-blue-950/25'
                                          : 'border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900/40'
                                    }`}
                                  >
                                    <div className="grid grid-cols-[28px_minmax(0,1fr)_50px_60px_44px] items-center gap-1 sm:grid-cols-[44px_minmax(0,1fr)_84px_96px_48px] sm:gap-2">
                                      <span
                                        className={`text-center font-mono-num text-sm font-bold ${
                                          row.done
                                            ? 'text-emerald-700 dark:text-emerald-400'
                                            : isCurrent
                                              ? 'text-blue-700 dark:text-blue-400'
                                              : 'text-slate-500 dark:text-slate-400'
                                        }`}
                                      >
                                        {rowIdx + 1}
                                      </span>

                                      <span className="truncate font-mono-num text-xs text-slate-500 dark:text-slate-400">
                                        {exPerf ? `${exPerf.reps} × ${exPerf.weightKg}` : '—'}
                                      </span>

                                      <button
                                        type="button"
                                        aria-label={`Set ${rowIdx + 1} reps: ${row.reps}. Tap to edit on keypad`}
                                        onClick={() => {
                                          triggerGymHaptic('tap');
                                          setKeypadTarget({
                                            exercise: item,
                                            rowIndex: rowIdx,
                                            mode: 'reps',
                                            value: row.reps,
                                            previousHint: exPerf ? `${exPerf.reps} reps` : undefined,
                                          });
                                        }}
                                        className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-white px-1 text-center font-mono-num text-sm font-bold text-slate-900 hover:border-blue-500 active:scale-[0.98] transition-all dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                                      >
                                        {row.reps}
                                      </button>

                                      <button
                                        type="button"
                                        aria-label={`Set ${rowIdx + 1} weight in kg: ${row.weightKg} kg. Tap to edit on plate keypad`}
                                        onClick={() => {
                                          triggerGymHaptic('tap');
                                          setKeypadTarget({
                                            exercise: item,
                                            rowIndex: rowIdx,
                                            mode: 'weightKg',
                                            value: row.weightKg,
                                            previousHint: exPerf ? `${exPerf.weightKg} kg` : undefined,
                                          });
                                        }}
                                        className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-white px-1 text-center font-mono-num text-sm font-bold text-slate-900 hover:border-blue-500 active:scale-[0.98] transition-all dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                                      >
                                        {row.weightKg}
                                      </button>

                                      <button
                                        type="button"
                                        onClick={() => handleCompleteSetForExercise(item, rowIdx, !row.done)}
                                        aria-label={
                                          row.done
                                            ? `Reopen set ${rowIdx + 1} of ${item.name}`
                                            : `Complete set ${rowIdx + 1} of ${item.name}`
                                        }
                                        aria-pressed={row.done}
                                        className={`mx-auto flex h-11 w-11 items-center justify-center rounded-full border-2 transition-colors ${
                                          row.done
                                            ? 'border-emerald-500 bg-emerald-500 text-white hover:bg-emerald-600'
                                            : isCurrent
                                              ? 'border-blue-600 bg-white text-blue-600 hover:bg-blue-600 hover:text-white dark:border-blue-400 dark:bg-slate-950 dark:text-blue-400'
                                              : 'border-slate-300 bg-white text-slate-400 hover:border-blue-500 hover:text-blue-600 dark:border-slate-700 dark:bg-slate-950'
                                        }`}
                                      >
                                        <Check className="h-4 w-4" />
                                      </button>
                                    </div>

                                    {/* Second micro-line for RIR & Notes (prevents 6-column squishing on 375–430px phones) */}
                                    {(isCurrent || exerciseNotesByExId[item.id]) && (
                                      <div className="mt-1 flex items-center justify-between gap-2 border-t border-slate-200/70 px-2 pt-1 text-[11px] dark:border-slate-800/80">
                                        <button
                                          type="button"
                                          onClick={() => {
                                            triggerGymHaptic('tap');
                                            setKeypadTarget({
                                              exercise: item,
                                              rowIndex: rowIdx,
                                              mode: 'weightKg',
                                              value: row.weightKg,
                                              previousHint: exPerf ? `${exPerf.weightKg} kg` : undefined,
                                            });
                                          }}
                                          className="font-mono-num font-semibold text-violet-700 hover:underline dark:text-violet-300"
                                        >
                                          {getRirLabelForEffort(row.effort)} · {row.effort}
                                        </button>
                                        {exerciseNotesByExId[item.id] ? (
                                          <span className="truncate text-slate-500 dark:text-slate-400">
                                            Note: {exerciseNotesByExId[item.id]}
                                          </span>
                                        ) : (
                                          <button
                                            type="button"
                                            onClick={() => setNoteEditorOpen(true)}
                                            className="text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                                          >
                                            + Note
                                          </button>
                                        )}
                                      </div>
                                    )}
                                  </div>

                                </React.Fragment>
                              );
                            })}
                          </div>
                        </div>

                        </div>}
                        <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3.5 dark:border-slate-800">
                          <button
                            type="button"
                            onClick={() => addSetRowForExercise(item)}
                            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-slate-100 px-3.5 text-xs font-semibold text-slate-800 hover:bg-blue-50 hover:text-blue-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-blue-950/40 dark:hover:text-blue-300"
                          >
                            <Plus className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
                            <span>Add set</span>
                          </button>
                          <button
                            type="button"
                            disabled={rows.length <= 1}
                            onClick={() => removeLastSetRowForExercise(item)}
                            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-slate-200 px-3 text-xs font-semibold text-slate-600 hover:border-rose-300 hover:text-rose-600 disabled:opacity-40 dark:border-slate-700 dark:text-slate-300 dark:hover:text-rose-400"
                          >
                            <Minus className="h-3.5 w-3.5" />
                            <span>Remove last</span>
                          </button>
                        </div>
                      </article>
                    );
                  })}

                  {/* Stack Footer: + Add Exercise + Discard */}
                  <div className="flex flex-wrap items-center justify-between gap-2.5 pt-1">
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setPickerCategory('Codex Videos');
                          setPickerSearch('');
                          setPickerMode('add');
                        }}
                        className="inline-flex min-h-[46px] items-center gap-1.5 rounded-xl border border-dashed border-slate-300 bg-white px-4 text-xs font-semibold text-blue-600 hover:border-blue-500 hover:bg-blue-50/40 dark:border-slate-700 dark:bg-[#111827] dark:text-blue-400"
                      >
                        <Plus className="h-4 w-4" />
                        <span>Add Exercise</span>
                      </button>
                      <button
                        type="button"
                        onClick={()=>setReview('discard')}
                        className="min-h-[46px] rounded-xl px-3 text-xs font-medium text-slate-500 hover:text-rose-600 dark:text-slate-400 dark:hover:text-rose-400"
                      >
                        Discard
                      </button>
                    </div>
                  </div>
                </div>

                {/* Session tools */}
                <aside className="space-y-4 lg:col-span-4 lg:sticky lg:top-20">
                  <MusicBar />
                </aside>
              </div>

              {/* ALWAYS-REACHABLE GYM FLOOR DOCK + 1-LINE COACH/PHYSIO BANNER + HOLD-TO-TALK MIC (iPhone, iPad & Desktop) */}
              {currentExercise && (() => {
                const curRows =
                  draftMatchesProfile.setsByExId[currentExercise.id] ??
                  buildInitialSetsForExercise(
                    currentExercise,
                    lastPerformanceMap[performanceKey(currentExercise)] ?? null,
                  );
                const curDoneCount = curRows.filter((r) => r.done).length;
                const curAllDone = curRows.length > 0 && curDoneCount === curRows.length;
                const curActiveIdx = findActiveSetIndex(curRows);
                const curActiveRow = curRows[curActiveIdx] ?? null;
                const hasNextEx =
                  draftMatchesProfile.currentExIndex < draftMatchesProfile.exercises.length - 1;

                return (
                  <div
                    data-testid="mobile-thumb-dock"
                    className="fixed left-3 right-3 bottom-[calc(5.125rem+env(safe-area-inset-bottom,0px))] z-30 space-y-2 md:bottom-4 md:left-1/2 md:right-auto md:w-[min(42rem,calc(100%-2rem))] md:-translate-x-1/2"
                  >
                    {/* Live Walkie-Talkie Listening Indicator */}
                    {voiceListening && (
                      <div
                        role="status"
                        className="flex items-center justify-between gap-2 rounded-2xl border border-rose-500/60 bg-rose-950/95 px-3.5 py-2 text-xs text-white shadow-lg backdrop-blur-md"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="h-2.5 w-2.5 shrink-0 animate-pulse rounded-full bg-rose-400" />
                          <span className="truncate font-semibold">
                            {voiceLiveTranscript
                              ? `“${voiceLiveTranscript}”`
                              : 'Listening… say “85 for 6, felt heavy” or “swap to cables”, then release'}
                          </span>
                        </div>
                        <span className="shrink-0 text-[11px] text-rose-200">Release to apply</span>
                      </div>
                    )}

                    {/* Quick Voice/Command Fallback Bar (when browser lacks SpeechRecognition) */}
                    {voiceManualOpen && !voiceListening && (
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          handleProcessVoiceTranscript(voiceManualInput);
                        }}
                        className="flex items-center gap-1.5 rounded-2xl border border-slate-700 bg-[#0B1020]/96 p-2 text-white shadow-xl backdrop-blur-md"
                      >
                        <input
                          type="text"
                          value={voiceManualInput}
                          onChange={(e) => setVoiceManualInput(e.target.value)}
                          placeholder='Say or type: "85 for 6, felt heavy" or "swap to dumbbell"'
                          className="min-h-[40px] flex-1 rounded-xl border border-slate-700 bg-slate-900 px-3 text-base sm:text-xs text-white placeholder:text-slate-400 focus:border-blue-500 focus:outline-none"
                        />
                        <button
                          type="submit"
                          className="min-h-[40px] rounded-xl bg-blue-600 px-3 text-xs font-bold text-white"
                        >
                          Go
                        </button>
                        <button
                          type="button"
                          aria-label="Close voice command input"
                          onClick={() => setVoiceManualOpen(false)}
                          className="flex h-10 w-10 items-center justify-center rounded-xl text-slate-400 hover:text-white"
                        >
                          <X className="h-4 w-4" />
                        </button>
                      </form>
                    )}

                    {/* Dismissible 1-Line Head Coach / Physio Suggestion Banner above dock */}
                    {liveFloorSuggestion && !voiceListening && (
                      <div
                        data-testid="live-coach-banner"
                        className="flex items-center justify-between gap-2 rounded-2xl border border-violet-500/40 bg-[#14142B]/96 px-3 py-1.5 text-xs text-white shadow-lg backdrop-blur-md"
                      >
                        <button
                          type="button"
                          onClick={() => setActiveCoachCard(liveFloorSuggestion)}
                          className="flex min-w-0 flex-1 items-center gap-2 text-left"
                        >
                          {liveFloorSuggestion.agent === 'Physio' ? (
                            <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-400" />
                          ) : (
                            <Sparkles className="h-4 w-4 shrink-0 text-violet-300" />
                          )}
                          <span className="truncate font-medium">
                            <strong className="text-violet-200">{liveFloorSuggestion.agent}:</strong>{' '}
                            {liveFloorSuggestion.headline}
                          </span>
                        </button>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => handleApplyFloorSuggestion(liveFloorSuggestion)}
                            className="min-h-[34px] rounded-lg bg-violet-600 px-2.5 text-[11px] font-bold text-white hover:bg-violet-500"
                          >
                            Apply
                          </button>
                          <button
                            type="button"
                            aria-label="Dismiss coach suggestion"
                            onClick={() =>
                              setDismissedSuggestionIds((prev) =>
                                new Set(prev).add(liveFloorSuggestion.id),
                              )
                            }
                            className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-white/10 hover:text-white"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    )}

                    {/* CONSOLIDATED UNIFIED WORKOUT DOCK (Session Header + Rest Timer + Voice + Complete Set) */}
                    <div className="relative rounded-[22px] border border-slate-800 bg-[#0B1020]/96 p-2.5 text-white shadow-[0_18px_44px_rgba(2,6,23,0.45)] backdrop-blur-xl">
                      {/* Upward-anchored '...' Floor Options Menu */}
                      <AnimatePresence>
                        {floorMenuOpen && currentExercise && (
                          <motion.div
                            key="dock-floor-menu"
                            role="menu"
                            variants={buildUpwardMenuVariants()}
                            initial="initial"
                            animate="animate"
                            exit="exit"
                            className="absolute right-0 bottom-[calc(100%+0.5rem)] z-40 max-h-[55dvh] w-64 max-w-full overflow-y-auto rounded-2xl border border-slate-200 bg-white p-1.5 text-slate-900 shadow-2xl dark:border-slate-700 dark:bg-[#0F172A] dark:text-slate-100"
                          >
                            <button
                              type="button"
                              role="menuitem"
                              onClick={() => {
                                setFloorMenuOpen(false);
                                setPickerCategory('Codex Videos');
                                setPickerSearch('');
                                setPickerMode('swap');
                              }}
                              className="flex min-h-[42px] w-full items-center gap-2.5 rounded-xl px-3 text-left text-xs font-semibold text-slate-800 hover:bg-slate-100 dark:text-slate-100 dark:hover:bg-slate-800"
                            >
                              <ArrowLeftRight className="h-4 w-4 text-blue-600 dark:text-blue-400" />
                              <span className="truncate">Swap {currentExercise.name}</span>
                            </button>

                            <button
                              type="button"
                              role="menuitem"
                              onClick={() => handleAddWarmupSet(currentExercise)}
                              className="flex min-h-[42px] w-full items-center gap-2.5 rounded-xl px-3 text-left text-xs font-semibold text-slate-800 hover:bg-slate-100 dark:text-slate-100 dark:hover:bg-slate-800"
                            >
                              <Flame className="h-4 w-4 text-amber-500" />
                              <span>Add Warm-up Set (50%)</span>
                            </button>

                            <button
                              type="button"
                              role="menuitem"
                              onClick={() => {
                                setFloorMenuOpen(false);
                                setNoteEditorOpen((v) => !v);
                              }}
                              className="flex min-h-[42px] w-full items-center gap-2.5 rounded-xl px-3 text-left text-xs font-semibold text-slate-800 hover:bg-slate-100 dark:text-slate-100 dark:hover:bg-slate-800"
                            >
                              <StickyNote className="h-4 w-4 text-violet-600 dark:text-violet-400" />
                              <span>
                                {exerciseNotesByExId[currentExercise.id]
                                  ? 'Edit Exercise Note'
                                  : 'Add Exercise Note'}
                              </span>
                            </button>

                            {wakeLock.supported && (
                              <button
                                type="button"
                                role="menuitem"
                                onClick={() => {
                                  triggerGymHaptic('tap');
                                  wakeLock.setEnabled((v) => !v);
                                }}
                                className="flex min-h-[42px] w-full items-center justify-between rounded-xl px-3 text-left text-xs font-semibold text-slate-800 hover:bg-slate-100 dark:text-slate-100 dark:hover:bg-slate-800"
                              >
                                <span className="inline-flex items-center gap-2.5">
                                  <Sun className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                                  <span>Keep Screen Awake</span>
                                </span>
                                <span className="font-mono-num text-[11px] text-slate-500">
                                  {wakeLock.enabled ? 'On' : 'Off'}
                                </span>
                              </button>
                            )}

                            <button
                              type="button"
                              role="menuitem"
                              onClick={() => {
                                triggerGymHaptic('tap');
                                setRestSoundEnabled((v) => !v);
                              }}
                              className="flex min-h-[42px] w-full items-center justify-between rounded-xl px-3 text-left text-xs font-semibold text-slate-800 hover:bg-slate-100 dark:text-slate-100 dark:hover:bg-slate-800"
                            >
                              <span className="inline-flex items-center gap-2.5">
                                {restSoundEnabled ? (
                                  <Volume2 className="h-4 w-4 text-violet-600 dark:text-violet-400" />
                                ) : (
                                  <VolumeX className="h-4 w-4 text-slate-400" />
                                )}
                                <span>Rest Chime</span>
                              </span>
                              <span className="font-mono-num text-[11px] text-slate-500">
                                {restSoundEnabled ? 'On' : 'Muted'}
                              </span>
                            </button>

                            {onOpenCoachTeam && (
                              <button
                                type="button"
                                role="menuitem"
                                onClick={() => {
                                  setFloorMenuOpen(false);
                                  onOpenCoachTeam('chat');
                                }}
                                className="mt-1 flex min-h-[42px] w-full items-center gap-2.5 border-t border-slate-100 px-3 pt-1.5 text-left text-xs font-semibold text-violet-700 hover:bg-violet-50 dark:border-slate-800 dark:text-violet-300 dark:hover:bg-violet-950/40"
                              >
                                <Sparkles className="h-4 w-4" />
                                <span>Open AI Coaching Team</span>
                              </button>
                            )}
                          </motion.div>
                        )}
                      </AnimatePresence>

                      {/* Inline Exercise Note Editor inside unified dock */}
                      <CollapsibleSection open={noteEditorOpen && Boolean(currentExercise)}>
                        {currentExercise && (
                          <div className="mb-2 flex items-center gap-1.5 border-b border-white/10 pb-2">
                            <input
                              type="text"
                              value={exerciseNotesByExId[currentExercise.id] ?? ''}
                              onChange={(e) =>
                                setExerciseNotesByExId((prev) => ({
                                  ...prev,
                                  [currentExercise.id]: e.target.value,
                                }))
                              }
                              placeholder={`Note for ${currentExercise.name} (e.g. seat pin 4)...`}
                              className="min-h-[38px] flex-1 rounded-xl border border-slate-700 bg-slate-900 px-3 text-base sm:text-xs text-white placeholder:text-slate-400 focus:border-blue-500 focus:outline-none"
                            />
                            <button
                              type="button"
                              onClick={() => setNoteEditorOpen(false)}
                              className="min-h-[38px] rounded-xl bg-blue-600 px-3 text-xs font-bold text-white hover:bg-blue-500"
                            >
                              Save
                            </button>
                          </div>
                        )}
                      </CollapsibleSection>

                      {/* Live Rest Timer Drawer inside unified dock (only expands while resting) */}
                      <CollapsibleSection open={restSecondsLeft > 0}>
                        <div
                          data-testid="rest-controls"
                          className="mb-2 flex items-center justify-between gap-1.5 border-b border-white/10 pb-2"
                        >
                          <div className="inline-flex min-w-0 items-center gap-1.5 rounded-xl bg-violet-600 px-2.5 py-2 text-xs font-bold text-white">
                            <span>Rest</span>
                            <span role="timer" className="font-mono-num tabular-nums">
                              {formatTimer(restSecondsLeft)}
                            </span>
                          </div>
                          <div className="flex shrink-0 items-center gap-1">
                            <motion.button
                              type="button"
                              whileTap={{ scale: 0.92 }}
                              transition={D3_PRESS_TRANSITION}
                              onClick={() => setRestSoundEnabled((v) => !v)}
                              aria-label={restSoundEnabled ? 'Mute rest chime' : 'Enable rest chime'}
                              className="flex size-10 items-center justify-center rounded-xl bg-white/10 text-slate-200 hover:bg-white/20"
                            >
                              {restSoundEnabled ? (
                                <Volume2 className="h-4 w-4 text-violet-300" />
                              ) : (
                                <VolumeX className="h-4 w-4 text-slate-400" />
                              )}
                            </motion.button>
                            <motion.button
                              type="button"
                              whileTap={{ scale: 0.92 }}
                              transition={D3_PRESS_TRANSITION}
                              aria-label="Reduce rest by 15 seconds"
                              onClick={() => adjustRestTimer(-15)}
                              className="min-h-10 min-w-[42px] rounded-xl bg-violet-500/25 px-2 font-mono-num text-xs font-bold text-violet-200 hover:bg-violet-500/35"
                            >
                              -15s
                            </motion.button>
                            <motion.button
                              type="button"
                              whileTap={{ scale: 0.92 }}
                              transition={D3_PRESS_TRANSITION}
                              aria-label="Add 15 seconds of rest"
                              onClick={() => adjustRestTimer(15)}
                              className="min-h-10 min-w-[42px] rounded-xl bg-violet-500/25 px-2 font-mono-num text-xs font-bold text-violet-200 hover:bg-violet-500/35"
                            >
                              +15s
                            </motion.button>
                            <motion.button
                              type="button"
                              whileTap={{ scale: 0.92 }}
                              transition={D3_PRESS_TRANSITION}
                              aria-label="Skip rest"
                              onClick={() => setRestTimer(0)}
                              className="min-h-10 rounded-xl bg-white px-2.5 text-xs font-bold text-slate-950 hover:bg-slate-200"
                            >
                              Skip
                            </motion.button>
                          </div>
                        </div>
                      </CollapsibleSection>

                      {/* Consolidated Row 1: Back | Workout Title + Elapsed + Sets | Options | Pause | Finish */}
                      <div
                        data-testid="workout-header"
                        className="mb-2 flex items-center justify-between gap-1.5 border-b border-white/10 pb-2"
                      >
                        <div className="flex min-w-0 flex-1 items-center gap-2">
                          <motion.button
                            type="button"
                            whileTap={{ scale: 0.92 }}
                            transition={D3_PRESS_TRANSITION}
                            onClick={() => {
                              triggerGymHaptic('tap');
                              setShowPlayer(false);
                            }}
                            aria-label="Back to Routines"
                            className="inline-flex size-10 shrink-0 items-center justify-center rounded-xl bg-white/10 text-slate-100 hover:bg-white/20"
                          >
                            <ArrowLeft className="h-4 w-4" />
                          </motion.button>
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-xs font-bold text-white sm:text-sm">
                              {draftMatchesProfile.title}
                            </p>
                            <p className="truncate font-mono-num text-[11px] font-medium text-slate-300 tabular-nums">
                              <span className={draftMatchesProfile.pausedAtMs !== null ? 'text-amber-300' : undefined}>
                                {draftMatchesProfile.pausedAtMs !== null
                                  ? `⏸ ${formatTimer(elapsedSec)}`
                                  : formatTimer(elapsedSec)}
                              </span>
                              <span> · {progress.completedSets}/{setCount(progress.totalSets)}</span>
                              <span className="hidden sm:inline"> · {progress.totalVolumeKg.toLocaleString()} kg</span>
                            </p>
                          </div>
                        </div>

                        <div className="flex shrink-0 items-center gap-1">
                          <motion.button
                            type="button"
                            whileTap={{ scale: 0.92 }}
                            transition={D3_PRESS_TRANSITION}
                            aria-expanded={floorMenuOpen}
                            aria-label="Workout options menu"
                            onClick={() => {
                              triggerGymHaptic('tap');
                              setFloorMenuOpen((v) => !v);
                            }}
                            className={`flex size-10 items-center justify-center rounded-xl transition-colors ${
                              floorMenuOpen
                                ? 'bg-blue-600 text-white'
                                : 'bg-white/10 text-slate-200 hover:bg-white/20'
                            }`}
                          >
                            <MoreHorizontal className="h-4 w-4" />
                          </motion.button>

                          <motion.button
                            type="button"
                            whileTap={{ scale: 0.92 }}
                            transition={D3_PRESS_TRANSITION}
                            onClick={() => onUpdateDraft((d) => toggleDraftPause(d, Date.now()))}
                            aria-label={draftMatchesProfile.pausedAtMs !== null ? 'Resume timer' : 'Pause timer'}
                            className="flex size-10 items-center justify-center rounded-xl bg-white/10 text-slate-100 hover:bg-white/20"
                          >
                            {draftMatchesProfile.pausedAtMs !== null ? (
                              <Play className="h-4 w-4 text-blue-400" />
                            ) : (
                              <Pause className="h-4 w-4" />
                            )}
                          </motion.button>

                          <motion.button
                            type="button"
                            whileTap={{ scale: 0.94 }}
                            transition={D3_PRESS_TRANSITION}
                            onClick={() => setReview('finish')}
                            className="min-h-10 rounded-xl bg-white/12 px-2.5 text-xs font-bold text-blue-300 hover:bg-blue-600 hover:text-white sm:px-3"
                          >
                            Finish
                          </motion.button>
                        </div>
                      </div>

                      {/* Consolidated Row 2: Voice Mic | Quick Swap | Primary Complete Set CTA */}
                      <div className="flex min-w-0 items-center gap-1.5 sm:gap-2">
                        {/* Walkie-Talkie Hold-to-Talk Mic Button */}
                        <motion.button
                          type="button"
                          whileTap={{ scale: 0.93 }}
                          transition={D3_PRESS_TRANSITION}
                          data-testid="push-to-talk-mic"
                          onPointerDown={(e) => {
                            e.preventDefault();
                            e.currentTarget.setPointerCapture(e.pointerId);
                            startHoldToTalk();
                          }}
                          onPointerUp={stopHoldToTalk}
                          onPointerCancel={stopHoldToTalk}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              setVoiceManualOpen((v) => !v);
                            }
                          }}
                          aria-label="Hold to speak voice command (walkie-talkie style)"
                          title="Hold to speak (e.g. '85 for 6, felt heavy')"
                          className={`flex size-[46px] shrink-0 items-center justify-center rounded-xl transition-colors select-none touch-none ${
                            voiceListening
                              ? 'scale-105 bg-rose-600 text-white ring-2 ring-rose-400'
                              : 'bg-white/12 text-white hover:bg-white/20'
                          }`}
                        >
                          <Mic className="h-4 w-4" />
                        </motion.button>

                        {/* Quick Swap in Thumb Zone */}
                        <motion.button
                          type="button"
                          whileTap={{ scale: 0.93 }}
                          transition={D3_PRESS_TRANSITION}
                          aria-label={`Swap ${currentExercise.name}`}
                          onClick={() => {
                            triggerGymHaptic('tap');
                            setPickerCategory('Codex Videos');
                            setPickerSearch('');
                            setPickerMode('swap');
                          }}
                          className="hidden size-[46px] shrink-0 items-center justify-center rounded-xl min-[380px]:flex bg-white/10 text-slate-200 hover:bg-white/20"
                        >
                          <ArrowLeftRight className="h-4 w-4" />
                        </motion.button>

                        {!curAllDone && curActiveRow ? (
                          <motion.button
                            type="button"
                            whileTap={{ scale: 0.98 }}
                            transition={D3_PRESS_TRANSITION}
                            data-testid="dock-complete-set"
                            onClick={() => draftMatchesProfile.pausedAtMs!==null
                              ? onUpdateDraft(d=>toggleDraftPause(d,Date.now()))
                              : handleCompleteSetForExercise(currentExercise,curActiveIdx,true)}
                            className="flex min-h-[46px] min-w-0 flex-1 flex-col items-center justify-center rounded-xl bg-blue-600 px-2 py-1 text-xs font-bold text-white shadow-sm hover:bg-blue-500 sm:flex-row sm:gap-2 sm:px-3"
                          >
                            <RollingLabel
                              text={draftMatchesProfile.pausedAtMs !== null ? 'Resume workout' : `Complete Set ${curActiveIdx + 1}`}
                              className="max-w-full"
                            />
                            <span className="max-w-full font-mono-num text-sm tabular-nums text-blue-100 [overflow-wrap:anywhere]">
                              {formatPerformance(measureSet(currentExercise,curActiveRow))}
                            </span>
                          </motion.button>
                        ) : hasNextEx ? (
                          <motion.button
                            type="button"
                            whileTap={{ scale: 0.98 }}
                            transition={D3_PRESS_TRANSITION}
                            onClick={() => {
                              triggerGymHaptic('tap');
                              onUpdateDraft((d) => ({
                                ...d,
                                currentExIndex: Math.min(d.exercises.length - 1, d.currentExIndex + 1),
                                updatedAtMs: Date.now(),
                              }));
                            }}
                            className="flex min-h-[46px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-blue-600 px-3 text-xs font-bold text-white hover:bg-blue-500"
                          >
                            <span>Next Exercise</span>
                            <ArrowRight className="h-4 w-4" />
                          </motion.button>
                        ) : (
                          <motion.button
                            type="button"
                            whileTap={{ scale: 0.98 }}
                            transition={D3_PRESS_TRANSITION}
                            onClick={() => setReview('finish')}
                            className="flex min-h-[46px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-3 text-xs font-bold text-white hover:bg-emerald-500"
                          >
                            <CheckCircle2 className="h-4 w-4" />
                            <span>Finish &amp; Save</span>
                          </motion.button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })()}
            </motion.div>
          )}
        </AnimatePresence>
      )}

      {subTab==='player' && !review && <VoiceWorkout sessionKey={String(draftMatchesProfile?.updatedAtMs||scheduledDay.dayIndex)} hasActiveWorkout={Boolean(draftMatchesProfile && showPlayer)} run={command=>{
        if(command==='start workout'&&!draftMatchesProfile){startPlanDay(scheduledDay);return 'Starting workout.';}
        if(!draftMatchesProfile||!currentExercise)return 'Choose a workout first.';
        if(command==='pause workout'||command==='resume workout'){
          const pause=command==='pause workout';
          if(pause===(draftMatchesProfile.pausedAtMs===null))onUpdateDraft(d=>toggleDraftPause(d,Date.now()));
          setShowPlayer(true);
          return pause?'Paused.':'Resumed.';
        }
        if(command==='finish workout'){setReview('finish');return 'Check the workout before saving.';}
        if(command==='log set'){
          if(draftMatchesProfile.pausedAtMs!==null)return 'Resume before logging.';
          const index=draftMatchesProfile.setsByExId[currentExercise.id]?.findIndex(r=>!r.done)??-1;
          if(index<0)return 'No open set.';
          handleCompleteSetForExercise(currentExercise,index,true);
          return 'Set logged.';
        }
        return 'Workout already open.';
      }}/>}
      {/* TAB B: STUDIO CLASS PLANNER (BRAND-FREE) */}
      {subTab === 'classes' && (
        <section className="rounded-3xl border border-slate-200 bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-[#111827]">
          <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
            <div>
              <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white">
                Studio Class Planner
              </h2>
              <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                Plan your group classes for the week and add Apple or Google Calendar reminders.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex gap-1 overflow-x-auto no-scrollbar rounded-xl bg-slate-100 p-1 dark:bg-slate-900">
                {(['All', 'Strength & HIIT', 'Mind & Body', 'Combat & Turf'] as const).map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setClubFilter(cat)}
                    className={`min-h-[44px] rounded-lg px-3 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                      clubFilter === cat
                        ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-800 dark:text-white'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="mt-4 rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-xs leading-relaxed text-slate-600 dark:border-slate-800 dark:bg-slate-900/60 dark:text-slate-300">
            Keep track of the studio classes you plan to attend this week, mark them as booked, and tap <strong>.ics</strong> to save a reminder straight to your phone calendar.
          </div>

          <div className="mt-5 grid grid-cols-1 gap-3 md:grid-cols-2">
            {filteredTimetable.map((item) => {
              const entry = bookings.find(
                (b) => b.classId === item.id && b.profileKey === profile.profileKey,
              );
              return (
                <div
                  key={item.id}
                  className="flex flex-col justify-between gap-3 rounded-2xl border border-slate-200 p-4 dark:border-slate-800"
                >
                  <div>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {item.dayLabel} · <span className="font-mono-num">{item.timeLabel}</span> ({item.durationMin} min) · {item.clubBrand} {item.branch}
                    </p>
                    <h3 className="mt-1 text-base font-bold text-slate-900 dark:text-white">
                      {item.title}
                    </h3>
                    <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                      {item.instructor} · {item.pillar}
                    </p>
                    <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                      {item.bookingChannelNote}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3 dark:border-slate-800">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => onUpdateClubPlan(item, 'planned')}
                        className={`min-h-[44px] rounded-xl px-3 text-xs font-semibold transition-colors ${
                          entry?.status === 'planned'
                            ? 'bg-blue-600 text-white'
                            : 'border border-slate-200 text-slate-700 hover:border-blue-400 dark:border-slate-700 dark:text-slate-200'
                        }`}
                      >
                        {entry?.status === 'planned' ? 'Planned ✓' : 'Plan'}
                      </button>
                      <button
                        type="button"
                        onClick={() => onUpdateClubPlan(item, 'booked')}
                        className={`min-h-[44px] rounded-xl px-3 text-xs font-semibold transition-colors ${
                          entry?.status === 'booked'
                            ? 'bg-emerald-600 text-white'
                            : 'border border-slate-200 text-slate-700 hover:border-emerald-400 dark:border-slate-700 dark:text-slate-200'
                        }`}
                      >
                        {entry?.status === 'booked' ? 'Booked in App ✓' : 'Mark Booked'}
                      </button>
                      <button
                        type="button"
                        onClick={() => onUpdateClubPlan(item, 'waitlist')}
                        className={`min-h-[44px] rounded-xl px-3 text-xs font-semibold transition-colors ${
                          entry?.status === 'waitlist'
                            ? 'bg-violet-700 text-white'
                            : 'border border-slate-200 text-slate-700 hover:border-violet-400 dark:border-slate-700 dark:text-slate-200'
                        }`}
                      >
                        {entry?.status === 'waitlist' ? 'Waitlisted ✓' : 'Waitlist'}
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={() => downloadClassIcs(item)}
                      aria-label={`Export ${item.title} reminder to calendar`}
                      className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-slate-200 px-3 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
                    >
                      <CalendarPlus className="h-3.5 w-3.5" />
                      <span>.ics</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* TAB C: CODEX 1:1 EXERCISE LIBRARY & CUSTOM CREATOR */}
      {subTab === 'library' && (
        <section className="space-y-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <label htmlFor="exercise-search" className="sr-only">
                Search exercises
              </label>
              <input
                id="exercise-search"
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search movements, muscle groups, equipment..."
                className="w-full min-h-[46px] rounded-xl border border-slate-200 bg-white pl-10 pr-4 text-base sm:text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none dark:border-slate-800 dark:bg-[#111827] dark:text-white"
              />
            </div>

            <button
              type="button"
              onClick={() => setShowCustomForm((v) => !v)}
              className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 text-xs font-semibold text-white hover:bg-blue-700 whitespace-nowrap shrink-0"
            >
              <Plus className="h-4 w-4" />
              <span>{showCustomForm ? 'Close Creator' : 'New Custom Exercise'}</span>
            </button>
          </div>

          {/* Structured Content Library Filters: Muscle Group, Difficulty, Duration & Category */}
          <div className="space-y-2.5">
            <div className="flex gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
              {[
                'Video Demos',
                'All',
                'Strength',
                'Hypertrophy',
                'Conditioning',
                'Studio & Classes',
                'Warm-Up',
                'Stretch',
              ].map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCategoryFilter(cat)}
                  className={`min-h-[42px] rounded-xl px-3.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                    categoryFilter === cat
                      ? 'bg-slate-900 text-white dark:bg-blue-600'
                      : 'border border-slate-200 bg-white text-slate-600 hover:border-blue-400 dark:border-slate-800 dark:bg-[#111827] dark:text-slate-300'
                  }`}
                >
                  {cat === 'Video Demos' ? `Video Demos (${codexCount})` : cat}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              <select
                aria-label="Filter by muscle group"
                value={muscleFilter}
                onChange={(e) => setMuscleFilter(e.target.value)}
                className="min-h-[42px] rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 dark:border-slate-800 dark:bg-[#111827] dark:text-slate-200"
              >
                <option value="All">Muscle Group: All</option>
                <option value="Legs & Glutes">Legs &amp; Glutes</option>
                <option value="Chest">Chest</option>
                <option value="Back">Back</option>
                <option value="Shoulders">Shoulders</option>
                <option value="Arms">Arms</option>
                <option value="Core">Core</option>
                <option value="Mobility">Mobility</option>
              </select>

              <select
                aria-label="Filter by difficulty"
                value={difficultyFilter}
                onChange={(e) =>
                  setDifficultyFilter(e.target.value as 'All' | 'Beginner' | 'Intermediate' | 'Advanced')
                }
                className="min-h-[42px] rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 dark:border-slate-800 dark:bg-[#111827] dark:text-slate-200"
              >
                <option value="All">Difficulty: All Levels</option>
                <option value="Beginner">Beginner</option>
                <option value="Intermediate">Intermediate</option>
                <option value="Advanced">Advanced</option>
              </select>

              <select
                aria-label="Filter by estimated duration"
                value={durationFilter}
                onChange={(e) =>
                  setDurationFilter(e.target.value as 'Any' | 'Quick' | 'Standard' | 'Extended')
                }
                className="min-h-[42px] rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 dark:border-slate-800 dark:bg-[#111827] dark:text-slate-200"
              >
                <option value="Any">Duration: Any</option>
                <option value="Quick">Quick (≤ 6 min)</option>
                <option value="Standard">Standard (7–10 min)</option>
                <option value="Extended">Extended (10+ min)</option>
              </select>
            </div>
          </div>

          {showCustomForm && (
            <form
              onSubmit={handleCreateCustomExercise}
              className="grid grid-cols-1 gap-3.5 rounded-2xl border border-blue-200 bg-blue-50/50 p-4 sm:grid-cols-2 lg:grid-cols-4 dark:border-blue-900/60 dark:bg-blue-950/20"
            >
              <div>
                <label htmlFor="custom-ex-name" className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
                  Exercise Name
                </label>
                <input
                  id="custom-ex-name"
                  type="text"
                  value={customName}
                  onChange={(e) => setCustomName(e.target.value)}
                  placeholder="e.g. Cable Glute Kickback"
                  className="mt-1 w-full min-h-[44px] rounded-xl border border-slate-200 bg-white px-3 text-base sm:text-sm dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                />
              </div>
              <div>
                <label htmlFor="custom-ex-muscle" className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
                  Target Muscle
                </label>
                <input
                  id="custom-ex-muscle"
                  type="text"
                  value={customMuscle}
                  onChange={(e) => setCustomMuscle(e.target.value)}
                  className="mt-1 w-full min-h-[44px] rounded-xl border border-slate-200 bg-white px-3 text-base sm:text-sm dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                />
              </div>
              <div>
                <label htmlFor="custom-ex-equip" className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
                  Equipment
                </label>
                <input
                  id="custom-ex-equip"
                  type="text"
                  value={customEquipment}
                  onChange={(e) => setCustomEquipment(e.target.value)}
                  className="mt-1 w-full min-h-[44px] rounded-xl border border-slate-200 bg-white px-3 text-base sm:text-sm dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                />
              </div>
              <div>
                <label htmlFor="custom-ex-cat" className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
                  Category
                </label>
                <select
                  id="custom-ex-cat"
                  value={customCategory}
                  onChange={(e) => setCustomCategory(e.target.value as ExerciseItem['category'])}
                  className="mt-1 w-full min-h-[44px] rounded-xl border border-slate-200 bg-white px-3 text-base sm:text-sm dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                >
                  <option value="Strength">Strength</option>
                  <option value="Hypertrophy">Hypertrophy</option>
                  <option value="Conditioning">Conditioning</option>
                  <option value="Studio & Classes">Studio &amp; Classes</option>
                  <option value="Warm-Up">Warm-Up</option>
                  <option value="Stretch">Stretch</option>
                </select>
              </div>
              <div className="sm:col-span-2 lg:col-span-3">
                <label htmlFor="custom-ex-cue" className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
                  Form Cue
                </label>
                <input
                  id="custom-ex-cue"
                  type="text"
                  value={customCue}
                  onChange={(e) => setCustomCue(e.target.value)}
                  placeholder="Keep ribs stacked and squeeze at peak contraction."
                  className="mt-1 w-full min-h-[44px] rounded-xl border border-slate-200 bg-white px-3 text-base sm:text-sm dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                />
              </div>
              <div className="flex items-end">
                <button
                  type="submit"
                  className="w-full min-h-[44px] rounded-xl bg-blue-600 px-4 text-xs font-semibold text-white hover:bg-blue-700"
                >
                  Save to Library
                </button>
              </div>
              {customError && (
                <p role="alert" className="sm:col-span-2 lg:col-span-4 text-xs font-medium text-rose-600 dark:text-rose-400">
                  {customError}
                </p>
              )}
            </form>
          )}

          {filteredExercises.length === 0 ? (
            <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500 dark:border-slate-800 dark:bg-[#111827] dark:text-slate-400">
              No exercises match “{searchQuery}”. Clear the filter or add a custom exercise above.
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2 lg:grid-cols-3">
              {filteredExercises.map((ex) => {
                const prev = lastPerformanceMap[ex.id];
                const hasExactClip = getExactExerciseClipId(ex.id) !== null;
                return (
                  <div
                    key={ex.id}
                    className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 dark:border-slate-800 dark:bg-[#111827]"
                  >
                    <div className="flex items-start gap-3">
                      <div className="w-16 shrink-0">
                        <ExerciseMotionVisual
                          exercise={ex}
                          isPlaying={false}
                          availableClips={availableClips}
                          variant="thumb"
                        />
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">
                          {inferExerciseDifficulty(ex)} · ~{inferExerciseDurationMin(ex)} min · {ex.equipment}
                          {hasExactClip ? ' · Video' : ''}
                        </p>
                        <h3 className="mt-0.5 text-sm font-bold text-slate-900 sm:text-base dark:text-white">
                          {ex.name}
                        </h3>
                        <p className="mt-0.5 text-xs font-medium text-blue-600 dark:text-blue-400">
                          {ex.muscleGroup}
                        </p>
                      </div>
                    </div>

                    {(() => {
                      const guide = getExerciseFormGuide(ex);
                      return (
                        <div className="mt-2.5 space-y-1.5">
                          <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                            {guide.overview}
                          </p>
                          <p className="rounded-lg bg-slate-50 px-2.5 py-1.5 text-[11px] text-slate-600 dark:bg-slate-900/70 dark:text-slate-300">
                            <strong className="text-slate-900 dark:text-white">Setup:</strong>{' '}
                            {guide.machineSetup[0]}
                          </p>
                        </div>
                      );
                    })()}
                    {prev && (
                      <p className="mt-2 font-mono-num text-[11px] font-semibold text-violet-700 dark:text-violet-400">
                        Last: {prev.weightKg} kg × {prev.reps} ({prev.effort})
                      </p>
                    )}

                    <div className="mt-4 flex items-center justify-between gap-2 border-t border-slate-100 pt-3 dark:border-slate-800">
                      <button
                        type="button"
                        onClick={() => setInspectExercise(ex)}
                        className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-slate-200 px-3 text-xs font-semibold text-slate-700 hover:border-blue-400 dark:border-slate-700 dark:text-slate-200"
                      >
                        <Eye className="h-3.5 w-3.5" />
                        <span>Setup &amp; Form</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          onStartSession(ex.name, [ex], null);
                          setSubTab('player');
                        }}
                        className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 text-xs font-semibold text-white hover:bg-blue-600 dark:bg-blue-600 dark:hover:bg-blue-700"
                      >
                        <Play className="h-3.5 w-3.5" />
                        <span>Launch</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* TAB D: RECOVERY SUITE */}
      {subTab === 'recovery' && (
        <section className="rounded-3xl border border-slate-200 bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-[#111827]">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white">
                Recovery &amp; Contrast Suite
              </h2>
              <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                Choose a duration or log time already spent. Follow the facility or equipment guidance.
              </p>
            </div>
            {activeRecoveryId && (
              <div className="flex items-center gap-3 rounded-2xl bg-violet-50 px-4 py-2 dark:bg-violet-950/40">
                <Dumbbell className="h-4 w-4 text-violet-700 dark:text-violet-300" />
                <span className="font-mono-num text-base font-bold text-violet-800 dark:text-violet-200">
                  {formatTimer(recoverySecondsLeft)}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setActiveRecoveryId(null);
                    setRecoveryEndsAtMs(null);
                  }}
                  className="min-h-[44px] px-2 text-xs font-semibold text-violet-700 underline dark:text-violet-300"
                >
                  Stop
                </button>
              </div>
            )}
          </div>

          <div className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-2">
            {RECOVERY_MODALITIES.map((mod) => {
              const running = activeRecoveryId === mod.id && recoverySecondsLeft > 0;
              const minutes=Number(recoveryDurations[mod.id]);
              const valid=Number.isInteger(minutes)&&minutes>0&&minutes<=180;
              return (
                <div
                  key={mod.id}
                  className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-slate-50/60 p-5 dark:border-slate-800 dark:bg-slate-900/50"
                >
                  <div>
                    <h3 className="mb-2 text-base font-bold text-slate-900 dark:text-white">{mod.name}</h3>
                    <label className="block text-sm">Duration in minutes
                      <input type="number" inputMode="numeric" min={1} max={180} step={1} value={recoveryDurations[mod.id]||''} disabled={running}
                        onChange={e=>setRecoveryDurations({...recoveryDurations,[mod.id]:e.target.value})}
                        className="mt-1 block min-h-11 w-full rounded-xl border bg-white px-3 text-base dark:bg-slate-900"/>
                    </label>
                  </div>
                  <div className="mt-4 flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={!valid}
                      onClick={() => {
                        if(!valid)return;
                        if(recoverySecondsLeft>0&&!window.confirm('Replace the current recovery timer?'))return;
                        setNowMs(Date.now());
                        setActiveRecoveryId(mod.id);
                        setRecoveryEndsAtMs(Date.now() + minutes * 60 * 1000);
                      }}
                      className="min-h-[44px] rounded-xl bg-violet-700 px-4 text-xs font-semibold text-white hover:bg-violet-800"
                    >
                      {running ? 'Restart timer' : 'Start timer'}
                    </button>
                    <button
                      type="button"
                      disabled={running||!valid}
                      onClick={() => {
                        if(!valid||running||!window.confirm('Log '+minutes+' minutes of '+mod.name+' as completed?'))return;
                        const now = new Date();
                        onCompleteRecovery({
                          profileKey: profile.profileKey,
                          title: `Recovery: ${mod.name}`,
                          category: 'Recovery',
                          durationMin: minutes,
                          caloriesBurned: 0,
                          totalVolumeKg: 0,
                          setsCompleted: 0,
                          vitalityAwarded: 0,
                          notes: 'Manual recovery entry.',
                          loggedDate: getLocalIsoDate(now),
                          loggedAtIso: now.toISOString(),
                        });
                        setRecoveryDurations({...recoveryDurations,[mod.id]:''});
                        if(activeRecoveryId===mod.id){setActiveRecoveryId(null);setRecoveryEndsAtMs(null);}
                        setStatusNotice(
                          `Saved ${mod.name} (${minutes} min) at ${formatShortTimestamp(now.toISOString())}.`,
                        );
                      }}
                      className="min-h-[44px] rounded-xl border border-slate-200 bg-white px-4 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
                    >
                      Log Session
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* INTERACTIVE FORM & COMMON MISTAKES INSPECTOR MODAL */}
      <ExerciseFormModal
        open={inspectExercise !== null}
        exercise={inspectExercise}
        availableClips={availableClips}
        onClose={() => setInspectExercise(null)}
      />

      {/* SAVED WORKOUT SUMMARY SHEET */}
      {savedSummary && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/75 p-0 backdrop-blur-sm sm:items-center sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="saved-workout-summary-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) setSavedSummary(null);
          }}
        >
          <div className="w-full max-w-md max-h-[92dvh] overflow-y-auto overscroll-contain rounded-t-3xl border border-slate-200 bg-white p-5 pb-[calc(1.5rem+env(safe-area-inset-bottom,0px))] shadow-2xl sm:rounded-3xl sm:p-6 dark:border-slate-800 dark:bg-[#111827]">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                  Saved · {formatShortTimestamp(savedSummary.completedAtIso)}
                </p>
                <h2
                  id="saved-workout-summary-title"
                  className="mt-0.5 font-display text-lg font-bold text-slate-900 dark:text-white"
                >
                  Session Story Card
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setSavedSummary(null)}
                aria-label="Close workout summary"
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Tenax Screen 8: Shuffleable Editorial Story Card */}
            <div
              className={`relative mt-3 overflow-hidden rounded-3xl border p-5 transition-colors ${
                storyThemeIdx === 0
                  ? 'border-slate-800 bg-gradient-to-br from-[#090D16] via-[#111B33] to-[#1E1144] text-white'
                  : storyThemeIdx === 1
                    ? 'border-slate-200 bg-slate-50 text-slate-900'
                    : 'border-indigo-500/40 bg-gradient-to-br from-blue-600 via-indigo-600 to-violet-700 text-white'
              }`}
            >
              {storyThemeIdx === 0 && (
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute -right-12 -top-12 h-48 w-48 rounded-full border border-blue-400/20 shadow-[0_0_0_24px_rgba(96,165,250,0.06),0_0_0_52px_rgba(139,92,246,0.05)]"
                />
              )}

              <div className="relative z-10">
                <p
                  className={`text-[11px] font-bold tracking-wide uppercase ${
                    storyThemeIdx === 1 ? 'text-blue-600' : 'text-blue-200'
                  }`}
                >
                  Gymie · {profile.name}
                </p>
                <p className="mt-1 font-display text-xl font-bold leading-tight">
                  {savedSummary.title}
                </p>

                <div className="mt-4 grid grid-cols-2 gap-2.5">
                  {[
                    { label: 'Duration', value: `${savedSummary.durationMin} min` },
                    { label: 'Sets Logged', value: `${savedSummary.setsCompleted}` },
                    { label: 'Total Volume', value: `${savedSummary.totalVolumeKg.toLocaleString()} kg` },
                    { label: 'Momentum', value: `+${savedSummary.vitalityAwarded}` },
                  ].map((tile) => (
                    <div
                      key={tile.label}
                      className={`rounded-2xl p-3 ${
                        storyThemeIdx === 1
                          ? 'border border-slate-200 bg-white'
                          : 'border border-white/12 bg-white/10 backdrop-blur-sm'
                      }`}
                    >
                      <p
                        className={`text-[11px] ${
                          storyThemeIdx === 1 ? 'text-slate-500' : 'text-slate-200/80'
                        }`}
                      >
                        {tile.label}
                      </p>
                      <p className="mt-0.5 font-mono-num text-lg font-bold">{tile.value}</p>
                    </div>
                  ))}
                </div>

                {savedSummary.exerciseSummaries.length > 0 && (
                  <div
                    className={`mt-4 border-t pt-3 ${
                      storyThemeIdx === 1 ? 'border-slate-200' : 'border-white/15'
                    }`}
                  >
                    <p
                      className={`text-[11px] font-semibold uppercase tracking-wide ${
                        storyThemeIdx === 1 ? 'text-slate-500' : 'text-blue-200'
                      }`}
                    >
                      Top Working Sets
                    </p>
                    <ul className="mt-2 space-y-1.5 text-xs">
                      {savedSummary.exerciseSummaries.slice(0, 4).map((rec) => (
                        <li
                          key={rec.exerciseId}
                          className="flex items-center justify-between gap-2"
                        >
                          <span className="truncate font-medium">{rec.exerciseName}</span>
                          <span className="font-mono-num shrink-0 font-semibold">
                            {formatPerformance(rec)}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            </div>

            <canvas ref={storyCanvasRef} className="hidden" />

            <div className="mt-3.5 flex items-center gap-2">
              <button
                type="button"
                onClick={() => setStoryThemeIdx((i) => (i + 1) % 3)}
                className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:border-blue-400 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
              >
                <Shuffle className="h-3.5 w-3.5 text-violet-600 dark:text-violet-400" />
                <span>Shuffle Card</span>
              </button>
              <button
                type="button"
                onClick={() => downloadSummaryStoryPng(savedSummary, storyThemeIdx)}
                className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:border-blue-400 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
              >
                <Download className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
                <span>Save PNG</span>
              </button>
            </div>

            <div className="mt-3 flex flex-col gap-2 sm:flex-row">
              <button
                type="button"
                onClick={() => {
                  setSavedSummary(null);
                  onNavigate('home');
                }}
                className="min-h-[46px] flex-1 rounded-xl bg-blue-600 px-4 text-sm font-semibold text-white hover:bg-blue-700"
              >
                Back to Today
              </button>
              <button
                type="button"
                onClick={() => {
                  setSavedSummary(null);
                  onNavigate('progress');
                }}
                className="min-h-[46px] flex-1 rounded-xl border border-slate-200 px-4 text-sm font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                View Analytics
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MID-WORKOUT SWAP / ADD MOVEMENT SHEET (v3-style spring presentation) */}
      <AnimatePresence>
        {pickerMode && draftMatchesProfile && currentExercise && (
          <motion.div
            key="mid-workout-picker-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={SHEET_BACKDROP_TRANSITION}
            className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/75 p-0 backdrop-blur-sm sm:items-center sm:p-4"
            role="dialog"
            aria-modal="true"
            aria-labelledby="mid-workout-picker-title"
            onClick={(e) => {
              if (e.target === e.currentTarget) setPickerMode(null);
            }}
          >
            <motion.div
              key="mid-workout-picker-sheet"
              initial={{ opacity: 0, y: 44, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 36, scale: 0.97 }}
              transition={SHEET_SPRING_TRANSITION}
              className="w-full max-w-lg max-h-[90dvh] overflow-y-auto overscroll-contain rounded-t-3xl border border-slate-200 bg-white p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom,0px))] shadow-2xl sm:rounded-3xl sm:p-6 dark:border-slate-800 dark:bg-[#111827]"
            >
              <div className="mx-auto mb-3 h-1.5 w-10 rounded-full bg-slate-300 sm:hidden dark:bg-slate-700" />
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-xs font-semibold text-blue-600 dark:text-blue-400">
                    {pickerMode === 'swap'
                      ? `Replacing ${currentExercise.name}`
                      : `Add to ${draftMatchesProfile.title}`}
                  </p>
                  <h2
                    id="mid-workout-picker-title"
                    className="mt-0.5 max-w-full [overflow-wrap:anywhere] font-display text-xl font-bold text-slate-900 dark:text-white"
                  >
                    {pickerMode === 'swap' ? 'Swap Exercise' : 'Add Exercise'}
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => setPickerMode(null)}
                  aria-label="Close exercise picker"
                  className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>

              <div className="relative mt-4">
                <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <label htmlFor="picker-ex-search" className="sr-only">
                  Search replacement or extra movement
                </label>
                <input
                  id="picker-ex-search"
                  type="search"
                  value={pickerSearch}
                  onChange={(e) => setPickerSearch(e.target.value)}
                  placeholder="Search movement, muscle, or equipment..."
                  className="w-full min-h-[44px] rounded-xl border border-slate-200 bg-slate-50 pl-10 pr-3.5 text-base sm:text-sm text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                />
              </div>

              <div className="mt-2.5 flex gap-1.5 overflow-x-auto no-scrollbar pb-1">
                {['Codex Videos', 'All', 'Strength', 'Hypertrophy', 'Conditioning', 'Studio & Classes'].map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setPickerCategory(cat)}
                    className={`min-h-[44px] rounded-xl px-3 text-xs font-semibold whitespace-nowrap shrink-0 ${
                      pickerCategory === cat
                        ? 'bg-blue-600 text-white'
                        : 'border border-slate-200 bg-white text-slate-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                    }`}
                  >
                    {cat === 'Codex Videos' ? 'Video Demos' : cat}
                  </button>
                ))}
              </div>

              <div className="mt-3 max-h-[46dvh] space-y-2 overflow-y-auto pr-1">
                {pickerExercises.map((ex) => {
                  const hasClip = getExactExerciseClipId(ex.id) !== null;
                  const isCurrent = pickerMode === 'swap' && ex.id === currentExercise.id;
                  return (
                    <button
                      key={ex.id}
                      type="button"
                      disabled={isCurrent}
                      onClick={() => handlePickWorkoutExercise(ex)}
                      className="flex w-full min-h-[56px] items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-slate-50/70 px-3 py-2 text-left transition-colors hover:border-blue-500 hover:bg-blue-50/40 disabled:opacity-45 dark:border-slate-800 dark:bg-slate-900/60 dark:hover:border-blue-500"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="w-11 shrink-0">
                          <ExerciseMotionVisual
                            exercise={ex}
                            isPlaying={false}
                            availableClips={availableClips}
                            variant="thumb"
                          />
                        </div>
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold text-slate-900 dark:text-white">
                            {ex.name}
                          </p>
                          <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                            {ex.muscleGroup} · {ex.equipment}
                            {hasClip ? ' · Video' : ''}
                          </p>
                        </div>
                      </div>
                      <span className="shrink-0 text-xs font-semibold text-blue-600 dark:text-blue-400">
                        {isCurrent ? 'Active' : pickerMode === 'swap' ? 'Swap' : 'Add'}
                      </span>
                    </button>
                  );
                })}
                {pickerExercises.length === 0 && (
                  <p className="py-6 text-center text-xs text-slate-500 dark:text-slate-400">
                    No exercises match “{pickerSearch}”.
                  </p>
                )}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* COMPACT MID-WORKOUT COACH / PHYSIO ACTION CARD ([Apply] / [Keep Original]) */}
      <AnimatePresence>
        {activeCoachCard && (
          <motion.div
            key="coach-action-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={SHEET_BACKDROP_TRANSITION}
            className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/60 p-0 backdrop-blur-xs sm:items-center sm:p-4"
            role="dialog"
            aria-modal="true"
            aria-label={`${activeCoachCard.agent} suggestion`}
            onClick={(e) => {
              if (e.target === e.currentTarget) setActiveCoachCard(null);
            }}
          >
            <motion.div
              key="coach-action-card"
              initial={{ opacity: 0, y: 48, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 40, scale: 0.97 }}
              transition={SHEET_SPRING_TRANSITION}
              className="w-full max-w-md rounded-t-3xl border border-slate-200 bg-white p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom,0px))] shadow-2xl sm:rounded-3xl dark:border-slate-800 dark:bg-[#0F172A]"
            >
              <div className="mx-auto mb-3 h-1.5 w-10 rounded-full bg-slate-300 sm:hidden dark:bg-slate-700" />
              <div className="flex items-center gap-2 text-xs font-bold text-violet-700 dark:text-violet-300">
                {activeCoachCard.agent === 'Physio' ? (
                  <ShieldCheck className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                ) : (
                  <Sparkles className="h-4 w-4" />
                )}
                <span>{activeCoachCard.agent} Proposal</span>
              </div>
              <h3 className="mt-1.5 font-display text-lg font-bold text-slate-900 dark:text-white">
                {activeCoachCard.headline}
              </h3>
              <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                {activeCoachCard.detail}
              </p>

              <div className="mt-4 grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    setDismissedSuggestionIds((prev) => new Set(prev).add(activeCoachCard.id));
                    setActiveCoachCard(null);
                  }}
                  className="min-h-[48px] rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                >
                  Keep Original
                </button>
                <button
                  type="button"
                  onClick={() => handleApplyFloorSuggestion(activeCoachCard)}
                  className="min-h-[48px] rounded-xl bg-blue-600 text-xs font-bold text-white shadow-sm hover:bg-blue-700 active:scale-[0.98] transition-transform"
                >
                  {activeCoachCard.actionLabel}
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* CUSTOM PLATE & REPS KEYPAD SHEET (with RIR 1-4 quick pills; avoids OS keyboard covering set history) */}
      <PlateKeypadSheet
        open={keypadTarget !== null}
        mode={keypadTarget?.mode ?? 'weightKg'}
        label={
          keypadTarget
            ? `${keypadTarget.exercise.name} · Set #${keypadTarget.rowIndex + 1}`
            : ''
        }
        initialValue={keypadTarget?.value ?? 0}
        previousHint={keypadTarget?.previousHint}
        effort={
          keypadTarget && draftMatchesProfile
            ? (draftMatchesProfile.setsByExId[keypadTarget.exercise.id]?.[keypadTarget.rowIndex]
                ?.effort ?? 'Solid')
            : undefined
        }
        onEffortChange={(nextEffort) => {
          if (!keypadTarget) return;
          updateExerciseSetFields(keypadTarget.exercise, keypadTarget.rowIndex, {
            effort: nextEffort,
          });
        }}
        onApply={(val) => {
          if (!keypadTarget) return;
          updateExerciseSetFields(
            keypadTarget.exercise,
            keypadTarget.rowIndex,
            keypadTarget.mode === 'weightKg' ? { weightKg: val } : { reps: val },
          );
        }}
        onClose={() => setKeypadTarget(null)}
      />
    </div>
  );
};
