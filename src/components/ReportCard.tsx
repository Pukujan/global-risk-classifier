import {
  AlertTriangle,
  ArrowUpRight,
  CalendarClock,
  CheckCircle2,
  FileCheck2,
  Globe2,
  RefreshCw,
  ShieldAlert,
} from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import type { MarketAssessmentReport } from "../../server/types.js";
import type { DetailTab } from "./MarketDetailSheet.js";

interface ReportCardProps {
  report: MarketAssessmentReport;
  onOpenDetail: (report: MarketAssessmentReport, tab?: DetailTab) => void;
  onRefresh: (jurisdictionId: string) => void;
}

const STATUS_META: Record<
  MarketAssessmentReport["status"],
  {
    label: string;
    variant: "success" | "warning" | "info" | "danger";
    barClass: string;
  }
> = {
  ready: {
    label: "Ready to sell",
    variant: "success",
    barClass: "bg-emerald-400",
  },
  needs_evidence: {
    label: "Missing proof",
    variant: "warning",
    barClass: "bg-amber-400",
  },
  needs_review: {
    label: "Needs details",
    variant: "warning",
    barClass: "bg-amber-400",
  },
  research_preview: {
    label: "Early preview",
    variant: "info",
    barClass: "bg-sky-400",
  },
  safety_alert: {
    label: "Safety alert",
    variant: "danger",
    barClass: "bg-red-400",
  },
};

function ScoreRing({
  score,
  status,
}: {
  score: { passed: number; total: number } | null;
  status: MarketAssessmentReport["status"];
}) {
  const radius = 19;
  const circumference = 2 * Math.PI * radius;

  if (status === "safety_alert") {
    return (
      <div
        className="h-12 w-12 rounded-full bg-red-500/15 text-red-400 flex items-center justify-center shrink-0"
        title="Active safety escalation"
      >
        <ShieldAlert className="h-5 w-5" />
      </div>
    );
  }

  if (!score) {
    return (
      <div
        className="h-12 w-12 rounded-full bg-sky-500/15 text-sky-400 flex items-center justify-center shrink-0"
        title="Early preview"
      >
        <Globe2 className="h-5 w-5" />
      </div>
    );
  }

  const ratio = score.total > 0 ? score.passed / score.total : 1;
  const dashOffset = circumference * (1 - ratio);
  const stroke = status === "ready" ? "#34d399" : "#fbbf24";

  return (
    <div
      className="relative h-12 w-12 shrink-0"
      title={`${score.passed} of ${score.total} checks passed`}
    >
      <svg width="48" height="48" viewBox="0 0 48 48">
        <circle
          cx="24"
          cy="24"
          r={radius}
          fill="none"
          stroke="rgba(255,255,255,0.08)"
          strokeWidth="4"
        />
        <circle
          cx="24"
          cy="24"
          r={radius}
          fill="none"
          stroke={stroke}
          strokeWidth="4"
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={dashOffset}
          transform="rotate(-90 24 24)"
          style={{ transition: "stroke-dashoffset 0.45s ease" }}
        />
      </svg>
      <span className="absolute inset-0 flex items-center justify-center text-[11px] font-bold text-zinc-100">
        {score.passed}/{score.total}
      </span>
    </div>
  );
}

export function ReportCard({
  report,
  onOpenDetail,
  onRefresh,
}: ReportCardProps) {
  const meta = STATUS_META[report.status];
  const pct =
    report.status === "safety_alert"
      ? 15
      : !report.readinessScore || report.readinessScore.total === 0
      ? 45
      : Math.round(
          (report.readinessScore.passed / report.readinessScore.total) * 100
        );

  return (
    <Card className="hover:border-zinc-700/90 transition-colors">
      <CardContent className="p-4 grid gap-3">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <ScoreRing score={report.readinessScore} status={report.status} />
            <div className="min-w-0">
              <div className="text-[11px] text-zinc-400 truncate">
                {report.jurisdictionChain.join(" › ")} · {report.asOfDate}
              </div>
              <h4 className="text-sm sm:text-base font-semibold text-zinc-100 truncate">
                {report.jurisdictionName}
              </h4>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <Badge variant={meta.variant}>{meta.label}</Badge>
            <Button
              variant="ghost"
              size="icon"
              aria-label={`Refresh ${report.jurisdictionName}`}
              onClick={() => onRefresh(report.jurisdictionId)}
            >
              <RefreshCw className="h-3.5 w-3.5" />
            </Button>
          </div>
        </div>

        <Progress value={pct} className="h-1.5" indicatorClassName={meta.barClass} />

        <p className="text-xs text-zinc-300 line-clamp-2">{report.summary}</p>

        {report.safetyAlerts.length > 0 && (
          <div className="flex items-center gap-2 rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-200">
            <AlertTriangle className="h-3.5 w-3.5 text-red-400 shrink-0" />
            <span className="truncate">{report.safetyAlerts[0].title}</span>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2 pt-0.5">
          <Button
            variant="emerald"
            size="xs"
            onClick={() => onOpenDetail(report, "overview")}
          >
            <span>Open Details</span>
            <ArrowUpRight className="h-3.5 w-3.5" />
          </Button>
          <Button
            variant="secondary"
            size="xs"
            onClick={() => onOpenDetail(report, "rules")}
          >
            <CheckCircle2 className="h-3 w-3 text-emerald-400" />
            <span>Rules ({report.activeChecks.length})</span>
          </Button>
          <Button
            variant="secondary"
            size="xs"
            onClick={() => onOpenDetail(report, "timeline")}
          >
            <CalendarClock className="h-3 w-3 text-sky-400" />
            <span>Timeline ({report.timeline.length})</span>
          </Button>
          {report.status === "needs_evidence" && (
            <Button
              variant="outline"
              size="xs"
              onClick={() => onOpenDetail(report, "attach")}
            >
              <FileCheck2 className="h-3 w-3 text-amber-400" />
              <span>Attach Proof</span>
            </Button>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
