import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  FiChevronDown,
  FiChevronUp,
  FiClock,
  FiCompass,
  FiFlag,
  FiList,
  FiMap,
  FiMapPin,
  FiMaximize2,
  FiNavigation,
  FiRefreshCw,
  FiX
} from "react-icons/fi";
import { calculateDistanceKm, fetchRoadRoute } from "../../../utils/geoUtils.js";
import { attendanceApi } from "../attendanceApi.js";

// Lightweight Leaflet Icons without heavy stacked box-shadows
const createPinIcon = (color, text, size = 28, anchorOffset = [0, 0]) => {
  const half = Math.round(size / 2);
  return L.divIcon({
    className: "custom-leaflet-marker",
    html: `
      <div style="
        background: ${color};
        color: #ffffff;
        border: 2px solid #ffffff;
        box-shadow: 0 2px 6px rgba(15, 23, 42, 0.35);
        border-radius: 9999px;
        width: ${size}px;
        height: ${size}px;
        display: flex;
        align-items: center;
        justify-content: center;
        font-family: system-ui, -apple-system, sans-serif;
        font-weight: 700;
        font-size: ${size <= 22 ? 10 : 12}px;
        line-height: 1;
        user-select: none;
      ">
        ${text}
      </div>
    `,
    iconSize: [size, size],
    iconAnchor: [half + anchorOffset[0], half + anchorOffset[1]],
    popupAnchor: [0, -(half + 4)],
  });
};

const createStopBadgeIcon = (stopNumber, isStay = false) =>
  createPinIcon(isStay ? "#4f46e5" : "#2563eb", String(stopNumber), isStay ? 24 : 20);

const formatDurationShort = (ms) => {
  if (!ms || ms < 60000) return "< 1m";
  const totalMins = Math.round(ms / 60000);
  const hrs = Math.floor(totalMins / 60);
  const mins = totalMins % 60;
  if (hrs > 0) return mins > 0 ? `${hrs}h ${mins}m` : `${hrs}h`;
  return `${mins}m`;
};

const parsePointTimeMs = (value) => {
  if (!value) return null;
  const cleanStr = typeof value === "string" ? value.replace(" ", "T") : value;
  const ts = new Date(cleanStr).getTime();
  if (!Number.isNaN(ts)) return ts;
  const fallbackTs = new Date(value).getTime();
  return Number.isNaN(fallbackTs) ? null : fallbackTs;
};

// Group dense/stationary GPS pings (within 25m) into clean traceable journey stops
const buildTraceableJourney = (rawPoints = [], startCoords = null, endCoords = null) => {
  const validPoints = rawPoints
    .map((p, idx) => {
      const lat = Number(p.latitude ?? p.lat);
      const lng = Number(p.longitude ?? p.lng);
      if (!Number.isFinite(lat) || !Number.isFinite(lng) || (lat === 0 && lng === 0)) {
        return null;
      }
      const recordedAt = p.recordedAt || p.recorded_at || null;
      return {
        ...p,
        _idx: idx,
        lat,
        lng,
        recordedAt,
        timeMs: parsePointTimeMs(recordedAt),
        locationName: p.locationName || p.location_name || null,
      };
    })
    .filter(Boolean);

  const stops = [];
  const STOP_RADIUS_KM = 0.025; // 25 meters

  for (const pt of validPoints) {
    const currentStop = stops[stops.length - 1];
    if (currentStop) {
      const distFromAnchor = calculateDistanceKm(
        currentStop.lat,
        currentStop.lng,
        pt.lat,
        pt.lng
      );

      if (distFromAnchor <= STOP_RADIUS_KM) {
        currentStop.pingCount += 1;
        currentStop.toTime = pt.recordedAt || currentStop.toTime;
        currentStop.toTimeMs = pt.timeMs ?? currentStop.toTimeMs;
        if (pt.locationName && !currentStop.locationName) {
          currentStop.locationName = pt.locationName;
        }
        if (pt.accuracy != null) currentStop.accuracy = pt.accuracy;
        if (pt.speed != null) currentStop.speed = pt.speed;
        continue;
      }
    }

    const prevStop = stops[stops.length - 1];
    const distFromPrevKm = prevStop
      ? calculateDistanceKm(prevStop.lat, prevStop.lng, pt.lat, pt.lng)
      : startCoords
      ? calculateDistanceKm(startCoords[0], startCoords[1], pt.lat, pt.lng)
      : 0;

    stops.push({
      id: pt.id || `stop-${stops.length + 1}`,
      stopNumber: stops.length + 1,
      lat: pt.lat,
      lng: pt.lng,
      fromTime: pt.recordedAt,
      toTime: pt.recordedAt,
      fromTimeMs: pt.timeMs,
      toTimeMs: pt.timeMs,
      pingCount: 1,
      distanceFromPrevKm: Number(distFromPrevKm.toFixed(3)),
      locationName: pt.locationName,
      accuracy: pt.accuracy,
      speed: pt.speed,
    });
  }

  const enrichedStops = stops.map((s) => {
    const durationMs =
      s.fromTimeMs != null && s.toTimeMs != null
        ? Math.max(0, s.toTimeMs - s.fromTimeMs)
        : 0;
    const isStationary = s.pingCount > 1 || durationMs >= 2 * 60 * 1000;
    return {
      ...s,
      durationMs,
      durationLabel: formatDurationShort(durationMs),
      isStationary,
    };
  });

  // Build smoothed trail coordinates (dedupe points < 5m apart to avoid jagged blobs)
  const trailCoords = [];
  const pushCoord = (lat, lng, minStepKm = 0.005) => {
    const last = trailCoords[trailCoords.length - 1];
    if (!last || calculateDistanceKm(last[0], last[1], lat, lng) >= minStepKm) {
      trailCoords.push([lat, lng]);
    }
  };

  if (startCoords) pushCoord(startCoords[0], startCoords[1], 0);
  validPoints.forEach((pt) => pushCoord(pt.lat, pt.lng, 0.005));
  if (endCoords) pushCoord(endCoords[0], endCoords[1], 0.005);

  return { stops: enrichedStops, trailCoords };
};

export default function RouteMapModal({ attendanceId, onClose }) {
  const mapContainerRef = useRef(null);
  const mapInstanceRef = useRef(null);
  const routeLayerGroupRef = useRef(null);
  const polylineRef = useRef(null);
  const glowPolylineRef = useRef(null);
  const stopMarkersRef = useRef(new Map());
  const hasFittedBoundsRef = useRef(false);
  const lastAttendanceIdRef = useRef(attendanceId);

  const [loading, setLoading] = useState(true);
  const [routeData, setRouteData] = useState(null);
  const [activeView, setActiveView] = useState("map"); // "map" | "timeline"
  const [travelMode, setTravelMode] = useState("exact"); // "exact" | "road"
  const [showStats, setShowStats] = useState(true);
  const [showRawTimeline, setShowRawTimeline] = useState(false);
  const [routeStats, setRouteStats] = useState({
    roadDistanceKm: 0,
    isRoadRoute: false,
    calculating: false,
  });

  // Reset fitted bounds flag if attendanceId changes
  if (lastAttendanceIdRef.current !== attendanceId) {
    lastAttendanceIdRef.current = attendanceId;
    hasFittedBoundsRef.current = false;
  }

  // Close on Escape key press
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === "Escape") {
        onClose?.();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  const safeFormatTime = (d) => {
    if (!d) return "-";
    try {
      const cleanStr = typeof d === "string" ? d.replace(" ", "T") : d;
      const parsed = new Date(cleanStr);
      if (isNaN(parsed.getTime())) {
        const dOnly = new Date(d);
        if (!isNaN(dOnly.getTime())) {
          return dOnly.toLocaleTimeString("en-US", {
            hour: "2-digit",
            minute: "2-digit",
            hour12: true,
          });
        }
        return String(d);
      }
      return parsed.toLocaleTimeString("en-US", {
        hour: "2-digit",
        minute: "2-digit",
        hour12: true,
      });
    } catch {
      return String(d);
    }
  };

  const fetchRoute = useCallback(async (silent = false) => {
    if (!attendanceId) return;
    if (!silent) setLoading(true);
    try {
      const res = await attendanceApi.getRoute(attendanceId);
      const raw = res?.data?.data || res?.data || res;
      const payload = raw?.attendance ? raw : raw?.data ? raw.data : raw;
      setRouteData(payload);
    } catch (error) {
      console.error("Failed to load route data:", error);
    } finally {
      if (!silent) setLoading(false);
    }
  }, [attendanceId]);

  useEffect(() => {
    fetchRoute();
  }, [fetchRoute]);

  // Live Auto-Refresh (every 5 seconds) if attendance is IN_PROGRESS
  useEffect(() => {
    if (!routeData?.attendance || routeData.attendance.status !== "IN_PROGRESS") return;

    const interval = setInterval(() => {
      fetchRoute(true);
    }, 5000);

    return () => clearInterval(interval);
  }, [routeData?.attendance, fetchRoute]);

  // Handler to manually fit map bounds to route
  const fitRouteBounds = useCallback(() => {
    if (!mapInstanceRef.current) return;
    if (polylineRef.current) {
      try {
        mapInstanceRef.current.fitBounds(polylineRef.current.getBounds(), {
          padding: [45, 45],
          maxZoom: 17,
        });
        return;
      } catch (e) {
        console.warn("Could not fit bounds:", e);
      }
    }
    const firstMarker = stopMarkersRef.current.values().next().value;
    if (firstMarker) {
      mapInstanceRef.current.setView(firstMarker.getLatLng(), 17);
    }
  }, []);

  const focusStopOnMap = useCallback((stopId, lat, lng) => {
    setActiveView("map");
    setTimeout(() => {
      const map = mapInstanceRef.current;
      if (!map) return;
      map.invalidateSize?.();
      map.setView([lat, lng], 17, { animate: true });
      const marker = stopMarkersRef.current.get(stopId);
      if (marker) {
        marker.openPopup();
      }
    }, 150);
  }, []);

  // 1. Initialize Map Instance Once
  useEffect(() => {
    if (!mapContainerRef.current) return;

    if (!mapInstanceRef.current) {
      if (mapContainerRef.current._leaflet_id) {
        delete mapContainerRef.current._leaflet_id;
      }

      const map = L.map(mapContainerRef.current, {
        center: [18.9559, 72.8152],
        zoom: 14,
        zoomControl: true,
        tap: true,
      });

      map.zoomControl.setPosition("bottomright");

      L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
        maxZoom: 19,
        attribution: '&copy; <a href="https://openstreetmap.org/copyright">OpenStreetMap</a>',
      }).addTo(map);

      routeLayerGroupRef.current = L.layerGroup().addTo(map);
      mapInstanceRef.current = map;

      const t1 = setTimeout(() => map?.invalidateSize?.(), 100);
      const t2 = setTimeout(() => map?.invalidateSize?.(), 300);
      const t3 = setTimeout(() => map?.invalidateSize?.(), 600);

      return () => {
        clearTimeout(t1);
        clearTimeout(t2);
        clearTimeout(t3);
      };
    }
  }, []);

  // Invalidate map size and fit bounds when switching views or toggling stats
  useEffect(() => {
    if (activeView === "map" && mapInstanceRef.current) {
      const t1 = setTimeout(() => mapInstanceRef.current?.invalidateSize?.(), 50);
      const t2 = setTimeout(() => {
        mapInstanceRef.current?.invalidateSize?.();
        if (polylineRef.current) {
          try {
            mapInstanceRef.current?.fitBounds(polylineRef.current.getBounds(), {
              padding: [45, 45],
              maxZoom: 16,
            });
          } catch (e) {
            // ignore
          }
        }
      }, 200);
      const t3 = setTimeout(() => mapInstanceRef.current?.invalidateSize?.(), 450);

      return () => {
        clearTimeout(t1);
        clearTimeout(t2);
        clearTimeout(t3);
      };
    }
  }, [activeView, showStats]);

  // Cleanup Map on modal unmount
  useEffect(() => {
    return () => {
      if (mapInstanceRef.current) {
        mapInstanceRef.current.remove();
        mapInstanceRef.current = null;
      }
    };
  }, []);

  const journey = useMemo(() => {
    const attData = routeData?.attendance || {};
    const rawPts = routeData?.points || [];
    const sLat = attData.startLatitude ?? attData.start_latitude;
    const sLng = attData.startLongitude ?? attData.start_longitude;
    const eLat =
      attData.endLatitude ??
      attData.end_latitude ??
      attData.currentLatitude ??
      attData.current_latitude;
    const eLng =
      attData.endLongitude ??
      attData.end_longitude ??
      attData.currentLongitude ??
      attData.current_longitude;

    const startCoords =
      sLat && sLng && Number(sLat) !== 0 && Number(sLng) !== 0
        ? [Number(sLat), Number(sLng)]
        : null;
    const endCoords =
      eLat && eLng && Number(eLat) !== 0 && Number(eLng) !== 0
        ? [Number(eLat), Number(eLng)]
        : null;

    return {
      ...buildTraceableJourney(rawPts, startCoords, endCoords),
      startCoords,
      endCoords,
    };
  }, [routeData]);

  // 2. Render and Update Layers (Markers, Polyline) without recreating the map
  useEffect(() => {
    if (!routeData || !mapInstanceRef.current || !routeLayerGroupRef.current) return;

    let isSubscribed = true;
    const map = mapInstanceRef.current;
    const layerGroup = routeLayerGroupRef.current;

    layerGroup.clearLayers();
    stopMarkersRef.current.clear();
    polylineRef.current = null;
    glowPolylineRef.current = null;

    const att = routeData.attendance || {};
    const { stops, trailCoords: keyCoords, startCoords, endCoords } = journey;

    const popupOptions = {
      autoPan: true,
      autoPanPadding: [24, 24],
      maxWidth: 280,
    };

    const startAndEndClose =
      startCoords &&
      endCoords &&
      calculateDistanceKm(startCoords[0], startCoords[1], endCoords[0], endCoords[1]) <= 0.025;

    // Render grouped stops cleanly (no 91-layer shadow pile)
    const manyStops = stops.length > 20;
    stops.forEach((stop) => {
      const pos = [stop.lat, stop.lng];
      const fromTimeStr = safeFormatTime(stop.fromTime);
      const toTimeStr = safeFormatTime(stop.toTime);
      const timeRange =
        stop.pingCount > 1 && fromTimeStr !== toTimeStr
          ? `${fromTimeStr} – ${toTimeStr}`
          : fromTimeStr;

      // Subtle stay radius ring when user stayed at a spot
      if (stop.isStationary) {
        const stayRing = L.circle(pos, {
          radius: 25,
          color: "#6366f1",
          weight: 1.5,
          opacity: 0.45,
          fillColor: "#6366f1",
          fillOpacity: 0.1,
        });
        layerGroup.addLayer(stayRing);
      }

      // Skip cluttered pin if it overlaps start/end on a pure stationary day (keep the radius + popup on start/end)
      const overlapsStart =
        startCoords &&
        calculateDistanceKm(startCoords[0], startCoords[1], stop.lat, stop.lng) <= 0.02;
      const overlapsEnd =
        endCoords &&
        calculateDistanceKm(endCoords[0], endCoords[1], stop.lat, stop.lng) <= 0.02;

      const popupHtml = `
        <div style="font-family: sans-serif; font-size: 12px; line-height: 1.45; color: #1e293b; padding: 2px;">
          <b style="color: #4f46e5; font-size: 13px;">
            ${stop.isStationary ? `🛑 Stop #${stop.stopNumber} (Stationary)` : `📍 Checkpoint #${stop.stopNumber}`}
          </b><br/>
          <b>Time:</b> ${timeRange}${stop.isStationary ? ` (${stop.durationLabel})` : ""}<br/>
          <b>Location:</b> ${stop.locationName || "Route Waypoint"}<br/>
          ${stop.pingCount > 1 ? `<b>GPS Pings:</b> ${stop.pingCount} updates grouped within 25m<br/>` : ""}
          ${stop.distanceFromPrevKm > 0 ? `<b>Leg Distance:</b> ${stop.distanceFromPrevKm.toFixed(2)} km<br/>` : ""}
          <b>Coords:</b> ${stop.lat.toFixed(5)}, ${stop.lng.toFixed(5)}
        </div>
      `;

      // If there is only 1 stationary stop sitting right on top of Start/End, keep Start & End clearly visible
      if (stops.length === 1 && (overlapsStart || overlapsEnd)) {
        return;
      }

      let marker;
      if (manyStops && !stop.isStationary) {
        marker = L.circleMarker(pos, {
          radius: 5,
          color: "#ffffff",
          weight: 1.5,
          fillColor: "#3b82f6",
          fillOpacity: 0.95,
        }).bindPopup(popupHtml, popupOptions);
      } else {
        marker = L.marker(pos, {
          icon: createStopBadgeIcon(stop.stopNumber, stop.isStationary),
          zIndexOffset: stop.isStationary ? 500 : 300,
        }).bindPopup(popupHtml, popupOptions);
      }

      stopMarkersRef.current.set(stop.id, marker);
      layerGroup.addLayer(marker);
    });

    // Add Start Marker (always on top; offset slightly left if End is in exact same spot)
    if (startCoords) {
      const startTimeStr = safeFormatTime(att.startTime || att.start_time);
      const startLocName = att.startLocation || att.start_location || "Start Location";
      const startIcon = createPinIcon("#10b981", "S", 28, startAndEndClose ? [10, 0] : [0, 0]);

      const startMarker = L.marker(startCoords, {
        icon: startIcon,
        zIndexOffset: 1000,
      }).bindPopup(
        `
        <div style="font-family: sans-serif; font-size: 12px; line-height: 1.45; color: #1e293b; padding: 2px;">
          <b style="color: #059669; font-size: 13px;">🟢 PUNCH IN (Start Work)</b><br/>
          <b>Time:</b> ${startTimeStr}<br/>
          <b>Location:</b> ${startLocName}<br/>
          <b>Coords:</b> ${startCoords[0].toFixed(5)}, ${startCoords[1].toFixed(5)}
        </div>
      `,
        popupOptions
      );
      stopMarkersRef.current.set("start", startMarker);
      layerGroup.addLayer(startMarker);
    }

    // Add End / Live Marker (always on top; offset slightly right if Start is in exact same spot)
    const isLive = att.status === "IN_PROGRESS";
    if (endCoords) {
      const endTimeStr = safeFormatTime(
        att.endTime || att.end_time || att.lastTrackedAt || att.last_tracked_at
      );
      const endLocName =
        att.endLocation || att.end_location || att.currentLocation || att.current_location || "Location";
      const endIcon = createPinIcon(
        isLive ? "#2563eb" : "#ef4444",
        isLive ? "L" : "E",
        28,
        startAndEndClose ? [-10, 0] : [0, 0]
      );

      const stationarySummary =
        stops.length === 1 && stops[0].isStationary
          ? `<br/><b>Stay Summary:</b> ${stops[0].pingCount} GPS checks (${stops[0].durationLabel}) within 25m`
          : "";

      const endMarker = L.marker(endCoords, {
        icon: endIcon,
        zIndexOffset: 1100,
      }).bindPopup(
        `
        <div style="font-family: sans-serif; font-size: 12px; line-height: 1.45; color: #1e293b; padding: 2px;">
          <b style="color: ${isLive ? "#2563eb" : "#dc2626"}; font-size: 13px;">
            ${isLive ? "📡 LIVE CURRENT LOCATION" : "🔴 PUNCH OUT (End Work)"}
          </b><br/>
          <b>Time:</b> ${endTimeStr}<br/>
          <b>Location:</b> ${endLocName}<br/>
          <b>Coords:</b> ${endCoords[0].toFixed(5)}, ${endCoords[1].toFixed(5)}${stationarySummary}
        </div>
      `,
        popupOptions
      );
      stopMarkersRef.current.set("end", endMarker);
      layerGroup.addLayer(endMarker);
    }

    // Render Route Polyline
    if (keyCoords.length >= 2) {
      if (travelMode === "exact") {
        setRouteStats({
          roadDistanceKm: 0,
          isRoadRoute: false,
          calculating: false,
        });

        const glow = L.polyline(keyCoords, {
          color: "#1d4ed8",
          weight: 6,
          opacity: 0.45,
          lineCap: "round",
          lineJoin: "round",
        });
        layerGroup.addLayer(glow);
        glowPolylineRef.current = glow;

        const polyline = L.polyline(keyCoords, {
          color: "#38bdf8",
          weight: 3.5,
          opacity: 0.95,
          lineCap: "round",
          lineJoin: "round",
        });
        layerGroup.addLayer(polyline);
        polylineRef.current = polyline;

        if (!hasFittedBoundsRef.current) {
          try {
            map.fitBounds(polyline.getBounds(), { padding: [45, 45], maxZoom: 17 });
            hasFittedBoundsRef.current = true;
          } catch (fitErr) {
            console.warn("fitBounds note:", fitErr);
          }
        }
      } else {
        setRouteStats((prev) => ({ ...prev, calculating: true }));

        fetchRoadRoute(keyCoords).then((routeRes) => {
          if (!isSubscribed || !mapInstanceRef.current || !routeLayerGroupRef.current) return;

          const renderCoords =
            routeRes.roadCoordinates && routeRes.roadCoordinates.length > 0
              ? routeRes.roadCoordinates
              : keyCoords;

          setRouteStats({
            roadDistanceKm: routeRes.distanceKm,
            isRoadRoute: routeRes.isRoadRoute,
            calculating: false,
          });

          const glow = L.polyline(renderCoords, {
            color: "#1d4ed8",
            weight: 6,
            opacity: 0.45,
            lineCap: "round",
            lineJoin: "round",
          });
          layerGroup.addLayer(glow);
          glowPolylineRef.current = glow;

          const polyline = L.polyline(renderCoords, {
            color: "#38bdf8",
            weight: 3.5,
            opacity: 0.95,
            dashArray: routeRes.isRoadRoute ? undefined : "6, 8",
            lineCap: "round",
            lineJoin: "round",
          });
          layerGroup.addLayer(polyline);
          polylineRef.current = polyline;

          if (!hasFittedBoundsRef.current) {
            try {
              map.fitBounds(polyline.getBounds(), { padding: [45, 45], maxZoom: 17 });
              hasFittedBoundsRef.current = true;
            } catch (fitErr) {
              console.warn("fitBounds note:", fitErr);
            }
          }
        });
      }
    } else if ((keyCoords.length === 1 || startCoords || endCoords) && !hasFittedBoundsRef.current) {
      map.setView(keyCoords[0] || startCoords || endCoords, 17);
      hasFittedBoundsRef.current = true;
    }

    return () => {
      isSubscribed = false;
    };
  }, [routeData, travelMode, journey]);

  if (!attendanceId) return null;

  const att = routeData?.attendance || {};
  const points = routeData?.points || [];

  return (
    <div
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose?.();
      }}
      className="fixed inset-0 z-[9999] flex items-center justify-center bg-slate-950/80 p-0 sm:p-3 md:p-6 backdrop-blur-md transition-all animate-fadeIn"
    >
      <div className="relative flex h-[100dvh] sm:h-[92vh] w-full max-w-5xl flex-col overflow-hidden rounded-none sm:rounded-3xl border-0 sm:border border-white/20 bg-[#0f2942] text-white shadow-2xl">
        {/* Top Header */}
        <div className="flex shrink-0 items-center justify-between border-b border-white/10 px-3 py-2.5 sm:px-6 sm:py-3.5 bg-slate-900/80">
          <div className="flex items-center gap-2.5 min-w-0 flex-1 mr-2">
            <div className="flex h-9 w-9 sm:h-10 sm:w-10 shrink-0 items-center justify-center rounded-xl sm:rounded-2xl bg-blue-600/20 text-blue-400 border border-blue-400/30">
              <FiNavigation className="h-4 w-4 sm:h-5 sm:w-5" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5 flex-wrap">
                <h3 className="text-sm sm:text-base md:text-lg font-bold text-white truncate max-w-[180px] sm:max-w-[280px]">
                  {att.userName || "Employee"}
                </h3>
                <span className="hidden sm:inline text-slate-400 text-xs">•</span>
                <span className="hidden sm:inline text-xs text-slate-300 font-medium">Route Movement</span>
                <span
                  className={`rounded-full px-2 py-0.5 text-[9px] sm:text-[10px] font-bold shrink-0 ${
                    att.status === "COMPLETED"
                      ? "bg-blue-500/20 text-blue-300 border border-blue-400/30"
                      : att.status === "AUTO_END_WORK" ||
                        att.status === "auto_end_work" ||
                        att.status === "AUTO_ENDED" ||
                        att.status === "END_WORK_HOUR"
                      ? "bg-amber-500/20 text-amber-300 border border-amber-400/30 font-mono"
                      : "bg-emerald-500/20 text-emerald-300 border border-emerald-400/30 animate-pulse"
                  }`}
                >
                  {att.status === "COMPLETED"
                    ? "Completed"
                    : att.status === "AUTO_END_WORK" ||
                      att.status === "auto_end_work" ||
                      att.status === "AUTO_ENDED" ||
                      att.status === "END_WORK_HOUR"
                    ? "auto_end_work"
                    : "Live Tracking"}
                </span>
              </div>
              <p className="text-[11px] sm:text-xs text-slate-400 truncate mt-0.5">
                Date: <span className="text-slate-200 font-medium">{att.date || "Today"}</span>
                {att.userEmail ? ` • ${att.userEmail}` : ""}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {/* Refresh Button */}
            <button
              type="button"
              onClick={fetchRoute}
              disabled={loading}
              className="flex h-9 w-9 sm:h-10 sm:w-10 items-center justify-center rounded-xl border border-white/10 bg-white/5 text-slate-300 hover:bg-white/15 hover:text-white transition-all active:scale-95 cursor-pointer touch-manipulation"
              title="Refresh GPS Route"
              aria-label="Refresh GPS Route"
            >
              <FiRefreshCw className={`h-4 w-4 ${loading ? "animate-spin text-blue-400" : ""}`} />
            </button>

            {/* Toggle Stats for mobile */}
            <button
              type="button"
              onClick={() => setShowStats((prev) => !prev)}
              className="flex sm:hidden h-9 w-9 items-center justify-center rounded-xl border border-white/10 bg-white/5 text-slate-300 hover:bg-white/15 hover:text-white transition-all active:scale-95 cursor-pointer touch-manipulation"
              title={showStats ? "Hide Stats" : "Show Stats"}
              aria-label={showStats ? "Hide Stats" : "Show Stats"}
            >
              {showStats ? <FiChevronUp className="h-4 w-4" /> : <FiChevronDown className="h-4 w-4" />}
            </button>

            {/* Main Close Button */}
            <button
              type="button"
              onClick={onClose}
              className="flex h-9 px-3 sm:h-10 sm:px-3.5 items-center justify-center gap-1 rounded-xl border border-red-500/30 bg-red-500/15 text-red-200 hover:bg-red-500/30 hover:text-white transition-all active:scale-95 cursor-pointer font-semibold text-xs sm:text-sm shadow-sm touch-manipulation"
              title="Close Map"
              aria-label="Close Map"
            >
              <FiX className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Stats Strip (Collapsible on mobile) */}
        {showStats && (
          <div className="grid shrink-0 grid-cols-2 gap-1.5 sm:gap-2 border-b border-white/10 bg-slate-900/50 p-2 sm:p-3 sm:grid-cols-4 text-xs transition-all animate-fadeIn">
            <div className="rounded-xl bg-white/5 p-2 sm:p-2.5 border border-white/5 flex flex-col justify-between">
              <span className="text-slate-400 text-[10px] sm:text-[11px] flex items-center gap-1 font-medium">
                <FiFlag className="text-emerald-400 shrink-0" /> Start Punch
              </span>
              <div className="mt-0.5 font-bold text-white text-xs sm:text-sm truncate">
                {safeFormatTime(att.startTime || att.start_time)}
              </div>
              <div className="text-[10px] text-slate-400 truncate" title={att.startLocation || att.start_location}>
                {att.startLocation || att.start_location || "Office"}
              </div>
            </div>

            <div className="rounded-xl bg-white/5 p-2 sm:p-2.5 border border-white/5 flex flex-col justify-between">
              <span className="text-slate-400 text-[10px] sm:text-[11px] flex items-center gap-1 font-medium">
                <FiMapPin className="text-rose-400 shrink-0" /> Last Punch / Live
              </span>
              <div className="mt-0.5 font-bold text-white text-xs sm:text-sm truncate">
                {safeFormatTime(att.endTime || att.end_time || att.lastTrackedAt || att.last_tracked_at)}
              </div>
              <div className="text-[10px] text-slate-400 truncate" title={att.endLocation || att.end_location || att.currentLocation || att.current_location}>
                {att.endLocation || att.end_location || att.currentLocation || att.current_location || "In Progress"}
              </div>
            </div>

            <div className="rounded-xl bg-white/5 p-2 sm:p-2.5 border border-white/5 flex flex-col justify-between">
              <span className="text-slate-400 text-[10px] sm:text-[11px] flex items-center gap-1 font-medium">
                <FiCompass className="text-cyan-400 shrink-0" /> Total Distance
              </span>
              <div className="mt-0.5 font-bold text-cyan-300 text-xs sm:text-sm">
                {routeStats.roadDistanceKm > 0
                  ? `${routeStats.roadDistanceKm} km`
                  : att.totalDistanceKm || att.total_distance_km
                  ? `${att.totalDistanceKm || att.total_distance_km} km`
                  : "0.0 km"}
              </div>
              <div className="text-[10px] text-slate-400 flex items-center gap-1">
                {routeStats.isRoadRoute ? (
                  <span className="text-emerald-400 font-semibold">🛣️ Road route</span>
                ) : (
                  <span>
                    {journey.stops.length} {journey.stops.length === 1 ? "stop" : "stops"} ({points.length} pings)
                  </span>
                )}
              </div>
            </div>

            <div className="rounded-xl bg-white/5 p-2 sm:p-2.5 border border-white/5 flex flex-col justify-between">
              <span className="text-slate-400 text-[10px] sm:text-[11px] flex items-center gap-1 font-medium">
                <FiClock className="text-amber-400 shrink-0" /> Duration
              </span>
              <div className="mt-0.5 font-bold text-amber-300 text-xs sm:text-sm truncate">
                {att.totalHours || att.total_hours || "In Progress"}
              </div>
              <div className="text-[10px] text-slate-400">Work session</div>
            </div>
          </div>
        )}

        {/* View Tabs & Route Style Selector */}
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-1.5 border-b border-white/10 px-3 py-1.5 sm:px-6 sm:py-2 bg-slate-900/30">
          <div className="flex items-center gap-1.5 flex-wrap">
            <button
              type="button"
              onClick={() => setActiveView("map")}
              className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-all cursor-pointer touch-manipulation ${
                activeView === "map"
                  ? "bg-blue-600 text-white shadow-sm"
                  : "bg-white/5 text-slate-400 hover:bg-white/10 hover:text-white"
              }`}
            >
              <FiMap className="h-3.5 w-3.5" />
              <span>Map</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveView("timeline")}
              className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-all cursor-pointer touch-manipulation ${
                activeView === "timeline"
                  ? "bg-blue-600 text-white shadow-sm"
                  : "bg-white/5 text-slate-400 hover:bg-white/10 hover:text-white"
              }`}
            >
              <FiList className="h-3.5 w-3.5" />
              <span>
                Timeline ({journey.stops.length} {journey.stops.length === 1 ? "Stop" : "Stops"})
              </span>
            </button>

            {/* Trail Mode Switcher */}
            {activeView === "map" && (
              <div className="flex items-center gap-1 ml-1 pl-2 border-l border-white/10">
                <button
                  type="button"
                  onClick={() => setTravelMode("exact")}
                  className={`flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold transition-all cursor-pointer touch-manipulation ${
                    travelMode === "exact"
                      ? "bg-cyan-500/20 text-cyan-300 border border-cyan-400/40"
                      : "bg-white/5 text-slate-400 hover:bg-white/10 hover:text-white"
                  }`}
                  title="Exact walk/travel GPS trail connecting every recorded point"
                >
                  <span>📍 Exact Walk/Travel Trail</span>
                </button>
                <button
                  type="button"
                  onClick={() => setTravelMode("road")}
                  className={`flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold transition-all cursor-pointer touch-manipulation ${
                    travelMode === "road"
                      ? "bg-blue-500/20 text-blue-300 border border-blue-400/40"
                      : "bg-white/5 text-slate-400 hover:bg-white/10 hover:text-white"
                  }`}
                  title="Snap to car roads"
                >
                  <span>🚗 Road Driving</span>
                </button>
              </div>
            )}
          </div>

          <div className="flex items-center gap-2.5 text-[10px] sm:text-[11px] text-slate-400">
            <span className="flex items-center gap-1">
              <span className="h-2 w-2 rounded-full bg-emerald-500 inline-block" /> Start
            </span>
            <span className="flex items-center gap-1">
              <span className="h-2 w-2 rounded-full bg-blue-500 inline-block" /> Trail
            </span>
            <span className="flex items-center gap-1">
              <span className="h-2 w-2 rounded-full bg-red-500 inline-block" /> Exit/Live
            </span>
          </div>
        </div>

        {/* Main Content: Map or Timeline */}
        <div className="relative flex-1 w-full h-full min-h-0 overflow-hidden bg-slate-950">
          {/* Map View */}
          <div className={`relative h-full w-full ${activeView === "map" ? "" : "hidden"}`}>
            {/* Floating Quick Action Controls on Map (Top-Right / Top-Left) with higher z-index */}
            <div className="absolute top-3 left-3 z-[1001] flex items-center gap-2">
              <button
                type="button"
                onClick={fitRouteBounds}
                className="flex items-center gap-1.5 rounded-xl border border-white/20 bg-slate-900/90 px-3 py-1.5 text-xs font-medium text-white shadow-lg backdrop-blur-md hover:bg-slate-800 active:scale-95 transition-all cursor-pointer touch-manipulation"
                title="Fit whole route to screen"
              >
                <FiMaximize2 className="h-3.5 w-3.5 text-blue-400" />
                <span className="hidden xs:inline text-[11px]">Fit Route</span>
              </button>
            </div>

            {/* Leaflet Map Canvas */}
            <div
              ref={mapContainerRef}
              className="h-full w-full z-10"
            />
          </div>

          {/* Timeline View */}
          <div className={`h-full overflow-y-auto p-3 sm:p-6 space-y-2.5 sm:space-y-3 ${activeView === "timeline" ? "" : "hidden"}`}>
            <div className="flex flex-wrap items-center justify-between gap-2 pb-1">
              <p className="text-[11px] text-slate-400">
                {showRawTimeline
                  ? `Showing all ${points.length} raw GPS pings`
                  : `Grouped into ${journey.stops.length} traceable ${journey.stops.length === 1 ? "stop" : "stops"} (tap any stop to locate on map)`}
              </p>
              {points.length > journey.stops.length && (
                <button
                  type="button"
                  onClick={() => setShowRawTimeline((prev) => !prev)}
                  className="rounded-lg border border-white/10 bg-white/5 px-2.5 py-1 text-[11px] font-medium text-slate-300 hover:bg-white/10 hover:text-white transition-colors cursor-pointer"
                >
                  {showRawTimeline ? `Show Stops (${journey.stops.length})` : `Show Raw Pings (${points.length})`}
                </button>
              )}
            </div>

            {/* Start Point */}
            <button
              type="button"
              onClick={() =>
                journey.startCoords && focusStopOnMap("start", journey.startCoords[0], journey.startCoords[1])
              }
              className="w-full text-left flex items-start gap-2.5 sm:gap-3 rounded-2xl bg-white/5 p-3 sm:p-4 border border-emerald-500/30 hover:bg-white/10 transition-colors cursor-pointer"
            >
              <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-emerald-500/20 text-emerald-400 font-bold shrink-0 text-xs">
                S
              </div>
              <div className="flex-1 text-xs min-w-0">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-emerald-400 text-xs sm:text-sm">Start Punch-In</span>
                  <span className="font-mono text-slate-300 text-[11px] sm:text-xs shrink-0">{safeFormatTime(att.startTime || att.start_time)}</span>
                </div>
                <p className="text-slate-300 mt-1 truncate">{att.startLocation || att.start_location || "Office Workspace"}</p>
                {(att.startLatitude || att.start_latitude) && (
                  <p className="text-[10px] sm:text-[11px] text-slate-400 font-mono mt-0.5 truncate">
                    Coords: {att.startLatitude || att.start_latitude}, {att.startLongitude || att.start_longitude}
                  </p>
                )}
              </div>
            </button>

            {/* Stops or Raw Waypoints */}
            {points.length === 0 ? (
              <div className="rounded-xl border border-white/5 bg-white/5 p-4 text-center text-xs text-slate-400">
                No intermediate route checkpoints recorded for this work session.
              </div>
            ) : showRawTimeline ? (
              points.map((pt, i) => (
                <div
                  key={pt.id || i}
                  className="flex items-start gap-2.5 sm:gap-3 rounded-2xl bg-white/5 p-3 sm:p-4 border border-white/5 hover:border-indigo-500/40 transition-colors"
                >
                  <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-indigo-500/20 text-indigo-300 font-bold shrink-0 text-xs">
                    #{i + 1}
                  </div>
                  <div className="flex-1 text-xs min-w-0">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-indigo-300 truncate">
                        {pt.locationName || pt.location_name || `Movement Checkpoint #${i + 1}`}
                      </span>
                      <span className="font-mono text-slate-400 text-[11px] sm:text-xs shrink-0">{safeFormatTime(pt.recordedAt || pt.recorded_at)}</span>
                    </div>
                    <p className="text-[10px] sm:text-[11px] text-slate-400 font-mono mt-1 truncate">
                      Lat: {pt.latitude}, Lng: {pt.longitude}
                      {pt.speed ? ` • Speed: ${(pt.speed * 3.6).toFixed(1)} km/h` : ""}
                      {pt.accuracy ? ` • GPS: ±${pt.accuracy.toFixed(0)}m` : ""}
                    </p>
                  </div>
                </div>
              ))
            ) : (
              journey.stops.map((stop) => {
                const fromT = safeFormatTime(stop.fromTime);
                const toT = safeFormatTime(stop.toTime);
                const timeText = stop.pingCount > 1 && fromT !== toT ? `${fromT} – ${toT}` : fromT;
                const targetId =
                  journey.stops.length === 1 && journey.endCoords ? "end" : stop.id;

                return (
                  <button
                    key={stop.id}
                    type="button"
                    onClick={() => focusStopOnMap(targetId, stop.lat, stop.lng)}
                    className="w-full text-left flex items-start gap-2.5 sm:gap-3 rounded-2xl bg-white/5 p-3 sm:p-4 border border-white/10 hover:border-indigo-400/50 hover:bg-white/10 transition-colors cursor-pointer"
                  >
                    <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-indigo-500/20 text-indigo-300 font-bold shrink-0 text-xs">
                      #{stop.stopNumber}
                    </div>
                    <div className="flex-1 text-xs min-w-0">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-indigo-200 truncate">
                          {stop.locationName || `Stop #${stop.stopNumber}`}
                        </span>
                        <span className="font-mono text-slate-300 text-[11px] sm:text-xs shrink-0">
                          {timeText}
                        </span>
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[10px] sm:text-[11px]">
                        <span
                          className={`rounded-md px-1.5 py-0.5 font-medium ${
                            stop.isStationary
                              ? "bg-amber-500/15 text-amber-300 border border-amber-400/20"
                              : "bg-cyan-500/15 text-cyan-300 border border-cyan-400/20"
                          }`}
                        >
                          {stop.isStationary
                            ? `Stationary • ${stop.durationLabel} (${stop.pingCount} pings)`
                            : "Moving checkpoint"}
                        </span>
                        {stop.distanceFromPrevKm > 0 && (
                          <span className="text-slate-400 font-mono">
                            +{stop.distanceFromPrevKm.toFixed(2)} km from previous
                          </span>
                        )}
                      </div>
                      <p className="text-[10px] sm:text-[11px] text-slate-400 font-mono mt-1 truncate">
                        Coords: {stop.lat.toFixed(5)}, {stop.lng.toFixed(5)}
                        {stop.accuracy ? ` • GPS: ±${Number(stop.accuracy).toFixed(0)}m` : ""}
                      </p>
                    </div>
                  </button>
                );
              })
            )}

            {/* End Point */}
            {(att.endLatitude || att.end_latitude || att.currentLatitude || att.current_latitude) && (
              <button
                type="button"
                onClick={() =>
                  journey.endCoords && focusStopOnMap("end", journey.endCoords[0], journey.endCoords[1])
                }
                className="w-full text-left flex items-start gap-2.5 sm:gap-3 rounded-2xl bg-white/5 p-3 sm:p-4 border border-red-500/30 hover:bg-white/10 transition-colors cursor-pointer"
              >
                <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-red-500/20 text-red-400 font-bold shrink-0 text-xs">
                  {att.status === "IN_PROGRESS" ? "L" : "E"}
                </div>
                <div className="flex-1 text-xs min-w-0">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-red-400 text-xs sm:text-sm">
                      {att.status === "IN_PROGRESS" ? "Current Live Location" : "Punch-Out / End Work"}
                    </span>
                    <span className="font-mono text-slate-300 text-[11px] sm:text-xs shrink-0">
                      {safeFormatTime(att.endTime || att.end_time || att.lastTrackedAt || att.last_tracked_at)}
                    </span>
                  </div>
                  <p className="text-slate-300 mt-1 truncate">{att.endLocation || att.end_location || att.currentLocation || att.current_location || "Location"}</p>
                  <p className="text-[10px] sm:text-[11px] text-slate-400 font-mono mt-0.5 truncate">
                    Coords: {att.endLatitude || att.end_latitude || att.currentLatitude || att.current_latitude},{" "}
                    {att.endLongitude || att.end_longitude || att.currentLongitude || att.current_longitude}
                  </p>
                </div>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

