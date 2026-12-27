import { HouseholdFeed } from './HouseholdFeed';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'motion/react';
import {
  Activity,
  Award,
  CalendarPlus,
  Check,
  ChevronRight,
  Cloud,
  CloudUpload,
  Compass,
  Copy,
  Download,
  ExternalLink,
  Flame,
  Heart,
  ImagePlus,
  LogIn,
  LogOut,
  Moon,
  Plus,
  RefreshCw,
  Scale,
  Share2,
  ShieldCheck,
  Shuffle,
  SlidersHorizontal,
  Sparkles,
  Sun,
  Trash2,
  TrendingUp,
  Trophy,
  Upload,
  Users,
  X,
} from 'lucide-react';
import { BRAND_ASSETS, EXERCISES_CATALOG } from '../data/gymieData';
import type {
  BodyMetricEntry,
  ChallengeItem,
  CommunityPhoto,
  DailyStepEntry,
  EquipmentSetup,
  ExerciseItem,
  ExperienceLevel,
  GoalPresetId,
  HouseholdProfile,
  HydrationLogEntry,
  LoggedMeal,
  LoggedWorkout,
  PersonalGoalItem,
  ProfileKey,
  RecoveryLogEntry,
  TabId,
  ThemeMode,
} from '../types/gymie';
import type { TrailActivityRecord } from '../types/trails';
import {
  buildIcsReminder,
  getDuoLeaderboardScore,
  parseHealthCsv,
} from '../utils/fitnessMath';
import {
  buildChatGptPrompt,
  EQUIPMENT_OPTIONS,
  EXPERIENCE_OPTIONS,
  GOAL_PRESETS,
  MAX_GROUP_MEMBERS,
  RECOMMENDED_APP_SYNCS,
} from '../utils/groupOnboarding';
import { CARD_BOUNDS_SPRING, TACTILE_SPRING } from '../utils/screenTransitions';
import { AnimatedNumber } from './MotionPrimitives';
import {
  computeMuscleGroupSplit,
  extractTrackedStrengthExercises,
  filterWorkoutsByRange,
  type AnalyticsRange,
} from '../utils/tenaxAnalytics';
import { formatShortTimestamp, getLocalIsoDate, type ExercisePerformanceRecord } from '../utils/workoutSession';
import type { CoachingMemoryItem } from '../utils/coachingTeam';
import { GoalsAndChallengesPanel } from './GoalsAndChallengesPanel';
import { PWAInstallButton } from './PWAInstallButton';
import { ReportSection, UnifiedHealthReportPanel } from './UnifiedHealthReportPanel';

interface ProgressViewProps {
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
        | 'clubBranch'
        | 'experienceLevel'
        | 'equipment'
        | 'weeklyDaysTarget'
        | 'bodyWeightKg'
        | 'sexOption'
      >
    >,
  ) => void;
  onRebuildTailoredPlan: (key: ProfileKey, goalId: GoalPresetId, experience: ExperienceLevel, equipment: EquipmentSetup) => void;
  onOpenFirstRunSetup: () => void;
  bodyMetrics: BodyMetricEntry[];
  onLogBodyMetric: (entry: Omit<BodyMetricEntry, 'id'>) => void;
  onDeleteBodyMetric: (id: string) => void;
  communityPhotos: CommunityPhoto[];
  onAddPhoto: (photo: Omit<CommunityPhoto, 'id' | 'likes' | 'createdAt'>) => void;
  onLikePhoto: (photoId: string) => void;
  workouts: LoggedWorkout[];
  exercises?: ExerciseItem[];
  exerciseHistory?: Record<string, ExercisePerformanceRecord>;
  memories?: CoachingMemoryItem[];
  todayCalories?: number;
  todayProtein?: number;
  regionHint?: string;
  onImportWorkouts: (rows: Omit<LoggedWorkout, 'id'>[]) => void;
  theme: ThemeMode;
  onToggleTheme: () => void;
  cloudUser: { email: string; displayName: string } | null;
  householdAccess: {
    mode: 'shared_household' | 'partner_account' | 'local_only';
    allowedProfileKeys: ProfileKey[];
  };
  onReplaySplash: () => void;
  onOpenPartnerNudge?: () => void;
  canWriteProfile: boolean;
  meals?: LoggedMeal[];
  trailActivities?: TrailActivityRecord[];
  hydrationLogs?: HydrationLogEntry[];
  recoveryLogs?: RecoveryLogEntry[];
  dailySteps?: DailyStepEntry[];
  personalGoals?: PersonalGoalItem[];
  challenges?: ChallengeItem[];
  onLogRecovery?: (entry: Omit<RecoveryLogEntry, 'id'>) => void;
  onAddGoal?: (goal: Omit<PersonalGoalItem, 'id' | 'createdAtIso'>) => void;
  onDeleteGoal?: (goalId: string) => void;
  onCreateChallenge?: (challenge: Omit<ChallengeItem, 'id'>) => void;
  onToggleJoinChallenge?: (challengeId: string, profileKey: ProfileKey) => void;
  onToggleChallengeSharing?: (challengeId: string) => void;
  onNavigateTab?: (tab: TabId, recordId?:string) => void;
  onApplyRecommendation?: (exerciseId: string, suggestedWeightKg: number) => void;
}

export const ProgressView: React.FC<ProgressViewProps> = ({
  profiles,
  memberKeys,
  activeProfileKey,
  onSelectProfile,
  onAddMember,
  onRemoveMember,
  onUpdateProfile,
  onRebuildTailoredPlan,
  onOpenFirstRunSetup,
  bodyMetrics,
  onLogBodyMetric,
  onDeleteBodyMetric,
  communityPhotos,
  onAddPhoto,
  onLikePhoto,
  workouts,
  exercises = EXERCISES_CATALOG,
  exerciseHistory = {},
  memories = [],
  todayCalories = 0,
  todayProtein = 0,
  regionHint,
  onImportWorkouts,
  theme,
  onToggleTheme,
  cloudUser,
  householdAccess,
  onReplaySplash,
  onOpenPartnerNudge,
  canWriteProfile,
  meals = [],
  trailActivities = [],
  hydrationLogs = [],
  recoveryLogs = [],
  dailySteps = [],
  personalGoals = [],
  challenges = [],
  onLogRecovery,
  onAddGoal,
  onDeleteGoal,
  onCreateChallenge,
  onToggleJoinChallenge,
  onToggleChallengeSharing,
  onNavigateTab,
  onApplyRecommendation,
}) => {
  const [analyticsRange, setAnalyticsRange] = useState<AnalyticsRange>('30d');
  const [selectedLiftId, setSelectedLiftId] = useState<string | null>(null);
  const [recapOpen, setRecapOpen] = useState(false);
  const [recapThemeIdx, setRecapThemeIdx] = useState(0);
  const [nudgeSentNotice, setNudgeSentNotice] = useState<string | null>(null);
  const recapCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const [wallFilter, setWallFilter] = useState<'all' | ProfileKey>('all');
  const [caption, setCaption] = useState('');
  const [photoTag, setPhotoTag] = useState('Strength');
  const [photoDataUrl, setPhotoDataUrl] = useState<string>(BRAND_ASSETS.communityWall);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [importStatus, setImportStatus] = useState<string | null>(null);
  const [uploadStatus, setUploadStatus] = useState<string | null>(null);
  const [chatGptCopied, setChatGptCopied] = useState(false);
  const [posterUrl, setPosterUrl] = useState<string | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const activeProfile = profiles[activeProfileKey] ?? profiles[memberKeys[0]];
  const otherMemberKeys = useMemo(
    () => memberKeys.filter((k) => k !== activeProfileKey),
    [memberKeys, activeProfileKey],
  );
  const [nudgeTargetKey, setNudgeTargetKey] = useState<ProfileKey | null>(
    otherMemberKeys[0] ?? null,
  );
  useEffect(() => {
    if (!nudgeTargetKey || !otherMemberKeys.includes(nudgeTargetKey)) {
      setNudgeTargetKey(otherMemberKeys[0] ?? null);
    }
  }, [otherMemberKeys, nudgeTargetKey]);
  const nudgeTargetProfile = nudgeTargetKey ? profiles[nudgeTargetKey] : null;

  // Group member addition
  const [newMemberName, setNewMemberName] = useState('');
  const [groupNotice, setGroupNotice] = useState<string | null>(null);

  // Body weight / metrics tracker state
  const [metricWeight, setMetricWeight] = useState(
    activeProfile?.bodyWeightKg ? String(activeProfile.bodyWeightKg) : '',
  );
  const [metricBodyFat, setMetricBodyFat] = useState('');
  const [metricNote, setMetricNote] = useState('');
  const [metricSaved, setMetricSaved] = useState(false);

  // Profile & target editor state (no Club Member Number)
  const [editName, setEditName] = useState(activeProfile.name);
  const [editGoal, setEditGoal] = useState(activeProfile.goal);
  const [editExperience, setEditExperience] = useState<ExperienceLevel>(
    activeProfile.experienceLevel ?? 'intermediate',
  );
  const [editEquipment, setEditEquipment] = useState<EquipmentSetup>(
    activeProfile.equipment ?? 'full_gym',
  );
  const [editCalories, setEditCalories] = useState(String(activeProfile.targetCalories));
  const [editProtein, setEditProtein] = useState(String(activeProfile.targetProtein));
  const [editLocation, setEditLocation] = useState(activeProfile.clubBranch);
  const [profileSaved, setProfileSaved] = useState(false);

  useEffect(() => {
    setEditName(activeProfile.name);
    setEditGoal(activeProfile.goal);
    setEditExperience(activeProfile.experienceLevel ?? 'intermediate');
    setEditEquipment(activeProfile.equipment ?? 'full_gym');
    setEditCalories(String(activeProfile.targetCalories));
    setEditProtein(String(activeProfile.targetProtein));
    setEditLocation(activeProfile.clubBranch);
    setMetricWeight(activeProfile.bodyWeightKg ? String(activeProfile.bodyWeightKg) : '');
    setProfileSaved(false);
  }, [
    activeProfileKey,
    activeProfile.name,
    activeProfile.goal,
    activeProfile.experienceLevel,
    activeProfile.equipment,
    activeProfile.targetCalories,
    activeProfile.targetProtein,
    activeProfile.clubBranch,
    activeProfile.bodyWeightKg,
  ]);

  const rankedMembers = useMemo(() => {
    const entries = memberKeys
      .map((key) => {
        const data = profiles[key];
        if (!data) return null;
        return { key, data, score: getDuoLeaderboardScore({ ...data, profileKey: key }) };
      })
      .filter((x): x is { key: ProfileKey; data: HouseholdProfile; score: number } => Boolean(x));
    return entries.sort((a, b) => b.score - a.score);
  }, [memberKeys, profiles]);

  const hasAnyScore = rankedMembers.some((m) => m.score > 0);
  const leaderKey: ProfileKey | null =
    hasAnyScore &&
    rankedMembers.length >= 2 &&
    rankedMembers[0].score > rankedMembers[1].score
      ? rankedMembers[0].key
      : hasAnyScore && rankedMembers.length === 1
        ? rankedMembers[0].key
        : null;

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

  const profileBodyMetrics = useMemo(
    () =>
      bodyMetrics
        .filter((m) => m.profileKey === activeProfileKey)
        .sort((a, b) => a.loggedDate.localeCompare(b.loggedDate)),
    [bodyMetrics, activeProfileKey],
  );

  useEffect(() => {
    if (!recapOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setRecapOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [recapOpen]);

  const sendMemberNudge = (kind: 'highfive' | 'pr' | 'gym' | 'trail') => {
    if (!canWriteProfile || !nudgeTargetProfile) return;
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(kind === 'pr' ? [35, 45, 60] : 35);
    }
    const presets: Record<
      typeof kind,
      { caption: string; tag: string; image: string; confirm: string }
    > = {
      highfive: {
        caption: `High five to ${nudgeTargetProfile.name} — great consistency this week!`,
        tag: 'Group Milestone',
        image: BRAND_ASSETS.communityWall,
        confirm: `Sent a High Five to ${nudgeTargetProfile.name} on the Group Wall.`,
      },
      pr: {
        caption: `New personal best logged by ${activeProfile.name} — your turn ${nudgeTargetProfile.name}!`,
        tag: 'Strength',
        image: BRAND_ASSETS.virtualStudio,
        confirm: `Shared a New PR cheer with ${nudgeTargetProfile.name}.`,
      },
      gym: {
        caption: `Nudge for ${nudgeTargetProfile.name}: bags packed for today’s session?`,
        tag: 'Group Milestone',
        image: BRAND_ASSETS.virtualStudio,
        confirm: `Posted a Gym Time nudge for ${nudgeTargetProfile.name}.`,
      },
      trail: {
        caption: `Outdoor check-in for ${nudgeTargetProfile.name} — walk or run this week?`,
        tag: 'Outdoor',
        image: BRAND_ASSETS.jhbTrails,
        confirm: `Posted an Outdoor Check-In for ${nudgeTargetProfile.name}.`,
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
    setNudgeSentNotice(chosen.confirm);
    window.setTimeout(() => setNudgeSentNotice(null), 3200);
  };

  const handleLogBodyMetricSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canWriteProfile) return;
    const w = Number(metricWeight);
    if (!Number.isFinite(w) || w < 30 || w > 250) return;
    const bf = metricBodyFat.trim() ? Number(metricBodyFat) : undefined;
    onLogBodyMetric({
      profileKey: activeProfileKey,
      weightKg: Number(w.toFixed(1)),
      bodyFatPct: bf && Number.isFinite(bf) && bf >= 4 && bf <= 60 ? Number(bf.toFixed(1)) : undefined,
      loggedDate: getLocalIsoDate(),
      note: metricNote.trim().slice(0, 80) || undefined,
    });
    onUpdateProfile(activeProfileKey, { bodyWeightKg: Number(w.toFixed(1)) });
    setMetricNote('');
    setMetricBodyFat('');
    setMetricSaved(true);
    window.setTimeout(() => setMetricSaved(false), 2400);
  };

  const handleAddGroupMember = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = newMemberName.trim();
    if (!clean) return;
    const createdKey = onAddMember(clean);
    if (!createdKey) {
      setGroupNotice(`Group is full (maximum ${MAX_GROUP_MEMBERS} people).`);
      return;
    }
    setNewMemberName('');
    setGroupNotice(`Added ${clean} to your training group.`);
    onSelectProfile(createdKey);
    window.setTimeout(() => setGroupNotice(null), 3000);
  };

  const handleCopyForChatGpt = async () => {
    const prompt = buildChatGptPrompt({
      profile: activeProfile,
      workouts,
      exerciseHistory,
      memories,
      todayCalories,
      todayProtein,
      regionHint,
    });
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(prompt);
      } else {
        const ta = document.createElement('textarea');
        ta.value = prompt;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
      }
      setChatGptCopied(true);
      window.setTimeout(() => setChatGptCopied(false), 4500);
    } catch {
      // ignore clipboard errors
    }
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
    ctx.fillText('Gymie · Private Training Group', 52, 912);

    const a = document.createElement('a');
    a.href = canvas.toDataURL('image/png');
    a.download = `gymie-recap-${activeProfile.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${analyticsRange}.png`;
    a.click();
  };

  const handlePhotoFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/') || file.type === 'image/svg+xml') {
      setPhotoError('Please choose a standard JPEG, PNG, or WebP photo.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setPhotoDataUrl(reader.result);
        setPhotoError(null);
      }
    };
    reader.readAsDataURL(file);
  };

  const handlePublishPhoto = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canWriteProfile) return;
    if (!caption.trim()) {
      setPhotoError('Add a short caption before posting to the Group Wall.');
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
      experienceLevel: editExperience,
      equipment: editEquipment,
      targetCalories: Math.max(1200, Math.min(6000, Math.round(Number(editCalories) || activeProfile.targetCalories))),
      targetProtein: Math.max(50, Math.min(350, Math.round(Number(editProtein) || activeProfile.targetProtein))),
      clubBranch: editLocation.trim() || activeProfile.clubBranch,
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
          category: 'Apple Health / Watch CSV',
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
      title: `Gymie Workout — ${activeProfile.name}`,
      location: activeProfile.clubBranch || 'My Gym',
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
    grad.addColorStop(0, '#1D4ED8');
    grad.addColorStop(0.55, '#2563EB');
    grad.addColorStop(1, '#1E3A8A');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 720, 900);

    // Subtle concentric rings matching Monthly Wrapped card
    ctx.strokeStyle = 'rgba(255,255,255,0.12)';
    ctx.lineWidth = 2;
    [140, 240, 340, 440].forEach((r) => {
      ctx.beginPath();
      ctx.arc(620, 140, r, 0, Math.PI * 2);
      ctx.stroke();
    });

    ctx.fillStyle = '#DBEAFE';
    ctx.font = '700 22px "Plus Jakarta Sans", sans-serif';
    ctx.fillText('GYMIE · WEEKLY TRAINING SUMMARY', 54, 88);

    ctx.fillStyle = '#FFFFFF';
    ctx.font = '800 54px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(`${activeProfile.name}’s Week`, 54, 168);

    ctx.fillStyle = '#EFF6FF';
    ctx.font = '500 24px "DM Sans", sans-serif';
    ctx.fillText(`${activeProfile.goal} · ${activeProfile.clubBranch}`, 54, 212);

    const cards = [
      { label: 'Weekly Momentum', value: `${activeProfile.vitalityPoints} / ${activeProfile.vitalityGoal}` },
      { label: 'Weekly Workouts', value: `${activeProfile.weeklyWorkouts} sessions` },
      { label: 'Outdoor Distance', value: `${activeProfile.weeklyKm.toFixed(1)} km` },
      { label: 'Active Streak', value: `${activeProfile.streakDays} days` },
    ];

    cards.forEach((c, idx) => {
      const col = idx % 2;
      const row = Math.floor(idx / 2);
      const x = 54 + col * 316;
      const y = 285 + row * 195;

      ctx.fillStyle = 'rgba(255,255,255,0.14)';
      ctx.fillRect(x, y, 294, 168);
      ctx.strokeStyle = 'rgba(255,255,255,0.28)';
      ctx.lineWidth = 2;
      ctx.strokeRect(x, y, 294, 168);

      ctx.fillStyle = '#DBEAFE';
      ctx.font = '600 20px "DM Sans", sans-serif';
      ctx.fillText(c.label, x + 24, y + 52);

      ctx.fillStyle = '#FFFFFF';
      ctx.font = '800 38px "JetBrains Mono", monospace';
      ctx.fillText(c.value, x + 24, y + 118);
    });

    const groupSummary = rankedMembers
      .slice(0, 3)
      .map((m) => `${m.data.name} ${m.score}`)
      .join(' · ');

    ctx.fillStyle = '#FFFFFF';
    ctx.font = '700 22px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(`Training Group — ${groupSummary}`, 54, 770);

    ctx.fillStyle = '#DBEAFE';
    ctx.font = '500 18px "DM Sans", sans-serif';
    ctx.fillText('Gymie · Private Training & Food Tracker', 54, 830);

    setPosterUrl(canvas.toDataURL('image/png'));
  };

  return (
    <div className="space-y-4">
      <section
        aria-label="Reports and community overview"
        className="relative isolate overflow-hidden rounded-3xl bg-slate-950 text-white shadow-sm"
      >
        <img
          src={BRAND_ASSETS.communityWall}
          alt="Training group progress and workout highlights"
          className="absolute inset-0 -z-20 h-full w-full object-cover object-center"
        />
        <div
          aria-hidden="true"
          className="absolute inset-0 -z-10 bg-gradient-to-r from-slate-950/90 via-slate-950/65 to-slate-950/35"
        />
        <div className="flex flex-wrap items-center justify-between gap-3 p-5 sm:p-6">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-blue-200">
              Progress &amp; Insights
            </p>
            <h1 className="mt-0.5 font-display text-2xl font-extrabold tracking-tight text-white sm:text-3xl">
              {activeProfile.name}’s Reports
            </h1>
            <p className="mt-0.5 text-xs text-slate-200 sm:text-sm">
              {activeProfile.goal} · {activeProfile.weeklyWorkouts} sessions this week · {activeProfile.streakDays}-day streak
            </p>
          </div>
          <button
            type="button"
            onClick={() => setRecapOpen(true)}
            className="inline-flex min-h-11 items-center gap-2 rounded-full bg-white px-4 text-xs font-extrabold text-blue-700 shadow-sm hover:bg-blue-50"
          >
            <Share2 className="size-3.5" />
            <span>Share Wrapped</span>
          </button>
        </div>
      </section>

      <HouseholdFeed/>

      {/* UNIFIED HEALTH, FITNESS & NUTRITION REPORT (§06, §08, §31, §40) */}
      <UnifiedHealthReportPanel
        profile={activeProfile}
        workouts={workouts}
        meals={meals}
        trailActivities={trailActivities}
        hydrationLogs={hydrationLogs}
        recoveryLogs={recoveryLogs}
        bodyMetrics={bodyMetrics}
        dailySteps={dailySteps}
        exerciseHistory={exerciseHistory}
        onNavigateTab={onNavigateTab}
        onApplyRecommendation={onApplyRecommendation}
      />

      <div className="divide-y divide-slate-100 rounded-3xl bg-white shadow-sm dark:divide-slate-800 dark:bg-[#111827]">
        <ReportSection icon={TrendingUp} title="Strength, consistency & Wrapped">
      {/* ANALYTICS OVERVIEW (Timeframe + Muscle Split + Strength Curve) */}
      <section className="px-4 pb-2 sm:px-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
            {activeProfile.name}’s training
          </h2>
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
            ).map(([val, label]) => {
              const isActive = analyticsRange === val;
              return (
                <button
                  key={val}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  onClick={() => setAnalyticsRange(val)}
                  className={`relative min-h-11 rounded-xl px-3 text-xs font-bold transition-colors whitespace-nowrap ${
                    isActive
                      ? 'text-white'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                  }`}
                >
                  {isActive && (
                    <motion.span
                      layoutId="progress-range-pill"
                      transition={CARD_BOUNDS_SPRING}
                      aria-hidden="true"
                      className="absolute inset-0 rounded-xl bg-blue-600 shadow-sm"
                    />
                  )}
                  <span className="relative z-10">{label}</span>
                </button>
              );
            })}
          </div>
        </div>

      {/* MONTHLY WRAPPED STORY CARD (Gymie Royal Blue + Concentric Rings + Partner Nudge) */}
      <section className="tenax-rings-bg relative overflow-hidden mt-4 rounded-2xl bg-gradient-to-br from-[#1D4ED8] via-[#2563EB] to-[#1E3A8A] p-4 text-white sm:p-5">
        <div className="relative z-10 flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <p className="font-mono-num text-[11px] font-extrabold tracking-[0.2em] text-blue-100 uppercase">
              {analyticsRange === '30d' ? 'Last 30 days' : analyticsRange === '90d' ? 'Last 90 days' : 'All time'} · Wrapped
            </p>
            <div className="mt-2 flex items-baseline gap-3">
              <span className="font-display text-4xl font-black leading-none tracking-tighter text-white sm:text-5xl">
                <AnimatedNumber value={rangeSummary.workoutsCount} />
              </span>
              <span className="font-display text-lg font-bold text-blue-100">
                {rangeSummary.workoutsCount === 1 ? 'workout' : 'workouts'}
              </span>
            </div>
            <p className="mt-2 text-xs text-blue-100/90">
              {activeProfile.name} ·{' '}
              <span className="font-mono-num font-bold text-white">
                <AnimatedNumber value={rangeSummary.totalMinutes / 60} decimals={1} suffix=" hrs" />
              </span>{' '}
              ({rangeSummary.totalMinutes} min) ·{' '}
              <span className="font-mono-num font-bold text-white">
                <AnimatedNumber value={rangeSummary.totalVolumeKg} formatLocale suffix=" kg" />
              </span>{' '}
              lifted · Streak{' '}
              <span className="font-mono-num font-bold text-sky-200">
                <AnimatedNumber value={activeProfile.streakDays} suffix="d" />
              </span>
            </p>
          </div>

          <div className="flex flex-wrap gap-2.5">
            <motion.button
              type="button"
              whileHover={{ y: -2 }}
              whileTap={{ scale: 0.96 }}
              transition={TACTILE_SPRING}
              onClick={() => setRecapOpen(true)}
              className="inline-flex min-h-[46px] items-center gap-2 rounded-full bg-white px-5 text-xs font-black text-blue-700 shadow-sm hover:bg-blue-50"
            >
              <Share2 className="h-4 w-4" />
              <span>Share Wrapped Card</span>
            </motion.button>
            {onOpenPartnerNudge && (
              <motion.button
                type="button"
                whileHover={{ y: -2 }}
                whileTap={{ scale: 0.96 }}
                transition={TACTILE_SPRING}
                onClick={onOpenPartnerNudge}
                className="inline-flex min-h-[46px] items-center gap-2 rounded-full border border-white/25 bg-white/12 px-4 text-xs font-extrabold text-white hover:bg-white/20"
              >
                <Sparkles className="h-4 w-4 text-sky-200" />
                <span>Send Partner Nudge</span>
              </motion.button>
            )}
          </div>
        </div>
      </section>

        {/* Muscle Group Split Donut + Strength Curve */}
        <div className="mt-5 grid grid-cols-1 gap-4 lg:grid-cols-12">
          <div className="rounded-2xl border border-slate-200 bg-slate-50/50 p-4 sm:p-5 dark:border-slate-800 dark:bg-slate-900/40 lg:col-span-5">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-bold tracking-wider uppercase text-slate-500 dark:text-slate-400">
                Muscle Group Split
              </p>
              <span className="font-mono-num text-xs text-slate-500 dark:text-slate-400">
                {muscleSplit.totalUnits} sets
              </span>
            </div>

            {muscleSplit.slices.length === 0 ? (
              <div className="mt-4 flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-200 bg-white/70 px-4 py-8 text-center dark:border-slate-800 dark:bg-slate-950/40">
                <Activity className="h-6 w-6 text-slate-400" />
                <p className="mt-2 text-xs font-semibold text-slate-700 dark:text-slate-200">
                  No muscle volume recorded yet
                </p>
                <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                  Finish a workout in Train to see your real muscle group breakdown.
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

          <div className="rounded-2xl border border-slate-200 bg-slate-50/50 p-4 sm:p-5 dark:border-slate-800 dark:bg-slate-900/40 lg:col-span-7">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <TrendingUp className="h-4 w-4 text-blue-600 dark:text-blue-400" />
                <p className="text-xs font-bold tracking-wider uppercase text-slate-500 dark:text-slate-400">
                  Strength Trend · Est. 1RM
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
                  Log weighted sets (kg × reps) to chart your estimated max strength over time.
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
                        aria-label={`Strength progression for ${activeStrengthSeries.exerciseName}`}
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
                          <circle
                            key={`${c.isoDate}-${i}`}
                            cx={c.x}
                            cy={c.y}
                            r="5"
                            fill="#6D28D9"
                            stroke="#FFFFFF"
                            strokeWidth="2"
                          />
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
        </ReportSection>
        <ReportSection icon={Scale} title="Weight log & trends">
      {/* BODY METRICS & WEIGHT TRACKER */}
      <section className="px-4 pb-2 sm:px-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-xs font-medium text-blue-600 dark:text-blue-400">
              Body Metrics · {activeProfile.name}
            </p>
            <h2 className="mt-1 font-display text-xl font-bold text-slate-900 sm:text-2xl dark:text-white">
              Body Weight &amp; Trend
            </h2>
          </div>
          {profileBodyMetrics.length > 0 && (
            <div className="text-right">
              <p className="font-mono-num text-2xl font-bold text-slate-900 dark:text-white">
                {profileBodyMetrics[profileBodyMetrics.length - 1].weightKg.toFixed(1)}{' '}
                <span className="text-sm font-normal text-slate-500">kg</span>
              </p>
              {profileBodyMetrics.length >= 2 && (() => {
                const delta =
                  profileBodyMetrics[profileBodyMetrics.length - 1].weightKg -
                  profileBodyMetrics[0].weightKg;
                return (
                  <p className="font-mono-num text-xs text-slate-500 dark:text-slate-400">
                    {delta >= 0 ? '+' : ''}
                    {delta.toFixed(1)} kg since {profileBodyMetrics[0].loggedDate}
                  </p>
                );
              })()}
            </div>
          )}
        </div>

        <div className="mt-5 grid grid-cols-1 gap-5 lg:grid-cols-12">
          <form
            onSubmit={handleLogBodyMetricSubmit}
            className="space-y-3 rounded-2xl border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-900/50 lg:col-span-5"
          >
            <div className="flex items-center gap-2">
              <Scale className="h-4 w-4 text-blue-600 dark:text-blue-400" />
              <p className="text-xs font-bold text-slate-900 dark:text-white">Log a Weigh-In</p>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label htmlFor="metric-weight" className="block text-[11px] font-medium text-slate-600 dark:text-slate-400">
                  Weight (kg)
                </label>
                <input
                  id="metric-weight"
                  type="number"
                  step="0.1"
                  min={30}
                  max={250}
                  required
                  inputMode="decimal"
                  disabled={!canWriteProfile}
                  value={metricWeight}
                  onChange={(e) => setMetricWeight(e.target.value)}
                  placeholder="74.5"
                  className="mt-1 w-full min-h-[44px] rounded-xl border border-slate-200 bg-white px-3 font-mono-num text-base sm:text-sm text-slate-900 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                />
              </div>
              <div>
                <label htmlFor="metric-bf" className="block text-[11px] font-medium text-slate-600 dark:text-slate-400">
                  Body fat % (optional)
                </label>
                <input
                  id="metric-bf"
                  type="number"
                  step="0.1"
                  min={4}
                  max={60}
                  inputMode="decimal"
                  disabled={!canWriteProfile}
                  value={metricBodyFat}
                  onChange={(e) => setMetricBodyFat(e.target.value)}
                  placeholder="18.0"
                  className="mt-1 w-full min-h-[44px] rounded-xl border border-slate-200 bg-white px-3 font-mono-num text-base sm:text-sm text-slate-900 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                />
              </div>
            </div>
            <div>
              <label htmlFor="metric-note" className="block text-[11px] font-medium text-slate-600 dark:text-slate-400">
                Note (optional)
              </label>
              <input
                id="metric-note"
                type="text"
                disabled={!canWriteProfile}
                value={metricNote}
                onChange={(e) => setMetricNote(e.target.value)}
                placeholder="e.g. Morning weigh-in"
                className="mt-1 w-full min-h-[44px] rounded-xl border border-slate-200 bg-white px-3 text-base sm:text-sm text-slate-900 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
              />
            </div>
            <div className="flex items-center gap-3">
              <button
                type="submit"
                disabled={!canWriteProfile}
                className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-blue-600 px-4 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
              >
                <Plus className="h-4 w-4" />
                <span>Save Weigh-In</span>
              </button>
              {metricSaved && (
                <span role="status" className="text-xs font-medium text-emerald-700 dark:text-emerald-400">
                  Saved
                </span>
              )}
            </div>
          </form>

          <div className="rounded-2xl border border-slate-200 bg-slate-50/50 p-4 dark:border-slate-800 dark:bg-slate-900/40 lg:col-span-7">
            {profileBodyMetrics.length === 0 ? (
              <div className="flex h-full min-h-[150px] flex-col items-center justify-center rounded-xl border border-dashed border-slate-200 bg-white/70 px-4 py-6 text-center dark:border-slate-800 dark:bg-slate-950/40">
                <Scale className="h-6 w-6 text-slate-400" />
                <p className="mt-2 text-xs font-semibold text-slate-700 dark:text-slate-200">
                  No weigh-ins logged yet
                </p>
                <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                  Weekly weigh-ins help you adjust calories accurately without overreacting to one day’s scale reading.
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {(() => {
                  const pts = profileBodyMetrics.slice(-12);
                  const W = 420;
                  const H = 110;
                  const padX = 20;
                  const padY = 16;
                  const vals = pts.map((p) => p.weightKg);
                  const minV = Math.min(...vals);
                  const maxV = Math.max(...vals);
                  const span = Math.max(2, maxV - minV);
                  const coords = pts.map((p, i) => ({
                    x: pts.length === 1 ? W / 2 : padX + (i / (pts.length - 1)) * (W - padX * 2),
                    y: H - padY - ((p.weightKg - minV) / span) * (H - padY * 2),
                    ...p,
                  }));
                  const line = coords
                    .map((c, i) => `${i === 0 ? 'M' : 'L'} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`)
                    .join(' ');
                  return (
                    <div className="rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-950/60">
                      <svg
                        viewBox={`0 0 ${W} ${H}`}
                        className="h-28 w-full overflow-visible"
                        role="img"
                        aria-label={`Body weight trend for ${activeProfile.name}`}
                      >
                        {coords.length > 1 && (
                          <path
                            d={line}
                            fill="none"
                            stroke="#0EA5E9"
                            strokeWidth="3"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                          />
                        )}
                        {coords.map((c) => (
                          <circle
                            key={c.id}
                            cx={c.x}
                            cy={c.y}
                            r="4.5"
                            fill="#2563EB"
                            stroke="#FFFFFF"
                            strokeWidth="2"
                          />
                        ))}
                      </svg>
                    </div>
                  );
                })()}

                <ul className="divide-y divide-slate-200/70 dark:divide-slate-800">
                  {[...profileBodyMetrics].reverse().slice(0, 4).map((entry) => (
                    <li key={entry.id} className="flex items-center justify-between gap-2 py-2 text-xs">
                      <div className="min-w-0">
                        <span className="font-mono-num font-bold text-slate-900 dark:text-white">
                          {entry.weightKg.toFixed(1)} kg
                        </span>
                        {entry.bodyFatPct && (
                          <span className="ml-2 font-mono-num text-slate-500 dark:text-slate-400">
                            {entry.bodyFatPct}% BF
                          </span>
                        )}
                        <span className="ml-2 text-slate-500 dark:text-slate-400">
                          {entry.loggedDate}
                          {entry.note ? ` · ${entry.note}` : ''}
                        </span>
                      </div>
                      {canWriteProfile && (
                        <button
                          type="button"
                          onClick={() => onDeleteBodyMetric(entry.id)}
                          aria-label={`Delete weigh-in on ${entry.loggedDate}`}
                          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/40"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        </div>
      </section>
        </ReportSection>
        <ReportSection icon={Trophy} title="Goals, recovery & challenges">
          <div className="bg-slate-50 px-2 py-2 sm:px-4 dark:bg-slate-950/40">
      {/* PLANNED RECOVERY REWARDS, MEASURABLE GOALS & SHARED CHALLENGES (§12, §15, §18) */}
      <GoalsAndChallengesPanel
        profiles={profiles}
        memberKeys={memberKeys}
        activeProfile={activeProfile}
        workouts={workouts}
        meals={meals}
        trailActivities={trailActivities}
        recoveryLogs={recoveryLogs}
        dailySteps={dailySteps}
        personalGoals={personalGoals}
        challenges={challenges}
        canWrite={canWriteProfile}
        onLogRecovery={(entry) => onLogRecovery?.(entry)}
        onAddGoal={(goal) => onAddGoal?.(goal)}
        onDeleteGoal={(goalId) => onDeleteGoal?.(goalId)}
        onCreateChallenge={(ch) => onCreateChallenge?.(ch)}
        onToggleJoinChallenge={(id, pk) => onToggleJoinChallenge?.(id, pk)}
        onToggleChallengeSharing={(id) => onToggleChallengeSharing?.(id)}
      />

          </div>
        </ReportSection>
        <ReportSection icon={Users} title="Group leaderboard & nudges">
      {/* TRAINING GROUP LEADERBOARD (1–6 PEOPLE) & NUDGE BAR */}
      <section className="px-4 pb-2 sm:px-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-xs font-medium text-blue-600 dark:text-blue-400">
              Training Group · {memberKeys.length} / {MAX_GROUP_MEMBERS} People
            </p>
            <h2 className="mt-1 font-display text-2xl font-bold text-slate-900 sm:text-3xl dark:text-white">
              Group Leaderboard &amp; Profiles
            </h2>
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar rounded-2xl bg-slate-100 p-1 dark:bg-slate-900">
            {memberKeys.map((key) => {
              const member = profiles[key];
              if (!member) return null;
              return (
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
                  {member.name}
                </button>
              );
            })}
          </div>
        </div>

        <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {rankedMembers.map(({ key, data, score }, idx) => {
            const isLeader = leaderKey === key;
            const isReadOnly =
              cloudUser !== null && !householdAccess.allowedProfileKeys.includes(key);
            return (
              <div
                key={key}
                className={`rounded-2xl border p-5 ${
                  activeProfileKey === key
                    ? 'border-blue-600 bg-blue-50/40 dark:border-blue-500 dark:bg-blue-950/20'
                    : 'border-slate-200 bg-slate-50/50 dark:border-slate-800 dark:bg-slate-900/40'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate text-base font-bold text-slate-900 dark:text-white">
                      {data.name}
                      {isLeader ? ' · Leading' : ''}
                    </p>
                    <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                      {data.goal}
                      {isReadOnly ? ' · View only' : ''}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <Trophy
                      className={`h-4 w-4 ${
                        idx === 0 ? 'text-blue-600 dark:text-blue-400' : 'text-violet-600 dark:text-violet-400'
                      }`}
                    />
                    <span className="font-mono-num text-xl font-bold text-slate-900 dark:text-white">
                      {score}
                    </span>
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
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">Momentum</p>
                  </div>
                  <div>
                    <p className="font-mono-num text-sm font-bold text-slate-900 dark:text-white">
                      {data.weeklyKm.toFixed(1)}
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">km</p>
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

        {/* Group Nudge / Cheer Bar */}
        {nudgeTargetProfile && (
          <div className="mt-5 rounded-2xl border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-900/45">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-bold tracking-wide uppercase text-slate-600 dark:text-slate-300">
                Cheer a Group Member
              </p>
              {otherMemberKeys.length > 1 ? (
                <div className="flex flex-wrap gap-1">
                  {otherMemberKeys.map((k) => (
                    <button
                      key={k}
                      type="button"
                      onClick={() => setNudgeTargetKey(k)}
                      className={`min-h-[34px] rounded-lg px-2.5 text-xs font-semibold ${
                        nudgeTargetKey === k
                          ? 'bg-blue-600 text-white'
                          : 'border border-slate-200 bg-white text-slate-600 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300'
                      }`}
                    >
                      {profiles[k]?.name}
                    </button>
                  ))}
                </div>
              ) : (
                <span className="text-[11px] text-slate-500 dark:text-slate-400">
                  Sending to {nudgeTargetProfile.name}
                </span>
              )}
            </div>
            <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
              {(
                [
                  ['highfive', 'High Five', Sparkles],
                  ['pr', 'New PR', Award],
                  ['gym', 'Gym Time', Flame],
                  ['trail', 'Outdoor Check-In', Compass],
                ] as const
              ).map(([key, label, Icon]) => (
                <button
                  key={key}
                  type="button"
                  disabled={!canWriteProfile}
                  onClick={() => sendMemberNudge(key)}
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
        )}

        {!hasAnyScore && (
          <p className="mt-4 text-xs text-slate-500 dark:text-slate-400">
            Fresh start — complete your first workout or outdoor session to begin building your weekly group leaderboard.
          </p>
        )}
      </section>
        </ReportSection>
        <ReportSection icon={ImagePlus} title="Group milestone wall">
      {/* Group Photo Wall */}
      <section className="px-4 pb-2 sm:px-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white">
              Group Milestone Wall
            </h2>
            <p className="mt-0.5 text-sm text-slate-500 dark:text-slate-400">
              Share workout milestones, meals, and outdoor snaps across your group.
            </p>
          </div>
          <div className="flex gap-1 overflow-x-auto no-scrollbar rounded-xl bg-slate-100 p-1 dark:bg-slate-900">
            <button
              type="button"
              onClick={() => setWallFilter('all')}
              className={`min-h-[44px] rounded-lg px-3.5 text-xs font-semibold whitespace-nowrap shrink-0 ${
                wallFilter === 'all'
                  ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-800 dark:text-white'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              All Posts
            </button>
            {memberKeys.map((k) => (
              <button
                key={k}
                type="button"
                onClick={() => setWallFilter(k)}
                className={`min-h-[44px] rounded-lg px-3.5 text-xs font-semibold whitespace-nowrap shrink-0 ${
                  wallFilter === k
                    ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-800 dark:text-white'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                {profiles[k]?.name}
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
              alt="Selected photo preview for Group Wall"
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
                  placeholder="e.g. Finished 6am strength session"
                  className="mt-1 w-full min-h-[44px] rounded-xl border border-slate-200 bg-white px-3.5 text-base sm:text-sm text-slate-900 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                />
              </div>
              <div>
                <label htmlFor="wall-tag" className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
                  Tag
                </label>
                <select
                  id="wall-tag"
                  disabled={!canWriteProfile}
                  value={photoTag}
                  onChange={(e) => setPhotoTag(e.target.value)}
                  className="mt-1 w-full min-h-[44px] rounded-xl border border-slate-200 bg-white px-3 text-base sm:text-sm text-slate-900 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                >
                  <option value="Strength">Strength</option>
                  <option value="Group Milestone">Group Milestone</option>
                  <option value="Outdoor">Outdoor</option>
                  <option value="Food & Shakes">Food &amp; Shakes</option>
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
                  ['Gym', BRAND_ASSETS.virtualStudio],
                  ['Outdoor', BRAND_ASSETS.jhbTrails],
                  ['Smoothie', BRAND_ASSETS.smoothiesKitchen],
                  ['Group', BRAND_ASSETS.communityWall],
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
            No milestone photos posted yet. Share your first workout or outdoor snapshot above.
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
        </ReportSection>
        <ReportSection icon={Activity} title="Recent workouts" count={activeWorkouts.length}>
          <div className="px-4 sm:px-6">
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
                        +{w.vitalityAwarded} momentum
                      </span>
                    </div>
                    <p className="mt-0.5 font-mono-num text-xs text-slate-500 dark:text-slate-400">
                      {w.loggedAtIso ? formatShortTimestamp(w.loggedAtIso) : w.loggedDate} · {w.durationMin} min · {w.caloriesBurned>0?w.caloriesBurned+' kcal':'Energy unavailable'}
                      {w.totalVolumeKg > 0 ? ` · ${w.totalVolumeKg.toLocaleString()} kg` : ''}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </ReportSection>
        <ReportSection icon={Share2} title="Create a progress card">
          <div className="px-4 sm:px-6">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                Share Progress Card
              </h3>
              <button
                type="button"
                onClick={generateSharePoster}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-violet-700 px-3.5 text-xs font-semibold text-white hover:bg-violet-800"
              >
                <Share2 className="h-3.5 w-3.5" />
                <span>Create Card</span>
              </button>
            </div>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Generate a clean summary image from your real logged stats to share with your group.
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
                  <span>Download PNG</span>
                </a>
              </div>
            )}
          </div>
        </ReportSection>
        <ReportSection icon={SlidersHorizontal} title="Settings, goals & connected apps">
          <div className="space-y-6 px-4 sm:px-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white">
              Group, Goals &amp; Connected Apps
            </h2>
            <button
              type="button"
              onClick={onOpenFirstRunSetup}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs font-semibold text-slate-700 hover:border-blue-500 hover:text-blue-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              <span>Run Setup Wizard</span>
            </button>
          </div>

          {/* Manage Training Group (1 to 6 people, no relationship labels) */}
          <div className="space-y-3 border-b border-slate-200 pb-5 dark:border-slate-800">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Users className="h-4 w-4 text-blue-600 dark:text-blue-400" />
                <p className="text-sm font-bold text-slate-900 dark:text-white">
                  Manage People ({memberKeys.length} / {MAX_GROUP_MEMBERS})
                </p>
              </div>
              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                Solo, pair, family or group
              </span>
            </div>

            <div className="flex flex-wrap gap-2">
              {memberKeys.map((k) => {
                const m = profiles[k];
                if (!m) return null;
                return (
                  <div
                    key={k}
                    className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold ${
                      activeProfileKey === k
                        ? 'border-blue-600 bg-blue-50 text-blue-700 dark:bg-blue-950/40 dark:text-blue-300'
                        : 'border-slate-200 bg-slate-50 text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200'
                    }`}
                  >
                    <button type="button" onClick={() => onSelectProfile(k)}>
                      {m.name}
                    </button>
                    {memberKeys.length > 1 && k !== 'male' && k !== 'female' && (
                      <button
                        type="button"
                        onClick={() => onRemoveMember(k)}
                        aria-label={`Remove ${m.name}`}
                        className="ml-1 rounded p-0.5 text-slate-400 hover:text-rose-600"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>

            {memberKeys.length < MAX_GROUP_MEMBERS && (
              <form onSubmit={handleAddGroupMember} className="flex gap-2">
                <label htmlFor="add-group-person" className="sr-only">
                  Add person to group
                </label>
                <input
                  id="add-group-person"
                  type="text"
                  value={newMemberName}
                  onChange={(e) => setNewMemberName(e.target.value)}
                  placeholder="Add a person’s name (up to 6 total)"
                  className="flex-1 min-h-[44px] rounded-xl border border-slate-200 bg-slate-50 px-3 text-base sm:text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                />
                <button
                  type="submit"
                  className="inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-xl bg-slate-900 px-4 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-700"
                >
                  <Plus className="h-4 w-4" />
                  <span>Add</span>
                </button>
              </form>
            )}
            {groupNotice && (
              <p role="status" className="text-xs font-medium text-emerald-700 dark:text-emerald-400">
                {groupNotice}
              </p>
            )}
          </div>

          {/* Editable Goal, Experience, Equipment & Daily Targets */}
          <form onSubmit={handleSaveProfile} className="space-y-4 border-b border-slate-200 pb-5 dark:border-slate-800">
            <div>
              <p className="text-sm font-bold text-slate-900 dark:text-white">
                Goals, Equipment &amp; Food Targets ({activeProfile.name})
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Change your fitness goal, experience level, equipment, or daily targets anytime.
              </p>
            </div>

            {/* Quick Goal Preset Selector */}
            <div className="flex flex-wrap gap-1.5">
              {GOAL_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  disabled={!canWriteProfile}
                  onClick={() => setEditGoal(preset.goalText)}
                  className={`min-h-[36px] rounded-xl px-3 text-xs font-semibold transition-colors ${
                    editGoal === preset.goalText
                      ? 'bg-blue-600 text-white'
                      : 'border border-slate-200 bg-slate-50 text-slate-700 hover:border-blue-400 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                  }`}
                >
                  {preset.label}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="prof-name" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Name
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
                  Current Goal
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
                <label htmlFor="prof-exp" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Experience Level
                </label>
                <select
                  id="prof-exp"
                  disabled={!canWriteProfile}
                  value={editExperience}
                  onChange={(e) => setEditExperience(e.target.value as ExperienceLevel)}
                  className="mt-1 w-full min-h-[44px] rounded-xl border border-slate-200 bg-slate-50 px-3 text-base sm:text-sm text-slate-900 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                >
                  {EXPERIENCE_OPTIONS.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="prof-equip" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Available Equipment
                </label>
                <select
                  id="prof-equip"
                  disabled={!canWriteProfile}
                  value={editEquipment}
                  onChange={(e) => setEditEquipment(e.target.value as EquipmentSetup)}
                  className="mt-1 w-full min-h-[44px] rounded-xl border border-slate-200 bg-slate-50 px-3 text-base sm:text-sm text-slate-900 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                >
                  {EQUIPMENT_OPTIONS.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {opt.label}
                    </option>
                  ))}
                </select>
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
              <div className="sm:col-span-2">
                <label htmlFor="prof-location" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Where You Train
                </label>
                <input
                  id="prof-location"
                  type="text"
                  disabled={!canWriteProfile}
                  value={editLocation}
                  onChange={(e) => setEditLocation(e.target.value)}
                  placeholder="e.g. Local Gym, Home Setup"
                  className="mt-1 w-full min-h-[44px] rounded-xl border border-slate-200 bg-slate-50 px-3 text-base sm:text-sm text-slate-900 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="submit"
                disabled={!canWriteProfile}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-blue-600 px-4 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
              >
                <Check className="h-4 w-4" />
                <span>Save Settings</span>
              </button>
              <button
                type="button"
                disabled={!canWriteProfile}
                onClick={() => {
                  const matchedGoal =
                    GOAL_PRESETS.find((g) => g.goalText === editGoal)?.id ?? 'general_fitness';
                  onRebuildTailoredPlan(activeProfileKey, matchedGoal, editExperience, editEquipment);
                  setProfileSaved(true);
                  window.setTimeout(() => setProfileSaved(false), 2500);
                }}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 text-xs font-semibold text-slate-700 hover:border-blue-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
              >
                <RefreshCw className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
                <span>Rebuild Weekly Plan</span>
              </button>
              {profileSaved && (
                <span role="status" className="text-xs font-medium text-emerald-700 dark:text-emerald-400">
                  Saved
                </span>
              )}
            </div>
          </form>

          {/* Connected Apps & Recommended Sync Hub (Apple Health, Garmin, Strava, Scales, Calendar, ChatGPT) */}
          <div className="space-y-4 border-b border-slate-200 pb-5 dark:border-slate-800">
            <div>
              <p className="text-sm font-bold text-slate-900 dark:text-white">
                Connected Apps &amp; Recommended Syncs
              </p>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Import Apple Health or watch CSV exports, add calendar reminders, or share your training summary with ChatGPT.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <label
                className={`inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-xl bg-blue-600 px-4 text-xs font-semibold text-white hover:bg-blue-700 ${
                  !canWriteProfile ? 'pointer-events-none opacity-50' : ''
                }`}
              >
                <Upload className="h-4 w-4" />
                <span>Import Apple Health / Watch CSV</span>
                <input type="file" accept=".csv,text/csv" onChange={handleCsvUpload} className="sr-only" />
              </label>

              <button
                type="button"
                onClick={exportWeeklyReminderIcs}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-slate-200 px-3.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <CalendarPlus className="h-4 w-4 text-violet-600" />
                <span>Calendar .ics</span>
              </button>

              <button
                type="button"
                onClick={handleCopyForChatGpt}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-slate-200 px-3.5 text-xs font-semibold text-slate-700 hover:border-blue-500 dark:border-slate-700 dark:text-slate-200"
              >
                {chatGptCopied ? <Check className="h-4 w-4 text-emerald-600" /> : <Copy className="h-4 w-4 text-blue-600" />}
                <span>{chatGptCopied ? 'Copied for ChatGPT!' : 'Copy for ChatGPT'}</span>
              </button>

              <a
                href="https://chatgpt.com"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-[44px] items-center gap-1 rounded-xl border border-slate-200 px-3 text-xs font-semibold text-slate-700 hover:border-blue-500 dark:border-slate-700 dark:text-slate-200"
              >
                <span>ChatGPT</span>
                <ExternalLink className="h-3.5 w-3.5" />
              </a>

              <PWAInstallButton compact />
            </div>

            {importStatus && (
              <p role="status" className="text-xs font-medium text-emerald-700 dark:text-emerald-400">
                {importStatus}
              </p>
            )}

            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              {RECOMMENDED_APP_SYNCS.map((src) => (
                <div
                  key={src.id}
                  className="rounded-2xl border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-900/50"
                >
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs font-bold text-slate-900 dark:text-white">{src.name}</p>
                    <span className="text-[10px] font-semibold uppercase tracking-wide text-blue-600 dark:text-blue-400">
                      {src.priority}
                    </span>
                  </div>
                  <p className="mt-1 text-[11px] leading-relaxed text-slate-600 dark:text-slate-300">
                    {src.whyWorthSyncing}
                  </p>
                  <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                    {src.howItWorksInWebApp}
                  </p>
                </div>
              ))}
            </div>
          </div>

          <button className="min-h-12 font-bold text-blue-700 dark:text-blue-300" onClick={()=>onNavigateTab?.('account')}>Manage devices, privacy and backup</button>
          {/* Theme Switcher & Launch Screen Preview */}
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <p className="text-sm font-bold text-slate-900 dark:text-white">Display &amp; Launch Screen</p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Switch between light and high-contrast dark mode for bright gym floors.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={onToggleTheme}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-4 text-xs font-semibold text-slate-800 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-slate-800"
              >
                {theme === 'dark' ? <Sun className="h-4 w-4 text-amber-400" /> : <Moon className="h-4 w-4 text-violet-700" />}
                <span>{theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}</span>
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
          </div>
        </ReportSection>
      </div>

      {/* Monthly Recap Editorial Story Modal */}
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
