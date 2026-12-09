import { useState } from "react";
import {
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  ChevronDown,
  FileCheck2,
  Globe2,
  RefreshCw,
  ShieldAlert,
  Sparkles,
  XCircle,
} from "lucide-react";
import type { MarketAssessmentReport } from "../../server/types.js";

interface ReportCardProps {
  report: MarketAssessmentReport;
  productModel?: string;
  onAttachCertificate: (params: {
    standard: string;
    modelNumber: string;
    filename: string;
  }) => Promise<void>;
  onRefresh: (jurisdictionId: string) => void;
}

const STATUS_META: Record<
  MarketAssessmentReport["status"],
  { label: string; tone: string }
> = {
  ready: { label: "Ready to sell", tone: "ready" },
  needs_evidence: { label: "Missing proof", tone: "warn" },
  needs_review: { label: "Needs details", tone: "warn" },
  research_preview: { label: "Early preview", tone: "preview" },
  safety_alert: { label: "Safety alert", tone: "danger" },
};

function ScoreRing({
  score,
  status,
}: {
  score: { passed: number; total: number } | null;
  status: MarketAssessmentReport["status"];
}) {
  const radius = 20;
  const circumference = 2 * Math.PI * radius;

  if (status === "safety_alert") {
    return (
      <div className="ring-badge danger" title="Active safety escalation">
        <ShieldAlert size={20} />
      </div>
    );
  }
  if (!score) {
    return (
      <div className="ring-badge preview" title="Early preview — no checklist score yet">
        <Globe2 size={20} />
      </div>
    );
  }

  const ratio = score.total > 0 ? score.passed / score.total : 1;
  const dashOffset = circumference * (1 - ratio);
  const tone = status === "ready" ? "var(--emerald)" : "var(--amber)";

  return (
    <div className="ring-wrap" title={`${score.passed} of ${score.total} checks verified`}>
      <svg width="50" height="50" viewBox="0 0 50 50">
        <circle
          cx="25"
          cy="25"
          r={radius}
          fill="none"
          stroke="rgba(255,255,255,0.08)"
          strokeWidth="4"
        />
        <circle
          cx="25"
          cy="25"
          r={radius}
          fill="none"
          stroke={tone}
          strokeWidth="4"
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={dashOffset}
          transform="rotate(-90 25 25)"
          style={{ transition: "stroke-dashoffset 0.5s ease" }}
        />
      </svg>
      <span className="ring-label">
        {score.passed}/{score.total}
      </span>
    </div>
  );
}

export function ReportCard({
  report,
  productModel,
  onAttachCertificate,
  onRefresh,
}: ReportCardProps) {
  const [openLayer, setOpenLayer] = useState<
    "checks" | "timeline" | "attach" | null
  >(null);
  const [std, setStd] = useState(
    report.activeChecks.find((c) => c.requiredStandardCode)?.requiredStandardCode ??
      "UL 2271"
  );
  const [modelNum, setModelNum] = useState(productModel ?? "BAT-X100");
  const [busy, setBusy] = useState(false);

  const meta = STATUS_META[report.status];

  const toggleLayer = (layer: "checks" | "timeline" | "attach") => {
    setOpenLayer((cur) => (cur === layer ? null : layer));
  };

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
      setOpenLayer(null);
    } finally {
      setBusy(false);
    }
  };

  return (
    <article className="v-card">
      <div className="v-card-top">
        <div className="v-card-left">
          <ScoreRing score={report.readinessScore} status={report.status} />
          <div>
            <div className="v-card-eyebrow">
              {report.jurisdictionChain.join(" › ").toUpperCase()} · {report.asOfDate}
            </div>
            <h4>{report.jurisdictionName}</h4>
          </div>
        </div>

        <div className="v-card-actions">
          <span className={`v-pill ${meta.tone}`}>{meta.label}</span>
          <button
            type="button"
            className="icon-btn-sm"
            title="Refresh check"
            onClick={() => onRefresh(report.jurisdictionId)}
          >
            <RefreshCw size={13} />
          </button>
        </div>
      </div>

      <p className="v-summary">{report.summary}</p>

      {report.cooldownNotice && (
        <div className="v-callout info">{report.cooldownNotice}</div>
      )}

      {report.safetyAlerts.length > 0 && (
        <div className="v-callout danger">
          <AlertTriangle size={14} />
          <span>{report.safetyAlerts[0].title}</span>
        </div>
      )}

      {report.blockingItem && report.status !== "ready" && (
        <div className="v-next-box">
          <strong>Next step:</strong> {report.nextAction}
        </div>
      )}

      {/* Multi-layered progressive disclosure triggers */}
      <div className="v-layers-bar">
        <button
          type="button"
          className={`layer-tab${openLayer === "checks" ? " open" : ""}`}
          onClick={() => toggleLayer("checks")}
        >
          <CheckCircle2 size={13} />
          <span>Rules & Jev Check ({report.activeChecks.length})</span>
          <ChevronDown size={13} className="chev" />
        </button>

        <button
          type="button"
          className={`layer-tab${openLayer === "timeline" ? " open" : ""}`}
          onClick={() => toggleLayer("timeline")}
        >
          <CalendarClock size={13} />
          <span>
            Timeline & Pending ({report.upcomingProposals.length})
          </span>
          <ChevronDown size={13} className="chev" />
        </button>

        {report.status === "needs_evidence" && (
          <button
            type="button"
            className={`layer-tab accent${openLayer === "attach" ? " open" : ""}`}
            onClick={() => toggleLayer("attach")}
          >
            <FileCheck2 size={13} />
            <span>Attach Proof</span>
            <ChevronDown size={13} className="chev" />
          </button>
        )}
      </div>

      {openLayer === "checks" && (
        <div className="layer-panel">
          {report.activeChecks.length === 0 ? (
            <div className="muted-hint">
              No active checklist requirements for this date—see cited preview sources below.
            </div>
          ) : (
            report.activeChecks.map((chk) => (
              <div key={chk.id} className="rule-item">
                <div className="rule-head">
                  <span className="rule-icon">
                    {chk.outcome === "pass" ? (
                      <CheckCircle2 size={15} color="var(--emerald)" />
                    ) : (
                      <XCircle size={15} color="var(--amber)" />
                    )}
                  </span>
                  <div style={{ flex: 1 }}>
                    <div className="rule-title">{chk.title}</div>
                    <div className="rule-reason">{chk.reason}</div>
                    <div className="rule-meta">
                      <a href={chk.sourceUrl} target="_blank" rel="noreferrer">
                        {chk.sourceTitle}
                      </a>
                      {chk.jevVerdict && (
                        <span
                          className={`jev-chip ${
                            chk.jevVerdict.provider === "jev-vault" ? "live" : ""
                          }`}
                        >
                          <Sparkles size={10} />
                          Jev OpenRouter:{" "}
                          {chk.jevVerdict.label.replace("_", " ")} (
                          {Math.round(chk.jevVerdict.confidence * 100)}%)
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {openLayer === "timeline" && (
        <div className="layer-panel">
          {report.timeline.length === 0 ? (
            <div className="muted-hint">No dated instruments recorded yet.</div>
          ) : (
            <div className="timeline-list">
              {report.timeline.map((item) => {
                const isPending = item.kind === "pending_bill";
                return (
                  <div key={item.id} className="timeline-item">
                    <span className={`tl-dot${isPending ? " pending" : ""}`} />
                    <div>
                      <div className="tl-head">
                        <strong>{item.title}</strong>
                        <span className={`tl-tag${isPending ? " pending" : ""}`}>
                          {isPending ? "Pending bill · Not yet law" : item.effectiveDate ?? "In force"}
                        </span>
                      </div>
                      <p>{item.summary}</p>
                      <a href={item.sourceUrl} target="_blank" rel="noreferrer">
                        {item.sourceTitle}
                      </a>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {openLayer === "attach" && (
        <form className="layer-panel attach-form" onSubmit={handleAttach}>
          <div className="attach-row">
            <select value={std} onChange={(e) => setStd(e.target.value)} aria-label="Standard or license">
              <option value="UL 2271">UL 2271</option>
              <option value="UL 2849">UL 2849</option>
              <option value="UN 38.3">UN 38.3</option>
              <option value="CCC">CCC</option>
              <option value="KC 62133-2">KC 62133-2</option>
              <option value="PSE">PSE</option>
              <option value="CE-EU-2023-1542">CE-EU-2023-1542</option>
              <option value="FR-EPR-TRIMAN">FR-EPR-TRIMAN</option>
              <option value="ECAS">ECAS</option>
              <option value="SASO-SABER">SASO-SABER</option>
              <option value="NJ-CLASS-COMPLIANT">NJ-CLASS-COMPLIANT</option>
              <option value="BIS-ECCN-LICENSE">BIS-ECCN-LICENSE</option>
              <option value="EU-DUALUSE-2021-821">EU-DUALUSE-2021-821</option>
              <option value="NL-CDI-LICENSE">NL-CDI-LICENSE</option>
              <option value="TW-SHTC-PERMIT">TW-SHTC-PERMIT</option>
              <option value="KR-STRATEGIC-CLEARANCE">KR-STRATEGIC-CLEARANCE</option>
              <option value="JP-FEFTA-PERMIT">JP-FEFTA-PERMIT</option>
              <option value="SG-STGC-PERMIT">SG-STGC-PERMIT</option>
              <option value="CN-DUALUSE-CLEARANCE">CN-DUALUSE-CLEARANCE</option>
              <option value="UAE-EOCN-BIS-LICENSE">UAE-EOCN-BIS-LICENSE</option>
              <option value="SA-CST-BIS-LICENSE">SA-CST-BIS-LICENSE</option>
            </select>
            <input
              value={modelNum}
              onChange={(e) => setModelNum(e.target.value)}
              placeholder="Model number (e.g. BAT-X100)"
              aria-label="Model number"
            />
            <button type="submit" className="btn-accent" disabled={busy}>
              {busy ? "Checking..." : "Verify & Recheck"}
            </button>
          </div>
        </form>
      )}
    </article>
  );
}
