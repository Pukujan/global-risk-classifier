import { Fragment, useEffect, useMemo } from "react";
import { Download, Printer, ShieldCheck, X } from "lucide-react";
import type { CorridorDisruptionForecast } from "../../../server/dataModel.js";
import type { SupplyChainAnalysis } from "../../../server/supplyChainEngine.js";
import type { ProductSpec, RouteStop } from "../../../server/types.js";
import {
  buildFivePillarScorecard,
  filterAnalyticsForResearch,
} from "../../lib/analyticsPivot.js";
import type { ComplianceAnalyticsData } from "../AnalyticsDropdown.js";

export interface BriefingTurnSummary {
  id: string;
  userText: string;
  answer?: string;
}

function stripRawDirectives(text: string): string {
  return text
    .replace(/\[\[(?:WORKSPACE_ACTION|AGENT_UI|UI_CONTEXT|A2UI_CHOICES):[\s\S]*?\]\]/g, "")
    .replace(/\[\[(?:WORKSPACE_ACTION|AGENT_UI|UI_CONTEXT|A2UI_CHOICES):[\s\S]*$/g, "")
    .trim();
}

export function renderBriefingInline(text: string): React.ReactNode[] {
  const tokenRegex =
    /(\[[^\]]+\]\(https?:\/\/[^)\s]+\)|\*\*\*[^*]+\*\*\*|\*\*[^*]+\*\*|`[^`]+`|\*[^*\n]+\*)/g;
  const parts = text.split(tokenRegex);
  return parts.map((part, idx) => {
    if (!part) return null;
    const linkMatch = part.match(/^\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)$/);
    if (linkMatch) {
      return (
        <a
          key={idx}
          href={linkMatch[2]}
          target="_blank"
          rel="noreferrer"
          className="text-[#15368A] underline underline-offset-2 hover:text-[#0F296B]"
        >
          {linkMatch[1]}
        </a>
      );
    }
    if (part.startsWith("***") && part.endsWith("***") && part.length > 6) {
      return (
        <strong key={idx} className="font-semibold italic text-[#0F172A]">
          {part.slice(3, -3)}
        </strong>
      );
    }
    if (part.startsWith("**") && part.endsWith("**") && part.length > 4) {
      return (
        <strong key={idx} className="font-semibold text-[#0F172A]">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith("`") && part.endsWith("`") && part.length > 2) {
      return (
        <code
          key={idx}
          className="font-mono-code rounded border border-[#DCE3EE] bg-[#EEF2F7] px-1.5 py-0.5 text-[11px] text-[#15368A]"
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    if (
      part.startsWith("*") &&
      part.endsWith("*") &&
      part.length > 2 &&
      !part.startsWith("**")
    ) {
      return (
        <em key={idx} className="italic text-[#1E293B]">
          {part.slice(1, -1)}
        </em>
      );
    }
    return <Fragment key={idx}>{part}</Fragment>;
  });
}

function isMdTableRow(line: string): boolean {
  const t = line.trim();
  return t.startsWith("|") && t.endsWith("|") && t.split("|").length >= 3;
}

function isMdTableDivider(line: string): boolean {
  const t = line.trim();
  if (!isMdTableRow(t)) return false;
  const cells = t
    .slice(1, -1)
    .split("|")
    .map((c) => c.trim());
  return cells.length > 0 && cells.every((c) => /^:?-{2,}:?$/.test(c));
}

function splitMdTableCells(line: string): string[] {
  return line
    .trim()
    .slice(1, -1)
    .split("|")
    .map((c) => c.trim());
}

export function BriefingMarkdown({ text }: { text: string }) {
  const cleaned = stripRawDirectives(text);
  const lines = cleaned.split(/\r?\n/);
  const blocks: React.ReactNode[] = [];
  let i = 0;

  while (i < lines.length) {
    const rawLine = lines[i];
    const line = rawLine.trim();

    if (!line) {
      i += 1;
      continue;
    }

    if (/^(-{3,}|\*{3,}|_{3,})$/.test(line)) {
      blocks.push(<hr key={`hr-${i}`} className="my-3 border-0 border-t border-[#E2E8F0]" />);
      i += 1;
      continue;
    }

    const headingMatch = line.match(/^(#{1,4})\s+(.+)$/);
    if (headingMatch) {
      const level = headingMatch[1].length;
      const headingText = headingMatch[2].replace(/\s+#+$/, "").trim();
      const cls =
        level <= 2
          ? "mt-3 mb-1 text-[15px] font-semibold tracking-tight text-[#0F172A] break-after-avoid"
          : level === 3
          ? "mt-3 mb-1 text-[14px] font-semibold text-[#15368A] break-after-avoid"
          : "mt-2.5 mb-0.5 text-[13px] font-semibold text-[#0F172A] break-after-avoid";
      blocks.push(
        level <= 2 ? (
          <h2 key={`h-${i}`} className={cls}>
            {renderBriefingInline(headingText)}
          </h2>
        ) : level === 3 ? (
          <h3 key={`h-${i}`} className={cls}>
            {renderBriefingInline(headingText)}
          </h3>
        ) : (
          <h4 key={`h-${i}`} className={cls}>
            {renderBriefingInline(headingText)}
          </h4>
        )
      );
      i += 1;
      continue;
    }

    if (isMdTableRow(line) && i + 1 < lines.length && isMdTableDivider(lines[i + 1])) {
      const headers = splitMdTableCells(line);
      const rows: string[][] = [];
      i += 2;
      while (i < lines.length && isMdTableRow(lines[i])) {
        rows.push(splitMdTableCells(lines[i]));
        i += 1;
      }
      blocks.push(
        <div
          key={`tbl-${i}`}
          className="my-2 overflow-x-auto rounded-lg border border-[#DCE3EE] print:break-inside-avoid"
        >
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-[#DCE3EE] bg-[#F8FAFC] text-[#475569]">
                {headers.map((h, hIdx) => (
                  <th key={hIdx} className="px-3 py-2 font-semibold">
                    {renderBriefingInline(h)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EEF2F6]">
              {rows.map((row, rIdx) => (
                <tr key={rIdx}>
                  {row.map((cell, cIdx) => (
                    <td key={cIdx} className="px-3 py-2 text-[#334155]">
                      {renderBriefingInline(cell)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
      continue;
    }

    if (/^\d+\.\s+/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^\d+\.\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^\d+\.\s+/, ""));
        i += 1;
      }
      blocks.push(
        <ol
          key={`ol-${i}`}
          className="my-1 list-decimal space-y-1.5 pl-5 text-[13px] leading-[1.6] text-[#334155] marker:font-semibold marker:text-[#15368A]"
        >
          {items.map((item, idx) => (
            <li key={idx} className="pl-1">
              {renderBriefingInline(item)}
            </li>
          ))}
        </ol>
      );
      continue;
    }

    if (/^[-*•]\s+/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^[-*•]\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^[-*•]\s+/, ""));
        i += 1;
      }
      blocks.push(
        <ul
          key={`ul-${i}`}
          className="my-1 list-disc space-y-1.5 pl-5 text-[13px] leading-[1.6] text-[#334155] marker:text-[#15368A]"
        >
          {items.map((item, idx) => (
            <li key={idx} className="pl-0.5">
              {renderBriefingInline(item)}
            </li>
          ))}
        </ul>
      );
      continue;
    }

    const paraLines: string[] = [line];
    i += 1;
    while (
      i < lines.length &&
      lines[i].trim() !== "" &&
      !/^(#{1,4})\s+/.test(lines[i].trim()) &&
      !/^[-*•]\s+/.test(lines[i].trim()) &&
      !/^\d+\.\s+/.test(lines[i].trim()) &&
      !/^(-{3,}|\*{3,}|_{3,})$/.test(lines[i].trim()) &&
      !(isMdTableRow(lines[i].trim()) && i + 1 < lines.length && isMdTableDivider(lines[i + 1]))
    ) {
      paraLines.push(lines[i].trim());
      i += 1;
    }
    blocks.push(
      <p key={`p-${i}`} className="m-0 text-[13px] leading-[1.65] text-[#334155]">
        {renderBriefingInline(paraLines.join(" "))}
      </p>
    );
  }

  return <div className="space-y-2.5">{blocks}</div>;
}

export function BriefingReportModal({
  open,
  onClose,
  products,
  routeStops,
  analytics,
  supplyChain,
  corridorForecasts,
  hasUploadedDocs,
  followUps,
}: {
  open: boolean;
  onClose: () => void;
  products: ProductSpec[];
  routeStops: RouteStop[];
  analytics: ComplianceAnalyticsData | null;
  supplyChain: SupplyChainAnalysis | null;
  corridorForecasts: CorridorDisruptionForecast[];
  hasUploadedDocs: boolean;
  followUps: BriefingTurnSummary[];
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  const activeTitle =
    products.length > 1
      ? products.map((p) => p.name).join(" · ")
      : products[0]?.name || supplyChain?.productCategory || "Global Trade Readiness Brief";
  const routeText =
    routeStops.length > 0
      ? routeStops.map((s) => `${s.id.toUpperCase()} (${s.role})`).join(" → ")
      : "No active trade corridor set";

  const filteredAnalytics = useMemo(() => {
    if (!analytics) return null;
    const hasResearch = products.length > 0 || routeStops.length > 0;
    return filterAnalyticsForResearch(analytics, {
      products,
      routeStops,
      scope: hasResearch ? "active" : "global",
    });
  }, [analytics, products, routeStops]);

  const scorecard = useMemo(
    () =>
      buildFivePillarScorecard({
        supplyChain,
        filteredAnalytics,
        corridorForecasts,
        routeStops,
        hasUploadedDocs,
      }),
    [supplyChain, filteredAnalytics, corridorForecasts, routeStops, hasUploadedDocs]
  );

  const sortedCorridors = useMemo(
    () => [...corridorForecasts].sort((a, b) => b.disruptionProb30d - a.disruptionProb30d),
    [corridorForecasts]
  );

  const recentQa = useMemo(
    () =>
      followUps
        .filter((t) => Boolean(t.answer && stripRawDirectives(t.answer).length > 0))
        .slice(-6),
    [followUps]
  );

  if (!open) return null;

  const generatedDate = new Date().toLocaleDateString("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
  });

  const handleDownloadMarkdown = () => {
    const lines: string[] = [
      `# ${activeTitle} — Supply-Chain & Compliance Briefing`,
      `Generated: ${generatedDate} · Route: ${routeText}`,
      `Evidence Status: Uploaded Files = ${hasUploadedDocs ? "Active" : "None attached"} · Parts = ${
        hasUploadedDocs
          ? "Factory verified"
          : supplyChain?.components?.length
            ? "Estimated starter breakdown"
            : "None loaded"
      } · Official Feeds = Verified live lists`,
      "",
      "## 1. Five-Pillar Risk Summary",
      ...scorecard.map((p) =>
        p.score == null
          ? `- **${p.label}**: — (${p.provenanceLabel}) — ${p.headline}`
          : `- **${p.label}**: ${p.score}/100 readiness (${p.directionLabel} · ${p.provenanceLabel}) — ${p.headline}`
      ),
      "",
      "## 2. 30-Day Maritime Corridor Forecasts",
      ...(sortedCorridors.length > 0
        ? sortedCorridors.map(
            (c) =>
              `- **${c.corridorId.replace(/_/g, " ")}**: ${Math.round(c.disruptionProb30d * 100)}% risk (PortWatch YoY: ${
                c.portwatchTransitDeltaPct === null
                  ? "Unavailable"
                  : `${c.portwatchTransitDeltaPct > 0 ? "+" : ""}${c.portwatchTransitDeltaPct}%`
              })`
          )
        : ["- No corridor forecast data loaded."]),
      "",
      "## 3. Parts & Upstream Supply Breakdown",
      ...(supplyChain?.components?.length
        ? supplyChain.components.map(
            (comp) =>
              `- **${comp.component}** (HS ${comp.hs6Code || "est."}): Primary ${comp.primaryOriginName} (~${
                comp.primaryTariffPct ?? 0
              }%, ${comp.primaryTariffSource === "verified_official" ? "Verified Official" : "Estimated"}) · Alt: ${
                comp.alternateOriginName
              }`
          )
        : ["- No product components loaded yet."]),
      "",
      "## 4. Key Research Highlights",
      ...(recentQa.length > 0
        ? recentQa.flatMap((t) => [
            `### Q: ${t.userText}`,
            stripRawDirectives(t.answer ?? ""),
            "",
          ])
        : ["No Q&A turns recorded in this session yet."]),
    ];

    const blob = new Blob([lines.join("\n")], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${activeTitle.toLowerCase().replace(/[^a-z0-9]+/g, "-") || "risk"}-briefing.md`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const components = supplyChain?.components ?? [];
  const rules = filteredAnalytics?.activeRulesList ?? [];
  const incidents = filteredAnalytics?.incidents ?? [];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Printable Trade & Supply-Chain Briefing"
      className="fixed inset-0 z-[120] bg-[#070A0E]/70 backdrop-blur-sm flex items-center justify-center p-2 sm:p-6 overflow-y-auto"
    >
      <div
        id="grc-printable-briefing"
        className="w-full max-w-4xl max-h-[92vh] overflow-y-auto rounded-2xl border border-[#DCE3EE] bg-[#FFFFFF] text-[#0F172A] shadow-2xl"
      >
        {/* Sticky Screen Controls (Hidden when printing / saving PDF) */}
        <div className="print:hidden sticky top-0 z-10 flex flex-wrap items-center justify-between gap-2 border-b border-[#DCE3EE] bg-[#F8FAFC]/95 backdrop-blur px-5 py-3">
          <div className="flex items-center gap-2 text-xs font-semibold text-[#15368A]">
            <ShieldCheck size={15} />
            <span>Executive PDF Briefing</span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleDownloadMarkdown}
              className="h-8 px-3 rounded-[7px] border border-[#DCE3EE] bg-[#FFFFFF] hover:border-[#15368A] text-xs font-semibold text-[#0F172A] inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Download size={13} />
              <span>Download Notes</span>
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="h-8 px-3.5 rounded-[7px] bg-[#15368A] hover:bg-[#0F296B] text-xs font-semibold text-[#FFFFFF] inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Printer size={13} />
              <span>Print / Save as PDF</span>
            </button>
            <button
              type="button"
              aria-label="Close briefing"
              onClick={onClose}
              className="h-8 w-8 rounded-[7px] border border-[#DCE3EE] bg-[#FFFFFF] hover:border-[#0F172A] flex items-center justify-center text-[#5B677A] hover:text-[#0F172A] cursor-pointer"
            >
              <X size={14} />
            </button>
          </div>
        </div>

        {/* Report Body */}
        <div className="p-6 sm:p-8 grid gap-7">
          {/* Header & Evidence Ribbon */}
          <header className="grid gap-3 border-b border-[#E2E8F0] pb-5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-semibold uppercase tracking-[0.12em] text-[#15368A]">
              <span>Global Risk Guide · Verified Readiness Brief</span>
              <span className="font-mono-code text-[#5B677A]">{generatedDate}</span>
            </div>
            <h1 className="m-0 text-2xl sm:text-3xl font-semibold tracking-tight text-[#0F172A]">
              {activeTitle}
            </h1>
            <div className="text-sm text-[#475569]">
              <strong>Trade Corridor:</strong> {routeText}
            </div>
            <div className="flex flex-wrap items-center gap-2 pt-1 text-xs">
              <span className="rounded-md border border-[#DCE3EE] bg-[#F8FAFC] px-2.5 py-1 text-[#334155]">
                1. Uploaded Factory Files:{" "}
                <strong className="text-[#0F172A]">
                  {hasUploadedDocs ? "Active" : "None attached"}
                </strong>
              </span>
              <span className="rounded-md border border-[#DCE3EE] bg-[#F8FAFC] px-2.5 py-1 text-[#334155]">
                2. Part Breakdown:{" "}
                <strong className="text-[#0F172A]">
                  {hasUploadedDocs
                    ? "Factory verified"
                    : components.length > 0
                      ? "Estimated starter blueprint"
                      : "None loaded"}
                </strong>
              </span>
              <span className="rounded-md border border-[#DCE3EE] bg-[#F8FAFC] px-2.5 py-1 text-[#15368A]">
                3. Official Feeds: <strong>Active &amp; Live</strong>
              </span>
            </div>
          </header>

          {/* Section 1: 5-Pillar Risk Summary */}
          <section className="grid gap-3">
            <h2 className="m-0 text-sm font-semibold uppercase tracking-[0.08em] text-[#15368A]">
              1. Five-Pillar Risk Scorecard
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-5 gap-2.5">
              {scorecard.map((pillar) => (
                <div
                  key={pillar.key}
                  className={`rounded-lg border p-3 grid gap-1 print:break-inside-avoid ${
                    pillar.riskLevel === "Elevated"
                      ? "border-[#E53935]/50 border-t-[3px] border-t-[#E53935] bg-[#FEF2F2]/40"
                      : "border-[#DCE3EE] bg-[#F8FAFC]"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 text-[11px] font-semibold text-[#475569]">
                    <span>{pillar.label}</span>
                    <span className="text-[10px] font-medium text-[#64748B]">
                      {pillar.provenanceLabel}
                    </span>
                  </div>
                  <div
                    className={`text-xl font-semibold tabular-nums ${
                      pillar.riskLevel === "Elevated"
                        ? "text-[#E53935]"
                        : pillar.score == null
                        ? "text-[#64748B]"
                        : "text-[#0F172A]"
                    }`}
                  >
                    {pillar.score == null ? (
                      <span>— · {pillar.directionLabel}</span>
                    ) : (
                      <span>
                        {pillar.score}/100{" "}
                        <span className="text-xs font-medium text-[#64748B]">
                          · {pillar.directionLabel}
                        </span>
                      </span>
                    )}
                  </div>
                  <div className="text-[11px] text-[#5B677A] leading-snug">{pillar.headline}</div>
                </div>
              ))}
            </div>
          </section>

          {/* Section 2: 30-Day Maritime Corridor Forecasts */}
          {sortedCorridors.length > 0 && (
            <section className="grid gap-3">
              <h2 className="m-0 text-sm font-semibold uppercase tracking-[0.08em] text-[#15368A]">
                2. 30-Day Shipping Corridor Forecasts
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {sortedCorridors.map((c) => {
                  const pct = Math.round(c.disruptionProb30d * 100);
                  const elevated = pct >= 40;
                  return (
                    <div
                      key={c.corridorId}
                      className="rounded-lg border border-[#DCE3EE] bg-[#FFFFFF] px-3.5 py-2.5 flex items-center justify-between gap-3 print:break-inside-avoid"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-[#0F172A] capitalize">
                          {c.corridorId.replace(/_/g, " ")}
                        </div>
                        <div className="text-[11px] text-[#5B677A]">
                          PortWatch YoY:{" "}
                          {c.portwatchTransitDeltaPct === null
                            ? "Unavailable"
                            : `${c.portwatchTransitDeltaPct > 0 ? "+" : ""}${c.portwatchTransitDeltaPct}%`}
                        </div>
                      </div>
                      <span
                        className={`font-mono-code text-sm font-bold ${
                          elevated ? "text-[#E53935]" : "text-[#15368A]"
                        }`}
                      >
                        {pct}%
                      </span>
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {/* Section 3: Parts & Supply Chain Table */}
          <section className="grid gap-3">
            <h2 className="m-0 text-sm font-semibold uppercase tracking-[0.08em] text-[#15368A]">
              3. Parts, Duties &amp; Alternate Sourcing Hubs
            </h2>
            {components.length === 0 ? (
              <p className="m-0 rounded-lg border border-[#DCE3EE] bg-[#F8FAFC] p-4 text-xs text-[#5B677A]">
                No product parts are loaded yet. Research a product or upload a parts list CSV/XLSX to include component-level tariffs and alternate suppliers in this report.
              </p>
            ) : (
              <div className="overflow-x-auto rounded-lg border border-[#DCE3EE] print:break-inside-avoid">
                <table className="w-full border-collapse text-left text-xs">
                  <thead>
                    <tr className="bg-[#F8FAFC] border-b border-[#DCE3EE] text-[#475569]">
                      <th className="px-3 py-2 font-semibold">Component</th>
                      <th className="px-3 py-2 font-semibold">HS Code</th>
                      <th className="px-3 py-2 font-semibold">Primary Hub</th>
                      <th className="px-3 py-2 font-semibold">Duty &amp; Basis</th>
                      <th className="px-3 py-2 font-semibold">Alternate Hub</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EEF2F6]">
                    {components.map((comp) => (
                      <tr key={comp.id}>
                        <td className="px-3 py-2.5 font-semibold text-[#0F172A]">{comp.component}</td>
                        <td className="px-3 py-2.5 font-mono-code text-[#475569]">
                          {comp.hs6Code || "Est."}
                        </td>
                        <td className="px-3 py-2.5 text-[#334155]">{comp.primaryOriginName}</td>
                        <td className="px-3 py-2.5 text-[#334155]">
                          {comp.primaryTariffPct !== undefined ? `~${comp.primaryTariffPct}%` : "TBD"}{" "}
                          <span className="text-[10px] text-[#5B677A]">
                            ({comp.primaryTariffSource === "verified_official" ? "Official" : "Estimated"})
                          </span>
                        </td>
                        <td className="px-3 py-2.5 text-[#334155]">
                          {comp.alternateOriginName}{" "}
                          {comp.alternateTariffPct !== undefined ? `(~${comp.alternateTariffPct}%)` : ""}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {/* Section 4: Active Rules & Safety Alerts */}
          {(rules.length > 0 || incidents.length > 0) && (
            <section className="grid gap-3">
              <h2 className="m-0 text-sm font-semibold uppercase tracking-[0.08em] text-[#15368A]">
                4. Active Rules &amp; Safety Alerts ({rules.length + incidents.length})
              </h2>
              <div className="grid gap-2">
                {incidents.slice(0, 4).map((inc) => (
                  <div
                    key={inc.id}
                    className="rounded-lg border border-[#E53935]/30 bg-[#FEF2F2]/35 px-3.5 py-2.5 text-xs"
                  >
                    <div className="font-semibold text-[#0F172A]">{inc.title}</div>
                    <div className="text-[11px] text-[#5B677A] mt-0.5">
                      {inc.jurisdictionName} · {inc.sourceTitle}
                    </div>
                  </div>
                ))}
                {rules.slice(0, 6).map((r) => (
                  <div
                    key={r.id}
                    className="rounded-lg border border-[#DCE3EE] bg-[#FFFFFF] px-3.5 py-2.5 text-xs flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <span className="font-semibold text-[#0F172A]">{r.code}:</span>{" "}
                      <span className="text-[#334155]">{r.title}</span>
                    </div>
                    <span className="shrink-0 text-[11px] text-[#5B677A]">{r.jurisdictionName}</span>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Section 5: Research Q&A Highlights */}
          {recentQa.length > 0 && (
            <section className="grid gap-3">
              <h2 className="m-0 text-sm font-semibold uppercase tracking-[0.08em] text-[#15368A]">
                5. Key Research Q&amp;A Highlights
              </h2>
              <div className="grid gap-4">
                {recentQa.map((turn, idx) => (
                  <article
                    key={turn.id}
                    className="overflow-hidden rounded-xl border border-[#DCE3EE] bg-[#FFFFFF] print:break-inside-avoid"
                  >
                    <div className="border-b border-[#DCE3EE] bg-[#EEF2F7]/70 px-4 py-2.5 flex flex-wrap items-baseline gap-2">
                      <span className="font-mono-code text-[10px] font-semibold uppercase tracking-[0.1em] text-[#15368A]">
                        Q{idx + 1}
                      </span>
                      <span className="text-[13px] font-semibold text-[#0F172A]">
                        {turn.userText}
                      </span>
                    </div>
                    <div className="px-5 py-4">
                      <BriefingMarkdown text={turn.answer ?? ""} />
                    </div>
                  </article>
                ))}
              </div>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
