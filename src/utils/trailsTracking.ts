import type { TrailActivityType } from '../types/gymie';
import { calculateTrailCalories, haversineDistanceKm } from './fitnessMath';

export interface GpsTrackPoint {
  startsSegment?: boolean;
  lat: number;
  lng: number;
  timestampMs: number;
  altitudeM?: number | null;
  accuracyM?: number | null;
  speedMps?: number | null;
}

export interface PersistedTrailDraft {
  repeatId?: string;
  saveTrace?: boolean;
  newSegment?: boolean;
  trailId: string | null; // null = Free GPS activity
  trailName: string | null;
  activityType: TrailActivityType;
  startedAtMs: number;
  pausedAtMs: number | null;
  accumulatedPausedMs: number;
  distanceKm: number;
  points: GpsTrackPoint[];
  stepsCount: number | null; // null when sensor unavailable or cycling
}

export interface ActivityMetricTile {
  id: string;
  value: string;
  label: string;
  hint?: string;
}

export interface ActivityMetricLayout {
  topRow: [ActivityMetricTile, ActivityMetricTile, ActivityMetricTile];
  bottomRow: [ActivityMetricTile, ActivityMetricTile];
}

export type ShareCardVariantId = 'royal' | 'light' | 'midnight' | 'editorial';

export interface ShareCardVariantDef {
  id: ShareCardVariantId;
  name: string;
  tagline: string;
}

export const GYMIE_SHARE_CARD_VARIANTS: readonly ShareCardVariantDef[] = [
  {
    id: 'royal',
    name: 'Royal Blue',
    tagline: 'Signature Gymie royal blue with crisp white trace',
  },
  {
    id: 'light',
    name: 'Clean White',
    tagline: 'Bright studio white card with bold royal blue trace',
  },
  {
    id: 'midnight',
    name: 'Midnight Slate',
    tagline: 'Deep charcoal slate with luminous sky-blue trace',
  },
  {
    id: 'editorial',
    name: 'Split Telemetry',
    tagline: 'Royal blue header paired with crisp telemetry frame',
  },
];

export const ACTIVITY_OPTIONS: ReadonlyArray<{
  id: TrailActivityType;
  label: string;
  noun: string;
  shortTag: string;
}> = [
  { id: 'Hike', label: 'Hiking', noun: 'Hike', shortTag: 'HIKE' },
  { id: 'Run', label: 'Running', noun: 'Run', shortTag: 'RUN' },
  { id: 'Walk', label: 'Walking', noun: 'Walk', shortTag: 'WALK' },
  { id: 'Cycle', label: 'Cycling', noun: 'Ride', shortTag: 'CYCLE' },
];

export function getNextCardVariantId(current: ShareCardVariantId): ShareCardVariantId {
  const idx = GYMIE_SHARE_CARD_VARIANTS.findIndex((v) => v.id === current);
  const nextIdx = idx < 0 ? 0 : (idx + 1) % GYMIE_SHARE_CARD_VARIANTS.length;
  return GYMIE_SHARE_CARD_VARIANTS[nextIdx].id;
}

/**
 * Computes actual moving seconds excluding paused periods.
 */
export function getElapsedMovingSeconds(
  draft: Pick<PersistedTrailDraft, 'startedAtMs' | 'pausedAtMs' | 'accumulatedPausedMs'> | null,
  nowMs: number,
): number {
  if (!draft) return 0;
  const effectiveNow = draft.pausedAtMs ?? nowMs;
  const elapsedMs = effectiveNow - draft.startedAtMs - draft.accumulatedPausedMs;
  return Math.max(0, Math.floor(elapsedMs / 1000));
}

/**
 * Formats moving time as MM:SS or H:MM:SS for long hikes/rides.
 */
export function formatMovingClock(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  if (hrs > 0) {
    return `${hrs}:${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  }
  return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
}

/**
 * Formats a UK English uppercase date for the floating & shared route cards.
 * Example: "24 DEC, THURSDAY"
 */
export function formatUkCardDate(timestampMs: number): string {
  const d = new Date(timestampMs);
  const day = d.getDate();
  const month = d.toLocaleDateString('en-GB', { month: 'short' }).toUpperCase();
  const weekday = d.toLocaleDateString('en-GB', { weekday: 'long' }).toUpperCase();
  return `${day} ${month}, ${weekday}`;
}

/**
 * Builds a plain UK English title for a session (or uses the selected trail name).
 */
export function buildDefaultActivityTitle(
  activityType: TrailActivityType,
  timestampMs: number,
  linkedTrailName?: string | null,
): string {
  if (linkedTrailName && linkedTrailName.trim().length > 0) {
    return linkedTrailName.trim();
  }
  const hour = new Date(timestampMs).getHours();
  const period =
    hour < 12 ? 'Morning' : hour < 17 ? 'Afternoon' : hour < 21 ? 'Evening' : 'Night';
  const noun = ACTIVITY_OPTIONS.find((a) => a.id === activityType)?.noun ?? 'Session';
  return `${period} ${noun}`;
}

/**
 * Formats pace in min:sec (e.g. "5:23") or returns null when distance/time is insufficient.
 */
export function formatPaceValue(movingSeconds: number, distanceKm: number): string | null {
  if (!Number.isFinite(distanceKm) || distanceKm < 0.05 || movingSeconds <= 0) return null;
  const secPerKm = Math.round(movingSeconds / distanceKm);
  if (!Number.isFinite(secPerKm) || secPerKm <= 0 || secPerKm > 3600) return null;
  const mins = Math.floor(secPerKm / 60);
  const secs = secPerKm % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

/**
 * Formats speed in km/h (UK decimal point, e.g. "21.4") or returns null when unavailable.
 */
export function formatSpeedKmh(movingSeconds: number, distanceKm: number): string | null {
  if (!Number.isFinite(distanceKm) || distanceKm < 0.03 || movingSeconds < 5) return null;
  const kmh = distanceKm / (movingSeconds / 3600);
  if (!Number.isFinite(kmh) || kmh < 0.5 || kmh > 110) return null;
  return kmh.toFixed(1);
}

/**
 * Computes live current pace (/km) or current speed (km/h) using GPS speed or recent moving window.
 * Returns null if stationary or insufficient real GPS samples.
 */
export function calculateCurrentPaceOrSpeed(
  points: readonly GpsTrackPoint[],
  activityType: TrailActivityType,
  nowMs: number,
): string | null {
  if (points.length === 0) return null;
  const latest = points[points.length - 1];

  // Stale reading (> 20s since last real GPS update) -> show '-'
  if (nowMs - latest.timestampMs > 20_000) return null;

  // Prefer hardware GPS Doppler speed when valid and moving
  if (
    typeof latest.speedMps === 'number' &&
    Number.isFinite(latest.speedMps) &&
    latest.speedMps >= 0.4
  ) {
    if (activityType === 'Cycle') {
      const kmh = latest.speedMps * 3.6;
      return kmh <= 110 ? kmh.toFixed(1) : null;
    }
    const secPerKm = Math.round(1000 / latest.speedMps);
    if (secPerKm > 0 && secPerKm <= 3600) {
      const mins = Math.floor(secPerKm / 60);
      const secs = secPerKm % 60;
      return `${mins}:${secs.toString().padStart(2, '0')}`;
    }
  }

  // Fallback: compute over trailing moving window (last ~25 seconds)
  if (points.length < 2) return null;
  let windowDistKm = 0;
  let windowStartMs = latest.timestampMs;

  for (let i = points.length - 1; i > 0; i--) {
    const cur = points[i];
    if (cur.startsSegment) break;
    const prev = points[i - 1];
    const ageMs = latest.timestampMs - prev.timestampMs;
    if (ageMs > 30_000 && windowDistKm >= 0.03) break;
    const segKm = haversineDistanceKm(prev.lat, prev.lng, cur.lat, cur.lng);
    windowDistKm += segKm;
    windowStartMs = prev.timestampMs;
    if (ageMs >= 25_000) break;
  }

  const windowSec = Math.max(0, (latest.timestampMs - windowStartMs) / 1000);
  if (windowSec < 3 || windowDistKm < 0.015) return null;

  return activityType === 'Cycle'
    ? formatSpeedKmh(windowSec, windowDistKm)
    : formatPaceValue(windowSec, windowDistKm);
}

/**
 * Computes average pace (/km) or average speed (km/h) for the full moving duration.
 */
export function calculateAveragePaceOrSpeed(
  movingSeconds: number,
  distanceKm: number,
  activityType: TrailActivityType,
): string | null {
  return activityType === 'Cycle'
    ? formatSpeedKmh(movingSeconds, distanceKm)
    : formatPaceValue(movingSeconds, distanceKm);
}

/**
 * Computes real cumulative positive elevation gain (in metres) from GPS altitude samples.
 * Filters altitude noise below `minStepM` (default 3m). Returns null if no altitude sensor data.
 */
export function calculateElevationGainM(
  points: readonly GpsTrackPoint[],
  minStepM = 3,
): number | null {
  let anchor: number | undefined;
  let gain = 0;
  let comparable = false;
  for (const sample of points) {
    if (sample.startsSegment) anchor = undefined;
    const h = sample.altitudeM;
    if (typeof h !== 'number' || !Number.isFinite(h)) continue;
    if (anchor === undefined) {
      anchor = h;
      continue;
    }
    comparable = true;
    const delta = h - anchor;
    if (Math.abs(delta) >= minStepM) {
      gain += Math.max(0, delta);
      anchor = h;
    }
  }
  return comparable ? Math.round(gain) : null;
}

/**
 * Appends a genuine GPS fix to the active draft, rejecting paused states, noisy accuracy,
 * sub-jitter micro-drift (< 6 m), and impossible GPS teleport spikes (> 350 m in one tick).
 */
export function appendGpsPointToDraft(
  draft: PersistedTrailDraft,
  point: GpsTrackPoint,
): PersistedTrailDraft {
  // Never accumulate distance or points while paused
  if (draft.pausedAtMs !== null) return draft;
  if (![point.lat, point.lng, point.timestampMs].every(Number.isFinite) ||
      Math.abs(point.lat) > 90 || Math.abs(point.lng) > 180) return draft;
  // Ignore wildly inaccurate fixes (> 65 m)
  if (typeof point.accuracyM === 'number' && point.accuracyM > 65) return draft;

  if (draft.points.length === 0) {
    return {
      ...draft,
      points: [point],
      newSegment: false,
    };
  }

  const prev = draft.points[draft.points.length - 1];
  if (point.timestampMs <= prev.timestampMs) return draft;
  if (draft.newSegment || point.timestampMs-prev.timestampMs>60000) {
    return { ...draft, newSegment: false, points: [...draft.points, { ...point, startsSegment: true }] };
  }
  const deltaKm = haversineDistanceKm(prev.lat, prev.lng, point.lat, point.lng);

  // Ignore GPS jitter (< 6 m) or impossible single-sample jumps (> 350 m)
  if (deltaKm < 0.006 || deltaKm > 0.35) {
    return draft;
  }

  // Cap stored points cleanly at 1,800 (~30–60 min high-freq) without losing distance
  const nextPoints =
    draft.points.length >= 1800
      ? [...draft.points.filter((_, idx) => idx % 2 === 0 || idx === draft.points.length - 1), point]
      : [...draft.points, point];

  return {
    ...draft,
    distanceKm: Number((draft.distanceKm + deltaKm).toFixed(3)),
    points: nextPoints,
  };
}

/**
 * Privacy protection for shared/exported route cards: trims the start and end segments
 * so home addresses or exact parked car locations are hidden by default.
 */
export function trimPrivateRouteEnds(
  points: readonly [number, number][],
  trimFraction = 0.12,
): [number, number][] {
  if (points.length < 6) return [];
  const safeFrac = Math.min(0.25, Math.max(0.05, trimFraction));
  const trimCount = Math.max(1, Math.floor(points.length * safeFrac));
  const sliced = points.slice(trimCount, points.length - trimCount);
  return sliced.length >= 2 ? sliced : [...points];
}

/**
 * Normalises lat/lng trace points into aspect-ratio-preserving SVG coordinates.
 */
export function normalizeTraceToSvg(
  points: readonly [number, number][],
  width = 200,
  height = 140,
  pad = 16,
): Array<[number, number]> {
  if (points.length < 2) return [];
  const lats = points.map((p) => p[0]);
  const lngs = points.map((p) => p[1]);
  const minLat = Math.min(...lats);
  const maxLat = Math.max(...lats);
  const minLng = Math.min(...lngs);
  const maxLng = Math.max(...lngs);

  const avgLatRad = (((minLat + maxLat) / 2) * Math.PI) / 180;
  const cosLat = Math.max(0.2, Math.cos(avgLatRad));

  const spanX = Math.max(0.0001, (maxLng - minLng) * cosLat);
  const spanY = Math.max(0.0001, maxLat - minLat);

  const usableW = Math.max(10, width - pad * 2);
  const usableH = Math.max(10, height - pad * 2);
  const scale = Math.min(usableW / spanX, usableH / spanY);

  const drawnW = spanX * scale;
  const drawnH = spanY * scale;
  const offsetX = pad + (usableW - drawnW) / 2;
  const offsetY = pad + (usableH - drawnH) / 2;

  return points.map(([lat, lng]) => {
    const x = offsetX + (lng - minLng) * cosLat * scale;
    const y = offsetY + (maxLat - lat) * scale;
    return [Number(x.toFixed(1)), Number(y.toFixed(1))];
  });
}

/**
 * Builds the exact 3-over-2 five-metric layout matching the brief for Hiking, Running, Walking, and Cycling.
 * Uses UK numeric formatting, plain English labels, and '-' whenever real data is unavailable.
 */
export function buildActivityMetricCards(params: {
  activityType: TrailActivityType;
  distanceKm: number;
  movingSeconds: number;
  points: readonly GpsTrackPoint[];
  nowMs: number;
  bodyWeightKg: number;
  stepsCount: number | null;
}): ActivityMetricLayout {
  const { activityType, distanceKm, movingSeconds, points, nowMs, bodyWeightKg, stepsCount } = params;

  const formattedDist = distanceKm.toFixed(2);
  const currentVal = calculateCurrentPaceOrSpeed(points, activityType, nowMs);
  const averageVal = calculateAveragePaceOrSpeed(movingSeconds, distanceKm, activityType);
  const estKcal =
    bodyWeightKg > 0 && distanceKm >= 0.02
      ? calculateTrailCalories(activityType, distanceKm, bodyWeightKg)
      : null;

  if (activityType === 'Cycle') {
    const elevGain = calculateElevationGainM(points);
    return {
      topRow: [
        { id: 'distance', value: formattedDist, label: 'Distance (km)' },
        { id: 'current_speed', value: currentVal ?? '-', label: 'Current speed (km/h)' },
        { id: 'avg_speed', value: averageVal ?? '-', label: 'Average speed (km/h)' },
      ],
      bottomRow: [
        {
          id: 'energy',
          value: estKcal !== null ? estKcal.toLocaleString('en-GB') : '-',
          label: estKcal !== null ? 'Energy (kcal · est.)' : 'Energy (kcal)',
        },
        {
          id: 'elevation',
          value: elevGain !== null ? `${elevGain.toLocaleString('en-GB')} m` : '-',
          label: 'Elevation gain (m)',
        },
      ],
    };
  }

  // Hiking, Running, Walking — exact 3-over-2 layout; never fabricate unsupported steps
  return {
    topRow: [
      { id: 'distance', value: formattedDist, label: 'Distance (km)' },
      { id: 'current_pace', value: currentVal ?? '-', label: 'Current pace (/km)' },
      { id: 'avg_pace', value: averageVal ?? '-', label: 'Average pace (/km)' },
    ],
    bottomRow: [
      {
        id: 'energy',
        value: estKcal !== null ? estKcal.toLocaleString('en-GB') : '-',
        label: estKcal !== null ? 'Energy (kcal · est.)' : 'Energy (kcal)',
      },
      {
        id: 'steps',
        value: stepsCount !== null ? stepsCount.toLocaleString('en-GB') : '-',
        label: 'Steps',
        hint: stepsCount === null ? 'Device step sensor unavailable' : undefined,
      },
    ],
  };
}
