import React, { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Calculator, CheckCircle2, Plus, Scale, Sparkles, Trash2, X } from 'lucide-react';
import type { HouseholdProfile, LoggedMeal, MealIngredientEntry } from '../types/gymie';
import {
  assessMealGoalFit,
  calculateIngredientsTotals,
  COMMON_INGREDIENT_DATABASE,
} from '../utils/userEnergyModel';
import { PORTION_MULTIPLIERS } from '../utils/tenaxAnalytics';

import {getLocalIsoDate} from '../utils/workoutSession';

interface MealCalculatorSheetProps {
  loggedMeals: LoggedMeal[];
  onPlan:(row:Omit<LoggedMeal,'id'>,previous?:string)=>boolean;
  open: boolean;
  profile: HouseholdProfile;
  editingMeal: LoggedMeal | null;
  todayConsumed: { calories: number; protein: number; carbs: number; fats: number; fibre: number };
  trainedToday: boolean;
  canWrite: boolean;
  onClose: () => void;
  onSaveMeal: (meal: Omit<LoggedMeal, 'id'>, replaceMealId?: string) => void;
}

const FIT_BADGE_STYLES: Record<string, string> = {
  'Excellent fit':
    'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200',
  'Good fit':
    'border-blue-200 bg-blue-50 text-blue-800 dark:border-blue-800 dark:bg-blue-950/40 dark:text-blue-200',
  'Partial fit':
    'border-sky-200 bg-sky-50 text-sky-800 dark:border-sky-800 dark:bg-sky-950/40 dark:text-sky-200',
  'Needs adjustment':
    'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200',
  'Outside target':
    'border-slate-300 bg-slate-100 text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200',
};

function createStarterIngredients(): MealIngredientEntry[] {
  const chicken = COMMON_INGREDIENT_DATABASE[0];
  const rice = COMMON_INGREDIENT_DATABASE[2];
  const broccoli = COMMON_INGREDIENT_DATABASE[7];
  return [
    {
      id: 'ing-1',
      name: chicken.name,
      grams: 150,
      caloriesPer100g: chicken.caloriesPer100g,
      proteinPer100g: chicken.proteinPer100g,
      carbsPer100g: chicken.carbsPer100g,
      fatsPer100g: chicken.fatsPer100g,
      fibrePer100g: chicken.fibrePer100g,
    },
    {
      id: 'ing-2',
      name: rice.name,
      grams: 180,
      caloriesPer100g: rice.caloriesPer100g,
      proteinPer100g: rice.proteinPer100g,
      carbsPer100g: rice.carbsPer100g,
      fatsPer100g: rice.fatsPer100g,
      fibrePer100g: rice.fibrePer100g,
    },
    {
      id: 'ing-3',
      name: broccoli.name,
      grams: 100,
      caloriesPer100g: broccoli.caloriesPer100g,
      proteinPer100g: broccoli.proteinPer100g,
      carbsPer100g: broccoli.carbsPer100g,
      fatsPer100g: broccoli.fatsPer100g,
      fibrePer100g: broccoli.fibrePer100g,
    },
  ];
}

export const MealCalculatorSheet: React.FC<MealCalculatorSheetProps> = ({
  open,
  profile,
  editingMeal,
  todayConsumed,
  trainedToday,
  canWrite,
  onClose,
  onSaveMeal, loggedMeals, onPlan,
}) => {
  const [missingFibreId, setMissingFibreId] = useState<string | null>(null);
  const [planDate,setPlanDate]=useState(getLocalIsoDate());
  const planMode=editingMeal?.id.startsWith('plan-');
  const [mealName, setMealName] = useState('');
  const [mealSlot, setMealSlot] = useState('Lunch');
  const [servingMultiplier, setServingMultiplier] = useState(1);
  const [ingredients, setIngredients] = useState<MealIngredientEntry[]>(createStarterIngredients);
  const [searchQuery, setSearchQuery] = useState('');

  // Custom ingredient quick inputs
  const [customName, setCustomName] = useState('');
  const [customGrams, setCustomGrams] = useState('100');
  const [customKcal, setCustomKcal] = useState('');
  const [customProtein, setCustomProtein] = useState('');
  const [customCarbs, setCustomCarbs] = useState('');
  const [customFats, setCustomFats] = useState('');
  const [customFibre, setCustomFibre] = useState('');

  useEffect(() => {
    if (!open) return;
    const unknownBase = editingMeal?.ingredients?.find(i=>['edit-base','scan','scan-ml'].includes(i.id));
    setMissingFibreId(editingMeal && editingMeal.fibre == null ? unknownBase?.id ?? 'edit-base' : null);
    setPlanDate(editingMeal?.loggedDate||getLocalIsoDate());
    if (editingMeal) {
      setMealName(editingMeal.name);
      setMealSlot(editingMeal.mealSlot || 'Meal');
      setServingMultiplier(1);
      if (editingMeal.ingredients && editingMeal.ingredients.length > 0) {
        setIngredients(editingMeal.ingredients.map((i) => ({ ...i })));
      } else {
        setIngredients([
          {
            id: 'edit-base',
            name: editingMeal.name,
            grams: 100,
            caloriesPer100g: editingMeal.calories,
            proteinPer100g: editingMeal.protein,
            carbsPer100g: editingMeal.carbs,
            fatsPer100g: editingMeal.fats,
            fibrePer100g: editingMeal.fibre ?? 0,
          },
        ]);
      }
    } else {
      setMealName('');
      setMealSlot('Lunch');
      setServingMultiplier(1);
      setIngredients([]);
    }
    setSearchQuery('');
  }, [open, editingMeal]);

  const totals = useMemo(
    () => calculateIngredientsTotals(ingredients, servingMultiplier),
    [ingredients, servingMultiplier],
  );

  const missingFibre = ingredients.some(i=>i.id===missingFibreId && i.grams>0);
  const hasMixedUnits = ingredients.some(i=>i.id==='edit-base'||i.id==='scan-ml');
  const consumed=loggedMeals.filter(m=>m.loggedDate===planDate&&m.id!==editingMeal?.id).reduce((n,m)=>n+m.calories,0);
  const goalFit = useMemo(
    () =>
      assessMealGoalFit({
        meal: totals,
        profile,
        consumedTodayKcal: consumed,
        trainedToday:trainedToday && planDate===getLocalIsoDate(),
      }),
    [totals, profile, consumed, trainedToday, planDate],
  );

  const matchingDatabase = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return COMMON_INGREDIENT_DATABASE.slice(0, 6);
    return COMMON_INGREDIENT_DATABASE.filter((item) => item.name.toLowerCase().includes(q));
  }, [searchQuery]);

  const addPresetIngredient = (item: (typeof COMMON_INGREDIENT_DATABASE)[number]) => {
    setIngredients((prev) => [
      ...prev,
      {
        id: `ing-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        name: item.name,
        grams: item.defaultGrams,
        caloriesPer100g: item.caloriesPer100g,
        proteinPer100g: item.proteinPer100g,
        carbsPer100g: item.carbsPer100g,
        fatsPer100g: item.fatsPer100g,
        fibrePer100g: item.fibrePer100g,
      },
    ]);
  };

  const addCustomIngredient = () => {
    if (!customName.trim() || ![customGrams,customKcal,customProtein,customCarbs,customFats,customFibre].every(v=>v.trim()!==''&&Number.isFinite(Number(v))&&Number(v)>=0&&Number(v)<=2000)||Number(customGrams)===0){window.alert('Enter an ingredient, its weight and all nutrient values per 100 g. Use 0 for a confirmed zero.');return}
    const grams = Math.max(1, Number(customGrams) || 100);
    setIngredients((prev) => [
      ...prev,
      {
        id: `custom-${Date.now()}`,
        name: customName.trim(),
        grams,
        caloriesPer100g: Math.max(0, Number(customKcal) || 0),
        proteinPer100g: Math.max(0, Number(customProtein) || 0),
        carbsPer100g: Math.max(0, Number(customCarbs) || 0),
        fatsPer100g: Math.max(0, Number(customFats) || 0),
        fibrePer100g: Math.max(0, Number(customFibre) || 0),
      },
    ]);
    setCustomName('');
  };

  const updateIngredientGrams = (id: string, grams: number) => {
    setIngredients((prev) =>
      prev.map((item) => (item.id === id ? { ...item, grams: Math.max(0, Math.min(2000, grams)) } : item)),
    );
  };

  const removeIngredient = (id: string) => {
    setIngredients((prev) => prev.filter((item) => item.id !== id));
  };

  const handleSave = (plan:boolean) => {
    if (!canWrite || totals.calories <= 0) return;
    if(plan&&!planDate)return;
    const row:Omit<LoggedMeal,'id'>={
        profileKey: profile.profileKey,
        name: mealName.trim() || 'Calculated Meal',
        source: editingMeal?.source || 'Ingredient Calculator',
        calories: totals.calories,
        protein: totals.protein,
        carbs: totals.carbs,
        fats: totals.fats,
        fibre: missingFibre ? undefined : totals.fibre,
        mealSlot,
        goalFitLabel: missingFibre ? undefined : goalFit.level,
        ingredients: ingredients.map((i) => ({
          ...i,
          grams: i.grams * servingMultiplier,
        })),
        loggedDate: plan?planDate:editingMeal?.loggedDate||getLocalIsoDate(),
        loggedAtIso: plan?undefined:editingMeal?.loggedAtIso||new Date().toISOString(),
    };
    if(plan){if(!onPlan(row,editingMeal?.id))return}
    else onSaveMeal(row,editingMeal?.id||undefined);
    onClose();
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          role="dialog"
          aria-modal="true"
          aria-label="Interactive calorie and ingredient calculator"
          className="fixed inset-0 z-[75] flex items-end justify-center bg-slate-950/75 p-0 backdrop-blur-sm sm:items-center sm:p-4"
        >
          <motion.div
            initial={{ y: 36, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: 36, opacity: 0 }}
            className="flex max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden rounded-t-3xl border border-slate-200 bg-white shadow-2xl sm:rounded-3xl dark:border-slate-800 dark:bg-[#111827]"
          >
            {/* Header */}
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4 dark:border-slate-800">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-50 text-blue-600 dark:bg-blue-950/50 dark:text-blue-400">
                  <Calculator className="h-5 w-5" />
                </div>
                <div>
                  <h2 className="font-display text-base font-extrabold text-slate-900 dark:text-white">
                    {editingMeal ? 'Edit & Recalculate Meal' : 'Real-Time Calorie & Ingredient Calculator'}
                  </h2>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Adjust ingredients or portions to see instant macro, fibre &amp; goal-fit updates
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close calculator"
                className="flex h-9 w-9 items-center justify-center rounded-full border border-slate-200 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Scrollable Body */}
            <div className="flex-1 space-y-5 overflow-y-auto p-5">
              {/* Meal Title & Slot */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div className="sm:col-span-2">
                  <label htmlFor="calc-meal-name" className="block text-xs font-semibold text-slate-600 dark:text-slate-400">
                    Meal name
                  </label>
                  <input
                    id="calc-meal-name"
                    type="text"
                    value={mealName}
                    onChange={(e) => setMealName(e.target.value)}
                    className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 text-sm font-semibold text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label htmlFor="calc-meal-slot" className="block text-xs font-semibold text-slate-600 dark:text-slate-400">
                    Meal slot
                  </label>
                  <select
                    id="calc-meal-slot"
                    value={mealSlot}
                    onChange={(e) => setMealSlot(e.target.value)}
                    className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                  >
                    {!['Breakfast','Lunch','Dinner','Snack','Pre / Post-Workout'].includes(mealSlot)&&<option value={mealSlot}>{mealSlot}</option>}
                    <option value="Breakfast">Breakfast</option>
                    <option value="Lunch">Lunch</option>
                    <option value="Dinner">Dinner</option>
                    <option value="Snack">Snack</option>
                    <option value="Pre / Post-Workout">Pre / Post-Workout</option>
                  </select>
                </div>
              </div>

              {/* Live Totals & Non-Moralising Goal-Fit Assessment */}
              <div aria-live="polite" className="rounded-2xl border border-slate-200 bg-slate-50/80 p-4 dark:border-slate-800 dark:bg-slate-900/70">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Scale className="h-4 w-4 text-blue-600 dark:text-blue-400" />
                    <span className="font-mono-num text-xl font-black text-slate-900 dark:text-white">
                      {totals.calories} kcal
                    </span>
                    <span className="text-xs text-slate-500 dark:text-slate-400">
                      ({!hasMixedUnits && totals.totalGrams+' g · '} {goalFit.pctOfDailyCalories}% of daily target)
                    </span>
                  </div>
                  <span
                    className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-bold ${
                      FIT_BADGE_STYLES[goalFit.level] || FIT_BADGE_STYLES['Good fit']
                    }`}
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    <span>{!totals.calories?'Add ingredients':missingFibre?'Incomplete label':goalFit.level}</span>
                  </span>
                </div>

                <div className="mt-3 grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {[
                    { label: 'Protein', val: `${totals.protein} g`, pct: `${goalFit.pctOfDailyProtein}% daily` },
                    { label: 'Carbs', val: `${totals.carbs} g`, pct: `Target ${profile.targetCarbs}g` },
                    { label: 'Fat', val: `${totals.fats} g`, pct: `Target ${profile.targetFats}g` },
                    { label: 'Fibre', val: missingFibre?'Unknown': `${totals.fibre} g`, pct: `Target ${profile.targetFibre ?? 30}g` },
                  ].map((m) => (
                    <div
                      key={m.label}
                      className="rounded-xl border border-slate-200 bg-white p-2.5 text-center dark:border-slate-800 dark:bg-slate-950"
                    >
                      <p className="text-[10px] font-bold tracking-wider text-slate-500 uppercase dark:text-slate-400">
                        {m.label}
                      </p>
                      <p className="mt-0.5 font-mono-num text-sm font-extrabold text-slate-900 dark:text-white">
                        {m.val}
                      </p>
                      <p className="text-[10px] text-slate-400">{m.pct}</p>
                    </div>
                  ))}
                </div>

                <p className="mt-3 text-xs leading-relaxed text-slate-700 dark:text-slate-300">
                  {!totals.calories?'Add a food to assess this meal.':missingFibre?'Enter the fibre value from your label under Correct nutrition values to assess the meal.':goalFit.summary}
                </p>
                {!missingFibre && totals.calories>0 && goalFit.suggestions.length > 0 && (
                  <ul className="mt-2 space-y-1 text-[11px] text-slate-600 dark:text-slate-400">
                    {goalFit.suggestions.map((tip) => (
                      <li key={tip} className="flex items-start gap-1.5">
                        <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-blue-600 dark:text-blue-400" />
                        <span>{tip}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <p className="text-sm">Meal reference · {Math.round(profile.targetCalories*.32)} kcal · {Math.round(profile.targetProtein*.3)} g protein · {Math.round((profile.targetFibre??30)*.25)} g fibre. Already logged {consumed} kcal.</p>
              <p className="text-xs">Carbohydrate and fat amounts are meal estimates. Compare them with your daily targets above. Try a smaller portion or adjust individual ingredients.</p>
              {(!editingMeal?.id||planMode)&&<div className="flex flex-wrap gap-2 items-end">
                <label className="text-sm">Plan date<input type="date" className="block min-h-11 rounded-xl p-2 bg-slate-100 dark:bg-slate-900" value={planDate} onChange={e=>setPlanDate(e.target.value)}/></label>
                {!planMode&&<button className="min-h-11 px-3 rounded-xl font-bold bg-blue-100 text-blue-900" type="button" disabled={!canWrite||!planDate||!totals.calories} onClick={()=>handleSave(true)}>Save to plan</button>}
              </div>}
              {/* Serving Multiplier */}
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200 bg-white px-4 py-2.5 dark:border-slate-800 dark:bg-slate-950">
                <span className="text-xs font-bold text-slate-700 dark:text-slate-300">Serving size multiplier</span>
                <div className="flex flex-wrap gap-1.5" role="group" aria-label="Meal serving multiplier">
                  {PORTION_MULTIPLIERS.map((p) => (
                    <button
                      key={p.label}
                      type="button"
                      onClick={() => setServingMultiplier(p.value)}
                      className={`min-h-[36px] min-w-[42px] rounded-xl font-mono-num text-xs font-bold ${
                        servingMultiplier === p.value
                          ? 'bg-blue-600 text-white'
                          : 'border border-slate-200 bg-slate-50 text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                      }`}
                    >
                      {p.label}×
                    </button>
                  ))}
                </div>
              </div>

              {/* Current Ingredients List */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-bold tracking-wider text-slate-500 uppercase dark:text-slate-400">
                    Ingredients ({ingredients.length})
                  </h3>
                  <span className="text-[11px] text-slate-400">Edit grams to recalculate live</span>
                </div>
                {ingredients.length === 0 ? (
                  <button className="min-h-11 w-full rounded-xl p-3 font-bold bg-blue-50 text-blue-800" type="button" onClick={()=>{setIngredients(createStarterIngredients());setMealName('Training bowl')}}>Start from the training bowl recipe</button>

                ) : (
                  <ul className="divide-y divide-slate-100 rounded-2xl border border-slate-200 bg-white px-3.5 dark:divide-slate-800 dark:border-slate-800 dark:bg-slate-950">
                    {ingredients.map((ing) => {
                      const unit = ing.id==='edit-base' ? '% of serving' : ing.id==='scan-ml' ? 'ml' : 'g';
                      const ratio = (ing.grams * servingMultiplier) / 100;
                      const kcal = Math.round(ing.caloriesPer100g * ratio);
                      const pro = Math.round(ing.proteinPer100g * ratio);
                      const fib = Math.round(ing.fibrePer100g * ratio);
                      return (
                        <li key={ing.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-xs font-bold text-slate-900 dark:text-white">{ing.name}</p>
                            <p className="font-mono-num text-[11px] text-slate-500 dark:text-slate-400">
                              {kcal} kcal · P {pro}g · Fibre {ing.id===missingFibreId?'unknown':fib+'g'}
                            </p>
                          </div>
                          <div className="flex items-center gap-2">
                            <label htmlFor={`grams-${ing.id}`} className="sr-only">
                              {ing.name} ({unit})
                            </label>
                            <input
                              id={`grams-${ing.id}`}
                              type="number"
                              min={0}
                              max={2000}
                              inputMode="numeric"
                              value={ing.grams}
                              onChange={(e) => updateIngredientGrams(ing.id, Number(e.target.value) || 0)}
                              className="h-9 w-20 rounded-xl border border-slate-200 bg-slate-50 px-2.5 text-right font-mono-num text-xs font-bold text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                            />
                            <span className="text-xs text-slate-500">{unit}</span>
                            <button
                              type="button"
                              onClick={() => removeIngredient(ing.id)}
                              aria-label={`Remove ${ing.name}`}
                              className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/40"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                          <details className="w-full">
                            <summary className="cursor-pointer min-h-11 pt-2 text-sm">Correct nutrition values</summary>
                            <div className="grid grid-cols-2 gap-2">
                              {(['caloriesPer100g','proteinPer100g','carbsPer100g','fatsPer100g','fibrePer100g'] as const).map(k=><label key={k} className="text-xs">{k.replace('Per100g', ing.id==='edit-base'?' per serving':' per 100 '+unit)}
                                <input type="number" aria-label={ing.name+' '+k} min="0" max="2000" step="any" className="w-full rounded-lg min-h-11 p-2 bg-slate-100 dark:bg-slate-900" value={k==='fibrePer100g'&&ing.id===missingFibreId?'':ing[k]} placeholder="Unknown" onFocus={e=>e.target.select()} onChange={e=>{if(k==='fibrePer100g' && ing.id===missingFibreId && e.target.value!=='')setMissingFibreId(null);const v=Math.min(2000,Math.max(0,Number(e.target.value)));setIngredients(prev=>prev.map(x=>x.id===ing.id?{...x,[k]:v}:x))}}/>
                              </label>)}
                            </div>
                          </details>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>

              {/* Add Ingredient from FoodData Reference */}
              <div className="space-y-2.5">
                <label htmlFor="calc-ing-search" className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                  Add ingredient from reference database
                </label>
                <input
                  id="calc-ing-search"
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search chicken, oats, rice, avocado, broccoli, salmon..."
                  className="min-h-[42px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                />
                <div className="flex flex-wrap gap-1.5">
                  {matchingDatabase.map((item) => (
                    <button
                      key={item.name}
                      type="button"
                      onClick={() => addPresetIngredient(item)}
                      className="inline-flex min-h-[36px] items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 text-[11px] font-semibold text-slate-700 hover:border-blue-400 hover:text-blue-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                    >
                      <Plus className="h-3 w-3" />
                      <span>{item.name}</span>
                    </button>
                  ))}
                </div>
              </div>

              {/* Custom Ingredient Row */}
              <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-2.5 dark:border-slate-800 dark:bg-slate-900/50">
                <p className="text-xs font-bold text-slate-700 dark:text-slate-300">
                  Add custom ingredient (per 100g)
                </p>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                  <input
                    type="text"
                    value={customName}
                    onChange={(e) => setCustomName(e.target.value)}
                    placeholder="Ingredient name"
                    className="col-span-2 min-h-[38px] rounded-xl border border-slate-200 bg-white px-3 text-xs text-slate-900 sm:col-span-2 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                  />
                  <input
                    type="number"
                    value={customGrams}
                    onChange={(e) => setCustomGrams(e.target.value)}
                    placeholder="Grams"
                    aria-label="Portion grams"
                    className="min-h-[38px] rounded-xl border border-slate-200 bg-white px-3 font-mono-num text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                  />
                  <input
                    type="number"
                    value={customKcal}
                    onChange={(e) => setCustomKcal(e.target.value)}
                    placeholder="kcal/100g"
                    aria-label="Calories per 100 grams"
                    className="min-h-[38px] rounded-xl border border-slate-200 bg-white px-3 font-mono-num text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                  />
                  <input
                    type="number"
                    value={customProtein}
                    onChange={(e) => setCustomProtein(e.target.value)}
                    placeholder="Protein/100g"
                    aria-label="Protein per 100 grams"
                    className="min-h-[38px] rounded-xl border border-slate-200 bg-white px-3 font-mono-num text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                  />
                  <input
                    type="number"
                    value={customFibre}
                    onChange={(e) => setCustomFibre(e.target.value)}
                    placeholder="Fibre/100g"
                    aria-label="Fibre per 100 grams"
                    className="min-h-[38px] rounded-xl border border-slate-200 bg-white px-3 font-mono-num text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                  />
                  <input
                    type="number"
                    value={customCarbs}
                    onChange={(e) => setCustomCarbs(e.target.value)}
                    placeholder="Carbs/100g"
                    aria-label="Carbs per 100 grams"
                    className="min-h-[38px] rounded-xl border border-slate-200 bg-white px-3 font-mono-num text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                  />
                  <input
                    type="number"
                    value={customFats}
                    onChange={(e) => setCustomFats(e.target.value)}
                    placeholder="Fat/100g"
                    aria-label="Fat per 100 grams"
                    className="min-h-[38px] rounded-xl border border-slate-200 bg-white px-3 font-mono-num text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                  />
                  <button
                    type="button"
                    onClick={addCustomIngredient}
                    className="min-h-[38px] rounded-xl bg-slate-900 px-3 text-xs font-bold text-white hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-700"
                  >
                    + Add Item
                  </button>
                </div>
              </div>
            </div>

            {/* Footer CTA */}
            <div className="flex items-center justify-between gap-3 border-t border-slate-200 bg-white px-5 py-3.5 dark:border-slate-800 dark:bg-[#111827]">
              <button
                type="button"
                onClick={onClose}
                className="min-h-[46px] rounded-xl border border-slate-200 px-4 text-xs font-bold text-slate-700 dark:border-slate-700 dark:text-slate-300"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={!canWrite || totals.calories <= 0}
                onClick={()=>handleSave(!!planMode)}
                className="flex min-h-[46px] flex-1 items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 text-xs font-extrabold text-white shadow-sm hover:bg-blue-700 disabled:opacity-50"
              >
                <span>
                  {planMode ? 'Save plan' : editingMeal?.id ? 'Update meal' : 'Log today'} ({totals.calories} kcal · {missingFibre?'Fibre incomplete':totals.fibre+'g fibre'})
                </span>
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
