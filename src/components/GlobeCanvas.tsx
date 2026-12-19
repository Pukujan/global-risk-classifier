import { useEffect, useMemo, useRef, useState } from "react";
import Globe, { type GlobeInstance } from "globe.gl";
import * as THREE from "three";
import { registerTarget } from "../hands/targets.js";
import {
  geoContains,
  geoDistance,
  geoGraticule10,
  geoInterpolate,
  geoNaturalEarth1,
  geoPath,
  type GeoPermissibleObjects,
} from "d3-geo";
import { feature } from "topojson-client";
import worldAtlas from "world-atlas/countries-110m.json";
import { Minus, Orbit, Plus, RotateCcw, SlidersHorizontal } from "lucide-react";
import type { JurisdictionSummary, RouteStop, RouteStopRole } from "../../server/types.js";
import type { LocationAnalyticsItem } from "./FullScreenGlobe.js";
import type { GyroState } from "./spatial/useGyroscope.js";
import { SPATIAL_HUB_MIME, type SpatialHubPreset } from "./spatial/hubCatalog.js";

export interface GlobeCanvasProps {
  atlas: JurisdictionSummary[];
  routeStops: RouteStop[];
  previewStops?: RouteStop[] | null;
  focusLocationId: string | null;
  metricsById?: Map<string, LocationAnalyticsItem>;
  shift?: "none" | "left" | "right" | "up" | "down";
  paused?: boolean;
  gyroRef?: React.MutableRefObject<GyroState>;
  gyroEnabled?: boolean;
  onToggleGyro?: () => void;
  activeDragHub?: SpatialHubPreset | null;
  onDropHubWithRole?: (hubId: string, role: RouteStopRole) => void;
  onSelectLocation: (loc: JurisdictionSummary) => void;
}

type ViewMode = "3d" | "2d";

const ROLE_PIN_COLOR: Record<RouteStop["role"], string> = {
  origin: "#7DD3FC",
  assemble: "#A5B4FC",
  transit: "#F6C473",
  use: "#34D399",
  sell: "#50E3AD",
};

const FOCUSED_PIN_COLOR = "#FAF9F6";
const PREVIEW_PIN_COLOR = "#E0A94D";
const DEFAULT_PIN_COLOR = "#A2C5DE";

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
  "704": "vn",
  "484": "mx",
  "458": "my",
  "356": "in",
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
    const lastTransit = transits[transits.length - 1];
    for (const sell of sells) {
      legs.push({
        from: lastTransit.loc,
        to: sell.loc,
        color: [ROLE_PIN_COLOR[lastTransit.stop.role], ROLE_PIN_COLOR[sell.stop.role]],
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

function buildGyroscopeRig(): {
  root: THREE.Group;
  innerRing: THREE.Group;
  middleRing: THREE.Group;
  outerRing: THREE.Group;
  particles: THREE.Points;
  dispose: () => void;
} {
  const root = new THREE.Group();
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];

  // 1. Inner Cyan Gyroscope Ring + 48 radial degree tick marks (radius 114)
  const innerRing = new THREE.Group();
  const innerTorusGeo = new THREE.TorusGeometry(114, 0.42, 12, 128);
  const innerTorusMat = new THREE.MeshBasicMaterial({
    color: "#38BDF8",
    transparent: true,
    opacity: 0.24,
  });
  geometries.push(innerTorusGeo);
  materials.push(innerTorusMat);
  innerRing.add(new THREE.Mesh(innerTorusGeo, innerTorusMat));

  const tickPositions: number[] = [];
  for (let i = 0; i < 48; i++) {
    const a = (i / 48) * Math.PI * 2;
    const major = i % 4 === 0;
    const r0 = major ? 111.2 : 112.4;
    const r1 = major ? 116.8 : 115.6;
    tickPositions.push(
      Math.cos(a) * r0,
      Math.sin(a) * r0,
      0,
      Math.cos(a) * r1,
      Math.sin(a) * r1,
      0
    );
  }
  const tickGeo = new THREE.BufferGeometry();
  tickGeo.setAttribute(
    "position",
    new THREE.Float32BufferAttribute(tickPositions, 3)
  );
  const tickMat = new THREE.LineBasicMaterial({
    color: "#7DD3FC",
    transparent: true,
    opacity: 0.38,
  });
  geometries.push(tickGeo);
  materials.push(tickMat);
  innerRing.add(new THREE.LineSegments(tickGeo, tickMat));
  innerRing.rotation.set(Math.PI * 0.36, 0.2, 0);
  root.add(innerRing);

  // 2. Middle Emerald/Cyan Counter-Rotating Gimbal Ring + 4 Brackets (radius 126)
  const middleRing = new THREE.Group();
  const midTorusGeo = new THREE.TorusGeometry(126, 0.32, 10, 128);
  const midTorusMat = new THREE.MeshBasicMaterial({
    color: "#34D399",
    transparent: true,
    opacity: 0.16,
  });
  geometries.push(midTorusGeo);
  materials.push(midTorusMat);
  middleRing.add(new THREE.Mesh(midTorusGeo, midTorusMat));

  const bracketGeo = new THREE.BoxGeometry(3.2, 1.4, 1.4);
  const bracketMat = new THREE.MeshBasicMaterial({
    color: "#38BDF8",
    transparent: true,
    opacity: 0.52,
  });
  geometries.push(bracketGeo);
  materials.push(bracketMat);
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2;
    const b = new THREE.Mesh(bracketGeo, bracketMat);
    b.position.set(Math.cos(a) * 126, Math.sin(a) * 126, 0);
    b.rotation.z = a;
    middleRing.add(b);
  }
  middleRing.rotation.set(-Math.PI * 0.28, Math.PI * 0.22, 0.4);
  root.add(middleRing);

  // 3. Outer Equatorial Orbital Ring + Luminous Beacons (radius 142)
  const outerRing = new THREE.Group();
  const outerTorusGeo = new THREE.TorusGeometry(142, 0.22, 8, 144);
  const outerTorusMat = new THREE.MeshBasicMaterial({
    color: "#38BDF8",
    transparent: true,
    opacity: 0.24,
  });
  geometries.push(outerTorusGeo);
  materials.push(outerTorusMat);
  outerRing.add(new THREE.Mesh(outerTorusGeo, outerTorusMat));

  const beaconPos: number[] = [];
  for (let i = 0; i < 72; i++) {
    const a = (i / 72) * Math.PI * 2;
    beaconPos.push(Math.cos(a) * 142, Math.sin(a) * 142, 0);
  }
  const beaconGeo = new THREE.BufferGeometry();
  beaconGeo.setAttribute(
    "position",
    new THREE.Float32BufferAttribute(beaconPos, 3)
  );
  const beaconMat = new THREE.PointsMaterial({
    color: "#BAE6FD",
    size: 0.9,
    transparent: true,
    opacity: 0.46,
  });
  geometries.push(beaconGeo);
  materials.push(beaconMat);
  outerRing.add(new THREE.Points(beaconGeo, beaconMat));
  outerRing.rotation.x = Math.PI * 0.5;
  root.add(outerRing);

  // A sparse, deterministic depth field keeps the route in the foreground.
  const dustCount = 260;
  const dustPos = new Float32Array(dustCount * 3);
  for (let i = 0; i < dustCount; i++) {
    const r = 175 + ((i * 73) % 190);
    const theta = ((i * 137.5) * Math.PI) / 180;
    const phi = Math.acos(1 - (2 * (i + 0.5)) / dustCount);
    dustPos[i * 3] = r * Math.sin(phi) * Math.cos(theta);
    dustPos[i * 3 + 1] = r * Math.cos(phi);
    dustPos[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
  }
  const dustGeo = new THREE.BufferGeometry();
  dustGeo.setAttribute("position", new THREE.BufferAttribute(dustPos, 3));
  const dustMat = new THREE.PointsMaterial({
    color: "#7DD3FC",
    size: 1.1,
    sizeAttenuation: false,
    transparent: true,
    opacity: 0.38,
  });
  geometries.push(dustGeo);
  materials.push(dustMat);
  const particles = new THREE.Points(dustGeo, dustMat);
  root.add(particles);

  return {
    root,
    innerRing,
    middleRing,
    outerRing,
    particles,
    dispose: () => {
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
    },
  };
}

export function GlobeCanvas({
  atlas,
  routeStops,
  previewStops = null,
  focusLocationId,
  metricsById,
  shift = "none",
  paused = false,
  gyroRef,
  gyroEnabled: externalGyroEnabled,
  onToggleGyro,
  activeDragHub = null,
  onDropHubWithRole,
  onSelectLocation,
}: GlobeCanvasProps) {
  const exploded = false;
  const [viewMode, setViewMode] = useState<ViewMode>("3d");
  const [localGyroEnabled, setLocalGyroEnabled] = useState(true);
  const gyroEnabled = externalGyroEnabled ?? localGyroEnabled;
  const [controlsOpen, setControlsOpen] = useState(false);
  const [reduceMotion, setReduceMotion] = useState(
    () => window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
  const reducedRef = useRef(reduceMotion);
  const recenterRef = useRef<() => void>(() => {});
  const resetRigRef = useRef<() => void>(() => {});
  useEffect(() => {
    const preference = window.matchMedia("(prefers-reduced-motion: reduce)");
    const sync = () => {
      reducedRef.current = preference.matches;
      setReduceMotion(preference.matches);
    };
    preference.addEventListener("change", sync);
    return () => preference.removeEventListener("change", sync);
  }, []);
  const [hoveredLoc, setHoveredLoc] = useState<JurisdictionSummary | null>(null);
  const [hoverDropRole, setHoverDropRole] = useState<RouteStopRole | null>(null);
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
  pausedRef.current = paused || viewMode !== "3d";

  const gyroEnabledRef = useRef(gyroEnabled);
  gyroEnabledRef.current = gyroEnabled;

  const explodedRef = useRef(exploded);
  explodedRef.current = exploded;

  const gyroTargetRef = useRef({ rx: 0, ry: 0 });
  const gyroRigRef = useRef<ReturnType<typeof buildGyroscopeRig> | null>(null);

  const routeSignature = useMemo(
    () => routeStops.map((s) => `${s.id}:${s.role}`).join("|"),
    [routeStops]
  );

  const previewSignature = useMemo(
    () => (previewStops ?? []).map((s) => `${s.id}:${s.role}`).join("|"),
    [previewStops]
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
      const initW = container.clientWidth || window.innerWidth;
      const initH = container.clientHeight || window.innerHeight;
      instance = new Globe(container, {
        animateIn: !reducedRef.current,
        rendererConfig: {
          antialias: true,
          alpha: true,
          powerPreference: "high-performance",
        },
      });

      const oceanMat = new THREE.MeshPhongMaterial({
        color: "#0B243D",
        emissive: "#030D1D",
        specular: "#194464",
        shininess: 28,
      });
      const key = new THREE.DirectionalLight("#E8F7FF", 2.4);
      key.position.set(-2, 3, 2);
      const rim = new THREE.DirectionalLight("#77DAFF", 1.8);
      rim.position.set(2, 1, -3);

      instance
        .width(Math.max(320, Math.round(initW)))
        .height(Math.max(320, Math.round(initH)))
        .backgroundColor("rgba(0,0,0,0)")
        .lights([new THREE.AmbientLight("#D3E9FF", 1.9), key, rim])
        .globeMaterial(oceanMat)
        .showGraticules(true)
        .showAtmosphere(true)
        .atmosphereColor("#69C8FF")
        .atmosphereAltitude(0.105)
        .polygonsData(countriesGeo.features)
        .polygonsTransitionDuration(0)
        .polygonAltitude(0.006)
        .polygonCapColor(() => "#365A75")
        .polygonSideColor(() => "#163F58")
        .polygonStrokeColor(() => "#668EA4")
        .onPolygonClick((poly, _ev, coords) => {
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
        .onPointHover((pt) => {
          const loc = (pt as { loc?: JurisdictionSummary } | null)?.loc ?? null;
          setHoveredLoc(loc);
        })
        .arcStartLat((d) => (d as { startLat: number }).startLat)
        .arcStartLng((d) => (d as { startLng: number }).startLng)
        .arcEndLat((d) => (d as { endLat: number }).endLat)
        .arcEndLng((d) => (d as { endLng: number }).endLng)
        .arcColor((d: object) => (d as { color: [string, string] }).color)
        .arcDashLength((d) => ((d as { isPreview?: boolean }).isPreview ? 0.16 : 0.55))
        .arcDashGap((d) => ((d as { isPreview?: boolean }).isPreview ? 0.18 : 0.2))
        .arcStroke((d) => ((d as { isPreview?: boolean }).isPreview ? 0.34 : 0.5))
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
        .labelSize((d) => (d as { isHighlight: boolean }).isHighlight ? 1.55 : 1.1)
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
        .onLabelHover((lbl) => {
          const loc = (lbl as { loc?: JurisdictionSummary } | null)?.loc ?? null;
          setHoveredLoc(loc);
        })
        .showPointerCursor((type, data) => type === "point" || type === "label" ||
          (type === "polygon" && !!matchPolygonLocation((data as { id?: string }).id)));

      const controls = instance.controls();
      controls.enableDamping = true;
      controls.dampingFactor = 0.08;
      controls.enablePan = true;
      controls.screenSpacePanning = true;
      controls.autoRotate = false;
      controls.autoRotateSpeed = 0.24;
      controls.minDistance = 120;
      controls.maxDistance = 520;

      let gyroRaf = 0;
      const rig = buildGyroscopeRig();
      gyroRigRef.current = rig;
      instance.scene().add(rig.root);

      let manualExpand = 1.0;
      let ctrlDragActive = false;
      let ctrlDragStart = { x: 0, y: 0, rx: 0, ry: 0, rz: 0 };
      const manualTilt = { rx: 0, ry: 0, rz: 0 };

      let lastFrame = performance.now();
      const animateGyro = (now: number) => {
        const step = Math.min((now - lastFrame) / 1000, 0.05);
        lastFrame = now;
        if (!pausedRef.current && !document.hidden && gyroRigRef.current) {
          const r = gyroRigRef.current;
          if (!reducedRef.current) {
            r.innerRing.rotation.z += step * 0.06;
            r.middleRing.rotation.z -= step * 0.045;
            r.outerRing.rotation.z += step * 0.022;
            r.particles.rotation.y += step * 0.01;
          }

          const shared = gyroRef?.current;
          const baseTarget = gyroEnabledRef.current && !reducedRef.current
            ? shared
              ? { rx: shared.y * 0.3, ry: shared.x * 0.36 }
              : gyroTargetRef.current
            : { rx: 0, ry: 0 };
          const targetRx = baseTarget.rx + manualTilt.rx;
          const targetRy = baseTarget.ry + manualTilt.ry;
          r.root.rotation.x += (targetRx - r.root.rotation.x) * 0.08;
          r.root.rotation.y += (targetRy - r.root.rotation.y) * 0.08;
          r.root.rotation.z += (manualTilt.rz - r.root.rotation.z) * 0.08;

          const targetScale = explodedRef.current
            ? Math.max(1.24, manualExpand)
            : manualExpand;
          const nextScale =
            r.root.scale.x + (targetScale - r.root.scale.x) * 0.08;
          r.root.scale.set(nextScale, nextScale, nextScale);
        }
        gyroRaf = requestAnimationFrame(animateGyro);
      };
      gyroRaf = requestAnimationFrame(animateGyro);

      const onPointerDownMultiAxis = (e: PointerEvent) => {
        if (e.ctrlKey || e.metaKey) {
          ctrlDragActive = true;
          controls.enabled = false;
          ctrlDragStart = {
            x: e.clientX,
            y: e.clientY,
            rx: manualTilt.rx,
            ry: manualTilt.ry,
            rz: manualTilt.rz,
          };
        }
      };

      const onPointerMoveGyro = (e: PointerEvent) => {
        if (ctrlDragActive) {
          const dx = (e.clientX - ctrlDragStart.x) * 0.008;
          const dy = (e.clientY - ctrlDragStart.y) * 0.008;
          if (e.shiftKey) {
            manualTilt.rz = clamp(ctrlDragStart.rz + dx, -1.4, 1.4);
          } else {
            manualTilt.ry = clamp(ctrlDragStart.ry + dx, -1.6, 1.6);
            manualTilt.rx = clamp(ctrlDragStart.rx + dy, -1.2, 1.2);
          }
          return;
        }
        if (!gyroEnabledRef.current) return;
        const nx = (e.clientX / Math.max(1, window.innerWidth) - 0.5) * 2;
        const ny = (e.clientY / Math.max(1, window.innerHeight) - 0.5) * 2;
        gyroTargetRef.current = {
          rx: clamp(ny * 0.28, -0.32, 0.32),
          ry: clamp(nx * 0.34, -0.38, 0.38),
        };
      };

      const onPointerUpMultiAxis = () => {
        if (ctrlDragActive) {
          ctrlDragActive = false;
          controls.enabled = true;
        }
      };

      const onWheelExpand = (e: WheelEvent) => {
        // Let horizontal Ctrl+swipe bubble up to SpatialCockpit view switching
        if (e.ctrlKey && !e.altKey && Math.abs(e.deltaX) > Math.abs(e.deltaY) * 0.72) {
          return;
        }
        if (e.ctrlKey && e.altKey) return;
        if (e.ctrlKey || e.altKey) {
          e.preventDefault();
          manualExpand = clamp(manualExpand - e.deltaY * 0.0012, 0.82, 1.65);
        }
      };

      resetRigRef.current = () => {
        manualTilt.rx = 0;
        manualTilt.ry = 0;
        manualTilt.rz = 0;
        manualExpand = 1.0;
        controls.target.set(0, 0, 0);
      };
      const onDblClickReset = () => recenterRef.current();

      const onDeviceOrientation = (e: DeviceOrientationEvent) => {
        if (!gyroEnabledRef.current) return;
        if (typeof e.beta === "number" && typeof e.gamma === "number") {
          gyroTargetRef.current = {
            rx: clamp(((e.beta - 45) / 90) * 0.32, -0.32, 0.32),
            ry: clamp((e.gamma / 90) * 0.38, -0.38, 0.38),
          };
        }
      };

      container.addEventListener("pointerdown", onPointerDownMultiAxis);
      container.addEventListener("dblclick", onDblClickReset);
      container.addEventListener("wheel", onWheelExpand, { passive: false });
      window.addEventListener("pointermove", onPointerMoveGyro, { passive: true });
      window.addEventListener("pointerup", onPointerUpMultiAxis, { passive: true });
      window.addEventListener("deviceorientation", onDeviceOrientation, {
        passive: true,
      });

      const onControlStart = () => {
        controls.autoRotate = false;
      };
      controls.addEventListener("start", onControlStart);
      controlsCleanup = () => {
        cancelAnimationFrame(gyroRaf);
        container.removeEventListener("pointerdown", onPointerDownMultiAxis);
        container.removeEventListener("dblclick", onDblClickReset);
        container.removeEventListener("wheel", onWheelExpand);
        window.removeEventListener("pointermove", onPointerMoveGyro);
        window.removeEventListener("pointerup", onPointerUpMultiAxis);
        window.removeEventListener("deviceorientation", onDeviceOrientation);
        controls.removeEventListener("start", onControlStart);
        if (gyroRigRef.current) {
          instance?.scene().remove(gyroRigRef.current.root);
          gyroRigRef.current.dispose();
          gyroRigRef.current = null;
        }
      };

      instance.pointOfView({ lat: 24, lng: 18, altitude: 2.2 }, 0);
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

    const globe = instance;
    const dom = globe.renderer().domElement;
    let heldLocation: string | null = null;
    const unregister = registerTarget({
      id: "globe",
      label: "Globe",
      hit(x, y, element) {
        if (element !== dom || pausedRef.current || !globe.controls().enabled) return false;
        const rect = dom.getBoundingClientRect();
        const coords = globe.toGlobeCoords(x - rect.left, y - rect.top);
        if (!coords) return false;
        globe.controls().autoRotate = false;
        // A small city pin takes precedence over the surrounding country.
        const point: [number, number] = [coords.lng, coords.lat];
        const pin = matchPolygonLocation(undefined, coords);
        if (pin && geoDistance(point, [pin.lon, pin.lat]) < 0.035) {
          heldLocation = pin.id;
        } else {
          const country = countriesGeo.features.find(f =>
            geoContains(f as unknown as Parameters<typeof geoContains>[0], point)
          );
          heldLocation = country ? matchPolygonLocation(country.id, coords)?.id ?? null : null;
        }
        return true;
      },
      tap() {
        const location = heldLocation && byIdRef.current.get(heldLocation);
        if (!pausedRef.current && location) onSelectRef.current(location);
      },
      reset() { if (!pausedRef.current) recenterRef.current(); },
      move({ dx, dy, scale, angle, depth, hands }) {
        if (pausedRef.current || !globe.controls().enabled) return;
        const { lat, lng, altitude } = globe.pointOfView();
        const sensitivity = (65 * altitude) / Math.max(1, dom.clientHeight);
        const twist = hands === 2 ? THREE.MathUtils.radToDeg(angle) : 0;
        globe.pointOfView({
          lat: clamp(lat + dy * sensitivity, -85, 85),
          lng: lng - dx * sensitivity - twist,
          altitude: clamp(altitude * Math.exp(-depth) / (hands === 2 ? scale : 1), 0.65, 3.4),
        }, 0);
      },
    });

    return () => {
      unregister();
      ro.disconnect();
      controlsCleanup?.();
      const g = globeRef.current;
      globeRef.current = null;
      if (g) {
        try {
          g.pauseAnimation();
          g.renderer()?.dispose();
          g._destructor();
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
      try {
        g.renderer().render(g.scene(), g.camera());
      } catch {
        // Ignore if renderer not yet ready
      }
      g.pauseAnimation();
    } else {
      g.resumeAnimation();
      const el = globeMountRef.current;
      if (el) {
        const w = el.clientWidth || window.innerWidth;
        const h = el.clientHeight || window.innerHeight;
        if (w > 40 && h > 40) {
          g.width(Math.round(w)).height(Math.round(h));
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
    const ringMap = new Map<string, { lat: number; lng: number }>();
    for (const r of resolvedPreview) ringMap.set(r.loc.id, { lat: r.loc.lat, lng: r.loc.lon });
    for (const r of resolvedActive) ringMap.set(r.loc.id, { lat: r.loc.lat, lng: r.loc.lon });
    const rings = focusedLoc
      ? [{ lat: focusedLoc.lat, lng: focusedLoc.lon }]
      : Array.from(ringMap.values());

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

    // True 3D orbiting holographic HUD cards attached to active and comparison stops
    const activeIdSet = new Set(resolvedActive.map((r) => r.loc.id));
    const holoNodes = [
      ...resolvedActive.map(({ stop, loc }) => {
        const m = metricsById?.get(loc.id);
        return {
          loc,
          lat: loc.lat,
          lng: loc.lon,
          role: stop.role,
          name: loc.name.split(",")[0],
          rules: m?.totalRules,
          alerts: m ? m.incidentsCount + m.upcomingCount : undefined,
          isFocused: loc.id === focusLocationId,
          isPreview: false,
        };
      }),
      ...resolvedPreview
        .filter(({ loc }) => !activeIdSet.has(loc.id))
        .map(({ stop, loc }) => {
          const m = metricsById?.get(loc.id);
          return {
            loc,
            lat: loc.lat,
            lng: loc.lon,
            role: stop.role,
            name: loc.name.split(",")[0],
            rules: m?.totalRules,
            alerts: m ? m.incidentsCount + m.upcomingCount : undefined,
            isFocused: loc.id === focusLocationId,
            isPreview: true,
          };
        }),
    ];

    g.arcDashAnimateTime((d) =>
        reduceMotion ? 0 : (d as { isPreview: boolean }).isPreview ? 1400 : 2400
      )
      .arcsTransitionDuration(reduceMotion ? 0 : 450)
      .pointsTransitionDuration(reduceMotion ? 0 : 350)
      .labelsTransitionDuration(reduceMotion ? 0 : 350)
      .htmlTransitionDuration(reduceMotion ? 0 : 350)
      .pointsData(points)
      .arcsData(arcs)
      .ringsData(reduceMotion ? [] : rings)
      .labelsData(labels)
      .htmlElementsData(holoNodes)
      .htmlLat((d) => (d as { lat: number }).lat)
      .htmlLng((d) => (d as { lng: number }).lng)
      .htmlAltitude((d) => {
        const focused = (d as { isFocused?: boolean }).isFocused;
        if (exploded) return focused ? 0.48 : 0.38;
        return focused ? 0.3 : 0.22;
      })
      .htmlElement((d) => {
        const item = d as {
          loc: JurisdictionSummary;
          role: RouteStop["role"];
          name: string;
          rules?: number;
          alerts?: number;
          isFocused: boolean;
          isPreview?: boolean;
        };
        const accent = item.isPreview ? PREVIEW_PIN_COLOR : ROLE_PIN_COLOR[item.role];
        const baseRoleText =
          item.role === "origin"
            ? "MADE"
            : item.role === "assemble"
            ? "ASSEMBLE"
            : item.role === "transit"
            ? "TRANSIT"
            : item.role === "use"
            ? "USE HERE"
            : "SELL";
        const roleText = item.isPreview ? `PREVIEW · ${baseRoleText}` : baseRoleText;

        const wrap = document.createElement("div");
        wrap.style.display = "flex";
        wrap.style.flexDirection = "column";
        wrap.style.alignItems = "center";
        wrap.style.pointerEvents = "auto";
        wrap.style.cursor = "pointer";
        wrap.style.transform = "translate(-50%, -100%)";

        const card = document.createElement("button");
        card.type = "button";
        card.style.cursor = "pointer";
        card.style.textAlign = "left";
        card.style.minWidth = "116px";
        card.style.padding = "8px 11px";
        card.style.borderRadius = "12px";
        card.style.background = "linear-gradient(145deg, rgba(18,42,62,.96), rgba(5,16,30,.93))";
        card.style.backdropFilter = "blur(6px)";
        card.style.border = item.isPreview
          ? `1px dashed ${accent}`
          : `1px solid ${item.isFocused ? "#E0F2FE" : accent + "66"}`;
        card.style.boxShadow = `0 8px 24px #02081066, inset 0 1px 0 ${accent}20`;
        card.style.color = "#E6F4F8";
        card.style.fontFamily = "Inter, system-ui, sans-serif";
        card.style.lineHeight = "1.2";

        const topRow = document.createElement("div");
        topRow.style.display = "flex";
        topRow.style.alignItems = "center";
        topRow.style.justifyContent = "space-between";
        topRow.style.gap = "6px";

        const titleEl = document.createElement("span");
        titleEl.textContent = item.name;
        titleEl.style.fontSize = "13px";
        titleEl.style.fontWeight = "700";
        titleEl.style.whiteSpace = "nowrap";

        const roleEl = document.createElement("span");
        roleEl.textContent = roleText;
        roleEl.style.fontSize = "10px";
        roleEl.style.fontWeight = "700";
        roleEl.style.color = accent;
        roleEl.style.fontFamily = "JetBrains Mono, monospace";

        topRow.appendChild(titleEl);
        topRow.appendChild(roleEl);

        const statsEl = document.createElement("div");
        statsEl.textContent = `${item.rules ?? "—"} rules · ${item.alerts ?? "—"} alerts`;
        statsEl.style.marginTop = "3px";
        statsEl.style.fontSize = "11px";
        statsEl.style.color = "#94B8CD";
        statsEl.style.whiteSpace = "nowrap";

        card.appendChild(topRow);
        card.appendChild(statsEl);

        const stem = document.createElement("div");
        stem.style.width = "1.5px";
        stem.style.height = exploded ? "32px" : "18px";
        stem.style.background = accent;
        stem.style.opacity = "0.75";

        wrap.appendChild(card);
        wrap.appendChild(stem);
        wrap.addEventListener("click", (ev) => {
          ev.stopPropagation();
          onSelectRef.current(item.loc);
        });
        return wrap;
      });
  }, [
    selectableAtlas,
    routeStops,
    previewStops,
    focusLocationId,
    resolvedActive,
    resolvedPreview,
    byId,
    metricsById,
    reduceMotion,
    exploded,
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
          reduceMotion ? 0 : 800
        );
      } else {
        const cameraStops = resolvedPreview.length > 0 ? resolvedPreview : resolvedActive;
        const mid = getRouteMidpoint(cameraStops);
        controls.autoRotate = !paused && !reduceMotion && resolvedActive.length === 0 && resolvedPreview.length === 0;
        g.pointOfView(
          { lat: clamp(mid.lat - 6, -38, 28), lng: mid.lng, altitude: 2.22 },
          reduceMotion ? 0 : 800
        );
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
  }, [focusLocationId, routeSignature, previewSignature, viewMode, byId, webglReady]);

  // Keep a route stationary while the user reads its stops.
  useEffect(() => {
    const g = globeRef.current;
    if (!g) return;
    g.controls().autoRotate = viewMode === "3d" && !paused && !reduceMotion &&
      !focusLocationId && !resolvedActive.length && !resolvedPreview.length;
  }, [viewMode, paused, reduceMotion, focusLocationId, resolvedActive.length, resolvedPreview.length]);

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
      globeRef.current.pointOfView({ altitude: nextAlt }, reduceMotion ? 0 : 260);
    } else {
      setFlatZoom((z) => clamp(Number((z + dir * 0.45).toFixed(2)), 1, 5));
    }
  };

  const handleResetView = () => {
    resetRigRef.current();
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
          reduceMotion ? 0 : 600
        );
      } else {
        const cameraStops = resolvedPreview.length > 0 ? resolvedPreview : resolvedActive;
        const mid = getRouteMidpoint(cameraStops);
        controls.autoRotate = !paused && !reduceMotion && resolvedActive.length === 0 && resolvedPreview.length === 0;
        globeRef.current.pointOfView(
          { lat: mid.lat, lng: mid.lng, altitude: 2.05 },
          reduceMotion ? 0 : 600
        );
      }
    } else {
      setFlatZoom(1);
      setPan2d({ x: 0, y: 0 });
    }
  };

  recenterRef.current = handleResetView;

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

  const hoverMetrics = hoveredLoc ? metricsById?.get(hoveredLoc.id) : undefined;
  const toolStyle = "grid size-10 place-items-center rounded-xl text-[#D5E7F6] hover:text-white hover:bg-sky-300/15 focus-visible:outline-2 focus-visible:outline-sky-300 disabled:opacity-40 cursor-pointer";
  return (
    <>
      <div
        ref={stageRef}
        className={`fixed inset-0 bg-[#04080B] overflow-hidden select-none transition-transform duration-500 ease-out ${
          shift === "left"
            ? "lg:-translate-x-[190px]"
            : shift === "right"
            ? "lg:translate-x-[190px]"
            : shift === "up"
            ? "-translate-y-[22vh]"
            : shift === "down"
            ? "translate-y-[22vh]"
            : ""
        }`}
        style={{
          touchAction: "none",
          background: "radial-gradient(ellipse at 50% 46%, #122F49 0%, #09192B 45%, #030912 81%)",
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

      {/* Hover-First Floating Country Readout (No Click Needed Just to Peek) */}
      {hoveredLoc && !activeDragHub && (
        <div className="pointer-events-none fixed top-[102px] left-1/2 -translate-x-1/2 z-30 rounded-[10px] spatial-glass px-3.5 py-2 flex items-center gap-3 shadow-[0_14px_40px_rgba(0,0,0,0.65)] fade-slide-in">
          <div className="min-w-0">
            <div className="text-xs font-semibold text-[#EBF4FA]">
              {hoveredLoc.name.split(",")[0]}
            </div>
            <div className="font-mono-code text-[10px] text-[#7DD3FC]">
              {stopRoleById.get(hoveredLoc.id) === "origin"
                ? "Source / Made here"
                : stopRoleById.get(hoveredLoc.id) === "assemble"
                ? "Assemble here"
                : stopRoleById.get(hoveredLoc.id) === "transit"
                ? "Transit hub"
                : stopRoleById.get(hoveredLoc.id) === "use"
                ? "Use / Operate here"
                : stopRoleById.get(hoveredLoc.id) === "sell"
                ? "Sell market"
                : hoveredLoc.code}
            </div>
          </div>
          <div className="h-6 w-px bg-[#94C5E8]/20" />
          <div className="font-mono-code text-xs font-semibold text-[#00F59B]">
            {hoverMetrics?.totalRules ?? "—"} rules
          </div>
          <div className="font-mono-code text-[11px] text-[#FDE68A]">
            {hoverMetrics ? hoverMetrics.incidentsCount + hoverMetrics.upcomingCount : "—"}{" "}
            alerts
          </div>
        </div>
      )}

      {/* Live Drag-and-Drop Role Zones (Appear ONLY while dragging a country hub) */}
      {activeDragHub && onDropHubWithRole && (
        <div className="fixed bottom-16 left-1/2 -translate-x-1/2 z-40 grid grid-cols-5 gap-1.5 w-[min(96vw,640px)] fade-slide-in">
          {(
            [
              {
                role: "origin" as const,
                label: "Made here",
                cls: "border-[#38BDF8]/65 bg-[#0C2A3E]/90 text-[#BAE6FD]",
              },
              {
                role: "assemble" as const,
                label: "Assemble",
                cls: "border-[#818CF8]/65 bg-[#1B2240]/90 text-[#C7D2FE]",
              },
              {
                role: "transit" as const,
                label: "Transit",
                cls: "border-[#F59E0B]/65 bg-[#3B2609]/90 text-[#FDE68A]",
              },
              {
                role: "use" as const,
                label: "Use here",
                cls: "border-[#34D399]/65 bg-[#0B3328]/90 text-[#A7F3D0]",
              },
              {
                role: "sell" as const,
                label: "Sell here",
                cls: "border-[#00F59B]/65 bg-[#0B3328]/90 text-[#A7F3D0]",
              },
            ] as const
          ).map((zone) => {
            const active = hoverDropRole === zone.role;
            return (
              <div
                key={zone.role}
                onDragOver={(e) => {
                  e.preventDefault();
                  e.dataTransfer.dropEffect = "copy";
                  setHoverDropRole(zone.role);
                }}
                onDragLeave={() =>
                  setHoverDropRole((r) => (r === zone.role ? null : r))
                }
                onDrop={(e) => {
                  e.preventDefault();
                  const hubId =
                    e.dataTransfer.getData(SPATIAL_HUB_MIME) || activeDragHub.id;
                  setHoverDropRole(null);
                  if (hubId) onDropHubWithRole(hubId, zone.role);
                }}
                className={`rounded-[10px] border-2 border-dashed py-3 px-2 text-center backdrop-blur-md transition-all ${
                  zone.cls
                } ${active ? "scale-105 shadow-[0_0_24px_rgba(0,245,155,0.3)]" : "opacity-90"}`}
              >
                <div className="text-xs font-semibold">{zone.label}</div>
                <div className="font-mono-code text-[10px] opacity-80 mt-0.5">
                  + {activeDragHub.name}
                </div>
              </div>
            );
          })}
        </div>
      )}

      <div
        data-globe-controls="true"
        role="group"
        aria-label="Map controls"
        className="fixed right-3 sm:right-4 bottom-[74px] md:bottom-[70px] z-30 flex flex-col-reverse gap-1 rounded-2xl border border-[#1E2936] bg-[#090D13]/92 p-1 shadow-xl backdrop-blur-xl"
        onKeyDown={(event) => {
          if (event.key === "Escape" && controlsOpen) {
            event.stopPropagation();
            setControlsOpen(false);
            event.currentTarget.querySelector("button")?.focus();
          }
        }}
      >
        <button
          type="button"
          aria-label="Map controls"
          title={controlsOpen ? "Hide map controls" : "Show map controls"}
          aria-expanded={controlsOpen}
          onClick={() => setControlsOpen((open) => !open)}
          className={toolStyle + (controlsOpen ? " bg-sky-300/15" : "")}
        >
          <SlidersHorizontal size={18} />
        </button>
        {controlsOpen && (
          <div className="flex flex-col border-b border-sky-200/15 pb-1 motion-safe:fade-slide-in">
            <button type="button" title="Zoom in" aria-label="Zoom in" onClick={() => handleZoomStep(1)} className={toolStyle}>
              <Plus size={18} />
            </button>
            <button type="button" title="Zoom out" aria-label="Zoom out" onClick={() => handleZoomStep(-1)} className={toolStyle}>
              <Minus size={18} />
            </button>
            <button
              type="button"
              aria-label={viewMode === "3d" ? "Switch to 2D map" : "Switch to 3D globe"}
              title={!webglReady ? "3D requires WebGL" : viewMode === "3d" ? "Switch to 2D map" : "Switch to 3D globe"}
              disabled={!webglReady}
              onClick={() => {
                setHoveredLoc(null);
                setViewMode((mode) => (mode === "3d" ? "2d" : "3d"));
              }}
              className={toolStyle + " font-mono-code text-xs font-semibold"}
            >
              {viewMode === "3d" ? "2D" : "3D"}
            </button>
            <button type="button" title="Reset view" aria-label="Reset globe view" onClick={handleResetView} className={toolStyle}>
              <RotateCcw size={16} />
            </button>
            {viewMode === "3d" && (
              <button
                type="button"
                aria-label="VR gyroscope"
                aria-pressed={gyroEnabled}
                title={gyroEnabled ? "Disable VR gyroscope" : "Enable VR gyroscope"}
                onClick={() => {
                  if (onToggleGyro) onToggleGyro();
                  else setLocalGyroEnabled((v) => !v);
                }}
                className={toolStyle + " aria-pressed:bg-emerald-300/15 aria-pressed:text-emerald-300"}
              >
                <Orbit size={17} />
              </button>
            )}
          </div>
        )}
      </div>
    </>
  );
}
