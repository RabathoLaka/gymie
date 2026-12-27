import React, { useEffect, useMemo, useState } from 'react';
import { motion } from 'motion/react';
import {
  Check,
  ChevronDown,
  ChevronRight,
  Flame,
  Minus,
  Pencil,
  Plus,
  Star,
  Utensils,
  X,
} from 'lucide-react';
import {
  scaleMealDetail,
  type MealDetailBlueprint,
  type MealIngredientCard,
} from '../utils/mealDetails';
import { triggerGymHaptic } from '../utils/mobileFloorControls';
import {
  PLAYFUL_SPRING,
  STAGGER_CONTAINER_VARIANTS,
  STAGGER_ITEM_VARIANTS,
  TACTILE_SPRING,
} from '../utils/screenTransitions';
import {
  AnimatedNumber,
  CollapsibleSection,
  SwipeableSheet,
} from './MotionPrimitives';

interface MealDetailSheetProps {
  detail: MealDetailBlueprint | null;
  onClose: () => void;
  canWrite: boolean;
  isFavourite?: boolean;
  onToggleFavourite?: (mealId: string) => void;
  onLogMeal: (payload: {
    name: string;
    source: string;
    calories: number;
    protein: number;
    carbs: number;
    fats: number;
    mealSlot: string;
  }, calculate?:boolean) => void;
}

const TONE_SWATCH: Record<
  MealIngredientCard['tone'],
  { bowlBg: string; dot: string; text: string }
> = {
  amber: {
    bowlBg: 'from-blue-100 to-sky-50 dark:from-blue-950/60 dark:to-sky-950/40',
    dot: 'bg-blue-600 dark:bg-blue-400',
    text: 'text-blue-700 dark:text-blue-300',
  },
  rose: {
    bowlBg: 'from-indigo-100 to-blue-50 dark:from-indigo-950/60 dark:to-blue-950/40',
    dot: 'bg-indigo-600 dark:bg-indigo-400',
    text: 'text-indigo-700 dark:text-indigo-300',
  },
  emerald: {
    bowlBg: 'from-sky-100 to-cyan-50 dark:from-sky-950/60 dark:to-cyan-950/40',
    dot: 'bg-sky-600 dark:bg-sky-400',
    text: 'text-sky-700 dark:text-sky-300',
  },
  sky: {
    bowlBg: 'from-blue-50 to-slate-100 dark:from-slate-800 dark:to-slate-900',
    dot: 'bg-blue-500 dark:bg-blue-400',
    text: 'text-blue-700 dark:text-blue-300',
  },
  violet: {
    bowlBg: 'from-violet-100 to-indigo-50 dark:from-violet-950/60 dark:to-indigo-950/40',
    dot: 'bg-violet-600 dark:bg-violet-400',
    text: 'text-violet-700 dark:text-violet-300',
  },
  lime: {
    bowlBg: 'from-emerald-100 to-sky-50 dark:from-emerald-950/60 dark:to-sky-950/40',
    dot: 'bg-emerald-600 dark:bg-emerald-400',
    text: 'text-emerald-700 dark:text-emerald-300',
  },
};

const SERVING_STEPS = [0.5, 1, 1.5, 2, 3, 4];

export const MealDetailSheet: React.FC<MealDetailSheetProps> = ({
  detail,
  onClose,
  canWrite,
  isFavourite = false,
  onToggleFavourite,
  onLogMeal,
}) => {
  const [servings, setServings] = useState(1);
  const [showMicros, setShowMicros] = useState(false);
  const [showSteps, setShowSteps] = useState(false);
  const [editing, setEditing] = useState(false);
  const [editKcal, setEditKcal] = useState('');
  const [editProtein, setEditProtein] = useState('');
  const [editCarbs, setEditCarbs] = useState('');
  const [editFats, setEditFats] = useState('');

  useEffect(() => {
    if (!detail) return;
    setServings(1);
    setShowMicros(false);
    setShowSteps(false);
    setEditing(false);
    setEditKcal(String(detail.baseCalories));
    setEditProtein(String(detail.baseProtein));
    setEditCarbs(String(detail.baseCarbs));
    setEditFats(String(detail.baseFats));
  }, [detail]);

  const scaled = useMemo(
    () => (detail ? scaleMealDetail(detail, servings) : null),
    [detail, servings],
  );

  const stepServings = (dir: -1 | 1) => {
    triggerGymHaptic('tap');
    const idx = SERVING_STEPS.findIndex((s) => s === servings);
    const currentIdx = idx === -1 ? 1 : idx;
    const nextIdx = Math.max(0, Math.min(SERVING_STEPS.length - 1, currentIdx + dir));
    setServings(SERVING_STEPS[nextIdx]);
  };

  const handleLog = (calculate=false) => {
    if (!detail || !scaled || !canWrite) return;
    triggerGymHaptic('set_complete');
    const finalCalories = editing ? Math.max(0, Math.round(editKcal.trim()==='' ? scaled.calories : Number(editKcal))) : scaled.calories;
    const finalProtein = editing ? Math.max(0, Math.round(editProtein.trim()==='' ? scaled.protein : Number(editProtein))) : scaled.protein;
    const finalCarbs = editing ? Math.max(0, Math.round(editCarbs.trim()==='' ? scaled.carbs : Number(editCarbs))) : scaled.carbs;
    const finalFats = editing ? Math.max(0, Math.round(editFats.trim()==='' ? scaled.fats : Number(editFats))) : scaled.fats;

    onLogMeal({
      name: servings === 1 ? detail.name : `${detail.name} (${servings}×)`,
      source: detail.brand,
      calories: finalCalories,
      protein: finalProtein,
      carbs: finalCarbs,
      fats: finalFats,
      mealSlot: detail.category,
    },calculate);
    onClose();
  };

  const activeCalories = scaled
    ? editing
      ? Math.max(0, Math.round(editKcal.trim()==='' ? scaled.calories : Number(editKcal)))
      : scaled.calories
    : 0;

  return (
    <SwipeableSheet
      open={Boolean(detail && scaled)}
      onClose={onClose}
      ariaLabel={detail?.name ?? 'Meal details'}
      testId="meal-detail-sheet"
      panelClassName="flex max-h-[92dvh] flex-col overflow-hidden rounded-t-[34px] border border-slate-200 bg-white text-slate-900 shadow-2xl sm:rounded-[34px] dark:border-slate-800 dark:bg-[#0F172A] dark:text-white"
    >
      {detail && scaled && (
        <>
          {/* Scrollable Body */}
          <div className="flex-1 overflow-y-auto overscroll-contain px-5 pt-3 pb-28 sm:pt-4">
            {/* Top Floating Action Bar (Edit + Favourite + Close) */}
            <div className="flex items-center justify-end gap-2">
              <div className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-50 p-1 dark:border-slate-700 dark:bg-slate-900">
                <motion.button
                  type="button"
                  whileTap={{ scale: 0.9 }}
                  transition={TACTILE_SPRING}
                  onClick={() => {
                    triggerGymHaptic('tap');
                    setEditing((v) => !v);
                  }}
                  aria-label="Edit meal macros"
                  className={`flex h-9 w-9 items-center justify-center rounded-full transition-colors ${
                    editing
                      ? 'bg-blue-600 text-white'
                      : 'text-slate-700 hover:bg-slate-200/70 dark:text-slate-200 dark:hover:bg-slate-800'
                  }`}
                >
                  <Pencil className="h-4 w-4" />
                </motion.button>
                <motion.button
                  type="button"
                  whileTap={{ scale: 0.85 }}
                  transition={PLAYFUL_SPRING}
                  onClick={() => {
                    triggerGymHaptic('tap');
                    onToggleFavourite?.(detail.id);
                  }}
                  aria-label="Favourite meal"
                  className="flex h-9 w-9 items-center justify-center rounded-full text-slate-700 hover:bg-slate-200/70 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  <motion.span
                    key={String(isFavourite)}
                    initial={{ scale: 0.6, rotate: -22 }}
                    animate={{ scale: 1, rotate: 0 }}
                    transition={PLAYFUL_SPRING}
                    className="flex items-center justify-center"
                  >
                    <Star
                      className={`h-4 w-4 ${
                        isFavourite
                          ? 'fill-blue-600 text-blue-600 dark:fill-blue-400 dark:text-blue-400'
                          : 'text-slate-500 dark:text-slate-400'
                      }`}
                    />
                  </motion.span>
                </motion.button>
              </div>
              <motion.button
                type="button"
                whileTap={{ scale: 0.9 }}
                transition={TACTILE_SPRING}
                onClick={onClose}
                aria-label="Close meal details"
                className="flex h-11 w-11 items-center justify-center rounded-full border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-white dark:hover:bg-slate-800"
              >
                <X className="h-5 w-5" />
              </motion.button>
            </div>

            {/* Hero Dish Plate with Spring Rotation & Lift */}
            <div className="mt-2 flex justify-center">
              <motion.div
                initial={{ opacity: 0, scale: 0.82, rotate: -7 }}
                animate={{ opacity: 1, scale: 1, rotate: 0 }}
                transition={PLAYFUL_SPRING}
                className="relative flex h-44 w-44 items-center justify-center overflow-hidden rounded-full border-4 border-blue-100 bg-slate-100 shadow-[0_18px_40px_rgba(37,99,235,0.16)] dark:border-slate-800 dark:bg-slate-900 dark:shadow-[0_20px_42px_rgba(0,0,0,0.55)]"
              >
                {detail.imageUrl ? (
                  <img
                    src={detail.imageUrl}
                    alt={detail.name}
                    referrerPolicy="no-referrer"
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <div className="flex flex-col items-center justify-center p-4 text-center">
                    <Utensils className="h-10 w-10 text-blue-600 dark:text-blue-400" />
                    <span className="mt-2 font-mono-num text-xs font-bold text-slate-600 dark:text-slate-300">
                      <AnimatedNumber value={scaled.calories} suffix=" kcal" />
                    </span>
                  </div>
                )}
              </motion.div>
            </div>

            {/* Dish Title + Compact Metadata */}
            <div className="mt-5">
              <h2 className="font-display text-2xl font-black tracking-tight text-slate-950 dark:text-white">
                {detail.name}
              </h2>
              <p className="mt-1 font-mono-num text-xs font-semibold text-slate-500 dark:text-slate-400">
                {detail.prepMinutes} min · <AnimatedNumber value={scaled.calories} suffix=" kcal" /> · {detail.priceTier}
              </p>
            </div>

            {/* Coloured-Dot Macro Capsule Chips with Rolling Numbers */}
            <div className="mt-4 flex flex-wrap gap-2">
              <span className="inline-flex items-center gap-2 rounded-full border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs font-bold text-slate-900 dark:border-slate-800 dark:bg-slate-900 dark:text-white">
                <span className="h-2 w-2 rounded-full bg-blue-600" />
                <AnimatedNumber value={scaled.calories} className="font-mono-num" />
                <span className="font-medium text-slate-500 dark:text-slate-400">kcal</span>
              </span>
              <span className="inline-flex items-center gap-2 rounded-full border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs font-bold text-slate-900 dark:border-slate-800 dark:bg-slate-900 dark:text-white">
                <span className="h-2 w-2 rounded-full bg-indigo-600" />
                <AnimatedNumber value={scaled.protein} suffix=" g" className="font-mono-num" />
                <span className="font-medium text-slate-500 dark:text-slate-400">Protein</span>
              </span>
              <span className="inline-flex items-center gap-2 rounded-full border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs font-bold text-slate-900 dark:border-slate-800 dark:bg-slate-900 dark:text-white">
                <span className="h-2 w-2 rounded-full bg-violet-500" />
                <AnimatedNumber value={scaled.carbs} suffix=" g" className="font-mono-num" />
                <span className="font-medium text-slate-500 dark:text-slate-400">Carbs</span>
              </span>
              <span className="inline-flex items-center gap-2 rounded-full border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs font-bold text-slate-900 dark:border-slate-800 dark:bg-slate-900 dark:text-white">
                <span className="h-2 w-2 rounded-full bg-sky-500" />
                <AnimatedNumber value={scaled.fats} suffix=" g" className="font-mono-num" />
                <span className="font-medium text-slate-500 dark:text-slate-400">Fat</span>
              </span>
              <motion.button
                type="button"
                whileTap={{ scale: 0.95 }}
                transition={TACTILE_SPRING}
                onClick={() => setShowMicros((v) => !v)}
                className="inline-flex items-center gap-1.5 rounded-full border border-blue-200 bg-blue-50 px-3.5 py-2 text-xs font-bold text-blue-700 hover:bg-blue-100 dark:border-blue-900/60 dark:bg-blue-950/40 dark:text-blue-300"
              >
                <span className="h-2 w-2 rounded-full bg-emerald-500" />
                <span>Micronutrients</span>
                {showMicros ? (
                  <ChevronDown className="h-3.5 w-3.5" />
                ) : (
                  <ChevronRight className="h-3.5 w-3.5" />
                )}
              </motion.button>
            </div>

            <button type="button" className="min-h-11 font-semibold underline" disabled={!canWrite} onClick={()=>handleLog(true)}>Adjust ingredients or plan</button>
            {/* Smooth Collapsible Micronutrients Drawer */}
            <CollapsibleSection open={showMicros}>
              <div className="mt-3 grid grid-cols-2 gap-2 rounded-2xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-900/70">
                <p className="col-span-2 text-sm">Check the package label. Add fibre under Food → Calculator.</p>
                {detail.micronutrients.map((micro) => (
                  <div
                    key={micro.label}
                    className="rounded-xl border border-slate-200/80 bg-white px-3 py-2 dark:border-slate-800 dark:bg-slate-950/70"
                  >
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="font-semibold text-slate-600 dark:text-slate-300">{micro.label}</span>
                      <span className="font-mono-num font-bold text-blue-600 dark:text-blue-400">
                        {micro.dailyPct==null?null:micro.dailyPct+'%'}
                      </span>
                    </div>
                    <p className="mt-0.5 font-mono-num text-xs font-bold text-slate-900 dark:text-white">
                      {micro.amount}
                    </p>
                  </div>
                ))}
              </div>
            </CollapsibleSection>

            {/* Smooth Collapsible Inline Macro Edit Mode */}
            <CollapsibleSection open={editing}>
              <div className="mt-3 grid grid-cols-4 gap-2 rounded-2xl border border-blue-200 bg-blue-50/70 p-3 dark:border-blue-900/60 dark:bg-blue-950/30">
                {[
                  { label: 'kcal', val: editKcal, set: setEditKcal },
                  { label: 'P (g)', val: editProtein, set: setEditProtein },
                  { label: 'C (g)', val: editCarbs, set: setEditCarbs },
                  { label: 'F (g)', val: editFats, set: setEditFats },
                ].map((f) => (
                  <div key={f.label}>
                    <label className="block text-[10px] font-bold text-slate-600 uppercase dark:text-slate-300">
                      {f.label}
                    </label>
                    <input
                      type="number"
                      inputMode="numeric"
                      value={f.val}
                      onChange={(e) => f.set(e.target.value)}
                      className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-2 py-1.5 font-mono-num text-xs font-bold text-slate-900 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                    />
                  </div>
                ))}
              </div>
            </CollapsibleSection>

            {/* Adapted For You Personalisation Note */}
            <p className="mt-4 rounded-2xl border border-blue-100 bg-blue-50/60 px-3.5 py-2.5 text-xs font-semibold leading-relaxed text-blue-700 dark:border-blue-900/50 dark:bg-blue-950/30 dark:text-blue-300">
              {detail.adaptedNote}
            </p>

            {/* Ingredients Header + Serving Stepper (- For 1 +) */}
            <div className="mt-6 flex items-center justify-between gap-3">
              <h3 className="font-display text-lg font-extrabold text-slate-950 dark:text-white">
                Ingredients
              </h3>
              <div className="flex items-center gap-3">
                <motion.button
                  type="button"
                  whileTap={{ scale: 0.88 }}
                  transition={TACTILE_SPRING}
                  onClick={() => stepServings(-1)}
                  disabled={servings <= SERVING_STEPS[0]}
                  aria-label="Decrease servings"
                  className="flex h-10 w-10 items-center justify-center rounded-full border border-slate-200 bg-slate-50 text-slate-800 hover:border-blue-400 disabled:opacity-35 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                >
                  <Minus className="h-4 w-4" />
                </motion.button>
                <motion.span
                  key={servings}
                  initial={{ scale: 0.86, opacity: 0.6 }}
                  animate={{ scale: 1, opacity: 1 }}
                  transition={PLAYFUL_SPRING}
                  data-testid="serving-count-label"
                  className="min-w-[46px] text-center font-mono-num text-sm font-extrabold text-slate-900 dark:text-white"
                >
                  For {servings}
                </motion.span>
                <motion.button
                  type="button"
                  whileTap={{ scale: 0.88 }}
                  transition={TACTILE_SPRING}
                  onClick={() => stepServings(1)}
                  disabled={servings >= SERVING_STEPS[SERVING_STEPS.length - 1]}
                  aria-label="Increase servings"
                  className="flex h-10 w-10 items-center justify-center rounded-full border border-slate-200 bg-slate-50 text-slate-800 hover:border-blue-400 disabled:opacity-35 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                >
                  <Plus className="h-4 w-4" />
                </motion.button>
              </div>
            </div>

            {/* Staggered Horizontal Rounded-Square Ingredient Holder Cards */}
            <motion.div
              data-testid="ingredient-holder-cards"
              variants={STAGGER_CONTAINER_VARIANTS}
              initial="hidden"
              animate="visible"
              className="mt-3.5 flex gap-3 overflow-x-auto pb-2 no-scrollbar"
            >
              {scaled.ingredients.map((ing) => {
                const swatch = TONE_SWATCH[ing.tone];
                return (
                  <motion.div
                    key={ing.id}
                    variants={STAGGER_ITEM_VARIANTS}
                    whileHover={{ y: -3 }}
                    transition={TACTILE_SPRING}
                    className="flex w-[112px] shrink-0 flex-col items-center justify-between rounded-[24px] border border-slate-200 bg-slate-50 p-3 text-center dark:border-slate-800 dark:bg-slate-900/80"
                  >
                    <div
                      className={`flex h-14 w-14 flex-col items-center justify-center rounded-full border border-blue-200/60 bg-gradient-to-br dark:border-slate-700 ${swatch.bowlBg}`}
                    >
                      <span className={`h-2.5 w-2.5 rounded-full ${swatch.dot}`} />
                      <span className={`mt-1 text-[9px] font-extrabold uppercase tracking-wider ${swatch.text}`}>
                        {ing.shortTag}
                      </span>
                    </div>
                    <p className="mt-2.5 line-clamp-2 text-[11px] font-semibold leading-tight text-slate-700 dark:text-slate-200">
                      {ing.name}
                    </p>
                    <p className="mt-1.5 font-mono-num text-sm font-extrabold text-slate-950 dark:text-white">
                      {ing.displayAmount}
                    </p>
                  </motion.div>
                );
              })}
            </motion.div>

            {/* Smooth Collapsible Prep Steps Toggle */}
            <div className="mt-4">
              <motion.button
                type="button"
                whileTap={{ scale: 0.985 }}
                transition={TACTILE_SPRING}
                onClick={() => setShowSteps((v) => !v)}
                className="flex w-full items-center justify-between rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-xs font-bold text-slate-800 hover:border-blue-300 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200"
              >
                <span className="inline-flex items-center gap-2">
                  <Flame className="h-4 w-4 text-blue-600 dark:text-blue-400" />
                  <span>Quick prep method ({detail.steps.length} steps)</span>
                </span>
                {showSteps ? (
                  <ChevronDown className="h-4 w-4" />
                ) : (
                  <ChevronRight className="h-4 w-4" />
                )}
              </motion.button>
              <CollapsibleSection open={showSteps}>
                <ol className="mt-2 space-y-2 rounded-2xl border border-slate-200 bg-slate-50/70 p-3.5 text-xs leading-relaxed text-slate-700 dark:border-slate-800 dark:bg-slate-900/70 dark:text-slate-300">
                  {detail.steps.map((s, idx) => (
                    <li key={idx} className="flex gap-2.5">
                      <span className="font-mono-num font-extrabold text-blue-600 dark:text-blue-400">
                        {idx + 1}.
                      </span>
                      <span>{s}</span>
                    </li>
                  ))}
                </ol>
              </CollapsibleSection>
            </div>
          </div>

          {/* Pinned Bottom Full-Width Royal Blue CTA Pill */}
          <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-white via-white/95 to-transparent px-5 pt-4 pb-[calc(1rem+env(safe-area-inset-bottom,0px))] dark:from-[#0F172A] dark:via-[#0F172A]/95">
            <motion.button
              type="button"
              disabled={!canWrite}
              whileHover={{ scale: 1.01 }}
              whileTap={{ scale: 0.97 }}
              transition={TACTILE_SPRING}
              onClick={()=>handleLog()}
              className="flex min-h-[54px] w-full items-center justify-center gap-2 rounded-full bg-blue-600 text-sm font-black text-white shadow-[0_12px_28px_rgba(37,99,235,0.32)] transition-colors hover:bg-blue-700 disabled:opacity-50"
            >
              <Check className="h-5 w-5 stroke-[2.75]" />
              <span>
                Log Meal · <AnimatedNumber value={activeCalories} suffix=" kcal" />
              </span>
            </motion.button>
          </div>
        </>
      )}
    </SwipeableSheet>
  );
};
