import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { MEAL_CATALOG, INITIAL_PROFILES } from '../data/gymieData';
import {
  calculatePlateTotals,
  getMealDetailForItem,
  normalizePlateScanResult,
  SAMPLE_PLATE_SCAN,
  scaleMealDetail,
} from './mealDetails';

describe('mealDetails pure helpers', () => {
  it('builds rich ingredient holder cards and micronutrients for every catalog meal', () => {
    const profile = INITIAL_PROFILES.male;
    for (const item of MEAL_CATALOG) {
      const detail = getMealDetailForItem(item, profile, 'Test area');
      assert.ok(detail.ingredients.length >= 2, `${item.name} should have ingredient cards`);
      assert.equal(detail.micronutrients.length, 4);
      assert.ok(detail.micronutrients.every(m=>m.dailyPct===null&&m.amount==='Unknown'));
      assert.ok(detail.adaptedNote.includes(profile.name));
      assert.ok(detail.adaptedNote.includes('Test area'));
    }
  });

  it('scales calories, macros, and ingredient gram weights accurately across servings', () => {
    const meal = MEAL_CATALOG[0];
    const detail = getMealDetailForItem(meal, INITIAL_PROFILES.female);
    const single = scaleMealDetail(detail, 1);
    const doubled = scaleMealDetail(detail, 2);
    const halved = scaleMealDetail(detail, 0.5);

    assert.equal(single.calories, detail.baseCalories);
    assert.equal(doubled.calories, detail.baseCalories * 2);
    assert.equal(doubled.protein, detail.baseProtein * 2);
    assert.equal(halved.calories, Math.round(detail.baseCalories * 0.5));
    assert.equal(doubled.ingredients[0].scaledAmount, detail.ingredients[0].baseGrams * 2);
  });

  it('recalculates plate totals, honest calorie range, and macros when items are removed or scaled', () => {
    const full = calculatePlateTotals(SAMPLE_PLATE_SCAN.items, 1);
    assert.equal(full.calories, 635);
    assert.equal(full.protein, 60);
    assert.ok(full.caloriesMin < full.calories && full.caloriesMax > full.calories);

    // Removing sliced avocado (105 kcal, 10g fat) drops totals immediately
    const withoutAvo = calculatePlateTotals(
      SAMPLE_PLATE_SCAN.items.filter((i) => i.id !== 'plate-3'),
      1,
    );
    assert.equal(withoutAvo.calories, 530);
    assert.equal(withoutAvo.fats, 7);

    // Half portion scales cleanly
    const half = calculatePlateTotals(SAMPLE_PLATE_SCAN.items, 0.5);
    assert.equal(half.calories, Math.round(635 * 0.5));

    // Empty plate returns zeroes
    const empty = calculatePlateTotals([], 1);
    assert.equal(empty.calories, 0);
    assert.equal(empty.caloriesMin, 0);
    assert.equal(empty.caloriesMax, 0);
  });

  it('normalises legacy photo API responses without an items array into a removable plate item', () => {
    const normalised = normalizePlateScanResult({
      name: 'Salmon & Potatoes',
      calories: 540,
      protein: 42,
      carbs: 48,
      fats: 18,
    });
    assert.equal(normalised.items.length, 1);
    assert.equal(normalised.items[0].calories, 540);
    assert.ok(normalised.varianceNote.length > 10);
  });
});

