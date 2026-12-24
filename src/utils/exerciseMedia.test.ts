import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { EXERCISES_CATALOG } from '../data/gymieData';
import {
  ALLOWLISTED_EXERCISE_CLIP_IDS,
  EXACT_EXERCISE_CLIP_MAP,
  LOCAL_EXERCISE_MEDIA_BASE,
  REMOTE_EXERCISE_MEDIA_BASE,
  getExactExerciseClipId,
  isAllowlistedClipFile,
  resolveExerciseClipSources,
} from './exerciseMedia';

test('allowlist contains all 36 canonical clips and every vendored MP4 file exists locally', () => {
  assert.equal(ALLOWLISTED_EXERCISE_CLIP_IDS.length, 36);
  const mediaDir = path.resolve(process.cwd(), 'media', 'exercises');

  for (const clipId of ALLOWLISTED_EXERCISE_CLIP_IDS) {
    const filename = `${clipId}.mp4`;
    assert.equal(isAllowlistedClipFile(filename), true);
    const fullPath = path.join(mediaDir, filename);
    assert.equal(fs.existsSync(fullPath), true, `Missing vendored clip: ${filename}`);

    // Verify ISO BMFF MP4 ftyp box signature
    const fd = fs.openSync(fullPath, 'r');
    const header = Buffer.alloc(12);
    fs.readSync(fd, header, 0, 12, 0);
    fs.closeSync(fd);
    assert.equal(header.subarray(4, 8).toString('ascii'), 'ftyp', `Invalid MP4 header in ${filename}`);
  }
});

test('every allowlisted clip maps cleanly to an exact exercise in EXERCISES_CATALOG', () => {
  const catalogIds = new Set(EXERCISES_CATALOG.map((e) => e.id));
  const matchedClips = new Set<string>();

  for (const [exerciseId, clipId] of Object.entries(EXACT_EXERCISE_CLIP_MAP)) {
    assert.equal(catalogIds.has(exerciseId), true, `Mapped exerciseId missing from catalog: ${exerciseId}`);
    matchedClips.add(clipId);
  }

  assert.equal(matchedClips.size, 36);
  for (const clipId of ALLOWLISTED_EXERCISE_CLIP_IDS) {
    assert.equal(matchedClips.has(clipId), true, `Canonical clip not connected to catalog: ${clipId}`);
  }
});

test('enforces exact matches for calf-extension, cycling-sprint, and ankle-mobility', () => {
  const calf = resolveExerciseClipSources('calf-extension');
  assert.ok(calf);
  assert.equal(calf.clipId, 'calf-extension');
  assert.equal(calf.localUrl, `${LOCAL_EXERCISE_MEDIA_BASE}calf-extension.mp4`);
  assert.equal(calf.remoteUrl, `${REMOTE_EXERCISE_MEDIA_BASE}calf-extension.mp4`);

  const sprint = resolveExerciseClipSources('cycling-sprint');
  assert.ok(sprint);
  assert.equal(sprint.clipId, 'cycling-sprint');
  assert.equal(sprint.localUrl, `${LOCAL_EXERCISE_MEDIA_BASE}cycling-sprint.mp4`);

  const ankle = resolveExerciseClipSources('ankle-mobility');
  assert.ok(ankle);
  assert.equal(ankle.clipId, 'ankle-mobility');
  assert.equal(ankle.localUrl, `${LOCAL_EXERCISE_MEDIA_BASE}ankle-mobility.mp4`);

  // Original catalog exact matches
  assert.equal(getExactExerciseClipId('ex-1'), 'bb-squat');
  assert.equal(getExactExerciseClipId('ex-2'), 'rdl');
  assert.equal(getExactExerciseClipId('ex-3'), 'incline-db');
  assert.equal(getExactExerciseClipId('ex-4'), 'pull-up');
  assert.equal(getExactExerciseClipId('ex-6'), 'hip-thrust');
  assert.equal(getExactExerciseClipId('va-3'), 'goblet-squat');
  assert.equal(getExactExerciseClipId('va-5'), 'boxing-rounds');
  assert.equal(getExactExerciseClipId('va-6'), 'sled-push');
  assert.equal(getExactExerciseClipId('va-7'), 'renegade-row');
  assert.equal(getExactExerciseClipId('pf-earth'), 'farmers-walk');
});

test('never substitutes calf-extension, cycling-sprint, or ankle-mobility for leg press, SkiErg, wall balls, or approximate lifts', () => {
  const disallowedOrUnmatchedIds = [
    'leg-press',
    'leg_press',
    'skierg',
    'ski-erg',
    'pf-wind',      // Elemental Wind — SkiErg & AirBike Sprint (must NOT use cycling-sprint)
    'wall-balls',
    'wall-ball',
    'ex-5',         // Bulgarian Split Squat
    'ex-7',         // Standing Overhead Barbell Press
    'ex-8',         // Chest-Supported Dumbbell Row (db-row is One-Arm DB Row)
    'ex-9',         // Cable Lateral Raise (db-lat-raise is DB Lateral Raise)
    'ex-10',        // Walking Kettlebell Lunges
    'ex-11',        // Cable Face Pull
    'ex-12',        // EZ-Bar Preacher Curl (preacher-curl is Machine Preacher Curl)
    'ex-13',        // Overhead Rope Tricep Extension (tricep-push is Pushdown)
    'ex-14',        // Hanging Knee-to-Chest Raise
    'wu-1',
    'st-5',
    'va-1',
    'va-2',
    'va-4',
    'va-8',
    'pf-fire',
    'pf-water',
    'custom-1234',
    '../etc/passwd',
    '__proto__',
    'constructor',
  ];

  for (const id of disallowedOrUnmatchedIds) {
    assert.equal(getExactExerciseClipId(id), null, `Unexpected clip match for ${id}`);
    assert.equal(resolveExerciseClipSources(id), null, `Unexpected clip sources for ${id}`);
  }

  // Disallow non-allowlisted filenames on server endpoint
  assert.equal(isAllowlistedClipFile('leg-press.mp4'), false);
  assert.equal(isAllowlistedClipFile('skierg.mp4'), false);
  assert.equal(isAllowlistedClipFile('wall-balls.mp4'), false);
  assert.equal(isAllowlistedClipFile('../bb-squat.mp4'), false);
});

test('falls back to allowlisted GitHub Pages URL when local clip is absent from manifest', () => {
  const emptyLocal = new Set<string>(['bb-squat']); // calf-extension missing locally
  const resolved = resolveExerciseClipSources('calf-extension', emptyLocal);
  assert.ok(resolved);
  assert.deepEqual(resolved.sources, [`${REMOTE_EXERCISE_MEDIA_BASE}calf-extension.mp4`]);

  const presentLocal = resolveExerciseClipSources('ex-1', emptyLocal);
  assert.ok(presentLocal);
  assert.deepEqual(presentLocal.sources, [
    `${LOCAL_EXERCISE_MEDIA_BASE}bb-squat.mp4`,
    `${REMOTE_EXERCISE_MEDIA_BASE}bb-squat.mp4`,
  ]);
});
