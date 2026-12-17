import { useEffect, useMemo, useState } from "react";
import { Rnd } from "react-rnd";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  XAxis,
  YAxis,
} from "recharts";
import {
  BarChart3,
  Box,
  Check,
  Expand,
  GripHorizontal,
  Layers,
  MapPin,
  Network,
  Share2,
  X,
} from "lucide-react";
import type {
  JurisdictionSummary,
  ProductSpec,
  RouteStop,
  RouteStopRole,
} from "../../server/types.js";
import type { SupplyChainAnalysis } from "../../server/supplyChainEngine.js";
import type { LocationAnalyticsItem } from "./FullScreenGlobe.js";
import { HoloProductSim } from "./HoloProductSim.js";
import { GraphLattice3D } from "./GraphLattice3D.js";

type HoloWindowId = "sim" | "lattice" | "nodes" | "charts";

const ROLE_HOLO: Record<
  RouteStopRole,
  { label: string; cls: string; bar: string }
> = {
  origin: {
    label: "Made",
    cls: "border-[#38BDF8]/50 bg-[#0C2A3E]/85 text-[#BAE6FD]",
    bar: "#38BDF8",
  },
  assemble: {
    label: "Assemble",
    cls: "border-[#818CF8]/50 bg-[#1B2240]/85 text-[#C7D2FE]",
    bar: "#818CF8",
  },
  transit: {
    label: "Transit",
    cls: "border-[#F59E0B]/50 bg-[#3B2609]/85 text-[#FDE68A]",
    bar: "#F59E0B",
  },
  use: {
    label: "Use here",
    cls: "border-[#34D399]/50 bg-[#0B3328]/85 text-[#A7F3D0]",
    bar: "#34D399",
  },
  sell: {
    label: "Sell",
    cls: "border-[#34D399]/50 bg-[#0B3328]/85 text-[#A7F3D0]",
    bar: "#34D399",
  },
};

function HoloCorners() {
  return (
    <>
      <span className="pointer-events-none absolute top-0 left-0 h-2.5 w-2.5 border-t-2 border-l-2 border-[#38BDF8]/80 rounded-tl-[8px]" />
      <span className="pointer-events-none absolute top-0 right-0 h-2.5 w-2.5 border-t-2 border-r-2 border-[#38BDF8]/80 rounded-tr-[8px]" />
      <span className="pointer-events-none absolute bottom-0 left-0 h-2.5 w-2.5 border-b-2 border-l-2 border-[#38BDF8]/80 rounded-bl-[8px]" />
      <span className="pointer-events-none absolute bottom-0 right-0 h-2.5 w-2.5 border-b-2 border-r-2 border-[#38BDF8]/80 rounded-br-[8px]" />
    </>
  );
}

function ResizableHoloWindow({
  title,
  defaultRect,
  zIndex,
  isSmallScreen,
  onFocus,
  onClose,
  children,
}: {
  title: string;
  defaultRect: { x: number; y: number; width: number; height: number };
  zIndex: number;
  isSmallScreen: boolean;
  onFocus: () => void;
  onClose: () => void;
  children: React.ReactNode;
}) {
  if (isSmallScreen) {
    return (
      <section
        style={{ zIndex: 35 }}
        className="fixed inset-x-3 top-[116px] bottom-[80px] rounded-[10px] border border-[#38BDF8]/50 bg-[#08131E]/94 text-[#E6F4F8] backdrop-blur-md shadow-[0_14px_40px_rgba(0,0,0,0.6)] flex flex-col overflow-hidden"
      >
        <HoloCorners />
        <div className="px-3 py-2 shrink-0 border-b border-[#38BDF8]/25 bg-[#0D1E2E]/95 flex items-center justify-between gap-2">
          <span className="text-xs font-semibold text-[#E6F4F8] truncate">
            {title}
          </span>
          <button
            type="button"
            aria-label={`Close ${title}`}
            onClick={onClose}
            className="h-7 w-7 rounded-[6px] border border-[#38BDF8]/35 bg-[#08131E] text-[#BAE6FD] flex items-center justify-center cursor-pointer"
          >
            <X size={13} />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto p-3">{children}</div>
      </section>
    );
  }

  return (
    <Rnd
      default={defaultRect}
      minWidth={280}
      minHeight={240}
      bounds="window"
      dragHandleClassName="holo-drag-handle"
      onMouseDown={onFocus}
      style={{ zIndex }}
      className="fixed"
    >
      <section className="relative w-full h-full rounded-[10px] border border-[#38BDF8]/45 bg-[#08131E]/88 text-[#E6F4F8] backdrop-blur-md shadow-[0_14px_40px_rgba(0,0,0,0.52)] flex flex-col overflow-hidden">
        <HoloCorners />
        <div className="holo-drag-handle px-3 py-2 shrink-0 border-b border-[#38BDF8]/25 bg-[#0D1E2E]/92 flex items-center justify-between gap-2 cursor-grab active:cursor-grabbing select-none">
          <div className="flex items-center gap-1.5 min-w-0">
            <GripHorizontal size={14} className="text-[#38BDF8] shrink-0" />
            <span className="text-xs font-semibold text-[#E6F4F8] truncate">
              {title}
            </span>
          </div>
          <button
            type="button"
            aria-label={`Close ${title}`}
            onClick={onClose}
            className="h-6 w-6 rounded-[6px] border border-[#38BDF8]/30 bg-[#08131E]/80 text-[#BAE6FD] hover:bg-[#38BDF8]/20 flex items-center justify-center cursor-pointer shrink-0"
          >
            <X size={12} />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto p-3">{children}</div>
      </section>
    </Rnd>
  );
}

export function SpatialHarnessOverlay({
  routeStops,
  products,
  byId,
  metricsById,
  supplyChain,
  focusLocationId,
  exploded,
  onToggleExplode,
  onFocusLocation,
  onSelectLocation,
  onCopyShareBrief,
  shareCopied,
}: {
  routeStops: RouteStop[];
  products: ProductSpec[];
  byId: Map<string, JurisdictionSummary>;
  metricsById: Map<string, LocationAnalyticsItem>;
  supplyChain: SupplyChainAnalysis | null;
  focusLocationId: string | null;
  exploded: boolean;
  onToggleExplode: () => void;
  onFocusLocation: (id: string) => void;
  onSelectLocation: (loc: JurisdictionSummary) => void;
  onCopyShareBrief: () => void;
  shareCopied: boolean;
}) {
  const [isSmallScreen, setIsSmallScreen] = useState<boolean>(() =>
    typeof window !== "undefined" ? window.innerWidth < 768 : false
  );
  const [openWindows, setOpenWindows] = useState<HoloWindowId[]>(() =>
    typeof window !== "undefined" && window.innerWidth >= 1024 ? ["sim"] : []
  );
  const [zOrder, setZOrder] = useState<HoloWindowId[]>([
    "nodes",
    "charts",
    "lattice",
    "sim",
  ]);

  useEffect(() => {
    const mq = window.matchMedia("(max-width: 767px)");
    const update = () => setIsSmallScreen(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);

  const bringToFront = (id: HoloWindowId) => {
    setZOrder((prev) => [...prev.filter((w) => w !== id), id]);
  };

  const toggleWindow = (id: HoloWindowId) => {
    setOpenWindows((prev) => {
      if (prev.includes(id)) {
        return prev.filter((w) => w !== id);
      }
      bringToFront(id);
      // On phones/narrow screens, show ONE focused spatial sheet at a time
      if (isSmallScreen) return [id];
      return [...prev, id];
    });
  };

  const closeWindow = (id: HoloWindowId) => {
    setOpenWindows((prev) => prev.filter((w) => w !== id));
  };

  const zFor = (id: HoloWindowId) => 22 + Math.max(0, zOrder.indexOf(id));

  const stopCards = useMemo(
    () =>
      routeStops.map((stop) => {
        const loc = byId.get(stop.id);
        const metrics = metricsById.get(stop.id);
        return {
          stop,
          loc,
          name: loc?.name.split(",")[0] ?? stop.id.toUpperCase(),
          code: loc?.code ?? stop.id.toUpperCase(),
          rules: metrics?.totalRules ?? 0,
          incidents: metrics?.incidentsCount ?? 0,
          upcoming: metrics?.upcomingCount ?? 0,
        };
      }),
    [routeStops, byId, metricsById]
  );

  const chartData = useMemo(
    () =>
      stopCards.map((c) => ({
        name: c.code,
        rules: c.rules,
        alerts: c.incidents + c.upcoming,
        role: c.stop.role,
      })),
    [stopCards]
  );

  const hubChartData = useMemo(
    () =>
      (supplyChain?.hubComparisons ?? []).map((h) => ({
        name: h.name.split(" ")[0],
        score: h.overallScore,
        tariff: h.estimatedTariffPct,
      })),
    [supplyChain]
  );

  const isSemiconductor = products[0]?.type === "semiconductor";
  const vw = typeof window !== "undefined" ? window.innerWidth : 1440;
  const rightX = Math.max(16, vw - 376);

  return (
    <>
      {/* Spatial Multi-Display Taskbar / Deck */}
      <div className="fixed right-4 top-[116px] lg:top-4 z-30 flex flex-col lg:flex-row items-end lg:items-center gap-1.5">
        <button
          type="button"
          onClick={() => toggleWindow("sim")}
          className={`h-[38px] px-3 rounded-[8px] border text-xs font-semibold flex items-center gap-1.5 cursor-pointer backdrop-blur-md shadow-[0_6px_20px_rgba(0,0,0,0.35)] transition-colors ${
            openWindows.includes("sim")
              ? "border-[#38BDF8] bg-[#0C2A3E]/95 text-[#E6F4F8]"
              : "border-[#38BDF8]/50 bg-[#08131E]/88 text-[#BAE6FD] hover:bg-[#0D2133]/95"
          }`}
        >
          <Box size={14} className="text-[#38BDF8]" />
          <span>Holo Sim</span>
        </button>

        <button
          type="button"
          onClick={() => toggleWindow("lattice")}
          className={`h-[38px] px-3 rounded-[8px] border text-xs font-semibold flex items-center gap-1.5 cursor-pointer backdrop-blur-md shadow-[0_6px_20px_rgba(0,0,0,0.35)] transition-colors ${
            openWindows.includes("lattice")
              ? "border-[#38BDF8] bg-[#0C2A3E]/95 text-[#E6F4F8]"
              : "border-[#38BDF8]/50 bg-[#08131E]/88 text-[#BAE6FD] hover:bg-[#0D2133]/95"
          }`}
        >
          <Network size={14} className="text-[#38BDF8]" />
          <span>3D Graph</span>
        </button>

        <button
          type="button"
          onClick={() => toggleWindow("nodes")}
          className={`h-[38px] px-3 rounded-[8px] border text-xs font-semibold flex items-center gap-1.5 cursor-pointer backdrop-blur-md shadow-[0_6px_20px_rgba(0,0,0,0.35)] transition-colors ${
            openWindows.includes("nodes")
              ? "border-[#38BDF8] bg-[#0C2A3E]/95 text-[#E6F4F8]"
              : "border-[#38BDF8]/50 bg-[#08131E]/88 text-[#BAE6FD] hover:bg-[#0D2133]/95"
          }`}
        >
          <Layers size={14} className="text-[#38BDF8]" />
          <span>Nodes ({stopCards.length})</span>
        </button>

        <button
          type="button"
          onClick={() => toggleWindow("charts")}
          className={`h-[38px] px-3 rounded-[8px] border text-xs font-semibold flex items-center gap-1.5 cursor-pointer backdrop-blur-md shadow-[0_6px_20px_rgba(0,0,0,0.35)] transition-colors ${
            openWindows.includes("charts")
              ? "border-[#38BDF8] bg-[#0C2A3E]/95 text-[#E6F4F8]"
              : "border-[#38BDF8]/50 bg-[#08131E]/88 text-[#BAE6FD] hover:bg-[#0D2133]/95"
          }`}
        >
          <BarChart3 size={14} className="text-[#38BDF8]" />
          <span>Charts</span>
        </button>

        <button
          type="button"
          onClick={onToggleExplode}
          className={`h-[38px] px-3 rounded-[8px] border text-xs font-semibold flex items-center gap-1.5 cursor-pointer backdrop-blur-md shadow-[0_6px_20px_rgba(0,0,0,0.35)] transition-colors ${
            exploded
              ? "border-[#34D399] bg-[#0B3328]/95 text-[#A7F3D0]"
              : "border-[#38BDF8]/50 bg-[#08131E]/88 text-[#BAE6FD] hover:bg-[#0D2133]/95"
          }`}
        >
          <Expand
            size={14}
            className={exploded ? "text-[#34D399]" : "text-[#38BDF8]"}
          />
          <span>Explode</span>
        </button>

        <button
          type="button"
          onClick={onCopyShareBrief}
          className="h-[38px] px-3 rounded-[8px] border border-[#38BDF8]/50 bg-[#08131E]/88 text-[#BAE6FD] hover:bg-[#0D2133]/95 text-xs font-semibold flex items-center gap-1.5 cursor-pointer backdrop-blur-md shadow-[0_6px_20px_rgba(0,0,0,0.35)] transition-colors"
        >
          {shareCopied ? (
            <Check size={14} className="text-[#34D399]" />
          ) : (
            <Share2 size={14} className="text-[#38BDF8]" />
          )}
          <span>{shareCopied ? "Copied" : "Share"}</span>
        </button>
      </div>

      {/* Window 1: Interactive 3D Holographic Product & Raw Materials Simulator */}
      {openWindows.includes("sim") && (
        <ResizableHoloWindow
          title={`Holographic Simulation — ${products[0]?.name ?? "Product"}`}
          defaultRect={{ x: rightX, y: 66, width: 356, height: 500 }}
          zIndex={zFor("sim")}
          isSmallScreen={isSmallScreen}
          onFocus={() => bringToFront("sim")}
          onClose={() => closeWindow("sim")}
        >
          <HoloProductSim
            supplyChain={supplyChain}
            isSemiconductor={isSemiconductor}
            onFocusOrigin={onFocusLocation}
          />
        </ResizableHoloWindow>
      )}

      {/* Window 2: 3D Glowing Graph-Node Lattice */}
      {openWindows.includes("lattice") && (
        <ResizableHoloWindow
          title="3D Supply & Risk Lattice"
          defaultRect={{
            x: Math.max(16, rightX - 372),
            y: 66,
            width: 356,
            height: 440,
          }}
          zIndex={zFor("lattice")}
          isSmallScreen={isSmallScreen}
          onFocus={() => bringToFront("lattice")}
          onClose={() => closeWindow("lattice")}
        >
          <GraphLattice3D
            supplyChain={supplyChain}
            onFocusOrigin={onFocusLocation}
          />
        </ResizableHoloWindow>
      )}

      {/* Window 3: Active Route Spatial Nodes */}
      {openWindows.includes("nodes") && (
        <ResizableHoloWindow
          title={`Spatial Nodes — ${products[0]?.name ?? "Research"}`}
          defaultRect={{ x: rightX, y: 88, width: 340, height: 320 }}
          zIndex={zFor("nodes")}
          isSmallScreen={isSmallScreen}
          onFocus={() => bringToFront("nodes")}
          onClose={() => closeWindow("nodes")}
        >
          <div className="grid gap-2">
            {stopCards.map((card, idx) => {
              const roleMeta = ROLE_HOLO[card.stop.role];
              const isFocused = focusLocationId === card.stop.id;
              return (
                <div
                  key={`${card.stop.id}-${idx}`}
                  className={`rounded-[8px] border px-2.5 py-2 transition-colors ${
                    isFocused
                      ? "border-[#38BDF8] bg-[#0E2B40]/90"
                      : "border-[#38BDF8]/25 bg-[#0A1A28]/80 hover:border-[#38BDF8]/50"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => onFocusLocation(card.stop.id)}
                      className="flex items-center gap-1.5 text-left min-w-0 cursor-pointer"
                    >
                      <MapPin size={13} className="text-[#38BDF8] shrink-0" />
                      <span className="text-xs font-semibold text-[#E6F4F8] truncate">
                        {card.name}
                      </span>
                    </button>
                    <span
                      className={`px-2 py-0.5 rounded-[6px] border text-[11px] font-semibold shrink-0 ${roleMeta.cls}`}
                    >
                      {roleMeta.label}
                    </span>
                  </div>

                  <div className="mt-2 flex items-center justify-between gap-2 text-[11px] text-[#94B8CD]">
                    <div className="flex items-center gap-2">
                      <span>{card.rules} rules</span>
                      <span>{card.incidents} alerts</span>
                      <span>{card.upcoming} upcoming</span>
                    </div>
                    {card.loc && (
                      <button
                        type="button"
                        onClick={() => onSelectLocation(card.loc!)}
                        className="text-[#38BDF8] hover:underline font-medium cursor-pointer shrink-0"
                      >
                        Inspect
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </ResizableHoloWindow>
      )}

      {/* Window 4: Live Supply-Chain & Route Telemetry Charts */}
      {openWindows.includes("charts") && (
        <ResizableHoloWindow
          title="Supply-Chain & Route Charts"
          defaultRect={{
            x: Math.max(16, rightX - 372),
            y: 420,
            width: 356,
            height: 330,
          }}
          zIndex={zFor("charts")}
          isSmallScreen={isSmallScreen}
          onFocus={() => bringToFront("charts")}
          onClose={() => closeWindow("charts")}
        >
          <div className="grid gap-3">
            {hubChartData.length > 0 && (
              <div className="grid gap-1">
                <span className="text-[11px] font-semibold text-[#BAE6FD]">
                  Assembly hub score (cost + tariff + speed)
                </span>
                <div className="h-28 w-full rounded-[8px] border border-[#38BDF8]/25 bg-[#061019]/90 p-2">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={hubChartData}
                      margin={{ top: 4, right: 6, left: -24, bottom: 0 }}
                    >
                      <CartesianGrid
                        stroke="#38BDF8"
                        strokeOpacity={0.12}
                        vertical={false}
                      />
                      <XAxis
                        dataKey="name"
                        tick={{ fill: "#BAE6FD", fontSize: 10 }}
                        axisLine={false}
                        tickLine={false}
                      />
                      <YAxis
                        domain={[0, 100]}
                        tick={{ fill: "#7AA5BF", fontSize: 10 }}
                        axisLine={false}
                        tickLine={false}
                      />
                      <Bar dataKey="score" fill="#34D399" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
            )}

            <div className="grid gap-1">
              <span className="text-[11px] font-semibold text-[#BAE6FD]">
                Active rules by stop
              </span>
              <div className="h-28 w-full rounded-[8px] border border-[#38BDF8]/25 bg-[#061019]/90 p-2">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={chartData}
                    margin={{ top: 4, right: 6, left: -24, bottom: 0 }}
                  >
                    <CartesianGrid
                      stroke="#38BDF8"
                      strokeOpacity={0.12}
                      vertical={false}
                    />
                    <XAxis
                      dataKey="name"
                      tick={{ fill: "#BAE6FD", fontSize: 11 }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <YAxis
                      tick={{ fill: "#7AA5BF", fontSize: 10 }}
                      axisLine={false}
                      tickLine={false}
                      allowDecimals={false}
                    />
                    <Bar dataKey="rules" radius={[4, 4, 0, 0]}>
                      {chartData.map((entry, idx) => (
                        <Cell
                          key={`${entry.name}-${idx}`}
                          fill={ROLE_HOLO[entry.role].bar}
                        />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>
        </ResizableHoloWindow>
      )}
    </>
  );
}
