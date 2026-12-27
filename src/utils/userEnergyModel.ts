import type {
  ActivityLevel,
  GoalPresetId,
  HouseholdProfile,
  LoggedMeal,
  LoggedWorkout,
  MealGoalFitLevel,
  MealIngredientEntry,
  TrailSession,
} from '../types/gymie';

export const ACTIVITY_LEVEL_OPTIONS: ReadonlyArray<{
  id: ActivityLevel;
  label: string;
  multiplier: number;
  detail: string;
}> = [
  {
    id: 'sedentary',
    label: 'Mostly seated',
    multiplier: 1.2,
    detail: 'Desk job, light daily walking (< 5,000 steps)',
  },
  {
    id: 'light',
    label: 'Lightly active',
    multiplier: 1.375,
    detail: '1–2 planned workouts/week or regular errands on foot',
  },
  {
    id: 'moderate',
    label: 'Moderately active',
    multiplier: 1.55,
    detail: '3–4 workouts/week or brisk daily walking',
  },
  {
    id: 'active',
    label: 'Very active',
    multiplier: 1.725,
    detail: '5–6 hard training sessions/week or physical work',
  },
  {
    id: 'very_active',
    label: 'Athlete / high volume',
    multiplier: 1.9,
    detail: 'Daily intense training or endurance blocks',
  },
];

// 2024 Adult Compendium of Physical Activities approximate MET values
export const ACTIVITY_MET_TABLE: Record<string, number> = {
  Strength: 5.0,
  Hypertrophy: 5.2,
  Conditioning: 8.0,
  'Studio & Classes': 6.5,
  'Warm-Up': 3.5,
  Stretch: 2.3,
  Hike: 6.0,
  Run: 9.8,
  Walk: 3.8,
  Cycle: 7.5,
};

export interface PersonalisedEnergyTargets {
  bmrKcal: number | null;
  tdeeKcal: number | null;
  targetCalories: number;
  targetProtein: number;
  targetCarbs: number;
  targetFats: number;
  targetFibre: number;
  isEstimate: true;
  safeguardNotice: string | null;
  methodologyNote: string;
}

/**
 * Validated adult energy & macronutrient estimator grounded in Mifflin-St Jeor,
 * NIH/NIDDK principles, and Academy of Nutrition and Dietetics / ACSM sports nutrition guidance.
 * Includes age (< 18) and pregnancy/breastfeeding safeguards per Section 03.
 */
export function calculatePersonalisedEnergyTargets(params: {
  ageYears?: number | null;
  heightCm?: number | null;
  bodyWeightKg?: number | null;
  sexOption?: 'unspecified' | 'male' | 'female';
  activityLevel?: ActivityLevel;
  goalId: GoalPresetId;
  isPregnantOrBreastfeeding?: boolean;
}): PersonalisedEnergyTargets {
  const {
    ageYears,
    heightCm,
    bodyWeightKg,
    sexOption = 'unspecified',
    activityLevel = 'moderate',
    goalId,
    isPregnantOrBreastfeeding = false,
  } = params;

  const isMinor = typeof ageYears === 'number' && ageYears > 0 && ageYears < 18;
  const safeguardNotice = isMinor
    ? 'Adult calorie deficit formulas are not intended for under-18s. Speak with a GP or registered dietitian for personal targets.'
    : isPregnantOrBreastfeeding
      ? 'Standard adult calorie targets are not designed for pregnancy or breastfeeding. Focus on steady nourishment and consult your midwife, GP, or registered dietitian.'
      : null;

  const hasMeasures =
    typeof bodyWeightKg === 'number' &&
    bodyWeightKg >= 35 &&
    bodyWeightKg <= 260 &&
    typeof heightCm === 'number' &&
    heightCm >= 120 &&
    heightCm <= 240 &&
    typeof ageYears === 'number' &&
    ageYears >= 13 &&
    ageYears <= 105;

  if (!hasMeasures || safeguardNotice) {
    return { bmrKcal:null,tdeeKcal:null,targetCalories:0,targetProtein:0,targetFats:0,targetCarbs:0,targetFibre:0,
      isEstimate:true,safeguardNotice,methodologyNote:safeguardNotice || 'Add your measurements to estimate your needs.' };
  }
  const weight=bodyWeightKg, height=heightCm, age=ageYears;
  // Mifflin-St Jeor resting metabolic rate (kcal/day)
  const sexOffset = sexOption === 'male' ? 5 : sexOption === 'female' ? -161 : -78;
  const bmr = Math.round(10 * weight + 6.25 * height - 5 * age + sexOffset);
  const multiplier =
    ACTIVITY_LEVEL_OPTIONS.find((opt) => opt.id === activityLevel)?.multiplier ?? 1.55;
  const tdee = Math.round(bmr * multiplier);

  // Never impose a deficit on minors or pregnant/breastfeeding users
  let goalDelta = 0;
  if (!safeguardNotice) {
    if (goalId === 'lose_fat') goalDelta = -350;
    else if (goalId === 'build_muscle') goalDelta = 220;
    else if (goalId === 'get_stronger') goalDelta = 120;
  }

  const rawTarget = Math.max(1350, Math.min(4800, tdee + goalDelta));
  const targetCalories = Math.round(rawTarget / 10) * 10;

  // ACSM / AND sports nutrition: 1.6–2.0 g/kg protein depending on goal
  const proteinPerKg =
    goalId === 'build_muscle' || goalId === 'lose_fat' ? 1.85 : goalId === 'get_stronger' ? 1.75 : 1.55;
  const targetProtein = Math.max(70, Math.min(260, Math.round(weight * proteinPerKg)));
  const targetFats = Math.max(45, Math.round((targetCalories * 0.27) / 9));
  const remainingCarbsKcal = Math.max(240, targetCalories - targetProtein * 4 - targetFats * 9);
  const targetCarbs = Math.round(remainingCarbsKcal / 4);
  // UK SACN recommendation: 30 g/day adult fibre target (scaled conservatively at ~14 g per 1,000 kcal)
  const targetFibre = Math.max(22, Math.min(45, Math.round((targetCalories / 1000) * 14)));

  return {
    bmrKcal: hasMeasures ? bmr : null,
    tdeeKcal: hasMeasures ? tdee : null,
    targetCalories,
    targetProtein,
    targetCarbs,
    targetFats,
    targetFibre,
    isEstimate: true,
    safeguardNotice,
    methodologyNote: hasMeasures
      ? 'Estimated via Mifflin-St Jeor + activity multiplier (NIH/NIDDK & ACSM guidance).'
      : 'Baseline estimate — add your age, height, and body weight in Profile for a personalised estimate.',
  };
}

/**
 * Estimates active exercise calories using 2024 Adult Compendium METs and the member's real body weight.
 * Returns null if body weight or duration is missing rather than fabricating.
 */
export function calculateMetActiveCalories(params: {
  activityCategory: string;
  durationMin: number;
  bodyWeightKg?: number | null;
  effortScale?: 'Easy' | 'Solid' | 'Hard' | 'Max';
}): number | null {
  const { activityCategory, durationMin, bodyWeightKg, effortScale = 'Solid' } = params;
  if (!Number.isFinite(durationMin) || durationMin <= 0) return null;
  if (typeof bodyWeightKg !== 'number' || !Number.isFinite(bodyWeightKg) || bodyWeightKg < 30) {
    return null;
  }
  const baseMet = ACTIVITY_MET_TABLE[activityCategory] ?? 5.0;
  const effortMult =
    effortScale === 'Easy' ? 0.85 : effortScale === 'Hard' ? 1.12 : effortScale === 'Max' ? 1.22 : 1.0;
  // Standard Compendium formula: kcal = MET * 3.5 * weight_kg / 200 * minutes
  // Subtract 1.0 MET for resting baseline so this reflects ACTIVE exercise energy (no double-counting!)
  const netActiveMet = Math.max(1.2, baseMet * effortMult - 1.0);
  return Math.max(5, Math.round(((netActiveMet * 3.5 * bodyWeightKg) / 200) * durationMin));
}

export interface UnifiedDailyEnergyOverview {
  date: string;
  consumedKcal: number;
  consumedProteinG: number;
  consumedCarbsG: number;
  consumedFatsG: number;
  consumedFibreG: number;
  targetKcal: number;
  activeExerciseKcal: number;
  estimatedRestingKcal: number | null;
  estimatedTotalExpenditureKcal: number | null;
  remainingKcal: number;
  deduplicatedSessionsCount: number;
  hasWearableOverride: boolean;
}

/**
 * Computes a clean, deduplicated daily energy overview distinguishing:
 * - Food calories consumed
 * - Active exercise energy burned (workouts + Routes, avoiding double-counting matching sessions)
 * - Estimated resting expenditure (from profile BMR when age/height/weight exist, else null)
 */
export function computeUnifiedDailyEnergy(params: {
  date: string;
  profile: HouseholdProfile;
  meals: readonly LoggedMeal[];
  workouts: readonly LoggedWorkout[];
  trailSessions: readonly TrailSession[];
  wearableActiveKcal?: number | null;
}): UnifiedDailyEnergyOverview {
  const { date, profile, meals, workouts, trailSessions, wearableActiveKcal = null } = params;

  const dayMeals = meals.filter(
    (m) => m.profileKey === profile.profileKey && m.loggedDate === date,
  );
  const consumedKcal = dayMeals.reduce((sum, m) => sum + (m.calories || 0), 0);
  const consumedProteinG = dayMeals.reduce((sum, m) => sum + (m.protein || 0), 0);
  const consumedCarbsG = dayMeals.reduce((sum, m) => sum + (m.carbs || 0), 0);
  const consumedFatsG = dayMeals.reduce((sum, m) => sum + (m.fats || 0), 0);
  const consumedFibreG = dayMeals.reduce((sum, m) => sum + (m.fibre || 0), 0);

  const dayWorkouts = workouts.filter(
    (w) => w.profileKey === profile.profileKey && w.loggedDate === date,
  );
  const dayTrails = trailSessions.filter(
    (t) => t.profileKey === profile.profileKey && t.loggedDate === date,
  );

  // Match stable IDs. Repeating the same movement is a distinct logged activity.
  const seenKeys = new Set<string>();
  let activeExerciseKcal = 0;
  let count = 0;

  for (const w of dayWorkouts) {
    const key = w.id;
    if (seenKeys.has(key)) continue;
    seenKeys.add(key);
    activeExerciseKcal += Math.max(0, w.caloriesBurned || 0);
    count += 1;
  }

  for (const t of dayTrails) {
    const key = t.id;
    if (seenKeys.has(key)) continue;
    seenKeys.add(key);
    activeExerciseKcal += Math.max(0, t.caloriesBurned || 0);
    count += 1;
  }

  const hasWearableOverride =
    typeof wearableActiveKcal === 'number' && Number.isFinite(wearableActiveKcal) && wearableActiveKcal >= 0;
  const finalActiveKcal = hasWearableOverride
    ? Math.round(wearableActiveKcal)
    : activeExerciseKcal;

  // Estimate resting energy only when body measures are stored (never fake zero)
  const energyModel = calculatePersonalisedEnergyTargets({
    ageYears: profile.ageYears,
    heightCm: profile.heightCm,
    bodyWeightKg: profile.bodyWeightKg,
    sexOption: profile.sexOption,
    activityLevel: profile.activityLevel,
    goalId: inferGoalPresetFromText(profile.goal),
    isPregnantOrBreastfeeding: profile.isPregnantOrBreastfeeding,
  });

  const estimatedRestingKcal = energyModel.bmrKcal;
  const estimatedTotalExpenditureKcal =
    estimatedRestingKcal !== null ? estimatedRestingKcal + finalActiveKcal : null;

  return {
    date,
    consumedKcal,
    consumedProteinG,
    consumedCarbsG,
    consumedFatsG,
    consumedFibreG,
    targetKcal: profile.targetCalories,
    activeExerciseKcal: finalActiveKcal,
    estimatedRestingKcal,
    estimatedTotalExpenditureKcal,
    remainingKcal: profile.targetCalories - consumedKcal,
    deduplicatedSessionsCount: count,
    hasWearableOverride,
  };
}

export function inferGoalPresetFromText(goalText: string): GoalPresetId {
  const lower = (goalText || '').toLowerCase();
  if (lower.includes('fat') || lower.includes('lean') || lower.includes('lose')) return 'lose_fat';
  if (lower.includes('strong') || lower.includes('strength') || lower.includes('power')) {
    return 'get_stronger';
  }
  if (lower.includes('muscle') || lower.includes('build') || lower.includes('mass')) {
    return 'build_muscle';
  }
  return 'general_fitness';
}

/* ============================================================================
 * INTERACTIVE INGREDIENT & CALORIE CALCULATOR + GOAL-FIT ASSESSMENT (§05 & §17)
 * ============================================================================ */

export const COMMON_INGREDIENT_DATABASE: ReadonlyArray<Omit<MealIngredientEntry, 'id' | 'grams'> & { defaultGrams: number }> = [
  { name: 'Grilled Chicken Breast', defaultGrams: 150, caloriesPer100g: 165, proteinPer100g: 31, carbsPer100g: 0, fatsPer100g: 3.6, fibrePer100g: 0 },
  { name: 'Rolled Oats (dry)', defaultGrams: 60, caloriesPer100g: 379, proteinPer100g: 13.2, carbsPer100g: 67.7, fatsPer100g: 6.5, fibrePer100g: 10.1 },
  { name: 'Cooked Basmati Rice', defaultGrams: 180, caloriesPer100g: 130, proteinPer100g: 2.7, carbsPer100g: 28.2, fatsPer100g: 0.3, fibrePer100g: 0.4 },
  { name: 'Sweet Potato (roasted)', defaultGrams: 160, caloriesPer100g: 90, proteinPer100g: 2.0, carbsPer100g: 20.7, fatsPer100g: 0.1, fibrePer100g: 3.3 },
  { name: 'Whole Eggs', defaultGrams: 120, caloriesPer100g: 143, proteinPer100g: 12.6, carbsPer100g: 0.7, fatsPer100g: 9.5, fibrePer100g: 0 },
  { name: 'Greek Yoghurt (low-fat)', defaultGrams: 170, caloriesPer100g: 73, proteinPer100g: 10.0, carbsPer100g: 3.9, fatsPer100g: 1.9, fibrePer100g: 0 },
  { name: 'Whey Protein Isolate', defaultGrams: 32, caloriesPer100g: 375, proteinPer100g: 84, carbsPer100g: 4, fatsPer100g: 2, fibrePer100g: 0 },
  { name: 'Salmon Fillet (baked)', defaultGrams: 140, caloriesPer100g: 208, proteinPer100g: 20.4, carbsPer100g: 0, fatsPer100g: 13.4, fibrePer100g: 0 },
  { name: 'Extra-Lean Beef Mince', defaultGrams: 150, caloriesPer100g: 172, proteinPer100g: 26, carbsPer100g: 0, fatsPer100g: 7.2, fibrePer100g: 0 },
  { name: 'Avocado', defaultGrams: 70, caloriesPer100g: 160, proteinPer100g: 2.0, carbsPer100g: 8.5, fatsPer100g: 14.7, fibrePer100g: 6.7 },
  { name: 'Broccoli / Green Veg', defaultGrams: 120, caloriesPer100g: 35, proteinPer100g: 2.4, carbsPer100g: 7.2, fatsPer100g: 0.4, fibrePer100g: 3.3 },
  { name: 'Mixed Berries', defaultGrams: 100, caloriesPer100g: 50, proteinPer100g: 0.8, carbsPer100g: 12.0, fatsPer100g: 0.3, fibrePer100g: 4.5 },
  { name: 'Banana', defaultGrams: 115, caloriesPer100g: 89, proteinPer100g: 1.1, carbsPer100g: 22.8, fatsPer100g: 0.3, fibrePer100g: 2.6 },
  { name: 'Wholegrain Bread', defaultGrams: 75, caloriesPer100g: 247, proteinPer100g: 12.5, carbsPer100g: 41.3, fatsPer100g: 3.4, fibrePer100g: 6.8 },
  { name: 'Peanut Butter (smooth)', defaultGrams: 20, caloriesPer100g: 588, proteinPer100g: 25, carbsPer100g: 20, fatsPer100g: 50, fibrePer100g: 6.0 },
  { name: 'Olive Oil', defaultGrams: 10, caloriesPer100g: 884, proteinPer100g: 0, carbsPer100g: 0, fatsPer100g: 100, fibrePer100g: 0 },
  { name: 'Chickpeas (cooked)', defaultGrams: 140, caloriesPer100g: 164, proteinPer100g: 8.9, carbsPer100g: 27.4, fatsPer100g: 2.6, fibrePer100g: 7.6 },
];

export interface CalculatedMealTotals {
  calories: number;
  protein: number;
  carbs: number;
  fats: number;
  fibre: number;
  totalGrams: number;
}

export function calculateIngredientsTotals(
  ingredients: readonly MealIngredientEntry[],
  servingsMultiplier = 1,
): CalculatedMealTotals {
  const mult = Number.isFinite(servingsMultiplier) && servingsMultiplier > 0 ? servingsMultiplier : 1;
  let calories = 0;
  let protein = 0;
  let carbs = 0;
  let fats = 0;
  let fibre = 0;
  let totalGrams = 0;

  for (const item of ingredients) {
    const g = Math.max(0, Number(item.grams) || 0) * mult;
    const factor = g / 100;
    calories += item.caloriesPer100g * factor;
    protein += item.proteinPer100g * factor;
    carbs += item.carbsPer100g * factor;
    fats += item.fatsPer100g * factor;
    fibre += item.fibrePer100g * factor;
    totalGrams += g;
  }

  return {
    calories: Math.round(calories),
    protein: Math.round(protein),
    carbs: Math.round(carbs),
    fats: Math.round(fats),
    fibre: Math.round(fibre),
    totalGrams: Math.round(totalGrams),
  };
}

export interface MealGoalFitAssessment {
  level: MealGoalFitLevel;
  score: number; // 0-100
  summary: string;
  macroBalanceNote: string;
  suggestions: string[];
  pctOfDailyCalories: number;
  pctOfDailyProtein: number;
  pctOfDailyFibre: number;
}

/**
 * Evaluates how a meal fits the member's personalised daily and meal targets.
 * Uses a clear, non-moralising 5-tier scale (never labels food "good/bad/guilt").
 */
export function assessMealGoalFit(params: {
  meal: { calories: number; protein: number; carbs: number; fats: number; fibre: number };
  profile: HouseholdProfile;
  consumedTodayKcal: number;
  trainedToday?: boolean;
}): MealGoalFitAssessment {
  const { meal, profile, consumedTodayKcal, trainedToday = false } = params;
  const targetKcal = Math.max(1200, profile.targetCalories || 2200);
  const targetProtein = Math.max(60, profile.targetProtein || 150);
  const targetFibre = Math.max(20, profile.targetFibre || 30);

  // Typical meal window is ~25–38% of daily intake
  const mealKcalTarget = Math.round(targetKcal * 0.32);
  const mealProteinTarget = Math.round(targetProtein * 0.3);
  const mealFibreTarget = Math.round(targetFibre * 0.25);

  const pctOfDailyCalories = Math.round((meal.calories / targetKcal) * 100);
  const pctOfDailyProtein = Math.round((meal.protein / targetProtein) * 100);
  const pctOfDailyFibre = Math.round((meal.fibre / targetFibre) * 100);

  let score = 100;
  const suggestions: string[] = [];

  // Check calorie alignment with remaining daily budget + single-meal size
  const projectedDailyKcal = consumedTodayKcal + meal.calories;
  const overDailyBy = projectedDailyKcal - targetKcal;
  if (overDailyBy > 450) {
    score -= 35;
    suggestions.push(
      `This brings your daily total ~${overDailyBy} kcal above target — consider 0.75× portion or a lighter side.`,
    );
  } else if (overDailyBy > 180) {
    score -= 16;
    suggestions.push('Slightly above your remaining daily calorie budget — trim calorie-dense oils or sauces if aiming for a deficit.');
  } else if (meal.calories > mealKcalTarget * 1.55) {
    score -= 18;
    suggestions.push('Large single-meal energy load — splitting into two portions can steady energy across training.');
  }

  // Check protein adequacy
  if (meal.protein < mealProteinTarget * 0.55 && meal.calories >= 250) {
    score -= 22;
    suggestions.push(
      `Add ~${Math.max(15, mealProteinTarget - meal.protein)} g protein (e.g. chicken, Greek yoghurt, eggs, or whey) to support muscle repair.`,
    );
  } else if (meal.protein < mealProteinTarget * 0.8 && meal.calories >= 300) {
    score -= 10;
  }

  // Check fibre
  if (meal.fibre < mealFibreTarget * 0.5 && meal.calories >= 300) {
    score -= 12;
    suggestions.push('Add a handful of greens, berries, beans, or oats to boost fibre and fullness.');
  }

  // Training day carbohydrate support
  if (trainedToday && meal.carbs < 20 && meal.calories >= 300) {
    score -= 8;
    suggestions.push('Since you trained today, adding 30–50 g complex carbs (rice, oats, or sweet potato) helps replenish muscle glycogen.');
  }

  score = Math.max(0, Math.min(100, score));

  let level: MealGoalFitLevel;
  if (score >= 86) level = 'Excellent fit';
  else if (score >= 70) level = 'Good fit';
  else if (score >= 54) level = 'Partial fit';
  else if (score >= 36) level = 'Needs adjustment';
  else level = 'Outside target';

  if (suggestions.length === 0) {
    suggestions.push('Well balanced for your current daily target and training load.');
  }

  const macroBalanceNote = `Provides ${pctOfDailyCalories}% of daily calories, ${pctOfDailyProtein}% of protein target, and ${meal.fibre} g fibre (${pctOfDailyFibre}% of daily fibre).`;
  const summary =
    level === 'Excellent fit' || level === 'Good fit'
      ? `Aligns smoothly with your ${profile.goal.toLowerCase()} target.`
      : `A small portion or ingredient tweak will bring this closer to your ${profile.goal.toLowerCase()} target.`;

  return {
    level,
    score,
    summary,
    macroBalanceNote,
    suggestions,
    pctOfDailyCalories,
    pctOfDailyProtein,
    pctOfDailyFibre,
  };
}
