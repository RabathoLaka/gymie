import type { ExerciseItem } from '../types/gymie';
import {
  buildDefaultEquipmentSetup,
  EXERCISE_DATASET_GUIDES,
} from '../data/exerciseDatasetGuides';

export interface FormFocusCue {
  id: string;
  label: string;
  goodForm: string;
  commonMistake: string;
}

export interface ExerciseFormGuide {
  datasetRefId?: string;
  primaryMuscles: string;
  secondaryMuscles: string;
  overview: string;
  machineSetup: string[];
  howToSteps: string[];
  breathingCue: string;
  noviceTip: string;
  commonMistakes: string[];
  focusCues: FormFocusCue[];
}

export const REST_PRESET_SECONDS = [30, 45, 60, 90, 120, 150] as const;

export function resolveExerciseRestSeconds(
  exercise: Pick<ExerciseItem, 'id' | 'restSeconds'>,
  restPrefsByExId: Record<string, number>,
): number {
  const saved = restPrefsByExId[exercise.id];
  if (typeof saved === 'number' && Number.isFinite(saved) && saved >= 15 && saved <= 300) {
    return Math.round(saved);
  }
  return Math.max(15, Math.min(300, Math.round(exercise.restSeconds || 60)));
}

export function setExerciseRestPreference(
  restPrefsByExId: Record<string, number>,
  exerciseId: string,
  seconds: number,
): Record<string, number> {
  const clamped = Math.max(15, Math.min(300, Math.round(seconds)));
  return {
    ...restPrefsByExId,
    [exerciseId]: clamped,
  };
}

export function cycleRestPreset(currentSeconds: number): number {
  const next = REST_PRESET_SECONDS.find((sec) => sec > currentSeconds);
  return next ?? REST_PRESET_SECONDS[0];
}

const MOTION_FORM_GUIDES: Record<
  ExerciseItem['motionType'],
  Pick<ExerciseFormGuide, 'primaryMuscles' | 'secondaryMuscles' | 'focusCues' | 'breathingCue' | 'noviceTip'>
> = {
  press: {
    primaryMuscles: 'Chest / Shoulders',
    secondaryMuscles: 'Triceps, Core',
    breathingCue: 'Inhale under control as you lower the weight; exhale smoothly as you press up.',
    noviceTip: 'Start light enough to control a smooth 2-second lowering phase without bouncing.',
    focusCues: [
      {
        id: 'elbows',
        label: 'Elbows',
        goodForm: 'Angle elbows roughly 35–45° from your torso on the descent to protect the front shoulder.',
        commonMistake: 'Flaring elbows straight out to 90° puts unnecessary strain on the shoulder joint.',
      },
      {
        id: 'wrists',
        label: 'Wrists',
        goodForm: 'Stack knuckles directly over forearms so force travels straight into the bar or dumbbells.',
        commonMistake: 'Letting wrists bend far backward leaks pressing power and irritates the joint.',
      },
      {
        id: 'shoulders',
        label: 'Shoulders',
        goodForm: 'Set shoulder blades down and gently pinched together before unracking or starting.',
        commonMistake: 'Shrugging shoulders toward your ears shifts load off the target muscles.',
      },
      {
        id: 'tempo',
        label: 'Tempo',
        goodForm: 'Control a smooth 2–3 second lowering phase, brief pause, then drive cleanly upward.',
        commonMistake: 'Bouncing rapidly off the bottom reduces muscle tension and control.',
      },
    ],
  },
  squat: {
    primaryMuscles: 'Quads & Glutes',
    secondaryMuscles: 'Inner Thighs, Core',
    breathingCue: 'Inhale and brace your stomach at the top; exhale as you drive back up.',
    noviceTip: 'Keep your whole foot flat on the floor — start light until depth feels balanced and steady.',
    focusCues: [
      {
        id: 'knees',
        label: 'Knees',
        goodForm: 'Track knees smoothly in line with your middle toes throughout the descent and drive.',
        commonMistake: 'Allowing knees to cave inward as you stand up from the bottom.',
      },
      {
        id: 'hips',
        label: 'Hips',
        goodForm: 'Sit between your hips with full depth control while keeping your pelvis balanced.',
        commonMistake: 'Shooting hips up first without the chest rising at the same rate.',
      },
      {
        id: 'feet',
        label: 'Feet',
        goodForm: 'Press evenly across big toe, little toe, and heel for solid balance.',
        commonMistake: 'Heels peeling off the floor or rolling onto the inner edge of the shoe.',
      },
      {
        id: 'bracing',
        label: 'Bracing',
        goodForm: 'Take a full breath into your midsection before descending and stay steady out of the bottom.',
        commonMistake: 'Losing trunk tension at the bottom and rounding the lower back.',
      },
    ],
  },
  hinge: {
    primaryMuscles: 'Hamstrings & Glutes',
    secondaryMuscles: 'Lower Back, Grip',
    breathingCue: 'Inhale and brace before hinging back; exhale steadily as you drive your hips forward.',
    noviceTip: 'Keep your spine long and neutral — stop lowering as soon as your hips stop travelling backward.',
    focusCues: [
      {
        id: 'hips',
        label: 'Hips',
        goodForm: 'Push hips straight back as if closing a car door behind you until hamstrings feel taut.',
        commonMistake: 'Squatting the weight straight down instead of hinging through the hips.',
      },
      {
        id: 'spine',
        label: 'Back',
        goodForm: 'Keep ribcage stacked over pelvis with a long, neutral spine from start to finish.',
        commonMistake: 'Rounding the lower back off the floor or leaning far backward at the top.',
      },
      {
        id: 'path',
        label: 'Path',
        goodForm: 'Keep the weight skimming close along your thighs and shins for clean leverage.',
        commonMistake: 'Letting the weight drift forward away from your centre of balance.',
      },
      {
        id: 'lockout',
        label: 'Finish',
        goodForm: 'Stand tall by squeezing glutes firmly at the top without leaning backward.',
        commonMistake: 'Jerking the shoulders behind the hips at lockout.',
      },
    ],
  },
  pull: {
    primaryMuscles: 'Lats & Upper Back',
    secondaryMuscles: 'Biceps, Rear Delts',
    breathingCue: 'Exhale as you pull the weight toward you; inhale slowly as your arms extend back.',
    noviceTip: 'Lead with your elbows rather than your hands so your back muscles do the work instead of just your forearms.',
    focusCues: [
      {
        id: 'shoulders',
        label: 'Shoulders',
        goodForm: 'Start by gently drawing shoulder blades down and back before bending your elbows.',
        commonMistake: 'Pulling only with biceps while shoulders stay hunched forward.',
      },
      {
        id: 'elbows',
        label: 'Elbows',
        goodForm: 'Drive elbows cleanly toward your hips or pockets with a deliberate 1-second squeeze.',
        commonMistake: 'Flaring elbows high and shrugging the upper traps.',
      },
      {
        id: 'torso',
        label: 'Torso',
        goodForm: 'Keep ribs down and torso steady so the back does the work.',
        commonMistake: 'Swinging or jerking backward to heave heavier weight.',
      },
      {
        id: 'stretch',
        label: 'Stretch',
        goodForm: 'Lower slowly into a controlled full reach at the start of every rep.',
        commonMistake: 'Cutting the range short and rushing half-reps.',
      },
    ],
  },
  core: {
    primaryMuscles: 'Deep Core & Abs',
    secondaryMuscles: 'Hip Flexors, Shoulders',
    breathingCue: 'Take steady, controlled breaths throughout — avoid holding your breath.',
    noviceTip: 'Prioritise crisp trunk tension over high reps; stop a set as soon as your lower back begins to sag.',
    focusCues: [
      {
        id: 'pelvis',
        label: 'Pelvis',
        goodForm: 'Tuck pelvis slightly under and squeeze glutes to keep ribs and hips stacked together.',
        commonMistake: 'Letting the lower back sag or arch downward as fatigue sets in.',
      },
      {
        id: 'breathing',
        label: 'Breathing',
        goodForm: 'Use crisp, controlled exhales while maintaining steady abdominal tension.',
        commonMistake: 'Holding your breath until dizzy or releasing brace completely mid-rep.',
      },
      {
        id: 'shoulders',
        label: 'Shoulders',
        goodForm: 'Push gently through the floor or hold steady to keep your upper back active.',
        commonMistake: 'Collapsing between the shoulder blades.',
      },
    ],
  },
  cardio: {
    primaryMuscles: 'Conditioning Engine',
    secondaryMuscles: 'Full Body Power',
    breathingCue: 'Match a smooth, repeatable inhale/exhale rhythm to your pace from the first round.',
    noviceTip: 'Open round one at roughly 75–80% effort so your form stays sharp all the way to the final interval.',
    focusCues: [
      {
        id: 'pacing',
        label: 'Pacing',
        goodForm: 'Open rounds at 80–85% output so technique stays sharp through the final interval.',
        commonMistake: 'Sprinting all-out on set 1 and losing mechanics on rounds 3–4.',
      },
      {
        id: 'posture',
        label: 'Posture',
        goodForm: 'Maintain a tall athletic trunk and soft, quiet foot landings.',
        commonMistake: 'Slumping forward over the hips or landing stiff-legged.',
      },
      {
        id: 'breathing',
        label: 'Breathing',
        goodForm: 'Anchor a rhythmic inhale/exhale cadence and recover with slow deep breaths between intervals.',
        commonMistake: 'Shallow erratic breathing during conditioning intervals.',
      },
    ],
  },
  mobility: {
    primaryMuscles: 'Joint Mobility',
    secondaryMuscles: 'Postural Control',
    breathingCue: 'Take slow 4-second exhales at the end of each stretch to help tight muscles relax.',
    noviceTip: 'Aim for a mild, comfortable stretch — never force through sharp pinching or joint pain.',
    focusCues: [
      {
        id: 'range',
        label: 'End Range',
        goodForm: 'Ease smoothly to a comfortable stretch without forcing painful joint pinching.',
        commonMistake: 'Bouncing aggressively into cold end-range positions.',
      },
      {
        id: 'alignment',
        label: 'Alignment',
        goodForm: 'Keep the supporting heel, knee, or pelvis anchored so the target joint actually moves.',
        commonMistake: 'Compensating with the lower back or lifting the heel early.',
      },
      {
        id: 'breathing',
        label: 'Breathing',
        goodForm: 'Take slow 4-second exhales at end range to signal the nervous system to relax.',
        commonMistake: 'Tensing up and holding your breath through the stretch.',
      },
    ],
  },
};

export function getExerciseFormGuide(exercise: ExerciseItem): ExerciseFormGuide {
  const base = MOTION_FORM_GUIDES[exercise.motionType] ?? MOTION_FORM_GUIDES.press;
  const dataset = EXERCISE_DATASET_GUIDES[exercise.id];
  const parts = exercise.muscleGroup.split(/&|,/).map((s) => s.trim()).filter(Boolean);

  if (dataset) {
    return {
      datasetRefId: dataset.datasetRefId,
      primaryMuscles: dataset.targetMuscle,
      secondaryMuscles: dataset.secondaryMuscles.join(', '),
      overview: dataset.overview,
      machineSetup: dataset.machineSetup,
      howToSteps: dataset.howToSteps,
      breathingCue: dataset.breathingCue,
      noviceTip: dataset.noviceTip,
      commonMistakes: dataset.commonMistakes,
      focusCues: base.focusCues,
    };
  }

  const primary = parts[0] || base.primaryMuscles;
  const secondary = parts.slice(1).join(', ') || base.secondaryMuscles;

  const howToSteps = [
    exercise.cue,
    ...base.focusCues.slice(0, 3).map((c) => c.goodForm),
  ];
  const commonMistakes = base.focusCues.slice(0, 3).map((c) => c.commonMistake);

  return {
    primaryMuscles: primary,
    secondaryMuscles: secondary,
    overview: `Targets ${primary.toLowerCase()} using ${exercise.equipment.toLowerCase()} — move smoothly through a controlled range.`,
    machineSetup: buildDefaultEquipmentSetup(exercise.equipment, exercise.motionType),
    howToSteps,
    breathingCue: base.breathingCue,
    noviceTip: base.noviceTip,
    commonMistakes,
    focusCues: base.focusCues,
  };
}
