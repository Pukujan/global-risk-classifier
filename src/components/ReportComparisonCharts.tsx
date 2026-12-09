import { useMemo } from "react";
import {
  Bar,
  BarChart,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { ArrowUpRight, BarChart3, PieChart as PieIcon } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { MarketAssessmentReport } from "../../server/types.js";

interface ReportComparisonChartsProps {
  reports: MarketAssessmentReport[];
  onSelectMarket: (
    report: MarketAssessmentReport,
    tab?: "overview" | "rules" | "timeline" | "attach"
  ) => void;
}

const STATUS_COLORS: Record<MarketAssessmentReport["status"], string> = {
  ready: "#34d399",
  needs_evidence: "#fbbf24",
  needs_review: "#fbbf24",
  research_preview: "#38bdf8",
  safety_alert: "#f87171",
};

const STATUS_LABELS: Record<MarketAssessmentReport["status"], string> = {
  ready: "Ready",
  needs_evidence: "Needs proof",
  needs_review: "Needs details",
  research_preview: "Early preview",
  safety_alert: "Safety alert",
};

function shortLabel(name: string) {
  return name.split(",")[0].slice(0, 14);
}

function scorePct(report: MarketAssessmentReport) {
  if (report.status === "safety_alert") return 15;
  if (!report.readinessScore || report.readinessScore.total === 0) return 45;
  return Math.round(
    (report.readinessScore.passed / report.readinessScore.total) * 100
  );
}

export function ReportComparisonCharts({
  reports,
  onSelectMarket,
}: ReportComparisonChartsProps) {
  const barData = useMemo(
    () =>
      reports.map((r) => ({
        id: r.jurisdictionId,
        name: shortLabel(r.jurisdictionName),
        fullName: r.jurisdictionName,
        pct: scorePct(r),
        status: STATUS_LABELS[r.status],
        color: STATUS_COLORS[r.status],
        report: r,
      })),
    [reports]
  );

  const pieData = useMemo(() => {
    const counts = {
      ready: 0,
      needs: 0,
      preview: 0,
      alert: 0,
    };
    for (const r of reports) {
      if (r.status === "ready") counts.ready += 1;
      else if (r.status === "safety_alert") counts.alert += 1;
      else if (r.status === "research_preview") counts.preview += 1;
      else counts.needs += 1;
    }
    return [
      { name: "Ready", value: counts.ready, color: "#34d399" },
      { name: "Action needed", value: counts.needs, color: "#fbbf24" },
      { name: "Early preview", value: counts.preview, color: "#38bdf8" },
      { name: "Safety alert", value: counts.alert, color: "#f87171" },
    ].filter((d) => d.value > 0);
  }, [reports]);

  if (reports.length === 0) return null;

  return (
    <div className="grid gap-3">
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
        <Card className="lg:col-span-2">
          <CardHeader className="pb-2">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <CardTitle className="flex items-center gap-2 text-sm">
                <BarChart3 className="h-4 w-4 text-emerald-400" />
                <span>Market Readiness Comparison</span>
              </CardTitle>
              <Badge variant="secondary">Click any bar for details</Badge>
            </div>
          </CardHeader>
          <CardContent>
            <div className="h-[200px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={barData}
                  margin={{ top: 8, right: 8, left: -18, bottom: 4 }}
                >
                  <XAxis
                    dataKey="name"
                    tick={{ fill: "#9ca3af", fontSize: 11 }}
                    axisLine={{ stroke: "#27272a" }}
                    tickLine={false}
                  />
                  <YAxis
                    domain={[0, 100]}
                    tick={{ fill: "#71717a", fontSize: 11 }}
                    axisLine={false}
                    tickLine={false}
                    unit="%"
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
                    formatter={(val, _name, item) => [
                      `${val ?? 0}% (${(item as { payload?: { status?: string } })?.payload?.status ?? ""})`,
                      (item as { payload?: { fullName?: string } })?.payload?.fullName ?? "Readiness",
                    ]}
                  />
                  <Bar
                    dataKey="pct"
                    minPointSize={8}
                    radius={[6, 6, 0, 0]}
                    maxBarSize={38}
                    onClick={(entry) => {
                      const target = (entry as unknown as { payload?: { report?: MarketAssessmentReport } })?.payload?.report;
                      if (target) onSelectMarket(target, "overview");
                    }}
                    className="cursor-pointer"
                  >
                    {barData.map((entry) => (
                      <Cell key={entry.id} fill={entry.color} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-sm">
              <PieIcon className="h-4 w-4 text-sky-400" />
              <span>Status Split</span>
            </CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col items-center gap-2">
            <div className="relative h-[145px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={pieData}
                    dataKey="value"
                    nameKey="name"
                    innerRadius={42}
                    outerRadius={62}
                    paddingAngle={4}
                    strokeWidth={0}
                  >
                    {pieData.map((entry) => (
                      <Cell key={entry.name} fill={entry.color} />
                    ))}
                  </Pie>
                  <Tooltip
                    contentStyle={{
                      backgroundColor: "#09090b",
                      border: "1px solid #27272a",
                      borderRadius: 10,
                      fontSize: 12,
                      color: "#f4f4f5",
                    }}
                  />
                </PieChart>
              </ResponsiveContainer>
              <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
                <span className="text-xl font-bold text-zinc-100">
                  {reports.length}
                </span>
                <span className="text-[10px] uppercase tracking-wider text-zinc-400">
                  Markets
                </span>
              </div>
            </div>
            <div className="flex flex-wrap justify-center gap-1.5">
              {pieData.map((d) => (
                <Badge key={d.name} variant="secondary" className="gap-1.5 text-[11px]">
                  <span
                    className="h-2 w-2 rounded-full"
                    style={{ backgroundColor: d.color }}
                  />
                  {d.name}: {d.value}
                </Badge>
              ))}
            </div>
          </CardContent>
        </Card>
      </div>

      {reports.length > 1 && (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-xs text-zinc-400 mr-1">Jump to detail page:</span>
          {reports.map((rep) => (
            <Button
              key={rep.jurisdictionId}
              variant="outline"
              size="xs"
              onClick={() => onSelectMarket(rep, "overview")}
            >
              <span>{shortLabel(rep.jurisdictionName)}</span>
              <ArrowUpRight className="h-3 w-3 text-emerald-400" />
            </Button>
          ))}
        </div>
      )}
    </div>
  );
}
