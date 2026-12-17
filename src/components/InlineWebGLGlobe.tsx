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
import type { JurisdictionSummary, RouteStop } from "../../server/types.js";
import type { ProductTemplate } from "../../server/catalog.js";

interface InlineWebGLGlobeProps {
  atlas: JurisdictionSummary[];
  routeStops: RouteStop[];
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

const ROLE_PIN_COLOR: Record<RouteStop["role"], string> = {
  origin: "#4D8AC0",
  assemble: "#818CF8",
  transit: "#D9A45B",
  use: "#34D399",
  sell: "#3FA37A",
};

function computeRouteLegs(
  stops: Array<{ stop: RouteStop; loc: JurisdictionSummary }>
): Array<{ from: JurisdictionSummary; to: JurisdictionSummary; color: [string, string] }> {
  const origins = stops.filter((s) => s.stop.role === "origin");
  const transits = stops.filter(
    (s) => s.stop.role === "assemble" || s.stop.role === "transit"
  );
  const sells = stops.filter(
    (s) => s.stop.role === "use" || s.stop.role === "sell"
  );
  const legs: Array<{
    from: JurisdictionSummary;
    to: JurisdictionSummary;
    color: [string, string];
  }> = [];

  if (origins.length > 0 && transits.length === 0 && sells.length >= 2) {
    // Fan out from origin to each destination market
    for (const sell of sells) {
      legs.push({
        from: origins[0].loc,
        to: sell.loc,
        color: [ROLE_PIN_COLOR[origins[0].stop.role], ROLE_PIN_COLOR[sell.stop.role]],
      });
    }
    return legs;
  }

  if (origins.length > 0 && transits.length > 0 && sells.length > 0) {
    legs.push({
      from: origins[0].loc,
      to: transits[0].loc,
      color: [ROLE_PIN_COLOR[origins[0].stop.role], ROLE_PIN_COLOR[transits[0].stop.role]],
    });
    for (let i = 0; i < transits.length - 1; i++) {
      legs.push({
        from: transits[i].loc,
        to: transits[i + 1].loc,
        color: [ROLE_PIN_COLOR[transits[i].stop.role], ROLE_PIN_COLOR[transits[i + 1].stop.role]],
      });
    }
    const lastT = transits[transits.length - 1];
    for (const sell of sells) {
      legs.push({
        from: lastT.loc,
        to: sell.loc,
        color: [ROLE_PIN_COLOR[lastT.stop.role], ROLE_PIN_COLOR[sell.stop.role]],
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
  const resolvedStops = useMemo(
    () =>
      routeStops
        .map((stop) => {
          const loc = byId.get(stop.id);
          return loc ? { stop, loc } : null;
        })
        .filter((x): x is { stop: RouteStop; loc: JurisdictionSummary } => Boolean(x)),
    [routeStops, byId]
  );
  const stopObjs = useMemo(() => resolvedStops.map((r) => r.loc), [resolvedStops]);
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
        color: "#152331",
        emissive: "#0a1118",
        specular: "#2c465e",
        shininess: 16,
      });

      instance
        .width(Math.max(280, Math.round(rect.width)))
        .height(Math.max(220, Math.round(rect.height)))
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
        .pointAltitude((d) =>
          (d as { isSelected?: boolean }).isSelected ? 0.032 : 0.012
        )
        .pointRadius((d) =>
          (d as { isSelected?: boolean }).isSelected ? 0.55 : 0.38
        )
        .pointColor((d) => {
          const item = d as { isSelected?: boolean; color?: string };
          if (item.isSelected) return item.color ?? "#3FA37A";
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

  // Sync role-aware multi-hop / fan-out arcs, pulsing rings & stop labels into globe.gl
  useEffect(() => {
    const g = globeRef.current;
    if (!g || viewMode !== "3d") return;

    const stopMap = new Map(routeStops.map((s) => [s.id, s]));

    const pointItems = selectableAtlas.map((loc) => {
      const stop = stopMap.get(loc.id);
      const isStop = Boolean(stop);
      let color = "#7a90a8";
      if (stop) color = ROLE_PIN_COLOR[stop.role];
      if (statusByJurisdiction?.[loc.id] === "safety_alert") color = "#D9776C";
      return {
        loc,
        lat: loc.lat,
        lng: loc.lon,
        isSelected: isStop,
        color,
      };
    });

    const legs = computeRouteLegs(resolvedStops);
    const arcItems = legs
      .filter(
        (leg) =>
          Math.abs(leg.from.lon - leg.to.lon) > 0.2 ||
          Math.abs(leg.from.lat - leg.to.lat) > 0.2
      )
      .map((leg) => ({
        startLat: leg.from.lat,
        startLng: leg.from.lon,
        endLat: leg.to.lat,
        endLng: leg.to.lon,
        color: leg.color,
      }));

    const ringItems = stopObjs.map((s) => ({ lat: s.lat, lng: s.lon }));
    const labelItems = resolvedStops.map((r) => ({
      lat: r.loc.lat,
      lng: r.loc.lon,
      code: r.loc.code,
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
  }, [viewMode, selectableAtlas, routeStops, resolvedStops, stopObjs, statusByJurisdiction]);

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

  // Precompute 2D role-aware arcs (fan-out or transit spine)
  const flatArcs = useMemo(() => {
    if (viewMode !== "2d" || resolvedStops.length < 2) return [];
    const legs = computeRouteLegs(resolvedStops);
    return legs.map((leg, i) => {
      const interp = geoInterpolate([leg.from.lon, leg.from.lat], [leg.to.lon, leg.to.lat]);
      const coords = Array.from({ length: 24 }, (_, idx) => interp(idx / 23));
      return {
        key: `${leg.from.id}-${leg.to.id}-${i}`,
        d:
          flatPathGen({
            type: "LineString",
            coordinates: coords,
          } as unknown as GeoPermissibleObjects) ?? "",
        color: leg.color[1],
      };
    });
  }, [viewMode, resolvedStops]);

  const stopRoleById = useMemo(
    () => new Map(routeStops.map((s) => [s.id, s.role])),
    [routeStops]
  );

  return (
    <div className="grid gap-2.5">
      {/* Compact Drag-to-Globe Slabs + Zoom/View Controls */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          {quickProducts.map((tpl) => (
            <button
              key={tpl.id}
              type="button"
              onPointerDown={(e) => startChipPointerDrag(e, tpl)}
              className="inline-flex items-center gap-1 min-h-[34px] px-2.5 rounded-[8px] border-[1.5px] border-[#111110]/18 bg-[#FAF9F6] text-xs font-medium text-[#111110] hover:bg-[#F1EFE9] select-none cursor-grab active:cursor-grabbing touch-none"
            >
              <GripVertical size={11} className="text-[#3D3C38]" />
              <span>{tpl.name}</span>
            </button>
          ))}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <div className="inline-flex rounded-[8px] border-[1.5px] border-[#111110]/18 bg-[#FAF9F6] p-0.5 text-xs">
            <button
              type="button"
              disabled={!webglReady}
              onClick={() => setViewMode("3d")}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-[6px] cursor-pointer transition-colors ${
                viewMode === "3d"
                  ? "bg-[#0B4F3A] text-[#FAF9F6] font-semibold"
                  : "text-[#3D3C38] hover:text-[#111110]"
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
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-[6px] cursor-pointer transition-colors ${
                viewMode === "2d"
                  ? "bg-[#0B4F3A] text-[#FAF9F6] font-semibold"
                  : "text-[#3D3C38] hover:text-[#111110]"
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
            className="h-8 w-8 rounded-[8px] border-[1.5px] border-[#111110]/18 bg-[#FAF9F6] text-[#111110] hover:bg-[#F1EFE9] flex items-center justify-center cursor-pointer"
          >
            <Minus size={12} />
          </button>
          <button
            type="button"
            onClick={handleResetView}
            className="h-8 px-2 rounded-[8px] border-[1.5px] border-[#111110]/18 bg-[#FAF9F6] text-xs font-medium text-[#111110] hover:bg-[#F1EFE9] cursor-pointer"
          >
            {zoomPct}%
          </button>
          <button
            type="button"
            aria-label="Zoom in"
            onClick={() => handleZoomStep(1)}
            className="h-8 w-8 rounded-[8px] border-[1.5px] border-[#111110]/18 bg-[#FAF9F6] text-[#111110] hover:bg-[#F1EFE9] flex items-center justify-center cursor-pointer"
          >
            <Plus size={12} />
          </button>
          <button
            type="button"
            aria-label="Reset view"
            onClick={handleResetView}
            className="h-8 w-8 rounded-[8px] border-[1.5px] border-[#111110]/18 bg-[#FAF9F6] text-[#111110] hover:bg-[#F1EFE9] flex items-center justify-center cursor-pointer"
          >
            <RotateCcw size={12} />
          </button>
        </div>
      </div>

      {/* Inline 3D Globe / 2D Flat Map Viewport */}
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
        className={`relative w-full h-[270px] sm:h-[325px] rounded-[10px] border-[1.5px] overflow-hidden transition-colors select-none ${
          dragGhost?.overGlobe
            ? "border-[#0B4F3A] ring-2 ring-[#0B4F3A]/30"
            : "border-[#111110]/20"
        }`}
        style={{
          backgroundColor: "#131E29",
          touchAction: "none",
        }}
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
            <path d={flatGraticulePath} fill="none" stroke="rgba(250,249,246,0.09)" strokeWidth={0.6} />
            <g>
              {flatCountryPaths.map((c) => (
                <path
                  key={c.key}
                  d={c.d}
                  fill="#26394B"
                  stroke="#3E5870"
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
              const role = stopRoleById.get(loc.id);
              const isStop = Boolean(role);
              const r = (isStop ? 6.5 : 4.5) * clamp(viewBox.w / MAP_WIDTH, 0.45, 1);
              const fill = role ? ROLE_PIN_COLOR[role] : "#4A6178";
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
                    stroke="#131E29"
                    strokeWidth={1.4}
                  />
                  {isStop && (
                    <text
                      y={-r - 4}
                      textAnchor="middle"
                      fontSize={10 * clamp(viewBox.w / MAP_WIDTH, 0.5, 1)}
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

        {dropNotice && (
          <div className="pointer-events-none absolute top-3 left-1/2 -translate-x-1/2 px-3 py-1 rounded-[8px] bg-[#0B4F3A] border border-[#FAF9F6]/20 text-xs font-medium text-[#FAF9F6] shadow-md">
            {dropNotice}
          </div>
        )}
      </div>

      {/* Floating Drag Ghost Slab */}
      {dragGhost && (
        <div
          className="fixed z-50 pointer-events-none px-3 py-1.5 rounded-[8px] border-[1.5px] border-[#0B4F3A] bg-[#0B4F3A] text-xs font-semibold text-[#FAF9F6] shadow-lg -translate-x-1/2 -translate-y-full"
          style={{ left: dragGhost.x, top: dragGhost.y - 10 }}
        >
          {dragGhost.tpl.name}
        </div>
      )}
    </div>
  );
}
