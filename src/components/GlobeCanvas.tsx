import { useEffect, useMemo, useRef, useState } from "react";
import Globe, { type GlobeInstance } from "globe.gl";
import * as THREE from "three";
import {
  geoDistance,
  geoGraticule10,
  geoInterpolate,
  geoNaturalEarth1,
  geoPath,
  type GeoPermissibleObjects,
} from "d3-geo";
import { feature } from "topojson-client";
import worldAtlas from "world-atlas/countries-110m.json";
import { Minus, Plus, RotateCcw } from "lucide-react";
import type { JurisdictionSummary, RouteStop } from "../../server/types.js";

export interface GlobeCanvasProps {
  atlas: JurisdictionSummary[];
  routeStops: RouteStop[];
  previewStops?: RouteStop[] | null;
  focusLocationId: string | null;
  paused?: boolean;
  onSelectLocation: (loc: JurisdictionSummary) => void;
}

type ViewMode = "3d" | "2d";

const ROLE_PIN_COLOR: Record<RouteStop["role"], string> = {
  origin: "#4D8AC0",
  transit: "#D9A45B",
  sell: "#3FA37A",
};

const FOCUSED_PIN_COLOR = "#FAF9F6";
const PREVIEW_PIN_COLOR = "#E0A94D";
const DEFAULT_PIN_COLOR = "#7A90A8";

const ISO_TO_JURISDICTION: Record<string, string> = {
  "156": "cn",
  "276": "de",
  "250": "fr",
  "528": "nl",
  "392": "jp",
  "410": "kr",
  "158": "tw",
  "784": "ae",
  "682": "sa",
  "702": "sg",
  "826": "london",
  "124": "toronto",
};

const MAP_WIDTH = 960;
const MAP_HEIGHT = 500;
const flatProjection = geoNaturalEarth1()
  .scale(176)
  .translate([MAP_WIDTH / 2, MAP_HEIGHT / 2 + 16]);
const flatPathGen = geoPath(flatProjection);

const topology = worldAtlas as unknown as {
  type: "Topology";
  objects: { countries: unknown };
};
const countriesGeo = feature(
  topology as never,
  topology.objects.countries as never
) as unknown as {
  features: Array<{
    id?: string | number;
    properties?: { name?: string };
    geometry: unknown;
  }>;
};
const flatGraticulePath = flatPathGen(geoGraticule10()) ?? "";
const flatCountryPaths = countriesGeo.features.map((f, idx) => ({
  key: String(f.id ?? idx),
  isoId: f.id !== undefined ? String(f.id).padStart(3, "0") : "",
  d: flatPathGen(f as unknown as GeoPermissibleObjects) ?? "",
}));

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function computeRouteLegs(
  stops: Array<{ stop: RouteStop; loc: JurisdictionSummary }>
): Array<{
  from: JurisdictionSummary;
  to: JurisdictionSummary;
  color: [string, string];
}> {
  const origins = stops.filter((s) => s.stop.role === "origin");
  const transits = stops.filter((s) => s.stop.role === "transit");
  const sells = stops.filter((s) => s.stop.role === "sell");
  const legs: Array<{
    from: JurisdictionSummary;
    to: JurisdictionSummary;
    color: [string, string];
  }> = [];

  if (origins.length > 0 && transits.length === 0 && sells.length >= 2) {
    for (const sell of sells) {
      legs.push({
        from: origins[0].loc,
        to: sell.loc,
        color: [ROLE_PIN_COLOR.origin, ROLE_PIN_COLOR.sell],
      });
    }
    return legs;
  }

  if (origins.length > 0 && transits.length > 0 && sells.length > 0) {
    legs.push({
      from: origins[0].loc,
      to: transits[0].loc,
      color: [ROLE_PIN_COLOR.origin, ROLE_PIN_COLOR.transit],
    });
    for (let i = 0; i < transits.length - 1; i++) {
      legs.push({
        from: transits[i].loc,
        to: transits[i + 1].loc,
        color: [ROLE_PIN_COLOR.transit, ROLE_PIN_COLOR.transit],
      });
    }
    const lastTransit = transits[transits.length - 1].loc;
    for (const sell of sells) {
      legs.push({
        from: lastTransit,
        to: sell.loc,
        color: [ROLE_PIN_COLOR.transit, ROLE_PIN_COLOR.sell],
      });
    }
    return legs;
  }

  for (let i = 0; i < stops.length - 1; i++) {
    legs.push({
      from: stops[i].loc,
      to: stops[i + 1].loc,
      color: [
        ROLE_PIN_COLOR[stops[i].stop.role],
        ROLE_PIN_COLOR[stops[i + 1].stop.role],
      ],
    });
  }
  return legs;
}

function resolveRouteStops(
  stops: RouteStop[] | null | undefined,
  byId: Map<string, JurisdictionSummary>
): Array<{ stop: RouteStop; loc: JurisdictionSummary }> {
  if (!stops || stops.length === 0) return [];
  return stops
    .map((stop) => {
      const loc = byId.get(stop.id);
      return loc ? { stop, loc } : null;
    })
    .filter((x): x is { stop: RouteStop; loc: JurisdictionSummary } => Boolean(x));
}

function getRouteMidpoint(
  resolved: Array<{ stop: RouteStop; loc: JurisdictionSummary }>
): { lat: number; lng: number } {
  if (resolved.length === 0) return { lat: 24, lng: 18 };
  if (resolved.length === 1) {
    return {
      lat: clamp(resolved[0].loc.lat, -48, 48),
      lng: resolved[0].loc.lon,
    };
  }
  const first = resolved[0].loc;
  const last = resolved[resolved.length - 1].loc;
  const mid = geoInterpolate([first.lon, first.lat], [last.lon, last.lat])(0.5);
  return {
    lat: clamp(mid[1], -42, 42),
    lng: mid[0],
  };
}

export function GlobeCanvas({
  atlas,
  routeStops,
  previewStops = null,
  focusLocationId,
  paused = false,
  onSelectLocation,
}: GlobeCanvasProps) {
  const [viewMode, setViewMode] = useState<ViewMode>("3d");
  const [webglReady, setWebglReady] = useState(true);

  const [flatZoom, setFlatZoom] = useState(1);
  const [pan2d, setPan2d] = useState({ x: 0, y: 0 });
  const [dragging2d, setDragging2d] = useState(false);

  const stageRef = useRef<HTMLDivElement | null>(null);
  const globeMountRef = useRef<HTMLDivElement | null>(null);
  const map2dRef = useRef<HTMLDivElement | null>(null);
  const globeRef = useRef<GlobeInstance | null>(null);

  const pointers2dRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const pinchDist2dRef = useRef<number | null>(null);
  const panMoved2dRef = useRef(false);

  const selectableAtlas = useMemo(
    () => atlas.filter((j) => !["nys", "us", "eu"].includes(j.id)),
    [atlas]
  );
  const byId = useMemo(() => new Map(atlas.map((j) => [j.id, j])), [atlas]);

  const resolvedActive = useMemo(
    () => resolveRouteStops(routeStops, byId),
    [routeStops, byId]
  );
  const resolvedPreview = useMemo(
    () => resolveRouteStops(previewStops, byId),
    [previewStops, byId]
  );

  const onSelectRef = useRef(onSelectLocation);
  onSelectRef.current = onSelectLocation;

  const selectableRef = useRef(selectableAtlas);
  selectableRef.current = selectableAtlas;

  const byIdRef = useRef(byId);
  byIdRef.current = byId;

  const pausedRef = useRef(paused);
  pausedRef.current = paused;

  const routeSignature = useMemo(
    () => routeStops.map((s) => `${s.id}:${s.role}`).join("|"),
    [routeStops]
  );

  const viewBox = useMemo(() => {
    const w = MAP_WIDTH / flatZoom;
    const h = MAP_HEIGHT / flatZoom;
    const maxX = Math.max(0, MAP_WIDTH - w);
    const maxY = Math.max(0, MAP_HEIGHT - h);
    const x = clamp((MAP_WIDTH - w) / 2 + pan2d.x, 0, maxX);
    const y = clamp((MAP_HEIGHT - h) / 2 + pan2d.y, 0, maxY);
    return { x, y, w, h, text: `${x} ${y} ${w} ${h}` };
  }, [flatZoom, pan2d]);

  const matchPolygonLocation = (
    isoRaw: string | number | undefined,
    coords?: { lat: number; lng: number }
  ): JurisdictionSummary | null => {
    const iso = isoRaw !== undefined ? String(isoRaw).padStart(3, "0") : "";
    const mappedId = ISO_TO_JURISDICTION[iso];
    if (mappedId) {
      const exact = byIdRef.current.get(mappedId);
      if (exact) return exact;
    }
    if (!coords) return null;
    let nearest: JurisdictionSummary | null = null;
    let minD = 0.14;
    for (const loc of selectableRef.current) {
      const d = geoDistance([coords.lng, coords.lat], [loc.lon, loc.lat]);
      if (d < minD) {
        minD = d;
        nearest = loc;
      }
    }
    return nearest;
  };

  // Mount Three.js / globe.gl once on component mount
  useEffect(() => {
    const container = globeMountRef.current;
    if (!container) return;

    let instance: GlobeInstance | null = null;
    let controlsCleanup: (() => void) | null = null;

    try {
      const rect = container.getBoundingClientRect();
      instance = new Globe(container, {
        rendererConfig: {
          antialias: true,
          alpha: true,
          powerPreference: "high-performance",
        },
      });

      const oceanMat = new THREE.MeshPhongMaterial({
        color: "#152331",
        emissive: "#0a1118",
        specular: "#2c465e",
        shininess: 16,
      });

      instance
        .width(Math.max(320, Math.round(rect.width || window.innerWidth)))
        .height(Math.max(320, Math.round(rect.height || window.innerHeight)))
        .backgroundColor("rgba(0,0,0,0)")
        .globeMaterial(oceanMat)
        .showAtmosphere(true)
        .atmosphereColor("#7AA2C9")
        .atmosphereAltitude(0.15)
        .hexPolygonsData(countriesGeo.features)
        .hexPolygonResolution(3)
        .hexPolygonMargin(0.32)
        .hexPolygonAltitude(0.008)
        .hexPolygonColor(() => "#365066")
        .onHexPolygonClick((poly, _ev, coords) => {
          const featureObj = poly as { id?: string | number };
          const loc = matchPolygonLocation(featureObj.id, coords);
          if (loc) onSelectRef.current(loc);
        })
        .pointAltitude((d) => {
          const pt = d as {
            isFocused?: boolean;
            isSelected?: boolean;
            isPreview?: boolean;
          };
          if (pt.isFocused) return 0.058;
          if (pt.isSelected) return 0.036;
          if (pt.isPreview) return 0.03;
          return 0.014;
        })
        .pointRadius((d) => {
          const pt = d as {
            isFocused?: boolean;
            isSelected?: boolean;
            isPreview?: boolean;
          };
          if (pt.isFocused) return 0.85;
          if (pt.isSelected) return 0.58;
          if (pt.isPreview) return 0.5;
          return 0.4;
        })
        .pointColor((d) => (d as { color?: string }).color ?? DEFAULT_PIN_COLOR)
        .onPointClick((pt) => {
          const loc = (pt as { loc?: JurisdictionSummary }).loc;
          if (loc) onSelectRef.current(loc);
        })
        .arcStartLat((d) => (d as { startLat: number }).startLat)
        .arcStartLng((d) => (d as { startLng: number }).startLng)
        .arcEndLat((d) => (d as { endLat: number }).endLat)
        .arcEndLng((d) => (d as { endLng: number }).endLng)
        .arcColor((d: object) => (d as { color: [string, string] }).color)
        .arcDashLength((d) => ((d as { isPreview?: boolean }).isPreview ? 0.16 : 0.55))
        .arcDashGap((d) => ((d as { isPreview?: boolean }).isPreview ? 0.18 : 0.2))
        .arcDashAnimateTime((d) =>
          (d as { isPreview?: boolean }).isPreview ? 1100 : 1800
        )
        .arcStroke((d) => ((d as { isPreview?: boolean }).isPreview ? 0.58 : 0.78))
        .arcAltitude((d) => ((d as { isPreview?: boolean }).isPreview ? 0.36 : 0.26))
        .ringLat((d) => (d as { lat: number }).lat)
        .ringLng((d) => (d as { lng: number }).lng)
        .ringColor(
          () => (t: number) => `rgba(250, 249, 246, ${Math.max(0, 0.72 * (1 - t))})`
        )
        .ringMaxRadius(3.2)
        .ringPropagationSpeed(1.6)
        .ringRepeatPeriod(1500)
        .labelLat((d) => (d as { lat: number }).lat)
        .labelLng((d) => (d as { lng: number }).lng)
        .labelText((d) => (d as { code: string }).code)
        .labelSize(1.18)
        .labelDotRadius(0.24)
        .labelColor((d) =>
          (d as { isHighlight?: boolean }).isHighlight ? "#FAF9F6" : "#CFD9E3"
        )
        .labelResolution(2)
        .labelAltitude(0.028)
        .onLabelClick((lbl) => {
          const loc = (lbl as { loc?: JurisdictionSummary }).loc;
          if (loc) onSelectRef.current(loc);
        })
        .showPointerCursor((objType) => objType === "point" || objType === "label");

      const controls = instance.controls();
      controls.enableDamping = true;
      controls.dampingFactor = 0.08;
      controls.autoRotate = !pausedRef.current;
      controls.autoRotateSpeed = 0.24;
      controls.minDistance = 135;
      controls.maxDistance = 460;

      const onControlStart = () => {
        controls.autoRotate = false;
      };
      controls.addEventListener("start", onControlStart);
      controlsCleanup = () => {
        controls.removeEventListener("start", onControlStart);
      };

      instance.pointOfView({ lat: 24, lng: 18, altitude: 2.05 }, 0);
      globeRef.current = instance;
      setWebglReady(true);
    } catch {
      setWebglReady(false);
      setViewMode("2d");
      return;
    }

    const ro = new ResizeObserver((entries) => {
      const e = entries[0];
      if (!e || !globeRef.current) return;
      if (e.contentRect.width > 40 && e.contentRect.height > 40) {
        globeRef.current
          .width(Math.round(e.contentRect.width))
          .height(Math.round(e.contentRect.height));
      }
    });
    ro.observe(container);

    return () => {
      ro.disconnect();
      controlsCleanup?.();
      const g = globeRef.current;
      globeRef.current = null;
      if (g) {
        try {
          g.pauseAnimation();
          g.renderer()?.dispose();
        } catch {
          // Safe WebGL cleanup
        }
      }
    };
  }, []);

  // Pause/resume WebGL animation cleanly when switching to 2D or paused on mobile
  useEffect(() => {
    const g = globeRef.current;
    if (!g) return;
    if (paused || viewMode !== "3d") {
      g.pauseAnimation();
    } else {
      g.resumeAnimation();
      const el = globeMountRef.current;
      if (el) {
        const rect = el.getBoundingClientRect();
        if (rect.width > 40 && rect.height > 40) {
          g.width(Math.round(rect.width)).height(Math.round(rect.height));
        }
      }
    }
  }, [paused, viewMode]);

  // Sync points, role-colored arcs, dashed brass preview arcs, rings, and labels
  useEffect(() => {
    const g = globeRef.current;
    if (!g) return;

    const stopMap = new Map(routeStops.map((s) => [s.id, s]));
    const previewSet = new Set((previewStops ?? []).map((s) => s.id));

    const points = selectableAtlas.map((loc) => {
      const stop = stopMap.get(loc.id);
      const isFocused = loc.id === focusLocationId;
      const isPreview = !stop && previewSet.has(loc.id);
      return {
        loc,
        lat: loc.lat,
        lng: loc.lon,
        isSelected: Boolean(stop),
        isFocused,
        isPreview,
        color: isFocused
          ? FOCUSED_PIN_COLOR
          : stop
          ? ROLE_PIN_COLOR[stop.role]
          : isPreview
          ? PREVIEW_PIN_COLOR
          : DEFAULT_PIN_COLOR,
      };
    });

    const activeLegs = computeRouteLegs(resolvedActive).map((leg) => ({
      startLat: leg.from.lat,
      startLng: leg.from.lon,
      endLat: leg.to.lat,
      endLng: leg.to.lon,
      color: leg.color,
      isPreview: false,
    }));

    const previewLegs = computeRouteLegs(resolvedPreview).map((leg) => ({
      startLat: leg.from.lat,
      startLng: leg.from.lon,
      endLat: leg.to.lat,
      endLng: leg.to.lon,
      color: [PREVIEW_PIN_COLOR, "#C88A2E"] as [string, string],
      isPreview: true,
    }));

    const arcs = [...activeLegs, ...previewLegs].filter(
      (a) =>
        Math.abs(a.startLng - a.endLng) > 0.2 ||
        Math.abs(a.startLat - a.endLat) > 0.2
    );

    const focusedLoc = focusLocationId ? byId.get(focusLocationId) : null;
    const rings = focusedLoc
      ? [{ lat: focusedLoc.lat, lng: focusedLoc.lon }]
      : resolvedActive.map((r) => ({ lat: r.loc.lat, lng: r.loc.lon }));

    const labels = selectableAtlas.map((loc) => ({
      loc,
      lat: loc.lat,
      lng: loc.lon,
      code: loc.code,
      isHighlight:
        loc.id === focusLocationId ||
        stopMap.has(loc.id) ||
        previewSet.has(loc.id),
    }));

    g.pointsData(points).arcsData(arcs).ringsData(rings).labelsData(labels);
  }, [
    selectableAtlas,
    routeStops,
    previewStops,
    focusLocationId,
    resolvedActive,
    resolvedPreview,
    byId,
  ]);

  // Smoothly fly camera when focusLocationId or active route changes
  useEffect(() => {
    const focused = focusLocationId ? byId.get(focusLocationId) ?? null : null;

    if (viewMode === "3d" && globeRef.current) {
      const g = globeRef.current;
      const controls = g.controls();
      if (focused) {
        controls.autoRotate = false;
        g.pointOfView(
          {
            lat: clamp(focused.lat, -55, 55),
            lng: focused.lon,
            altitude: 1.15,
          },
          800
        );
      } else {
        const mid = getRouteMidpoint(resolvedActive);
        controls.autoRotate = !paused;
        g.pointOfView({ lat: mid.lat, lng: mid.lng, altitude: 2.05 }, 800);
      }
    } else if (viewMode === "2d") {
      if (focused) {
        const pt = flatProjection([focused.lon, focused.lat]);
        if (pt) {
          setFlatZoom(2.2);
          setPan2d({ x: pt[0] - MAP_WIDTH / 2, y: pt[1] - MAP_HEIGHT / 2 });
        }
      } else {
        setFlatZoom(1);
        setPan2d({ x: 0, y: 0 });
      }
    }
  }, [focusLocationId, routeSignature, viewMode, byId]);

  // Scroll-wheel zoom for 2D Natural Earth SVG map
  useEffect(() => {
    const el = map2dRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if (viewMode !== "2d") return;
      e.preventDefault();
      const factor = clamp(Math.exp(-e.deltaY * 0.0018), 0.84, 1.2);
      setFlatZoom((z) => clamp(Number((z * factor).toFixed(3)), 1, 5));
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [viewMode]);

  const handleZoomStep = (dir: -1 | 1) => {
    if (viewMode === "3d" && globeRef.current) {
      const pov = globeRef.current.pointOfView();
      const nextAlt = clamp(pov.altitude * (dir > 0 ? 0.76 : 1.28), 0.65, 3.4);
      globeRef.current.pointOfView({ altitude: nextAlt }, 260);
    } else {
      setFlatZoom((z) => clamp(Number((z + dir * 0.45).toFixed(2)), 1, 5));
    }
  };

  const handleResetView = () => {
    if (viewMode === "3d" && globeRef.current) {
      const focused = focusLocationId ? byId.get(focusLocationId) ?? null : null;
      const controls = globeRef.current.controls();
      if (focused) {
        controls.autoRotate = false;
        globeRef.current.pointOfView(
          {
            lat: clamp(focused.lat, -55, 55),
            lng: focused.lon,
            altitude: 1.15,
          },
          600
        );
      } else {
        const mid = getRouteMidpoint(resolvedActive);
        controls.autoRotate = !paused;
        globeRef.current.pointOfView(
          { lat: mid.lat, lng: mid.lng, altitude: 2.05 },
          600
        );
      }
    } else {
      setFlatZoom(1);
      setPan2d({ x: 0, y: 0 });
    }
  };

  // 2D drag-to-pan and pinch-to-zoom pointer handlers
  const handle2dPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (viewMode !== "2d") return;
    panMoved2dRef.current = false;
    pointers2dRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers2dRef.current.size === 2) {
      const pts = Array.from(pointers2dRef.current.values());
      pinchDist2dRef.current = Math.hypot(
        pts[0].x - pts[1].x,
        pts[0].y - pts[1].y
      );
    }
    setDragging2d(true);
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore capture errors
    }
  };

  const handle2dPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (viewMode !== "2d") return;
    const prev = pointers2dRef.current.get(e.pointerId);
    if (!prev) return;

    const dx = e.clientX - prev.x;
    const dy = e.clientY - prev.y;
    if (Math.hypot(dx, dy) > 3) panMoved2dRef.current = true;
    pointers2dRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (pointers2dRef.current.size === 2) {
      const pts = Array.from(pointers2dRef.current.values());
      const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      if (pinchDist2dRef.current && pinchDist2dRef.current > 0) {
        const ratio = clamp(dist / pinchDist2dRef.current, 0.85, 1.18);
        setFlatZoom((z) => clamp(z * ratio, 1, 5));
      }
      pinchDist2dRef.current = dist;
      return;
    }

    const rect = stageRef.current?.getBoundingClientRect();
    if (!rect) return;
    const w = MAP_WIDTH / flatZoom;
    const h = MAP_HEIGHT / flatZoom;
    const stepX = -dx * (w / Math.max(1, rect.width));
    const stepY = -dy * (h / Math.max(1, rect.height));
    setPan2d((p) => ({
      x: clamp(p.x + stepX, -(MAP_WIDTH - w) / 2, (MAP_WIDTH - w) / 2),
      y: clamp(p.y + stepY, -(MAP_HEIGHT - h) / 2, (MAP_HEIGHT - h) / 2),
    }));
  };

  const handle2dPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    pointers2dRef.current.delete(e.pointerId);
    if (pointers2dRef.current.size < 2) pinchDist2dRef.current = null;
    if (pointers2dRef.current.size === 0) {
      setDragging2d(false);
      setTimeout(() => {
        panMoved2dRef.current = false;
      }, 40);
    }
  };

  const flatActiveArcs = useMemo(() => {
    if (viewMode !== "2d" || resolvedActive.length < 2) return [];
    return computeRouteLegs(resolvedActive).map((leg, i) => {
      const interp = geoInterpolate(
        [leg.from.lon, leg.from.lat],
        [leg.to.lon, leg.to.lat]
      );
      const coords = Array.from({ length: 28 }, (_, idx) => interp(idx / 27));
      return {
        key: `active-${leg.from.id}-${leg.to.id}-${i}`,
        d:
          flatPathGen({
            type: "LineString",
            coordinates: coords,
          } as unknown as GeoPermissibleObjects) ?? "",
        color: leg.color[1],
      };
    });
  }, [viewMode, resolvedActive]);

  const flatPreviewArcs = useMemo(() => {
    if (viewMode !== "2d" || resolvedPreview.length < 2) return [];
    return computeRouteLegs(resolvedPreview).map((leg, i) => {
      const interp = geoInterpolate(
        [leg.from.lon, leg.from.lat],
        [leg.to.lon, leg.to.lat]
      );
      const coords = Array.from({ length: 28 }, (_, idx) => interp(idx / 27));
      return {
        key: `preview-${leg.from.id}-${leg.to.id}-${i}`,
        d:
          flatPathGen({
            type: "LineString",
            coordinates: coords,
          } as unknown as GeoPermissibleObjects) ?? "",
      };
    });
  }, [viewMode, resolvedPreview]);

  const stopRoleById = useMemo(
    () => new Map(routeStops.map((s) => [s.id, s.role])),
    [routeStops]
  );
  const previewSet = useMemo(
    () => new Set((previewStops ?? []).map((s) => s.id)),
    [previewStops]
  );

  return (
    <>
      <div
        ref={stageRef}
        className="fixed inset-0 bg-[#131E29] overflow-hidden select-none"
        style={{ touchAction: "none" }}
      >
        <div
          className={
            viewMode === "3d"
              ? "w-full h-full cursor-grab active:cursor-grabbing"
              : "hidden"
          }
        >
          <div ref={globeMountRef} className="w-full h-full" />
        </div>

        <div
          ref={map2dRef}
          className={
            viewMode === "2d"
              ? `w-full h-full ${dragging2d ? "cursor-grabbing" : "cursor-grab"}`
              : "hidden"
          }
          onPointerDown={handle2dPointerDown}
          onPointerMove={handle2dPointerMove}
          onPointerUp={handle2dPointerUp}
          onPointerCancel={handle2dPointerUp}
        >
          <svg
            viewBox={viewBox.text}
            preserveAspectRatio="xMidYMid slice"
            className="w-full h-full block"
          >
            <path
              d={flatGraticulePath}
              fill="none"
              stroke="rgba(250,249,246,0.08)"
              strokeWidth={0.6}
            />
            <g>
              {flatCountryPaths.map((c) => {
                const mappedLoc = c.isoId
                  ? matchPolygonLocation(c.isoId)
                  : null;
                return (
                  <path
                    key={c.key}
                    d={c.d}
                    fill="#26394B"
                    stroke="#3E5870"
                    strokeWidth={0.65}
                    className={mappedLoc ? "cursor-pointer hover:fill-[#2F475E]" : ""}
                    onClick={() => {
                      if (!panMoved2dRef.current && mappedLoc) {
                        onSelectLocation(mappedLoc);
                      }
                    }}
                  />
                );
              })}
            </g>

            {flatActiveArcs.map((arc) => (
              <path
                key={arc.key}
                d={arc.d}
                fill="none"
                stroke={arc.color}
                strokeWidth={2.4}
              />
            ))}

            {flatPreviewArcs.map((arc) => (
              <path
                key={arc.key}
                d={arc.d}
                fill="none"
                stroke={PREVIEW_PIN_COLOR}
                strokeWidth={2}
                strokeDasharray="5 5"
                className="globe-arc-flow"
              />
            ))}

            {selectableAtlas.map((loc) => {
              const pt = flatProjection([loc.lon, loc.lat]);
              if (!pt) return null;
              const role = stopRoleById.get(loc.id);
              const isFocused = loc.id === focusLocationId;
              const isPreview = !role && previewSet.has(loc.id);
              const scale = clamp(viewBox.w / MAP_WIDTH, 0.4, 1);
              const r = (isFocused ? 7.5 : role ? 6.2 : isPreview ? 5.6 : 4.2) * scale;
              const fill = isFocused
                ? FOCUSED_PIN_COLOR
                : role
                ? ROLE_PIN_COLOR[role]
                : isPreview
                ? PREVIEW_PIN_COLOR
                : "#5E7790";

              return (
                <g
                  key={loc.id}
                  transform={`translate(${pt[0]}, ${pt[1]})`}
                  className="cursor-pointer"
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={() => {
                    if (!panMoved2dRef.current) onSelectLocation(loc);
                  }}
                >
                  <circle
                    r={r}
                    fill={fill}
                    stroke={isFocused ? "#0B4F3A" : "#131E29"}
                    strokeWidth={isFocused ? 2 : 1.4}
                  />
                  {(Boolean(role) || isFocused || isPreview) && (
                    <text
                      y={-r - 4 * scale}
                      textAnchor="middle"
                      fontSize={10 * scale}
                      fontWeight={700}
                      fill="#FAF9F6"
                    >
                      {loc.code}
                    </text>
                  )}
                </g>
              );
            })}
          </svg>
        </div>
      </div>

      {/* Bottom-Right Google Maps Corner Stack */}
      <div className="fixed right-4 bottom-4 z-30 flex flex-col gap-1.5">
        <button
          type="button"
          aria-label="Zoom in"
          onClick={() => handleZoomStep(1)}
          className="h-[38px] w-[38px] rounded-[8px] border-[1.5px] border-[#111110]/22 bg-[#FAF9F6] text-[#111110] hover:bg-[#F1EFE9] shadow-[2px_2px_0_rgba(17,17,16,0.14)] flex items-center justify-center cursor-pointer transition-colors"
        >
          <Plus size={16} />
        </button>
        <button
          type="button"
          aria-label="Zoom out"
          onClick={() => handleZoomStep(-1)}
          className="h-[38px] w-[38px] rounded-[8px] border-[1.5px] border-[#111110]/22 bg-[#FAF9F6] text-[#111110] hover:bg-[#F1EFE9] shadow-[2px_2px_0_rgba(17,17,16,0.14)] flex items-center justify-center cursor-pointer transition-colors"
        >
          <Minus size={16} />
        </button>
        <button
          type="button"
          aria-label={viewMode === "3d" ? "Switch to 2D map" : "Switch to 3D globe"}
          disabled={viewMode === "2d" && !webglReady}
          onClick={() => setViewMode((m) => (m === "3d" ? "2d" : "3d"))}
          className="h-[38px] w-[38px] rounded-[8px] border-[1.5px] border-[#111110]/22 bg-[#FAF9F6] text-[#111110] hover:bg-[#F1EFE9] shadow-[2px_2px_0_rgba(17,17,16,0.14)] font-mono-code text-[11px] font-semibold flex items-center justify-center cursor-pointer transition-colors disabled:opacity-45"
        >
          {viewMode === "3d" ? "2D" : "3D"}
        </button>
        <button
          type="button"
          aria-label="Reset globe view"
          onClick={handleResetView}
          className="h-[38px] w-[38px] rounded-[8px] border-[1.5px] border-[#111110]/22 bg-[#FAF9F6] text-[#111110] hover:bg-[#F1EFE9] shadow-[2px_2px_0_rgba(17,17,16,0.14)] flex items-center justify-center cursor-pointer transition-colors"
        >
          <RotateCcw size={15} />
        </button>
      </div>
    </>
  );
}
