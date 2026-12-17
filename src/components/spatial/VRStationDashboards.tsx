import { useEffect, useMemo, useRef, useState } from "react";
import {
  Activity,
  ArrowUp,
  Box,
  ChevronDown,
  ChevronRight,
  ExternalLink,
  FileArchive,
  FileText,
  FolderOpen,
  GitBranch,
  Globe,
  GripHorizontal,
  Maximize2,
  MoreHorizontal,
  MessageSquare,
  Network,
  Paperclip,
  Pause,
  Play,
  Plus,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import type {
  ChatSession,
  JurisdictionSummary,
  RouteStop,
  RouteStopRole,
} from "../../../server/types.js";
import type { SupplyChainAnalysis } from "../../../server/supplyChainEngine.js";
import type { ComplianceAnalyticsData } from "../AnalyticsDropdown.js";
import type { LocationAnalyticsItem } from "../FullScreenGlobe.js";
import type { A2UIChoiceCard } from "../../../server/tanstackAiStream.js";
import type {
  CopilotTourStep,
  IngestedFileSummary,
} from "../../../server/projectIngest.js";
import { RichAnswerText } from "../RichAnswerText.js";
import { A2UIChoiceDeck } from "./A2UICards.js";
import {
  DRAGGABLE_HUBS,
  findHubPreset,
  SPATIAL_HUB_MIME,
  type ComponentHubOverride,
} from "./hubCatalog.js";
import { MeterBar, MetricGauge } from "./Instruments.js";
import { MultiChain2DGraph } from "./MultiChain2DGraph.js";
import {
  VRAnalyticsVisualChart,
  VRBlueprintHologram,
  VRGlobeRouteMap,
  VROrbitalGraphVisual,
} from "./VRStationVisuals.js";
import type { SpatialWorkspace } from "../../state/appMachine.js";

export interface VRChatTurnPreview {
  id: string;
  userText: string;
  answer?: string;
  streaming?: boolean;
  choices?: A2UIChoiceCard[];
  sources?: Array<{ title: string; url: string }>;
  uploadedFiles?: IngestedFileSummary[];
  tourSteps?: CopilotTourStep[];
}

export interface VRLiveDashboardData {
  productPicker?: React.ReactNode;
  productName: string;
  hasProduct: boolean;
  routeLabel: string;
  routeStops: RouteStop[];
  byId: Map<string, JurisdictionSummary>;
  metricsById: Map<string, LocationAnalyticsItem>;
  supplyChain: SupplyChainAnalysis | null;
  supplyChainLoading?: boolean;
  hubOverrides: Record<string, ComponentHubOverride>;
  analytics: ComplianceAnalyticsData | null;
  sessions: ChatSession[];
  activeSessionId: string | null;
  followUps: VRChatTurnPreview[];
  busyQuery: boolean;
  uploadingFiles?: boolean;
}

export interface VRLiveDashboardCallbacks {
  onEnterFullScreen: (ws: SpatialWorkspace, graphMode?: "3d" | "2d") => void;
  onEnterFocusPanel: (panel: "chat" | "projects") => void;
  onAskQuestion: (question: string) => void;
  onUploadFiles?: (files: File[], note?: string) => void;
  onStartCopilotTour?: (steps?: CopilotTourStep[]) => void;
  onLoadChoiceInBlueprint: (choice: A2UIChoiceCard) => void;
  onDeepDiveChoice: (choice: A2UIChoiceCard) => void;
  onCycleStopRole: (index: number) => void;
  onRemoveStop: (index: number) => void;
  onAddHubWithRole: (hubId: string, role: RouteStopRole) => void;
  onResetPartHub: (partId:string)=>void;
  expanded?:boolean;
  compact?:boolean;
  onOverridePartHub: (partId: string, hubId: string) => void;
  onOpenSession: (sessionId: string) => void;
  onDeleteSession: (sessionId: string) => void;
  onStartNewGuide: () => void;
  onFocusStation: (stationId: "globe" | "blueprint" | "multichain" | "graph" | "analytics" | "chat" | "projects") => void;
}

const STATION_FRAME =
  "@container flex min-h-0 min-w-0 max-w-full flex-col overflow-y-auto rounded-xl border border-[#94C5E8]/15 bg-[#081522]/65 p-2 text-left text-[#EBF4FA] tabular-nums shadow-[inset_0_1px_0_#38BDF814,0_4px_14px_#0002] [overflow-wrap:anywhere] [&>div]:min-w-0";
const STATION_BODY =
  "grid min-h-24 min-w-0 flex-1 grid-cols-1 content-start overflow-y-auto pr-1 [scrollbar-width:thin] [&>*]:min-w-0";

const ROLE_PILL: Record<RouteStopRole, { label: string; cls: string }> = {
  origin: {
    label: "Made",
    cls: "border-[#38BDF8]/45 bg-[#0C2A3E] text-[#BAE6FD]",
  },
  assemble: {
    label: "Assemble",
    cls: "border-[#818CF8]/45 bg-[#1B2240] text-[#C7D2FE]",
  },
  transit: {
    label: "Transit",
    cls: "border-[#F59E0B]/45 bg-[#3B2609] text-[#FDE68A]",
  },
  use: {
    label: "Use here",
    cls: "border-[#34D399]/45 bg-[#0B3328] text-[#A7F3D0]",
  },
  sell: {
    label: "Sell",
    cls: "border-[#00F59B]/45 bg-[#0B3328] text-[#A7F3D0]",
  },
};

/**
 * Smooth hands-free auto-scroll hook for any scrollable VR dashboard body.
 * Automatically pauses the instant the user hovers or touches the scroll area.
 */
function useAutoScroll(
  containerRef: React.RefObject<HTMLDivElement>,
  enabled: boolean,
  speedPxPerSec = 26
) {
  const pausedByHoverRef = useRef(false);

  useEffect(() => {
    if (!enabled) return;
    let raf = 0;
    let last = performance.now();
    let carry = 0;

    const step = (now: number) => {
      const dt = Math.min(0.08, (now - last) / 1000);
      last = now;
      const el = containerRef.current;
      if (el && !pausedByHoverRef.current && !document.hidden) {
        const maxScroll = el.scrollHeight - el.clientHeight;
        if (maxScroll > 6) {
          carry += speedPxPerSec * dt;
          if (carry >= 1) {
            const px = Math.floor(carry);
            carry -= px;
            if (el.scrollTop + px >= maxScroll - 1) {
              el.scrollTop = 0;
            } else {
              el.scrollTop += px;
            }
          }
        }
      }
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [containerRef, enabled, speedPxPerSec]);

  return {
    onMouseEnter: () => {
      pausedByHoverRef.current = true;
    },
    onMouseLeave: () => {
      pausedByHoverRef.current = false;
    },
    onPointerDown: () => {
      pausedByHoverRef.current = true;
    },
  };
}

export type VRHeaderDragHandler = (
  dx: number,
  dy: number,
  depthMod: boolean
) => void;

export function DashboardHeader({
  icon,
  title,
  accentCls,
  autoScroll,
  onToggleAutoScroll,
  headerExtra,
  onCollapse,
  onFullScreen,
  onDragMove,
}: {
  icon: React.ReactNode;
  title: string;
  accentCls: string;
  autoScroll?: boolean;
  onToggleAutoScroll?: () => void;
  headerExtra?: React.ReactNode;
  onCollapse: () => void;
  onFullScreen?: () => void;
  onDragMove?: VRHeaderDragHandler;
}) {
  const dragRef = useRef<{ x: number; y: number } | null>(null);

  return (
    <div
      onPointerDown={(e) => {
        if ((e.target as HTMLElement).closest("button, a, input, summary")) return;
        e.stopPropagation();
        if (!onDragMove) return;
        dragRef.current = { x: e.clientX, y: e.clientY };
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch {
          // Ignore pointer capture errors
        }
      }}
      onPointerMove={(e) => {
        if (!dragRef.current || !onDragMove) return;
        e.stopPropagation();
        const dx = e.clientX - dragRef.current.x;
        const dy = e.clientY - dragRef.current.y;
        dragRef.current = { x: e.clientX, y: e.clientY };
        onDragMove(dx, dy, e.shiftKey || e.ctrlKey || e.metaKey);
      }}
      onPointerUp={(e) => {
        if (dragRef.current) {
          e.stopPropagation();
          dragRef.current = null;
        }
      }}
      onPointerCancel={() => {
        dragRef.current = null;
      }}
      className={`relative mb-2.5 flex shrink-0 flex-wrap items-center justify-between gap-x-2 gap-y-1 pb-2 select-none after:pointer-events-none after:absolute after:inset-x-0 after:bottom-0 after:h-px after:bg-linear-to-r after:from-[#38BDF8]/55 after:via-[#00F59B]/30 after:to-transparent ${
        onDragMove ? "touch-none cursor-grab active:cursor-grabbing" : ""
      }`}
    >
      <div className={`inline-flex min-w-0 flex-1 items-center gap-1.5 text-[clamp(12px,3.6cqw,15px)] font-semibold leading-snug tabular-nums [&>svg]:shrink-0 ${accentCls}`}>
        {onDragMove && (
          <GripHorizontal size={12} className="text-[#7C8E9E] shrink-0 opacity-75" />
        )}
        {icon}
        <span className="line-clamp-2 min-w-0 [overflow-wrap:anywhere]" title={title}>{title}</span>
      </div>
      <div className="ml-auto flex shrink-0 items-center gap-0.5 rounded-full border border-[#94C5E8]/15 bg-[#0D1924]/85">
        {onFullScreen && <button type="button" aria-label={`Resize ${title}`} title="Expand or restore in lab" className="lab-resize p-2 rounded-full hover:bg-white/10" onClick={onFullScreen}><Maximize2 size={15}/></button>}
        {(headerExtra || onToggleAutoScroll) &&
        <details className="panel-actions relative" onBlur={e=>{if(!e.currentTarget.contains(e.relatedTarget))e.currentTarget.open=false}}>
          <summary className="cursor-pointer list-none p-2 rounded-full hover:bg-white/10" aria-label="View actions"><MoreHorizontal size={17}/></summary>
          <div className="absolute z-50 top-full right-0 grid w-[min(12rem,75cqw)] grid-cols-1 gap-1 p-1.5 rounded-xl bg-[#0D1924] border border-[#38BDF8]/25 shadow-2xl [&_button]:min-w-0 [&_button]:!h-auto [&_button]:min-h-9"
            onClick={e=>{if((e.target as Element).closest("button"))e.currentTarget.closest("details")?.removeAttribute("open")}}>
            {headerExtra}
            {onToggleAutoScroll && <button type="button" aria-pressed={autoScroll} onClick={onToggleAutoScroll}>
              {autoScroll?<Pause size={14}/>:<Play size={14}/>}{autoScroll?"Pause scrolling":"Auto scroll"}
            </button>}

          </div>
        </details>}
        <button
          type="button"
          aria-label={`Close ${title}`}
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => {
            e.stopPropagation();
            onCollapse();
          }}
          className="rounded-full p-2 text-slate-300 hover:bg-white/10"
        >
          <X size={16}/>
        </button>
      </div>
    </div>
  );
}

/* ============================================================================
   1. GLOBE STATION DASHBOARD (0° Front)
   ============================================================================ */
export function VRGlobeDashboard({
  data,
  callbacks,
  onCollapse,
  onDragMove,
  fillHeight = false,
}: {
  data: VRLiveDashboardData;
  callbacks: VRLiveDashboardCallbacks;
  onCollapse: () => void;
  onDragMove?: VRHeaderDragHandler;
  fillHeight?: boolean;
}) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const [autoScroll, setAutoScroll] = useState(false);
  const [dropActive, setDropActive] = useState(false);
  const [selectedStopId, setSelectedStopId] = useState<string | null>(
    data.routeStops[0]?.id ?? null
  );
  const autoBind = useAutoScroll(scrollRef, autoScroll, 22);

  const activeMetrics = selectedStopId
    ? data.metricsById.get(selectedStopId) ?? null
    : null;

  return (
    <div
      onWheel={(e) => {
        if (!e.ctrlKey && !e.metaKey) e.stopPropagation();
      }}
      onDragOver={(e) => {
        e.preventDefault();
        e.dataTransfer.dropEffect = "copy";
        setDropActive(true);
      }}
      onDragLeave={() => setDropActive(false)}
      onDrop={(e) => {
        e.preventDefault();
        e.stopPropagation();
        setDropActive(false);
        const hubId =
          e.dataTransfer.getData(SPATIAL_HUB_MIME) ||
          e.dataTransfer.getData("text/plain") ||
          "";
        if (hubId && findHubPreset(hubId)) {
          callbacks.onAddHubWithRole(hubId, "origin");
          setSelectedStopId(hubId);
        }
      }}
      className={`${STATION_FRAME} ${fillHeight ? "h-full" : "h-[460px]"} transition-shadow ${
        dropActive ? "ring-2 ring-[#00F59B]" : ""
      }`}
    >
      <DashboardHeader
        icon={<Globe size={14} />}
        title={`Globe Route · ${data.routeLabel}`}
        accentCls="text-[#00F59B]"
        autoScroll={autoScroll}
        onToggleAutoScroll={() => setAutoScroll((v) => !v)}
        onFullScreen={() => callbacks.onEnterFullScreen("globe")}
        onCollapse={onCollapse}
        onDragMove={onDragMove}
      />

      <div className="pb-2 shrink-0">
        <VRGlobeRouteMap
          routeStops={data.routeStops}
          byId={data.byId}
          metricsById={data.metricsById}
          selectedStopId={selectedStopId}
          onSelectStop={(id) => setSelectedStopId(id)}
        />
      </div>

      <div
        ref={scrollRef}
        {...autoBind}
        className={`${STATION_BODY} gap-2.5`}
      >
        <div className="grid gap-1.5">
          {data.routeStops.map((stop, idx) => {
            const loc = data.byId.get(stop.id);
            const metrics = data.metricsById.get(stop.id);
            const shortName = loc?.name.split(",")[0] ?? stop.id.toUpperCase();
            const selected = selectedStopId === stop.id;
            return (
              <div
                key={`${stop.id}-${idx}`}
                className={`rounded-[10px] border px-2.5 py-2 flex flex-wrap items-center justify-between gap-2 transition-colors ${
                  selected
                    ? "border-[#00F59B]/55 bg-[#00F59B]/10"
                    : "border-[#94C5E8]/18 bg-[#0D1924]/75 hover:border-[#38BDF8]/45"
                }`}
              >
                <button
                  type="button"
                  onClick={() => setSelectedStopId(stop.id)}
                  className="min-w-0 text-left flex-1 cursor-pointer"
                >
                  <div className="line-clamp-2 text-[clamp(12px,3.5cqw,14px)] font-semibold leading-snug text-[#EBF4FA]">
                    {shortName}
                  </div>
                  <div className="font-mono-code tabular-nums text-[clamp(10px,3cqw,12px)] text-[#90A8BC]">
                    {metrics?.totalRules ?? 0} rules · {metrics?.incidentsCount ?? 0} alerts
                  </div>
                </button>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => callbacks.onCycleStopRole(idx)}
                    className={`px-2 py-0.5 rounded-[5px] border text-[10px] font-semibold cursor-pointer ${ROLE_PILL[stop.role].cls}`}
                  >
                    {ROLE_PILL[stop.role].label}
                  </button>
                  {data.routeStops.length > 1 && (
                    <button
                      type="button"
                      aria-label={`Remove ${shortName}`}
                      onClick={() => callbacks.onRemoveStop(idx)}
                      className="h-6 w-6 rounded-[5px] border border-[#94C5E8]/18 text-[#90A8BC] hover:text-[#FECACA] flex items-center justify-center cursor-pointer"
                    >
                      ×
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {activeMetrics && (
          <div className="rounded-[9px] border border-[#38BDF8]/28 bg-[#081522]/85 p-2.5 grid gap-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[#EBF4FA]">
                {activeMetrics.name.split(",")[0]} rules
              </span>
              <button
                type="button"
                onClick={() => {
                  callbacks.onFocusStation("chat");
                  callbacks.onAskQuestion(
                    data.hasProduct
                      ? `Explain key rules for ${data.productName} in ${activeMetrics.name.split(",")[0]}`
                      : `Explain key import, export, and manufacturing compliance rules in ${activeMetrics.name.split(",")[0]}`
                  );
                }}
                className="px-2 py-0.5 rounded-[5px] border border-[#00F59B]/45 bg-[#00F59B]/14 text-[#00F59B] text-[10px] font-semibold cursor-pointer"
              >
                Ask Chat
              </button>
            </div>
            {(activeMetrics.rules ?? []).length === 0 ? (
              <div className="text-[11px] text-[#90A8BC]">
                Unreviewed market — ask Chat for live research
              </div>
            ) : (
              (activeMetrics.rules ?? []).slice(0, 4).map((r) => (
                <div
                  key={r.id}
                  className="rounded-[7px] border border-[#94C5E8]/14 bg-[#0D1924]/75 px-2.5 py-1.5 grid gap-0.5"
                >
                  <div className="text-[11px] font-semibold text-[#EBF4FA] leading-snug">
                    {r.title}
                  </div>
                  <div className="text-[10px] text-[#90A8BC] line-clamp-2">
                    {r.summary}
                  </div>
                </div>
              ))
            )}
          </div>
        )}

        <div className="grid gap-1.5 pt-1">
          <span className="text-[10px] font-semibold text-[#7DD3FC]">
            Quick add stop
          </span>
          <div className="flex flex-wrap gap-1">
            {DRAGGABLE_HUBS.slice(0, 6).map((hub) => (
              <button
                key={hub.id}
                type="button"
                onClick={() => callbacks.onAddHubWithRole(hub.id, "sell")}
                className="px-2 py-1 rounded-[6px] border border-[#94C5E8]/20 bg-[#0D1924]/85 hover:border-[#00F59B]/55 text-[10px] font-semibold text-[#EBF4FA] hover:text-[#00F59B] cursor-pointer"
              >
                + {hub.name}
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

/* ============================================================================
   2. BLUEPRINT STATION DASHBOARD (64° Right)
   ============================================================================ */
export function VRBlueprintDashboard({
  data,
  callbacks,
  onCollapse,
  onDragMove,
  fillHeight = false,
}: {
  data: VRLiveDashboardData;
  callbacks: VRLiveDashboardCallbacks;
  onCollapse: () => void;
  onDragMove?: VRHeaderDragHandler;
  fillHeight?: boolean;
}) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const [autoScroll, setAutoScroll] = useState(false);
  const [tab, setTab] = useState<"parts" | "assembly">("parts");
  const [dropPartId, setDropPartId] = useState<string | null>(null);
  const [expandedPart, setExpandedPart] = useState<string | null>(
    data.supplyChain?.components[0]?.id ?? null
  );
  const autoBind = useAutoScroll(scrollRef, autoScroll, 24);

  const components = data.supplyChain?.components ?? [];
  const steps = data.supplyChain?.assemblySteps ?? [];

  useEffect(() => {
    if (components.length === 0) return;
    if (!expandedPart || !components.some((c) => c.id === expandedPart)) {
      setExpandedPart(components[0].id);
    }
  }, [components, expandedPart]);

  return (
    <div
      onWheel={(e) => {
        if (!e.ctrlKey && !e.metaKey) e.stopPropagation();
      }}
      onDragOver={(e) => {
        e.preventDefault();
        e.dataTransfer.dropEffect = "copy";
      }}
      onDrop={(e) => {
        e.preventDefault();
        e.stopPropagation();
        const hubId =
          e.dataTransfer.getData(SPATIAL_HUB_MIME) ||
          e.dataTransfer.getData("text/plain") ||
          "";
        const targetPart = dropPartId ?? expandedPart ?? components[0]?.id;
        setDropPartId(null);
        if (hubId && targetPart && findHubPreset(hubId)) {
          callbacks.onOverridePartHub(targetPart, hubId);
          setExpandedPart(targetPart);
        }
      }}
      className={`${STATION_FRAME} ${fillHeight ? "h-full" : "h-[465px]"}`}
    >
      <DashboardHeader
        icon={<Box size={14} />}
        title={data.hasProduct ? `Blueprint · ${data.productName}` : "Blueprint · New guide"}
        accentCls="text-[#38BDF8]"
        autoScroll={autoScroll}
        onToggleAutoScroll={() => setAutoScroll((v) => !v)}
        onFullScreen={() => callbacks.onEnterFullScreen("blueprint")}
        onCollapse={onCollapse}
        onDragMove={onDragMove}
      />

      <div className="pb-2 shrink-0">
        <VRBlueprintHologram
          productName={data.productName}
          hasProduct={data.hasProduct}
          supplyChain={data.supplyChain}
          loading={Boolean(data.supplyChainLoading)}
          hubOverrides={data.hubOverrides}
          selectedPartId={expandedPart}
          onSelectPart={(id) => {
            setTab("parts");
            setExpandedPart(id);
          }}
        />
      </div>

      <div className="flex flex-wrap items-center gap-1.5 pb-2 shrink-0">
        <button
          type="button"
          onClick={() => setTab("parts")}
          className={`flex-1 py-1 rounded-[6px] border text-[11px] font-semibold cursor-pointer ${
            tab === "parts"
              ? "border-[#00F59B]/50 bg-[#00F59B]/14 text-[#00F59B]"
              : "border-[#94C5E8]/18 bg-[#0D1924]/75 text-[#90A8BC]"
          }`}
        >
          Parts ({components.length})
        </button>
        <button
          type="button"
          onClick={() => setTab("assembly")}
          className={`flex-1 py-1 rounded-[6px] border text-[11px] font-semibold cursor-pointer ${
            tab === "assembly"
              ? "border-[#00F59B]/50 bg-[#00F59B]/14 text-[#00F59B]"
              : "border-[#94C5E8]/18 bg-[#0D1924]/75 text-[#90A8BC]"
          }`}
        >
          Assembly ({steps.length})
        </button>
      </div>

      <div
        ref={scrollRef}
        {...autoBind}
        className={`${STATION_BODY} gap-2`}
      >
        {!data.hasProduct ? (
          <div className="rounded-[9px] border border-[#94C5E8]/22 bg-[#0D1924]/85 px-3 py-5 text-center grid gap-2 justify-items-center">
            <span className="text-xs text-[#90A8BC]">
              Ask Research Chat about any product to populate live parts and assembly steps.
            </span>
            <button
              type="button"
              onClick={() => callbacks.onFocusStation("chat")}
              className="px-3 py-1 rounded-[7px] border border-[#00F59B]/55 bg-[#00F59B]/14 text-[#00F59B] text-[11px] font-semibold cursor-pointer hover:bg-[#00F59B]/24"
            >
              Open Research Chat
            </button>
          </div>
        ) : data.supplyChainLoading && components.length === 0 ? (
          <div className="rounded-[9px] border border-[#38BDF8]/24 bg-[#0D1924]/85 p-3 grid gap-2">
            <div className="flex items-center gap-2 text-xs font-semibold text-[#7DD3FC]">
              <span className="h-2 w-2 rounded-full bg-[#00F59B] animate-ping" />
              <span>
                Loading {tab === "parts" ? "parts & sourcing hubs" : "assembly steps"} for{" "}
                {data.productName}...
              </span>
            </div>
            <div className="h-7 rounded-[6px] bg-[#0D1924]/80 animate-pulse" />
            <div className="h-7 rounded-[6px] bg-[#0D1924]/60 animate-pulse" />
          </div>
        ) : tab === "parts"
          ? components.map((comp) => {
              const ov = data.hubOverrides[comp.id];
              const isOpen = expandedPart === comp.id;
              const tariff = ov ? ov.tariffPct : comp.primaryTariffPct;
              const originLabel = ov ? ov.hubName : comp.primaryOriginName;
              const transit = ov ? ov.transitDays : comp.primaryTransitDays;

              return (
                <div
                  key={comp.id}
                  onDragOver={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    setDropPartId(comp.id);
                  }}
                  onDragLeave={() =>
                    setDropPartId((prev) => (prev === comp.id ? null : prev))
                  }
                  onDrop={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    const hubId =
                      e.dataTransfer.getData(SPATIAL_HUB_MIME) ||
                      e.dataTransfer.getData("text/plain") ||
                      "";
                    setDropPartId(null);
                    if (hubId && findHubPreset(hubId)) {
                      callbacks.onOverridePartHub(comp.id, hubId);
                      setExpandedPart(comp.id);
                    }
                  }}
                  className={`rounded-[9px] border transition-colors ${
                    dropPartId === comp.id
                      ? "border-[#00F59B] bg-[#00F59B]/16 ring-1 ring-[#00F59B]"
                      : isOpen
                      ? "border-[#00F59B]/55 bg-[#081522]"
                      : "border-[#94C5E8]/18 bg-[#0D1924]/85"
                  }`}
                >
                  <button
                    type="button"
                    data-hand-part={comp.id}
                    onClick={() =>
                      setExpandedPart((prev) => (prev === comp.id ? null : comp.id))
                    }
                    className="w-full text-left px-3 py-2 flex items-center justify-between gap-2 cursor-pointer"
                  >
                    <div className="min-w-0">
                      <div className="line-clamp-2 text-[clamp(12px,3.5cqw,14px)] font-semibold leading-snug text-[#EBF4FA]">
                        {comp.component}
                      </div>
                      <div className="font-mono-code tabular-nums text-[clamp(10px,3cqw,12px)] mt-0.5 flex flex-wrap items-baseline gap-x-2 gap-y-0.5 text-[#7DD3FC]">
                        <span>{originLabel}</span>
                        <span className="whitespace-nowrap text-[#EBF4FA]">{tariff == null ? "N/A" : `~${tariff}%`}</span>
                        <span className="whitespace-nowrap">{transit == null ? "Days unavailable" : `~${transit}d`}</span>
                      </div>
                    </div>
                    {isOpen ? (
                      <ChevronDown size={13} className="text-[#00F59B] shrink-0" />
                    ) : (
                      <ChevronRight size={13} className="text-[#90A8BC] shrink-0" />
                    )}
                  </button>

                  {isOpen && (
                    <div className="px-3 pb-2.5 pt-1.5 border-t border-[#94C5E8]/12 grid gap-2">
                      <div className="text-[11px] text-[#C2D6E6] leading-relaxed">
                        {ov ? ov.note : comp.whereToSource}
                      </div>
                      <div className="flex flex-wrap gap-1">
                        {DRAGGABLE_HUBS.slice(0, 5).map((h) => (
                          <button
                            key={h.id}
                            type="button"
                            onClick={() => callbacks.onOverridePartHub(comp.id, h.id)}
                            className={`px-2 py-0.5 rounded-[5px] border text-[10px] font-semibold cursor-pointer ${
                              ov?.hubId === h.id
                                ? "border-[#00F59B] bg-[#00F59B]/18 text-[#00F59B]"
                                : "border-[#94C5E8]/20 bg-[#0D1924]/80 text-[#C2D6E6] hover:border-[#38BDF8]"
                            }`}
                          >
                            {h.name} ~{h.tariffPct}%
                          </button>
                        ))}
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          callbacks.onFocusStation("chat");
                          callbacks.onAskQuestion(
                            `Compare sourcing ${comp.component} for ${
                              data.hasProduct ? data.productName : "my product"
                            } across hubs and tariffs`
                          );
                        }}
                        className="w-fit px-2 py-1 rounded-[6px] border border-[#00F59B]/45 bg-[#00F59B]/12 text-[#00F59B] text-[10px] font-semibold cursor-pointer"
                      >
                        Compare in Chat
                      </button>
                    </div>
                  )}
                </div>
              );
            })
          : steps.map((st) => (
              <div
                key={st.step}
                className="rounded-[9px] border border-[#94C5E8]/18 bg-[#0D1924]/85 p-2.5 grid gap-1"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-mono-code tabular-nums text-[clamp(10px,3cqw,12px)] font-semibold text-[#00F59B]">
                    Step {st.step}
                  </span>
                  <span className="font-mono-code tabular-nums text-[clamp(10px,3cqw,12px)] text-[#7DD3FC]">
                    {st.locationName}
                  </span>
                </div>
                <div className="text-xs font-semibold text-[#EBF4FA]">
                  {st.title}
                </div>
                <div className="text-[11px] text-[#90A8BC] leading-relaxed">
                  {st.detail}
                </div>
              </div>
            ))}
      </div>
    </div>
  );
}

/* ============================================================================
   3. 3D GRAPH STATION DASHBOARD (46° Diagonal)
   ============================================================================ */
export function VRGraphDashboard({
  data,
  callbacks,
  onCollapse,
  onDragMove,
  fillHeight = false,
}: {
  data: VRLiveDashboardData;
  callbacks: VRLiveDashboardCallbacks;
  onCollapse: () => void;
  onDragMove?: VRHeaderDragHandler;
  fillHeight?: boolean;
}) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const [autoScroll, setAutoScroll] = useState(false);
  const [layer, setLayer] = useState<"all" | "parts" | "materials" | "hubs">("all");
  const [selectedGraphNode, setSelectedGraphNode] = useState<{
    id: string;
    label: string;
    detail: string;
    kind: "part" | "hub" | "material";
  } | null>(null);
  const autoBind = useAutoScroll(scrollRef, autoScroll, 24);

  const comps = data.supplyChain?.components ?? [];
  const hubs = data.supplyChain?.hubComparisons ?? [];
  const materials = comps.flatMap((c) =>
    c.rawMaterials.map((m) => ({
      id: `${c.id}-${m.name}`,
      name: m.name,
      origin: m.origin,
      risk: m.riskLevel === "high" ? 86 : m.riskLevel === "medium" ? 55 : 25,
    }))
  );

  return (
    <div
      onWheel={(e) => {
        if (!e.ctrlKey && !e.metaKey) e.stopPropagation();
      }}
      className={`${STATION_FRAME} ${fillHeight ? "h-full" : "h-[460px]"}`}
    >
      <DashboardHeader
        icon={<Network size={14} />}
        title={data.hasProduct ? `3D Supply Network · ${data.productName}` : "3D Supply Network"}
        accentCls="text-[#7DD3FC]"
        autoScroll={autoScroll}
        onToggleAutoScroll={() => setAutoScroll((v) => !v)}
        onFullScreen={() => callbacks.onEnterFullScreen("graph", "3d")}
        onCollapse={onCollapse}
        onDragMove={onDragMove}
      />

      {!data.hasProduct ? (
        <div className="flex-1 flex flex-col items-center justify-center gap-2.5 px-4 text-center">
          <span className="text-xs font-semibold text-[#EBF4FA]">
            No active supply network yet
          </span>
          <span className="text-[11px] text-[#90A8BC] max-w-[300px]">
            Start in Research Chat with any product or market to build its real parts and hub network.
          </span>
          <button
            type="button"
            onClick={() => callbacks.onFocusStation("chat")}
            className="px-3 py-1 rounded-[7px] border border-[#00F59B]/55 bg-[#00F59B]/14 text-[#00F59B] text-[11px] font-semibold cursor-pointer hover:bg-[#00F59B]/24"
          >
            Open Research Chat
          </button>
        </div>
      ) : data.supplyChainLoading && comps.length === 0 ? (
        <div className="flex-1 flex flex-col items-center justify-center gap-3 px-4 text-center">
          <div className="relative h-12 w-12 flex items-center justify-center">
            <div className="absolute inset-0 rounded-full border-2 border-[#38BDF8]/25 border-t-[#00F59B] animate-spin" />
            <div className="h-6 w-6 rounded-full border border-[#00F59B]/50 bg-[#00F59B]/10 animate-pulse" />
          </div>
          <div className="grid gap-1">
            <span className="text-xs font-semibold text-[#EBF4FA]">
              Building supply network for {data.productName}...
            </span>
            <span className="font-mono-code tabular-nums text-[clamp(10px,3cqw,12px)] text-[#7DD3FC]">
              Mapping parts, raw materials &amp; global hubs
            </span>
          </div>
        </div>
      ) : (
        <>
          <div className="pb-2 shrink-0 grid grid-cols-1 gap-1.5">
            <VROrbitalGraphVisual
              productName={data.productName}
              supplyChain={data.supplyChain}
              hubOverrides={data.hubOverrides}
              layer={layer}
              selectedNodeId={selectedGraphNode?.id ?? null}
              onSelectNode={setSelectedGraphNode}
            />
        {selectedGraphNode && (
          <div className="rounded-[7px] border border-[#00F59B]/40 bg-[#081522] px-2.5 py-1.5 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="text-[11px] font-semibold text-[#EBF4FA] truncate">
                {selectedGraphNode.label}
              </div>
              <div className="font-mono-code tabular-nums text-[clamp(10px,3cqw,12px)] text-[#7DD3FC] truncate">
                {selectedGraphNode.detail}
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                callbacks.onFocusStation("chat");
                callbacks.onAskQuestion(
                  `Explain regulations, tariffs, and risks for ${selectedGraphNode.label} in my ${
                    data.hasProduct ? data.productName : "active"
                  } supply chain`
                );
              }}
              className="px-2 py-0.5 rounded-[5px] border border-[#00F59B]/45 bg-[#00F59B]/14 text-[#00F59B] text-[10px] font-semibold cursor-pointer shrink-0"
            >
              Explain
            </button>
          </div>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-1 pb-2 shrink-0">
        {(["all", "parts", "materials", "hubs"] as const).map((k) => (
          <button
            key={k}
            type="button"
            onClick={() => setLayer(k)}
            className={`px-2 py-0.5 rounded-[5px] text-[10px] font-semibold capitalize cursor-pointer ${
              layer === k
                ? "bg-[#00F59B]/16 text-[#00F59B] border border-[#00F59B]/45"
                : "text-[#90A8BC] border border-transparent hover:text-[#EBF4FA]"
            }`}
          >
            {k}
          </button>
        ))}
      </div>

      <div
        ref={scrollRef}
        {...autoBind}
        className={`${STATION_BODY} gap-2 [&_.items-baseline]:flex-wrap [&_.font-mono-code]:max-w-full`}
      >
        {(layer === "all" || layer === "hubs") &&
          hubs.slice(0, 5).map((h) => (
            <MeterBar
              key={h.jurisdictionId}
              label={`${h.name} · ~${h.estimatedTariffPct}% tariff`}
              value={h.overallScore}
              detail={`${h.overallScore}/100`}
              tone={h.overallScore >= 80 ? "accent" : "cyan"}
              onClick={() => {
                callbacks.onFocusStation("chat");
                callbacks.onAskQuestion(
                  `Compare ${h.name} as a manufacturing or assembly hub${
                    data.hasProduct ? ` for ${data.productName}` : ""
                  }`
                );
              }}
            />
          ))}

        {(layer === "all" || layer === "parts") &&
          comps.map((c) => {
            const ov = data.hubOverrides[c.id];
            const tariff = ov ? ov.tariffPct : c.primaryTariffPct;
            return (
              <MeterBar
                key={c.id}
                label={c.component}
                value={tariff ?? null}
                detail={`${ov ? ov.hubName : c.primaryOriginName} ${tariff == null ? "Duty unavailable" : `~${tariff}%`}`}
                tone="cyan"
                onClick={() => callbacks.onFocusStation("blueprint")}
              />
            );
          })}

        {(layer === "all" || layer === "materials") &&
          materials.slice(0, 8).map((m) => (
            <MeterBar
              key={m.id}
              label={m.name}
              value={m.risk}
              detail={m.origin}
              tone={m.risk >= 75 ? "danger" : m.risk >= 50 ? "warn" : "accent"}
            />
          ))}
      </div>
        </>
      )}
    </div>
  );
}

/* ============================================================================
   4. ANALYTICS STATION DASHBOARD (Overhead ↑)
   ============================================================================ */
export function VRAnalyticsDashboard({
  data,
  callbacks,
  onCollapse,
  onDragMove,
  fillHeight = false,
}: {
  data: VRLiveDashboardData;
  callbacks: VRLiveDashboardCallbacks;
  onCollapse: () => void;
  onDragMove?: VRHeaderDragHandler;
  fillHeight?: boolean;
}) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const [autoScroll, setAutoScroll] = useState(false);
  const [tab, setTab] = useState<"rules" | "incidents" | "upcoming">("rules");
  const hasActiveRoute = data.routeStops.length > 0;
  const [scope, setScope] = useState<"route" | "global">(
    hasActiveRoute ? "route" : "global"
  );
  const autoBind = useAutoScroll(scrollRef, autoScroll, 22);

  useEffect(() => {
    setScope(data.routeStops.length > 0 ? "route" : "global");
  }, [data.routeLabel, data.routeStops.length]);

  const a = data.analytics;
  const routeIdSet = useMemo(
    () => new Set(data.routeStops.map((s) => s.id.toLowerCase())),
    [data.routeStops]
  );
  const isMobilityProduct =
    !data.hasProduct ||
    /\b(e-?bike|ebike|battery|charger|scooter|micromobility)\b/i.test(
      data.productName
    );
  const isEbikeOnlyRule = (title: string, code?: string) =>
    /\b(e-?bike|micromobility|ul\s*2849|ul\s*2271|lithium-ion\s+storage\s+battery)\b/i.test(
      `${title} ${code ?? ""}`
    );

  const filterByScope = <T extends { jurisdictionId?: string; jurisdictionName?: string; title: string; code?: string }>(
    items: T[]
  ): T[] => {
    if (scope !== "route" || routeIdSet.size === 0) return items;
    const inRoute = items.filter((item) => {
      const jid = (item.jurisdictionId ?? "").toLowerCase();
      if (jid && routeIdSet.has(jid)) return true;
      // Match parent/country codes cleanly (e.g., nyc/ca/tx -> us)
      if (jid === "us" && (routeIdSet.has("nyc") || routeIdSet.has("ca") || routeIdSet.has("tx") || routeIdSet.has("nj"))) {
        return true;
      }
      if (jid === "eu" && (routeIdSet.has("de") || routeIdSet.has("fr") || routeIdSet.has("nl"))) {
        return true;
      }
      return false;
    });
    if (isMobilityProduct) return inRoute;
    return inRoute.filter((item) => !isEbikeOnlyRule(item.title, item.code));
  };

  const activeRules = filterByScope(a?.activeRulesList ?? []);
  const incidents = filterByScope(a?.incidents ?? []);
  const upcoming = filterByScope(a?.futureOutlook ?? []);

  const rulesCount = scope === "route" && hasActiveRoute ? activeRules.length : (a?.totals.activeRules ?? 0);
  const incidentsCount = scope === "route" && hasActiveRoute ? incidents.length : (a?.totals.incidents ?? 0);
  const upcomingCount = scope === "route" && hasActiveRoute ? upcoming.length : (a?.totals.upcoming ?? 0);

  return (
    <div
      onWheel={(e) => {
        if (!e.ctrlKey && !e.metaKey) e.stopPropagation();
      }}
      className={`${STATION_FRAME} ${fillHeight ? "h-full" : "h-[475px]"}`}
    >
      <DashboardHeader
        icon={<Activity size={14} />}
        title={
          scope === "route" && hasActiveRoute
            ? `Analytics · ${data.routeLabel}`
            : "Analytics · Global Outlook"
        }
        accentCls="text-[#FDE68A]"
        autoScroll={autoScroll}
        onToggleAutoScroll={() => setAutoScroll((v) => !v)}
        headerExtra={
          hasActiveRoute ? (
            <button
              type="button"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => {
                e.stopPropagation();
                setScope((s) => (s === "route" ? "global" : "route"));
              }}
              className={`px-2 py-1 rounded-[6px] border text-[10px] font-semibold cursor-pointer transition-colors ${
                scope === "route"
                  ? "border-[#00F59B]/55 bg-[#00F59B]/14 text-[#00F59B]"
                  : "border-[#94C5E8]/26 bg-[#0D1924]/85 text-[#BAE6FD]"
              }`}
            >
              {scope === "route" ? `Route (${data.routeLabel})` : "All global"}
            </button>
          ) : undefined
        }
        onFullScreen={() => callbacks.onEnterFullScreen("analytics")}
        onCollapse={onCollapse}
        onDragMove={onDragMove}
      />

      <div className="grid grid-cols-3 gap-1.5 pb-2 shrink-0 tabular-nums [&>button]:min-w-0 [&>button>div]:max-w-full">
        <button
          type="button"
          onClick={() => setTab("rules")}
          className={`rounded-[10px] border py-1.5 flex flex-col items-center cursor-pointer transition-colors hover:border-[#38BDF8]/50 ${
            tab === "rules"
              ? "border-[#00F59B]/60 bg-[#00F59B]/12"
              : "border-[#94C5E8]/18 bg-[#0D1924]/75"
          }`}
        >
          <MetricGauge
            value={rulesCount}
            max={Math.max(10, rulesCount)}
            label="Rules"
            tone="accent"
            size={54}
            thickness={5}
          />
        </button>
        <button
          type="button"
          onClick={() => setTab("incidents")}
          className={`rounded-[10px] border py-1.5 flex flex-col items-center cursor-pointer transition-colors hover:border-[#38BDF8]/50 ${
            tab === "incidents"
              ? "border-[#F87171]/60 bg-[#3F1215]/45"
              : "border-[#94C5E8]/18 bg-[#0D1924]/75"
          }`}
        >
          <MetricGauge
            value={incidentsCount}
            max={Math.max(4, incidentsCount)}
            label="Recalls"
            tone="danger"
            size={54}
            thickness={5}
          />
        </button>
        <button
          type="button"
          onClick={() => setTab("upcoming")}
          className={`rounded-[10px] border py-1.5 flex flex-col items-center cursor-pointer transition-colors hover:border-[#38BDF8]/50 ${
            tab === "upcoming"
              ? "border-[#F59E0B]/60 bg-[#3B2609]/45"
              : "border-[#94C5E8]/18 bg-[#0D1924]/75"
          }`}
        >
          <MetricGauge
            value={upcomingCount}
            max={Math.max(6, upcomingCount)}
            label="Upcoming"
            tone="warn"
            size={54}
            thickness={5}
          />
        </button>
      </div>

      <div className="pb-2 shrink-0">
        <VRAnalyticsVisualChart analytics={a} supplyChain={data.supplyChain} />
      </div>

      <div
        ref={scrollRef}
        {...autoBind}
        className={`${STATION_BODY} gap-2`}
      >
        {tab === "rules" && activeRules.length === 0 && (
          <div className="rounded-[8px] border border-[#38BDF8]/25 bg-[#0D1924]/80 p-3 grid gap-2 text-center justify-items-center">
            <span className="text-[11px] text-[#90A8BC]">
              No cached {data.hasProduct ? `${data.productName} ` : ""}rules for {data.routeLabel} yet.
            </span>
            <div className="flex flex-wrap items-center justify-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  callbacks.onFocusStation("chat");
                  callbacks.onAskQuestion(
                    `Run a live regulatory, certification, and customs scan for ${
                      data.hasProduct ? data.productName : "my product"
                    } across ${data.routeLabel}`
                  );
                }}
                className="px-2.5 py-1 rounded-[6px] border border-[#00F59B]/55 bg-[#00F59B]/14 text-[#00F59B] text-[10px] font-semibold cursor-pointer"
              >
                Live scan in Chat
              </button>
              <button
                type="button"
                onClick={() => setScope("global")}
                className="px-2.5 py-1 rounded-[6px] border border-[#94C5E8]/26 bg-[#0D1924] text-[#BAE6FD] text-[10px] font-semibold cursor-pointer"
              >
                Show all global
              </button>
            </div>
          </div>
        )}
        {tab === "rules" &&
          activeRules.slice(0, 14).map((r) => (
            <div
              key={r.id}
              className="rounded-[8px] border border-[#94C5E8]/16 bg-[#0D1924]/85 p-2.5 grid gap-1"
            >
              <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-1">
                <span className="text-[11px] font-semibold text-[#EBF4FA] leading-snug">
                  {r.title}
                </span>
                <span className="font-mono-code tabular-nums text-[clamp(10px,3cqw,12px)] text-[#00F59B] shrink-0">
                  {r.code}
                </span>
              </div>
              <div className="font-mono-code tabular-nums text-[clamp(10px,3cqw,12px)] text-[#90A8BC]">
                {r.jurisdictionName}
                {r.effectiveDate ? ` · ${r.effectiveDate}` : ""}
              </div>
              <div className="flex flex-wrap items-center gap-2 pt-0.5">
                <button
                  type="button"
                  onClick={() => {
                    callbacks.onFocusStation("chat");
                    callbacks.onAskQuestion(`Explain ${r.title} (${r.jurisdictionName}) in plain English`);
                  }}
                  className="text-[10px] font-semibold text-[#00F59B] hover:underline cursor-pointer"
                >
                  Explain
                </button>
                {r.sourceUrl && (
                  <a
                    href={r.sourceUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-0.5 text-[10px] text-[#7DD3FC] hover:underline"
                  >
                    <span>Source</span>
                    <ExternalLink size={9} />
                  </a>
                )}
              </div>
            </div>
          ))}

        {tab === "incidents" &&
          incidents.map((inc) => (
            <div
              key={inc.id}
              className="rounded-[8px] border border-[#F87171]/30 bg-[#3F1215]/45 p-2.5 grid gap-1"
            >
              <div className="text-[11px] font-semibold text-[#FECACA] leading-snug">
                {inc.title}
              </div>
              <div className="font-mono-code tabular-nums text-[clamp(10px,3cqw,12px)] text-[#FCA5A5]/80">
                {inc.jurisdictionName} · {inc.date}
              </div>
              <div className="text-[10px] text-[#FEE2E2]/85 line-clamp-2">
                {inc.summary}
              </div>
            </div>
          ))}

        {tab === "upcoming" &&
          upcoming.map((u) => (
            <div
              key={u.id}
              className="rounded-[8px] border border-[#F59E0B]/30 bg-[#3B2609]/45 p-2.5 grid gap-1"
            >
              <div className="text-[11px] font-semibold text-[#FDE68A] leading-snug">
                {u.title}
              </div>
              <div className="font-mono-code tabular-nums text-[clamp(10px,3cqw,12px)] text-[#FCD34D]/80">
                {u.jurisdictionName} · {u.timeline}
              </div>
              <div className="text-[10px] text-[#FEF3C7]/85 line-clamp-2">
                {u.impact}
              </div>
            </div>
          ))}
      </div>
    </div>
  );
}

/* ============================================================================
   5. RESEARCH CHAT STATION DASHBOARD (-64° Left — Live Streaming + Auto-Scroll)
   ============================================================================ */
export function VRChatDashboard({
  data,
  callbacks,
  onCollapse,
  onDragMove,
  fillHeight = false,
}: {
  data: VRLiveDashboardData;
  callbacks: VRLiveDashboardCallbacks;
  onCollapse: () => void;
  onDragMove?: VRHeaderDragHandler;
  fillHeight?: boolean;
}) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [input, setInput] = useState("");
  const [dragOver, setDragOver] = useState(false);
  // Calm reading by default: stay anchored at the start of the new answer instead of yanking down!
  const [autoFollow, setAutoFollow] = useState(false);
  const [hasBelow, setHasBelow] = useState(false);

  const latestTurn = data.followUps[data.followUps.length - 1];

  const updateHasBelow = () => {
    const el = scrollRef.current;
    if (!el) return;
    setHasBelow(el.scrollHeight - el.scrollTop - el.clientHeight > 42);
  };

  // When a brand-new user message is sent, bring the new turn cleanly into view once
  useEffect(() => {
    const el = scrollRef.current;
    if (!el || data.followUps.length === 0) return;
    requestAnimationFrame(() => {
      el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
      updateHasBelow();
    });
  }, [data.followUps.length]);

  // Only follow live tokens if the user explicitly toggled Auto ON
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    if (autoFollow) {
      el.scrollTop = el.scrollHeight;
    }
    updateHasBelow();
  }, [autoFollow, latestTurn?.answer, latestTurn?.choices?.length]);

  return (
    <div
      onWheel={(e) => {
        if (!e.ctrlKey && !e.metaKey) e.stopPropagation();
      }}
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes("Files")) {
          e.preventDefault();
          setDragOver(true);
        }
      }}
      onDragLeave={() => setDragOver(false)}
      onDrop={(e) => {
        if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
          e.preventDefault();
          setDragOver(false);
          const files = Array.from(e.dataTransfer.files);
          const note = input.trim();
          if (note) setInput("");
          callbacks.onUploadFiles?.(files, note || undefined);
        }
      }}
      className={`relative ${STATION_FRAME} ${fillHeight ? "h-full" : "h-[420px]"}`}
    >
      {dragOver && (
        <div className="absolute inset-0 z-30 rounded-[10px] border-2 border-dashed border-[#00F59B] bg-[#04141E]/92 backdrop-blur-sm flex flex-col items-center justify-center gap-2 text-center p-4 pointer-events-none">
          <FileArchive size={26} className="text-[#00F59B]" />
          <span className="text-xs font-semibold text-[#EBF4FA]">
            Drop PDFs, photos, spreadsheets, or a full ZIP project
          </span>
          <span className="text-[11px] text-[#90A8BC]">
            I'll read every file and map your real parts, route, and risks
          </span>
        </div>
      )}
      <input
        ref={fileInputRef}
        type="file"
        multiple
        accept=".pdf,.zip,.png,.jpg,.jpeg,.webp,.csv,.tsv,.txt,.md,.json,.yaml,.yml,.bom"
        className="hidden"
        onChange={(e) => {
          const files = e.target.files ? Array.from(e.target.files) : [];
          e.target.value = "";
          if (files.length > 0) {
            const note = input.trim();
            if (note) setInput("");
            callbacks.onUploadFiles?.(files, note || undefined);
          }
        }}
      />
      <DashboardHeader
        icon={<MessageSquare size={14} />}
        title={data.hasProduct ? `Research Chat · ${data.productName}` : "Research Chat · New guide"}
        accentCls="text-[#00F59B]"
        autoScroll={autoFollow}
        onToggleAutoScroll={() => setAutoFollow((v) => !v)}
        headerExtra={
          <div className="flex items-center gap-1">
            {data.hasProduct && callbacks.onStartCopilotTour && (
              <button
                type="button"
                aria-label="Start guided room tour"
                onPointerDown={(e) => e.stopPropagation()}
                onClick={(e) => {
                  e.stopPropagation();
                  callbacks.onStartCopilotTour?.();
                }}
                className="px-2 py-1 rounded-[6px] border border-[#38BDF8]/50 bg-[#0C2A3E]/85 text-[#BAE6FD] hover:border-[#00F59B] hover:text-[#00F59B] text-[10px] font-semibold inline-flex items-center gap-1 cursor-pointer transition-colors"
              >
                <Sparkles size={10} />
                <span>Tour</span>
              </button>
            )}
            <button
              type="button"
              aria-label="New research chat"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => {
                e.stopPropagation();
                callbacks.onStartNewGuide();
              }}
              className="px-2 py-1 rounded-[6px] border border-[#00F59B]/50 bg-[#00F59B]/14 text-[#00F59B] hover:bg-[#00F59B]/24 text-[10px] font-semibold inline-flex items-center gap-1 cursor-pointer transition-colors"
            >
              <Plus size={10} />
              <span>New</span>
            </button>
          </div>
        }
        onFullScreen={() => callbacks.onEnterFocusPanel("chat")}
        onCollapse={onCollapse}
        onDragMove={onDragMove}
      />

      <div
        ref={scrollRef}
        onScroll={() => {
          const el = scrollRef.current;
          if (!el) return;
          const distFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
          setHasBelow(distFromBottom > 42);
          // Never fight the user: scrolling up immediately pauses Auto-follow
          if (autoFollow && distFromBottom > 60) {
            setAutoFollow(false);
          }
        }}
        className={`${STATION_BODY} gap-3`}
      >
        {data.followUps.length === 0 ? (
          <div className="rounded-[9px] border border-[#94C5E8]/18 bg-[#0D1924]/75 p-3 grid gap-2">
            <span className="text-xs font-semibold text-[#EBF4FA]">
              Start researching any product or market
            </span>
            <div className="flex flex-wrap gap-1.5">
              {[
                "What are the agriculture gaps in India for machinery or gene lab supplies?",
                "Compare sourcing Taiwan silicon chips & hardware for the USA",
                "Solar-electric agricultural harvesters: Vietnam assembly for EU",
              ].map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => callbacks.onAskQuestion(q)}
                  className="px-2.5 py-1 rounded-[7px] border border-[#38BDF8]/35 bg-[#0C2A3E]/70 text-[#BAE6FD] hover:border-[#00F59B] text-[11px] font-medium text-left cursor-pointer"
                >
                  {q}
                </button>
              ))}
            </div>
          </div>
        ) : (
          data.followUps.slice(-4).map((turn) => (
            <div key={turn.id} className="grid gap-2">
              <div className="flex justify-end">
                <div className="max-w-[88%] rounded-[8px] border border-[#00F59B]/35 bg-[#00F59B]/12 px-2.5 py-1.5 text-xs text-[#EBF4FA]">
                  {turn.userText}
                </div>
              </div>
              {turn.uploadedFiles && turn.uploadedFiles.length > 0 && (
                <div className="flex flex-wrap gap-1">
                  {turn.uploadedFiles.slice(0, 6).map((f, fIdx) => (
                    <span
                      key={`${f.name}-${fIdx}`}
                      className="inline-flex min-w-0 max-w-full items-center gap-1 px-2 py-0.5 rounded-[6px] border border-[#38BDF8]/35 bg-[#0C2A3E]/70 text-[10px] text-[#BAE6FD]"
                    >
                      <FileText size={10} className="text-[#00F59B]" />
                      <span className="truncate max-w-[140px]">{f.name}</span>
                    </span>
                  ))}
                  {turn.uploadedFiles.length > 6 && (
                    <span className="px-2 py-0.5 rounded-[6px] border border-[#94C5E8]/20 text-[10px] text-[#90A8BC]">
                      +{turn.uploadedFiles.length - 6} more
                    </span>
                  )}
                </div>
              )}
              {turn.answer && (
                <div>
                  <RichAnswerText
                    text={turn.answer}
                    sources={turn.sources}
                    compact
                    streaming={Boolean(turn.streaming)}
                  />
                </div>
              )}
              {turn.tourSteps && turn.tourSteps.length > 0 && callbacks.onStartCopilotTour && (
                <button
                  type="button"
                  onClick={() => callbacks.onStartCopilotTour?.(turn.tourSteps)}
                  className="w-fit px-2.5 py-1 rounded-[7px] border border-[#00F59B]/55 bg-[#00F59B]/14 text-[#00F59B] hover:bg-[#00F59B]/24 text-[11px] font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Sparkles size={11} />
                  <span>Walk me around the room</span>
                </button>
              )}
              {turn.choices && turn.choices.length > 0 && (
                <A2UIChoiceDeck
                  choices={turn.choices}
                  onLoadInBlueprint={(choice) => {
                    callbacks.onLoadChoiceInBlueprint(choice);
                    callbacks.onFocusStation("blueprint");
                  }}
                  onDeepDive={(choice) => callbacks.onDeepDiveChoice(choice)}
                />
              )}
            </div>
          ))
        )}

        {data.uploadingFiles && (
          <div className="text-xs text-[#38BDF8] flex items-center gap-1.5">
            <FileArchive size={13} className="animate-pulse" />
            <span>Reading your uploaded files &amp; mapping supply chain...</span>
          </div>
        )}
        {data.busyQuery && !data.uploadingFiles && !latestTurn?.answer && (
          <div className="text-xs text-[#00F59B]">Streaming live research...</div>
        )}
      </div>

      {hasBelow && (
        <button
          type="button"
          onClick={() => {
            scrollRef.current?.scrollTo({
              top: scrollRef.current.scrollHeight,
              behavior: "smooth",
            });
          }}
          className="absolute right-2 bottom-[54px] z-20 px-2.5 py-1 rounded-full border border-[#00F59B]/55 bg-[#061822]/95 text-[#00F59B] text-[10px] font-semibold shadow-lg cursor-pointer hover:bg-[#0B2A38] fade-slide-in"
        >
          {data.busyQuery ? "↓ Streaming..." : "↓ Jump to latest"}
        </button>
      )}

      <form
        onSubmit={(e) => {
          e.preventDefault();
          const q = input.trim();
          if (!q || data.busyQuery) return;
          setInput("");
          callbacks.onAskQuestion(q);
        }}
        className="mt-2 pt-2 border-t border-[#94C5E8]/15 flex items-center gap-1.5 shrink-0"
      >
        {callbacks.onUploadFiles && (
          <button
            type="button"
            disabled={data.busyQuery || data.uploadingFiles}
            onClick={() => fileInputRef.current?.click()}
            title="Upload PDF, photo, spreadsheet, or ZIP project"
            aria-label="Upload project files"
            className="h-8 w-8 rounded-[7px] border border-[#94C5E8]/24 bg-[#04080B]/90 text-[#90A8BC] hover:text-[#00F59B] hover:border-[#00F59B]/55 flex items-center justify-center cursor-pointer disabled:opacity-40 shrink-0 transition-colors"
          >
            <Paperclip size={13} />
          </button>
        )}
        <div className="relative flex-1 min-w-0 rounded-[8px] border border-[#94C5E8]/24 bg-[#04080B]/90">
          <input
            id="vr-chat-expanded-input"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder=" "
            aria-label="Ask in 360 VR chat"
            className="peer w-full h-8 bg-transparent px-2.5 text-xs text-[#EBF4FA] outline-none"
          />
          <label
            htmlFor="vr-chat-expanded-input"
            className="pointer-events-none absolute inset-x-2.5 truncate top-1/2 -translate-y-1/2 text-xs text-[#90A8BC] transition-opacity peer-focus:opacity-0 peer-[:not(:placeholder-shown)]:opacity-0"
          >
            Ask or drop PDF / ZIP
          </label>
        </div>
        <button
          type="submit"
          disabled={!input.trim() || data.busyQuery}
          aria-label="Send"
          className="h-8 w-8 rounded-[7px] border border-[#00F59B]/55 bg-[#00F59B]/18 text-[#00F59B] flex items-center justify-center cursor-pointer disabled:opacity-40 shrink-0"
        >
          <ArrowUp size={14} />
        </button>
      </form>
    </div>
  );
}

/* ============================================================================
   6. PROJECTS & HUBS STATION DASHBOARD (180° Behind — Scrollable Saved Chats)
   ============================================================================ */
export function VRProjectsDashboard({
  data,
  callbacks,
  onCollapse,
  onDragMove,
  fillHeight = false,
}: {
  data: VRLiveDashboardData;
  callbacks: VRLiveDashboardCallbacks;
  onCollapse: () => void;
  onDragMove?: VRHeaderDragHandler;
  fillHeight?: boolean;
}) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const [autoScroll, setAutoScroll] = useState(false);
  const autoBind = useAutoScroll(scrollRef, autoScroll, 22);

  return (
    <div
      onWheel={(e) => {
        if (!e.ctrlKey && !e.metaKey) e.stopPropagation();
      }}
      className={`${STATION_FRAME} ${fillHeight ? "h-full" : "h-[400px]"}`}
    >
      <DashboardHeader
        icon={<FolderOpen size={14} />}
        title={`Projects & Hubs (${data.sessions.length})`}
        accentCls="text-[#7DD3FC]"
        autoScroll={autoScroll}
        onToggleAutoScroll={() => setAutoScroll((v) => !v)}
        onFullScreen={() => callbacks.onEnterFocusPanel("projects")}
        onCollapse={onCollapse}
        onDragMove={onDragMove}
      />

      <div className="flex flex-wrap items-center justify-between gap-2 pb-2 shrink-0">
        <button
          type="button"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => {
            e.stopPropagation();
            callbacks.onStartNewGuide();
            callbacks.onFocusStation("chat");
            window.setTimeout(() => {
              const el = document.getElementById("vr-chat-expanded-input");
              if (el instanceof HTMLInputElement) el.focus();
            }, 260);
          }}
          className="px-2.5 py-1 rounded-[7px] border border-[#00F59B]/50 bg-[#00F59B]/14 text-[#00F59B] hover:bg-[#00F59B]/24 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer transition-colors"
        >
          <Plus size={12} />
          <span>New guide</span>
        </button>
        <div className="flex min-w-0 flex-wrap items-center gap-1">
          {DRAGGABLE_HUBS.slice(0, 4).map((hub) => (
            <button
              key={hub.id}
              type="button"
              onClick={() => callbacks.onAddHubWithRole(hub.id, "origin")}
              className="px-2 py-0.5 rounded-[5px] border border-[#94C5E8]/22 bg-[#0D1924]/80 hover:border-[#00F59B]/55 text-[10px] font-semibold text-[#EBF4FA] whitespace-nowrap cursor-pointer"
            >
              + {hub.code}
            </button>
          ))}
        </div>
      </div>

      <div
        ref={scrollRef}
        {...autoBind}
        className={`${STATION_BODY} gap-1.5`}
      >
        {data.sessions.map((sess) => {
          const active = sess.id === data.activeSessionId;
          return (
            <div
              key={sess.id}
              className={`rounded-[10px] border px-2.5 py-2 flex flex-wrap items-center justify-between gap-2 transition-colors ${
                active
                  ? "border-[#00F59B]/55 bg-[#00F59B]/12"
                  : "border-[#94C5E8]/16 bg-[#0D1924]/85 hover:border-[#38BDF8]/45"
              }`}
            >
              <button
                type="button"
                onClick={() => {
                  callbacks.onOpenSession(sess.id);
                  callbacks.onFocusStation("chat");
                }}
                className="min-w-0 flex-1 text-left cursor-pointer"
              >
                <div className="line-clamp-2 text-[clamp(12px,3.5cqw,14px)] font-semibold leading-snug text-[#EBF4FA]">
                  {sess.title}
                </div>
                <div className="font-mono-code tabular-nums text-[clamp(10px,3cqw,12px)] text-[#90A8BC]">
                  {sess.selectedLocations.join(" → ").toUpperCase() || "Saved guide"}
                </div>
              </button>
              <button
                type="button"
                aria-label={`Delete ${sess.title}`}
                onClick={() => callbacks.onDeleteSession(sess.id)}
                className="h-6 w-6 rounded-[5px] border border-[#94C5E8]/16 text-[#90A8BC] hover:text-[#FECACA] hover:border-[#F87171]/45 flex items-center justify-center cursor-pointer shrink-0"
              >
                <Trash2 size={11} />
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/* ============================================================================
   7. 2D MULTI-CHAIN FLOW GRAPH DASHBOARD (108° Rear-Right — Huge Multi-Chains)
   ============================================================================ */
export function VRMultiChainDashboard({
  data,
  callbacks,
  onCollapse,
  onDragMove,
  fillHeight = false,
}: {
  data: VRLiveDashboardData;
  callbacks: VRLiveDashboardCallbacks;
  onCollapse: () => void;
  onDragMove?: VRHeaderDragHandler;
  fillHeight?: boolean;
}) {
  return (
    <div
      onWheel={(e) => {
        if (!e.ctrlKey && !e.metaKey) e.stopPropagation();
      }}
      className={`${STATION_FRAME} ${fillHeight ? "h-full" : "h-[440px]"}`}
    >
      <DashboardHeader
        icon={<GitBranch size={14} />}
        title={data.hasProduct ? `2D Multi-Chain Flow · ${data.productName}` : "2D Multi-Chain Flow"}
        accentCls="text-[#00F59B]"
        onFullScreen={() => callbacks.onEnterFullScreen("graph", "2d")}
        onCollapse={onCollapse}
        onDragMove={onDragMove}
      />
      <div className="flex-1 min-h-0 min-w-0">
        {!data.hasProduct ? (
          <div className="h-full flex flex-col items-center justify-center gap-2.5 px-4 text-center rounded-[9px] border border-[#94C5E8]/20 bg-[#0D1924]/85">
            <span className="text-xs font-semibold text-[#EBF4FA]">
              No active supply chain yet
            </span>
            <span className="text-[11px] text-[#90A8BC] max-w-[300px]">
              Ask Research Chat about any product and destination to map its full 5-tier multi-chain flow.
            </span>
            <button
              type="button"
              onClick={() => callbacks.onFocusStation("chat")}
              className="px-3 py-1 rounded-[7px] border border-[#00F59B]/55 bg-[#00F59B]/14 text-[#00F59B] text-[11px] font-semibold cursor-pointer hover:bg-[#00F59B]/24"
            >
              Open Research Chat
            </button>
          </div>
        ) : (
          <MultiChain2DGraph
            supplyChain={data.supplyChain}
            routeStops={data.routeStops}
            byId={data.byId}
            metricsById={data.metricsById}
            hubOverrides={data.hubOverrides}
            compact
            onLocateOrigin={() => callbacks.onFocusStation("globe")}
            onSelectNodeAsk={(q) => {
              callbacks.onFocusStation("chat");
              callbacks.onAskQuestion(q);
            }}
            onOverridePartHub={callbacks.onOverridePartHub}
            onDropHubOnRoute={callbacks.onAddHubWithRole}
          />
        )}
      </div>
    </div>
  );
}
