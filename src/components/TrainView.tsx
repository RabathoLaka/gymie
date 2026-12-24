import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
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
  Minus,
  Pause,
  Pencil,
  Play,
  Plus,
  QrCode,
  RotateCcw,
  Search,
  Shuffle,
  Sparkles,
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
import { buildIcsReminder, calculateVitalityAward, formatTimer } from '../utils/fitnessMath';
import {
  addExerciseToDraft,
  buildExercisePerformanceSummaries,
  buildInitialSetsForExercise,
  completeOrToggleSet,
  countDraftProgress,
  exerciseUnit,
  formatPerformance,
  measureSet,
  performanceKey,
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
  type ExercisePerformanceRecord,
} from '../utils/workoutSession';
import {
  cycleRestPreset,
  resolveExerciseRestSeconds,
  setExerciseRestPreference,
} from '../utils/exerciseCoaching';
import { getExactExerciseClipId } from '../utils/exerciseMedia';
import {
  CURATED_PROGRAM_TEMPLATES,
  type DiscoverProgramTemplate,
} from '../utils/tenaxAnalytics';
import { ExerciseFormModal } from './ExerciseFormModal';
import { ExerciseMotionVisual } from './ExerciseMotionVisual';
import { buildCircuit } from '../utils/dailyTraining';
import { SetEditor } from './SetEditor';
import { WorkoutReview } from './WorkoutReview';
import { MusicBar } from './MusicBar';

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
  onOpenClubPass: () => void;
  onCompleteRecovery: (workout: Omit<LoggedWorkout, 'id'>) => void;
  onApplyTemplateToDay?: (dayIndex: number, template: DiscoverProgramTemplate) => void;
  onNavigate: (tab: AppTab) => void;
}


const REST_SOUND_KEY = 'gymie_rest_sound_v1';
const EXERCISE_REST_PREFS_KEY = 'gymie_ex_rest_prefs_v1';

function preferredRest(exercise: ExerciseItem, prefs: Record<string, number>) {
  return resolveExerciseRestSeconds({ id: performanceKey(exercise), restSeconds: exercise.restSeconds }, prefs);
}

function getTodayWeekdayIndex(): number {
  const jsDay = new Date().getDay();
  return jsDay === 0 ? 6 : jsDay - 1;
}

function playRestCompleteCue() {
  try {
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (!prefersReduced && typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate([120, 60, 120]);
    }
    const AudioCtx =
      typeof window !== 'undefined'
        ? window.AudioContext ||
          (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
        : undefined;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;
    [587.33, 880].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + i * 0.14);
      gain.gain.setValueAtTime(0.001, now + i * 0.14);
      gain.gain.exponentialRampToValueAtTime(0.12, now + i * 0.14 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.14 + 0.18);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + i * 0.14);
      osc.stop(now + i * 0.14 + 0.2);
    });
    window.setTimeout(() => {
      ctx.close().catch(() => {});
    }, 600);
  } catch {
    // AudioContext may be unavailable or blocked before gesture
  }
}

const RECOVERY_MODALITIES = [
  { id: 'sauna', name: 'Dry Sauna', targetMin: 15, note: 'Post-strength heat exposure and relaxation.' },
  { id: 'steam', name: 'Eucalyptus Steam Room', targetMin: 12, note: 'Airway hydration after dry Highveld runs.' },
  {
    id: 'ice',
    name: 'Cold Plunge / Ice Bath',
    targetMin: 3,
    note: '3-minute cold reset (best kept separate from heavy hypertrophy if maximising muscle gain).',
  },
  { id: 'gun', name: 'Percussion Massage Gun', targetMin: 8, note: '90 s per quad, glute, calf & upper back.' },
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
  onOpenClubPass,
  onCompleteRecovery,
  onApplyTemplateToDay,
  onNavigate,
}) => {
  const [subTab, setSubTab] = useState<'player' | 'classes' | 'library' | 'recovery'>('player');
  const [routineTab, setRoutineTab] = useState<'my' | 'discover'>('my');
  const [storyThemeIdx, setStoryThemeIdx] = useState(0);
  const storyCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [review, setReview] = useState<'finish' | 'discard' | null>(null);
  const activeCardRef = useRef<HTMLElement>(null);
  const [savedSummary, setSavedSummary] = useState<CompletedWorkoutSummary | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [inspectExercise, setInspectExercise] = useState<ExerciseItem | null>(null);

  // Per-exercise remembered rest preferences
  const prefsKey = EXERCISE_REST_PREFS_KEY + '_' + profile.profileKey;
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
  const [categoryFilter, setCategoryFilter] = useState<string>('With video');
  const [showCustomForm, setShowCustomForm] = useState(false);
  const [customName, setCustomName] = useState('');
  const [customMuscle, setCustomMuscle] = useState('Full Body');
  const [customEquipment, setCustomEquipment] = useState('Dumbbells');
  const [customCategory, setCustomCategory] = useState<ExerciseItem['category']>('Strength');
  const [customCue, setCustomCue] = useState('');
  const [customError, setCustomError] = useState<string | null>(null);

  // Timetable brand filter
  const [clubFilter, setClubFilter] = useState<'All' | 'Virgin Active' | 'Planet Fitness'>('All');

  // Recovery Suite wall-clock timer
  const [activeRecoveryId, setActiveRecoveryId] = useState<string | null>(null);
  const [recoveryEndsAtMs, setRecoveryEndsAtMs] = useState<number | null>(null);

  // Mid-workout Swap / Add Movement sheet
  const [pickerMode, setPickerMode] = useState<'swap' | 'add' | null>(null);
  const [pickerSearch, setPickerSearch] = useState('');
  const [pickerCategory, setPickerCategory] = useState<string>('With video');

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
    if (!activeDraft && !recoveryEndsAtMs) return;
    const tick = () => setNowMs(Date.now());
    tick();
    const id = window.setInterval(tick, 1000);
    const onVisible = () => {
      if (document.visibilityState === 'visible') tick();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [activeDraft?.sessionId, recoveryEndsAtMs]);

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

  const currentExercise = draftMatchesProfile
    ? draftMatchesProfile.exercises[draftMatchesProfile.currentExIndex] ?? draftMatchesProfile.exercises[0]
    : null;

  useEffect(() => {
    if (subTab === 'player' && currentExercise) activeCardRef.current?.scrollIntoView({ block: 'start' });
  }, [subTab, currentExercise?.id, draftMatchesProfile?.sessionId]);

  const elapsedSec = draftMatchesProfile ? getElapsedSessionSeconds(draftMatchesProfile, nowMs) : 0;
  const restSecondsLeft = draftMatchesProfile ? getRestRemainingSeconds(draftMatchesProfile, nowMs) : 0;
  const progress = draftMatchesProfile
    ? countDraftProgress(draftMatchesProfile)
    : { completedSets: 0, totalSets: 0, totalVolumeKg: 0 };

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
      restSecondsLeft === 0 && draftMatchesProfile?.restEndsAtMs &&
      restSoundEnabled &&
      draftMatchesProfile &&
      draftMatchesProfile.pausedAtMs === null
    ) {
      playRestCompleteCue();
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
        (pickerCategory === 'With video'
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
    if (draftMatchesProfile) return;
    const resolved = day.exerciseIds
      .map((id) => exercises.find((e) => e.id === id))
      .filter((e): e is ExerciseItem => Boolean(e));
    onStartSession(
      day.title,
      resolved,
      day.dayIndex,
    );
    setReview(null);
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
        buildInitialSetsForExercise(exercise, lastPerformanceMap[exercise.id] ?? null);
      const nextRows = rows.map((row, idx) => (idx === index ? { ...measureSet(exercise, row), ...patch } : row));
      return {
        ...draft,
        setsByExId: { ...draft.setsByExId, [exercise.id]: nextRows },
        restEndsAtMs: patch.workEndsAtSec ? null : draft.restEndsAtMs,
        lastUndo: null,
        updatedAtMs: Date.now(),
      };
    });
  };

  const handleCompleteSetForExercise = (exercise: ExerciseItem, index: number, done: boolean) => {
    setReview(null);
    const ts = Date.now();
    setNowMs(ts);
    const rememberedRest = preferredRest(exercise, restPrefsByExId);
    onUpdateDraft((draft) =>
      completeOrToggleSet(draft, exercise, index, done, ts, rememberedRest),
    );
  };

  const handleCycleExerciseRest = (exercise: ExerciseItem) => {
    const currentRest = preferredRest(exercise, restPrefsByExId);
    const nextRest = cycleRestPreset(currentRest);
    setRestPrefsByExId((prev) => setExerciseRestPreference(prev, performanceKey(exercise), nextRest));
    setStatusNotice(`Rest for ${exercise.name} saved at ${formatTimer(nextRest)}.`);
  };

  const addSetRowForExercise = (exercise: ExerciseItem) => {
    const perf = lastPerformanceMap[exercise.id] ?? null;
    onUpdateDraft((draft) => {
      const rows = draft.setsByExId[exercise.id] ?? [];
      const last = rows[rows.length - 1] ?? buildInitialSetsForExercise(exercise, perf)[0];
      return {
        ...draft,
        lastUndo: null,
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
      restEndsAtMs: seconds > 0 ? (draft.pausedAtMs ?? ts) + seconds * 1000 : null,
      restDurationSec: seconds,
      updatedAtMs: ts,
    }));
  };

  const adjustRestTimer = (deltaSec: number) => {
    const nextSec = Math.max(0, restSecondsLeft + deltaSec);
    setRestTimer(nextSec);
  };

  const handleFinishSession = (durationMin: number) => {
    if (!draftMatchesProfile) return;
    const stats = countDraftProgress(draftMatchesProfile);
    const finishedAt = new Date();
    const completedAtIso = finishedAt.toISOString();
    const exerciseSummaries = buildExercisePerformanceSummaries(draftMatchesProfile, completedAtIso);
    const vitalityAwarded = calculateVitalityAward(
      durationMin,
      stats.completedSets >= 8 ? 'high' : stats.completedSets >= 4 ? 'moderate' : 'light',
    );
    const caloriesBurned = Math.round(durationMin * (stats.completedSets >= 8 ? 7.2 : 5.4));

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
        planDayIndex: draftMatchesProfile.dayIndex,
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

    setReview(null);
    setStoryThemeIdx(0);
    setSavedSummary(summary);
  };

  const launchTemplate = (tpl: DiscoverProgramTemplate) => {
    if (draftMatchesProfile) return;
    const resolved = tpl.exerciseIds
      .map((id) => exercises.find((e) => e.id === id))
      .filter((e): e is ExerciseItem => Boolean(e));
    onStartSession(tpl.title, resolved, null);
    setReview(null);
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
    ctx.font = '700 20px "Plus Jakarta Sans Variable", sans-serif';
    ctx.fillText(`GYMIE · ${profile.name.toUpperCase()} · SESSION COMPLETE`, 52, 86, 616);

    ctx.fillStyle = fgPrimary;
    ctx.font = '700 46px "Plus Jakarta Sans Variable", sans-serif';
    ctx.fillText(summary.title, 52, 158, 616);

    ctx.fillStyle = fgMuted;
    ctx.font = '500 22px "DM Sans Variable", sans-serif';
    ctx.fillText(formatShortTimestamp(summary.completedAtIso), 52, 200);

    const stats = [
      { label: 'DURATION', value: `${summary.durationMin} min` },
      { label: 'SETS LOGGED', value: `${summary.setsCompleted}` },
      { label: 'TOTAL VOLUME', value: `${summary.totalVolumeKg.toLocaleString()} kg` },
      { label: 'VITALITY EST.', value: `+${summary.vitalityAwarded} pts` },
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
      ctx.font = '600 17px "DM Sans Variable", sans-serif';
      ctx.fillText(s.label, x + 22, y + 42);

      ctx.fillStyle = fgPrimary;
      ctx.font = '700 34px "JetBrains Mono", monospace';
      ctx.fillText(s.value, x + 22, y + 96, 252);
    });

    if (summary.exerciseSummaries.length > 0) {
      ctx.fillStyle = fgAccent;
      ctx.font = '700 18px "Plus Jakarta Sans Variable", sans-serif';
      ctx.fillText('TOP WORKING SETS', 52, 608);

      summary.exerciseSummaries.slice(0, 5).forEach((rec, i) => {
        const y = 656 + i * 44;
        ctx.fillStyle = fgPrimary;
        ctx.font = '600 22px "DM Sans Variable", sans-serif';
        ctx.fillText(rec.exerciseName, 52, y, 332);

        ctx.fillStyle = fgMuted;
        ctx.font = '600 22px "JetBrains Mono", monospace';
        const val = formatPerformance(rec);
        ctx.textAlign = 'right';
        ctx.fillText(val, 668, y, 265);
        ctx.textAlign = 'left';
      });
    }

    ctx.fillStyle = fgMuted;
    ctx.font = '500 18px "DM Sans Variable", sans-serif';
    ctx.fillText('Gymie · Johannesburg', 52, 912);

    const a = document.createElement('a');
    a.href = canvas.toDataURL('image/png');
    a.download = `gymie-session-${summary.completedAtIso.slice(0, 10)}.png`;
    a.click();
  };

  const launchCircuit = (mode: 'warmup' | 'recovery') => {
    if (draftMatchesProfile) return;
    const movements = buildCircuit(mode, exercises);
    if (!movements.length) {
      setStatusNotice('Some movements are unavailable. Choose a movement from the library.');
      return;
    }
    onStartSession(mode === 'warmup' ? '5-Min Warm-Up & Activation' : '5-Min Recovery & Mobility', movements, null);
    setSubTab('player');
    setReview(null);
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
        (categoryFilter === 'With video'
          ? getExactExerciseClipId(ex.id) !== null
          : ex.category === categoryFilter);
      const q = searchQuery.trim().toLowerCase();
      const matchSearch =
        !q ||
        ex.name.toLowerCase().includes(q) ||
        ex.muscleGroup.toLowerCase().includes(q) ||
        ex.equipment.toLowerCase().includes(q);
      return matchCategory && matchSearch;
    });
  }, [exercisesWithCodexFirst, categoryFilter, searchQuery]);

  const filteredTimetable = CLUB_TIMETABLE.filter(
    (c) => clubFilter === 'All' || c.clubBrand === clubFilter,
  );

  return (
    <div className="space-y-4 sm:space-y-6">
      {/* Sub-navigation: Horizontal scroll on narrow phones, clean bar on tablet/desktop */}
      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <div
          className="flex gap-1 overflow-x-auto no-scrollbar rounded-2xl bg-slate-200/75 p-1 dark:bg-slate-900"
          role="tablist"
          aria-label="Train sections"
        >
          {(
            [
              ['player', draftMatchesProfile ? 'Active Workout' : 'Routines'],
              ['classes', 'Club Planner'],
              ['library', `Library (${exercises.length})`],
              ['recovery', 'Recovery'],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={subTab === key}
              onClick={() => setSubTab(key)}
              className={`min-h-[44px] rounded-xl px-3.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                subTab === key
                  ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-800 dark:text-white'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar">
          {!draftMatchesProfile && <>
          <button
            type="button"
            onClick={() => launchCircuit('warmup')}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50 px-3.5 text-xs font-semibold text-blue-700 hover:bg-blue-100 dark:border-blue-900/60 dark:bg-blue-950/40 dark:text-blue-300 whitespace-nowrap shrink-0"
          >
            <Flame className="h-3.5 w-3.5" />
            <span>5-Min Warm-Up</span>
          </button>
          <button
            type="button"
            onClick={() => launchCircuit('recovery')}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-violet-200 bg-violet-50 px-3.5 text-xs font-semibold text-violet-700 hover:bg-violet-100 dark:border-violet-900/60 dark:bg-violet-950/40 dark:text-violet-300 whitespace-nowrap shrink-0"
          >
            <Wind className="h-3.5 w-3.5" />
            <span>5-Min Recovery</span>
          </button>
          </>}
          <button
            type="button"
            onClick={onOpenClubPass}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
          >
            <QrCode className="h-3.5 w-3.5 text-violet-600 dark:text-violet-400" />
            <span>Club Pass</span>
          </button>
        </div>
      </div>

      {statusNotice && (
        <div
          role="status"
          className="flex items-center justify-between gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-medium text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-300"
        >
          <span>{statusNotice}</span>
          <button
            type="button"
            onClick={() => setStatusNotice(null)}
            aria-label="Dismiss notice"
            className="flex h-8 w-8 items-center justify-center rounded-lg text-emerald-700 hover:bg-emerald-100 dark:text-emerald-300 dark:hover:bg-emerald-900/50"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* TAB A: TALKTOGYM-INSPIRED ROUTINES LAUNCHER & ACTIVE WORKOUT STACK */}
      {subTab === 'player' && (
        <>
          {!draftMatchesProfile || !currentExercise ? (
            <div className="space-y-5">
              {/* Tenax Screen 5 Segmented Switch: My Weekly Split | Discover Templates */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div
                  role="tablist"
                  aria-label="Routine browser"
                  className="inline-flex rounded-2xl bg-slate-200/75 p-1 dark:bg-slate-900"
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={routineTab === 'my'}
                    onClick={() => setRoutineTab('my')}
                    className={`min-h-[44px] rounded-xl px-4 text-xs font-semibold transition-colors ${
                      routineTab === 'my'
                        ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-800 dark:text-white'
                        : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                    }`}
                  >
                    My Weekly Split
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={routineTab === 'discover'}
                    onClick={() => setRoutineTab('discover')}
                    className={`inline-flex min-h-[44px] items-center gap-1.5 rounded-xl px-4 text-xs font-semibold transition-colors ${
                      routineTab === 'discover'
                        ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-800 dark:text-white'
                        : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                    }`}
                  >
                    <Sparkles className="h-3.5 w-3.5 text-violet-600 dark:text-violet-400" />
                    <span>Discover ({CURATED_PROGRAM_TEMPLATES.length})</span>
                  </button>
                </div>

                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {codexCount} exercise videos · choose a routine to start
                </p>
              </div>

              {routineTab === 'my' ? (
                <>
                  {/* 7-Day Weekday Strip */}
                  <div className="rounded-3xl border border-slate-200 bg-white p-3.5 sm:p-4 dark:border-slate-800 dark:bg-[#111827]">
                    <div
                      className="grid grid-cols-7 gap-1 sm:gap-2"
                      role="tablist"
                      aria-label="Weekly routine days"
                    >
                      {weeklyPlan.map((day) => {
                        const isSelected = day.dayIndex === selectedDayIdx;
                        const isToday = day.dayIndex === todayWeekdayIdx;
                        return (
                          <button
                            key={day.dayIndex}
                            type="button"
                            role="tab"
                            aria-selected={isSelected}
                            aria-label={isToday ? day.dayName + ", today" : day.dayName}
                            onClick={() => onSelectDay?.(day.dayIndex)}
                            className={`flex min-h-[54px] flex-col items-center justify-center gap-1.5 rounded-2xl px-1 py-2 transition-colors ${
                              isSelected
                                ? 'bg-blue-50/90 text-blue-700 dark:bg-blue-950/45 dark:text-blue-300'
                                : 'text-slate-500 hover:bg-slate-50 dark:text-slate-400 dark:hover:bg-slate-900'
                            }`}
                          >
                            <span
                              className={`text-[11px] font-semibold sm:text-xs ${
                                isToday
                                  ? 'text-blue-600 dark:text-blue-400'
                                  : isSelected
                                    ? 'text-slate-900 dark:text-white'
                                    : ''
                              }`}
                            >
                              {isToday ? 'Today' : day.shortDay}
                            </span>
                            <span
                              className={`h-1.5 w-6 rounded-full transition-colors ${
                                isSelected
                                  ? 'bg-blue-600 dark:bg-blue-400'
                                  : isToday
                                    ? 'bg-violet-500/80'
                                    : 'bg-slate-200 dark:bg-slate-800'
                              }`}
                            />
                          </button>
                        );
                      })}
                    </div>

                    {/* Selected Day Primary Launch Bar */}
                    <div className="mt-3.5 flex flex-col gap-3 border-t border-slate-100 pt-3.5 sm:flex-row sm:items-center sm:justify-between dark:border-slate-800">
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-blue-600 dark:text-blue-400">
                          {profile.name} · {scheduledDay.dayName} · {scheduledDay.exerciseIds.length} exercises ·{' '}
                          <span className="font-mono-num">{scheduledDay.durationMin} min</span>
                        </p>
                        <h1 className="mt-0.5 font-display text-xl font-bold text-slate-900 sm:text-2xl dark:text-white">
                          {scheduledDay.title}
                        </h1>
                        <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                          {scheduledDay.focus} · Every set saves locally and resumes after reload or screen lock.
                        </p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        {onEditPlanDay && (
                          <button
                            type="button"
                            onClick={() => onEditPlanDay(scheduledDay.dayIndex)}
                            className="inline-flex min-h-[46px] items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 text-xs font-semibold text-slate-700 hover:border-blue-400 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                            <span>Edit</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => startPlanDay(scheduledDay)}
                          className="inline-flex min-h-[46px] flex-1 sm:flex-initial items-center justify-center gap-2 rounded-xl bg-blue-600 px-5 text-sm font-semibold text-white hover:bg-blue-700 transition-colors"
                        >
                          <Play className="h-4 w-4" />
                          <span>Start Session</span>
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* Tenax Screen 5 Routine Cards with 4-Column Codex 1:1 Video Preview Strip */}
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                    {weeklyPlan.map((day) => {
                      const previewExercises = day.exerciseIds
                        .map((id) => exercises.find((e) => e.id === id))
                        .filter((e): e is ExerciseItem => Boolean(e))
                        .slice(0, 4);
                      const isToday = day.dayIndex === todayWeekdayIdx;
                      const isSelected = day.dayIndex === selectedDayIdx;

                      return (
                        <div
                          key={day.dayIndex}
                          className={`group flex flex-col justify-between overflow-hidden rounded-3xl border p-4 transition-all ${
                            isSelected
                              ? 'border-blue-600 bg-gradient-to-b from-[#0E162B] via-[#10182E] to-[#0B1020] text-white shadow-md dark:border-blue-500'
                              : 'border-slate-200 bg-white text-slate-900 hover:border-blue-400 dark:border-slate-800 dark:bg-[#111827] dark:text-white'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <p
                                className={`text-[11px] font-semibold ${
                                  isToday
                                    ? isSelected
                                      ? 'text-blue-300'
                                      : 'text-blue-600 dark:text-blue-400'
                                    : isSelected
                                      ? 'text-slate-300'
                                      : 'text-slate-500 dark:text-slate-400'
                                }`}
                              >
                                {isToday ? `Today · ${day.shortDay}` : day.dayName} ·{' '}
                                <span className="font-mono-num">{day.exerciseIds.length} exercises</span> ·{' '}
                                <span className="font-mono-num">{day.durationMin} min</span>
                              </p>
                              <h2
                                className={`mt-1 font-display text-base font-bold leading-snug ${
                                  isSelected ? 'text-white' : 'text-slate-900 dark:text-white'
                                }`}
                              >
                                {day.title}
                              </h2>
                              <p
                                className={`mt-0.5 line-clamp-1 text-xs ${
                                  isSelected ? 'text-slate-300' : 'text-slate-500 dark:text-slate-400'
                                }`}
                              >
                                {day.focus}
                              </p>
                            </div>
                            {onEditPlanDay && (
                              <button
                                type="button"
                                onClick={() => onEditPlanDay(day.dayIndex)}
                                aria-label={`Edit ${day.dayName} split`}
                                className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl transition-colors ${
                                  isSelected
                                    ? 'bg-white/10 text-slate-200 hover:bg-white/20'
                                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300'
                                }`}
                              >
                                <Pencil className="h-3.5 w-3.5" />
                              </button>
                            )}
                          </div>

                          {/* 4-Column Codex 1:1 Video Strip */}
                          <div className="my-3.5 grid grid-cols-4 gap-1.5">
                            {previewExercises.map((ex) => (
                              <div key={ex.id} className="min-w-0">
                                <ExerciseMotionVisual
                                  exercise={ex}
                                  isPlaying={isSelected}
                                  availableClips={availableClips}
                                  variant="thumb"
                                />
                                <p
                                  className={`mt-1 truncate text-[10px] font-medium ${
                                    isSelected ? 'text-slate-300' : 'text-slate-500 dark:text-slate-400'
                                  }`}
                                >
                                  {ex.name}
                                </p>
                              </div>
                            ))}
                          </div>

                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                onSelectDay?.(day.dayIndex);
                                startPlanDay(day);
                              }}
                              className={`flex flex-1 min-h-[44px] items-center justify-center gap-1.5 rounded-xl text-xs font-semibold transition-colors ${
                                isSelected
                                  ? 'bg-blue-600 text-white hover:bg-blue-500'
                                  : 'bg-slate-100 text-slate-900 hover:bg-blue-600 hover:text-white dark:bg-slate-800 dark:text-white dark:hover:bg-blue-600'
                              }`}
                            >
                              <Play className="h-3.5 w-3.5" />
                              <span>Start {day.shortDay}</span>
                            </button>
                          </div>
                        </div>
                      );
                    })}

                    {/* Quick Action Tile: Build Custom / Library */}
                    <div className="flex flex-col justify-between rounded-3xl border border-dashed border-slate-300 bg-slate-50/70 p-4 dark:border-slate-700 dark:bg-slate-900/50">
                      <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-violet-100 text-violet-700 dark:bg-violet-950/60 dark:text-violet-300">
                        <Plus className="h-5 w-5" />
                      </div>
                      <div className="mt-4">
                        <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
                          Build Custom Session
                        </h2>
                        <p className="mt-1 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                          Browse all {codexCount} exercise videos or switch to Discover for curated splits.
                        </p>
                      </div>
                      <div className="mt-3 space-y-2">
                        <button
                          type="button"
                          onClick={() => setSubTab('library')}
                          className="flex w-full min-h-[44px] items-center justify-center gap-1.5 rounded-xl bg-violet-700 px-3 text-xs font-semibold text-white hover:bg-violet-800"
                        >
                          <Dumbbell className="h-3.5 w-3.5" />
                          <span>Browse Library</span>
                        </button>
                        {onEditPlanDay && (
                          <button
                            type="button"
                            onClick={() => onEditPlanDay(selectedDayIdx)}
                            className="flex w-full min-h-[44px] items-center justify-center rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:border-blue-400 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
                          >
                            Edit {scheduledDay.shortDay} Split
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                </>
              ) : (
                /* Tenax Screen 5: Discover Curated Templates with 4-Column Codex Video Strip */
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
              )}
            </div>
          ) : (
            <div className="space-y-4">
              {/* FLOATING STICKY WORKOUT & AUTO-REST BAR (stays visible while scrolling exercises) */}
              <div className="sticky top-[calc(3.5rem+env(safe-area-inset-top,0px))] z-20 rounded-2xl border border-slate-200 bg-white/95 px-3.5 py-2.5 shadow-sm backdrop-blur-md sm:top-[calc(4rem+env(safe-area-inset-top,0px))] dark:border-slate-800 dark:bg-[#111827]/95">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="hidden sm:inline-flex h-2.5 w-2.5 shrink-0 rounded-full bg-emerald-500" />
                    <div className="min-w-0">
                      <p className="truncate text-xs font-bold text-slate-900 sm:text-sm dark:text-white">
                        {draftMatchesProfile.title}
                      </p>
                      <p className="font-mono-num text-[11px] text-slate-500 dark:text-slate-400">
                        {draftMatchesProfile.pausedAtMs !== null ? 'Paused · ' : ''}
                        {elapsedSec >= 3600 ? Math.floor(elapsedSec / 3600) + ':' + formatTimer(elapsedSec % 3600) : formatTimer(elapsedSec)} · {progress.completedSets}/{progress.totalSets}
                        <span className="hidden min-[420px]:inline"> sets · {progress.totalVolumeKg.toLocaleString()} kg</span>
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    {draftMatchesProfile.lastUndo && (
                      <>
                        <span className="sr-only" role="status">{draftMatchesProfile.lastUndo.label}</span>
                        <button type="button" title={draftMatchesProfile.lastUndo.label}
                          onClick={() => onUpdateDraft((d) => undoLastWorkoutAction(d, Date.now()))}
                          className="inline-flex min-h-11 min-w-11 flex-col items-center justify-center rounded-xl text-[11px] font-semibold text-blue-700 dark:text-blue-300">
                          <RotateCcw className="h-4 w-4" />
                          <span>Undo</span>
                        </button>
                      </>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        const time = Date.now();
                        setNowMs(time);
                        onUpdateDraft((d) => toggleDraftPause(d, time));
                      }}
                      aria-label={draftMatchesProfile.pausedAtMs !== null ? 'Resume timer' : 'Pause timer'}
                      className="flex h-11 w-11 items-center justify-center rounded-xl border border-slate-200 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                    >
                      {draftMatchesProfile.pausedAtMs !== null ? (
                        <Play className="h-4 w-4 text-blue-600 dark:text-blue-400" />
                      ) : (
                        <Pause className="h-4 w-4" />
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => setReview('finish')}
                      className="min-h-[44px] rounded-xl bg-blue-600 px-3.5 text-xs font-semibold text-white hover:bg-blue-700 whitespace-nowrap"
                    >
                      Finish
                    </button>
                  </div>
                </div>

                {/* Live Rest Controls Drawer (only expands while rest countdown is active) */}
                {restSecondsLeft > 0 && (
                  <div className="mt-1 flex flex-wrap items-center justify-between gap-1 border-t border-slate-100 pt-1 dark:border-slate-800">
                    <span className="text-xs font-semibold text-violet-700 dark:text-violet-300">
                      <span className="sr-only min-[370px]:not-sr-only">Rest · </span>
                      <span className="font-mono-num">{formatTimer(restSecondsLeft)}</span>
                    </span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setRestSoundEnabled((v) => !v)}
                        aria-label={restSoundEnabled ? 'Mute rest chime' : 'Enable rest chime'}
                        className="flex h-11 w-11 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
                      >
                        {restSoundEnabled ? (
                          <Volume2 className="h-3.5 w-3.5 text-violet-600 dark:text-violet-400" />
                        ) : (
                          <VolumeX className="h-3.5 w-3.5" />
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => adjustRestTimer(-15)}
                        className="min-h-11 min-w-11 rounded-lg border border-violet-200 bg-violet-50 px-1.5 font-mono-num text-xs font-semibold text-violet-800 dark:border-violet-800 dark:bg-violet-950/40 dark:text-violet-200"
                      >
                        -15s
                      </button>
                      <button
                        type="button"
                        onClick={() => adjustRestTimer(15)}
                        className="min-h-11 min-w-11 rounded-lg border border-violet-200 bg-violet-50 px-1.5 font-mono-num text-xs font-semibold text-violet-800 dark:border-violet-800 dark:bg-violet-950/40 dark:text-violet-200"
                      >
                        +15s
                      </button>
                      <button
                        type="button"
                        onClick={() => setRestTimer(0)}
                        className="min-h-11 min-w-11 rounded-lg bg-slate-900 px-2 text-xs font-semibold text-white dark:bg-slate-700"
                      >
                        Skip
                      </button>
                    </div>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 lg:items-start">
                {/* MAIN WORKOUT ACCORDION STACK (TalkToGym-inspired) */}
                <div className="space-y-3 lg:col-span-8">
                  {draftMatchesProfile.exercises.map((item, exIdx) => {
                    const isExpanded = exIdx === draftMatchesProfile.currentExIndex;
                    const rows = (
                      draftMatchesProfile.setsByExId[item.id] ??
                      buildInitialSetsForExercise(item, lastPerformanceMap[performanceKey(item)] ?? null)
                    ).map(row => measureSet(item, row));
                    const doneCount = rows.filter((r) => r.done).length;
                    const allDone = rows.length > 0 && doneCount === rows.length;
                    const savedPerf = lastPerformanceMap[performanceKey(item)];
                    const mismatched = (savedPerf?.durationSec && exerciseUnit(item) !== 'durationSec') ||
                      (savedPerf?.distanceM && exerciseUnit(item) !== 'distanceM');
                    const exPerf = savedPerf && !mismatched ? measureSet(item, savedPerf) : null;
                    const rememberedRest = preferredRest(item, restPrefsByExId);
                    const activeRowIdx = findActiveSetIndex(rows);
                    const activeRow = rows[activeRowIdx] ?? null;


                    // COLLAPSED EXERCISE ROW (matches TalkToGym lower cards)
                    if (!isExpanded) {
                      return (
                        <div
                          key={`${item.id}-${exIdx}`}
                          className="flex items-center gap-2 rounded-2xl border border-slate-200 bg-white p-3 transition-colors hover:border-blue-400 dark:border-slate-800 dark:bg-[#111827] dark:hover:border-blue-500"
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
                                {doneCount}/{rows.length} done · {activeRow && formatPerformance(activeRow)}
                              </p>
                            </div>
                            <ChevronDown className="h-4 w-4 shrink-0 text-slate-400" />
                          </button>

                          {draftMatchesProfile.exercises.length > 1 && doneCount === 0 && (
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

                    // EXPANDED ACTIVE EXERCISE CARD (Demo FIRST -> Last Performance -> Set-by-Set Table)
                    return (
                      <article
                        key={`${item.id}-${exIdx}`}
                        ref={activeCardRef}
                        data-testid="active-exercise-card"
                        className="min-w-0 scroll-mt-[calc(12rem+env(safe-area-inset-top,0px))] rounded-3xl border-2 border-blue-600/85 bg-white p-3 shadow-sm sm:p-5 dark:border-blue-500/80 dark:bg-[#111827]"
                      >
                        {/* 1. EXERCISE HEADER */}
                        <div className="flex flex-col sm:flex-row items-start justify-between gap-2">
                          <div className="min-w-0 flex-1 [overflow-wrap:anywhere]">
                            <p className="text-xs font-medium text-blue-600 dark:text-blue-400">
                              Movement {exIdx + 1} of {draftMatchesProfile.exercises.length} · {item.muscleGroup} ·{' '}
                              {item.equipment}
                            </p>
                            <h1 className="mt-0.5 font-display text-xl font-bold text-slate-900 sm:text-2xl dark:text-white">
                              {item.name}
                            </h1>
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            {/* Remembered Per-Exercise Rest Selector */}
                            <button
                              type="button"
                              onClick={() => handleCycleExerciseRest(item)}
                              aria-label={`Rest timer for ${item.name}: ${formatTimer(rememberedRest)}. Tap to adjust and remember.`}
                              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-violet-200 bg-violet-50 px-3 font-mono-num text-xs font-bold text-violet-800 hover:bg-violet-100 dark:border-violet-800 dark:bg-violet-950/45 dark:text-violet-200"
                            >
                              <Timer className="h-3.5 w-3.5" />
                              <span>{formatTimer(rememberedRest)}</span>
                            </button>

                            <button
                              type="button"
                              onClick={() => {
                                setPickerCategory('With video');
                                setPickerSearch('');
                                setPickerMode(doneCount ? 'add' : 'swap');
                              }}
                              aria-label={doneCount ? 'Add another exercise and keep completed sets' : `Swap ${item.name}`}
                              className="flex h-11 w-11 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-slate-700 hover:border-blue-400 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                            >
                              {doneCount ? <Plus className="h-4 w-4" /> : <ArrowLeftRight className="h-4 w-4" />}
                            </button>

                            <span
                              aria-label={`${doneCount} of ${rows.length} sets completed`}
                              className={`flex h-11 w-11 items-center justify-center rounded-full border-2 font-mono-num text-xs font-bold ${
                                allDone
                                  ? 'border-emerald-500 bg-emerald-500 text-white'
                                  : 'border-blue-600/35 text-blue-700 dark:border-blue-400/40 dark:text-blue-300'
                              }`}
                            >
                              {allDone ? <Check className="h-5 w-5" /> : `${doneCount}/${rows.length}`}
                            </span>
                          </div>
                        </div>

                        {/* 2. CODEX 1:1 VIDEO DEMONSTRATION — EXPLICITLY BEFORE "First logged session..." */}
                        <div
                          data-testid="exercise-demo-section"
                          className="mt-4 grid grid-cols-1 gap-3.5 rounded-2xl border border-slate-200 bg-slate-50/70 p-3.5 sm:grid-cols-12 sm:items-center dark:border-slate-800 dark:bg-slate-900/55"
                        >
                          <div className="sm:col-span-5">
                            <ExerciseMotionVisual
                              exercise={item}
                              isPlaying={draftMatchesProfile.pausedAtMs === null && !inspectExercise && !review && !pickerMode}
                              availableClips={availableClips}
                              variant="card"
                              onInspect={() => setInspectExercise(item)}
                            />
                          </div>
                          <div className="sm:col-span-7 flex flex-col justify-between gap-3">
                            <div>
                              <p className="text-xs font-semibold text-slate-900 dark:text-white">
                                Exercise Demonstration · Target {item.defaultSets} × {item.defaultReps}
                              </p>
                              <p className="mt-1 text-xs leading-relaxed text-slate-600 sm:text-sm dark:text-slate-300">
                                {item.cue}
                              </p>
                            </div>
                            <div className="flex flex-wrap items-center gap-2">
                              <button
                                type="button"
                                onClick={() => setInspectExercise(item)}
                                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 text-xs font-semibold text-white hover:bg-blue-600 dark:bg-slate-800 dark:hover:bg-blue-600"
                              >
                                <Eye className="h-3.5 w-3.5" />
                                <span>Form & Mistakes</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => setRestTimer(rememberedRest)}
                                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:border-violet-400 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
                              >
                                <Hourglass className="h-3.5 w-3.5 text-violet-600 dark:text-violet-400" />
                                <span>Start {rememberedRest}s Rest</span>
                              </button>
                            </div>
                          </div>
                        </div>

                        {/* 3. LAST PERFORMANCE / FIRST LOGGED SESSION SECTION (DIRECTLY AFTER DEMONSTRATION) */}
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
                                  {formatPerformance(exPerf)}
                                </strong>{' '}
                                · {exPerf.effort} ({formatShortTimestamp(exPerf.loggedAtIso)})
                              </span>
                            ) : (
                              <span>
                                First session for this movement. Enter {exerciseUnit(item) === 'durationSec' ? 'seconds' : exerciseUnit(item) === 'distanceM' ? 'metres and load' : 'reps and load'} and choose your effort.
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
                                  durationSec: exPerf.durationSec,
                                  distanceM: exPerf.distanceM,
                                  workEndsAtSec: undefined,
                                  effort: exPerf.effort,
                                })
                              }
                              className="min-h-[44px] rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-blue-600 hover:border-blue-500 dark:border-slate-700 dark:bg-slate-950 dark:text-blue-400"
                            >
                              Use {formatPerformance(exPerf)}
                            </button>
                          )}
                        </div>

                        <SetEditor
                          exercise={item}
                          rows={rows}
                          previous={exPerf}
                          paused={draftMatchesProfile.pausedAtMs !== null}
                          elapsedSec={elapsedSec}
                          update={(index, patch) => updateExerciseSetFields(item, index, patch)}
                          complete={(index, done) => handleCompleteSetForExercise(item, index, done)}
                          restSeconds={rememberedRest}
                          cycleRest={() => handleCycleExerciseRest(item)}
                        />

                        {/* 6. CARD FOOTER: + Add set | Remove last | Next Movement / Finish */}
                        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3.5 dark:border-slate-800">
                          <div className="flex flex-wrap items-center gap-2">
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
                              disabled={rows.length <= 1 || rows.at(-1)?.done}
                              onClick={() => removeLastSetRowForExercise(item)}
                              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-slate-200 px-3 text-xs font-semibold text-slate-600 hover:border-rose-300 hover:text-rose-600 disabled:opacity-40 dark:border-slate-700 dark:text-slate-300 dark:hover:text-rose-400"
                            >
                              <Minus className="h-3.5 w-3.5" />
                              <span>Remove last</span>
                            </button>
                          </div>

                          {exIdx < draftMatchesProfile.exercises.length - 1 ? (
                            <button
                              type="button"
                              onClick={() =>
                                onUpdateDraft((d) => ({
                                  ...d,
                                  currentExIndex: Math.min(d.exercises.length - 1, exIdx + 1),
                                  updatedAtMs: Date.now(),
                                }))
                              }
                              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-blue-600 px-4 text-xs font-semibold text-white hover:bg-blue-700"
                            >
                              <span>Next Movement</span>
                              <ArrowRight className="h-3.5 w-3.5" />
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setReview('finish')}
                              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-emerald-600 px-4 text-xs font-semibold text-white hover:bg-emerald-700"
                            >
                              <CheckCircle2 className="h-4 w-4" />
                              <span>Finish &amp; Save</span>
                            </button>
                          )}
                        </div>
                      </article>
                    );
                  })}

                  {/* Stack Footer: + Add Exercise + Finish + Discard */}
                  <div className="flex flex-wrap items-center justify-between gap-2.5 pt-1">
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setPickerCategory('With video');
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
                        onClick={() => setReview('discard')}
                        className="min-h-[46px] rounded-xl px-3 text-xs font-medium text-slate-500 hover:text-rose-600 dark:text-slate-400 dark:hover:text-rose-400"
                      >
                        Discard
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={() => setReview('finish')}
                      className="min-h-[48px] flex-1 sm:flex-initial rounded-xl bg-blue-600 px-5 text-sm font-semibold text-white hover:bg-blue-700 transition-colors whitespace-nowrap"
                    >
                      Finish &amp; Log Workout
                    </button>
                  </div>
                </div>

                {/* RIGHT COLUMN ON TABLET/DESKTOP: Session Stats, Quick Rest & Music */}
                <aside className="space-y-4 lg:col-span-4 lg:sticky lg:top-36">
                  <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#111827]">
                    <div className="flex items-center justify-between">
                      <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                        Quick Rest Presets
                      </p>
                      <button
                        type="button"
                        onClick={() => setRestSoundEnabled((v) => !v)}
                        aria-label={restSoundEnabled ? 'Mute rest chime' : 'Enable rest chime'}
                        className="inline-flex min-h-[36px] items-center gap-1 rounded-lg px-2 text-xs font-medium text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
                      >
                        {restSoundEnabled ? (
                          <Volume2 className="h-3.5 w-3.5 text-violet-600 dark:text-violet-400" />
                        ) : (
                          <VolumeX className="h-3.5 w-3.5" />
                        )}
                        <span>{restSoundEnabled ? 'Chime On' : 'Muted'}</span>
                      </button>
                    </div>
                    <div className="mt-2.5 grid grid-cols-4 gap-1.5">
                      {[45, 60, 90, 120].map((sec) => (
                        <button
                          key={sec}
                          type="button"
                          onClick={() => setRestTimer(sec)}
                          className="min-h-[44px] rounded-xl border border-slate-200 bg-slate-50 font-mono-num text-xs font-semibold text-slate-700 hover:border-violet-500 hover:text-violet-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                        >
                          {sec}s
                        </button>
                      ))}
                    </div>
                    <div className="mt-4 grid grid-cols-2 gap-2.5 border-t border-slate-100 pt-3.5 dark:border-slate-800">
                      <div>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">Completed Sets</p>
                        <p className="mt-0.5 font-mono-num text-lg font-bold text-slate-900 dark:text-white">
                          {progress.completedSets}/{progress.totalSets}
                        </p>
                      </div>
                      <div>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">Volume Moved</p>
                        <p className="mt-0.5 font-mono-num text-lg font-bold text-blue-600 dark:text-blue-400">
                          {progress.totalVolumeKg.toLocaleString()} kg
                        </p>
                      </div>
                    </div>
                  </div>

                  <MusicBar />
                </aside>
              </div>
            </div>
          )}
        </>
      )}

      {/* TAB B: HONEST 8-DAY PERSONAL CLUB CLASS PLANNER */}
      {subTab === 'classes' && (
        <section className="rounded-3xl border border-slate-200 bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-[#111827]">
          <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
            <div>
              <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white">
                8-Day Personal Club Class Planner
              </h2>
              <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                Plan your week and export Apple Calendar reminders.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex flex-wrap gap-1 rounded-xl bg-slate-100 p-1 dark:bg-slate-900">
                {(['All', 'Virgin Active', 'Planet Fitness'] as const).map((brand) => (
                  <button
                    key={brand}
                    type="button"
                    onClick={() => setClubFilter(brand)}
                    className={`min-h-[44px] rounded-lg px-3 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                      clubFilter === brand
                        ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-800 dark:text-white'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    {brand}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={onOpenClubPass}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-violet-700 px-4 text-xs font-semibold text-white hover:bg-violet-800 whitespace-nowrap shrink-0"
              >
                <QrCode className="h-4 w-4" />
                <span>Club Pass</span>
              </button>
            </div>
          </div>

          <div className="mt-4 rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-xs leading-relaxed text-slate-600 dark:border-slate-800 dark:bg-slate-900/60 dark:text-slate-300">
            <strong>Personal planner only:</strong> Gymie is not connected to live Virgin Active or Planet Fitness booking systems. Reserve your official spot inside your club’s app, then mark it below as <em>Planned</em>, <em>Booked in Club App</em>, or <em>Waitlisted</em>.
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

          <div className="flex gap-1.5 overflow-x-auto no-scrollbar pb-1">
            {[
              'With video',
              'All',
              'Strength',
              'Hypertrophy',
              'Virgin Active',
              'Warm-Up',
              'Stretch',
              'Elemental Fire',
              'Elemental Wind',
              'Elemental Earth',
              'Elemental Water',
            ].map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategoryFilter(cat)}
                className={`min-h-[44px] rounded-xl px-3.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  categoryFilter === cat
                    ? 'bg-slate-900 text-white dark:bg-blue-600'
                    : 'border border-slate-200 bg-white text-slate-600 hover:border-blue-400 dark:border-slate-800 dark:bg-[#111827] dark:text-slate-300'
                }`}
              >
                {cat === 'With video' ? `With video (${codexCount})` : cat}
              </button>
            ))}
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
                  <option value="Virgin Active">Virgin Active</option>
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
                          {ex.category} · {ex.equipment}
                          {hasExactClip ? ' · Video' : ''}
                          {ex.isCustom ? ' · Custom' : ''}
                        </p>
                        <h3 className="mt-0.5 text-sm font-bold text-slate-900 sm:text-base dark:text-white">
                          {ex.name}
                        </h3>
                        <p className="mt-0.5 text-xs font-medium text-blue-600 dark:text-blue-400">
                          {ex.muscleGroup}
                        </p>
                      </div>
                    </div>

                    <p className="mt-2.5 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                      {ex.cue}
                    </p>
                    {prev && (
                      <p className="mt-2 font-mono-num text-[11px] font-semibold text-violet-700 dark:text-violet-400">
                        Last: {formatPerformance(measureSet(ex, prev))} ({prev.effort})
                      </p>
                    )}

                    <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3 dark:border-slate-800">
                      <button
                        type="button"
                        onClick={() => setInspectExercise(ex)}
                        className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-slate-200 px-3 text-xs font-semibold text-slate-700 hover:border-blue-400 dark:border-slate-700 dark:text-slate-200"
                      >
                        <Eye className="h-3.5 w-3.5" />
                        <span>Inspect</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          if (draftMatchesProfile) {
                            onUpdateDraft(d => addExerciseToDraft(d, ex, lastPerformanceMap[ex.id]));
                          } else {
                            onStartSession(ex.name, [ex], null);
                          }
                          setSubTab('player');
                        }}
                        className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 text-xs font-semibold text-white hover:bg-blue-600 dark:bg-blue-600 dark:hover:bg-blue-700"
                      >
                        <Play className="h-3.5 w-3.5" />
                        <span>{draftMatchesProfile ? 'Add to workout' : 'Launch'}</span>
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
                Wall-clock timers for Sauna, Steam Room, Cold Plunge, and Massage Gun sessions.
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
              return (
                <div
                  key={mod.id}
                  className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-slate-50/60 p-5 dark:border-slate-800 dark:bg-slate-900/50"
                >
                  <div>
                    <p className="text-xs font-mono-num text-violet-700 dark:text-violet-400">
                      Recommended · {mod.targetMin} min
                    </p>
                    <h3 className="mt-1 text-base font-bold text-slate-900 dark:text-white">
                      {mod.name}
                    </h3>
                    <p className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                      {mod.note}
                    </p>
                  </div>
                  <div className="mt-4 flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setActiveRecoveryId(mod.id);
                        setRecoveryEndsAtMs(Date.now() + mod.targetMin * 60 * 1000);
                      }}
                      className="min-h-[44px] rounded-xl bg-violet-700 px-4 text-xs font-semibold text-white hover:bg-violet-800"
                    >
                      {running ? 'Restart Timer' : `Start ${mod.targetMin} m Timer`}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const now = new Date();
                        onCompleteRecovery({
                          profileKey: profile.profileKey,
                          title: `Recovery: ${mod.name}`,
                          category: 'Recovery',
                          durationMin: mod.targetMin,
                          caloriesBurned: mod.targetMin * 3,
                          totalVolumeKg: 0,
                          setsCompleted: 1,
                          vitalityAwarded: calculateVitalityAward(mod.targetMin, 'light'),
                          notes: mod.note,
                          loggedDate: getLocalIsoDate(now),
                          loggedAtIso: now.toISOString(),
                        });
                        setStatusNotice(
                          `Saved ${mod.name} (${mod.targetMin} min) at ${formatShortTimestamp(now.toISOString())}.`,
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

      {draftMatchesProfile && review && (
        <WorkoutReview draft={draftMatchesProfile} mode={review} close={() => setReview(null)}
          save={handleFinishSession} discard={() => { setReview(null); onDiscardDraft(); }} />
      )}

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
                    { label: 'Est. Vitality', value: `+${savedSummary.vitalityAwarded} pts` },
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
                      <p className="mt-0.5 font-mono-num text-base sm:text-lg break-words font-bold">{tile.value}</p>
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
                          <span className="break-words font-medium">{rec.exerciseName}</span>
                          <span className="font-mono-num shrink-0 max-w-[55%] text-right font-semibold">
                            {formatPerformance(rec)} · {rec.effort}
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

      {/* MID-WORKOUT SWAP / ADD MOVEMENT SHEET */}
      {pickerMode && draftMatchesProfile && currentExercise && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/75 p-0 backdrop-blur-sm sm:items-center sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="mid-workout-picker-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) setPickerMode(null);
          }}
        >
          <div className="w-full max-w-lg max-h-[90dvh] overflow-y-auto overscroll-contain rounded-t-3xl border border-slate-200 bg-white p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom,0px))] shadow-2xl sm:rounded-3xl sm:p-6 dark:border-slate-800 dark:bg-[#111827]">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-xs font-semibold text-blue-600 dark:text-blue-400">
                  {pickerMode === 'swap'
                    ? `Replacing ${currentExercise.name}`
                    : `Add to ${draftMatchesProfile.title}`}
                </p>
                <h2
                  id="mid-workout-picker-title"
                  className="mt-0.5 font-display text-xl font-bold text-slate-900 dark:text-white"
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
              {['With video', 'All', 'Strength', 'Hypertrophy', 'Virgin Active'].map((cat) => (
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
                  {cat}
                </button>
              ))}
            </div>

            <div className="mt-3 max-h-[46dvh] space-y-2 overflow-y-auto pr-1">
              {pickerExercises.map((ex) => {
                const hasClip = getExactExerciseClipId(ex.id) !== null;
                const isCurrent = draftMatchesProfile?.exercises.some(item => item.id === ex.id);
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
                      {isCurrent ? 'In workout' : pickerMode === 'swap' ? 'Swap' : 'Add'}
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
          </div>
        </div>
      )}
    </div>
  );
};
