import { useCallback, useEffect, useMemo, useRef, useState } from "react";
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
import {
  Globe as GlobeIcon,
  GripVertical,
  Map as MapIcon,
  Minus,
  Plus,
  RotateCcw,
} from "lucide-react";
import type { JurisdictionSummary } from "../../server/types.js";
import type { ProductTemplate } from "../../server/catalog.js";

interface InlineWebGLGlobeProps {
  atlas: JurisdictionSummary[];
  routeStops: string[];
  quickProducts: ProductTemplate[];
  statusByJurisdiction?: Record<string, string>;
  onToggleStop: (id: string) => void;
  onSelectProductQuick: (tpl: ProductTemplate) => void;
  onDropProductAtJurisdiction: (
    tpl: ProductTemplate,
    loc: JurisdictionSummary
  ) => void;
  onActiveStateChange?: (isLive3D: boolean) => void;
}

type ViewMode = "3d" | "2d";

const MAP_WIDTH = 920;
const MAP_HEIGHT = 480;
const flatProjection = geoNaturalEarth1()
  .scale(168)
  .translate([MAP_WIDTH / 2, MAP_HEIGHT / 2 + 18]);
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
  d: flatPathGen(f as unknown as GeoPermissibleObjects) ?? "",
}));

function clamp(v: number, min: number, max: number) {
  return Math.max(min, Math.min(max, v));
}

export function InlineWebGLGlobe({
  atlas,
  routeStops,
  quickProducts,
  statusByJurisdiction,
  onToggleStop,
  onSelectProductQuick,
  onDropProductAtJurisdiction,
  onActiveStateChange,
}: InlineWebGLGlobeProps) {
  const [viewMode, setViewMode] = useState<ViewMode>("3d");
  const [webglReady, setWebglReady] = useState(true);
  const [zoomPct, setZoomPct] = useState(100);

  // 2D Pan & Zoom state
  const [flatZoom, setFlatZoom] = useState(1);
  const [pan2d, setPan2d] = useState({ x: 0, y: 0 });
  const [dragging2d, setDragging2d] = useState(false);

  // Pointer drag-and-drop ghost state (works cleanly across mouse, touch & webviews)
  const [dragGhost, setDragGhost] = useState<{
    tpl: ProductTemplate;
    x: number;
    y: number;
    overGlobe: boolean;
  } | null>(null);
  const [dropNotice, setDropNotice] = useState<string | null>(null);

  const viewportRef = useRef<HTMLDivElement | null>(null);
  const globeMountRef = useRef<HTMLDivElement | null>(null);
  const globeRef = useRef<GlobeInstance | null>(null);

  const pointers2dRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const pinchDist2dRef = useRef<number | null>(null);
  const panMoved2dRef = useRef(false);

  const selectableAtlas = useMemo(
    () => atlas.filter((loc) => !["nys", "us", "eu"].includes(loc.id)),
    [atlas]
  );
  const byId = useMemo(() => new Map(atlas.map((j) => [j.id, j])), [atlas]);
  const stopObjs = useMemo(
    () =>
      routeStops
        .map((id) => byId.get(id))
        .filter((x): x is JurisdictionSummary => Boolean(x)),
    [routeStops, byId]
  );
  const originLoc = stopObjs[0] ?? selectableAtlas[0];

  const onToggleStopRef = useRef(onToggleStop);
  onToggleStopRef.current = onToggleStop;
  const onDropRef = useRef(onDropProductAtJurisdiction);
  onDropRef.current = onDropProductAtJurisdiction;
  const onActiveChangeRef = useRef(onActiveStateChange);
  onActiveChangeRef.current = onActiveStateChange;

  const viewBox = useMemo(() => {
    const w = MAP_WIDTH / flatZoom;
    const h = 458 / flatZoom;
    const maxX = Math.max(0, MAP_WIDTH - w);
    const maxY = Math.max(12, MAP_HEIGHT - 10 - h);
    const x = clamp((MAP_WIDTH - w) / 2 + pan2d.x, 0, maxX);
    const y = clamp(12 + (458 - h) / 2 + pan2d.y, 12, maxY);
    return { x, y, w, h, text: `${x} ${y} ${w} ${h}` };
  }, [flatZoom, pan2d]);

  const viewBoxRef = useRef(viewBox);
  viewBoxRef.current = viewBox;

  useEffect(() => {
    if (!dropNotice) return;
    const t = setTimeout(() => setDropNotice(null), 2600);
    return () => clearTimeout(t);
  }, [dropNotice]);

  // Mount Three.js WebGL 3D Globe once on component mount & cleanly free GPU on fold/unmount
  useEffect(() => {
    const container = globeMountRef.current;
    const viewport = viewportRef.current;
    if (!container || !viewport) return;

    let instance: GlobeInstance | null = null;
    try {
      const rect = container.getBoundingClientRect();
      instance = new Globe(container, {
        rendererConfig: { antialias: true, alpha: true, powerPreference: "high-performance" },
      });

      const oceanMat = new THREE.MeshPhongMaterial({
        color: "#0e1a2b",
        emissive: "#050a12",
        specular: "#22466e",
        shininess: 18,
      });

      instance
        .width(Math.max(280, Math.round(rect.width)))
        .height(Math.max(220, Math.round(rect.height)))
        .backgroundColor("rgba(0,0,0,0)")
        .globeMaterial(oceanMat)
        .showAtmosphere(true)
        .atmosphereColor("#38bdf8")
        .atmosphereAltitude(0.18)
        .hexPolygonsData(countriesGeo.features)
        .hexPolygonResolution(3)
        .hexPolygonMargin(0.32)
        .hexPolygonAltitude(0.008)
        .hexPolygonColor(() => "#365573")
        .pointAltitude((d) =>
          (d as { isSelected?: boolean }).isSelected ? 0.032 : 0.012
        )
        .pointRadius((d) =>
          (d as { isSelected?: boolean }).isSelected ? 0.55 : 0.38
        )
        .pointColor((d) => {
          const item = d as { isOrigin?: boolean; isSelected?: boolean; color?: string };
          if (item.isOrigin) return "#38bdf8";
          if (item.isSelected) return item.color ?? "#34d399";
          return "#7a90a8";
        })
        .onPointClick((pt) => {
          const loc = (pt as { loc?: JurisdictionSummary }).loc;
          if (loc) onToggleStopRef.current(loc.id);
        })
        .arcStartLat((d) => (d as { startLat: number }).startLat)
        .arcStartLng((d) => (d as { startLng: number }).startLng)
        .arcEndLat((d) => (d as { endLat: number }).endLat)
        .arcEndLng((d) => (d as { endLng: number }).endLng)
        .arcColor((d: object) => (d as { color: [string, string] }).color)
        .arcDashLength(0.45)
        .arcDashGap(0.24)
        .arcDashAnimateTime(1800)
        .arcStroke(0.75)
        .arcAltitude(0.32)
        .ringLat((d) => (d as { lat: number }).lat)
        .ringLng((d) => (d as { lng: number }).lng)
        .ringColor(() => (t: number) => `rgba(52, 211, 153, ${Math.max(0, 1 - t)})`)
        .ringMaxRadius(3.8)
        .ringPropagationSpeed(1.8)
        .ringRepeatPeriod(1300)
        .labelLat((d) => (d as { lat: number }).lat)
        .labelLng((d) => (d as { lng: number }).lng)
        .labelText((d) => (d as { code: string }).code)
        .labelSize(1.25)
        .labelDotRadius(0.28)
        .labelColor(() => "#e4e4e7")
        .labelResolution(2)
        .labelAltitude(0.025)
        .onZoom((pov) => {
          setZoomPct(Math.round((2.1 / Math.max(0.55, pov.altitude)) * 100));
        });

      const controls = instance.controls();
      controls.enableDamping = true;
      controls.dampingFactor = 0.08;
      controls.autoRotate = true;
      controls.autoRotateSpeed = 0.35;
      controls.minDistance = 145;
      controls.maxDistance = 450;

      const focusTarget = originLoc ?? { lat: 30, lon: 20 };
      instance.pointOfView({ lat: clamp(focusTarget.lat, -45, 45), lng: focusTarget.lon, altitude: 2.1 }, 0);

      globeRef.current = instance;
      setWebglReady(true);
      onActiveChangeRef.current?.(true);
    } catch {
      setWebglReady(false);
      setViewMode("2d");
      onActiveChangeRef.current?.(false);
      return;
    }

    const resizeObserver = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (!entry || !globeRef.current) return;
      const { width, height } = entry.contentRect;
      if (width > 20 && height > 20) {
        globeRef.current.width(Math.round(width)).height(Math.round(height));
      }
    });
    resizeObserver.observe(container);

    const io = new IntersectionObserver(
      (entries) => {
        const g = globeRef.current;
        if (!g) return;
        const visible = entries[0]?.isIntersecting ?? true;
        if (visible) {
          g.resumeAnimation();
          onActiveChangeRef.current?.(true);
        } else {
          g.pauseAnimation();
          onActiveChangeRef.current?.(false);
        }
      },
      { threshold: 0.1 }
    );
    io.observe(viewport);

    return () => {
      io.disconnect();
      resizeObserver.disconnect();
      onActiveChangeRef.current?.(false);
      const g = globeRef.current;
      globeRef.current = null;
      if (g) {
        try {
          g.pauseAnimation();
          g.renderer()?.dispose();
        } catch {
          // Safe cleanup guard
        }
      }
    };
  }, []);

  // Pause/resume WebGL animation cleanly when switching between 3D & 2D tabs
  useEffect(() => {
    const g = globeRef.current;
    if (!g) return;
    if (viewMode === "3d") {
      g.resumeAnimation();
      onActiveChangeRef.current?.(true);
    } else {
      g.pauseAnimation();
      onActiveChangeRef.current?.(false);
    }
  }, [viewMode]);

  // Sync sequential multi-hop arcs, pulsing rings & numbered stop labels into globe.gl
  useEffect(() => {
    const g = globeRef.current;
    if (!g || viewMode !== "3d") return;

    const stopIndexMap = new Map(routeStops.map((id, idx) => [id, idx]));
    const lastIdx = routeStops.length - 1;

    const pointItems = selectableAtlas.map((loc) => {
      const idx = stopIndexMap.get(loc.id);
      const isStop = idx !== undefined;
      let color = "#7a90a8";
      if (isStop) {
        if (idx === 0) color = "#38bdf8";
        else if (idx === lastIdx) color = "#34d399";
        else color = "#a78bfa";
      }
      if (statusByJurisdiction?.[loc.id] === "safety_alert") color = "#f87171";
      return {
        loc,
        lat: loc.lat,
        lng: loc.lon,
        isOrigin: idx === 0,
        isSelected: isStop,
        color,
      };
    });

    const legPalettes: Array<[string, string]> = [
      ["#38bdf8", "#34d399"],
      ["#34d399", "#a78bfa"],
      ["#a78bfa", "#fbbf24"],
    ];

    const arcItems: Array<{
      startLat: number;
      startLng: number;
      endLat: number;
      endLng: number;
      color: [string, string];
    }> = [];
    for (let i = 0; i < stopObjs.length - 1; i++) {
      const from = stopObjs[i];
      const to = stopObjs[i + 1];
      if (Math.abs(from.lon - to.lon) > 0.2 || Math.abs(from.lat - to.lat) > 0.2) {
        arcItems.push({
          startLat: from.lat,
          startLng: from.lon,
          endLat: to.lat,
          endLng: to.lon,
          color: legPalettes[i % legPalettes.length],
        });
      }
    }

    const ringItems = stopObjs.map((s) => ({ lat: s.lat, lng: s.lon }));
    const labelItems = stopObjs.map((s, idx) => ({
      lat: s.lat,
      lng: s.lon,
      code: `${idx + 1}·${s.code}`,
    }));

    g.pointsData(pointItems)
      .arcsData(arcItems)
      .ringsData(ringItems)
      .labelsData(labelItems);

    if (stopObjs.length === 1) {
      g.pointOfView(
        { lat: clamp(stopObjs[0].lat, -48, 48), lng: stopObjs[0].lon, altitude: 1.95 },
        750
      );
    } else if (stopObjs.length >= 2) {
      const mid = geoInterpolate(
        [stopObjs[0].lon, stopObjs[0].lat],
        [stopObjs[stopObjs.length - 1].lon, stopObjs[stopObjs.length - 1].lat]
      )(0.5);
      g.pointOfView(
        { lat: clamp(mid[1], -42, 42), lng: mid[0], altitude: 2.15 },
        750
      );
    }
  }, [viewMode, selectableAtlas, routeStops, stopObjs, statusByJurisdiction]);

  // Non-passive wheel handler prevents outer chat scroll while zooming in both 3D & 2D modes
  useEffect(() => {
    const el = viewportRef.current;
    if (!el) return;

    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      if (viewMode === "2d") {
        const factor = clamp(Math.exp(-e.deltaY * 0.0018), 0.84, 1.2);
        setFlatZoom((z) => {
          const next = clamp(Number((z * factor).toFixed(3)), 1, 4.5);
          setZoomPct(Math.round(next * 100));
          return next;
        });
      }
    };

    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [viewMode]);

  const handleZoomStep = (dir: -1 | 1) => {
    if (viewMode === "3d" && globeRef.current) {
      const pov = globeRef.current.pointOfView();
      const nextAlt = clamp(pov.altitude * (dir > 0 ? 0.78 : 1.26), 0.7, 3.4);
      globeRef.current.pointOfView({ altitude: nextAlt }, 280);
      setZoomPct(Math.round((2.1 / nextAlt) * 100));
    } else {
      setFlatZoom((z) => {
        const next = clamp(Number((z + dir * 0.4).toFixed(2)), 1, 4.5);
        setZoomPct(Math.round(next * 100));
        return next;
      });
    }
  };

  const handleResetView = () => {
    if (viewMode === "3d" && globeRef.current) {
      const target = originLoc ?? { lat: 32, lon: 15 };
      globeRef.current.pointOfView(
        { lat: target.lat, lng: target.lon, altitude: 2.1 },
        550
      );
      setZoomPct(100);
    } else {
      setFlatZoom(1);
      setPan2d({ x: 0, y: 0 });
      setZoomPct(100);
    }
  };

  // Match client drop position (x, y) to nearest jurisdiction in 3D or 2D
  const matchNearestAtPoint = useCallback(
    (clientX: number, clientY: number): JurisdictionSummary | null => {
      const rect = viewportRef.current?.getBoundingClientRect();
      if (!rect || selectableAtlas.length === 0) return null;

      if (viewMode === "3d" && globeRef.current) {
        const coords = globeRef.current.toGlobeCoords(
          clientX - rect.left,
          clientY - rect.top
        );
        if (coords) {
          let best = selectableAtlas[0];
          let bestDist = Infinity;
          for (const loc of selectableAtlas) {
            const d = geoDistance([coords.lng, coords.lat], [loc.lon, loc.lat]);
            if (d < bestDist) {
              bestDist = d;
              best = loc;
            }
          }
          return best;
        }
        // If released near horizon outside sphere radius, pick nearest visible screen marker
        let fallbackBest = selectableAtlas[0];
        let minPx = Infinity;
        for (const loc of selectableAtlas) {
          const sc = globeRef.current.getScreenCoords(loc.lat, loc.lon);
          const distPx = Math.hypot(
            sc.x - (clientX - rect.left),
            sc.y - (clientY - rect.top)
          );
          if (distPx < minPx) {
            minPx = distPx;
            fallbackBest = loc;
          }
        }
        return fallbackBest;
      }

      const vb = viewBoxRef.current;
      const svgX = vb.x + ((clientX - rect.left) / Math.max(1, rect.width)) * vb.w;
      const svgY = vb.y + ((clientY - rect.top) / Math.max(1, rect.height)) * vb.h;
      let best = selectableAtlas[0];
      let bestDist = Infinity;
      for (const loc of selectableAtlas) {
        const pt = flatProjection([loc.lon, loc.lat]);
        if (!pt) continue;
        const d = Math.hypot(pt[0] - svgX, pt[1] - svgY);
        if (d < bestDist) {
          bestDist = d;
          best = loc;
        }
      }
      return best;
    },
    [selectableAtlas, viewMode]
  );

  // Cross-device Pointer Drag-and-Drop handler for quick product chips
  const startChipPointerDrag = (
    e: React.PointerEvent<HTMLButtonElement>,
    tpl: ProductTemplate
  ) => {
    const startX = e.clientX;
    const startY = e.clientY;
    let startedDrag = false;

    const onMove = (ev: PointerEvent) => {
      if (!startedDrag && Math.hypot(ev.clientX - startX, ev.clientY - startY) < 6) {
        return;
      }
      startedDrag = true;
      const rect = viewportRef.current?.getBoundingClientRect();
      const overGlobe = Boolean(
        rect &&
          ev.clientX >= rect.left &&
          ev.clientX <= rect.right &&
          ev.clientY >= rect.top &&
          ev.clientY <= rect.bottom
      );
      setDragGhost({ tpl, x: ev.clientX, y: ev.clientY, overGlobe });
    };

    const onUp = (ev: PointerEvent) => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);

      if (!startedDrag) {
        onSelectProductQuick(tpl);
        setDropNotice(`Selected ${tpl.name}`);
        return;
      }

      setDragGhost(null);
      const rect = viewportRef.current?.getBoundingClientRect();
      const inside = Boolean(
        rect &&
          ev.clientX >= rect.left &&
          ev.clientX <= rect.right &&
          ev.clientY >= rect.top &&
          ev.clientY <= rect.bottom
      );
      if (inside) {
        const target = matchNearestAtPoint(ev.clientX, ev.clientY);
        if (target) {
          onDropRef.current(tpl, target);
          setDropNotice(`${tpl.name} → ${target.name}`);
        }
      }
    };

    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
  };

  // 2D vector drag-to-pan & 2-finger pinch zoom handlers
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
      // Ignore capture failure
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
        setFlatZoom((z) => {
          const next = clamp(z * ratio, 1, 4.5);
          setZoomPct(Math.round(next * 100));
          return next;
        });
      }
      pinchDist2dRef.current = dist;
      return;
    }

    const rect = viewportRef.current?.getBoundingClientRect();
    if (!rect) return;
    const w = MAP_WIDTH / flatZoom;
    const h = 458 / flatZoom;
    const stepX = -dx * (w / Math.max(1, rect.width));
    const stepY = -dy * (h / Math.max(1, rect.height));
    setPan2d((p) => ({
      x: clamp(p.x + stepX, -(MAP_WIDTH - w) / 2, (MAP_WIDTH - w) / 2),
      y: clamp(p.y + stepY, -(458 - h) / 2, (458 - h) / 2),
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

  // Precompute 2D sequential multi-hop arcs
  const flatArcs = useMemo(() => {
    if (viewMode !== "2d" || stopObjs.length < 2) return [];
    const arcs: Array<{ key: string; d: string; color: string }> = [];
    const legColors = ["#34d399", "#a78bfa", "#fbbf24"];
    for (let i = 0; i < stopObjs.length - 1; i++) {
      const from = stopObjs[i];
      const to = stopObjs[i + 1];
      const interp = geoInterpolate([from.lon, from.lat], [to.lon, to.lat]);
      const coords = Array.from({ length: 24 }, (_, idx) => interp(idx / 23));
      arcs.push({
        key: `${from.id}-${to.id}-${i}`,
        d:
          flatPathGen({
            type: "LineString",
            coordinates: coords,
          } as unknown as GeoPermissibleObjects) ?? "",
        color: legColors[i % legColors.length],
      });
    }
    return arcs;
  }, [viewMode, stopObjs]);

  return (
    <div className="grid gap-2.5">
      {/* Compact Drag-to-Globe Chip Bar + Zoom/View Controls */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-xs text-zinc-400 mr-0.5">Drag onto globe:</span>
          {quickProducts.map((tpl) => (
            <button
              key={tpl.id}
              type="button"
              onPointerDown={(e) => startChipPointerDrag(e, tpl)}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full border border-zinc-800 bg-zinc-950/90 text-xs text-zinc-200 hover:border-emerald-400/60 select-none cursor-grab active:cursor-grabbing touch-none"
            >
              <GripVertical size={11} className="text-zinc-500" />
              <span>{tpl.name}</span>
            </button>
          ))}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <div className="inline-flex rounded-full border border-zinc-800 bg-zinc-950 p-0.5 text-xs">
            <button
              type="button"
              disabled={!webglReady}
              onClick={() => setViewMode("3d")}
              className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full cursor-pointer transition-colors ${
                viewMode === "3d"
                  ? "bg-emerald-500/20 text-emerald-300 font-semibold"
                  : "text-zinc-400 hover:text-zinc-200"
              } disabled:opacity-40`}
            >
              <GlobeIcon size={12} />
              <span>3D</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setViewMode("2d");
                setZoomPct(Math.round(flatZoom * 100));
              }}
              className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full cursor-pointer transition-colors ${
                viewMode === "2d"
                  ? "bg-emerald-500/20 text-emerald-300 font-semibold"
                  : "text-zinc-400 hover:text-zinc-200"
              }`}
            >
              <MapIcon size={12} />
              <span>2D</span>
            </button>
          </div>

          <button
            type="button"
            aria-label="Zoom out"
            onClick={() => handleZoomStep(-1)}
            className="h-7 w-7 rounded-lg border border-zinc-800 bg-zinc-950 text-zinc-300 hover:text-white flex items-center justify-center cursor-pointer"
          >
            <Minus size={12} />
          </button>
          <button
            type="button"
            onClick={handleResetView}
            className="h-7 px-2 rounded-lg border border-zinc-800 bg-zinc-950 text-xs font-medium text-zinc-300 hover:text-white cursor-pointer"
          >
            {zoomPct}%
          </button>
          <button
            type="button"
            aria-label="Zoom in"
            onClick={() => handleZoomStep(1)}
            className="h-7 w-7 rounded-lg border border-zinc-800 bg-zinc-950 text-zinc-300 hover:text-white flex items-center justify-center cursor-pointer"
          >
            <Plus size={12} />
          </button>
          <button
            type="button"
            aria-label="Reset view"
            onClick={handleResetView}
            className="h-7 w-7 rounded-lg border border-zinc-800 bg-zinc-950 text-zinc-400 hover:text-white flex items-center justify-center cursor-pointer"
          >
            <RotateCcw size={12} />
          </button>
        </div>
      </div>

      {/* Inline WebGL 3D Globe / 2D Flat Map Viewport */}
      <div
        ref={viewportRef}
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          const raw =
            e.dataTransfer.getData("application/x-grc-product") ||
            e.dataTransfer.getData("text/plain");
          if (!raw) return;
          try {
            const tpl = JSON.parse(raw) as ProductTemplate;
            const target = matchNearestAtPoint(e.clientX, e.clientY);
            if (tpl?.type && target) {
              e.preventDefault();
              onDropRef.current(tpl, target);
              setDropNotice(`${tpl.name} → ${target.name}`);
            }
          } catch {
            // Ignore unrelated drops
          }
        }}
        className={`relative w-full h-[270px] sm:h-[325px] rounded-2xl border overflow-hidden transition-colors select-none ${
          dragGhost?.overGlobe
            ? "border-emerald-400 ring-2 ring-emerald-400/35"
            : "border-zinc-800/90"
        }`}
        style={{
          background:
            "radial-gradient(circle at 50% 45%, #111c2e 0%, #090c12 72%, #07090d 100%)",
          touchAction: "none",
        }}
      >
        {/* Keep both 3D WebGL & 2D SVG containers mounted cleanly as siblings so toggling never triggers DOM reconciliation mismatch */}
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
          <svg viewBox={viewBox.text} className="w-full h-full block">
            <path d={flatGraticulePath} fill="none" stroke="rgba(148,163,184,0.1)" strokeWidth={0.6} />
            <g>
              {flatCountryPaths.map((c) => (
                <path
                  key={c.key}
                  d={c.d}
                  fill="#213448"
                  stroke="#3b5673"
                  strokeWidth={0.65}
                />
              ))}
            </g>
            {flatArcs.map((arc) => (
              <path
                key={arc.key}
                d={arc.d}
                fill="none"
                stroke={arc.color}
                strokeWidth={2}
                strokeDasharray="5 5"
                className="globe-arc-flow"
              />
            ))}
            {selectableAtlas.map((loc) => {
              const pt = flatProjection([loc.lon, loc.lat]);
              if (!pt) return null;
              const hopIdx = routeStops.indexOf(loc.id);
              const isStop = hopIdx !== -1;
              const isLast = hopIdx === routeStops.length - 1;
              const r = (isStop ? 6.5 : 4.5) * clamp(viewBox.w / MAP_WIDTH, 0.45, 1);
              const fill = !isStop
                ? "#1e293b"
                : hopIdx === 0
                ? "#38bdf8"
                : isLast
                ? "#34d399"
                : "#a78bfa";
              return (
                <g
                  key={loc.id}
                  transform={`translate(${pt[0]}, ${pt[1]})`}
                  className="cursor-pointer"
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={() => {
                    if (!panMoved2dRef.current) onToggleStop(loc.id);
                  }}
                >
                  <circle
                    r={r}
                    fill={fill}
                    stroke="#090d16"
                    strokeWidth={1.4}
                  />
                  {isStop && (
                    <text
                      y={-r - 4}
                      textAnchor="middle"
                      fontSize={10 * clamp(viewBox.w / MAP_WIDTH, 0.5, 1)}
                      fontWeight={700}
                      fill="#f4f4f6"
                    >
                      {hopIdx + 1}·{loc.code}
                    </text>
                  )}
                </g>
              );
            })}
          </svg>
        </div>

        {dropNotice && (
          <div className="pointer-events-none absolute top-3 left-1/2 -translate-x-1/2 px-3 py-1 rounded-full bg-emerald-950/90 border border-emerald-400/60 text-xs font-medium text-emerald-300 shadow-lg">
            {dropNotice}
          </div>
        )}

        <div className="pointer-events-none absolute right-2.5 bottom-2.5 px-2.5 py-1 rounded-lg border border-zinc-800/80 bg-zinc-950/75 text-xs text-zinc-400">
          {viewMode === "3d"
            ? "Scroll to zoom · Drag to spin · Drop chip on a country"
            : "Scroll to zoom · Drag to pan · Drop chip on a country"}
        </div>
      </div>

      {/* Floating Drag Ghost Pill */}
      {dragGhost && (
        <div
          className="fixed z-50 pointer-events-none px-3 py-1.5 rounded-full border border-emerald-400 bg-zinc-900/95 text-xs font-semibold text-emerald-300 shadow-2xl -translate-x-1/2 -translate-y-full"
          style={{ left: dragGhost.x, top: dragGhost.y - 10 }}
        >
          {dragGhost.overGlobe
            ? `Drop ${dragGhost.tpl.name} here`
            : dragGhost.tpl.name}
        </div>
      )}
    </div>
  );
}
