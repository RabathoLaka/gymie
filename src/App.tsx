import { AccountSection, openAccountSection } from './components/AccountSection';
import { LegacyImport } from './components/LegacyImport';
import { privateBuild } from './utils/accountStorage';
import {SavedRecord} from './components/SavedRecord';
import { accountStorage as localStorage } from './utils/accountStorage';
import {DeviceHealth} from './components/DeviceHealth';
import {ReminderSync} from './components/ReminderSync';
import {MusicBar} from './components/MusicBar';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion, MotionConfig } from 'motion/react';
import { Activity, ArrowRight, BarChart3, Bell, Compass, Dumbbell, Sparkles, User, Utensils } from 'lucide-react';
import {
  EXERCISES_CATALOG,
  BRAND_ASSETS,
  INITIAL_COMMUNITY_PHOTOS,
  INITIAL_JOURNAL_ARTICLES,
  INITIAL_MEALS,
  INITIAL_PROFILES,
  INITIAL_TRAIL_SESSIONS,
  INITIAL_WORKOUTS,
  WEEKLY_PLAN_BY_PROFILE,
} from './data/gymieData';
import type {
  AppTab,
  BodyMetricEntry,
  ChallengeItem,
  ClubBooking,
  ClubClassItem,
  CommunityPhoto,
  DailyStepEntry,
  EquipmentSetup,
  ExerciseItem,
  ExperienceLevel,
  GoalPresetId,
  HouseholdProfile,
  HydrationLogEntry,
  JournalArticle,
  LoggedMeal,
  LoggedWorkout,
  PersonalGoalItem,
  ProfileKey,
  RecoveryLogEntry,
  ScheduledTrainerSession,
  ThemeMode,
  TrailSession,
  WorkoutPlanDay,
} from './types/gymie';
import { getActiveUser } from './lib/firebase';
import {
  applyAppPreferencesToDocument,
  loadAppPreferences,
  saveAppPreferences,
  tString,
  type AppPreferences,
} from './utils/appPreferences';
import { sumMealMacros } from './utils/fitnessMath';
import {
  buildTailoredWeeklyPlan,
  createGroupMemberProfile,
  detectRegionalContext,
  getNextAvailableProfileKey,
  MAX_GROUP_MEMBERS,
  PROFILE_KEY_SLOTS,
} from './utils/groupOnboarding';
import {deriveProfileMetricsFromLogs} from './utils/syncMerge';
import {
  buildInitialSetsForExercise,
  completeOrToggleSet,
  createActiveWorkoutDraft,
  findActiveSetIndex,
  getLocalIsoDate,
  swapExerciseInDraft,
  type ActiveWorkoutDraft,
  type CompletedWorkoutSummary,
  type ExercisePerformanceRecord,
} from './utils/workoutSession';
import {
  getPlanForProfile,
  mergeSavedWeeklyPlans,
  resetProfileWeeklyPlan,
  updateWeeklyPlanDay,
  type WeeklyPlanByProfile,
} from './utils/weeklyPlan';
import {
  sanitizeMemoryNote,
  type CoachingMemoryCategory,
  type CoachingMemoryItem,
  type CoachProposedAction,
} from './utils/coachingTeam';
import {
  buildTabSlideVariants,
  CARD_BOUNDS_SPRING,
  D3_SETTLE_EASE,
  getTabTransitionDirection,
  PLAYFUL_SPRING,
  SCREEN_SPRING_TRANSITION,
  TACTILE_SPRING,
} from './utils/screenTransitions';
import { triggerGymHaptic } from './utils/mobileFloorControls';
const AccountView = React.lazy(()=>import('./components/AccountView').then(m=>({default:m.AccountView})));
import { AccountGate, AccountAccess } from './components/AccountAccess';
import { DailyTraining } from './components/DailyTraining';
import { BackupPanel } from './components/BackupPanel';
import { ALLOWLISTED_EXERCISE_CLIP_IDS } from './utils/exerciseMedia';
import '../journal.js';
import { ChatGptAddonSheet } from './components/ChatGptAddonSheet';
import { CoachingTeamSheet, type CoachSheetTab } from './components/CoachingTeamSheet';
import { FirstRunSetupModal, type OnboardingResult } from './components/FirstRunSetupModal';
const FuelView = React.lazy(()=>import('./components/FuelView').then(m=>({default:m.FuelView})));
import { HomeView } from './components/HomeView';
import { PartnerNudgeModal } from './components/PartnerNudgeModal';
import { OfflineIndicator } from './components/PWAInstallButton';
const ProgressView = React.lazy(()=>import('./components/ProgressView').then(m=>({default:m.ProgressView})));
import { SplashScreen } from './components/SplashScreen';
const TrailsView = React.lazy(()=>import('./components/TrailsView').then(m=>({default:m.TrailsView})));
const TrainView = React.lazy(()=>import('./components/TrainView').then(m=>({default:m.TrainView})));
import { WeeklySplitModal } from './components/WeeklySplitModal';

const STORAGE_KEY = 'gymie_v14_state';
const ACTIVE_WORKOUT_KEY = 'gymie_active_workout_v1';
const ACTIVE_ROUTE_KEY = 'gymie_active_route_draft_v2';
const EXERCISE_HISTORY_KEY = 'gymie_exercise_history_v1';
const COACHING_MEMORY_KEY = 'gymie_coach_memory_v1';

const DEVICE_PREFS_KEY = 'gymie_device_prefs_v1';
const HYDRATION_KEY = 'gymie_hydration_logs_v1';
const RECOVERY_KEY = 'gymie_recovery_logs_v1';
const CHALLENGES_KEY = 'gymie_challenges_v1';
const GOALS_KEY = 'gymie_personal_goals_v1';
const SCHEDULED_SESSIONS_KEY = 'gymie_scheduled_sessions_v1';
const DAILY_STEPS_KEY = 'gymie_daily_steps_v1';

function buildStarterChallenges(): ChallengeItem[] {
  const now = new Date();
  const start=getLocalIsoDate(new Date(now.getFullYear(),now.getMonth(),1));
  const end=getLocalIsoDate(new Date(now.getFullYear(),now.getMonth()+1,0));
  return [
    {
      id: 'ch-consistency-circle',
      title: 'Monthly Training & Recovery Circle',
      metric: 'workouts',
      targetValue: 12,
      unit: 'sessions',
      startDate: start,
      endDate: end,
      createdByKey: 'male',
      participantKeys: ['male', 'female'],
      shareOptInKeys: ['male', 'female'],
      rewardBadge: 'Consistency Champion',
      isShared: true,
    },
    {
      id: 'ch-routes-distance',
      title: 'Outdoor Routes Distance Challenge',
      metric: 'distance_km',
      targetValue: 25,
      unit: 'km',
      startDate: start,
      endDate: end,
      createdByKey: 'male',
      participantKeys: ['male', 'female'],
      shareOptInKeys: ['male', 'female'],
      rewardBadge: 'Trail Pathfinder',
      isShared: true,
    },
  ];
}

function buildStarterGoals(profileKey: ProfileKey): PersonalGoalItem[] {
  const review = new Date();
  review.setDate(review.getDate() + 28);
  return [
    {
      id: 'goal-weekly-rhythm',
      profileKey,
      title: 'Complete 4 strength or recovery sessions per week',
      category: 'training',
      baselineValue: 0,
      targetValue: 16,
      unit: 'sessions',
      reviewDate: review.toISOString().slice(0, 10),
      createdAtIso: new Date().toISOString().slice(0, 10),
    },
  ];
}

interface DevicePrefs {
  setupDone: boolean;
  onboardingV2Done?: boolean;
  defaultProfileKey: ProfileKey;
}

interface PersistedState {
  activeProfileKey: ProfileKey;
  theme: ThemeMode;
  designThemeVersion?: number;
  profiles: Record<string, HouseholdProfile>;
  weeklyPlans?: WeeklyPlanByProfile;
  weeklyPlansVersion?: number;
  weeklyPlansCustomized?: boolean;
  meals: LoggedMeal[];
  workouts: LoggedWorkout[];
  bookings: ClubBooking[];
  communityPhotos: CommunityPhoto[];
  customExercises: ExerciseItem[];
  trailSessions: TrailSession[];
  bodyMetrics?: BodyMetricEntry[];
  articles: JournalArticle[];
}

type ExerciseHistoryByProfile = Record<string, Record<string, ExercisePerformanceRecord>>;
type CoachingMemoryByProfile = Record<string, CoachingMemoryItem[]>;

function loadJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function getTodayWeekdayIndex(): number {
  const jsDay = new Date().getDay(); // 0=Sun..6=Sat
  return jsDay === 0 ? 6 : jsDay - 1; // 0=Mon..6=Sun
}

function sanitizeStoredProfiles(
  stored: Record<string, HouseholdProfile> | undefined,
): Record<string, HouseholdProfile> {
  if (!stored || typeof stored !== 'object') {
    return { ...INITIAL_PROFILES };
  }
  const clean: Record<string, HouseholdProfile> = {};
  for (const slot of PROFILE_KEY_SLOTS) {
    if (stored[slot]) {
      clean[slot] = { ...stored[slot], profileKey: slot };
    }
  }
  if (Object.keys(clean).length === 0) {
    return { ...INITIAL_PROFILES };
  }
  return clean;
}

export default function App() { return <AccountGate><Gymie /></AccountGate> }
function Gymie() {
  const initialLocal = useMemo(() => loadJson<Partial<PersistedState>>(STORAGE_KEY, {}), []);
  const initialDraft = useMemo(
    () => loadJson<ActiveWorkoutDraft | null>(ACTIVE_WORKOUT_KEY, null),
    [],
  );
  const initialProfiles = useMemo(
    () => sanitizeStoredProfiles(initialLocal.profiles),
    [initialLocal.profiles],
  );
  const initialDevicePrefs = useMemo(
    () =>
      loadJson<DevicePrefs>(DEVICE_PREFS_KEY, {
        setupDone: false,
        defaultProfileKey: initialLocal.activeProfileKey ?? 'male',
      }),
    [initialLocal.activeProfileKey],
  );

  const regionalContext = useMemo(() => detectRegionalContext(), []);
  const regionHint = regionalContext.cityHint || undefined;

  const forceOnboardingFromLink = useMemo(() => {
    if (typeof window === 'undefined') return false;
    const params = new URLSearchParams(window.location.search);
    return params.get('onboarding') === '1';
  }, []);

  const skipSplash = useMemo(() => {
    if (typeof window === 'undefined') return true;
    const params = new URLSearchParams(window.location.search);
    if (params.get('autostart') === '1' && initialDevicePrefs.setupDone) return true;
    if (forceOnboardingFromLink) return false;
    return initialDraft !== null;
  }, [initialDraft, forceOnboardingFromLink]);

  const [showSplash, setShowSplash] = useState(!skipSplash);
  const [devicePrefs, setDevicePrefs] = useState<DevicePrefs>(initialDevicePrefs);
  const [appPreferences, setAppPreferences] = useState<AppPreferences>(() => loadAppPreferences());

  const [liveAnnouncement, setLiveAnnouncement] = useState('');
  const [activeRouteDraftLabel, setActiveRouteDraftLabel] = useState<string | null>(null);
  const [firstRunModalOpen, setFirstRunModalOpen] = useState(false);
  const [chatGptOpen, setChatGptOpen] = useState(false);
  const [nudgeOpen, setNudgeOpen] = useState(false);
  const [editingPlanDayIdx, setEditingPlanDayIdx] = useState<number | null>(null);
  const [activeTab, setActiveTabState] = useState<AppTab>(() => {
    if(initialDraft) return 'train';
    const tab = new URLSearchParams(location.search).get('open') || location.hash.slice(1).split('/')[0] || loadJson<string>('gymie_last_tab', 'home');
    return ['home','train','progress','account','fuel','trails'].includes(tab) ? tab as AppTab : 'home';
  });
  const [tabDirection, setTabDirection] = useState<1 | -1 | 0>(0);
  const [routesVisited,setRoutesVisited]=useState(activeTab==='trails');
  useEffect(()=>{if(activeTab==='trails') setRoutesVisited(true)},[activeTab]);
  const [detail,setDetail] = useState<string>();
  const [recordId,setRecordId] = useState<string>();
  const [storageWarning,setStorageWarning] = useState('');
  const scrolls = useRef<Partial<Record<AppTab,number>>>({});
  const announce = useCallback((message: string) => {
    setLiveAnnouncement('');
    window.setTimeout(() => setLiveAnnouncement(message), 20);
  }, []);
  const setActiveTab = useCallback((nextTab: AppTab) => {
    const lastTab = history.state?.gymieTab;
    if (lastTab !== nextTab) {
      if (lastTab) scrolls.current[lastTab as AppTab] = window.scrollY;
      history.pushState({gymieTab:nextTab},'',location.pathname+'#'+nextTab);
      setRecordId(undefined);
    }
    setActiveTabState((prev) => {
      if (prev === nextTab) return prev;
      setTabDirection(getTabTransitionDirection(prev, nextTab));
      triggerGymHaptic('tap');
      return nextTab;
    });
  }, []);
  const [theme, setTheme] = useState<ThemeMode>(() =>
    initialLocal.theme ? initialLocal.theme : 'light',
  );
  const [rawProfiles, setRawProfiles] = useState<Record<string, HouseholdProfile>>(initialProfiles);

  const memberKeys = useMemo<ProfileKey[]>(
    () => PROFILE_KEY_SLOTS.filter((slot) => Boolean(rawProfiles[slot])),
    [rawProfiles],
  );

  const [activeProfileKey, setActiveProfileKey] = useState<ProfileKey>(() => {
    const preferred =
      initialDraft?.profileKey ??
      initialDevicePrefs.defaultProfileKey ??
      initialLocal.activeProfileKey ??
      'male';
    return initialProfiles[preferred] ? preferred : (Object.keys(initialProfiles)[0] as ProfileKey) || 'male';
  });

  const [weeklyPlansCustomized, setWeeklyPlansCustomized] = useState<boolean>(
    Boolean(initialLocal.weeklyPlansCustomized),
  );
  const [weeklyPlansByProfile, setWeeklyPlansByProfile] = useState<WeeklyPlanByProfile>(() => {
    const keepSavedPlans =
      Boolean(initialLocal.weeklyPlans);
    return keepSavedPlans
      ? mergeSavedWeeklyPlans(WEEKLY_PLAN_BY_PROFILE, initialLocal.weeklyPlans)
      : mergeSavedWeeklyPlans(WEEKLY_PLAN_BY_PROFILE, undefined);
  });
  const [meals, setMeals] = useState<LoggedMeal[]>(initialLocal.meals ?? INITIAL_MEALS);
  const [workouts, setWorkouts] = useState<LoggedWorkout[]>(
    initialLocal.workouts ?? INITIAL_WORKOUTS,
  );
  const [bookings, setBookings] = useState<ClubBooking[]>(initialLocal.bookings ?? []);
  const [communityPhotos, setCommunityPhotos] = useState<CommunityPhoto[]>(
    initialLocal.communityPhotos ?? INITIAL_COMMUNITY_PHOTOS,
  );
  const [customExercises, setCustomExercises] = useState<ExerciseItem[]>(
    initialLocal.customExercises ?? [],
  );
  const [trailSessions, setTrailSessions] = useState<TrailSession[]>(
    initialLocal.trailSessions ?? INITIAL_TRAIL_SESSIONS,
  );
  const [bodyMetrics, setBodyMetrics] = useState<BodyMetricEntry[]>(
    initialLocal.bodyMetrics ?? [],
  );
  const [articles, setArticles] = useState<JournalArticle[]>(
    initialLocal.articles ?? INITIAL_JOURNAL_ARTICLES,
  );
  const [hydrationLogs, setHydrationLogs] = useState<HydrationLogEntry[]>(() =>
    loadJson<HydrationLogEntry[]>(HYDRATION_KEY, []),
  );
  const [recoveryLogs, setRecoveryLogs] = useState<RecoveryLogEntry[]>(() =>
    loadJson<RecoveryLogEntry[]>(RECOVERY_KEY, []),
  );
  const [challenges, setChallenges] = useState<ChallengeItem[]>(() =>
    loadJson<ChallengeItem[]>(CHALLENGES_KEY, buildStarterChallenges()),
  );
  const [personalGoals, setPersonalGoals] = useState<PersonalGoalItem[]>(() =>
    loadJson<PersonalGoalItem[]>(GOALS_KEY, buildStarterGoals('male')),
  );
  const [scheduledSessions, setScheduledSessions] = useState<ScheduledTrainerSession[]>(() =>
    loadJson<ScheduledTrainerSession[]>(SCHEDULED_SESSIONS_KEY, []),
  );
  const [dailySteps, setDailySteps] = useState<DailyStepEntry[]>(() =>
    loadJson<DailyStepEntry[]>(DAILY_STEPS_KEY, []),
  );

  const [activeDraft, setActiveDraft] = useState<ActiveWorkoutDraft | null>(initialDraft);
  const [exerciseHistory, setExerciseHistory] = useState<ExerciseHistoryByProfile>(() =>
    loadJson<ExerciseHistoryByProfile>(EXERCISE_HISTORY_KEY, { male: {}, female: {} }),
  );
  const [coachingMemories, setCoachingMemories] = useState<CoachingMemoryByProfile>(() =>
    loadJson<CoachingMemoryByProfile>(COACHING_MEMORY_KEY, { male: [], female: [] }),
  );
  const [availableClips, setAvailableClips] = useState<Set<string>>(() => new Set(ALLOWLISTED_EXERCISE_CLIP_IDS));
  const [selectedDayIdx, setSelectedDayIdx] = useState<number>(() => getTodayWeekdayIndex());
  const [planRotation, setPlanRotation] = useState(0);
  const [coachSheetOpen, setCoachSheetOpen] = useState(false);
  const [coachSheetTab, setCoachSheetTab] = useState<CoachSheetTab>('chat');

  // AccountGate owns authentication. Workspace persists revisions per UID.
  const activeAuthUser = getActiveUser();
  const cloudUser = activeAuthUser?.emailVerified
    ? { email: activeAuthUser.email || '', displayName: activeAuthUser.displayName || 'Member' }
    : null;
  const householdAccess = {mode:'local_only' as const,allowedProfileKeys:[...PROFILE_KEY_SLOTS]};
  const activeDraftRef = useRef(activeDraft);
  activeDraftRef.current = activeDraft;

  const allExercises = useMemo(
    () => [...customExercises, ...EXERCISES_CATALOG],
    [customExercises],
  );

  // Honest log-derived profile metrics for all active members (1 to 6)
  const profiles = useMemo<Record<string, HouseholdProfile>>(() => {
    const out: Record<string, HouseholdProfile> = {};
    for (const key of memberKeys) {
      const base = rawProfiles[key];
      if (!base) continue;
      const derived = deriveProfileMetricsFromLogs(base, workouts, trailSessions,new Date(),recoveryLogs);
      out[key] = { ...base, ...derived };
    }
    return out;
  }, [memberKeys, rawProfiles, workouts, trailSessions,recoveryLogs]);

  const activeProfile = profiles[activeProfileKey] ?? profiles[memberKeys[0]] ?? INITIAL_PROFILES.male;

  const canWriteActiveProfile = true;

  const activeProfileBasePlan = useMemo(
    () => getPlanForProfile(weeklyPlansByProfile, activeProfileKey, WEEKLY_PLAN_BY_PROFILE.male),
    [weeklyPlansByProfile, activeProfileKey],
  );

  const weeklyPlan = useMemo(() => {
    const base = activeProfileBasePlan;
    if (planRotation === 0) return base;
    return base.map((day, idx) => {
      const shifted = base[(idx + planRotation) % base.length];
      return {
        ...shifted,
        dayIndex: day.dayIndex,
        shortDay: day.shortDay,
        dayName: day.dayName,
      };
    });
  }, [activeProfileBasePlan, planRotation]);

  useEffect(() => {
    setAvailableClips(new Set(ALLOWLISTED_EXERCISE_CLIP_IDS));
    const warn = () => setStorageWarning('Offline installation is unavailable. Stay connected while using Gymie.');
    window.addEventListener('gymie-offline-unavailable', warn);
    return () => window.removeEventListener('gymie-offline-unavailable', warn);
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    const load = () => fetch('./journal.json', { signal: controller.signal, credentials: 'omit', cache:'no-cache' })
      .then(res => res.ok ? res.json() : null)
      .then(payload => {
        const issue = payload?.issue ?? payload;
        const journal = (globalThis as typeof globalThis & {GymieJournal:{validIssue:(data:unknown)=>boolean}}).GymieJournal;
        if (!journal.validIssue(issue)) return;
        setArticles(previous => previous.map(article => {
          const fresh = issue.articles[article.category];
          if (article.id === issue.date + article.category) return article;
          return {...article, id: issue.date + article.category, title: fresh.title, summary: fresh.body,
            weekLabel: issue.date, readTime:'1 min read', highlights:[], body: article.category === 'blood_types' ? ['Blood group alone does not determine a meal plan.'] : []};
        }));
      }).catch(() => {});
    void load();
    window.addEventListener('online', load);
    return () => { controller.abort(); window.removeEventListener('online', load); };
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [theme]);

  useEffect(() => {
    history.replaceState({...history.state,gymieTab:activeTab},'');
    try {localStorage.setItem('gymie_last_tab',JSON.stringify(activeTab))} catch {}
    const onBack = (event:PopStateEvent) => {
      const next = (event.state?.gymieTab || 'home') as AppTab;
      scrolls.current[activeTab]=window.scrollY;
      setCoachSheetOpen(false);
      setRecordId(undefined);
      setTabDirection(getTabTransitionDirection(activeTab, next));
      setActiveTabState(next);
    };
    window.addEventListener('popstate',onBack);
    const frame=requestAnimationFrame(()=>window.scrollTo({ top:scrolls.current[activeTab]||0,behavior:'instant' as ScrollBehavior }));
    return () => {cancelAnimationFrame(frame);window.removeEventListener('popstate',onBack)};
  }, [activeTab]);

  useEffect(() => {
    try {
      const snapshot: PersistedState = {
        activeProfileKey,
        theme,
        designThemeVersion: 3,
        profiles: rawProfiles,
        weeklyPlans: weeklyPlansByProfile,
        weeklyPlansVersion: 3,
        weeklyPlansCustomized,
        meals,
        workouts,
        bookings,
        communityPhotos,
        customExercises,
        trailSessions,
        bodyMetrics,
        articles,
      };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(snapshot));
    } catch { setStorageWarning('Storage full. Export your records in Account before leaving this screen.'); }
  }, [
    activeProfileKey,
    theme,
    rawProfiles,
    weeklyPlansByProfile,
    weeklyPlansCustomized,
    meals,
    workouts,
    bookings,
    communityPhotos,
    customExercises,
    trailSessions,
    bodyMetrics,
    articles,
  ]);

  useEffect(() => {
    try {
      localStorage.setItem(DEVICE_PREFS_KEY, JSON.stringify(devicePrefs));
    } catch {
      setStorageWarning('This change could not be saved. Check available device storage before closing Gymie.');
    }
  }, [devicePrefs]);

  useEffect(() => {
    const saveDraftNow = () => {
      try {
        if (activeDraftRef.current) {
          localStorage.setItem(ACTIVE_WORKOUT_KEY, JSON.stringify(activeDraftRef.current));
        } else {
          localStorage.removeItem(ACTIVE_WORKOUT_KEY);
        }
      } catch {
        // Ignore quota errors
      }
    };
    saveDraftNow();

    const onVisibility = () => {
      if (document.visibilityState === 'hidden') saveDraftNow();
    };
    window.addEventListener('pagehide', saveDraftNow);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('pagehide', saveDraftNow);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [activeDraft]);

  useEffect(() => {
    try {
      localStorage.setItem(EXERCISE_HISTORY_KEY, JSON.stringify(exerciseHistory));
    } catch {
      setStorageWarning('This change could not be saved. Check available device storage before closing Gymie.');
    }
  }, [exerciseHistory]);

  useEffect(() => {
    try {
      localStorage.setItem(COACHING_MEMORY_KEY, JSON.stringify(coachingMemories));
    } catch {
      setStorageWarning('This change could not be saved. Check available device storage before closing Gymie.');
    }
  }, [coachingMemories]);



  // Apply & persist accessibility, contrast, text scale, accent palette, and locale (§22, §26, §38)
  useEffect(() => {
    applyAppPreferencesToDocument(appPreferences);
    saveAppPreferences(appPreferences);
  }, [appPreferences]);

  useEffect(() => {
    try { localStorage.setItem(HYDRATION_KEY, JSON.stringify(hydrationLogs)); } catch { setStorageWarning('This change could not be saved. Check device storage.'); }
  }, [hydrationLogs]);

  useEffect(() => {
    try { localStorage.setItem(RECOVERY_KEY, JSON.stringify(recoveryLogs)); } catch { setStorageWarning('This change could not be saved. Check device storage.'); }
  }, [recoveryLogs]);

  useEffect(() => {
    try { localStorage.setItem(CHALLENGES_KEY, JSON.stringify(challenges)); } catch { setStorageWarning('This change could not be saved. Check device storage.'); }
  }, [challenges]);

  useEffect(() => {
    try { localStorage.setItem(GOALS_KEY, JSON.stringify(personalGoals)); } catch { setStorageWarning('This change could not be saved. Check device storage.'); }
  }, [personalGoals]);

  useEffect(() => {
    try { localStorage.setItem(SCHEDULED_SESSIONS_KEY, JSON.stringify(scheduledSessions)); } catch { setStorageWarning('This change could not be saved. Check device storage.'); }
  }, [scheduledSessions]);

  useEffect(() => {
    try { localStorage.setItem(DAILY_STEPS_KEY, JSON.stringify(dailySteps)); } catch { setStorageWarning('This change could not be saved. Check device storage.'); }
  }, [dailySteps]);

  // Keep track of any active GPS route draft for the persistent Quick-Return Active Session Bar (§49)
  useEffect(() => {
    const checkRouteDraft = () => {
      try {
        const raw = localStorage.getItem(ACTIVE_ROUTE_KEY+'_'+activeProfileKey) || localStorage.getItem('gymie_active_trail_v1_'+activeProfileKey);
        if (!raw) {
          setActiveRouteDraftLabel(null);
          return;
        }
        const parsed = JSON.parse(raw) as { trailName?: string | null; activityType?: string };
        setActiveRouteDraftLabel(parsed.trailName || `${parsed.activityType || 'GPS'} Route`);
      } catch {
        setActiveRouteDraftLabel(null);
      }
    };
    checkRouteDraft();
    window.addEventListener('storage', checkRouteDraft);
    return () => window.removeEventListener('storage', checkRouteDraft);
  }, [activeTab,activeProfileKey]);

  // Keyboard navigation shortcuts Alt+1..5 (§23 & §27)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (!e.altKey || e.ctrlKey || e.metaKey) return;
      const target = e.target as HTMLElement | null;
      if (target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) return;
      const tabMap: Record<string, AppTab> = {
        '1': 'train',
        '2': 'fuel',
        '3': 'trails',
        '4': 'progress',
        '5': 'account',
      };
      const matched = tabMap[e.key];
      if (matched) {
        e.preventDefault();
        setActiveTab(matched);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [setActiveTab]);

  // Add / Remove members (1 to 6 people, no relationship labels)
  const handleAddMember = useCallback(
    (name: string): ProfileKey | null => {
      const existing = Object.keys(rawProfiles);
      if (existing.length >= MAX_GROUP_MEMBERS) return null;
      const nextKey = getNextAvailableProfileKey(existing);
      if (!nextKey) return null;
      const created = createGroupMemberProfile({ profileKey: nextKey, name });
      setRawProfiles((prev) => ({ ...prev, [nextKey]: created }));
      return nextKey;
    },
    [rawProfiles],
  );

  const handleRemoveMember = useCallback(
    (key: ProfileKey) => {
      setRawProfiles((prev) => {
        const keys = Object.keys(prev);
        if (keys.length <= 1 || !prev[key]) return prev;
        const next = { ...prev };
        delete next[key];
        if (activeProfileKey === key) {
          const fallback = PROFILE_KEY_SLOTS.find((s) => Boolean(next[s])) ?? 'male';
          setActiveProfileKey(fallback);
        }
        return next;
      });
    },
    [activeProfileKey],
  );

  const handleLogBodyMetric = useCallback((entry: Omit<BodyMetricEntry, 'id'>) => {
    const created: BodyMetricEntry = {
      ...entry,
      id: `bm-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    };
    setBodyMetrics((prev) => [...prev, created]);
  }, []);

  const handleDeleteBodyMetric = useCallback((id: string) => {
    setBodyMetrics((prev) => prev.filter((b) => b.id !== id));
  }, []);

  // Core daily workout loop
  const handleStartSession = useCallback(
    (title: string, items: ExerciseItem[], dayIndex: number | null) => {
      if (!canWriteActiveProfile) {
        window.alert('Choose your own profile to log this session.');
        return;
      }
      const current = activeDraftRef.current;
      if (current) {
        if (current.profileKey !== activeProfileKey) {
          window.alert('A workout is in progress for the other profile. Finish or discard it on that profile first.');
          return;
        }
        setActiveTab('train');
        return;
      }
      if (!items.length) { window.alert('Add a movement to this day first.'); return; }
      const resolved = items;
      const draft = createActiveWorkoutDraft({
        profileKey: activeProfileKey,
        title,
        dayIndex,
        exercises: resolved,
        lastPerformanceMap: exerciseHistory[activeProfileKey] ?? {},
      });
      setActiveDraft(draft);
      setActiveTab('train');
    },
    [activeProfileKey, canWriteActiveProfile, exerciseHistory],
  );

  const handleStartDayWorkout = useCallback(
    (day: WorkoutPlanDay) => {
      const resolved = day.exerciseIds
        .map((id) => allExercises.find((e) => e.id === id))
        .filter((e): e is ExerciseItem => Boolean(e));
      handleStartSession(day.title, resolved, day.dayIndex);
    },
    [allExercises, handleStartSession],
  );

  const handleResumeWorkout = useCallback(() => {
    setActiveTab('train');
  }, []);

  const handleUpdateDraft = useCallback(
    (updater: (draft: ActiveWorkoutDraft) => ActiveWorkoutDraft) => {
      setActiveDraft((prev) => (prev ? updater(prev) : prev));
    },
    [],
  );

  const handleFinishDraft = useCallback(
    (workout: Omit<LoggedWorkout, 'id'>, summary: CompletedWorkoutSummary) => {
      const localItem: LoggedWorkout = {
        ...workout,
        planDayIndex: activeDraftRef.current?.dayIndex ?? null,
        setsByExId: activeDraftRef.current?.setsByExId,
        id: `w-${Date.now()}`,
        loggedAtIso: workout.loggedAtIso || summary.completedAtIso,
      };
      setWorkouts((prev) => [localItem, ...prev]);

      if (summary.exerciseSummaries.length > 0) {
        setExerciseHistory((prev) => {
          const nextForProfile = { ...(prev[workout.profileKey] ?? {}) };
          for (const rec of summary.exerciseSummaries) {
            nextForProfile[rec.exerciseId] = rec;
          }
          return { ...prev, [workout.profileKey]: nextForProfile };
        });
      }

      setActiveDraft(null);
    },
    [],
  );

  const handleCompleteRecovery = useCallback(
    (workout: Omit<LoggedWorkout, 'id'>) => {
      const localItem: LoggedWorkout = {
        ...workout,
        id: `rec-${Date.now()}`,
        loggedAtIso: workout.loggedAtIso || new Date().toISOString(),
      };
      setWorkouts((prev) => [localItem, ...prev]);
    },
    [],
  );

  const handleLogMeal = useCallback(
    (meal: Omit<LoggedMeal, 'id'>) => {
      const localMeal: LoggedMeal = {
        ...meal,
        id: `meal-${Date.now()}`,
        loggedAtIso: meal.loggedAtIso || new Date().toISOString(),
      };
      setMeals((prev) => [localMeal, ...prev]);
      announce(`Logged ${meal.name} (${meal.calories} kcal).`);

    },
    [announce],
  );

  const handleUpdateMeal = useCallback(
    (mealId: string, updated: Omit<LoggedMeal, 'id'>) => {
      setMeals((prev) =>
        prev.map((m) => (m.id === mealId ? { ...m, ...updated, id: mealId } : m)),
      );
      announce(`Updated ${updated.name} (${updated.calories} kcal).`);
    },
    [announce],
  );

  const handleRemoveMeal = useCallback(
    (mealId: string) => {
      setMeals((prev) => prev.filter((m) => m.id !== mealId));
    },
    [],
  );

  const handleUpdateHydration = useCallback(
    (patch: { waterDeltaMl?: number; coffeeDeltaCups?: number }) => {
      const today = getLocalIsoDate();
      setHydrationLogs((prev) => {
        const idx = prev.findIndex(
          (entry) => entry.profileKey === activeProfileKey && entry.loggedDate === today,
        );
        if (idx >= 0) {
          const current = prev[idx];
          const nextEntry: HydrationLogEntry = {
            ...current,
            waterMl: Math.max(0, Math.min(10000, current.waterMl + (patch.waterDeltaMl ?? 0))),
            coffeeCups: Math.max(0, Math.min(12, current.coffeeCups + (patch.coffeeDeltaCups ?? 0))),
            updatedAtIso: new Date().toISOString(),
          };
          return prev.map((e, i) => (i === idx ? nextEntry : e));
        }
        return [
          {
            id: `hyd-${Date.now()}`,
            profileKey: activeProfileKey,
            loggedDate: today,
            waterMl: Math.max(0, patch.waterDeltaMl ?? 0),
            coffeeCups: Math.max(0, patch.coffeeDeltaCups ?? 0),
            updatedAtIso: new Date().toISOString(),
          },
          ...prev,
        ];
      });
    },
    [activeProfileKey],
  );

  const handleLogRecovery = useCallback(
    (entry: Omit<RecoveryLogEntry, 'id'>) => {
      const created: RecoveryLogEntry = {
        ...entry,
        id: `rec-log-${Date.now()}`,
      };
      setRecoveryLogs((prev) => [created, ...prev]);
      setRawProfiles((prev) => {
        const base = prev[entry.profileKey];
        if (!base) return prev;
        return {
          ...prev,
          [entry.profileKey]: {
            ...base,
            vitalityPoints: base.vitalityPoints + entry.pointsAwarded,
          },
        };
      });
      announce(`Logged planned recovery: ${entry.label}. Earned ${entry.pointsAwarded} Momentum points.`);
    },
    [announce],
  );

  const handleAddGoal = useCallback((goal: Omit<PersonalGoalItem, 'id' | 'createdAtIso'>) => {
    const created: PersonalGoalItem = {
      ...goal,
      id: `goal-${Date.now()}`,
      createdAtIso: getLocalIsoDate(),
    };
    setPersonalGoals((prev) => [created, ...prev]);
  }, []);

  const handleDeleteGoal = useCallback((goalId: string) => {
    setPersonalGoals((prev) => prev.filter((g) => g.id !== goalId));
  }, []);

  const handleCreateChallenge = useCallback((challenge: Omit<ChallengeItem, 'id'>) => {
    const created: ChallengeItem = {
      ...challenge,
      id: `ch-${Date.now()}`,
    };
    setChallenges((prev) => [created, ...prev]);
  }, []);

  const handleToggleJoinChallenge = useCallback((challengeId: string, profileKey: ProfileKey) => {
    setChallenges((prev) =>
      prev.map((ch) => {
        if (ch.id !== challengeId) return ch;
        const joined = ch.participantKeys.includes(profileKey);
        return {
          ...ch,
          participantKeys: joined
            ? ch.participantKeys.filter((k) => k !== profileKey)
            : [...ch.participantKeys, profileKey],
        };
      }),
    );
  }, []);

  const handleToggleChallengeSharing = useCallback((challengeId: string) => {
    setChallenges((prev) =>
      prev.map((ch) => (ch.id === challengeId ? { ...ch, isShared: !ch.isShared } : ch)),
    );
  }, []);

  const handleScheduleSession = useCallback(
    (session: Omit<ScheduledTrainerSession, 'id'>) => {
      const created: ScheduledTrainerSession = {
        ...session,
        id: `sched-${Date.now()}`,
      };
      setScheduledSessions((prev) => [created, ...prev]);
      announce(`Scheduled AI Trainer session: ${session.title}.`);
    },
    [announce],
  );

  const handleUpdateScheduledSessionStatus = useCallback(
    (id: string, status: ScheduledTrainerSession['status']) => {
      setScheduledSessions((prev) =>
        prev.map((s) => (s.id === id ? { ...s, status } : s)),
      );
    },
    [],
  );

  const handleDeleteScheduledSession = useCallback((id: string) => {
    setScheduledSessions((prev) => prev.filter((s) => s.id !== id));
  }, []);

  const handleLogDailySteps = useCallback(
    (steps: number, source: DailyStepEntry['source']) => {
      const today = getLocalIsoDate();
      setDailySteps((prev) => {
        const filtered = prev.filter(
          (e) => !(e.profileKey === activeProfileKey && e.loggedDate === today),
        );
        return [
          {
            id: `steps-${Date.now()}`,
            profileKey: activeProfileKey,
            loggedDate: today,
            steps,
            source,
          },
          ...filtered,
        ];
      });
      announce(`Saved ${steps} daily steps.`);
    },
    [activeProfileKey, announce],
  );

  const onReading=useCallback((entry:DailyStepEntry)=>{
    setDailySteps(prev=>[entry,...prev.filter(e=>e.profileKey!==entry.profileKey||e.loggedDate!==entry.loggedDate)]);
  },[]);
  const handleUpdateAppPreferences = useCallback((patch: Partial<AppPreferences>) => {
    setAppPreferences((prev) => ({ ...prev, ...patch }));
  }, []);

  const handleExportUserData = useCallback(() => {
    const payload = {
      exportedAtIso: new Date().toISOString(),
      activeProfileKey,
      profiles: rawProfiles,
      workouts,
      meals,
      trailSessions,
      bodyMetrics,
      hydrationLogs,
      recoveryLogs,
      dailySteps,
      personalGoals,
      challenges,
      scheduledSessions,
      preferences: appPreferences,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `gymie-personal-backup-${getLocalIsoDate()}.json`;
    a.click();
    URL.revokeObjectURL(url);
    announce('Personal Gymie data backup downloaded.');
  }, [
    activeProfileKey,
    announce,
    appPreferences,
    bodyMetrics,
    challenges,
    dailySteps,
    hydrationLogs,
    meals,
    personalGoals,
    rawProfiles,
    recoveryLogs,
    scheduledSessions,
    trailSessions,
    workouts,
  ]);

  const handleResetLocalData = useCallback(() => {
    if(privateBuild) return;
    try {
      activeDraftRef.current=null;
      for(let n=localStorage.length-1;n>=0;n--){
        const key=localStorage.key(n);
        if(key?.startsWith('gymie_'))localStorage.removeItem(key);
      }
      location.replace(location.pathname);
    } catch {setStorageWarning('Device reset incomplete. Check this browser’s storage settings.');}
  }, [announce]);

  const handleUpdateClubPlan = useCallback(
    (item: ClubClassItem, status: 'planned' | 'booked' | 'waitlist', remove = false) => {
      const payload: ClubBooking & { remove?: boolean } = {
        profileKey: activeProfileKey,
        classId: item.id,
        classTitle: item.title,
        clubBrand: item.clubBrand,
        dayLabel: item.dayLabel,
        timeLabel: item.timeLabel,
        instructor: item.instructor,
        status,
        remove,
      };

      setBookings((prev) => {
        const filtered = prev.filter(
          (b) => !(b.classId === item.id && b.profileKey === activeProfileKey),
        );
        if (remove) return filtered;
        return [
          {
            profileKey: activeProfileKey,
            classId: item.id,
            classTitle: item.title,
            clubBrand: item.clubBrand,
            dayLabel: item.dayLabel,
            timeLabel: item.timeLabel,
            instructor: item.instructor,
            status,
          },
          ...filtered,
        ];
      });

    },
    [activeProfileKey],
  );

  const handleAddCustomExercise = useCallback(
    (ex: Omit<ExerciseItem, 'id'>) => {
      const created: ExerciseItem = { ...ex, id: `custom-${Date.now()}`, isCustom: true };
      setCustomExercises((prev) => [created, ...prev]);

    },
    [],
  );

  const handleSaveTrailSession = useCallback(
    (session: Omit<TrailSession, 'id'>) => {
      const created: TrailSession = {
        ...session,
        id: `trail-${Date.now()}`,
        loggedAtIso: session.loggedAtIso || new Date().toISOString(),
      };
      setTrailSessions((prev) => [created, ...prev]);
    },
    [],
  );

  const handleAddPhoto = useCallback(
    (photo: Omit<CommunityPhoto, 'id' | 'likes' | 'createdAt'>) => {
      const created: CommunityPhoto = {
        ...photo,
        id: `photo-${Date.now()}`,
        likes: 1,
        createdAt: 'Just now',
      };
      setCommunityPhotos((prev) => [created, ...prev]);

    },
    [],
  );

  const handleLikePhoto = useCallback(
    (photoId: string) => {
      setCommunityPhotos((prev) =>
        prev.map((p) => (p.id === photoId ? { ...p, likes: p.likes + 1 } : p)),
      );
    },
    [],
  );

  const handleUpdateProfile = useCallback(
    (
      key: ProfileKey,
      patch: Partial<
        Pick<
          HouseholdProfile,
          | 'name'
          | 'goal'
          | 'targetCalories'
          | 'targetProtein'
          | 'targetCarbs'
          | 'targetFats'
          | 'targetFibre'
          | 'clubBranch'
          | 'clubMemberId'
          | 'experienceLevel'
          | 'equipment'
          | 'weeklyDaysTarget'
          | 'ageYears'
          | 'heightCm'
          | 'bodyWeightKg'
          | 'sexOption'
          | 'activityLevel'
          | 'isPregnantOrBreastfeeding'
        >
      >,
    ) => {
      setRawProfiles((prev) => {
        const base = prev[key];
        if (!base) return prev;
        const updated: HouseholdProfile = { ...base, ...patch };

        return { ...prev, [key]: updated };
      });
    },
    [],
  );

  const handleRebuildTailoredPlan = useCallback(
    (
      key: ProfileKey,
      goalId: GoalPresetId,
      experienceLevel: ExperienceLevel,
      equipment: EquipmentSetup,
    ) => {
      const plan = buildTailoredWeeklyPlan({ goalId, experienceLevel, equipment });
      setWeeklyPlansByProfile((prev) => ({ ...prev, [key]: plan }));
      setWeeklyPlansCustomized(true);
      setPlanRotation(0);
    },
    [],
  );

  const handleImportWorkouts = useCallback(
    (rows: Omit<LoggedWorkout, 'id'>[]) => {
      const stamped = rows.map((r, i) => ({ ...r, id: `imp-${Date.now()}-${i}` }));
      setWorkouts((prev) => [...stamped, ...prev]);
    },
    [],
  );

  const handleQuickSelectDeviceOwner = useCallback((key: ProfileKey) => {
    setActiveProfileKey(key);
    setDevicePrefs({ setupDone: true, defaultProfileKey: key });
  }, []);

  const handleSaveFirstRunSetup = useCallback(
    (result: OnboardingResult) => {
      handleUpdateProfile(result.ownerKey, {
        name: result.name,
        goal: result.goalText,
        experienceLevel: result.experienceLevel,
        equipment: result.equipment,
        weeklyDaysTarget: result.weeklyDaysTarget,
        ageYears: result.ageYears,
        heightCm: result.heightCm,
        bodyWeightKg: result.bodyWeightKg,
        sexOption: result.sexOption,
        activityLevel: result.activityLevel,
        isPregnantOrBreastfeeding: result.isPregnantOrBreastfeeding,
        clubBranch: result.trainingLocation,
        targetCalories: result.targetCalories,
        targetProtein: result.targetProtein,
        targetCarbs: result.targetCarbs,
        targetFats: result.targetFats,
        targetFibre: result.targetFibre,
      });
      if (result.bodyWeightKg && result.bodyWeightKg >= 30) {
        handleLogBodyMetric({
          profileKey: result.ownerKey,
          weightKg: Number(result.bodyWeightKg.toFixed(1)),
          loggedDate: getLocalIsoDate(),
          note: 'Starting weight',
        });
      }
      if (result.applyTailoredPlan) {
        handleRebuildTailoredPlan(
          result.ownerKey,
          result.goalId,
          result.experienceLevel,
          result.equipment,
        );
      }
      setActiveProfileKey(result.ownerKey);
      setDevicePrefs({
        setupDone: true,
        onboardingV2Done: true,
        defaultProfileKey: result.ownerKey,
      });
      setFirstRunModalOpen(false);
      setActiveTab('home');
      announce(`Welcome ${result.name}! Your personalised Gymie plan is ready.`);
    },
    [announce, handleLogBodyMetric, handleRebuildTailoredPlan, handleUpdateProfile, setActiveTab],
  );

  const handleApplyFullWeeklyPlan = useCallback(
    (days: WorkoutPlanDay[]) => {
      if (!Array.isArray(days) || days.length === 0) return;
      setWeeklyPlansByProfile((prev) => ({ ...prev, [activeProfileKey]: days }));
      setWeeklyPlansCustomized(true);
      setPlanRotation(0);
      setActiveTab('train');
    },
    [activeProfileKey, setActiveTab],
  );

  const handleSplashDismiss = useCallback(() => {
    setShowSplash(false);
    if (initialDraft) return;
    // Stage 2 (§02): Distinct illustrated first-time onboarding after auth/verification
    const needsOnboarding =
      forceOnboardingFromLink || !devicePrefs.setupDone;
    if (needsOnboarding) {
      setFirstRunModalOpen(true);
    }
  }, [
    devicePrefs.onboardingV2Done,
    devicePrefs.setupDone,
    forceOnboardingFromLink,
    initialDraft,
  ]);

  const handleSavePlanDay = useCallback(
    (
      dayIndex: number,
      patch: {
        title: string;
        focus: string;
        durationMin: number;
        exerciseIds: string[];
      },
    ) => {
      setWeeklyPlansByProfile((prev) => {
        const ensured = prev[activeProfileKey]
          ? prev
          : {
              ...prev,
              [activeProfileKey]: getPlanForProfile(prev, activeProfileKey, WEEKLY_PLAN_BY_PROFILE.male),
            };
        return updateWeeklyPlanDay(ensured, activeProfileKey, dayIndex, patch);
      });
      setWeeklyPlansCustomized(true);
    },
    [activeProfileKey],
  );

  const handleResetProfileWeek = useCallback(() => {
    setWeeklyPlansByProfile((prev) =>
      resetProfileWeeklyPlan(prev, WEEKLY_PLAN_BY_PROFILE, activeProfileKey),
    );
    setWeeklyPlansCustomized(false);
    setPlanRotation(0);
  }, [activeProfileKey]);

  const handleApplyWeightTarget = useCallback(
    (exerciseId: string, nextKg: number) => {
      if (!Number.isFinite(nextKg) || nextKg <= 0) return;
      setExerciseHistory((prev) => {
        const currentForProfile = prev[activeProfileKey] ?? {};
        const existing = currentForProfile[exerciseId];
        if (!existing) return prev;
        return {
          ...prev,
          [activeProfileKey]: {
            ...currentForProfile,
            [exerciseId]: {
              ...existing,
              targetKg: nextKg === existing.weightKg ? undefined : Number(nextKg.toFixed(1)),
            },
          },
        };
      });
    },
    [activeProfileKey],
  );
  const handleOpenCoachTeam = useCallback((tab: CoachSheetTab = 'chat') => {
    setCoachSheetTab(tab);
    setCoachSheetOpen(true);
  }, []);

  const handleAddMemory = useCallback(
    (category: CoachingMemoryCategory, note: string) => {
      const clean = sanitizeMemoryNote(category, note);
      if (!clean) return;
      const item: CoachingMemoryItem = {
        id: `mem-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        category: clean.category,
        note: clean.note,
        createdAtIso: new Date().toISOString(),
      };
      setCoachingMemories((prev) => ({
        ...prev,
        [activeProfileKey]: [item, ...(prev[activeProfileKey] ?? [])].slice(0, 30),
      }));
    },
    [activeProfileKey],
  );

  const handleDeleteMemory = useCallback(
    (id: string) => {
      setCoachingMemories((prev) => ({
        ...prev,
        [activeProfileKey]: (prev[activeProfileKey] ?? []).filter((m) => m.id !== id),
      }));
    },
    [activeProfileKey],
  );

  useEffect(()=>{
    if(new URLSearchParams(location.search).get('reminder')==='coach') handleOpenCoachTeam('schedule');
    const openReminder=(event:MessageEvent)=>{
      if(event.data?.type!=='gymie-open')return;
      const {tab,kind}=event.data;
      if(['train','account','progress','home'].includes(tab))setActiveTab(tab);
      if(kind==='coach')handleOpenCoachTeam('schedule');
    };
    navigator.serviceWorker?.addEventListener('message',openReminder);
    return ()=>navigator.serviceWorker?.removeEventListener('message',openReminder);
  },[handleOpenCoachTeam,setActiveTab]);
  const handleExecuteCoachAction = useCallback(
    (action: CoachProposedAction): string => {
      const ts = Date.now();
      const draft = activeDraftRef.current;

      if (action.type === 'log_active_set') {
        if (!draft || draft.profileKey !== activeProfileKey) {
          return 'Start a workout session first to log a live set.';
        }
        const currentEx = draft.exercises[draft.currentExIndex] ?? draft.exercises[0];
        if (!currentEx) return 'No active exercise found.';
        const rows =
          draft.setsByExId[currentEx.id] ??
          buildInitialSetsForExercise(currentEx, exerciseHistory[activeProfileKey]?.[currentEx.id] ?? null);
        const activeIdx = findActiveSetIndex(rows);
        if (rows[activeIdx]?.done) {
          return `All sets for ${currentEx.name} are already completed.`;
        }
        setActiveDraft((prev) => {
          if (!prev || prev.profileKey !== activeProfileKey) return prev;
          const prevRows =
            prev.setsByExId[currentEx.id] ??
            buildInitialSetsForExercise(currentEx, exerciseHistory[activeProfileKey]?.[currentEx.id] ?? null);
          const idx = findActiveSetIndex(prevRows);
          const patchedRows = prevRows.map((row, i) =>
            i === idx
              ? { ...row, weightKg: action.weightKg, reps: action.reps, effort: action.effort }
              : row,
          );
          const patchedDraft: ActiveWorkoutDraft = {
            ...prev,
            setsByExId: { ...prev.setsByExId, [currentEx.id]: patchedRows },
            updatedAtMs: ts,
          };
          return completeOrToggleSet(patchedDraft, currentEx, idx, true, ts, currentEx.restSeconds);
        });
        return `Logged Set #${activeIdx + 1} (${action.weightKg} kg × ${action.reps}, ${action.effort}) & started rest timer.`;
      }

      if (action.type === 'swap_active_exercise') {
        if (!draft || draft.profileKey !== activeProfileKey) {
          return 'Start a workout session first to swap an exercise.';
        }
        const chosen = allExercises.find((e) => e.id === action.exerciseId);
        if (!chosen) return 'Replacement exercise not found in library.';
        const perf = exerciseHistory[activeProfileKey]?.[chosen.id] ?? null;
        setActiveDraft((prev) =>
          prev && prev.profileKey === activeProfileKey
            ? swapExerciseInDraft(prev, prev.currentExIndex, chosen, perf, ts)
            : prev,
        );
        return `Swapped active exercise to ${chosen.name}.`;
      }

      if (action.type === 'set_rest_timer') {
        if (!draft || draft.profileKey !== activeProfileKey) {
          return 'Start a workout session first to run the rest timer.';
        }
        setActiveDraft((prev) =>
          prev && prev.profileKey === activeProfileKey
            ? {
                ...prev,
                restEndsAtMs: ts + action.seconds * 1000,
                restDurationSec: action.seconds,
                updatedAtMs: ts,
              }
            : prev,
        );
        return `Rest timer running for ${action.seconds}s.`;
      }

      if (action.type === 'save_memory') {
        handleAddMemory(action.category, action.note);
        return 'Saved to Coaching Notes.';
      }

      if (action.type === 'update_weight_target') {
        handleApplyWeightTarget(action.exerciseId, action.nextKg);
        return `Updated ${action.exerciseName} target to ${action.nextKg} kg.`;
      }

      if (action.type === 'update_nutrition_targets') {
        handleUpdateProfile(activeProfileKey, {
          targetCalories: action.targetCalories,
          targetProtein: action.targetProtein,
        });
        return `Targets updated to ${action.targetCalories} kcal · ${action.targetProtein} g protein.`;
      }

      return 'Action applied.';
    },
    [
      activeProfileKey,
      allExercises,
      exerciseHistory,
      handleAddMemory,
      handleApplyWeightTarget,
      handleUpdateProfile,
    ],
  );

  const todayDate = getLocalIsoDate();
  const todayProfileMacros = useMemo(
    () =>
      sumMealMacros(
        meals.filter((m) => m.profileKey === activeProfileKey && m.loggedDate === todayDate),
      ),
    [meals, activeProfileKey, todayDate],
  );

  const hasActiveDraftForProfile = Boolean(
    activeDraft && activeDraft.profileKey === activeProfileKey,
  );

  const todayHydration = useMemo(
    () =>
      hydrationLogs.find(
        (h) => h.profileKey === activeProfileKey && h.loggedDate === todayDate,
      ),
    [hydrationLogs, activeProfileKey, todayDate],
  );

  const navItems: { id: AppTab; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
    { id: 'train', label: tString(appPreferences.locale, 'nav_train'), icon: Dumbbell },
    { id: 'fuel', label: tString(appPreferences.locale, 'nav_fuel'), icon: Utensils },
    { id: 'trails', label: tString(appPreferences.locale, 'nav_trails'), icon: Compass },
    { id: 'progress', label: tString(appPreferences.locale, 'nav_progress'), icon: BarChart3 },
    { id: 'account', label: tString(appPreferences.locale, 'nav_account'), icon: User },
  ];

  const showQuickReturnWorkout = hasActiveDraftForProfile && activeTab !== 'train' && activeTab !== 'home';
  const showQuickReturnRoute = Boolean(activeRouteDraftLabel) && activeTab !== 'trails';

  return (
    <MotionConfig reducedMotion="user">
    <div className="min-h-[100dvh] bg-[#F8FAFC] text-slate-900 dark:bg-[#0B1120] dark:text-slate-100">
      {/* WCAG Skip-to-Main Link (§20, §23, §27) */}
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[100] focus:rounded-xl focus:bg-blue-600 focus:px-4 focus:py-2.5 focus:text-xs focus:font-extrabold focus:text-white focus:shadow-lg"
      >
        {tString(appPreferences.locale, 'skip_to_main')}
      </a>

      {storageWarning && <div role="alert" className="bg-amber-100 text-slate-950 p-4">{storageWarning}</div>}
      {/* Global Screen-Reader Status Announcer (§20) */}
      <div role="status" aria-live="polite" aria-atomic="true" className="sr-only">
        {liveAnnouncement}
      </div>

      <AnimatePresence>
        {showSplash && <SplashScreen key="splash" onDismiss={handleSplashDismiss} />}
      </AnimatePresence>

      {/* Clean Consistent Top Bar (§28 & §39): Avatar (Account) | Gymie. | Nudge Bell + @Gymie AI */}
      <header className="gy-top sticky top-0 z-30 border-b border-slate-200/90 bg-white/95 backdrop-blur-md pt-safe px-safe dark:border-slate-800 dark:bg-[#0B1120]/95">
        <div className="mx-auto flex h-14 max-w-7xl items-center justify-between gap-1 px-3 sm:h-16 sm:px-5 lg:px-8">
          <div className="flex items-center gap-3 lg:gap-7">
            <motion.button
              type="button"
              whileTap={{ scale: 0.95 }}
              transition={TACTILE_SPRING}
              onClick={() => setActiveTab('home')}
              aria-label="Gymie Home" aria-current={activeTab==='home'?'page':undefined}
              className="flex min-h-11 items-center gap-1.5 text-left whitespace-nowrap shrink-0"
            >
              <img alt="" src={BRAND_ASSETS.logo} width="32" height="32" className="rounded-[10px]"/>
              <span className="font-display text-xl font-black tracking-tight text-slate-950 dark:text-white">
                Gymie<span className="text-blue-600 dark:text-blue-400">.</span>
              </span>
            </motion.button>

            <nav aria-label="Primary navigation" className="hidden md:flex items-center gap-3 lg:gap-6">
              {navItems.map((item) => {
                const active = activeTab === item.id;
                return (
                  <motion.button
                    key={item.id}
                    type="button"
                    whileTap={{ scale: 0.95 }}
                    transition={TACTILE_SPRING}
                    onClick={() => setActiveTab(item.id)}
                    aria-current={active ? 'page' : undefined}
                    className={`relative min-h-[44px] text-sm font-bold transition-colors whitespace-nowrap shrink-0 ${
                      active
                        ? 'text-blue-600 dark:text-blue-400'
                        : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                    }`}
                  >
                    {item.label}
                    {active && (
                      <motion.span
                        layoutId="desktop-tab-indicator"
                        transition={CARD_BOUNDS_SPRING}
                        className="absolute bottom-0 left-0 right-0 h-0.5 rounded-full bg-blue-600 dark:bg-blue-400"
                      />
                    )}
                  </motion.button>
                );
              })}
            </nav>
          </div>

          <div className="gy-actions">
            <motion.button
              type="button"
              whileHover={{ rotate: [0, -14, 14, -8, 0], scale: 1.05 }}
              whileTap={{ scale: 0.9 }}
              transition={{ duration: 0.45 }}
              onClick={() => {
                triggerGymHaptic('tap');
                setNudgeOpen(true);
              }}
              aria-label="Send Partner Nudge"
              className="flex h-11 w-11 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-700 hover:border-blue-400 hover:text-blue-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
            >
              <Bell className="h-[19px] w-[19px]" />
            </motion.button>
            <motion.button
              type="button"
              whileHover={{ scale: 1.03, y: -1 }}
              whileTap={{ scale: 0.94 }}
              transition={TACTILE_SPRING}
              onClick={() => {
                triggerGymHaptic('tap');
                handleOpenCoachTeam('chat');
              }}
              aria-label="Open Gymie AI Personal Trainer Team"
              className="inline-flex min-h-11 items-center gap-1.5 rounded-full bg-blue-600 px-2 lg:px-3.5 text-xs font-extrabold text-white shadow-sm hover:bg-blue-700 whitespace-nowrap"
            >
              <Sparkles className="h-[18px] w-[18px]" />
              <span>AI coach</span>
            </motion.button>
          <motion.button
            type="button"
            whileHover={{ scale: 1.02 }}
            whileTap={{ scale: 0.95 }}
            transition={TACTILE_SPRING}
            onClick={() => setActiveTab('account')}
            aria-label={`Account and settings for ${activeProfile.name}`}
            className="gy-avatar" title={activeProfile.name}
          >
            <span>{activeProfile.name.slice(0,2).toUpperCase()}</span>
          </motion.button>
          </div>
        </div>
      </header>

      {/* Persistent Quick-Return Active Session Bar Across All Modules (§49) */}
      {(showQuickReturnWorkout || showQuickReturnRoute) && (
        <div
          role="region"
          aria-label="Active session quick return"
          className="border-b border-blue-200 bg-blue-600 px-4 py-2 text-white dark:border-blue-900"
        >
          <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2 sm:px-6 lg:px-8">
            <div className="flex items-center gap-2 text-xs font-extrabold">
              <Activity className="h-4 w-4 shrink-0" />
              <span>
                {showQuickReturnWorkout && activeDraft
                  ? `Workout · ${activeDraft.title}`
                  : `GPS · ${activeRouteDraftLabel}`}
              </span>
            </div>
            <div className="flex items-center gap-2">
              {showQuickReturnWorkout && (
                <button
                  type="button"
                  onClick={() => setActiveTab('train')}
                  className="inline-flex min-h-11 items-center gap-1 rounded-full bg-white px-3 text-[11px] font-extrabold text-blue-700 hover:bg-blue-50"
                >
                  <span>{tString(appPreferences.locale, 'return_active_workout')}</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              )}
              {showQuickReturnRoute && (
                <button
                  type="button"
                  onClick={() => setActiveTab('trails')}
                  className="inline-flex min-h-11 items-center gap-1 rounded-full bg-white px-3 text-[11px] font-extrabold text-blue-700 hover:bg-blue-50"
                >
                  <span>{tString(appPreferences.locale, 'return_active_route')}</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      <React.Suspense fallback={<div role="status" className="mx-auto max-w-md p-8">Opening Gymie…</div>}>
      <main
        id="main-content"
        tabIndex={-1}
        className={`mx-auto max-w-7xl px-4 pt-4 focus:outline-none sm:px-6 lg:px-8 lg:pt-7 ${
          activeTab === 'train' && hasActiveDraftForProfile
            ? 'pb-[calc(15rem+env(safe-area-inset-bottom,0px))] md:pb-44'
            : 'pb-[calc(6.5rem+env(safe-area-inset-bottom,0px))] md:pb-12'
        }`}
      >
        <AnimatePresence mode="wait" initial={false} custom={tabDirection}>
          {activeTab !== 'trails' && (
            <motion.div
              key={activeTab}
              custom={tabDirection}
              variants={buildTabSlideVariants(tabDirection)}
              initial="initial"
              animate="animate"
              exit="exit"
            >
            {activeTab === 'home' && (
              <HomeView
                dailyTraining={canWriteActiveProfile && <DailyTraining key={activeProfileKey} profile={activeProfile} exercises={allExercises} day={weeklyPlan[selectedDayIdx]} onStart={handleStartSession}/>}
                profile={activeProfile}
                profiles={profiles}
                memberKeys={memberKeys}
                activeProfileKey={activeProfileKey}
                onSelectProfile={setActiveProfileKey}
                showFirstRunCard={!devicePrefs.setupDone}
                onQuickSelectDeviceOwner={handleQuickSelectDeviceOwner}
                onOpenFirstRunSetup={() => setFirstRunModalOpen(true)}
                onDismissFirstRun={() =>
                  setDevicePrefs((prev) => ({
                    ...prev,
                    setupDone: true,
                    onboardingV2Done: true,
                  }))
                }
                weeklyPlan={weeklyPlan}
                selectedDayIdx={selectedDayIdx}
                onSelectDay={setSelectedDayIdx}
                onEditPlanDay={(dayIndex) => setEditingPlanDayIdx(dayIndex)}
                onRefreshPlan={() => {const rotated=weeklyPlan.map(({dayIndex,shortDay,dayName},i)=>({...weeklyPlan[(i+1)%weeklyPlan.length],dayIndex,shortDay,dayName}));setWeeklyPlansByProfile(prev=>({...prev,[activeProfileKey]:rotated}));setWeeklyPlansCustomized(true);}}
                onStartDayWorkout={handleStartDayWorkout}
                activeDraft={hasActiveDraftForProfile ? activeDraft : null}
                onResumeWorkout={handleResumeWorkout}
                onNavigate={setActiveTab}
                articles={articles}
                onReplaceArticle={(fresh) =>
                  setArticles((prev) => prev.map((a) => (a.category === fresh.category ? fresh : a)))
                }
                todayCalories={todayProfileMacros.calories}
                todayProtein={todayProfileMacros.protein}
                isSignedIn={Boolean(cloudUser)}
                regionHint={regionHint}
                workouts={workouts}
                exerciseHistory={exerciseHistory[activeProfileKey] ?? {}}
                onApplyWeightTarget={handleApplyWeightTarget}
                onOpenCoachTeam={handleOpenCoachTeam}
                memoryCount={(coachingMemories[activeProfileKey] ?? []).length}
              />
            )}

            {activeTab === 'train' && (
              <TrainView key={activeProfileKey}
                profile={activeProfile}
                exercises={allExercises}
                weeklyPlan={weeklyPlan}
                selectedDayIdx={selectedDayIdx}
                onSelectDay={setSelectedDayIdx}
                onEditPlanDay={(dayIndex) => setEditingPlanDayIdx(dayIndex)}
                activeDraft={hasActiveDraftForProfile ? activeDraft : null}
                lastPerformanceMap={exerciseHistory[activeProfileKey] ?? {}}
                availableClips={availableClips}
                onStartSession={handleStartSession}
                onUpdateDraft={handleUpdateDraft}
                onFinishDraft={handleFinishDraft}
                onDiscardDraft={() => setActiveDraft(null)}
                bookings={bookings}
                onUpdateClubPlan={handleUpdateClubPlan}
                onAddCustomExercise={handleAddCustomExercise}
                onCompleteRecovery={handleCompleteRecovery}
                onApplyTemplateToDay={(dayIndex, tpl) =>
                  handleSavePlanDay(dayIndex, {
                    title: tpl.title,
                    focus: tpl.subtitle,
                    durationMin: tpl.durationMin,
                    exerciseIds: tpl.exerciseIds,
                  })
                }
                onOpenCoachTeam={handleOpenCoachTeam}
                onOpenChatGptAddon={() => setChatGptOpen(true)}
                memories={coachingMemories[activeProfileKey] ?? []}
                onNavigate={setActiveTab}
              />
            )}

            {activeTab === 'fuel' && (
              <FuelView wearableActiveKcal={dailySteps.find(e=>e.profileKey===activeProfileKey && e.loggedDate===todayDate)?.activeCaloriesKcal} key={activeProfileKey} recordId={recordId} onOpenCoach={()=>handleOpenCoachTeam()} onOpenReports={()=>setActiveTab('progress')}
                profile={activeProfile}
                meals={meals}
                workouts={workouts}
                trailActivities={trailSessions}
                todayHydration={todayHydration}
                onUpdateHydration={handleUpdateHydration}
                onLogMeal={handleLogMeal}
                onUpdateMeal={handleUpdateMeal}
                onRemoveMeal={handleRemoveMeal}
                isSignedIn={Boolean(cloudUser)}
                canWriteProfile={canWriteActiveProfile}
                regionHint={regionHint}
              />
            )}

            {activeTab === 'progress' && (
              <ProgressView
                profiles={profiles}
                memberKeys={memberKeys}
                activeProfileKey={activeProfileKey}
                onSelectProfile={setActiveProfileKey}
                onAddMember={handleAddMember}
                onRemoveMember={handleRemoveMember}
                onUpdateProfile={handleUpdateProfile}
                onRebuildTailoredPlan={handleRebuildTailoredPlan}
                onOpenFirstRunSetup={() => setFirstRunModalOpen(true)}
                bodyMetrics={bodyMetrics}
                onLogBodyMetric={handleLogBodyMetric}
                onDeleteBodyMetric={handleDeleteBodyMetric}
                communityPhotos={communityPhotos}
                onAddPhoto={handleAddPhoto}
                onLikePhoto={handleLikePhoto}
                workouts={workouts}
                meals={meals}
                trailActivities={trailSessions}
                hydrationLogs={hydrationLogs}
                recoveryLogs={recoveryLogs}
                dailySteps={dailySteps}
                personalGoals={personalGoals}
                challenges={challenges}
                onLogRecovery={handleLogRecovery}
                onAddGoal={handleAddGoal}
                onDeleteGoal={handleDeleteGoal}
                onCreateChallenge={handleCreateChallenge}
                onToggleJoinChallenge={handleToggleJoinChallenge}
                onToggleChallengeSharing={handleToggleChallengeSharing}
                onNavigateTab={(tab,id)=>{
                  if(id && (tab==='train'||tab==='progress')){setDetail(id);return;}
                  setActiveTab(tab);setRecordId(id)
                }}
                onApplyRecommendation={(exerciseId, nextKg) => {
                  handleApplyWeightTarget(exerciseId, nextKg);
                  announce(`Updated target working weight to ${nextKg} kg.`);
                }}
                exercises={allExercises}
                exerciseHistory={exerciseHistory[activeProfileKey] ?? {}}
                memories={coachingMemories[activeProfileKey] ?? []}
                todayCalories={todayProfileMacros.calories}
                todayProtein={todayProfileMacros.protein}
                regionHint={regionHint}
                onImportWorkouts={handleImportWorkouts}
                theme={theme}
                onToggleTheme={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
                cloudUser={cloudUser}
                householdAccess={householdAccess}
                onReplaySplash={() => setShowSplash(true)}
                onOpenPartnerNudge={() => setNudgeOpen(true)}
                canWriteProfile={canWriteActiveProfile}
              />
            )}

            {activeTab === 'account' && (
              <>
              <AccountView
                profiles={profiles}
                memberKeys={memberKeys}
                activeProfileKey={activeProfileKey}
                onSelectProfile={setActiveProfileKey}
                onAddMember={handleAddMember}
                onRemoveMember={handleRemoveMember}
                onUpdateProfile={handleUpdateProfile}
                onImportWorkouts={handleImportWorkouts}
                onOpenFirstRunSetup={() => setFirstRunModalOpen(true)}
                onOpenAuthGate={() => openAccountSection('membership')}
                onReplaySplash={() => setShowSplash(true)}
                onOpenChatGptAddon={() => setChatGptOpen(true)}
                onOpenPartnerNudge={() => setNudgeOpen(true)}
                theme={theme}
                onToggleTheme={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
                appPreferences={appPreferences}
                onUpdateAppPreferences={handleUpdateAppPreferences}
                dailySteps={dailySteps}
                onLogDailySteps={handleLogDailySteps}
                onExportUserData={handleExportUserData}
                onResetLocalData={privateBuild?undefined:handleResetLocalData}
                cloudUser={cloudUser}
                canWriteProfile={canWriteActiveProfile}
              />
              </>
            )}
            </motion.div>
          )}
        </AnimatePresence>
        {(routesVisited || activeTab==='trails') && (
          <motion.div
            hidden={activeTab!=='trails'}
            initial={false}
            animate={activeTab === 'trails' ? { opacity: 1, x: 0, y: 0 } : { opacity: 0, x: tabDirection * -14, y: 4 }}
            transition={{ ...SCREEN_SPRING_TRANSITION, opacity: { duration: 0.2, ease: D3_SETTLE_EASE } }}
          >
              <TrailsView key={activeProfileKey} recordId={recordId} onOpenCoach={()=>handleOpenCoachTeam()} onOpenReports={()=>setActiveTab('progress')}
                profile={activeProfile}
                trailSessions={trailSessions}
                onSaveTrailSession={handleSaveTrailSession}
                canWriteProfile={canWriteActiveProfile}
                regionHint={regionHint}
                theme={theme}
              />
          </motion.div>
        )}
        <section className="account-connections" hidden={activeTab!=='account'}>
          <h2>Connections</h2>
          <div className="account-list">
            {activeTab==='account' && <>
              <AccountSection id="membership" label={privateBuild?'Sign-in, sync & challenges':'Device storage'} icon="account">
                <AccountAccess profileKey={activeProfileKey} workouts={workouts} trails={trailSessions} recovery={recoveryLogs}/>
              </AccountSection>
              <BackupPanel signedIn={!!cloudUser}/>
              <LegacyImport/>
              <AccountSection id="account-music" label="Workout music" icon="music"><MusicBar /></AccountSection>
            </>}
            <AccountSection id="account-health" label="Apple Health" icon="health">
        <DeviceHealth profileKey={activeProfileKey} onReading={onReading} hidden={activeTab!=='account'}/>
            </AccountSection>
            <AccountSection id="reminder-connect" label="Reminder delivery" icon="alerts">
              <ReminderSync profileKey={activeProfileKey} prefs={appPreferences} onChange={handleUpdateAppPreferences} sessions={scheduledSessions} plan={weeklyPlan} workouts={workouts} trails={trailSessions} recovery={recoveryLogs} hidden={activeTab!=='account'} />
            </AccountSection>
          </div>
        </section>
      </main>
      </React.Suspense>

      {/* Clean Floating Pill Bottom Navigation Bar */}
      <nav
        aria-label="Mobile navigation"
        className="pointer-events-none fixed inset-x-0 bottom-0 z-40 px-3 pb-[calc(0.65rem+env(safe-area-inset-bottom,0px))] md:hidden"
      >
        <div className="gy-nav pointer-events-auto mx-auto grid h-[64px] max-w-md grid-cols-5 items-center rounded-full border border-slate-200/90 bg-white/95 px-1.5 shadow-[0_10px_30px_rgba(15,23,42,0.14)] backdrop-blur-xl dark:border-slate-800 dark:bg-[#111827]/95 dark:shadow-[0_14px_34px_rgba(0,0,0,0.55)]">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <motion.button
                key={item.id}
                type="button"
                whileTap={{ scale: 0.9 }}
                transition={TACTILE_SPRING}
                onClick={() => setActiveTab(item.id)}
                aria-current={active ? 'page' : undefined}
                className={`relative flex h-[50px] flex-col items-center justify-center gap-0.5 rounded-full transition-colors ${
                  active
                    ? 'text-blue-600 dark:text-blue-400'
                    : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="mobile-tab-indicator"
                    transition={CARD_BOUNDS_SPRING}
                    className="absolute inset-0 rounded-full bg-blue-50 dark:bg-blue-950/60"
                  />
                )}
                <motion.span
                  animate={{ scale: active ? 1.05 : 1 }}
                  transition={PLAYFUL_SPRING}
                  className="relative z-10 flex items-center justify-center"
                >
                  <Icon className="h-5 w-5" />
                </motion.span>
                <span className="relative z-10 text-[11px] font-semibold tracking-tight">
                  {item.label}
                </span>
              </motion.button>
            );
          })}
        </div>
      </nav>

      <FirstRunSetupModal
        hasExistingPlan={weeklyPlansCustomized || devicePrefs.setupDone || workouts.some(w=>w.profileKey===activeProfileKey)}
        appPreferences={appPreferences} onUpdateAppPreferences={handleUpdateAppPreferences}
        open={firstRunModalOpen}
        profiles={profiles}
        memberKeys={memberKeys}
        initialProfileKey={activeProfileKey}
        onClose={() => {
          setFirstRunModalOpen(false);
          setDevicePrefs((prev) => ({
            ...prev,
            setupDone: true,
            onboardingV2Done: true,
          }));
        }}
        onAddMember={handleAddMember}
        onImportWorkouts={handleImportWorkouts}
        onOpenChatGptAddon={() => {
          setFirstRunModalOpen(false);
          setDevicePrefs((prev) => ({
            ...prev,
            setupDone: true,
            onboardingV2Done: true,
          }));
          setChatGptOpen(true);
        }}
        onSaveSetup={handleSaveFirstRunSetup}
      />

      <ChatGptAddonSheet
        open={chatGptOpen}
        onClose={() => setChatGptOpen(false)}
        profile={activeProfile}
        exercises={allExercises}
        recentWorkouts={workouts.filter((w) => w.profileKey === activeProfileKey)}
        exerciseHistory={exerciseHistory[activeProfileKey] ?? {}}
        todayCalories={todayProfileMacros.calories}
        todayProtein={todayProfileMacros.protein}
        regionHint={regionHint}
        isSignedIn={Boolean(cloudUser)}
        onApplyWeeklyPlan={handleApplyFullWeeklyPlan}
        onStartGeneratedWorkout={(title, items) => handleStartSession(title, items, null)}
      />

      <PartnerNudgeModal
        open={nudgeOpen}
        onClose={() => setNudgeOpen(false)}
        activeProfile={activeProfile}
        profiles={profiles}
        memberKeys={memberKeys}
      />

      <WeeklySplitModal
        open={editingPlanDayIdx !== null}
        profileName={activeProfile.name}
        day={
          editingPlanDayIdx !== null
            ? activeProfileBasePlan[editingPlanDayIdx] ?? null
            : null
        }
        exercises={allExercises}
        onClose={() => setEditingPlanDayIdx(null)}
        onSaveDay={handleSavePlanDay}
        onResetWeek={handleResetProfileWeek}
      />

      {detail && <SavedRecord key={detail} id={detail} profile={activeProfile} workouts={workouts} recovery={recoveryLogs}
        health={dailySteps} body={bodyMetrics} hydration={hydrationLogs} exercises={allExercises}
        onClose={()=>setDetail(undefined)} canRepeat={!activeDraft}
        onRepeat={handleStartSession} onCoach={()=>handleOpenCoachTeam()} onDevices={()=>setActiveTab('account')}
        onUpdate={(record)=>{
          if('setsCompleted' in record)setWorkouts(list=>list.map(w=>w.id===record.id&&w.profileKey===activeProfileKey?record:w));
          else if('pointsAwarded' in record)setRecoveryLogs(list=>list.map(r=>r.id===record.id&&r.profileKey===activeProfileKey?record:r));
          else if('weightKg' in record)setBodyMetrics(list=>list.map(b=>b.id===record.id&&b.profileKey===activeProfileKey?record:b));
          else setHydrationLogs(list=>list.map(h=>h.id===record.id&&h.profileKey===activeProfileKey?record:h));
          announce('Changes saved to this report');
        }}/>}
      <CoachingTeamSheet dailySteps={dailySteps} recoveryLogs={recoveryLogs} key={activeProfileKey}
        onJoinSession={day=>{setCoachSheetOpen(false);if(hasActiveDraftForProfile)handleResumeWorkout();else handleStartDayWorkout(day ?? weeklyPlan[selectedDayIdx])}}
        onRescheduleSession={(id,date,time)=>setScheduledSessions(prev=>prev.map(s=>s.id===id?{...s,scheduledDate:date,scheduledTime:time,status:'scheduled'}:s))}
        open={coachSheetOpen}
        initialTab={coachSheetTab}
        onClose={() => setCoachSheetOpen(false)}
        profile={activeProfile}
        activeDraft={hasActiveDraftForProfile ? activeDraft : null}
        workouts={workouts}
        exerciseHistory={exerciseHistory[activeProfileKey] ?? {}}
        weeklyPlan={weeklyPlan}
        exercises={allExercises}
        todayCalories={todayProfileMacros.calories}
        todayProtein={todayProfileMacros.protein}
        memories={coachingMemories[activeProfileKey] ?? []}
        scheduledSessions={scheduledSessions.filter((s) => s.profileKey === activeProfileKey)}
        onScheduleSession={handleScheduleSession}
        onUpdateScheduledSessionStatus={handleUpdateScheduledSessionStatus}
        onDeleteScheduledSession={handleDeleteScheduledSession}
        onAddMemory={handleAddMemory}
        onDeleteMemory={handleDeleteMemory}
        onExecuteAction={handleExecuteCoachAction}
        isSignedIn={Boolean(cloudUser)}
        canWriteProfile={canWriteActiveProfile}
        regionHint={regionHint}
      />

      <OfflineIndicator pendingSyncCount={0} />
    </div>
    </MotionConfig>
  );
}
