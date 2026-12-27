import React, { useMemo, useState } from 'react';
import {
  ArrowRight, CalendarDays, ChevronRight, Dumbbell, Utensils, Video,
  BookOpen,
  Check,
  ChevronDown,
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
      setJournalError('Sign in through Account to refresh guides with AI.');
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


  const [videosOpen, setVideosOpen] = useState(false);
  const now = new Date();
  const todayIndex = (now.getDay()+6)%7;
  const dateFor = (index:number) => new Date(now.getFullYear(), now.getMonth(), now.getDate()+index-todayIndex,12);
  const selectedDate = dateFor(activeDay.dayIndex);
  const displayDate = (value:Date) => value.toLocaleDateString('en-GB',{day:'numeric',month:'long'});
  const today = todayIndex === activeDay.dayIndex;
  const energyPct = profile.targetCalories > 0 ? Math.min(100, Math.max(0, 100*todayCalories/profile.targetCalories)) : 0;
  const [planExpanded, setPlanExpanded] = useState(false);
  const [weightsExpanded, setWeightsExpanded] = useState(false);

  return (
    <div className="today-view">
      <div className="today-heading">
        <div>
          <p>{now.toLocaleDateString('en-GB',{weekday:'long'})} · {displayDate(now)}</p>
          <h1>Today</h1>
        </div>
        <div className="today-members">
          <label className="today-select">
            <select aria-label="Switch person" value={activeProfileKey} onChange={e=>onSelectProfile(e.target.value as ProfileKey)}>
              {memberKeys.map(key=>profiles[key] && <option key={key} value={key}>{profiles[key].name}</option>)}
            </select>
            <ChevronDown aria-hidden size={16}/>
          </label>
          {memberKeys.length < MAX_GROUP_MEMBERS && <button type="button" onClick={onOpenFirstRunSetup} aria-label="Add a person or edit setup"><Plus size={18}/></button>}
        </div>
      </div>
      <div className="today-layout">
        <div className="today-lead">
          {!draftForProfile && <div className="today-week" role="group" aria-label="Choose a workout day">
            {weeklyPlan.map((day,idx)=>{
              const date = dateFor(day.dayIndex);
              const done = loggedWeekdaySet.has(day.dayIndex);
              return <button key={day.dayIndex} type="button" aria-pressed={idx===selectedDayIdx}
                aria-current={day.dayIndex===todayIndex?'date':undefined}
                aria-label={`${day.dayName}, ${displayDate(date)}, ${day.title}${done?', logged':''}`}
                onClick={()=>onSelectDay(idx)}>
                <span>{day.shortDay}</span><strong>{date.getDate()}</strong>
                {done && <Check aria-hidden size={12}/>}
              </button>
            })}
          </div>}
          <section className="today-feature" aria-labelledby="today-workout">
            <img src={BRAND_ASSETS.virtualStudio} alt="" fetchPriority="high"/>
            <div className="today-focus">
              <p>{draftForProfile?'In progress':today?'Today’s session':activeDay.dayName+' · '+displayDate(selectedDate)}</p>
              <h2 id="today-workout">{draftForProfile?.title ?? activeDay.title}</h2>
              {draftForProfile && draftStats ? <p className="today-meta">{draftStats.completedSets} of {draftStats.totalSets} sets · {formatTimer(draftElapsed)}</p>
                : <p className="today-meta">{activeDay.exerciseIds.length} exercises · {activeDay.durationMin} min</p>}
              <button type="button" className="today-start" onClick={()=>draftForProfile?onResumeWorkout():onStartDayWorkout(activeDay)}>
                <Play size={16} fill="currentColor" aria-hidden/>{draftForProfile?'Resume workout':activeDay.isRecovery?'Start recovery':'Start workout'}
              </button>
            </div>
            {!draftForProfile && <button className="today-edit" type="button" onClick={()=>onEditPlanDay(activeDay.dayIndex)} aria-label={'Edit '+activeDay.dayName+' workout'}><Pencil size={16}/></button>}
          </section>
          <div className="today-links">
            <button aria-expanded={planExpanded} aria-controls="today-plan" onClick={()=>setPlanExpanded(v=>!v)}>
              <CalendarDays size={17} aria-hidden/>Week plan<ChevronDown size={14} aria-hidden/>
            </button>
            <button onClick={()=>onNavigate('trails')}><Compass size={17} aria-hidden/>Outdoor GPS</button>
          </div>
          <div hidden={!planExpanded} id="today-plan" className="today-drawer">
          <div className="flex items-center justify-between gap-2">
            <p className="font-mono-num text-[11px] font-semibold tracking-wider text-slate-500 uppercase dark:text-slate-400">
              {loggedWeekdaySet.size} days logged · {plannedStrengthDays} training days planned
            </p>
            <button
              type="button"
              onClick={() => onEditPlanDay(activeDay.dayIndex)}
              className="inline-flex min-h-11 items-center gap-1 text-xs font-semibold text-blue-600 hover:underline dark:text-blue-400"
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
                    onClick={() => { onSelectDay(idx); if (!draftForProfile) setPlanExpanded(false); }}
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
                    className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full transition-colors ${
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
              className="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-slate-200 px-3.5 text-xs font-semibold text-slate-700 hover:border-blue-500 dark:border-slate-700 dark:text-slate-200"
            >
              <RefreshCw className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
              <span>Shift Days</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('train')}
              className="min-h-11 px-2 text-xs font-semibold text-blue-600 hover:underline dark:text-blue-400"
            >
              See all routines →
            </button>
          </div>

          </div>
          {dailyTraining}
        </div>
        <section className="today-stats" aria-labelledby="activity-title">
          <div className="today-subheading">
            <h2 id="activity-title">Your activity</h2>
            <button onClick={()=>onNavigate('progress')}>Reports <ArrowRight aria-hidden size={16}/></button>
          </div>
          <div className="today-metrics">
            <button type="button" className="today-momentum" onClick={()=>onNavigate('progress')}>
              <div className="today-ring">
                <svg aria-hidden="true" viewBox="0 0 100 100" fill="none" strokeWidth={9}>
                  <defs><linearGradient id="momentum-ring" x1="0" y1="0" x2="1" y2="1"><stop stopColor="var(--gymie-accent)"/><stop offset="1" stopColor="#9361fa"/></linearGradient></defs>
                  <circle cx="50" cy="50" r="44" stroke="currentColor" opacity=".12"/>
                  <circle cx="50" cy="50" r="44" stroke="url(#momentum-ring)" strokeDasharray={ringCircumference} strokeDashoffset={ringOffset} strokeLinecap={activityPct?'round':'butt'}/>
                </svg>
                <b>{activityPct}%</b>
              </div>
              <span>Weekly momentum<strong>{profile.vitalityPoints} <small>/ {profile.vitalityGoal} pts</small></strong><small>{momentum.level}</small></span>
              <ChevronRight size={17} aria-hidden/>
            </button>
            <div className="today-pair">
              <button onClick={()=>onNavigate('progress')}><span><Dumbbell aria-hidden size={16}/>Workouts</span><strong>{profile.weeklyWorkouts} <small>in 7 days</small></strong>
                <small>{profile.streakDays>0?profile.streakDays+' day streak':'No active streak'}</small></button>
              <button onClick={()=>onNavigate('trails')}><span><Compass size={16} aria-hidden/>Outdoor</span><strong>{profile.weeklyKm.toFixed(1)} <small>km</small></strong><small>Last 7 days</small></button>
            </div>
            <button type="button" onClick={()=>onNavigate('fuel')} className="today-energy">
              <span><Utensils size={16} aria-hidden/>Food today</span>
              <strong>{todayCalories} <small>/ {profile.targetCalories} kcal</small></strong>
              <span aria-hidden className="today-meter"><i style={{width:energyPct+'%'}}/></span>
              <small>{todayProtein} of {profile.targetProtein} g protein</small>
            </button>
          </div>
        </section>
      </div>
      {/* Frictionless Onboarding Banner (1-tap setup for up to 6 people) */}
      {showFirstRunCard && (
        <section
          aria-label="Personalise your plan"
          className="rounded-3xl border border-blue-200 bg-blue-50/75 p-4 sm:p-5 dark:border-blue-900/60 dark:bg-blue-950/25"
        >
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-xs font-semibold text-blue-700 dark:text-blue-400">
                Set up this device
              </p>
              <h2 className="mt-0.5 font-display text-base font-bold text-slate-900 sm:text-lg dark:text-white">
                Who’s training here?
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


      <section className="today-library" aria-label="Training tools">
        {onOpenCoachTeam && <div className="today-coach">
          <button type="button" onClick={()=>onOpenCoachTeam('chat')}><Sparkles size={19} aria-hidden/>AI coach</button>
          <div>
            <button type="button" onClick={()=>onOpenCoachTeam('review')}>Weekly review</button>
            <button type="button" onClick={()=>onOpenCoachTeam('memory')}>Notes ({memoryCount})</button>
          </div>
        </div>}
        <div>
          <button type="button" className="today-row" aria-expanded={weightsExpanded} aria-controls="weight-list" onClick={()=>setWeightsExpanded(v=>!v)}>
            <TrendingUp size={19} aria-hidden/>Working weights
            {suggestions.length>0 && <small>{suggestions.length} updates</small>}<ChevronDown size={17} aria-hidden/>
          </button>
          <div className="today-body" id="weight-list" hidden={!weightsExpanded}>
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
                            className={`min-h-[44px] shrink-0 rounded-full px-3.5 text-xs font-semibold transition-colors ${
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
                  className="inline-flex min-h-[44px] shrink-0 items-center gap-1 font-semibold text-blue-300 hover:text-white"
                >
                  <RotateCcw className="h-3 w-3" />
                  <span>Undo</span>
                </button>
              </div>
            )}
          </div>

        </div>
        <div>
          <button type="button" className="today-row" aria-expanded={guidesOpen} aria-controls="guide-list" onClick={()=>setGuidesOpen(v=>!v)}>
            <BookOpen size={19} aria-hidden/>Training &amp; food guides<ChevronDown aria-hidden size={17}/>
          </button>
          <div id="guide-list" className="today-body" hidden={!guidesOpen}>
        {guidesOpen && (
          <div className="mt-4 space-y-4 border-t border-slate-200 pt-4 dark:border-slate-800">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex gap-1.5 overflow-x-auto no-scrollbar">
                {articles.map((art) => (
                  <button
                    key={art.category}
                    type="button"
                    onClick={() => setActiveCategory(art.category)}
                    className={`min-h-[44px] rounded-xl px-3 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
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
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-slate-200 px-3 text-xs font-semibold text-slate-700 hover:border-blue-400 disabled:opacity-50 dark:border-slate-700 dark:text-slate-200"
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

          </div>
        </div>
        <div>
          <button type="button" className="today-row" aria-expanded={videosOpen} aria-controls="today-videos" onClick={()=>setVideosOpen(v=>!v)}>
            <Video size={19} aria-hidden/>Video library<ChevronDown aria-hidden size={17}/>
          </button>
          <div id="today-videos" hidden={!videosOpen}>{videosOpen && <YouTubePlaylistSection/>}</div>
        </div>
      </section>
    </div>
  );
};
