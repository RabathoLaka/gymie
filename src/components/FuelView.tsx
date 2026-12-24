import React, { useMemo, useState } from 'react';
import { Barcode, Camera, Plus, Trash2, Utensils, WifiOff } from 'lucide-react';
import { BRAND_ASSETS, MEAL_CATALOG } from '../data/gymieData';
import { authFetch } from '../lib/firebase';
import type { HouseholdProfile, LoggedMeal, MealCatalogItem } from '../types/gymie';
import { getEvidenceNutritionSummary, sumMealMacros } from '../utils/fitnessMath';
import { PORTION_MULTIPLIERS, scaleMealMacros } from '../utils/tenaxAnalytics';
import { formatShortTimestamp, getLocalIsoDate } from '../utils/workoutSession';
import { useOnlineStatus } from '../hooks/usePWAInstall';

interface FuelViewProps {
  profile: HouseholdProfile;
  meals: LoggedMeal[];
  onLogMeal: (meal: Omit<LoggedMeal, 'id'>) => void;
  onRemoveMeal: (mealId: string) => void;
  isSignedIn: boolean;
  canWriteProfile: boolean;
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
}

interface SnapResult {
  name: string;
  calories: number;
  protein: number;
  carbs: number;
  fats: number;
  coachingNote: string;
}

const WEEKLY_FUEL_PLAN = [
  { day: 'Mon', focus: 'High-Carb Leg & Push', anchor: 'Jungle Oats Rooibos Bowl + Peri-Peri Chicken & Sweet Potato' },
  { day: 'Tue', focus: 'Strength & Repair', anchor: 'Kauai Berry Whey + Woolworths Ostrich & Morogo Greens' },
  { day: 'Wed', focus: 'GRID Conditioning', anchor: 'Beetroot Banana Pre-Workout + Lean Biltong & Apple + Grilled Hake' },
  { day: 'Thu', focus: 'Zone 2 Recovery', anchor: 'Anti-Inflammatory Rooibos Mango Smoothie + Quinoa & Avocado Salad' },
  { day: 'Fri', focus: 'Upper Pull Hypertrophy', anchor: 'Lean Muscle Bulk Smoothie + Peri-Peri Chicken Macro Bowl' },
  { day: 'Sat', focus: 'Jhb Trail Morning', anchor: 'Banana + Sea Salt Pre-Hike + Post-Trail Kauai Peanut Butter Bomb' },
  { day: 'Sun', focus: 'Sunday Batch Prep', anchor: 'Fat Loss Berry Chia Blend + Roast Sweet Potato & Lean Braai Fillet' },
];

export const FuelView: React.FC<FuelViewProps> = ({
  profile,
  meals,
  onLogMeal,
  onRemoveMeal,
  isSignedIn,
  canWriteProfile,
}) => {
  const isOnline = useOnlineStatus();
  const [category, setCategory] = useState<'All' | MealCatalogItem['category']>('All');
  const [portionMult, setPortionMult] = useState<number>(1);
  const [barcodePortionMult, setBarcodePortionMult] = useState<number>(1);
  const [snapPortionMult, setSnapPortionMult] = useState<number>(1);
  const [barcodeInput, setBarcodeInput] = useState('');
  const [barcodeLoading, setBarcodeLoading] = useState(false);
  const [barcodeError, setBarcodeError] = useState<string | null>(null);
  const [barcodeResult, setBarcodeResult] = useState<BarcodeResult | null>(null);

  const [snapLoading, setSnapLoading] = useState(false);
  const [snapError, setSnapError] = useState<string | null>(null);
  const [snapPreview, setSnapPreview] = useState<string | null>(null);
  const [snapResult, setSnapResult] = useState<SnapResult | null>(null);

  // Quick manual meal log (always works offline)
  const [showManual, setShowManual] = useState(false);
  const [manualName, setManualName] = useState('');
  const [manualKcal, setManualKcal] = useState('420');
  const [manualProtein, setManualProtein] = useState('35');
  const [manualCarbs, setManualCarbs] = useState('40');
  const [manualFats, setManualFats] = useState('12');

  const todayDate = getLocalIsoDate();
  const profileMeals = useMemo(
    () => meals.filter((m) => m.profileKey === profile.profileKey),
    [meals, profile.profileKey],
  );
  const todayMeals = useMemo(
    () => profileMeals.filter((m) => m.loggedDate === todayDate),
    [profileMeals, todayDate],
  );

  const totals = useMemo(() => sumMealMacros(todayMeals), [todayMeals]);
  const filteredCatalog = MEAL_CATALOG.filter(
    (item) => category === 'All' || item.category === category,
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
    onLogMeal({
      profileKey: profile.profileKey,
      name: manualName.trim(),
      source: 'Manual Entry',
      calories: Math.max(0, Math.round(Number(manualKcal) || 0)),
      protein: Math.max(0, Math.round(Number(manualProtein) || 0)),
      carbs: Math.max(0, Math.round(Number(manualCarbs) || 0)),
      fats: Math.max(0, Math.round(Number(manualFats) || 0)),
      mealSlot: 'Manual',
      loggedDate: getLocalIsoDate(),
      loggedAtIso: new Date().toISOString(),
    });
    setManualName('');
    setShowManual(false);
  };

  const lookupBarcode = async (codeOverride?: string) => {
    const code = (codeOverride ?? barcodeInput).replace(/[^0-9]/g, '');
    if (!code || code.length < 6 || code.length > 14) {
      setBarcodeError('Enter a valid South African barcode (6–14 digits).');
      return;
    }
    setBarcodeInput(code);
    setBarcodeLoading(true);
    setBarcodeError(null);
    setBarcodeResult(null);

    const preset = MEAL_CATALOG.find((m) => m.barcode === code);
    try {
      if (preset) {
        setBarcodeResult({ ...preset, barcode: code });
        return;
      }
      if (!isOnline) throw new Error('Offline. Try a saved food or enter the label manually.');
      const result = await fetch(`https://world.openfoodfacts.org/api/v2/product/${code}.json?fields=product_name,brands,nutriments`, { credentials: 'omit', referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(9000) });
      if (!result.ok) throw new Error('No match. Enter the nutrition label manually.');
      const { product } = await result.json();
      const info = product?.nutriments;
      const fields = ['energy-kcal', 'proteins', 'carbohydrates', 'fat'].map(k => info?.[k + '_100g']);
      if (!product?.product_name || !fields.every(n => typeof n === 'number' && Number.isFinite(n) && n >= 0)) throw new Error('Incomplete label. Enter the nutrition details manually.');
      const [calories, protein, carbs, fats] = fields.map(n => Math.round(n));
      setBarcodeResult({ barcode: code, name: String(product.product_name), brand: String(product.brands || 'Open Food Facts'), serving: '100 g or 100 ml', calories, protein, carbs, fats });
    } catch (error) {
      setBarcodeError(error instanceof Error && error.name === 'Error' ? error.message : 'Could not reach Open Food Facts. Check your connection or enter the label manually.');
    } finally {
      setBarcodeLoading(false);
    }
  };

  const handleMealPhotoSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setSnapError(null);
    setSnapResult(null);

    if (!file.type.startsWith('image/')) {
      setSnapError('Please select a JPEG, PNG, or WebP meal photo.');
      return;
    }

    const reader = new FileReader();
    reader.onload = async () => {
      const dataUrl = String(reader.result || '');
      setSnapPreview(dataUrl);

      if (!isOnline) {
        setSnapError('Offline — AI photo macro analysis needs a connection. Log this plate with Manual Entry instead.');
        return;
      }
      if (!isSignedIn) {
        setSnapError('Photo estimates need a connected household server. Log the meal manually below.');
        return;
      }

      setSnapLoading(true);
      try {
        const res = await authFetch('/api/ai/analyze-meal', {
          method: 'POST',
          body: JSON.stringify({
            imageBase64: dataUrl,
            mimeType: file.type || 'image/jpeg',
          }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          setSnapError(data.error || 'Unable to analyse meal photo right now.');
        } else {
          setSnapResult(data);
        }
      } catch {
        setSnapError('Network error analysing meal photo. You can log it manually below.');
      } finally {
        setSnapLoading(false);
      }
    };
    reader.readAsDataURL(file);
  };

  const pct = (val: number, target: number) =>
    Math.min(100, Math.round((val / Math.max(1, target)) * 100));

  return (
    <div className="space-y-6 sm:space-y-8">
      {/* Top Counter POS Macro Summary + Editorial Kitchen Visual */}
      <section className="grid grid-cols-1 gap-5 md:grid-cols-12 md:items-stretch">
        <div className="flex flex-col justify-between rounded-3xl border border-slate-200 bg-white p-5 sm:p-7 dark:border-slate-800 dark:bg-[#111827] md:col-span-8">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <div>
              <p className="text-xs font-medium text-blue-600 dark:text-blue-400">
                Fuel Counter · {profile.name} · {profile.goal}
              </p>
              <h1 className="mt-1 font-display text-2xl font-bold text-slate-900 sm:text-3xl dark:text-white">
                Today’s Macro Ledger
              </h1>
            </div>
            <p className="font-mono-num text-2xl font-bold text-slate-900 dark:text-white">
              {totals.calories}{' '}
              <span className="text-sm font-normal text-slate-500">/ {profile.targetCalories} kcal</span>
            </p>
          </div>

          <p className="mt-2 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
            {nutritionNote.foodFocus}
          </p>

          <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-3">
            {[
              { label: 'Protein', val: totals.protein, target: profile.targetProtein, bar: 'bg-blue-600' },
              { label: 'Carbs', val: totals.carbs, target: profile.targetCarbs, bar: 'bg-violet-600' },
              { label: 'Fats', val: totals.fats, target: profile.targetFats, bar: 'bg-sky-500' },
            ].map((m) => (
              <div key={m.label} className="space-y-2">
                <div className="flex items-baseline justify-between text-xs">
                  <span className="font-semibold text-slate-700 dark:text-slate-200">{m.label}</span>
                  <span className="font-mono-num text-slate-500 dark:text-slate-400">
                    {m.val}g / {m.target}g
                  </span>
                </div>
                <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                  <div
                    className={`h-full rounded-full transition-all duration-300 ${m.bar}`}
                    style={{ width: `${pct(m.val, m.target)}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="relative min-h-[180px] overflow-hidden rounded-3xl border border-slate-200 dark:border-slate-800 md:col-span-4">
          <img
            src={BRAND_ASSETS.smoothiesKitchen}
            alt="Athletic recovery smoothies with rooibos tea, fruit, and lean South African biltong"
            referrerPolicy="no-referrer"
            className="h-full w-full object-cover"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-slate-950/80 via-slate-950/20 to-transparent" />
          <div className="absolute bottom-4 left-4 right-4 text-white">
            <p className="text-xs text-blue-200">SA Smoothies & Counter</p>
            <p className="text-sm font-semibold">Kauai SA · USN · Lean Biltong · Rooibos</p>
          </div>
        </div>
      </section>

      {!canWriteProfile && (
        <div
          role="status"
          className="rounded-2xl border border-amber-300/60 bg-amber-50 px-4 py-3 text-xs text-amber-900 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-200"
        >
          Viewing <strong>{profile.name}</strong>’s Fuel Ledger in read-only mode. Switch to your own partner profile in Progress to log or remove meals.
        </div>
      )}

      {/* Main Split: Purposeful 2-column layout on iPad (md+) and Desktop */}
      <div className="grid grid-cols-1 gap-6 md:grid-cols-12">
        <section className="space-y-4 md:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white">
              Quick-Tap SA Fuel Counter
            </h2>
            <button
              type="button"
              disabled={!canWriteProfile}
              onClick={() => setShowManual((v) => !v)}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
            >
              <Utensils className="h-4 w-4 text-blue-600 dark:text-blue-400" />
              <span>{showManual ? 'Close Manual Entry' : 'Manual Entry'}</span>
            </button>
          </div>

          {showManual && (
            <form
              onSubmit={handleManualSubmit}
              className="space-y-3 rounded-2xl border border-blue-200 bg-blue-50/40 p-4 dark:border-blue-900/60 dark:bg-blue-950/20"
            >
              <p className="text-xs font-semibold text-slate-900 dark:text-white">
                Log custom meal (works offline)
              </p>
              <div>
                <label htmlFor="manual-meal-name" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Meal name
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
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                {[
                  { id: 'manual-kcal', label: 'kcal', value: manualKcal, setter: setManualKcal },
                  { id: 'manual-p', label: 'Protein (g)', value: manualProtein, setter: setManualProtein },
                  { id: 'manual-c', label: 'Carbs (g)', value: manualCarbs, setter: setManualCarbs },
                  { id: 'manual-f', label: 'Fats (g)', value: manualFats, setter: setManualFats },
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
                      value={field.value}
                      onChange={(e) => field.setter(e.target.value)}
                      className="mt-1 w-full min-h-[44px] rounded-xl border border-slate-200 bg-white px-3 font-mono-num text-base sm:text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                    />
                  </div>
                ))}
              </div>
              <button
                type="submit"
                className="w-full min-h-[44px] rounded-xl bg-blue-600 px-4 text-xs font-semibold text-white hover:bg-blue-700"
              >
                Add to Today’s Fuel
              </button>
            </form>
          )}

          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div
              role="tablist"
              aria-label="Meal categories"
              className="flex gap-1.5 overflow-x-auto no-scrollbar rounded-2xl bg-slate-200/70 p-1 dark:bg-slate-900"
            >
              {(['All', 'SA Meals', 'Kauai Smoothies', 'Goal Smoothies', 'Quick Snacks'] as const).map((cat) => (
                <button
                  key={cat}
                  type="button"
                  role="tab"
                  aria-selected={category === cat}
                  onClick={() => setCategory(cat)}
                  className={`min-h-[44px] rounded-xl px-3.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                    category === cat
                      ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-800 dark:text-white'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>

            {/* Tenax Screen 2: Portion Multiplier Bar */}
            <div className="flex items-center justify-between gap-2 rounded-2xl border border-slate-200 bg-white px-2.5 py-1 dark:border-slate-800 dark:bg-[#111827] shrink-0">
              <span className="pl-1 text-[11px] font-bold tracking-wider uppercase text-slate-500 dark:text-slate-400">
                Portion
              </span>
              <div className="flex items-center gap-1" role="group" aria-label="Counter portion multiplier">
                {PORTION_MULTIPLIERS.map((p) => (
                  <button
                    key={p.label}
                    type="button"
                    aria-pressed={portionMult === p.value}
                    onClick={() => setPortionMult(p.value)}
                    className={`min-h-[40px] min-w-[40px] rounded-xl px-2 font-mono-num text-xs font-bold transition-colors ${
                      portionMult === p.value
                        ? 'bg-blue-600 text-white shadow-sm'
                        : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
                    }`}
                  >
                    {p.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {filteredCatalog.map((item) => {
              const scaled = scaleMealMacros(item, portionMult);
              return (
                <button
                  key={item.id}
                  type="button"
                  disabled={!canWriteProfile}
                  onClick={() => quickAddCatalogItem(item)}
                  className="group flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-4 text-left transition-all hover:border-blue-500 active:scale-[0.99] disabled:opacity-60 dark:border-slate-800 dark:bg-[#111827] dark:hover:border-blue-500"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                      <span>
                        {item.brand} · {item.serving}
                      </span>
                      {item.focusNote && (
                        <span className="font-semibold text-blue-600 dark:text-blue-400">
                          {item.focusNote}
                        </span>
                      )}
                    </div>
                    <p className="mt-1.5 text-sm font-bold text-slate-900 dark:text-white">
                      {item.name}
                    </p>
                  </div>
                  <div className="mt-3 flex items-center justify-between border-t border-slate-100 pt-2.5 dark:border-slate-800">
                    <span className="font-mono-num text-xs text-slate-600 dark:text-slate-300">
                      <strong className="text-slate-900 dark:text-white">{scaled.calories} kcal</strong> · P{' '}
                      {scaled.protein}g · C {scaled.carbs}g · F {scaled.fats}g
                    </span>
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-700 group-hover:bg-blue-600 group-hover:text-white dark:bg-blue-950/50 dark:text-blue-400">
                      <Plus className="h-4 w-4" />
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </section>

        <aside className="space-y-6 md:col-span-5">
          {/* Today's Logged Tray */}
          <div className="rounded-3xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#111827]">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                Today’s Logged Fuel ({todayMeals.length})
              </h2>
              <span className="font-mono-num text-xs font-semibold text-blue-600 dark:text-blue-400">
                {totals.calories} kcal
              </span>
            </div>

            {todayMeals.length === 0 ? (
              <div className="mt-4 rounded-2xl border border-dashed border-slate-200 bg-slate-50/70 p-4 text-xs leading-relaxed text-slate-500 dark:border-slate-800 dark:bg-slate-900/40 dark:text-slate-400">
                Nothing logged yet today for {profile.name}. Tap any SA meal or smoothie on the Counter, scan a barcode, or use Manual Entry.
              </div>
            ) : (
              <ul className="mt-4 divide-y divide-slate-100 dark:divide-slate-800">
                {todayMeals.map((meal) => (
                  <li key={meal.id} className="flex items-center justify-between gap-3 py-3">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-slate-900 dark:text-white">{meal.name}</p>
                      <p className="font-mono-num text-xs text-slate-500 dark:text-slate-400">
                        {meal.calories} kcal · P {meal.protein}g · C {meal.carbs}g · F {meal.fats}g
                      </p>
                      {meal.loggedAtIso && (
                        <p className="mt-0.5 text-[11px] text-slate-400 dark:text-slate-500">
                          {formatShortTimestamp(meal.loggedAtIso)}
                        </p>
                      )}
                    </div>
                    {canWriteProfile && (
                      <button
                        type="button"
                        onClick={() => onRemoveMeal(meal.id)}
                        aria-label={`Remove ${meal.name}`}
                        className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/40"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>

          {/* Open Food Facts SA & USN Barcode Lookup */}
          <div className="rounded-3xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#111827]">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Barcode className="h-5 w-5 text-blue-600 dark:text-blue-400" />
                <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
                  SA & USN Barcode Lookup
                </h3>
              </div>
              {!isOnline && (
                <span className="inline-flex items-center gap-1 text-[11px] font-medium text-amber-600 dark:text-amber-400">
                  <WifiOff className="h-3.5 w-3.5" />
                  <span>Presets only</span>
                </span>
              )}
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
                onChange={(e) => setBarcodeInput(e.target.value)}
                placeholder="Barcode (e.g. 6009544914457)"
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

            <div className="mt-2.5 flex flex-wrap gap-2">
              {[
                ['USN Whey', '6009544914457'],
                ['Jungle Oats', '6001059001122'],
                ['Lean Biltong', '6009678810123'],
              ].map(([label, code]) => (
                <button
                  key={code}
                  type="button"
                  onClick={() => lookupBarcode(code)}
                  className="min-h-[44px] rounded-xl border border-slate-200 px-3 text-xs font-medium text-slate-600 hover:border-blue-500 hover:text-blue-600 dark:border-slate-700 dark:text-slate-300"
                >
                  Try {label}
                </button>
              ))}
            </div>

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

                  {/* Tenax Screen 2: 3 Crisp Macro Cards */}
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
                        mealSlot: 'Barcode Scan',
                        loggedDate: getLocalIsoDate(),
                        loggedAtIso: new Date().toISOString(),
                      });
                      setBarcodeResult(null);
                      setBarcodePortionMult(1);
                    }}
                    className="mt-3 w-full min-h-[44px] rounded-xl bg-blue-600 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
                  >
                    Save Scanned Item ({scaled.calories} kcal)
                  </button>
                </div>
              );
            })()}
          </div>

          {/* Snap Meal Photo Logger (Authenticated Server-side Gemini Vision) */}
          <div className="rounded-3xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#111827]">
            <div className="flex items-center gap-2">
              <Camera className="h-5 w-5 text-violet-600 dark:text-violet-400" />
              <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
                Snap Meal Photo Logger
              </h3>
            </div>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              {isSignedIn
                ? 'Upload a plate photo and Dr. Ndlovu AI estimates calories and South African portion macros.'
                : 'Photo estimates need a connected household server. Enter the label manually on this device.'}
            </p>

            <label className="mt-3 flex min-h-[48px] cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-slate-300 bg-slate-50 px-4 py-3 text-xs font-semibold text-slate-700 hover:border-violet-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200">
              <Camera className="h-4 w-4 text-violet-600 dark:text-violet-400" />
              <span>{snapLoading ? 'Analysing Meal Photo…' : 'Choose or Snap Meal Photo'}</span>
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                capture="environment"
                onChange={handleMealPhotoSelected}
                className="sr-only"
              />
            </label>

            {snapPreview && (
              <img
                src={snapPreview}
                alt="Uploaded meal preview"
                className="mt-3 h-36 w-full rounded-xl object-cover"
              />
            )}

            {snapError && (
              <p role="alert" className="mt-3 text-xs font-medium text-rose-600 dark:text-rose-400">
                {snapError}
              </p>
            )}

            {snapResult && (() => {
              const scaled = scaleMealMacros(snapResult, snapPortionMult);
              const multLabel =
                PORTION_MULTIPLIERS.find((p) => p.value === snapPortionMult)?.label ??
                String(snapPortionMult);
              return (
                <div className="mt-3 rounded-2xl border border-violet-200 bg-violet-50/50 p-4 dark:border-violet-900/60 dark:bg-violet-950/25">
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-sm font-bold text-slate-900 dark:text-white">
                      {snapResult.name}
                    </p>
                    <span className="font-mono-num shrink-0 text-sm font-bold text-violet-700 dark:text-violet-300">
                      {scaled.calories} kcal
                    </span>
                  </div>

                  {/* Tenax Screen 2: 3 Crisp Macro Cards */}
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

                  <p className="mt-2.5 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                    {snapResult.coachingNote}
                  </p>

                  <div className="mt-3 flex items-center justify-between gap-2">
                    <span className="text-[11px] font-bold tracking-wider uppercase text-slate-500 dark:text-slate-400">
                      Portion
                    </span>
                    <div className="flex gap-1" role="group" aria-label="Photo meal portion size">
                      {PORTION_MULTIPLIERS.map((p) => (
                        <button
                          key={p.label}
                          type="button"
                          onClick={() => setSnapPortionMult(p.value)}
                          className={`min-h-[38px] min-w-[40px] rounded-lg font-mono-num text-xs font-bold ${
                            snapPortionMult === p.value
                              ? 'bg-violet-700 text-white'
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
                          snapPortionMult === 1
                            ? snapResult.name
                            : `${snapResult.name} (${multLabel}×)`,
                        source: 'Snap Meal AI',
                        calories: scaled.calories,
                        protein: scaled.protein,
                        carbs: scaled.carbs,
                        fats: scaled.fats,
                        mealSlot: 'Photo Log',
                        loggedDate: getLocalIsoDate(),
                        loggedAtIso: new Date().toISOString(),
                      });
                      setSnapResult(null);
                      setSnapPortionMult(1);
                    }}
                    className="mt-3 w-full min-h-[44px] rounded-xl bg-violet-700 text-xs font-semibold text-white hover:bg-violet-800 disabled:opacity-50"
                  >
                    Save Photo Meal ({scaled.calories} kcal)
                  </button>
                </div>
              );
            })()}
          </div>
        </aside>
      </div>

      {/* Weekly Fuel Plan Strip */}
      <section className="rounded-3xl border border-slate-200 bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-[#111827]">
        <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
          7-Day South African Household Fuel Plan
        </h2>
        <div className="mt-4 flex gap-3 overflow-x-auto pb-1 no-scrollbar md:grid md:grid-cols-2 lg:grid-cols-7 md:overflow-visible">
          {WEEKLY_FUEL_PLAN.map((row) => (
            <div
              key={row.day}
              className="min-w-[180px] shrink-0 rounded-2xl border border-slate-200 bg-slate-50/60 p-3.5 dark:border-slate-800 dark:bg-slate-900/50 md:min-w-0"
            >
              <p className="text-xs font-bold text-blue-600 dark:text-blue-400">{row.day}</p>
              <p className="mt-1 text-xs font-semibold text-slate-900 dark:text-white">{row.focus}</p>
              <p className="mt-1.5 text-[11px] leading-relaxed text-slate-600 dark:text-slate-400">{row.anchor}</p>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
};
