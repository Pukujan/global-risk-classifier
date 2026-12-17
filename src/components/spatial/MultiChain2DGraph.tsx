import { useEffect, useMemo, useRef, useState } from "react";
import { Maximize2, Pause, Play, RotateCcw } from "lucide-react";
import type {
  JurisdictionSummary,
  RouteStop,
  RouteStopRole,
} from "../../../server/types.js";
import type { SupplyChainAnalysis } from "../../../server/supplyChainEngine.js";
import type { LocationAnalyticsItem } from "../FullScreenGlobe.js";
import {
  findHubPreset,
  SPATIAL_HUB_MIME,
  type ComponentHubOverride,
} from "./hubCatalog.js";

interface ChainNode {
  id: string;
  col: number;
  label: string;
  sub: string;
  tone: "danger" | "warn" | "cyan" | "accent" | "neutral";
  x: number;
  y: number;
  w: number;
  h: number;
  originId?: string;
  question: string;
}

interface ChainEdge {
  id: string;
  from: string;
  to: string;
  color: string;
}

const COL_HEADERS = [
  "1. Raw Inputs",
  "2. Sub-Assemblies",
  "3. Origin / Assembly",
  "4. Transit Hubs",
  "5. Target Markets & Rules",
];

const TONE_STYLE: Record<
  ChainNode["tone"],
  { border: string; bg: string; dot: string; text: string }
> = {
  danger: {
    border: "#F87171",
    bg: "rgba(63, 18, 21, 0.85)",
    dot: "#F87171",
    text: "#FECACA",
  },
  warn: {
    border: "#F59E0B",
    bg: "rgba(59, 38, 9, 0.85)",
    dot: "#F59E0B",
    text: "#FDE68A",
  },
  cyan: {
    border: "#38BDF8",
    bg: "rgba(12, 42, 62, 0.88)",
    dot: "#38BDF8",
    text: "#BAE6FD",
  },
  accent: {
    border: "#78D5E3",
    bg: "rgba(20, 32, 46, 0.9)",
    dot: "#78D5E3",
    text: "#F1F5F9",
  },
  neutral: {
    border: "rgba(148, 197, 232, 0.4)",
    bg: "rgba(13, 25, 36, 0.88)",
    dot: "#90A8BC",
    text: "#EBF4FA",
  },
};

export function MultiChain2DGraph({
  supplyChain,
  routeStops,
  byId,
  metricsById,
  hubOverrides = {},
  compact = false,
  onSelectNodeAsk,
  onLocateOrigin,
  onFocusNode,
  onOverridePartHub,
  onDropHubOnRoute,
}: {
  supplyChain: SupplyChainAnalysis | null;
  routeStops: RouteStop[];
  byId: Map<string, JurisdictionSummary>;
  metricsById?: Map<string, LocationAnalyticsItem>;
  hubOverrides?: Record<string, ComponentHubOverride>;
  compact?: boolean;
  onSelectNodeAsk?: (question: string) => void;
  onLocateOrigin?: (jurisdictionId: string) => void;
  onFocusNode?: (node: {
    id: string;
    label: string;
    originId?: string;
  }) => void;
  onOverridePartHub?: (partId: string, hubId: string) => void;
  onDropHubOnRoute?: (hubId: string, role: RouteStopRole) => void;
}) {
  const [overview, setOverview] = useState(false);
  const [traceId, setTraceId] = useState("");
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [dropTargetId, setDropTargetId] = useState<string | null>(null);
  const [dropCanvasActive, setDropCanvasActive] = useState(false);
  const [dropBanner, setDropBanner] = useState<string | null>(null);
  const [zoom, setZoom] = useState<number>(compact ? 0.62 : 0.92);
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 18, y: 12 });
  const [autoPan, setAutoPan] = useState(false);
  const dragRef = useRef<{
    x: number;
    y: number;
    px: number;
    py: number;
  } | null>(null);
  const hoverPauseRef = useRef(false);

  const showDropNotice = (msg: string) => {
    setDropBanner(msg);
    window.setTimeout(() => {
      setDropBanner((prev) => (prev === msg ? null : prev));
    }, 2200);
  };

  const handleHubDropOnNode = (node: ChainNode | null, hubId: string) => {
    const preset = findHubPreset(hubId);
    if (!preset) return;
    if (node && node.col === 1 && onOverridePartHub) {
      onOverridePartHub(node.id, preset.id);
      showDropNotice(`${node.label} → ${preset.name} (~${preset.tariffPct}%)`);
      return;
    }
    if (onDropHubOnRoute) {
      const role: RouteStopRole =
        node?.col === 3 ? "transit" : node?.col === 4 ? "sell" : "origin";
      onDropHubOnRoute(preset.id, role);
      showDropNotice(`Added ${preset.name} (${role}) to chain`);
    } else if (onOverridePartHub && supplyChain?.components?.[0]) {
      const first = supplyChain.components[0];
      onOverridePartHub(first.id, preset.id);
      showDropNotice(
        `${first.component} → ${preset.name} (~${preset.tariffPct}%)`,
      );
    }
  };

  const { nodes, edges, canvasW, canvasH } = useMemo(() => {
    const colItems: Array<Array<Omit<ChainNode, "x" | "y" | "w" | "h">>> = [
      [],
      [],
      [],
      [],
      [],
    ];
    const links: ChainEdge[] = [];
    const seenMat = new Map<string, string>();
    const seenOrigin = new Map<string, string>();

    const comps = supplyChain?.components ?? [];
    const prodName = supplyChain?.productCategory ?? "Product";

    // Column 0 (Raw Materials) + Column 1 (Sub-Assemblies) + Column 2 (Origins / Assembly Hubs)
    for (const comp of comps) {
      const ov = hubOverrides[comp.id];
      const originId = ov ? ov.hubId : comp.primaryOriginId;
      const originName = ov
        ? ov.hubName
        : comp.primaryOriginName.split("/")[0].trim();
      const tariff = ov ? ov.tariffPct : comp.primaryTariffPct;

      colItems[1].push({
        id: comp.id,
        col: 1,
        label: comp.component,
        sub: `${originName} · ${tariff == null ? "Duty unavailable" : `~${tariff}%`}`,
        tone: ov ? "accent" : "cyan",
        originId,
        question: `Explain sourcing hubs, tariffs, and risks for ${comp.component} in ${prodName}`,
      });

      for (const m of comp.rawMaterials) {
        const key = m.name.toLowerCase() + ":" + m.originId;
        let matId = seenMat.get(key);
        if (!matId) {
          matId = `mat-${seenMat.size}`;
          seenMat.set(key, matId);
          colItems[0].push({
            id: matId,
            col: 0,
            label: m.name,
            sub: `${m.origin} · ${m.riskLevel}`,
            tone:
              m.riskLevel === "high"
                ? "danger"
                : m.riskLevel === "medium"
                  ? "warn"
                  : "neutral",
            originId: m.originId,
            question: `Explain raw material supply risk and alternatives for ${m.name} sourced from ${m.origin}`,
          });
        }
        links.push({
          id: `${matId}->${comp.id}`,
          from: matId,
          to: comp.id,
          color: m.riskLevel === "high" ? "#F87171" : "#38BDF8",
        });
      }

      let origNodeId = seenOrigin.get(originId);
      if (!origNodeId) {
        origNodeId = `orig-${originId}`;
        seenOrigin.set(originId, origNodeId);
        const hubComp = supplyChain?.hubComparisons.find(
          (h) => h.jurisdictionId === originId,
        );
        colItems[2].push({
          id: origNodeId,
          col: 2,
          label: `${originName} (Made)`,
          sub: hubComp
            ? `Score ${hubComp.overallScore}/100 · ~${hubComp.transitDaysToDestination ?? hubComp.transitDaysToUs}d`
            : `Origin · ${tariff == null ? "Duty unavailable" : `~${tariff}% est.`}`,
          tone: "cyan",
          originId,
          question: `What export rules and factory advantages apply to making ${prodName} in ${originName}?`,
        });
      }
      links.push({
        id: `${comp.id}->${origNodeId}`,
        from: comp.id,
        to: origNodeId,
        color: ov ? "#78D5E3" : "#38BDF8",
      });
    }

    // Add route origins / assembly hubs not yet represented
    const routeOrigins = routeStops.filter((s) => s.role === "origin");
    for (const st of routeOrigins) {
      if (!seenOrigin.has(st.id)) {
        const origNodeId = `orig-${st.id}`;
        seenOrigin.set(st.id, origNodeId);
        const name = byId.get(st.id)?.name.split(",")[0] ?? st.id.toUpperCase();
        colItems[2].push({
          id: origNodeId,
          col: 2,
          label: `${name} (Made)`,
          sub: "Active route origin",
          tone: "cyan",
          originId: st.id,
          question: `Explain export controls and transport rules for ${prodName} made in ${name}`,
        });
      }
    }

    // Column 3: Assembly / Transit Hubs (or Direct Corridor node if none)
    const transits = routeStops.filter(
      (s) => s.role === "assemble" || s.role === "transit"
    );
    const transitIds: string[] = [];
    if (transits.length > 0) {
      for (const st of transits) {
        const isAssemble = st.role === "assemble";
        const tId = `${st.role}-${st.id}`;
        transitIds.push(tId);
        const name = byId.get(st.id)?.name.split(",")[0] ?? st.id.toUpperCase();
        const m = metricsById?.get(st.id);
        colItems[3].push({
          id: tId,
          col: 3,
          label: `${name} (${isAssemble ? "Assemble" : "Transit"})`,
          sub: isAssemble
            ? "Sub-assembly & commissioning"
            : m
            ? `${m.totalRules} rules · Bonded hub`
            : "Bonded customs transit",
          tone: "warn",
          originId: st.id,
          question: isAssemble
            ? `Explain component import duties and assembly requirements for ${prodName} in ${name}`
            : `Explain transit and customs screening rules passing through ${name}`,
        });
      }
    } else {
      const directId = "transit-direct";
      transitIds.push(directId);
      colItems[3].push({
        id: directId,
        col: 3,
        label: "Direct Freight Corridor",
        sub: "Ocean / Air carrier screening",
        tone: "warn",
        question: `What international freight safety rules apply on a direct shipment of ${prodName}?`,
      });
    }

    for (const origId of seenOrigin.values()) {
      for (const tId of transitIds) {
        links.push({
          id: `${origId}->${tId}`,
          from: origId,
          to: tId,
          color: "#F59E0B",
        });
      }
    }

    // Column 4: Target Operating / Sell Destinations & Active Rules
    const sells = routeStops.filter((s) => s.role === "use" || s.role === "sell");
    const targetSells = sells;
    for (const st of targetSells) {
      const isUse = st.role === "use";
      const sId = `${st.role}-${st.id}`;
      const name = byId.get(st.id)?.name.split(",")[0] ?? st.id.toUpperCase();
      const m = metricsById?.get(st.id);
      const topRule = m?.rules?.[0];
      colItems[4].push({
        id: sId,
        col: 4,
        label: `${name} (${isUse ? "Use here" : "Sell"})`,
        sub: isUse
          ? "Capital import & operating permits"
          : m
          ? `${m.totalRules} active rules · ${m.incidentsCount} alerts`
          : "Destination retail market",
        tone: "accent",
        originId: st.id,
        question: isUse
          ? `Explain capital equipment import duties and operating permits for ${prodName} in ${name}`
          : `Explain local import and selling rules for ${prodName} in ${name}`,
      });
      for (const tId of transitIds) {
        links.push({
          id: `${tId}->${sId}`,
          from: tId,
          to: sId,
          color: "#78D5E3",
        });
      }
      if (topRule) {
        const rId = `rule-${st.id}-${topRule.id}`;
        colItems[4].push({
          id: rId,
          col: 4,
          label: topRule.title,
          sub: `${topRule.code} · ${name}`,
          tone: "warn",
          originId: st.id,
          question: `Explain ${topRule.title} (${topRule.code}) in ${name} in plain English`,
        });
        links.push({
          id: `${sId}->${rId}`,
          from: sId,
          to: rId,
          color: "#F59E0B",
        });
      }
    }

    // Compute clean swimlane coordinates
    const colW = 248;
    const nodeW = 204;
    const nodeH = 54;
    const rowGap = 18;
    const topPad = 56;
    const leftPad = 24;

    const maxRows = Math.max(2, ...colItems.map((c) => c.length));
    const totalH = topPad + maxRows * (nodeH + rowGap) + 36;
    const totalW = leftPad * 2 + colItems.length * colW;

    const positioned: ChainNode[] = [];
    colItems.forEach((items, colIdx) => {
      const colHeight =
        items.length * nodeH + Math.max(0, items.length - 1) * rowGap;
      const startY =
        topPad + Math.max(0, (totalH - topPad - 24 - colHeight) / 2);
      items.forEach((item, rowIdx) => {
        positioned.push({
          ...item,
          x: leftPad + colIdx * colW,
          y: startY + rowIdx * (nodeH + rowGap),
          w: nodeW,
          h: nodeH,
        });
      });
    });

    return {
      nodes: positioned,
      edges: links,
      canvasW: totalW,
      canvasH: totalH,
    };
  }, [supplyChain, routeStops, byId, metricsById, hubOverrides]);

  const nodeById = useMemo(() => new Map(nodes.map((n) => [n.id, n])), [nodes]);

  // Highlight entire connected upstream + downstream chain when hovering or selecting any node
  const focusId = selectedId || hoveredId;
  const activeChainIds = useMemo(() => {
    if (!focusId) return null;
    const visited = new Set<string>([focusId]);
    // Walk upstream
    const upQueue = [focusId];
    while (upQueue.length > 0) {
      const cur = upQueue.shift()!;
      for (const e of edges) {
        if (e.to === cur && !visited.has(e.from)) {
          visited.add(e.from);
          upQueue.push(e.from);
        }
      }
    }
    // Walk downstream
    const downQueue = [focusId];
    while (downQueue.length > 0) {
      const cur = downQueue.shift()!;
      for (const e of edges) {
        if (e.from === cur && !visited.has(e.to)) {
          visited.add(e.to);
          downQueue.push(e.to);
        }
      }
    }
    return visited;
  }, [focusId, edges]);

  // Optional smooth horizontal auto-scroll tour across huge multi-chains
  useEffect(() => {
    if (!autoPan) return;
    let raf = 0;
    let last = performance.now();
    const tick = (now: number) => {
      const dt = Math.min(0.08, (now - last) / 1000);
      last = now;
      if (!hoverPauseRef.current && !document.hidden) {
        setPan((prev) => {
          const minX = -Math.max(260, canvasW * zoom - 560);
          const nextX = prev.x - 38 * dt;
          return { ...prev, x: nextX < minX ? 28 : nextX };
        });
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [autoPan, canvasW, zoom]);

  const activeNode = selectedId ? (nodeById.get(selectedId) ?? null) : null;

  const parts = nodes.filter((n) => n.col === 1);
  const traced = parts.find((n) => n.id === traceId) ?? parts[0];
  const showTrace = traced && !overview;
  const mapRef = useRef<HTMLDivElement>(null);
  const fitMap = useMemo(
    () => () => {
      const el = mapRef.current;
      if (!el) return;
      const h = Math.max(90, el.clientHeight - 68);
      const scale = Math.max(
        0.2,
        Math.min(1.4, el.clientWidth / canvasW, h / canvasH),
      );
      setZoom(scale);
      setPan({
        x: (el.clientWidth - canvasW * scale) / 2,
        y: (h - canvasH * scale) / 2,
      });
    },
    [canvasW, canvasH],
  );
  useEffect(() => {
    if (!mapRef.current) return;
    const observer = new ResizeObserver(fitMap);
    observer.observe(mapRef.current);
    return () => observer.disconnect();
  }, [fitMap, showTrace]);
  const focusNode = (node: ChainNode) => {
    if (node.col === 1 && onFocusNode) return onFocusNode(node);
    const el = mapRef.current;
    if (!el) return;
    setAutoPan(false);
    setZoom(1.25);
    setPan({
      x: el.clientWidth / 2 - (node.x + node.w / 2) * 1.25,
      y: el.clientHeight / 2 - (node.y + node.h / 2) * 1.25,
    });
  };
  const changeView = () => {
    setOverview((v) => !v);
    setSelectedId(null);
    setHoveredId(null);
    setAutoPan(false);
  };
  if (showTrace) {
    const inputs = nodes.filter(
      (n) =>
        n.col === 0 && edges.some((e) => e.from === n.id && e.to === traced.id),
    );
    const origin = nodes.filter(
      (n) =>
        n.col === 2 && edges.some((e) => e.from === traced.id && e.to === n.id),
    );
    const route = nodes.filter(
      (n) =>
        (n.col >= 3 ||
          (n.col === 2 &&
            routeStops.some(
              (stop) => stop.role === "origin" && stop.id === n.originId,
            ))) &&
        n.id !== "transit-direct" &&
        !n.id.startsWith("rule-"),
    );
    const selected = activeNode ?? traced;
    return (
      <div
        className="h-full flex flex-col overflow-auto overscroll-contain @container rounded-xl border border-sky-100/10 bg-[#071320]/95 text-slate-100"
        onWheel={(e) => e.stopPropagation()}
        onPointerDown={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3 p-3 border-b border-white/10">
          <span className="text-xs text-sky-200">Trace a component</span>
          <button
            type="button"
            className="rounded-lg border border-sky-200/30 px-3 py-2 text-xs hover:bg-sky-300/15"
            onClick={changeView}
          >
            Full map ↗
          </button>
        </div>
        <div className="grid flex-1 @2xl:grid-cols-[minmax(180px,26%)_1fr]">
          <div className="flex overflow-auto @2xl:flex-col gap-1 p-2 bg-white/[.025]">
            {parts.map((part, i) => (
              <button
                type="button"
                key={part.id}
                aria-pressed={part === traced}
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  handleHubDropOnNode(
                    part,
                    e.dataTransfer.getData(SPATIAL_HUB_MIME) ||
                      e.dataTransfer.getData("text/plain"),
                  );
                }}
                onClick={() => {
                  setTraceId(part.id);
                  setSelectedId(null);
                }}
                className="flex gap-2 text-left items-start text-sm rounded-lg p-3 min-w-40 text-slate-300 hover:bg-sky-200/10 aria-pressed:bg-sky-300/15 aria-pressed:text-sky-100"
              >
                <span className="font-mono text-sky-300 text-xs pt-0.5">
                  {String(i + 1).padStart(2, "0")}
                </span>
                {part.label}
              </button>
            ))}
          </div>
          <div className="p-4 min-w-0">
            <h3 className="text-base font-medium mb-1">{traced.label}</h3>
            <p className="text-sm text-slate-400 mb-4">
              {
                supplyChain?.components.find((c) => c.id === traced.id)
                  ?.shareNote
              }
            </p>
            {(
              [
                ["Raw materials", inputs],
                ["Component origin", origin],
                ["Project route", route],
              ] as const
            ).map(([title, group]) => {
              if (!group.length) return null;
              return (
                <section
                  key={String(title)}
                  className="relative ml-1 pl-5 pb-4 border-l border-sky-300/25"
                >
                  <span className="absolute -left-1 top-1 size-2 rounded-full bg-sky-300" />
                  <h4 className="text-xs text-sky-200 mb-2">{String(title)}</h4>
                  <div className="grid gap-2 grid-cols-[repeat(auto-fit,minmax(min(100%,210px),1fr))]">
                    {group.map((n) => (
                      <button
                        type="button"
                        key={n.id}
                        aria-pressed={n.id === selected.id}
                        onClick={() =>
                          setSelectedId(n.id === selectedId ? null : n.id)
                        }
                        className="rounded-xl text-left border border-slate-600/60 px-3 py-2 bg-slate-800/50 hover:border-sky-200 aria-pressed:border-emerald-300"
                      >
                        <span className="block text-sm">{n.label}</span>
                        <span
                          className="text-xs"
                          style={{ color: TONE_STYLE[n.tone].text }}
                        >
                          {n.sub}
                          {n.col === 0 ? " risk" : ""}
                        </span>
                      </button>
                    ))}
                  </div>
                </section>
              );
            })}
            {dropBanner && <p role="status">{dropBanner}</p>}
          </div>
        </div>
        <div className="sticky bottom-0 flex flex-wrap items-center gap-2 p-3 border-t border-white/10 bg-[#0c1c2b] text-xs [&>button]:px-3 [&>button]:py-2 [&>button]:rounded-lg [&>button]:bg-sky-200/10 [&>button:hover]:bg-sky-200/25">
          <span className="flex-1 font-medium min-w-24">{selected.label}</span>
          {selected.col === 1 && onFocusNode && (
            <button type="button" onClick={() => onFocusNode(selected)}>
              Inspect
            </button>
          )}
          {selected.originId && onLocateOrigin && (
            <button
              type="button"
              onClick={() => onLocateOrigin(selected.originId!)}
            >
              Globe
            </button>
          )}
          {onSelectNodeAsk && (
            <button
              type="button"
              onClick={() => onSelectNodeAsk(selected.question)}
            >
              Explain
            </button>
          )}
        </div>
      </div>
    );
  }

  return (
    <div
      ref={mapRef}
      onMouseEnter={() => {
        hoverPauseRef.current = true;
      }}
      onMouseLeave={() => {
        hoverPauseRef.current = false;
      }}
      onWheel={(e) => {
        // Inside 360° VR, let Cmd/Ctrl+scroll bubble to fly forward/backward through 3D depth!
        if (compact && (e.ctrlKey || e.metaKey)) return;
        e.stopPropagation();
        if (e.ctrlKey || e.metaKey || Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
          const factor = Math.exp(-e.deltaY * 0.0014);
          setZoom((z) =>
            Math.max(0.38, Math.min(1.85, Number((z * factor).toFixed(3)))),
          );
        } else {
          setPan((p) => ({ x: p.x - e.deltaX, y: p.y - e.deltaY }));
        }
      }}
      onPointerDown={(e) => {
        if ((e.target as Element | null)?.closest("button, [data-chain-node]"))
          return;
        e.stopPropagation();
        setSelectedId(null);
        dragRef.current = { x: e.clientX, y: e.clientY, px: pan.x, py: pan.y };
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch {
          // Ignore pointer capture errors
        }
      }}
      onPointerMove={(e) => {
        if (!dragRef.current) return;
        e.stopPropagation();
        setPan({
          x: dragRef.current.px + (e.clientX - dragRef.current.x),
          y: dragRef.current.py + (e.clientY - dragRef.current.y),
        });
      }}
      onPointerUp={(e) => {
        if (dragRef.current) {
          e.stopPropagation();
          dragRef.current = null;
        }
      }}
      onDragOver={(e) => {
        e.preventDefault();
        e.dataTransfer.dropEffect = "copy";
        setDropCanvasActive(true);
      }}
      onDragLeave={() => {
        setDropCanvasActive(false);
        setDropTargetId(null);
      }}
      onDrop={(e) => {
        e.preventDefault();
        e.stopPropagation();
        const hubId =
          e.dataTransfer.getData(SPATIAL_HUB_MIME) ||
          e.dataTransfer.getData("text/plain") ||
          "";
        const targetNode = dropTargetId
          ? (nodeById.get(dropTargetId) ?? null)
          : null;
        setDropCanvasActive(false);
        setDropTargetId(null);
        if (hubId) handleHubDropOnNode(targetNode, hubId);
      }}
      className={`relative w-full h-full overflow-hidden bg-[#040A11] select-none cursor-grab active:cursor-grabbing rounded-[10px] transition-shadow ${
        dropCanvasActive ? "ring-2 ring-[#78D5E3]/75" : ""
      }`}
    >
      {/* Subtle 2D Blueprint Grid */}
      <svg className="pointer-events-none absolute inset-0 w-full h-full opacity-25">
        <defs>
          <pattern
            id="multichain-grid"
            width="28"
            height="28"
            patternUnits="userSpaceOnUse"
          >
            <path
              d="M 28 0 L 0 0 0 28"
              fill="none"
              stroke="#38BDF8"
              strokeOpacity="0.24"
              strokeWidth="0.7"
            />
          </pattern>
        </defs>
        <rect width="100%" height="100%" fill="url(#multichain-grid)" />
      </svg>

      {/* Interactive Pannable / Zoomable 2D Multi-Chain SVG */}
      <svg className="w-full h-full block">
        <g
          transform={`translate(${pan.x.toFixed(1)}, ${pan.y.toFixed(1)}) scale(${zoom})`}
        >
          {/* Column Swimlane Headers */}
          {COL_HEADERS.map((hdr, idx) => (
            <g key={hdr} transform={`translate(${24 + idx * 248}, 18)`}>
              <rect
                width={204}
                height={24}
                rx={6}
                fill="rgba(8, 17, 24, 0.85)"
                stroke="rgba(148, 197, 232, 0.2)"
              />
              <text
                x={102}
                y={16}
                textAnchor="middle"
                fill="#7DD3FC"
                fontSize={11}
                fontWeight={600}
              >
                {hdr}
              </text>
            </g>
          ))}

          {/* Curved Bezier Multi-Chain Flow Edges */}
          {edges.map((e) => {
            const a = nodeById.get(e.from);
            const b = nodeById.get(e.to);
            if (!a || !b) return null;
            const sameCol = a.col === b.col;
            const x1 = sameCol ? a.x + a.w / 2 : a.x + a.w;
            const y1 = sameCol ? a.y + a.h : a.y + a.h / 2;
            const x2 = sameCol ? b.x + b.w / 2 : b.x;
            const y2 = sameCol ? b.y : b.y + b.h / 2;
            const cx = (x1 + x2) / 2;
            const d = sameCol
              ? `M ${x1} ${y1} L ${x2} ${y2}`
              : `M ${x1} ${y1} C ${cx} ${y1}, ${cx} ${y2}, ${x2} ${y2}`;
            const lit =
              !activeChainIds ||
              (activeChainIds.has(e.from) && activeChainIds.has(e.to));
            return (
              <path
                key={e.id}
                d={d}
                fill="none"
                stroke={e.color}
                strokeWidth={lit ? 2 : 1.2}
                strokeOpacity={lit ? 0.85 : 0.14}
              />
            );
          })}

          {/* Interactive Chain Nodes */}
          {nodes.map((n) => {
            const st = TONE_STYLE[n.tone];
            const isSel = selectedId === n.id;
            const isDrop = dropTargetId === n.id;
            const lit = !activeChainIds || activeChainIds.has(n.id);
            return (
              <g
                key={n.id}
                data-chain-node="true"
                role="button"
                tabIndex={0}
                aria-label={n.label}
                aria-pressed={isSel}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    e.stopPropagation();
                    setSelectedId(n.id);
                  }
                }}
                transform={`translate(${n.x}, ${n.y})`}
                opacity={lit ? 1 : 0.24}
                className="cursor-pointer"
                onPointerDown={(ev) => ev.stopPropagation()}
                onMouseEnter={() => setHoveredId(n.id)}
                onMouseLeave={() =>
                  setHoveredId((prev) => (prev === n.id ? null : prev))
                }
                onDragOver={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  setDropTargetId(n.id);
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  const hubId =
                    e.dataTransfer.getData(SPATIAL_HUB_MIME) ||
                    e.dataTransfer.getData("text/plain") ||
                    "";
                  setDropCanvasActive(false);
                  setDropTargetId(null);
                  if (hubId) handleHubDropOnNode(n, hubId);
                }}
                onClick={(ev) => {
                  ev.stopPropagation();
                  if (selectedId === n.id) {
                    focusNode(n);
                  } else {
                    setSelectedId(n.id);
                  }
                }}
              >
                <title>
                  {n.label} · {n.sub}
                </title>
                <rect
                  width={n.w}
                  height={n.h}
                  rx={9}
                  fill={isDrop ? "rgba(120, 213, 227, 0.22)" : st.bg}
                  stroke={isDrop || isSel ? "#78D5E3" : st.border}
                  strokeWidth={isDrop || isSel ? 2.2 : 1.2}
                />
                <circle cx={14} cy={19} r={4} fill={st.dot} />
                <text
                  x={26}
                  y={22}
                  fill={st.text}
                  fontSize={12}
                  fontWeight={600}
                >
                  {n.label.length > 22 ? `${n.label.slice(0, 21)}...` : n.label}
                </text>
                <text
                  x={14}
                  y={41}
                  fill="#90A8BC"
                  fontSize={10}
                  fontFamily="JetBrains Mono, monospace"
                >
                  {n.sub.length > 28 ? `${n.sub.slice(0, 27)}...` : n.sub}
                </text>
              </g>
            );
          })}
        </g>
      </svg>

      {dropBanner && (
        <div className="pointer-events-none absolute top-2.5 left-1/2 -translate-x-1/2 rounded-[8px] border border-[#78D5E3]/60 bg-[#0B1017]/95 px-3 py-1 text-[11px] font-semibold text-[#78D5E3] shadow-lg fade-slide-in">
          {dropBanner}
        </div>
      )}

      {/* Bottom Floating Mini Controls & Selected Node Action Strip */}
      <div className="absolute bottom-2.5 left-2.5 right-2.5 flex flex-wrap items-center justify-between gap-2 pointer-events-none">
        <div className="pointer-events-auto flex items-center gap-1 rounded-[8px] spatial-glass px-2 py-1">
          {traced && (
            <button
              type="button"
              onClick={changeView}
              className="text-xs text-sky-200 p-2"
            >
              ← Trace
            </button>
          )}
          <button
            type="button"
            onClick={() => setAutoPan((v) => !v)}
            className={`px-2 py-0.5 rounded-[5px] text-[10px] font-semibold inline-flex items-center gap-1 cursor-pointer ${
              autoPan
                ? "bg-[#78D5E3]/18 text-[#78D5E3]"
                : "text-[#90A8BC] hover:text-[#EBF4FA]"
            }`}
          >
            {autoPan ? <Pause size={10} /> : <Play size={10} />}
            <span>Auto pan</span>
          </button>
          <button
            type="button"
            aria-label="Reset 2D chain view"
            onClick={() => {
              setAutoPan(false);
              setSelectedId(null);
              fitMap();
            }}
            className="h-6 w-6 rounded-[5px] text-[#90A8BC] hover:text-[#EBF4FA] flex items-center justify-center cursor-pointer"
          >
            <RotateCcw size={11} />
          </button>
          <span className="font-mono-code text-[10px] text-[#7DD3FC] px-1">
            {nodes.length} nodes · {edges.length} links
          </span>
        </div>

        {activeNode && (
          <div className="pointer-events-auto flex items-center gap-1.5 rounded-[8px] spatial-glass px-2.5 py-1 fade-slide-in">
            <span className="text-[11px] font-semibold text-[#EBF4FA] truncate max-w-[160px]">
              {activeNode.label}
            </span>
            {
              <button
                type="button"
                onClick={() => focusNode(activeNode)}
                className="px-2 py-0.5 rounded-[5px] border border-[#78D5E3]/55 bg-[#78D5E3]/16 text-[#78D5E3] text-[10px] font-semibold inline-flex items-center gap-1 cursor-pointer"
              >
                <Maximize2 size={10} />
                <span>Focus</span>
              </button>
            }
            {activeNode.originId && onLocateOrigin && (
              <button
                type="button"
                onClick={() => onLocateOrigin(activeNode.originId!)}
                className="px-2 py-0.5 rounded-[5px] border border-[#38BDF8]/45 bg-[#0C2A3E] text-[#BAE6FD] text-[10px] font-semibold cursor-pointer"
              >
                Globe
              </button>
            )}
            {onSelectNodeAsk && (
              <button
                type="button"
                onClick={() => onSelectNodeAsk(activeNode.question)}
                className="px-2 py-0.5 rounded-[5px] border border-[#78D5E3]/45 bg-[#78D5E3]/14 text-[#78D5E3] text-[10px] font-semibold cursor-pointer"
              >
                Explain
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
