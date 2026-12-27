import {accountStorage as localStorage} from '../utils/accountStorage';
import {RecordedMap} from './RecordedMap';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { APIProvider } from '@vis.gl/react-google-maps';
import { motion, useReducedMotion } from 'motion/react';
import {
  AlertTriangle,
  Bike,
  ChevronDown,
  Compass,
  Crosshair,
  Footprints,
  Info,
  Layers,
  Mountain,
  Pause,
  Play,
  Plus,
  Route,
  Share2,
  Sparkles,
  Square,
  Trash2,
  WifiOff,
} from 'lucide-react';
import { JHB_TRAILS } from '../data/gymieData';
import type {
  HouseholdProfile,
  JhbTrail,
  ThemeMode,
  TrailActivityType,
  TrailSession,
} from '../types/gymie';
import { calculateTrailCalories, calculateZone2Range } from '../utils/fitnessMath';
import {
  ACTIVITY_OPTIONS,
  appendGpsPointToDraft,
  buildActivityMetricCards,
  buildDefaultActivityTitle,
  calculateAveragePaceOrSpeed,
  calculateElevationGainM,
  formatMovingClock,
  formatUkCardDate,
  getElapsedMovingSeconds,
  type GpsTrackPoint,
  type PersistedTrailDraft,
  type ShareCardVariantId,
} from '../utils/trailsTracking';
import {
  CARD_BOUNDS_SPRING,
  TACTILE_SPRING,
} from '../utils/screenTransitions';
import { triggerGymHaptic, useScreenWakeLock } from '../utils/mobileFloorControls';
import { getLocalIsoDate } from '../utils/workoutSession';
import { useOnlineStatus } from '../hooks/usePWAInstall';
import { CollapsibleSection } from './MotionPrimitives';
import {
  FloatingMapRouteCard,
  TrailShareCardModal,
  type TrailCardData,
} from './TrailRouteCards';
import {
  GoogleRoutesMap,
  type GoogleMapLayerMode,
  type LatLngPoint,
} from './GoogleRoutesMap';

export interface TrailsViewProps {
  recordId?:string;
  onOpenCoach?:()=>void;
  onOpenReports?:()=>void;
  profile: HouseholdProfile;
  trailSessions: TrailSession[];
  onSaveTrailSession: (session: Omit<TrailSession, 'id'>) => void;
  canWriteProfile: boolean;
  regionHint?: string;
  theme?: ThemeMode;
}

type GpsState = 'idle' | 'requesting' | 'locked' | 'denied' | 'unavailable' | 'error';

const GOOGLE_MAPS_LIBRARIES = ['marker'];

function loadRouteDraft(key:string): PersistedTrailDraft | null {
  try {
    const raw = localStorage.getItem('gymie_active_route_draft_v2_'+key) || localStorage.getItem('gymie_active_trail_v1_'+key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PersistedTrailDraft>;
    if (typeof parsed.startedAtMs !== 'number') return null;
    const activityType: TrailActivityType =
      parsed.activityType === 'Run' ||
      parsed.activityType === 'Walk' ||
      parsed.activityType === 'Cycle' ||
      parsed.activityType === 'Hike'
        ? parsed.activityType
        : 'Hike';
    return {
      trailId: typeof parsed.trailId === 'string' ? parsed.trailId : null,
      trailName: typeof parsed.trailName === 'string' ? parsed.trailName : null,
      activityType,
      startedAtMs: parsed.startedAtMs,
      saveTrace: parsed.saveTrace!==false,
      newSegment: parsed.newSegment===true,
      repeatId: typeof parsed.repeatId==='string' ? parsed.repeatId : undefined,
      pausedAtMs: typeof parsed.pausedAtMs === 'number' ? parsed.pausedAtMs : null,
      accumulatedPausedMs:
        typeof parsed.accumulatedPausedMs === 'number' ? parsed.accumulatedPausedMs : 0,
      distanceKm: typeof parsed.distanceKm === 'number' ? parsed.distanceKm : 0,
      points: Array.isArray(parsed.points) ? parsed.points : [],
      stepsCount: typeof parsed.stepsCount === 'number' ? parsed.stepsCount : null,
    };
  } catch {
    return null;
  }
}

function getActivityIcon(id: TrailActivityType) {
  switch (id) {
    case 'Hike':
      return Mountain;
    case 'Run':
      return Footprints;
    case 'Walk':
      return Compass;
    case 'Cycle':
      return Bike;
  }
}

function getActivityLabel(id: TrailActivityType): string {
  return ACTIVITY_OPTIONS.find((a) => a.id === id)?.label ?? 'Hiking';
}

export const TrailsView: React.FC<TrailsViewProps> = ({
  profile,
  trailSessions,
  onSaveTrailSession,
  canWriteProfile,
  regionHint,
  theme = 'light',recordId,onOpenCoach,onOpenReports,
}) => {
  const prefersReduced = useReducedMotion();
  const isOnline = useOnlineStatus();
  const googleMapsApiKey = import.meta.env.VITE_GOOGLE_MAPS_API_KEY ?? '';

  const TRAIL_DRAFT_KEY='gymie_active_route_draft_v2_'+profile.profileKey;
  const [draft, setDraft] = useState<PersistedTrailDraft | null>(() => loadRouteDraft(profile.profileKey));
  const [repeat,setRepeat]=useState<TrailSession|null>(()=>
    draft?.repeatId ? trailSessions.find(s=>s.profileKey===profile.profileKey&&s.id===draft.repeatId)??null : null);
  const [activityType, setActivityType] = useState<TrailActivityType>(
    () => draft?.activityType ?? 'Hike',
  );
  // null = Free GPS activity; string = selected saved hiking route ID
  const [selectedTrailId, setSelectedTrailId] = useState<string | null>(
    () => draft ? draft.trailId : JHB_TRAILS[0].id,
  );
  const [difficultyFilter, setDifficultyFilter] = useState<'All' | JhbTrail['difficulty']>('All');
  const [mapLayer, setMapLayer] = useState<GoogleMapLayerMode>('clean');
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [gpsState, setGpsState] = useState<GpsState>('idle');
  const [gpsAccuracyM, setGpsAccuracyM] = useState<number | null>(null);
  const [userLocation, setUserLocation] = useState<LatLngPoint | null>(null);
  const [focusNonce, setFocusNonce] = useState(0);
  const [statusNote, setStatusNote] = useState<string | null>(null);

  // Floating map route card & share/shuffle modal state (visible by default per Visual Reference 01)
  const [showFloatingCard, setShowFloatingCard] = useState(true);
  const [finishedCardData, setFinishedCardData] = useState<TrailCardData | null>(null);
  const [modalCardData, setModalCardData] = useState<TrailCardData | null>(null);
  const [cardVariant, setCardVariant] = useState<ShareCardVariantId>('royal');
  const [saveTrace, setSaveTrace] = useState(draft?.saveTrace!==false);
  const [privacyTrim, setPrivacyTrim] = useState(true); // ON by default per brief

  // Collapsible drawers
  const [hikeDetailOpen, setHikeDetailOpen] = useState(false);
  const [manualLogOpen, setManualLogOpen] = useState(false);
  const [gpsNoteOpen, setGpsNoteOpen] = useState(false);

  // Manual fallback inputs
  const [manualKm, setManualKm] = useState('');
  const [manualMin, setManualMin] = useState('');
  const [manualElev, setManualElev] = useState('');
  const [manualError, setManualError] = useState<string | null>(null);

  // Sensor & section refs
  const watchIdRef = useRef<number | null>(null);
  const savedRoutesSectionRef = useRef<HTMLElement | null>(null);
  const lastStepPeakMsRef = useRef<number>(0);

  const selectedTrail: JhbTrail | null = useMemo(
    () => (selectedTrailId ? JHB_TRAILS.find((t) => t.id === selectedTrailId) ?? null : null),
    [selectedTrailId],
  );

  const activeSession = Boolean(draft);
  const tracking = Boolean(canWriteProfile && draft && draft.pausedAtMs === null);
  const isPaused = Boolean(draft && draft.pausedAtMs !== null);

  // Keep screen awake during active outdoor tracking when supported
  const { isLocked: wakeLockActive } = useScreenWakeLock(tracking);

  // Persist active draft locally so reloads / brief network drops never lose tracking state
  useEffect(() => {
    try {
      if(!canWriteProfile)return;
      if (draft) {
        localStorage.setItem(TRAIL_DRAFT_KEY, JSON.stringify({...draft,saveTrace}));
      } else {
        localStorage.removeItem(TRAIL_DRAFT_KEY);
        localStorage.removeItem('gymie_active_trail_v1_'+profile.profileKey);
      }
    } catch {
      setStatusNote('Storage full. Stay on this screen and back up your data.');
    }
  }, [draft, saveTrace]);

  // 1-second moving clock tick while actively tracking
  useEffect(() => {
    if (!tracking) return;
    setNowMs(Date.now());
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [tracking]);

  // Real GPS watchPosition while actively tracking (stops cleanly when paused or finished)
  useEffect(() => {
    if (!tracking) {
      if (watchIdRef.current !== null && typeof navigator !== 'undefined' && navigator.geolocation) {
        navigator.geolocation.clearWatch(watchIdRef.current);
        watchIdRef.current = null;
      }
      return;
    }

    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setGpsState('unavailable');
      return;
    }

    setGpsState('requesting');
    watchIdRef.current = navigator.geolocation.watchPosition(
      (pos) => {
        const { latitude, longitude, accuracy, altitude, speed } = pos.coords;
        setGpsState('locked');
        setGpsAccuracyM(Number.isFinite(accuracy) ? Math.round(accuracy) : null);
        setUserLocation({ lat: latitude, lng: longitude });

        const fix: GpsTrackPoint = {
          lat: latitude,
          lng: longitude,
          timestampMs: pos.timestamp || Date.now(),
          altitudeM: typeof altitude === 'number' && Number.isFinite(altitude) ? altitude : null,
          accuracyM: typeof accuracy === 'number' && Number.isFinite(accuracy) ? accuracy : null,
          speedMps: typeof speed === 'number' && Number.isFinite(speed) ? speed : null,
        };

        setDraft((prev) => (prev ? appendGpsPointToDraft(prev, fix) : prev));
      },
      (err) => {
        if (err.code === err.PERMISSION_DENIED) {
          setGpsState('denied');
        } else if (err.code === err.POSITION_UNAVAILABLE) {
          setGpsState('unavailable');
        } else {
          setGpsState('error');
        }
      },
      { enableHighAccuracy: true, maximumAge: 2500, timeout: 12000 },
    );

    return () => {
      if (watchIdRef.current !== null && navigator.geolocation) {
        navigator.geolocation.clearWatch(watchIdRef.current);
        watchIdRef.current = null;
      }
    };
  }, [tracking]);

  // Real accelerometer step detector ONLY for Hiking / Running / Walking when browser provides DeviceMotionEvent
  useEffect(() => {
    if (!tracking || activityType === 'Cycle') return;
    if (typeof window === 'undefined' || !('DeviceMotionEvent' in window)) return;

    const handleMotion = (ev: DeviceMotionEvent) => {
      const acc = ev.accelerationIncludingGravity;
      if (!acc || (acc.x === null && acc.y === null && acc.z === null)) return;
      const mag = Math.sqrt((acc.x ?? 0) ** 2 + (acc.y ?? 0) ** 2 + (acc.z ?? 0) ** 2);
      const now = Date.now();
      if (mag > 12.1 && now - lastStepPeakMsRef.current >= 330) {
        lastStepPeakMsRef.current = now;
        setDraft((prev) => {
          if (!prev || prev.pausedAtMs !== null) return prev;
          return {
            ...prev,
            stepsCount: (prev.stepsCount ?? 0) + 1,
          };
        });
      }
    };

    window.addEventListener('devicemotion', handleMotion);
    return () => window.removeEventListener('devicemotion', handleMotion);
  }, [tracking, activityType]);

  // Derived metrics using pure functions
  const elapsedSec = getElapsedMovingSeconds(draft, nowMs);
  const distanceKm = draft?.distanceKm ?? 0;
  const estWeightKg = profile.bodyWeightKg ?? 0;

  const activeMetricLayout = useMemo(
    () =>
      buildActivityMetricCards({
        activityType,
        distanceKm,
        movingSeconds: elapsedSec,
        points: draft?.points ?? [],
        nowMs,
        bodyWeightKg: estWeightKg,
        stepsCount: draft?.stepsCount ?? null,
      }),
    [activityType, distanceKm, elapsedSec, draft?.points, draft?.stepsCount, nowMs, estWeightKg],
  );

  const liveElevationGainM = useMemo(
    () => calculateElevationGainM(draft?.points ?? []),
    [draft?.points],
  );

  const liveAvgMetric = useMemo(
    () => calculateAveragePaceOrSpeed(elapsedSec, distanceKm, activityType),
    [elapsedSec, distanceKm, activityType],
  );

  // Map center (uses real GPS when locked, else selected trailhead)
  const mapCenter: LatLngPoint = useMemo(() => {
    if (userLocation) return userLocation;
    if (selectedTrail) return { lat: selectedTrail.coords[0], lng: selectedTrail.coords[1] };
    return { lat: JHB_TRAILS[0].coords[0], lng: JHB_TRAILS[0].coords[1] };
  }, [userLocation, selectedTrail]);

  const liveTracePath: [number, number][] = useMemo(() => {
    if (draft && draft.points.length > 0) {
      return draft.points.map((p) => [p.lat, p.lng]);
    }
    return finishedCardData?.points ?? [];
  }, [draft, finishedCardData]);

  const guidePath: [number, number][] = useMemo(() => {
    if (repeat?.recordedPoints?.length) return repeat.recordedPoints;
    return selectedTrail ? selectedTrail.routePath : [];
  }, [selectedTrail, repeat]);

  // Build live route card data whenever an active session is running/paused
  const liveCardData: TrailCardData | null = useMemo(() => {
    if (!draft) return null;
    return {
      title: buildDefaultActivityTitle(draft.activityType, draft.startedAtMs, draft.trailName),
      dateLabel: formatUkCardDate(draft.startedAtMs),
      activityType: draft.activityType,
      distanceKm: draft.distanceKm,
      movingSeconds: elapsedSec,
      avgPaceOrSpeed: liveAvgMetric,
      elevationGainM: liveElevationGainM,
      points: draft.points.map((p) => [p.lat, p.lng]),
      isLivePreview: true,
      isFinished: false,
      athleteName: profile.name,
    };
  }, [draft, elapsedSec, liveAvgMetric, liveElevationGainM, profile.name]);

  // Build honest preview card from loaded saved hiking trail
  const selectedTrailCardData: TrailCardData | null = useMemo(() => {
    if (!selectedTrail) return null;
    const estSec = Math.max(60, selectedTrail.zone2Minutes * 60);
    return {
      title: selectedTrail.name,
      dateLabel: formatUkCardDate(nowMs),
      activityType,
      distanceKm: selectedTrail.distanceKm,
      movingSeconds: estSec,
      avgPaceOrSpeed: calculateAveragePaceOrSpeed(
        estSec,
        selectedTrail.distanceKm,
        activityType,
      ),
      elevationGainM: selectedTrail.elevationM,
      points: selectedTrail.routePath,
      isPlannedPreview: true,
      isFinished: false,
      athleteName: profile.name,
    };
  }, [selectedTrail, activityType, nowMs, profile.name]);

  const profileSessions = useMemo(
    () => trailSessions.filter((s) => s.profileKey === profile.profileKey),
    [trailSessions, profile.profileKey],
  );

  // Most recent saved session with recorded points as an honest fallback card when in Free GPS idle
  const latestSavedCardData: TrailCardData | null = useMemo(() => {
    const recent = repeat ?? profileSessions[0];
    if (!recent) return null;
    const sec = recent.movingSeconds ?? Math.max(60, recent.durationMin * 60);
    const parsedDate = Date.parse(`${recent.loggedDate}T09:00:00`);
    const dateLabel = Number.isFinite(parsedDate)
      ? formatUkCardDate(parsedDate)
      : recent.loggedDate.toUpperCase();
    return {
      title: recent.trailName,
      dateLabel,
      activityType: recent.activityType,
      distanceKm: recent.distanceKm,
      movingSeconds: sec,
      avgPaceOrSpeed: calculateAveragePaceOrSpeed(sec, recent.distanceKm, recent.activityType),
      elevationGainM: typeof recent.elevationGainM === 'number' ? recent.elevationGainM : null,
      points: Array.isArray(recent.recordedPoints) ? recent.recordedPoints : [],
      isLivePreview: false,
      isFinished: true,
      athleteName: profile.name,
    };
  }, [profileSessions, profile.name, repeat]);

  // Card layered over the right half of the map (Visual Reference 01):
  // Live session -> Completed session -> Loaded saved trail -> Most recent saved session
  const activeFloatingCardData =
    liveCardData ?? finishedCardData ?? (repeat ? latestSavedCardData : selectedTrailCardData ?? latestSavedCardData);

  const zone2 = profile.ageYears ? calculateZone2Range(profile.ageYears) : null;

  // Request iOS motion permission if needed on user start gesture (non-blocking)
  const requestMotionPermissionIfSupported = () => {
    try {
      const dm = DeviceMotionEvent as unknown as {
        requestPermission?: () => Promise<'granted' | 'denied'>;
      };
      if (typeof dm?.requestPermission === 'function') {
        void dm.requestPermission().catch(() => {});
      }
    } catch {
      // Non-iOS browsers do not require requestPermission
    }
  };

  const handleStartActivity = () => {
    if(draft)return;
    if (!canWriteProfile) {
      setStatusNote('Sign in or select an editable member profile to record activities.');
      return;
    }
    triggerGymHaptic('set_complete');
    if (activityType !== 'Cycle') {
      requestMotionPermissionIfSupported();
    }
    const now = Date.now();
    const activeRouteName = repeat?.trailName ?? selectedTrail?.name ?? null;
    setFinishedCardData(null);
    setStatusNote(null);
    setDraft({
      trailId: repeat?.trailId ?? selectedTrail?.id ?? null,
      repeatId: repeat?.id,
      trailName: activeRouteName,
      activityType,
      startedAtMs: now,
      pausedAtMs: null,
      accumulatedPausedMs: 0,
      distanceKm: 0,
      points: [],
      stepsCount: null,
    });
    setNowMs(now);
  };

  const handleTogglePauseResume = () => {
    if (!draft) return;
    triggerGymHaptic('tap');
    const now = Date.now();
    if (draft.pausedAtMs === null) {
      setDraft({ ...draft, pausedAtMs: now });
    } else {
      const pausedDelta = Math.max(0, now - draft.pausedAtMs);
      setDraft({
        ...draft,
        pausedAtMs: null,
        newSegment: true,
        accumulatedPausedMs: draft.accumulatedPausedMs + pausedDelta,
      });
      setNowMs(now);
    }
  };

  const handleDiscardSession = () => {
    if(!canWriteProfile||!confirm('Discard this recording? Your saved activities will stay unchanged.'))return;
    triggerGymHaptic('tap');
    setDraft(null);
    setGpsState('idle');
    setGpsAccuracyM(null);
    setSaveTrace(true);
    setStatusNote('Session discarded.');
    window.setTimeout(() => setStatusNote(null), 2600);
  };

  const handleFinishSession = () => {
    if (!draft) return;
    if (!canWriteProfile) {
      setStatusNote('Read-only profile: switch to your editable member profile to save.');
      return;
    }

    const now = Date.now();
    const finalSec = getElapsedMovingSeconds(draft, now);
    if(finalSec < 1 || draft.distanceKm <= 0){setStatusNote('No distance recorded. Resume GPS or enter a measured distance manually before discarding the draft.');return}
    const finalMin = Math.max(1, Math.round(finalSec / 60));
    const finalDist = Number(draft.distanceKm.toFixed(2));
    const finalElev = calculateElevationGainM(draft.points);
    const finalAvg = calculateAveragePaceOrSpeed(finalSec, finalDist, draft.activityType);
    const title = buildDefaultActivityTitle(draft.activityType, draft.startedAtMs, draft.trailName);
    const finalCalories =
      estWeightKg>0 && finalDist >= 0.02
        ? calculateTrailCalories(draft.activityType, finalDist, estWeightKg)
        : 0;
    const rawPts: [number, number][] = draft.points.map((p) => [p.lat, p.lng]);

    const avgUnit = draft.activityType === 'Cycle' ? 'km/h' : '/km';
    const avgPaceLabel = finalAvg ? `${finalAvg} ${avgUnit}` : '-';

    onSaveTrailSession({
      profileKey: profile.profileKey,
      trailId: draft.trailId ?? `free-${draft.activityType.toLowerCase()}`,
      trailName: title,
      activityType: draft.activityType,
      distanceKm: finalDist,
      durationMin: finalMin,
      movingSeconds: finalSec,
      caloriesBurned: finalCalories,
      avgPace: avgPaceLabel,
      elevationGainM: finalElev,
      steps: draft.activityType === 'Cycle' ? null : draft.stepsCount,
      recordedPoints: saveTrace && rawPts.length >= 2 ? rawPts : undefined,
      loggedDate: getLocalIsoDate(new Date(draft.startedAtMs)),
      loggedAtIso: new Date(now).toISOString(),
      source: 'gps',
    });

    setSaveTrace(true);
    const completedCard: TrailCardData = {
      title,
      dateLabel: formatUkCardDate(draft.startedAtMs),
      activityType: draft.activityType,
      distanceKm: finalDist,
      movingSeconds: finalSec,
      avgPaceOrSpeed: finalAvg,
      elevationGainM: finalElev,
      points: rawPts,
      isLivePreview: false,
      isFinished: true,
      athleteName: profile.name,
    };

    triggerGymHaptic('finish');
    setDraft(null);
    setGpsState('idle');
    setFinishedCardData(completedCard);
    setShowFloatingCard(true);
    setStatusNote(`Saved ${title} to ${profile.name}’s history.`);
    window.setTimeout(() => setStatusNote(null), 4000);
  };

  const handleLocateMe = () => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setGpsState('unavailable');
      setStatusNote('Location services are unavailable on this browser.');
      return;
    }
    triggerGymHaptic('tap');
    setGpsState('requesting');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setGpsState('locked');
        setGpsAccuracyM(Math.round(pos.coords.accuracy));
        setUserLocation({ lat: pos.coords.latitude, lng: pos.coords.longitude });
        setFocusNonce((n) => n + 1);
        setStatusNote(null);
      },
      (err) => {
        setGpsState(err.code === err.PERMISSION_DENIED ? 'denied' : 'error');
        setStatusNote(
          err.code === err.PERMISSION_DENIED
            ? 'Location permission was declined. Enable it in browser settings or use Manual Log below.'
            : 'Unable to lock GPS position right now. Try moving outdoors.',
        );
      },
      { enableHighAccuracy: true, timeout: 10000 },
    );
  };

  const handleCycleMapLayer = () => {
    triggerGymHaptic('tap');
    setMapLayer((prev) =>
      prev === 'clean' && googleMapsApiKey && isOnline ? 'terrain' : prev === 'satellite' ? 'clean' : 'satellite',
    );
  };

  const handleManualSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canWriteProfile) {
      setManualError('Switch to an editable member profile to log activities.');
      return;
    }
    const km = Number(manualKm);
    const min = Number(manualMin);
    const elevVal = manualElev.trim() === '' ? null : Number(manualElev);

    if (!Number.isFinite(km) || km <= 0 || km > 250) {
      setManualError('Enter a distance between 0.1 and 250 km.');
      return;
    }
    if (!Number.isFinite(min) || min <= 0 || min > 1440) {
      setManualError('Enter a duration between 1 and 1,440 minutes.');
      return;
    }
    if (elevVal !== null && (!Number.isFinite(elevVal) || elevVal < 0 || elevVal > 9000)) {
      setManualError('Enter an elevation gain between 0 and 9,000 m, or leave blank.');
      return;
    }

    const now = Date.now();
    const title = buildDefaultActivityTitle(
      activityType,
      now,
      repeat?.trailName ?? selectedTrail?.name ?? null,
    );
    const kcal = estWeightKg>0?calculateTrailCalories(activityType, km, estWeightKg):0;
    const sec = Math.round(min * 60);

    const manualAvg = calculateAveragePaceOrSpeed(sec, km, activityType);
    const manualUnit = activityType === 'Cycle' ? 'km/h' : '/km';

    onSaveTrailSession({
      profileKey: profile.profileKey,
      trailId: selectedTrail?.id ?? `manual-${activityType.toLowerCase()}`,
      trailName: title,
      activityType,
      distanceKm: Number(km.toFixed(2)),
      durationMin: Math.round(min),
      movingSeconds: sec,
      caloriesBurned: kcal,
      avgPace: manualAvg ? `${manualAvg} ${manualUnit}` : '-',
      elevationGainM: elevVal !== null ? Math.round(elevVal) : null,
      steps: null,
      loggedDate: getLocalIsoDate(new Date(now)),
      loggedAtIso: new Date(now).toISOString(),
      source: 'manual',
    });

    const card: TrailCardData = {
      title,
      dateLabel: formatUkCardDate(now),
      activityType,
      distanceKm: Number(km.toFixed(2)),
      movingSeconds: sec,
      avgPaceOrSpeed: manualAvg,
      elevationGainM: elevVal !== null ? Math.round(elevVal) : null,
      points: [],
      isLivePreview: false,
      isFinished: true,
      athleteName: profile.name,
    };

    triggerGymHaptic('finish');
    setManualError(null);
    setManualKm('');
    setManualMin('');
    setManualElev('');
    setManualLogOpen(false);
    setFinishedCardData(card);
    setShowFloatingCard(true);
    setStatusNote(`Logged ${km.toFixed(2)} km ${getActivityLabel(activityType).toLowerCase()}.`);
    window.setTimeout(() => setStatusNote(null), 3500);
  };

  const handleOpenSavedSessionCard = (session: TrailSession) => {
    triggerGymHaptic('tap');
    const sec = session.movingSeconds ?? Math.max(60, session.durationMin * 60);
    const parsedDate = Date.parse(`${session.loggedDate}T09:00:00`);
    const dateLabel = Number.isFinite(parsedDate)
      ? formatUkCardDate(parsedDate)
      : session.loggedDate.toUpperCase();
    setModalCardData({
      title: session.trailName,
      dateLabel,
      activityType: session.activityType,
      distanceKm: session.distanceKm,
      movingSeconds: sec,
      avgPaceOrSpeed: calculateAveragePaceOrSpeed(sec, session.distanceKm, session.activityType),
      elevationGainM: typeof session.elevationGainM === 'number' ? session.elevationGainM : null,
      points: Array.isArray(session.recordedPoints) ? session.recordedPoints : [],
      isLivePreview: false,
      isFinished: true,
      athleteName: profile.name,
    });
  };

  const filteredTrails = useMemo(() => {
    if (difficultyFilter === 'All') return JHB_TRAILS;
    return JHB_TRAILS.filter((t) => t.difficulty === difficultyFilter);
  }, [difficultyFilter]);

  // Discreet GPS status label (single calm line)
  const gpsStatusLabel = useMemo(() => {
    if (!isOnline && gpsState==='locked') return 'GPS · offline';
    switch (gpsState) {
      case 'locked':
        return gpsAccuracyM !== null ? `GPS locked · ±${gpsAccuracyM} m` : 'GPS locked';
      case 'requesting':
        return 'Finding GPS signal…';
      case 'denied':
        return 'Location permission declined';
      case 'unavailable':
        return 'GPS unavailable on this device';
      case 'error':
        return 'Weak GPS signal · retrying';
      default:
        return regionHint ? `GPS ready · ${regionHint}` : 'GPS ready';
    }
  }, [gpsState, gpsAccuracyM, isOnline, regionHint]);

  const gpsDotColor =
    gpsState === 'locked'
      ? 'bg-emerald-500'
      : gpsState === 'denied' || gpsState === 'unavailable' || gpsState === 'error'
        ? 'bg-amber-500'
        : 'bg-blue-600';

  const primaryStartLabel = `Start ${getActivityLabel(activityType)}`;
  const mapLayerLabel =
    mapLayer === 'clean' ? 'Clean' : mapLayer === 'terrain' ? 'Terrain' : 'Satellite';

  const activeRouteSummaryLabel = draft?.trailName ?? repeat?.trailName ?? selectedTrail?.name ?? 'Free GPS activity';

  useEffect(()=>{
    const row=profileSessions.find(m=>m.id===recordId);
    if(row)handleOpenSavedSessionCard(row);
  },[recordId,profile.profileKey]);
  useEffect(()=>{if(!modalCardData)setPrivacyTrim(true)},[modalCardData]);

  return (
      <div
        data-testid="routes-gps-tracker"
        className="mx-auto w-full max-w-xl space-y-6 pb-8 pt-[calc(env(safe-area-inset-top,0px)+14px)]"
      >
        {/* ====================================================================
            SECTION 1: PRIMARY MOBILE TRACKER (Exact visual hierarchy of ref 01)
            Safe-area top breathing room -> 4-activity selector -> Rounded Google
            Map with Floating Route Card -> MOVING TIME -> 3-over-2 Metrics -> 2 Pills
           ==================================================================== */}
        <section aria-label="Live GPS route tracker" className="space-y-4">
          {/* Compact 4-activity selector (Hiking, Running, Walking, Cycling) */}
          <div className="space-y-2">
            <div
              role="tablist"
              aria-label="Choose activity type"
              className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 rounded-2xl bg-slate-100 p-1 dark:bg-slate-900"
            >
              {ACTIVITY_OPTIONS.map((opt) => {
                const Icon = getActivityIcon(opt.id);
                const selected = activityType === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    role="tab"
                    aria-selected={selected}
                    disabled={activeSession && !selected}
                    data-testid={`activity-tab-${opt.id.toLowerCase()}`}
                    onClick={() => {
                      if (activeSession) return;
                      triggerGymHaptic('tap');
                      setActivityType(opt.id);setRepeat(null);setFinishedCardData(null);
                      if (opt.id !== 'Hike' && selectedTrailId) {
                        setSelectedTrailId(null);
                      }
                    }}
                    className={`relative flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl px-2 text-xs font-bold transition ${
                      selected
                        ? 'text-white'
                        : activeSession
                          ? 'cursor-not-allowed text-slate-400 dark:text-slate-600'
                          : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                    }`}
                  >
                    {selected && (
                      <motion.span
                        layoutId="routes-activity-pill"
                        transition={CARD_BOUNDS_SPRING}
                        className="absolute inset-0 rounded-xl bg-blue-600 shadow-sm"
                      />
                    )}
                    <Icon className="relative z-10 h-3.5 w-3.5 shrink-0" />
                    <span className="relative z-10 truncate">{opt.label}</span>
                  </button>
                );
              })}
            </div>

            {/* Discreet route mode + GPS status strip */}
            <div className="flex items-center justify-between gap-2 px-1 text-xs">
              <button
                type="button"
                onClick={() => {
                  if (activeSession) return;
                  triggerGymHaptic('tap');
                  if (repeat || selectedTrail) {
                    setRepeat(null);
                    setFinishedCardData(null);
                    setSelectedTrailId(null);
                  } else {
                    savedRoutesSectionRef.current?.scrollIntoView({ behavior: 'smooth' });
                  }
                }}
                className="inline-flex min-w-0 items-center gap-1.5 font-semibold text-slate-700 transition hover:text-blue-600 dark:text-slate-300 dark:hover:text-blue-400"
              >
                <Route className="h-3.5 w-3.5 shrink-0 text-blue-600 dark:text-blue-400" />
                <span className="truncate">{activeRouteSummaryLabel}</span>
                {!activeSession && (repeat || selectedTrail) && (
                  <span className="shrink-0 text-[11px] font-medium text-blue-600 dark:text-blue-400">
                    · Free GPS
                  </span>
                )}
              </button>

              <div className="flex shrink-0 items-center gap-1.5 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                {!isOnline ? (
                  <WifiOff className="h-3 w-3 text-amber-500" />
                ) : (
                  <span className={`h-2 w-2 rounded-full ${gpsDotColor}`} />
                )}
                <span>{gpsStatusLabel}</span>
              </div>
            </div>
          </div>

          {/* LARGE ROUNDED-RECTANGLE LIVE GOOGLE MAP + FLOATING ROUTE CARD OVERLAY */}
          <div
            data-testid="routes-live-map-frame"
            className="relative h-[380px] w-full overflow-hidden rounded-[28px] border border-slate-200/90 bg-slate-100 shadow-sm dark:border-slate-800 dark:bg-slate-900 sm:h-[440px]"
          >
            {/* Live Google Maps Platform Canvas */}
            {googleMapsApiKey && isOnline ? <APIProvider apiKey={googleMapsApiKey} language="en-GB" libraries={GOOGLE_MAPS_LIBRARIES}>
            <GoogleRoutesMap
              center={mapCenter}
              theme={theme}
              mapLayer={mapLayer}
              guidePath={guidePath}
              liveTracePath={liveTracePath}
              userLocation={userLocation}
              activeSession={activeSession}
              tracking={tracking}
              focusNonce={focusNonce}
            /></APIProvider> : <RecordedMap center={mapCenter} online={isOnline} guidePath={guidePath} liveTracePath={liveTracePath} tracking={tracking} userLocation={userLocation} mapLayer={mapLayer} focusNonce={focusNonce}/> }

            {/* Left-edge compact floating map tools (never colliding with right-side route card) */}
            <div className="pointer-events-auto absolute left-3 top-3 z-[420] flex flex-col gap-2">
              <button
                type="button"
                onClick={handleLocateMe}
                aria-label="Centre map on my GPS location"
                className="flex h-10 w-10 items-center justify-center rounded-full bg-white/95 text-slate-800 shadow-md ring-1 ring-slate-200/80 backdrop-blur-md transition hover:bg-white active:scale-95 dark:bg-slate-900/90 dark:text-white dark:ring-slate-700"
              >
                <Crosshair className="h-4 w-4 text-blue-600 dark:text-blue-400" />
              </button>
              <button
                type="button"
                onClick={handleCycleMapLayer}
                aria-label={`Change map layer (currently ${mapLayerLabel})`}
                className="flex h-10 items-center gap-1.5 rounded-full bg-white/95 px-3 text-[11px] font-bold text-slate-800 shadow-md ring-1 ring-slate-200/80 backdrop-blur-md transition hover:bg-white active:scale-95 dark:bg-slate-900/90 dark:text-white dark:ring-slate-700"
              >
                <Layers className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
                <span>{mapLayerLabel}</span>
              </button>

              {/* Accessible toggle to reveal/hide the interactive floating route card over the map */}
              {activeFloatingCardData && (
                <button
                  type="button"
                  data-testid="toggle-floating-route-card"
                  onClick={() => {
                    triggerGymHaptic('tap');
                    setShowFloatingCard((v) => !v);
                  }}
                  aria-expanded={showFloatingCard}
                  className={`flex h-10 items-center gap-1.5 rounded-full px-3 text-[11px] font-bold shadow-md backdrop-blur-md transition active:scale-95 ${
                    showFloatingCard
                      ? 'bg-blue-600 text-white ring-1 ring-blue-500'
                      : 'bg-white/95 text-slate-800 ring-1 ring-slate-200/80 dark:bg-slate-900/90 dark:text-white dark:ring-slate-700'
                  }`}
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  <span>{showFloatingCard ? 'Hide card' : 'Route card'}</span>
                </button>
              )}
            </div>

            {/* INTERACTIVE FLOATING TILTED ROUTE SUMMARY CARD OVER THE RIGHT HALF OF THE MAP */}
            {activeFloatingCardData && (
              <FloatingMapRouteCard
                visible={showFloatingCard}
                data={activeFloatingCardData}
                variant={cardVariant}
                privacyTrim={privacyTrim}
                onClose={() => setShowFloatingCard(false)}
                onExpand={() => setModalCardData(activeFloatingCardData)}
              />
            )}
          </div>

          {/* LARGE CENTRAL MOVING TIME READOUT */}
          <div className="pt-1 text-center">
            <p
              data-testid="moving-time-clock"
              className="text-[48px] font-black leading-none tracking-tight text-slate-950 tabular-nums dark:text-white sm:text-[56px]"
            >
              {formatMovingClock(elapsedSec)}
            </p>
            <div className="mt-1.5 flex items-center justify-center gap-2">
              <span className="text-[11px] font-bold uppercase tracking-[0.18em] text-slate-500 dark:text-slate-400">
                MOVING TIME
              </span>
              {isPaused && (
                <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-amber-800 dark:bg-amber-500/20 dark:text-amber-300">
                  Paused
                </span>
              )}
              {tracking && wakeLockActive && (
                <span className="text-[10px] font-semibold text-blue-600 dark:text-blue-400">
                  · Screen awake
                </span>
              )}
            </div>
          </div>

          {/* EXACT 3-OVER-2 FIVE-METRIC RECTANGULAR CARD GRID */}
          <div data-testid="five-metric-grid" className="space-y-2.5">
            {/* Top Row: 3 equal-width cards */}
            <div className="grid grid-cols-3 gap-2.5">
              {activeMetricLayout.topRow.map((tile) => (
                <div
                  key={tile.id}
                  data-testid={`metric-card-${tile.id}`}
                  className="flex min-h-[86px] flex-col items-center justify-center rounded-[20px] border border-slate-200/80 bg-white px-2.5 py-3 text-center shadow-xs dark:border-slate-800 dark:bg-slate-900"
                >
                  <span className="text-[24px] font-black leading-tight tracking-tight text-slate-950 tabular-nums dark:text-white sm:text-[26px]">
                    {tile.value}
                  </span>
                  <span className="mt-1 text-[10.5px] font-semibold leading-tight text-slate-500 dark:text-slate-400">
                    {tile.label}
                  </span>
                </div>
              ))}
            </div>

            {/* Bottom Row: 2 equal-width cards */}
            <div className="grid grid-cols-2 gap-2.5">
              {activeMetricLayout.bottomRow.map((tile) => (
                <div
                  key={tile.id}
                  data-testid={`metric-card-${tile.id}`}
                  title={tile.hint}
                  className="flex min-h-[86px] flex-col items-center justify-center rounded-[20px] border border-slate-200/80 bg-white px-3 py-3 text-center shadow-xs dark:border-slate-800 dark:bg-slate-900"
                >
                  <span className="text-[24px] font-black leading-tight tracking-tight text-slate-950 tabular-nums dark:text-white sm:text-[26px]">
                    {tile.value}
                  </span>
                  <span className="mt-1 text-[10.5px] font-semibold leading-tight text-slate-500 dark:text-slate-400">
                    {tile.label}
                  </span>
                </div>
              ))}
            </div>
          </div>

          {/* TWO WIDE PILL-SHAPED ACTION BUTTONS SIDE BY SIDE AT BOTTOM */}
          <div className="space-y-2.5 pt-1">
            {activeSession ? (
              <>
                <div className="grid grid-cols-2 gap-3">
                  <motion.button
                    type="button"
                    data-testid="route-pause-resume-btn"
                    whileTap={prefersReduced ? undefined : { scale: 0.97 }}
                    transition={TACTILE_SPRING}
                    onClick={handleTogglePauseResume}
                    className="flex min-h-[56px] items-center justify-center gap-2 rounded-full bg-blue-600 px-5 text-base font-bold text-white shadow-md shadow-blue-600/20 transition hover:bg-blue-700"
                  >
                    {isPaused ? (
                      <>
                        <Play className="h-4.5 w-4.5 fill-current" />
                        <span>Resume</span>
                      </>
                    ) : (
                      <>
                        <Pause className="h-4.5 w-4.5 fill-current" />
                        <span>Pause</span>
                      </>
                    )}
                  </motion.button>

                  <motion.button
                    type="button"
                    data-testid="route-finish-btn"
                    whileTap={prefersReduced ? undefined : { scale: 0.97 }}
                    transition={TACTILE_SPRING}
                    onClick={handleFinishSession}
                    className="flex min-h-[56px] items-center justify-center gap-2 rounded-full border-2 border-slate-300 bg-white px-5 text-base font-bold text-slate-900 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-white dark:hover:bg-slate-800"
                  >
                    <Square className="h-4 w-4 fill-current" />
                    <span>Finish</span>
                  </motion.button>
                </div>

                {isPaused && (
                  <div className="flex justify-center">
                    <button
                      type="button"
                      onClick={handleDiscardSession}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-500 transition hover:text-rose-600 dark:text-slate-400 dark:hover:text-rose-400"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      <span>Discard paused session</span>
                    </button>
                  </div>
                )}
              </>
            ) : (
              <div className="grid grid-cols-2 gap-3">
                <motion.button
                  type="button"
                  data-testid="route-start-btn"
                  whileTap={prefersReduced ? undefined : { scale: 0.97 }}
                  transition={TACTILE_SPRING}
                  onClick={handleStartActivity}
                  className="flex min-h-[56px] items-center justify-center gap-2 rounded-full bg-blue-600 px-4 text-sm font-bold text-white shadow-md shadow-blue-600/20 transition hover:bg-blue-700 sm:text-base"
                >
                  <Play className="h-4 w-4 fill-current" />
                  <span className="truncate">{primaryStartLabel}</span>
                </motion.button>

                {finishedCardData ? (
                  <motion.button
                    type="button"
                    data-testid="open-finished-share-card-btn"
                    whileTap={prefersReduced ? undefined : { scale: 0.97 }}
                    transition={TACTILE_SPRING}
                    onClick={() => {
                      triggerGymHaptic('tap');
                      setModalCardData(finishedCardData);
                    }}
                    className="flex min-h-[56px] items-center justify-center gap-2 rounded-full border-2 border-slate-300 bg-white px-4 text-sm font-bold text-slate-900 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-white dark:hover:bg-slate-800 sm:text-base"
                  >
                    <Share2 className="h-4 w-4 text-blue-600 dark:text-blue-400" />
                    <span>Share Card</span>
                  </motion.button>
                ) : (
                  <motion.button
                    type="button"
                    whileTap={prefersReduced ? undefined : { scale: 0.97 }}
                    transition={TACTILE_SPRING}
                    onClick={() => {
                      triggerGymHaptic('tap');
                      savedRoutesSectionRef.current?.scrollIntoView({ behavior: 'smooth' });
                    }}
                    className="flex min-h-[56px] items-center justify-center gap-2 rounded-full border-2 border-slate-300 bg-white px-4 text-sm font-bold text-slate-900 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-white dark:hover:bg-slate-800 sm:text-base"
                  >
                    <Mountain className="h-4 w-4 text-blue-600 dark:text-blue-400" />
                    <span>Saved Trails</span>
                  </motion.button>
                )}
              </div>
            )}

            <p className="px-2 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
              {tracking?'Keep Gymie open. Background gaps may interrupt GPS.':'Starting uses location and, for steps, motion if available. Motion steps and energy are estimates.'}
              {!estWeightKg&&' Add your weight in Account to estimate energy.'}
              {liveElevationGainM!==null&&' · Ascent '+liveElevationGainM+' m'}
            </p>
            <div className="flex flex-wrap gap-3 px-2 text-sm font-bold text-blue-700 dark:text-blue-300">
              {onOpenCoach&&<button className="min-h-11" onClick={onOpenCoach}>Ask a coach</button>}
              {onOpenReports&&<button className="min-h-11" onClick={onOpenReports}>Reports</button>}
            </div>
            <label className="flex min-h-11 items-center gap-2 px-2 text-xs text-slate-700 dark:text-slate-200">
              <input type="checkbox" className="h-5 w-5 shrink-0" checked={saveTrace} onChange={e=>setSaveTrace(e.target.checked)}/>
              Keep GPS path in history for replay. Active drafts include GPS points. Drafts and saved activities can sync to your signed-in account.
            </label>
            {/* Calm feedback / permission message */}
            {statusNote && (
              <div className="flex items-center gap-2 rounded-2xl border border-blue-200 bg-blue-50/80 px-3.5 py-2.5 text-xs font-medium text-blue-900 dark:border-blue-900/60 dark:bg-blue-950/40 dark:text-blue-200">
                <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-blue-600 dark:text-blue-400" />
                <span role="status">{statusNote}</span>
              </div>
            )}
          </div>

          {/* CONCISE EXPANDABLE HIKING ELEVATION & TRAIL DETAIL STRIP (Section 3 — never clutters 5-card grid) */}
          {(activityType === 'Hike' || selectedTrail) && (
            <div className="rounded-2xl border border-slate-200/80 bg-white dark:border-slate-800 dark:bg-slate-900">
              <button
                type="button"
                onClick={() => {
                  triggerGymHaptic('tap');
                  setHikeDetailOpen((v) => !v);
                }}
                aria-expanded={hikeDetailOpen}
                className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left"
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  <Mountain className="h-4 w-4 shrink-0 text-blue-600 dark:text-blue-400" />
                  <div className="min-w-0">
                    <p className="truncate text-xs font-bold text-slate-900 dark:text-white">
                      {selectedTrail ? `${selectedTrail.name} · Trail details` : 'Hiking elevation & pacing'}
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      Live climb:{' '}
                      <strong className="text-slate-800 dark:text-slate-200">
                        {liveElevationGainM !== null ? `${liveElevationGainM} m` : '-'}
                      </strong>
                      {selectedTrail ? ` · Route climb ${selectedTrail.elevationM} m` : ''}
                    </p>
                  </div>
                </div>
                <ChevronDown
                  className={`h-4 w-4 shrink-0 text-slate-400 transition-transform ${
                    hikeDetailOpen ? 'rotate-180' : ''
                  }`}
                />
              </button>

              <CollapsibleSection open={hikeDetailOpen}>
                <div className="space-y-2 border-t border-slate-100 px-4 py-3 text-xs text-slate-600 dark:border-slate-800 dark:text-slate-300">
                  {selectedTrail ? (
                    <>
                      <div className="flex flex-wrap gap-2 text-[11px] font-semibold">
                        <span className="rounded-lg bg-slate-100 px-2.5 py-1 text-slate-700 dark:bg-slate-800 dark:text-slate-200">
                          {selectedTrail.distanceKm} km loop
                        </span>
                        <span className="rounded-lg bg-blue-50 px-2.5 py-1 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300">
                          {selectedTrail.elevationM} m climb
                        </span>
                        <span className="rounded-lg bg-slate-100 px-2.5 py-1 text-slate-700 dark:bg-slate-800 dark:text-slate-200">
                          {selectedTrail.difficulty}
                        </span>
                        <span className="rounded-lg bg-slate-100 px-2.5 py-1 text-slate-700 dark:bg-slate-800 dark:text-slate-200">
                          ~{selectedTrail.zone2Minutes} min Zone 2
                        </span>
                      </div>
                      <p>{selectedTrail.highlights}</p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        <strong className="text-slate-700 dark:text-slate-200">Parking:</strong>{' '}
                        {selectedTrail.parkingNote}
                      </p>
                    </>
                  ) : (
                    <p>
                      Free GPS hike mode. Steady aerobic Zone 2 target is{' '}
                      <strong>
                        {zone2?zone2.minBpm+'–'+zone2.maxBpm+' bpm':'Add your age to estimate a range'}
                      </strong>{' '}
                      (a brisk conversational pace). Elevation gain updates automatically when your
                      phone provides GPS altitude readings.
                    </p>
                  )}
                </div>
              </CollapsibleSection>
            </div>
          )}
        </section>

        {/* ====================================================================
            SECTION 2: SAVED HIKING ROUTES & DISCOVERY (Preserved in full)
           ==================================================================== */}
        <section
          ref={savedRoutesSectionRef}
          id="saved-hiking-routes"
          aria-label="Hiking routes and discovery"
          className="space-y-3 pt-1"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-base font-extrabold tracking-tight text-slate-950 dark:text-white">
                Saved Hiking Routes
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Load a local guide or repeat an activity from history. Trail lines are approximate. Check access and follow posted signs.
              </p>
            </div>

            {/* Difficulty filter */}
            <div className="flex items-center gap-1 rounded-xl bg-slate-100 p-1 dark:bg-slate-900">
              {(['All', 'Easy', 'Moderate', 'Challenging'] as const).map((level) => (
                <button
                  key={level}
                  type="button"
                  onClick={() => setDifficultyFilter(level)}
                  className={`rounded-lg px-2.5 py-1 text-[11px] font-bold transition ${
                    difficultyFilter === level
                      ? 'bg-white text-blue-600 shadow-xs dark:bg-slate-800 dark:text-blue-400'
                      : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-white'
                  }`}
                >
                  {level}
                </button>
              ))}
            </div>
          </div>

          {/* Free GPS quick card */}
          <button
            type="button"
            disabled={activeSession}
            onClick={() => {
              triggerGymHaptic('tap');
              setSelectedTrailId(null); setRepeat(null); setFinishedCardData(null);
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            className={`flex w-full items-center justify-between rounded-2xl border p-3.5 text-left transition ${
              selectedTrailId === null
                ? 'border-blue-600 bg-blue-50/70 dark:border-blue-500 dark:bg-blue-950/30'
                : 'border-slate-200 bg-white hover:border-blue-300 dark:border-slate-800 dark:bg-slate-900'
            }`}
          >
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-600 text-white">
                <Compass className="h-5 w-5" />
              </div>
              <div>
                <p className="text-sm font-bold text-slate-950 dark:text-white">
                  Free GPS Route (Anywhere)
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Track any hike, run, walk or ride without a preset trail
                </p>
              </div>
            </div>
            <span className="shrink-0 text-xs font-bold text-blue-600 dark:text-blue-400">
              {selectedTrailId === null ? 'Selected' : 'Use'}
            </span>
          </button>

          {/* All existing JHB_TRAILS preserved intact */}
          <div className="grid grid-cols-1 gap-3">
            {filteredTrails.map((trail) => {
              const isSelected = selectedTrailId === trail.id;
              return (
                <div
                  key={trail.id}
                  data-testid={`saved-trail-${trail.id}`}
                  className={`rounded-2xl border p-4 transition ${
                    isSelected
                      ? 'border-blue-600 bg-blue-50/50 dark:border-blue-500 dark:bg-blue-950/25'
                      : 'border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900'
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-[11px] font-semibold text-blue-600 dark:text-blue-400">
                        {trail.area} · {trail.difficulty}
                      </p>
                      <h4 className="mt-0.5 text-sm font-extrabold text-slate-950 dark:text-white">
                        {trail.name}
                      </h4>
                    </div>
                    <button
                      type="button"
                      disabled={activeSession}
                      onClick={() => {
                        triggerGymHaptic('tap');
                        setSelectedTrailId(trail.id);
                        setRepeat(null);
                        setFinishedCardData(null);
                        setShowFloatingCard(true);
                        window.scrollTo({ top: 0, behavior: 'smooth' });
                      }}
                      className={`shrink-0 rounded-full px-3.5 py-1.5 text-xs font-bold transition ${
                        isSelected
                          ? 'bg-blue-600 text-white'
                          : 'border border-slate-300 bg-white text-slate-800 hover:border-blue-500 hover:text-blue-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
                      }`}
                    >
                      {isSelected ? 'On Map' : 'Load Trail'}
                    </button>
                  </div>

                  <div className="mt-2.5 flex flex-wrap gap-x-4 gap-y-1 text-xs font-semibold text-slate-700 dark:text-slate-300">
                    <span>{trail.distanceKm.toFixed(1)} km</span>
                    <span>+{trail.elevationM} m climb</span>
                    <span>~{trail.zone2Minutes} min Zone 2</span>
                  </div>

                  <p className="mt-2 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                    {trail.highlights}
                  </p>
                  <p className="mt-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                    <strong className="text-slate-700 dark:text-slate-300">Parking:</strong>{' '}
                    {trail.parkingNote}
                  </p>
                </div>
              );
            })}
          </div>
        </section>

        {/* ====================================================================
            SECTION 4: MANUAL ACTIVITY LOG FALLBACK (Collapsible)
           ==================================================================== */}
        <section className="rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
          <button
            type="button"
            onClick={() => {
              triggerGymHaptic('tap');
              setManualLogOpen((v) => !v);
            }}
            aria-expanded={manualLogOpen}
            className="flex w-full items-center justify-between gap-3 px-4 py-3.5 text-left"
          >
            <div className="flex items-center gap-2.5">
              <Plus className="h-4 w-4 text-blue-600 dark:text-blue-400" />
              <div>
                <p className="text-sm font-bold text-slate-950 dark:text-white">
                  Log an activity manually
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  For treadmill runs, indoor rides, watch imports or when GPS is off
                </p>
              </div>
            </div>
            <ChevronDown
              className={`h-4 w-4 text-slate-400 transition-transform ${
                manualLogOpen ? 'rotate-180' : ''
              }`}
            />
          </button>

          <CollapsibleSection open={manualLogOpen}>
            <form
              onSubmit={handleManualSave}
              className="space-y-3 border-t border-slate-100 px-4 py-4 dark:border-slate-800"
            >
              <div className="grid grid-cols-3 gap-2.5">
                <label className="block">
                  <span className="text-[11px] font-bold text-slate-600 dark:text-slate-300">
                    Distance (km)
                  </span>
                  <input
                    type="number"
                    step="0.01"
                    min="0.1"
                    max="250"
                    inputMode="decimal"
                    value={manualKm}
                    onChange={(e) => setManualKm(e.target.value)}
                    placeholder="5.20"
                    className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm font-semibold text-slate-900 focus:border-blue-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                  />
                </label>

                <label className="block">
                  <span className="text-[11px] font-bold text-slate-600 dark:text-slate-300">
                    Time (min)
                  </span>
                  <input
                    type="number"
                    step="1"
                    min="1"
                    max="1440"
                    inputMode="numeric"
                    value={manualMin}
                    onChange={(e) => setManualMin(e.target.value)}
                    placeholder="32"
                    className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm font-semibold text-slate-900 focus:border-blue-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                  />
                </label>

                <label className="block">
                  <span className="text-[11px] font-bold text-slate-600 dark:text-slate-300">
                    Climb (m)
                  </span>
                  <input
                    type="number"
                    step="1"
                    min="0"
                    max="9000"
                    inputMode="numeric"
                    value={manualElev}
                    onChange={(e) => setManualElev(e.target.value)}
                    placeholder="Optional"
                    className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm font-semibold text-slate-900 focus:border-blue-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                  />
                </label>
              </div>

              {manualError && (
                <p className="text-xs font-semibold text-rose-600 dark:text-rose-400">
                  {manualError}
                </p>
              )}

              <button
                type="submit"
                className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-full bg-blue-600 px-5 text-sm font-bold text-white transition hover:bg-blue-700"
              >
                <Plus className="h-4 w-4" />
                <span>Save {getActivityLabel(activityType)} to History</span>
              </button>
            </form>
          </CollapsibleSection>
        </section>

        {/* ====================================================================
            SECTION 5: RECENT ACTIVITY HISTORY (With Shuffle & Share Card reopen)
           ==================================================================== */}
        <section aria-label="Recent route activity history" className="space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-extrabold tracking-tight text-slate-950 dark:text-white">
              {profile.name}’s Recent Activities
            </h3>
            <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              {profileSessions.length} saved
            </span>
          </div>

          {profileSessions.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-200 bg-white px-4 py-6 text-center dark:border-slate-800 dark:bg-slate-900">
              <p className="text-sm font-bold text-slate-800 dark:text-slate-200">
                No activities logged yet
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Start a GPS hike, run, walk or cycle above — your completed route card will appear
                here ready to shuffle and share.
              </p>
            </div>
          ) : (
            <div className="space-y-2.5">
              {profileSessions.map((session) => {
                const sec = session.movingSeconds ?? session.durationMin * 60;
                const avg = calculateAveragePaceOrSpeed(
                  sec,
                  session.distanceKm,
                  session.activityType,
                );
                const unit = session.activityType === 'Cycle' ? 'km/h' : '/km';
                return (
                  <div
                    key={session.id}
                    className="flex items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-3.5 dark:border-slate-800 dark:bg-slate-900"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="rounded-md bg-blue-50 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-blue-700 dark:bg-blue-950/60 dark:text-blue-300">
                          {getActivityLabel(session.activityType)}
                        </span>
                        <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                          {session.loggedDate}
                        </span>
                      </div>
                      <p className="mt-1 truncate text-sm font-bold text-slate-950 dark:text-white">
                        {session.trailName}
                      </p>
                      <p className="mt-0.5 text-xs text-slate-600 tabular-nums dark:text-slate-400">
                        <strong className="text-slate-900 dark:text-slate-200">
                          {session.distanceKm.toFixed(2)} km
                        </strong>{' '}
                        · {formatMovingClock(sec)}{session.caloriesBurned>0?' · ~'+session.caloriesBurned+' kcal':' · Energy unavailable'}{session.steps!=null?' · ~'+session.steps+' steps':''}
                        {avg ? ` · ${avg} ${unit}` : ''}
                        {typeof session.elevationGainM === 'number'
                          ? ` · +${session.elevationGainM} m`
                          : ''}
                      </p>
                    </div>

                    <div className="flex flex-col items-stretch gap-2">
                    <button type="button" className="min-h-11 text-sm font-bold text-blue-700 dark:text-blue-300" disabled={activeSession} onClick={()=>{
                      setActivityType(session.activityType);setRepeat(session);
                      setSelectedTrailId(session.trailId);setFinishedCardData(null);setUserLocation(null);
                      window.scrollTo({top:0,behavior:prefersReduced?'instant':'smooth'});
                    }}>Repeat</button>
                    <button
                      type="button"
                      onClick={() => handleOpenSavedSessionCard(session)}
                      className="flex shrink-0 items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold text-slate-800 transition hover:border-blue-400 hover:text-blue-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                    >
                      <Share2 className="h-3.5 w-3.5" />
                      <span>Card</span>
                    </button></div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* ====================================================================
            SECTION 6: HONEST DEVICE & iOS PWA GPS LIMITATIONS NOTE
           ==================================================================== */}
        <div className="rounded-2xl border border-slate-200/80 bg-slate-50/80 dark:border-slate-800 dark:bg-slate-900/60">
          <button
            type="button"
            onClick={() => setGpsNoteOpen((v) => !v)}
            aria-expanded={gpsNoteOpen}
            className="flex w-full items-center justify-between gap-2 px-4 py-3 text-left text-xs font-semibold text-slate-600 dark:text-slate-400"
          >
            <span className="flex items-center gap-2">
              <Info className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
              <span>How GPS, sensors &amp; iPhone lock screen work here</span>
            </span>
            <ChevronDown
              className={`h-3.5 w-3.5 transition-transform ${gpsNoteOpen ? 'rotate-180' : ''}`}
            />
          </button>
          <CollapsibleSection open={gpsNoteOpen}>
            <div className="space-y-1.5 border-t border-slate-200/70 px-4 py-3 text-xs leading-relaxed text-slate-600 dark:border-slate-800 dark:text-slate-400">
              <p>
                Gymie records real GPS coordinates directly on your phone and saves active sessions
                locally so reloads or signal drops do not wipe your progress. Online maps use Google Maps or OpenStreetMap and Esri tiles. Map providers receive the area you view. You can also log a measured distance without GPS.
              </p>
              <p>
                <strong>Important for iPhone &amp; mobile browsers:</strong> Web apps and installed
                iOS PWAs cannot run continuous background GPS while the screen is locked. Keep Gymie
                open on screen during your route (Screen Wake Lock is enabled automatically where
                supported), or use <strong>Log an activity manually</strong> if you record on Apple
                Watch or Garmin.
              </p>
              <p>
                Steps and elevation gain show <strong>-</strong> whenever your browser or device
                cannot supply real accelerometer or altitude readings.
              </p>
            </div>
          </CollapsibleSection>
        </div>

        {/* STRAIGHT-ON EXPANDED ROUTE STORY CARD MODAL (Shuffle + Privacy + PNG Export) */}
        <TrailShareCardModal
          open={Boolean(modalCardData)}
          data={modalCardData}
          variant={cardVariant}
          onChangeVariant={setCardVariant}
          privacyTrim={privacyTrim}
          onTogglePrivacyTrim={() => setPrivacyTrim((p) => !p)}
          onClose={() => setModalCardData(null)}
        />
      </div>
  );
};
