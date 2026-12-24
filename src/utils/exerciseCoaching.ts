import type { ExerciseItem } from '../types/gymie';

export interface FormFocusCue {
  id: string;
  label: string;
  goodForm: string;
  commonMistake: string;
}

export interface ExerciseFormGuide {
  primaryMuscles: string;
  secondaryMuscles: string;
  howToSteps: string[];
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
  Pick<ExerciseFormGuide, 'primaryMuscles' | 'secondaryMuscles' | 'focusCues'>
> = {
  press: {
    primaryMuscles: 'Chest / Delts',
    secondaryMuscles: 'Triceps, Core',
    focusCues: [
      {
        id: 'elbows',
        label: 'Elbows',
        goodForm: 'Angle elbows roughly 35–45° from your torso on the descent to protect the front shoulder.',
        commonMistake: 'Flaring elbows straight out to 90° puts unnecessary shear on the shoulder capsule.',
      },
      {
        id: 'wrists',
        label: 'Wrists',
        goodForm: 'Stack knuckles directly over forearms so force travels straight into the bar or bells.',
        commonMistake: 'Letting wrists bend far backward leaks pressing power and irritates the joint.',
      },
      {
        id: 'shoulders',
        label: 'Shoulders',
        goodForm: 'Set shoulder blades down and gently pinched together before unracking or initiating.',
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
    secondaryMuscles: 'Adductors, Core',
    focusCues: [
      {
        id: 'knees',
        label: 'Knees',
        goodForm: 'Track knees smoothly in line with your middle toes throughout the descent and drive.',
        commonMistake: 'Allowing knees to cave inward (valgus) as you stand up from the bottom.',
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
        goodForm: 'Grip the floor evenly across big toe, little toe, and heel (tripod foot pressure).',
        commonMistake: 'Heels peeling off the floor or rolling onto the inner edge of the shoe.',
      },
      {
        id: 'bracing',
        label: 'Bracing',
        goodForm: 'Take a 360° breath into your midsection before descending and stay tight out of the hole.',
        commonMistake: 'Losing trunk tension at the bottom and rounding the lower back.',
      },
    ],
  },
  hinge: {
    primaryMuscles: 'Hamstrings & Glutes',
    secondaryMuscles: 'Spinal Erectors, Grip',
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
        goodForm: 'Keep ribcage stacked over pelvis with a long, neutral spine from start to lockout.',
        commonMistake: 'Rounding the lower back off the floor or hyperextending backward at the top.',
      },
      {
        id: 'path',
        label: 'Bar Path',
        goodForm: 'Keep the load skimming close along thighs and shins for clean leverage.',
        commonMistake: 'Letting the weight drift forward away from your centre of gravity.',
      },
      {
        id: 'lockout',
        label: 'Lockout',
        goodForm: 'Finish tall by squeezing glutes firmly at the top without leaning back.',
        commonMistake: 'Jerking the shoulders behind the hips at lockout.',
      },
    ],
  },
  pull: {
    primaryMuscles: 'Lats & Upper Back',
    secondaryMuscles: 'Biceps, Rear Delts',
    focusCues: [
      {
        id: 'shoulders',
        label: 'Scapulae',
        goodForm: 'Initiate by depressing and retracting shoulder blades slightly before bending elbows.',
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
        commonMistake: 'Using heavy body English or jerking backward to finish reps.',
      },
      {
        id: 'stretch',
        label: 'Stretch',
        goodForm: 'Lower slowly into a controlled full reach at the bottom of every rep.',
        commonMistake: 'Cutting the bottom range short and rushing half-reps.',
      },
    ],
  },
  core: {
    primaryMuscles: 'Deep Core & Abs',
    secondaryMuscles: 'Hip Flexors, Shoulders',
    focusCues: [
      {
        id: 'pelvis',
        label: 'Pelvis',
        goodForm: 'Tuck pelvis slightly under and squeeze glutes to lock ribs and hips together.',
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
        goodForm: 'Push gently through the floor or grip cleanly to keep upper back active.',
        commonMistake: 'Collapsing between the shoulder blades.',
      },
    ],
  },
  cardio: {
    primaryMuscles: 'Conditioning Engine',
    secondaryMuscles: 'Full Body Power',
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
        goodForm: 'Anchor a rhythmic inhale/exhale cadence — crucial at Johannesburg’s 1,753 m altitude.',
        commonMistake: 'Shallow erratic breathing during Highveld conditioning intervals.',
      },
    ],
  },
  mobility: {
    primaryMuscles: 'Joint Mobility',
    secondaryMuscles: 'Postural Control',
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
  const parts = exercise.muscleGroup.split(/&|,/).map((s) => s.trim()).filter(Boolean);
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
    howToSteps,
    commonMistakes,
    focusCues: base.focusCues,
  };
}
