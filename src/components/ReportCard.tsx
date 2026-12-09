import { useState } from "react";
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

const STATUS_LABELS: Record<MarketAssessmentReport["status"], string> = {
  ready: "Ready",
  needs_evidence: "Needs evidence",
  needs_review: "Needs review",
  research_preview: "Research preview",
  safety_alert: "Safety alert",
};

export function ReportCard({
  report,
  productModel,
  onAttachCertificate,
  onRefresh,
}: ReportCardProps) {
  const [std, setStd] = useState(
    report.activeChecks.find((c) => c.requiredStandardCode)?.requiredStandardCode ?? "UL 2271"
  );
  const [modelNum, setModelNum] = useState(productModel ?? "BAT-X100");
  const [busy, setBusy] = useState(false);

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
    } finally {
      setBusy(false);
    }
  };

  return (
    <article className="report-card">
      <div className="report-head">
        <div>
          <div style={{ fontSize: 12, color: "var(--muted)" }}>
            Scope: {report.jurisdictionChain.join(" → ")} · As of {report.asOfDate}
          </div>
          <h3 style={{ margin: "2px 0 0", fontSize: 16 }}>{report.jurisdictionName}</h3>
        </div>
        <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
          <span className={`status-badge status-${report.status}`}>
            {STATUS_LABELS[report.status]}
          </span>
          <button
            type="button"
            className="btn-secondary"
            onClick={() => onRefresh(report.jurisdictionId)}
          >
            Refresh
          </button>
        </div>
      </div>

      <div className="score-bar">
        <div>
          <div style={{ fontSize: 12, color: "var(--muted)" }}>Readiness score</div>
          <div style={{ fontSize: 13 }}>{report.nextAction}</div>
        </div>
        <div className="score-num">
          {report.readinessScore ? (
            <>
              {report.readinessScore.passed}/{report.readinessScore.total}
              <small style={{ fontSize: 11, fontWeight: 500, color: "var(--muted)", marginLeft: 4 }}>
                checks
              </small>
            </>
          ) : (
            <span style={{ fontSize: 12, color: "var(--muted)", fontWeight: 500 }}>
              Score pending review
            </span>
          )}
        </div>
      </div>

      <p style={{ margin: 0, fontSize: 13 }}>{report.summary}</p>

      {report.cooldownNotice && (
        <div className="check-row" style={{ borderColor: "rgba(156, 182, 255, 0.45)" }}>
          <strong style={{ color: "var(--blue)", fontSize: 12 }}>Refresh cooldown</strong>
          <span>{report.cooldownNotice}</span>
        </div>
      )}

      {report.blockingItem && (
        <div className="check-row" style={{ borderColor: "rgba(247, 199, 125, 0.4)" }}>
          <strong style={{ color: "var(--amber)", fontSize: 12 }}>Blocking item</strong>
          <span>{report.blockingItem}</span>
        </div>
      )}

      {report.safetyAlerts.length > 0 && (
        <div className="section-box">
          <h4 style={{ color: "var(--red)" }}>Safety & Recall Escalations</h4>
          {report.safetyAlerts.map((alert) => (
            <div key={alert.id} className="check-row" style={{ borderColor: "rgba(255, 140, 140, 0.5)" }}>
              <strong>{alert.title}</strong>
              <span>{alert.summary}</span>
              <a href={alert.sourceUrl} target="_blank" rel="noreferrer">
                {alert.sourceTitle}
              </a>
            </div>
          ))}
        </div>
      )}

      {report.activeChecks.length > 0 && (
        <div className="section-box">
          <h4>Active Requirements Today ({report.activeChecks.length})</h4>
          {report.activeChecks.map((chk) => (
            <div key={chk.id} className="check-row">
              <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
                <strong>{chk.title}</strong>
                <span
                  style={{
                    fontSize: 11,
                    color: chk.outcome === "pass" ? "var(--mint)" : "var(--amber)",
                  }}
                >
                  {chk.outcome.toUpperCase()}
                </span>
              </div>
              <span style={{ color: "var(--muted)" }}>{chk.reason}</span>
              <div style={{ display: "flex", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
                <a href={chk.sourceUrl} target="_blank" rel="noreferrer">
                  {chk.sourceTitle}
                </a>
                {chk.jevVerdict && (
                  <small style={{ color: "var(--muted)" }}>
                    Evidence check: {chk.jevVerdict.label} ({Math.round(chk.jevVerdict.confidence * 100)}%)
                  </small>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {report.upcomingProposals.length > 0 && (
        <div className="section-box">
          <h4>Pending Proposals (Not Yet Law)</h4>
          {report.upcomingProposals.map((prop) => (
            <div key={prop.id} className="check-row">
              <strong>{prop.title}</strong>
              <span style={{ color: "var(--muted)" }}>
                {prop.statusText} · {prop.summary}
              </span>
              <a href={prop.sourceUrl} target="_blank" rel="noreferrer">
                {prop.sourceTitle}
              </a>
            </div>
          ))}
        </div>
      )}

      {report.status === "needs_evidence" && (
        <form className="cert-inline" onSubmit={handleAttach}>
          <span style={{ fontSize: 12, fontWeight: 600 }}>Attach certificate to test clearing hold:</span>
          <select value={std} onChange={(e) => setStd(e.target.value)} aria-label="Standard">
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
            aria-label="Certificate model number"
          />
          <button type="submit" className="btn-primary" disabled={busy}>
            {busy ? "Verifying..." : "Attach & Recheck"}
          </button>
        </form>
      )}

      {report.sources.length > 0 && (
        <div className="section-box">
          <h4>Verified & Preview Sources</h4>
          <div className="chip-row">
            {report.sources.map((src) => (
              <a
                key={src.url}
                className="source-link"
                href={src.url}
                target="_blank"
                rel="noreferrer"
              >
                {src.title}
              </a>
            ))}
          </div>
        </div>
      )}
    </article>
  );
}
