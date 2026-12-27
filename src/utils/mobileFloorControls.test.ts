import test from 'node:test';
import assert from 'node:assert/strict';
import { EXERCISES_CATALOG } from '../data/gymieData';
import {
  applyPlateKeypadAction,
  buildLiveFloorSuggestion,
  buildVoiceActionSuggestion,
  clampKeypadNumeric,
  formatKeypadNumber,
  getRirLabelForEffort,
  parseFloorVoiceCommand,
  RIR_QUICK_PILLS,
} from './mobileFloorControls';
import {
  buildTabSlideVariants,
  getTabTransitionDirection,
  TAB_ORDER,
} from './screenTransitions';
import {
  calculateMomentumAward,
  getWeeklyMomentumLevel,
} from './fitnessMath';
import { getExerciseFormGuide } from './exerciseCoaching';

test('applyPlateKeypadAction handles kg digits, decimals, plate nudges, backspace, and limits', () => {
  let state = applyPlateKeypadAction('0', 'weightKg', { type: 'digit', value: '6' });
  assert.deepEqual(state, { raw: '6', numeric: 6 });

  state = applyPlateKeypadAction(state.raw, 'weightKg', { type: 'digit', value: '2' });
  assert.deepEqual(state, { raw: '62', numeric: 62 });

  state = applyPlateKeypadAction(state.raw, 'weightKg', { type: 'decimal' });
  assert.deepEqual(state, { raw: '62.', numeric: 62 });

  // Duplicate decimal ignored
  state = applyPlateKeypadAction(state.raw, 'weightKg', { type: 'decimal' });
  assert.deepEqual(state, { raw: '62.', numeric: 62 });

  state = applyPlateKeypadAction(state.raw, 'weightKg', { type: 'digit', value: '5' });
  assert.deepEqual(state, { raw: '62.5', numeric: 62.5 });

  // Max 2 decimal places
  state = applyPlateKeypadAction(state.raw, 'weightKg', { type: 'digit', value: '5' });
  assert.deepEqual(state, { raw: '62.55', numeric: 62.55 });
  state = applyPlateKeypadAction(state.raw, 'weightKg', { type: 'digit', value: '9' });
  assert.deepEqual(state, { raw: '62.55', numeric: 62.55 });

  // Micro-plate & standard plate nudges
  state = applyPlateKeypadAction('60', 'weightKg', { type: 'nudge', delta: 1.25 });
  assert.deepEqual(state, { raw: '61.25', numeric: 61.25 });

  state = applyPlateKeypadAction(state.raw, 'weightKg', { type: 'nudge', delta: 2.5 });
  assert.deepEqual(state, { raw: '63.75', numeric: 63.75 });

  state = applyPlateKeypadAction(state.raw, 'weightKg', { type: 'nudge', delta: 5 });
  assert.deepEqual(state, { raw: '68.75', numeric: 68.75 });

  state = applyPlateKeypadAction('2', 'weightKg', { type: 'nudge', delta: -5 });
  assert.deepEqual(state, { raw: '0', numeric: 0 });

  // Max ceiling 600 kg
  state = applyPlateKeypadAction('65', 'weightKg', { type: 'digit', value: '0' });
  assert.deepEqual(state, { raw: '600', numeric: 600 });

  // Backspace and clear
  state = applyPlateKeypadAction('42.5', 'weightKg', { type: 'backspace' });
  assert.deepEqual(state, { raw: '42.', numeric: 42 });

  state = applyPlateKeypadAction(state.raw, 'weightKg', { type: 'clear' });
  assert.deepEqual(state, { raw: '0', numeric: 0 });
});

test('applyPlateKeypadAction enforces integer bounds in reps mode and exposes RIR pills', () => {
  let state = applyPlateKeypadAction('8', 'reps', { type: 'decimal' });
  assert.deepEqual(state, { raw: '8', numeric: 8 });

  state = applyPlateKeypadAction('1', 'reps', { type: 'nudge', delta: -2 });
  assert.deepEqual(state, { raw: '1', numeric: 1 });

  state = applyPlateKeypadAction('12', 'reps', { type: 'nudge', delta: 2 });
  assert.deepEqual(state, { raw: '14', numeric: 14 });

  state = applyPlateKeypadAction('25', 'reps', { type: 'digit', value: '0' });
  assert.deepEqual(state, { raw: '200', numeric: 200 });

  assert.equal(clampKeypadNumeric(Number.NaN, 'reps'), 1);
  assert.equal(formatKeypadNumber(40.0, 'weightKg'), '40');
  assert.equal(RIR_QUICK_PILLS.length, 4);
  assert.equal(getRirLabelForEffort('Easy'), 'RIR 4');
  assert.equal(getRirLabelForEffort('Hard'), 'RIR 1');
});

test('parseFloorVoiceCommand handles walkie-talkie weight/reps, effort, rest, and swap phrases', () => {
  const compound = parseFloorVoiceCommand('85 for 6, felt heavy, swap next exercise to dumbbell');
  assert.equal(compound.weightKg, 85);
  assert.equal(compound.reps, 6);
  assert.equal(compound.effort, 'Hard');
  assert.equal(compound.completeSet, true);
  assert.equal(compound.swapQuery, 'dumbbell');

  const restAdd = parseFloorVoiceCommand('add 15 seconds');
  assert.equal(restAdd.restDeltaSeconds, 15);

  const restSet = parseFloorVoiceCommand('90 seconds rest');
  assert.equal(restSet.restSeconds, 90);

  const skip = parseFloorVoiceCommand('skip rest');
  assert.equal(skip.skipRest, true);

  const bench = EXERCISES_CATALOG.find((e) => e.id === 'bb-bench')!;
  const voiceSuggestion = buildVoiceActionSuggestion(
    'swap to dumbbell press',
    bench,
    EXERCISES_CATALOG,
  );
  assert.equal(voiceSuggestion.agent, 'Physio');
  assert.equal(voiceSuggestion.action.type, 'voice_apply');
  if (voiceSuggestion.action.type === 'voice_apply') {
    assert.ok(voiceSuggestion.action.swapCandidate);
    assert.notEqual(voiceSuggestion.action.swapCandidate.id, bench.id);
  }
});

test('buildLiveFloorSuggestion proposes honest Physio swaps, +15s tough-set rest, or overload steps', () => {
  const bench = EXERCISES_CATALOG.find((e) => e.id === 'bb-bench')!;

  // 1. Physio swap triggered by a synthetic shoulder note
  const physio = buildLiveFloorSuggestion({
    exercise: bench,
    rows: [{ weightKg: 60, reps: 8, effort: 'Solid', done: false }],
    activeRowIdx: 0,
    lastPerf: null,
    restSecondsLeft: 0,
    memories: [
      { id: 'm1', category: 'injury', note: ['Fixture','shoulder'].join(' '), createdAtIso: new Date(0).toISOString() },
    ],
    catalog: EXERCISES_CATALOG,
  });
  assert.ok(physio);
  assert.equal(physio.agent, 'Physio');
  assert.equal(physio.action.type, 'swap_exercise');

  // 2. Head Coach +15s rest after a Hard set while resting
  const restBoost = buildLiveFloorSuggestion({
    exercise: bench,
    rows: [
      { weightKg: 80, reps: 6, effort: 'Hard', done: true },
      { weightKg: 80, reps: 6, effort: 'Solid', done: false },
    ],
    activeRowIdx: 1,
    lastPerf: null,
    restSecondsLeft: 45,
    memories: [],
    catalog: EXERCISES_CATALOG,
  });
  assert.ok(restBoost);
  assert.equal(restBoost.agent, 'Head Coach');
  assert.equal(restBoost.action.type, 'extend_rest');

  // 3. Head Coach progressive overload from real last performance
  const overload = buildLiveFloorSuggestion({
    exercise: bench,
    rows: [{ weightKg: 60, reps: 10, effort: 'Solid', done: false }],
    activeRowIdx: 0,
    lastPerf: {
      exerciseId: bench.id,
      exerciseName: bench.name,
      weightKg: 60,
      reps: 10,
      effort: 'Easy',
      setsCompleted: 3,
      loggedAtIso: new Date(0).toISOString(),
    },
    restSecondsLeft: 0,
    memories: [],
    catalog: EXERCISES_CATALOG,
  });
  assert.ok(overload);
  assert.equal(overload.action.type, 'nudge_weight');
  if (overload.action.type === 'nudge_weight') {
    assert.equal(overload.action.nextWeightKg, 62.5);
  }
});

test('screenTransitions computes directional slides across TAB_ORDER', () => {
  assert.deepEqual(TAB_ORDER, ['train', 'fuel', 'trails', 'progress', 'account', 'home']);
  assert.equal(getTabTransitionDirection('train', 'fuel'), 1);
  assert.equal(getTabTransitionDirection('account', 'train'), -1);
  assert.equal(getTabTransitionDirection('train', 'train'), 0);

  const forward = buildTabSlideVariants(1) as Record<string, { x?: number; opacity?: number }>;
  assert.equal(forward.initial.x, 28);
  assert.equal(forward.animate.x, 0);
  assert.equal(forward.exit.x, -14);

  const backward = buildTabSlideVariants(-1) as Record<string, { x?: number; opacity?: number }>;
  assert.equal(backward.initial.x, -28);
  assert.equal(backward.exit.x, 14);
});

test('Weekly Momentum awards and levels map cleanly without third-party branding', () => {
  assert.equal(calculateMomentumAward(10, 'high'), 0);
  assert.equal(calculateMomentumAward(20, 'moderate'), 100);
  assert.equal(calculateMomentumAward(35, 'moderate'), 200);
  assert.equal(calculateMomentumAward(35, 'high'), 300);

  assert.equal(getWeeklyMomentumLevel(0, 900).level, 'Building');
  assert.equal(getWeeklyMomentumLevel(300, 900).level, 'Steady');
  assert.equal(getWeeklyMomentumLevel(600, 900).level, 'Strong');
  assert.equal(getWeeklyMomentumLevel(900, 900).level, 'Peak');
  assert.equal(getWeeklyMomentumLevel(1200, 900).pct, 100);
});

test('every catalog exercise provides novice setup, steps, breathing, and tips with no legacy terms', () => {
  const forbidden = /(vitality|virgin active|planet fitness|johannesburg|highveld|south africa)/i;

  assert.ok(EXERCISES_CATALOG.length >= 30);
  for (const ex of EXERCISES_CATALOG) {
    const guide = getExerciseFormGuide(ex);
    assert.ok(guide.overview.length >= 20, `${ex.id} overview missing`);
    assert.ok(guide.machineSetup.length >= 2, `${ex.id} machineSetup needs >=2 steps`);
    assert.ok(guide.howToSteps.length >= 2, `${ex.id} howToSteps needs >=2 steps`);
    assert.ok(guide.breathingCue.length >= 15, `${ex.id} breathingCue missing`);
    assert.ok(guide.noviceTip.length >= 15, `${ex.id} noviceTip missing`);
    assert.ok(guide.commonMistakes.length >= 2, `${ex.id} commonMistakes needs >=2 items`);

    const combined = [
      guide.primaryMuscles,
      guide.secondaryMuscles,
      guide.overview,
      ...guide.machineSetup,
      ...guide.howToSteps,
      guide.breathingCue,
      guide.noviceTip,
      ...guide.commonMistakes,
      ...guide.focusCues.flatMap((c) => [c.label, c.goodForm, c.commonMistake]),
    ].join(' ');
    assert.equal(forbidden.test(combined), false, `Forbidden term found in guide for ${ex.id}`);
  }
});
