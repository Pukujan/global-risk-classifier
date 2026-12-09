import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  geoDistance,
  geoGraticule10,
  geoInterpolate,
  geoNaturalEarth1,
  geoOrthographic,
  geoPath,
  type GeoPermissibleObjects,
} from "d3-geo";
import { feature } from "topojson-client";
import worldAtlas from "world-atlas/countries-110m.json";
import {
  ArrowLeft,
  Globe,
  GripVertical,
  Map as MapIcon,
  Minus,
  Plus,
  RotateCcw,
  Search,
  Sparkles,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import type { JurisdictionSummary } from "../../server/types.js";
import type { ProductTemplate } from "../../server/catalog.js";

interface WorldMapDrawerProps {
  open: boolean;
  atlas: JurisdictionSummary[];
  selectedLocations: string[];
  progressByJurisdiction: Record<string, { message: string; progress: number }>;
  isRunning: boolean;
  activeProductName?: string;
  quickProducts?: ProductTemplate[];
  onClose: () => void;
  onToggleLocation: (id: string) => void;
  onAddLocation: (id: string) => void;
  onSelectProductQuick?: (tpl: ProductTemplate) => void;
  onDropProductOnMap: (
    productJson: string,
    nearestCandidates: JurisdictionSummary[]
  ) => void;
  onRunResearch?: () => void;
}

type RegionPreset = "world" | "americas" | "europe" | "middle_east" | "asia";
type ViewMode = "3d" | "2d";

const GLOBE_SIZE = 440;
const GLOBE_CENTER = GLOBE_SIZE / 2;
const GLOBE_BASE_SCALE = 186;

const MAP_WIDTH = 920;
const MAP_HEIGHT = 480;

const REGION_PRESETS: Record<
  RegionPreset,
  {
    label: string;
    rotate: [number, number, number];
    globeZoom: number;
    vb: { x: number; y: number; w: number; h: number };
  }
> = {
  world: {
    label: "World",
    rotate: [25, -20, 0],
    globeZoom: 1,
    vb: { x: 0, y: 12, w: 920, h: 458 },
  },
  americas: {
    label: "Americas",
    rotate: [94, -36, 0],
    globeZoom: 1.75,
    vb: { x: 105, y: 40, w: 280, h: 250 },
  },
  europe: {
    label: "Europe",
    rotate: [-10, -49, 0],
    globeZoom: 2.15,
    vb: { x: 395, y: 42, w: 185, h: 145 },
  },
  middle_east: {
    label: "Middle East",
    rotate: [-49, -25, 0],
    globeZoom: 2.1,
    vb: { x: 500, y: 118, w: 210, h: 160 },
  },
  asia: {
    label: "Asia",
    rotate: [-116, -33, 0],
    globeZoom: 1.75,
    vb: { x: 605, y: 72, w: 285, h: 245 },
  },
};

const flatProjection = geoNaturalEarth1()
  .scale(168)
  .translate([MAP_WIDTH / 2, MAP_HEIGHT / 2 + 18]);
const flatPathGen = geoPath(flatProjection);

// Precompute Natural Earth vector geometry once at module load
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
const graticuleGeo = geoGraticule10();
const flatGraticulePath = flatPathGen(graticuleGeo) ?? "";
const flatCountryPaths = countriesGeo.features.map((f, idx) => ({
  key: String(f.id ?? idx),
  d: flatPathGen(f as unknown as GeoPermissibleObjects) ?? "",
}));

const AMBIENT_STARS = Array.from({ length: 34 }, (_, i) => ({
  id: i,
  cx: ((i * 97 + 29) % 416) + 12,
  cy: ((i * 61 + 43) % 416) + 12,
  r: i % 4 === 0 ? 1.35 : 0.85,
  opacity: i % 3 === 0 ? 0.42 : 0.2,
}));

function clamp(val: number, min: number, max: number) {
  return Math.max(min, Math.min(max, val));
}

function shortestLonDelta(fromLon: number, toLon: number) {
  return ((((toLon - fromLon) % 360) + 540) % 360) - 180;
}

export function WorldMapDrawer({
  open,
  atlas,
  selectedLocations,
  progressByJurisdiction,
  isRunning,
  activeProductName,
  quickProducts = [],
  onClose,
  onToggleLocation,
  onAddLocation,
  onSelectProductQuick,
  onDropProductOnMap,
  onRunResearch,
}: WorldMapDrawerProps) {
  const [viewMode, setViewMode] = useState<ViewMode>("3d");
  const [search, setSearch] = useState("");
  const [searchFocused, setSearchFocused] = useState(false);
  const [region, setRegion] = useState<RegionPreset>("world");

  // 3D globe state
  const [rotation, setRotation] = useState<[number, number, number]>(
    REGION_PRESETS.world.rotate
  );
  const [globeZoom, setGlobeZoom] = useState(1);

  // 2D map state
  const [flatZoom, setFlatZoom] = useState(1);
  const [pan2d, setPan2d] = useState<{ x: number; y: number }>({ x: 0, y: 0 });

  // Interaction & animation state
  const [dragOver, setDragOver] = useState(false);
  const [dragCursor, setDragCursor] = useState<{ x: number; y: number } | null>(
    null
  );
  const [shockwave, setShockwave] = useState<{
    x: number;
    y: number;
    key: number;
  } | null>(null);
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [isPointerDragging, setIsPointerDragging] = useState(false);
  const [animPhase, setAnimPhase] = useState(0);

  const mapBoxRef = useRef<HTMLDivElement | null>(null);
  const pointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const pinchDistRef = useRef<number | null>(null);
  const dragMovedRef = useRef(false);
  const lastInteractAtRef = useRef(0);
  const flightRafRef = useRef<number | null>(null);

  const rotationRef = useRef(rotation);
  rotationRef.current = rotation;
  const globeZoomRef = useRef(globeZoom);
  globeZoomRef.current = globeZoom;
  const flatZoomRef = useRef(flatZoom);
  flatZoomRef.current = flatZoom;
  const pan2dRef = useRef(pan2d);
  pan2dRef.current = pan2d;
  const regionRef = useRef(region);
  regionRef.current = region;
  const viewModeRef = useRef(viewMode);
  viewModeRef.current = viewMode;
  const hoveredIdRef = useRef(hoveredId);
  hoveredIdRef.current = hoveredId;
  const dragOverRef = useRef(dragOver);
  dragOverRef.current = dragOver;

  const stopFlight = useCallback(() => {
    if (flightRafRef.current !== null) {
      cancelAnimationFrame(flightRafRef.current);
      flightRafRef.current = null;
    }
  }, []);

  const flyTo = useCallback(
    (targetRot: [number, number, number], targetZoom?: number) => {
      stopFlight();
      const startRot = rotationRef.current;
      const startZoom = globeZoomRef.current;
      const endZoom = targetZoom ?? startZoom;
      const dLon = shortestLonDelta(startRot[0], targetRot[0]);
      const dLat = clamp(targetRot[1], -72, 72) - startRot[1];
      const startTime = performance.now();
      const duration = 560;

      const step = (now: number) => {
        const rawT = Math.min(1, (now - startTime) / duration);
        const eased = 1 - Math.pow(1 - rawT, 3);
        setRotation([
          startRot[0] + dLon * eased,
          startRot[1] + dLat * eased,
          0,
        ]);
        if (targetZoom !== undefined) {
          setGlobeZoom(startZoom + (endZoom - startZoom) * eased);
        }
        if (rawT < 1) {
          flightRafRef.current = requestAnimationFrame(step);
        } else {
          flightRafRef.current = null;
        }
      };
      flightRafRef.current = requestAnimationFrame(step);
    },
    [stopFlight]
  );

  useEffect(() => () => stopFlight(), [stopFlight]);

  // Clear shockwave after animation finishes
  useEffect(() => {
    if (!shockwave) return;
    const t = setTimeout(() => setShockwave(null), 900);
    return () => clearTimeout(t);
  }, [shockwave]);

  // Compute current 2D viewBox from region + zoom + pan
  const computeViewBox = useCallback(
    (r: RegionPreset, z: number, pan: { x: number; y: number }) => {
      const base = REGION_PRESETS[r].vb;
      const w = base.w / z;
      const h = base.h / z;
      const maxX = Math.max(0, MAP_WIDTH - w);
      const maxY = Math.max(12, MAP_HEIGHT - 10 - h);
      const x = clamp(base.x + (base.w - w) / 2 + pan.x, 0, maxX);
      const y = clamp(base.y + (base.h - h) / 2 + pan.y, 12, maxY);
      return { x, y, w, h, text: `${x} ${y} ${w} ${h}` };
    },
    []
  );

  const viewBox = useMemo(
    () => computeViewBox(region, flatZoom, pan2d),
    [computeViewBox, region, flatZoom, pan2d]
  );

  // Smooth non-passive scroll-wheel zoom anchored on viewport
  useEffect(() => {
    const el = mapBoxRef.current;
    if (!el || !open) return;

    const handleWheel = (e: WheelEvent) => {
      e.preventDefault();
      e.stopPropagation();
      stopFlight();
      lastInteractAtRef.current = Date.now();

      const rawFactor = Math.exp(-e.deltaY * 0.0018);
      const factor = clamp(rawFactor, 0.84, 1.2);

      if (viewModeRef.current === "3d") {
        setGlobeZoom((z) => clamp(Number((z * factor).toFixed(4)), 0.75, 3.6));
        return;
      }

      const rect = el.getBoundingClientRect();
      const relX = clamp((e.clientX - rect.left) / Math.max(1, rect.width), 0, 1);
      const relY = clamp((e.clientY - rect.top) / Math.max(1, rect.height), 0, 1);

      const curReg = regionRef.current;
      const base = REGION_PRESETS[curReg].vb;
      const curZoom = flatZoomRef.current;
      const nextZoom = clamp(Number((curZoom * factor).toFixed(4)), 1, 5);
      if (nextZoom === curZoom) return;

      const curVb = computeViewBox(curReg, curZoom, pan2dRef.current);
      const cursorSvgX = curVb.x + relX * curVb.w;
      const cursorSvgY = curVb.y + relY * curVb.h;

      const nextW = base.w / nextZoom;
      const nextH = base.h / nextZoom;
      const targetVbX = cursorSvgX - relX * nextW;
      const targetVbY = cursorSvgY - relY * nextH;

      const nextPanX = targetVbX - (base.x + (base.w - nextW) / 2);
      const nextPanY = targetVbY - (base.y + (base.h - nextH) / 2);

      const clampedNextVb = computeViewBox(curReg, nextZoom, {
        x: nextPanX,
        y: nextPanY,
      });

      setFlatZoom(nextZoom);
      setPan2d({
        x: clampedNextVb.x - (base.x + (base.w - nextW) / 2),
        y: clampedNextVb.y - (base.y + (base.h - nextH) / 2),
      });
    };

    el.addEventListener("wheel", handleWheel, { passive: false });
    return () => el.removeEventListener("wheel", handleWheel);
  }, [open, stopFlight, computeViewBox]);

  // Idle gentle globe spin + smooth arc orb clock
  const needsOrbAnimation = selectedLocations.length >= 2 || isRunning;
  useEffect(() => {
    if (!open) return;
    const prefersReduced =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (prefersReduced) return;

    let rafId = 0;
    let lastTime = performance.now();

    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;

      if (needsOrbAnimation) {
        setAnimPhase((p) => (p + dt * 0.42) % 1);
      }

      const recentlyInteracted = Date.now() - lastInteractAtRef.current < 3400;
      if (
        viewModeRef.current === "3d" &&
        !isPointerDragging &&
        !hoveredIdRef.current &&
        !dragOverRef.current &&
        flightRafRef.current === null &&
        !recentlyInteracted
      ) {
        setRotation(([lon, lat, roll]) => [lon + dt * 6.5, lat, roll]);
      }

      rafId = requestAnimationFrame(tick);
    };

    if (viewMode === "3d" || needsOrbAnimation) {
      rafId = requestAnimationFrame(tick);
    }
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [open, viewMode, needsOrbAnimation, isPointerDragging]);

  // Dynamic 3D orthographic projection for current rotation + zoom
  const globeProjection = useMemo(
    () =>
      geoOrthographic()
        .scale(GLOBE_BASE_SCALE * globeZoom)
        .translate([GLOBE_CENTER, GLOBE_CENTER])
        .rotate(rotation)
        .clipAngle(90),
    [rotation, globeZoom]
  );

  const globePathGen = useMemo(
    () => geoPath(globeProjection),
    [globeProjection]
  );

  const globeSpherePath = useMemo(
    () => globePathGen({ type: "Sphere" }) ?? "",
    [globePathGen]
  );
  const globeGraticulePath = useMemo(
    () => globePathGen(graticuleGeo) ?? "",
    [globePathGen]
  );
  const globeCountryPaths = useMemo(
    () =>
      countriesGeo.features.map((f, idx) => ({
        key: String(f.id ?? idx),
        d: globePathGen(f as unknown as GeoPermissibleObjects) ?? "",
      })),
    [globePathGen]
  );

  const byId = useMemo(() => new Map(atlas.map((j) => [j.id, j])), [atlas]);

  // Visible pins on the current projection (filtered for umbrella aggregates)
  const visiblePins = useMemo(() => {
    const centerGeo: [number, number] = [-rotation[0], -rotation[1]];
    return atlas
      .filter((loc) => !["nys", "us", "eu"].includes(loc.id))
      .map((loc) => {
        if (viewMode === "3d") {
          const dist = geoDistance(centerGeo, [loc.lon, loc.lat]);
          if (dist > Math.PI / 2 - 0.04) return null;
          const pt = globeProjection([loc.lon, loc.lat]);
          if (!pt) return null;
          const edgeFade = dist > 1.32 ? clamp(1 - (dist - 1.32) / 0.25, 0.25, 1) : 1;
          return { loc, cx: pt[0], cy: pt[1], opacity: edgeFade };
        }
        const pt = flatProjection([loc.lon, loc.lat]) ?? [
          MAP_WIDTH / 2,
          MAP_HEIGHT / 2,
        ];
        return { loc, cx: pt[0], cy: pt[1], opacity: 1 };
      })
      .filter((p): p is NonNullable<typeof p> => p !== null);
  }, [atlas, viewMode, globeProjection, rotation]);

  // City-to-city geodesic arcs & traveling signal orbs
  const cityArcs = useMemo(() => {
    const selectedObjs = selectedLocations
      .map((id) => byId.get(id))
      .filter((j): j is JurisdictionSummary => Boolean(j));
    if (selectedObjs.length < 2) return [];

    const pairs: Array<[JurisdictionSummary, JurisdictionSummary]> = [];
    const seen = new Set<string>();
    const pushPair = (a: JurisdictionSummary, b: JurisdictionSummary) => {
      if (a.id === b.id) return;
      if (Math.abs(a.lon - b.lon) < 0.05 && Math.abs(a.lat - b.lat) < 0.05) {
        return;
      }
      const key = [a.id, b.id].sort().join("::");
      if (seen.has(key)) return;
      seen.add(key);
      pairs.push([a, b]);
    };

    for (let i = 0; i < selectedObjs.length - 1; i++) {
      pushPair(selectedObjs[i], selectedObjs[i + 1]);
    }
    if (selectedObjs.length >= 3) {
      for (let i = 2; i < selectedObjs.length; i++) {
        pushPair(selectedObjs[0], selectedObjs[i]);
      }
    }

    const activeGen = viewMode === "3d" ? globePathGen : flatPathGen;
    const activeProj = viewMode === "3d" ? globeProjection : flatProjection;
    const centerGeo: [number, number] = [-rotation[0], -rotation[1]];

    return pairs.slice(0, 10).map(([from, to], idx) => {
      const interp = geoInterpolate([from.lon, from.lat], [to.lon, to.lat]);
      const coords: Array<[number, number]> = [];
      const steps = 28;
      for (let s = 0; s <= steps; s++) {
        coords.push(interp(s / steps));
      }
      const lineGeo: GeoPermissibleObjects = {
        type: "LineString",
        coordinates: coords,
      };
      const d = activeGen(lineGeo) ?? "";

      const orbT = (animPhase * (isRunning ? 1.8 : 0.75) + idx * 0.27) % 1;
      const orbCoord = interp(orbT);
      let orbPt: [number, number] | null = null;
      if (viewMode === "3d") {
        if (geoDistance(centerGeo, orbCoord) < Math.PI / 2 - 0.03) {
          orbPt = activeProj(orbCoord);
        }
      } else {
        orbPt = activeProj(orbCoord);
      }

      return {
        key: `${from.id}-${to.id}`,
        d,
        orbPt,
      };
    });
  }, [
    selectedLocations,
    byId,
    viewMode,
    globePathGen,
    globeProjection,
    rotation,
    animPhase,
    isRunning,
  ]);

  const suggestions = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return atlas.slice(0, 6);
    return atlas
      .filter(
        (j) =>
          j.name.toLowerCase().includes(q) ||
          j.id.toLowerCase().includes(q) ||
          j.code.toLowerCase().includes(q)
      )
      .slice(0, 7);
  }, [atlas, search]);

  const focusLocation = useCallback(
    (loc: JurisdictionSummary) => {
      setRegion(loc.region);
      if (viewMode === "3d") {
        flyTo([-loc.lon, -loc.lat, 0], Math.max(globeZoomRef.current, 1.55));
      } else {
        setFlatZoom(1.4);
        setPan2d({ x: 0, y: 0 });
      }
    },
    [viewMode, flyTo]
  );

  const selectRegion = useCallback(
    (key: RegionPreset) => {
      setRegion(key);
      if (viewMode === "3d") {
        flyTo(REGION_PRESETS[key].rotate, REGION_PRESETS[key].globeZoom);
      } else {
        setFlatZoom(1);
        setPan2d({ x: 0, y: 0 });
      }
    },
    [viewMode, flyTo]
  );

  const adjustZoomButton = (delta: number) => {
    stopFlight();
    lastInteractAtRef.current = Date.now();
    if (viewMode === "3d") {
      setGlobeZoom((z) => clamp(Number((z + delta * 0.35).toFixed(2)), 0.75, 3.6));
    } else {
      setFlatZoom((z) => clamp(Number((z + delta * 0.45).toFixed(2)), 1, 5));
    }
  };

  const resetView = () => {
    lastInteractAtRef.current = Date.now();
    setRegion("world");
    if (viewMode === "3d") {
      flyTo(REGION_PRESETS.world.rotate, 1);
    } else {
      setFlatZoom(1);
      setPan2d({ x: 0, y: 0 });
    }
  };

  // Unified pointer handlers (mouse drag, touch drag, 2-finger pinch zoom)
  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    stopFlight();
    lastInteractAtRef.current = Date.now();
    dragMovedRef.current = false;
    pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointersRef.current.size === 2) {
      const pts = Array.from(pointersRef.current.values());
      pinchDistRef.current = Math.hypot(
        pts[0].x - pts[1].x,
        pts[0].y - pts[1].y
      );
    }
    setIsPointerDragging(true);
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore capture errors on synthetic events
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const prev = pointersRef.current.get(e.pointerId);
    if (!prev) return;
    lastInteractAtRef.current = Date.now();

    const dx = e.clientX - prev.x;
    const dy = e.clientY - prev.y;
    if (Math.hypot(dx, dy) > 2.5) {
      dragMovedRef.current = true;
    }
    pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    // Two-finger pinch zoom
    if (pointersRef.current.size === 2) {
      const pts = Array.from(pointersRef.current.values());
      const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      if (pinchDistRef.current && pinchDistRef.current > 0) {
        const ratio = clamp(dist / pinchDistRef.current, 0.85, 1.18);
        if (viewMode === "3d") {
          setGlobeZoom((z) => clamp(z * ratio, 0.75, 3.6));
        } else {
          setFlatZoom((z) => clamp(z * ratio, 1, 5));
        }
      }
      pinchDistRef.current = dist;
      return;
    }

    // Single-pointer drag: rotate in 3D, pan in 2D
    if (viewMode === "3d") {
      const sens = 0.36 / globeZoomRef.current;
      setRotation(([lon, lat]) => [
        lon + dx * sens,
        clamp(lat - dy * sens, -75, 75),
        0,
      ]);
    } else if (mapBoxRef.current) {
      const rect = mapBoxRef.current.getBoundingClientRect();
      const base = REGION_PRESETS[region].vb;
      const w = base.w / flatZoomRef.current;
      const h = base.h / flatZoomRef.current;
      const stepX = -dx * (w / Math.max(1, rect.width));
      const stepY = -dy * (h / Math.max(1, rect.height));
      setPan2d((p) => {
        const nextPan = { x: p.x + stepX, y: p.y + stepY };
        const clampedVb = computeViewBox(region, flatZoomRef.current, nextPan);
        return {
          x: clampedVb.x - (base.x + (base.w - w) / 2),
          y: clampedVb.y - (base.y + (base.h - h) / 2),
        };
      });
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    pointersRef.current.delete(e.pointerId);
    if (pointersRef.current.size < 2) {
      pinchDistRef.current = null;
    }
    if (pointersRef.current.size === 0) {
      setIsPointerDragging(false);
      setTimeout(() => {
        dragMovedRef.current = false;
      }, 40);
    }
  };

  // Active city progress for live HUD
  const activeResearchEntry = useMemo(() => {
    if (!isRunning) return null;
    const inFlight = selectedLocations
      .map((id) => ({ id, prog: progressByJurisdiction[id] }))
      .find((entry) => !entry.prog || entry.prog.progress < 100);
    if (!inFlight) return null;
    return {
      name: byId.get(inFlight.id)?.name ?? inFlight.id,
      progress: inFlight.prog?.progress ?? 12,
    };
  }, [isRunning, selectedLocations, progressByJurisdiction, byId]);

  const zoomPercent = Math.round(
    (viewMode === "3d" ? globeZoom : flatZoom) * 100
  );
  const pinScale =
    viewMode === "3d"
      ? clamp(1 / Math.sqrt(globeZoom), 0.55, 1.05)
      : clamp(viewBox.w / MAP_WIDTH, 0.42, 1);

  return (
    <aside
      className={`map-drawer${open ? " open" : ""}`}
      aria-label="Interactive 3D globe and compliance map"
      aria-hidden={!open}
    >
      <div className="map-drawer-inner">
        <header className="map-drawer-head">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="secondary"
                size="xs"
                className="map-back-chat-btn"
                onClick={onClose}
              >
                <ArrowLeft size={13} />
                <span>Chat</span>
              </Button>
              <h3>{viewMode === "3d" ? "3D Global Atlas" : "Flat World Map"}</h3>
            </div>
            <p>Drag globe to spin, scroll to zoom, or drop a product to trace</p>
          </div>
          <div className="map-head-actions">
            <div className="view-mode-toggle" role="group" aria-label="Map view">
              <button
                type="button"
                className={viewMode === "3d" ? "active" : ""}
                onClick={() => setViewMode("3d")}
              >
                <Globe size={13} />
                <span>3D</span>
              </button>
              <button
                type="button"
                className={viewMode === "2d" ? "active" : ""}
                onClick={() => setViewMode("2d")}
              >
                <MapIcon size={13} />
                <span>2D</span>
              </button>
            </div>
            <button
              type="button"
              className="icon-btn"
              onClick={onClose}
              aria-label="Close map"
            >
              <X size={16} />
            </button>
          </div>
        </header>

        {quickProducts.length > 0 && (
          <div className="quick-drag-dock" aria-label="Quick drag products onto map">
            <span className="quick-drag-label">Drag onto globe:</span>
            <div className="quick-drag-chips">
              {quickProducts.map((tpl) => (
                <button
                  key={tpl.id}
                  type="button"
                  draggable
                  onDragStart={(e) => {
                    const serialized = JSON.stringify(tpl);
                    e.dataTransfer.effectAllowed = "copy";
                    e.dataTransfer.setData("application/x-grc-product", serialized);
                    e.dataTransfer.setData("text/plain", serialized);
                  }}
                  onClick={() => onSelectProductQuick?.(tpl)}
                  className="quick-drag-chip"
                  title="Drag onto the globe or tap to select"
                >
                  <GripVertical size={11} />
                  <span>{tpl.name}</span>
                </button>
              ))}
            </div>
          </div>
        )}

        <div className="map-search-wrap">
          <div className="map-search-box">
            <Search size={14} className="search-ico" />
            <input
              aria-label="Search country, state, or city"
              placeholder="Search city, state, or country (e.g., Tokyo, California, UAE)..."
              value={search}
              onFocus={() => setSearchFocused(true)}
              onBlur={() => setTimeout(() => setSearchFocused(false), 160)}
              onChange={(e) => {
                setSearch(e.target.value);
                setSearchFocused(true);
              }}
            />
          </div>

          {searchFocused && (
            <div className="search-dropdown" role="listbox">
              {suggestions.map((loc) => {
                const added = selectedLocations.includes(loc.id);
                return (
                  <button
                    key={loc.id}
                    type="button"
                    className="dropdown-item"
                    onMouseDown={(e) => {
                      e.preventDefault();
                      onAddLocation(loc.id);
                      focusLocation(loc);
                      setSearch("");
                      setSearchFocused(false);
                    }}
                  >
                    <span>
                      {loc.name}
                      <small>
                        {loc.reviewedChecklist
                          ? " · Verified rules"
                          : " · Early preview"}
                      </small>
                    </span>
                    <span className={added ? "tag-added" : "tag-add"}>
                      {added ? "Selected" : "+ Add"}
                    </span>
                  </button>
                );
              })}
              {search.trim().length > 1 && suggestions.length === 0 && (
                <button
                  type="button"
                  className="dropdown-item"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    onAddLocation(search.trim());
                    setSearch("");
                    setSearchFocused(false);
                  }}
                >
                  <span>Search "{search.trim()}" as early preview</span>
                  <span className="tag-add">+ Add</span>
                </button>
              )}
            </div>
          )}
        </div>

        <div className="region-bar">
          <div className="region-pills">
            {(Object.keys(REGION_PRESETS) as RegionPreset[]).map((key) => (
              <button
                key={key}
                type="button"
                className={`region-pill${region === key ? " active" : ""}`}
                onClick={() => selectRegion(key)}
              >
                {REGION_PRESETS[key].label}
              </button>
            ))}
          </div>
          <div className="zoom-btns">
            <button
              type="button"
              className="icon-btn-sm"
              aria-label="Zoom out"
              onClick={() => adjustZoomButton(-1)}
            >
              <Minus size={13} />
            </button>
            <button
              type="button"
              className="zoom-readout-btn"
              title="Reset zoom"
              aria-label="Reset zoom"
              onClick={resetView}
            >
              {zoomPercent}%
            </button>
            <button
              type="button"
              className="icon-btn-sm"
              aria-label="Zoom in"
              onClick={() => adjustZoomButton(1)}
            >
              <Plus size={13} />
            </button>
            <button
              type="button"
              className="icon-btn-sm"
              aria-label="Reset view"
              title="Reset globe"
              onClick={resetView}
            >
              <RotateCcw size={12} />
            </button>
          </div>
        </div>

        <div
          ref={mapBoxRef}
          className={`vector-map-box mode-${viewMode}${dragOver ? " drag-over" : ""}${
            isPointerDragging ? " dragging" : ""
          }`}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          onDragOver={(e) => {
            const hasProductType =
              e.dataTransfer.types.includes("application/x-grc-product") ||
              e.dataTransfer.types.includes("text/plain");
            if (hasProductType) {
              e.preventDefault();
              e.dataTransfer.dropEffect = "copy";
              setDragOver(true);
              const rect = e.currentTarget.getBoundingClientRect();
              setDragCursor({
                x: clamp(((e.clientX - rect.left) / rect.width) * 100, 5, 95),
                y: clamp(((e.clientY - rect.top) / rect.height) * 100, 5, 95),
              });
            }
          }}
          onDragLeave={() => {
            setDragOver(false);
            setDragCursor(null);
          }}
          onDrop={(e) => {
            const raw =
              e.dataTransfer.getData("application/x-grc-product") ||
              e.dataTransfer.getData("text/plain");
            setDragOver(false);
            setDragCursor(null);
            if (!raw) return;
            try {
              const parsed = JSON.parse(raw) as { id?: string; type?: string };
              if (!parsed || !parsed.type) return;
            } catch {
              return;
            }
            e.preventDefault();

            const rect = e.currentTarget.getBoundingClientRect();
            const svgW = viewMode === "3d" ? GLOBE_SIZE : viewBox.w;
            const svgH = viewMode === "3d" ? GLOBE_SIZE : viewBox.h;
            const originX = viewMode === "3d" ? 0 : viewBox.x;
            const originY = viewMode === "3d" ? 0 : viewBox.y;

            const svgX =
              originX + ((e.clientX - rect.left) / Math.max(1, rect.width)) * svgW;
            const svgY =
              originY + ((e.clientY - rect.top) / Math.max(1, rect.height)) * svgH;

            setShockwave({ x: svgX, y: svgY, key: Date.now() });

            const pool =
              visiblePins.length > 0
                ? visiblePins
                : atlas.map((loc) => ({ loc, cx: GLOBE_CENTER, cy: GLOBE_CENTER }));

            const nearest = [...pool]
              .map((p) => ({
                loc: p.loc,
                dist: Math.hypot(p.cx - svgX, p.cy - svgY),
              }))
              .sort((a, b) => a.dist - b.dist)
              .slice(0, 3)
              .map((x) => x.loc);

            if (nearest[0] && viewMode === "3d") {
              flyTo([-nearest[0].lon, -nearest[0].lat, 0], Math.max(globeZoomRef.current, 1.45));
            }
            onDropProductOnMap(raw, nearest);
          }}
        >
          <svg
            viewBox={
              viewMode === "3d" ? `0 0 ${GLOBE_SIZE} ${GLOBE_SIZE}` : viewBox.text
            }
            className="vector-svg"
            role="img"
            aria-label={
              viewMode === "3d"
                ? "Interactive 3D Earth globe with city links"
                : "Natural Earth interactive world map"
            }
          >
            <defs>
              <radialGradient id="globe-ocean" cx="35%" cy="30%" r="70%">
                <stop offset="0%" stopColor="#214064" />
                <stop offset="55%" stopColor="#102138" />
                <stop offset="100%" stopColor="#07101c" />
              </radialGradient>
              <radialGradient id="globe-atmo" cx="50%" cy="50%" r="50%">
                <stop offset="82%" stopColor="rgba(52, 211, 153, 0)" />
                <stop offset="94%" stopColor="rgba(56, 189, 248, 0.22)" />
                <stop offset="100%" stopColor="rgba(52, 211, 153, 0)" />
              </radialGradient>
              <filter id="arc-glow" x="-30%" y="-30%" width="160%" height="160%">
                <feGaussianBlur stdDeviation="2.6" result="blur" />
                <feMerge>
                  <feMergeNode in="blur" />
                  <feMergeNode in="SourceGraphic" />
                </feMerge>
              </filter>
            </defs>

            {viewMode === "3d" ? (
              <>
                {/* Ambient subtle starfield */}
                <g className="globe-stars" aria-hidden="true">
                  {AMBIENT_STARS.map((s) => (
                    <circle
                      key={s.id}
                      cx={s.cx}
                      cy={s.cy}
                      r={s.r}
                      fill="#cbd5e1"
                      opacity={s.opacity}
                    />
                  ))}
                </g>

                {/* Outer atmosphere rim */}
                <circle
                  cx={GLOBE_CENTER}
                  cy={GLOBE_CENTER}
                  r={GLOBE_BASE_SCALE * globeZoom + 14}
                  fill="url(#globe-atmo)"
                  pointerEvents="none"
                />

                {/* 3D Ocean sphere */}
                <path
                  d={globeSpherePath}
                  fill="url(#globe-ocean)"
                  className="globe-sphere-rim"
                />
                <path d={globeGraticulePath} className="map-graticule" />
                <g>
                  {globeCountryPaths.map((c) => (
                    <path key={c.key} d={c.d} className="map-country" />
                  ))}
                </g>
              </>
            ) : (
              <>
                <path d={flatGraticulePath} className="map-graticule" />
                <g>
                  {flatCountryPaths.map((c) => (
                    <path key={c.key} d={c.d} className="map-country" />
                  ))}
                </g>
              </>
            )}

            {/* Animated geodesic city-to-city arcs */}
            <g className="globe-arcs-layer" filter="url(#arc-glow)">
              {cityArcs.map((arc) => (
                <g key={arc.key}>
                  {arc.d && (
                    <>
                      <path
                        d={arc.d}
                        className="globe-arc-base"
                        strokeWidth={(viewMode === "3d" ? 2.2 : 2.6) * pinScale}
                      />
                      <path
                        d={arc.d}
                        className={`globe-arc-flow${isRunning ? " running" : ""}`}
                        strokeWidth={(viewMode === "3d" ? 1.8 : 2.2) * pinScale}
                      />
                    </>
                  )}
                  {arc.orbPt && (
                    <g transform={`translate(${arc.orbPt[0]}, ${arc.orbPt[1]})`}>
                      <circle
                        r={(isRunning ? 6.5 : 5) * pinScale}
                        fill="rgba(52, 211, 153, 0.35)"
                      />
                      <circle
                        r={(isRunning ? 3 : 2.4) * pinScale}
                        fill="#ecfdf5"
                      />
                    </g>
                  )}
                </g>
              ))}
            </g>

            {/* City pins */}
            {visiblePins.map(({ loc, cx, cy, opacity }) => {
              const selected = selectedLocations.includes(loc.id);
              const prog = progressByJurisdiction[loc.id];
              const researching =
                isRunning && selected && (!prog || prog.progress < 100);
              const hovered = hoveredId === loc.id;
              const r = (selected ? 6.4 : 4.6) * pinScale;

              return (
                <g
                  key={loc.id}
                  transform={`translate(${cx}, ${cy})`}
                  opacity={opacity}
                  className="svg-pin-group"
                  onPointerDown={(e) => e.stopPropagation()}
                  onMouseEnter={() => setHoveredId(loc.id)}
                  onMouseLeave={() => setHoveredId(null)}
                  onClick={(e) => {
                    e.stopPropagation();
                    if (!dragMovedRef.current) {
                      onToggleLocation(loc.id);
                    }
                  }}
                >
                  {selected && (
                    <circle
                      r={r * 2.15}
                      className={`svg-pin-pulse${researching ? " active" : ""}`}
                    />
                  )}
                  <circle
                    r={r}
                    className={`svg-pin-dot${selected ? " selected" : ""}${
                      !loc.reviewedChecklist ? " preview" : ""
                    }`}
                    strokeWidth={1.5 * pinScale}
                  />
                  {(selected || hovered || region !== "world") && (
                    <text
                      y={-r - 4 * pinScale}
                      textAnchor="middle"
                      fontSize={9.5 * pinScale}
                      className="svg-pin-label"
                    >
                      {loc.code}
                    </text>
                  )}
                </g>
              );
            })}

            {/* Drop shockwave ring */}
            {shockwave && (
              <circle
                key={shockwave.key}
                cx={shockwave.x}
                cy={shockwave.y}
                r={12 * pinScale}
                className="drop-shockwave"
              />
            )}
          </svg>

          {/* Live AI Tracing HUD */}
          {(isRunning || selectedLocations.length >= 2) && (
            <div className={`globe-hud-pill${isRunning ? " live" : ""}`}>
              <span className="hud-dot" aria-hidden="true" />
              <span>
                {activeResearchEntry
                  ? `Scanning ${activeResearchEntry.name} · ${activeResearchEntry.progress}%`
                  : isRunning
                  ? `Tracing ${selectedLocations.length} markets${
                      activeProductName ? ` for ${activeProductName}` : ""
                    }...`
                  : `${selectedLocations.length} markets linked`}
              </span>
            </div>
          )}

          {/* Drag-over reticle + prompt */}
          {dragOver && dragCursor && (
            <>
              <div
                className="drop-reticle"
                style={{ left: `${dragCursor.x}%`, top: `${dragCursor.y}%` }}
                aria-hidden="true"
              />
              <div className="drop-overlay-pill">
                Drop anywhere to match & scan nearby market
              </div>
            </>
          )}

          {hoveredId && !dragOver && (
            <div className="map-tooltip">
              <strong>{byId.get(hoveredId)?.name}</strong>
              <span>
                {byId.get(hoveredId)?.reviewedChecklist
                  ? "Verified rules ready"
                  : "Early preview (live lookup)"}
              </span>
            </div>
          )}

          <div className="map-zoom-hint">
            {viewMode === "3d"
              ? "Scroll or pinch to zoom · Drag to spin"
              : "Scroll or pinch to zoom · Drag to pan"}
          </div>
        </div>

        <div className="map-footer-panel">
          <div className="map-selected-head">
            <span>Selected markets ({selectedLocations.length})</span>
            {selectedLocations.length > 0 && onRunResearch && (
              <button
                type="button"
                className="btn-run-mini"
                disabled={isRunning}
                onClick={onRunResearch}
              >
                <Sparkles size={12} />
                {isRunning ? "Checking..." : "Run check"}
              </button>
            )}
          </div>

          <div className="selected-pills">
            {selectedLocations.length === 0 ? (
              <span className="muted-hint">
                Tap any city pin or drop a product card onto the globe.
              </span>
            ) : (
              selectedLocations.map((id) => {
                const loc = byId.get(id);
                const prog = progressByJurisdiction[id];
                return (
                  <span key={id} className="loc-pill">
                    <span>{loc?.name ?? id}</span>
                    {prog && prog.progress < 100 && (
                      <small className="pill-prog">{prog.progress}%</small>
                    )}
                    <button
                      type="button"
                      onClick={() => onToggleLocation(id)}
                      aria-label={`Remove ${loc?.name ?? id}`}
                    >
                      <X size={11} />
                    </button>
                  </span>
                );
              })
            )}
          </div>
        </div>
      </div>
    </aside>
  );
}
