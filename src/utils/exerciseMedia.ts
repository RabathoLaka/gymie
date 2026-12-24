/**
 * Strict, reviewed exercise video mapping against canonical revision
 * c88f263e14adc469d988cdbb48a8b5534abe00cd (media/exercises/).
 *
 * Rules:
 * - Exact movement matches ONLY — never approximate or substitute a different lift.
 * - `calf-extension` is Machine Calf Extension only (never leg press).
 * - `cycling-sprint` is Cycling Sprint only (never SkiErg).
 * - `ankle-mobility` is Knee-to-Wall Ankle Mobility test only (never wall balls).
 * - Local vendored clips (`./media/exercises/<id>.mp4`) are preferred, with the
 *   fixed GitHub Pages base as an allowlisted fallback, and the built-in written form cues
 *   whenever no exact clip exists or playback is unavailable.
 */

export const CANONICAL_EXERCISE_MEDIA_REVISION = 'c88f263e14adc469d988cdbb48a8b5534abe00cd';
export const LOCAL_EXERCISE_MEDIA_BASE = './media/exercises/';
export const REMOTE_EXERCISE_MEDIA_BASE = 'https://rabatholaka.github.io/gymie/media/exercises/';

export const ALLOWLISTED_EXERCISE_CLIP_IDS = [
  'ankle-mobility',
  'arnold-press',
  'bb-bench',
  'bb-deadlift',
  'bb-squat',
  'box-jump',
  'boxing-rounds',
  'cable-row',
  'calf-extension',
  'calf-raise',
  'cycling-sprint',
  'db-bench',
  'db-curl',
  'db-lat-raise',
  'db-row',
  'farmers-walk',
  'glute-kickback',
  'goblet-squat',
  'hack-squat',
  'hip-thrust',
  'incline-db',
  'kb-swing',
  'lat-pulldown',
  'leg-curl',
  'leg-ext',
  'mach-chest',
  'mach-ohp',
  'pec-deck',
  'plank',
  'preacher-curl',
  'pull-up',
  'push-up',
  'rdl',
  'renegade-row',
  'sled-push',
  'tricep-push',
] as const;

export type AllowlistedClipId = (typeof ALLOWLISTED_EXERCISE_CLIP_IDS)[number];

export const ALLOWLISTED_EXERCISE_CLIP_ID_SET: ReadonlySet<string> = new Set(
  ALLOWLISTED_EXERCISE_CLIP_IDS,
);

export const ALLOWLISTED_EXERCISE_CLIP_FILES: ReadonlySet<string> = new Set(
  ALLOWLISTED_EXERCISE_CLIP_IDS.map((id) => `${id}.mp4`),
);

/**
 * Reviewed 1:1 exact movement ID -> allowlisted canonical clip ID map.
 * Any catalog ID not explicitly listed here intentionally falls back to the written form cues.
 */
export const EXACT_EXERCISE_CLIP_MAP: Readonly<Record<string, AllowlistedClipId>> = Object.freeze({
  // 10 exact matches from the original Gymie catalog IDs
  'ex-1': 'bb-squat',         // Barbell Back Squat
  'ex-2': 'rdl',              // Romanian Deadlift (RDL)
  'ex-3': 'incline-db',       // Incline Dumbbell Press
  'ex-4': 'pull-up',          // Pull-Up
  'ex-6': 'hip-thrust',       // Barbell Hip Thrust
  'va-3': 'goblet-squat',     // Dumbbell Goblet Squat
  'va-5': 'boxing-rounds',    // Shadow Boxing Rounds
  'va-6': 'sled-push',        // HYROX Sled Push (Heavy Turf)
  'va-7': 'renegade-row',     // Kettlebell Renegade Row
  'pf-earth': 'farmers-walk', // Elemental Earth — Farmer’s Carry

  // 26 exact canonical exercise IDs (1:1 match with canonical clip filenames)
  'ankle-mobility': 'ankle-mobility', // Knee-to-Wall Ankle Mobility Test (never wall balls)
  'arnold-press': 'arnold-press',     // Arnold Dumbbell Press
  'bb-bench': 'bb-bench',             // Barbell Bench Press
  'bb-deadlift': 'bb-deadlift',       // Barbell Deadlift
  'box-jump': 'box-jump',             // Plyometric Box Jumps
  'cable-row': 'cable-row',           // Single-Arm Seated Cable Row
  'calf-extension': 'calf-extension', // Machine Calf Extension (never leg press)
  'calf-raise': 'calf-raise',         // Bent-Knee Calf Raise
  'cycling-sprint': 'cycling-sprint', // Cycling Sprint (never SkiErg)
  'db-bench': 'db-bench',             // Dumbbell Bench Press
  'db-curl': 'db-curl',               // Dumbbell Bicep Curl
  'db-lat-raise': 'db-lat-raise',     // Dumbbell Lateral Raise
  'db-row': 'db-row',                 // One-Arm Dumbbell Row
  'glute-kickback': 'glute-kickback', // Cable Glute Kickback
  'hack-squat': 'hack-squat',         // Machine Hack Squat
  'kb-swing': 'kb-swing',             // Kettlebell Swing
  'lat-pulldown': 'lat-pulldown',     // Lat Pulldown
  'leg-curl': 'leg-curl',             // Lying Single-Leg Cable Curl
  'leg-ext': 'leg-ext',               // Machine Leg Extension
  'mach-chest': 'mach-chest',         // Machine Chest Press
  'mach-ohp': 'mach-ohp',             // Machine Shoulder Press
  'pec-deck': 'pec-deck',             // Pec Deck Fly
  'plank': 'plank',                   // RKC Core Plank
  'preacher-curl': 'preacher-curl',   // Machine Preacher Curl
  'push-up': 'push-up',               // Push-Ups
  'tricep-push': 'tricep-push',       // Tricep Rope Pushdown
});

export interface ResolvedExerciseClip {
  clipId: AllowlistedClipId;
  filename: string;
  localUrl: string;
  remoteUrl: string;
  /** Ordered playback candidates: vendored local file first (when present), then allowlisted GitHub Pages fallback. */
  sources: string[];
}

export function isAllowlistedClipId(value: string): value is AllowlistedClipId {
  return ALLOWLISTED_EXERCISE_CLIP_ID_SET.has(value);
}

export function isAllowlistedClipFile(filename: string): boolean {
  return ALLOWLISTED_EXERCISE_CLIP_FILES.has(filename);
}

export function getExactExerciseClipId(exerciseId: string): AllowlistedClipId | null {
  if (!exerciseId || typeof exerciseId !== 'string') return null;
  if (!Object.prototype.hasOwnProperty.call(EXACT_EXERCISE_CLIP_MAP, exerciseId)) {
    return null;
  }
  const clipId = EXACT_EXERCISE_CLIP_MAP[exerciseId];
  return isAllowlistedClipId(clipId) ? clipId : null;
}

export function resolveExerciseClipSources(
  exerciseId: string,
  availableLocalClips?: ReadonlySet<string> | null,
): ResolvedExerciseClip | null {
  const clipId = getExactExerciseClipId(exerciseId);
  if (!clipId) return null;

  const filename = `${clipId}.mp4`;
  if (!isAllowlistedClipFile(filename)) return null;

  const localUrl = `${LOCAL_EXERCISE_MEDIA_BASE}${filename}`;
  const remoteUrl = `${REMOTE_EXERCISE_MEDIA_BASE}${filename}`;

  // Prefer the vendored local file when available (or when manifest hasn't ruled it out).
  const tryLocal =
    !availableLocalClips || availableLocalClips.size === 0 || availableLocalClips.has(clipId);

  return {
    clipId,
    filename,
    localUrl,
    remoteUrl,
    sources: tryLocal ? [localUrl, remoteUrl] : [remoteUrl],
  };
}
