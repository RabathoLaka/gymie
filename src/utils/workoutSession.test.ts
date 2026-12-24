import test from 'node:test';
import assert from 'node:assert/strict';
import type { ExerciseItem } from '../types/gymie';
import {
  addExerciseToDraft,
  buildExercisePerformanceSummaries,
  completeOrToggleSet,
  countDraftProgress,
  createActiveWorkoutDraft,
  findActiveSetIndex,
  formatPerformance,
  measureSet,
  buildInitialSetsForExercise,
  exerciseUnit,
  getLastPerformanceForProfile,
  getElapsedSessionSeconds,
  getRestRemainingSeconds,
  removeExerciseFromDraft,
  removeLastSetFromDraft,
  swapExerciseInDraft,
  toggleDraftPause,
  undoLastWorkoutAction,
} from './workoutSession';

const FIXTURE_CLOCK = Date.UTC(2000, 0, 6);
const previousIso = new Date(FIXTURE_CLOCK - 86_400_000).toISOString();
const SAMPLE_EXERCISES: ExerciseItem[] = [
  {
    id: 'ex-1',
    name: 'Barbell Back Squat',
    muscleGroup: 'Quads & Glutes',
    equipment: 'Barbell',
    category: 'Strength',
    defaultSets: 3,
    defaultReps: '6-8',
    restSeconds: 90,
    cue: 'Brace cleanly.',
    motionType: 'squat',
  },
  {
    id: 'ex-3',
    name: 'Incline Dumbbell Press',
    muscleGroup: 'Upper Chest',
    equipment: 'Dumbbells',
    category: 'Hypertrophy',
    defaultSets: 2,
    defaultReps: '10',
    restSeconds: 60,
    cue: 'Control the descent.',
    motionType: 'press',
  },
];

test('active workout draft tracks wall-clock elapsed time accurately across backgrounding and pause', () => {
  const t0 = FIXTURE_CLOCK;
  const draft = createActiveWorkoutDraft({
    profileKey: 'male',
    title: 'Fixture draft',
    dayIndex: 0,
    exercises: SAMPLE_EXERCISES,
    lastPerformanceMap: {},
    nowMs: t0,
  });

  // 2 minutes later (e.g. phone was backgrounded in Safari)
  assert.equal(getElapsedSessionSeconds(draft, t0 + 120_000), 120);

  // Pause for 30s then resume
  const paused = toggleDraftPause(draft, t0 + 120_000);
  assert.equal(getElapsedSessionSeconds(paused, t0 + 150_000), 120);

  const resumed = toggleDraftPause(paused, t0 + 150_000);
  assert.equal(getElapsedSessionSeconds(resumed, t0 + 180_000), 150);
});

test('completing a set starts wall-clock rest, advances active set, and supports undo', () => {
  const t0 = FIXTURE_CLOCK;
  const draft = createActiveWorkoutDraft({
    profileKey: 'male',
    title: 'Fixture draft',
    dayIndex: 1,
    exercises: SAMPLE_EXERCISES,
    lastPerformanceMap: {
      'ex-1': {
        exerciseId: 'ex-1',
        exerciseName: SAMPLE_EXERCISES[0].name,
        weightKg: 5,
        reps: 1,
        effort: 'Hard',
        setsCompleted: 3,
        loggedAtIso: previousIso,
      },
    },
    nowMs: t0,
  });

  assert.equal(draft.setsByExId['ex-1'][0].weightKg, 5);
  assert.equal(findActiveSetIndex(draft.setsByExId['ex-1']), 0);

  const afterSet1 = completeOrToggleSet(draft, SAMPLE_EXERCISES[0], 0, true, t0 + 10_000);
  assert.equal(afterSet1.setsByExId['ex-1'][0].done, true);
  assert.equal(findActiveSetIndex(afterSet1.setsByExId['ex-1']), 1);
  assert.equal(getRestRemainingSeconds(afterSet1, t0 + 40_000), 60);
  assert.ok(afterSet1.lastUndo);

  const undone = undoLastWorkoutAction(afterSet1, t0 + 45_000);
  assert.equal(undone.setsByExId['ex-1'][0].done, false);
  assert.equal(findActiveSetIndex(undone.setsByExId['ex-1']), 0);
  assert.equal(undone.lastUndo, null);
});

test('countDraftProgress and buildExercisePerformanceSummaries compute volume and top sets', () => {
  const t0 = FIXTURE_CLOCK;
  let draft = createActiveWorkoutDraft({
    profileKey: 'female',
    title: 'Fixture draft',
    dayIndex: 0,
    exercises: SAMPLE_EXERCISES,
    lastPerformanceMap: {},
    nowMs: t0,
  });

  draft.setsByExId['ex-1'][0] = { weightKg: 50, reps: 8, effort: 'Solid', done: false };
  draft.setsByExId['ex-1'][1] = { weightKg: 55, reps: 6, effort: 'Hard', done: false };

  draft = completeOrToggleSet(draft, SAMPLE_EXERCISES[0], 0, true, t0 + 5_000);
  draft = completeOrToggleSet(draft, SAMPLE_EXERCISES[0], 1, true, t0 + 95_000);

  const progress = countDraftProgress(draft);
  assert.equal(progress.completedSets, 2);
  assert.equal(progress.totalVolumeKg, 50 * 8 + 55 * 6);

  const summaries = buildExercisePerformanceSummaries(draft, new Date(t0 + 100_000).toISOString());
  assert.equal(summaries.length, 1);
  assert.equal(summaries[0].weightKg, 55);
  assert.equal(summaries[0].reps, 6);
  assert.equal(summaries[0].effort, 'Hard');
});

test('completing set #1 carries forward working weight to remaining zero-weight sets and undo restores cleanly', () => {
  const t0 = FIXTURE_CLOCK;
  const draft = createActiveWorkoutDraft({
    profileKey: 'male',
    title: 'Fixture draft',
    dayIndex: 0,
    exercises: SAMPLE_EXERCISES,
    lastPerformanceMap: {},
    nowMs: t0,
  });

  draft.setsByExId['ex-3'][0].weightKg = 22.5;
  const afterSet1 = completeOrToggleSet(draft, SAMPLE_EXERCISES[1], 0, true, t0 + 10_000);
  assert.equal(afterSet1.setsByExId['ex-3'][1].weightKg, 22.5);

  const undone = undoLastWorkoutAction(afterSet1, t0 + 15_000);
  assert.equal(undone.setsByExId['ex-3'][1].weightKg, 0);
});

test('swapExerciseInDraft, addExerciseToDraft, and removeExerciseFromDraft preserve other sets and support undo', () => {
  const t0 = FIXTURE_CLOCK;
  const replacement: ExerciseItem = {
    id: 'ex-9',
    name: 'Goblet Squat',
    muscleGroup: 'Quads & Glutes',
    equipment: 'Dumbbell',
    category: 'Strength',
    defaultSets: 3,
    defaultReps: '12',
    restSeconds: 60,
    cue: 'Stay tall through the torso.',
    motionType: 'squat',
  };
  const extraMove: ExerciseItem = {
    id: 'ex-10',
    name: 'Cable Face Pull',
    muscleGroup: 'Rear Delts',
    equipment: 'Cable',
    category: 'Hypertrophy',
    defaultSets: 3,
    defaultReps: '15',
    restSeconds: 45,
    cue: 'Pull to brow level.',
    motionType: 'pull',
  };

  let draft = createActiveWorkoutDraft({
    profileKey: 'male',
    title: 'Fixture draft',
    dayIndex: 0,
    exercises: SAMPLE_EXERCISES,
    lastPerformanceMap: {},
    nowMs: t0,
  });

  // Log set 1 of exercise 2 before swapping exercise 1
  draft.setsByExId['ex-3'][0].weightKg = 20;
  draft = completeOrToggleSet(draft, SAMPLE_EXERCISES[1], 0, true, t0 + 5_000);

  // Swap exercise 0 -> Goblet Squat
  const swapped = swapExerciseInDraft(draft, 0, replacement, null, t0 + 10_000);
  assert.equal(swapped.exercises[0].id, 'ex-9');
  assert.equal(swapped.setsByExId['ex-9'].length, 3);
  assert.equal(swapped.setsByExId['ex-3'][0].done, true);

  // Undo swap restores original Barbell Back Squat
  const undoneSwap = undoLastWorkoutAction(swapped, t0 + 12_000);
  assert.equal(undoneSwap.exercises[0].id, 'ex-1');
  assert.equal(undoneSwap.setsByExId['ex-3'][0].done, true);

  // Add extra movement jumps to new index and supports undo
  const added = addExerciseToDraft(undoneSwap, extraMove, null, t0 + 15_000);
  assert.equal(added.exercises.length, 3);
  assert.equal(added.currentExIndex, 2);
  assert.equal(added.exercises[2].id, 'ex-10');

  const removed = removeExerciseFromDraft(added, 2, t0 + 20_000);
  assert.equal(removed.exercises.length, 2);
  assert.equal(removed.currentExIndex, 1);

  const undoneRemove = undoLastWorkoutAction(removed, t0 + 25_000);
  assert.equal(undoneRemove.exercises.length, 3);
  assert.equal(undoneRemove.exercises[2].id, 'ex-10');
});

test('removeLastSetFromDraft and custom rest override work cleanly with undo', () => {
  const t0 = FIXTURE_CLOCK;
  const draft = createActiveWorkoutDraft({
    profileKey: 'male',
    title: 'Fixture draft',
    dayIndex: 0,
    exercises: SAMPLE_EXERCISES,
    lastPerformanceMap: {},
    nowMs: t0,
  });

  const afterComplete = completeOrToggleSet(draft, SAMPLE_EXERCISES[0], 0, true, t0 + 1_000, 120);
  assert.equal(afterComplete.restDurationSec, 120);
  assert.equal(getRestRemainingSeconds(afterComplete, t0 + 31_000), 90);

  const shrunk = removeLastSetFromDraft(afterComplete, SAMPLE_EXERCISES[0], t0 + 32_000);
  assert.equal(shrunk.setsByExId['ex-1'].length, 2);

  const restored = undoLastWorkoutAction(shrunk, t0 + 33_000);
  assert.equal(restored.setsByExId['ex-1'].length, 3);
});


function trainingDraft(exercises: ExerciseItem[]) {
  return createActiveWorkoutDraft({
    profileKey: 'female', title: 'Fixture draft', dayIndex: 0, exercises, lastPerformanceMap: {}, nowMs: 1000,
  });
}

test('minutes, seconds and metres are distinct from repetitions, even in old drafts', () => {
  const movement = SAMPLE_EXERCISES[0];
  const sprint = { ...movement, defaultReps: '20s sprint' };
  const boxing = { ...movement, id: 'boxing', defaultReps: '3 min' };
  const carry = { ...movement, id: 'carry', defaultReps: '40 m' };
  assert.equal(exerciseUnit({ ...movement, defaultReps: '12 / side' }), 'reps');
  assert.equal(exerciseUnit({ ...movement, defaultReps: '45s / side' }), 'durationSec');
  assert.equal(formatPerformance(measureSet(boxing, { reps: 3, weightKg: 45 })), '180 s');
  let draft = trainingDraft([sprint, boxing, carry]);
  assert.equal(draft.setsByExId[sprint.id][0].durationSec, 20);
  assert.equal(draft.setsByExId.boxing[0].durationSec, 180);
  assert.equal(draft.setsByExId.carry[0].distanceM, 40);
  draft.setsByExId.carry[0].weightKg = 30;
  draft.setsByExId.boxing[0].workEndsAtSec = 181;
  draft = completeOrToggleSet(draft, boxing, 0, true, 182000);
  draft = completeOrToggleSet(draft, carry, 0, true, 240000);
  assert.equal(countDraftProgress(draft).totalVolumeKg, 0);
  const [round, loaded] = buildExercisePerformanceSummaries(draft, new Date(FIXTURE_CLOCK).toISOString());
  assert.equal(round.reps, 0);
  assert.equal(round.completedSets?.[0].workEndsAtSec, undefined);
  assert.equal(formatPerformance(round), '180 s');
  assert.equal(formatPerformance(loaded), '40 m · 30 kg');
});

test('pause freezes rest, prevents logging until resumed and skips rest after final set', () => {
  const item = { ...SAMPLE_EXERCISES[0], defaultSets: 2 };
  let draft = completeOrToggleSet(trainingDraft([item]), item, 0, true, 2000);
  draft = toggleDraftPause(draft, 12000);
  assert.equal(getRestRemainingSeconds(draft, 112000), 80);
  assert.equal(completeOrToggleSet(draft, item, 1, true, 112000), draft);
  draft = toggleDraftPause(JSON.parse(JSON.stringify(draft)), 112000);
  assert.equal(getRestRemainingSeconds(draft, 122000), 70);
  draft = completeOrToggleSet(draft, item, 1, true, 195000);
  assert.equal(getRestRemainingSeconds(draft, 196000), 0);
  assert.equal(removeLastSetFromDraft(draft, item), draft);
});

test('draft edits cannot duplicate or silently drop completed exercise data', () => {
  const [a, b] = SAMPLE_EXERCISES;
  let draft = trainingDraft([a, b, a]);
  assert.equal(draft.exercises.length, 2);
  assert.equal(swapExerciseInDraft(draft, 0, b), draft);
  draft = completeOrToggleSet(draft, a, 0, true, 10000);
  assert.equal(removeExerciseFromDraft(draft, 0), draft);
  assert.equal(swapExerciseInDraft(draft, 0, { ...b, id: 'new' }), draft);
  draft.currentExIndex = 1;
  const undone = undoLastWorkoutAction(draft);
  assert.equal(removeExerciseFromDraft({ ...undone, currentExIndex: 1 }, 0).currentExIndex, 0);
});

test('last performance restores each working set, preserves fractional volume and isolates warm-ups', () => {
  const item = SAMPLE_EXERCISES[0];
  let draft = trainingDraft([item]);
  draft.setsByExId[item.id][0].weightKg = 2.5;
  draft.setsByExId[item.id][0].reps = 7;
  draft.setsByExId[item.id][1].weightKg = 10;
  draft = completeOrToggleSet(draft, item, 0, true, 2000);
  draft = completeOrToggleSet(draft, item, 1, true, 10000);
  assert.equal(countDraftProgress(draft).totalVolumeKg, 77.5);
  const [record] = buildExercisePerformanceSummaries(draft, new Date(FIXTURE_CLOCK).toISOString());
  assert.equal(record.weightKg, 10);
  const [first, second] = buildInitialSetsForExercise(item, record);
  assert.equal(first.weightKg, 2.5);
  assert.equal(second.weightKg, 10);
  assert.equal(second.done, false);
  const warmup: ExerciseItem = { ...item, defaultSets: 1, category: 'Warm-Up', defaultReps: '30s', restSeconds: 30 };
  assert.equal(buildInitialSetsForExercise(warmup, record)[0].durationSec, 30);
  const timed = completeOrToggleSet(trainingDraft([warmup]), warmup, 0, true, 32000);
  const [warm] = buildExercisePerformanceSummaries(timed, new Date(FIXTURE_CLOCK).toISOString());
  assert.notEqual(warm.exerciseId, record.exerciseId);
  assert.equal(buildInitialSetsForExercise(item, warm)[0].reps, 6);
  assert.equal(getLastPerformanceForProfile([], 'male', {})[warm.exerciseId], undefined);
});

test('next target seeds working rows without rewriting the previous lift', () => {
  const ex = SAMPLE_EXERCISES[0];
  const row = {weightKg:5, reps:2, effort:'Solid' as const, done:true};
  const previous = {
    exerciseId:ex.id, exerciseName:ex.name, weightKg:row.weightKg, reps:row.reps, targetKg:7.5,
    effort:'Solid' as const, setsCompleted:1, loggedAtIso:previousIso,
    completedSets:[row]
  };
  const rows = buildInitialSetsForExercise(ex,previous);
  assert.equal(rows[0].weightKg,7.5);
  assert.equal(rows[0].reps,2);
  assert.equal(previous.weightKg,5);
  assert.equal(previous.completedSets[0].weightKg,5);
});
