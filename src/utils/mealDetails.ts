import type { HouseholdProfile, MealCatalogItem } from '../types/gymie';

export interface MealIngredientCard {
  id: string;
  name: string;
  baseGrams: number;
  unit?: string;
  tone: 'amber' | 'rose' | 'emerald' | 'sky' | 'violet' | 'lime';
  shortTag: string;
}

export interface MealMicronutrient {
  label: string;
  amount: string;
  dailyPct: number | null;
}

export interface MealDetailBlueprint {
  id: string;
  name: string;
  brand: string;
  category: string;
  prepMinutes: number;
  priceTier: '£' | '££' | '£££';
  baseCalories: number;
  baseProtein: number;
  baseCarbs: number;
  baseFats: number;
  imageUrl?: string;
  adaptedNote: string;
  ingredients: MealIngredientCard[];
  micronutrients: MealMicronutrient[];
  steps: string[];
}

export interface ScaledMealDetail {
  servings: number;
  calories: number;
  protein: number;
  carbs: number;
  fats: number;
  ingredients: Array<MealIngredientCard & { scaledAmount: number; displayAmount: string }>;
}

const CURATED_INGREDIENTS: Record<
  string,
  {
    prepMinutes: number;
    priceTier: '£' | '££' | '£££';
    ingredients: MealIngredientCard[];
    steps: string[];
  }
> = {
  'm-1': {
    prepMinutes: 8,
    priceTier: '£',
    ingredients: [
      { id: 'oats', name: 'Rolled Oats', baseGrams: 60, tone: 'amber', shortTag: 'Grain' },
      { id: 'whey', name: 'Vanilla Whey', baseGrams: 30, tone: 'rose', shortTag: 'Protein' },
      { id: 'berries', name: 'Mixed Berries', baseGrams: 80, tone: 'violet', shortTag: 'Fruit' },
      { id: 'milk', name: 'Semi-Skimmed Milk', baseGrams: 220, unit: 'ml', tone: 'sky', shortTag: 'Base' },
    ],
    steps: [
      'Simmer rolled oats with milk for 4 minutes until creamy.',
      'Remove from heat, let cool slightly, and stir in vanilla whey until smooth.',
      'Top with fresh berries and serve warm.',
    ],
  },
  'm-2': {
    prepMinutes: 18,
    priceTier: '££',
    ingredients: [
      { id: 'chicken', name: 'Chicken Breast', baseGrams: 180, tone: 'rose', shortTag: 'Protein' },
      { id: 'sweetpot', name: 'Sweet Potato', baseGrams: 200, tone: 'amber', shortTag: 'Carbs' },
      { id: 'greens', name: 'Tenderstem Greens', baseGrams: 90, tone: 'emerald', shortTag: 'Veg' },
      { id: 'oil', name: 'Olive Oil & Herbs', baseGrams: 10, unit: 'ml', tone: 'lime', shortTag: 'Finish' },
    ],
    steps: [
      'Roast or air-fry cubed sweet potato for 15 minutes at 200°C.',
      'Pan-sear seasoned chicken breast 5 minutes each side until juicy.',
      'Steam greens for 3 minutes and plate with a drizzle of olive oil.',
    ],
  },
  'm-3': {
    prepMinutes: 5,
    priceTier: '£',
    ingredients: [
      { id: 'whey', name: 'Whey Isolate', baseGrams: 34, tone: 'rose', shortTag: 'Protein' },
      { id: 'banana', name: 'Ripe Banana', baseGrams: 110, tone: 'amber', shortTag: 'Carbs' },
      { id: 'water', name: 'Cold Water / Milk', baseGrams: 300, unit: 'ml', tone: 'sky', shortTag: 'Liquid' },
    ],
    steps: [
      'Add cold water or milk to your shaker first to prevent clumping.',
      'Add one level scoop of whey, shake briskly for 15 seconds, and enjoy with banana.',
    ],
  },
  'm-4': {
    prepMinutes: 12,
    priceTier: '££',
    ingredients: [
      { id: 'eggs', name: 'Free-Range Eggs', baseGrams: 165, tone: 'amber', shortTag: 'Protein' },
      { id: 'avo', name: 'Ripe Avocado', baseGrams: 80, tone: 'emerald', shortTag: 'Healthy Fat' },
      { id: 'sourdough', name: 'Sourdough Toast', baseGrams: 90, tone: 'violet', shortTag: 'Carbs' },
      { id: 'tomato', name: 'Cherry Tomatoes', baseGrams: 70, tone: 'rose', shortTag: 'Veg' },
    ],
    steps: [
      'Toast sourdough until golden and mash ripe avocado with sea salt and black pepper.',
      'Poach or scramble eggs softly over medium-low heat.',
      'Plate with halved cherry tomatoes for a balanced start.',
    ],
  },
  'm-5': {
    prepMinutes: 20,
    priceTier: '££',
    ingredients: [
      { id: 'pasta', name: 'Wholewheat Penne', baseGrams: 110, tone: 'amber', shortTag: 'Carbs' },
      { id: 'chicken', name: 'Grilled Chicken', baseGrams: 160, tone: 'rose', shortTag: 'Protein' },
      { id: 'pesto', name: 'Basil Pesto', baseGrams: 40, tone: 'emerald', shortTag: 'Sauce' },
      { id: 'rocket', name: 'Rocket & Tomatoes', baseGrams: 60, tone: 'lime', shortTag: 'Fresh' },
    ],
    steps: [
      'Boil pasta in salted water for 9–10 minutes until al dente, reserving a splash of pasta water.',
      'Slice warm grilled chicken breast and toss through pasta with basil pesto.',
      'Finish with fresh rocket and cherry tomatoes.',
    ],
  },
};

function inferGenericIngredients(item: {
  name: string;
  category: string;
  calories: number;
  protein: number;
  carbs: number;
  fats: number;
}): MealIngredientCard[] {
  const lower = item.name.toLowerCase();
  const cards: MealIngredientCard[] = [];

  if (lower.includes('smoothie') || lower.includes('shake') || item.category.toLowerCase().includes('smoothie')) {
    cards.push(
      {
        id: 'prot',
        name: 'Protein Base',
        baseGrams: Math.max(25, Math.round(item.protein * 1.2)),
        tone: 'rose',
        shortTag: 'Protein',
      },
      {
        id: 'fruit',
        name: lower.includes('mango')
          ? 'Fresh Mango'
          : lower.includes('beet')
            ? 'Beetroot & Banana'
            : 'Frozen Berries',
        baseGrams: Math.max(80, Math.round(item.carbs * 2.4)),
        tone: 'violet',
        shortTag: 'Fruit',
      },
      {
        id: 'liquid',
        name: 'Chilled Milk / Water',
        baseGrams: 280,
        unit: 'ml',
        tone: 'sky',
        shortTag: 'Liquid',
      },
      {
        id: 'boost',
        name: lower.includes('peanut') ? 'Peanut Butter' : 'Chia & Seeds',
        baseGrams: Math.max(10, Math.round(item.fats * 1.4)),
        tone: 'amber',
        shortTag: 'Healthy Fat',
      },
    );
    return cards;
  }

  if (lower.includes('chicken') || lower.includes('steak') || lower.includes('beef') || lower.includes('fish') || lower.includes('jerky') || lower.includes('sirloin')) {
    const mainLabel = lower.includes('steak') || lower.includes('beef') || lower.includes('sirloin') || lower.includes('jerky')
      ? 'Lean Beef'
      : lower.includes('fish') || lower.includes('salmon') || lower.includes('hake')
        ? 'Grilled Fish'
        : 'Chicken Breast';
    cards.push({
      id: 'main-protein',
      name: mainLabel,
      baseGrams: Math.max(60, Math.round(item.protein * 3.8)),
      tone: 'rose',
      shortTag: 'Protein',
    });
  } else {
    cards.push({
      id: 'protein-part',
      name: 'Protein Source',
      baseGrams: Math.max(40, Math.round(item.protein * 3.4)),
      tone: 'rose',
      shortTag: 'Protein',
    });
  }

  if (item.carbs >= 15) {
    const carbLabel = lower.includes('pasta')
      ? 'Wholewheat Pasta'
      : lower.includes('rice')
        ? 'Steamed Rice'
        : lower.includes('oat')
          ? 'Rolled Oats'
          : lower.includes('potato')
            ? 'Sweet Potato'
            : lower.includes('quinoa')
              ? 'Cooked Quinoa'
              : 'Wholegrain Carbs';
    cards.push({
      id: 'carb-part',
      name: carbLabel,
      baseGrams: Math.max(50, Math.round(item.carbs * 2.3)),
      tone: 'amber',
      shortTag: 'Carbs',
    });
  }

  cards.push({
    id: 'veg-part',
    name: lower.includes('apple') ? 'Crisp Apple' : 'Fresh Greens & Veg',
    baseGrams: 85,
    tone: 'emerald',
    shortTag: 'Fibre',
  });

  if (item.fats >= 6) {
    cards.push({
      id: 'fat-part',
      name: lower.includes('pesto') ? 'Basil Pesto' : lower.includes('avo') ? 'Avocado' : 'Olive Oil & Seeds',
      baseGrams: Math.max(12, Math.round(item.fats * 1.4)),
      tone: 'lime',
      shortTag: 'Flavour',
    });
  }

  return cards;
}

export function buildAdaptedNoteForProfile(
  profile: HouseholdProfile,
  regionHint?: string,
): string {
  const goalLower = profile.goal.toLowerCase();
  const area = regionHint ? ` using everyday ingredients near ${regionHint}` : '';
  if (goalLower.includes('fat')) {
    return `Adapted for ${profile.name}: High-protein, filling portion matched to your ${profile.targetCalories} kcal fat-loss target${area}.`;
  }
  if (goalLower.includes('muscle') || goalLower.includes('strength')) {
    return `Adapted for ${profile.name}: Balanced protein & training carbs tuned for your ${profile.targetProtein}g daily protein goal${area}.`;
  }
  return `Adapted for ${profile.name}: Steady-energy portion sized to your ${profile.targetCalories} kcal & ${profile.targetProtein}g protein targets${area}.`;
}

export function getMealDetailForItem(
  item: MealCatalogItem,
  profile: HouseholdProfile,
  regionHint?: string,
  heroImage?: string,
): MealDetailBlueprint {
  const curated = CURATED_INGREDIENTS[item.id];
  const ingredients = curated?.ingredients ?? inferGenericIngredients(item);
  const prepMinutes = curated?.prepMinutes ?? (item.category.includes('Smoothie') ? 5 : item.category.includes('Snack') ? 3 : 15);
  const priceTier = curated?.priceTier ?? (item.calories > 550 ? '££' : '£');

  // The catalogue supplies macros only. Do not infer minerals or fibre from carbs and protein.
  return {
    id: item.id,
    name: item.name,
    brand: item.brand,
    category: item.category,
    prepMinutes,
    priceTier,
    baseCalories: item.calories,
    baseProtein: item.protein,
    baseCarbs: item.carbs,
    baseFats: item.fats,
    imageUrl: heroImage,
    adaptedNote: buildAdaptedNoteForProfile(profile, regionHint),
    ingredients,
    micronutrients: ['Fibre','Iron','Potassium','Calcium'].map(label=>({label, amount:'Unknown', dailyPct:null})),
    steps: curated?.steps ?? [
      'Prep and weigh your main protein and carb portions.',
      'Cook or blend until ready and adjust seasoning to taste.',
      'Tap Log Meal below to add directly to today’s food totals.',
    ],
  };
}

export function scaleMealDetail(
  detail: MealDetailBlueprint,
  rawServings: number,
): ScaledMealDetail {
  const servings = Math.max(0.5, Math.min(6, Math.round(rawServings * 2) / 2));
  return {
    servings,
    calories: Math.round(detail.baseCalories * servings),
    protein: Math.round(detail.baseProtein * servings),
    carbs: Math.round(detail.baseCarbs * servings),
    fats: Math.round(detail.baseFats * servings),
    ingredients: detail.ingredients.map((ing) => {
      const scaledAmount = Math.max(1, Math.round(ing.baseGrams * servings));
      const unit = ing.unit ?? 'g';
      return {
        ...ing,
        scaledAmount,
        displayAmount: `${scaledAmount} ${unit}`,
      };
    }),
  };
}

export interface PlateItem {
  id: string;
  name: string;
  grams: number;
  calories: number;
  protein: number;
  carbs: number;
  fats: number;
}

export interface PlateScanResult {
  name: string;
  varianceNote: string;
  coachingNote: string;
  items: PlateItem[];
}

export interface PlateTotals {
  calories: number;
  caloriesMin: number;
  caloriesMax: number;
  protein: number;
  carbs: number;
  fats: number;
}

export const SAMPLE_PLATE_SCAN: PlateScanResult = {
  name: 'Grilled Chicken, Rice & Avocado Bowl',
  varianceNote: 'Cooking oil and dressing are not always visible, so the calorie range allows for them.',
  coachingNote: 'Strong post-workout balance of lean protein and slow-release carbs. Tap × to remove any side you skipped.',
  items: [
    { id: 'plate-1', name: 'Grilled Chicken Breast', grams: 175, calories: 285, protein: 52, carbs: 0, fats: 6 },
    { id: 'plate-2', name: 'Steamed Jasmine Rice', grams: 160, calories: 210, protein: 4, carbs: 45, fats: 1 },
    { id: 'plate-3', name: 'Sliced Avocado', grams: 65, calories: 105, protein: 1, carbs: 5, fats: 10 },
    { id: 'plate-4', name: 'Charred Greens & Lemon', grams: 90, calories: 35, protein: 3, carbs: 6, fats: 0 },
  ],
};

export function calculatePlateTotals(
  items: PlateItem[],
  portionMult = 1,
): PlateTotals {
  const safeMult = Number.isFinite(portionMult) && portionMult > 0 ? portionMult : 1;
  if (!items || items.length === 0) {
    return {
      calories: 0,
      caloriesMin: 0,
      caloriesMax: 0,
      protein: 0,
      carbs: 0,
      fats: 0,
    };
  }

  const raw = items.reduce(
    (acc, item) => ({
      calories: acc.calories + Math.max(0, Number(item.calories) || 0),
      protein: acc.protein + Math.max(0, Number(item.protein) || 0),
      carbs: acc.carbs + Math.max(0, Number(item.carbs) || 0),
      fats: acc.fats + Math.max(0, Number(item.fats) || 0),
    }),
    { calories: 0, protein: 0, carbs: 0, fats: 0 },
  );

  const calories = Math.round(raw.calories * safeMult);
  const spread = Math.max(20, Math.round((calories * 0.12) / 10) * 10);
  const caloriesMin = Math.max(0, Math.round((calories - spread) / 10) * 10);
  const caloriesMax = Math.round((calories + spread) / 10) * 10;

  return {
    calories,
    caloriesMin,
    caloriesMax,
    protein: Math.round(raw.protein * safeMult),
    carbs: Math.round(raw.carbs * safeMult),
    fats: Math.round(raw.fats * safeMult),
  };
}

export function normalizePlateScanResult(raw: {
  name?: string;
  calories?: number;
  protein?: number;
  carbs?: number;
  fats?: number;
  coachingNote?: string;
  varianceNote?: string;
  items?: Array<{
    id?: string;
    name?: string;
    grams?: number;
    calories?: number;
    protein?: number;
    carbs?: number;
    fats?: number;
  }>;
}): PlateScanResult {
  const safeName = String(raw.name || 'Estimated Plate').trim();
  const safeVariance =
    String(raw.varianceNote || '').trim() ||
    'Cooking oil and hidden sauces are not visible, so the calorie range allows for them.';
  const safeCoaching =
    String(raw.coachingNote || '').trim() ||
    'Tap × beside any item you did not eat to recalculate your calories straight away.';

  const parsedItems: PlateItem[] = Array.isArray(raw.items) && raw.items.length > 0
    ? raw.items.slice(0, 8).map((item, idx) => ({
        id: item.id ? String(item.id) : `scan-item-${idx + 1}`,
        name: String(item.name || `Item ${idx + 1}`).trim(),
        grams: Math.max(10, Math.round(Number(item.grams) || 100)),
        calories: Math.max(0, Math.round(Number(item.calories) || 0)),
        protein: Math.max(0, Math.round(Number(item.protein) || 0)),
        carbs: Math.max(0, Math.round(Number(item.carbs) || 0)),
        fats: Math.max(0, Math.round(Number(item.fats) || 0)),
      }))
    : [
        {
          id: 'scan-item-1',
          name: safeName,
          grams: 320,
          calories: Math.max(0, Math.round(Number(raw.calories) || 0)),
          protein: Math.max(0, Math.round(Number(raw.protein) || 0)),
          carbs: Math.max(0, Math.round(Number(raw.carbs) || 0)),
          fats: Math.max(0, Math.round(Number(raw.fats) || 0)),
        },
      ];

  return {
    name: safeName,
    varianceNote: safeVariance,
    coachingNote: safeCoaching,
    items: parsedItems,
  };
}

