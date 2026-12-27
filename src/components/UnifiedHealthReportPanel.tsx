import React, { useMemo, useState } from 'react';
import {
  Activity,
  ArrowUpRight,
  Check,
  Compass,
  Droplets,
  ChevronRight,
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

export function ReportSection({ icon: Icon, title, children, count }: {
  icon: typeof Activity;
  title: string;
  children: React.ReactNode;
  count?: number;
}) {
  return (
    <details className="group/report">
      <summary className="flex min-h-16 cursor-pointer list-none items-center gap-3 rounded-xl px-4 py-3 text-sm font-bold text-slate-900 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-blue-500 sm:px-6 dark:text-white dark:hover:bg-slate-800 [&::-webkit-details-marker]:hidden">
        <Icon aria-hidden="true" className="h-5 w-5 shrink-0 text-blue-600 dark:text-blue-400" />
        <span className="flex-1">{title}</span>
        {count !== undefined && <span className="font-mono-num text-sm text-slate-600 dark:text-slate-300">{count}</span>}
        <ChevronRight aria-hidden="true" className="h-4 w-4 shrink-0 text-slate-500 group-open/report:rotate-90 dark:text-slate-400" />
      </summary>
      <div className="pb-4">{children}</div>
    </details>
  );
}

function Metric({ icon: Icon, label, value, detail }: {
  icon: typeof Activity;
  label: string;
  value: string;
  detail: string;
}) {
  return (
    <div className="min-w-0">
      <dt className="flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-300">
        <Icon className="h-4 w-4 shrink-0 text-violet-600 dark:text-violet-400" aria-hidden="true" />
        {label}
      </dt>
      <dd className="mt-1 font-display text-xl font-bold tracking-tight text-slate-950 tabular-nums sm:text-2xl dark:text-white">
        {value}
      </dd>
      <dd className="mt-0.5 text-xs leading-relaxed text-slate-600 dark:text-slate-400">{detail}</dd>
    </div>
  );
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
  const [visible, setVisible] = useState(8);
  const [selectedDate, setSelectedDate] = useState<string>();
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

  const series = report.dailyEnergySeries;
  const latestReading = [...series].reverse().find(day => day.consumedKcal > 0 || day.activeKcal > 0);
  const selectedDay = series.find(day => day.date === selectedDate) ?? latestReading;
  const energyPeriod = range === 'today' ? 'Today' : 'Last 7 days';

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
    <section className="space-y-4">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-3xl font-black tracking-tight text-slate-950 dark:text-white">
            Reports
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
            {profile.name} · <span aria-live="polite">{report.rangeLabel}</span>
          </p>
        </div>
        <div
          role="group"
          aria-label="Unified report time range"
          className="grid w-full grid-cols-5 rounded-2xl bg-slate-200/70 p-1 sm:w-auto dark:bg-slate-800"
        >
          {([
            ['today', 'Day', 'Today'],
            ['7d', '7D', 'Last 7 days'],
            ['30d', '30D', 'Last 30 days'],
            ['90d', '90D', 'Last 90 days'],
            ['all', 'All', 'All saved history'],
          ] as const).map(([key, label, description]) => (
            <button
              key={key}
              type="button"
              aria-label={description}
              aria-pressed={range === key}
              onClick={() => {
                setRange(key);
                setVisible(8);
                setSelectedDate(undefined);
                history.replaceState({ ...history.state, gymieRange: key }, '');
              }}
              className={`min-h-11 rounded-xl px-2 text-sm font-bold transition-colors sm:px-4 ${
                range === key
                  ? 'bg-blue-600 text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-950 dark:text-slate-300 dark:hover:text-white'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </header>

      <div className="grid gap-5 rounded-3xl bg-white p-4 shadow-sm sm:p-6 lg:grid-cols-[1.2fr_1fr] lg:gap-8 dark:bg-[#111827]">
        <figure className="min-w-0 rounded-2xl bg-gradient-to-br from-blue-50 to-violet-50 px-3 py-4 sm:p-5 dark:from-blue-950/60 dark:to-violet-950/40">
          <figcaption className="flex flex-wrap items-center justify-between gap-1">
            <h2 className="font-display text-lg font-bold text-slate-950 dark:text-white">Daily energy</h2>
            <span className="text-xs font-medium text-slate-600 dark:text-slate-300">{energyPeriod} · kcal</span>
          </figcaption>

          {selectedDay ? (
            <>
              <div aria-live="polite" className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-700 tabular-nums dark:text-slate-200">
                <time dateTime={selectedDay.date} className="font-semibold">
                  {new Date(selectedDay.date + 'T12:00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}
                </time>
                <span className="inline-flex items-center gap-1.5">
                  <span aria-hidden="true" className="h-2 w-2 rounded-full bg-blue-600 dark:bg-blue-400" />
                  Consumed <strong>{selectedDay.consumedKcal.toLocaleString('en-GB')}</strong>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span aria-hidden="true" className="h-2 w-2 rounded-full bg-violet-600 dark:bg-violet-400" />
                  Active burn <strong>{selectedDay.activeKcal.toLocaleString('en-GB')}</strong>
                </span>
              </div>
              <div className="relative mt-5 flex" role="group" aria-label="Daily intake and active burn in kilocalories">
                {profile.targetCalories > 0 && (
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-x-0 border-t border-dashed border-slate-400"
                    style={{ top: `${8 * (1 - profile.targetCalories / maxChartKcal)}rem` }}
                  />
                )}
                {series.map(day => (
                  <button
                    type="button"
                    key={day.date}
                    aria-label={`${day.date}, intake ${day.consumedKcal} kcal, active burn ${day.activeKcal} kcal`}
                    aria-pressed={day.date === selectedDay.date}
                    onClick={() => setSelectedDate(day.date)}
                    className="relative flex min-w-0 flex-1 flex-col items-center rounded-lg text-xs font-semibold text-slate-600 hover:bg-blue-100/60 focus-visible:outline-2 focus-visible:outline-blue-500 aria-pressed:bg-blue-100/80 aria-pressed:text-blue-800 dark:text-slate-300 dark:hover:bg-blue-900/50 dark:aria-pressed:bg-blue-900/60 dark:aria-pressed:text-white"
                  >
                    <span className="flex h-32 w-full items-end justify-center gap-0.5 border-b border-slate-300 dark:border-slate-600">
                      <span className="w-1/4 max-w-4 rounded-t-full bg-blue-600 dark:bg-blue-400" style={{ height: `${100 * day.consumedKcal / maxChartKcal}%` }} />
                      <span className="w-1/4 max-w-4 rounded-t-full bg-violet-600 dark:bg-violet-400" style={{ height: `${100 * day.activeKcal / maxChartKcal}%` }} />
                    </span>
                    <span className="py-2">{day.label}</span>
                  </button>
                ))}
              </div>
            </>
          ) : (
            <p className="flex min-h-32 items-center justify-center text-center text-sm text-slate-600 dark:text-slate-300">
              No intake or active burn shown for this period. Log a meal or activity to see your daily comparison.
            </p>
          )}
          <p className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600 dark:text-slate-300">
            {profile.targetCalories > 0 && (
              <span className="inline-flex items-center gap-1.5 font-semibold">
                {selectedDay && <span aria-hidden="true" className="w-4 border-t border-dashed border-slate-500" />}
                Target {profile.targetCalories.toLocaleString('en-GB')} kcal
              </span>
            )}
            Device readings take priority over session estimates.
          </p>
        </figure>

        <div className="self-center">
          <h2 className="font-display text-lg font-bold text-slate-950 dark:text-white">{report.rangeLabel}</h2>
          <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-5">
            <Metric icon={Activity} label="Workouts" value={report.workoutsCount.toLocaleString('en-GB')}
              detail={`${report.totalVolumeKg.toLocaleString('en-GB')} kg · ${report.totalTrainingMin} min`} />
            <Metric icon={Compass} label="GPS routes" value={`${report.routesDistanceKm.toFixed(1)} km`}
              detail={`${report.routesCount} ${report.routesCount === 1 ? 'activity' : 'activities'} · ${report.routesElevationM} m climb`} />
            <Metric icon={Utensils} label="Avg. intake"
              value={report.avgDailyCaloriesConsumed !== null ? `${report.avgDailyCaloriesConsumed} kcal` : '—'}
              detail={report.avgDailyProteinG !== null ? `${report.avgDailyProteinG} g protein · ${report.avgDailyFibreG ?? 0} g fibre` : 'No meals logged'} />
            <Metric icon={Droplets} label="Avg. water"
              value={report.avgDailyWaterMl !== null ? `${report.avgDailyWaterMl} ml` : '—'}
              detail={report.avgDailyCoffeeCups !== null ? `${report.avgDailyCoffeeCups} cups of coffee/day` : 'No drinks logged'} />
          </dl>
        </div>
      </div>

      <div className="divide-y divide-slate-100 rounded-3xl bg-white shadow-sm dark:divide-slate-800 dark:bg-[#111827]">
        <ReportSection icon={HeartPulse} title="Steps, heart rate, sleep & weight">
          <dl className="grid grid-cols-2 gap-5 px-4 pb-2 sm:grid-cols-4 sm:px-6">
            <Metric icon={Footprints} label="Daily steps"
              value={report.avgDailySteps !== null ? report.avgDailySteps.toLocaleString('en-GB') : '—'}
              detail={report.avgDailySteps !== null ? 'Average steps/day' : 'Connect a wearable or log steps'} />
            <Metric icon={HeartPulse} label="Resting heart rate"
              value={report.avgRestingHeartRateBpm !== null ? `${report.avgRestingHeartRateBpm} bpm` : '—'}
              detail={report.avgRestingHeartRateBpm !== null ? 'Average sensor reading' : 'No HR sensor linked'} />
            <Metric icon={Moon} label="Avg. sleep"
              value={report.avgSleepHours !== null ? `${report.avgSleepHours} hrs` : '—'}
              detail={`${report.recoveryActionsCount} recovery actions logged`} />
            <Metric icon={Scale} label="Body weight" value={report.latestWeightKg !== null ? `${report.latestWeightKg} kg` : '—'}
              detail={report.weightDeltaKg !== null ? `${report.weightDeltaKg > 0 ? '+' : ''}${report.weightDeltaKg} kg change` : 'Log weight to see trend'} />
          </dl>
        </ReportSection>

      {/* Adaptive Programme Recommendations (§31) — User Review & Control */}
      {recommendations.length > 0 && (
        <ReportSection icon={Sparkles} title="Adaptive programme suggestions" count={recommendations.length}>
          <div className="space-y-2.5 px-4 sm:px-6">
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
                    <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">{rec.rationale}</p>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={applied}
                      onClick={() => {
                        onApplyRecommendation?.(rec.exerciseId, rec.proposedLoadKg);
                        setAppliedRecIds((prev) => [...prev, rec.exerciseId]);
                      }}
                      className="inline-flex min-h-11 items-center gap-1 rounded-xl bg-blue-600 px-3 text-xs font-bold text-white hover:bg-blue-700 disabled:bg-emerald-600"
                    >
                      <Check className="h-3.5 w-3.5" />
                      <span>{applied ? 'Approved' : 'Apply'}</span>
                    </button>
                    {!applied && (
                      <button
                        type="button"
                        onClick={() => setDismissedRecIds((prev) => [...prev, rec.exerciseId])}
                        aria-label={`Dismiss suggestion for ${rec.exerciseName}`}
                        className="flex h-11 w-11 items-center justify-center rounded-xl border border-slate-200 text-slate-500 hover:text-slate-900 dark:border-slate-700"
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
        </ReportSection>
      )}

      <ReportSection icon={Activity} title="Activity timeline" count={report.drillDownItems.length}>
        <div className="space-y-2.5 px-4 sm:px-6">
        {report.drillDownItems.length === 0 ? (
          <p className="text-sm text-slate-600 dark:text-slate-400">
            No saved records in this period yet. Log a workout, outdoor route, meal, or planned rest day to see it here.
          </p>
        ) : (
          <ul className="divide-y divide-slate-100 dark:divide-slate-800">
            {report.drillDownItems.slice(0, visible).map((item) => (
              <li key={item.type+item.id} className="flex items-center justify-between gap-3 py-2.5">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-medium text-blue-700 capitalize dark:text-blue-300">
                      {item.type}
                    </span>
                    <p className="truncate text-sm font-bold text-slate-900 dark:text-white">{item.title}</p>
                  </div>
                  <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">
                    {item.date} · {item.subtitle}
                  </p>
                </div>
                {onNavigateTab && (
                  <button
                    type="button"
                    aria-label={'Open '+item.title+' on '+item.date} onClick={() => onNavigateTab(item.originTab,item.id)}
                    className="inline-flex min-h-11 shrink-0 items-center gap-1 px-1 text-sm font-semibold text-blue-700 hover:underline dark:text-blue-300"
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

        {report.drillDownItems.length > visible && (
          <button type="button" onClick={() => setVisible(n => n + 20)} className="min-h-11 w-full text-sm font-bold text-blue-700 dark:text-blue-300">
            Show more records
          </button>
        )}
      </ReportSection>

      <ReportSection icon={Share2} title="Share report summary">
        <div className="px-4 sm:px-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">
              Choose which metrics appear before sharing. Private logs are never shared automatically.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void handleNativeShare()}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-blue-600 px-3.5 text-xs font-bold text-white hover:bg-blue-700"
          >
            <Share2 className="h-3.5 w-3.5" />
            <span>Share Summary</span>
          </button>
        </div>

        <div className="mt-3 flex flex-wrap gap-3 text-xs text-slate-700 dark:text-slate-300">
          <label className="flex min-h-11 items-center gap-1.5">
            <input
              type="checkbox"
              checked={shareIncludeVolume}
              onChange={(e) => setShareIncludeVolume(e.target.checked)}
              className="h-4 w-4 accent-blue-600"
            />
            <span>Include lifted volume</span>
          </label>
          <label className="flex min-h-11 items-center gap-1.5">
            <input
              type="checkbox"
              checked={shareIncludeRoutes}
              onChange={(e) => setShareIncludeRoutes(e.target.checked)}
              className="h-4 w-4 accent-blue-600"
            />
            <span>Include outdoor distance</span>
          </label>
          <label className="flex min-h-11 items-center gap-1.5">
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
      </ReportSection>
      </div>
    </section>
  );
};
