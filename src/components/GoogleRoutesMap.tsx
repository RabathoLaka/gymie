/// <reference types="google.maps" />
// Uses the Maps JavaScript API with local route geometry and the marker library.
import React, { useEffect, useMemo, useRef } from 'react';
import {
  APILoadingStatus,
  AdvancedMarker,
  Map as GoogleMap,
  useApiLoadingStatus,
  useMap,
} from '@vis.gl/react-google-maps';
import { RecordedMap } from './RecordedMap';
import type { ThemeMode } from '../types/gymie';

export type GoogleMapLayerMode = 'clean' | 'terrain' | 'satellite';

export interface LatLngPoint {
  lat: number;
  lng: number;
}

interface GoogleRoutesMapProps {
  center: LatLngPoint;
  theme: ThemeMode;
  mapLayer: GoogleMapLayerMode;
  /** Selected saved hiking trail reference path */
  guidePath: [number, number][];
  /** Live recorded GPS path (or finished session path) */
  liveTracePath: [number, number][];
  /** Live user GPS coordinates (renders crisp blue location dot) */
  userLocation: LatLngPoint | null;
  /** Whether an active GPS tracking session is running/paused */
  activeSession: boolean;
  /** Whether actively tracking (pans camera along userLocation while moving) */
  tracking: boolean;
  /** Increment to pan/focus camera on userLocation or active trailhead */
  focusNonce: number;
}

function mapLayerToTypeId(layer: GoogleMapLayerMode): 'roadmap' | 'terrain' | 'hybrid' {
  if (layer === 'terrain') return 'terrain';
  if (layer === 'satellite') return 'hybrid';
  return 'roadmap';
}

/* ============================================================================
 * INNER MAP OVERLAY CONTROLLER (Client-side Polylines, AdvancedMarkers, Camera)
 * Runs 100% inside the loaded Maps JavaScript API map instance (0 extra API calls).
 * ============================================================================ */

const MapOverlaysController: React.FC<GoogleRoutesMapProps> = ({
  center,
  theme,
  mapLayer,
  guidePath,
  liveTracePath,
  userLocation,
  activeSession,
  tracking,
  focusNonce,
}) => {
  const map = useMap();

  const isDarkMap = theme === 'dark' || mapLayer === 'satellite';
  const primaryTraceColor = isDarkMap ? '#FFFFFF' : '#2563EB';
  const guideStrokeColor = isDarkMap ? '#94A3B8' : '#2563EB';

  // Imperative Polylines stored strictly in useRef (never useState)
  const guidePolylineRef = useRef<google.maps.Polyline | null>(null);
  const livePolylineRef = useRef<google.maps.Polyline | null>(null);

  // 1. Render saved hiking trail guide polyline
  const guideKey = useMemo(
    () =>
      guidePath.length >= 2
        ? `${guidePath.length}:${guidePath[0][0].toFixed(4)},${guidePath[0][1].toFixed(4)}:${guidePath[guidePath.length - 1][0].toFixed(4)}`
        : '',
    [guidePath],
  );

  useEffect(() => {
    if (!map) return;

    if (guidePolylineRef.current) {
      guidePolylineRef.current.setMap(null);
      guidePolylineRef.current = null;
    }

    if (guidePath.length < 2) return;

    const pathLiterals = guidePath.map(([lat, lng]) => ({ lat, lng }));
    const poly = new google.maps.Polyline({
      path: pathLiterals,
      strokeColor: activeSession ? guideStrokeColor : primaryTraceColor,
      strokeOpacity: activeSession ? 0.45 : 0.92,
      strokeWeight: activeSession ? 3.5 : 4.5,
      geodesic: true,
      map,
    });
    guidePolylineRef.current = poly;

    if (!activeSession) {
      const bounds = new google.maps.LatLngBounds();
      for (const pt of pathLiterals) bounds.extend(pt);
      map.fitBounds(bounds, { top: 36, right: 170, bottom: 36, left: 40 });
    }

    return () => {
      poly.setMap(null);
      if (guidePolylineRef.current === poly) {
        guidePolylineRef.current = null;
      }
    };
  }, [map, guideKey, guidePath, activeSession, guideStrokeColor, primaryTraceColor]);

  // 2. Render live recorded GPS trace (or completed route silhouette)
  useEffect(() => {
    if (!map) return;

    if (livePolylineRef.current) {
      livePolylineRef.current.setMap(null);
      livePolylineRef.current = null;
    }

    if (liveTracePath.length < 2) return;

    const pathLiterals = liveTracePath.map(([lat, lng]) => ({ lat, lng }));
    const poly = new google.maps.Polyline({
      path: pathLiterals,
      strokeColor: primaryTraceColor,
      strokeOpacity: 0.98,
      strokeWeight: 5,
      geodesic: true,
      zIndex: 20,
      map,
    });
    livePolylineRef.current = poly;

    return () => {
      poly.setMap(null);
      if (livePolylineRef.current === poly) {
        livePolylineRef.current = null;
      }
    };
  }, [map, liveTracePath, primaryTraceColor]);

  // 3. Follow live GPS user location while actively tracking
  const userLat = userLocation?.lat ?? null;
  const userLng = userLocation?.lng ?? null;

  useEffect(() => {
    if (!map || !tracking || userLat === null || userLng === null) return;
    map.panTo({ lat: userLat, lng: userLng });
  }, [map, tracking, userLat, userLng]);

  // 4. Explicit camera recenter when user taps Locate Me
  useEffect(() => {
    if (!map || focusNonce === 0) return;
    if (userLat !== null && userLng !== null) {
      map.panTo({ lat: userLat, lng: userLng });
      map.setZoom(15);
    } else {
      map.panTo({ lat: center.lat, lng: center.lng });
      map.setZoom(14);
    }
  }, [map, focusNonce, userLat, userLng, center.lat, center.lng]);

  // Cleanup all imperative polylines on unmount
  useEffect(() => {
    return () => {
      if (guidePolylineRef.current) guidePolylineRef.current.setMap(null);
      if (livePolylineRef.current) livePolylineRef.current.setMap(null);
    };
  }, []);

  // Determine start & end marker positions
  const activePath = liveTracePath.length >= 2 ? liveTracePath : guidePath;
  const startCoord = activePath[0] ? { lat: activePath[0][0], lng: activePath[0][1] } : null;
  const endCoord =
    !tracking && activePath.length >= 2
      ? { lat: activePath[activePath.length - 1][0], lng: activePath[activePath.length - 1][1] }
      : null;

  return (
    <>
      {/* Start ring AdvancedMarker */}
      {startCoord && (
        <AdvancedMarker position={startCoord} title="Route start" zIndex={25}>
          <div
            className={`h-3.5 w-3.5 rounded-full border-[3px] shadow-md ${
              isDarkMap ? 'border-white bg-slate-950' : 'border-blue-600 bg-white'
            }`}
          />
        </AdvancedMarker>
      )}

      {/* End dot AdvancedMarker */}
      {endCoord && (
        <AdvancedMarker position={endCoord} title="Route finish" zIndex={26}>
          <div className="h-3.5 w-3.5 rounded-full border-2 border-white bg-blue-600 shadow-md" />
        </AdvancedMarker>
      )}

      {/* Live GPS blue dot with white ring (Visual Reference 01) */}
      {userLocation && (
        <AdvancedMarker position={userLocation} title="Your GPS location" zIndex={40}>
          <div className="relative flex items-center justify-center">
            <span className="absolute h-7 w-7 rounded-full bg-blue-500/30" />
            <span className="relative h-4 w-4 rounded-full border-[3px] border-white bg-blue-600 shadow-[0_2px_10px_rgba(37,99,235,0.65)]" />
          </div>
        </AdvancedMarker>
      )}
    </>
  );
};

/* ============================================================================
 * EXPORTED GOOGLE ROUTES MAP COMPONENT (Maps JavaScript API Only)
 * ============================================================================ */

export const GoogleRoutesMap: React.FC<GoogleRoutesMapProps> = (props) => {
  const apiStatus = useApiLoadingStatus();
  const hasApiKey = Boolean(import.meta.env.VITE_GOOGLE_MAPS_API_KEY);
  const mapTypeId = mapLayerToTypeId(props.mapLayer);
  const colorScheme = props.theme === 'dark' ? 'DARK' : 'LIGHT';

  if (!hasApiKey || apiStatus===APILoadingStatus.FAILED || apiStatus===APILoadingStatus.AUTH_FAILURE) {
    return <RecordedMap {...props} online={navigator.onLine}/>;
  }

  return (
    <div className="relative h-full w-full">
      <GoogleMap
        defaultCenter={props.center}
        defaultZoom={14}
        mapId="DEMO_MAP_ID"
        colorScheme={colorScheme}
        mapTypeId={mapTypeId}
        gestureHandling="greedy"
        disableDefaultUI={true}
        clickableIcons={false}
        internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
        className="h-full w-full"
      >
        <MapOverlaysController {...props} />
      </GoogleMap>
    </div>
  );
};
