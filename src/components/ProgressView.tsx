import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  Award,
  CalendarPlus,
  Check,
  ChevronRight,
  Cloud,
  CloudUpload,
  Compass,
  Download,
  Flame,
  Heart,
  ImagePlus,
  LogIn,
  LogOut,
  Moon,
  RefreshCw,
  Share2,
  ShieldCheck,
  Shuffle,
  Sparkles,
  Sun,
  TrendingUp,
  Trophy,
  Upload,
  X,
} from 'lucide-react';
import { BRAND_ASSETS, EXERCISES_CATALOG } from '../data/gymieData';
import type {
  CommunityPhoto,
  ExerciseItem,
  HouseholdProfile,
  LoggedWorkout,
  ProfileKey,
  ThemeMode,
} from '../types/gymie';
import {
  buildIcsReminder,
  getDuoLeaderboardScore,
  parseHealthCsv,
} from '../utils/fitnessMath';
import {
  computeMuscleGroupSplit,
  extractTrackedStrengthExercises,
  filterWorkoutsByRange,
  type AnalyticsRange,
} from '../utils/tenaxAnalytics';
import { formatShortTimestamp } from '../utils/workoutSession';
import { PWAInstallButton } from './PWAInstallButton';

interface ProgressViewProps {
  profiles: Record<ProfileKey, HouseholdProfile>;
  activeProfileKey: ProfileKey;
  onSelectProfile: (key: ProfileKey) => void;
  onUpdateProfile: (
    key: ProfileKey,
    patch: Partial<
      Pick<
        HouseholdProfile,
        'name' | 'goal' | 'targetCalories' | 'targetProtein' | 'targetCarbs' | 'targetFats' | 'clubBranch' | 'clubMemberId'
      >
    >,
  ) => void;
  communityPhotos: CommunityPhoto[];
  onAddPhoto: (photo: Omit<CommunityPhoto, 'id' | 'likes' | 'createdAt'>) => void;
  onLikePhoto: (photoId: string) => void;
  workouts: LoggedWorkout[];
  exercises?: ExerciseItem[];
  onImportWorkouts: (rows: Omit<LoggedWorkout, 'id'>[]) => void;
  theme: ThemeMode;
  onToggleTheme: () => void;
  cloudSyncConfigured: boolean;
  cloudUser: { email: string; displayName: string } | null;
  householdAccess: {
    mode: 'shared_household' | 'partner_account' | 'local_only';
    allowedProfileKeys: ProfileKey[];
  };
  cloudSyncing: boolean;
  cloudError: string | null;
  pendingSyncCount: number;
  onSignInGoogle: () => void;
  onSignOutGoogle: () => void;
  onRetrySync: () => void;
  onUploadLocalLogsToCloud?: () => Promise<number>;
  uploadingLocalLogs?: boolean;
  onReplaySplash: () => void;
  canWriteProfile: boolean;
}

export const ProgressView: React.FC<ProgressViewProps> = ({
  profiles,
  activeProfileKey,
  onSelectProfile,
  onUpdateProfile,
  communityPhotos,
  onAddPhoto,
  onLikePhoto,
  workouts,
  exercises = EXERCISES_CATALOG,
  onImportWorkouts,
  theme,
  onToggleTheme,
  cloudSyncConfigured,
  cloudUser,
  householdAccess,
  cloudSyncing,
  cloudError,
  pendingSyncCount,
  onSignInGoogle,
  onSignOutGoogle,
  onRetrySync,
  onUploadLocalLogsToCloud,
  uploadingLocalLogs = false,
  onReplaySplash,
  canWriteProfile,
}) => {
  const [analyticsRange, setAnalyticsRange] = useState<AnalyticsRange>('30d');
  const [selectedLiftId, setSelectedLiftId] = useState<string | null>(null);
  const [recapOpen, setRecapOpen] = useState(false);
  const [recapThemeIdx, setRecapThemeIdx] = useState(0);
  const [nudgeSentNotice, setNudgeSentNotice] = useState<string | null>(null);
  const recapCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const [wallFilter, setWallFilter] = useState<'all' | ProfileKey>('all');
  const [caption, setCaption] = useState('');
  const [photoTag, setPhotoTag] = useState('Studio Strength');
  const [photoDataUrl, setPhotoDataUrl] = useState<string>(BRAND_ASSETS.communityWall);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [importStatus, setImportStatus] = useState<string | null>(null);
  const [uploadStatus, setUploadStatus] = useState<string | null>(null);
  const [posterUrl, setPosterUrl] = useState<string | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const activeProfile = profiles[activeProfileKey];
  const partnerProfileKey: ProfileKey = activeProfileKey === 'male' ? 'female' : 'male';
  const partnerProfile = profiles[partnerProfileKey];
  const male = profiles.male;
  const female = profiles.female;

  // Profile & target editor state
  const [editName, setEditName] = useState(activeProfile.name);
  const [editGoal, setEditGoal] = useState(activeProfile.goal);
  const [editCalories, setEditCalories] = useState(String(activeProfile.targetCalories));
  const [editProtein, setEditProtein] = useState(String(activeProfile.targetProtein));
  const [editClubBranch, setEditClubBranch] = useState(activeProfile.clubBranch);
  const [editClubId, setEditClubId] = useState(activeProfile.clubMemberId);
  const [profileSaved, setProfileSaved] = useState(false);

  useEffect(() => {
    setEditName(activeProfile.name);
    setEditGoal(activeProfile.goal);
    setEditCalories(String(activeProfile.targetCalories));
    setEditProtein(String(activeProfile.targetProtein));
    setEditClubBranch(activeProfile.clubBranch);
    setEditClubId(activeProfile.clubMemberId);
    setProfileSaved(false);
  }, [activeProfileKey, activeProfile.name, activeProfile.goal, activeProfile.targetCalories, activeProfile.targetProtein, activeProfile.clubBranch, activeProfile.clubMemberId]);

  const maleScore = getDuoLeaderboardScore({ ...male, profileKey: 'male' });
  const femaleScore = getDuoLeaderboardScore({ ...female, profileKey: 'female' });
  const hasAnyScore = maleScore > 0 || femaleScore > 0;
  const leaderKey: ProfileKey | null = !hasAnyScore
    ? null
    : maleScore === femaleScore
      ? null
      : femaleScore > maleScore
        ? 'female'
        : 'male';

  const filteredPhotos = communityPhotos.filter(
    (p) => wallFilter === 'all' || p.profileKey === wallFilter,
  );

  const activeWorkouts = useMemo(
    () => workouts.filter((w) => w.profileKey === activeProfileKey),
    [workouts, activeProfileKey],
  );

  const rangeWorkouts = useMemo(
    () => filterWorkoutsByRange(activeWorkouts, analyticsRange),
    [activeWorkouts, analyticsRange],
  );

  const rangeSummary = useMemo(() => {
    const totalMinutes = rangeWorkouts.reduce((acc, w) => acc + (w.durationMin || 0), 0);
    const totalVolumeKg = rangeWorkouts.reduce((acc, w) => acc + (w.totalVolumeKg || 0), 0);
    const totalSets = rangeWorkouts.reduce((acc, w) => acc + (w.setsCompleted || 0), 0);
    return {
      workoutsCount: rangeWorkouts.length,
      totalMinutes,
      totalVolumeKg,
      totalSets,
    };
  }, [rangeWorkouts]);

  const muscleSplit = useMemo(
    () => computeMuscleGroupSplit(activeWorkouts, exercises, analyticsRange),
    [activeWorkouts, exercises, analyticsRange],
  );

  const trackedStrength = useMemo(
    () => extractTrackedStrengthExercises(activeWorkouts, analyticsRange),
    [activeWorkouts, analyticsRange],
  );

  const activeStrengthSeries = useMemo(() => {
    if (trackedStrength.length === 0) return null;
    return (
      trackedStrength.find((s) => s.exerciseId === selectedLiftId) ?? trackedStrength[0]
    );
  }, [trackedStrength, selectedLiftId]);

  useEffect(() => {
    if (!recapOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setRecapOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [recapOpen]);

  const sendPartnerNudge = (kind: 'highfive' | 'pr' | 'gym' | 'trail') => {
    if (!canWriteProfile) return;
    const presets: Record<
      typeof kind,
      { caption: string; tag: string; image: string; confirm: string }
    > = {
      highfive: {
        caption: `High five to ${partnerProfile.name} — crushing the week together!`,
        tag: 'Duo Milestone',
        image: BRAND_ASSETS.communityWall,
        confirm: `Sent a High Five to ${partnerProfile.name} on the Household Wall.`,
      },
      pr: {
        caption: `Let’s celebrate a training milestone together, ${partnerProfile.name}!`,
        tag: 'Studio Strength',
        image: BRAND_ASSETS.virtualStudio,
        confirm: `Shared a New PR celebration with ${partnerProfile.name}.`,
      },
      gym: {
        caption: `Nudge for ${partnerProfile.name}: bags packed for ${activeProfile.clubBranch}?`,
        tag: 'Duo Milestone',
        image: BRAND_ASSETS.virtualStudio,
        confirm: `Posted a Gym Time nudge for ${partnerProfile.name}.`,
      },
      trail: {
        caption: `Trail check-in for ${partnerProfile.name} — Johannesburg ridge walk or run this week?`,
        tag: 'JHB Trails',
        image: BRAND_ASSETS.jhbTrails,
        confirm: `Posted a Trail Check-In for ${partnerProfile.name}.`,
      },
    };
    const chosen = presets[kind];
    onAddPhoto({
      profileKey: activeProfileKey,
      authorName: activeProfile.name,
      caption: chosen.caption,
      imageData: chosen.image,
      tag: chosen.tag,
    });
    setNudgeSentNotice(cloudUser ? 'Saved on the household wall. Check sync status below.' : 'Saved on this device’s wall. Sign in on a connected household server to share.');
    window.setTimeout(() => setNudgeSentNotice(null), 3200);
  };

  const downloadRecapStoryPng = (themeIndex: number) => {
    const canvas = recapCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    canvas.width = 720;
    canvas.height = 960;

    if (themeIndex === 0) {
      const grad = ctx.createLinearGradient(0, 0, 720, 960);
      grad.addColorStop(0, '#090D16');
      grad.addColorStop(0.55, '#121D38');
      grad.addColorStop(1, '#23134E');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 720, 960);
      ctx.strokeStyle = 'rgba(96,165,250,0.16)';
      ctx.lineWidth = 2;
      [150, 230, 310, 390].forEach((r) => {
        ctx.beginPath();
        ctx.arc(360, 420, r, 0, Math.PI * 2);
        ctx.stroke();
      });
    } else if (themeIndex === 1) {
      ctx.fillStyle = '#F8FAFC';
      ctx.fillRect(0, 0, 720, 960);
      ctx.strokeStyle = '#E2E8F0';
      ctx.lineWidth = 1;
      for (let y = 140; y < 900; y += 54) {
        ctx.beginPath();
        ctx.moveTo(48, y);
        ctx.lineTo(672, y);
        ctx.stroke();
      }
    } else {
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
    const rangeLabel =
      analyticsRange === '30d' ? 'LAST 30 DAYS' : analyticsRange === '90d' ? 'LAST 3 MONTHS' : 'ALL TIME';

    ctx.fillStyle = fgAccent;
    ctx.font = '700 20px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(`GYMIE RECAP · ${rangeLabel}`, 52, 86);

    ctx.fillStyle = fgPrimary;
    ctx.font = '700 50px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(activeProfile.name, 52, 160);

    ctx.fillStyle = fgMuted;
    ctx.font = '500 22px "DM Sans", sans-serif';
    ctx.fillText(`${activeProfile.goal} · ${activeProfile.clubBranch}`, 52, 202);

    ctx.fillStyle = fgPrimary;
    ctx.font = '800 120px "JetBrains Mono", monospace';
    ctx.fillText(String(rangeSummary.workoutsCount), 52, 370);

    ctx.fillStyle = fgAccent;
    ctx.font = '700 26px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(rangeSummary.workoutsCount === 1 ? 'WORKOUT COMPLETED' : 'WORKOUTS COMPLETED', 52, 420);

    const tiles = [
      { label: 'TRAINING TIME', value: `${rangeSummary.totalMinutes} min` },
      { label: 'TOTAL VOLUME', value: `${rangeSummary.totalVolumeKg.toLocaleString()} kg` },
      { label: 'SETS LOGGED', value: `${rangeSummary.totalSets}` },
      { label: 'ACTIVE STREAK', value: `${activeProfile.streakDays} days` },
    ];
    tiles.forEach((t, idx) => {
      const col = idx % 2;
      const row = Math.floor(idx / 2);
      const x = 52 + col * 316;
      const y = 490 + row * 155;
      ctx.fillStyle = isLight ? 'rgba(15,23,42,0.04)' : 'rgba(255,255,255,0.09)';
      ctx.fillRect(x, y, 296, 132);
      ctx.strokeStyle = isLight ? '#CBD5E1' : 'rgba(255,255,255,0.16)';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(x, y, 296, 132);
      ctx.fillStyle = fgMuted;
      ctx.font = '600 16px "DM Sans", sans-serif';
      ctx.fillText(t.label, x + 22, y + 44);
      ctx.fillStyle = fgPrimary;
      ctx.font = '700 34px "JetBrains Mono", monospace';
      ctx.fillText(t.value, x + 22, y + 98);
    });

    ctx.fillStyle = fgMuted;
    ctx.font = '500 18px "DM Sans", sans-serif';
    ctx.fillText('Gymie Johannesburg · Private Household Edition', 52, 912);

    const a = document.createElement('a');
    a.href = canvas.toDataURL('image/png');
    a.download = `gymie-recap-${activeProfile.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${analyticsRange}.png`;
    a.click();
  };

  const handlePhotoFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!['image/png','image/jpeg','image/webp'].includes(file.type) || file.size > 20_000_000) {
      setPhotoError('Please choose a standard JPEG, PNG, or WebP photo.');
      return;
    }
    const url = URL.createObjectURL(file);
    const photo = new Image();
    photo.onerror = () => { URL.revokeObjectURL(url); setPhotoError('Could not open this photo.'); };
    photo.onload = () => {
      try {
        const scale = Math.min(1, 900 / Math.max(photo.naturalWidth, photo.naturalHeight));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(photo.naturalWidth * scale));
        canvas.height = Math.max(1, Math.round(photo.naturalHeight * scale));
        const context = canvas.getContext('2d');
        if (!context) throw new Error();
        context.drawImage(photo, 0, 0, canvas.width, canvas.height);
        const image = canvas.toDataURL('image/jpeg', 0.75);
        if (image.length > 800000 || image.length < 200) throw new Error();
        setPhotoDataUrl(image);
        setPhotoError(null);
      } catch { setPhotoError('Choose a smaller photo.'); }
      finally { URL.revokeObjectURL(url); }
    };
    photo.src = url;
  };

  const handlePublishPhoto = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canWriteProfile) return;
    if (!caption.trim()) {
      setPhotoError('Add a short caption before posting to the Household Wall.');
      return;
    }
    setPhotoError(null);
    onAddPhoto({
      profileKey: activeProfileKey,
      authorName: activeProfile.name,
      caption: caption.trim(),
      imageData: photoDataUrl,
      tag: photoTag,
    });
    setCaption('');
  };

  const handleSaveProfile = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canWriteProfile) return;
    onUpdateProfile(activeProfileKey, {
      name: editName.trim() || activeProfile.name,
      goal: editGoal.trim() || activeProfile.goal,
      targetCalories: Math.max(1200, Math.min(6000, Math.round(Number(editCalories) || activeProfile.targetCalories))),
      targetProtein: Math.max(50, Math.min(350, Math.round(Number(editProtein) || activeProfile.targetProtein))),
      clubBranch: editClubBranch.trim() || activeProfile.clubBranch,
      clubMemberId: editClubId.trim(),
    });
    setProfileSaved(true);
    window.setTimeout(() => setProfileSaved(false), 2500);
  };

  const handleCsvUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !canWriteProfile) return;
    const reader = new FileReader();
    reader.onload = () => {
      const parsed = parseHealthCsv(String(reader.result || ''));
      if (parsed.length === 0) {
        setImportStatus('No valid workout rows found in CSV. Expected header: Date,Activity,DurationMin,Calories,DistanceKm.');
        return;
      }
      onImportWorkouts(
        parsed.map((row) => ({
          profileKey: activeProfileKey,
          title: row.title,
          category: 'Apple Health / Garmin CSV',
          durationMin: row.durationMin,
          caloriesBurned: row.caloriesBurned,
          totalVolumeKg: 0,
          setsCompleted: 1,
          vitalityAwarded: row.durationMin >= 30 ? 200 : 100,
          notes: `Imported from CSV (${row.distanceKm} km)`,
          loggedDate: row.date,
          loggedAtIso: new Date().toISOString(),
        })),
      );
      setImportStatus(`Imported ${parsed.length} workout record(s) into ${activeProfile.name}’s log.`);
    };
    reader.readAsText(file);
  };

  const exportWeeklyReminderIcs = () => {
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    const ics = buildIcsReminder({
      title: `Gymie Training — ${activeProfile.name}`,
      location: activeProfile.clubBranch,
      description: `${activeProfile.goal} · Streak: ${activeProfile.streakDays} days`,
      startIsoDate: tomorrow.toISOString().slice(0, 10),
      startHour: 6,
      startMinute: 0,
      durationMin: 50,
    });
    const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `gymie-reminder-${activeProfile.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.ics`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const generateSharePoster = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    canvas.width = 720;
    canvas.height = 900;

    const grad = ctx.createLinearGradient(0, 0, 720, 900);
    grad.addColorStop(0, '#090D16');
    grad.addColorStop(0.55, '#131D3A');
    grad.addColorStop(1, '#2B1654');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 720, 900);

    ctx.fillStyle = '#60A5FA';
    ctx.font = '600 22px "Plus Jakarta Sans", sans-serif';
    ctx.fillText('GYMIE PERSONAL PERFORMANCE OS · JOHANNESBURG', 54, 88);

    ctx.fillStyle = '#FFFFFF';
    ctx.font = '700 54px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(`${activeProfile.name}’s Week`, 54, 168);

    ctx.fillStyle = '#CBD5E1';
    ctx.font = '500 24px "DM Sans", sans-serif';
    ctx.fillText(`${activeProfile.goal} · ${activeProfile.clubBranch}`, 54, 212);

    const cards = [
      { label: 'Vitality Active Points', value: `${activeProfile.vitalityPoints} / ${activeProfile.vitalityGoal}` },
      { label: 'Weekly Workouts', value: `${activeProfile.weeklyWorkouts} sessions` },
      { label: 'Outdoor JHB Distance', value: `${activeProfile.weeklyKm.toFixed(1)} km` },
      { label: 'Active Streak', value: `${activeProfile.streakDays} days` },
    ];

    cards.forEach((c, idx) => {
      const col = idx % 2;
      const row = Math.floor(idx / 2);
      const x = 54 + col * 316;
      const y = 285 + row * 195;

      ctx.fillStyle = 'rgba(255,255,255,0.07)';
      ctx.fillRect(x, y, 294, 168);
      ctx.strokeStyle = 'rgba(148,163,184,0.25)';
      ctx.lineWidth = 2;
      ctx.strokeRect(x, y, 294, 168);

      ctx.fillStyle = '#94A3B8';
      ctx.font = '500 20px "DM Sans", sans-serif';
      ctx.fillText(c.label, x + 24, y + 52);

      ctx.fillStyle = '#FFFFFF';
      ctx.font = '700 38px "JetBrains Mono", monospace';
      ctx.fillText(c.value, x + 24, y + 118);
    });

    ctx.fillStyle = '#93C5FD';
    ctx.font = '600 22px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(`Household Duo — ${male.name} ${maleScore} vs ${female.name} ${femaleScore}`, 54, 770);

    ctx.fillStyle = '#94A3B8';
    ctx.font = '400 18px "DM Sans", sans-serif';
    ctx.fillText('Private Household Edition · Metric & SA English', 54, 830);

    setPosterUrl(canvas.toDataURL('image/png'));
  };

  return (
    <div className="space-y-6 sm:space-y-8">
      {/* TENAX SCREEN 9: ANALYTICS OVERVIEW (Timeframe + Monthly Recap + Muscle Split Donut + Strength Curve) */}
      <section className="rounded-3xl border border-slate-200 bg-white p-5 sm:p-8 dark:border-slate-800 dark:bg-[#111827]">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-xs font-medium text-blue-600 dark:text-blue-400">
              Performance Analytics · {activeProfile.name}
            </p>
            <h1 className="mt-1 font-display text-2xl font-bold text-slate-900 sm:text-3xl dark:text-white">
              Analytics &amp; Strength Progress
            </h1>
          </div>

          <div
            role="tablist"
            aria-label="Analytics timeframe"
            className="inline-flex rounded-2xl bg-slate-100 p-1 dark:bg-slate-900"
          >
            {(
              [
                ['30d', '30 days'],
                ['90d', '3 months'],
                ['all', 'All'],
              ] as const
            ).map(([val, label]) => (
              <button
                key={val}
                type="button"
                role="tab"
                aria-selected={analyticsRange === val}
                onClick={() => setAnalyticsRange(val)}
                className={`min-h-[42px] rounded-xl px-3.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                  analyticsRange === val
                    ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-800 dark:text-white'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {/* Monthly Recap Story Row (Tenax Screen 9 → Screen 3) */}
        <button
          type="button"
          onClick={() => setRecapOpen(true)}
          className="mt-5 flex w-full min-h-[60px] items-center justify-between gap-3 rounded-2xl border border-slate-800 bg-gradient-to-r from-[#0B1020] via-[#131F3D] to-[#23144F] px-4 py-3.5 text-left text-white transition-all hover:border-blue-500"
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/10 text-blue-300">
              <Sparkles className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <p className="text-sm font-bold text-white">Monthly Recap Story</p>
              <p className="truncate text-xs text-slate-300">
                {rangeSummary.workoutsCount > 0
                  ? `${rangeSummary.workoutsCount} ${rangeSummary.workoutsCount === 1 ? "session" : "sessions"} · ${rangeSummary.totalMinutes} min · ${rangeSummary.totalVolumeKg.toLocaleString()} kg — tap to shuffle & save`
                  : `Preview ${activeProfile.name}’s editorial recap card — updates automatically as you log sessions`}
              </p>
            </div>
          </div>
          <ChevronRight className="h-5 w-5 shrink-0 text-blue-300" />
        </button>

        {/* 3 Crisp Summary Tiles */}
        <div className="mt-5 grid grid-cols-3 gap-3">
          <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-900/60">
            <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Workouts</p>
            <p className="mt-1 font-mono-num text-xl font-bold text-slate-900 sm:text-2xl dark:text-white">
              {rangeSummary.workoutsCount}
            </p>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-900/60">
            <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Total Min</p>
            <p className="mt-1 font-mono-num text-xl font-bold text-blue-600 sm:text-2xl dark:text-blue-400">
              {rangeSummary.totalMinutes}
            </p>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-900/60">
            <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Volume (kg)</p>
            <p className="mt-1 font-mono-num text-xl font-bold text-violet-700 sm:text-2xl dark:text-violet-400">
              {rangeSummary.totalVolumeKg.toLocaleString()}
            </p>
          </div>
        </div>

        {/* Muscle Group Split Donut + Strength Curve Est. 1RM */}
        <div className="mt-5 grid grid-cols-1 gap-4 lg:grid-cols-12">
          {/* MUSCLE GROUP SPLIT */}
          <div className="rounded-2xl border border-slate-200 bg-slate-50/50 p-4 sm:p-5 dark:border-slate-800 dark:bg-slate-900/40 lg:col-span-5">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-bold tracking-wider uppercase text-slate-500 dark:text-slate-400">
                Muscle Group Split
              </p>
              <span className="font-mono-num text-xs text-slate-500 dark:text-slate-400">
                {muscleSplit.totalUnits} {muscleSplit.totalUnits === 1 ? 'set' : 'sets'}
              </span>
            </div>

            {muscleSplit.slices.length === 0 ? (
              <div className="mt-4 flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-200 bg-white/70 px-4 py-8 text-center dark:border-slate-800 dark:bg-slate-950/40">
                <Activity className="h-6 w-6 text-slate-400" />
                <p className="mt-2 text-xs font-semibold text-slate-700 dark:text-slate-200">
                  No muscle volume recorded yet
                </p>
                <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                  Finish a workout in Train to populate your real muscle group breakdown.
                </p>
              </div>
            ) : (
              <div className="mt-4 flex flex-col items-center gap-4 sm:flex-row">
                <svg
                  viewBox="0 0 120 120"
                  className="h-32 w-32 shrink-0 -rotate-90"
                  role="img"
                  aria-label="Muscle group distribution chart"
                >
                  <circle
                    cx="60"
                    cy="60"
                    r="44"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="16"
                    className="text-slate-200 dark:text-slate-800"
                  />
                  {(() => {
                    const circumference = 2 * Math.PI * 44;
                    let cumulative = 0;
                    return muscleSplit.slices.map((slice) => {
                      const ratio = slice.count / Math.max(1, muscleSplit.totalUnits);
                      const dash = ratio * circumference;
                      const offset = -cumulative * circumference;
                      cumulative += ratio;
                      return (
                        <circle
                          key={slice.group}
                          cx="60"
                          cy="60"
                          r="44"
                          fill="none"
                          stroke={slice.color}
                          strokeWidth="16"
                          strokeDasharray={`${dash} ${circumference}`}
                          strokeDashoffset={offset}
                        />
                      );
                    });
                  })()}
                </svg>

                <ul className="w-full flex-1 space-y-2 text-xs">
                  {muscleSplit.slices.map((slice) => (
                    <li key={slice.group} className="flex items-center justify-between gap-2">
                      <span className="flex items-center gap-2 font-medium text-slate-700 dark:text-slate-200">
                        <span
                          className="h-2.5 w-2.5 shrink-0 rounded-full"
                          style={{ backgroundColor: slice.color }}
                        />
                        {slice.group}
                      </span>
                      <span className="font-mono-num font-semibold text-slate-900 dark:text-white">
                        {slice.percent}%
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>

          {/* STRENGTH CURVE · EST. 1RM */}
          <div className="rounded-2xl border border-slate-200 bg-slate-50/50 p-4 sm:p-5 dark:border-slate-800 dark:bg-slate-900/40 lg:col-span-7">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <TrendingUp className="h-4 w-4 text-blue-600 dark:text-blue-400" />
                <p className="text-xs font-bold tracking-wider uppercase text-slate-500 dark:text-slate-400">
                  Strength Curve · Est. 1RM
                </p>
              </div>
              {activeStrengthSeries && (
                <span className="font-mono-num text-xs font-bold text-blue-600 dark:text-blue-400">
                  Best {activeStrengthSeries.bestEst1RmKg} kg
                </span>
              )}
            </div>

            {!activeStrengthSeries ? (
              <div className="mt-4 flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-200 bg-white/70 px-4 py-8 text-center dark:border-slate-800 dark:bg-slate-950/40">
                <TrendingUp className="h-6 w-6 text-slate-400" />
                <p className="mt-2 text-xs font-semibold text-slate-700 dark:text-slate-200">
                  No weighted lifts tracked yet
                </p>
                <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                  Log weighted sets (kg × reps) to chart real Epley Est. 1RM strength curves.
                </p>
              </div>
            ) : (
              <div className="mt-3 space-y-3">
                <div className="flex gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
                  {trackedStrength.slice(0, 6).map((series) => (
                    <button
                      key={series.exerciseId}
                      type="button"
                      onClick={() => setSelectedLiftId(series.exerciseId)}
                      className={`min-h-[38px] rounded-xl px-3 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                        activeStrengthSeries.exerciseId === series.exerciseId
                          ? 'bg-blue-600 text-white'
                          : 'border border-slate-200 bg-white text-slate-600 hover:border-blue-400 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                      }`}
                    >
                      {series.exerciseName}
                    </button>
                  ))}
                </div>

                {/* Pure-SVG Line & Area Chart */}
                {(() => {
                  const pts = activeStrengthSeries.points;
                  const W = 420;
                  const H = 136;
                  const padX = 24;
                  const padY = 18;
                  const values = pts.map((p) => p.est1RmKg);
                  const minV = Math.min(...values);
                  const maxV = Math.max(...values);
                  const span = Math.max(5, maxV - minV);
                  const coords = pts.map((p, idx) => {
                    const x =
                      pts.length === 1
                        ? W / 2
                        : padX + (idx / (pts.length - 1)) * (W - padX * 2);
                    const y =
                      H - padY - ((p.est1RmKg - minV) / span) * (H - padY * 2);
                    return { x, y, ...p };
                  });
                  const linePath = coords
                    .map((c, i) => `${i === 0 ? 'M' : 'L'} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`)
                    .join(' ');
                  const areaPath =
                    coords.length > 1
                      ? `${linePath} L ${coords[coords.length - 1].x.toFixed(1)} ${H - padY} L ${coords[0].x.toFixed(1)} ${H - padY} Z`
                      : '';
                  return (
                    <div className="rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-950/60">
                      <svg
                        viewBox={`0 0 ${W} ${H}`}
                        className="h-32 w-full overflow-visible"
                        role="img"
                        aria-label={`Estimated 1RM strength progression for ${activeStrengthSeries.exerciseName}`}
                      >
                        <defs>
                          <linearGradient id="gymieStrengthFill" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="0%" stopColor="#2563EB" stopOpacity="0.28" />
                            <stop offset="100%" stopColor="#6D28D9" stopOpacity="0.02" />
                          </linearGradient>
                        </defs>
                        <line
                          x1={padX}
                          y1={H - padY}
                          x2={W - padX}
                          y2={H - padY}
                          stroke="currentColor"
                          className="text-slate-200 dark:text-slate-800"
                          strokeWidth="1"
                        />
                        {areaPath && <path d={areaPath} fill="url(#gymieStrengthFill)" />}
                        {coords.length > 1 && (
                          <path
                            d={linePath}
                            fill="none"
                            stroke="#2563EB"
                            strokeWidth="3"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                          />
                        )}
                        {coords.map((c, i) => (
                          <g key={`${c.isoDate}-${i}`}>
                            <circle
                              cx={c.x}
                              cy={c.y}
                              r="5"
                              fill="#6D28D9"
                              stroke="#FFFFFF"
                              strokeWidth="2"
                            />
                          </g>
                        ))}
                      </svg>
                      <div className="mt-1 flex items-center justify-between text-[11px] font-mono-num text-slate-500 dark:text-slate-400">
                        <span>
                          Latest: {pts[pts.length - 1].weightKg} kg × {pts[pts.length - 1].reps} (
                          {pts[pts.length - 1].est1RmKg} kg est. 1RM)
                        </span>
                        <span>{pts[pts.length - 1].dateLabel}</span>
                      </div>
                    </div>
                  );
                })()}
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Household Profile Switcher, Duo Leaderboard & Partner Nudge Bar (Tenax Screen 4) */}
      <section className="rounded-3xl border border-slate-200 bg-white p-5 sm:p-8 dark:border-slate-800 dark:bg-[#111827]">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-xs font-medium text-blue-600 dark:text-blue-400">
              Household Duo · Johannesburg South
            </p>
            <h2 className="mt-1 font-display text-2xl font-bold text-slate-900 sm:text-3xl dark:text-white">
              Partner Leaderboard & Profiles
            </h2>
          </div>

          <div className="flex items-center gap-1.5 rounded-2xl bg-slate-100 p-1 dark:bg-slate-900">
            {(['male', 'female'] as const).map((key) => (
              <button
                key={key}
                type="button"
                onClick={() => onSelectProfile(key)}
                className={`min-h-[44px] rounded-xl px-4 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  activeProfileKey === key
                    ? 'bg-blue-600 text-white shadow-sm'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                }`}
              >
                {profiles[key].name}
              </button>
            ))}
          </div>
        </div>

        <div className="mt-6 grid grid-cols-1 gap-4 md:grid-cols-2">
          {[
            { data: male, score: maleScore, accent: 'text-blue-600 dark:text-blue-400' },
            { data: female, score: femaleScore, accent: 'text-violet-700 dark:text-violet-400' },
          ].map(({ data, score, accent }) => {
            const isLeader = leaderKey === data.profileKey;
            const isReadOnlyPartner =
              cloudUser !== null && !householdAccess.allowedProfileKeys.includes(data.profileKey);
            return (
              <div
                key={data.profileKey}
                className={`rounded-2xl border p-5 ${
                  activeProfileKey === data.profileKey
                    ? 'border-blue-600 bg-blue-50/40 dark:border-blue-500 dark:bg-blue-950/20'
                    : 'border-slate-200 bg-slate-50/50 dark:border-slate-800 dark:bg-slate-900/40'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-base font-bold text-slate-900 dark:text-white">
                      {data.name}
                      {isLeader ? ' · Leading' : ''}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {data.goal}
                      {isReadOnlyPartner ? ' · View only from this account' : ''}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <Trophy className={`h-4 w-4 ${accent}`} />
                    <span className={`font-mono-num text-xl font-bold ${accent}`}>{score}</span>
                  </div>
                </div>

                <div className="mt-4 grid grid-cols-4 gap-2 border-t border-slate-200 pt-3 text-center dark:border-slate-800">
                  <div>
                    <p className="font-mono-num text-sm font-bold text-slate-900 dark:text-white">
                      {data.weeklyWorkouts}
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">Sessions</p>
                  </div>
                  <div>
                    <p className="font-mono-num text-sm font-bold text-slate-900 dark:text-white">
                      {data.vitalityPoints}
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">Vitality</p>
                  </div>
                  <div>
                    <p className="font-mono-num text-sm font-bold text-slate-900 dark:text-white">
                      {data.weeklyKm.toFixed(1)}
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">Trail km</p>
                  </div>
                  <div>
                    <p className="font-mono-num text-sm font-bold text-slate-900 dark:text-white">
                      {data.streakDays}d
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">Streak</p>
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {/* Tenax Screen 4: Quick Household Partner Nudge Bar */}
        <div className="mt-5 rounded-2xl border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-900/45">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-bold tracking-wide uppercase text-slate-600 dark:text-slate-300">
              Cheer {partnerProfile.name} on the Household Wall
            </p>
            <span className="text-[11px] text-slate-500 dark:text-slate-400">
              1-tap milestone post
            </span>
          </div>
          <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
            {(
              [
                ['highfive', 'High Five', Sparkles],
                ['pr', 'New PR', Award],
                ['gym', 'Gym Time', Flame],
                ['trail', 'Trail Check-In', Compass],
              ] as const
            ).map(([key, label, Icon]) => (
              <button
                key={key}
                type="button"
                disabled={!canWriteProfile}
                onClick={() => sendPartnerNudge(key)}
                className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-800 transition-colors hover:border-blue-500 hover:text-blue-600 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200 dark:hover:border-blue-400"
              >
                <Icon className="h-3.5 w-3.5 text-violet-600 dark:text-violet-400" />
                <span>{label}</span>
              </button>
            ))}
          </div>
          {nudgeSentNotice && (
            <p role="status" className="mt-2.5 text-xs font-medium text-emerald-700 dark:text-emerald-400">
              {nudgeSentNotice}
            </p>
          )}
        </div>

        {!hasAnyScore && (
          <p className="mt-4 text-xs text-slate-500 dark:text-slate-400">
            Clean slate — complete your first workout or trail session to start building your weekly household leaderboard.
          </p>
        )}
      </section>

      {/* Community Lifestyle Photo Wall */}
      <section className="rounded-3xl border border-slate-200 bg-white p-5 sm:p-8 dark:border-slate-800 dark:bg-[#111827]">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white">
              Household Community Photo Wall
            </h2>
            <p className="mt-0.5 text-sm text-slate-500 dark:text-slate-400">
              Share workout milestones, smoothies, and Johannesburg trail snaps between both phones.
            </p>
          </div>
          <div className="flex gap-1 rounded-xl bg-slate-100 p-1 dark:bg-slate-900">
            {(['all', 'male', 'female'] as const).map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => setWallFilter(f)}
                className={`min-h-[44px] rounded-lg px-3.5 text-xs font-semibold ${
                  wallFilter === f
                    ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-800 dark:text-white'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                {f === 'all' ? 'All Posts' : profiles[f].name}
              </button>
            ))}
          </div>
        </div>

        {/* Upload New Post Form */}
        <form
          onSubmit={handlePublishPhoto}
          className="mt-5 grid grid-cols-1 gap-4 rounded-2xl border border-slate-200 bg-slate-50/70 p-4 md:grid-cols-12 dark:border-slate-800 dark:bg-slate-900/50"
        >
          <div className="md:col-span-4 lg:col-span-3">
            <img
              src={photoDataUrl}
              alt="Selected photo preview for Community Wall"
              referrerPolicy="no-referrer"
              className="aspect-[4/3] w-full rounded-xl object-cover"
            />
            <label className="mt-2 flex min-h-[44px] cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700 hover:border-blue-500 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200">
              <ImagePlus className="h-4 w-4 text-blue-600" />
              <span>Choose Photo</span>
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={handlePhotoFileChange}
                className="sr-only"
              />
            </label>
          </div>

          <div className="flex flex-col justify-between gap-3 md:col-span-8 lg:col-span-9">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="sm:col-span-2">
                <label htmlFor="wall-caption" className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
                  Caption (posting as {activeProfile.name})
                </label>
                <input
                  id="wall-caption"
                  type="text"
                  disabled={!canWriteProfile}
                  value={caption}
                  onChange={(e) => setCaption(e.target.value)}
                  placeholder="e.g. Finished 6am strength session at Virgin Active"
                  className="mt-1 w-full min-h-[44px] rounded-xl border border-slate-200 bg-white px-3.5 text-base sm:text-sm text-slate-900 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                />
              </div>
              <div>
                <label htmlFor="wall-tag" className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
                  Moment Tag
                </label>
                <select
                  id="wall-tag"
                  disabled={!canWriteProfile}
                  value={photoTag}
                  onChange={(e) => setPhotoTag(e.target.value)}
                  className="mt-1 w-full min-h-[44px] rounded-xl border border-slate-200 bg-white px-3 text-base sm:text-sm text-slate-900 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                >
                  <option value="Studio Strength">Studio Strength</option>
                  <option value="Duo Milestone">Duo Milestone</option>
                  <option value="JHB Trails">JHB Trails</option>
                  <option value="Smoothie Lab">Smoothie Lab</option>
                </select>
              </div>
            </div>

            {photoError && (
              <p role="alert" className="text-xs font-medium text-rose-600 dark:text-rose-400">
                {photoError}
              </p>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap gap-1.5">
                {[
                  ['Studio', BRAND_ASSETS.virtualStudio],
                  ['Trails', BRAND_ASSETS.jhbTrails],
                  ['Smoothie', BRAND_ASSETS.smoothiesKitchen],
                  ['Duo', BRAND_ASSETS.communityWall],
                ].map(([label, src]) => (
                  <button
                    key={label}
                    type="button"
                    onClick={() => setPhotoDataUrl(src)}
                    className="min-h-[44px] rounded-xl border border-slate-200 bg-white px-3 text-xs font-medium text-slate-600 hover:border-blue-500 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300"
                  >
                    {label}
                  </button>
                ))}
              </div>

              <button
                type="submit"
                disabled={!canWriteProfile}
                className="min-h-[44px] rounded-xl bg-blue-600 px-5 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                Post to Wall
              </button>
            </div>
          </div>
        </form>

        {filteredPhotos.length === 0 ? (
          <div className="mt-6 rounded-2xl border border-dashed border-slate-200 bg-slate-50/70 p-6 text-center text-sm text-slate-500 dark:border-slate-800 dark:bg-slate-900/40 dark:text-slate-400">
            No household photos posted yet. Share your first gym milestone or trail snapshot above.
          </div>
        ) : (
          <div className="mt-6 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {filteredPhotos.map((photo) => (
              <article
                key={photo.id}
                className="overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900/50"
              >
                <img
                  src={photo.imageData}
                  alt={photo.caption}
                  referrerPolicy="no-referrer"
                  className="aspect-[4/3] w-full object-cover"
                />
                <div className="p-4">
                  <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                    <span>
                      <strong className="text-slate-900 dark:text-white">{photo.authorName}</strong> · {photo.tag}
                    </span>
                    <span>{photo.createdAt}</span>
                  </div>
                  <p className="mt-2 text-sm leading-relaxed text-slate-700 dark:text-slate-200">
                    {photo.caption}
                  </p>
                  <div className="mt-3 flex items-center justify-end">
                    <button
                      type="button"
                      onClick={() => onLikePhoto(photo.id)}
                      aria-label={`Applaud post by ${photo.authorName}`}
                      className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-slate-200 px-3.5 text-xs font-semibold text-slate-700 hover:border-rose-400 hover:text-rose-600 dark:border-slate-700 dark:text-slate-200"
                    >
                      <Heart className="h-3.5 w-3.5 text-rose-500" />
                      <span className="font-mono-num">{photo.likes}</span>
                    </button>
                  </div>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

      {/* Settings Hub, Profile Targets, Cloud Sync, Share Poster & Workout History */}
      <section className="grid grid-cols-1 gap-6 md:grid-cols-12">
        <div className="space-y-6 rounded-3xl border border-slate-200 bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-[#111827] md:col-span-7">
          <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white">
            Profile, Cloud Sync & Utilities
          </h2>

          {/* Private Household Cloud Sync (Local-Only by Default) */}
          <div className="space-y-3 border-b border-slate-200 pb-5 dark:border-slate-800">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="flex items-start gap-3">
                <Cloud className="mt-0.5 h-5 w-5 text-blue-600 dark:text-blue-400 shrink-0" />
                <div>
                  <p className="text-sm font-bold text-slate-900 dark:text-white">
                    {cloudSyncConfigured ? 'Private Household Cloud Sync' : 'Local-Only Storage (Default)'}
                  </p>
                  <p className="mt-0.5 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                    {!cloudSyncConfigured
                      ? 'This app saves your logs and photos on this device. Both profiles are available here. Use Transfer or back up Gymie below to keep a private copy.'
                      : cloudUser
                        ? `Signed in as ${cloudUser.email}. Cloud sync merges records safely without overwriting your local history.`
                        : 'Optional: sign in with an authorised household Google account to sync workouts, meals, trails, and photos across both devices.'}
                  </p>
                  {cloudSyncConfigured && cloudUser && householdAccess.mode === 'partner_account' && (
                    <p className="mt-1 inline-flex items-center gap-1.5 text-xs font-medium text-blue-700 dark:text-blue-400">
                      <ShieldCheck className="h-3.5 w-3.5" />
                      <span>
                        Partner account scope: can edit{' '}
                        {householdAccess.allowedProfileKeys.map((k) => profiles[k].name).join(' & ')} and view partner progress.
                      </span>
                    </p>
                  )}
                  {cloudSyncConfigured && pendingSyncCount > 0 && (
                    <p className="mt-1 text-xs font-medium text-amber-700 dark:text-amber-400">
                      {pendingSyncCount} local update(s) waiting to sync.
                    </p>
                  )}
                  {cloudSyncConfigured && cloudError && (
                    <p role="alert" className="mt-1 text-xs font-medium text-rose-600 dark:text-rose-400">
                      {cloudError}
                    </p>
                  )}
                  {uploadStatus && (
                    <p role="status" className="mt-1 text-xs font-medium text-emerald-700 dark:text-emerald-400">
                      {uploadStatus}
                    </p>
                  )}
                </div>
              </div>

              {cloudSyncConfigured && (
                <div className="flex flex-wrap gap-2">
                  {cloudUser ? (
                    <>
                      <button
                        type="button"
                        disabled={cloudSyncing || uploadingLocalLogs}
                        onClick={onRetrySync}
                        className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-slate-200 px-3.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-60 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                      >
                        <RefreshCw className={`h-4 w-4 ${cloudSyncing ? 'animate-spin' : ''}`} />
                        <span>{cloudSyncing ? 'Syncing…' : 'Sync Now'}</span>
                      </button>
                      {onUploadLocalLogsToCloud && (
                        <button
                          type="button"
                          disabled={cloudSyncing || uploadingLocalLogs}
                          onClick={async () => {
                            setUploadStatus(null);
                            const count = await onUploadLocalLogsToCloud();
                            setUploadStatus(
                              count > 0
                                ? `Uploaded ${count} local record(s) to private household cloud.`
                                : 'No unsynced local records to upload for your account.',
                            );
                          }}
                          className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-blue-200 bg-blue-50 px-3.5 text-xs font-semibold text-blue-700 hover:bg-blue-100 disabled:opacity-60 dark:border-blue-900/60 dark:bg-blue-950/40 dark:text-blue-300"
                        >
                          <CloudUpload className="h-4 w-4" />
                          <span>{uploadingLocalLogs ? 'Uploading…' : 'Upload Local Logs'}</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={onSignOutGoogle}
                        className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-slate-200 px-3.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                      >
                        <LogOut className="h-4 w-4" />
                        <span>Sign Out</span>
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      disabled={cloudSyncing}
                      onClick={onSignInGoogle}
                      className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-blue-600 px-4 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
                    >
                      <LogIn className="h-4 w-4" />
                      <span>{cloudSyncing ? 'Connecting…' : 'Sign In with Google'}</span>
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Evidence-Based Profile, Targets & Club Pass Settings */}
          <form onSubmit={handleSaveProfile} className="space-y-4 border-b border-slate-200 pb-5 dark:border-slate-800">
            <div className="flex items-center justify-between gap-2">
              <div>
                <p className="text-sm font-bold text-slate-900 dark:text-white">
                  Training Goal, Daily Targets & Club Pass ({activeProfile.name})
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Set real calorie/protein targets and your club barcode ID.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="prof-name" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Display Name
                </label>
                <input
                  id="prof-name"
                  type="text"
                  disabled={!canWriteProfile}
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  className="mt-1 w-full min-h-[44px] rounded-xl border border-slate-200 bg-slate-50 px-3 text-base sm:text-sm text-slate-900 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                />
              </div>
              <div>
                <label htmlFor="prof-goal" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Primary Training Goal
                </label>
                <input
                  id="prof-goal"
                  type="text"
                  disabled={!canWriteProfile}
                  value={editGoal}
                  onChange={(e) => setEditGoal(e.target.value)}
                  className="mt-1 w-full min-h-[44px] rounded-xl border border-slate-200 bg-slate-50 px-3 text-base sm:text-sm text-slate-900 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                />
              </div>
              <div>
                <label htmlFor="prof-kcal" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Daily Calorie Target (kcal)
                </label>
                <input
                  id="prof-kcal"
                  type="number"
                  min={1200}
                  max={6000}
                  inputMode="numeric"
                  disabled={!canWriteProfile}
                  value={editCalories}
                  onChange={(e) => setEditCalories(e.target.value)}
                  className="mt-1 w-full min-h-[44px] rounded-xl border border-slate-200 bg-slate-50 px-3 font-mono-num text-base sm:text-sm text-slate-900 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                />
              </div>
              <div>
                <label htmlFor="prof-protein" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Daily Protein Target (g)
                </label>
                <input
                  id="prof-protein"
                  type="number"
                  min={50}
                  max={350}
                  inputMode="numeric"
                  disabled={!canWriteProfile}
                  value={editProtein}
                  onChange={(e) => setEditProtein(e.target.value)}
                  className="mt-1 w-full min-h-[44px] rounded-xl border border-slate-200 bg-slate-50 px-3 font-mono-num text-base sm:text-sm text-slate-900 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                />
              </div>
              <div>
                <label htmlFor="prof-branch" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Home Club Branch
                </label>
                <input
                  id="prof-branch"
                  type="text"
                  disabled={!canWriteProfile}
                  value={editClubBranch}
                  onChange={(e) => setEditClubBranch(e.target.value)}
                  className="mt-1 w-full min-h-[44px] rounded-xl border border-slate-200 bg-slate-50 px-3 text-base sm:text-sm text-slate-900 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                />
              </div>
              <div>
                <label htmlFor="prof-member-id" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Club Member Number (optional)
                </label>
                <input
                  id="prof-member-id"
                  type="text"
                  disabled={!canWriteProfile}
                  value={editClubId}
                  onChange={(e) => setEditClubId(e.target.value)}
                  placeholder="Enter Virgin Active / Planet Fitness ID"
                  className="mt-1 w-full min-h-[44px] rounded-xl border border-slate-200 bg-slate-50 px-3 font-mono-num text-base sm:text-sm text-slate-900 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                />
              </div>
            </div>

            <div className="flex items-center gap-3">
              <button
                type="submit"
                disabled={!canWriteProfile}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-blue-600 px-4 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
              >
                <Check className="h-4 w-4" />
                <span>Save Profile Settings</span>
              </button>
              {profileSaved && (
                <span role="status" className="text-xs font-medium text-emerald-700 dark:text-emerald-400">
                  Saved
                </span>
              )}
            </div>
          </form>

          {/* Theme Switcher & Launch Screen Preview */}
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-5 dark:border-slate-800">
            <div>
              <p className="text-sm font-bold text-slate-900 dark:text-white">Appearance & Launch Screen</p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Switch between Light Studio and Midnight Obsidian dark mode, or replay the branded launch screen.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={onToggleTheme}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-4 text-xs font-semibold text-slate-800 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-slate-800"
              >
                {theme === 'dark' ? <Sun className="h-4 w-4 text-amber-400" /> : <Moon className="h-4 w-4 text-violet-700" />}
                <span>{theme === 'dark' ? 'Switch to Light Studio' : 'Switch to Midnight Obsidian'}</span>
              </button>
              <button
                type="button"
                onClick={onReplaySplash}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <Sparkles className="h-4 w-4 text-blue-600 dark:text-blue-400" />
                <span>Replay Launch Screen</span>
              </button>
            </div>
          </div>

          {/* Apple Health / Garmin CSV + Calendar .ics + PWA Install */}
          <div className="space-y-3">
            <p className="text-sm font-bold text-slate-900 dark:text-white">
              Watch CSV Import, Apple Calendar & iPhone Install
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Import real watch exports (CSV columns: Date, Activity, DurationMin, Calories, DistanceKm) or add a recurring reminder to Apple Calendar.
            </p>
            <div className="flex flex-wrap items-center gap-2.5">
              <label className={`inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 ${!canWriteProfile ? 'pointer-events-none opacity-50' : ''}`}>
                <Upload className="h-4 w-4 text-blue-600" />
                <span>Import Health/Garmin CSV</span>
                <input type="file" accept=".csv,text/csv" onChange={handleCsvUpload} className="sr-only" />
              </label>

              <button
                type="button"
                onClick={exportWeeklyReminderIcs}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-slate-200 px-3.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <CalendarPlus className="h-4 w-4 text-violet-600" />
                <span>Export .ics Reminder</span>
              </button>

              <PWAInstallButton compact />
            </div>

            {importStatus && (
              <p role="status" className="text-xs font-medium text-emerald-700 dark:text-emerald-400">
                {importStatus}
              </p>
            )}
          </div>
        </div>

        {/* Share Progress Poster + Recent Workout History */}
        <div className="space-y-6 md:col-span-5">
          <div className="rounded-3xl border border-slate-200 bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-[#111827]">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                Share Progress Poster
              </h3>
              <button
                type="button"
                onClick={generateSharePoster}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-violet-700 px-3.5 text-xs font-semibold text-white hover:bg-violet-800"
              >
                <Share2 className="h-3.5 w-3.5" />
                <span>Render Poster</span>
              </button>
            </div>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Generate a Royal Blue & Obsidian summary card from your real logged stats for WhatsApp or Stories.
            </p>
            <canvas ref={canvasRef} className="hidden" />
            {posterUrl && (
              <div className="mt-4 space-y-3">
                <img
                  src={posterUrl}
                  alt="Generated Gymie weekly progress poster"
                  className="w-full rounded-2xl border border-slate-200 dark:border-slate-800"
                />
                <a
                  href={posterUrl}
                  download={`gymie-${activeProfile.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-progress.png`}
                  className="inline-flex w-full min-h-[44px] items-center justify-center gap-2 rounded-xl bg-blue-600 text-xs font-semibold text-white hover:bg-blue-700"
                >
                  <Download className="h-4 w-4" />
                  <span>Download Poster PNG</span>
                </a>
              </div>
            )}
          </div>

          <div className="rounded-3xl border border-slate-200 bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-[#111827]">
            <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white">
              Recent Logged Workouts ({activeWorkouts.length})
            </h3>
            {activeWorkouts.length === 0 ? (
              <p className="mt-3 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                No workouts logged yet for {activeProfile.name}. Start today’s session from Home or Train to record your first summary.
              </p>
            ) : (
              <ul className="mt-3 divide-y divide-slate-100 dark:divide-slate-800">
                {activeWorkouts.slice(0, 6).map((w) => (
                  <li key={w.id} className="py-3">
                    <div className="flex items-center justify-between gap-2">
                      <p className="truncate text-sm font-semibold text-slate-900 dark:text-white">{w.title}</p>
                      <span className="font-mono-num shrink-0 text-xs font-semibold text-blue-600 dark:text-blue-400">
                        +{w.vitalityAwarded} pts
                      </span>
                    </div>
                    <p className="mt-0.5 font-mono-num text-xs text-slate-500 dark:text-slate-400">
                      {w.loggedAtIso ? formatShortTimestamp(w.loggedAtIso) : w.loggedDate} · {w.durationMin} min · {w.caloriesBurned} kcal
                      {w.totalVolumeKg > 0 ? ` · ${w.totalVolumeKg.toLocaleString()} kg` : ''}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </section>

      {/* Tenax Screen 3 & 8: Monthly Recap Editorial Story Modal */}
      {recapOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/80 p-0 backdrop-blur-sm sm:items-center sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="recap-story-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) setRecapOpen(false);
          }}
        >
          <div className="w-full max-w-md max-h-[92dvh] overflow-y-auto overscroll-contain rounded-t-3xl border border-slate-200 bg-white p-5 pb-[calc(1.5rem+env(safe-area-inset-bottom,0px))] shadow-2xl sm:rounded-3xl sm:p-6 dark:border-slate-800 dark:bg-[#111827]">
            <div className="flex items-center justify-between gap-2">
              <h2
                id="recap-story-title"
                className="font-display text-lg font-bold text-slate-900 dark:text-white"
              >
                {activeProfile.name}’s Recap Story
              </h2>
              <button
                type="button"
                onClick={() => setRecapOpen(false)}
                aria-label="Close recap story"
                className="flex h-11 w-11 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div
              className={`relative mt-3 overflow-hidden rounded-3xl border p-6 transition-colors ${
                recapThemeIdx === 0
                  ? 'border-slate-800 bg-gradient-to-br from-[#090D16] via-[#121D38] to-[#23134E] text-white'
                  : recapThemeIdx === 1
                    ? 'border-slate-200 bg-slate-50 text-slate-900'
                    : 'border-indigo-500/40 bg-gradient-to-br from-blue-600 via-indigo-600 to-violet-700 text-white'
              }`}
            >
              {recapThemeIdx === 0 && (
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute left-1/2 top-1/2 h-56 w-56 -translate-x-1/2 -translate-y-1/2 rounded-full border border-blue-400/20 shadow-[0_0_0_28px_rgba(96,165,250,0.06),0_0_0_60px_rgba(139,92,246,0.05)]"
                />
              )}

              <div className="relative z-10 text-center">
                <p
                  className={`text-[11px] font-bold tracking-widest uppercase ${
                    recapThemeIdx === 1 ? 'text-blue-600' : 'text-blue-200'
                  }`}
                >
                  Gymie ·{' '}
                  {analyticsRange === '30d'
                    ? 'Last 30 Days'
                    : analyticsRange === '90d'
                      ? 'Last 3 Months'
                      : 'All Time'}
                </p>
                <p className="mt-4 font-mono-num text-6xl font-bold leading-none">
                  {rangeSummary.workoutsCount}
                </p>
                <p
                  className={`mt-2 text-xs font-semibold uppercase tracking-wider ${
                    recapThemeIdx === 1 ? 'text-slate-600' : 'text-slate-200'
                  }`}
                >
                  {rangeSummary.workoutsCount === 1 ? 'Session Completed' : 'Sessions Completed'}
                </p>

                <div className="mt-6 grid grid-cols-2 gap-2.5 text-left">
                  {[
                    { label: 'Training Time', value: `${rangeSummary.totalMinutes} min` },
                    { label: 'Volume Lifted', value: `${rangeSummary.totalVolumeKg.toLocaleString()} kg` },
                    { label: 'Sets Logged', value: `${rangeSummary.totalSets}` },
                    { label: 'Active Streak', value: `${activeProfile.streakDays}d` },
                  ].map((item) => (
                    <div
                      key={item.label}
                      className={`rounded-2xl p-3 ${
                        recapThemeIdx === 1
                          ? 'border border-slate-200 bg-white'
                          : 'border border-white/12 bg-white/10 backdrop-blur-sm'
                      }`}
                    >
                      <p
                        className={`text-[10px] font-semibold uppercase tracking-wide ${
                          recapThemeIdx === 1 ? 'text-slate-500' : 'text-slate-200/80'
                        }`}
                      >
                        {item.label}
                      </p>
                      <p className="mt-0.5 font-mono-num text-lg font-bold">{item.value}</p>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            <canvas ref={recapCanvasRef} className="hidden" />

            <div className="mt-4 flex items-center gap-2">
              <button
                type="button"
                onClick={() => setRecapThemeIdx((i) => (i + 1) % 3)}
                className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:border-blue-400 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
              >
                <Shuffle className="h-3.5 w-3.5 text-violet-600 dark:text-violet-400" />
                <span>Shuffle Style</span>
              </button>
              <button
                type="button"
                onClick={() => downloadRecapStoryPng(recapThemeIdx)}
                className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-blue-600 px-3 text-xs font-semibold text-white hover:bg-blue-700"
              >
                <Download className="h-3.5 w-3.5" />
                <span>Save PNG</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
