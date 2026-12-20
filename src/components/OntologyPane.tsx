import { useMemo, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import {
  Bar,
  BarChart,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  ArrowRight,
  Award,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Cpu,
  ExternalLink,
  FileArchive,
  Globe2,
  Layers,
  Network,
  RefreshCw,
  Scale,
  Search,
  Sparkles,
  X,
} from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { ReviewQueueItem } from "../../server/types.js";

export interface PlaceTreeStatuteSummary {
  id: string;
  title: string;
  kind: string;
  sourceUrl: string;
  publisher: string;
  effectiveDate: string | null;
}

export interface PlaceTreeNode {
  id: string;
  code: string;
  name: string;
  level: string;
  region: string;
  parentId: string | null;
  statuteCount: number;
  inheritedStatuteCount: number;
  tariffSchedule: string | null;
  statutes: PlaceTreeStatuteSummary[];
  children: PlaceTreeNode[];
}

interface Hs6BridgeResponse {
  totalMatchingHs6: number;
  byDestination: Array<{ destinationId: string; hs6Count: number; laneCount: number }>;
  items: Array<{
    hs6Code: string;
    description: string;
    destinations: Array<{
      destinationId: string;
      minRatePct: number;
      maxRatePct: number;
      hasFta: boolean;
      ftaPrograms: string[];
      sampleCitation: string;
      sampleUrl: string;
      layers: Array<{
        originId: string;
        dutyLayer: string;
        ratePct: number;
        ftaProgram: string | null;
        citation: string;
      }>;
    }>;
  }>;
}

export interface OntologyData {
  schema: {
    id: string;
    name: string;
    title: string;
    version: string;
    effectiveVersion: string;
    description: string;
    classes: Array<{ name: string; description: string }>;
    relations: Array<{ name: string; domain: string; range: string }>;
  };
  candidates: ReviewQueueItem[];
  promotedConcepts: ReviewQueueItem[];
  modularSummary?: {
    coreSchemaVersion: string;
    geographies: Array<{ jurisdictionId: string; count: number }>;
    domainPacks: Array<{ domain: string; label: string; count: number }>;
    autoPromotedCount: number;
    manualPromotedCount: number;
    pendingCount: number;
    jurisdictionHierarchy?: Array<{
      parentId: string;
      parentName: string;
      children: string[];
    }>;
    bridgedHs6Count?: number;
    activeTariffLanesCount?: number;
    tariffByDestination?: Array<{ destinationId: string; hs6Count: number; laneCount: number }>;
    placeTree?: PlaceTreeNode[];
  };
  graphStats: {
    provisioned: boolean;
    vertexCounts: Record<string, number>;
    totalVertices: number;
  };
  storedFilesCount: number;
  officialSources: Array<{
    id: string;
    jurisdictionId: string;
    title: string;
    url: string;
  }>;
}

interface OntologyPaneProps {
  data: OntologyData | null;
  onRefresh: () => Promise<void>;
}

type PrefetchItem = {
  sourceId: string;
  fetchProvider: string;
  fileId: string | null;
  standardsDetected: string[];
  candidatesStaged: string[];
  ingested: boolean;
  status?: string;
};

interface VisualNode {
  id: string;
  label: string;
  role: string;
  x: number;
  y: number;
  color: string;
  statKey?: string;
  neighbors: string[];
}

const GRAPH_NODES: VisualNode[] = [
  {
    id: "Jurisdiction",
    label: "Markets",
    role: "Countries, states, and cities nested upward (City → State → Country → Bloc) so local routes inherit parent rules automatically.",
    x: 84,
    y: 52,
    color: "#38bdf8",
    statKey: "Jurisdiction",
    neighbors: ["LegalInstrument", "ComplianceRequirement", "TariffRule"],
  },
  {
    id: "LegalInstrument",
    label: "Laws & Bills",
    role: "Active laws, safety notices, and upcoming bills.",
    x: 248,
    y: 44,
    color: "#34d399",
    statKey: "LegalInstrument",
    neighbors: ["Jurisdiction", "ComplianceRequirement"],
  },
  {
    id: "ComplianceRequirement",
    label: "Rules",
    role: "Concrete checks triggered by dates and sales channels.",
    x: 416,
    y: 52,
    color: "#fbbf24",
    neighbors: ["LegalInstrument", "CertificationStandard", "EvidenceSource"],
  },
  {
    id: "Product",
    label: "Products",
    role: "Items you check, like e-bikes, batteries, and chips.",
    x: 84,
    y: 162,
    color: "#a78bfa",
    neighbors: ["Component", "ComplianceRequirement"],
  },
  {
    id: "Component",
    label: "Components",
    role: "Inner parts and HS6 customs codes bridged directly to duties and safety rules.",
    x: 248,
    y: 170,
    color: "#f472b6",
    neighbors: ["Product", "CertificationStandard", "TariffRule"],
  },
  {
    id: "TariffRule",
    label: "Duties",
    role: "Stacked base duties, surcharges, and FTA rules linked to customs codes and markets.",
    x: 584,
    y: 170,
    color: "#fb923c",
    statKey: "TariffRule",
    neighbors: ["Component", "Jurisdiction"],
  },
  {
    id: "CertificationStandard",
    label: "Standards",
    role: "Safety labs, marks, and export permits.",
    x: 416,
    y: 162,
    color: "#10b981",
    statKey: "CertificationStandard",
    neighbors: ["ComplianceRequirement", "Component", "EvidenceSource"],
  },
  {
    id: "EvidenceSource",
    label: "Proofs",
    role: "Cited government feeds and attached certificates.",
    x: 584,
    y: 66,
    color: "#60a5fa",
    statKey: "AppCertificate",
    neighbors: ["ComplianceRequirement", "CertificationStandard"],
  },
];

const GRAPH_EDGES: Array<{ from: string; to: string; label: string }> = [
  { from: "LegalInstrument", to: "Jurisdiction", label: "applies to" },
  { from: "LegalInstrument", to: "ComplianceRequirement", label: "defines" },
  { from: "Product", to: "Component", label: "contains" },
  { from: "Product", to: "ComplianceRequirement", label: "triggers" },
  { from: "Component", to: "TariffRule", label: "hs6 tariff" },
  { from: "TariffRule", to: "Jurisdiction", label: "enforced in" },
  { from: "ComplianceRequirement", to: "CertificationStandard", label: "requires" },
  { from: "ComplianceRequirement", to: "EvidenceSource", label: "verified by" },
];

const FRIENDLY_COUNTS: Record<string, { label: string; color: string }> = {
  LegalInstrument: { label: "Laws & Rules", color: "#34d399" },
  Jurisdiction: { label: "Markets", color: "#38bdf8" },
  CertificationStandard: { label: "Standards", color: "#10b981" },
  AppBiEvent: { label: "Activity Events", color: "#60a5fa" },
  AppSession: { label: "Saved Chats", color: "#a78bfa" },
  AppMessage: { label: "Chat Messages", color: "#818cf8" },
  AppReviewItem: { label: "Review Items", color: "#fbbf24" },
  AppResearchRun: { label: "Checks Run", color: "#2dd4bf" },
  AppCertificate: { label: "Certificates", color: "#f472b6" },
};

export function OntologyPane({ data, onRefresh }: OntologyPaneProps) {
  const [prefetchReport, setPrefetchReport] = useState<PrefetchItem[] | null>(
    null
  );
  const [selectedNodeId, setSelectedNodeId] = useState<string>("LegalInstrument");
  const [explorerTab, setExplorerTab] = useState<"tree" | "hs6">("tree");
  const [selectedPlaceId, setSelectedPlaceId] = useState<string>("nyc");
  const [expandedParents, setExpandedParents] = useState<Record<string, boolean>>({
    us: true,
    nys: true,
    eu: true,
    uk: false,
    ca_country: false,
  });
  const [hsQuery, setHsQuery] = useState<string>("");
  const [hsDest, setHsDest] = useState<string>("all");
  const [expandedHs6, setExpandedHs6] = useState<string | null>(null);

  const hs6Query = useQuery<Hs6BridgeResponse>({
    queryKey: ["ontology-hs6-bridges", hsQuery.trim(), hsDest],
    enabled: Boolean(data) && explorerTab === "hs6",
    queryFn: async () => {
      const sp = new URLSearchParams();
      if (hsQuery.trim()) sp.set("q", hsQuery.trim());
      if (hsDest !== "all") sp.set("dest", hsDest);
      sp.set("limit", "24");
      const res = await fetch(`/api/ontology/hs6-bridges?${sp.toString()}`);
      if (!res.ok) throw new Error(`HS6 directory failed (${res.status})`);
      return (await res.json()) as Hs6BridgeResponse;
    },
    staleTime: 30_000,
  });

  const placeIndex = useMemo(() => {
    const map = new Map<string, PlaceTreeNode>();
    const walk = (nodes: PlaceTreeNode[]) => {
      for (const n of nodes) {
        map.set(n.id.toLowerCase(), n);
        if (n.children.length > 0) walk(n.children);
      }
    };
    walk(data?.modularSummary?.placeTree ?? []);
    return map;
  }, [data?.modularSummary?.placeTree]);

  const selectedPlaceNode = useMemo(() => {
    return (
      placeIndex.get(selectedPlaceId.toLowerCase()) ??
      data?.modularSummary?.placeTree?.[0] ??
      null
    );
  }, [placeIndex, selectedPlaceId, data?.modularSummary?.placeTree]);

  const selectedPlaceChain = useMemo(() => {
    const chain: PlaceTreeNode[] = [];
    let cur = selectedPlaceNode;
    const seen = new Set<string>();
    while (cur && !seen.has(cur.id.toLowerCase())) {
      chain.push(cur);
      seen.add(cur.id.toLowerCase());
      cur = cur.parentId ? placeIndex.get(cur.parentId.toLowerCase()) ?? null : null;
    }
    return chain;
  }, [selectedPlaceNode, placeIndex]);

  const toggleParent = (id: string) => {
    setExpandedParents((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const prefetchMutation = useMutation({
    mutationFn: async () => {
      const adminToken = typeof window !== "undefined" ? sessionStorage.getItem("grc_admin_token") : null;
      const res = await fetch("/api/pipeline/prefetch", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(adminToken ? { "x-admin-token": adminToken } : {}),
        },
        body: JSON.stringify({}),
      });
      if (!res.ok) {
        const err = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(err.error || `Prefetch request rejected (${res.status})`);
      }
      return (await res.json()) as { results?: PrefetchItem[] };
    },
    onSuccess: async (json) => {
      setPrefetchReport(json.results ?? null);
      await onRefresh();
    },
  });

  const promoteMutation = useMutation({
    mutationFn: async (id: string) => {
      const adminToken = typeof window !== "undefined" ? sessionStorage.getItem("grc_admin_token") : null;
      const res = await fetch(`/api/ontology/promote/${id}`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(adminToken ? { "x-admin-token": adminToken } : {}),
        },
        body: JSON.stringify({ note: "Promoted from Knowledge Graph" }),
      });
      if (!res.ok) {
        const err = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(err.error || `Promotion rejected (${res.status})`);
      }
    },
    onSuccess: async () => {
      await onRefresh();
    },
  });

  const breakdownChartData = useMemo(() => {
    if (!data) return [];
    return Object.entries(data.graphStats.vertexCounts)
      .map(([rawKey, count]) => ({
        key: rawKey,
        label: FRIENDLY_COUNTS[rawKey]?.label ?? rawKey,
        count,
        color: FRIENDLY_COUNTS[rawKey]?.color ?? "#34d399",
      }))
      .sort((a, b) => b.count - a.count);
  }, [data]);

  const activeNode = useMemo(
    () =>
      GRAPH_NODES.find((n) => n.id === selectedNodeId) ?? GRAPH_NODES[0],
    [selectedNodeId]
  );

  if (!data) {
    return (
      <Card>
        <CardContent className="p-6 text-sm text-zinc-400">
          Loading knowledge graph & live sources...
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="grid gap-4">
      {/* Compact single-row hero with non-wrapping Sync button */}
      <Card>
        <CardContent className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="grid gap-1 min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-base font-semibold text-zinc-100">
                Compliance Knowledge Graph
              </h3>
              <Badge variant="success">
                v{data.schema.effectiveVersion}
              </Badge>
            </div>
            <p className="text-xs text-zinc-400">
              Visual map linking markets, products, safety standards, and live official feeds.
            </p>
          </div>

          <Button
            variant="emerald"
            size="sm"
            disabled={prefetchMutation.isPending}
            onClick={() => prefetchMutation.mutate()}
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${
                prefetchMutation.isPending ? "animate-spin" : ""
              }`}
            />
            <span>
              {prefetchMutation.isPending ? "Syncing Feeds..." : "Sync Official Feeds"}
            </span>
          </Button>
        </CardContent>
      </Card>

      {/* 4 clean visual KPI tiles */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
        <Card>
          <CardContent className="p-3.5 flex items-center justify-between">
            <div>
              <p className="text-[11px] text-zinc-400">Graph Nodes</p>
              <p className="text-xl font-bold text-emerald-400 mt-0.5">
                {data.graphStats.totalVertices}
              </p>
            </div>
            <Network className="h-4 w-4 text-emerald-400" />
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-3.5 flex items-center justify-between">
            <div>
              <p className="text-[11px] text-zinc-400">Archived Snapshots</p>
              <p className="text-xl font-bold text-sky-400 mt-0.5">
                {data.storedFilesCount}
              </p>
            </div>
            <FileArchive className="h-4 w-4 text-sky-400" />
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-3.5 flex items-center justify-between">
            <div>
              <p className="text-[11px] text-zinc-400">Promoted Ideas</p>
              <p className="text-xl font-bold text-zinc-100 mt-0.5">
                {data.promotedConcepts.length}
              </p>
            </div>
            <Sparkles className="h-4 w-4 text-purple-400" />
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-3.5 flex items-center justify-between">
            <div>
              <p className="text-[11px] text-zinc-400">Pending Review</p>
              <p className="text-xl font-bold text-amber-400 mt-0.5">
                {data.candidates.length}
              </p>
            </div>
            <Layers className="h-4 w-4 text-amber-400" />
          </CardContent>
        </Card>
      </div>

      {/* Live Feed Sync Result Pills */}
      {prefetchReport && (
        <Card className="border-emerald-500/30 bg-emerald-500/5">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 text-emerald-400" />
              <span>Latest Feed Sync</span>
            </CardTitle>
          </CardHeader>
          <CardContent className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {prefetchReport.map((item) => (
              <div
                key={item.sourceId}
                className="flex items-center justify-between gap-2 rounded-xl border border-zinc-800 bg-zinc-950/70 px-3 py-2"
              >
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-zinc-100 truncate">
                    {item.sourceId}
                  </div>
                  <div className="text-[11px] text-zinc-400 truncate">
                    {item.standardsDetected.length > 0
                      ? item.standardsDetected.join(", ")
                      : "Feed checked"}
                  </div>
                </div>
                <Badge variant={item.ingested ? "success" : "warning"}>
                  {item.ingested ? "Updated" : item.status ?? "Checked"}
                </Badge>
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      {/* Interactive Visual Node-Edge Graph + Layered Detail Card */}
      <Card>
        <CardHeader className="pb-2">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <CardTitle className="text-sm flex items-center gap-2">
              <Globe2 className="h-4 w-4 text-sky-400" />
              <span>How Rules Connect (Click Any Node)</span>
            </CardTitle>
            <Badge variant="outline">Interactive Map</Badge>
          </div>
        </CardHeader>
        <CardContent className="grid gap-3">
          <div className="rounded-xl border border-zinc-800 bg-zinc-950/90 p-2 overflow-x-auto">
            <svg
              viewBox="0 0 676 220"
              className="w-full min-w-[500px] h-[195px] select-none"
              role="img"
              aria-label="Visual compliance knowledge graph"
            >
              <defs>
                <marker
                  id="graph-arrow"
                  viewBox="0 0 10 10"
                  refX="8"
                  refY="5"
                  markerWidth="5"
                  markerHeight="5"
                  orient="auto-start-reverse"
                >
                  <path d="M 0 1 L 10 5 L 0 9 z" fill="#52525b" />
                </marker>
                <marker
                  id="graph-arrow-active"
                  viewBox="0 0 10 10"
                  refX="8"
                  refY="5"
                  markerWidth="5"
                  markerHeight="5"
                  orient="auto-start-reverse"
                >
                  <path d="M 0 1 L 10 5 L 0 9 z" fill="#34d399" />
                </marker>
              </defs>

              {GRAPH_EDGES.map((edge) => {
                const a = GRAPH_NODES.find((n) => n.id === edge.from)!;
                const b = GRAPH_NODES.find((n) => n.id === edge.to)!;
                const highlighted =
                  selectedNodeId === a.id || selectedNodeId === b.id;
                const isTariffToMarket =
                  edge.from === "TariffRule" && edge.to === "Jurisdiction";
                const pathD = isTariffToMarket
                  ? `M ${a.x} ${a.y + 18} C ${a.x} 214, ${b.x - 10} 214, ${b.x - 10} ${b.y + 18}`
                  : `M ${a.x} ${a.y} Q ${(a.x + b.x) / 2} ${(a.y + b.y) / 2 - 12} ${b.x} ${b.y}`;
                const labelX = isTariffToMarket ? 334 : (a.x + b.x) / 2;
                const labelY = isTariffToMarket ? 211 : (a.y + b.y) / 2 - 8;
                return (
                  <g key={`${edge.from}-${edge.to}`}>
                    <path
                      d={pathD}
                      fill="none"
                      stroke={highlighted ? "#34d399" : "#3f3f46"}
                      strokeWidth={highlighted ? 2 : 1.2}
                      strokeOpacity={highlighted ? 0.9 : 0.65}
                      markerEnd={
                        highlighted
                          ? "url(#graph-arrow-active)"
                          : "url(#graph-arrow)"
                      }
                    />
                    {highlighted && (
                      <g>
                        <rect
                          x={labelX - 30}
                          y={labelY - 8}
                          width={60}
                          height={13}
                          rx={4}
                          fill="#09090b"
                          fillOpacity={0.92}
                        />
                        <text
                          x={labelX}
                          y={labelY + 1.5}
                          textAnchor="middle"
                          fontSize="9"
                          fill="#a7f3d0"
                          fontWeight={600}
                        >
                          {edge.label}
                        </text>
                      </g>
                    )}
                  </g>
                );
              })}

              {GRAPH_NODES.map((node) => {
                const isSelected = node.id === selectedNodeId;
                const isNeighbor = activeNode.neighbors.includes(node.id);
                const rawCount =
                  node.id === "TariffRule"
                    ? data.modularSummary?.activeTariffLanesCount ||
                      data.graphStats.vertexCounts.TariffRule ||
                      0
                    : node.statKey
                    ? data.graphStats.vertexCounts[node.statKey]
                    : undefined;
                const compactCount =
                  rawCount === undefined
                    ? undefined
                    : rawCount >= 1000
                    ? `${(rawCount / 1000).toFixed(1)}k`
                    : String(rawCount);
                return (
                  <g
                    key={node.id}
                    transform={`translate(${node.x}, ${node.y})`}
                    onClick={() => setSelectedNodeId(node.id)}
                    className="cursor-pointer"
                  >
                    {isSelected && (
                      <rect
                        x={-64}
                        y={-22}
                        width={128}
                        height={44}
                        rx={12}
                        fill="none"
                        stroke={node.color}
                        strokeOpacity={0.5}
                        strokeWidth={2}
                      />
                    )}
                    <rect
                      x={-60}
                      y={-18}
                      width={120}
                      height={36}
                      rx={10}
                      fill={isSelected ? "#18181b" : "#09090b"}
                      stroke={
                        isSelected
                          ? node.color
                          : isNeighbor
                          ? "#71717a"
                          : "#27272a"
                      }
                      strokeWidth={isSelected ? 1.8 : 1.1}
                    />
                    <circle cx={-45} cy={0} r={4.5} fill={node.color} />
                    <text
                      x={-35}
                      y={3.5}
                      fontSize="11"
                      fontWeight={600}
                      fill="#f4f4f5"
                    >
                      {node.label}
                    </text>
                    {compactCount !== undefined && (
                      <text
                        x={52}
                        y={3.5}
                        textAnchor="end"
                        fontSize="10"
                        fontWeight={700}
                        fill={node.color}
                      >
                        {compactCount}
                      </text>
                    )}
                  </g>
                );
              })}
            </svg>
          </div>

          {/* Layered detail card for clicked node */}
          <div className="rounded-xl border border-zinc-800 bg-zinc-950/75 p-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div className="grid gap-1">
              <div className="flex items-center gap-2">
                <span
                  className="h-2.5 w-2.5 rounded-full"
                  style={{ backgroundColor: activeNode.color }}
                />
                <strong className="text-sm text-zinc-100">
                  {activeNode.label}
                </strong>
                {activeNode.statKey && (
                  <Badge variant="secondary">
                    {(activeNode.id === "TariffRule"
                      ? data.modularSummary?.activeTariffLanesCount ||
                        data.graphStats.vertexCounts.TariffRule ||
                        0
                      : data.graphStats.vertexCounts[activeNode.statKey] ?? 0
                    ).toLocaleString()}{" "}
                    saved
                  </Badge>
                )}
              </div>
              <p className="text-xs text-zinc-400">{activeNode.role}</p>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] text-zinc-500">Linked to:</span>
              {activeNode.neighbors.map((nId) => {
                const target = GRAPH_NODES.find((n) => n.id === nId);
                if (!target) return null;
                return (
                  <Button
                    key={nId}
                    variant="outline"
                    size="xs"
                    onClick={() => setSelectedNodeId(nId)}
                  >
                    <span>{target.label}</span>
                    <ArrowRight className="h-3 w-3 text-emerald-400" />
                  </Button>
                );
              })}
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Horizontal Recharts Bar Chart replacing raw database label chips */}
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm flex items-center gap-2">
            <Scale className="h-4 w-4 text-emerald-400" />
            <span>Saved Records by Category</span>
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="h-[250px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={breakdownChartData}
                layout="vertical"
                margin={{ top: 4, right: 20, left: 10, bottom: 4 }}
              >
                <XAxis
                  type="number"
                  allowDecimals={false}
                  tick={{ fill: "#71717a", fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  type="category"
                  dataKey="label"
                  width={108}
                  tick={{ fill: "#e4e4e7", fontSize: 11.5 }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  cursor={{ fill: "rgba(255,255,255,0.04)" }}
                  itemStyle={{ color: "#f4f4f5" }}
                  labelStyle={{ color: "#34d399", fontWeight: 600 }}
                  contentStyle={{
                    backgroundColor: "#09090b",
                    border: "1px solid #27272a",
                    borderRadius: 10,
                    fontSize: 12,
                    color: "#f4f4f5",
                  }}
                />
                <Bar dataKey="count" radius={[0, 6, 6, 0]} maxBarSize={20}>
                  {breakdownChartData.map((entry) => (
                    <Cell key={entry.key} fill={entry.color} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </CardContent>
      </Card>

      {/* Modular Ontology Architecture: Core Schema + Geography Modules + Domain Packs */}
      {data.modularSummary && (
        <Card>
          <CardHeader className="pb-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <CardTitle className="text-sm flex items-center gap-2">
                <Layers className="h-4 w-4 text-sky-400" />
                <span>Modular Living Ontology (Geography &amp; Domain Packs)</span>
              </CardTitle>
              <div className="flex flex-wrap items-center gap-1.5">
                <Badge variant="success">
                  {data.modularSummary.autoPromotedCount} auto-promoted
                </Badge>
                <Badge variant="secondary">
                  {data.modularSummary.manualPromotedCount} reviewed
                </Badge>
                <Badge variant={data.modularSummary.pendingCount > 0 ? "warning" : "secondary"}>
                  {data.modularSummary.pendingCount} pending
                </Badge>
              </div>
            </div>
          </CardHeader>
          <CardContent className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
            <div className="rounded-xl border border-zinc-800 bg-zinc-950/75 p-3 grid gap-2">
              <div className="flex items-center gap-1.5 font-semibold text-zinc-200">
                <Globe2 className="h-3.5 w-3.5 text-sky-400" />
                <span>Geography Modules</span>
              </div>
              {data.modularSummary.geographies.length === 0 ? (
                <span className="text-zinc-500">No new geography extensions staged yet.</span>
              ) : (
                <div className="flex flex-wrap gap-1.5">
                  {data.modularSummary.geographies.slice(0, 10).map((g) => (
                    <Badge key={g.jurisdictionId} variant="secondary">
                      {g.jurisdictionId.toUpperCase()} · {g.count}
                    </Badge>
                  ))}
                </div>
              )}
            </div>
            <div className="rounded-xl border border-zinc-800 bg-zinc-950/75 p-3 grid gap-2">
              <div className="flex items-center gap-1.5 font-semibold text-zinc-200">
                <Sparkles className="h-3.5 w-3.5 text-emerald-400" />
                <span>Domain Rule Packs</span>
              </div>
              {data.modularSummary.domainPacks.length === 0 ? (
                <span className="text-zinc-500">Core v{data.modularSummary.coreSchemaVersion} baseline active.</span>
              ) : (
                <div className="flex flex-wrap gap-1.5">
                  {data.modularSummary.domainPacks.map((pack) => (
                    <Badge key={pack.domain} variant="outline">
                      {pack.label} · {pack.count}
                    </Badge>
                  ))}
                </div>
              )}
            </div>
            {(data.modularSummary.jurisdictionHierarchy?.length ||
              data.modularSummary.placeTree?.length ||
              (data.modularSummary.bridgedHs6Count ?? 0) > 0) && (
              <div className="md:col-span-2 rounded-xl border border-zinc-800 bg-zinc-950/75 p-3.5 grid gap-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 font-semibold text-zinc-200">
                    <Network className="h-3.5 w-3.5 text-amber-400" />
                    <span>Interactive Place Tree &amp; Customs Code Bridges</span>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setExplorerTab("tree")}
                      className={`px-2.5 py-1 rounded-lg border text-[11px] font-medium transition-colors ${
                        explorerTab === "tree"
                          ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/40"
                          : "bg-zinc-900 text-zinc-400 border-zinc-800 hover:text-zinc-200"
                      }`}
                    >
                      Place Tree
                    </button>
                    <button
                      type="button"
                      onClick={() => setExplorerTab("hs6")}
                      className={`px-2.5 py-1 rounded-lg border text-[11px] font-medium transition-colors ${
                        explorerTab === "hs6"
                          ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/40"
                          : "bg-zinc-900 text-zinc-400 border-zinc-800 hover:text-zinc-200"
                      }`}
                    >
                      Customs Codes{" "}
                      {(data.modularSummary.bridgedHs6Count ?? 0) > 0
                        ? `(${data.modularSummary.bridgedHs6Count!.toLocaleString()})`
                        : ""}
                    </button>
                  </div>
                </div>

                {explorerTab === "tree" ? (
                  <div className="grid grid-cols-1 lg:grid-cols-12 gap-3">
                    <div className="lg:col-span-5 rounded-lg border border-zinc-800/80 bg-zinc-900/50 p-2 grid gap-1 max-h-[340px] overflow-y-auto content-start">
                      {(data.modularSummary.placeTree ?? []).map((root) => {
                        const renderNode = (node: PlaceTreeNode, depth: number) => {
                          const hasKids = node.children.length > 0;
                          const isExpanded = Boolean(expandedParents[node.id.toLowerCase()]);
                          const isActive = selectedPlaceNode?.id === node.id;
                          const totalLaws = node.statuteCount + node.inheritedStatuteCount;
                          return (
                            <div key={node.id} className="grid gap-0.5">
                              <div
                                className="flex items-center gap-1"
                                style={{ paddingLeft: `${depth * 14}px` }}
                              >
                                {hasKids ? (
                                  <button
                                    type="button"
                                    aria-label={isExpanded ? `Collapse ${node.name}` : `Expand ${node.name}`}
                                    onClick={() => toggleParent(node.id.toLowerCase())}
                                    className="p-0.5 rounded text-zinc-500 hover:text-zinc-200"
                                  >
                                    {isExpanded ? (
                                      <ChevronDown className="h-3.5 w-3.5" />
                                    ) : (
                                      <ChevronRight className="h-3.5 w-3.5" />
                                    )}
                                  </button>
                                ) : (
                                  <span className="w-4 shrink-0" />
                                )}
                                <button
                                  type="button"
                                  onClick={() => setSelectedPlaceId(node.id)}
                                  className={`flex-1 min-w-0 flex items-center justify-between gap-2 px-2 py-1 rounded-md border text-left transition-colors ${
                                    isActive
                                      ? "bg-emerald-500/15 text-emerald-200 border-emerald-500/40"
                                      : "bg-transparent text-zinc-300 border-transparent hover:bg-zinc-800/70"
                                  }`}
                                >
                                  <span className="flex items-center gap-1.5 min-w-0">
                                    <span className="text-[10px] font-bold tracking-wide text-zinc-400 shrink-0">
                                      {node.code}
                                    </span>
                                    <span className="truncate text-[11.5px]">
                                      {node.name.split(",")[0]}
                                    </span>
                                  </span>
                                  <span className="flex items-center gap-1 shrink-0">
                                    {node.tariffSchedule && (
                                      <span
                                        title={node.tariffSchedule}
                                        className="h-1.5 w-1.5 rounded-full bg-amber-400"
                                      />
                                    )}
                                    <span className="text-[10px] text-zinc-400">
                                      {totalLaws}
                                    </span>
                                  </span>
                                </button>
                              </div>
                              {hasKids && isExpanded && (
                                <div className="grid gap-0.5">
                                  {node.children.map((child) => renderNode(child, depth + 1))}
                                </div>
                              )}
                            </div>
                          );
                        };
                        return renderNode(root, 0);
                      })}
                    </div>

                    <div className="lg:col-span-7 rounded-lg border border-zinc-800/80 bg-zinc-900/40 p-3 grid gap-2.5 content-start max-h-[340px] overflow-y-auto">
                      {selectedPlaceNode ? (
                        <>
                          <div className="grid gap-1.5">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="flex items-center gap-2">
                                <Badge variant="secondary">{selectedPlaceNode.code}</Badge>
                                <strong className="text-sm text-zinc-100">
                                  {selectedPlaceNode.name}
                                </strong>
                              </div>
                              {selectedPlaceNode.tariffSchedule ? (
                                <Badge variant="warning">
                                  {selectedPlaceNode.tariffSchedule}
                                </Badge>
                              ) : (
                                <Badge variant="outline">
                                  No bulk tariff schedule yet
                                </Badge>
                              )}
                            </div>

                            {selectedPlaceChain.length > 1 && (
                              <div className="flex flex-wrap items-center gap-1 text-[11px] text-zinc-400">
                                <span>Inherits:</span>
                                {selectedPlaceChain.map((c, idx) => (
                                  <span key={c.id} className="inline-flex items-center gap-1">
                                    {idx > 0 && <ArrowRight className="h-3 w-3 text-zinc-600" />}
                                    <button
                                      type="button"
                                      onClick={() => setSelectedPlaceId(c.id)}
                                      className={`hover:underline ${
                                        idx === 0 ? "text-emerald-300 font-medium" : "text-zinc-300"
                                      }`}
                                    >
                                      {c.name.split(",")[0]}
                                    </button>
                                  </span>
                                ))}
                              </div>
                            )}
                          </div>

                          <div className="grid gap-2">
                            {selectedPlaceChain.map((node, chainIdx) =>
                              node.statutes.length > 0 ? (
                                <div key={node.id} className="grid gap-1.5">
                                  <div className="text-[10.5px] font-semibold uppercase tracking-wider text-zinc-500">
                                    {chainIdx === 0
                                      ? `Direct laws (${node.statutes.length})`
                                      : `Inherited from ${node.name.split(",")[0]} (${node.statutes.length})`}
                                  </div>
                                  {node.statutes.map((st) => (
                                    <a
                                      key={st.id}
                                      href={st.sourceUrl}
                                      target="_blank"
                                      rel="noreferrer"
                                      className="group rounded-md border border-zinc-800/90 bg-zinc-950/70 px-2.5 py-2 flex items-start justify-between gap-2 hover:border-emerald-500/40 transition-colors"
                                    >
                                      <div className="min-w-0 grid gap-0.5">
                                        <span className="text-[11.5px] font-medium text-zinc-200 group-hover:text-emerald-300 leading-snug">
                                          {st.title}
                                        </span>
                                        <span className="text-[10.5px] text-zinc-500">
                                          {st.publisher}
                                          {st.effectiveDate ? ` · Effective ${st.effectiveDate}` : ""}
                                        </span>
                                      </div>
                                      <ExternalLink className="h-3.5 w-3.5 text-zinc-500 group-hover:text-emerald-400 shrink-0 mt-0.5" />
                                    </a>
                                  ))}
                                </div>
                              ) : null
                            )}
                            {selectedPlaceChain.every((n) => n.statutes.length === 0) && (
                              <p className="text-xs text-zinc-500">
                                No baseline statutes recorded for this market yet.
                              </p>
                            )}
                          </div>
                        </>
                      ) : (
                        <p className="text-xs text-zinc-500">
                          Select a market on the left to inspect its inherited laws and tariff schedule.
                        </p>
                      )}
                    </div>
                  </div>
                ) : (
                  <div className="grid gap-2.5">
                    <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                      <div className="relative flex-1 min-w-0">
                        <Search className="h-3.5 w-3.5 text-zinc-500 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <input
                          type="text"
                          value={hsQuery}
                          onChange={(e) => setHsQuery(e.target.value)}
                          placeholder="Search HS6 code or product (e.g. 8507, solar, robot, drone)..."
                          className="w-full rounded-lg border border-zinc-800 bg-zinc-900 pl-8 pr-3 py-1.5 text-xs text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-emerald-500/50"
                        />
                      </div>
                      <div className="flex flex-wrap items-center gap-1">
                        {[
                          { id: "all", label: "All" },
                          { id: "us", label: "US" },
                          { id: "eu", label: "EU" },
                          { id: "uk", label: "UK" },
                          { id: "in", label: "IN" },
                        ].map((d) => {
                          const stat = data.modularSummary?.tariffByDestination?.find(
                            (s) => s.destinationId === d.id
                          );
                          const active = hsDest === d.id;
                          return (
                            <button
                              key={d.id}
                              type="button"
                              onClick={() => setHsDest(d.id)}
                              className={`px-2 py-1 rounded-md border text-[11px] font-medium transition-colors ${
                                active
                                  ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/40"
                                  : "bg-zinc-900 text-zinc-400 border-zinc-800 hover:text-zinc-200"
                              }`}
                            >
                              {d.label}
                              {stat ? ` · ${stat.hs6Count.toLocaleString()}` : ""}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {hs6Query.isLoading ? (
                      <p className="text-xs text-zinc-400 py-2">Loading bridged customs codes...</p>
                    ) : hs6Query.isError ? (
                      <p className="text-xs text-rose-400 py-2">
                        Could not load customs codes right now. Try refreshing in a moment.
                      </p>
                    ) : (hs6Query.data?.items.length ?? 0) === 0 ? (
                      <p className="text-xs text-zinc-500 py-2">
                        No matching customs codes found for this filter.
                      </p>
                    ) : (
                      <div className="grid gap-1.5 max-h-[340px] overflow-y-auto pr-0.5">
                        <div className="text-[10.5px] text-zinc-500">
                          Showing {hs6Query.data!.items.length} of{" "}
                          {hs6Query.data!.totalMatchingHs6.toLocaleString()} matching HS6 codes
                          (multi-market matches shown first).
                        </div>
                        {hs6Query.data!.items.map((item) => {
                          const isOpen = expandedHs6 === item.hs6Code;
                          return (
                            <div
                              key={item.hs6Code}
                              className="rounded-lg border border-zinc-800 bg-zinc-900/50 overflow-hidden"
                            >
                              <button
                                type="button"
                                onClick={() =>
                                  setExpandedHs6(isOpen ? null : item.hs6Code)
                                }
                                className="w-full px-3 py-2 flex flex-wrap sm:flex-nowrap items-center justify-between gap-2 text-left hover:bg-zinc-800/40 transition-colors"
                              >
                                <div className="flex items-center gap-2 min-w-0 flex-1">
                                  {isOpen ? (
                                    <ChevronDown className="h-3.5 w-3.5 text-zinc-400 shrink-0" />
                                  ) : (
                                    <ChevronRight className="h-3.5 w-3.5 text-zinc-500 shrink-0" />
                                  )}
                                  <Badge variant="secondary" className="font-mono shrink-0">
                                    {item.hs6Code}
                                  </Badge>
                                  <span className="text-[11.5px] text-zinc-200 truncate">
                                    {item.description}
                                  </span>
                                </div>
                                <div className="flex flex-wrap items-center gap-1 shrink-0">
                                  {item.destinations.map((dest) => (
                                    <span
                                      key={dest.destinationId}
                                      className="inline-flex items-center gap-1 rounded-md border border-zinc-700/80 bg-zinc-950/80 px-1.5 py-0.5 text-[10.5px] text-zinc-200"
                                    >
                                      <span className="font-semibold text-zinc-400">
                                        {dest.destinationId.toUpperCase()}
                                      </span>
                                      <span className="text-emerald-300 font-medium">
                                        {dest.minRatePct === dest.maxRatePct
                                          ? `${dest.maxRatePct}%`
                                          : `${dest.minRatePct}–${dest.maxRatePct}%`}
                                      </span>
                                      {dest.hasFta && (
                                        <span className="text-[9px] text-sky-300 font-semibold">
                                          FTA
                                        </span>
                                      )}
                                    </span>
                                  ))}
                                </div>
                              </button>

                              {isOpen && (
                                <div className="border-t border-zinc-800 bg-zinc-950/70 p-2.5 grid gap-2">
                                  {item.destinations.map((dest) => (
                                    <div
                                      key={dest.destinationId}
                                      className="rounded-md border border-zinc-800/80 bg-zinc-900/40 p-2 grid gap-1.5"
                                    >
                                      <div className="flex flex-wrap items-center justify-between gap-2">
                                        <div className="flex items-center gap-1.5">
                                          <strong className="text-[11.5px] text-zinc-100">
                                            {dest.destinationId.toUpperCase()} import schedule
                                          </strong>
                                          {dest.ftaPrograms.length > 0 && (
                                            <Badge variant="outline">
                                              {dest.ftaPrograms.slice(0, 2).join(", ")}
                                            </Badge>
                                          )}
                                        </div>
                                        {dest.sampleUrl && (
                                          <a
                                            href={dest.sampleUrl}
                                            target="_blank"
                                            rel="noreferrer"
                                            className="inline-flex items-center gap-1 text-[10.5px] text-emerald-400 hover:underline"
                                          >
                                            <span>Official source</span>
                                            <ExternalLink className="h-3 w-3" />
                                          </a>
                                        )}
                                      </div>
                                      <div className="grid gap-1">
                                        {dest.layers.map((layer, lIdx) => (
                                          <div
                                            key={`${dest.destinationId}-${lIdx}`}
                                            className="flex flex-wrap items-center justify-between gap-2 text-[10.5px] text-zinc-400"
                                          >
                                            <span className="truncate">
                                              <span className="text-zinc-300 font-medium">
                                                {layer.dutyLayer === "MFN_BASE"
                                                  ? "Base MFN"
                                                  : layer.dutyLayer === "FTA_PREF"
                                                  ? `FTA (${layer.ftaProgram ?? layer.originId.toUpperCase()})`
                                                  : layer.dutyLayer === "SECTION_301"
                                                  ? "Section 301"
                                                  : "Surcharge / AD-CVD"}
                                              </span>
                                              {` · ${layer.originId.toUpperCase()}`}
                                            </span>
                                            <span className="font-mono text-zinc-200 font-semibold">
                                              {layer.ratePct}%
                                            </span>
                                          </div>
                                        ))}
                                      </div>
                                    </div>
                                  ))}
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* Staged Candidate Concepts (clean action cards only when present or compact empty badge) */}
      <Card>
        <CardHeader className="pb-2">
          <div className="flex items-center justify-between gap-2">
            <CardTitle className="text-sm flex items-center gap-2">
              <Award className="h-4 w-4 text-amber-400" />
              <span>Discovered New Concepts</span>
            </CardTitle>
            <Badge variant={data.candidates.length > 0 ? "warning" : "secondary"}>
              {data.candidates.length} staged
            </Badge>
          </div>
        </CardHeader>
        <CardContent className="grid gap-2">
          {data.candidates.length === 0 ? (
            <div className="flex items-center justify-between gap-2 text-xs text-zinc-400">
              <span>All live discoveries are up to date with version {data.schema.effectiveVersion}.</span>
              <Cpu className="h-4 w-4 text-zinc-500 shrink-0" />
            </div>
          ) : (
            data.candidates.map((cand) => (
              <div
                key={cand.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-zinc-800 bg-zinc-950/75 p-3"
              >
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-medium text-zinc-100">
                    {cand.title}
                  </div>
                  <div className="text-xs text-zinc-400 mt-0.5">
                    Market: {cand.jurisdictionId}
                  </div>
                </div>
                <Button
                  variant="emerald"
                  size="sm"
                  disabled={promoteMutation.isPending}
                  onClick={() => promoteMutation.mutate(cand.id)}
                >
                  <span>Promote to v1.{data.promotedConcepts.length + 1}</span>
                </Button>
              </div>
            ))
          )}

          {data.promotedConcepts.length > 0 && (
            <div className="flex flex-wrap gap-1.5 pt-1">
              {data.promotedConcepts.map((p) => (
                <Badge key={p.id} variant="success">
                  {String(
                    (p.payload as { conceptName?: string }).conceptName ?? p.title
                  )}
                  {p.reviewerRole === "auto_verified_gate" ? " · Auto-Verified" : ""}
                </Badge>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
