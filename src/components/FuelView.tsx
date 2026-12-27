import {readProduct,validCode} from '../utils/foodBarcode';
import {accountStorage as localStorage} from '../utils/accountStorage';
import React, { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Barcode,
  Calculator,
  Camera,
  Coffee,
  Droplets,
  Flame,
  Info,
  Minus,
  Pencil,
  Plus,
  RotateCcw,
  ScanLine,
  Sparkles,
  Star,
  Trash2,
  Utensils,
  WifiOff,
  X,
} from 'lucide-react';
import { BRAND_ASSETS, MEAL_CATALOG } from '../data/gymieData';
import { authFetch } from '../lib/firebase';
import type {
  HouseholdProfile,
  HydrationLogEntry,
  LoggedMeal,
  LoggedWorkout,
  MealCatalogItem,
} from '../types/gymie';
import type { TrailActivityRecord } from '../types/trails';
import { getEvidenceNutritionSummary, sumMealMacros } from '../utils/fitnessMath';
import { computeUnifiedDailyEnergy } from '../utils/userEnergyModel';
import {
  calculatePlateTotals,
  getMealDetailForItem,
  normalizePlateScanResult,

  type MealDetailBlueprint,
  type PlateItem,
  type PlateScanResult,
} from '../utils/mealDetails';
import { PORTION_MULTIPLIERS, scaleMealMacros } from '../utils/tenaxAnalytics';
import {
  CARD_BOUNDS_SPRING,
  STAGGER_CONTAINER_VARIANTS,
  STAGGER_ITEM_VARIANTS,
  TACTILE_SPRING,
} from '../utils/screenTransitions';
import { formatShortTimestamp, getLocalIsoDate } from '../utils/workoutSession';
import { useOnlineStatus } from '../hooks/usePWAInstall';
import { LiveBarcodeScannerModal } from './LiveBarcodeScannerModal';
import { MealCalculatorSheet } from './MealCalculatorSheet';
import { MealDetailSheet } from './MealDetailSheet';
import {
  AnimatedNumber,
  CollapsibleSection,
  SpringProgressBar,
} from './MotionPrimitives';

export interface FuelViewProps {
  recordId?:string;
  onOpenCoach?:()=>void;
  onOpenReports?:()=>void;
  profile: HouseholdProfile;
  meals: LoggedMeal[];
  workouts?: LoggedWorkout[];
  trailActivities?: TrailActivityRecord[];
  todayHydration?: HydrationLogEntry;
  onUpdateHydration?: (patch: { waterDeltaMl?: number; coffeeDeltaCups?: number }) => void;
  onLogMeal: (meal: Omit<LoggedMeal, 'id'>) => void;
  onUpdateMeal?: (mealId: string, meal: Omit<LoggedMeal, 'id'>) => void;
  onRemoveMeal: (mealId: string) => void;
  isSignedIn: boolean;
  canWriteProfile: boolean;
  wearableActiveKcal?: number;
  regionHint?: string;
}

interface BarcodeResult {
  barcode: string;
  name: string;
  brand: string;
  serving: string;
  calories: number;
  protein: number;
  carbs: number;
  fats: number;
  fibre?: number;
}

type SnapResult = PlateScanResult;

const WEEKLY_MEAL_IDEAS = [
  { day: 'Mon', focus: 'Higher-Carb Push & Legs', anchor: 'Protein Oats Bowl + Peri-Peri Chicken & Sweet Potato' },
  { day: 'Tue', focus: 'Strength & Repair', anchor: 'Berry Whey Smoothie + Lean Steak & Steamed Greens' },
  { day: 'Wed', focus: 'Conditioning Day', anchor: 'Beetroot Banana Smoothie + Lean Dried Beef & Apple + Grilled Fish' },
  { day: 'Thu', focus: 'Easy Recovery', anchor: 'Mango Ginger Smoothie + Quinoa & Avocado Salad' },
  { day: 'Fri', focus: 'Upper Body Strength', anchor: 'Muscle Builder Smoothie + Chicken, Rice & Greens Bowl' },
  { day: 'Sat', focus: 'Outdoor Walk / Run', anchor: 'Banana & Water Pre-Session + Peanut Butter Protein Shake' },
  { day: 'Sun', focus: 'Batch Prep & Reset', anchor: 'Berry Chia Smoothie + Roast Sweet Potato & Grilled Chicken' },
];

export const FuelView: React.FC<FuelViewProps> = ({
  profile,
  meals,
  workouts = [],
  trailActivities = [],
  todayHydration,
  onUpdateHydration,
  onLogMeal,
  onUpdateMeal,
  onRemoveMeal,
  isSignedIn,
  canWriteProfile,
  wearableActiveKcal,regionHint,recordId,onOpenCoach,onOpenReports,
}) => {
  const isOnline = useOnlineStatus();
  const [category, setCategory] = useState<'All' | MealCatalogItem['category']>('All');
  const [portionMult, setPortionMult] = useState<number>(1);
  const [barcodePortionMult, setBarcodePortionMult] = useState<number>(1);
  const [snapPortionMult, setSnapPortionMult] = useState<number>(1);
  const lookupId = React.useRef(0);
  const [barcodeInput, setBarcodeInput] = useState('');
  const [barcodeLoading, setBarcodeLoading] = useState(false);
  const [barcodeError, setBarcodeError] = useState<string | null>(null);
  const [barcodeResult, setBarcodeResult] = useState<BarcodeResult | null>(null);
  const [showLiveScanner, setShowLiveScanner] = useState(false);
  const planKey='gymie_meal_plan_v1_'+profile.profileKey;
  const [plans,setPlans]=useState<LoggedMeal[]>(()=>{
    try{const items=JSON.parse(localStorage.getItem(planKey)||'[]');return Array.isArray(items)?items.filter(m=>m?.profileKey===profile.profileKey):[]}catch{return []}
  });
  function updatePlans(items:LoggedMeal[]){
    try{localStorage.setItem(planKey,JSON.stringify(items));setPlans(items);return true}
    catch{window.alert('Not enough space. Back up your records before saving.');return false}
  }
  const [query,setQuery]=useState('');
  const [showCalculator, setShowCalculator] = useState(false);
  const [editingMeal, setEditingMeal] = useState<LoggedMeal | null>(null);

  const [snapLoading, setSnapLoading] = useState(false);
  const [snapError, setSnapError] = useState<string | null>(null);
  const [snapPreview, setSnapPreview] = useState<string | null>(null);
  const [snapResult, setSnapResult] = useState<SnapResult | null>(null);
  const [removedPlateItems, setRemovedPlateItems] = useState<PlateItem[]>([]);

  // Selected meal detail sheet (ingredient holder cards + serving stepper)
  const [selectedDetail, setSelectedDetail] = useState<MealDetailBlueprint | null>(null);
  const [favouriteMealIds, setFavouriteMealIds] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem('gymie_fav_meals_v1_'+profile.profileKey);
      return raw ? (JSON.parse(raw) as string[]) : [];
    } catch {
      return [];
    }
  });

  const toggleFavouriteMeal = (mealId: string) => {
    setFavouriteMealIds((prev) => {
      const next = prev.includes(mealId) ? prev.filter((id) => id !== mealId) : [...prev, mealId];
      try {
        localStorage.setItem('gymie_fav_meals_v1_'+profile.profileKey, JSON.stringify(next));
      } catch {
        // Ignore quota errors
      }
      return next;
    });
  };

  // Quick manual meal log (always works offline)
  const [showManual, setShowManual] = useState(false);
  const [manualName, setManualName] = useState('');
  const [manualKcal, setManualKcal] = useState('');
  const [manualProtein, setManualProtein] = useState('');
  const [manualCarbs, setManualCarbs] = useState('');
  const [manualFats, setManualFats] = useState('');
  const [manualFibre, setManualFibre] = useState('');

  const todayDate = getLocalIsoDate();
  const profileMeals = useMemo(
    () => meals.filter((m) => m.profileKey === profile.profileKey),
    [meals, profile.profileKey],
  );
  React.useEffect(()=>{
    if(!recordId)return;
    const row=profileMeals.find(m=>m.id===recordId);
    if(row){setEditingMeal(row);setShowCalculator(true)}
  },[recordId, profile.profileKey]);
  const todayMeals = useMemo(
    () => profileMeals.filter((m) => m.loggedDate === todayDate),
    [profileMeals, todayDate],
  );

  const totals = useMemo(() => sumMealMacros(todayMeals), [todayMeals]);
  const todayFibre = useMemo(
    () => todayMeals.reduce((sum, m) => sum + (m.fibre ?? 0), 0),
    [todayMeals],
  );
  const targetFibre = profile.targetFibre ?? 30;
  const waterMl = todayHydration?.waterMl ?? 0;
  const waterTargetMl = 2500;
  const coffeeCups = todayHydration?.coffeeCups ?? 0;

  const dailyEnergy = useMemo(
    () =>
      computeUnifiedDailyEnergy({wearableActiveKcal,
        profile,
        date: todayDate,
        meals: profileMeals,
        workouts: workouts.filter((w) => w.profileKey === profile.profileKey),
        trailSessions: trailActivities.filter((a) => a.profileKey === profile.profileKey),
      }),
    [profile, todayDate, profileMeals, workouts, trailActivities, wearableActiveKcal],
  );

  const trainedToday = dailyEnergy.activeExerciseKcal > 0;
  const filteredCatalog = MEAL_CATALOG.filter(
    (item) => (category === 'All' || item.category === category) && (item.name+' '+item.brand).toLowerCase().includes(query.trim().toLowerCase()),
  );
  const nutritionNote = getEvidenceNutritionSummary(profile);

  const quickAddCatalogItem = (item: MealCatalogItem) => {
    if (!canWriteProfile) return;
    const scaled = scaleMealMacros(item, portionMult);
    const multLabel =
      PORTION_MULTIPLIERS.find((p) => p.value === portionMult)?.label ?? String(portionMult);
    onLogMeal({
      profileKey: profile.profileKey,
      name: portionMult === 1 ? item.name : `${item.name} (${multLabel}×)`,
      source: item.brand,
      calories: scaled.calories,
      protein: scaled.protein,
      carbs: scaled.carbs,
      fats: scaled.fats,

      mealSlot: item.category,
      loggedDate: getLocalIsoDate(),
      loggedAtIso: new Date().toISOString(),
    });
  };

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canWriteProfile || !manualName.trim()) return;
    const row: Omit<LoggedMeal,'id'> = {
      profileKey: profile.profileKey,
      name: manualName.trim(),
      source: 'Manual Entry',
      calories: Math.max(0, Math.round(Number(manualKcal) || 0)),
      protein: Math.max(0, Math.round(Number(manualProtein) || 0)),
      carbs: Math.max(0, Math.round(Number(manualCarbs) || 0)),
      fats: Math.max(0, Math.round(Number(manualFats) || 0)),
      fibre: manualFibre===''?undefined:Math.max(0,Number(manualFibre)),
      mealSlot: 'Manual',
      loggedDate: getLocalIsoDate(),
      loggedAtIso: new Date().toISOString(),
    };
    if ((e.nativeEvent as SubmitEvent).submitter?.getAttribute('value')==='calculate') {
      setEditingMeal({...row,id:''});setShowCalculator(true);return;
    }
    onLogMeal(row);
    setManualName('');setManualCarbs('');setManualProtein('');setManualKcal('');setManualFats('');setManualFibre('');
    setShowManual(false);
  };

  const lookupBarcode = async (override?:string) => {
    const request=++lookupId.current;
    setBarcodeLoading(false);
    const code=(override??barcodeInput).trim();
    setBarcodeInput(code);setBarcodeResult(null);setBarcodePortionMult(1);
    if(!validCode(code)){setBarcodeError('Check all EAN or UPC digits, including any leading zeros.');return}
    setBarcodeLoading(true);setBarcodeError(null);
    try {
      const response=await fetch('https://world.openfoodfacts.org/api/v2/product/'+code+'.json?fields=code,product_name,brands,nutriments,product_quantity_unit',
        {credentials:'omit',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(9000)});
      if(!response.ok)throw Error('No match. Search foods or use Manual entry.');
      const item=readProduct(code,(await response.json()).product);
      if(request!==lookupId.current)return;
      setBarcodeResult({...item,barcode:code,brand:item.source});
    }catch(e){if(request===lookupId.current)setBarcodeError(e instanceof Error&&e.name==='Error'?e.message:'Offline or lookup unavailable. Enter the label manually.')}
    finally{if(request===lookupId.current)setBarcodeLoading(false)}
  };

  const handleMealPhotoSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setSnapError(null);
    setSnapResult(null);

    if (!file.type.startsWith('image/')) {
      setSnapError('Please choose a JPEG, PNG, or WebP meal photo.');
      return;
    }

    if(!isSignedIn||!isOnline){setSnapError('Sign in on a connected server for photo estimates. Manual entry works offline.');return}
    if(!window.confirm('Send a resized copy of this meal to Gemini for nutrition estimates? Avoid photos containing faces or personal details.'))return;
    setSnapLoading(true);
    try {
      const image=await createImageBitmap(file);
      const canvas=document.createElement('canvas');
      const factor=Math.min(1,1200/Math.max(image.width,image.height));
      canvas.width=Math.max(1,Math.round(image.width*factor));canvas.height=Math.max(1,Math.round(image.height*factor));
      canvas.getContext('2d')!.drawImage(image,0,0,canvas.width,canvas.height);image.close();
      const imageBase64=canvas.toDataURL('image/jpeg',.82);
      setSnapPreview(imageBase64);
      const res=await authFetch('/api/ai/analyze-meal',{method:'POST',body:JSON.stringify({imageBase64,mimeType:'image/jpeg'})});
      const data=await res.json();
      if(!res.ok || (!data?.items?.length && !Number.isFinite(data?.calories)))throw Error();
      setSnapResult(normalizePlateScanResult(data));setRemovedPlateItems([]);setSnapPortionMult(1);
    }catch{setSnapError('Unable to estimate the meal. You can enter ingredients manually.')}
    finally{setSnapLoading(false)}
  };

  const handleRemovePlateItem = (itemId: string) => {
    setSnapResult((prev) => {
      if (!prev) return prev;
      const target = prev.items.find((i) => i.id === itemId);
      if (target) {
        setRemovedPlateItems((removed) => [...removed, target]);
      }
      return {
        ...prev,
        items: prev.items.filter((i) => i.id !== itemId),
      };
    });
  };

  const handleRestorePlateItems = () => {
    if (removedPlateItems.length === 0) return;
    setSnapResult((prev) =>
      prev ? { ...prev, items: [...prev.items, ...removedPlateItems] } : prev,
    );
    setRemovedPlateItems([]);
  };

  const pct = (val: number, target: number) =>
    Math.min(100, Math.round((val / Math.max(1, target)) * 100));

  return (
    <div className="space-y-6 sm:space-y-8">
      {/* Top Daily Calorie & Nutrition Summary */}
      <section className="grid grid-cols-1 gap-5 md:grid-cols-12 md:items-stretch">
        <div className="flex flex-col justify-between rounded-3xl border border-slate-200 bg-white p-5 sm:p-7 dark:border-slate-800 dark:bg-[#111827] md:col-span-8">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <div>
              <p className="text-xs font-bold text-blue-600 dark:text-blue-400">
                Food &amp; Nutrition · {profile.name} · {profile.goal}
              </p>
              <h1 className="mt-1 font-display text-2xl font-black text-slate-900 sm:text-3xl dark:text-white">
                Today’s Food &amp; Calories
              </h1>
            </div>
            <p className="font-mono-num text-2xl font-black text-slate-900 dark:text-white">
              <AnimatedNumber value={totals.calories} />{' '}
              <span className="text-sm font-semibold text-slate-500 dark:text-slate-400">
                / {profile.targetCalories} kcal
              </span>
            </p>
          </div>

          <p className="mt-2 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
            {nutritionNote.foodFocus}
          </p>

          <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
            {[
              { label: 'Protein', val: totals.protein, target: profile.targetProtein, bar: 'bg-blue-600' },
              { label: 'Carbs', val: totals.carbs, target: profile.targetCarbs, bar: 'bg-violet-500' },
              { label: 'Fat', val: totals.fats, target: profile.targetFats, bar: 'bg-sky-500' },
              { label: 'Fibre', val: todayFibre, target: targetFibre, bar: 'bg-emerald-500' },
            ].map((m) => (
              <div key={m.label} className="space-y-2">
                <div className="flex items-baseline justify-between text-xs">
                  <span className="font-bold text-slate-700 dark:text-slate-200">{m.label}</span>
                  <span className="font-mono-num text-slate-500 dark:text-slate-400">
                    <AnimatedNumber value={m.val} suffix="g" /> / {m.target}g
                  </span>
                </div>
                <SpringProgressBar percent={pct(m.val, m.target)} barClassName={m.bar} />
              </div>
            ))}
          </div>

          {todayMeals.some(m=>m.fibre==null) && <p className="mt-2 text-xs">Fibre total excludes foods without a fibre value.</p>}
          {/* Unified Daily Energy Overview: Consumed vs Active Burned vs Target (§05) */}
          <div className="mt-5 grid grid-cols-2 gap-2.5 rounded-2xl border border-slate-200 bg-slate-50/80 p-3.5 sm:grid-cols-4 dark:border-slate-800 dark:bg-slate-900/60">
            <div>
              <p className="text-[10px] font-bold tracking-wider text-slate-500 uppercase dark:text-slate-400">
                Consumed
              </p>
              <p className="mt-0.5 font-mono-num text-sm font-extrabold text-slate-900 dark:text-white">
                {dailyEnergy.consumedKcal} kcal
              </p>
            </div>
            <div>
              <p className="flex items-center gap-1 text-[10px] font-bold tracking-wider text-slate-500 uppercase dark:text-slate-400">
                <Flame className="h-3 w-3 text-blue-600 dark:text-blue-400" />
                <span>{dailyEnergy.hasWearableOverride?'Active (device)':'Active (est.)'}</span>
              </p>
              <p className="mt-0.5 font-mono-num text-sm font-extrabold text-blue-600 dark:text-blue-400">
                {dailyEnergy.hasWearableOverride || dailyEnergy.activeExerciseKcal > 0
                  ? `${dailyEnergy.activeExerciseKcal} kcal`
                  : 'Unavailable'}
              </p>
            </div>
            <div>
              <p className="text-[10px] font-bold tracking-wider text-slate-500 uppercase dark:text-slate-400">
                Resting BMR (est.)
              </p>
              <p className="mt-0.5 font-mono-num text-sm font-extrabold text-slate-700 dark:text-slate-200">
                {dailyEnergy.estimatedRestingKcal !== null
                  ? `${dailyEnergy.estimatedRestingKcal} kcal`
                  : '—'}
              </p>
            </div>
            <div>
              <p className="text-[10px] font-bold tracking-wider text-slate-500 uppercase dark:text-slate-400">
                Remaining
              </p>
              <p className="mt-0.5 font-mono-num text-sm font-extrabold text-emerald-600 dark:text-emerald-400">
                {dailyEnergy.remainingKcal} kcal
              </p>
            </div>
            <p className="col-span-2 text-[11px] text-slate-500 sm:col-span-4 dark:text-slate-400">
              <strong className="block text-sm mb-1">Total expenditure (est.) {dailyEnergy.estimatedTotalExpenditureKcal == null ? 'unavailable' : dailyEnergy.estimatedTotalExpenditureKcal+' kcal'}</strong>
              {dailyEnergy.estimatedRestingKcal !== null
                ? `Active burn reflects ${dailyEnergy.deduplicatedSessionsCount} deduplicated session(s) today. Resting BMR is an estimate from your profile measurements.`
                : 'Add your age, height, and body weight in Account to estimate resting daily expenditure alongside active exercise burn.'}
            </p>
          </div>
        </div>

        {/* Hydration (Water) & Coffee Card (§48) */}
        <div className="flex flex-col justify-between gap-4 rounded-3xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#111827] md:col-span-4">
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Droplets className="h-4 w-4 text-sky-500" />
                <h2 className="font-display text-sm font-extrabold text-slate-900 dark:text-white">
                  Daily Water
                </h2>
              </div>
              <span className="font-mono-num text-xs font-bold text-sky-600 dark:text-sky-400">
                {waterMl} / {waterTargetMl} ml
              </span>
            </div>
            <SpringProgressBar percent={pct(waterMl, waterTargetMl)} barClassName="bg-sky-500" />
            <div className="flex gap-2">
              <button
                type="button"
                disabled={!canWriteProfile || waterMl <= 0}
                onClick={() => onUpdateHydration?.({ waterDeltaMl: -250 })}
                aria-label="Remove 250 ml of water"
                className="flex min-h-[40px] flex-1 items-center justify-center gap-1 rounded-xl border border-slate-200 text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-40 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <Minus className="h-3.5 w-3.5" />
                <span>250 ml</span>
              </button>
              <button
                type="button"
                disabled={!canWriteProfile}
                onClick={() => onUpdateHydration?.({ waterDeltaMl: 250 })}
                aria-label="Add 250 ml glass of water"
                className="flex min-h-[40px] flex-1 items-center justify-center gap-1 rounded-xl bg-sky-600 text-xs font-bold text-white hover:bg-sky-700 disabled:opacity-40"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>250 ml</span>
              </button>
            </div>
          </div>

          <div className="border-t border-slate-100 pt-3.5 space-y-2.5 dark:border-slate-800">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Coffee className="h-4 w-4 text-amber-600 dark:text-amber-400" />
                <h2 className="font-display text-sm font-extrabold text-slate-900 dark:text-white">
                  Coffee &amp; Caffeine
                </h2>
              </div>
              <span className="font-mono-num text-xs font-bold text-slate-700 dark:text-slate-200">
                {coffeeCups} {coffeeCups === 1 ? 'cup' : 'cups'}
              </span>
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                disabled={!canWriteProfile || coffeeCups <= 0}
                onClick={() => onUpdateHydration?.({ coffeeDeltaCups: -1 })}
                aria-label="Remove one cup of coffee"
                className="flex min-h-[40px] flex-1 items-center justify-center gap-1 rounded-xl border border-slate-200 text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-40 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <Minus className="h-3.5 w-3.5" />
                <span>1 cup</span>
              </button>
              <button
                type="button"
                disabled={!canWriteProfile}
                onClick={() => onUpdateHydration?.({ coffeeDeltaCups: 1 })}
                aria-label="Add one cup of coffee"
                className="flex min-h-[40px] flex-1 items-center justify-center gap-1 rounded-xl border border-amber-200 bg-amber-50 text-xs font-bold text-amber-800 hover:bg-amber-100 disabled:opacity-40 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>1 cup</span>
              </button>
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              {coffeeCups >= 4
                ? 'Higher caffeine day — consider switching to water or herbal tea later to protect sleep.'
                : 'Pair morning coffee with water to stay hydrated for training.'}
            </p>
          </div>
        </div>
      </section>

      {!canWriteProfile && (
        <div
          role="status"
          className="rounded-2xl border border-amber-300/60 bg-amber-50 px-4 py-3 text-xs text-amber-900 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-200"
        >
          Viewing <strong>{profile.name}</strong>’s food log in read-only mode. Switch to your own profile on Progress to add or remove items.
        </div>
      )}

      {/* Main Split: 2-column layout on tablet/desktop */}
      <div className="grid grid-cols-1 gap-6 md:grid-cols-12">
        <section className="min-w-0 space-y-4 md:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white">
              Quick-Add Food &amp; Smoothies
            </h2>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={!canWriteProfile}
                onClick={() => {
                  setEditingMeal(null);
                  setShowCalculator(true);
                }}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-blue-600 px-3.5 text-xs font-bold text-white shadow-xs hover:bg-blue-700 disabled:opacity-50"
              >
                <Calculator className="h-4 w-4" />
                <span>Ingredient Calculator</span>
              </button>
              <button
                type="button"
                disabled={!canWriteProfile}
                onClick={() => setShowManual((v) => !v)}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              >
                <Utensils className="h-4 w-4 text-blue-600 dark:text-blue-400" />
                <span>{showManual ? 'Close Manual' : 'Manual'}</span>
              </button>
            </div>
          </div>

          <label className="block text-sm font-semibold">Search food and smoothies
            <input className="mt-1 min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 dark:bg-slate-900 dark:border-slate-600" type="search" value={query} placeholder="Name or brand" onChange={e=>setQuery(e.target.value)} />
          </label>
          {!filteredCatalog.length&&<p role="status">No match. Try another category or enter the label manually.</p>}
          <CollapsibleSection open={showManual}>
            <form
              onSubmit={handleManualSubmit}
              className="space-y-3 rounded-2xl border border-blue-200 bg-blue-50/40 p-4 dark:border-blue-900/60 dark:bg-blue-950/20"
            >
              <p className="text-xs font-semibold text-slate-900 dark:text-white">
                Add your own meal (works offline)
              </p>
              <div>
                <label htmlFor="manual-meal-name" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Meal or food name
                </label>
                <input
                  id="manual-meal-name"
                  type="text"
                  required
                  value={manualName}
                  onChange={(e) => setManualName(e.target.value)}
                  placeholder="e.g. Grilled Chicken & Brown Rice"
                  className="mt-1 w-full min-h-[44px] rounded-xl border border-slate-200 bg-white px-3.5 text-base sm:text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                />
              </div>
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-5">
                {[
                  { id: 'manual-kcal', label: 'Calories', value: manualKcal, setter: setManualKcal },
                  { id: 'manual-p', label: 'Protein (g)', value: manualProtein, setter: setManualProtein },
                  { id: 'manual-c', label: 'Carbs (g)', value: manualCarbs, setter: setManualCarbs },
                  { id: 'manual-f', label: 'Fat (g)', value: manualFats, setter: setManualFats },
                  { id: 'manual-fib', label: 'Fibre (g)', value: manualFibre, setter: setManualFibre },
                ].map((field) => (
                  <div key={field.id}>
                    <label htmlFor={field.id} className="block text-[11px] font-medium text-slate-600 dark:text-slate-400">
                      {field.label}
                    </label>
                    <input
                      id={field.id}
                      type="number"
                      min={0}
                      inputMode="numeric"
                      required={field.id!=='manual-fib'} step="any" value={field.value}
                      onChange={(e) => field.setter(e.target.value)}
                      className="mt-1 w-full min-h-[44px] rounded-xl border border-slate-200 bg-white px-3 font-mono-num text-base sm:text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                    />
                  </div>
                ))}
              </div>
              <motion.button
                type="submit"
                whileTap={{ scale: 0.98 }}
                transition={TACTILE_SPRING}
                className="w-full min-h-[44px] rounded-xl bg-blue-600 px-4 text-xs font-semibold text-white hover:bg-blue-700"
              >
                Add to Today’s Food
              </motion.button>
              <button type="submit" value="calculate" className="min-h-11 font-semibold underline">Adjust ingredients or plan</button>
            </form>
          </CollapsibleSection>

          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div
              role="tablist"
              aria-label="Food categories"
              className="flex gap-1.5 overflow-x-auto no-scrollbar rounded-2xl bg-slate-200/70 p-1 dark:bg-slate-900"
            >
              {(['All', 'Everyday Meals', 'Cafe Smoothies', 'Goal Smoothies', 'Quick Snacks'] as const).map((cat) => {
                const isActive = category === cat;
                return (
                  <button
                    key={cat}
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    onClick={() => setCategory(cat)}
                    className={`relative min-h-[44px] rounded-xl px-3.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                      isActive
                        ? 'text-slate-900 dark:text-white'
                        : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                    }`}
                  >
                    {isActive && (
                      <motion.span
                        layoutId="fuel-category-pill"
                        transition={CARD_BOUNDS_SPRING}
                        aria-hidden="true"
                        className="absolute inset-0 rounded-xl bg-white shadow-sm dark:bg-slate-800"
                      />
                    )}
                    <span className="relative z-10">{cat}</span>
                  </button>
                );
              })}
            </div>

            {/* Portion Multiplier Bar with Shared-Element Pill */}
            <div className="flex items-center justify-between gap-2 rounded-2xl border border-slate-200 bg-white px-2.5 py-1 dark:border-slate-800 dark:bg-[#111827] shrink-0">
              <span className="pl-1 text-[11px] font-bold tracking-wider uppercase text-slate-500 dark:text-slate-400">
                Portion
              </span>
              <div className="flex items-center gap-1" role="group" aria-label="Portion size">
                {PORTION_MULTIPLIERS.map((p) => {
                  const isActive = portionMult === p.value;
                  return (
                    <button
                      key={p.label}
                      type="button"
                      aria-pressed={isActive}
                      onClick={() => setPortionMult(p.value)}
                      className={`relative min-h-[40px] min-w-[40px] rounded-xl px-2 font-mono-num text-xs font-bold transition-colors ${
                        isActive
                          ? 'text-white'
                          : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
                      }`}
                    >
                      {isActive && (
                        <motion.span
                          layoutId="fuel-portion-pill"
                          transition={CARD_BOUNDS_SPRING}
                          aria-hidden="true"
                          className="absolute inset-0 rounded-xl bg-blue-600 shadow-sm"
                        />
                      )}
                      <span className="relative z-10">{p.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          <p className="text-xs text-slate-500 dark:text-slate-400">
            Tap any meal card to view ingredients, servings &amp; micronutrients — or tap <strong className="text-blue-600 dark:text-blue-400">+</strong> to quick-log straight away.
          </p>

          <motion.div
            key={category}
            variants={STAGGER_CONTAINER_VARIANTS}
            initial="hidden"
            animate="visible"
            className="grid grid-cols-1 gap-3 sm:grid-cols-2"
          >
            {filteredCatalog.map((item) => {
              const scaled = scaleMealMacros(item, portionMult);
              const isFav = favouriteMealIds.includes(item.id);
              return (
                <motion.div
                  key={item.id}
                  variants={STAGGER_ITEM_VARIANTS}
                  whileHover={{ y: -3 }}
                  whileTap={{ scale: 0.978 }}
                  transition={TACTILE_SPRING}
                  role="button"
                  tabIndex={0}
                  onClick={() =>
                    setSelectedDetail(
                      getMealDetailForItem(
                        item,
                        profile,
                        regionHint,
                        BRAND_ASSETS.smoothiesKitchen,
                      ),
                    )
                  }
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setSelectedDetail(
                        getMealDetailForItem(
                          item,
                          profile,
                          regionHint,
                          BRAND_ASSETS.smoothiesKitchen,
                        ),
                      );
                    }
                  }}
                  className="group flex cursor-pointer flex-col justify-between rounded-2xl border border-slate-200 bg-white p-4 text-left transition-colors hover:border-blue-400 hover:shadow-[0_10px_24px_rgba(37,99,235,0.08)] dark:border-slate-800 dark:bg-[#111827] dark:hover:border-blue-500"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                      <span className="truncate">
                        {item.brand} · {item.serving}
                      </span>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {isFav && <Star className="h-3.5 w-3.5 fill-blue-500 text-blue-500" />}
                        {item.focusNote && (
                          <span className="font-bold text-blue-600 dark:text-blue-400">
                            {item.focusNote}
                          </span>
                        )}
                      </div>
                    </div>
                    <p className="mt-1.5 text-sm font-extrabold text-slate-900 dark:text-white">
                      {item.name}
                    </p>
                  </div>
                  <div className="mt-3 flex items-center justify-between border-t border-slate-100 pt-2.5 dark:border-slate-800">
                    <span className="font-mono-num text-xs text-slate-600 dark:text-slate-300">
                      <strong className="text-slate-900 dark:text-white">
                        <AnimatedNumber value={scaled.calories} suffix=" kcal" />
                      </strong>{' '}
                      · P {scaled.protein}g · C {scaled.carbs}g · F {scaled.fats}g
                    </span>
                    <motion.button
                      type="button"
                      disabled={!canWriteProfile}
                      whileHover={{ scale: 1.08 }}
                      whileTap={{ scale: 0.88 }}
                      transition={TACTILE_SPRING}
                      aria-label={`Quick add ${item.name}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        quickAddCatalogItem(item);
                      }}
                      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50 transition-colors"
                    >
                      <Plus className="h-4 w-4" />
                    </motion.button>
                  </div>
                </motion.div>
              );
            })}
          </motion.div>
        </section>

        <aside className="space-y-6 md:col-span-5">
          {/* Eaten Today */}
          <div className="rounded-3xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#111827]">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                Eaten Today ({todayMeals.length})
              </h2>
              <span className="font-mono-num text-xs font-semibold text-blue-600 dark:text-blue-400">
                <AnimatedNumber value={totals.calories} suffix=" kcal" />
              </span>
            </div>

            {todayMeals.length === 0 ? (
              <div className="mt-4 rounded-2xl border border-dashed border-slate-200 bg-slate-50/70 p-4 text-xs leading-relaxed text-slate-500 dark:border-slate-800 dark:bg-slate-900/40 dark:text-slate-400">
                Nothing logged yet today for {profile.name}. Tap any meal or smoothie on the left, scan a barcode, or add a meal manually.
              </div>
            ) : (
              <ul className="mt-4 divide-y divide-slate-100 dark:divide-slate-800">
                <AnimatePresence initial={false}>
                  {todayMeals.map((meal) => (
                    <motion.li
                      key={meal.id}
                      layout
                      initial={{ opacity: 0, y: -10 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, x: -24, height: 0 }}
                      transition={TACTILE_SPRING}
                      className="flex items-center justify-between gap-3 py-3 overflow-hidden"
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <p className="truncate text-sm font-semibold text-slate-900 dark:text-white">{meal.name}</p>
                          {meal.goalFitLabel && (
                            <span className="rounded-full bg-blue-50 px-2 py-0.5 text-[10px] font-bold text-blue-700 dark:bg-blue-950/50 dark:text-blue-300">
                              {meal.goalFitLabel}
                            </span>
                          )}
                        </div>
                        <p className="font-mono-num text-xs text-slate-500 dark:text-slate-400">
                          {meal.calories} kcal · P {meal.protein}g · C {meal.carbs}g · F {meal.fats}g
                          {typeof meal.fibre === 'number' ? ` · Fibre ${meal.fibre}g` : ''}
                        </p>
                        {meal.loggedAtIso && (
                          <p className="mt-0.5 text-[11px] text-slate-400 dark:text-slate-500">
                            {formatShortTimestamp(meal.loggedAtIso)}
                          </p>
                        )}
                      </div>
                      {canWriteProfile && (
                        <div className="flex items-center gap-1 shrink-0">
                          <motion.button
                            type="button"
                            whileTap={{ scale: 0.88 }}
                            transition={TACTILE_SPRING}
                            onClick={() => {
                              setEditingMeal(meal);
                              setShowCalculator(true);
                            }}
                            aria-label={`Edit and recalculate ${meal.name}`}
                            className="flex h-10 w-10 items-center justify-center rounded-xl text-slate-400 hover:bg-blue-50 hover:text-blue-600 dark:hover:bg-blue-950/40"
                          >
                            <Pencil className="h-4 w-4" />
                          </motion.button>
                          <motion.button
                            type="button"
                            whileTap={{ scale: 0.88 }}
                            transition={TACTILE_SPRING}
                            onClick={() => {if(confirm('Remove '+meal.name+' from the log?'))onRemoveMeal(meal.id)}}
                            aria-label={`Remove ${meal.name}`}
                            className="flex h-10 w-10 items-center justify-center rounded-xl text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/40"
                          >
                            <Trash2 className="h-4 w-4" />
                          </motion.button>
                        </div>
                      )}
                    </motion.li>
                  ))}
                </AnimatePresence>
              </ul>
            )}
          </div>

          {/* Barcode Lookup + Live Camera Scanner (§17) */}
          <div className="rounded-3xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#111827]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Barcode className="h-5 w-5 text-blue-600 dark:text-blue-400" />
                <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
                  Barcode Scanner
                </h3>
              </div>
              <div className="flex items-center gap-2">
                {!isOnline && (
                  <span className="inline-flex items-center gap-1 text-[11px] font-medium text-amber-600 dark:text-amber-400">
                    <WifiOff className="h-3.5 w-3.5" />
                    <span>Offline</span>
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => setShowLiveScanner(true)}
                  className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl bg-blue-600 px-3 text-xs font-bold text-white hover:bg-blue-700"
                >
                  <ScanLine className="h-3.5 w-3.5" />
                  <span>Scan</span>
                </button>
              </div>
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                lookupBarcode();
              }}
              className="mt-3 flex gap-2"
            >
              <label htmlFor="barcode-input" className="sr-only">
                Barcode number
              </label>
              <input
                id="barcode-input"
                type="text"
                inputMode="numeric"
                value={barcodeInput}
                onChange={(e) => {lookupId.current++;setBarcodeResult(null);setBarcodeLoading(false);setBarcodeError(null);setBarcodeInput(e.target.value)}}
                placeholder="Enter barcode number"
                className="flex-1 min-w-0 min-h-[44px] rounded-xl border border-slate-200 bg-slate-50 px-3.5 font-mono-num text-base sm:text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
              />
              <button
                type="submit"
                disabled={barcodeLoading}
                className="min-h-[44px] rounded-xl bg-blue-600 px-4 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-60 whitespace-nowrap shrink-0"
              >
                {barcodeLoading ? 'Looking up…' : 'Look Up'}
              </button>
            </form>

            <p className="mt-2 text-xs text-slate-600 dark:text-slate-300">Only the barcode goes to <a href="https://world.openfoodfacts.org/" target="_blank" rel="noreferrer" className="underline">Open Food Facts</a>. Check results against the pack.</p>
            {barcodeError && (
              <p role="alert" className="mt-3 text-xs font-medium text-rose-600 dark:text-rose-400">
                {barcodeError}
              </p>
            )}

            {barcodeResult && (() => {
              const scaled = scaleMealMacros(barcodeResult, barcodePortionMult);
              const multLabel =
                PORTION_MULTIPLIERS.find((p) => p.value === barcodePortionMult)?.label ??
                String(barcodePortionMult);
              return (
                <div className="mt-4 rounded-2xl border border-blue-200 bg-blue-50/50 p-4 dark:border-blue-900/60 dark:bg-blue-950/25">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        {barcodeResult.brand} · {barcodeResult.serving}
                      </p>
                      <p className="mt-0.5 text-sm font-bold text-slate-900 dark:text-white">
                        {barcodeResult.name}
                      </p>
                    </div>
                    <span className="font-mono-num shrink-0 text-sm font-bold text-blue-600 dark:text-blue-400">
                      {scaled.calories} kcal
                    </span>
                  </div>

                  <p className="mt-2 text-sm">Fibre {barcodeResult.fibre==null?'unknown':(barcodeResult.fibre*barcodePortionMult).toFixed(1)+' g'}</p>
                  <button className="min-h-11 text-sm font-bold underline" disabled={!canWriteProfile} onClick={()=>{
                    setEditingMeal({...scaled,id:'',name:barcodeResult.name,profileKey:profile.profileKey,source:barcodeResult.brand,mealSlot:'Lunch',loggedDate:todayDate,
                      fibre:barcodeResult.fibre==null?undefined:barcodeResult.fibre*barcodePortionMult,
                      ingredients:[{id:barcodeResult.serving==='100 ml'?'scan-ml':'scan',name:barcodeResult.name,grams:100*barcodePortionMult,caloriesPer100g:barcodeResult.calories,proteinPer100g:barcodeResult.protein,carbsPer100g:barcodeResult.carbs,fatsPer100g:barcodeResult.fats,fibrePer100g:barcodeResult.fibre??0}]});
                    setShowCalculator(true);
                  }}>Adjust ingredients or plan</button>
                  {/* 3 Macro Cards */}
                  <div className="mt-3 grid grid-cols-3 gap-2">
                    {[
                      { label: 'PROTEIN', value: `${scaled.protein}g`, accent: 'text-blue-600 dark:text-blue-400' },
                      { label: 'CARBS', value: `${scaled.carbs}g`, accent: 'text-violet-700 dark:text-violet-400' },
                      { label: 'FAT', value: `${scaled.fats}g`, accent: 'text-sky-600 dark:text-sky-400' },
                    ].map((tile) => (
                      <div
                        key={tile.label}
                        className="rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-center dark:border-slate-800 dark:bg-slate-900"
                      >
                        <p className="text-[10px] font-bold tracking-wider text-slate-500 dark:text-slate-400">
                          {tile.label}
                        </p>
                        <p className={`mt-0.5 font-mono-num text-sm font-bold ${tile.accent}`}>
                          {tile.value}
                        </p>
                      </div>
                    ))}
                  </div>

                  {/* Portion Selector */}
                  <div className="mt-3 flex items-center justify-between gap-2">
                    <span className="text-[11px] font-bold tracking-wider uppercase text-slate-500 dark:text-slate-400">
                      Portion
                    </span>
                    <div className="flex gap-1" role="group" aria-label="Barcode portion size">
                      {PORTION_MULTIPLIERS.map((p) => (
                        <button
                          key={p.label}
                          type="button"
                          onClick={() => setBarcodePortionMult(p.value)}
                          className={`min-h-[38px] min-w-[40px] rounded-lg font-mono-num text-xs font-bold ${
                            barcodePortionMult === p.value
                              ? 'bg-blue-600 text-white'
                              : 'border border-slate-200 bg-white text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200'
                          }`}
                        >
                          {p.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <button
                    type="button"
                    disabled={!canWriteProfile}
                    onClick={() => {
                      onLogMeal({
                        profileKey: profile.profileKey,
                        name:
                          barcodePortionMult === 1
                            ? barcodeResult.name
                            : `${barcodeResult.name} (${multLabel}×)`,
                        source: barcodeResult.brand,
                        calories: scaled.calories,
                        protein: scaled.protein,
                        carbs: scaled.carbs,
                        fats: scaled.fats,
                        mealSlot: 'Barcode Scan', fibre:barcodeResult.fibre==null?undefined:Math.round(barcodeResult.fibre*barcodePortionMult*10)/10,
                        loggedDate: getLocalIsoDate(),
                        loggedAtIso: new Date().toISOString(),
                      });
                      setBarcodeResult(null);
                      setBarcodePortionMult(1);
                    }}
                    className="mt-3 w-full min-h-[44px] rounded-xl bg-blue-600 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
                  >
                    Save Food ({scaled.calories} kcal)
                  </button>
                </div>
              );
            })()}
          </div>

          {/* Snap Meal Photo — Itemised Plate Breakdown */}
          <div className="rounded-3xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#111827]">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Camera className="h-5 w-5 text-blue-600 dark:text-blue-400" />
                <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
                  Snap Meal Photo
                </h3>
              </div>
            </div>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              {isSignedIn
                ? 'Snap your plate to see each item, honest calorie range, and remove anything you skipped.'
                : 'Sign in to analyse photos or use Manual entry offline.'}
            </p>

            <label className="mt-3 flex min-h-[48px] cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-blue-300 bg-blue-50/40 px-4 py-3 text-xs font-semibold text-slate-800 hover:border-blue-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200">
              <Camera className="h-4 w-4 text-blue-600 dark:text-blue-400" />
              <span>{snapLoading ? 'Estimating Plate…' : 'Choose or Take Meal Photo'}</span>
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                capture="environment"
                onChange={handleMealPhotoSelected}
                className="sr-only"
              />
            </label>

            {snapError && (
              <p role="alert" className="mt-3 text-xs font-medium text-rose-600 dark:text-rose-400">
                {snapError}
              </p>
            )}

            <AnimatePresence>
              {snapResult && (() => {
                const totalsPlate = calculatePlateTotals(snapResult.items, snapPortionMult);
                const multLabel =
                  PORTION_MULTIPLIERS.find((p) => p.value === snapPortionMult)?.label ??
                  String(snapPortionMult);
                return (
                  <motion.div
                    key="snap-plate-result"
                    initial={{ opacity: 0, y: 12, scale: 0.98 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: 8, scale: 0.98 }}
                    transition={TACTILE_SPRING}
                    className="mt-4 rounded-2xl border border-blue-200 bg-blue-50/40 p-4 dark:border-blue-900/60 dark:bg-slate-900/80"
                  >
                    {/* Thumbnail + Title + Honest Calorie Range */}
                    <div className="flex items-center gap-3">
                      {snapPreview && (
                        <img
                          src={snapPreview}
                          alt="Uploaded meal preview"
                          className="h-16 w-16 shrink-0 rounded-2xl object-cover border border-slate-200 dark:border-slate-700"
                        />
                      )}
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-extrabold text-slate-900 dark:text-white">
                          {snapResult.name}
                        </p>
                        <p className="mt-0.5 font-mono-num text-xl font-black tracking-tight text-blue-600 dark:text-blue-400">
                          <AnimatedNumber value={totalsPlate.caloriesMin} />–
                          <AnimatedNumber value={totalsPlate.caloriesMax} />{' '}
                          <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                            kcal · estimate
                          </span>
                        </p>
                      </div>
                    </div>

                    {/* Honest Variance Note */}
                    <div className="mt-3 flex items-start gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-[11px] leading-relaxed text-slate-600 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-300">
                      <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-blue-600 dark:text-blue-400" />
                      <span>{snapResult.varianceNote}</span>
                    </div>

                    {/* 3 Crisp Macro Cards */}
                    <div className="mt-3 grid grid-cols-3 gap-2">
                      {[
                        { label: 'PROTEIN', num: totalsPlate.protein, accent: 'text-blue-600 dark:text-blue-400' },
                        { label: 'CARBS', num: totalsPlate.carbs, accent: 'text-slate-900 dark:text-white' },
                        { label: 'FAT', num: totalsPlate.fats, accent: 'text-sky-600 dark:text-sky-400' },
                      ].map((tile) => (
                        <div
                          key={tile.label}
                          className="rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-center dark:border-slate-800 dark:bg-slate-950"
                        >
                          <p className="text-[10px] font-bold tracking-wider text-slate-500 dark:text-slate-400">
                            {tile.label}
                          </p>
                          <p className={`mt-0.5 font-mono-num text-sm font-extrabold ${tile.accent}`}>
                            <AnimatedNumber value={tile.num} suffix=" g" />
                          </p>
                        </div>
                      ))}
                    </div>

                    {/* On The Plate — Animated Removable Item Breakdown */}
                    <div className="mt-3.5">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="font-bold tracking-wider uppercase text-slate-500 dark:text-slate-400">
                          On the plate
                        </span>
                        <span className="font-mono-num text-slate-500 dark:text-slate-400">
                          {snapResult.items.length} {snapResult.items.length === 1 ? 'item' : 'items'}
                        </span>
                      </div>

                      {snapResult.items.length > 0 ? (
                        <ul className="mt-2 divide-y divide-slate-100 rounded-2xl border border-slate-200 bg-white px-3 dark:divide-slate-800 dark:border-slate-800 dark:bg-slate-950 overflow-hidden">
                          <AnimatePresence initial={false}>
                            {snapResult.items.map((item) => {
                              const itemKcal = Math.round(item.calories * snapPortionMult);
                              const itemGrams = Math.round(item.grams * snapPortionMult);
                              return (
                                <motion.li
                                  key={item.id}
                                  layout
                                  initial={{ opacity: 0, height: 0 }}
                                  animate={{ opacity: 1, height: 'auto' }}
                                  exit={{ opacity: 0, x: -24, height: 0 }}
                                  transition={TACTILE_SPRING}
                                  className="flex items-center justify-between gap-2 py-2.5 overflow-hidden"
                                >
                                  <div className="min-w-0">
                                    <p className="truncate text-xs font-bold text-slate-900 dark:text-white">
                                      {item.name}
                                    </p>
                                    <p className="font-mono-num text-[11px] text-slate-500 dark:text-slate-400">
                                      ~{itemGrams} g · P {Math.round(item.protein * snapPortionMult)}g
                                    </p>
                                  </div>
                                  <div className="flex items-center gap-2 shrink-0">
                                    <span className="font-mono-num text-xs font-bold text-slate-800 dark:text-slate-200">
                                      <AnimatedNumber value={itemKcal} />
                                    </span>
                                    <motion.button
                                      type="button"
                                      whileTap={{ scale: 0.84 }}
                                      transition={TACTILE_SPRING}
                                      onClick={() => handleRemovePlateItem(item.id)}
                                      aria-label={`Remove ${item.name} from plate`}
                                      className="flex h-7 w-7 items-center justify-center rounded-full bg-slate-100 text-slate-500 hover:bg-rose-50 hover:text-rose-600 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-rose-950/50 dark:hover:text-rose-400"
                                    >
                                      <X className="h-3.5 w-3.5" />
                                    </motion.button>
                                  </div>
                                </motion.li>
                              );
                            })}
                          </AnimatePresence>
                        </ul>
                      ) : (
                        <div className="mt-2 rounded-2xl border border-dashed border-slate-300 bg-white p-3 text-center text-xs text-slate-500 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-400">
                          All items removed from this plate.
                        </div>
                      )}

                      {removedPlateItems.length > 0 && (
                        <button
                          type="button"
                          onClick={handleRestorePlateItems}
                          className="mt-2 inline-flex items-center gap-1 text-[11px] font-bold text-blue-600 hover:underline dark:text-blue-400"
                        >
                          <RotateCcw className="h-3 w-3" />
                          <span>Restore {removedPlateItems.length} removed {removedPlateItems.length === 1 ? 'item' : 'items'}</span>
                        </button>
                      )}
                    </div>

                    {/* Portion Selector */}
                    <div className="mt-3.5 flex items-center justify-between gap-2">
                      <span className="text-[11px] font-bold tracking-wider uppercase text-slate-500 dark:text-slate-400">
                        Portion
                      </span>
                      <div className="flex gap-1" role="group" aria-label="Photo meal portion size">
                        {PORTION_MULTIPLIERS.map((p) => {
                          const isActive = snapPortionMult === p.value;
                          return (
                            <button
                              key={p.label}
                              type="button"
                              onClick={() => setSnapPortionMult(p.value)}
                              className={`relative min-h-[38px] min-w-[40px] rounded-xl font-mono-num text-xs font-bold transition-colors ${
                                isActive
                                  ? 'text-white'
                                  : 'border border-slate-200 bg-white text-slate-700 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200'
                              }`}
                            >
                              {isActive && (
                                <motion.span
                                  layoutId="snap-portion-pill"
                                  transition={CARD_BOUNDS_SPRING}
                                  aria-hidden="true"
                                  className="absolute inset-0 rounded-xl bg-blue-600 shadow-sm"
                                />
                              )}
                              <span className="relative z-10">{p.label}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <p className="mt-2.5 text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
                      {snapResult.coachingNote}
                    </p>

                    <button type="button" className="min-h-11 font-semibold underline" disabled={!canWriteProfile || totalsPlate.calories <= 0}
                      onClick={()=>{
                        setEditingMeal({id:'',profileKey:profile.profileKey,source:'Photo Estimate',name:snapResult.name,
                          mealSlot:'Photo Log',loggedDate:todayDate,...totalsPlate});
                        setShowCalculator(true);
                      }}>Adjust meal or plan</button>
                    <motion.button
                      type="button"
                      disabled={!canWriteProfile || totalsPlate.calories <= 0}
                      whileTap={{ scale: 0.975 }}
                      transition={TACTILE_SPRING}
                      onClick={() => {
                        onLogMeal({
                          profileKey: profile.profileKey,
                          name:
                            snapPortionMult === 1
                              ? snapResult.name
                              : `${snapResult.name} (${multLabel}×)`,
                          source: 'Photo Estimate',
                          calories: totalsPlate.calories,
                          protein: totalsPlate.protein,
                          carbs: totalsPlate.carbs,
                          fats: totalsPlate.fats,
                          mealSlot: 'Photo Log',
                          loggedDate: getLocalIsoDate(),
                          loggedAtIso: new Date().toISOString(),
                        });
                        setSnapResult(null);
                        setRemovedPlateItems([]);
                        setSnapPortionMult(1);
                      }}
                      className="mt-3 w-full min-h-[46px] rounded-2xl bg-blue-600 text-xs font-extrabold text-white shadow-sm hover:bg-blue-700 disabled:opacity-50"
                    >
                      Save Meal · ~<AnimatedNumber value={totalsPlate.calories} suffix=" kcal" />
                    </motion.button>
                  </motion.div>
                );
              })()}
            </AnimatePresence>
          </div>
        </aside>
      </div>

      <section className="space-y-3 rounded-3xl border border-slate-200 p-5 dark:border-slate-700">
        <h2 className="font-bold text-xl">Meal plan and history</h2>
        <p className="text-sm">Plan meals in the ingredient calculator. Only logged meals count towards intake.</p>
        {[plans,profileMeals].map((items,i)=><details key={i} open={i===0||undefined}>
          <summary className="cursor-pointer py-3 font-semibold">{i?'Logged meals':'Meal plan'} ({items.length})</summary>
          {[...new Set(items.map(m=>m.loggedDate))].sort((a,b)=>i?b.localeCompare(a):a.localeCompare(b)).map(date=>{
            const day=items.filter(m=>m.loggedDate===date);
            const t=sumMealMacros(day);
            return <div key={date} className="mt-3 space-y-1">
              <h3 className="font-bold">{date} · {t.calories} kcal</h3>
              <p className="text-sm">Protein {t.protein} g · Carbs {t.carbs} g · Fat {t.fats} g · Fibre {day.every(m=>m.fibre!=null)?day.reduce((n,m)=>n+(m.fibre??0),0).toFixed(1)+' g':'incomplete'}</p>
              {day.map(m=><div key={m.id} className="py-2 border-t border-slate-200 dark:border-slate-700">
                <strong>{m.name}</strong> · {m.mealSlot} · {m.calories} kcal
                {canWriteProfile&&<div className="flex gap-4 flex-wrap font-bold text-sm text-blue-700 dark:text-blue-300">
                  <button className="min-h-11" onClick={()=>{setEditingMeal(m);setShowCalculator(true)}}>Edit</button>
                  <button className="min-h-11" onClick={()=>{setEditingMeal({...m,id:'',loggedDate:todayDate,loggedAtIso:undefined});setShowCalculator(true)}}>Reuse</button>
                  <button className="min-h-11" onClick={()=>{const {id,goalFitLabel,...row}=m;onLogMeal({...row,loggedDate:getLocalIsoDate(),loggedAtIso:new Date().toISOString()})}}>{i?'Repeat today':'Log today'}</button>
                  <button className="min-h-11" onClick={()=>{if(confirm('Remove '+m.name+'?')){if(i)onRemoveMeal(m.id);else updatePlans(plans.filter(p=>p.id!==m.id))}}}>Delete</button>
                </div>}
              </div>)}
            </div>
          })}
        </details>)}
        <div className="flex gap-4 flex-wrap font-semibold">
          {onOpenCoach&&<button className="min-h-11 underline" onClick={onOpenCoach}>Ask a coach</button>}
          {onOpenReports&&<button className="min-h-11 underline" onClick={onOpenReports}>Reports</button>}
        </div>
      </section>

      {/* Weekly Meal Ideas Strip */}
      <section className="rounded-3xl border border-slate-200 bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-[#111827]">
        <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
          7-Day Meal Ideas
        </h2>
        <div className="mt-4 flex gap-3 overflow-x-auto pb-1 no-scrollbar md:grid md:grid-cols-2 lg:grid-cols-7 md:overflow-visible">
          {WEEKLY_MEAL_IDEAS.map((row) => (
            <div
              key={row.day}
              className="min-w-[180px] shrink-0 rounded-2xl border border-slate-200 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-900/60 md:min-w-0"
            >
              <p className="text-xs font-extrabold text-blue-600 dark:text-blue-400">{row.day}</p>
              <p className="mt-1 text-xs font-bold text-slate-900 dark:text-white">{row.focus}</p>
              <p className="mt-1.5 text-[11px] leading-relaxed text-slate-600 dark:text-slate-400">{row.anchor}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Rich Meal Detail Sheet with Ingredient Holder Cards & Serving Stepper */}
      <MealDetailSheet
        detail={selectedDetail}
        onClose={() => setSelectedDetail(null)}
        canWrite={canWriteProfile}
        isFavourite={selectedDetail ? favouriteMealIds.includes(selectedDetail.id) : false}
        onToggleFavourite={toggleFavouriteMeal}
        onLogMeal={(payload,calculate) => {
          if (calculate) {
            setEditingMeal({...payload, id:'', profileKey: profile.profileKey, loggedDate:todayDate});
            setShowCalculator(true);return;
          }
          onLogMeal({
            profileKey: profile.profileKey,
            ...payload,
            loggedDate: getLocalIsoDate(),
            loggedAtIso: new Date().toISOString(),
          });
        }}
      />

      {/* Live Rear-Camera Barcode Scanner (§17) */}
      <LiveBarcodeScannerModal
        open={showLiveScanner}
        onClose={() => setShowLiveScanner(false)}
        onDetected={(code) => {
          void lookupBarcode(code);
        }}
      />

      {/* Interactive Real-Time Calorie, Macro & Fibre Calculator (§05, §17, §48) */}
      <MealCalculatorSheet
        open={showCalculator}
        profile={profile}
        editingMeal={editingMeal}
        loggedMeals={profileMeals}
        onPlan={(row,previous)=>{
          const id=previous?.startsWith('plan-')?previous:'plan-'+Date.now();
          return updatePlans([{...row,id},...plans.filter(p=>p.id!==id)]);
        }}
        todayConsumed={{
          calories: totals.calories,
          protein: totals.protein,
          carbs: totals.carbs,
          fats: totals.fats,
          fibre: todayFibre,
        }}
        trainedToday={trainedToday}
        canWrite={canWriteProfile}
        onClose={() => {
          setShowCalculator(false);
          setEditingMeal(null);
        }}
        onSaveMeal={(mealData, replaceMealId) => {
          if (replaceMealId && onUpdateMeal) {
            onUpdateMeal(replaceMealId, mealData);
          } else if (replaceMealId) {
            onRemoveMeal(replaceMealId);
            onLogMeal(mealData);
          } else {
            onLogMeal(mealData);
          }
        }}
      />
    </div>
  );
};
