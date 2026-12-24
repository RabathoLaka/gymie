import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildIcsReminder,
  calculateTrailCalories,
  calculateVitalityAward,
  calculateZone2Range,
  formatPace,
  formatTimer,
  getDuoLeaderboardScore,
  getEvidenceNutritionSummary,
  haversineDistanceKm,
  parseHealthCsv,
  sumMealMacros,
} from './fitnessMath';

test('sumMealMacros aggregates calories and macros cleanly', () => {
  const result = sumMealMacros([
    { calories: 420, protein: 38, carbs: 42, fats: 10 },
    { calories: 285.4, protein: 26.2, carbs: 18.7, fats: 9.1 },
  ]);
  assert.deepEqual(result, { calories: 705, protein: 64, carbs: 61, fats: 19 });
});

test('calculateVitalityAward enforces duration and intensity thresholds', () => {
  assert.equal(calculateVitalityAward(10, 'high'), 0);
  assert.equal(calculateVitalityAward(20, 'light'), 100);
  assert.equal(calculateVitalityAward(35, 'moderate'), 200);
  assert.equal(calculateVitalityAward(45, 'high'), 300);
});

test('calculateZone2Range computes 60-70% max HR', () => {
  const range = calculateZone2Range(32);
  assert.equal(range.maxHr, 188);
  assert.equal(range.minBpm, 113);
  assert.equal(range.maxBpm, 132);
});

test('calculateTrailCalories scales by activity type and distance', () => {
  const walk = calculateTrailCalories('Walk', 5, 80);
  const hike = calculateTrailCalories('Hike', 5, 80);
  const run = calculateTrailCalories('Run', 5, 80);
  assert.ok(walk < hike && hike < run);
  assert.equal(walk, 248);
  assert.equal(run, 412);
});

test('haversineDistanceKm measures a degree on the equator', () => {
  const dist = haversineDistanceKm(0, 0, 0, 1);
  assert.ok(dist > 111 && dist < 112);
});

test('formatPace and formatTimer render readable tabular values', () => {
  assert.equal(formatPace(1800, 5), '6:00 /km');
  assert.equal(formatPace(300, 0), '0:00 /km');
  assert.equal(formatTimer(95), '01:35');
});

test('parseHealthCsv extracts Apple Health / Garmin workout rows', () => {
  const csv = [
    'Date,Activity,DurationMin,Calories,DistanceKm',
    ...[1, 2].map(i => ['2000-01-0' + i, 'Fixture ' + i, i * 10, i, i / 10].join(',')),
  ].join('\n');
  const rows = parseHealthCsv(csv);
  assert.equal(rows.length, 2);
  assert.equal(rows[0].title, 'Fixture 1');
  assert.equal(rows[1].distanceKm, 0.2);
});

test('buildIcsReminder generates valid VCALENDAR reminder string', () => {
  const ics = buildIcsReminder({
    title: 'Test A & B',
    location: 'Test venue',
    description: 'Planned via Gymie',
    startIsoDate: '2000-01-01',
    startHour: 6,
    startMinute: 30,
    durationMin: 45,
  });
  assert.ok(ics.includes('BEGIN:VCALENDAR'));
  assert.ok(ics.includes('DTSTART:20000101T063000'));
  assert.ok(ics.includes('DTEND:20000101T071500'));
  assert.ok(ics.includes('SUMMARY:Test A & B'));
});

test('getEvidenceNutritionSummary provides evidence-based guidance without blood-type prescriptions', () => {
  const guide = getEvidenceNutritionSummary({
    targetCalories: 2450,
    targetProtein: 180,
    goal: 'Lean Strength',
  });
  assert.ok(guide.title.includes('2450 kcal'));
  assert.ok(guide.evidenceNote.includes('not blood type'));
});

test('getDuoLeaderboardScore combines workouts, Vitality points, distance and streak', () => {
  const score = getDuoLeaderboardScore({
    weeklyWorkouts: 5,
    vitalityPoints: 700,
    weeklyKm: 20,
    streakDays: 10,
    profileKey: 'male',
  });
  assert.equal(score, 1530);
});
