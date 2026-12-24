// Only exact Gymie video IDs. Machine calf extension and bent-knee calf raise
// have no exact equivalent. Keep unsupported movements on the video or cue.
// Derived from the pinned catalog.json under the MIT licence in player/LICENSE.
export type Movement = { clip: string; title: string; shares: number[] }

const movements: Record<string, Movement> = {
  'ankle-mobility': { clip: 'knee-to-wall-ankle-dorsiflexion-test', title: "Knee to Wall Ankle Dorsiflexion Test", shares: [1.0] },
  'arnold-press': { clip: 'arnold-press', title: "Arnold Press", shares: [1.0, 0.143, 0.143, 0.143] },
  'bb-bench': { clip: 'barbell-bench-press', title: "Barbell Bench Press", shares: [1.0, 0.0, 0.429] },
  'bb-deadlift': { clip: 'barbell-deadlift', title: "Barbell Deadlift", shares: [1.0, 1.0, 0.857] },
  'bb-squat': { clip: 'barbell-squat', title: "Barbell Squat", shares: [1.0, 0.429] },
  'box-jump': { clip: 'box-jump', title: "Box Jump", shares: [1.0, 1.0] },
  'boxing-rounds': { clip: 'shadow-boxing', title: "Shadow Boxing", shares: [1.0, 1.0, 0.214, 0.214, 0.214, 0.214] },
  'cable-row': { clip: 'cable-seated-single-arm-row', title: "Cable Seated Single Arm Row", shares: [1.0, 0.214, 0.214] },
  'cycling-sprint': { clip: 'cycling-sprint', title: "Cycling Sprint", shares: [1.0, 0.143, 0.143, 0.143] },
  'db-bench': { clip: 'dumbbell-bench-press', title: "Dumbbell Bench Press", shares: [1.0, 0.429] },
  'db-curl': { clip: 'dumbbell-curl', title: "Dumbbell Curl", shares: [1.0] },
  'db-lat-raise': { clip: 'dumbbell-lateral-raise', title: "Dumbbell Lateral Raise", shares: [1.0] },
  'db-row': { clip: 'dumbbell-single-arm-row', title: "Dumbbell Single Arm Row", shares: [1.0, 0.429] },
  'farmers-walk': { clip: 'dumbbell-farmer-carry', title: "Dumbbell Farmer Carry", shares: [1.0, 1.0, 0.643, 0.0] },
  'glute-kickback': { clip: 'cable-kickback', title: "Cable Kickback", shares: [1.0, 0.429] },
  'goblet-squat': { clip: 'dumbbell-goblet-squat', title: "Dumbbell Goblet Squat", shares: [1.0, 1.0] },
  'hack-squat': { clip: 'machine-hack-squat', title: "Machine Hack Squat", shares: [1.0, 0.086, 0.086, 0.086, 0.086, 0.086] },
  'hip-thrust': { clip: 'barbell-hip-thrust', title: "Barbell Hip Thrust", shares: [1.0, 0.214, 0.214] },
  'incline-db': { clip: 'dumbbell-incline-bench-press', title: "Dumbbell Incline Bench Press", shares: [1.0, 0.214, 0.214] },
  'kb-swing': { clip: 'kettlebell-swing', title: "Kettlebell Swing", shares: [1.0, 1.0, 0.857] },
  'lat-pulldown': { clip: 'lat-pulldown', title: "Lat Pulldown", shares: [1.0, 0.107, 0.107, 0.107, 0.107] },
  'leg-curl': { clip: 'cable-single-leg-laying-leg-curl', title: "Cable Single Leg Laying Leg Curl", shares: [1.0, 0.429] },
  'leg-ext': { clip: 'machine-plate-loaded-leg-extension', title: "Machine Plate Loaded Leg Extension", shares: [1.0] },
  'mach-chest': { clip: 'machine-chest-press', title: "Machine Chest Press", shares: [1.0, 0.429] },
  'mach-ohp': { clip: 'machine-front-military-press', title: "Machine Plate Loaded Front Military Press", shares: [1.0] },
  'pec-deck': { clip: 'machine-pec-fly', title: "Machine Pec Fly", shares: [1.0] },
  'plank': { clip: 'rkc-plank', title: "RKC Plank", shares: [1.0, 0.214] },
  'preacher-curl': { clip: 'machine-preacher-curl', title: "Machine Preacher Curl", shares: [1.0, 0.429] },
  'pull-up': { clip: 'pull-ups', title: "Pull Ups", shares: [1.0, 0.214, 0.214] },
  'push-up': { clip: 'push-up', title: "Push Up", shares: [1.0, 0.214, 0.214] },
  'rdl': { clip: 'barbell-romanian-deadlift', title: "Barbell Romanian Deadlift", shares: [1.0, 1.0, 0.214, 0.214, 0.214, 0.214] },
  'renegade-row': { clip: 'kettlebell-renegade-rows', title: "Kettlebell Renegade Rows", shares: [1.0, 1.0, 0.429, 0.0] },
  'sled-push': { clip: 'sled-push', title: "Sled Push/Pull", shares: [1.0, 0.107, 0.107, 0.107, 0.107] },
  'tricep-push': { clip: 'cable-rope-pushdown', title: "Cable Rope Pushdown", shares: [1.0] },
}

export function movementFor(id: string): Movement | undefined {
  return Object.prototype.hasOwnProperty.call(movements, id) ? movements[id] : undefined
}

export function has3D(id: string) {
  return movementFor(id) !== undefined
}
