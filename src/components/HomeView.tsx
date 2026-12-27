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
  Plus,
  RefreshCw,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
  TrendingUp,
  UserCheck,
  X,
} from 'lucide-react';
import { BRAND_ASSETS } from '../data/gymieData';
import { authFetch } from '../lib/firebase';
import type {
  AppTab,
  HouseholdProfile,
  JournalArticle,
  LoggedWorkout,
  ProfileKey,
  WorkoutPlanDay,
} from '../types/gymie';
import { formatTimer, getWeeklyMomentumLevel } from '../utils/fitnessMath';
import { MAX_GROUP_MEMBERS } from '../utils/groupOnboarding';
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
import { ReadAloudBar } from './ReadAloudBar';
import { YouTubePlaylistSection } from './YouTubePlaylistSection';

interface HomeViewProps {
  dailyTraining?:React.ReactNode;
  profile: HouseholdProfile;
  profiles: Record<string, HouseholdProfile>;
  memberKeys: ProfileKey[];
  activeProfileKey: ProfileKey;
  onSelectProfile: (key: ProfileKey) => void;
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
  onNavigate: (tab: AppTab) => void;
  articles: JournalArticle[];
  onReplaceArticle: (article: JournalArticle) => void;
  todayCalories: number;
  todayProtein: number;
  isSignedIn: boolean;
  regionHint?: string;
  workouts?: LoggedWorkout[];
  exerciseHistory?: Record<string, ExercisePerformanceRecord>;
  onApplyWeightTarget?: (exerciseId: string, nextKg: number) => void;
  onOpenCoachTeam?: (tab?: 'chat' | 'schedule' | 'review' | 'memory') => void;
  memoryCount?: number;
}

export const HomeView: React.FC<HomeViewProps> = ({
  dailyTraining,
  profile,
  profiles,
  memberKeys,
  activeProfileKey,
  onSelectProfile,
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
  onNavigate,
  articles,
  onReplaceArticle,
  todayCalories,
  todayProtein,
  isSignedIn,
  regionHint = '',
  workouts = [],
  exerciseHistory = {},
  onApplyWeightTarget,
  onOpenCoachTeam,
  memoryCount = 0,
}) => {
  const isOnline = useOnlineStatus();
  const [guidesOpen, setGuidesOpen] = useState(false);
  const [activeCategory, setActiveCategory] = useState<JournalArticle['category']>('smoothies');
  const [refreshingArticle, setRefreshingArticle] = useState(false);
  const [journalError, setJournalError] = useState<string | null>(null);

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

  const momentum = getWeeklyMomentumLevel(profile.vitalityPoints, profile.vitalityGoal);
  const activityPct = momentum.pct;
  const ringCircumference = 2 * Math.PI * 44;
  const ringOffset = ringCircumference * (1 - activityPct / 100);
  const currentArticle = articles.find((a) => a.category === activeCategory) ?? articles[0];
  const plannedStrengthDays = weeklyPlan.filter((d) => !d.isRecovery).length;

  const handleRefreshJournal = async () => {
    setJournalError(null);
    if (!isOnline) {
      setJournalError('You are offline — reconnect to generate a fresh guide.');
      return;
    }
    if (!isSignedIn) {
      setJournalError('Sign in under Progress > Settings to refresh guides with AI.');
      return;
    }
    setRefreshingArticle(true);
    try {
      const res = await authFetch('/api/ai/refresh-journal', {
        method: 'POST',
        body: JSON.stringify({ category: activeCategory, regionHint }),
      });
      const data = await res.json();
      if (!res.ok) {
        setJournalError(data.error || 'Unable to generate a fresh guide right now.');
      } else {
        onReplaceArticle({
          ...data,
          category: activeCategory,
          categoryLabel: currentArticle.categoryLabel,
        });
      }
    } catch {
      setJournalError('Network error refreshing guide.');
    } finally {
      setRefreshingArticle(false);
    }
  };

  return (
    <div className="space-y-6 sm:space-y-7">
      {/* Frictionless Onboarding Banner (1-tap setup for up to 6 people) */}
      {showFirstRunCard && (
        <section
          aria-label="Personalise your plan"
          className="rounded-3xl border border-blue-200 bg-blue-50/75 p-4 sm:p-5 dark:border-blue-900/60 dark:bg-blue-950/25"
        >
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-xs font-semibold text-blue-700 dark:text-blue-400">
                Quick Setup · Supports up to {MAX_GROUP_MEMBERS} people
              </p>
              <h2 className="mt-0.5 font-display text-base font-bold text-slate-900 sm:text-lg dark:text-white">
                Tailor Gymie to your goal, kit &amp; Apple Health
              </h2>
            </div>
            <button
              type="button"
              onClick={onDismissFirstRun}
              aria-label="Dismiss setup banner"
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-slate-500 hover:bg-white/70 dark:text-slate-400 dark:hover:bg-slate-800"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            {memberKeys.slice(0, 3).map((key) => {
              const p = profiles[key];
              if (!p) return null;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => onQuickSelectDeviceOwner(key)}
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-white px-3.5 text-xs font-semibold text-slate-900 shadow-sm hover:text-blue-700 dark:bg-slate-900 dark:text-white"
                >
                  <UserCheck className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
                  <span>I’m {p.name}</span>
                </button>
              );
            })}
            <button
              type="button"
              onClick={onOpenFirstRunSetup}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-blue-600 px-4 text-xs font-semibold text-white hover:bg-blue-700"
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              <span>Set Up My Plan</span>
            </button>
          </div>
        </section>
      )}

      {/* Top Row: Clean Greeting + Flexible 1–6 Person Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            {profile.goal}
            {profile.clubBranch ? ` · ${profile.clubBranch}` : ''}
          </p>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl dark:text-white">
            Today
          </h1>
        </div>

        <div className="flex items-center gap-1.5 max-w-full overflow-x-auto no-scrollbar">
          <div
            className="inline-flex items-center rounded-full bg-slate-200/75 p-1 dark:bg-slate-900"
            role="group"
            aria-label="Switch person"
          >
            {memberKeys.map((key) => {
              const p = profiles[key];
              if (!p) return null;
              return (
                <button
                  key={key}
                  type="button"
                  aria-pressed={activeProfileKey === key}
                  onClick={() => onSelectProfile(key)}
                  className={`min-h-[40px] rounded-full px-3.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                    activeProfileKey === key
                      ? 'bg-slate-900 text-white shadow-sm dark:bg-blue-600'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                  }`}
                >
                  {p.name}
                </button>
              );
            })}
          </div>
          {memberKeys.length < MAX_GROUP_MEMBERS && (
            <button
              type="button"
              onClick={onOpenFirstRunSetup}
              aria-label="Add another person or edit setup"
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-700 hover:border-blue-500 hover:text-blue-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
            >
              <Plus className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>

      {/* HERO: Today's Workout Card + Quick Launch Photo */}
      <section className="grid grid-cols-1 gap-4 md:grid-cols-12 md:items-stretch lg:gap-5">
        <div className="flex flex-col justify-between rounded-3xl bg-[#0B1020] p-5 text-white shadow-sm sm:p-7 md:col-span-7 dark:border dark:border-slate-800">
          <div>
            <p className="font-mono-num text-[11px] font-semibold tracking-wider text-blue-300 uppercase">
              Your Plan · {loggedWeekdaySet.size} / {plannedStrengthDays} Workouts This Week
            </p>
            <h2 className="mt-2 font-display text-2xl font-bold tracking-tight text-white sm:text-3xl">
              {draftForProfile ? draftForProfile.title : activeDay.title}
            </h2>
            <p className="mt-2 max-w-xl text-xs leading-relaxed text-slate-300 sm:text-sm">
              {draftForProfile && draftStats ? (
                <>
                  In progress ·{' '}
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

            {/* 7-Day Progress Strip */}
            <div
              className="mt-5 grid grid-cols-7 gap-1.5"
              role="tablist"
              aria-label="Weekly plan days"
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
            <button
              type="button"
              onClick={() => onNavigate('trails')}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-white/20 px-4 text-xs font-semibold text-slate-200 hover:bg-white/10 whitespace-nowrap"
            >
              <Compass className="h-3.5 w-3.5 text-blue-300" />
              <span>Outdoor GPS</span>
            </button>
            {draftForProfile ? (
              <button
                type="button"
                onClick={onResumeWorkout}
                className="inline-flex min-h-[46px] items-center gap-1.5 rounded-full bg-white px-5 text-xs font-bold text-slate-950 hover:bg-blue-50 transition-colors whitespace-nowrap"
              >
                <Play className="h-3.5 w-3.5 fill-current" />
                <span>Resume Workout</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => onStartDayWorkout(activeDay)}
                className="inline-flex min-h-[46px] items-center gap-1.5 rounded-full bg-white px-5 text-xs font-bold text-slate-950 hover:bg-blue-50 transition-colors whitespace-nowrap"
              >
                <Play className="h-3.5 w-3.5 fill-current" />
                <span>Start {activeDay.shortDay}</span>
              </button>
            )}
          </div>
        </div>

        {/* Clean Studio Photo Tile */}
        <div className="relative min-h-[190px] sm:min-h-[220px] overflow-hidden rounded-3xl border border-slate-200 dark:border-slate-800 md:col-span-5">
          <img
            src={BRAND_ASSETS.virtualStudio}
            alt="People training together in a bright gym studio"
            referrerPolicy="no-referrer"
            className="h-full w-full object-cover"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-slate-950/85 via-slate-950/25 to-transparent" />
          <div className="absolute bottom-4 left-4 right-4 flex items-end justify-between gap-3 text-white sm:bottom-5 sm:left-5 sm:right-5">
            <div className="min-w-0">
              <p className="text-xs font-medium text-blue-200">
                {memberKeys.length === 1 ? 'Solo Training' : `Group of ${memberKeys.length}`}
              </p>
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
      {dailyTraining}

      {/* CORE 2-COLUMN SECTION: THIS WEEK'S PLAN + WORKING WEIGHTS & QUICK STATS */}
      <section className="grid grid-cols-1 gap-5 md:grid-cols-12 md:items-start">
        <div className="rounded-3xl border border-slate-200 bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-[#111827] md:col-span-7">
          <div className="flex items-center justify-between gap-2">
            <p className="font-mono-num text-[11px] font-semibold tracking-wider text-slate-500 uppercase dark:text-slate-400">
              This week’s workouts
            </p>
            <button
              type="button"
              onClick={() => onEditPlanDay(activeDay.dayIndex)}
              className="inline-flex min-h-[36px] items-center gap-1 text-xs font-semibold text-blue-600 hover:underline dark:text-blue-400"
            >
              <Pencil className="h-3 w-3" />
              <span>Edit {activeDay.shortDay}</span>
            </button>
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

          <div className="mt-4 flex items-center justify-between gap-2 border-t border-slate-100 pt-3 dark:border-slate-800">
            <button
              type="button"
              onClick={onRefreshPlan}
              className="inline-flex min-h-[42px] items-center gap-1.5 rounded-full border border-slate-200 px-3.5 text-xs font-semibold text-slate-700 hover:border-blue-500 dark:border-slate-700 dark:text-slate-200"
            >
              <RefreshCw className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
              <span>Shift Days</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('train')}
              className="min-h-[42px] px-2 text-xs font-semibold text-blue-600 hover:underline dark:text-blue-400"
            >
              See all routines →
            </button>
          </div>
        </div>

        {/* Right: Working Weights + 4 Plain-English Quick Stats */}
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
                Log your first strength workout for {profile.name} to track real weights and get automatic +2.5 kg progression tips.
              </div>
            ) : (
              <div className="mt-3 grid grid-cols-2 gap-2.5">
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
                      {rec.reps} reps · {rec.effort}
                    </p>
                  </div>
                ))}
              </div>
            )}

            {suggestions.length > 0 && (
              <div className="mt-4 border-t border-slate-100 pt-4 dark:border-slate-800">
                <p className="font-mono-num text-[11px] font-semibold tracking-wider text-slate-500 uppercase dark:text-slate-400">
                  Ready to move up
                </p>
                <div className="mt-2.5 space-y-2">
                  {suggestions.map((item) => {
                    const alreadyApplied =
                      appliedUndo?.exerciseId === item.exerciseId &&
                      appliedUndo.nextKg === item.suggestedKg;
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
                            className={`min-h-[40px] shrink-0 rounded-full px-3.5 text-xs font-semibold transition-colors ${
                              alreadyApplied
                                ? 'bg-slate-200 text-slate-500 dark:bg-slate-800 dark:text-slate-400'
                                : 'bg-emerald-600 text-white hover:bg-emerald-700'
                            }`}
                          >
                            {alreadyApplied ? 'Done' : 'Apply'}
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
                  {appliedUndo.exerciseName} → {appliedUndo.nextKg} kg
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

          <div className="grid grid-cols-2 gap-3">
            <div className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#111827]">
              <div className="relative flex h-12 w-12 shrink-0 items-center justify-center">
                <svg
                  className="h-full w-full -rotate-90"
                  viewBox="0 0 100 100"
                  aria-label={`Weekly momentum ${activityPct} percent, ${momentum.level}`}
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
                <span className="absolute font-mono-num text-[10px] font-bold text-slate-900 dark:text-white">
                  {activityPct}%
                </span>
              </div>
              <div className="min-w-0">
                <p className="text-[11px] text-slate-500 dark:text-slate-400">Momentum</p>
                <p className="font-mono-num text-sm font-bold text-slate-900 dark:text-white">
                  {profile.vitalityPoints}
                </p>
                <p className="text-[10px] font-semibold text-blue-600 dark:text-blue-400">
                  {momentum.level}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => onNavigate('fuel')}
              className="flex flex-col justify-center rounded-2xl border border-slate-200 bg-white p-4 text-left hover:border-blue-400 dark:border-slate-800 dark:bg-[#111827]"
            >
              <p className="text-[11px] text-slate-500 dark:text-slate-400">Food Today</p>
              <p className="mt-0.5 font-mono-num text-base font-bold text-slate-900 dark:text-white">
                {todayCalories}{' '}
                <span className="text-[11px] font-normal text-slate-500">kcal</span>
              </p>
              <p className="font-mono-num text-[11px] font-semibold text-blue-600 dark:text-blue-400">
                {todayProtein} g / {profile.targetProtein} g protein
              </p>
            </button>

            <button
              type="button"
              onClick={() => onNavigate('progress')}
              className="flex flex-col justify-center rounded-2xl border border-slate-200 bg-white p-4 text-left hover:border-blue-400 dark:border-slate-800 dark:bg-[#111827]"
            >
              <p className="text-[11px] text-slate-500 dark:text-slate-400">Workouts (7d)</p>
              <p className="mt-0.5 font-mono-num text-base font-bold text-slate-900 dark:text-white">
                {profile.weeklyWorkouts}
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                {profile.streakDays > 0 ? `${profile.streakDays}d streak` : 'Ready to start'}
              </p>
            </button>

            <button
              type="button"
              onClick={() => onNavigate('trails')}
              className="flex flex-col justify-center rounded-2xl border border-slate-200 bg-white p-4 text-left hover:border-blue-400 dark:border-slate-800 dark:bg-[#111827]"
            >
              <p className="text-[11px] text-slate-500 dark:text-slate-400">Outdoor (7d)</p>
              <p className="mt-0.5 font-mono-num text-base font-bold text-slate-900 dark:text-white">
                {profile.weeklyKm.toFixed(1)} km
              </p>
              <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                {regionHint || 'Walks & runs'}
              </p>
            </button>
          </div>
        </div>
      </section>

      {/* AI Coach & Weekly Review Strip (includes ChatGPT export inside) */}
      {onOpenCoachTeam && (
        <section
          aria-label="AI Coach and Weekly Review"
          className="rounded-3xl border border-slate-200 bg-gradient-to-br from-slate-900 via-[#101935] to-[#1D123D] p-5 text-white shadow-sm sm:p-6 dark:border-slate-800"
        >
          <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
            <div className="min-w-0">
              <p className="font-mono-num text-[11px] font-semibold tracking-wider text-blue-300 uppercase">
                Smart AI Coach · Built-in &amp; ChatGPT Ready
              </p>
              <h2 className="mt-1 font-display text-lg font-bold tracking-tight text-white sm:text-xl">
                Swap busy machines, check form &amp; review your week
              </h2>
              <p className="mt-1 max-w-2xl text-xs leading-relaxed text-slate-300 sm:text-sm">
                Ask your coaching team directly, save joint notes, or copy {profile.name}’s real log straight into ChatGPT in one tap.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => onOpenCoachTeam('chat')}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full bg-white px-4 text-xs font-bold text-slate-950 hover:bg-blue-50 transition-colors whitespace-nowrap"
              >
                <Sparkles className="h-3.5 w-3.5 text-blue-600" />
                <span>Open AI Coach</span>
              </button>
              <button
                type="button"
                onClick={() => onOpenCoachTeam('review')}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-white/25 bg-white/10 px-4 text-xs font-semibold text-white hover:bg-white/20 transition-colors whitespace-nowrap"
              >
                <TrendingUp className="h-3.5 w-3.5 text-emerald-300" />
                <span>Weekly Review</span>
              </button>
              <button
                type="button"
                onClick={() => onOpenCoachTeam('memory')}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-white/20 px-4 text-xs font-semibold text-slate-200 hover:bg-white/10 transition-colors whitespace-nowrap"
              >
                <span>Notes ({memoryCount})</span>
              </button>
            </div>
          </div>
        </section>
      )}

      {/* Simplified Collapsible Guides Drawer (keeps Today clean & focused) */}
      <section className="rounded-3xl border border-slate-200 bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-[#111827]">
        <button
          type="button"
          aria-expanded={guidesOpen}
          onClick={() => setGuidesOpen((v) => !v)}
          className="flex min-h-[44px] w-full items-center justify-between gap-3 text-left"
        >
          <div className="flex items-start gap-3">
            <BookOpen className="mt-0.5 h-5 w-5 text-violet-600 dark:text-violet-400 shrink-0" />
            <div>
              <h2 className="font-display text-base font-bold text-slate-900 sm:text-lg dark:text-white">
                Training &amp; Food Guides
              </h2>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Smoothies, quick meals, gym kit tips and steady walking guides.
              </p>
            </div>
          </div>
          <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300">
            {guidesOpen ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
          </span>
        </button>

        {guidesOpen && (
          <div className="mt-4 space-y-4 border-t border-slate-200 pt-4 dark:border-slate-800">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex gap-1.5 overflow-x-auto no-scrollbar">
                {articles.map((art) => (
                  <button
                    key={art.category}
                    type="button"
                    onClick={() => setActiveCategory(art.category)}
                    className={`min-h-[40px] rounded-xl px-3 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                      activeCategory === art.category
                        ? 'bg-slate-900 text-white dark:bg-blue-600'
                        : 'border border-slate-200 bg-slate-50 text-slate-600 hover:border-blue-400 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300'
                    }`}
                  >
                    {art.categoryLabel}
                  </button>
                ))}
              </div>
              <button
                type="button"
                disabled={refreshingArticle}
                onClick={handleRefreshJournal}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-slate-200 px-3 text-xs font-semibold text-slate-700 hover:border-blue-400 disabled:opacity-50 dark:border-slate-700 dark:text-slate-200"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${refreshingArticle ? 'animate-spin' : ''}`} />
                <span>{refreshingArticle ? 'Refreshing…' : 'Fresh Edition'}</span>
              </button>
            </div>

            {journalError && (
              <p role="alert" className="text-xs font-medium text-amber-700 dark:text-amber-300">
                {journalError}
              </p>
            )}

            {currentArticle && (
              <div className="rounded-2xl border border-slate-200 bg-slate-50/75 p-4 space-y-3 dark:border-slate-800 dark:bg-slate-900/50">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <p className="text-[11px] font-semibold text-blue-600 dark:text-blue-400">
                      {currentArticle.categoryLabel} · {currentArticle.readTime}
                    </p>
                    <h3 className="mt-1 font-display text-base font-bold text-slate-900 dark:text-white">
                      {currentArticle.title}
                    </h3>
                  </div>
                  <ReadAloudBar
                    label="Listen to guide"
                    text={`${currentArticle.title}. ${currentArticle.summary}. ${currentArticle.highlights.join('. ')}. ${currentArticle.body.join(' ')}`}
                  />
                </div>
                <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                  {currentArticle.summary}
                </p>
                <ul className="space-y-1.5 text-xs text-slate-700 dark:text-slate-200">
                  {currentArticle.highlights.map((h, i) => (
                    <li key={i} className="flex items-start gap-2">
                      <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-blue-600 dark:bg-blue-400" />
                      <span>{h}</span>
                    </li>
                  ))}
                </ul>
                {currentArticle.body.map((p, i) => (
                  <p key={i} className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                    {p}
                  </p>
                ))}
              </div>
            )}
          </div>
        )}
      </section>

      {/* Curated In-App YouTube Playlists (§13, §16, §24) */}
      <YouTubePlaylistSection />
    </div>
  );
};
