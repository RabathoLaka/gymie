import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  GYMIE_SHARE_CARD_VARIANTS,
  appendGpsPointToDraft,
  buildActivityMetricCards,
  buildDefaultActivityTitle,
  calculateAveragePaceOrSpeed,
  calculateCurrentPaceOrSpeed,
  calculateElevationGainM,
  formatMovingClock,
  formatUkCardDate,
  getElapsedMovingSeconds,
  getNextCardVariantId,
  normalizeTraceToSvg,
  trimPrivateRouteEnds,
  type GpsTrackPoint,
  type PersistedTrailDraft,
} from './trailsTracking';
import { validateTrailSessionPayload } from './serverValidation';

describe('trailsTracking pure GPS, metrics & card utilities', () => {
  it('excludes paused duration from moving time and formats MM:SS and H:MM:SS cleanly', () => {
    const draft: PersistedTrailDraft = {
      trailId: null,
      trailName: null,
      activityType: 'Run',
      startedAtMs: 1_000_000,
      pausedAtMs: 1_120_000, // paused after 120s
      accumulatedPausedMs: 30_000, // previously paused 30s -> 90s moving
      distanceKm: 0.4,
      points: [],
      stepsCount: null,
    };

    // Even if wall-clock jumps far ahead while paused, moving time stays 90s
    assert.equal(getElapsedMovingSeconds(draft, 5_000_000), 90);
    assert.equal(formatMovingClock(90), '01:30');
    assert.equal(formatMovingClock(1694), '28:14');
    assert.equal(formatMovingClock(3665), '1:01:05');
  });

  it('rejects GPS points while paused, wildly inaccurate fixes, jitter (<6m), and teleport spikes (>350m)', () => {
    const baseDraft: PersistedTrailDraft = {
      trailId: 'fixture',
      trailName: 'Fixture route',
      activityType: 'Hike',
      startedAtMs: 10_000,
      pausedAtMs: null,
      accumulatedPausedMs: 0,
      distanceKm: 0,
      points: [{ lat: 0, lng: 0, timestampMs: 10_000, accuracyM: 8 }],
      stepsCount: null,
    };

    // Paused draft must ignore new GPS points completely
    const pausedDraft: PersistedTrailDraft = { ...baseDraft, pausedAtMs: 15_000 };
    const afterPaused = appendGpsPointToDraft(pausedDraft, {
      lat: 0.001,
      lng: 0,
      timestampMs: 20_000,
      accuracyM: 6,
    });
    assert.equal(afterPaused.points.length, 1);
    assert.equal(afterPaused.distanceKm, 0);

    // Poor accuracy (> 65m) ignored
    const afterPoorAcc = appendGpsPointToDraft(baseDraft, {
      lat: 0.001,
      lng: 0,
      timestampMs: 20_000,
      accuracyM: 95,
    });
    assert.equal(afterPoorAcc.points.length, 1);

    // Micro-jitter (< 6m) ignored
    const afterJitter = appendGpsPointToDraft(baseDraft, {
      lat: 0.00001,
      lng: 0,
      timestampMs: 12_000,
      accuracyM: 6,
    });
    assert.equal(afterJitter.points.length, 1);

    // Impossible jump (> 350m in one tick) ignored
    const afterSpike = appendGpsPointToDraft(baseDraft, {
      lat: 0.0125,
      lng: 0,
      timestampMs: 13_000,
      accuracyM: 6,
    });
    assert.equal(afterSpike.points.length, 1);

    // Valid ~111m movement accepted and accumulated
    const afterValid = appendGpsPointToDraft(baseDraft, {
      lat: 0.001,
      lng: 0,
      timestampMs: 45_000,
      accuracyM: 7,
      altitudeM: 1620,
    });
    assert.equal(afterValid.points.length, 2);
    assert.ok(afterValid.distanceKm > 0.1 && afterValid.distanceKm < 0.13);
  });

  it('excludes paused movement and background GPS gaps from distance, speed and climb', () => {
    const draft: PersistedTrailDraft = {
      trailId:null, trailName:null, activityType:'Walk', startedAtMs:0, pausedAtMs:null,
      accumulatedPausedMs:0, distanceKm:1, stepsCount:null,
      points:[{ lat:0, lng:0, timestampMs:10, altitudeM:1 }],
    };
    for (const newSegment of [true,false]) {
      const timestampMs = newSegment ? 4000 : 70000;
      const next = appendGpsPointToDraft({...draft,newSegment},{lat:0.001,lng:0,timestampMs,altitudeM:20});
      assert.equal(next.distanceKm,1);
      assert.equal(calculateCurrentPaceOrSpeed(next.points,'Walk',timestampMs),null);
      assert.equal(calculateElevationGainM(next.points),null);
      assert.ok(appendGpsPointToDraft(next,{lat:0.0011,lng:0,timestampMs:timestampMs+6000}).distanceKm>1);
    }
    assert.equal(appendGpsPointToDraft(draft,{lat:91,lng:1,timestampMs:1000}),draft);
  });

  it('builds exact 3-over-2 metrics for Running, Walking, and Hiking without fabricating steps', () => {
    const now = 2_000_000;
    const pts: GpsTrackPoint[] = [
      { lat: 0, lng: 0, timestampMs: now - 10_000, speedMps: 3.1 },
      { lat: 0.0003, lng: 0, timestampMs: now - 2_000, speedMps: 3.1 },
    ];

    for (const act of ['Run', 'Walk', 'Hike'] as const) {
      const layout = buildActivityMetricCards({
        activityType: act,
        distanceKm: 5.24,
        movingSeconds: 1694,
        points: pts,
        nowMs: now,
        bodyWeightKg: 75,
        stepsCount: null, // unavailable sensor -> must show '-'
      });

      assert.equal(layout.topRow.length, 3);
      assert.equal(layout.bottomRow.length, 2);
      assert.equal(layout.topRow[0].value, '5.24');
      assert.equal(layout.topRow[0].label, 'Distance (km)');
      assert.equal(layout.topRow[1].label, 'Current pace (/km)');
      assert.equal(layout.topRow[2].label, 'Average pace (/km)');
      assert.equal(layout.bottomRow[1].label, 'Steps');
      assert.equal(layout.bottomRow[1].value, '-');
    }

    // Real sensor steps render with UK comma formatting
    const withSteps = buildActivityMetricCards({
      activityType: 'Run',
      distanceKm: 5.24,
      movingSeconds: 1694,
      points: pts,
      nowMs: now,
      bodyWeightKg: 75,
      stepsCount: 6840,
    });
    assert.equal(withSteps.bottomRow[1].value, '6,840');
  });

  it('builds Cycling 3-over-2 metrics with speed (km/h) and elevation gain (m), and NEVER shows steps', () => {
    const now = 2_000_000;
    const pts: GpsTrackPoint[] = [
      { lat: 0, lng: 0, timestampMs: now - 10_000, altitudeM: 1500, speedMps: 6.0 },
      { lat: 0.001, lng: 0, timestampMs: now - 2_000, altitudeM: 1528, speedMps: 6.2 },
    ];

    const layout = buildActivityMetricCards({
      activityType: 'Cycle',
      distanceKm: 12.5,
      movingSeconds: 2100,
      points: pts,
      nowMs: now,
      bodyWeightKg: 75,
      stepsCount: 999, // must be ignored for Cycling
    });

    assert.equal(layout.topRow.length, 3);
    assert.equal(layout.bottomRow.length, 2);
    assert.equal(layout.topRow[1].label, 'Current speed (km/h)');
    assert.equal(layout.topRow[1].value, '22.3');
    assert.equal(layout.topRow[2].label, 'Average speed (km/h)');
    assert.equal(layout.bottomRow[1].label, 'Elevation gain (m)');
    assert.equal(layout.bottomRow[1].value, '28 m');

    const allLabels = [...layout.topRow, ...layout.bottomRow].map((t) => t.label.toLowerCase());
    assert.equal(allLabels.some((l) => l.includes('step')), false);
  });

  it('computes real cumulative elevation gain with noise filtering and returns null when absent', () => {
    assert.equal(calculateElevationGainM([]), null);
    assert.equal(
      calculateElevationGainM([
        { lat: 0, lng: 0, timestampMs: 1, altitudeM: null },
        { lat: 0, lng: 0, timestampMs: 2, altitudeM: null },
      ]),
      null,
    );

    const climb = calculateElevationGainM([
      { lat: 0, lng: 0, timestampMs: 1, altitudeM: 100 },
      { lat: 0, lng: 0, timestampMs: 2, altitudeM: 101.5 }, // < 3m noise ignored
      { lat: 0, lng: 0, timestampMs: 3, altitudeM: 112 }, // +12m
      { lat: 0, lng: 0, timestampMs: 4, altitudeM: 105 }, // descent resets anchor
      { lat: 0, lng: 0, timestampMs: 5, altitudeM: 120 }, // +15m
    ]);
    assert.equal(climb, 27);
  });

  it('trims start and end GPS route points for privacy protection by default', () => {
    const raw: [number, number][] = Array.from({ length: 20 }, (_, i) => [
      0 + i * 0.001,
      0 + i * 0.001,
    ]);
    assert.deepEqual(trimPrivateRouteEnds(raw.slice(0,5)), []);
    const trimmed = trimPrivateRouteEnds(raw, 0.15);
    assert.ok(trimmed.length < raw.length);
    assert.notDeepEqual(trimmed[0], raw[0]);
    assert.notDeepEqual(trimmed[trimmed.length - 1], raw[raw.length - 1]);

    // SVG normalisation produces valid bounded coordinates
    const svg = normalizeTraceToSvg(trimmed, 200, 140, 14);
    assert.equal(svg.length, trimmed.length);
    for (const [x, y] of svg) {
      assert.ok(x >= 13.9 && x <= 186.1);
      assert.ok(y >= 13.9 && y <= 126.1);
    }
  });

  it('cycles through all 4 Gymie card variants cleanly and validates Cycling server payloads', () => {
    let current = GYMIE_SHARE_CARD_VARIANTS[0].id;
    const seen = new Set<string>([current]);
    for (let i = 0; i < GYMIE_SHARE_CARD_VARIANTS.length; i++) {
      current = getNextCardVariantId(current);
      seen.add(current);
    }
    assert.equal(seen.size, 4);
    assert.equal(current, GYMIE_SHARE_CARD_VARIANTS[0].id);

    // Date & title helpers
    const ts = Date.UTC(2000, 11, 24, 8, 30);
    assert.match(formatUkCardDate(ts), /24 DEC/);
    assert.equal(buildDefaultActivityTitle('Cycle', ts, null).endsWith('Ride'), true);
    assert.equal(
      buildDefaultActivityTitle('Hike', ts, 'Fixture hike'),
      'Fixture hike',
    );

    // Pace / speed helpers
    assert.equal(calculateAveragePaceOrSpeed(1800, 10, 'Cycle'), '20.0');
    assert.equal(calculateAveragePaceOrSpeed(1800, 6, 'Run'), '5:00');
    assert.equal(calculateCurrentPaceOrSpeed([], 'Run', Date.now()), null);

    // Server payload validation accepts Cycle
    const validation = validateTrailSessionPayload({
      profileKey: 'male',
      trailId: 'free-cycle',
      trailName: 'Fixture ride',
      activityType: 'Cycle',
      distanceKm: 18.4,
      durationMin: 46,
      caloriesBurned: 650,
      avgPace: '24.0 km/h',
      loggedDate: '2000-12-24',
    });
    assert.equal(validation.ok, true);
    if (validation.ok) {
      assert.equal(validation.data.activityType, 'Cycle');
    }
  });
});

it('keeps the map on the marker library and client-side polylines',async()=>{
  const {readFileSync}=await import('node:fs');
  const view=readFileSync(new URL('../components/TrailsView.tsx',import.meta.url),'utf8');
  const map=readFileSync(new URL('../components/GoogleRoutesMap.tsx',import.meta.url),'utf8');
  assert.match(view,/GOOGLE_MAPS_LIBRARIES = \['marker'\]/);
  assert.match(view,/googleMapsApiKey && isOnline/);
  assert.match(view,/<RecordedMap /);
  assert.match(map,/new google\.maps\.Polyline/);
  assert.doesNotMatch(view+map,/\b(?:places|routes)\.googleapis\.com|google\.maps\.(?:places|routes)|['"](?:routes|places)['"]|DirectionsService|computeRoutes\(/);
});
