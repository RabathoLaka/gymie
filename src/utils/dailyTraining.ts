import type { ExerciseItem, ProfileKey, WorkoutPlanDay } from '../types/gymie';
import { getExactExerciseClipId, type AllowlistedClipId } from './exerciseMedia';

export type Energy = 'Low' | 'Usual' | 'High';
export const measures = ['weight', 'waist', 'chest', 'arms'] as const;
export type Measurement = typeof measures[number];
export type Entry = { energy?: Energy } & Partial<Record<Measurement, number>>;
export interface DailyState {
  minutes: number;
  equipment: string[];
  avoid: string[];
  entries: Record<string, Entry>;
}
export const kit = ['Free Weights', 'Racks', 'Benches', 'Weight Machines', 'Attachments', 'Cardio Machines', 'Other'];
export const regions = ['Chest', 'Back', 'Shoulders', 'Biceps', 'Triceps', 'Forearms', 'Abs', 'Glutes', 'Upper Leg', 'Lower Leg', 'Ankle / Foot', 'Knee', 'Hip', 'Spine (thoracic/lumbar)', 'Neck', 'Shoulder Joint', 'Elbow', 'Wrist'];
export const energyLevels: Energy[] = ['Low', 'Usual', 'High'];
export const durations = [15, 30, 45, 60, 75];
export const dailyKey = (key: ProfileKey) => 'gymie_daily_v1_' + key;
const strings = (value: unknown, allowed: string[]) => Array.isArray(value) ? allowed.filter(v => value.includes(v)) : [];

// Preserve only explicitly recorded measurements. Never turn v13 example weights into a weigh-in.
export function readDaily(key: ProfileKey, store: Pick<Storage, 'getItem'>): DailyState {
  const read = (name: string) => {
    try { return JSON.parse(store.getItem(name) || 'null'); }
    catch { return null; }
  };
  const saved = read(dailyKey(key));
  const old = !saved && (read('gymie_v7_state') ?? read('gymie_v2_state'))?.profiles?.[key];
  const preferences = old?.adaptive;
  const duration = String(preferences?.duration || '');
  const minutes = saved?.minutes ?? (duration.includes('1 hr 15') ? 75 : Number(duration.match(/\d+/)?.[0]));
  const daily: DailyState = {
    minutes: durations.includes(minutes) ? minutes : 60,
    equipment: strings(saved?.equipment ?? preferences?.equipment ?? kit, kit),
    avoid: strings(saved?.avoid ?? [
      ...strings(preferences?.muscleInjuries, regions), ...strings(preferences?.jointInjuries, regions),
    ], regions),
    entries: {},
  };
  function add(date: unknown, row: any) {
    if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date) || !row) return;
    const entry: Entry = {};
    if (energyLevels.includes(row.energy)) entry.energy = row.energy;
    for (const field of measures) {
      const value = Number(row[field]);
      if (Number.isFinite(value) && value > 0 && value <= 500) entry[field] = value;
    }
    if (Object.keys(entry).length) daily.entries[date] = entry;
  }
  if (saved) Object.entries(saved.entries ?? {}).forEach(([date, row]) => add(date, row));
  else if (Array.isArray(old?.measurements)) old.measurements.forEach((item: any) => add(item?.date, item));
  return daily;
}

export function recentWeights(entries: DailyState['entries'], today: string) {
  const end = Date.parse(today);
  return Object.keys(entries).sort().flatMap(date => {
    const gap = (end - Date.parse(date)) / 86400000;
    const weight = entries[date].weight;
    return gap >= 0 && gap < 7 && weight ? [{date, weight}] : [];
  });
}

// Canonical movement metadata from the v13 adaptive planner. Equipment and area tags
// filter suggestions only. They cannot determine whether a movement is suitable.
const tags: Record<AllowlistedClipId, [string[], string[]]> = {
  'bb-bench': [['Free Weights', 'Benches', 'Racks'], ['Chest', 'Triceps', 'Shoulders', 'Shoulder Joint', 'Elbow', 'Neck', 'Wrist']],
  'db-bench': [['Free Weights', 'Benches'], ['Chest', 'Triceps', 'Shoulders', 'Shoulder Joint', 'Elbow', 'Wrist']],
  'incline-db': [['Free Weights', 'Benches'], ['Chest', 'Shoulders', 'Triceps', 'Shoulder Joint', 'Wrist']],
  'mach-chest': [['Weight Machines'], ['Chest', 'Triceps', 'Shoulder Joint', 'Elbow']],
  'pec-deck': [['Weight Machines'], ['Chest', 'Shoulders', 'Shoulder Joint']],
  'push-up': [[], ['Chest', 'Triceps', 'Abs', 'Wrist', 'Shoulder Joint', 'Elbow']],
  'arnold-press': [['Free Weights'], ['Shoulders', 'Triceps', 'Shoulder Joint', 'Elbow', 'Neck', 'Wrist']],
  'db-lat-raise': [['Free Weights'], ['Shoulders', 'Shoulder Joint', 'Elbow', 'Neck', 'Wrist']],
  'mach-ohp': [['Weight Machines'], ['Shoulders', 'Triceps', 'Shoulder Joint', 'Elbow', 'Neck']],
  'lat-pulldown': [['Weight Machines'], ['Back', 'Biceps', 'Shoulder Joint', 'Elbow']],
  'cable-row': [['Attachments'], ['Back', 'Biceps', 'Shoulder Joint', 'Elbow']],
  'db-row': [['Free Weights', 'Benches'], ['Back', 'Biceps', 'Forearms', 'Shoulder Joint', 'Elbow', 'Spine (thoracic/lumbar)', 'Wrist']],
  'pull-up': [['Racks'], ['Back', 'Biceps', 'Abs', 'Shoulder Joint', 'Elbow']],
  'bb-squat': [['Free Weights', 'Racks'], ['Upper Leg', 'Glutes', 'Abs', 'Knee', 'Spine (thoracic/lumbar)', 'Hip', 'Neck', 'Wrist']],
  'hack-squat': [['Weight Machines'], ['Upper Leg', 'Glutes', 'Knee', 'Hip']],
  'goblet-squat': [['Free Weights'], ['Upper Leg', 'Glutes', 'Abs', 'Hip', 'Knee', 'Spine (thoracic/lumbar)', 'Wrist']],
  'leg-ext': [['Weight Machines'], ['Upper Leg', 'Knee', 'Hip']],
  'bb-deadlift': [['Free Weights'], ['Upper Leg', 'Glutes', 'Back', 'Forearms', 'Spine (thoracic/lumbar)', 'Hip', 'Knee', 'Neck', 'Wrist']],
  'rdl': [['Free Weights'], ['Upper Leg', 'Glutes', 'Back', 'Spine (thoracic/lumbar)', 'Hip', 'Knee', 'Neck', 'Wrist']],
  'leg-curl': [['Attachments'], ['Upper Leg', 'Lower Leg', 'Hip', 'Knee', 'Ankle / Foot']],
  'hip-thrust': [['Free Weights', 'Benches'], ['Glutes', 'Upper Leg', 'Abs', 'Hip', 'Knee', 'Spine (thoracic/lumbar)', 'Wrist']],
  'glute-kickback': [['Attachments'], ['Glutes', 'Upper Leg', 'Hip', 'Knee']],
  'calf-raise': [[], ['Lower Leg', 'Ankle / Foot']],
  'db-curl': [['Free Weights'], ['Biceps', 'Forearms', 'Elbow', 'Wrist']],
  'preacher-curl': [['Weight Machines'], ['Biceps', 'Forearms', 'Elbow']],
  'tricep-push': [['Attachments'], ['Triceps', 'Forearms', 'Elbow']],
  'farmers-walk': [['Free Weights'], ['Forearms', 'Back', 'Abs', 'Glutes', 'Lower Leg', 'Wrist', 'Ankle / Foot', 'Spine (thoracic/lumbar)', 'Neck']],
  'plank': [[], ['Abs', 'Shoulders', 'Glutes', 'Shoulder Joint', 'Elbow', 'Spine (thoracic/lumbar)']],
  'renegade-row': [['Free Weights'], ['Abs', 'Back', 'Shoulders', 'Wrist', 'Shoulder Joint', 'Elbow', 'Spine (thoracic/lumbar)']],
  'sled-push': [['Other'], ['Upper Leg', 'Glutes', 'Lower Leg', 'Conditioning', 'Knee', 'Hip', 'Ankle / Foot']],
  'kb-swing': [['Free Weights'], ['Glutes', 'Upper Leg', 'Abs', 'Conditioning', 'Spine (thoracic/lumbar)', 'Hip', 'Knee', 'Shoulder Joint', 'Elbow', 'Wrist']],
  'box-jump': [['Other'], ['Upper Leg', 'Glutes', 'Lower Leg', 'Knee', 'Ankle / Foot', 'Hip']],
  'boxing-rounds': [[], ['Conditioning', 'Shoulders', 'Abs', 'Lower Leg', 'Wrist', 'Shoulder Joint', 'Ankle / Foot', 'Elbow']],
  'calf-extension': [['Weight Machines'], ['Lower Leg', 'Ankle / Foot']],
  'ankle-mobility': [[], ['Lower Leg', 'Ankle / Foot', 'Knee']],
  'cycling-sprint': [['Cardio Machines'], ['Conditioning', 'Upper Leg', 'Knee', 'Hip']],
};

export function adaptDay(day: WorkoutPlanDay, exercises: ExerciseItem[], settings: DailyState, energy?: Energy) {
  const used = new Set<string>();
  const result: ExerciseItem[] = [];
  let time = settings.minutes * 60;
  function eligible(exercise: ExerciseItem) {
    const id = getExactExerciseClipId(exercise.id);
    if (!id || used.has(id) || exercise.isCustom) return false;
    const [required, areas] = tags[id];
    return required.every(item => settings.equipment.includes(item)) &&
      !areas.some(area => settings.avoid.includes(area));
  }
  for (const id of day.exerciseIds) {
    const requested = exercises.find(e => e.id === id);
    if (!requested) continue;
    const clip = getExactExerciseClipId(requested.id);
    if (!clip) continue;
    const movement = eligible(requested) ? requested : exercises.find(other => {
      const substitute = getExactExerciseClipId(other.id);
      return substitute && tags[substitute][1][0] === tags[clip][1][0] &&
        other.motionType === requested.motionType && eligible(other);
    });
    if (!movement) continue;
    const match = movement.defaultReps.match(/(\d+)\s*(min|s)\b/i);
    const work = match ? Number(match[1]) * (match[2] === 'min' ? 60 : 1) : 50;
    const cost = work + movement.restSeconds;
    const sets = Math.min(Math.floor(time / cost), Math.max(1, movement.defaultSets - (energy === 'Low' ? 1 : 0)));
    if (!sets) continue;
    time -= sets * cost;
    used.add(getExactExerciseClipId(movement.id)!);
    result.push({...movement, defaultSets: sets});
  }
  return result;
}

export type Circuit = 'warmup' | 'recovery';
const stretches = [
  ['wall-calf-stretch', 'Wall calf stretch', 'Calves', 'Face a wall with both hands supported. Step one foot back, heel down. Bend the front knee gently. Change sides halfway.'],
  ['standing-hamstring', 'Standing hamstring stretch', 'Hamstrings', 'Rest one heel slightly in front, toes up. Soften your back knee and tip forwards at the hips. Change sides halfway.'],
  ['hip-flexor-stretch', 'Hip flexor stretch', 'Hips', 'Stand in a short split stance. Keep your trunk upright and gently shift forwards without arching your back. Change sides halfway.'],
  ['chest-opener', 'Seated chest opener', 'Chest', 'Sit upright with arms open and elbows soft. Gently draw your shoulders back, then release. Breathe normally.'],
];
export function buildCircuit(kind: Circuit, exercises: ExerciseItem[]): ExerciseItem[] {
  const sequence: [AllowlistedClipId, string][] = [
    ['ankle-mobility', 'Move slowly. Change sides halfway.'],
    ['calf-raise', 'Use light support for balance and stay within a comfortable range.'],
    ['boxing-rounds', 'Keep your punches relaxed and easy.'],
    ['push-up', 'Use easy repetitions and rest as needed.'],
    ['plank', 'Breathe steadily. Take breaks as needed.'],
  ];
  const steps: ExerciseItem[] = [];
  for (const [id, cue] of sequence) {
    const move = exercises.find(ex => !ex.isCustom && getExactExerciseClipId(ex.id) === id);
    if (!move) return [];
    steps.push({...move, category: kind === 'warmup' ? 'Warm-Up' : 'Stretch', defaultSets: 1,
      defaultReps: steps.length ? '30s' : '60s', restSeconds: 30, cue});
    if (kind === 'recovery') break;
  }
  if (kind === 'recovery') {
    for (const [id, name, muscleGroup, cue] of stretches) {
      steps.push({id, name, muscleGroup, cue, category: 'Stretch', motionType: 'mobility',
        equipment: 'Bodyweight', defaultSets: 1, defaultReps: '30s', restSeconds: 30});
    }
  }
  return steps;
}
