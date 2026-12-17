import { useMemo, useState } from "react";
import { feature } from "topojson-client";
import worldAtlas from "world-atlas/countries-110m.json";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Layers } from "lucide-react";
import type {
  JurisdictionSummary,
  RouteStop,
  RouteStopRole,
} from "../../../server/types.js";
import type { SupplyChainAnalysis } from "../../../server/supplyChainEngine.js";
import type { ComplianceAnalyticsData } from "../AnalyticsDropdown.js";
import type { LocationAnalyticsItem } from "../FullScreenGlobe.js";
import type { ComponentHubOverride } from "./hubCatalog.js";
import { ORBIT_ACCENT, ORBIT_CYAN, ORBIT_DANGER, ORBIT_WARN } from "./Instruments.js";

/* ============================================================================
   PRECOMPUTED LIGHTWEIGHT WORLD OUTLINES FOR IN-ROOM 360° VR GLOBE MAP
   ============================================================================ */
interface WorldRing {
  d: string;
}

const WORLD_MAP_W = 460;
const WORLD_MAP_H = 190;

function projectLonLat(lon: number, lat: number): [number, number] {
  const x = ((lon + 180) / 360) * WORLD_MAP_W;
  const clampedLat = Math.max(-62, Math.min(80, lat));
  const y = ((80 - clampedLat) / 142) * WORLD_MAP_H;
  return [x, y];
}

let cachedWorldPaths: WorldRing[] | null = null;
function getWorldOutlinePaths(): WorldRing[] {
  if (cachedWorldPaths) return cachedWorldPaths;
  const out: WorldRing[] = [];
  try {
    const topo = worldAtlas as unknown as {
      objects: { countries: unknown };
    };
    const geo = feature(
      topo as never,
      topo.objects.countries as never
    ) as unknown as {
      features: Array<{
        geometry?: {
          type: string;
          coordinates: unknown;
        };
      }>;
    };

    const ringToPath = (ring: number[][]): string => {
      if (!Array.isArray(ring) || ring.length < 3) return "";
      let d = "";
      let prevX: number | null = null;
      for (let i = 0; i < ring.length; i += 2) {
        const pt = ring[i];
        if (!pt || pt.length < 2) continue;
        const [x, y] = projectLonLat(pt[0], pt[1]);
        if (prevX !== null && Math.abs(x - prevX) > WORLD_MAP_W * 0.45) {
          d += `M${x.toFixed(1)},${y.toFixed(1)}`;
        } else {
          d += `${i === 0 ? "M" : "L"}${x.toFixed(1)},${y.toFixed(1)}`;
        }
        prevX = x;
      }
      return d ? `${d}Z` : "";
    };

    for (const f of geo.features ?? []) {
      const g = f.geometry;
      if (!g) continue;
      if (g.type === "Polygon") {
        const rings = g.coordinates as number[][][];
        const d = ringToPath(rings[0] ?? []);
        if (d) out.push({ d });
      } else if (g.type === "MultiPolygon") {
        const polys = g.coordinates as number[][][][];
        for (const poly of polys) {
          const d = ringToPath(poly[0] ?? []);
          if (d) out.push({ d });
        }
      }
    }
  } catch {
    // Fallback gracefully to graticule-only map
  }
  cachedWorldPaths = out;
  return out;
}

const ROLE_COLOR: Record<RouteStopRole, string> = {
  origin: ORBIT_CYAN,
  assemble: "#818CF8",
  transit: ORBIT_WARN,
  use: "#34D399",
  sell: ORBIT_ACCENT,
};

/* ============================================================================
   1. LIVE INTERACTIVE WORLD ROUTE MAP VISUAL (Inside VR Globe Dashboard)
   ============================================================================ */
export function VRGlobeRouteMap({
  routeStops,
  byId,
  metricsById,
  selectedStopId,
  onSelectStop,
}: {
  routeStops: RouteStop[];
  byId: Map<string, JurisdictionSummary>;
  metricsById: Map<string, LocationAnalyticsItem>;
  selectedStopId: string | null;
  onSelectStop: (id: string) => void;
}) {
  const worldPaths = useMemo(() => getWorldOutlinePaths(), []);

  const routePoints = useMemo(() => {
    return routeStops
      .map((st, idx) => {
        const loc = byId.get(st.id);
        if (!loc) return null;
        const [x, y] = projectLonLat(loc.lon, loc.lat);
        return {
          idx,
          id: st.id,
          role: st.role,
          code: loc.code,
          name: loc.name.split(",")[0],
          x,
          y,
          rules: metricsById.get(st.id)?.totalRules ?? 0,
        };
      })
      .filter((p): p is NonNullable<typeof p> => p !== null);
  }, [routeStops, byId, metricsById]);

  // Keep the actual pins at their coordinates. Move only the code badges.
  const badges = useMemo(() => {
    const placed: { x: number; y: number }[] = [];
    return routePoints.map((pin) => {
      for (const dy of [15, -15, 0, 32, -32, 49, -49]) {
        for (const dx of [0, -27, 27, -54, 54]) {
          const x = pin.x + dx;
          const y = pin.y + dy;
          if (x < 17 || x > WORLD_MAP_W - 17 || y < 8 || y > WORLD_MAP_H - 8) continue;
          if (routePoints.some((p) => Math.abs(x - p.x) < 23 && Math.abs(y - p.y) < 14)) continue;
          if (placed.some((p) => Math.abs(x - p.x) < 34 && Math.abs(y - p.y) < 16)) continue;
          const badge = { x, y };
          placed.push(badge);
          return badge;
        }
      }
      return null;
    });
  }, [routePoints]);

  const routeIdSet = useMemo(
    () => new Set(routeStops.map((s) => s.id)),
    [routeStops]
  );

  const backgroundHubs = useMemo(() => {
    const out: Array<{ id: string; code: string; x: number; y: number }> = [];
    for (const loc of byId.values()) {
      if (routeIdSet.has(loc.id)) continue;
      if (["us", "eu", "nys", "buffalo", "osaka"].includes(loc.id)) continue;
      const [x, y] = projectLonLat(loc.lon, loc.lat);
      out.push({ id: loc.id, code: loc.code, x, y });
    }
    return out;
  }, [byId, routeIdSet]);

  return (
    <div className="relative rounded-[9px] border border-[#38BDF8]/26 bg-[#030A11] overflow-hidden shrink-0">
      <svg
        viewBox={`0 0 ${WORLD_MAP_W} ${WORLD_MAP_H}`}
        className="w-full h-[168px] block select-none"
      >
        <defs>
          <radialGradient id="vrMapGlow" cx="50%" cy="48%" r="62%">
            <stop offset="0%" stopColor="#0C2A3E" stopOpacity="0.45" />
            <stop offset="100%" stopColor="#030A11" stopOpacity="0" />
          </radialGradient>
        </defs>

        <rect width={WORLD_MAP_W} height={WORLD_MAP_H} fill="url(#vrMapGlow)" />

        {/* Subtle Graticule */}
        {[46, 95, 144].map((gy) => (
          <line
            key={`lat-${gy}`}
            x1={0}
            y1={gy}
            x2={WORLD_MAP_W}
            y2={gy}
            stroke="rgba(148,197,232,0.08)"
            strokeDasharray="2 4"
          />
        ))}
        {[92, 184, 276, 368].map((gx) => (
          <line
            key={`lon-${gx}`}
            x1={gx}
            y1={0}
            x2={gx}
            y2={WORLD_MAP_H}
            stroke="rgba(148,197,232,0.08)"
            strokeDasharray="2 4"
          />
        ))}

        {/* World Continent Wireframe */}
        <g fill="rgba(26, 62, 86, 0.36)" stroke="rgba(125, 211, 252, 0.28)" strokeWidth="0.6">
          {worldPaths.map((p, i) => (
            <path key={i} d={p.d} />
          ))}
        </g>

        {/* Global Clickable Non-Route Hub Dots */}
        {backgroundHubs.map((hub) => {
          const isSel = selectedStopId === hub.id;
          return (
            <g
              key={hub.id}
              onClick={() => onSelectStop(hub.id)}
              style={{ cursor: "pointer" }}
            >
              <circle
                cx={hub.x}
                cy={hub.y}
                r={isSel ? 5.5 : 3}
                fill={isSel ? ORBIT_ACCENT : "rgba(148,197,232,0.42)"}
                stroke={isSel ? "#EBF4FA" : "rgba(56,189,248,0.45)"}
                strokeWidth={isSel ? 1.4 : 0.7}
              />
              {isSel && (
                <text
                  x={hub.x}
                  y={hub.y - 8}
                  textAnchor="middle"
                  fill="#EBF4FA"
                  fontSize={9}
                  fontWeight={700}
                  fontFamily="JetBrains Mono, monospace"
                >
                  {hub.code}
                </text>
              )}
            </g>
          );
        })}

        {/* Animated Curved Route Arcs */}
        {routePoints.slice(0, -1).map((from, idx) => {
          const to = routePoints[idx + 1];
          const mx = (from.x + to.x) / 2;
          const dist = Math.hypot(to.x - from.x, to.y - from.y);
          const my = Math.min(from.y, to.y) - Math.min(48, Math.max(16, dist * 0.24));
          const d = `M${from.x.toFixed(1)},${from.y.toFixed(1)} Q${mx.toFixed(1)},${my.toFixed(1)} ${to.x.toFixed(1)},${to.y.toFixed(1)}`;
          return (
            <g key={`arc-${from.id}-${to.id}-${idx}`}>
              <path
                d={d}
                fill="none"
                stroke={ROLE_COLOR[to.role]}
                strokeOpacity={0.28}
                strokeWidth={3.5}
              />
              <path
                d={d}
                fill="none"
                stroke={ROLE_COLOR[to.role]}
                strokeWidth={1.8}
                strokeDasharray="6 4"
                className="globe-arc-flow"
              />
            </g>
          );
        })}

        {/* Active Route Pins */}
        {routePoints.map((pt, index) => {
          const badge = badges[index];
          const color = ROLE_COLOR[pt.role];
          const isSel = selectedStopId === pt.id;
          return (
            <g
              key={`stop-${pt.id}-${pt.idx}`}
              onClick={() => onSelectStop(pt.id)}
              style={{ cursor: "pointer" }}
            >
              <circle
                cx={pt.x}
                cy={pt.y}
                r={isSel ? 11 : 8}
                fill={color}
                fillOpacity={isSel ? 0.26 : 0.14}
              />
              <circle
                cx={pt.x}
                cy={pt.y}
                r={isSel ? 5.2 : 4.2}
                fill={color}
                stroke="#04080B"
                strokeWidth={1.5}
              />
              <title>{pt.name}</title>
              {badge && (
                <>
                  <line x1={pt.x} y1={pt.y} x2={badge.x} y2={badge.y} stroke={color} strokeWidth={0.9} pointerEvents="none" />
                  <rect x={badge.x - 16} y={badge.y - 7} width={32} height={14}
                    rx={4} fill="#040e18" stroke={color} strokeOpacity={isSel ? 1 : 0.6} strokeWidth={0.8} />
                  <text x={badge.x} y={badge.y + 3.3} textAnchor="middle"
                    fill={isSel ? color : "#EBF4FA"} fontSize={9.5} fontWeight={700} fontFamily="JetBrains Mono, monospace">
                    {pt.code}
                  </text>
                </>
              )}
            </g>
          );
        })}
      </svg>
    </div>
  );
}

/* ============================================================================
   2. LIVE INTERACTIVE EXPLODED HOLOGRAPHIC BLUEPRINT (Inside VR Blueprint)
   ============================================================================ */
export function VRBlueprintHologram({
  productName,
  hasProduct = true,
  supplyChain,
  loading = false,
  hubOverrides,
  selectedPartId,
  onSelectPart,
}: {
  productName: string;
  hasProduct?: boolean;
  supplyChain: SupplyChainAnalysis | null;
  loading?: boolean;
  hubOverrides: Record<string, ComponentHubOverride>;
  selectedPartId: string | null;
  onSelectPart: (partId: string) => void;
}) {
  const [explode, setExplode] = useState(0.65);
  const components = supplyChain?.components ?? [];
  const isLoadingBlueprint = loading && components.length === 0;
  const inferredIsEbike = /\b(e-?bike|ebike|bicycle|scooter)\b/i.test(productName);
  const isSolarAgri =
    /\b(solar|harvester|combine|tractor|agri|farm|irrigation|sprayer)\b/i.test(
      productName
    ) && !/\b(gene|biotech|lab|genomic|sequenc|diagnostic)\b/i.test(productName);
  const preset =
    supplyChain?.modelPreset ?? (inferredIsEbike ? "ebike" : "procedural");

  const activePart =
    components.find((c) => c.id === selectedPartId) ?? components[0] ?? null;

  if (!hasProduct) {
    return (
      <div className="relative rounded-[9px] border border-[#94C5E8]/24 bg-[#030A11] overflow-hidden shrink-0 h-[176px] flex flex-col items-center justify-center gap-2 px-4 text-center">
        <span className="text-xs font-semibold text-[#EBF4FA]">
          No active product yet
        </span>
        <span className="text-[11px] text-[#90A8BC] max-w-[300px]">
          Ask Research Chat about any product to generate its live 3D parts breakdown and sourcing hubs.
        </span>
      </div>
    );
  }

  if (isLoadingBlueprint) {
    return (
      <div className="relative rounded-[9px] border border-[#38BDF8]/30 bg-[#030A11] overflow-hidden shrink-0 h-[196px] flex flex-col items-center justify-center gap-3 px-4 text-center">
        <div className="relative h-14 w-14 flex items-center justify-center">
          <div className="absolute inset-0 rounded-full border-2 border-[#38BDF8]/25 border-t-[#00F59B] animate-spin" />
          <div className="h-7 w-7 rounded-md border border-[#00F59B]/55 bg-[#00F59B]/10 animate-pulse" />
        </div>
        <div className="grid gap-1">
          <span className="text-xs font-semibold text-[#EBF4FA]">
            Loading live blueprint for {productName}...
          </span>
          <span className="font-mono-code text-[10px] text-[#7DD3FC]">
            Generating real sub-assemblies, sourcing hubs &amp; tariffs
          </span>
        </div>
      </div>
    );
  }

  if (components.length === 0) {
    return (
      <div className="relative rounded-[9px] border border-[#F59E0B]/32 bg-[#030A11] overflow-hidden shrink-0 h-[176px] flex flex-col items-center justify-center gap-2 px-4 text-center">
        <span className="text-xs font-semibold text-[#FDE68A]">
          Live blueprint unavailable for {productName}
        </span>
        <span className="text-[11px] text-[#90A8BC] max-w-[320px]">
          {supplyChain?.errorMessage ||
            "Live supply-chain model could not be reached right now — no placeholder parts shown."}
        </span>
      </div>
    );
  }

  const partOffset = (idx: number) => {
    const e = explode;
    if (preset === "ebike") {
      if (idx === 0) return { dx: 18 * e, dy: 28 * e }; // Battery pack slides down-right
      if (idx === 1) return { dx: -38 * e, dy: 16 * e }; // Hub motor slides rear-left
      return { dx: 0, dy: -16 * e }; // Alloy frame lifts slightly
    }
    if (preset === "semiconductor") {
      return { dx: 0, dy: (idx - 1) * 24 * e };
    }
    // Procedural modular parts fan out cleanly around center
    const angles = [-145, -35, 35, 145, -90, 90];
    const rad = ((angles[idx % angles.length] ?? 0) * Math.PI) / 180;
    return { dx: Math.cos(rad) * 34 * e, dy: Math.sin(rad) * 20 * e };
  };

  return (
    <div className="relative rounded-[9px] border border-[#38BDF8]/26 bg-[#030A11] overflow-hidden shrink-0">
      <svg viewBox="0 0 460 184" className="w-full h-[176px] block select-none">
        <defs>
          <radialGradient id="vrHoloPad" cx="50%" cy="62%" r="54%">
            <stop offset="0%" stopColor="#00F59B" stopOpacity="0.14" />
            <stop offset="55%" stopColor="#38BDF8" stopOpacity="0.06" />
            <stop offset="100%" stopColor="#030A11" stopOpacity="0" />
          </radialGradient>
        </defs>

        <rect width={460} height={184} fill="url(#vrHoloPad)" />

        {/* Technical CAD Grid & Holographic Pedestal Rings */}
        {[36, 72, 108, 144].map((y) => (
          <line
            key={`bg-y-${y}`}
            x1={0}
            y1={y}
            x2={460}
            y2={y}
            stroke="rgba(148,197,232,0.06)"
          />
        ))}
        {[76, 152, 228, 304, 380].map((x) => (
          <line
            key={`bg-x-${x}`}
            x1={x}
            y1={0}
            x2={x}
            y2={184}
            stroke="rgba(148,197,232,0.06)"
          />
        ))}
        <ellipse
          cx={230}
          cy={142}
          rx={136}
          ry={24}
          fill="none"
          stroke="rgba(56,189,248,0.22)"
          strokeWidth={1}
        />
        <ellipse
          cx={230}
          cy={142}
          rx={90}
          ry={15}
          fill="none"
          stroke="rgba(0,245,155,0.22)"
          strokeDasharray="3 4"
        />

        {/* PRESET 1: EXPLODED E-BIKE WIREFRAME */}
        {preset === "ebike" && (() => {
          const batt = components[0];
          const motor = components[1];
          const frame = components[2];
          const oBatt = partOffset(0);
          const oMotor = partOffset(1);
          const oFrame = partOffset(2);

          const battSel = activePart?.id === batt?.id;
          const motorSel = activePart?.id === motor?.id;
          const frameSel = activePart?.id === frame?.id;

          return (
            <g>
              {/* Frame & Wheels Assembly (Part 2) */}
              <g
                transform={`translate(${oFrame.dx.toFixed(1)}, ${oFrame.dy.toFixed(1)})`}
                onClick={() => frame && onSelectPart(frame.id)}
                style={{ cursor: "pointer" }}
              >
                {/* Rear & Front Wireframe Wheels */}
                <circle
                  cx={152}
                  cy={106}
                  r={36}
                  fill="none"
                  stroke={frameSel ? ORBIT_ACCENT : "rgba(56,189,248,0.58)"}
                  strokeWidth={frameSel ? 2.2 : 1.4}
                />
                <circle
                  cx={152}
                  cy={106}
                  r={29}
                  fill="none"
                  stroke="rgba(56,189,248,0.28)"
                  strokeDasharray="3 3"
                />
                <circle
                  cx={304}
                  cy={106}
                  r={36}
                  fill="none"
                  stroke={frameSel ? ORBIT_ACCENT : "rgba(56,189,248,0.58)"}
                  strokeWidth={frameSel ? 2.2 : 1.4}
                />
                <circle
                  cx={304}
                  cy={106}
                  r={29}
                  fill="none"
                  stroke="rgba(56,189,248,0.28)"
                  strokeDasharray="3 3"
                />
                {/* Diamond Frame Tubing, Fork, Seatpost & Handlebar */}
                <path
                  d="M152,106 L214,106 L266,64 L196,64 Z M214,106 L192,50 M184,50 L204,50 M304,106 L262,48 L276,44"
                  fill="none"
                  stroke={frameSel ? ORBIT_ACCENT : "#7DD3FC"}
                  strokeWidth={frameSel ? 2.6 : 1.8}
                  strokeLinejoin="round"
                  strokeLinecap="round"
                />
              </g>

              {/* Rear Hub Motor & Controller (Part 1) */}
              <g
                transform={`translate(${oMotor.dx.toFixed(1)}, ${oMotor.dy.toFixed(1)})`}
                onClick={() => motor && onSelectPart(motor.id)}
                style={{ cursor: "pointer" }}
              >
                <line
                  x1={152 - oMotor.dx}
                  y1={106 - oMotor.dy}
                  x2={152}
                  y2={106}
                  stroke="rgba(245,158,11,0.4)"
                  strokeDasharray="2 3"
                />
                <circle
                  cx={152}
                  cy={106}
                  r={14}
                  fill={motorSel ? "rgba(0,245,155,0.22)" : "rgba(245,158,11,0.16)"}
                  stroke={motorSel ? ORBIT_ACCENT : ORBIT_WARN}
                  strokeWidth={motorSel ? 2.2 : 1.6}
                />
                <circle
                  cx={152}
                  cy={106}
                  r={6}
                  fill="none"
                  stroke={motorSel ? ORBIT_ACCENT : "#FDE68A"}
                />
                <rect
                  x={170}
                  y={96}
                  width={22}
                  height={16}
                  rx={3}
                  fill="rgba(8,17,24,0.85)"
                  stroke={motorSel ? ORBIT_ACCENT : ORBIT_WARN}
                  strokeWidth={1.3}
                />
              </g>

              {/* Lithium-Ion Battery Pack (Part 0) */}
              <g
                transform={`translate(${oBatt.dx.toFixed(1)}, ${oBatt.dy.toFixed(1)})`}
                onClick={() => batt && onSelectPart(batt.id)}
                style={{ cursor: "pointer" }}
              >
                <line
                  x1={238 - oBatt.dx}
                  y1={86 - oBatt.dy}
                  x2={238}
                  y2={86}
                  stroke="rgba(0,245,155,0.4)"
                  strokeDasharray="2 3"
                />
                <g transform="translate(238, 88) rotate(-32)">
                  <rect
                    x={-26}
                    y={-11}
                    width={52}
                    height={22}
                    rx={4}
                    fill={battSel ? "rgba(0,245,155,0.22)" : "rgba(56,189,248,0.16)"}
                    stroke={battSel ? ORBIT_ACCENT : ORBIT_CYAN}
                    strokeWidth={battSel ? 2.2 : 1.5}
                  />
                  {[-16, -8, 0, 8, 16].map((cx) => (
                    <rect
                      key={cx}
                      x={cx - 2.5}
                      y={-7}
                      width={5}
                      height={14}
                      rx={1}
                      fill="none"
                      stroke={battSel ? ORBIT_ACCENT : "#7DD3FC"}
                      strokeWidth={0.9}
                    />
                  ))}
                </g>
              </g>
            </g>
          );
        })()}

        {/* PRESET 2: SEMICONDUCTOR LAYERED STACK */}
        {preset === "semiconductor" &&
          components.slice(0, 4).map((comp, idx) => {
            const off = partOffset(idx);
            const isSel = activePart?.id === comp.id;
            const cy = 92 + off.dy;
            return (
              <g
                key={comp.id}
                onClick={() => onSelectPart(comp.id)}
                style={{ cursor: "pointer" }}
              >
                <polygon
                  points={`230,${cy - 22} 312,${cy} 230,${cy + 22} 148,${cy}`}
                  fill={isSel ? "rgba(0,245,155,0.22)" : "rgba(56,189,248,0.12)"}
                  stroke={isSel ? ORBIT_ACCENT : ORBIT_CYAN}
                  strokeWidth={isSel ? 2.1 : 1.3}
                />
                <polygon
                  points={`230,${cy - 10} 266,${cy} 230,${cy + 10} 194,${cy}`}
                  fill="none"
                  stroke={isSel ? ORBIT_ACCENT : "rgba(148,197,232,0.45)"}
                  strokeWidth={0.9}
                />
              </g>
            );
          })}

        {/* PRESET 3A: SOLAR / AGRICULTURAL HARVESTER HOLOGRAM */}
        {preset === "procedural" && isSolarAgri && (() => {
          const p0 = components[0];
          const p1 = components[1];
          const p2 = components[2];
          const e = explode;
          const s0 = activePart?.id === p0?.id;
          const s1 = activePart?.id === p1?.id;
          const s2 = activePart?.id === p2?.id;
          return (
            <g>
              {/* Solar PV Canopy Array (lifts upward on explode) */}
              <g
                transform={`translate(0, ${(-26 * e).toFixed(1)})`}
                onClick={() => p0 && onSelectPart(p0.id)}
                style={{ cursor: "pointer" }}
              >
                <line
                  x1={226}
                  y1={70}
                  x2={226}
                  y2={70 + 26 * e}
                  stroke="rgba(0,245,155,0.4)"
                  strokeDasharray="2 3"
                />
                <polygon
                  points="164,52 292,42 304,64 176,74"
                  fill={s0 ? "rgba(0,245,155,0.22)" : "rgba(56,189,248,0.16)"}
                  stroke={s0 ? ORBIT_ACCENT : ORBIT_CYAN}
                  strokeWidth={s0 ? 2.2 : 1.5}
                />
                {[196, 228, 260].map((gx) => (
                  <line
                    key={gx}
                    x1={gx}
                    y1={49 - (gx - 164) * 0.075}
                    x2={gx + 12}
                    y2={71 - (gx - 164) * 0.075}
                    stroke={s0 ? ORBIT_ACCENT : "rgba(125,211,252,0.45)"}
                    strokeWidth={0.9}
                  />
                ))}
              </g>

              {/* Heavy Field Chassis, Wheels & Battery Bay */}
              <g
                onClick={() => p2 && onSelectPart(p2.id)}
                style={{ cursor: "pointer" }}
              >
                <path
                  d="M170,114 L182,82 L268,82 L286,114 Z"
                  fill={s2 ? "rgba(0,245,155,0.18)" : "rgba(12,42,62,0.5)"}
                  stroke={s2 ? ORBIT_ACCENT : "#7DD3FC"}
                  strokeWidth={s2 ? 2.2 : 1.6}
                  strokeLinejoin="round"
                />
                <circle
                  cx={192}
                  cy={124}
                  r={18}
                  fill="none"
                  stroke={s2 ? ORBIT_ACCENT : ORBIT_CYAN}
                  strokeWidth={1.8}
                />
                <circle
                  cx={264}
                  cy={128}
                  r={14}
                  fill="none"
                  stroke={s2 ? ORBIT_ACCENT : ORBIT_CYAN}
                  strokeWidth={1.6}
                />
                <rect
                  x={208}
                  y={94}
                  width={44}
                  height={16}
                  rx={3}
                  fill="rgba(0,245,155,0.14)"
                  stroke={ORBIT_ACCENT}
                  strokeWidth={1.2}
                />
              </g>

              {/* Front Harvester Cutter / Header Bar (extends forward on explode) */}
              <g
                transform={`translate(${(34 * e).toFixed(1)}, ${(8 * e).toFixed(1)})`}
                onClick={() => p1 && onSelectPart(p1.id)}
                style={{ cursor: "pointer" }}
              >
                <line
                  x1={284 - 34 * e}
                  y1={110 - 8 * e}
                  x2={284}
                  y2={110}
                  stroke="rgba(245,158,11,0.45)"
                  strokeDasharray="2 3"
                />
                <polygon
                  points="286,98 334,108 328,128 282,122"
                  fill={s1 ? "rgba(0,245,155,0.22)" : "rgba(245,158,11,0.16)"}
                  stroke={s1 ? ORBIT_ACCENT : ORBIT_WARN}
                  strokeWidth={s1 ? 2.2 : 1.5}
                />
                <circle
                  cx={314}
                  cy={116}
                  r={9}
                  fill="none"
                  stroke={s1 ? ORBIT_ACCENT : "#FDE68A"}
                  strokeDasharray="3 2"
                />
              </g>
            </g>
          );
        })()}

        {/* PRESET 3B: GENERAL PROCEDURAL CUSTOM PRODUCT / MACHINERY HOLOGRAM */}
        {preset === "procedural" && !isSolarAgri && (
          <g>
            {/* Central Chassis Frame */}
            <polygon
              points="230,52 276,74 276,114 230,136 184,114 184,74"
              fill="rgba(12,42,62,0.42)"
              stroke="rgba(56,189,248,0.55)"
              strokeWidth={1.5}
            />
            <polygon
              points="230,68 258,82 258,106 230,120 202,106 202,82"
              fill="none"
              stroke="rgba(0,245,155,0.38)"
              strokeDasharray="3 3"
            />
            {components.slice(0, 6).map((comp, idx) => {
              const off = partOffset(idx);
              const isSel = activePart?.id === comp.id;
              const cx = 230 + off.dx * 2.1;
              const cy = 94 + off.dy * 1.9;
              return (
                <g
                  key={comp.id}
                  onClick={() => onSelectPart(comp.id)}
                  style={{ cursor: "pointer" }}
                >
                  <line
                    x1={230}
                    y1={94}
                    x2={cx}
                    y2={cy}
                    stroke={isSel ? ORBIT_ACCENT : "rgba(56,189,248,0.42)"}
                    strokeDasharray="3 3"
                  />
                  <rect
                    x={cx - 28}
                    y={cy - 14}
                    width={56}
                    height={28}
                    rx={6}
                    fill={isSel ? "rgba(0,245,155,0.22)" : "rgba(8,21,34,0.9)"}
                    stroke={isSel ? ORBIT_ACCENT : ORBIT_CYAN}
                    strokeWidth={isSel ? 2 : 1.2}
                  />
                  <text
                    x={cx}
                    y={cy + 3}
                    textAnchor="middle"
                    fill={isSel ? "#00F59B" : "#EBF4FA"}
                    fontSize={8.5}
                    fontWeight={700}
                  >
                    {comp.component.split(" ")[0].slice(0, 10)}
                  </text>
                </g>
              );
            })}
          </g>
        )}

        {/* Clickable Hologram Callout Chips (Always Legible) */}
        {components.slice(0, 3).map((comp, idx) => {
          const ov = hubOverrides[comp.id];
          const isSel = activePart?.id === comp.id;
          const tariff = ov ? ov.tariffPct : comp.primaryTariffPct;
          const labelX = idx === 0 ? 356 : idx === 1 ? 86 : 362;
          const labelY = idx === 0 ? 34 : idx === 1 ? 38 : 150;
          const shortName =
            comp.component.length > 18
              ? `${comp.component.slice(0, 16).trimEnd()}…`
              : comp.component;
          return (
            <g
              key={`callout-${comp.id}`}
              onClick={() => onSelectPart(comp.id)}
              style={{ cursor: "pointer" }}
            >
              <rect
                x={labelX - 76}
                y={labelY - 12}
                width={152}
                height={24}
                rx={6}
                fill="rgba(4,10,16,0.92)"
                stroke={isSel ? ORBIT_ACCENT : "rgba(148,197,232,0.32)"}
                strokeWidth={isSel ? 1.5 : 0.9}
              />
              <text
                x={labelX - 68}
                y={labelY + 3}
                fill={isSel ? "#00F59B" : "#EBF4FA"}
                fontSize={9.3}
                fontWeight={600}
              >
                {shortName}
              </text>
              <text
                x={labelX + 68}
                y={labelY + 3}
                textAnchor="end"
                fill={tariff == null ? "#9CABBC" : tariff >= 20 ? "#FDE68A" : "#7DD3FC"}
                fontSize={8.5}
                fontFamily="JetBrains Mono, monospace"
              >
                {tariff == null ? "N/A" : `~${tariff}%`}
              </text>
            </g>
          );
        })}
      </svg>

      {/* Bottom Interactive Explode Slider Strip */}
      <div className="px-2.5 py-1.5 border-t border-[#94C5E8]/14 bg-[#040B12]/92 flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => setExplode((v) => (v > 0.35 ? 0 : 0.95))}
          className={`px-2 py-0.5 rounded-[5px] border text-[10px] font-semibold inline-flex items-center gap-1 cursor-pointer shrink-0 ${
            explode > 0.35
              ? "border-[#00F59B]/55 bg-[#00F59B]/14 text-[#00F59B]"
              : "border-[#94C5E8]/22 bg-[#0D1924] text-[#C2D6E6]"
          }`}
        >
          <Layers size={10} />
          <span>{explode > 0.35 ? "Exploded" : "Assembled"}</span>
        </button>
        <input
          type="range"
          min={0}
          max={100}
          aria-label="Blueprint explode amount"
          value={Math.round(explode * 100)}
          onChange={(e) => setExplode(Number(e.target.value) / 100)}
          className="flex-1 h-1.5 accent-[#00F59B] cursor-pointer"
        />
        <span className="font-mono-code text-[10px] text-[#7DD3FC] w-8 text-right shrink-0">
          {Math.round(explode * 100)}%
        </span>
      </div>
    </div>
  );
}

/* ============================================================================
   3. LIVE INTERACTIVE ORBITAL CONSTELLATION GRAPH (Inside VR 3D Graph)
   ============================================================================ */
export function VROrbitalGraphVisual({
  productName,
  supplyChain,
  hubOverrides,
  layer,
  selectedNodeId,
  onSelectNode,
}: {
  productName: string;
  supplyChain: SupplyChainAnalysis | null;
  hubOverrides: Record<string, ComponentHubOverride>;
  layer: "all" | "parts" | "materials" | "hubs";
  selectedNodeId: string | null;
  onSelectNode: (node: { id: string; label: string; detail: string; kind: "part" | "hub" | "material" }) => void;
}) {
  const comps = supplyChain?.components ?? [];
  const hubs = (supplyChain?.hubComparisons ?? []).slice(0, 4);
  const materials = comps
    .flatMap((c) =>
      c.rawMaterials.slice(0, 2).map((m) => ({
        id: `mat-${c.id}-${m.name}`,
        parentId: c.id,
        label: m.name,
        origin: m.origin,
        risk: m.riskLevel,
      }))
    )
    .slice(0, 6);

  const cx = 230;
  const cy = 92;

  const partNodes = comps.slice(0, 4).map((c, idx, arr) => {
    const angle = (idx / Math.max(1, arr.length)) * Math.PI * 2 - Math.PI / 2;
    const ov = hubOverrides[c.id];
    const tariff = ov ? ov.tariffPct : c.primaryTariffPct;
    return {
      id: c.id,
      label: c.component,
      detail: `${ov ? ov.hubName : c.primaryOriginName} · ${tariff == null ? "Duty unavailable" : `~${tariff}%`}`,
      x: cx + Math.cos(angle) * 76,
      y: cy + Math.sin(angle) * 34,
    };
  });

  const hubNodes = hubs.map((h, idx, arr) => {
    const angle = (idx / Math.max(1, arr.length)) * Math.PI * 2 + Math.PI / 4;
    return {
      id: `hub-${h.jurisdictionId}`,
      label: h.name,
      detail: `Score ${h.overallScore}/100 · ~${h.estimatedTariffPct}%`,
      x: cx + Math.cos(angle) * 144,
      y: cy + Math.sin(angle) * 58,
    };
  });

  const matNodes = materials.map((m, idx, arr) => {
    const angle = (idx / Math.max(1, arr.length)) * Math.PI * 2 + 0.3;
    return {
      ...m,
      detail: `${m.origin} · ${m.risk} risk`,
      x: cx + Math.cos(angle) * 192,
      y: cy + Math.sin(angle) * 74,
    };
  });

  const dimParts = layer !== "all" && layer !== "parts";
  const dimHubs = layer !== "all" && layer !== "hubs";
  const dimMats = layer !== "all" && layer !== "materials";

  return (
    <div className="relative rounded-[9px] border border-[#38BDF8]/26 bg-[#030A11] overflow-hidden shrink-0">
      <svg viewBox="0 0 460 184" className="w-full h-[176px] block select-none">
        {/* Orbital Rings */}
        <ellipse
          cx={cx}
          cy={cy}
          rx={76}
          ry={34}
          fill="none"
          stroke="rgba(56,189,248,0.22)"
          strokeDasharray="3 4"
        />
        <ellipse
          cx={cx}
          cy={cy}
          rx={144}
          ry={58}
          fill="none"
          stroke="rgba(0,245,155,0.2)"
          strokeDasharray="3 4"
        />
        <ellipse
          cx={cx}
          cy={cy}
          rx={192}
          ry={74}
          fill="none"
          stroke="rgba(248,113,113,0.15)"
          strokeDasharray="2 5"
        />

        {/* Core → Parts Links */}
        {partNodes.map((p) => (
          <line
            key={`l-p-${p.id}`}
            x1={cx}
            y1={cy}
            x2={p.x}
            y2={p.y}
            stroke={selectedNodeId === p.id ? ORBIT_ACCENT : ORBIT_CYAN}
            strokeOpacity={dimParts ? 0.14 : 0.45}
            strokeWidth={selectedNodeId === p.id ? 2 : 1.1}
          />
        ))}

        {/* Parts → Hubs & Materials Links */}
        {hubNodes.map((h, i) => {
          const p = partNodes[i % Math.max(1, partNodes.length)];
          if (!p) return null;
          return (
            <line
              key={`l-h-${h.id}`}
              x1={p.x}
              y1={p.y}
              x2={h.x}
              y2={h.y}
              stroke={ORBIT_ACCENT}
              strokeOpacity={dimHubs ? 0.1 : 0.34}
              strokeWidth={selectedNodeId === h.id ? 1.8 : 0.9}
            />
          );
        })}

        {matNodes.map((m) => {
          const p = partNodes.find((x) => x.id === m.parentId) ?? partNodes[0];
          if (!p) return null;
          return (
            <line
              key={`l-m-${m.id}`}
              x1={p.x}
              y1={p.y}
              x2={m.x}
              y2={m.y}
              stroke={m.risk === "high" ? ORBIT_DANGER : ORBIT_WARN}
              strokeOpacity={dimMats ? 0.08 : 0.3}
              strokeWidth={selectedNodeId === m.id ? 1.8 : 0.85}
            />
          );
        })}

        {/* Product Core Node */}
        <g>
          <circle cx={cx} cy={cy} r={22} fill="#06352f" stroke={ORBIT_ACCENT} strokeWidth={1.6} />
          <circle cx={cx} cy={cy} r={14} fill="none" stroke="rgba(235,244,250,0.4)" strokeDasharray="2 2" />
          <text
            x={cx}
            y={cy + 3}
            textAnchor="middle"
            fill="#EBF4FA"
            fontSize={9.5}
            fontWeight={700}
          >
            {productName.replace(/^Complete\s+/i, "").split(" ")[0].slice(0, 7)}
          </text>
        </g>

        {/* Sub-Assembly Nodes */}
        {partNodes.map((p) => {
          const isSel = selectedNodeId === p.id;
          return (
            <g
              key={p.id}
              opacity={dimParts ? 0.25 : 1}
              onClick={() =>
                onSelectNode({ id: p.id, label: p.label, detail: p.detail, kind: "part" })
              }
              style={{ cursor: "pointer" }}
            >
              <circle
                cx={p.x}
                cy={p.y}
                r={isSel ? 9 : 7}
                fill={isSel ? ORBIT_ACCENT : ORBIT_CYAN}
                fillOpacity={0.28}
                stroke={isSel ? ORBIT_ACCENT : ORBIT_CYAN}
                strokeWidth={1.5}
              />
              <text
                x={p.x}
                y={p.y < cy - 6 ? p.y - 11 : p.y + 18}
                textAnchor="middle"
                fill="#EBF4FA"
                stroke="#030A11" strokeWidth={3} paintOrder="stroke" fontSize={9.5}
                fontWeight={600}
              >
                {p.label.split(/[ ,]/)[0].slice(0, 12)}
              </text>
            </g>
          );
        })}

        {/* Hub Nodes */}
        {hubNodes.map((h) => {
          const isSel = selectedNodeId === h.id;
          return (
            <g
              key={h.id}
              opacity={dimHubs ? 0.22 : 1}
              onClick={() =>
                onSelectNode({ id: h.id, label: h.label, detail: h.detail, kind: "hub" })
              }
              style={{ cursor: "pointer" }}
            >
              <circle
                cx={h.x}
                cy={h.y}
                r={isSel ? 9 : 6.5}
                fill={ORBIT_ACCENT}
                fillOpacity={0.26}
                stroke={ORBIT_ACCENT}
                strokeWidth={isSel ? 2 : 1.3}
              />
              <text
                x={h.x}
                y={h.y - 10}
                textAnchor="middle"
                fill="#A7F3D0"
                stroke="#030A11" strokeWidth={3} paintOrder="stroke" fontSize={9.5}
                fontWeight={700}
              >
                {h.label.split(" ")[0]}
              </text>
            </g>
          );
        })}

        {/* Raw Material Nodes */}
        {matNodes.map((m) => {
          const isSel = selectedNodeId === m.id;
          const color = m.risk === "high" ? ORBIT_DANGER : ORBIT_WARN;
          return (
            <g
              key={m.id}
              opacity={dimMats ? 0.18 : 1}
              onClick={() =>
                onSelectNode({ id: m.id, label: m.label, detail: m.detail, kind: "material" })
              }
              style={{ cursor: "pointer" }}
            >
              <circle
                cx={m.x}
                cy={m.y}
                r={isSel ? 7.5 : 5}
                fill={color}
                fillOpacity={0.35}
                stroke={color}
                strokeWidth={isSel ? 1.8 : 1.1}
              />
              {isSel && (
                <text
                  x={Math.min(417, Math.max(43, m.x))}
                  y={Math.max(12, m.y - 10)}
                  textAnchor="middle"
                  fill="#FECACA"
                  stroke="#030A11" strokeWidth={3} paintOrder="stroke" fontSize={9.5}
                  fontWeight={600}
                >
                  {m.label.split(" ")[0]}
                </text>
              )}
            </g>
          );
        })}
      </svg>
    </div>
  );
}

/* ============================================================================
   4. LIVE INTERACTIVE ANALYTICS CHARTS (Inside VR Analytics Overhead Panel)
   ============================================================================ */
export function VRAnalyticsVisualChart({
  analytics,
  supplyChain,
}: {
  analytics: ComplianceAnalyticsData | null;
  supplyChain: SupplyChainAnalysis | null;
}) {
  const [chartTab, setChartTab] = useState<"hubs" | "trend" | "domains">("hubs");

  const hubData = (supplyChain?.hubComparisons ?? []).slice(0, 5).map((h) => ({
    name: h.name
      .replace(/^South Korea\b/i, "S. Korea")
      .replace(/^United Kingdom\b/i, "UK")
      .replace(/^United States\b/i, "USA")
      .split(" (")[0]
      .slice(0, 10),
    score: h.overallScore,
    tariff: h.estimatedTariffPct,
  }));

  const trendData = (analytics?.historyTimeline ?? []).map((p) => ({
    year: p.year,
    total: p.cumulativeRules,
    trade: p.chipRules,
  }));

  const domainData = (analytics?.byCategory ?? []).map((c) => ({
    name: c.category.split(" ")[0],
    count: c.count,
  }));

  return (
    <div className="rounded-[9px] border border-[#38BDF8]/24 bg-[#030A11] p-2 grid gap-1.5 shrink-0">
      <div className="flex items-center justify-between gap-1.5">
        <div className="flex items-center gap-1">
          {(
            [
              { id: "hubs", label: "Hubs" },
              { id: "trend", label: "2019–27 Trend" },
              { id: "domains", label: "Domains" },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setChartTab(t.id)}
              className={`px-2 py-0.5 rounded-[5px] text-[10px] font-semibold cursor-pointer transition-colors ${
                chartTab === t.id
                  ? "bg-[#00F59B]/18 text-[#00F59B] border border-[#00F59B]/45"
                  : "text-[#90A8BC] hover:text-[#EBF4FA] border border-transparent"
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
        <span className="font-mono-code text-[9.5px] text-[#7DD3FC]">
          Live charts
        </span>
      </div>

      <div className="h-[118px] w-full">
        <ResponsiveContainer width="100%" height="100%">
          {chartTab === "hubs" && hubData.length > 0 ? (
            <BarChart data={hubData} margin={{ top: 4, right: 6, left: -24, bottom: 0 }}>
              <XAxis
                dataKey="name"
                tick={{ fill: "#90A8BC", fontSize: 10 }}
                axisLine={false}
                tickLine={false}
              />
              <YAxis
                tick={{ fill: "#7C8E9E", fontSize: 9 }}
                axisLine={false}
                tickLine={false}
              />
              <Tooltip
                contentStyle={{
                  backgroundColor: "#081118",
                  border: "1px solid rgba(56,189,248,0.35)",
                  borderRadius: "7px",
                  fontSize: "11px",
                  color: "#EBF4FA",
                }}
              />
              <Bar dataKey="score" name="Hub Score" fill={ORBIT_ACCENT} radius={[3, 3, 0, 0]} />
              <Bar dataKey="tariff" name="Est. Tariff %" fill={ORBIT_WARN} radius={[3, 3, 0, 0]} />
            </BarChart>
          ) : chartTab === "trend" && trendData.length > 0 ? (
            <AreaChart data={trendData} margin={{ top: 4, right: 6, left: -24, bottom: 0 }}>
              <XAxis
                dataKey="year"
                tick={{ fill: "#90A8BC", fontSize: 10 }}
                axisLine={false}
                tickLine={false}
              />
              <YAxis
                tick={{ fill: "#7C8E9E", fontSize: 9 }}
                axisLine={false}
                tickLine={false}
              />
              <Tooltip
                contentStyle={{
                  backgroundColor: "#081118",
                  border: "1px solid rgba(56,189,248,0.35)",
                  borderRadius: "7px",
                  fontSize: "11px",
                  color: "#EBF4FA",
                }}
              />
              <Area
                type="monotone"
                dataKey="total"
                name="Total Rules"
                stroke={ORBIT_ACCENT}
                fill={ORBIT_ACCENT}
                fillOpacity={0.18}
                strokeWidth={2}
              />
              <Area
                type="monotone"
                dataKey="trade"
                name="Trade & Export"
                stroke={ORBIT_CYAN}
                fill={ORBIT_CYAN}
                fillOpacity={0.14}
                strokeWidth={1.6}
              />
            </AreaChart>
          ) : (
            <BarChart data={domainData} margin={{ top: 4, right: 6, left: -24, bottom: 0 }}>
              <XAxis
                dataKey="name"
                tick={{ fill: "#90A8BC", fontSize: 10 }}
                axisLine={false}
                tickLine={false}
              />
              <YAxis
                tick={{ fill: "#7C8E9E", fontSize: 9 }}
                axisLine={false}
                tickLine={false}
              />
              <Tooltip
                contentStyle={{
                  backgroundColor: "#081118",
                  border: "1px solid rgba(56,189,248,0.35)",
                  borderRadius: "7px",
                  fontSize: "11px",
                  color: "#EBF4FA",
                }}
              />
              <Bar dataKey="count" name="Rules" radius={[3, 3, 0, 0]}>
                {domainData.map((entry, idx) => (
                  <Cell
                    key={entry.name}
                    fill={idx % 2 === 0 ? ORBIT_ACCENT : ORBIT_CYAN}
                  />
                ))}
              </Bar>
            </BarChart>
          )}
        </ResponsiveContainer>
      </div>
    </div>
  );
}
