import React, { useMemo, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  Check,
  Download,
  Lock,
  Maximize2,
  Share2,
  Shuffle,
  Unlock,
  X,
} from 'lucide-react';
import type { TrailActivityType } from '../types/gymie';
import {
  ACTIVITY_OPTIONS,
  GYMIE_SHARE_CARD_VARIANTS,
  formatMovingClock,
  getNextCardVariantId,
  normalizeTraceToSvg,
  trimPrivateRouteEnds,
  type ShareCardVariantId,
} from '../utils/trailsTracking';
import { triggerGymHaptic } from '../utils/mobileFloorControls';
import {
  CARD_BOUNDS_SPRING,
  SHEET_BACKDROP_TRANSITION,
  SHEET_SPRING_TRANSITION,
  TACTILE_SPRING,
} from '../utils/screenTransitions';

export interface TrailCardData {
  title: string;
  dateLabel: string;
  activityType: TrailActivityType;
  distanceKm: number;
  movingSeconds: number;
  avgPaceOrSpeed: string | null;
  elevationGainM: number | null;
  /** Actual recorded GPS [lat, lng] coordinates. Never fabricated. */
  points: [number, number][];
  isLivePreview?: boolean;
  isPlannedPreview?: boolean;
  isFinished?: boolean;
  athleteName?: string;
}

interface VariantPalette {
  containerClass: string;
  dateClass: string;
  titleClass: string;
  strokeColor: string;
  startRingFill: string;
  endDotFill: string;
  distanceClass: string;
  unitClass: string;
  tagClass: string;
  statValClass: string;
  statLabelClass: string;
  dividerClass: string;
  footerBrandClass: string;
  footerMetaClass: string;
  emptyTrackClass: string;
  isEditorial?: boolean;
}

const VARIANT_PALETTES: Record<ShareCardVariantId, VariantPalette> = {
  royal: {
    containerClass:
      'bg-gradient-to-br from-[#2563EB] via-[#1D4ED8] to-[#1E3A8A] text-white ring-1 ring-white/20',
    dateClass: 'text-blue-100/85',
    titleClass: 'text-white',
    strokeColor: '#FFFFFF',
    startRingFill: '#1D4ED8',
    endDotFill: '#FFFFFF',
    distanceClass: 'text-white',
    unitClass: 'text-blue-100',
    tagClass: 'text-blue-200',
    statValClass: 'text-white',
    statLabelClass: 'text-blue-200/85',
    dividerClass: 'border-white/15',
    footerBrandClass: 'text-white',
    footerMetaClass: 'text-blue-100/80',
    emptyTrackClass: 'border-white/20 bg-white/10 text-blue-100',
  },
  light: {
    containerClass:
      'bg-white text-slate-900 ring-1 ring-slate-200/90',
    dateClass: 'text-slate-500',
    titleClass: 'text-slate-950',
    strokeColor: '#2563EB',
    startRingFill: '#FFFFFF',
    endDotFill: '#2563EB',
    distanceClass: 'text-slate-950',
    unitClass: 'text-blue-600',
    tagClass: 'text-blue-600',
    statValClass: 'text-slate-900',
    statLabelClass: 'text-slate-500',
    dividerClass: 'border-slate-200',
    footerBrandClass: 'text-blue-600',
    footerMetaClass: 'text-slate-500',
    emptyTrackClass: 'border-slate-200 bg-slate-50 text-slate-500',
  },
  midnight: {
    containerClass:
      'bg-gradient-to-br from-[#0F172A] via-[#111827] to-[#1E293B] text-white ring-1 ring-slate-700/80',
    dateClass: 'text-slate-400',
    titleClass: 'text-white',
    strokeColor: '#60A5FA',
    startRingFill: '#0F172A',
    endDotFill: '#93C5FD',
    distanceClass: 'text-white',
    unitClass: 'text-blue-400',
    tagClass: 'text-blue-400',
    statValClass: 'text-white',
    statLabelClass: 'text-slate-400',
    dividerClass: 'border-slate-800',
    footerBrandClass: 'text-white',
    footerMetaClass: 'text-slate-400',
    emptyTrackClass: 'border-slate-700/80 bg-slate-800/50 text-slate-400',
  },
  editorial: {
    containerClass:
      'bg-white text-slate-900 ring-1 ring-slate-200/90',
    dateClass: 'text-blue-100',
    titleClass: 'text-white',
    strokeColor: '#1D4ED8',
    startRingFill: '#FFFFFF',
    endDotFill: '#0F172A',
    distanceClass: 'text-slate-950',
    unitClass: 'text-blue-600',
    tagClass: 'text-slate-500',
    statValClass: 'text-slate-900',
    statLabelClass: 'text-slate-500',
    dividerClass: 'border-slate-200',
    footerBrandClass: 'text-blue-600',
    footerMetaClass: 'text-slate-500',
    emptyTrackClass: 'border-blue-100 bg-blue-50/70 text-blue-700',
    isEditorial: true,
  },
};

function getActivityMeta(activityType: TrailActivityType) {
  return (
    ACTIVITY_OPTIONS.find((a) => a.id === activityType) ?? {
      id: 'Hike' as TrailActivityType,
      label: 'Hiking',
      noun: 'Hike',
      shortTag: 'HIKE',
    }
  );
}

interface TrailStoryCardFaceProps {
  data: TrailCardData;
  variant: ShareCardVariantId;
  privacyTrim: boolean;
  size?: 'compact' | 'full';
  className?: string;
}

export const TrailStoryCardFace: React.FC<TrailStoryCardFaceProps> = ({
  data,
  variant,
  privacyTrim,
  size = 'full',
  className = '',
}) => {
  const palette = VARIANT_PALETTES[variant];
  const actMeta = getActivityMeta(data.activityType);
  const isCompact = size === 'compact';

  const displayPoints = useMemo(() => {
    if (data.points.length < 2) return [];
    return privacyTrim ? trimPrivateRouteEnds(data.points) : data.points;
  }, [data.points, privacyTrim]);

  const svgWidth = isCompact ? 156 : 236;
  const svgHeight = isCompact ? 96 : 148;
  const svgPoints = useMemo(
    () => normalizeTraceToSvg(displayPoints, svgWidth, svgHeight, isCompact ? 12 : 16),
    [displayPoints, svgWidth, svgHeight, isCompact],
  );

  const polylineAttr = useMemo(
    () => svgPoints.map(([x, y]) => `${x},${y}`).join(' '),
    [svgPoints],
  );

  const startPt = svgPoints[0];
  const endPt = svgPoints[svgPoints.length - 1];

  const isCycling = data.activityType === 'Cycle';
  const metricUnit = isCycling ? 'km/h' : '/km';
  const metricLabel = isCycling ? 'AVG SPEED' : 'AVG PACE';
  const avgDisplay = data.avgPaceOrSpeed ? `${data.avgPaceOrSpeed}` : '-';
  const elevDisplay =
    data.elevationGainM !== null ? `${data.elevationGainM.toLocaleString('en-GB')} m` : '-';

  return (
    <div
      className={`relative overflow-hidden select-none ${
        isCompact ? 'rounded-[22px]' : 'rounded-[28px]'
      } ${palette.containerClass} ${className}`}
    >
      {/* Header block (editorial gets a crisp royal-blue header band) */}
      <div
        className={
          palette.isEditorial
            ? `bg-gradient-to-r from-[#2563EB] to-[#1D4ED8] ${
                isCompact ? 'px-3.5 pt-3 pb-2.5' : 'px-5 pt-4.5 pb-3.5'
              }`
            : isCompact
              ? 'px-3.5 pt-3.5 pb-1'
              : 'px-5 pt-5 pb-1.5'
        }
      >
        <p
          className={`font-semibold uppercase tracking-[0.14em] ${
            isCompact ? 'text-[8.5px]' : 'text-[10px]'
          } ${palette.dateClass}`}
        >
          {data.dateLabel}
        </p>
        <h4
          className={`mt-0.5 truncate font-bold tracking-tight ${
            isCompact ? 'text-[13px] leading-tight' : 'text-[18px] leading-snug'
          } ${palette.titleClass}`}
        >
          {data.title}
        </h4>
      </div>

      {/* Body */}
      <div className={isCompact ? 'px-3.5 pb-3 pt-1' : 'px-5 pb-5 pt-2'}>
        {/* Real GPS route trace silhouette */}
        <div
          className={`flex items-center justify-center ${
            isCompact ? 'h-[96px]' : 'h-[148px]'
          }`}
        >
          {svgPoints.length >= 2 ? (
            <svg
              viewBox={`0 0 ${svgWidth} ${svgHeight}`}
              className="h-full w-full overflow-visible"
              aria-label="Recorded GPS route silhouette"
            >
              <polyline
                fill="none"
                stroke={palette.strokeColor}
                strokeWidth={isCompact ? 2.8 : 3.6}
                strokeLinecap="round"
                strokeLinejoin="round"
                points={polylineAttr}
              />
              {startPt && (
                <circle
                  cx={startPt[0]}
                  cy={startPt[1]}
                  r={isCompact ? 3.5 : 4.6}
                  fill={palette.startRingFill}
                  stroke={palette.strokeColor}
                  strokeWidth={isCompact ? 2.2 : 2.8}
                />
              )}
              {endPt && (
                <circle
                  cx={endPt[0]}
                  cy={endPt[1]}
                  r={isCompact ? 3.8 : 5}
                  fill={palette.endDotFill}
                  stroke={palette.strokeColor}
                  strokeWidth={1.5}
                />
              )}
            </svg>
          ) : (
            <div
              className={`flex w-full flex-col items-center justify-center rounded-2xl border border-dashed text-center ${
                isCompact ? 'px-2.5 py-4 text-[10px]' : 'px-4 py-7 text-xs'
              } ${palette.emptyTrackClass}`}
            >
              <span className="font-semibold">
                {data.isLivePreview ? 'Tracing live GPS…' : 'No GPS track saved'}
              </span>
              <span className="mt-0.5 opacity-80">
                {data.isLivePreview
                  ? 'Route line draws as you move'
                  : 'Route hidden or unavailable'}
              </span>
            </div>
          )}
        </div>

        {/* Dominant oversized distance figure */}
        <div className={isCompact ? 'mt-1' : 'mt-2'}>
          <div className="flex items-baseline gap-1">
            <span
              className={`font-black tabular-nums tracking-tight ${
                isCompact ? 'text-[30px] leading-none' : 'text-[46px] leading-none'
              } ${palette.distanceClass}`}
            >
              {data.distanceKm.toFixed(2)}
            </span>
            <span
              className={`font-bold ${
                isCompact ? 'text-xs' : 'text-lg'
              } ${palette.unitClass}`}
            >
              km
            </span>
          </div>
          <p
            className={`mt-1 font-bold uppercase tracking-[0.14em] ${
              isCompact ? 'text-[8.5px]' : 'text-[10.5px]'
            } ${palette.tagClass}`}
          >
            {actMeta.shortTag}
          </p>
        </div>

        {/* Compact 3-stat bottom row */}
        <div
          className={`grid grid-cols-3 gap-1.5 border-t ${palette.dividerClass} ${
            isCompact ? 'mt-2.5 pt-2' : 'mt-4 pt-3'
          }`}
        >
          <div>
            <p
              className={`font-extrabold tabular-nums leading-tight ${
                isCompact ? 'text-[11px]' : 'text-[14px]'
              } ${palette.statValClass}`}
            >
              {formatMovingClock(data.movingSeconds)}
            </p>
            <p
              className={`mt-0.5 font-semibold uppercase tracking-[0.08em] ${
                isCompact ? 'text-[7.5px]' : 'text-[9px]'
              } ${palette.statLabelClass}`}
            >
              TIME
            </p>
          </div>
          <div>
            <p
              className={`font-extrabold tabular-nums leading-tight ${
                isCompact ? 'text-[11px]' : 'text-[14px]'
              } ${palette.statValClass}`}
            >
              {avgDisplay}
              {data.avgPaceOrSpeed && (
                <span className="ml-0.5 text-[0.72em] font-semibold opacity-80">
                  {metricUnit}
                </span>
              )}
            </p>
            <p
              className={`mt-0.5 font-semibold uppercase tracking-[0.08em] ${
                isCompact ? 'text-[7.5px]' : 'text-[9px]'
              } ${palette.statLabelClass}`}
            >
              {metricLabel}
            </p>
          </div>
          <div>
            <p
              className={`font-extrabold tabular-nums leading-tight ${
                isCompact ? 'text-[11px]' : 'text-[14px]'
              } ${palette.statValClass}`}
            >
              {elevDisplay}
            </p>
            <p
              className={`mt-0.5 font-semibold uppercase tracking-[0.08em] ${
                isCompact ? 'text-[7.5px]' : 'text-[9px]'
              } ${palette.statLabelClass}`}
            >
              CLIMB
            </p>
          </div>
        </div>

        {/* Gymie identity footer (no third-party branding) */}
        <div
          className={`flex items-center justify-between ${
            isCompact ? 'mt-2.5 pt-1' : 'mt-4 pt-1'
          }`}
        >
          <span
            className={`font-black tracking-[0.12em] ${
              isCompact ? 'text-[9.5px]' : 'text-[12px]'
            } ${palette.footerBrandClass}`}
          >
            GYMIE
          </span>
          <span
            className={`font-semibold tracking-wide ${
              isCompact ? 'text-[8.5px]' : 'text-[10.5px]'
            } ${palette.footerMetaClass}`}
          >
            {actMeta.noun.toLowerCase()} · GPS
          </span>
        </div>
      </div>
    </div>
  );
};

/* ============================================================================
 * FLOATING ROUTE SUMMARY CARD LAYERED OVER THE LIVE MAP (Visual Reference 01)
 * ============================================================================ */

interface FloatingMapRouteCardProps {
  visible: boolean;
  data: TrailCardData;
  variant: ShareCardVariantId;
  privacyTrim: boolean;
  onExpand: () => void;
  onClose: () => void;
}

export const FloatingMapRouteCard: React.FC<FloatingMapRouteCardProps> = ({
  visible,
  data,
  variant,
  privacyTrim,
  onExpand,
  onClose,
}) => {
  const prefersReduced = useReducedMotion();

  return (
    <AnimatePresence>
      {visible && (
        <motion.div
          key="floating-map-route-card"
          data-testid="floating-map-route-card"
          initial={{
            opacity: 0,
            x: prefersReduced ? 0 : 34,
            y: prefersReduced ? 0 : 12,
            rotate: prefersReduced ? 0 : 8,
            scale: 0.92,
          }}
          animate={{
            opacity: 1,
            x: 0,
            y: 0,
            rotate: prefersReduced ? 0 : 3.5,
            scale: 1,
          }}
          exit={{
            opacity: 0,
            x: prefersReduced ? 0 : 28,
            rotate: prefersReduced ? 0 : 7,
            scale: 0.92,
          }}
          transition={CARD_BOUNDS_SPRING}
          className="pointer-events-auto absolute right-2.5 top-1/2 z-[450] w-[176px] -translate-y-1/2 sm:right-4 sm:w-[206px]"
        >
          <div className="relative">
            {/* Small accessible close/hide control */}
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                triggerGymHaptic('tap');
                onClose();
              }}
              aria-label="Hide route card overlay"
              className="absolute -right-2 -top-2 z-20 flex h-7 w-7 items-center justify-center rounded-full bg-slate-900/90 text-white shadow-lg ring-2 ring-white/80 transition hover:bg-slate-800 dark:bg-white dark:text-slate-900 dark:ring-slate-900"
            >
              <X className="h-3.5 w-3.5" />
            </button>

            {/* Tappable card body expands into straight-on full preview */}
            <motion.button
              type="button"
              whileTap={prefersReduced ? undefined : { scale: 0.97 }}
              transition={TACTILE_SPRING}
              onClick={() => {
                triggerGymHaptic('tap');
                onExpand();
              }}
              aria-label="Expand route summary card to share or download"
              className="group block w-full text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2 rounded-[22px]"
            >
              <div className="rounded-[22px] shadow-[0_22px_48px_-10px_rgba(15,23,42,0.52)]">
                <TrailStoryCardFace
                  data={data}
                  variant={variant}
                  privacyTrim={privacyTrim}
                  size="compact"
                />
              </div>

              {/* Subtle expand pill cue */}
              <div className="mt-1.5 flex items-center justify-center gap-1 rounded-full bg-slate-950/75 px-2.5 py-1 text-[10px] font-semibold text-white backdrop-blur-md">
                <Maximize2 className="h-2.5 w-2.5" />
                <span>
                  {data.isFinished
                    ? 'Tap to share & shuffle'
                    : data.isPlannedPreview
                      ? 'Tap to preview & shuffle'
                      : 'Tap to preview card'}
                </span>
              </div>
            </motion.button>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};

/* ============================================================================
 * CANVAS PNG EXPORT (1080 × 1350 Straight-On Story Card — All 4 Gymie Variants)
 * ============================================================================ */

function roundRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

export function renderTrailCardToCanvas(
  data: TrailCardData,
  variant: ShareCardVariantId,
  privacyTrim: boolean,
): HTMLCanvasElement {
  const W = 1080;
  const H = 1350;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  const actMeta = getActivityMeta(data.activityType);
  const isCycling = data.activityType === 'Cycle';

  // Background fill per variant
  if (variant === 'royal') {
    const grad = ctx.createLinearGradient(0, 0, W, H);
    grad.addColorStop(0, '#2563EB');
    grad.addColorStop(0.55, '#1D4ED8');
    grad.addColorStop(1, '#1E3A8A');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);
  } else if (variant === 'midnight') {
    const grad = ctx.createLinearGradient(0, 0, W, H);
    grad.addColorStop(0, '#0F172A');
    grad.addColorStop(0.6, '#111827');
    grad.addColorStop(1, '#1E293B');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);
  } else {
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, W, H);
  }

  // Editorial top header band
  if (variant === 'editorial') {
    const band = ctx.createLinearGradient(0, 0, W, 250);
    band.addColorStop(0, '#2563EB');
    band.addColorStop(1, '#1D4ED8');
    ctx.fillStyle = band;
    ctx.fillRect(0, 0, W, 255);
  }

  const isDarkFace = variant === 'royal' || variant === 'midnight';
  const headerDark = isDarkFace || variant === 'editorial';

  const dateColor =
    variant === 'royal' || variant === 'editorial'
      ? 'rgba(219, 234, 254, 0.9)'
      : variant === 'midnight'
        ? '#94A3B8'
        : '#64748B';
  const titleColor = headerDark ? '#FFFFFF' : '#0F172A';
  const strokeColor =
    variant === 'royal'
      ? '#FFFFFF'
      : variant === 'midnight'
        ? '#60A5FA'
        : variant === 'editorial'
          ? '#1D4ED8'
          : '#2563EB';
  const primaryText = isDarkFace ? '#FFFFFF' : '#0F172A';
  const secondaryText =
    variant === 'royal'
      ? 'rgba(219, 234, 254, 0.85)'
      : variant === 'midnight'
        ? '#94A3B8'
        : '#64748B';
  const accentText =
    variant === 'royal' ? '#BFDBFE' : variant === 'midnight' ? '#60A5FA' : '#2563EB';
  const dividerColor =
    variant === 'royal'
      ? 'rgba(255,255,255,0.18)'
      : variant === 'midnight'
        ? 'rgba(148,163,184,0.22)'
        : '#E2E8F0';

  // Top date & activity title
  ctx.fillStyle = dateColor;
  ctx.font = '700 32px Inter, -apple-system, BlinkMacSystemFont, sans-serif';
  ctx.fillText(data.dateLabel, 84, 114);

  ctx.fillStyle = titleColor;
  ctx.font = '800 58px Inter, -apple-system, BlinkMacSystemFont, sans-serif';
  const safeTitle = data.title.length > 26 ? `${data.title.slice(0, 25)}…` : data.title;
  ctx.fillText(safeTitle, 84, 188);

  // Route silhouette box
  const traceX = 84;
  const traceY = variant === 'editorial' ? 300 : 255;
  const traceW = W - 168;
  const traceH = 470;

  const rawPoints =
    data.points.length >= 2 && privacyTrim ? trimPrivateRouteEnds(data.points) : data.points;
  const normalized = normalizeTraceToSvg(rawPoints, traceW, traceH, 36);

  if (normalized.length >= 2) {
    ctx.save();
    ctx.translate(traceX, traceY);
    ctx.beginPath();
    normalized.forEach(([px, py], idx) => {
      if (idx === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    });
    ctx.strokeStyle = strokeColor;
    ctx.lineWidth = 14;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.stroke();

    // Start ring
    const [sx, sy] = normalized[0];
    ctx.beginPath();
    ctx.arc(sx, sy, 16, 0, Math.PI * 2);
    ctx.fillStyle = variant === 'royal' ? '#1D4ED8' : variant === 'midnight' ? '#0F172A' : '#FFFFFF';
    ctx.fill();
    ctx.lineWidth = 9;
    ctx.strokeStyle = strokeColor;
    ctx.stroke();

    // End dot
    const [ex, ey] = normalized[normalized.length - 1];
    ctx.beginPath();
    ctx.arc(ex, ey, 16, 0, Math.PI * 2);
    ctx.fillStyle = variant === 'editorial' ? '#0F172A' : strokeColor;
    ctx.fill();
    ctx.restore();
  } else {
    roundRectPath(ctx, traceX, traceY + 80, traceW, 280, 32);
    ctx.fillStyle = isDarkFace ? 'rgba(255,255,255,0.08)' : '#F8FAFC';
    ctx.fill();
    ctx.strokeStyle = dividerColor;
    ctx.lineWidth = 3;
    ctx.stroke();

    ctx.fillStyle = secondaryText;
    ctx.font = '700 34px Inter, -apple-system, BlinkMacSystemFont, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('Route hidden or unavailable', W / 2, traceY + 230);
    ctx.textAlign = 'left';
  }

  // Dominant distance readout
  const distY = 935;
  ctx.fillStyle = primaryText;
  ctx.font = '900 176px Inter, -apple-system, BlinkMacSystemFont, sans-serif';
  const distStr = data.distanceKm.toFixed(2);
  ctx.fillText(distStr, 84, distY);
  const distWidth = ctx.measureText(distStr).width;

  ctx.fillStyle = accentText;
  ctx.font = '800 62px Inter, -apple-system, BlinkMacSystemFont, sans-serif';
  ctx.fillText('km', 84 + distWidth + 18, distY - 6);

  ctx.fillStyle = accentText;
  ctx.font = '800 34px Inter, -apple-system, BlinkMacSystemFont, sans-serif';
  ctx.fillText(actMeta.shortTag, 88, distY + 56);

  // Divider above bottom 3-stat row
  ctx.strokeStyle = dividerColor;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(84, 1038);
  ctx.lineTo(W - 84, 1038);
  ctx.stroke();

  // Bottom 3 stats
  const colW = (W - 168) / 3;
  const stats = [
    {
      value: formatMovingClock(data.movingSeconds),
      label: 'MOVING TIME',
    },
    {
      value: data.avgPaceOrSpeed
        ? `${data.avgPaceOrSpeed} ${isCycling ? 'km/h' : '/km'}`
        : '-',
      label: isCycling ? 'AVG SPEED' : 'AVG PACE',
    },
    {
      value:
        data.elevationGainM !== null ? `${data.elevationGainM.toLocaleString('en-GB')} m` : '-',
      label: 'ELEVATION GAIN',
    },
  ];

  stats.forEach((st, idx) => {
    const x = 84 + idx * colW;
    ctx.fillStyle = primaryText;
    ctx.font = '800 50px Inter, -apple-system, BlinkMacSystemFont, sans-serif';
    ctx.fillText(st.value, x, 1118);

    ctx.fillStyle = secondaryText;
    ctx.font = '700 26px Inter, -apple-system, BlinkMacSystemFont, sans-serif';
    ctx.fillText(st.label, x, 1160);
  });

  // Footer
  ctx.fillStyle = variant === 'royal' || variant === 'midnight' ? '#FFFFFF' : '#2563EB';
  ctx.font = '900 42px Inter, -apple-system, BlinkMacSystemFont, sans-serif';
  ctx.fillText('GYMIE', 84, 1272);

  ctx.fillStyle = secondaryText;
  ctx.font = '700 30px Inter, -apple-system, BlinkMacSystemFont, sans-serif';
  ctx.textAlign = 'right';
  const footerRight = `${actMeta.noun.toLowerCase()} · GPS${privacyTrim && data.points.length >= 6 ? ' · private ends' : ''}`;
  ctx.fillText(footerRight, W - 84, 1272);
  ctx.textAlign = 'left';

  return canvas;
}

/* ============================================================================
 * EXPANDED STRAIGHT-ON SHARE & SHUFFLE MODAL (Visual Reference 02 — tenax-8)
 * ============================================================================ */

interface TrailShareCardModalProps {
  open: boolean;
  data: TrailCardData | null;
  variant: ShareCardVariantId;
  onChangeVariant: (next: ShareCardVariantId) => void;
  privacyTrim: boolean;
  onTogglePrivacyTrim: () => void;
  onClose: () => void;
}

export const TrailShareCardModal: React.FC<TrailShareCardModalProps> = ({
  open,
  data: rawData,
  variant,
  onChangeVariant,
  privacyTrim,
  onTogglePrivacyTrim,
  onClose,
}) => {
  const prefersReduced = useReducedMotion();
  const [exportStatus, setExportStatus] = useState<string | null>(null);
  const [hideTrace,setHideTrace]=useState(true);
  const [showDate,setShowDate]=useState(false);
  React.useEffect(()=>{if(!open){setHideTrace(true);setShowDate(false)}},[open]);
  const data=rawData?{...rawData,title:privacyTrim||hideTrace?rawData.activityType:rawData.title,dateLabel:showDate?rawData.dateLabel:'GYMIE',points:hideTrace?[]:rawData.points}:null;
  const [shuffleSpinCount, setShuffleSpinCount] = useState(0);

  const variantIndex = GYMIE_SHARE_CARD_VARIANTS.findIndex((v) => v.id === variant);
  const prevVariant =
    GYMIE_SHARE_CARD_VARIANTS[
      (variantIndex - 1 + GYMIE_SHARE_CARD_VARIANTS.length) % GYMIE_SHARE_CARD_VARIANTS.length
    ];
  const nextVariant =
    GYMIE_SHARE_CARD_VARIANTS[(variantIndex + 1) % GYMIE_SHARE_CARD_VARIANTS.length];
  const currentVariantDef =
    GYMIE_SHARE_CARD_VARIANTS[variantIndex] ?? GYMIE_SHARE_CARD_VARIANTS[0];

  const handleShuffle = () => {
    triggerGymHaptic('tap');
    setShuffleSpinCount((c) => c + 1);
    onChangeVariant(getNextCardVariantId(variant));
  };

  const handleDownloadPng = () => {
    if (!data) return;
    triggerGymHaptic('finish');
    const canvas = renderTrailCardToCanvas(data, variant, privacyTrim);
    const link = document.createElement('a');
    const slug = data.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
    link.download = `gymie-${slug || 'route'}-${variant}.png`;
    link.href = canvas.toDataURL('image/png');
    link.click();
    setExportStatus('Saved straight-on PNG card');
    window.setTimeout(() => setExportStatus(null), 2600);
  };

  const handleShareCard = async () => {
    if (!data) return;
    triggerGymHaptic('tap');
    const canvas = renderTrailCardToCanvas(data, variant, privacyTrim);
    const actMeta = getActivityMeta(data.activityType);
    const shareText = `${data.title} — ${data.distanceKm.toFixed(2)} km in ${formatMovingClock(
      data.movingSeconds,
    )} (${actMeta.label} on Gymie)`;

    try {
      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob((b) => resolve(b), 'image/png'),
      );
      if (blob && typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
        const file = new File([blob], `gymie-${actMeta.noun.toLowerCase()}-card.png`, {
          type: 'image/png',
        });
        const canShareFiles =
          typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] });
        if (canShareFiles) {
          await navigator.share({
            title: `${data.title} · Gymie`,
            text: shareText,
            files: [file],
          });
          setExportStatus('Card shared');
          window.setTimeout(() => setExportStatus(null), 2400);
          return;
        }
        await navigator.share({
          title: `${data.title} · Gymie`,
          text: shareText,
        });
        setExportStatus('Summary shared');
        window.setTimeout(() => setExportStatus(null), 2400);
        return;
      }
      // Graceful fallback when Web Share API is unavailable (e.g. desktop browser)
      handleDownloadPng();
    } catch (err) {
      if ((err as Error)?.name !== 'AbortError') {
        handleDownloadPng();
      }
    }
  };

  return (
    <AnimatePresence>
      {open && data && (
        <motion.div
          key="trail-share-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={SHEET_BACKDROP_TRANSITION}
          role="dialog"
          aria-modal="true"
          aria-label="Route story card preview and share"
          onClick={(e) => {
            if (e.target === e.currentTarget) onClose();
          }}
          className="fixed inset-0 z-[600] flex items-end justify-center bg-slate-950/65 p-0 backdrop-blur-md sm:items-center sm:p-4"
        >
          <motion.div
            key="trail-share-panel"
            data-testid="trail-share-card-modal"
            initial={{ opacity: 0, y: 48, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 42, scale: 0.96 }}
            transition={SHEET_SPRING_TRANSITION}
            className="relative max-h-[94vh] w-full max-w-md overflow-y-auto rounded-t-[32px] bg-slate-50 px-5 pb-[calc(env(safe-area-inset-bottom,0px)+20px)] pt-5 text-slate-900 shadow-2xl dark:bg-slate-950 dark:text-white sm:rounded-[32px]"
          >
            {/* Modal header */}
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-blue-600 dark:text-blue-400">
                  {data.isFinished
                    ? 'Session Complete'
                    : data.isPlannedPreview
                      ? 'Route Preview Card'
                      : 'Live Route Card'}
                </p>
                <h3 className="mt-0.5 text-xl font-extrabold tracking-tight">
                  Finish, share your card
                </h3>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close card preview"
                className="flex h-10 w-10 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-700 transition hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Layered visual stack (tenax-8.webp reference): two flanking tilted previews behind a straight, crisp foreground card */}
            <div className="relative mx-auto my-5 flex items-center justify-center py-2">
              {/* Left flanking card */}
              <motion.button
                type="button"
                aria-label={`Switch to ${prevVariant.name} card`}
                onClick={() => {
                  triggerGymHaptic('tap');
                  onChangeVariant(prevVariant.id);
                }}
                animate={{
                  rotate: prefersReduced ? 0 : -6.5,
                  x: -44,
                  y: 6,
                  scale: 0.88,
                }}
                transition={CARD_BOUNDS_SPRING}
                className="pointer-events-auto absolute z-0 w-[238px] opacity-85 shadow-lg focus:outline-none sm:w-[252px]"
              >
                <TrailStoryCardFace
                  data={data}
                  variant={prevVariant.id}
                  privacyTrim={privacyTrim}
                  size="full"
                />
              </motion.button>

              {/* Right flanking card */}
              <motion.button
                type="button"
                aria-label={`Switch to ${nextVariant.name} card`}
                onClick={() => {
                  triggerGymHaptic('tap');
                  onChangeVariant(nextVariant.id);
                }}
                animate={{
                  rotate: prefersReduced ? 0 : 6.5,
                  x: 44,
                  y: 6,
                  scale: 0.88,
                }}
                transition={CARD_BOUNDS_SPRING}
                className="pointer-events-auto absolute z-0 w-[238px] opacity-85 shadow-lg focus:outline-none sm:w-[252px]"
              >
                <TrailStoryCardFace
                  data={data}
                  variant={nextVariant.id}
                  privacyTrim={privacyTrim}
                  size="full"
                />
              </motion.button>

              {/* Straight-on primary foreground card (identical stats & route across shuffles) */}
              <div className="relative z-10 w-[264px] sm:w-[282px]">
                <AnimatePresence mode="wait" initial={false}>
                  <motion.div
                    key={variant}
                    initial={{
                      opacity: 0,
                      y: prefersReduced ? 0 : 12,
                      scale: 0.96,
                    }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{
                      opacity: 0,
                      y: prefersReduced ? 0 : -10,
                      scale: 0.96,
                    }}
                    transition={CARD_BOUNDS_SPRING}
                    className="rounded-[28px] shadow-[0_24px_60px_-14px_rgba(15,23,42,0.45)]"
                  >
                    <TrailStoryCardFace
                      data={data}
                      variant={variant}
                      privacyTrim={privacyTrim}
                      size="full"
                    />
                  </motion.div>
                </AnimatePresence>
              </div>
            </div>

            {/* Shuffle pill control matching reference 02 */}
            <motion.button
              type="button"
              data-testid="shuffle-route-card-btn"
              whileTap={prefersReduced ? undefined : { scale: 0.98 }}
              transition={TACTILE_SPRING}
              onClick={handleShuffle}
              className="flex w-full items-center justify-between gap-3 rounded-full bg-slate-900 px-4 py-3.5 text-left text-white shadow-md transition hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-500"
            >
              <span className="flex items-center gap-3">
                <motion.span
                  animate={{ rotate: prefersReduced ? 0 : shuffleSpinCount * 180 }}
                  transition={TACTILE_SPRING}
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white text-slate-900 dark:text-blue-700"
                >
                  <Shuffle className="h-4 w-4" />
                </motion.span>
                <span className="text-xs leading-snug">
                  <span className="block font-bold">
                    Shuffle: same session, new card
                  </span>
                  <span className="text-slate-300 dark:text-blue-100">
                    Style {variantIndex + 1}/{GYMIE_SHARE_CARD_VARIANTS.length} ·{' '}
                    {currentVariantDef.name}
                  </span>
                </span>
              </span>
              <span className="shrink-0 rounded-full bg-white/15 px-2.5 py-1 text-[11px] font-bold">
                Next
              </span>
            </motion.button>

            <div className="flex flex-wrap gap-x-3 text-sm font-semibold">
              <label className="flex gap-2 items-center min-h-11"><input type="checkbox" checked={!hideTrace} onChange={()=>setHideTrace(v=>!v)}/> Include route shape</label>
              <label className="flex gap-2 items-center min-h-11"><input type="checkbox" checked={showDate} onChange={()=>setShowDate(v=>!v)}/> Include date</label>
            </div>
            {/* Privacy toggle — ON by default */}
            <div className="mt-3 flex items-center justify-between rounded-2xl border border-slate-200 bg-white px-4 py-3 dark:border-slate-800 dark:bg-slate-900">
              <div className="flex items-center gap-2.5 pr-3">
                {privacyTrim ? (
                  <Lock className="h-4 w-4 shrink-0 text-blue-600 dark:text-blue-400" />
                ) : (
                  <Unlock className="h-4 w-4 shrink-0 text-slate-400" />
                )}
                <div>
                  <p className="text-xs font-bold text-slate-900 dark:text-white">
                    Hide start &amp; finish locations
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Trims ends and hides the title. A route shape can still reveal location.
                  </p>
                </div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={privacyTrim}
                aria-label="Hide start and finish locations"
                onClick={() => {
                  triggerGymHaptic('tap');
                  onTogglePrivacyTrim();
                }}
                className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-colors ${
                  privacyTrim ? 'bg-blue-600' : 'bg-slate-300 dark:bg-slate-700'
                }`}
              >
                <span
                  className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform ${
                    privacyTrim ? 'translate-x-6' : 'translate-x-1'
                  }`}
                />
              </button>
            </div>

            {/* Explicit Download PNG & Share buttons */}
            <div className="mt-4 grid grid-cols-2 gap-3">
              <button
                type="button"
                data-testid="download-route-card-png"
                onClick={handleDownloadPng}
                className="flex min-h-[52px] items-center justify-center gap-2 rounded-full bg-blue-600 px-4 text-sm font-bold text-white shadow-sm transition hover:bg-blue-700 active:scale-[0.98]"
              >
                <Download className="h-4 w-4" />
                <span>Download PNG</span>
              </button>
              <button
                type="button"
                data-testid="share-route-card-btn"
                onClick={handleShareCard}
                className="flex min-h-[52px] items-center justify-center gap-2 rounded-full border-2 border-slate-300 bg-white px-4 text-sm font-bold text-slate-900 transition hover:bg-slate-100 active:scale-[0.98] dark:border-slate-700 dark:bg-slate-900 dark:text-white dark:hover:bg-slate-800"
              >
                <Share2 className="h-4 w-4" />
                <span>Share Card</span>
              </button>
            </div>

            {exportStatus && (
              <p className="mt-2.5 flex items-center justify-center gap-1.5 text-center text-xs font-semibold text-blue-600 dark:text-blue-400">
                <Check className="h-3.5 w-3.5" />
                <span>{exportStatus}</span>
              </p>
            )}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
