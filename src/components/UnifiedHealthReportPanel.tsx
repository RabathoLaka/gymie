import React, { useMemo, useState } from 'react';
import {
  Activity,
  ArrowUpRight,
  Check,
  Compass,
  Droplets,
  Flame,
  Footprints,
  HeartPulse,
  Moon,
  Scale,
  Share2,
  Sparkles,
  Utensils,
  X,
} from 'lucide-react';
import type {
  BodyMetricEntry,
  DailyStepEntry,
  HouseholdProfile,
  HydrationLogEntry,
  LoggedMeal,
  LoggedWorkout,
  RecoveryLogEntry,
  TabId,
} from '../types/gymie';
import type { TrailActivityRecord } from '../types/trails';
import type { ExercisePerformanceRecord } from '../utils/workoutSession';
import {
  buildAdaptiveTrainingRecommendations,
  buildUnifiedHealthReport,
  type ReportRangeKey,
} from '../utils/unifiedReports';

interface UnifiedHealthReportPanelProps {
  profile: HouseholdProfile;
  workouts: LoggedWorkout[];
  meals: LoggedMeal[];
  trailActivities: TrailActivityRecord[];
  hydrationLogs: HydrationLogEntry[];
  recoveryLogs: RecoveryLogEntry[];
  bodyMetrics: BodyMetricEntry[];
  dailySteps: DailyStepEntry[];
  exerciseHistory: Record<string, ExercisePerformanceRecord>;
  onNavigateTab?: (tab: TabId, recordId?:string) => void;
  onApplyRecommendation?: (exerciseId: string, suggestedWeightKg: number) => void;
}

export const UnifiedHealthReportPanel: React.FC<UnifiedHealthReportPanelProps> = ({
  profile,
  workouts,
  meals,
  trailActivities,
  hydrationLogs,
  recoveryLogs,
  bodyMetrics,
  dailySteps,
  exerciseHistory,
  onNavigateTab,
  onApplyRecommendation,
}) => {
  const [range, setRange] = useState<ReportRangeKey>(()=>history.state?.gymieRange||'30d');
  const [visible,setVisible]=useState(8);
  const [dismissedRecIds, setDismissedRecIds] = useState<string[]>([]);
  const [appliedRecIds, setAppliedRecIds] = useState<string[]>([]);
  const [shareIncludeVolume, setShareIncludeVolume] = useState(true);
  const [shareIncludeRoutes, setShareIncludeRoutes] = useState(true);
  const [shareHideLocations, setShareHideLocations] = useState(true);
  const [shareNotice, setShareNotice] = useState<string | null>(null);

  const report = useMemo(
    () =>
      buildUnifiedHealthReport({
        profile,
        range,
        workouts,
        meals,
        trailSessions: trailActivities,
        hydrationLogs,
        recoveryLogs,
        bodyMetrics,
        dailySteps,
      }),
    [profile, range, workouts, meals, trailActivities, hydrationLogs, recoveryLogs, bodyMetrics, dailySteps],
  );

  const recommendations = useMemo(
    () =>
      buildAdaptiveTrainingRecommendations({
        exerciseHistory,
        recentRecoveryLogs: recoveryLogs.filter((r) => r.profileKey === profile.profileKey),
        goalText: profile.goal,
      }).filter((r) => !dismissedRecIds.includes(r.exerciseId)),
    [exerciseHistory, recoveryLogs, profile.profileKey, profile.goal, dismissedRecIds],
  );

  const maxChartKcal = useMemo(() => {
    const peak = Math.max(
      profile.targetCalories,
      ...report.dailyEnergySeries.map((d) => Math.max(d.consumedKcal, d.activeKcal)),
    );
    return Math.max(500, peak);
  }, [report.dailyEnergySeries, profile.targetCalories]);

  const handleNativeShare = async () => {
    const parts = [
      `Gymie ${report.rangeLabel} summary for ${profile.name}:`,
      `${report.workoutsCount} workouts`,
      shareIncludeVolume ? `${report.totalVolumeKg.toLocaleString('en-GB')} kg total volume` : null,
      shareIncludeRoutes && report.routesCount > 0
        ? `${report.routesDistanceKm.toFixed(1)} km outdoor distance (${report.routesElevationM} m climb)`
        : null,
      `${report.recoveryActionsCount} planned recovery actions logged`,
      shareHideLocations ? '(Exact route locations kept private)' : null,
    ].filter(Boolean);
    const text = parts.join(' · ');

    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: `Gymie Report · ${profile.name}`,
          text,
        });
        setShareNotice('Shared via your device share sheet.');
        return;
      } catch {
        // user cancelled or unavailable -> fall through to clipboard
      }
    }

    try {
      await navigator.clipboard.writeText(text);
      setShareNotice('Summary copied to clipboard (native share unavailable in this browser).');
    } catch {
      setShareNotice(text);
    }
  };

  return (
    <section className="space-y-5 rounded-3xl border border-slate-200 bg-white p-5 sm:p-7 dark:border-slate-800 dark:bg-[#111827]">
      {/* Header & Range Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-xs font-bold text-blue-600 dark:text-blue-400">
            Unified Health, Fitness &amp; Nutrition Report
          </p>
          <h2 className="mt-0.5 font-display text-xl font-black text-slate-900 sm:text-2xl dark:text-white">
            Connected Activity &amp; Trends ({report.rangeLabel})
          </h2>
        </div>

        <div
          role="tablist"
          aria-label="Unified report time range"
          className="inline-flex flex-wrap rounded-2xl bg-slate-100 p-1 dark:bg-slate-900"
        >
          {(
            [
              ['today','Day'],
              ['7d', '7D'],
              ['30d', '30D'],
              ['90d', '90D'],
              ['all', 'ALL'],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={range === key}
              onClick={() => {setRange(key);setVisible(8); history.replaceState({...history.state,gymieRange:key},'')}}
              className={`min-h-11 rounded-xl px-2 text-xs font-bold transition-colors ${
                range === key
                  ? 'bg-blue-600 text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* Unified Health Metrics Grid — Honest Unknown/Not Connected States (§06 & §40) */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-900/60">
          <p className="flex items-center gap-1.5 text-[11px] font-bold text-slate-500 dark:text-slate-400">
            <Activity className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
            <span>Training</span>
          </p>
          <p className="mt-1 font-mono-num text-lg font-black text-slate-900 dark:text-white">
            {report.workoutsCount} sessions
          </p>
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            {report.totalVolumeKg.toLocaleString('en-GB')} kg · {report.totalTrainingMin} min
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-900/60">
          <p className="flex items-center gap-1.5 text-[11px] font-bold text-slate-500 dark:text-slate-400">
            <Compass className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
            <span>Routes GPS</span>
          </p>
          <p className="mt-1 font-mono-num text-lg font-black text-slate-900 dark:text-white">
            {report.routesDistanceKm.toFixed(1)} km
          </p>
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            {report.routesCount} activities · {report.routesElevationM} m climb
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-900/60">
          <p className="flex items-center gap-1.5 text-[11px] font-bold text-slate-500 dark:text-slate-400">
            <Utensils className="h-3.5 w-3.5 text-violet-600 dark:text-violet-400" />
            <span>Avg Nutrition</span>
          </p>
          <p className="mt-1 font-mono-num text-lg font-black text-slate-900 dark:text-white">
            {report.avgDailyCaloriesConsumed !== null ? `${report.avgDailyCaloriesConsumed} kcal` : '—'}
          </p>
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            {report.avgDailyProteinG !== null
              ? `P ${report.avgDailyProteinG}g · Fibre ${report.avgDailyFibreG ?? 0}g`
              : 'No meals logged in range'}
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-900/60">
          <p className="flex items-center gap-1.5 text-[11px] font-bold text-slate-500 dark:text-slate-400">
            <Droplets className="h-3.5 w-3.5 text-sky-500" />
            <span>Hydration &amp; Coffee</span>
          </p>
          <p className="mt-1 font-mono-num text-lg font-black text-slate-900 dark:text-white">
            {report.avgDailyWaterMl !== null ? `${report.avgDailyWaterMl} ml` : '—'}
          </p>
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            {report.avgDailyCoffeeCups !== null ? `Avg ${report.avgDailyCoffeeCups} cups coffee/day` : 'No logs yet'}
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-900/60">
          <p className="flex items-center gap-1.5 text-[11px] font-bold text-slate-500 dark:text-slate-400">
            <Footprints className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
            <span>Daily Steps</span>
          </p>
          <p className="mt-1 font-mono-num text-lg font-black text-slate-900 dark:text-white">
            {report.avgDailySteps !== null ? report.avgDailySteps.toLocaleString('en-GB') : '—'}
          </p>
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            {report.avgDailySteps !== null ? 'Avg steps/day' : 'Connect wearable or log steps'}
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-900/60">
          <p className="flex items-center gap-1.5 text-[11px] font-bold text-slate-500 dark:text-slate-400">
            <HeartPulse className="h-3.5 w-3.5 text-rose-500" />
            <span>Avg Heart Rate</span>
          </p>
          <p className="mt-1 font-mono-num text-lg font-black text-slate-900 dark:text-white">
            {report.avgRestingHeartRateBpm !== null ? `${report.avgRestingHeartRateBpm} bpm` : 'Not connected'}
          </p>
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            {report.avgRestingHeartRateBpm !== null ? 'From recorded sensor data' : 'No HR sensor linked'}
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-900/60">
          <p className="flex items-center gap-1.5 text-[11px] font-bold text-slate-500 dark:text-slate-400">
            <Moon className="h-3.5 w-3.5 text-indigo-500" />
            <span>Sleep &amp; Recovery</span>
          </p>
          <p className="mt-1 font-mono-num text-lg font-black text-slate-900 dark:text-white">
            {report.avgSleepHours !== null ? `${report.avgSleepHours} hrs` : `${report.recoveryActionsCount} logged`}
          </p>
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            {report.recoveryActionsCount} recovery actions in range
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-900/60">
          <p className="flex items-center gap-1.5 text-[11px] font-bold text-slate-500 dark:text-slate-400">
            <Scale className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
            <span>Body Weight</span>
          </p>
          <p className="mt-1 font-mono-num text-lg font-black text-slate-900 dark:text-white">
            {report.latestWeightKg !== null ? `${report.latestWeightKg} kg` : '—'}
          </p>
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            {report.weightDeltaKg !== null
              ? `${report.weightDeltaKg > 0 ? '+' : ''}${report.weightDeltaKg} kg change`
              : 'Log weight to see trend'}
          </p>
        </div>
      </div>

      {/* Clear 7-Day Consumed vs Active Burn Chart with Question, Unit & Legend (§40) */}
      <div className="rounded-2xl border border-slate-200 bg-slate-50/60 p-4 dark:border-slate-800 dark:bg-slate-900/50">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">
              How did daily intake compare with active burn {range==='today'?'today':'over the last 7 days'}?
            </h3>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              kcal/day {profile.targetCalories>0 && <>· Target {profile.targetCalories} kcal</>} · Device readings take priority over session estimates
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3 text-[11px] font-semibold">
            <span className="inline-flex items-center gap-1.5 text-slate-700 dark:text-slate-300">
              <span className="h-2.5 w-2.5 rounded-xs bg-blue-600" aria-hidden="true" />
              <span>Consumed</span>
            </span>
            <span className="inline-flex items-center gap-1.5 text-slate-700 dark:text-slate-300">
              <span className="h-2.5 w-2.5 rounded-xs bg-emerald-500" aria-hidden="true" />
              <span>Active burn</span>
            </span>
          </div>
        </div>

        <div className="mt-4 grid grid-cols-7 gap-2" role="img" aria-label={report.dailyEnergySeries.map(s=>s.date+' intake '+s.consumedKcal+' kcal, active '+s.activeKcal+' kcal').join('. ')}>
          {report.dailyEnergySeries.map((day) => {
            const consumedPct = Math.min(100, Math.round((day.consumedKcal / maxChartKcal) * 100));
            const burnPct = Math.min(100, Math.round((day.activeKcal / maxChartKcal) * 100));
            return (
              <div key={day.date} className="flex flex-col items-center gap-1.5">
                <div className="flex h-28 w-full items-end justify-center gap-1 rounded-xl bg-white p-1.5 dark:bg-slate-950">
                  <div
                    title={`${day.label}: ${day.consumedKcal} kcal consumed`}
                    style={{ height: `${consumedPct}%` }}
                    className="w-3 rounded-t-md bg-blue-600 transition-all"
                  />
                  <div
                    title={`${day.label}: ${day.activeKcal} kcal active burn`}
                    style={{ height: `${burnPct}%` }}
                    className="w-3 rounded-t-md bg-emerald-500 transition-all"
                  />
                </div>
                <span className="text-[10px] font-bold text-slate-500 dark:text-slate-400">{day.label}</span>
              </div>
            );
          })}
        </div>
      </div>

      {/* Adaptive Programme Recommendations (§31) — User Review & Control */}
      {recommendations.length > 0 && (
        <div className="space-y-2.5 rounded-2xl border border-blue-200 bg-blue-50/50 p-4 dark:border-blue-900/60 dark:bg-blue-950/25">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-blue-600 dark:text-blue-400" />
            <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">
              Adaptive Programme Suggestions
            </h3>
          </div>
          <p className="text-xs text-slate-600 dark:text-slate-300">
            Based on your actual logged sets, effort (RIR), and recent recovery readiness. Nothing changes unless you approve it.
          </p>
          <div className="space-y-2">
            {recommendations.map((rec) => {
              const applied = appliedRecIds.includes(rec.exerciseId);
              return (
                <div
                  key={rec.exerciseId}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-950"
                >
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-extrabold text-slate-900 dark:text-white">
                      {rec.exerciseName}: {rec.currentLoadKg} kg →{' '}
                      <span className="text-blue-600 dark:text-blue-400">{rec.proposedLoadKg} kg</span>
                    </p>
                    <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">{rec.rationale}</p>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={applied}
                      onClick={() => {
                        onApplyRecommendation?.(rec.exerciseId, rec.proposedLoadKg);
                        setAppliedRecIds((prev) => [...prev, rec.exerciseId]);
                      }}
                      className="inline-flex min-h-[36px] items-center gap-1 rounded-xl bg-blue-600 px-3 text-xs font-bold text-white hover:bg-blue-700 disabled:bg-emerald-600"
                    >
                      <Check className="h-3.5 w-3.5" />
                      <span>{applied ? 'Approved' : 'Apply'}</span>
                    </button>
                    {!applied && (
                      <button
                        type="button"
                        onClick={() => setDismissedRecIds((prev) => [...prev, rec.exerciseId])}
                        aria-label={`Dismiss suggestion for ${rec.exerciseName}`}
                        className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 text-slate-500 hover:text-slate-900 dark:border-slate-700"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Drill-Down Activity Timeline (§06 & §49) */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">
            Drill-Down Activity Timeline
          </h3>
          <span className="text-[11px] text-slate-500 dark:text-slate-400">
            Tap any entry to inspect or repeat in its module
          </span>
        </div>

        {report.drillDownItems.length === 0 ? (
          <p className="rounded-2xl border border-dashed border-slate-200 p-4 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
            No saved records in this period yet. Log a workout, outdoor route, meal, or planned rest day to see it here.
          </p>
        ) : (
          <ul className="divide-y divide-slate-100 rounded-2xl border border-slate-200 bg-slate-50/50 px-3.5 dark:divide-slate-800 dark:border-slate-800 dark:bg-slate-900/40">
            {report.drillDownItems.slice(0, visible).map((item) => (
              <li key={item.type+item.id} className="flex items-center justify-between gap-3 py-2.5">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="rounded-md bg-blue-100 px-1.5 py-0.5 text-[10px] font-bold text-blue-700 uppercase dark:bg-blue-950/60 dark:text-blue-300">
                      {item.type}
                    </span>
                    <p className="truncate text-xs font-bold text-slate-900 dark:text-white">{item.title}</p>
                  </div>
                  <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                    {item.date} · {item.subtitle}
                  </p>
                </div>
                {onNavigateTab && (
                  <button
                    type="button"
                    aria-label={'Open '+item.title+' on '+item.date} onClick={() => onNavigateTab(item.originTab,item.id)}
                    className="inline-flex min-h-11 shrink-0 items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 text-[11px] font-bold text-slate-700 hover:border-blue-400 hover:text-blue-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                  >
                    <span>Open</span>
                    <ArrowUpRight className="h-3.5 w-3.5" />
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>

      {report.drillDownItems.length>visible && <button onClick={()=>setVisible(n=>n+20)} className="min-h-11 w-full rounded-xl border font-bold">Show more records</button>}
      {/* Privacy-Controlled Native Social Sharing (§08) */}
      <div className="rounded-2xl border border-slate-200 bg-slate-50/60 p-4 dark:border-slate-800 dark:bg-slate-900/50">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="flex items-center gap-1.5 text-xs font-extrabold text-slate-900 dark:text-white">
              <Flame className="h-4 w-4 text-blue-600 dark:text-blue-400" />
              <span>Share Report Summary</span>
            </h3>
            <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
              Choose which metrics appear before sharing. Private logs are never shared automatically.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void handleNativeShare()}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-blue-600 px-3.5 text-xs font-bold text-white hover:bg-blue-700"
          >
            <Share2 className="h-3.5 w-3.5" />
            <span>Share Summary</span>
          </button>
        </div>

        <div className="mt-3 flex flex-wrap gap-3 text-xs text-slate-700 dark:text-slate-300">
          <label className="flex items-center gap-1.5">
            <input
              type="checkbox"
              checked={shareIncludeVolume}
              onChange={(e) => setShareIncludeVolume(e.target.checked)}
              className="h-4 w-4 accent-blue-600"
            />
            <span>Include lifted volume</span>
          </label>
          <label className="flex items-center gap-1.5">
            <input
              type="checkbox"
              checked={shareIncludeRoutes}
              onChange={(e) => setShareIncludeRoutes(e.target.checked)}
              className="h-4 w-4 accent-blue-600"
            />
            <span>Include outdoor distance</span>
          </label>
          <label className="flex items-center gap-1.5">
            <input
              type="checkbox"
              checked={shareHideLocations}
              onChange={(e) => setShareHideLocations(e.target.checked)}
              className="h-4 w-4 accent-blue-600"
            />
            <span>Conceal exact GPS start/end</span>
          </label>
        </div>

        {shareNotice && (
          <p role="status" className="mt-2.5 text-xs font-medium text-blue-700 dark:text-blue-300">
            {shareNotice}
          </p>
        )}
      </div>
    </section>
  );
};
