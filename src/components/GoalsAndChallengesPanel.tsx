import React, { useMemo, useState } from 'react';
import {
  Award,
  CheckCircle2,
  HeartHandshake,
  Lock,
  Moon,
  Plus,
  ShieldCheck,
  Target,
  Trash2,
  Trophy,
  Users,
} from 'lucide-react';
import type {
  ChallengeItem,
  DailyStepEntry,
  HouseholdProfile,
  LoggedMeal,
  LoggedWorkout,
  PersonalGoalItem,
  ProfileKey,
  RecoveryLogEntry,
} from '../types/gymie';
import type { TrailActivityRecord } from '../types/trails';
import {
  buildUnifiedHealthReport,
  computeChallengeProgressForMember,
  evaluateGymieBadges,
  evaluatePersonalGoalProgress,
} from '../utils/unifiedReports';
import { getLocalIsoDate } from '../utils/workoutSession';

interface GoalsAndChallengesPanelProps {
  profiles: Record<string, HouseholdProfile>;
  memberKeys: ProfileKey[];
  activeProfile: HouseholdProfile;
  workouts: LoggedWorkout[];
  meals: LoggedMeal[];
  trailActivities: TrailActivityRecord[];
  recoveryLogs: RecoveryLogEntry[];
  dailySteps: DailyStepEntry[];
  personalGoals: PersonalGoalItem[];
  challenges: ChallengeItem[];
  canWrite: boolean;
  onLogRecovery: (entry: Omit<RecoveryLogEntry, 'id'>) => void;
  onAddGoal: (goal: Omit<PersonalGoalItem, 'id' | 'createdAtIso'>) => void;
  onDeleteGoal: (goalId: string) => void;
  onCreateChallenge: (challenge: Omit<ChallengeItem, 'id'>) => void;
  onToggleJoinChallenge: (challengeId: string, profileKey: ProfileKey) => void;
  onToggleChallengeSharing: (challengeId: string) => void;
}

const RECOVERY_ACTIONS: Array<{
  activityType: RecoveryLogEntry['activityType'];
  label: string;
  durationMin: number;
  points: number;
}> = [
  { activityType: 'rest_day', label: 'Planned Rest Day', durationMin: 0, points: 100 },
  { activityType: 'mobility', label: 'Mobility Flow', durationMin: 15, points: 120 },
  { activityType: 'stretch', label: 'Guided Stretch', durationMin: 12, points: 110 },
  { activityType: 'sleep_checkin', label: 'Sleep Check-In', durationMin: 0, points: 90 },
  { activityType: 'easy_walk', label: 'Easy Recovery Walk', durationMin: 25, points: 120 },
];

export const GoalsAndChallengesPanel: React.FC<GoalsAndChallengesPanelProps> = ({
  profiles,
  memberKeys,
  activeProfile,
  workouts,
  meals,
  trailActivities,
  recoveryLogs,
  dailySteps,
  personalGoals,
  challenges,
  canWrite,
  onLogRecovery,
  onAddGoal,
  onDeleteGoal,
  onCreateChallenge,
  onToggleJoinChallenge,
  onToggleChallengeSharing,
}) => {
  // Planned recovery inputs
  const [sleepHours, setSleepHours] = useState('7.5');
  const [readiness, setReadiness] = useState<1 | 2 | 3 | 4 | 5>(4);
  const [recoveryNotice, setRecoveryNotice] = useState<string | null>(null);

  // New goal form
  const [showGoalForm, setShowGoalForm] = useState(false);
  const [goalTitle, setGoalTitle] = useState('');
  const [goalCategory, setGoalCategory] = useState<PersonalGoalItem['category']>('training');
  const [goalTarget, setGoalTarget] = useState('4');
  const [goalReviewDate, setGoalReviewDate] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + 28);
    return d.toISOString().slice(0, 10);
  });

  // New challenge form
  const [showChallengeForm, setShowChallengeForm] = useState(false);
  const [chTitle, setChTitle] = useState('');
  const [chMetric, setChMetric] = useState<ChallengeItem['metric']>('workouts');
  const [chTarget, setChTarget] = useState('12');
  const [chReward, setChReward] = useState('300 Momentum + Consistency Badge');
  const [chShared, setChShared] = useState(true);

  const profileWorkouts = useMemo(
    () => workouts.filter((w) => w.profileKey === activeProfile.profileKey),
    [workouts, activeProfile.profileKey],
  );
  const profileRoutes = useMemo(
    () => trailActivities.filter((a) => a.profileKey === activeProfile.profileKey),
    [trailActivities, activeProfile.profileKey],
  );
  const profileRecovery = useMemo(
    () => recoveryLogs.filter((r) => r.profileKey === activeProfile.profileKey),
    [recoveryLogs, activeProfile.profileKey],
  );
  const profileGoals = useMemo(
    () => personalGoals.filter((g) => g.profileKey === activeProfile.profileKey),
    [personalGoals, activeProfile.profileKey],
  );

  const summary7d = useMemo(
    () =>
      buildUnifiedHealthReport({
        range: '7d',
        profile: activeProfile,
        workouts,
        trailSessions: trailActivities,
        meals,
        hydrationLogs: [],
        recoveryLogs,
        bodyMetrics: [],
        dailySteps,
      }),
    [activeProfile, workouts, trailActivities, meals, recoveryLogs, dailySteps],
  );

  const badges = useMemo(
    () =>
      evaluateGymieBadges({
        workoutsCount: profileWorkouts.length,
        recoveryCount: profileRecovery.length,
        routesDistanceKm: profileRoutes.reduce((s, r) => s + (r.distanceKm || 0), 0),
        streakDays: activeProfile.streakDays,
      }),
    [activeProfile.streakDays, profileWorkouts.length, profileRecovery.length, profileRoutes],
  );

  const handleQuickRecovery = (action: (typeof RECOVERY_ACTIONS)[number]) => {
    if (!canWrite) return;
    onLogRecovery({
      profileKey: activeProfile.profileKey,
      loggedDate: getLocalIsoDate(),
      activityType: action.activityType,
      label: action.label,
      durationMin: action.durationMin,
      sleepHours:
        action.activityType === 'sleep_checkin'
          ? Math.max(2, Math.min(16, Number(sleepHours) || 7.5))
          : undefined,
      readinessScore: readiness,
      pointsAwarded: action.points,
      notes: `${action.label} · Readiness ${readiness}/5`,
    });
    setRecoveryNotice(
      `${action.label} logged (+${action.points} Momentum points). Your streak stays protected without needing a hard workout today.`,
    );
  };

  const handleAddGoalSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canWrite || !goalTitle.trim()) return;
    const unitMap: Record<PersonalGoalItem['category'], string> = {
      training: 'sessions/wk',
      cardio: 'km/wk',
      nutrition: 'g/day',
      recovery: 'days/wk',
      body: 'kg',
    };
    onAddGoal({
      profileKey: activeProfile.profileKey,
      title: goalTitle.trim(),
      category: goalCategory,
      baselineValue: goalCategory === 'body' ? activeProfile.bodyWeightKg ?? 75 : 0,
      targetValue: Math.max(1, Number(goalTarget) || 1),
      unit: unitMap[goalCategory],
      reviewDate: goalReviewDate,
    });
    setGoalTitle('');
    setShowGoalForm(false);
  };

  const handleCreateChallengeSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canWrite || !chTitle.trim()) return;
    const startDate = getLocalIsoDate();
    const end = new Date();
    end.setDate(end.getDate() + 28);
    const unitMap: Record<ChallengeItem['metric'], string> = {
      workouts: 'workouts',
      distance_km: 'km',
      recovery_days: 'recovery days',
      steps: 'steps',
    };
    const participants = chShared ? [...memberKeys] : [activeProfile.profileKey];
    onCreateChallenge({
      title: chTitle.trim(),
      metric: chMetric,
      targetValue: Math.max(1, Number(chTarget) || 10),
      unit: unitMap[chMetric],
      startDate,
      endDate: end.toISOString().slice(0, 10),
      createdByKey: activeProfile.profileKey,
      participantKeys: participants,
      shareOptInKeys: chShared ? participants : [activeProfile.profileKey],
      rewardBadge: chReward.trim() || 'Challenge Finisher Badge',
      isShared: chShared,
    });
    setChTitle('');
    setShowChallengeForm(false);
  };

  return (
    <div className="space-y-6">
      {/* 1. PLANNED REST & RECOVERY REWARDS (§12) */}
      <section className="rounded-3xl border border-slate-200 bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-[#111827]">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-xs font-bold text-emerald-600 dark:text-emerald-400">
              Rest-Day Momentum &amp; Recovery
            </p>
            <h2 className="mt-0.5 font-display text-xl font-black text-slate-900 dark:text-white">
              Log Planned Recovery (Earns Rewards)
            </h2>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Planned rest days, mobility, and sleep check-ins award Momentum points and protect your streak without requiring exercise on rest days.
            </p>
          </div>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-xs font-bold text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300">
            <Moon className="h-3.5 w-3.5" />
            <span>{profileRecovery.length} logged</span>
          </span>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="flex items-center justify-between gap-2 rounded-2xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 dark:border-slate-800 dark:bg-slate-900">
            <label htmlFor="rec-sleep-hours" className="text-xs font-semibold text-slate-700 dark:text-slate-300">
              Last night&apos;s sleep (hrs)
            </label>
            <input
              id="rec-sleep-hours"
              type="number"
              step="0.5"
              min="2"
              max="15"
              value={sleepHours}
              onChange={(e) => setSleepHours(e.target.value)}
              className="h-9 w-20 rounded-xl border border-slate-200 bg-white px-2 text-right font-mono-num text-xs font-bold text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
            />
          </div>

          <div className="flex items-center justify-between gap-2 rounded-2xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 dark:border-slate-800 dark:bg-slate-900">
            <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">Readiness (1–5)</span>
            <div className="flex gap-1">
              {([1, 2, 3, 4, 5] as const).map((n) => (
                <button
                  key={n}
                  type="button"
                  onClick={() => setReadiness(n)}
                  className={`h-8 w-8 rounded-lg font-mono-num text-xs font-bold ${
                    readiness === n
                      ? 'bg-blue-600 text-white'
                      : 'border border-slate-200 bg-white text-slate-700 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300'
                  }`}
                >
                  {n}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="mt-3.5 flex flex-wrap gap-2">
          {RECOVERY_ACTIONS.map((action) => (
            <button
              key={action.activityType}
              type="button"
              disabled={!canWrite}
              onClick={() => handleQuickRecovery(action)}
              className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 text-xs font-bold text-slate-800 hover:border-emerald-500 hover:bg-emerald-50/60 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
            >
              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
              <span>{action.label}</span>
              <span className="font-mono-num text-[10px] text-emerald-600 dark:text-emerald-400">
                +{action.points}
              </span>
            </button>
          ))}
        </div>

        {recoveryNotice && (
          <p role="status" className="mt-3 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs font-medium text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200">
            {recoveryNotice}
          </p>
        )}

        {/* Earned & In-Progress Badges Grid */}
        <div className="mt-5 border-t border-slate-100 pt-4 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <Award className="h-4 w-4 text-blue-600 dark:text-blue-400" />
            <h3 className="text-xs font-extrabold tracking-wider text-slate-600 uppercase dark:text-slate-300">
              Milestones &amp; Badges ({badges.filter((b) => b.earned).length}/{badges.length} earned)
            </h3>
          </div>
          <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
            {badges.map((badge) => (
              <div
                key={badge.id}
                className={`rounded-2xl border p-3 ${
                  badge.earned
                    ? 'border-blue-300 bg-blue-50/70 dark:border-blue-700 dark:bg-blue-950/35'
                    : 'border-slate-200 bg-slate-50/60 dark:border-slate-800 dark:bg-slate-900/40'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-extrabold text-slate-900 dark:text-white">{badge.title}</span>
                  <Trophy
                    className={`h-4 w-4 shrink-0 ${
                      badge.earned ? 'text-blue-600 dark:text-blue-400' : 'text-slate-300 dark:text-slate-700'
                    }`}
                  />
                </div>
                <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">{badge.description}</p>
                <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                  <div
                    style={{ width: `${badge.progressPercent}%` }}
                    className={`h-full rounded-full ${badge.earned ? 'bg-blue-600' : 'bg-slate-400'}`}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* 2. PERSONAL MEASURABLE GOALS (§18) */}
      <section className="rounded-3xl border border-slate-200 bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-[#111827]">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-xs font-bold text-blue-600 dark:text-blue-400">Personal Goal Setting</p>
            <h2 className="mt-0.5 font-display text-xl font-black text-slate-900 dark:text-white">
              Measurable Goals &amp; Next Actions
            </h2>
          </div>
          <button
            type="button"
            disabled={!canWrite}
            onClick={() => setShowGoalForm((v) => !v)}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-blue-600 px-3.5 text-xs font-bold text-white hover:bg-blue-700 disabled:opacity-50"
          >
            <Plus className="h-4 w-4" />
            <span>{showGoalForm ? 'Close' : 'New Goal'}</span>
          </button>
        </div>

        {showGoalForm && (
          <form
            onSubmit={handleAddGoalSubmit}
            className="mt-4 grid grid-cols-1 gap-3 rounded-2xl border border-blue-200 bg-blue-50/40 p-4 sm:grid-cols-4 dark:border-blue-900/60 dark:bg-blue-950/20"
          >
            <input
              type="text"
              required
              value={goalTitle}
              onChange={(e) => setGoalTitle(e.target.value)}
              placeholder="e.g. Train 4× every week"
              className="min-h-[42px] rounded-xl border border-slate-200 bg-white px-3 text-xs text-slate-900 sm:col-span-2 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
            />
            <select
              value={goalCategory}
              onChange={(e) => setGoalCategory(e.target.value as PersonalGoalItem['category'])}
              className="min-h-[42px] rounded-xl border border-slate-200 bg-white px-3 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
            >
              <option value="training">Workouts / week</option>
              <option value="cardio">Outdoor distance (km/wk)</option>
              <option value="nutrition">Avg Protein (g/day)</option>
              <option value="recovery">Recovery days / week</option>
              <option value="body">Body weight (kg)</option>
            </select>
            <input
              type="number"
              min="1"
              step="0.5"
              value={goalTarget}
              onChange={(e) => setGoalTarget(e.target.value)}
              placeholder="Target"
              className="min-h-[42px] rounded-xl border border-slate-200 bg-white px-3 font-mono-num text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
            />
            <div className="flex items-center gap-2 sm:col-span-3">
              <label htmlFor="goal-review-date" className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                Review date
              </label>
              <input
                id="goal-review-date"
                type="date"
                value={goalReviewDate}
                onChange={(e) => setGoalReviewDate(e.target.value)}
                className="min-h-[40px] rounded-xl border border-slate-200 bg-white px-3 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
              />
            </div>
            <button
              type="submit"
              className="min-h-[42px] rounded-xl bg-blue-600 px-4 text-xs font-bold text-white hover:bg-blue-700"
            >
              Save Goal
            </button>
          </form>
        )}

        <div className="mt-4 space-y-3">
          {profileGoals.length === 0 ? (
            <p className="rounded-2xl border border-dashed border-slate-200 p-4 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
              No personal goals set yet. Add a measurable training, outdoor, nutrition, or recovery goal above.
            </p>
          ) : (
            profileGoals.map((goal) => {
              const progress = evaluatePersonalGoalProgress({
                goal,
                summary7d,
                profile: activeProfile,
              });
              return (
                <div
                  key={goal.id}
                  className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-900/50"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="flex items-center gap-1.5 text-sm font-extrabold text-slate-900 dark:text-white">
                        <Target className="h-4 w-4 text-blue-600 dark:text-blue-400" />
                        <span>{goal.title}</span>
                      </p>
                      <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                        Review on {goal.reviewDate} · Achieved{' '}
                        <strong className="font-mono-num text-slate-900 dark:text-white">
                          {progress.currentValue} / {goal.targetValue} {goal.unit}
                        </strong>
                      </p>
                    </div>
                    {canWrite && (
                      <button
                        type="button"
                        onClick={() => onDeleteGoal(goal.id)}
                        aria-label={`Delete goal ${goal.title}`}
                        className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                  <div className="mt-2.5 h-2 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                    <div
                      style={{ width: `${progress.pct}%` }}
                      className="h-full rounded-full bg-blue-600 transition-all"
                    />
                  </div>
                  <p className="mt-2 text-xs text-slate-600 dark:text-slate-300">
                    Next action: <span className="font-semibold">{progress.nextAction}</span>
                  </p>
                </div>
              );
            })
          )}
        </div>
      </section>

      {/* 3. COMMUNITY & SHARED CHALLENGES (ANY GROUP SIZE, OPT-IN PRIVACY — §15) */}
      <section className="rounded-3xl border border-slate-200 bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-[#111827]">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-xs font-bold text-blue-600 dark:text-blue-400">
              Individual &amp; Connected-Account Challenges
            </p>
            <h2 className="mt-0.5 font-display text-xl font-black text-slate-900 dark:text-white">
              Active Challenges ({challenges.length})
            </h2>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Join solo or shared challenges with friends, family, or training groups of any size. Participation and progress sharing are always opt-in.
            </p>
          </div>
          <button
            type="button"
            disabled={!canWrite}
            onClick={() => setShowChallengeForm((v) => !v)}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-blue-600 px-3.5 text-xs font-bold text-white hover:bg-blue-700 disabled:opacity-50"
          >
            <Users className="h-4 w-4" />
            <span>{showChallengeForm ? 'Close' : 'Create Challenge'}</span>
          </button>
        </div>

        {showChallengeForm && (
          <form
            onSubmit={handleCreateChallengeSubmit}
            className="mt-4 grid grid-cols-1 gap-3 rounded-2xl border border-blue-200 bg-blue-50/40 p-4 sm:grid-cols-3 dark:border-blue-900/60 dark:bg-blue-950/20"
          >
            <input
              type="text"
              required
              value={chTitle}
              onChange={(e) => setChTitle(e.target.value)}
              placeholder="Challenge title (e.g. 28-Day Consistency)"
              className="min-h-[42px] rounded-xl border border-slate-200 bg-white px-3 text-xs text-slate-900 sm:col-span-2 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
            />
            <select
              value={chMetric}
              onChange={(e) => setChMetric(e.target.value as ChallengeItem['metric'])}
              className="min-h-[42px] rounded-xl border border-slate-200 bg-white px-3 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
            >
              <option value="workouts">Total Workouts</option>
              <option value="distance_km">Outdoor Distance (km)</option>
              <option value="recovery_days">Planned Recovery Days</option>
              <option value="steps">Total Steps</option>
            </select>
            <input
              type="number"
              min="1"
              value={chTarget}
              onChange={(e) => setChTarget(e.target.value)}
              placeholder="Target"
              className="min-h-[42px] rounded-xl border border-slate-200 bg-white px-3 font-mono-num text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
            />
            <input
              type="text"
              value={chReward}
              onChange={(e) => setChReward(e.target.value)}
              placeholder="Completion reward"
              className="min-h-[42px] rounded-xl border border-slate-200 bg-white px-3 text-xs text-slate-900 sm:col-span-2 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
            />
            <label className="flex items-center gap-2 text-xs text-slate-700 sm:col-span-2 dark:text-slate-300">
              <input
                type="checkbox"
                checked={chShared}
                onChange={(e) => setChShared(e.target.checked)}
                className="h-4 w-4 accent-blue-600"
              />
              <span>Share progress comparison with participating accounts</span>
            </label>
            <button
              type="submit"
              className="min-h-[42px] rounded-xl bg-blue-600 px-4 text-xs font-bold text-white hover:bg-blue-700"
            >
              Launch Challenge
            </button>
          </form>
        )}

        <div className="mt-4 space-y-3">
          {challenges.map((ch) => {
            const joined = ch.participantKeys.includes(activeProfile.profileKey);
            return (
              <div
                key={ch.id}
                className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-900/50"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <HeartHandshake className="h-4 w-4 text-blue-600 dark:text-blue-400" />
                      <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">{ch.title}</h3>
                      <span className="rounded-full bg-blue-100 px-2 py-0.5 text-[10px] font-bold text-blue-700 dark:bg-blue-950/60 dark:text-blue-300">
                        {ch.targetValue} {ch.unit}
                      </span>
                    </div>
                    <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                      {ch.startDate} to {ch.endDate} · Reward: {ch.rewardBadge}
                    </p>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onToggleChallengeSharing(ch.id)}
                      className="inline-flex min-h-[34px] items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 text-[11px] font-semibold text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                    >
                      {ch.isShared ? (
                        <>
                          <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
                          <span>Shared</span>
                        </>
                      ) : (
                        <>
                          <Lock className="h-3.5 w-3.5 text-slate-500" />
                          <span>Private</span>
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => onToggleJoinChallenge(ch.id, activeProfile.profileKey)}
                      className={`min-h-[34px] rounded-xl px-3 text-xs font-bold ${
                        joined
                          ? 'border border-slate-200 bg-white text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200'
                          : 'bg-blue-600 text-white hover:bg-blue-700'
                      }`}
                    >
                      {joined ? 'Leave' : 'Join'}
                    </button>
                  </div>
                </div>

                {/* Participant progress bars */}
                <div className="mt-3 space-y-2">
                  {(ch.isShared ? ch.participantKeys : [activeProfile.profileKey]).map((pk) => {
                    const member = profiles[pk];
                    if (!member) return null;
                    const prog = computeChallengeProgressForMember({
                      challenge: ch,
                      profileKey: pk,
                      workouts,
                      trailSessions: trailActivities,
                      recoveryLogs,
                      dailySteps,
                    });
                    return (
                      <div key={pk} className="space-y-1">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-bold text-slate-700 dark:text-slate-200">
                            {member.name}
                            {pk === activeProfile.profileKey ? ' (You)' : ''}
                          </span>
                          <span className="font-mono-num text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                            {prog.current} / {ch.targetValue} {ch.unit} ({prog.pct}%)
                          </span>
                        </div>
                        <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                          <div
                            style={{ width: `${prog.pct}%` }}
                            className={`h-full rounded-full ${prog.completed ? 'bg-emerald-500' : 'bg-blue-600'}`}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
};
