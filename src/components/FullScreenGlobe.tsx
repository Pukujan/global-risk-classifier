import { useEffect, useMemo, useRef, useState } from "react";
import Globe, { type GlobeInstance } from "globe.gl";
import * as THREE from "three";
import { feature } from "topojson-client";
import worldAtlas from "world-atlas/countries-110m.json";
import { Bar, BarChart, Cell, ResponsiveContainer, XAxis, YAxis } from "recharts";
import {
  ExternalLink,
  Minus,
  Plus,
  RotateCcw,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import type { JurisdictionSummary, RouteStop } from "../../server/types.js";

export interface LocationRuleSummary {
  id: string;
  code: string;
  title: string;
  summary: string;
  effectiveDate: string;
  productTypes: string[];
  domains?: Array<"safety" | "trade" | "export" | "env">;
  sourceTitle: string;
  sourceUrl: string;
}

export interface LocationAnalyticsItem {
  id: string;
  name: string;
  code: string;
  region: "americas" | "europe" | "middle_east" | "asia";
  reviewedChecklist: boolean;
  totalRules: number;
  incidentsCount: number;
  upcomingCount: number;
  riskLevel: "High" | "Moderate" | "Low";
  rules?: LocationRuleSummary[];
  incidents: Array<{
    title: string;
    date: string;
    summary?: string;
    sourceTitle?: string;
    sourceUrl: string;
  }>;
  upcoming: Array<{
    title: string;
    timeline: string;
    summary?: string;
    sourceTitle?: string;
    sourceUrl: string;
  }>;
  categories: {
    ebike: number;
    battery: number;
    charger: number;
    chip: number;
  };
  domains?: {
    safety: number;
    trade: number;
    export: number;
    env: number;
  };
  standards: string[];
  sources: Array<{ title: string; url: string }>;
}

const topology = worldAtlas as unknown as {
  type: "Topology";
  objects: { countries: unknown };
};
const countriesGeo = feature(
  topology as never,
  topology.objects.countries as never
) as unknown as {
  features: Array<{ id?: string | number; geometry: unknown }>;
};

const ROLE_PIN: Record<RouteStop["role"], string> = {
  origin: "#4D8AC0",
  assemble: "#818CF8",
  transit: "#D9A45B",
  use: "#34D399",
  sell: "#3FA37A",
};

function clamp(v: number, min: number, max: number) {
  return Math.max(min, Math.min(max, v));
}

export function FullScreenGlobe({
  atlas,
  routeStops,
  locationMetrics,
  onToggleStop,
  onAskAboutStandard,
  onClose,
}: {
  atlas: JurisdictionSummary[];
  routeStops: RouteStop[];
  locationMetrics: LocationAnalyticsItem[];
  onToggleStop: (id: string) => void;
  onAskAboutStandard?: (standardCode: string, placeName: string) => void;
  onClose: () => void;
}) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [activeMetric, setActiveMetric] = useState<"rules" | "incidents" | "upcoming">("rules");
  const [zoomPct, setZoomPct] = useState(100);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const globeRef = useRef<GlobeInstance | null>(null);

  const selectableAtlas = useMemo(
    () => atlas.filter((j) => !["nys", "us", "eu"].includes(j.id)),
    [atlas]
  );

  const metricsById = useMemo(
    () => new Map(locationMetrics.map((m) => [m.id, m])),
    [locationMetrics]
  );

  const selectedLoc = useMemo(
    () => selectableAtlas.find((l) => l.id === selectedId) ?? null,
    [selectableAtlas, selectedId]
  );
  const selectedMetrics = selectedId ? metricsById.get(selectedId) ?? null : null;

  const regionChartData = useMemo(() => {
    const sums = { Americas: 0, Europe: 0, "Mid East": 0, Asia: 0 };
    for (const m of locationMetrics) {
      if (m.region === "americas") sums.Americas += m.totalRules;
      if (m.region === "europe") sums.Europe += m.totalRules;
      if (m.region === "middle_east") sums["Mid East"] += m.totalRules;
      if (m.region === "asia") sums.Asia += m.totalRules;
    }
    return Object.entries(sums).map(([region, rules]) => ({ region, rules }));
  }, [locationMetrics]);

  const locationChartData = useMemo(() => {
    if (!selectedMetrics) return [];
    const dom = selectedMetrics.domains ?? {
      safety: selectedMetrics.totalRules,
      trade: 0,
      export: selectedMetrics.categories.chip,
      env: selectedMetrics.categories.battery,
    };
    return [
      { label: "Safety", count: dom.safety },
      { label: "Trade", count: dom.trade },
      { label: "Export", count: dom.export },
      { label: "Energy", count: dom.env },
    ];
  }, [selectedMetrics]);

  const flyToLocation = (loc: JurisdictionSummary | null) => {
    setSelectedId(loc ? loc.id : null);
    setActiveMetric("rules");
    const g = globeRef.current;
    if (!g) return;
    if (loc) {
      g.pointOfView(
        { lat: clamp(loc.lat, -55, 55), lng: loc.lon, altitude: 1.05 },
        750
      );
      setZoomPct(200);
    } else {
      g.pointOfView({ lat: 24, lng: 18, altitude: 2.15 }, 700);
      setZoomPct(100);
    }
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (selectedId) flyToLocation(null);
        else onClose();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [selectedId, onClose]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const g = new Globe(el, {
      rendererConfig: { antialias: true, alpha: true, powerPreference: "high-performance" },
    });

    const oceanMat = new THREE.MeshPhongMaterial({
      color: "#152331",
      emissive: "#0a1118",
      specular: "#2c465e",
      shininess: 16,
    });

    g.width(Math.max(320, Math.round(rect.width)))
      .height(Math.max(320, Math.round(rect.height)))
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
        (d as { isFocused?: boolean }).isFocused
          ? 0.06
          : (d as { isSelected?: boolean }).isSelected
          ? 0.036
          : 0.015
      )
      .pointRadius((d) =>
        (d as { isFocused?: boolean }).isFocused
          ? 0.85
          : (d as { isSelected?: boolean }).isSelected
          ? 0.58
          : 0.42
      )
      .pointColor((d) => (d as { color?: string }).color ?? "#7a90a8")
      .onPointClick((pt) => {
        const loc = (pt as { loc?: JurisdictionSummary }).loc;
        if (loc) flyToLocation(loc);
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
      .arcAltitude(0.28)
      .labelLat((d) => (d as { lat: number }).lat)
      .labelLng((d) => (d as { lng: number }).lng)
      .labelText((d) => (d as { code: string }).code)
      .labelSize(1.2)
      .labelDotRadius(0.26)
      .labelColor(() => "#FAF9F6")
      .labelAltitude(0.03)
      .onZoom((pov) => {
        setZoomPct(Math.round((2.1 / Math.max(0.55, pov.altitude)) * 100));
      });

    const controls = g.controls();
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.autoRotate = true;
    controls.autoRotateSpeed = 0.28;
    controls.minDistance = 135;
    controls.maxDistance = 460;

    g.pointOfView({ lat: 24, lng: 18, altitude: 2.15 }, 0);
    globeRef.current = g;

    const ro = new ResizeObserver((entries) => {
      const e = entries[0];
      if (!e || !globeRef.current) return;
      if (e.contentRect.width > 40 && e.contentRect.height > 40) {
        globeRef.current
          .width(Math.round(e.contentRect.width))
          .height(Math.round(e.contentRect.height));
      }
    });
    ro.observe(el);

    return () => {
      ro.disconnect();
      globeRef.current = null;
      try {
        g.pauseAnimation();
        g.renderer()?.dispose();
      } catch {
        // Safe cleanup
      }
    };
  }, []);

  useEffect(() => {
    const g = globeRef.current;
    if (!g) return;
    const stopMap = new Map(routeStops.map((s) => [s.id, s]));
    const byId = new Map(atlas.map((j) => [j.id, j]));

    const points = selectableAtlas.map((loc) => {
      const stop = stopMap.get(loc.id);
      const isFocused = loc.id === selectedId;
      return {
        loc,
        lat: loc.lat,
        lng: loc.lon,
        isSelected: Boolean(stop),
        isFocused,
        color: isFocused
          ? "#FAF9F6"
          : stop
          ? ROLE_PIN[stop.role]
          : "#7a90a8",
      };
    });

    const resolved = routeStops
      .map((s) => {
        const loc = byId.get(s.id);
        return loc ? { stop: s, loc } : null;
      })
      .filter((x): x is { stop: RouteStop; loc: JurisdictionSummary } => Boolean(x));

    const arcs: Array<{
      startLat: number;
      startLng: number;
      endLat: number;
      endLng: number;
      color: [string, string];
    }> = [];
    for (let i = 0; i < resolved.length - 1; i++) {
      arcs.push({
        startLat: resolved[i].loc.lat,
        startLng: resolved[i].loc.lon,
        endLat: resolved[i + 1].loc.lat,
        endLng: resolved[i + 1].loc.lon,
        color: [ROLE_PIN[resolved[i].stop.role], ROLE_PIN[resolved[i + 1].stop.role]],
      });
    }

    g.pointsData(points)
      .arcsData(arcs)
      .labelsData(
        selectableAtlas.map((l) => ({
          lat: l.lat,
          lng: l.lon,
          code: l.code,
        }))
      );
  }, [atlas, selectableAtlas, routeStops, selectedId]);

  const handleZoom = (dir: -1 | 1) => {
    const g = globeRef.current;
    if (!g) return;
    const pov = g.pointOfView();
    const nextAlt = clamp(pov.altitude * (dir > 0 ? 0.76 : 1.28), 0.65, 3.4);
    g.pointOfView({ altitude: nextAlt }, 260);
    setZoomPct(Math.round((2.1 / nextAlt) * 100));
  };

  const inRoute = selectedLoc
    ? routeStops.some((s) => s.id === selectedLoc.id)
    : false;

  return (
    <div className="fixed inset-0 z-50 bg-[#131E29] flex flex-col">
      {/* Top Bar */}
      <div className="h-14 shrink-0 px-4 bg-[#FFFFFF] border-b border-[#111110]/18 flex items-center justify-between gap-2 z-20">
        <div className="flex items-center gap-2 overflow-x-auto">
          <Button
            type="button"
            variant={selectedId === null ? "brand" : "secondary"}
            size="xs"
            onClick={() => flyToLocation(null)}
          >
            World
          </Button>
          {selectableAtlas.slice(0, 8).map((loc) => (
            <Button
              key={loc.id}
              type="button"
              variant={selectedId === loc.id ? "brand" : "secondary"}
              size="xs"
              onClick={() => flyToLocation(loc)}
            >
              {loc.name.split(",")[0]}
            </Button>
          ))}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            aria-label="Zoom out"
            onClick={() => handleZoom(-1)}
            className="h-9 w-9 rounded-[8px] border-[1.5px] border-[#111110]/18 bg-[#FAF9F6] text-[#111110] hover:bg-[#F1EFE9] flex items-center justify-center cursor-pointer"
          >
            <Minus size={14} />
          </button>
          <button
            type="button"
            onClick={() => flyToLocation(null)}
            className="h-9 px-2.5 rounded-[8px] border-[1.5px] border-[#111110]/18 bg-[#FAF9F6] text-xs font-semibold text-[#111110] hover:bg-[#F1EFE9] cursor-pointer"
          >
            {zoomPct}%
          </button>
          <button
            type="button"
            aria-label="Zoom in"
            onClick={() => handleZoom(1)}
            className="h-9 w-9 rounded-[8px] border-[1.5px] border-[#111110]/18 bg-[#FAF9F6] text-[#111110] hover:bg-[#F1EFE9] flex items-center justify-center cursor-pointer"
          >
            <Plus size={14} />
          </button>
          <button
            type="button"
            aria-label="Reset view"
            onClick={() => flyToLocation(null)}
            className="h-9 w-9 rounded-[8px] border-[1.5px] border-[#111110]/18 bg-[#FAF9F6] text-[#111110] hover:bg-[#F1EFE9] flex items-center justify-center cursor-pointer"
          >
            <RotateCcw size={14} />
          </button>
          <button
            type="button"
            aria-label="Close globe"
            onClick={onClose}
            className="h-9 w-9 rounded-[8px] border-[1.5px] border-[#111110]/20 bg-[#111110] text-[#FAF9F6] hover:bg-[#2A2A28] flex items-center justify-center cursor-pointer"
          >
            <X size={16} />
          </button>
        </div>
      </div>

      {/* Full-Screen 3D Globe Stage + Location Chart Slab */}
      <div className="flex-1 relative overflow-hidden">
        <div ref={containerRef} className="w-full h-full cursor-grab active:cursor-grabbing" />

        {/* Location-Based Scrollable Chart Slab */}
        <div className="absolute left-4 bottom-4 right-4 sm:right-auto sm:w-[370px] max-h-[70vh] overflow-y-auto rounded-[10px] border-[1.5px] border-[#111110]/22 bg-[#FFFFFF] shadow-[3px_3px_0_rgba(17,17,16,0.25)] p-4 grid gap-3 content-start z-20 fade-slide-in">
          {selectedLoc && selectedMetrics ? (
            <>
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h3 className="font-serif-display text-2xl leading-tight text-[#111110] m-0">
                    {selectedLoc.name}
                  </h3>
                </div>
                <Button
                  type="button"
                  variant={inRoute ? "secondary" : "brand"}
                  size="xs"
                  onClick={() => onToggleStop(selectedLoc.id)}
                >
                  {inRoute ? "In route" : "Add stop"}
                </Button>
              </div>

              <div className="grid grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={() => setActiveMetric("rules")}
                  className={`text-left rounded-[8px] border-[1.5px] px-2.5 py-2 cursor-pointer transition-colors ${
                    activeMetric === "rules"
                      ? "border-[#083D2C] bg-[#D7ECE2]"
                      : "border-[#083D2C]/20 bg-[#D7ECE2]/70 hover:bg-[#D7ECE2]"
                  }`}
                >
                  <span className="text-[11px] font-medium text-[#083D2C] block">Rules</span>
                  <strong className="text-base font-semibold text-[#083D2C]">
                    {selectedMetrics.totalRules}
                  </strong>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveMetric("incidents")}
                  className={`text-left rounded-[8px] border-[1.5px] px-2.5 py-2 cursor-pointer transition-colors ${
                    activeMetric === "incidents"
                      ? "border-[#7A2318] bg-[#F8E3DF]"
                      : "border-[#7A2318]/20 bg-[#F8E3DF]/70 hover:bg-[#F8E3DF]"
                  }`}
                >
                  <span className="text-[11px] font-medium text-[#7A2318] block">Incidents</span>
                  <strong className="text-base font-semibold text-[#7A2318]">
                    {selectedMetrics.incidentsCount}
                  </strong>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveMetric("upcoming")}
                  className={`text-left rounded-[8px] border-[1.5px] px-2.5 py-2 cursor-pointer transition-colors ${
                    activeMetric === "upcoming"
                      ? "border-[#4F3205] bg-[#F6E4C4]"
                      : "border-[#4F3205]/20 bg-[#F6E4C4]/70 hover:bg-[#F6E4C4]"
                  }`}
                >
                  <span className="text-[11px] font-medium text-[#4F3205] block">Upcoming</span>
                  <strong className="text-base font-semibold text-[#4F3205]">
                    {selectedMetrics.upcomingCount}
                  </strong>
                </button>
              </div>

              {activeMetric === "upcoming" && (
                <div className="grid gap-1.5">
                  {selectedMetrics.upcoming.length === 0 ? (
                    <div className="rounded-[8px] border border-[#111110]/14 bg-[#FAF9F6] px-3 py-2 text-xs text-[#3D3C38]">
                      None tracked
                    </div>
                  ) : (
                    selectedMetrics.upcoming.map((u, idx) => (
                      <a
                        key={idx}
                        href={u.sourceUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="rounded-[8px] border border-[#4F3205]/25 bg-[#F6E4C4]/55 hover:bg-[#F6E4C4] px-3 py-2 text-xs text-[#4F3205] font-medium flex items-center justify-between gap-2"
                      >
                        <span>
                          {u.title} — {u.timeline}
                        </span>
                        <ExternalLink size={12} className="shrink-0" />
                      </a>
                    ))
                  )}
                </div>
              )}

              {activeMetric === "incidents" && (
                <div className="grid gap-1.5">
                  {selectedMetrics.incidents.length === 0 ? (
                    <div className="rounded-[8px] border border-[#111110]/14 bg-[#FAF9F6] px-3 py-2 text-xs text-[#3D3C38]">
                      None active
                    </div>
                  ) : (
                    selectedMetrics.incidents.map((inc, idx) => (
                      <a
                        key={idx}
                        href={inc.sourceUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="rounded-[8px] border border-[#7A2318]/25 bg-[#F8E3DF]/65 hover:bg-[#F8E3DF] px-3 py-2 text-xs text-[#7A2318] font-medium flex items-center justify-between gap-2"
                      >
                        <span>{inc.title}</span>
                        <ExternalLink size={12} className="shrink-0" />
                      </a>
                    ))
                  )}
                </div>
              )}

              {activeMetric === "rules" && (
                <div className="h-32 w-full rounded-[8px] border border-[#111110]/14 bg-[#FAF9F6] p-2">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={locationChartData}
                      margin={{ top: 4, right: 6, left: -24, bottom: 0 }}
                    >
                      <XAxis
                        dataKey="label"
                        tick={{ fill: "#3D3C38", fontSize: 11 }}
                        axisLine={false}
                        tickLine={false}
                      />
                      <YAxis
                        tick={{ fill: "#3D3C38", fontSize: 10 }}
                        axisLine={false}
                        tickLine={false}
                        allowDecimals={false}
                      />
                      <Bar dataKey="count" radius={[4, 4, 0, 0]}>
                        {locationChartData.map((entry, idx) => (
                          <Cell
                            key={entry.label}
                            fill={idx % 2 === 0 ? "#0B4F3A" : "#235C8D"}
                          />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}

              {selectedMetrics.standards.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {selectedMetrics.standards.slice(0, 5).map((std) => (
                    <button
                      key={std}
                      type="button"
                      onClick={() => {
                        if (onAskAboutStandard) {
                          onAskAboutStandard(std, selectedLoc.name.split(",")[0]);
                        }
                      }}
                      className="font-mono-code text-[11px] font-medium px-2.5 py-1 rounded-[6px] border border-[#111110]/20 bg-[#F1EFE9] hover:bg-[#0B4F3A] hover:text-[#FAF9F6] text-[#111110] cursor-pointer transition-colors"
                    >
                      {std}
                    </button>
                  ))}
                </div>
              )}

              {selectedMetrics.sources.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {selectedMetrics.sources.slice(0, 2).map((src) => (
                    <a
                      key={src.url}
                      href={src.url}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 text-xs font-medium text-[#0B4F3A] underline underline-offset-2"
                    >
                      <span>{src.title}</span>
                      <ExternalLink size={11} />
                    </a>
                  ))}
                </div>
              )}
            </>
          ) : (
            <>
              <h3 className="font-serif-display text-2xl leading-tight text-[#111110] m-0">
                Global rules by region
              </h3>
              <div className="h-36 w-full rounded-[8px] border border-[#111110]/14 bg-[#FAF9F6] p-2">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={regionChartData}
                    margin={{ top: 4, right: 6, left: -24, bottom: 0 }}
                  >
                    <XAxis
                      dataKey="region"
                      tick={{ fill: "#3D3C38", fontSize: 11 }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <YAxis
                      tick={{ fill: "#3D3C38", fontSize: 10 }}
                      axisLine={false}
                      tickLine={false}
                      allowDecimals={false}
                    />
                    <Bar dataKey="rules" radius={[4, 4, 0, 0]}>
                      {regionChartData.map((entry, idx) => (
                        <Cell
                          key={entry.region}
                          fill={
                            idx === 0
                              ? "#0B4F3A"
                              : idx === 1
                              ? "#235C8D"
                              : idx === 2
                              ? "#A86C14"
                              : "#3FA37A"
                          }
                        />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
