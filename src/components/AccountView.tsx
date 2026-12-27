import React, { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import {
  Activity,
  AlertTriangle,
  Bell,
  BellOff,
  Calculator,
  Camera,
  Check,
  ChevronDown,
  ChevronUp,
  Cloud,
  CloudUpload,
  Compass,
  Contrast,
  Copy,
  Download,
  Footprints,
  Globe,
  Link2,
  LogIn,
  LogOut,
  Mic,
  Moon,
  Palette,
  Plus,
  RefreshCw,
  Share2,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Subtitles,
  Sun,
  Trash2,
  Type,
  Upload,
  UserPlus,
  Users,
  Volume2,
  Watch,
} from 'lucide-react';
import type {
  ActivityLevel,
  DailyStepEntry,
  HouseholdProfile,
  LoggedWorkout,
  ProfileKey,
  ThemeMode,
} from '../types/gymie';
import {
  ACCENT_PALETTES,
  isWithinQuietHours,
  LOCALE_OPTIONS,
  speakTextAloud,
  type AppPreferences,
  type GymieAccentId,
  type GymieLocale,
  type GymieSpeechRate,
  type GymieTextScale,
} from '../utils/appPreferences';
import { parseHealthCsv } from '../utils/fitnessMath';
import { MAX_GROUP_MEMBERS, RECOMMENDED_APP_SYNCS } from '../utils/groupOnboarding';
import { triggerGymHaptic } from '../utils/mobileFloorControls';
import {
  STAGGER_CONTAINER_VARIANTS,
  STAGGER_ITEM_VARIANTS,
  TACTILE_SPRING,
} from '../utils/screenTransitions';
import {
  ACTIVITY_LEVEL_OPTIONS,
  calculatePersonalisedEnergyTargets,
} from '../utils/userEnergyModel';
import { getLocalIsoDate } from '../utils/workoutSession';
import { CollapsibleSection } from './MotionPrimitives';
import { PWAInstallButton } from './PWAInstallButton';

interface AccountViewProps {
  profiles: Record<string, HouseholdProfile>;
  memberKeys: ProfileKey[];
  activeProfileKey: ProfileKey;
  onSelectProfile: (key: ProfileKey) => void;
  onAddMember: (name: string) => ProfileKey | null;
  onRemoveMember: (key: ProfileKey) => void;
  onUpdateProfile: (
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
        | 'ageYears'
        | 'heightCm'
        | 'bodyWeightKg'
        | 'sexOption'
        | 'activityLevel'
      >
    >,
  ) => void;
  onImportWorkouts: (rows: Omit<LoggedWorkout, 'id'>[]) => void;
  onOpenFirstRunSetup: () => void;
  onOpenAuthGate?: () => void;
  onReplaySplash: () => void;
  onOpenChatGptAddon: () => void;
  onOpenPartnerNudge: () => void;
  theme: ThemeMode;
  onToggleTheme: () => void;
  appPreferences: AppPreferences;
  onUpdateAppPreferences: (patch: Partial<AppPreferences>) => void;
  dailySteps?: DailyStepEntry[];
  onLogDailySteps?: (steps: number, source: DailyStepEntry['source']) => void;
  onExportUserData?: () => void;
  onResetLocalData?: () => void;
  cloudUser: { email: string; displayName: string; emailVerified?: boolean } | null;
  canWriteProfile: boolean;
}

const WEARABLE_CONNECTORS = [
  { id: 'apple_health', name: 'Apple Health', platform: 'iPhone & Apple Watch', detail: 'Import workouts & sync daily steps via export/companion.' },
  { id: 'health_connect', name: 'Android Health Connect', platform: 'Android & Pixel Watch', detail: 'Consent-based activity, steps, sleep, and heart rate.' },
  { id: 'garmin', name: 'Garmin Connect', platform: 'Garmin Watches', detail: 'CSV / GPX workout & route sync.' },
  { id: 'strava', name: 'Strava / Fitbit', platform: 'Multi-platform', detail: 'Bring outdoor runs, cycles, and daily steps into Reports.' },
] as const;

export const AccountView: React.FC<AccountViewProps> = ({
  profiles,
  memberKeys,
  activeProfileKey,
  onSelectProfile,
  onAddMember,
  onRemoveMember,
  onUpdateProfile,
  onImportWorkouts,
  onOpenFirstRunSetup,
  onOpenAuthGate,
  onReplaySplash,
  onOpenChatGptAddon,
  onOpenPartnerNudge,
  theme,
  onToggleTheme,
  appPreferences,
  onUpdateAppPreferences,
  dailySteps = [],
  onLogDailySteps,
  onExportUserData,
  onResetLocalData,
  cloudUser,
  canWriteProfile,
}) => {
  const activeProfile = profiles[activeProfileKey] ?? profiles[memberKeys[0]];
  const [newPersonName, setNewPersonName] = useState('');
  const [linkCopied, setLinkCopied] = useState(false);
  const [importNotice, setImportNotice] = useState<string | null>(null);
  const [uploadNotice, setUploadNotice] = useState<string | null>(null);

  // Physical profile & targets state (§03)
  const [quickName, setQuickName] = useState(activeProfile.name);
  const [quickGoal, setQuickGoal] = useState(activeProfile.goal);
  const [quickAge, setQuickAge] = useState(activeProfile.ageYears ? String(activeProfile.ageYears) : '');
  const [quickHeight, setQuickHeight] = useState(activeProfile.heightCm ? String(activeProfile.heightCm) : '');
  const [quickWeight, setQuickWeight] = useState(activeProfile.bodyWeightKg ? String(activeProfile.bodyWeightKg) : '');
  const [quickSex, setQuickSex] = useState<'unspecified' | 'male' | 'female'>(activeProfile.sexOption ?? 'unspecified');
  const [quickActivity, setQuickActivity] = useState<ActivityLevel>(activeProfile.activityLevel ?? 'moderate');
  const [isPregnantOrBreastfeeding, setIsPregnantOrBreastfeeding] = useState(false);
  const [quickKcal, setQuickKcal] = useState(String(activeProfile.targetCalories));
  const [quickProtein, setQuickProtein] = useState(String(activeProfile.targetProtein));
  const [quickFibre, setQuickFibre] = useState(String(activeProfile.targetFibre ?? 30));
  const [recalcMessage, setRecalcMessage] = useState<{ estimateNote: string; safeguardNotice: string | null } | null>(null);
  const [savedToast, setSavedToast] = useState(false);

  // Steps & wearables (§04)
  const todayIso = getLocalIsoDate();
  const todayStepEntry = dailySteps.find(
    (s) => s.profileKey === activeProfileKey && s.loggedDate === todayIso,
  );
  const [stepsInput, setStepsInput] = useState(todayStepEntry ? String(todayStepEntry.steps) : '');
  const [stepsSource, setStepsSource] = useState<DailyStepEntry['source']>('manual');
  const [stepsSavedMsg, setStepsSavedMsg] = useState<string | null>(null);
  const [showSyncGuide, setShowSyncGuide] = useState(false);

  // Notifications & privacy (§10 & §46)
  const [notifStatusMsg, setNotifStatusMsg] = useState<string | null>(null);
  const [confirmResetStep, setConfirmResetStep] = useState(false);

  // Keep form synced when switching member profiles
  useEffect(() => {
    setQuickName(activeProfile.name);
    setQuickGoal(activeProfile.goal);
    setQuickAge(activeProfile.ageYears ? String(activeProfile.ageYears) : '');
    setQuickHeight(activeProfile.heightCm ? String(activeProfile.heightCm) : '');
    setQuickWeight(activeProfile.bodyWeightKg ? String(activeProfile.bodyWeightKg) : '');
    setQuickSex(activeProfile.sexOption ?? 'unspecified');
    setQuickActivity(activeProfile.activityLevel ?? 'moderate');
    setQuickKcal(String(activeProfile.targetCalories));
    setQuickProtein(String(activeProfile.targetProtein));
    setQuickFibre(String(activeProfile.targetFibre ?? 30));
    setRecalcMessage(null);
  }, [
    activeProfile.profileKey,
    activeProfile.name,
    activeProfile.goal,
    activeProfile.ageYears,
    activeProfile.heightCm,
    activeProfile.bodyWeightKg,
    activeProfile.sexOption,
    activeProfile.activityLevel,
    activeProfile.targetCalories,
    activeProfile.targetProtein,
    activeProfile.targetFibre,
  ]);

  useEffect(() => {
    setStepsInput(todayStepEntry ? String(todayStepEntry.steps) : '');
  }, [todayStepEntry, activeProfileKey]);

  const inviteUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}${window.location.pathname}?onboarding=1`
      : '?onboarding=1';

  const handleCopyInviteLink = async () => {
    triggerGymHaptic('set_complete');
    try {
      await navigator.clipboard.writeText(inviteUrl);
    } catch {
      // Fallback toast
    }
    setLinkCopied(true);
    window.setTimeout(() => setLinkCopied(false), 2600);
  };

  const handleShareInviteLink = async () => {
    triggerGymHaptic('tap');
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: 'Join me on Gymie',
          text: 'Open Gymie on your phone to set your own workouts, goals & nutrition:',
          url: inviteUrl,
        });
        return;
      } catch {
        // User cancelled share sheet
      }
    }
    void handleCopyInviteLink();
  };

  const handleCreatePerson = (e: React.FormEvent, launchSetup = false) => {
    e.preventDefault();
    const trimmed = newPersonName.trim();
    if (!trimmed) return;
    const createdKey = onAddMember(trimmed);
    if (createdKey) {
      triggerGymHaptic('set_complete');
      onSelectProfile(createdKey);
      setNewPersonName('');
      if (launchSetup) {
        onOpenFirstRunSetup();
      }
    }
  };

  const handleCsvUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !canWriteProfile) return;
    const reader = new FileReader();
    reader.onload = () => {
      const parsed = parseHealthCsv(String(reader.result || ''));
      if (parsed.length === 0) {
        setImportNotice('No valid workout rows found in that CSV file.');
        return;
      }
      onImportWorkouts(
        parsed.map((row) => ({
          profileKey: activeProfileKey,
          title: row.title,
          category: 'Apple Health / Watch CSV',
          durationMin: row.durationMin,
          caloriesBurned: row.caloriesBurned,
          totalVolumeKg: 0,
          setsCompleted: 0,
          vitalityAwarded: 150,
          notes: `Imported via CSV (${row.distanceKm.toFixed(1)} km)`,
          loggedDate: row.date,
        })),
      );
      triggerGymHaptic('set_complete');
      setImportNotice(`Imported ${parsed.length} sessions into ${activeProfile.name}’s history.`);
    };
    reader.readAsText(file);
  };

  const handleRecalculateTargets = () => {
    const ageNum = quickAge.trim() ? Number(quickAge) : undefined;
    const heightNum = quickHeight.trim() ? Number(quickHeight) : undefined;
    const weightNum = quickWeight.trim() ? Number(quickWeight) : undefined;

    const goalLower = quickGoal.toLowerCase();
    const inferredGoalId: 'build_muscle' | 'lose_fat' | 'get_stronger' | 'general_fitness' =
      goalLower.includes('fat') || goalLower.includes('lean') || goalLower.includes('cut')
        ? 'lose_fat'
        : goalLower.includes('muscle') || goalLower.includes('hypertrophy') || goalLower.includes('bulk')
          ? 'build_muscle'
          : goalLower.includes('strength')
            ? 'get_stronger'
            : 'general_fitness';

    const calc = calculatePersonalisedEnergyTargets({
      ageYears: ageNum,
      heightCm: heightNum,
      bodyWeightKg: weightNum,
      sexOption: quickSex,
      activityLevel: quickActivity,
      goalId: inferredGoalId,
      isPregnantOrBreastfeeding,
    });

    setQuickKcal(String(calc.targetCalories));
    setQuickProtein(String(calc.targetProtein));
    setQuickFibre(String(calc.targetFibre));
    setRecalcMessage({
      estimateNote: calc.methodologyNote,
      safeguardNotice: calc.safeguardNotice,
    });
    triggerGymHaptic('set_complete');
  };

  const handleQuickSaveProfile = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canWriteProfile) return;
    const ageNum = quickAge.trim() ? Math.max(13, Math.min(110, Math.round(Number(quickAge)))) : undefined;
    const heightNum = quickHeight.trim() ? Math.max(100, Math.min(240, Math.round(Number(quickHeight)))) : undefined;
    const weightNum = quickWeight.trim() ? Math.max(30, Math.min(250, Number(Number(quickWeight).toFixed(1)))) : undefined;

    const nextKcal = Math.max(1200, Math.min(6000, Math.round(Number(quickKcal) || activeProfile.targetCalories)));
    const nextProtein = Math.max(50, Math.min(350, Math.round(Number(quickProtein) || activeProfile.targetProtein)));
    const nextFibre = Math.max(15, Math.min(80, Math.round(Number(quickFibre) || activeProfile.targetFibre || 30)));
    const nextFats = Math.round((nextKcal * 0.27) / 9);
    const nextCarbs = Math.max(80, Math.round((nextKcal - nextProtein * 4 - nextFats * 9) / 4));

    onUpdateProfile(activeProfileKey, {
      name: quickName.trim() || activeProfile.name,
      goal: quickGoal.trim() || activeProfile.goal,
      ageYears: Number.isFinite(ageNum) ? ageNum : undefined,
      heightCm: Number.isFinite(heightNum) ? heightNum : undefined,
      bodyWeightKg: Number.isFinite(weightNum) ? weightNum : undefined,
      sexOption: quickSex,
      activityLevel: quickActivity,
      targetCalories: nextKcal,
      targetProtein: nextProtein,
      targetCarbs: nextCarbs,
      targetFats: nextFats,
      targetFibre: nextFibre,
    });
    triggerGymHaptic('set_complete');
    setSavedToast(true);
    window.setTimeout(() => setSavedToast(false), 2400);
  };

  const handleSaveSteps = (e: React.FormEvent) => {
    e.preventDefault();
    const count = Math.round(Number(stepsInput));
    if (!Number.isFinite(count) || count < 0 || count > 100000) return;
    onLogDailySteps?.(count, stepsSource);
    triggerGymHaptic('set_complete');
    setStepsSavedMsg(`Saved ${count.toLocaleString(appPreferences.locale)} steps for today.`);
    window.setTimeout(() => setStepsSavedMsg(null), 2600);
  };

  const handleRequestNotifications = async () => {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      setNotifStatusMsg('Browser notifications are not available on this device. Calendar (.ics) reminders still work.');
      onUpdateAppPreferences({ notificationsEnabled: false });
      return;
    }
    try {
      const result = await Notification.requestPermission();
      if (result === 'granted') {
        onUpdateAppPreferences({ notificationsEnabled: true });
        setNotifStatusMsg('Notifications enabled! Quiet hours and category filters apply automatically.');
      } else {
        onUpdateAppPreferences({ notificationsEnabled: false });
        setNotifStatusMsg('Notification permission was declined. You can enable it anytime in device settings.');
      }
    } catch {
      setNotifStatusMsg('Could not request notification permission in this embedded view.');
    }
  };

  const currentlyQuiet = isWithinQuietHours(appPreferences);

  const toggleItems: Array<{
    key:
      | 'workoutSoundsEnabled'
      | 'restTimerChimeEnabled'
      | 'hapticsEnabled'
      | 'visualAlertFlashEnabled'
      | 'spokenCuesEnabled'
      | 'closedCaptionsEnabled';
    label: string;
    detail: string;
  }> = [
    {
      key: 'workoutSoundsEnabled',
      label: 'Workout sounds',
      detail: 'Subtle start, set logged, and finish tones.',
    },
    {
      key: 'restTimerChimeEnabled',
      label: 'Rest timer chimes',
      detail: 'Audio chime when your rest countdown reaches zero.',
    },
    {
      key: 'hapticsEnabled',
      label: 'Haptic vibration feedback',
      detail: 'Tactile buzz on supported mobile devices.',
    },
    {
      key: 'visualAlertFlashEnabled',
      label: 'Visual alert flashes',
      detail: 'On-screen border highlight as a non-audio alert alternative.',
    },
    {
      key: 'spokenCuesEnabled',
      label: 'Spoken read-aloud cues (TTS)',
      detail: 'Optional voice read-out for exercise cues and coaching.',
    },
    {
      key: 'closedCaptionsEnabled',
      label: 'Closed captions on videos & demos',
      detail: 'Show on-screen written form cues and YouTube captions by default.',
    },
  ];

  return (
    <div data-testid="account-view" className="space-y-6">
      {/* Hero Active Member Profile Card */}
      <section className="relative overflow-hidden rounded-[28px] border border-slate-200 bg-white p-6 shadow-xs dark:border-slate-800 dark:bg-[#111827]">
        <div className="relative z-10 flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-4">
            <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl bg-blue-600 font-display text-2xl font-black text-white shadow-sm">
              {activeProfile.name.slice(0, 2).toUpperCase()}
            </div>
            <div className="min-w-0">
              <p className="text-[11px] font-extrabold tracking-widest text-blue-600 uppercase dark:text-blue-400">
                Active Account · {memberKeys.length} of {MAX_GROUP_MEMBERS} people
              </p>
              <h1 className="mt-0.5 font-display text-2xl font-black tracking-tight text-slate-900 sm:text-3xl dark:text-white">
                {activeProfile.name}
              </h1>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                {activeProfile.goal} ·{' '}
                <span className="font-mono-num font-semibold text-slate-700 dark:text-slate-200">
                  {activeProfile.targetCalories} kcal · {activeProfile.targetProtein}g protein · {activeProfile.targetFibre ?? 30}g fibre
                </span>
              </p>
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            <motion.button
              type="button"
              whileHover={{ y: -2 }}
              whileTap={{ scale: 0.96 }}
              transition={TACTILE_SPRING}
              onClick={onOpenFirstRunSetup}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-full bg-blue-600 px-4 text-xs font-extrabold text-white shadow-sm hover:bg-blue-700"
            >
              <SlidersHorizontal className="h-4 w-4" />
              <span>Run Onboarding Wizard</span>
            </motion.button>
            <motion.button
              type="button"
              whileHover={{ y: -2 }}
              whileTap={{ scale: 0.96 }}
              transition={TACTILE_SPRING}
              onClick={onReplaySplash}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-full border border-slate-200 bg-slate-50 px-4 text-xs font-bold text-slate-800 hover:border-blue-400 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            >
              <Sparkles className="h-4 w-4 text-blue-600 dark:text-blue-400" />
              <span>Replay Splash</span>
            </motion.button>
          </div>
        </div>
      </section>

      {/* Main 2-Column Account & Settings Grid */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* LEFT COLUMN */}
        <section className="space-y-6 lg:col-span-7">
          {/* Physical Profile & Personalised Energy Model (§03) */}
          <form
            onSubmit={handleQuickSaveProfile}
            className="rounded-[28px] border border-slate-200 bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-[#111827]"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-display text-lg font-extrabold text-slate-900 dark:text-white">
                  {activeProfile.name}’s Physical Profile &amp; Daily Targets
                </h2>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  Used to estimate daily calorie needs and active exercise expenditure (metric units).
                </p>
              </div>
              {savedToast && (
                <span role="status" className="inline-flex items-center gap-1 text-xs font-bold text-emerald-600 dark:text-emerald-400">
                  <Check className="h-3.5 w-3.5" /> Saved
                </span>
              )}
            </div>

            <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="acc-name" className="block text-[11px] font-bold text-slate-500 uppercase dark:text-slate-400">
                  Name
                </label>
                <input
                  id="acc-name"
                  type="text"
                  value={quickName}
                  onChange={(e) => setQuickName(e.target.value)}
                  className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-base sm:text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                />
              </div>
              <div>
                <label htmlFor="acc-goal" className="block text-[11px] font-bold text-slate-500 uppercase dark:text-slate-400">
                  Current Goal
                </label>
                <input
                  id="acc-goal"
                  type="text"
                  value={quickGoal}
                  onChange={(e) => setQuickGoal(e.target.value)}
                  className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-base sm:text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                />
              </div>

              {/* Physical measurements (§03) */}
              <div className="grid grid-cols-3 gap-2 sm:col-span-2">
                <div>
                  <label htmlFor="acc-age" className="block text-[11px] font-bold text-slate-500 uppercase dark:text-slate-400">
                    Age (yrs)
                  </label>
                  <input
                    id="acc-age"
                    type="number"
                    inputMode="numeric"
                    min={13}
                    max={110}
                    placeholder="e.g. 30"
                    value={quickAge}
                    onChange={(e) => setQuickAge(e.target.value)}
                    className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3 font-mono-num text-base sm:text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label htmlFor="acc-height" className="block text-[11px] font-bold text-slate-500 uppercase dark:text-slate-400">
                    Height (cm)
                  </label>
                  <input
                    id="acc-height"
                    type="number"
                    inputMode="numeric"
                    min={100}
                    max={240}
                    placeholder="e.g. 175"
                    value={quickHeight}
                    onChange={(e) => setQuickHeight(e.target.value)}
                    className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3 font-mono-num text-base sm:text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label htmlFor="acc-weight" className="block text-[11px] font-bold text-slate-500 uppercase dark:text-slate-400">
                    Weight (kg)
                  </label>
                  <input
                    id="acc-weight"
                    type="number"
                    inputMode="decimal"
                    step="0.5"
                    min={30}
                    max={250}
                    placeholder="e.g. 74"
                    value={quickWeight}
                    onChange={(e) => setQuickWeight(e.target.value)}
                    className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3 font-mono-num text-base sm:text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="acc-sex" className="block text-[11px] font-bold text-slate-500 uppercase dark:text-slate-400">
                  Physiology Option (for BMR estimate)
                </label>
                <select
                  id="acc-sex"
                  value={quickSex}
                  onChange={(e) => setQuickSex(e.target.value as 'unspecified' | 'male' | 'female')}
                  className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-base sm:text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                >
                  <option value="unspecified">Prefer not to say (neutral midpoint)</option>
                  <option value="male">Male</option>
                  <option value="female">Female</option>
                </select>
              </div>

              <div>
                <label htmlFor="acc-activity" className="block text-[11px] font-bold text-slate-500 uppercase dark:text-slate-400">
                  Daily Activity Level
                </label>
                <select
                  id="acc-activity"
                  value={quickActivity}
                  onChange={(e) => setQuickActivity(e.target.value as ActivityLevel)}
                  className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-base sm:text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                >
                  {ACTIVITY_LEVEL_OPTIONS.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Pregnancy / Breastfeeding Safeguard (§03) */}
            <label className="mt-3 flex min-h-[44px] cursor-pointer items-center gap-2.5 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs text-slate-700 dark:border-slate-800 dark:bg-slate-900/60 dark:text-slate-300">
              <input
                type="checkbox"
                checked={isPregnantOrBreastfeeding}
                onChange={(e) => setIsPregnantOrBreastfeeding(e.target.checked)}
                className="h-4 w-4 rounded accent-blue-600"
              />
              <span>
                Currently pregnant or breastfeeding (applies supportive maintenance safeguard instead of a calorie deficit)
              </span>
            </label>

            {/* Recalculate Button */}
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                onClick={handleRecalculateTargets}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-blue-200 bg-blue-50 px-4 text-xs font-extrabold text-blue-700 hover:bg-blue-100 dark:border-blue-900/60 dark:bg-blue-950/40 dark:text-blue-300"
              >
                <Calculator className="h-4 w-4" />
                <span>Recalculate Personalised Targets</span>
              </button>
              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                Adult Mifflin-St Jeor estimate · Editable below
              </span>
            </div>

            {recalcMessage && (
              <div className="mt-3 space-y-1.5 rounded-xl border border-blue-200 bg-blue-50/70 p-3 text-xs text-slate-700 dark:border-blue-900/50 dark:bg-blue-950/25 dark:text-slate-200">
                <p>{recalcMessage.estimateNote}</p>
                {recalcMessage.safeguardNotice && (
                  <p className="font-semibold text-amber-700 dark:text-amber-300">
                    {recalcMessage.safeguardNotice}
                  </p>
                )}
              </div>
            )}

            {/* Targets Row */}
            <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div>
                <label htmlFor="acc-kcal" className="block text-[11px] font-bold text-slate-500 uppercase dark:text-slate-400">
                  Daily Energy (kcal)
                </label>
                <input
                  id="acc-kcal"
                  type="number"
                  inputMode="numeric"
                  value={quickKcal}
                  onChange={(e) => setQuickKcal(e.target.value)}
                  className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3 font-mono-num text-base sm:text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                />
              </div>
              <div>
                <label htmlFor="acc-protein" className="block text-[11px] font-bold text-slate-500 uppercase dark:text-slate-400">
                  Daily Protein (g)
                </label>
                <input
                  id="acc-protein"
                  type="number"
                  inputMode="numeric"
                  value={quickProtein}
                  onChange={(e) => setQuickProtein(e.target.value)}
                  className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3 font-mono-num text-base sm:text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                />
              </div>
              <div>
                <label htmlFor="acc-fibre" className="block text-[11px] font-bold text-slate-500 uppercase dark:text-slate-400">
                  Daily Fibre (g)
                </label>
                <input
                  id="acc-fibre"
                  type="number"
                  inputMode="numeric"
                  value={quickFibre}
                  onChange={(e) => setQuickFibre(e.target.value)}
                  className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3 font-mono-num text-base sm:text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={!canWriteProfile}
              className="mt-4 min-h-[46px] w-full rounded-xl bg-blue-600 text-xs font-extrabold text-white hover:bg-blue-700 disabled:opacity-50"
            >
              Save Profile &amp; Targets
            </button>
          </form>

          {/* Appearance, Accessibility & Language (§09, §22, §26, §38, §44) */}
          <div className="rounded-[28px] border border-slate-200 bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-[#111827]">
            <div className="flex items-center gap-2.5">
              <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-blue-50 text-blue-600 dark:bg-blue-950/60 dark:text-blue-400">
                <Palette className="h-5 w-5" />
              </span>
              <div>
                <h2 className="font-display text-lg font-extrabold text-slate-900 dark:text-white">
                  Appearance, Accessibility &amp; Language
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  WCAG AA contrast, high-contrast option, text scaling up to 130%, and locale formatting.
                </p>
              </div>
            </div>

            {/* Light/Dark + High Contrast */}
            <div className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <button
                type="button"
                onClick={onToggleTheme}
                className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-4 text-xs font-bold text-slate-900 hover:border-blue-400 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              >
                {theme === 'dark' ? (
                  <>
                    <Sun className="h-4 w-4 text-amber-400" />
                    <span>Switch to Light Mode</span>
                  </>
                ) : (
                  <>
                    <Moon className="h-4 w-4 text-slate-700" />
                    <span>Switch to Dark Mode</span>
                  </>
                )}
              </button>

              <button
                type="button"
                aria-pressed={appPreferences.highContrast}
                onClick={() => onUpdateAppPreferences({ highContrast: !appPreferences.highContrast })}
                className={`inline-flex min-h-[46px] items-center justify-center gap-2 rounded-xl border px-4 text-xs font-bold transition-colors ${
                  appPreferences.highContrast
                    ? 'border-blue-600 bg-blue-600 text-white'
                    : 'border-slate-200 bg-slate-50 text-slate-900 hover:border-blue-400 dark:border-slate-700 dark:bg-slate-900 dark:text-white'
                }`}
              >
                <Contrast className="h-4 w-4" />
                <span>High-Contrast Mode: {appPreferences.highContrast ? 'On' : 'Off'}</span>
              </button>
            </div>

            {/* Text Size Scaling (§22) */}
            <div className="mt-4">
              <p className="flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                <Type className="h-3.5 w-3.5" />
                <span>Text Size Scaling</span>
              </p>
              <div className="mt-2 grid grid-cols-3 gap-2">
                {([100, 115, 130] as GymieTextScale[]).map((scale) => {
                  const active = appPreferences.textScale === scale;
                  return (
                    <button
                      key={scale}
                      type="button"
                      aria-pressed={active}
                      onClick={() => onUpdateAppPreferences({ textScale: scale })}
                      className={`min-h-[44px] rounded-xl border text-xs font-extrabold transition-colors ${
                        active
                          ? 'border-blue-600 bg-blue-600 text-white'
                          : 'border-slate-200 bg-slate-50 text-slate-800 hover:border-blue-400 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200'
                      }`}
                    >
                      {scale === 100 ? 'Default (100%)' : scale === 115 ? 'Large (115%)' : 'Extra Large (130%)'}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Configurable Brand Accent Palette (§38 / §44) */}
            <div className="mt-4">
              <p className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Brand Accent Palette
              </p>
              <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
                {ACCENT_PALETTES.map((pal) => {
                  const active = appPreferences.accentId === pal.id;
                  return (
                    <button
                      key={pal.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => onUpdateAppPreferences({ accentId: pal.id as GymieAccentId })}
                      className={`flex min-h-[44px] items-center gap-2 rounded-xl border px-3 text-left text-xs font-bold transition-colors ${
                        active
                          ? 'border-blue-600 bg-blue-50 text-slate-950 dark:border-blue-400 dark:bg-blue-950/40 dark:text-white'
                          : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-blue-400 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200'
                      }`}
                    >
                      <span
                        className="h-4 w-4 shrink-0 rounded-full border border-black/10"
                        style={{ backgroundColor: pal.hex }}
                        aria-hidden="true"
                      />
                      <span className="truncate">{pal.name.replace('Gymie ', '')}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Language & Locale Formatting (§26) */}
            <div className="mt-4">
              <label
                htmlFor="acc-locale"
                className="flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400"
              >
                <Globe className="h-3.5 w-3.5" />
                <span>Language &amp; Regional Formatting</span>
              </label>
              <select
                id="acc-locale"
                value={appPreferences.locale}
                onChange={(e) => onUpdateAppPreferences({ locale: e.target.value as GymieLocale })}
                className="mt-1.5 min-h-[44px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-base sm:text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              >
                {LOCALE_OPTIONS.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.label} — {opt.unitLabel}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Audio, Captions & Customisable Alerts (§09, §21, §24, §25) */}
          <div className="rounded-[28px] border border-slate-200 bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-[#111827]">
            <div className="flex items-center gap-2.5">
              <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-blue-50 text-blue-600 dark:bg-blue-950/60 dark:text-blue-400">
                <Volume2 className="h-5 w-5" />
              </span>
              <div>
                <h2 className="font-display text-lg font-extrabold text-slate-900 dark:text-white">
                  Audio, Captions &amp; Customisable Alerts
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Each cue saves independently across audio, visual, haptic, and spoken feedback.
                </p>
              </div>
            </div>

            <div className="mt-4 space-y-2.5">
              {toggleItems.map((item) => {
                const enabled = appPreferences[item.key];
                return (
                  <div
                    key={item.key}
                    className="flex items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-slate-50/70 px-4 py-3 dark:border-slate-800 dark:bg-slate-900/60"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-extrabold text-slate-900 dark:text-white">
                        {item.label}
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        {item.detail}
                      </p>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={enabled}
                      aria-label={item.label}
                      onClick={() => onUpdateAppPreferences({ [item.key]: !enabled })}
                      className={`relative inline-flex h-8 w-14 shrink-0 items-center rounded-full transition-colors ${
                        enabled ? 'bg-blue-600' : 'bg-slate-300 dark:bg-slate-700'
                      }`}
                    >
                      <span
                        className={`inline-block h-6 w-6 transform rounded-full bg-white shadow transition-transform ${
                          enabled ? 'translate-x-7' : 'translate-x-1'
                        }`}
                      />
                    </button>
                  </div>
                );
              })}
            </div>

            {/* Speech Speed Selector (§21) */}
            <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-900/60">
              <div>
                <p className="flex items-center gap-1.5 text-xs font-extrabold text-slate-900 dark:text-white">
                  <Subtitles className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
                  <span>Read-Aloud Speech Speed</span>
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Applies to optional exercise instructions and Journal articles.
                </p>
              </div>
              <div className="flex items-center gap-1.5">
                {([0.85, 1.0, 1.25] as GymieSpeechRate[]).map((rate) => (
                  <button
                    key={rate}
                    type="button"
                    aria-pressed={appPreferences.speechRate === rate}
                    onClick={() => onUpdateAppPreferences({ speechRate: rate })}
                    className={`min-h-[38px] rounded-xl px-3 font-mono-num text-xs font-bold ${
                      appPreferences.speechRate === rate
                        ? 'bg-blue-600 text-white'
                        : 'border border-slate-200 bg-white text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
                    }`}
                  >
                    {rate}×
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() =>
                    speakTextAloud('Gymie read-aloud check. Steady breathing and controlled form.', {
                      rate: appPreferences.speechRate,
                      lang: appPreferences.locale,
                    })
                  }
                  className="min-h-[38px] rounded-xl border border-blue-200 bg-blue-50 px-3 text-xs font-bold text-blue-700 hover:bg-blue-100 dark:border-blue-900/60 dark:bg-blue-950/40 dark:text-blue-300"
                >
                  Test
                </button>
              </div>
            </div>
          </div>

          {/* People & Other Phones (Up to 6 People — §08, §15) */}
          <div className="rounded-[28px] border border-slate-200 bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-[#111827]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-blue-50 text-blue-600 dark:bg-blue-950/60 dark:text-blue-400">
                  <Users className="h-5 w-5" />
                </span>
                <div>
                  <h2 className="font-display text-lg font-extrabold text-slate-900 dark:text-white">
                    People &amp; Other Phones ({memberKeys.length}/{MAX_GROUP_MEMBERS})
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Up to six local profiles share this account. Invite people with separate accounts through private challenges.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onOpenPartnerNudge}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-full border border-slate-200 bg-slate-900 px-3.5 text-xs font-extrabold text-white hover:bg-slate-800 dark:border-slate-700 dark:bg-blue-600 dark:hover:bg-blue-700"
              >
                <Bell className="h-3.5 w-3.5" />
                <span>Send Nudge</span>
              </button>
            </div>

            <div className="mt-4 rounded-2xl border border-blue-200 bg-blue-50/70 p-4 dark:border-blue-900/50 dark:bg-blue-950/25">
              <p className="text-xs font-extrabold text-blue-700 uppercase tracking-wider dark:text-blue-300">
                Putting Gymie on Someone Else’s Phone
              </p>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-700 dark:text-slate-300">
                Send this setup link to anyone in your circle. They register and complete their own illustrated onboarding so their goals, workouts, and nutrition stay private to their account.
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={handleCopyInviteLink}
                  className="inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-blue-600 px-4 text-xs font-extrabold text-white hover:bg-blue-700"
                >
                  {linkCopied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                  <span>{linkCopied ? 'Setup Link Copied!' : 'Copy Setup Link'}</span>
                </button>
                <button
                  type="button"
                  onClick={handleShareInviteLink}
                  className="inline-flex min-h-[42px] items-center gap-2 rounded-xl border border-blue-200 bg-white px-3.5 text-xs font-bold text-slate-800 hover:border-blue-400 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                >
                  <Share2 className="h-4 w-4" />
                  <span>Share</span>
                </button>
              </div>
            </div>

            <motion.div
              variants={STAGGER_CONTAINER_VARIANTS}
              initial="hidden"
              animate="visible"
              className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-2"
            >
              {memberKeys.map((key) => {
                const p = profiles[key];
                if (!p) return null;
                const active = key === activeProfileKey;
                return (
                  <motion.div
                    key={key}
                    variants={STAGGER_ITEM_VARIANTS}
                    whileHover={{ y: -2 }}
                    whileTap={{ scale: 0.98 }}
                    transition={TACTILE_SPRING}
                    className={`flex items-center justify-between gap-2 rounded-2xl border p-3 transition-colors ${
                      active
                        ? 'border-blue-600 bg-blue-50/70 shadow-xs dark:border-blue-500 dark:bg-blue-950/35'
                        : 'border-slate-200 bg-slate-50 dark:border-slate-800 dark:bg-slate-900/60'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        triggerGymHaptic('tap');
                        onSelectProfile(key);
                      }}
                      className="flex flex-1 items-center gap-3 text-left min-w-0"
                    >
                      <span
                        className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl font-display text-xs font-black ${
                          active
                            ? 'bg-blue-600 text-white'
                            : 'bg-slate-200 text-slate-800 dark:bg-slate-800 dark:text-white'
                        }`}
                      >
                        {p.name.slice(0, 2).toUpperCase()}
                      </span>
                      <div className="min-w-0">
                        <p className="truncate text-sm font-extrabold text-slate-900 dark:text-white">
                          {p.name}
                        </p>
                        <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                          {p.goal} · {p.weeklyWorkouts} wk
                        </p>
                      </div>
                    </button>

                    {memberKeys.length > 1 && (
                      <motion.button
                        type="button"
                        whileTap={{ scale: 0.88 }}
                        transition={TACTILE_SPRING}
                        onClick={() => onRemoveMember(key)}
                        aria-label={`Remove ${p.name}`}
                        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/40 dark:hover:text-rose-400"
                      >
                        <Trash2 className="h-4 w-4" />
                      </motion.button>
                    )}
                  </motion.div>
                );
              })}
            </motion.div>

            {memberKeys.length < MAX_GROUP_MEMBERS && (
              <form
                onSubmit={(e) => handleCreatePerson(e, true)}
                className="mt-4 flex flex-col gap-2 border-t border-slate-200 pt-4 sm:flex-row dark:border-slate-800"
              >
                <label htmlFor="add-member-name" className="sr-only">
                  Add person name
                </label>
                <input
                  id="add-member-name"
                  type="text"
                  value={newPersonName}
                  onChange={(e) => setNewPersonName(e.target.value)}
                  placeholder="Add person (e.g. Sarah, Mum, Alex)..."
                  maxLength={32}
                  className="min-h-[44px] flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3.5 text-base sm:text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white dark:placeholder:text-slate-500"
                />
                <button
                  type="submit"
                  className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl bg-blue-600 px-4 text-xs font-extrabold text-white hover:bg-blue-700 shrink-0"
                >
                  <UserPlus className="h-4 w-4" />
                  <span>Add &amp; Tailor</span>
                </button>
              </form>
            )}
          </div>
        </section>

        {/* RIGHT COLUMN */}
        <aside className="space-y-6 lg:col-span-5">
          {/* Notifications & Quiet Hours (§10) */}
          <div className="rounded-[28px] border border-slate-200 bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-[#111827]">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                {appPreferences.notificationsEnabled ? (
                  <Bell className="h-5 w-5 text-blue-600 dark:text-blue-400" />
                ) : (
                  <BellOff className="h-5 w-5 text-slate-400" />
                )}
                <h2 className="font-display text-lg font-extrabold text-slate-900 dark:text-white">
                  Notifications &amp; Quiet Hours
                </h2>
              </div>
              {currentlyQuiet && (
                <span className="rounded-lg bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                  Quiet Hours Active
                </span>
              )}
            </div>

            <p className="mt-1.5 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
              Opt in for workout reminders, goal milestones, and challenge updates. You control timing, categories, and quiet hours.
            </p>

            <button type="button" className="min-h-11 font-bold text-blue-700 dark:text-blue-300" onClick={()=>document.getElementById('reminder-connect')?.scrollIntoView({block:'center'})}>Manage reminder delivery</button>
            <div className="mt-4 space-y-2">
              {(
                [
                  { key: 'notifyWorkoutReminders', label: 'Workout & rest-day reminders' },
                  { key: 'notifyGoalUpdates', label: 'Goal & weekly report updates' },
                  { key: 'notifyPartnerChallenges', label: 'Connected circle & challenge nudges' },
                ] as const
              ).map((cat) => (
                <label
                  key={cat.key}
                  className="flex min-h-[42px] cursor-pointer items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-800 dark:border-slate-800 dark:bg-slate-900/60 dark:text-slate-200"
                >
                  <span>{cat.label}</span>
                  <input
                    type="checkbox"
                    checked={appPreferences[cat.key]}
                    onChange={(e) => onUpdateAppPreferences({ [cat.key]: e.target.checked })}
                    className="h-4 w-4 accent-blue-600"
                  />
                </label>
              ))}
            </div>

            <div className="mt-3 grid grid-cols-2 gap-2.5">
              <div>
                <label htmlFor="notif-time" className="block text-[10px] font-bold uppercase text-slate-500 dark:text-slate-400">
                  Reminder Time
                </label>
                <input
                  id="notif-time"
                  type="time"
                  value={appPreferences.reminderTime}
                  onChange={(e) => onUpdateAppPreferences({ reminderTime: e.target.value })}
                  className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-200 bg-slate-50 px-2.5 font-mono-num text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                />
              </div>
              <div>
                <label htmlFor="notif-freq" className="block text-[10px] font-bold uppercase text-slate-500 dark:text-slate-400">
                  Frequency
                </label>
                <select
                  id="notif-freq"
                  value={appPreferences.reminderFrequency}
                  onChange={(e) =>
                    onUpdateAppPreferences({
                      reminderFrequency: e.target.value as AppPreferences['reminderFrequency'],
                    })
                  }
                  className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-200 bg-slate-50 px-2.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                >
                  <option value="training_days">Training days</option>
                  <option value="daily">Daily</option>
                  <option value="weekdays">Weekdays</option>
                </select>
              </div>
            </div>

            {/* Quiet Hours */}
            <div className="mt-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-900/50">
              <label className="flex cursor-pointer items-center justify-between gap-2 text-xs font-bold text-slate-800 dark:text-slate-100">
                <span>Respect Quiet Hours</span>
                <input
                  type="checkbox"
                  checked={appPreferences.quietHoursEnabled}
                  onChange={(e) => onUpdateAppPreferences({ quietHoursEnabled: e.target.checked })}
                  className="h-4 w-4 accent-blue-600"
                />
              </label>
              {appPreferences.quietHoursEnabled && (
                <div className="mt-2 grid grid-cols-2 gap-2">
                  <div>
                    <label htmlFor="quiet-start" className="block text-[10px] text-slate-500">From</label>
                    <input
                      id="quiet-start"
                      type="time"
                      value={appPreferences.quietHoursStart}
                      onChange={(e) => onUpdateAppPreferences({ quietHoursStart: e.target.value })}
                      className="mt-0.5 min-h-[38px] w-full rounded-lg border border-slate-200 bg-white px-2 font-mono-num text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                    />
                  </div>
                  <div>
                    <label htmlFor="quiet-end" className="block text-[10px] text-slate-500">Until</label>
                    <input
                      id="quiet-end"
                      type="time"
                      value={appPreferences.quietHoursEnd}
                      onChange={(e) => onUpdateAppPreferences({ quietHoursEnd: e.target.value })}
                      className="mt-0.5 min-h-[38px] w-full rounded-lg border border-slate-200 bg-white px-2 font-mono-num text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                    />
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Daily Steps, Wearables & Apple Watch Roadmap (§04) */}
          <div className="rounded-[28px] border border-slate-200 bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-[#111827]">
            <div className="flex items-center gap-2.5">
              <Footprints className="h-5 w-5 text-blue-600 dark:text-blue-400" />
              <div>
                <h2 className="font-display text-lg font-extrabold text-slate-900 dark:text-white">
                  Daily Steps &amp; Wearable Sync
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Connect health platforms, log daily steps, and import watch sessions.
                </p>
              </div>
            </div>

            {/* Quick Daily Steps Logger */}
            {onLogDailySteps && (
              <form onSubmit={handleSaveSteps} className="mt-4 rounded-2xl border border-slate-200 bg-slate-50 p-3.5 dark:border-slate-800 dark:bg-slate-900/60">
                <p className="text-[11px] font-extrabold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                  Today’s Steps ({todayIso})
                </p>
                <div className="mt-2 flex flex-wrap gap-2">
                  <label htmlFor="daily-steps-input" className="sr-only">
                    Today’s step count
                  </label>
                  <input
                    id="daily-steps-input"
                    type="number"
                    inputMode="numeric"
                    min={0}
                    max={100000}
                    placeholder="e.g. 8500"
                    value={stepsInput}
                    onChange={(e) => setStepsInput(e.target.value)}
                    className="min-h-[42px] flex-1 rounded-xl border border-slate-200 bg-white px-3 font-mono-num text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                  />
                  <select
                    aria-label="Step count source"
                    value={stepsSource}
                    onChange={(e) => setStepsSource(e.target.value as DailyStepEntry['source'])}
                    className="min-h-[42px] rounded-xl border border-slate-200 bg-white px-2.5 text-xs text-slate-800 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                  >
                    <option value="manual">Manual</option>
                    <option value="apple_health">Apple Health</option>
                    <option value="health_connect">Health Connect</option>
                    <option value="garmin">Garmin</option>
                    <option value="fitbit">Fitbit</option>
                  </select>
                  <button
                    type="submit"
                    className="min-h-[42px] rounded-xl bg-blue-600 px-3.5 text-xs font-extrabold text-white hover:bg-blue-700"
                  >
                    Save
                  </button>
                </div>
                {stepsSavedMsg && (
                  <p role="status" className="mt-2 text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">
                    {stepsSavedMsg}
                  </p>
                )}
              </form>
            )}

            <div className="mt-4 space-y-2.5">
              {/* @Gymie × ChatGPT Add-On */}
              <button
                type="button"
                onClick={onOpenChatGptAddon}
                className="flex w-full items-center justify-between gap-3 rounded-2xl border border-blue-200 bg-blue-50/60 p-4 text-left transition-colors hover:border-blue-400 dark:border-blue-900/60 dark:bg-blue-950/30"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-600 text-white">
                    <Sparkles className="h-5 w-5" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-sm font-extrabold text-slate-900 dark:text-white">@Gymie × ChatGPT</p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      Build &amp; save weekly plans or paste from ChatGPT
                    </p>
                  </div>
                </div>
                <Plus className="h-5 w-5 shrink-0 text-blue-600 dark:text-blue-400" />
              </button>

              {/* Apple Health / Watch CSV Import */}
              <label className="flex cursor-pointer items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-slate-50 p-4 transition-colors hover:border-blue-400 dark:border-slate-800 dark:bg-slate-900/60">
                <div className="flex items-center gap-3 min-w-0">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-rose-500/15 text-rose-500">
                    <Upload className="h-5 w-5" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-sm font-extrabold text-slate-900 dark:text-white">
                      Import Watch / Health CSV
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      Apple Health, Garmin, or Strava CSV exports
                    </p>
                  </div>
                </div>
                <span className="rounded-lg bg-blue-50 px-2.5 py-1 text-[11px] font-bold text-blue-600 dark:bg-blue-950/60 dark:text-blue-400">
                  Import
                </span>
                <input
                  type="file"
                  accept=".csv,text/csv"
                  onChange={handleCsvUpload}
                  className="sr-only"
                />
              </label>

              {importNotice && (
                <p className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-800 dark:border-emerald-900/50 dark:bg-emerald-950/30 dark:text-emerald-300">
                  {importNotice}
                </p>
              )}

              {/* Standalone Apple Watch Future Roadmap (§04) */}
              <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-900/50">
                <div className="flex items-start gap-2.5">
                  <Watch className="mt-0.5 h-4 w-4 shrink-0 text-blue-600 dark:text-blue-400" />
                  <div className="min-w-0">
                    <p className="text-xs font-extrabold text-slate-900 dark:text-white">
                      Apple Watch Standalone Roadmap
                    </p>
                    <p className="mt-1 text-[11px] leading-relaxed text-slate-600 dark:text-slate-300">
                      A dedicated phone-free watchOS workout companion (live heart rate, wrist set logging, and offline GPS sync via HealthKit) is planned as a native companion app. Today, import Apple Watch workouts via Health CSV or log directly from iPhone PWA.
                    </p>
                  </div>
                </div>
              </div>

              {/* Expandable Sync Guide */}
              <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-900/50">
                <button
                  type="button"
                  onClick={() => setShowSyncGuide((v) => !v)}
                  className="flex w-full items-center justify-between gap-2 text-left"
                >
                  <div>
                    <p className="text-xs font-extrabold text-slate-900 dark:text-white">
                      Sync Guide ({RECOMMENDED_APP_SYNCS.length} Supported Platforms)
                    </p>
                    <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                      How each platform reconciles sessions without double-counting
                    </p>
                  </div>
                  {showSyncGuide ? (
                    <ChevronUp className="h-4 w-4 shrink-0 text-blue-600 dark:text-blue-400" />
                  ) : (
                    <ChevronDown className="h-4 w-4 shrink-0 text-blue-600 dark:text-blue-400" />
                  )}
                </button>

                <CollapsibleSection open={showSyncGuide}>
                  <ul className="mt-3 space-y-2.5 border-t border-slate-200 pt-3 dark:border-slate-800">
                    {RECOMMENDED_APP_SYNCS.map((src) => (
                      <li
                        key={src.id}
                        className="rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-[#111827]"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <p className="text-xs font-extrabold text-slate-900 dark:text-white">
                            {src.name}
                          </p>
                          <span className="shrink-0 text-[10px] font-bold text-blue-600 dark:text-blue-400">
                            {src.priority}
                          </span>
                        </div>
                        <p className="mt-1 text-[11px] leading-relaxed text-slate-600 dark:text-slate-300">
                          {src.whyWorthSyncing}
                        </p>
                        <p className="mt-1 text-[10px] leading-relaxed text-slate-500 dark:text-slate-400">
                          {src.howItWorksInWebApp}
                        </p>
                      </li>
                    ))}
                  </ul>
                </CollapsibleSection>
              </div>
            </div>
          </div>

          {/* Cloud Sync, Authentication, Privacy & Data Controls (§01, §46) */}
          <div className="rounded-[28px] border border-slate-200 bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-[#111827]">
            <div className="flex items-center gap-2.5">
              <Cloud className="h-5 w-5 text-blue-600 dark:text-blue-400" />
              <h2 className="font-display text-lg font-extrabold text-slate-900 dark:text-white">
                Account Sync, Privacy &amp; Data
              </h2>
            </div>

            {/* Device Permissions Centre (§46) */}
            <div className="mt-4 rounded-2xl border border-slate-200 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-900/50">
              <p className="flex items-center gap-1.5 text-xs font-extrabold text-slate-900 dark:text-white">
                <ShieldCheck className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                <span>Privacy &amp; Device Permissions</span>
              </p>
              <ul className="mt-2 space-y-1.5 text-[11px] text-slate-600 dark:text-slate-300">
                <li className="flex items-center gap-2">
                  <Compass className="h-3.5 w-3.5 text-blue-600" />
                  <span><strong>GPS Location:</strong> Requested only during active Routes tracking; start/end hidden on share cards by default.</span>
                </li>
                <li className="flex items-center gap-2">
                  <Camera className="h-3.5 w-3.5 text-blue-600" />
                  <span><strong>Camera:</strong> Requested on demand for Barcode Scanning, Meal Photo, and on-device Pose Check (no video stored).</span>
                </li>
                <li className="flex items-center gap-2">
                  <Mic className="h-3.5 w-3.5 text-blue-600" />
                  <span><strong>Microphone:</strong> Used only while actively speaking a voice command with explicit tap consent.</span>
                </li>
                <li className="flex items-center gap-2">
                  <Activity className="h-3.5 w-3.5 text-blue-600" />
                  <span><strong>Personal Use Only:</strong> No ads, no third-party ad tracking, and no paid subscriptions.</span>
                </li>
              </ul>
            </div>

            {/* Export & Delete/Reset Controls (§46) */}
            <div className="mt-4 space-y-2.5">
              {onExportUserData && (
                <button
                  type="button"
                  onClick={onExportUserData}
                  className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-4 text-xs font-extrabold text-slate-900 hover:border-blue-400 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                >
                  <Download className="h-4 w-4 text-blue-600 dark:text-blue-400" />
                  <span>Export All Personal Data (JSON Backup)</span>
                </button>
              )}

              {onResetLocalData && (
                <div>
                  {!confirmResetStep ? (
                    <button
                      type="button"
                      onClick={() => setConfirmResetStep(true)}
                      className="flex min-h-[42px] w-full items-center justify-center gap-2 rounded-xl border border-rose-200 bg-rose-50/70 px-4 text-xs font-bold text-rose-700 hover:bg-rose-100 dark:border-rose-900/40 dark:bg-rose-950/30 dark:text-rose-300"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      <span>Clear Local Device Data…</span>
                    </button>
                  ) : (
                    <div className="rounded-xl border border-rose-300 bg-rose-50 p-3 dark:border-rose-900 dark:bg-rose-950/40">
                      <p className="flex items-center gap-1.5 text-xs font-extrabold text-rose-800 dark:text-rose-200">
                        <AlertTriangle className="h-4 w-4" />
                        <span>Delete all Gymie records on this device?</span>
                      </p>
                      <p className="mt-1 text-[11px] text-rose-700 dark:text-rose-300">
                        This removes every local profile, photo, plan, route and workout on this site. Save a private backup first.
                      </p>
                      <div className="mt-2.5 flex gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setConfirmResetStep(false);
                            onResetLocalData();
                          }}
                          className="min-h-[38px] flex-1 rounded-lg bg-rose-600 text-xs font-extrabold text-white hover:bg-rose-700"
                        >
                          Yes, Clear Local Data
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmResetStep(false)}
                          className="min-h-[38px] rounded-lg border border-slate-300 bg-white px-3 text-xs font-bold text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Phone Install (PWA) */}
          <div className="rounded-[28px] border border-slate-200 bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-[#111827]">
            <h2 className="font-display text-lg font-extrabold text-slate-900 dark:text-white">
              Install Gymie on Your Phone
            </h2>
            <div className="mt-3">
              <PWAInstallButton />
            </div>
            <p className="mt-3 flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
              <Link2 className="h-3.5 w-3.5" />
              <span>Add to Home Screen on iPhone or Android for full-screen gym and outdoor use.</span>
            </p>
          </div>
        </aside>
      </div>
    </div>
  );
};
