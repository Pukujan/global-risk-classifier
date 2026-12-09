import { useEffect, useMemo, useState } from "react";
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
  AlertTriangle,
  ArrowLeft,
  CalendarClock,
  CheckCircle2,
  ExternalLink,
  FileCheck2,
  Globe2,
  RefreshCw,
  ShieldAlert,
  Sparkles,
  XCircle,
} from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import type { MarketAssessmentReport } from "../../server/types.js";

export type DetailTab = "overview" | "rules" | "timeline" | "attach";

interface MarketDetailSheetProps {
  open: boolean;
  report: MarketAssessmentReport | null;
  productModel?: string;
  initialTab?: DetailTab;
  onClose: () => void;
  onRefresh: (jurisdictionId: string) => void;
  onAttachCertificate: (params: {
    standard: string;
    modelNumber: string;
    filename: string;
  }) => Promise<void>;
}

const STATUS_BADGE: Record<
  MarketAssessmentReport["status"],
  {
    label: string;
    variant: "success" | "warning" | "info" | "danger";
  }
> = {
  ready: { label: "Ready to sell", variant: "success" },
  needs_evidence: { label: "Missing proof", variant: "warning" },
  needs_review: { label: "Needs details", variant: "warning" },
  research_preview: { label: "Early preview", variant: "info" },
  safety_alert: { label: "Safety alert", variant: "danger" },
};

const QUICK_STANDARDS = [
  "UL 2271",
  "UL 2849",
  "UN 38.3",
  "CE-EU-2023-1542",
  "FR-EPR-TRIMAN",
  "CCC",
  "KC 62133-2",
  "PSE",
  "ECAS",
  "SASO-SABER",
  "BIS-ECCN-LICENSE",
  "EU-DUALUSE-2021-821",
];

export function MarketDetailSheet({
  open,
  report,
  productModel,
  initialTab = "overview",
  onClose,
  onRefresh,
  onAttachCertificate,
}: MarketDetailSheetProps) {
  const [tab, setTab] = useState<DetailTab>(initialTab);
  const [std, setStd] = useState("UL 2271");
  const [modelNum, setModelNum] = useState(productModel ?? "BAT-X100");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab, report?.jurisdictionId, open]);

  useEffect(() => {
    if (!report) return;
    const required = report.activeChecks.find((c) => c.requiredStandardCode)
      ?.requiredStandardCode;
    if (required) setStd(required);
    if (productModel) setModelNum(productModel);
  }, [report, productModel]);

  const breakdownData = useMemo(() => {
    if (!report) return [];
    const passed = report.activeChecks.filter((c) => c.outcome === "pass").length;
    const action = report.activeChecks.filter((c) => c.outcome !== "pass").length;
    const upcoming = report.upcomingProposals.length;
    const alerts = report.safetyAlerts.length;
    return [
      { label: "Passed", count: passed, color: "#34d399" },
      { label: "Needs Action", count: action, color: "#fbbf24" },
      { label: "Pending Bills", count: upcoming, color: "#38bdf8" },
      { label: "Alerts", count: alerts, color: "#f87171" },
    ];
  }, [report]);

  if (!report) return null;

  const badge = STATUS_BADGE[report.status];
  const passedCount = report.activeChecks.filter((c) => c.outcome === "pass").length;
  const actionCount = report.activeChecks.filter((c) => c.outcome !== "pass").length;
  const readinessPct =
    report.status === "safety_alert"
      ? 15
      : !report.readinessScore || report.readinessScore.total === 0
      ? 45
      : Math.round(
          (report.readinessScore.passed / report.readinessScore.total) * 100
        );

  // Merge market-suggested standards cleanly at top of 1-click chips
  const marketSuggestedStandards = Array.from(
    new Set([
      ...report.activeChecks
        .map((c) => c.requiredStandardCode)
        .filter((x): x is string => Boolean(x)),
      ...QUICK_STANDARDS,
    ])
  ).slice(0, 12);

  const handleAttach = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!std.trim() || !modelNum.trim()) return;
    setBusy(true);
    try {
      await onAttachCertificate({
        standard: std.trim(),
        modelNumber: modelNum.trim(),
        filename: `${std.replace(/\s+/g, "-").toLowerCase()}-${modelNum}.pdf`,
      });
      setTab("overview");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent className="max-w-3xl">
        <DialogHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <Button variant="ghost" size="xs" onClick={onClose}>
                <ArrowLeft className="h-3.5 w-3.5" />
                <span>Back</span>
              </Button>
              <span className="text-xs text-zinc-500 truncate">
                {report.jurisdictionChain.join(" › ")} · {report.asOfDate}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <Badge variant={badge.variant}>{badge.label}</Badge>
              <Button
                variant="secondary"
                size="xs"
                onClick={() => onRefresh(report.jurisdictionId)}
              >
                <RefreshCw className="h-3 w-3" />
                <span>Refresh</span>
              </Button>
            </div>
          </div>

          <DialogTitle className="mt-1 flex items-center gap-2.5">
            <span>{report.jurisdictionName}</span>
          </DialogTitle>
          <DialogDescription>{report.summary}</DialogDescription>
        </DialogHeader>

        <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-4 grid gap-4">
          {/* 4 visual KPI tiles */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            <Card>
              <CardContent className="p-3 flex items-center justify-between">
                <div>
                  <p className="text-[11px] text-zinc-400">Checks Passed</p>
                  <p className="text-xl font-bold text-emerald-400">
                    {passedCount}
                  </p>
                </div>
                <CheckCircle2 className="h-4 w-4 text-emerald-400" />
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-3 flex items-center justify-between">
                <div>
                  <p className="text-[11px] text-zinc-400">Needs Action</p>
                  <p className="text-xl font-bold text-amber-400">
                    {actionCount}
                  </p>
                </div>
                <XCircle className="h-4 w-4 text-amber-400" />
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-3 flex items-center justify-between">
                <div>
                  <p className="text-[11px] text-zinc-400">Pending Bills</p>
                  <p className="text-xl font-bold text-sky-400">
                    {report.upcomingProposals.length}
                  </p>
                </div>
                <CalendarClock className="h-4 w-4 text-sky-400" />
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-3 flex items-center justify-between">
                <div>
                  <p className="text-[11px] text-zinc-400">Safety Alerts</p>
                  <p className="text-xl font-bold text-red-400">
                    {report.safetyAlerts.length}
                  </p>
                </div>
                <ShieldAlert className="h-4 w-4 text-red-400" />
              </CardContent>
            </Card>
          </div>

          <Tabs
            value={tab}
            onValueChange={(v) => setTab(v as DetailTab)}
            className="w-full"
          >
            <TabsList>
              <TabsTrigger value="overview">Overview</TabsTrigger>
              <TabsTrigger value="rules">
                Rules & AI ({report.activeChecks.length})
              </TabsTrigger>
              <TabsTrigger value="timeline">
                Timeline ({report.timeline.length})
              </TabsTrigger>
              <TabsTrigger value="attach">Attach Proof</TabsTrigger>
            </TabsList>

            <TabsContent value="overview" className="grid gap-3">
              <Card>
                <CardContent className="p-4 grid gap-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-zinc-300">
                      Market Readiness Score
                    </span>
                    <span className="text-sm font-bold text-emerald-400">
                      {readinessPct}%
                    </span>
                  </div>
                  <Progress
                    value={readinessPct}
                    indicatorClassName={
                      report.status === "ready"
                        ? "bg-emerald-400"
                        : report.status === "safety_alert"
                        ? "bg-red-400"
                        : report.status === "research_preview"
                        ? "bg-sky-400"
                        : "bg-amber-400"
                    }
                  />

                  <div className="h-[155px] w-full pt-2">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart
                        data={breakdownData}
                        layout="vertical"
                        margin={{ top: 2, right: 18, left: 6, bottom: 2 }}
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
                          width={90}
                          tick={{ fill: "#d4d4d8", fontSize: 11 }}
                          axisLine={false}
                          tickLine={false}
                        />
                        <Tooltip
                          cursor={{ fill: "rgba(255,255,255,0.04)" }}
                          contentStyle={{
                            backgroundColor: "#09090b",
                            border: "1px solid #27272a",
                            borderRadius: 10,
                            fontSize: 12,
                            color: "#f4f4f5",
                          }}
                        />
                        <Bar dataKey="count" radius={[0, 6, 6, 0]} maxBarSize={22}>
                          {breakdownData.map((entry) => (
                            <Cell key={entry.label} fill={entry.color} />
                          ))}
                        </Bar>
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </CardContent>
              </Card>

              {report.safetyAlerts.length > 0 && (
                <Card className="border-red-500/35 bg-red-500/10">
                  <CardContent className="p-4 flex items-center justify-between gap-3 flex-wrap">
                    <div className="flex items-center gap-2.5 text-sm text-red-200">
                      <AlertTriangle className="h-4 w-4 text-red-400 shrink-0" />
                      <span>{report.safetyAlerts[0].title}</span>
                    </div>
                    <Button
                      variant="destructive"
                      size="xs"
                      onClick={() => setTab("timeline")}
                    >
                      View Notice
                    </Button>
                  </CardContent>
                </Card>
              )}

              {report.blockingItem && report.status !== "ready" && (
                <Card className="border-amber-500/30 bg-amber-500/10">
                  <CardContent className="p-4 flex items-center justify-between gap-3 flex-wrap">
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-semibold text-amber-300">
                        Recommended Next Step
                      </p>
                      <p className="text-xs text-zinc-200 mt-0.5">
                        {report.nextAction}
                      </p>
                    </div>
                    {report.status === "needs_evidence" ? (
                      <Button
                        variant="emerald"
                        size="sm"
                        onClick={() => setTab("attach")}
                      >
                        <FileCheck2 className="h-3.5 w-3.5" />
                        <span>Attach Proof Now</span>
                      </Button>
                    ) : (
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => setTab("rules")}
                      >
                        <span>Review Rules</span>
                      </Button>
                    )}
                  </CardContent>
                </Card>
              )}

              {report.sources.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {report.sources.slice(0, 4).map((src) => (
                    <Button key={src.url} variant="outline" size="xs" asChild>
                      <a href={src.url} target="_blank" rel="noreferrer">
                        <Globe2 className="h-3 w-3 text-sky-400" />
                        <span className="truncate max-w-[200px]">
                          {src.title}
                        </span>
                        <ExternalLink className="h-3 w-3 opacity-70" />
                      </a>
                    </Button>
                  ))}
                </div>
              )}
            </TabsContent>

            <TabsContent value="rules" className="grid gap-2.5">
              {report.activeChecks.length === 0 ? (
                <Card>
                  <CardContent className="p-5 text-sm text-zinc-400">
                    No strict checklist items apply on this date yet — see cited early-preview sources in Overview.
                  </CardContent>
                </Card>
              ) : (
                report.activeChecks.map((chk) => {
                  const passed = chk.outcome === "pass";
                  const confPct = chk.jevVerdict
                    ? Math.round(chk.jevVerdict.confidence * 100)
                    : null;
                  return (
                    <Card key={chk.id}>
                      <CardContent className="p-4 grid gap-2.5">
                        <div className="flex items-start justify-between gap-3">
                          <div className="flex items-start gap-2.5 min-w-0">
                            {passed ? (
                              <CheckCircle2 className="h-4 w-4 text-emerald-400 mt-0.5 shrink-0" />
                            ) : (
                              <XCircle className="h-4 w-4 text-amber-400 mt-0.5 shrink-0" />
                            )}
                            <div className="min-w-0">
                              <div className="text-sm font-medium text-zinc-100">
                                {chk.title}
                              </div>
                              <div className="text-xs text-zinc-400 mt-0.5">
                                {chk.reason}
                              </div>
                            </div>
                          </div>
                          <Badge variant={passed ? "success" : "warning"}>
                            {passed ? "Verified" : "Action Needed"}
                          </Badge>
                        </div>

                        {chk.jevVerdict && confPct !== null && (
                          <div className="rounded-xl bg-zinc-950/80 border border-zinc-800/80 p-2.5 grid gap-1.5">
                            <div className="flex items-center justify-between text-xs">
                              <span className="inline-flex items-center gap-1.5 text-emerald-300 font-medium">
                                <Sparkles className="h-3 w-3" />
                                AI Verification ({chk.jevVerdict.label.replace("_", " ")})
                              </span>
                              <span className="text-zinc-300 font-semibold">
                                {confPct}% confidence
                              </span>
                            </div>
                            <Progress
                              value={confPct}
                              className="h-1.5"
                              indicatorClassName={
                                chk.jevVerdict.label === "supported"
                                  ? "bg-emerald-400"
                                  : "bg-amber-400"
                              }
                            />
                          </div>
                        )}

                        <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                          <Button variant="outline" size="xs" asChild>
                            <a
                              href={chk.sourceUrl}
                              target="_blank"
                              rel="noreferrer"
                            >
                              <span>Official Source: {chk.sourceTitle}</span>
                              <ExternalLink className="h-3 w-3" />
                            </a>
                          </Button>
                          {!passed && chk.requiredStandardCode && (
                            <Button
                              variant="emerald"
                              size="xs"
                              onClick={() => {
                                setStd(chk.requiredStandardCode!);
                                setTab("attach");
                              }}
                            >
                              <FileCheck2 className="h-3 w-3" />
                              <span>Attach {chk.requiredStandardCode}</span>
                            </Button>
                          )}
                        </div>
                      </CardContent>
                    </Card>
                  );
                })
              )}
            </TabsContent>

            <TabsContent value="timeline" className="grid gap-2.5">
              {report.timeline.length === 0 ? (
                <Card>
                  <CardContent className="p-5 text-sm text-zinc-400">
                    No dated rules or proposals recorded yet.
                  </CardContent>
                </Card>
              ) : (
                report.timeline.map((item) => {
                  const isPending = item.kind === "pending_bill";
                  const isAlert = item.kind === "safety_alert";
                  return (
                    <Card key={item.id}>
                      <CardContent className="p-4 flex flex-col gap-2">
                        <div className="flex items-start justify-between gap-2 flex-wrap">
                          <strong className="text-sm text-zinc-100">
                            {item.title}
                          </strong>
                          <Badge
                            variant={
                              isAlert
                                ? "danger"
                                : isPending
                                ? "warning"
                                : "success"
                            }
                          >
                            {isPending
                              ? "Pending proposal"
                              : item.effectiveDate ?? "In force"}
                          </Badge>
                        </div>
                        <p className="text-xs text-zinc-400">{item.summary}</p>
                        <div>
                          <Button variant="outline" size="xs" asChild>
                            <a
                              href={item.sourceUrl}
                              target="_blank"
                              rel="noreferrer"
                            >
                              <span>{item.sourceTitle}</span>
                              <ExternalLink className="h-3 w-3" />
                            </a>
                          </Button>
                        </div>
                      </CardContent>
                    </Card>
                  );
                })
              )}
            </TabsContent>

            <TabsContent value="attach">
              <Card>
                <CardHeader className="pb-2">
                  <CardTitle className="text-sm">
                    1-Click Certificate & License Verification
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <form onSubmit={handleAttach} className="grid gap-4">
                    <div>
                      <p className="text-xs text-zinc-400 mb-2">
                        Pick a safety standard or export license:
                      </p>
                      <div className="flex flex-wrap gap-1.5">
                        {marketSuggestedStandards.map((code) => (
                          <Button
                            key={code}
                            type="button"
                            size="xs"
                            variant={std === code ? "emerald" : "secondary"}
                            onClick={() => setStd(code)}
                          >
                            {code}
                          </Button>
                        ))}
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <label className="grid gap-1 text-xs text-zinc-400">
                        Selected Standard / Permit
                        <input
                          value={std}
                          onChange={(e) => setStd(e.target.value)}
                          className="h-9 rounded-lg border border-zinc-800 bg-zinc-950 px-3 text-sm text-zinc-100"
                          aria-label="Standard or license"
                        />
                      </label>
                      <label className="grid gap-1 text-xs text-zinc-400">
                        Product Model Number
                        <input
                          value={modelNum}
                          onChange={(e) => setModelNum(e.target.value)}
                          placeholder="e.g. BAT-X100"
                          className="h-9 rounded-lg border border-zinc-800 bg-zinc-950 px-3 text-sm text-zinc-100"
                          aria-label="Model number"
                        />
                      </label>
                    </div>

                    <div className="flex justify-end gap-2">
                      <Button
                        type="submit"
                        variant="emerald"
                        disabled={busy}
                      >
                        <FileCheck2 className="h-4 w-4" />
                        <span>
                          {busy ? "Verifying..." : "Verify Proof & Recheck Market"}
                        </span>
                      </Button>
                    </div>
                  </form>
                </CardContent>
              </Card>
            </TabsContent>
          </Tabs>
        </div>
      </DialogContent>
    </Dialog>
  );
}
