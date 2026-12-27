import React, { useState } from 'react';
import { motion } from 'motion/react';
import {
  ArrowRight,
  Check,
  ClipboardCopy,
  Dumbbell,
  Loader2,
  Sparkles,
  Upload,
  X,
} from 'lucide-react';
import type {
  ExerciseItem,
  HouseholdProfile,
  LoggedWorkout,
  WorkoutPlanDay,
} from '../types/gymie';
import type { ExercisePerformanceRecord } from '../utils/workoutSession';
import {
  buildChatGptPrompt,
  buildTailoredWeeklyPlan,
} from '../utils/groupOnboarding';
import { getExactExerciseClipId } from '../utils/exerciseMedia';
import { triggerGymHaptic } from '../utils/mobileFloorControls';
import {
  STAGGER_CONTAINER_VARIANTS,
  STAGGER_ITEM_VARIANTS,
  TACTILE_SPRING,
} from '../utils/screenTransitions';
import { authFetch } from '../lib/firebase';
import { CollapsibleSection, SwipeableSheet } from './MotionPrimitives';

interface ChatGptAddonSheetProps {
  open: boolean;
  onClose: () => void;
  profile: HouseholdProfile;
  exercises: ExerciseItem[];
  recentWorkouts: LoggedWorkout[];
  exerciseHistory: Record<string, ExercisePerformanceRecord>;
  todayCalories: number;
  todayProtein: number;
  regionHint?: string;
  isSignedIn: boolean;
  onApplyWeeklyPlan: (days: WorkoutPlanDay[]) => void;
  onStartGeneratedWorkout: (title: string, items: ExerciseItem[]) => void;
}

const HEVY_STYLE_PROMPTS = [
  {
    id: 'well-rounded',
    text: '@Gymie Build me a well-rounded weekly workout plan with rest days',
    mode: 'weekly_plan' as const,
  },
  {
    id: 'next-workout',
    text: '@Gymie Build me the perfect next workout based on my recent sessions.',
    mode: 'next_workout' as const,
  },
  {
    id: 'six-day-split',
    text: '@Gymie Build a balanced Push / Pull / Legs routine with recovery days.',
    mode: 'ppl_plan' as const,
  },
];

function buildSmartLocalPlan(
  mode: 'weekly_plan' | 'ppl_plan' | 'custom',
  profile: HouseholdProfile,
  exercises: ExerciseItem[],
  customPrompt?: string,
): WorkoutPlanDay[] {
  const base = buildTailoredWeeklyPlan({
    goalId:
      profile.goal.toLowerCase().includes('fat')
        ? 'lose_fat'
        : profile.goal.toLowerCase().includes('strength')
          ? 'get_stronger'
          : 'build_muscle',
    experienceLevel: profile.experienceLevel ?? 'beginner',
    equipment: profile.equipment ?? 'full_gym',
  });

  if (mode === 'ppl_plan') {
    const pick = (ids: string[]) =>
      ids.filter((id) => exercises.some((e) => e.id === id));
    return base.map((day, idx) => {
      if (idx === 0)
        return {
          ...day,
          title: 'Push Day',
          focus: 'Chest, Shoulders & Triceps',
          isRecovery: false,
          exerciseIds: pick(['ex-3', 'bb-bench', 'db-ohp', 'cable-triceps-pushdown', 'push-up']),
        };
      if (idx === 1)
        return {
          ...day,
          title: 'Pull Day',
          focus: 'Back, Rear Delts & Biceps',
          isRecovery: false,
          exerciseIds: pick(['ex-4', 'cable-row', 'lat-pulldown', 'db-curl', 'face-pull']),
        };
      if (idx === 2)
        return {
          ...day,
          title: 'Rest & Mobility',
          focus: 'Active Recovery · Brisk Walk',
          isRecovery: true,
          exerciseIds: pick(['ankle-mobility', 'plank']),
        };
      if (idx === 3)
        return {
          ...day,
          title: 'Leg Day',
          focus: 'Quads, Hamstrings & Glutes',
          isRecovery: false,
          exerciseIds: pick(['ex-1', 'ex-2', 'leg-press', 'db-lunge', 'calf-raise']),
        };
      if (idx === 4)
        return {
          ...day,
          title: 'Upper Day',
          focus: 'Upper Strength & Arms',
          isRecovery: false,
          exerciseIds: pick(['bb-bench', 'cable-row', 'db-ohp', 'db-curl', 'plank']),
        };
      if (idx === 5)
        return {
          ...day,
          title: 'Conditioning & Core',
          focus: 'Engine, Glutes & Trunk',
          isRecovery: false,
          exerciseIds: pick(['kb-swing', 'va-3', 'push-up', 'plank']),
        };
      return {
        ...day,
        title: 'Sunday Rest',
        focus: 'Full Recovery & Walk',
        isRecovery: true,
        exerciseIds: pick(['ankle-mobility']),
      };
    });
  }

  if (customPrompt) {
    const lower = customPrompt.toLowerCase();
    const matched = exercises
      .filter((ex) => {
        const hay = `${ex.name} ${ex.muscleGroup} ${ex.equipment}`.toLowerCase();
        return lower
          .split(/\s+/)
          .some((word) => word.length >= 4 && hay.includes(word));
      })
      .sort((a, b) => (getExactExerciseClipId(a.id) ? 0 : 1) - (getExactExerciseClipId(b.id) ? 0 : 1));
    if (matched.length >= 3) {
      return base.map((day, i) =>
        i === 0
          ? {
              ...day,
              title: 'Custom AI Routine',
              focus: customPrompt.slice(0, 48),
              isRecovery: false,
              exerciseIds: matched.slice(0, 5).map((e) => e.id),
            }
          : day,
      );
    }
  }

  return base;
}

export const ChatGptAddonSheet: React.FC<ChatGptAddonSheetProps> = ({
  open,
  onClose,
  profile,
  exercises,
  recentWorkouts,
  exerciseHistory,
  todayCalories,
  todayProtein,
  regionHint,
  isSignedIn,
  onApplyWeeklyPlan,
  onStartGeneratedWorkout,
}) => {
  const [customPrompt, setCustomPrompt] = useState('');
  const [pastePlanText, setPastePlanText] = useState('');
  const [showPasteImport, setShowPasteImport] = useState(false);
  const [loading, setLoading] = useState(false);
  const [copied, setCopied] = useState(false);
  const [generatedPlan, setGeneratedPlan] = useState<WorkoutPlanDay[] | null>(null);
  const [aiHeadline, setAiHeadline] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const handleCopyPrompt = async () => {
    const prompt = buildChatGptPrompt({
      profile,
      workouts: recentWorkouts,
      exerciseHistory,
      memories: [],
      todayCalories,
      todayProtein,
      regionHint,
    });
    try {
      await navigator.clipboard.writeText(prompt);
      triggerGymHaptic('set_complete');
      setCopied(true);
      setStatusMessage(
        'Copied your full Gymie profile & history! Paste into ChatGPT, then paste the returned plan below to import it straight into Gymie.',
      );
      window.setTimeout(() => setCopied(false), 3000);
    } catch {
      setStatusMessage('Clipboard blocked — copy directly from the Account tab or use the built-in @Gymie generator above.');
    }
  };

  const handleRunPrompt = async (
    promptText: string,
    mode: 'weekly_plan' | 'next_workout' | 'ppl_plan' | 'custom',
  ) => {
    triggerGymHaptic('tap');
    setLoading(true);
    setStatusMessage(null);

    // If next_workout, immediately build a tailored 5-exercise session backed by Codex videos
    if (mode === 'next_workout') {
      const codexExercises = exercises.filter((e) => getExactExerciseClipId(e.id) !== null);
      const recentNames = new Set(
        Object.values(exerciseHistory)
          .slice(0, 3)
          .map((r) => r.exerciseId),
      );
      const freshPick = [
        ...codexExercises.filter((e) => !recentNames.has(e.id)),
        ...codexExercises,
      ].slice(0, 5);
      setLoading(false);
      onStartGeneratedWorkout(`@Gymie Next Session · ${profile.name}`, freshPick);
      onClose();
      return;
    }

    // Try server AI routine builder when signed in; fall back seamlessly to instant local evidence-based generator
    if (isSignedIn) {
      try {
        const res = await authFetch('/api/ai/build-routine', {
          method: 'POST',
          body: JSON.stringify({
            prompt: promptText,
            profile: {
              name: profile.name,
              goal: profile.goal,
              experienceLevel: profile.experienceLevel ?? 'beginner',
              equipment: profile.equipment ?? 'full_gym',
              weeklyDaysTarget: profile.weeklyDaysTarget ?? 4,
            },
            catalog: exercises.slice(0, 60).map((e) => ({
              id: e.id,
              name: e.name,
              muscleGroup: e.muscleGroup,
              equipment: e.equipment,
              hasCodexVideo: getExactExerciseClipId(e.id) !== null,
            })),
          }),
        });
        if (res.ok) {
          const data = (await res.json()) as { headline?: string; days?: WorkoutPlanDay[] };
          if (Array.isArray(data.days) && data.days.length > 0) {
            setGeneratedPlan(data.days);
            setAiHeadline(data.headline || 'Your AI Weekly Routine with Rest Days');
            setLoading(false);
            return;
          }
        }
      } catch {
        // Fall through cleanly to local builder
      }
    }

    const plan = buildSmartLocalPlan(
      mode === 'custom' ? 'custom' : mode,
      profile,
      exercises,
      mode === 'custom' ? promptText : undefined,
    );
    setGeneratedPlan(plan);
    setAiHeadline(
      mode === 'ppl_plan'
        ? 'Push / Pull / Legs + Rest Days'
        : `Tailored ${profile.weeklyDaysTarget ?? 4}-Day Plan for ${profile.name}`,
    );
    setLoading(false);
  };

  const handleImportPastedChatGptPlan = () => {
    const text = pastePlanText.trim();
    if (!text) return;
    const lower = text.toLowerCase();
    const matched = exercises.filter(
      (ex) =>
        lower.includes(ex.name.toLowerCase()) ||
        ex.name
          .toLowerCase()
          .split(/\s+/)
          .filter((w) => w.length >= 5)
          .some((w) => lower.includes(w)),
    );

    const base = buildSmartLocalPlan('ppl_plan', profile, exercises);
    if (matched.length >= 3) {
      const chunkSize = Math.max(3, Math.ceil(matched.length / 4));
      let cursor = 0;
      const hydrated = base.map((day) => {
        if (day.isRecovery) return day;
        const slice = matched.slice(cursor, cursor + chunkSize);
        cursor += chunkSize;
        return slice.length > 0
          ? { ...day, exerciseIds: slice.map((e) => e.id) }
          : day;
      });
      setGeneratedPlan(hydrated);
      setAiHeadline(`Imported ${matched.length} matched exercises from ChatGPT`);
    } else {
      setGeneratedPlan(base);
      setAiHeadline('Mapped ChatGPT outline into video-backed Gymie routines');
    }
    setShowPasteImport(false);
    setPastePlanText('');
  };

  return (
    <SwipeableSheet
      open={open}
      onClose={onClose}
      ariaLabel="Gymie ChatGPT Add-On"
      maxWidthClass="max-w-lg"
      panelClassName="max-h-[92dvh] overflow-y-auto overscroll-contain rounded-t-3xl border border-slate-200 bg-white px-5 pt-2 pb-[calc(1.25rem+env(safe-area-inset-bottom,0px))] text-slate-900 shadow-2xl sm:rounded-3xl sm:pt-5 dark:border-slate-800 dark:bg-[#0F172A] dark:text-white"
    >
      {/* Header */}
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-blue-600 text-white shadow-sm">
            <Dumbbell className="h-6 w-6" />
          </div>
          <div>
            <h2 className="font-display text-xl font-extrabold tracking-tight text-slate-950 dark:text-white">
              @Gymie × ChatGPT Add-On
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Auto-build weekly routines &amp; rest days from your history
            </p>
          </div>
        </div>
        <motion.button
          type="button"
          whileTap={{ scale: 0.9 }}
          transition={TACTILE_SPRING}
          onClick={onClose}
          aria-label="Close ChatGPT Add-On"
          className="flex h-10 w-10 items-center justify-center rounded-full border border-slate-200 bg-slate-50 text-slate-600 hover:text-slate-950 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:text-white"
        >
          <X className="h-4 w-4" />
        </motion.button>
      </div>

      {/* Frosted Gymie Royal-Blue-to-Sky Prompt Card with Staggered Buttons */}
      <div className="mt-4 rounded-3xl bg-gradient-to-br from-blue-100 via-sky-100 to-indigo-100 p-3.5 text-slate-900 shadow-inner dark:from-blue-950/70 dark:via-sky-950/60 dark:to-indigo-950/70">
        <motion.div
          variants={STAGGER_CONTAINER_VARIANTS}
          initial="hidden"
          animate="visible"
          className="space-y-2.5"
        >
          {HEVY_STYLE_PROMPTS.map((item) => (
            <motion.button
              key={item.id}
              type="button"
              disabled={loading}
              variants={STAGGER_ITEM_VARIANTS}
              whileHover={{ y: -2, scale: 1.005 }}
              whileTap={{ scale: 0.98 }}
              transition={TACTILE_SPRING}
              onClick={() => handleRunPrompt(item.text, item.mode)}
              className="group flex w-full items-center justify-between gap-3 rounded-2xl border border-white/80 bg-white/90 px-4 py-3.5 text-left text-sm font-medium text-slate-900 shadow-sm backdrop-blur-md transition-colors hover:bg-white dark:border-white/15 dark:bg-slate-900/85 dark:text-white dark:hover:bg-slate-900"
            >
              <span>
                <strong className="font-extrabold text-blue-600 dark:text-blue-400">@Gymie</strong>{' '}
                {item.text.replace('@Gymie ', '')}
              </span>
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-blue-600 text-white shadow-sm transition-transform duration-300 group-hover:translate-x-0.5">
                {loading ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <ArrowRight className="h-4 w-4" />
                )}
              </span>
            </motion.button>
          ))}
        </motion.div>
      </div>

      {/* Custom @Gymie Prompt Input */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!customPrompt.trim()) return;
          void handleRunPrompt(customPrompt.trim(), 'custom');
        }}
        className="mt-3.5 flex gap-2"
      >
        <input
          type="text"
          value={customPrompt}
          onChange={(e) => setCustomPrompt(e.target.value)}
          placeholder="@Gymie Build me a 4-day glutes & upper split..."
          className="min-h-[46px] flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3.5 text-base sm:text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-white dark:placeholder:text-slate-500"
        />
        <motion.button
          type="submit"
          disabled={loading}
          whileTap={{ scale: 0.95 }}
          transition={TACTILE_SPRING}
          className="inline-flex min-h-[46px] items-center gap-1.5 rounded-xl bg-blue-600 px-4 text-xs font-extrabold text-white hover:bg-blue-700"
        >
          <Sparkles className="h-3.5 w-3.5" />
          <span>Build</span>
        </motion.button>
      </form>

      {/* Generated Routine Preview -> Save straight into Workout Tab */}
      <CollapsibleSection open={Boolean(generatedPlan)}>
        {generatedPlan && (
          <div className="mt-4 rounded-2xl border border-blue-200 bg-blue-50/50 p-4 dark:border-blue-900/60 dark:bg-blue-950/30">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-extrabold text-blue-700 uppercase tracking-wide dark:text-blue-300">
                {aiHeadline}
              </p>
              <span className="font-mono-num text-[11px] text-slate-500 dark:text-slate-400">
                {generatedPlan.filter((d) => !d.isRecovery).length} training days
              </span>
            </div>
            <div className="mt-2.5 space-y-1.5">
              {generatedPlan.map((day) => (
                <div
                  key={day.dayIndex}
                  className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-800 dark:bg-slate-900"
                >
                  <div className="min-w-0">
                    <span className="font-bold text-blue-600 dark:text-blue-400">{day.shortDay}</span>{' '}
                    <span className="font-bold text-slate-900 dark:text-white">{day.title}</span>
                    <span className="ml-2 text-[11px] text-slate-500 dark:text-slate-400">{day.focus}</span>
                  </div>
                  <span className="shrink-0 font-mono-num text-[11px] text-slate-500 dark:text-slate-400">
                    {day.isRecovery ? 'Rest' : `${day.exerciseIds.length} ex`}
                  </span>
                </div>
              ))}
            </div>
            <motion.button
              type="button"
              whileTap={{ scale: 0.97 }}
              transition={TACTILE_SPRING}
              onClick={() => {
                triggerGymHaptic('finish');
                onApplyWeeklyPlan(generatedPlan);
                setStatusMessage('Saved into your Workout routine tiles!');
                window.setTimeout(onClose, 500);
              }}
              className="mt-3 flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-blue-600 text-xs font-extrabold text-white hover:bg-blue-700"
            >
              <Check className="h-4 w-4" />
              <span>Save Routines to My Workout Tab</span>
            </motion.button>
          </div>
        )}
      </CollapsibleSection>

      {/* External ChatGPT Bridge: Copy History & Paste Back */}
      <div className="mt-4 grid grid-cols-1 gap-2 border-t border-slate-200 pt-4 sm:grid-cols-2 dark:border-slate-800">
        <motion.button
          type="button"
          whileTap={{ scale: 0.97 }}
          transition={TACTILE_SPRING}
          onClick={handleCopyPrompt}
          className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs font-semibold text-slate-800 hover:border-blue-400 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
        >
          {copied ? (
            <Check className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
          ) : (
            <ClipboardCopy className="h-4 w-4 text-blue-600 dark:text-blue-400" />
          )}
          <span>{copied ? 'Copied for ChatGPT!' : 'Copy My History for ChatGPT'}</span>
        </motion.button>
        <motion.button
          type="button"
          whileTap={{ scale: 0.97 }}
          transition={TACTILE_SPRING}
          onClick={() => setShowPasteImport((v) => !v)}
          className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs font-semibold text-slate-800 hover:border-blue-400 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
        >
          <Upload className="h-4 w-4 text-blue-600 dark:text-blue-400" />
          <span>Paste Plan from ChatGPT</span>
        </motion.button>
      </div>

      <CollapsibleSection open={showPasteImport}>
        <div className="mt-3 space-y-2 rounded-2xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-900">
          <textarea
            rows={3}
            value={pastePlanText}
            onChange={(e) => setPastePlanText(e.target.value)}
            placeholder="Paste the weekly workout plan ChatGPT wrote for you..."
            className="w-full rounded-xl border border-slate-200 bg-white p-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-white dark:placeholder:text-slate-500"
          />
          <motion.button
            type="button"
            whileTap={{ scale: 0.97 }}
            transition={TACTILE_SPRING}
            onClick={handleImportPastedChatGptPlan}
            className="min-h-[42px] w-full rounded-xl bg-blue-600 text-xs font-bold text-white hover:bg-blue-700"
          >
            Import into My Workout Routines
          </motion.button>
        </div>
      </CollapsibleSection>

      {statusMessage && (
        <p className="mt-3 rounded-xl border border-blue-200 bg-blue-50 px-3.5 py-2.5 text-xs text-blue-800 dark:border-blue-900/60 dark:bg-blue-950/40 dark:text-blue-200">
          {statusMessage}
        </p>
      )}
    </SwipeableSheet>
  );
};
