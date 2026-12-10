import { useEffect, useMemo, useRef, useState } from "react";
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
  Check,
  GripHorizontal,
  Layers,
  MapPin,
  Share2,
  X,
} from "lucide-react";
import type {
  JurisdictionSummary,
  ProductSpec,
  RouteStop,
  RouteStopRole,
} from "../../server/types.js";
import type { LocationAnalyticsItem } from "./FullScreenGlobe.js";

interface PanelPos {
  x: number;
  y: number;
}

const ROLE_HOLO: Record<RouteStopRole, { label: string; cls: string; bar: string }> = {
  origin: {
    label: "Made",
    cls: "border-[#38BDF8]/50 bg-[#0C2A3E]/85 text-[#BAE6FD]",
    bar: "#38BDF8",
  },
  transit: {
    label: "Transit",
    cls: "border-[#F59E0B]/50 bg-[#3B2609]/85 text-[#FDE68A]",
    bar: "#F59E0B",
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

function DraggableHoloWindow({
  title,
  initialPos,
  widthClass,
  onClose,
  children,
}: {
  title: string;
  initialPos: PanelPos;
  widthClass: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  const [pos, setPos] = useState<PanelPos>(initialPos);
  const dragRef = useRef<{
    startX: number;
    startY: number;
    origX: number;
    origY: number;
  } | null>(null);

  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      if (!dragRef.current) return;
      const dx = e.clientX - dragRef.current.startX;
      const dy = e.clientY - dragRef.current.startY;
      const maxX = Math.max(16, window.innerWidth - 260);
      const maxY = Math.max(64, window.innerHeight - 140);
      setPos({
        x: Math.max(12, Math.min(maxX, dragRef.current.origX + dx)),
        y: Math.max(56, Math.min(maxY, dragRef.current.origY + dy)),
      });
    };
    const onUp = () => {
      dragRef.current = null;
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };
  }, []);

  return (
    <section
      style={{ left: `${pos.x}px`, top: `${pos.y}px` }}
      className={`fixed z-30 ${widthClass} max-w-[calc(100vw-24px)] rounded-[10px] border border-[#38BDF8]/40 bg-[#08131E]/86 text-[#E6F4F8] backdrop-blur-md shadow-[0_12px_36px_rgba(0,0,0,0.45)] overflow-hidden fade-slide-in`}
    >
      <HoloCorners />
      <div
        onPointerDown={(e) => {
          dragRef.current = {
            startX: e.clientX,
            startY: e.clientY,
            origX: pos.x,
            origY: pos.y,
          };
        }}
        className="px-3 py-2 border-b border-[#38BDF8]/25 bg-[#0D1E2E]/90 flex items-center justify-between gap-2 cursor-grab active:cursor-grabbing select-none"
      >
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
      <div className="p-3">{children}</div>
    </section>
  );
}

export function SpatialHarnessOverlay({
  routeStops,
  products,
  byId,
  metricsById,
  focusLocationId,
  onFocusLocation,
  onSelectLocation,
  onCopyShareBrief,
  shareCopied,
}: {
  routeStops: RouteStop[];
  products: ProductSpec[];
  byId: Map<string, JurisdictionSummary>;
  metricsById: Map<string, LocationAnalyticsItem>;
  focusLocationId: string | null;
  onFocusLocation: (id: string) => void;
  onSelectLocation: (loc: JurisdictionSummary) => void;
  onCopyShareBrief: () => void;
  shareCopied: boolean;
}) {
  const [nodesOpen, setNodesOpen] = useState(
    () => typeof window !== "undefined" && window.innerWidth >= 1024
  );
  const [chartsOpen, setChartsOpen] = useState(false);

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
          topStandard: metrics?.standards[0] ?? null,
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

  const rightX =
    typeof window !== "undefined" ? Math.max(16, window.innerWidth - 348) : 960;

  return (
    <>
      {/* Holographic Deck Toggles (Always visible — right rail on narrow/split screens, top-right on wide screens) */}
      <div className="fixed right-4 top-[116px] lg:top-4 z-30 flex flex-col lg:flex-row items-end lg:items-center gap-1.5">
        <button
          type="button"
          onClick={() => setNodesOpen((v) => !v)}
          className={`h-[38px] px-3 rounded-[8px] border text-xs font-semibold flex items-center gap-1.5 cursor-pointer backdrop-blur-md shadow-[0_6px_20px_rgba(0,0,0,0.35)] transition-colors ${
            nodesOpen
              ? "border-[#38BDF8] bg-[#0C2A3E]/95 text-[#E6F4F8]"
              : "border-[#38BDF8]/50 bg-[#08131E]/88 text-[#BAE6FD] hover:bg-[#0D2133]/95"
          }`}
        >
          <Layers size={14} className="text-[#38BDF8]" />
          <span>Nodes ({stopCards.length})</span>
        </button>

        <button
          type="button"
          onClick={() => setChartsOpen((v) => !v)}
          className={`h-[38px] px-3 rounded-[8px] border text-xs font-semibold flex items-center gap-1.5 cursor-pointer backdrop-blur-md shadow-[0_6px_20px_rgba(0,0,0,0.35)] transition-colors ${
            chartsOpen
              ? "border-[#38BDF8] bg-[#0C2A3E]/95 text-[#E6F4F8]"
              : "border-[#38BDF8]/50 bg-[#08131E]/88 text-[#BAE6FD] hover:bg-[#0D2133]/95"
          }`}
        >
          <BarChart3 size={14} className="text-[#38BDF8]" />
          <span>Charts</span>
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

      {/* Draggable Holographic Window 1: Active Route Spatial Nodes */}
      {nodesOpen && (
        <DraggableHoloWindow
          title={`Spatial Nodes — ${products[0]?.name ?? "Research"}`}
          initialPos={{ x: rightX, y: 66 }}
          widthClass="w-[328px]"
          onClose={() => setNodesOpen(false)}
        >
          <div className="grid gap-2 max-h-[46vh] overflow-y-auto pr-0.5">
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
        </DraggableHoloWindow>
      )}

      {/* Draggable Holographic Window 2: Multi-Stop Live Charts */}
      {chartsOpen && (
        <DraggableHoloWindow
          title="Route Telemetry Charts"
          initialPos={{ x: rightX, y: nodesOpen ? 360 : 66 }}
          widthClass="w-[328px]"
          onClose={() => setChartsOpen(false)}
        >
          <div className="grid gap-3">
            <div className="grid gap-1">
              <span className="text-[11px] font-semibold text-[#BAE6FD]">
                Active rules by stop
              </span>
              <div className="h-32 w-full rounded-[8px] border border-[#38BDF8]/25 bg-[#061019]/90 p-2">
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

            <div className="grid gap-1">
              <span className="text-[11px] font-semibold text-[#BAE6FD]">
                Incidents &amp; upcoming bills by stop
              </span>
              <div className="h-24 w-full rounded-[8px] border border-[#38BDF8]/25 bg-[#061019]/90 p-2">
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
                    <Bar dataKey="alerts" fill="#F59E0B" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>
        </DraggableHoloWindow>
      )}
    </>
  );
}
