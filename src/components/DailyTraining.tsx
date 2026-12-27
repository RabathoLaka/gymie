import { accountStorage as localStorage } from '../utils/accountStorage';
import { useEffect, useState, type FormEvent } from 'react';
import { Activity, Flame, Wind } from 'lucide-react';
import type { ExerciseItem, HouseholdProfile, WorkoutPlanDay } from '../types/gymie';
import { getLocalIsoDate } from '../utils/workoutSession';
import { getExactExerciseClipId } from '../utils/exerciseMedia';
import {
  adaptDay, buildCircuit, dailyKey, durations, energyLevels, kit, measures, readDaily,
  recentWeights, regions, type Circuit, type DailyState, type Entry,
} from '../utils/dailyTraining';
import { ExerciseMotionVisual } from './ExerciseMotionVisual';

interface Props {
  profile: HouseholdProfile;
  exercises: ExerciseItem[];
  day: WorkoutPlanDay;
  onStart: (title: string, items: ExerciseItem[], dayIndex: number | null) => void;
}

const tabs = [
  { id: 'daily', label: 'Check in', icon: Activity },
  { id: 'warmup', label: 'Warm up', icon: Flame },
  { id: 'recovery', label: 'Cool down', icon: Wind },
] as const;
const action = 'w-full min-h-12 rounded-xl bg-blue-600 px-3 py-3 text-sm font-bold text-white hover:bg-blue-700';
const subtle = 'text-xs leading-relaxed text-slate-600 dark:text-slate-300';
const choice = 'min-h-11 min-w-11 rounded-xl px-2 py-2 text-xs font-semibold bg-slate-100 dark:bg-slate-800 aria-pressed:bg-blue-600 aria-pressed:text-white dark:aria-pressed:bg-blue-600';
const format = (v: number) => v.toFixed(1);

export function DailyTraining(props: Props) {
  const [date, setDate] = useState(getLocalIsoDate());
  useEffect(() => {
    const update = () => setDate(getLocalIsoDate());
    document.addEventListener('visibilitychange', update);
    const timer = window.setInterval(update, 60_000);
    return () => {
      document.removeEventListener('visibilitychange', update);
      window.clearInterval(timer);
    };
  }, []);
  return <DailyPanel {...props} key={props.profile.profileKey + date} date={date} />;
}

function DailyPanel({ profile, day, exercises, onStart, date }: Props & {date: string}) {
  const [tab, setTab] = useState<'daily' | Circuit | null>(null);
  const [data, setData] = useState<DailyState>(() => {
    try { return readDaily(profile.profileKey, localStorage); }
    catch { return readDaily(profile.profileKey, {getItem: () => null}); }
  });
  const [notice, setNotice] = useState('');
  const today = data.entries[date] ?? {};
  const plan = adaptDay(day, exercises, data, today.energy);
  const weighIns = recentWeights(data.entries, date);
  const average = weighIns.reduce((sum, item) => sum + item.weight, 0) / weighIns.length;
  const change = weighIns.length ? weighIns[weighIns.length - 1].weight - weighIns[0].weight : 0;
  function save(patch: Partial<DailyState>, message = '') {
    const next = {...data, ...patch};
    setData(next);
    try {
      localStorage.setItem(dailyKey(profile.profileKey), JSON.stringify(next));
      setNotice(message);
    } catch {
      setNotice('Unable to save on this device. Check your available storage.');
    }
  }
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const entry: Entry = {energy: today.energy};
    for (const field of measures) {
      const value = Number(form.get(field));
      if (value > 0 && value <= 500) entry[field] = value;
    }
    save({entries: {...data.entries, [date]: entry}}, 'Measurements saved for today.');
  }
  function toggle(field: 'equipment' | 'avoid', item: string) {
    const selected = data[field];
    save({[field]: selected.includes(item) ? selected.filter(value => value !== item) : [...selected, item]});
  }
  return (
    <section aria-label="Daily training" className="min-w-0">
      <div className="grid grid-cols-3 gap-2">
        {tabs.map(({ id, label, icon: Icon }) => (
          <button key={id} type="button" aria-expanded={tab === id} onClick={() => setTab(tab === id ? null : id)}
            className="flex min-h-14 flex-col items-center justify-center gap-1 rounded-2xl bg-white px-1 py-2 text-xs font-semibold text-slate-700 hover:bg-blue-50 aria-expanded:bg-blue-50 aria-expanded:text-blue-800 aria-expanded:ring-1 aria-expanded:ring-blue-500 sm:flex-row sm:gap-2 dark:bg-[#111827] dark:text-slate-200 dark:hover:bg-slate-800 dark:aria-expanded:bg-blue-950 dark:aria-expanded:text-blue-200">
            <Icon aria-hidden="true" className="h-4 w-4 text-blue-600 dark:text-blue-400" />{label}
          </button>
        ))}
      </div>
      {tab === 'daily' && (
        <div className="mt-3 grid gap-6 rounded-2xl bg-white p-4 sm:p-5 md:grid-cols-2 md:gap-8 dark:bg-[#111827]">
          <div className="space-y-3">
            <h2 className="font-display text-lg font-bold">How’s your energy, {profile.name}?</h2>
            <div className="grid grid-cols-3 gap-2">
              {energyLevels.map(value => <button key={value} type="button" className={choice}
                aria-pressed={today.energy === value}
                onClick={() => save({entries: {...data.entries, [date]: {...today, energy: value}}}, 'Check-in saved on this device.')}>{value}</button>)}
            </div>
            <p className={subtle}>{today.energy === 'Low' ? 'The adjusted session trims one set per exercise where possible.' : 'Choosing Low reduces the sets in your adjusted session.'} Your weekly plan stays the same.</p>
            <details>
              <summary className="min-h-11 cursor-pointer py-3 text-sm font-bold text-blue-600 dark:text-blue-300">Measurements &amp; weight trend</summary>
              <form onSubmit={submit} className="space-y-3">
                {weighIns.length > 0 ? (
                  <div className="rounded-xl bg-slate-100 p-3 dark:bg-slate-800">
                    <p className="font-mono-num text-base font-bold">{format(average)} kg · 7-day average</p>
                    <p className={subtle}>{weighIns.length === 1 ? 'One weigh-in this week' :
                      (change > 0 ? '+' : '') + format(change) + ' kg across ' + weighIns.length + ' weigh-ins'}</p>
                    <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-xs">
                      {weighIns.map(item => <span key={item.date}>{item.date.slice(8)}/{item.date.slice(5,7)} <strong>{item.weight} kg</strong></span>)}
                    </div>
                  </div>
                ) : <p className={subtle}>Log a weight to start your seven-day trend.</p>}
                <div className="grid grid-cols-2 gap-2">
                  {measures.map(field => <label key={field} className="text-xs font-semibold">
                    {field[0].toUpperCase() + field.slice(1)} ({field === 'weight' ? 'kg' : 'cm'})
                    <input type="number" inputMode="decimal" min="0.1" max="500" step="0.1" defaultValue={today[field] ?? ''} name={field}
                      className="mt-1 block min-h-11 w-full rounded-xl border border-slate-300 bg-transparent px-3 text-base dark:border-slate-700" />
                  </label>)}
                </div>
                <button className={action} type="submit">Save today’s measurements</button>
              </form>
            </details>
            <p className={subtle} role="status">{notice}</p>
          </div>
          <div className="min-w-0 space-y-3">
            <h3 className="font-display text-base font-bold">Adapt {day.shortDay} · {day.title}</h3>
            <p className={subtle}>How many minutes do you have?</p>
            <div className="grid grid-cols-5 gap-1">{durations.map(n =>
              <button key={n} type="button" aria-pressed={data.minutes === n} onClick={() => save({minutes:n})} className={choice}>{n}</button>
            )}</div>
            <details>
              <summary className="min-h-11 cursor-pointer py-3 text-sm font-bold text-blue-600 dark:text-blue-300">Equipment &amp; areas to skip ({data.avoid.length})</summary>
              <p className={subtle}>Choose available equipment. Bodyweight movements are always included.</p>
              <div className="my-2 flex flex-wrap gap-1">
                <button type="button" className={choice} aria-pressed={!data.equipment.length} onClick={() => save({equipment: []})}>Bodyweight only</button>
                <button type="button" className={choice} aria-pressed={data.equipment.length === kit.length} onClick={() => save({equipment: kit})}>Full gym</button>
                {kit.map(value => <button type="button" key={value} className={choice} aria-pressed={data.equipment.includes(value)}
                  onClick={() => toggle('equipment', value)}>{value === 'Other' ? 'Box & sled' : value}</button>)}
              </div>
              <p className={subtle}>Skip exercises tagged with these areas. Tags are approximate. Review each movement before training.</p>
              <div className="mt-2 flex flex-wrap gap-1">
                {regions.map(value => <button type="button" key={value} className={choice} aria-pressed={data.avoid.includes(value)}
                  onClick={() => toggle('avoid', value)}>{value}</button>)}
              </div>
            </details>
            <p className={subtle}>Uses matching video exercises and estimated set times. Filters apply only to this session preview.</p>
            {!plan.length ? <p className="text-sm font-semibold">No matches. Change your filters or choose another day.</p> : <>
              <ol className="divide-y divide-slate-200 text-sm dark:divide-slate-700">
                {plan.map(move => <li key={move.id} className="flex justify-between gap-2 py-2">
                  <span>{move.name}</span><span className="shrink-0 font-semibold">{move.defaultSets} × {move.defaultReps}</span>
                </li>)}
              </ol>
              <button type="button" className={action} onClick={() => onStart(day.title + ' · Adjusted', plan, day.dayIndex)}>Start adjusted workout</button>
            </>}
          </div>
        </div>
      )}
      {(tab === 'warmup' || tab === 'recovery') && <CircuitPreview key={tab} kind={tab} exercises={exercises} onStart={onStart} />}
    </section>
  );
}

function CircuitPreview({kind, exercises, onStart}: Pick<Props, 'exercises' | 'onStart'> & {kind: Circuit}) {
  const [index, setIndex] = useState(0);
  const items = buildCircuit(kind, exercises);
  const current = items[index];
  if (!current) return <p className="p-3 text-sm">This circuit needs the full exercise library.</p>;
  const name = kind === 'warmup' ? 'Warm-up' : 'Recovery stretches';
  return (
    <div className="mt-3 grid items-center gap-5 rounded-2xl bg-white p-4 sm:grid-cols-2 sm:p-5 dark:bg-[#111827]">
      <div>
        <h2 className="mb-2 font-display text-lg font-bold">{name} · 5 min</h2>
        <p className={subtle}>Select a movement to preview it. Allow 30 seconds between movements.</p>
        <ol className="mt-3 space-y-1">
          {items.map((move, i) => <li key={move.id}>
            <button type="button" aria-pressed={i === index} onClick={() => setIndex(i)} className={choice + ' flex w-full items-center justify-between gap-2 text-left'}>
              <span>{i+1}. {move.name}</span><span className="shrink-0 font-mono-num">{move.defaultReps}</span>
            </button>
          </li>)}
        </ol>
      </div>
      <div className="space-y-3">
        {getExactExerciseClipId(current.id) && <ExerciseMotionVisual key={current.id} exercise={current} />}
        <p aria-live="polite" className="text-sm leading-relaxed">{current.cue}</p>
        <button type="button" className={action} onClick={() => onStart(name, items, null)}>Start {name.toLowerCase()}</button>
      </div>
    </div>
  );
}
