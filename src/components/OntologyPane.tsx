import { useMemo, useState } from "react";
import { useMutation } from "@tanstack/react-query";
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
  Cpu,
  FileArchive,
  Globe2,
  Layers,
  Network,
  RefreshCw,
  Scale,
  Sparkles,
  X,
} from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { ReviewQueueItem } from "../../server/types.js";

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
    label: "Duties & HS6",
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
              (data.modularSummary.bridgedHs6Count ?? 0) > 0) && (
              <div className="md:col-span-2 rounded-xl border border-zinc-800 bg-zinc-950/75 p-3 grid gap-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 font-semibold text-zinc-200">
                    <Network className="h-3.5 w-3.5 text-amber-400" />
                    <span>Place-Tree Inheritance &amp; Customs Bridges</span>
                  </div>
                  {(data.modularSummary.bridgedHs6Count ?? 0) > 0 && (
                    <Badge variant="success">
                      {data.modularSummary.bridgedHs6Count!.toLocaleString()} HS6 customs codes bridged
                    </Badge>
                  )}
                </div>
                {data.modularSummary.jurisdictionHierarchy &&
                  data.modularSummary.jurisdictionHierarchy.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {data.modularSummary.jurisdictionHierarchy.map((ladder) => (
                        <Badge key={ladder.parentId} variant="outline">
                          {ladder.parentId.toUpperCase()} ← {ladder.children.join(", ")}
                        </Badge>
                      ))}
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
