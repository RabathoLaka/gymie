import { DuoPanel } from './components/DuoPanel';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { connectHousehold, observeUser } from './lib/firebase';
import { ALLOWLISTED_EXERCISE_CLIP_IDS } from './utils/exerciseMedia';
import { BackupPanel } from './components/BackupPanel';
import { DailyTraining } from './components/DailyTraining';
import '../journal.js';
import { Compass, Dumbbell, Home, QrCode, Trophy, Utensils } from 'lucide-react';
import {
  BRAND_ASSETS,
  EXERCISES_CATALOG,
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
  ClubBooking,
  ClubClassItem,
  CommunityPhoto,
  ExerciseItem,
  HouseholdProfile,
  JournalArticle,
  LoggedMeal,
  LoggedWorkout,
  ProfileKey,
  ThemeMode,
  TrailSession,
  WorkoutPlanDay,
} from './types/gymie';
import { auth, authFetch, logOut, signInWithGoogle } from './lib/firebase';
import { sumMealMacros } from './utils/fitnessMath';
import {
  bookingSignature,
  customExerciseSignature,
  deriveProfileMetricsFromLogs,
  enqueueMutation,
  mealSignature,
  mergeCloudProfile,
  mergeUniqueRecords,
  photoSignature,
  trailSignature,
  workoutSignature,
  type QueuedMutation,
} from './utils/syncMerge';
import {
  createActiveWorkoutDraft,
  getLocalIsoDate,
  type ActiveWorkoutDraft,
  type CompletedWorkoutSummary,
  type ExercisePerformanceRecord,
} from './utils/workoutSession';
import {
  mergeSavedWeeklyPlans,
  resetProfileWeeklyPlan,
  updateWeeklyPlanDay,
  type WeeklyPlanByProfile,
} from './utils/weeklyPlan';
import { ClubPassModal } from './components/ClubPassModal';
import { FirstRunSetupModal } from './components/FirstRunSetupModal';

import { HomeView } from './components/HomeView';
import { OfflineIndicator } from './components/PWAInstallButton';

import { SplashScreen } from './components/SplashScreen';


import { WeeklySplitModal } from './components/WeeklySplitModal';

const TrainView = React.lazy(() => import('./components/TrainView').then(m=>({default:m.TrainView})));
const TrailsView = React.lazy(() => import('./components/TrailsView').then(m=>({default:m.TrailsView})));
const ProgressView = React.lazy(() => import('./components/ProgressView').then(m=>({default:m.ProgressView})));
const FuelView = React.lazy(() => import('./components/FuelView').then(m=>({default:m.FuelView})));

const STORAGE_KEY = 'gymie_v14_state';
const ACTIVE_WORKOUT_KEY = 'gymie_active_workout_v1';
const EXERCISE_HISTORY_KEY = 'gymie_exercise_history_v1';
const SYNC_QUEUE_KEY = 'gymie_sync_queue_v1';
const DEVICE_PREFS_KEY = 'gymie_device_prefs_v1';

interface DevicePrefs {
  setupDone: boolean;
  defaultProfileKey: ProfileKey;
}

interface PersistedState {
  activeProfileKey: ProfileKey;
  theme: ThemeMode;
  profiles: Record<ProfileKey, HouseholdProfile>;
  weeklyPlans?: WeeklyPlanByProfile;
  weeklyPlansVersion?: number;
  weeklyPlansCustomized?: boolean;
  meals: LoggedMeal[];
  workouts: LoggedWorkout[];
  bookings: ClubBooking[];
  communityPhotos: CommunityPhoto[];
  customExercises: ExerciseItem[];
  trailSessions: TrailSession[];
  articles: JournalArticle[];
}

type ExerciseHistoryByProfile = Record<ProfileKey, Record<string, ExercisePerformanceRecord>>;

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

export default function App() {
  const initialLocal = useMemo(() => loadJson<Partial<PersistedState>>(STORAGE_KEY, {}), []);
  const initialDraft = useMemo(
    () => loadJson<ActiveWorkoutDraft | null>(ACTIVE_WORKOUT_KEY, null),
    [],
  );
  const initialDevicePrefs = useMemo(
    () =>
      loadJson<DevicePrefs>(DEVICE_PREFS_KEY, {
        setupDone: false,
        defaultProfileKey: initialLocal.activeProfileKey ?? 'male',
      }),
    [initialLocal.activeProfileKey],
  );

  const skipSplash = useMemo(() => {
    if (typeof window === 'undefined') return true;
    const params = new URLSearchParams(window.location.search);
    if (params.get('autostart') === '1') return true;
    // Also skip splash automatically if resuming an active workout session
    return initialDraft !== null;
  }, [initialDraft]);

  const [showSplash, setShowSplash] = useState(!skipSplash);
  const [devicePrefs, setDevicePrefs] = useState<DevicePrefs>(initialDevicePrefs);
  const [firstRunModalOpen, setFirstRunModalOpen] = useState(false);
  const [editingPlanDayIdx, setEditingPlanDayIdx] = useState<number | null>(null);
  // Auto-resume straight into Train when an active workout draft survives reload/backgrounding
  const [activeTab, setActiveTab] = useState<AppTab>(() => (initialDraft ? 'train' : 'home'));
  const [theme, setTheme] = useState<ThemeMode>(initialLocal.theme ?? 'light');
  const [activeProfileKey, setActiveProfileKey] = useState<ProfileKey>(
    () =>
      initialDraft?.profileKey ??
      initialDevicePrefs.defaultProfileKey ??
      initialLocal.activeProfileKey ??
      'male',
  );
  const [rawProfiles, setRawProfiles] = useState<Record<ProfileKey, HouseholdProfile>>(
    initialLocal.profiles ?? INITIAL_PROFILES,
  );
  const [weeklyPlansCustomized, setWeeklyPlansCustomized] = useState<boolean>(
    Boolean(initialLocal.weeklyPlansCustomized),
  );
  const [weeklyPlansByProfile, setWeeklyPlansByProfile] = useState<WeeklyPlanByProfile>(() => {
    const keepSavedPlans =
      initialLocal.weeklyPlansCustomized === true || initialLocal.weeklyPlansVersion === 2;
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
  const [articles, setArticles] = useState<JournalArticle[]>(
    initialLocal.articles ?? INITIAL_JOURNAL_ARTICLES,
  );

  // Active workout draft survives reload, backgrounding, and poor connectivity
  const [activeDraft, setActiveDraft] = useState<ActiveWorkoutDraft | null>(initialDraft);
  const [exerciseHistory, setExerciseHistory] = useState<ExerciseHistoryByProfile>(() =>
    loadJson<ExerciseHistoryByProfile>(EXERCISE_HISTORY_KEY, { male: {}, female: {} }),
  );
  const [syncQueue, setSyncQueue] = useState<QueuedMutation[]>(() =>
    loadJson<QueuedMutation[]>(SYNC_QUEUE_KEY, []),
  );

  // Available local 480x480 H.264 clips reported by server manifest (avoids 404 console spam)
  const [availableClips] = useState<Set<string>>(() => new Set(ALLOWLISTED_EXERCISE_CLIP_IDS));
  const [storageWarning, setStorageWarning] = useState('');
  const storageFailed = () => setStorageWarning('Storage is full or unavailable. Changes may be lost. Keep this window open and free space.');

  const [selectedDayIdx, setSelectedDayIdx] = useState<number>(() => getTodayWeekdayIndex());

  const [clubPassOpen, setClubPassOpen] = useState(false);

  // Firebase Auth + Private Household Cloud Sync state (strictly local by default until configured)
  const [cloudSyncConfigured, setCloudSyncConfigured] = useState(false);
  const [cloudUser, setCloudUser] = useState<{ email: string; displayName: string } | null>(null);
  const [householdAccess, setHouseholdAccess] = useState<{
    mode: 'shared_household' | 'partner_account' | 'local_only';
    allowedProfileKeys: ProfileKey[];
  }>({ mode: 'local_only', allowedProfileKeys: ['male', 'female'] });
  const [cloudSyncing, setCloudSyncing] = useState(false);
  const [uploadingLocalLogs, setUploadingLocalLogs] = useState(false);
  const [cloudError, setCloudError] = useState<string | null>(null);

  const activeDraftRef = useRef(activeDraft);
  activeDraftRef.current = activeDraft;

  const allExercises = useMemo(
    () => [...customExercises, ...EXERCISES_CATALOG],
    [customExercises],
  );

  // Honest log-derived profile metrics (clean accounts always start at 0)
  const profiles = useMemo<Record<ProfileKey, HouseholdProfile>>(() => {
    const maleMetrics = deriveProfileMetricsFromLogs(rawProfiles.male, workouts, trailSessions);
    const femaleMetrics = deriveProfileMetricsFromLogs(rawProfiles.female, workouts, trailSessions);
    return {
      male: { ...rawProfiles.male, ...maleMetrics },
      female: { ...rawProfiles.female, ...femaleMetrics },
    };
  }, [rawProfiles, workouts, trailSessions]);

  const activeProfile = profiles[activeProfileKey];

  const canWriteActiveProfile = useMemo(() => {
    if (!cloudUser) return true;
    return householdAccess.allowedProfileKeys.includes(activeProfileKey);
  }, [cloudUser, householdAccess.allowedProfileKeys, activeProfileKey]);

  const weeklyPlan = weeklyPlansByProfile[activeProfileKey];
  const rotateWeek = () => {
    if (!canWriteActiveProfile) return;
    setWeeklyPlansByProfile(previous => {
      const week = previous[activeProfileKey];
      const rotated = week.map(({dayIndex, shortDay, dayName}, i) => ({
        ...week[(i+1) % week.length], dayIndex, shortDay, dayName
      }));
      return {...previous, [activeProfileKey]:rotated};
    });
    setWeeklyPlansCustomized(true);
  };

  useEffect(() => {
    void connectHousehold().then(setCloudSyncConfigured).catch(() => setCloudSyncConfigured(false));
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

  // Apply Tailwind v4 `.dark` class cleanly to <html>
  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [theme]);

  // Reset scroll cleanly when changing primary tabs
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  }, [activeTab]);

  // Persist core local state
  useEffect(() => {
    try {
      const snapshot: PersistedState = {
        activeProfileKey,
        theme,
        profiles: rawProfiles,
        weeklyPlans: weeklyPlansByProfile,
        weeklyPlansVersion: 2,
        weeklyPlansCustomized,
        meals,
        workouts,
        bookings,
        communityPhotos,
        customExercises,
        trailSessions,
        articles,
      };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(snapshot));
    } catch {
      storageFailed();
    }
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
    articles,
  ]);

  useEffect(() => {
    try {
      localStorage.setItem(DEVICE_PREFS_KEY, JSON.stringify(devicePrefs));
    } catch {
      storageFailed();
    }
  }, [devicePrefs]);

  // Persist active workout draft immediately AND on background/pagehide
  useEffect(() => {
    const saveDraftNow = () => {
      try {
        if (activeDraftRef.current) {
          localStorage.setItem(ACTIVE_WORKOUT_KEY, JSON.stringify(activeDraftRef.current));
        } else {
          localStorage.removeItem(ACTIVE_WORKOUT_KEY);
        }
      } catch {
        storageFailed();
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
      storageFailed();
    }
  }, [exerciseHistory]);

  useEffect(() => {
    try {
      localStorage.setItem(SYNC_QUEUE_KEY, JSON.stringify(syncQueue));
    } catch {
      storageFailed();
    }
  }, [syncQueue]);

  // Queue or send authenticated cloud mutations safely (local-only when household sync is unconfigured)
  const dispatchCloudMutation = useCallback(
    async (
      endpoint: string,
      method: 'POST' | 'DELETE',
      body?: unknown,
      onSuccess?: (json: Record<string, unknown>) => void,
    ) => {
      if (!cloudSyncConfigured || !auth?.currentUser) return;
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        setSyncQueue((prev) => enqueueMutation(prev, { endpoint, method, body, ownerUid: auth?.currentUser?.uid }));
        return;
      }
      try {
        const res = await authFetch(endpoint, {
          method,
          body: body !== undefined ? JSON.stringify(body) : undefined,
        });
        if (!res.ok) {
          // Do not endlessly retry 403/400 validation errors
          if (res.status >= 500 || res.status === 429) {
            setSyncQueue((prev) => enqueueMutation(prev, { endpoint, method, body, ownerUid: auth?.currentUser?.uid }));
          }
          return;
        }
        const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
        onSuccess?.(json);
      } catch {
        setSyncQueue((prev) => enqueueMutation(prev, { endpoint, method, body, ownerUid: auth?.currentUser?.uid }));
      }
    },
    [cloudSyncConfigured],
  );

  // Flush queued offline mutations when signed in and back online
  const flushSyncQueue = useCallback(async () => {
    if (!cloudSyncConfigured || !auth?.currentUser) return;
    const currentQueue = loadJson<QueuedMutation[]>(SYNC_QUEUE_KEY, []);
    if (currentQueue.length === 0) return;

    const remaining: QueuedMutation[] = [];
    for (const item of currentQueue) {
      if (!item.ownerUid || item.ownerUid !== auth?.currentUser?.uid) { remaining.push(item); continue; }
      try {
        const res = await authFetch(item.endpoint, {
          method: item.method,
          body: item.body !== undefined ? JSON.stringify(item.body) : undefined,
        });
        if (!res.ok && (res.status >= 500 || res.status === 429)) {
          remaining.push(item);
        }
      } catch {
        remaining.push(item);
      }
    }
    setSyncQueue(remaining);
  }, [cloudSyncConfigured]);

  // Non-destructive Cloud Sync (merges without overwriting local logs)
  const syncFromCloud = useCallback(async () => {
    if (!cloudSyncConfigured) return;
    try {
      setCloudSyncing(true);
      setCloudError(null);

      const res = await authFetch('/api/state');
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        setCloudError(err.error || 'Unable to sync from cloud right now.');
        return;
      }
      const data = await res.json();
      await flushSyncQueue();

      if (data.household && Array.isArray(data.household.allowedProfileKeys)) {
        const allowed: ProfileKey[] = data.household.allowedProfileKeys.filter(
          (k: unknown): k is ProfileKey => k === 'male' || k === 'female',
        );
        const mode =
          data.household.mode === 'partner_account' ? 'partner_account' : 'shared_household';
        setHouseholdAccess({
          mode,
          allowedProfileKeys: allowed.length > 0 ? allowed : ['male', 'female'],
        });
        if (mode === 'partner_account' && allowed.length === 1) {
          setActiveProfileKey(allowed[0]);
        }
      }

      if (Array.isArray(data.profiles) && data.profiles.length > 0) {
        setRawProfiles((prev) => {
          const next = { ...prev };
          for (const row of data.profiles) {
            const k: ProfileKey = row.profileKey === 'female' ? 'female' : 'male';
            next[k] = mergeCloudProfile(prev[k], row);
          }
          return next;
        });
      }

      if (Array.isArray(data.workouts)) {
        const cloudWorkouts: LoggedWorkout[] = data.workouts.map((w: LoggedWorkout & { id: number }) => ({
          ...w,
          id: String(w.id),
        }));
        setWorkouts((prev) => mergeUniqueRecords(prev, cloudWorkouts, workoutSignature));
      }

      if (Array.isArray(data.meals)) {
        const cloudMeals: LoggedMeal[] = data.meals.map((m: LoggedMeal & { id: number }) => ({
          ...m,
          id: String(m.id),
        }));
        setMeals((prev) => mergeUniqueRecords(prev, cloudMeals, mealSignature));
      }

      if (Array.isArray(data.bookings)) {
        const cloudBookings: ClubBooking[] = data.bookings.map((b: ClubBooking & { id: number }) => ({
          ...b,
          id: String(b.id),
        }));
        setBookings((prev) => mergeUniqueRecords(prev, cloudBookings, bookingSignature));
      }

      if (Array.isArray(data.photos)) {
        const cloudPhotos: CommunityPhoto[] = data.photos.map((p: CommunityPhoto & { id: number }) => ({
          ...p,
          id: String(p.id),
          createdAt: p.createdAt || 'Synced',
        }));
        setCommunityPhotos((prev) => mergeUniqueRecords(prev, cloudPhotos, photoSignature));
      }

      if (Array.isArray(data.trails)) {
        const cloudTrails: TrailSession[] = data.trails.map((t: TrailSession & { id: number }) => ({
          ...t,
          id: String(t.id),
        }));
        setTrailSessions((prev) => mergeUniqueRecords(prev, cloudTrails, trailSignature));
      }

      if (Array.isArray(data.customExercises)) {
        const cloudExercises: ExerciseItem[] = data.customExercises.map(
          (e: ExerciseItem & { id: number }) => ({
            ...e,
            id: `cloud-ex-${e.id}`,
            isCustom: true,
          }),
        );
        setCustomExercises((prev) =>
          mergeUniqueRecords(prev, cloudExercises, customExerciseSignature),
        );
      }
    } catch {
      setCloudError('Cloud sync paused — all logs remain saved locally on this device.');
    } finally {
      setCloudSyncing(false);
    }
  }, [cloudSyncConfigured, flushSyncQueue]);

  useEffect(() => {
    if (!cloudSyncConfigured) return;
    const unsub = observeUser((user) => {
      if (user && cloudSyncConfigured) {
        setCloudUser({
          email: user.email || 'member@gymie.local',
          displayName: user.displayName || 'Gymie Member',
        });
        syncFromCloud();
      } else {
        setCloudUser(null);
        setHouseholdAccess({ mode: 'local_only', allowedProfileKeys: ['male', 'female'] });
      }
    });
    return () => unsub?.();
  }, [cloudSyncConfigured, syncFromCloud]);

  // Auto-flush offline queue when connectivity returns
  useEffect(() => {
    const onOnline = () => {
      if (cloudSyncConfigured && auth?.currentUser) {
        syncFromCloud();
      }
    };
    window.addEventListener('online', onOnline);
    return () => window.removeEventListener('online', onOnline);
  }, [cloudSyncConfigured, syncFromCloud]);

  const handleSignInGoogle = async () => {
    if (!cloudSyncConfigured) return;
    try {
      setCloudSyncing(true);
      setCloudError(null);
      await signInWithGoogle();
    } catch (err: unknown) {
      setCloudError(err instanceof Error ? err.message : 'Google Sign-In was cancelled.');
    } finally {
      setCloudSyncing(false);
    }
  };

  const handleSignOutGoogle = async () => {
    await logOut();
    setCloudUser(null);
    setHouseholdAccess({ mode: 'local_only', allowedProfileKeys: ['male', 'female'] });
  };

  const syncProfileToCloud = useCallback(
    (profile: HouseholdProfile) => {
      dispatchCloudMutation(`/api/profiles/${profile.profileKey}`, 'POST', profile);
    },
    [dispatchCloudMutation],
  );

  // Core daily workout loop: Start / Resume / Update / Finish / Discard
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
        id: `w-${Date.now()}`,
        loggedAtIso: workout.loggedAtIso || summary.completedAtIso,
      };
      setWorkouts((prev) => [localItem, ...prev]);

      // Persist latest real kg/reps/effort per exercise for "Last time" coaching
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
      dispatchCloudMutation('/api/workouts', 'POST', workout);
    },
    [dispatchCloudMutation],
  );

  const handleCompleteRecovery = useCallback(
    (workout: Omit<LoggedWorkout, 'id'>) => {
      const localItem: LoggedWorkout = {
        ...workout,
        id: `rec-${Date.now()}`,
        loggedAtIso: workout.loggedAtIso || new Date().toISOString(),
      };
      setWorkouts((prev) => [localItem, ...prev]);
      dispatchCloudMutation('/api/workouts', 'POST', workout);
    },
    [dispatchCloudMutation],
  );

  const handleLogMeal = useCallback(
    (meal: Omit<LoggedMeal, 'id'>) => {
      const localMeal: LoggedMeal = {
        ...meal,
        id: `meal-${Date.now()}`,
        loggedAtIso: meal.loggedAtIso || new Date().toISOString(),
      };
      setMeals((prev) => [localMeal, ...prev]);

      dispatchCloudMutation('/api/meals', 'POST', meal, (res) => {
        const mealObj = res.meal as { id?: number } | undefined;
        if (mealObj?.id) {
          setMeals((prev) =>
            prev.map((m) => (m.id === localMeal.id ? { ...m, id: String(mealObj.id) } : m)),
          );
        }
      });
    },
    [dispatchCloudMutation],
  );

  const handleRemoveMeal = useCallback(
    (mealId: string) => {
      setMeals((prev) => prev.filter((m) => m.id !== mealId));
      if (/^\d+$/.test(mealId)) {
        dispatchCloudMutation(`/api/meals/${mealId}`, 'DELETE');
      }
    },
    [dispatchCloudMutation],
  );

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

      dispatchCloudMutation('/api/club-bookings', 'POST', payload);
    },
    [activeProfileKey, dispatchCloudMutation],
  );

  const handleAddCustomExercise = useCallback(
    (ex: Omit<ExerciseItem, 'id'>) => {
      const created: ExerciseItem = { ...ex, id: `custom-${Date.now()}`, isCustom: true };
      setCustomExercises((prev) => [created, ...prev]);
      dispatchCloudMutation('/api/custom-exercises', 'POST', ex);
    },
    [dispatchCloudMutation],
  );

  const handleSaveTrailSession = useCallback(
    (session: Omit<TrailSession, 'id'>) => {
      const created: TrailSession = {
        ...session,
        id: `trail-${Date.now()}`,
        loggedAtIso: session.loggedAtIso || new Date().toISOString(),
      };
      setTrailSessions((prev) => [created, ...prev]);
      dispatchCloudMutation('/api/trail-sessions', 'POST', session);
    },
    [dispatchCloudMutation],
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

      dispatchCloudMutation('/api/community-photos', 'POST', photo, (res) => {
        const photoObj = res.photo as { id?: number } | undefined;
        if (photoObj?.id) {
          setCommunityPhotos((prev) =>
            prev.map((p) => (p.id === created.id ? { ...p, id: String(photoObj.id) } : p)),
          );
        }
      });
    },
    [dispatchCloudMutation],
  );

  const handleLikePhoto = useCallback(
    (photoId: string) => {
      setCommunityPhotos((prev) =>
        prev.map((p) => (p.id === photoId ? { ...p, likes: p.likes + 1 } : p)),
      );
      if (/^\d+$/.test(photoId)) {
        dispatchCloudMutation(`/api/community-photos/${photoId}/like`, 'POST');
      }
    },
    [dispatchCloudMutation],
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
          | 'clubBranch'
          | 'clubMemberId'
        >
      >,
    ) => {
      setRawProfiles((prev) => {
        const updated: HouseholdProfile = { ...prev[key], ...patch };
        syncProfileToCloud(updated);
        return { ...prev, [key]: updated };
      });
    },
    [syncProfileToCloud],
  );

  const handleSaveClubDetails = useCallback(
    (clubBranch: string, clubMemberId: string) => {
      handleUpdateProfile(activeProfileKey, { clubBranch, clubMemberId });
    },
    [activeProfileKey, handleUpdateProfile],
  );

  const handleImportWorkouts = useCallback(
    (rows: Omit<LoggedWorkout, 'id'>[]) => {
      const stamped = rows.map((r, i) => ({ ...r, id: `imp-${Date.now()}-${i}` }));
      setWorkouts((prev) => [...stamped, ...prev]);
      for (const row of rows) {
        dispatchCloudMutation('/api/workouts', 'POST', row);
      }
    },
    [dispatchCloudMutation],
  );

  // Explicit opt-in upload of pre-sign-in local logs to private household cloud (never automatic)
  const handleUploadLocalLogsToCloud = useCallback(async (): Promise<number> => {
    if (!cloudSyncConfigured || !auth?.currentUser) return 0;
    setUploadingLocalLogs(true);
    setCloudError(null);
    let uploaded = 0;
    const allowed = new Set<ProfileKey>(householdAccess.allowedProfileKeys);

    const postRecord = async (endpoint: string, payload: unknown) => {
      try {
        const res = await authFetch(endpoint, {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        if (res.ok) uploaded += 1;
      } catch {
        // Leave local record intact if network hiccups
      }
    };

    try {
      for (const key of householdAccess.allowedProfileKeys) {
        await postRecord(`/api/profiles/${key}`, rawProfiles[key]);
      }
      for (const w of workouts) {
        if (!/^\d+$/.test(w.id) && allowed.has(w.profileKey)) {
          const { id: _id, ...body } = w;
          await postRecord('/api/workouts', body);
        }
      }
      for (const m of meals) {
        if (!/^\d+$/.test(m.id) && allowed.has(m.profileKey)) {
          const { id: _id, ...body } = m;
          await postRecord('/api/meals', body);
        }
      }
      for (const t of trailSessions) {
        if (!/^\d+$/.test(t.id) && allowed.has(t.profileKey)) {
          const { id: _id, ...body } = t;
          await postRecord('/api/trail-sessions', body);
        }
      }
      for (const p of communityPhotos) {
        if (!/^\d+$/.test(p.id) && allowed.has(p.profileKey)) {
          await postRecord('/api/community-photos', {
            profileKey: p.profileKey,
            authorName: p.authorName,
            caption: p.caption,
            imageData: p.imageData,
            tag: p.tag,
          });
        }
      }
      for (const b of bookings) {
        if (allowed.has(b.profileKey)) {
          await postRecord('/api/club-bookings', b);
        }
      }
      for (const ex of customExercises) {
        if (!ex.id.startsWith('cloud-ex-')) {
          const { id: _id, ...body } = ex;
          await postRecord('/api/custom-exercises', body);
        }
      }
      await syncFromCloud();
    } finally {
      setUploadingLocalLogs(false);
    }

    return uploaded;
  }, [
    cloudSyncConfigured,
    householdAccess.allowedProfileKeys,
    rawProfiles,
    workouts,
    meals,
    trailSessions,
    communityPhotos,
    bookings,
    customExercises,
    syncFromCloud,
  ]);

  const handleQuickSelectDeviceOwner = useCallback((key: ProfileKey) => {
    setActiveProfileKey(key);
    setDevicePrefs({ setupDone: true, defaultProfileKey: key });
  }, []);

  const handleSaveFirstRunSetup = useCallback(
    (params: {
      ownerKey: ProfileKey;
      name: string;
      clubBranch: string;
      targetCalories: number;
      targetProtein: number;
    }) => {
      handleUpdateProfile(params.ownerKey, {
        name: params.name,
        clubBranch: params.clubBranch,
        targetCalories: params.targetCalories,
        targetProtein: params.targetProtein,
      });
      setActiveProfileKey(params.ownerKey);
      setDevicePrefs({ setupDone: true, defaultProfileKey: params.ownerKey });
      setFirstRunModalOpen(false);
    },
    [handleUpdateProfile],
  );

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
      setWeeklyPlansByProfile((prev) =>
        updateWeeklyPlanDay(prev, activeProfileKey, dayIndex, patch),
      );
      setWeeklyPlansCustomized(true);
    },
    [activeProfileKey],
  );

  const handleResetProfileWeek = useCallback(() => {
    setWeeklyPlansByProfile((prev) =>
      resetProfileWeeklyPlan(prev, WEEKLY_PLAN_BY_PROFILE, activeProfileKey),
    );
    setWeeklyPlansCustomized(false);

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

  const navItems: { id: AppTab; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
    { id: 'home', label: 'Home', icon: Home },
    { id: 'train', label: 'Train', icon: Dumbbell },
    { id: 'fuel', label: 'Fuel', icon: Utensils },
    { id: 'trails', label: 'Trails', icon: Compass },
    { id: 'progress', label: 'Progress', icon: Trophy },
  ];

  return (
    <div className="min-h-[100dvh] bg-slate-50 text-slate-900 dark:bg-[#090D16] dark:text-slate-100">
      {showSplash && <SplashScreen onDismiss={() => setShowSplash(false)} />}

      {/* 3-Zone Top Bar Contract (Safe-Area Aware, Mobile-First + Tablet/Desktop) */}
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/92 backdrop-blur-md pt-safe px-safe dark:border-slate-800 dark:bg-[#090D16]/92">
        <div className="mx-auto flex h-14 max-w-7xl items-center justify-between gap-1 sm:h-16 sm:px-6 lg:px-8">
          {/* Zone 1: Clean single-line Brand Mark */}
          <button
            type="button"
            onClick={() => setActiveTab('home')}
            className="flex min-h-[44px] items-center gap-2.5 text-left whitespace-nowrap shrink-0"
          >
            <img
              src={BRAND_ASSETS.logo}
              alt="Gymie logo"
              referrerPolicy="no-referrer"
              className="h-8 w-8 rounded-lg object-cover"
            />
            <span className="font-display text-lg font-bold tracking-tight text-slate-900 dark:text-white">
              Gymie
            </span>
          </button>

          {/* Zone 2: 5 Single-Line Navigation Links (Tablet/Desktop) */}
          <nav aria-label="Primary navigation" className="hidden md:flex items-center gap-6 lg:gap-7">
            {navItems.map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  aria-current={active ? 'page' : undefined}
                  className={`min-h-[44px] border-b-2 text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? 'border-blue-600 text-blue-600 dark:border-blue-400 dark:text-blue-400'
                      : 'border-transparent text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: Fast Club Pass + Single Clear Primary Action */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setClubPassOpen(true)}
              aria-label="Open Club Pass"
              className="flex h-11 w-11 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <QrCode className="h-4 w-4 text-blue-600 dark:text-blue-400" />
            </button>
            <button
              type="button"
              onClick={() => {
                if (hasActiveDraftForProfile) {
                  handleResumeWorkout();
                } else {
                  handleStartDayWorkout(weeklyPlan[selectedDayIdx] ?? weeklyPlan[0]);
                }
              }}
              className="min-h-[44px] rounded-xl bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-700 transition-colors whitespace-nowrap shrink-0 sm:px-4"
            >
              {hasActiveDraftForProfile ? 'Resume' : 'Start'}<span className="hidden min-[360px]:inline"> Workout</span>
            </button>
          </div>
        </div>
      </header>

      {storageWarning && <div role="alert" className="p-4 bg-amber-100 text-amber-950 font-semibold">{storageWarning}</div>}
      <main className="mx-auto max-w-7xl px-4 pb-[calc(5.5rem+env(safe-area-inset-bottom,0px))] pt-5 sm:px-6 md:pb-12 lg:px-8 lg:pt-8">
        <React.Suspense fallback={<p className="p-6 text-center" role="status">Opening {activeTab}…</p>}>
        {activeTab === 'home' && (
          <HomeView key={activeProfileKey}
            profile={activeProfile}
            profiles={profiles}
            activeProfileKey={activeProfileKey}
            onSelectProfile={setActiveProfileKey}
            dailyTraining={canWriteActiveProfile && <DailyTraining key={activeProfileKey} profile={activeProfile} exercises={allExercises} day={weeklyPlan[selectedDayIdx]} onStart={handleStartSession} />}
            showFirstRunCard={!devicePrefs.setupDone}
            onQuickSelectDeviceOwner={handleQuickSelectDeviceOwner}
            onOpenFirstRunSetup={() => setFirstRunModalOpen(true)}
            onDismissFirstRun={() =>
              setDevicePrefs((prev) => ({ ...prev, setupDone: true }))
            }
            weeklyPlan={weeklyPlan}
            selectedDayIdx={selectedDayIdx}
            onSelectDay={setSelectedDayIdx}
            onEditPlanDay={(dayIndex) => setEditingPlanDayIdx(dayIndex)}
            onRefreshPlan={rotateWeek}
            onStartDayWorkout={handleStartDayWorkout}
            activeDraft={hasActiveDraftForProfile ? activeDraft : null}
            onResumeWorkout={handleResumeWorkout}
            onOpenClubPass={() => setClubPassOpen(true)}
            onNavigate={setActiveTab}
            articles={articles}
            onReplaceArticle={(fresh) =>
              setArticles((prev) => prev.map((a) => (a.category === fresh.category ? fresh : a)))
            }
            todayCalories={todayProfileMacros.calories}
            todayProtein={todayProfileMacros.protein}
            isSignedIn={cloudSyncConfigured && Boolean(cloudUser)}
            workouts={workouts}
            exerciseHistory={exerciseHistory[activeProfileKey] ?? {}}
            onApplyWeightTarget={canWriteActiveProfile ? handleApplyWeightTarget : undefined}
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
            onOpenClubPass={() => setClubPassOpen(true)}
            onCompleteRecovery={handleCompleteRecovery}
            onApplyTemplateToDay={(dayIndex, tpl) =>
              handleSavePlanDay(dayIndex, {
                title: tpl.title,
                focus: tpl.subtitle,
                durationMin: tpl.durationMin,
                exerciseIds: tpl.exerciseIds,
              })
            }
            onNavigate={setActiveTab}
          />
        )}

        {activeTab === 'fuel' && (
          <FuelView key={activeProfileKey}
            profile={activeProfile}
            meals={meals}
            onLogMeal={handleLogMeal}
            onRemoveMeal={handleRemoveMeal}
            isSignedIn={cloudSyncConfigured && Boolean(cloudUser)}
            canWriteProfile={canWriteActiveProfile}
          />
        )}

        {activeTab === 'trails' && (
          <TrailsView key={activeProfileKey}
            profile={activeProfile}
            trailSessions={trailSessions}
            onSaveTrailSession={handleSaveTrailSession}
            canWriteProfile={canWriteActiveProfile}
          />
        )}

        {activeTab === 'progress' && (
          <ProgressView key={activeProfileKey}
            profiles={profiles}
            activeProfileKey={activeProfileKey}
            onSelectProfile={setActiveProfileKey}
            onUpdateProfile={handleUpdateProfile}
            communityPhotos={communityPhotos}
            onAddPhoto={handleAddPhoto}
            onLikePhoto={handleLikePhoto}
            workouts={workouts}
            exercises={allExercises}
            onImportWorkouts={handleImportWorkouts}
            theme={theme}
            onToggleTheme={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
            cloudSyncConfigured={cloudSyncConfigured}
            cloudUser={cloudUser}
            householdAccess={householdAccess}
            cloudSyncing={cloudSyncing}
            cloudError={cloudError}
            pendingSyncCount={syncQueue.length}
            onSignInGoogle={handleSignInGoogle}
            onSignOutGoogle={handleSignOutGoogle}
            onRetrySync={syncFromCloud}
            onUploadLocalLogsToCloud={handleUploadLocalLogsToCloud}
            uploadingLocalLogs={uploadingLocalLogs}
            onReplaySplash={() => setShowSplash(true)}
            canWriteProfile={canWriteActiveProfile}
          />
        )}
        {activeTab === 'progress' && <BackupPanel signedIn={Boolean(cloudUser)} />}
        </React.Suspense>
        {import.meta.env.VITE_HOUSEHOLD_SERVER !== 'true' && <DuoPanel visible={activeTab === 'progress'} activeProfileKey={activeProfileKey} profiles={profiles} communityPhotos={communityPhotos} workouts={workouts} trailSessions={trailSessions} />}
      </main>

      {/* Mobile Bottom 5-Tab Thumb Navigation Bar */}
      <nav
        aria-label="Mobile navigation"
        className="fixed bottom-0 left-0 right-0 z-40 border-t border-slate-200 bg-white/95 backdrop-blur-md pb-safe px-safe md:hidden dark:border-slate-800 dark:bg-[#090D16]/95"
      >
        <div className="grid h-16 grid-cols-5 items-center">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                aria-current={active ? 'page' : undefined}
                className={`flex min-h-[48px] flex-col items-center justify-center gap-1 transition-colors ${
                  active
                    ? 'text-blue-600 dark:text-blue-400'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                <Icon className="h-5 w-5" />
                <span className="text-[11px] font-semibold tracking-tight">{item.label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      <ClubPassModal
        profile={activeProfile}
        open={clubPassOpen}
        onClose={() => setClubPassOpen(false)}
        onSaveClubDetails={handleSaveClubDetails}
      />

      <FirstRunSetupModal
        open={firstRunModalOpen}
        profiles={profiles}
        initialProfileKey={activeProfileKey}
        onClose={() => setFirstRunModalOpen(false)}
        onSaveSetup={handleSaveFirstRunSetup}
      />

      <WeeklySplitModal
        open={editingPlanDayIdx !== null}
        profileName={activeProfile.name}
        day={
          editingPlanDayIdx !== null
            ? weeklyPlansByProfile[activeProfileKey][editingPlanDayIdx] ?? null
            : null
        }
        exercises={allExercises}
        onClose={() => setEditingPlanDayIdx(null)}
        onSaveDay={handleSavePlanDay}
        onResetWeek={handleResetProfileWeek}
      />

      <OfflineIndicator pendingSyncCount={syncQueue.length} />
    </div>
  );
}
