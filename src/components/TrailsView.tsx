import React, { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import {
  AlertTriangle,
  Compass,
  Layers,
  MapPin,
  Navigation,
  Pause,
  Play,
  Plus,
  Square,
  WifiOff,
} from 'lucide-react';
import { BRAND_ASSETS, JHB_TRAILS } from '../data/gymieData';
import type { HouseholdProfile, JhbTrail, TrailSession } from '../types/gymie';
import {
  calculateTrailCalories,
  calculateZone2Range,
  formatPace,
  formatTimer,
  haversineDistanceKm,
} from '../utils/fitnessMath';
import { formatShortTimestamp, getLocalIsoDate } from '../utils/workoutSession';
import { useOnlineStatus } from '../hooks/usePWAInstall';

interface TrailsViewProps {
  profile: HouseholdProfile;
  trailSessions: TrailSession[];
  onSaveTrailSession: (session: Omit<TrailSession, 'id'>) => void;
  canWriteProfile: boolean;
}

interface PersistedTrailDraft {
  trailId: string;
  activityType: 'Walk' | 'Run' | 'Hike';
  startedAtMs: number;
  pausedAtMs: number | null;
  accumulatedPausedMs: number;
  distanceKm: number;
}

type GpsState = 'idle' | 'requesting' | 'locked' | 'denied' | 'unavailable' | 'error';

const TRAIL_DRAFT_KEY = 'gymie_active_trail_v1';

function loadTrailDraft(key: string): PersistedTrailDraft | null {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as PersistedTrailDraft;
    return typeof parsed.startedAtMs === 'number' ? parsed : null;
  } catch {
    return null;
  }
}

function getTrailElapsedSeconds(draft: PersistedTrailDraft | null, nowMs: number): number {
  if (!draft) return 0;
  const effectiveNow = draft.pausedAtMs ?? nowMs;
  return Math.max(0, Math.floor((effectiveNow - draft.startedAtMs - draft.accumulatedPausedMs) / 1000));
}

export const TrailsView: React.FC<TrailsViewProps> = ({
  profile,
  trailSessions,
  onSaveTrailSession,
  canWriteProfile,
}) => {
  const storageKey = TRAIL_DRAFT_KEY + "_" + profile.profileKey;
  const isOnline = useOnlineStatus();
  const [draft, setDraft] = useState<PersistedTrailDraft | null>(() => loadTrailDraft(storageKey));
  const [selectedTrailId, setSelectedTrailId] = useState<string>(
    () => loadTrailDraft(storageKey)?.trailId ?? JHB_TRAILS[0].id,
  );
  const [mapStyle, setMapStyle] = useState<'topo' | 'satellite'>('topo');
  const [activityType, setActivityType] = useState<'Walk' | 'Run' | 'Hike'>(
    () => loadTrailDraft(storageKey)?.activityType ?? 'Hike',
  );
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [gpsState, setGpsState] = useState<GpsState>('idle');
  const [gpsAccuracyM, setGpsAccuracyM] = useState<number | null>(null);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  // Honest manual logging fallback (when GPS is unavailable/denied or logging from watch)
  const [manualKm, setManualKm] = useState('');
  const [manualMin, setManualMin] = useState('');
  const [manualError, setManualError] = useState<string | null>(null);

  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const tileLayerRef = useRef<L.TileLayer | null>(null);
  const lastCoordsRef = useRef<[number, number] | null>(null);
  const watchIdRef = useRef<number | null>(null);

  const selectedTrail: JhbTrail =
    JHB_TRAILS.find((t) => t.id === selectedTrailId) ?? JHB_TRAILS[0];

  const tracking = Boolean(draft && draft.pausedAtMs === null);
  const elapsedSec = getTrailElapsedSeconds(draft, nowMs);
  const distanceKm = draft?.distanceKm ?? 0;

  const zone2 = calculateZone2Range(profile.profileKey === 'male' ? 32 : 30);
  const estWeightKg = profile.profileKey === 'male' ? 82 : 64;
  const liveCalories = calculateTrailCalories(activityType, distanceKm, estWeightKg);
  const livePace = formatPace(elapsedSec, distanceKm);

  // Persist active trail draft across reloads & backgrounding
  useEffect(() => {
    try {
      if (draft) {
        localStorage.setItem(storageKey, JSON.stringify(draft));
      } else {
        localStorage.removeItem(storageKey);
      }
    } catch {
      // Ignore storage quota errors
    }
  }, [draft]);

  // Wall-clock tick for live elapsed timer
  useEffect(() => {
    if (!tracking) return;
    const tick = () => setNowMs(Date.now());
    tick();
    const id = window.setInterval(tick, 1000);
    const onVisible = () => {
      if (document.visibilityState === 'visible') tick();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [tracking]);

  // Initialize Leaflet Map once
  useEffect(() => {
    if (!mapContainerRef.current || mapRef.current) return;

    const map = L.map(mapContainerRef.current, {
      center: JHB_TRAILS[0].coords,
      zoom: 12,
      scrollWheelZoom: false,
    });

    const initialLayer = L.tileLayer(
      'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',
      {
        attribution: '&copy; OpenStreetMap contributors',
        maxZoom: 18,
      },
    ).addTo(map);
    tileLayerRef.current = initialLayer;

    JHB_TRAILS.forEach((trail) => {
      L.polyline(trail.routePath, {
        color: '#2563EB',
        weight: 4,
        opacity: 0.85,
      }).addTo(map);

      const marker = L.circleMarker(trail.coords, {
        radius: 9,
        fillColor: '#6D28D9',
        color: '#FFFFFF',
        weight: 3,
        opacity: 1,
        fillOpacity: 1,
      }).addTo(map);

      marker.bindTooltip(`${trail.name} (${trail.distanceKm} km)`, {
        direction: 'top',
        offset: [0, -8],
      });

      marker.on('click', () => {
        setSelectedTrailId(trail.id);
      });
    });

    mapRef.current = map;

    return () => {
      map.remove();
      mapRef.current = null;
    };
  }, []);

  // Swap OSM Street / ArcGIS World Imagery layer
  useEffect(() => {
    if (!mapRef.current) return;
    if (tileLayerRef.current) {
      mapRef.current.removeLayer(tileLayerRef.current);
    }
    const url =
      mapStyle === 'satellite'
        ? 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'
        : 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png';
    const attribution =
      mapStyle === 'satellite'
        ? 'Tiles &copy; Esri ArcGIS World Imagery'
        : '&copy; OpenStreetMap contributors';

    tileLayerRef.current = L.tileLayer(url, { attribution, maxZoom: 18 }).addTo(mapRef.current);
  }, [mapStyle]);

  // Focus map when trail selection changes (respect prefers-reduced-motion)
  useEffect(() => {
    if (!mapRef.current) return;
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced) {
      mapRef.current.setView(selectedTrail.coords, 14, { animate: false });
    } else {
      mapRef.current.flyTo(selectedTrail.coords, 14, { duration: 0.7 });
    }
  }, [selectedTrail]);

  // Real GPS tracking ONLY — never fabricates or simulates stride distance
  useEffect(() => {
    if (!tracking) {
      if (watchIdRef.current !== null && navigator.geolocation) {
        navigator.geolocation.clearWatch(watchIdRef.current);
        watchIdRef.current = null;
      }
      return;
    }

    if (!('geolocation' in navigator) || !navigator.geolocation) {
      setGpsState('unavailable');
      return;
    }

    setGpsState('requesting');
    watchIdRef.current = navigator.geolocation.watchPosition(
      (pos) => {
        setGpsState('locked');
        setGpsAccuracyM(Math.round(pos.coords.accuracy));
        const nextCoords: [number, number] = [pos.coords.latitude, pos.coords.longitude];
        if (lastCoordsRef.current) {
          const delta = haversineDistanceKm(
            lastCoordsRef.current[0],
            lastCoordsRef.current[1],
            nextCoords[0],
            nextCoords[1],
          );
          // Filter GPS jitter (< 8m) and impossible jumps (> 500m per reading)
          if (delta >= 0.008 && delta < 0.5) {
            setDraft((prev) =>
              prev
                ? { ...prev, distanceKm: Number((prev.distanceKm + delta).toFixed(3)) }
                : prev,
            );
          }
        }
        lastCoordsRef.current = nextCoords;
      },
      (err) => {
        if (err.code === err.PERMISSION_DENIED) {
          setGpsState('denied');
        } else {
          setGpsState('error');
        }
      },
      { enableHighAccuracy: true, maximumAge: 3000, timeout: 15000 },
    );

    return () => {
      if (watchIdRef.current !== null && navigator.geolocation) {
        navigator.geolocation.clearWatch(watchIdRef.current);
        watchIdRef.current = null;
      }
    };
  }, [tracking]);

  const handleToggleTracking = () => {
    setSavedNotice(null);
    const now = Date.now();
    if (!draft) {
      lastCoordsRef.current = null;
      setDraft({
        trailId: selectedTrail.id,
        activityType,
        startedAtMs: now,
        pausedAtMs: null,
        accumulatedPausedMs: 0,
        distanceKm: 0,
      });
      setNowMs(now);
      return;
    }

    if (draft.pausedAtMs === null) {
      setDraft({ ...draft, pausedAtMs: now });
    } else {
      const pausedDelta = Math.max(0, now - draft.pausedAtMs);
      setDraft({
        ...draft,
        pausedAtMs: null,
        accumulatedPausedMs: draft.accumulatedPausedMs + pausedDelta,
      });
      setNowMs(now);
    }
  };

  const handleStopAndSave = () => {
    if (!canWriteProfile || !draft) return;
    const finalElapsedSec = getTrailElapsedSeconds(draft, Date.now());
    const savedKm = Number(draft.distanceKm.toFixed(2));
    const savedMin = Math.max(1, Math.round(finalElapsedSec / 60));

    if (savedKm <= 0) {
      setManualError(
        'No GPS distance was recorded yet. Enter your distance manually below to save an accurate session, or keep tracking outdoors with Location access enabled.',
      );
      setDraft({ ...draft, pausedAtMs: Date.now() });
      return;
    }

    const savedCals = calculateTrailCalories(draft.activityType, savedKm, estWeightKg);
    const trailMeta = JHB_TRAILS.find((t) => t.id === draft.trailId) ?? selectedTrail;

    onSaveTrailSession({
      profileKey: profile.profileKey,
      trailId: trailMeta.id,
      trailName: trailMeta.name,
      activityType: draft.activityType,
      distanceKm: savedKm,
      durationMin: savedMin,
      caloriesBurned: savedCals,
      avgPace: formatPace(Math.max(finalElapsedSec, 60), savedKm),
      loggedDate: getLocalIsoDate(),
      loggedAtIso: new Date().toISOString(),
      source: 'gps',
    });

    setSavedNotice(`Saved ${savedKm.toFixed(2)} km GPS ${draft.activityType} at ${trailMeta.name} (${savedCals} kcal).`);
    setManualError(null);
    setDraft(null);
    setGpsState('idle');
    setGpsAccuracyM(null);
    lastCoordsRef.current = null;
  };

  const handleDiscardDraft = () => {
    setDraft(null);
    setGpsState('idle');
    setGpsAccuracyM(null);
    setManualError(null);
    lastCoordsRef.current = null;
  };

  const handleManualSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canWriteProfile) return;
    const km = Number(manualKm);
    const mins = Number(manualMin);
    if (!Number.isFinite(km) || km <= 0 || km > 150) {
      setManualError('Enter a valid distance between 0.1 and 150 km.');
      return;
    }
    if (!Number.isFinite(mins) || mins < 1 || mins > 720) {
      setManualError('Enter a valid duration between 1 and 720 minutes.');
      return;
    }
    setManualError(null);
    const roundedKm = Number(km.toFixed(2));
    const roundedMin = Math.round(mins);
    const cals = calculateTrailCalories(activityType, roundedKm, estWeightKg);

    onSaveTrailSession({
      profileKey: profile.profileKey,
      trailId: selectedTrail.id,
      trailName: selectedTrail.name,
      activityType,
      distanceKm: roundedKm,
      durationMin: roundedMin,
      caloriesBurned: cals,
      avgPace: formatPace(roundedMin * 60, roundedKm),
      loggedDate: getLocalIsoDate(),
      loggedAtIso: new Date().toISOString(),
      source: 'manual',
    });

    setSavedNotice(`Logged ${roundedKm} km manual ${activityType} at ${selectedTrail.name} (${cals} kcal).`);
    setManualKm('');
    setManualMin('');
    if (draft) {
      setDraft(null);
      setGpsState('idle');
    }
  };

  const recentProfileSessions = trailSessions.filter((s) => s.profileKey === profile.profileKey);

  const gpsStatusCopy = (() => {
    if (gpsState === 'locked') {
      return `Live GPS locked (±${gpsAccuracyM ?? 0} m accuracy). Distance updates only from verified GPS coordinates.`;
    }
    if (gpsState === 'requesting') {
      return 'Waiting for GPS satellite fix… Stay outdoors or use Manual Distance Entry below.';
    }
    if (gpsState === 'denied') {
      return 'Location permission denied. Enable Location for Safari/Gymie in iOS Settings, or log your real distance manually below.';
    }
    if (gpsState === 'unavailable') {
      return 'GPS is not available on this device/browser. Use Manual Distance Entry below to log your session.';
    }
    if (gpsState === 'error') {
      return 'Weak or unavailable GPS signal right now. Timer keeps running — you can log distance manually when finished.';
    }
    return 'Ready for outdoor Johannesburg tracking. Distance is recorded only from real GPS or manual entry.';
  })();

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <section className="relative overflow-hidden rounded-3xl border border-slate-200 dark:border-slate-800">
        <img
          src={BRAND_ASSETS.jhbTrails}
          alt="Klipriviersberg Nature Reserve ridge trail overlooking Johannesburg"
          referrerPolicy="no-referrer"
          className="h-44 w-full object-cover sm:h-52"
        />
        <div className="absolute inset-0 bg-gradient-to-r from-slate-950/90 via-slate-950/65 to-transparent" />
        <div className="absolute inset-0 flex flex-col justify-end p-5 text-white sm:p-8">
          <p className="text-xs font-medium text-blue-300">
            Johannesburg Outdoor Suite · Zone 2 Target {zone2.minBpm}–{zone2.maxBpm} bpm
          </p>
          <h1 className="mt-1 font-display text-2xl font-bold sm:text-3xl">
            Johannesburg Trails & GPS Tracker
          </h1>
          <p className="mt-1 max-w-xl text-xs text-slate-200 sm:text-sm">
            Tap any Highveld trail below to inspect routes and log outdoor walks, runs, or hikes with real GPS or manual distance.
          </p>
        </div>
      </section>

      {!canWriteProfile && (
        <div
          role="status"
          className="rounded-2xl border border-amber-300/60 bg-amber-50 px-4 py-3 text-xs text-amber-900 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-200"
        >
          Viewing <strong>{profile.name}</strong>’s Trails log in read-only mode. Switch to your own profile in Progress to save new sessions.
        </div>
      )}

      {/* Trail Selector Cards */}
      <section className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {JHB_TRAILS.map((trail) => {
          const active = trail.id === selectedTrail.id;
          return (
            <button
              key={trail.id}
              type="button"
              onClick={() => setSelectedTrailId(trail.id)}
              className={`flex min-h-[44px] flex-col justify-between rounded-2xl border p-4 text-left transition-all ${
                active
                  ? 'border-blue-600 bg-blue-600 text-white shadow-sm'
                  : 'border-slate-200 bg-white text-slate-900 hover:border-blue-400 dark:border-slate-800 dark:bg-[#111827] dark:text-white'
              }`}
            >
              <div>
                <p className={`text-[11px] ${active ? 'text-blue-100' : 'text-slate-500 dark:text-slate-400'}`}>
                  {trail.area}
                </p>
                <p className="mt-1 text-sm font-bold leading-snug">{trail.name}</p>
              </div>
              <p className={`mt-3 font-mono-num text-xs ${active ? 'text-blue-100' : 'text-slate-600 dark:text-slate-300'}`}>
                {trail.distanceKm} km · +{trail.elevationM} m · {trail.difficulty}
              </p>
            </button>
          );
        })}
      </section>

      {/* Map + Live GPS Panel (Two-column on iPad md+ and Desktop) */}
      <div className="grid grid-cols-1 gap-6 md:grid-cols-12">
        <div className="space-y-3 md:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
              <MapPin className="h-4 w-4 text-blue-600 dark:text-blue-400" />
              <span>{selectedTrail.name}</span>
            </div>
            <div className="flex gap-1 rounded-xl bg-slate-200/70 p-1 dark:bg-slate-900">
              <button
                type="button"
                onClick={() => setMapStyle('topo')}
                className={`inline-flex min-h-[44px] items-center gap-1.5 rounded-lg px-3 text-xs font-semibold ${
                  mapStyle === 'topo'
                    ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-800 dark:text-white'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                <Compass className="h-3.5 w-3.5" />
                <span>Street / Trail</span>
              </button>
              <button
                type="button"
                onClick={() => setMapStyle('satellite')}
                className={`inline-flex min-h-[44px] items-center gap-1.5 rounded-lg px-3 text-xs font-semibold ${
                  mapStyle === 'satellite'
                    ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-800 dark:text-white'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                <Layers className="h-3.5 w-3.5" />
                <span>Satellite</span>
              </button>
            </div>
          </div>

          {!isOnline && (
            <div className="flex items-center gap-2 rounded-2xl border border-amber-300/60 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-200">
              <WifiOff className="h-4 w-4 shrink-0" />
              <span>Offline — map tiles require connectivity, but trail notes, GPS tracking, and manual logging still work.</span>
            </div>
          )}

          <div
            ref={mapContainerRef}
            data-testid="jhb-leaflet-map"
            className="h-[300px] w-full overflow-hidden rounded-3xl border border-slate-200 dark:border-slate-800 sm:h-[400px]"
          />

          <div className="rounded-2xl border border-slate-200 bg-white p-4 text-xs leading-relaxed text-slate-600 dark:border-slate-800 dark:bg-[#111827] dark:text-slate-300">
            <p className="font-semibold text-slate-900 dark:text-white">Trail Notes & Access</p>
            <p className="mt-1">{selectedTrail.highlights}</p>
            <p className="mt-1 text-slate-500 dark:text-slate-400">
              Parking: {selectedTrail.parkingNote} · Suggested Zone 2 duration:{' '}
              <span className="font-mono-num">{selectedTrail.zone2Minutes} min</span>
            </p>
          </div>
        </div>

        {/* Live GPS Telemetry Cockpit (Tenax Screen 7) + Honest Manual Fallback */}
        <aside className="flex flex-col justify-between space-y-5 rounded-3xl border border-slate-200 bg-white p-4 sm:p-5 dark:border-slate-800 dark:bg-[#111827] md:col-span-5">
          <div>
            {/* High-Contrast Obsidian Live Telemetry Card */}
            <div className="rounded-2xl border border-slate-800 bg-gradient-to-b from-[#0E162B] via-[#0B1222] to-[#090D16] p-4 sm:p-5 text-white">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Navigation className="h-4 w-4 text-blue-400" />
                  <h2 className="font-display text-base font-bold text-white">
                    Live Trail Cockpit
                  </h2>
                </div>
                <span className="text-[11px] font-medium text-slate-300">
                  {profile.name} · {selectedTrail.area.split('·')[0].trim()}
                </span>
              </div>

              <div className="mt-3.5 flex gap-1 rounded-xl bg-white/8 p-1">
                {(['Walk', 'Run', 'Hike'] as const).map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => {
                      setActivityType(mode);
                      if (draft) setDraft({ ...draft, activityType: mode });
                    }}
                    className={`flex-1 min-h-[42px] rounded-lg text-xs font-semibold transition-colors ${
                      activityType === mode
                        ? 'bg-white text-slate-950 shadow-sm'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    {mode}
                  </button>
                ))}
              </div>

              {/* Centered Moving Time Hero */}
              <div className="my-5 text-center">
                <p className="text-[11px] font-bold tracking-widest uppercase text-blue-300">
                  Moving Time
                </p>
                <p className="mt-1 font-mono-num text-4xl font-bold tracking-tight text-white sm:text-5xl">
                  {formatTimer(elapsedSec)}
                </p>
              </div>

              {/* 3 Crisp Metric Tiles: KM · PACE /KM · KCAL */}
              <div className="grid grid-cols-3 gap-2">
                <div className="rounded-xl border border-white/10 bg-white/5 px-2.5 py-3 text-center">
                  <p className="text-[10px] font-bold tracking-wider uppercase text-slate-400">KM</p>
                  <p className="mt-1 font-mono-num text-lg font-bold text-blue-400">
                    {distanceKm.toFixed(2)}
                  </p>
                </div>
                <div className="rounded-xl border border-white/10 bg-white/5 px-2.5 py-3 text-center">
                  <p className="text-[10px] font-bold tracking-wider uppercase text-slate-400">
                    Pace /km
                  </p>
                  <p className="mt-1 font-mono-num text-base font-bold text-white">
                    {livePace.replace(' /km', '')}
                  </p>
                </div>
                <div className="rounded-xl border border-white/10 bg-white/5 px-2.5 py-3 text-center">
                  <p className="text-[10px] font-bold tracking-wider uppercase text-slate-400">
                    Kcal
                  </p>
                  <p className="mt-1 font-mono-num text-lg font-bold text-violet-300">
                    {liveCalories}
                  </p>
                </div>
              </div>

              <div
                role="status"
                className={`mt-3.5 flex items-start gap-2 rounded-xl px-3 py-2 text-[11px] leading-relaxed ${
                  gpsState === 'denied' || gpsState === 'unavailable' || gpsState === 'error'
                    ? 'bg-amber-500/15 text-amber-200'
                    : 'bg-white/6 text-slate-300'
                }`}
              >
                {(gpsState === 'denied' || gpsState === 'unavailable' || gpsState === 'error') && (
                  <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-300" />
                )}
                <span>{gpsStatusCopy}</span>
              </div>

              {/* Bold Pill Controls */}
              <div className="mt-4 flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={!canWriteProfile}
                  onClick={handleToggleTracking}
                  className={`flex flex-1 min-h-[48px] items-center justify-center gap-2 rounded-full px-4 text-sm font-bold transition-colors disabled:opacity-50 ${
                    tracking
                      ? 'bg-white text-slate-950 hover:bg-slate-100'
                      : 'bg-blue-600 text-white hover:bg-blue-500'
                  }`}
                >
                  {tracking ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
                  <span>
                    {tracking ? 'Pause' : draft ? 'Resume' : `Start ${activityType}`}
                  </span>
                </button>
                {draft && (
                  <>
                    <button
                      type="button"
                      disabled={!canWriteProfile}
                      onClick={handleStopAndSave}
                      className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-full bg-violet-600 px-5 text-sm font-bold text-white hover:bg-violet-500 disabled:opacity-50 whitespace-nowrap shrink-0"
                    >
                      <Square className="h-3.5 w-3.5" />
                      <span>Finish</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleDiscardDraft}
                      className="min-h-[44px] rounded-full border border-white/15 px-3.5 text-xs font-semibold text-slate-300 hover:bg-white/10"
                    >
                      Discard
                    </button>
                  </>
                )}
              </div>
            </div>

            {/* Honest Manual Distance Log (Watch / Indoor / No-GPS Fallback) */}
            <form
              onSubmit={handleManualSave}
              className="mt-5 space-y-2.5 rounded-2xl border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-900/50"
            >
              <p className="text-xs font-semibold text-slate-900 dark:text-white">
                Log Manual {activityType} (Watch / Indoor / No GPS)
              </p>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label htmlFor="manual-trail-km" className="block text-[11px] text-slate-500 dark:text-slate-400">
                    Distance (km)
                  </label>
                  <input
                    id="manual-trail-km"
                    type="number"
                    step="0.1"
                    min="0.1"
                    max="150"
                    inputMode="decimal"
                    value={manualKm}
                    onChange={(e) => setManualKm(e.target.value)}
                    placeholder={String(selectedTrail.distanceKm)}
                    className="mt-1 w-full min-h-[44px] rounded-xl border border-slate-200 bg-white px-3 font-mono-num text-base sm:text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                  />
                </div>
                <div>
                  <label htmlFor="manual-trail-min" className="block text-[11px] text-slate-500 dark:text-slate-400">
                    Duration (min)
                  </label>
                  <input
                    id="manual-trail-min"
                    type="number"
                    min="1"
                    max="720"
                    inputMode="numeric"
                    value={manualMin}
                    onChange={(e) => setManualMin(e.target.value)}
                    placeholder={String(selectedTrail.zone2Minutes)}
                    className="mt-1 w-full min-h-[44px] rounded-xl border border-slate-200 bg-white px-3 font-mono-num text-base sm:text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                  />
                </div>
              </div>
              <button
                type="submit"
                disabled={!canWriteProfile}
                className="inline-flex w-full min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 text-xs font-semibold text-slate-900 hover:border-blue-500 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
              >
                <Plus className="h-4 w-4 text-blue-600 dark:text-blue-400" />
                <span>Log Manual Distance at {selectedTrail.name}</span>
              </button>
            </form>

            {manualError && (
              <p role="alert" className="mt-3 text-xs font-medium text-rose-600 dark:text-rose-400">
                {manualError}
              </p>
            )}

            {savedNotice && (
              <p role="status" className="mt-3 text-xs font-medium text-emerald-700 dark:text-emerald-400">
                {savedNotice}
              </p>
            )}
          </div>

          <div className="border-t border-slate-200 pt-4 dark:border-slate-800">
            <h3 className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              Recent Trail Sessions ({recentProfileSessions.length})
            </h3>
            {recentProfileSessions.length === 0 ? (
              <p className="mt-2.5 text-xs text-slate-500 dark:text-slate-400">
                No outdoor sessions logged yet for {profile.name}. Start GPS tracking outdoors or log a completed route manually above.
              </p>
            ) : (
              <ul className="mt-2.5 space-y-2.5">
                {recentProfileSessions.slice(0, 4).map((s) => (
                  <li
                    key={s.id}
                    className="flex items-center justify-between gap-2 text-xs text-slate-700 dark:text-slate-300"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-medium">
                        {s.trailName} · {s.activityType}
                      </p>
                      <p className="text-[11px] text-slate-400 dark:text-slate-500">
                        {s.loggedAtIso ? formatShortTimestamp(s.loggedAtIso) : s.loggedDate}
                        {s.source ? ` · ${s.source === 'gps' ? 'GPS' : 'Manual'}` : ''}
                      </p>
                    </div>
                    <span className="font-mono-num shrink-0 text-slate-500 dark:text-slate-400">
                      {s.distanceKm} km · {s.caloriesBurned} kcal
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </aside>
      </div>
    </div>
  );
};
