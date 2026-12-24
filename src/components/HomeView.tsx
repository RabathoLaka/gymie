import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  Check,
  ChevronDown,
  ChevronUp,
  Compass,
  Pencil,
  Play,
  QrCode,
  RefreshCw,
  RotateCcw,
  Send,
  SlidersHorizontal,
  Sparkles,
  TrendingUp,
  UserCheck,
  X,
} from 'lucide-react';
import { BRAND_ASSETS, COACH_AGENTS } from '../data/gymieData';
import { authFetch } from '../lib/firebase';
import type {
  AppTab,
  CoachAgent,
  HouseholdProfile,
  JournalArticle,
  LoggedWorkout,
  ProfileKey,
  WorkoutPlanDay,
} from '../types/gymie';
import { formatTimer, getEvidenceNutritionSummary } from '../utils/fitnessMath';
import {
  computeWorkingWeightSuggestions,
  countThisWeekLoggedWeekdayIndices,
} from '../utils/tenaxAnalytics';
import {
  countDraftProgress,
  getElapsedSessionSeconds,
  type ActiveWorkoutDraft,
  type ExercisePerformanceRecord,
} from '../utils/workoutSession';
import { useOnlineStatus } from '../hooks/usePWAInstall';

interface HomeViewProps {
  profile: HouseholdProfile;
  profiles: Record<ProfileKey, HouseholdProfile>;
  activeProfileKey: ProfileKey;
  onSelectProfile: (key: ProfileKey) => void;
  dailyTraining?: React.ReactNode;
  showFirstRunCard: boolean;
  onQuickSelectDeviceOwner: (key: ProfileKey) => void;
  onOpenFirstRunSetup: () => void;
  onDismissFirstRun: () => void;
  weeklyPlan: WorkoutPlanDay[];
  selectedDayIdx: number;
  onSelectDay: (idx: number) => void;
  onEditPlanDay: (dayIndex: number) => void;
  onRefreshPlan: () => void;
  onStartDayWorkout: (day: WorkoutPlanDay) => void;
  activeDraft: ActiveWorkoutDraft | null;
  onResumeWorkout: () => void;
  onOpenClubPass: () => void;
  onNavigate: (tab: AppTab) => void;
  articles: JournalArticle[];
  onReplaceArticle: (article: JournalArticle) => void;
  todayCalories: number;
  todayProtein: number;
  isSignedIn: boolean;
  workouts?: LoggedWorkout[];
  exerciseHistory?: Record<string, ExercisePerformanceRecord>;
  onApplyWeightTarget?: (exerciseId: string, nextKg: number) => void;
}

const OFFLINE_COACH_REPLIES: Record<string, string> = {
  thabo:
    'Add 2.5 kg to your top barbell or dumbbell sets once you hit the top of your rep range at Solid effort (RPE 7–8) across all working sets. Rest 90–120 seconds on compounds.',
  lerato:
    'For a 15-minute Highveld finisher at 1,753 m: 5 rounds of 40 s work / 20 s rest alternating Kettlebell Thrusters, Sled or Squat Jumps, and Plank Shoulder Taps. Pace round 1 at 80% so rounds 4–5 stay sharp.',
  maya:
    'After Klipriviersberg or Melville Koppies: spend 60 s per side on 90/90 Hip Switches, Couch Quad Release, and Wall Calf Holds, then finish with 2 minutes of slow nasal exhales.',
  ndlovu:
    'Anchor each meal around 30–45 g lean SA protein (grilled chicken, hake, ostrich, eggs, Greek yoghurt, or 60 g lean biltong), add fibrous veg and whole-food carbs around training, and aim for 2.5–3 L water daily.',
  hub:
    'Keep one clear daily habit: start today’s planned session, log your real kg, reps and effort, and pair 3–4 strength sessions with 2 Johannesburg Zone 2 walks or hikes.',
};

export const HomeView: React.FC<HomeViewProps> = ({
  profile,
  profiles,
  activeProfileKey,
  onSelectProfile,
  dailyTraining,
  showFirstRunCard,
  onQuickSelectDeviceOwner,
  onOpenFirstRunSetup,
  onDismissFirstRun,
  weeklyPlan,
  selectedDayIdx,
  onSelectDay,
  onEditPlanDay,
  onRefreshPlan,
  onStartDayWorkout,
  activeDraft,
  onResumeWorkout,
  onOpenClubPass,
  onNavigate,
  articles,
  onReplaceArticle,
  todayCalories,
  todayProtein,
  isSignedIn,
  workouts = [],
  exerciseHistory = {},
  onApplyWeightTarget,
}) => {
  const isOnline = useOnlineStatus();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [drawerTab, setDrawerTab] = useState<'coaches' | 'journal'>('coaches');
  const [selectedCoachId, setSelectedCoachId] = useState<CoachAgent['id'] | 'hub'>('thabo');
  const [question, setQuestion] = useState('');
  const [coachReply, setCoachReply] = useState<string | null>(null);
  const [coachNotice, setCoachNotice] = useState<string | null>(null);
  const [coachError, setCoachError] = useState<string | null>(null);
  const [coachLoading, setCoachLoading] = useState(false);

  const [activeCategory, setActiveCategory] = useState<JournalArticle['category']>('smoothies');
  const [refreshingArticle, setRefreshingArticle] = useState(false);
  const [journalError, setJournalError] = useState<string | null>(null);

  // Track 1-tap working-weight progression updates with instant Undo (Tenax Screen 6)
  const [appliedUndo, setAppliedUndo] = useState<{
    exerciseId: string;
    exerciseName: string;
    previousKg: number;
    nextKg: number;
  } | null>(null);

  const activeDay = weeklyPlan[selectedDayIdx] ?? weeklyPlan[0];
  const draftForProfile =
    activeDraft && activeDraft.profileKey === profile.profileKey ? activeDraft : null;
  const draftStats = draftForProfile ? countDraftProgress(draftForProfile) : null;
  const draftElapsed = draftForProfile ? getElapsedSessionSeconds(draftForProfile) : 0;

  const profileWorkouts = useMemo(
    () => workouts.filter((w) => w.profileKey === profile.profileKey),
    [workouts, profile.profileKey],
  );
  const loggedWeekdaySet = useMemo(
    () => countThisWeekLoggedWeekdayIndices(profileWorkouts),
    [profileWorkouts],
  );
  const suggestions = useMemo(
    () => computeWorkingWeightSuggestions(exerciseHistory),
    [exerciseHistory],
  );
  const topLoggedLifts = useMemo(
    () =>
      Object.values(exerciseHistory)
        .filter((r) => r.weightKg > 0)
        .sort((a, b) => Date.parse(b.loggedAtIso) - Date.parse(a.loggedAtIso))
        .slice(0, 4),
    [exerciseHistory],
  );

  const vitalityPct = Math.min(
    100,
    Math.round((profile.vitalityPoints / Math.max(1, profile.vitalityGoal)) * 100),
  );
  const ringCircumference = 2 * Math.PI * 44;
  const ringOffset = ringCircumference * (1 - vitalityPct / 100);

  const selectedCoach = COACH_AGENTS.find((c) => c.id === selectedCoachId);
  const currentArticle = articles.find((a) => a.category === activeCategory) ?? articles[0];
  const nutritionGuide = getEvidenceNutritionSummary({
    targetCalories: profile.targetCalories,
    targetProtein: profile.targetProtein,
    goal: profile.goal,
  });

  const askCoach = async (promptText: string) => {
    const trimmed = promptText.trim();
    if (!trimmed) {
      setCoachError('Type a question or tap one of the quick coaching prompts below.');
      return;
    }

    setCoachError(null);
    setCoachNotice(null);

    if (!isOnline) {
      setCoachNotice('Offline — showing built-in South African coaching guide.');
      setCoachReply(OFFLINE_COACH_REPLIES[selectedCoachId] ?? OFFLINE_COACH_REPLIES.hub);
      return;
    }

    if (!isSignedIn) {
      setCoachNotice(
        'This device is using the saved coaching guide. Live AI needs a connected household server.',
      );
      setCoachReply(OFFLINE_COACH_REPLIES[selectedCoachId] ?? OFFLINE_COACH_REPLIES.hub);
      return;
    }

    setCoachLoading(true);
    setCoachReply(null);

    try {
      const res = await authFetch('/api/ai/coach', {
        method: 'POST',
        body: JSON.stringify({
          coachId: selectedCoachId,
          question: trimmed,
          profileName: profile.name,
          goal: profile.goal,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setCoachError(data.error || 'Could not reach AI Coach right now.');
      } else {
        setCoachReply(data.answer);
        setQuestion('');
      }
    } catch {
      setCoachError('Network issue reaching Gymie AI Coach. Check your connection and try again.');
    } finally {
      setCoachLoading(false);
    }
  };

  const handleRefreshJournal = async () => {
    setJournalError(null);
    if (!isOnline) {
      setJournalError('You are offline — reconnect to generate a fresh journal edition.');
      return;
    }
    if (!isSignedIn) {
      setJournalError(
        'Sign in with an authorised household account under Progress > Settings to refresh journal articles with AI.',
      );
      return;
    }
    setRefreshingArticle(true);
    try {
      const res = await authFetch('/api/ai/refresh-journal', {
        method: 'POST',
        body: JSON.stringify({ category: activeCategory }),
      });
      const data = await res.json();
      if (!res.ok) {
        setJournalError(data.error || 'Unable to generate a fresh edition right now.');
      } else {
        onReplaceArticle({
          ...data,
          category: activeCategory,
          categoryLabel: currentArticle.categoryLabel,
        });
      }
    } catch {
      setJournalError('Network error refreshing Weekly Coach Journal.');
    } finally {
      setRefreshingArticle(false);
    }
  };

  const plannedDays = weeklyPlan.length;

  return (
    <div className="space-y-6 sm:space-y-8">
      {/* Non-blocking 30-second first-run personalisation card */}
      {showFirstRunCard && (
        <section
          aria-label="Personalise this device"
          className="rounded-3xl border border-blue-200 bg-blue-50/75 p-4 sm:p-5 dark:border-blue-900/60 dark:bg-blue-950/25"
        >
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-xs font-semibold text-blue-700 dark:text-blue-400">
                Quick Setup · Saved Locally on This Device
              </p>
              <h2 className="mt-0.5 font-display text-base font-bold text-slate-900 sm:text-lg dark:text-white">
                Who trains on this phone or iPad?
              </h2>
            </div>
            <button
              type="button"
              onClick={onDismissFirstRun}
              aria-label="Dismiss device setup banner"
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-slate-500 hover:bg-white/70 dark:text-slate-400 dark:hover:bg-slate-800"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            {(['male', 'female'] as const).map((key) => (
              <button
                key={key}
                type="button"
                onClick={() => onQuickSelectDeviceOwner(key)}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-white px-4 text-xs font-semibold text-slate-900 shadow-sm hover:text-blue-700 dark:bg-slate-900 dark:text-white"
              >
                <UserCheck className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
                <span>I’m {profiles[key].name}</span>
              </button>
            ))}
            <button
              type="button"
              onClick={onOpenFirstRunSetup}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-blue-600 px-4 text-xs font-semibold text-white hover:bg-blue-700"
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              <span>Personalise (30s)</span>
            </button>
          </div>
        </section>
      )}

      {/* Top Row: Clean Editorial Greeting + Household Partner Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            {profile.clubBranch} · {profile.goal}
          </p>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl dark:text-white">
            Today
          </h1>
        </div>

        <div className="flex items-center gap-2">
          <div
            className="inline-flex items-center rounded-full bg-slate-200/75 p-1 dark:bg-slate-900"
            role="group"
            aria-label="Switch household partner"
          >
            {(['male', 'female'] as const).map((key) => (
              <button
                key={key}
                type="button"
                aria-pressed={activeProfileKey === key}
                onClick={() => onSelectProfile(key)}
                className={`min-h-[44px] rounded-full px-3.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                  activeProfileKey === key
                    ? 'bg-slate-900 text-white shadow-sm dark:bg-blue-600'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                }`}
              >
                {profiles[key].name}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={onOpenClubPass}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3.5 text-xs font-semibold text-slate-700 hover:border-blue-400 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 whitespace-nowrap"
          >
            <QrCode className="h-3.5 w-3.5 text-violet-600 dark:text-violet-400" />
            <span className="hidden sm:inline">Club Pass</span>
          </button>
        </div>
      </div>

      {/* TENAX-INSPIRED OBSIDIAN PLAN HERO + JOHANNESBURG STUDIO PHOTO */}
      <section className="grid grid-cols-1 gap-4 md:grid-cols-12 md:items-stretch lg:gap-6">
        <div className="flex flex-col justify-between rounded-3xl bg-[#0B1020] p-5 text-white shadow-sm sm:p-7 md:col-span-7 dark:border dark:border-slate-800">
          <div>
            <p className="font-mono-num text-[11px] font-semibold tracking-wider text-blue-300 uppercase">
              Your Plan · {loggedWeekdaySet.size} / {plannedDays} Sessions This Week
            </p>
            <h2 className="mt-2 font-display text-2xl font-bold tracking-tight text-white sm:text-3xl">
              {draftForProfile ? draftForProfile.title : activeDay.title}
            </h2>
            <p className="mt-2 max-w-xl text-xs leading-relaxed text-slate-300 sm:text-sm">
              {draftForProfile && draftStats ? (
                <>
                  Session in progress ·{' '}
                  <span className="font-mono-num font-semibold text-blue-300">
                    {draftStats.completedSets}/{draftStats.totalSets} sets
                  </span>{' '}
                  · <span className="font-mono-num">{formatTimer(draftElapsed)}</span> elapsed.
                </>
              ) : (
                <>
                  {activeDay.dayName} · {activeDay.focus} ·{' '}
                  <span className="font-mono-num">{activeDay.exerciseIds.length} exercises</span> ·{' '}
                  <span className="font-mono-num">~{activeDay.durationMin} min</span>
                </>
              )}
            </p>

            {/* 7-Segment Interactive Progress Strip (Tenax Screen 1) */}
            <div
              className="mt-5 grid grid-cols-7 gap-1.5"
              role="tablist"
              aria-label="Weekly split progress"
            >
              {weeklyPlan.map((day, idx) => {
                const isSelected = idx === selectedDayIdx;
                const isDone = loggedWeekdaySet.has(day.dayIndex);
                return (
                  <button
                    key={day.dayIndex}
                    type="button"
                    role="tab"
                    aria-selected={isSelected}
                    aria-label={`${day.dayName}: ${day.title}`}
                    onClick={() => onSelectDay(idx)}
                    className="group flex flex-col items-center gap-1.5 py-1 text-left"
                  >
                    <span
                      className={`h-1.5 w-full rounded-full transition-colors ${
                        isSelected
                          ? 'bg-white'
                          : isDone
                            ? 'bg-emerald-400'
                            : 'bg-white/20 group-hover:bg-white/40'
                      }`}
                    />
                    <span
                      className={`font-mono-num text-[10px] font-semibold ${
                        isSelected
                          ? 'text-white'
                          : isDone
                            ? 'text-emerald-300'
                            : 'text-slate-400'
                      }`}
                    >
                      {day.shortDay}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-white/10 pt-4">
            <p className="text-xs text-slate-300">
              {activeDay.programTag} ·{' '}
              <span className="font-mono-num text-white">{activeDay.durationMin} min</span>
            </p>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => onNavigate('trails')}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-white/20 px-4 text-xs font-semibold text-slate-200 hover:bg-white/10 whitespace-nowrap"
              >
                <Compass className="h-3.5 w-3.5 text-blue-300" />
                <span>Trails</span>
              </button>
              {draftForProfile ? (
                <button
                  type="button"
                  onClick={onResumeWorkout}
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full bg-white px-5 text-xs font-bold text-slate-950 hover:bg-blue-50 transition-colors whitespace-nowrap"
                >
                  <Play className="h-3.5 w-3.5 fill-current" />
                  <span>Resume Session</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => onStartDayWorkout(activeDay)}
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full bg-white px-5 text-xs font-bold text-slate-950 hover:bg-blue-50 transition-colors whitespace-nowrap"
                >
                  <Play className="h-3.5 w-3.5 fill-current" />
                  <span>Start {activeDay.shortDay}</span>
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Preserved Gymie Photography Card */}
        <div className="relative min-h-[200px] sm:min-h-[230px] overflow-hidden rounded-3xl border border-slate-200 dark:border-slate-800 md:col-span-5">
          <img
            src={BRAND_ASSETS.virtualStudio}
            alt="Athletic couple training together in a sunlit Johannesburg strength studio"
            referrerPolicy="no-referrer"
            className="h-full w-full object-cover"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-slate-950/85 via-slate-950/25 to-transparent" />
          <div className="absolute bottom-4 left-4 right-4 flex items-end justify-between gap-3 text-white sm:bottom-5 sm:left-5 sm:right-5">
            <div className="min-w-0">
              <p className="text-xs font-medium text-blue-200">Your goal</p>
              <p className="mt-0.5 text-sm font-semibold leading-snug sm:text-base">
                {profile.name} · {profile.goal}
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('train')}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full bg-white/15 px-3.5 py-2 text-xs font-semibold text-white backdrop-blur-md hover:bg-white/25 whitespace-nowrap shrink-0"
            >
              <span>Routines</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </section>

      {!draftForProfile && dailyTraining}

      {/* TENAX-INSPIRED 2-COLUMN CORE: THIS WEEK'S SESSIONS CHECKLIST + WORKING WEIGHTS */}
      <section className="grid grid-cols-1 gap-5 md:grid-cols-12 md:items-start">
        {/* Left: This Week's Sessions Checklist (Tenax Screen 1) */}
        <div className="rounded-3xl border border-slate-200 bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-[#111827] md:col-span-7">
          <div className="flex items-center justify-between gap-2">
            <p className="font-mono-num text-[11px] font-semibold tracking-wider text-slate-500 uppercase dark:text-slate-400">
              This week’s sessions
            </p>
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              {profile.name}’s Split
            </span>
          </div>

          <ul className="mt-3 divide-y divide-slate-100 dark:divide-slate-800">
            {weeklyPlan.map((day, idx) => {
              const isSelected = idx === selectedDayIdx;
              const isDone = loggedWeekdaySet.has(day.dayIndex);
              return (
                <li key={day.dayIndex} className="flex items-center justify-between gap-3 py-3">
                  <button
                    type="button"
                    onClick={() => onSelectDay(idx)}
                    className="flex flex-1 min-w-0 items-center gap-3 text-left"
                  >
                    <span
                      className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full border-2 transition-colors ${
                        isDone
                          ? 'border-emerald-500 bg-emerald-500 text-white'
                          : isSelected
                            ? 'border-blue-600 bg-blue-50 text-blue-600 dark:border-blue-400 dark:bg-blue-950/40 dark:text-blue-400'
                            : 'border-slate-300 dark:border-slate-700'
                      }`}
                    >
                      {isDone && <Check className="h-3.5 w-3.5" />}
                    </span>
                    <div className="min-w-0">
                      <p
                        className={`truncate text-sm font-bold ${
                          isSelected
                            ? 'text-blue-600 dark:text-blue-400'
                            : 'text-slate-900 dark:text-white'
                        }`}
                      >
                        {day.shortDay} — {day.title}
                      </p>
                      <p className="mt-0.5 font-mono-num text-xs text-slate-500 dark:text-slate-400">
                        {day.exerciseIds.length} exercises · ~{day.durationMin} min
                        {day.isRecovery ? ' · Recovery' : ''}
                      </p>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      onSelectDay(idx);
                      onStartDayWorkout(day);
                    }}
                    aria-label={`Start ${day.dayName} ${day.title}`}
                    className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full transition-colors ${
                      isSelected
                        ? 'bg-slate-900 text-white hover:bg-blue-600 dark:bg-blue-600 dark:hover:bg-blue-500'
                        : 'bg-slate-100 text-slate-600 hover:bg-blue-600 hover:text-white dark:bg-slate-800 dark:text-slate-300'
                    }`}
                  >
                    <Play className="h-3.5 w-3.5 fill-current" />
                  </button>
                </li>
              );
            })}
          </ul>

          <div className="mt-4 grid grid-cols-2 gap-2.5 pt-2">
            <button
              type="button"
              onClick={onRefreshPlan}
              className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-full border border-slate-300 bg-white px-4 text-xs font-semibold text-slate-800 hover:border-blue-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
            >
              <RefreshCw className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
              <span>Rotate Week</span>
            </button>
            <button
              type="button"
              onClick={() => onEditPlanDay(activeDay.dayIndex)}
              className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-full border border-slate-300 bg-white px-4 text-xs font-semibold text-slate-800 hover:border-blue-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
            >
              <Pencil className="h-3.5 w-3.5 text-violet-600 dark:text-violet-400" />
              <span>Edit {activeDay.shortDay}</span>
            </button>
          </div>
          <div className="mt-3 text-center">
            <button
              type="button"
              onClick={() => onNavigate('train')}
              className="min-h-[44px] px-3 text-xs font-semibold text-slate-500 underline underline-offset-4 hover:text-blue-600 dark:text-slate-400 dark:hover:text-blue-400"
            >
              Open in Train tab
            </button>
          </div>
        </div>

        {/* Right: Working Weights & Progressive Overload Suggestions (Tenax Screen 6) */}
        <div className="space-y-4 md:col-span-5">
          <div className="rounded-3xl border border-slate-200 bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-[#111827]">
            <div className="flex items-center justify-between gap-2">
              <p className="font-mono-num text-[11px] font-semibold tracking-wider text-slate-500 uppercase dark:text-slate-400">
                Working weights
              </p>
              <TrendingUp className="h-4 w-4 text-blue-600 dark:text-blue-400" />
            </div>

            {topLoggedLifts.length === 0 ? (
              <div className="mt-3 rounded-2xl border border-dashed border-slate-200 bg-slate-50/70 p-4 text-xs leading-relaxed text-slate-500 dark:border-slate-800 dark:bg-slate-900/50 dark:text-slate-400">
                Clean slate for {profile.name}. Log your first strength session to track real working weights and unlock automatic +2.5 kg progression suggestions.
              </div>
            ) : (
              <div className="mt-3 grid grid-cols-2 gap-2.5 md:grid-cols-1 lg:grid-cols-2">
                {topLoggedLifts.map((rec) => (
                  <div
                    key={rec.exerciseId}
                    className="rounded-2xl border border-slate-100 bg-slate-50/80 p-3.5 dark:border-slate-800 dark:bg-slate-900/60"
                  >
                    <p className="truncate text-xs font-medium text-slate-500 dark:text-slate-400">
                      {rec.exerciseName}
                    </p>
                    <p className="mt-1 font-mono-num text-lg font-bold text-slate-900 dark:text-white">
                      {rec.weightKg} kg
                    </p>
                    <p className="mt-0.5 font-mono-num text-[11px] text-blue-600 dark:text-blue-400">
                      {rec.reps ? rec.reps + " reps · " : ""}{rec.effort}
                      {rec.targetKg && <span className="block">Next {rec.targetKg} kg</span>}
                    </p>
                  </div>
                ))}
              </div>
            )}

            {/* Suggested Overload Adjustments (Tenax Screen 6) */}
            {suggestions.length > 0 && (
              <div className="mt-4 border-t border-slate-100 pt-4 dark:border-slate-800">
                <p className="font-mono-num text-[11px] font-semibold tracking-wider text-slate-500 uppercase dark:text-slate-400">
                  Suggested adjustments
                </p>
                <div className="mt-2.5 space-y-2.5">
                  {suggestions.map((item) => {
                    const alreadyApplied =
                      exerciseHistory[item.exerciseId]?.targetKg === item.suggestedKg;
                    return (
                      <div
                        key={item.exerciseId}
                        className="flex items-center justify-between gap-2 rounded-2xl bg-slate-50 px-3.5 py-2.5 dark:bg-slate-900/70"
                      >
                        <div className="min-w-0">
                          <p className="truncate text-xs font-bold text-slate-900 dark:text-white">
                            {item.exerciseName}
                          </p>
                          <p className="mt-0.5 font-mono-num text-xs text-slate-500 dark:text-slate-400">
                            {item.currentKg} kg →{' '}
                            <strong className="text-emerald-600 dark:text-emerald-400">
                              {item.suggestedKg} kg
                            </strong>
                          </p>
                        </div>
                        {onApplyWeightTarget && (
                          <button
                            type="button"
                            disabled={alreadyApplied}
                            onClick={() => {
                              onApplyWeightTarget(item.exerciseId, item.suggestedKg);
                              setAppliedUndo({
                                exerciseId: item.exerciseId,
                                exerciseName: item.exerciseName,
                                previousKg: item.currentKg,
                                nextKg: item.suggestedKg,
                              });
                            }}
                            className={`min-h-[44px] shrink-0 rounded-full px-3.5 text-xs font-semibold transition-colors ${
                              alreadyApplied
                                ? 'bg-slate-200 text-slate-500 dark:bg-slate-800 dark:text-slate-400'
                                : 'bg-emerald-600 text-white hover:bg-emerald-700'
                            }`}
                          >
                            {alreadyApplied ? 'Applied' : 'Apply'}
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {appliedUndo && onApplyWeightTarget && (
              <div
                role="status"
                className="mt-3 flex items-center justify-between gap-2 rounded-2xl bg-slate-900 px-3.5 py-2 text-xs text-white dark:bg-slate-800"
              >
                <span className="truncate font-medium">
                  {appliedUndo.exerciseName} target → {appliedUndo.nextKg} kg
                </span>
                <button
                  type="button"
                  onClick={() => {
                    onApplyWeightTarget(appliedUndo.exerciseId, appliedUndo.previousKg);
                    setAppliedUndo(null);
                  }}
                  className="inline-flex min-h-[36px] shrink-0 items-center gap-1 font-semibold text-blue-300 hover:text-white"
                >
                  <RotateCcw className="h-3 w-3" />
                  <span>Undo</span>
                </button>
              </div>
            )}
          </div>

          {/* Compact Honest Metrics Grid */}
          <div className="grid grid-cols-2 gap-3">
            <div className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#111827]">
              <div className="relative flex h-14 w-14 shrink-0 items-center justify-center">
                <svg
                  className="h-full w-full -rotate-90"
                  viewBox="0 0 100 100"
                  aria-label={`Vitality Active Points ${vitalityPct} percent`}
                >
                  <circle
                    cx="50"
                    cy="50"
                    r="44"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="9"
                    className="text-slate-200 dark:text-slate-800"
                  />
                  <circle
                    cx="50"
                    cy="50"
                    r="44"
                    fill="none"
                    stroke="#2563EB"
                    strokeWidth="9"
                    strokeLinecap="round"
                    strokeDasharray={ringCircumference}
                    strokeDashoffset={ringOffset}
                  />
                </svg>
                <span className="absolute font-mono-num text-[11px] font-bold text-slate-900 dark:text-white">
                  {vitalityPct}%
                </span>
              </div>
              <div className="min-w-0">
                <p className="text-[11px] text-slate-500 dark:text-slate-400">Vitality (7d)</p>
                <p className="font-mono-num text-sm font-bold text-slate-900 dark:text-white">
                  {profile.vitalityPoints}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => onNavigate('fuel')}
              className="flex flex-col justify-center rounded-2xl border border-slate-200 bg-white p-4 text-left hover:border-blue-400 dark:border-slate-800 dark:bg-[#111827]"
            >
              <p className="text-[11px] text-slate-500 dark:text-slate-400">Today’s Fuel</p>
              <p className="mt-0.5 font-mono-num text-base font-bold text-slate-900 dark:text-white">
                {todayCalories}{' '}
                <span className="text-[11px] font-normal text-slate-500">kcal</span>
              </p>
              <p className="font-mono-num text-[11px] font-semibold text-blue-600 dark:text-blue-400">
                {todayProtein} g / {profile.targetProtein} g P
              </p>
            </button>

            <button
              type="button"
              onClick={() => onNavigate('progress')}
              className="flex flex-col justify-center rounded-2xl border border-slate-200 bg-white p-4 text-left hover:border-blue-400 dark:border-slate-800 dark:bg-[#111827]"
            >
              <p className="text-[11px] text-slate-500 dark:text-slate-400">7-Day Sessions</p>
              <p className="mt-0.5 font-mono-num text-base font-bold text-slate-900 dark:text-white">
                {profile.weeklyWorkouts}
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                {profile.streakDays > 0 ? `${profile.streakDays} d streak` : 'No streak yet'}
              </p>
            </button>

            <button
              type="button"
              onClick={() => onNavigate('trails')}
              className="flex flex-col justify-center rounded-2xl border border-slate-200 bg-white p-4 text-left hover:border-blue-400 dark:border-slate-800 dark:bg-[#111827]"
            >
              <p className="text-[11px] text-slate-500 dark:text-slate-400">7-Day Trails</p>
              <p className="mt-0.5 font-mono-num text-base font-bold text-slate-900 dark:text-white">
                {profile.weeklyKm.toFixed(1)} km
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">Johannesburg</p>
            </button>
          </div>
        </div>
      </section>

      {/* Collapsible Coaching & Weekly Journal Drawer — keeps Today crisp while preserving both full suites 1 tap away */}
      <section className="rounded-3xl border border-slate-200 bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-[#111827]">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <button
            type="button"
            aria-expanded={drawerOpen}
            onClick={() => setDrawerOpen((v) => !v)}
            className="flex min-h-[44px] flex-1 items-center justify-between gap-3 text-left"
          >
            <div className="flex items-start gap-3">
              <BookOpen className="mt-0.5 h-5 w-5 text-violet-600 dark:text-violet-400 shrink-0" />
              <div>
                <h2 className="font-display text-lg font-bold text-slate-900 sm:text-xl dark:text-white">
                  Coaches &amp; Weekly Journal
                </h2>
                <p className="mt-0.5 text-xs text-slate-500 sm:text-sm dark:text-slate-400">
                  4 specialist SA coaches · Johannesburg smoothies, nutrition evidence, gear &amp; trails.
                </p>
              </div>
            </div>
            <span className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300">
              {drawerOpen ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
            </span>
          </button>
        </div>

        {!drawerOpen && (
          <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3 dark:border-slate-800">
            <button
              type="button"
              onClick={() => {
                setDrawerTab('coaches');
                setDrawerOpen(true);
              }}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 px-4 text-xs font-semibold text-slate-700 hover:border-blue-400 hover:text-blue-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
            >
              <UserCheck className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
              <span>Ask 4 Coaches</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setDrawerTab('journal');
                setDrawerOpen(true);
              }}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 px-4 text-xs font-semibold text-slate-700 hover:border-violet-400 hover:text-violet-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
            >
              <BookOpen className="h-3.5 w-3.5 text-violet-600 dark:text-violet-400" />
              <span>Read Weekly Journal · {currentArticle.categoryLabel}</span>
            </button>
          </div>
        )}

        {drawerOpen && (
          <div className="mt-4 border-t border-slate-200 pt-5 dark:border-slate-800">
            <div
              className="inline-flex gap-1 rounded-2xl bg-slate-100 p-1 dark:bg-slate-900"
              role="tablist"
              aria-label="Coaching and Journal sections"
            >
              <button
                type="button"
                role="tab"
                aria-selected={drawerTab === 'coaches'}
                onClick={() => setDrawerTab('coaches')}
                className={`min-h-[44px] rounded-xl px-4 text-xs font-semibold transition-colors ${
                  drawerTab === 'coaches'
                    ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-800 dark:text-white'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                Coaches &amp; Q&amp;A Hub (4)
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={drawerTab === 'journal'}
                onClick={() => setDrawerTab('journal')}
                className={`min-h-[44px] rounded-xl px-4 text-xs font-semibold transition-colors ${
                  drawerTab === 'journal'
                    ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-800 dark:text-white'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                Weekly Coach Journal
              </button>
            </div>

            {drawerTab === 'coaches' && (
              <div className="mt-5">
                <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
                  <p className="text-xs text-slate-500 sm:text-sm dark:text-slate-400">
                    Evidence-based South African training, conditioning, mobility, and sports nutrition.
                  </p>
                  <div className="flex items-center gap-1 overflow-x-auto no-scrollbar rounded-xl bg-slate-100 p-1 dark:bg-slate-900">
                    <button
                      type="button"
                      onClick={() => setSelectedCoachId('hub')}
                      className={`min-h-[44px] rounded-lg px-3 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                        selectedCoachId === 'hub'
                          ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-800 dark:text-white'
                          : 'text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      Main Hub
                    </button>
                    {COACH_AGENTS.map((coach) => (
                      <button
                        key={coach.id}
                        type="button"
                        onClick={() => setSelectedCoachId(coach.id)}
                        className={`min-h-[44px] rounded-lg px-3 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                          selectedCoachId === coach.id
                            ? 'bg-blue-600 text-white shadow-sm'
                            : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                        }`}
                      >
                        {coach.name.replace('Coach ', '')}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  {COACH_AGENTS.map((coach) => {
                    const active = selectedCoachId === coach.id;
                    return (
                      <button
                        key={coach.id}
                        type="button"
                        onClick={() => setSelectedCoachId(coach.id)}
                        className={`flex flex-col justify-between rounded-2xl border p-4 text-left transition-colors ${
                          active
                            ? 'border-blue-600 bg-blue-50/60 dark:border-blue-500 dark:bg-blue-950/30'
                            : 'border-slate-200 bg-slate-50/50 hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900/40 dark:hover:border-slate-700'
                        }`}
                      >
                        <div>
                          <div className="flex items-center gap-2.5">
                            <span
                              className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-white ${coach.accentBg}`}
                            >
                              <UserCheck className="h-4 w-4" />
                            </span>
                            <div className="min-w-0">
                              <p className="truncate text-sm font-bold text-slate-900 dark:text-white">
                                {coach.name}
                              </p>
                              <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                                {coach.role}
                              </p>
                            </div>
                          </div>
                          <p className="mt-2.5 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                            {coach.specialty}
                          </p>
                        </div>
                      </button>
                    );
                  })}
                </div>

                <div className="mt-5 border-t border-slate-200 pt-5 dark:border-slate-800">
                  <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
                    {selectedCoach
                      ? `${selectedCoach.name}: “${selectedCoach.greeting}”`
                      : 'Main Q&A Hub: Ask about progressive overload, club classes, Johannesburg trails, or South African meals.'}
                  </p>

                  <div className="mt-3 flex flex-wrap gap-2">
                    {(
                      selectedCoach?.samplePrompts ?? [
                        'Build a 4-day household training schedule around Virgin Active and Klipriviersberg.',
                        'How should we pace Zone 2 walks and strength days for steady weekly progress?',
                      ]
                    ).map((sample) => (
                      <button
                        key={sample}
                        type="button"
                        onClick={() => {
                          setQuestion(sample);
                          askCoach(sample);
                        }}
                        className="min-h-[44px] rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-left text-xs font-medium text-slate-700 hover:border-blue-400 hover:text-blue-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:border-blue-500"
                      >
                        {sample}
                      </button>
                    ))}
                  </div>

                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      askCoach(question);
                    }}
                    className="mt-4 flex flex-col gap-2.5 sm:flex-row"
                  >
                    <label htmlFor="ai-coach-question" className="sr-only">
                      Ask your Gymie Coach
                    </label>
                    <input
                      id="ai-coach-question"
                      type="text"
                      value={question}
                      onChange={(e) => setQuestion(e.target.value)}
                      placeholder={`Ask ${selectedCoach ? selectedCoach.name : 'Gymie Coach Hub'} a question...`}
                      className="flex-1 min-h-[46px] rounded-xl border border-slate-200 bg-white px-4 text-base sm:text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                    />
                    <button
                      type="submit"
                      disabled={coachLoading}
                      className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-xl bg-blue-600 px-5 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60 whitespace-nowrap shrink-0"
                    >
                      <Send className="h-4 w-4" />
                      <span>{coachLoading ? 'Consulting...' : 'Ask Coach'}</span>
                    </button>
                  </form>

                  {coachNotice && (
                    <p role="status" className="mt-3 text-xs font-medium text-slate-600 dark:text-slate-400">
                      {coachNotice}
                    </p>
                  )}

                  {coachError && (
                    <p role="alert" className="mt-3 text-sm font-medium text-rose-600 dark:text-rose-400">
                      {coachError}
                    </p>
                  )}

                  {coachReply && (
                    <div className="mt-4 rounded-2xl border border-blue-200 bg-blue-50/70 p-4 sm:p-5 text-sm leading-relaxed text-slate-800 whitespace-pre-wrap dark:border-blue-900/60 dark:bg-blue-950/30 dark:text-slate-200">
                      <p className="mb-1.5 text-xs font-semibold text-blue-700 dark:text-blue-400">
                        {selectedCoach ? `${selectedCoach.name} · ${selectedCoach.role}` : 'Gymie Coach Hub'}
                      </p>
                      {coachReply}
                    </div>
                  )}
                </div>
              </div>
            )}

            {drawerTab === 'journal' && (
              <div className="mt-5">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div
                    className="flex gap-1.5 overflow-x-auto no-scrollbar rounded-2xl bg-slate-100 p-1.5 dark:bg-slate-900"
                    role="tablist"
                    aria-label="Journal categories"
                  >
                    {(
                      [
                        ['smoothies', 'Smoothie Lab'],
                        ['recipes', 'SA Nutrition'],
                        ['blood_types', 'Nutrition Evidence'],
                        ['gear', 'SA Gym Gear'],
                        ['walking', 'Walking & Hiking'],
                      ] as const
                    ).map(([key, label]) => (
                      <button
                        key={key}
                        type="button"
                        role="tab"
                        aria-selected={activeCategory === key}
                        onClick={() => setActiveCategory(key)}
                        className={`min-h-[44px] rounded-xl px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                          activeCategory === key
                            ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-800 dark:text-white'
                            : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                  {isSignedIn && <button
                    type="button"
                    onClick={handleRefreshJournal}
                    disabled={refreshingArticle}
                    className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-violet-700 px-4 py-2 text-xs font-semibold text-white hover:bg-violet-800 disabled:opacity-60 whitespace-nowrap shrink-0"
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    <span>{refreshingArticle ? 'Writing Edition...' : 'Refresh with AI'}</span>
                  </button>}
                </div>

                {journalError && (
                  <p role="alert" className="mt-3 text-xs font-medium text-rose-600 dark:text-rose-400">
                    {journalError}
                  </p>
                )}

                <article className="mt-5 grid grid-cols-1 gap-6 md:grid-cols-12">
                  <div className="space-y-4 md:col-span-7 lg:col-span-8">
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      <span>{currentArticle.categoryLabel}</span>
                      <span aria-hidden="true"> · </span>
                      <span>{currentArticle.weekLabel}</span>
                      <span aria-hidden="true"> · </span>
                      <span>{currentArticle.readTime}</span>
                    </div>
                    <h3 className="font-display text-xl font-bold text-slate-900 sm:text-2xl dark:text-white">
                      {currentArticle.title}
                    </h3>
                    <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
                      {currentArticle.summary}
                    </p>
                    <ul className="space-y-2.5 border-t border-slate-200 pt-4 text-sm text-slate-700 dark:border-slate-800 dark:text-slate-300">
                      {currentArticle.highlights.map((item) => (
                        <li key={item} className="leading-relaxed">
                          • {item}
                        </li>
                      ))}
                    </ul>
                    <div className="space-y-3 pt-1 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                      {currentArticle.body.map((para) => (
                        <p key={para}>{para}</p>
                      ))}
                    </div>
                  </div>

                  <div className="flex flex-col justify-between gap-4 md:col-span-5 lg:col-span-4">
                    <div className="overflow-hidden rounded-2xl border border-slate-200 dark:border-slate-800">
                      <img
                        src={
                          activeCategory === 'walking'
                            ? BRAND_ASSETS.jhbTrails
                            : activeCategory === 'gear'
                              ? BRAND_ASSETS.virtualStudio
                              : BRAND_ASSETS.smoothiesKitchen
                        }
                        alt={currentArticle.title}
                        referrerPolicy="no-referrer"
                        className="aspect-[4/3] w-full object-cover"
                      />
                    </div>

                    <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-900/60">
                      <p className="text-xs font-semibold text-blue-700 dark:text-blue-400">
                        {profile.name}’s Daily Target · {nutritionGuide.title}
                      </p>
                      <p className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                        {nutritionGuide.foodFocus}
                      </p>
                      <p className="mt-2 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                        {nutritionGuide.evidenceNote}
                      </p>
                    </div>
                  </div>
                </article>
              </div>
            )}
          </div>
        )}
      </section>
    </div>
  );
};
