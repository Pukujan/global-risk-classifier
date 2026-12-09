import { useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowUpRight,
  CalendarClock,
  CheckCircle2,
  ChevronDown,
  ChevronsUpDown,
  ExternalLink,
  FileCheck2,
  Globe2,
  RefreshCw,
  Search,
  ShieldAlert,
  Sparkles,
  XCircle,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import { Progress } from "@/components/ui/progress";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { MarketAssessmentReport } from "../../server/types.js";
import type { DetailTab } from "./MarketDetailSheet.js";

interface OpenableMarketTableProps {
  reports: MarketAssessmentReport[];
  productModel?: string;
  onOpenDetail: (report: MarketAssessmentReport, tab?: DetailTab) => void;
  onRefresh: (jurisdictionId: string) => void;
  onAttachCertificate: (params: {
    standard: string;
    modelNumber: string;
    filename: string;
  }) => Promise<void>;
}

type StatusFilter = "all" | "ready" | "needs_evidence" | "research_preview" | "safety_alert";

const STATUS_CFG: Record<
  MarketAssessmentReport["status"],
  {
    label: string;
    variant: "success" | "warning" | "info" | "danger";
    barClass: string;
  }
> = {
  ready: { label: "Ready", variant: "success", barClass: "bg-emerald-400" },
  needs_evidence: {
    label: "Needs proof",
    variant: "warning",
    barClass: "bg-amber-400",
  },
  needs_review: {
    label: "Needs info",
    variant: "warning",
    barClass: "bg-amber-400",
  },
  research_preview: {
    label: "Preview",
    variant: "info",
    barClass: "bg-sky-400",
  },
  safety_alert: {
    label: "Alert",
    variant: "danger",
    barClass: "bg-red-400",
  },
};

function StatusIcon({ status }: { status: MarketAssessmentReport["status"] }) {
  if (status === "ready") {
    return <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />;
  }
  if (status === "safety_alert") {
    return <ShieldAlert className="h-4 w-4 text-red-400 shrink-0" />;
  }
  if (status === "research_preview") {
    return <Globe2 className="h-4 w-4 text-sky-400 shrink-0" />;
  }
  return <AlertTriangle className="h-4 w-4 text-amber-400 shrink-0" />;
}

function ExpandableRow({
  report,
  expanded,
  productModel,
  onToggleExpand,
  onOpenDetail,
  onRefresh,
  onAttachCertificate,
}: {
  report: MarketAssessmentReport;
  expanded: boolean;
  productModel?: string;
  onToggleExpand: () => void;
  onOpenDetail: (report: MarketAssessmentReport, tab?: DetailTab) => void;
  onRefresh: (jurisdictionId: string) => void;
  onAttachCertificate: (params: {
    standard: string;
    modelNumber: string;
    filename: string;
  }) => Promise<void>;
}) {
  const [innerTab, setInnerTab] = useState<"rules" | "timeline" | "fix">(
    report.status === "needs_evidence" ? "fix" : "rules"
  );
  const [openWhyIds, setOpenWhyIds] = useState<Record<string, boolean>>({});
  const [quickModel, setQuickModel] = useState(productModel ?? "BAT-X100");
  const [busyStd, setBusyStd] = useState<string | null>(null);

  const cfg = STATUS_CFG[report.status];
  const scorePct =
    report.status === "safety_alert"
      ? 15
      : !report.readinessScore || report.readinessScore.total === 0
      ? 45
      : Math.round(
          (report.readinessScore.passed / report.readinessScore.total) * 100
        );

  const missingCodes = Array.from(
    new Set(
      report.activeChecks
        .filter((c) => c.outcome !== "pass" && c.requiredStandardCode)
        .map((c) => c.requiredStandardCode!)
    )
  );

  const handleQuickAttach = async (stdCode: string) => {
    if (!quickModel.trim()) return;
    setBusyStd(stdCode);
    try {
      await onAttachCertificate({
        standard: stdCode,
        modelNumber: quickModel.trim(),
        filename: `${stdCode.toLowerCase().replace(/\s+/g, "-")}-${quickModel.trim()}.pdf`,
      });
    } finally {
      setBusyStd(null);
    }
  };

  return (
    <Collapsible
      open={expanded}
      onOpenChange={onToggleExpand}
      className="rounded-2xl border border-zinc-800/90 bg-zinc-900/70 overflow-hidden transition-colors hover:border-zinc-700"
    >
      {/* Clean Single-Scan Row Header */}
      <div className="p-3 sm:px-4 grid grid-cols-1 md:grid-cols-[minmax(0,1.4fr)_140px_minmax(0,1fr)_auto] items-center gap-3">
        {/* 1. Status + Market */}
        <CollapsibleTrigger asChild>
          <button
            type="button"
            className="flex items-center gap-3 text-left min-w-0 cursor-pointer"
          >
            <StatusIcon status={report.status} />
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="font-semibold text-sm text-zinc-100 truncate">
                  {report.jurisdictionName}
                </span>
                <Badge variant={cfg.variant}>{cfg.label}</Badge>
              </div>
              <div className="text-[11px] text-zinc-400 truncate mt-0.5">
                {report.jurisdictionChain.join(" › ")} · {report.upcomingProposals.length} upcoming
              </div>
            </div>
          </button>
        </CollapsibleTrigger>

        {/* 2. Readiness Visual Bar */}
        <div className="flex items-center gap-2">
          <Progress value={scorePct} className="h-2 flex-1" indicatorClassName={cfg.barClass} />
          <span className="text-xs font-semibold text-zinc-200 w-10 text-right">
            {report.readinessScore
              ? `${report.readinessScore.passed}/${report.readinessScore.total}`
              : `${scorePct}%`}
          </span>
        </div>

        {/* 3. Required Proof Chips */}
        <div className="flex flex-wrap items-center gap-1.5 min-w-0">
          {missingCodes.length > 0 ? (
            missingCodes.map((code) => (
              <Badge key={code} variant="warning">
                {code}
              </Badge>
            ))
          ) : report.status === "ready" ? (
            <Badge variant="success">No hold</Badge>
          ) : (
            <Badge variant="secondary">Review source</Badge>
          )}
        </div>

        {/* 4. Quick Action Buttons + Open Chevron */}
        <div className="flex items-center justify-end gap-1.5 shrink-0">
          {missingCodes.length > 0 && (
            <Button
              type="button"
              variant="emerald"
              size="xs"
              onClick={() => {
                if (!expanded) onToggleExpand();
                setInnerTab("fix");
              }}
            >
              <FileCheck2 className="h-3.5 w-3.5" />
              <span>Fix</span>
            </Button>
          )}
          <Button
            type="button"
            variant="outline"
            size="xs"
            onClick={() => onOpenDetail(report, "overview")}
          >
            <span>Page</span>
            <ArrowUpRight className="h-3 w-3" />
          </Button>
          <CollapsibleTrigger asChild>
            <Button
              type="button"
              variant="secondary"
              size="xs"
              aria-label={`Toggle details for ${report.jurisdictionName}`}
            >
              <span>{expanded ? "Hide" : "Open"}</span>
              <ChevronDown
                className={`h-3.5 w-3.5 transition-transform duration-200 ${
                  expanded ? "rotate-180" : ""
                }`}
              />
            </Button>
          </CollapsibleTrigger>
        </div>
      </div>

      {/* Smooth Openable Inline Dropdown Drawer */}
      <CollapsibleContent className="border-t border-zinc-800/80 bg-zinc-950/70 px-3 sm:px-4 py-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <Tabs
            value={innerTab}
            onValueChange={(v) => setInnerTab(v as "rules" | "timeline" | "fix")}
          >
            <TabsList>
              <TabsTrigger value="rules">
                Rules ({report.activeChecks.length})
              </TabsTrigger>
              <TabsTrigger value="timeline">
                Timeline ({report.timeline.length})
              </TabsTrigger>
              <TabsTrigger value="fix">
                Quick Fix ({missingCodes.length})
              </TabsTrigger>
            </TabsList>
          </Tabs>

          <Button
            type="button"
            variant="ghost"
            size="xs"
            onClick={() => onRefresh(report.jurisdictionId)}
          >
            <RefreshCw className="h-3 w-3" />
            <span>Re-check live</span>
          </Button>
        </div>

        {innerTab === "rules" && (
          <div className="grid gap-2">
            {report.activeChecks.length === 0 ? (
              <div className="rounded-xl border border-zinc-800 bg-zinc-900/60 px-3 py-2.5 text-xs text-zinc-400">
                No active holds on today's date — check Official Sources below.
              </div>
            ) : (
              report.activeChecks.map((chk) => {
                const passed = chk.outcome === "pass";
                const confPct = chk.jevVerdict
                  ? Math.round(chk.jevVerdict.confidence * 100)
                  : null;
                const whyOpen = Boolean(openWhyIds[chk.id]);
                return (
                  <div
                    key={chk.id}
                    className="rounded-xl border border-zinc-800/90 bg-zinc-900/70 p-3 grid gap-2"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        {passed ? (
                          <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
                        ) : (
                          <XCircle className="h-4 w-4 text-amber-400 shrink-0" />
                        )}
                        <span className="text-xs sm:text-sm font-medium text-zinc-100">
                          {chk.title}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        {confPct !== null && (
                          <Badge variant="info">
                            <Sparkles className="h-3 w-3" />
                            <span>AI {confPct}%</span>
                          </Badge>
                        )}
                        <Button
                          type="button"
                          variant="ghost"
                          size="xs"
                          onClick={() =>
                            setOpenWhyIds((p) => ({
                              ...p,
                              [chk.id]: !p[chk.id],
                            }))
                          }
                        >
                          <span>Why?</span>
                          <ChevronDown
                            className={`h-3 w-3 transition-transform ${
                              whyOpen ? "rotate-180" : ""
                            }`}
                          />
                        </Button>
                        <Button type="button" variant="outline" size="xs" asChild>
                          <a
                            href={chk.sourceUrl}
                            target="_blank"
                            rel="noreferrer"
                          >
                            <span>Source</span>
                            <ExternalLink className="h-3 w-3" />
                          </a>
                        </Button>
                      </div>
                    </div>

                    {whyOpen && (
                      <div className="rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-2 text-xs text-zinc-300">
                        {chk.reason}
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        )}

        {innerTab === "timeline" && (
          <div className="grid gap-2">
            {report.timeline.length === 0 ? (
              <div className="rounded-xl border border-zinc-800 bg-zinc-900/60 px-3 py-2.5 text-xs text-zinc-400">
                No dated proposals recorded yet.
              </div>
            ) : (
              report.timeline.map((item) => {
                const pending = item.kind === "pending_bill";
                const alert = item.kind === "safety_alert";
                return (
                  <div
                    key={item.id}
                    className="rounded-xl border border-zinc-800/90 bg-zinc-900/70 px-3 py-2.5 flex flex-wrap items-center justify-between gap-2"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <CalendarClock className="h-3.5 w-3.5 text-sky-400 shrink-0" />
                      <span className="text-xs font-medium text-zinc-100 truncate">
                        {item.title}
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <Badge
                        variant={
                          alert ? "danger" : pending ? "warning" : "success"
                        }
                      >
                        {pending
                          ? "Upcoming bill"
                          : item.effectiveDate ?? "Active now"}
                      </Badge>
                      <Button type="button" variant="outline" size="xs" asChild>
                        <a href={item.sourceUrl} target="_blank" rel="noreferrer">
                          <span>Source</span>
                          <ExternalLink className="h-3 w-3" />
                        </a>
                      </Button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        )}

        {innerTab === "fix" && (
          <div className="rounded-xl border border-zinc-800/90 bg-zinc-900/70 p-3 flex flex-wrap items-center justify-between gap-3">
            {missingCodes.length === 0 ? (
              <div className="flex items-center gap-2 text-xs text-emerald-300">
                <CheckCircle2 className="h-4 w-4" />
                <span>No missing proof for this market.</span>
              </div>
            ) : (
              <>
                <div className="flex items-center gap-2">
                  <span className="text-xs text-zinc-400">Model #:</span>
                  <input
                    value={quickModel}
                    onChange={(e) => setQuickModel(e.target.value)}
                    className="h-8 w-32 rounded-lg border border-zinc-700 bg-zinc-950 px-2.5 text-xs text-zinc-100"
                    aria-label="Model number for quick proof"
                  />
                </div>
                <div className="flex flex-wrap gap-2">
                  {missingCodes.map((code) => (
                    <Button
                      key={code}
                      type="button"
                      variant="emerald"
                      size="xs"
                      disabled={busyStd === code}
                      onClick={() => handleQuickAttach(code)}
                    >
                      <FileCheck2 className="h-3.5 w-3.5" />
                      <span>
                        {busyStd === code ? "Saving..." : `Attach ${code}`}
                      </span>
                    </Button>
                  ))}
                </div>
              </>
            )}
          </div>
        )}
      </CollapsibleContent>
    </Collapsible>
  );
}

export function OpenableMarketTable({
  reports,
  productModel,
  onOpenDetail,
  onRefresh,
  onAttachCertificate,
}: OpenableMarketTableProps) {
  const [filter, setFilter] = useState<StatusFilter>("all");
  const [search, setSearch] = useState("");
  const [expandedMap, setExpandedMap] = useState<Record<string, boolean>>({});

  const counts = useMemo(
    () => ({
      all: reports.length,
      ready: reports.filter((r) => r.status === "ready").length,
      needs: reports.filter(
        (r) => r.status === "needs_evidence" || r.status === "needs_review"
      ).length,
      preview: reports.filter((r) => r.status === "research_preview").length,
      alert: reports.filter((r) => r.status === "safety_alert").length,
    }),
    [reports]
  );

  const visibleReports = useMemo(() => {
    const q = search.trim().toLowerCase();
    return reports.filter((r) => {
      if (filter === "ready" && r.status !== "ready") return false;
      if (
        filter === "needs_evidence" &&
        r.status !== "needs_evidence" &&
        r.status !== "needs_review"
      ) {
        return false;
      }
      if (filter === "research_preview" && r.status !== "research_preview") {
        return false;
      }
      if (filter === "safety_alert" && r.status !== "safety_alert") {
        return false;
      }
      if (!q) return true;
      return (
        r.jurisdictionName.toLowerCase().includes(q) ||
        r.jurisdictionChain.join(" ").toLowerCase().includes(q)
      );
    });
  }, [reports, filter, search]);

  const anyExpanded = visibleReports.some((r) => expandedMap[r.jurisdictionId]);

  const toggleAll = () => {
    const next: Record<string, boolean> = {};
    for (const r of visibleReports) {
      next[r.jurisdictionId] = !anyExpanded;
    }
    setExpandedMap((prev) => ({ ...prev, ...next }));
  };

  if (reports.length === 0) {
    return (
      <Card>
        <CardContent className="p-6 text-center text-sm text-zinc-400">
          Run a product check to populate your openable market table.
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="grid gap-3">
      {/* Top Filter & Search Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <Button
            type="button"
            size="xs"
            variant={filter === "all" ? "emerald" : "secondary"}
            onClick={() => setFilter("all")}
          >
            All ({counts.all})
          </Button>
          <Button
            type="button"
            size="xs"
            variant={filter === "ready" ? "emerald" : "secondary"}
            onClick={() => setFilter("ready")}
          >
            Ready ({counts.ready})
          </Button>
          <Button
            type="button"
            size="xs"
            variant={filter === "needs_evidence" ? "emerald" : "secondary"}
            onClick={() => setFilter("needs_evidence")}
          >
            Missing Proof ({counts.needs})
          </Button>
          <Button
            type="button"
            size="xs"
            variant={filter === "research_preview" ? "emerald" : "secondary"}
            onClick={() => setFilter("research_preview")}
          >
            Preview ({counts.preview})
          </Button>
          {counts.alert > 0 && (
            <Button
              type="button"
              size="xs"
              variant={filter === "safety_alert" ? "destructive" : "secondary"}
              onClick={() => setFilter("safety_alert")}
            >
              Alerts ({counts.alert})
            </Button>
          )}
        </div>

        <div className="flex items-center gap-2 flex-1 sm:flex-initial justify-end">
          <div className="relative flex-1 sm:w-48">
            <Search className="h-3.5 w-3.5 text-zinc-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter market..."
              aria-label="Filter markets in table"
              className="h-8 w-full rounded-lg border border-zinc-800 bg-zinc-950 pl-8 pr-2.5 text-xs text-zinc-100 outline-none focus:border-emerald-500/60"
            />
          </div>
          <Button type="button" variant="outline" size="xs" onClick={toggleAll}>
            <ChevronsUpDown className="h-3.5 w-3.5" />
            <span>{anyExpanded ? "Collapse" : "Expand all"}</span>
          </Button>
        </div>
      </div>

      {/* Column Header Hint on Desktop */}
      <div className="hidden md:grid grid-cols-[minmax(0,1.4fr)_140px_minmax(0,1fr)_auto] gap-3 px-4 text-[11px] font-medium uppercase tracking-wider text-zinc-500">
        <span>Market & Status</span>
        <span>Readiness</span>
        <span>Required Proof</span>
        <span className="text-right pr-2">Actions</span>
      </div>

      {/* Expandable Rows */}
      <div className="grid gap-2">
        {visibleReports.map((rep) => (
          <ExpandableRow
            key={rep.jurisdictionId}
            report={rep}
            expanded={Boolean(expandedMap[rep.jurisdictionId])}
            productModel={productModel}
            onToggleExpand={() =>
              setExpandedMap((prev) => ({
                ...prev,
                [rep.jurisdictionId]: !prev[rep.jurisdictionId],
              }))
            }
            onOpenDetail={onOpenDetail}
            onRefresh={onRefresh}
            onAttachCertificate={onAttachCertificate}
          />
        ))}
      </div>
    </div>
  );
}
