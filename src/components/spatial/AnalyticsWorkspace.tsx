import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { AlertTriangle, CalendarClock, ExternalLink } from "lucide-react";
import type { ComplianceAnalyticsData } from "../AnalyticsDropdown.js";
import type { SupplyChainAnalysis } from "../../../server/supplyChainEngine.js";
import {
  MeterBar,
  MetricGauge,
  ORBIT_ACCENT,
  ORBIT_CYAN,
  ORBIT_WARN,
  Readout,
} from "./Instruments.js";

export function AnalyticsWorkspace({
  analytics,
  supplyChain,
  onLocateOrigin,
}: {
  analytics: ComplianceAnalyticsData | null;
  supplyChain: SupplyChainAnalysis | null;
  onLocateOrigin: (jurisdictionId: string) => void;
}) {
  const totals = analytics?.totals ?? {
    activeRules: 0,
    incidents: 0,
    upcoming: 0,
    reviewedMarkets: 0,
  };

  const hubChart = (supplyChain?.hubComparisons ?? []).map((h) => ({
    name: h.name.split(" ")[0],
    score: h.overallScore,
    tariff: h.estimatedTariffPct,
    days: h.transitDaysToUs,
  }));

  const regionChart = analytics?.byRegion ?? [];
  const categoryChart = analytics?.byCategory ?? [];

  return (
    <div className="fixed inset-0 bg-[#04080B] pt-[62px] pb-4 px-3 sm:px-5 overflow-y-auto">
      <div className="max-w-6xl mx-auto grid gap-4">
        {/* Top Metric Readouts & Gauges */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <Readout label="Active rules" value={totals.activeRules} accent />
          <Readout label="Safety incidents" value={totals.incidents} />
          <Readout label="Upcoming bills" value={totals.upcoming} />
          <Readout label="Reviewed markets" value={totals.reviewedMarkets} />
        </div>

        {/* Hub Scorecard + Rules by Region */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <section className="rounded-[12px] spatial-glass p-4 grid gap-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-[#EBF4FA] m-0">
                Assembly Hub Comparison
              </h2>
              <span className="font-mono-code text-[11px] text-[#00F59B]">
                {supplyChain?.productCategory ?? "Active product"}
              </span>
            </div>

            {hubChart.length > 0 && (
              <div className="h-44 w-full rounded-[8px] border border-[#94C5E8]/15 bg-[#04080B]/75 p-2">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={hubChart}
                    margin={{ top: 8, right: 12, left: -20, bottom: 0 }}
                  >
                    <CartesianGrid
                      stroke="#94C5E8"
                      strokeOpacity={0.12}
                      vertical={false}
                    />
                    <XAxis
                      dataKey="name"
                      tick={{ fill: "#90A8BC", fontSize: 11 }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <YAxis
                      domain={[0, 100]}
                      tick={{ fill: "#7C8E9E", fontSize: 10 }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: "#081118",
                        border: "1px solid rgba(56,189,248,0.35)",
                        borderRadius: "8px",
                        fontSize: "12px",
                        color: "#EBF4FA",
                      }}
                    />
                    <Bar dataKey="score" name="Overall Score" fill={ORBIT_ACCENT} radius={[4, 4, 0, 0]} />
                    <Bar dataKey="tariff" name="Est. Tariff %" fill={ORBIT_WARN} radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}

            <div className="grid gap-2">
              {(supplyChain?.hubComparisons ?? []).map((h) => (
                <MeterBar
                  key={h.id}
                  label={h.name}
                  value={h.overallScore}
                  detail={`${h.overallScore}/100  ~${h.estimatedTariffPct}% duty  ~${h.transitDaysToUs}d`}
                  tone={h.overallScore >= 80 ? "accent" : h.overallScore >= 65 ? "cyan" : "warn"}
                  onClick={() => onLocateOrigin(h.jurisdictionId)}
                />
              ))}
            </div>
          </section>

          <section className="rounded-[12px] spatial-glass p-4 grid gap-3 content-start">
            <h2 className="text-sm font-semibold text-[#EBF4FA] m-0">
              Global Regulatory Density
            </h2>

            <div className="flex items-start justify-around py-1">
              <MetricGauge
                value={totals.activeRules}
                max={Math.max(30, totals.activeRules)}
                label="Active rules"
                sub={`${totals.activeRules}`}
                tone="accent"
                size={90}
              />
              <MetricGauge
                value={totals.incidents}
                max={Math.max(10, totals.incidents)}
                label="Live recalls"
                sub={`${totals.incidents}`}
                tone="danger"
                size={90}
              />
              <MetricGauge
                value={totals.upcoming}
                max={Math.max(10, totals.upcoming)}
                label="Upcoming"
                sub={`${totals.upcoming}`}
                tone="warn"
                size={90}
              />
            </div>

            {regionChart.length > 0 && (
              <div className="h-44 w-full rounded-[8px] border border-[#94C5E8]/15 bg-[#04080B]/75 p-2">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={regionChart}
                    margin={{ top: 8, right: 12, left: -20, bottom: 0 }}
                  >
                    <CartesianGrid
                      stroke="#94C5E8"
                      strokeOpacity={0.12}
                      vertical={false}
                    />
                    <XAxis
                      dataKey="region"
                      tick={{ fill: "#90A8BC", fontSize: 11 }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <YAxis
                      tick={{ fill: "#7C8E9E", fontSize: 10 }}
                      axisLine={false}
                      tickLine={false}
                      allowDecimals={false}
                    />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: "#081118",
                        border: "1px solid rgba(56,189,248,0.35)",
                        borderRadius: "8px",
                        fontSize: "12px",
                        color: "#EBF4FA",
                      }}
                    />
                    <Bar dataKey="rules" name="Rules" radius={[4, 4, 0, 0]}>
                      {regionChart.map((entry, idx) => (
                        <Cell
                          key={entry.region}
                          fill={idx % 2 === 0 ? ORBIT_CYAN : ORBIT_ACCENT}
                        />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}

            {categoryChart.length > 0 && (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {categoryChart.map((c) => (
                  <Readout key={c.category} label={c.category} value={c.count} />
                ))}
              </div>
            )}
          </section>
        </div>

        {/* Live Incidents & Upcoming Bills Feeds */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <section className="rounded-[12px] spatial-glass p-4 grid gap-2.5 content-start">
            <h3 className="text-sm font-semibold text-[#EBF4FA] m-0 flex items-center gap-2">
              <AlertTriangle size={14} className="text-[#F87171]" />
              <span>Live Safety Incidents</span>
            </h3>
            {(analytics?.incidents ?? []).length === 0 ? (
              <div className="text-xs text-[#90A8BC]">No active incidents synced</div>
            ) : (
              (analytics?.incidents ?? []).slice(0, 6).map((inc) => (
                <a
                  key={inc.id}
                  href={inc.sourceUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="rounded-[8px] border border-[#F87171]/25 bg-[#3F1215]/45 hover:bg-[#3F1215]/75 px-3 py-2.5 flex items-start justify-between gap-2 transition-colors"
                >
                  <div className="min-w-0 grid gap-0.5">
                    <span className="text-xs font-semibold text-[#FECACA]">
                      {inc.title}
                    </span>
                    <span className="font-mono-code text-[11px] text-[#FCA5A5]/80">
                      {inc.jurisdictionName} ({inc.date})
                    </span>
                  </div>
                  <ExternalLink size={12} className="text-[#FECACA] shrink-0 mt-0.5" />
                </a>
              ))
            )}
          </section>

          <section className="rounded-[12px] spatial-glass p-4 grid gap-2.5 content-start">
            <h3 className="text-sm font-semibold text-[#EBF4FA] m-0 flex items-center gap-2">
              <CalendarClock size={14} className="text-[#F59E0B]" />
              <span>Upcoming Legislation &amp; Outlook</span>
            </h3>
            {(analytics?.futureOutlook ?? []).length === 0 ? (
              <div className="text-xs text-[#90A8BC]">No pending proposals tracked</div>
            ) : (
              (analytics?.futureOutlook ?? []).slice(0, 6).map((f) => (
                <a
                  key={f.id}
                  href={f.sourceUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="rounded-[8px] border border-[#F59E0B]/25 bg-[#3B2609]/45 hover:bg-[#3B2609]/75 px-3 py-2.5 flex items-start justify-between gap-2 transition-colors"
                >
                  <div className="min-w-0 grid gap-0.5">
                    <span className="text-xs font-semibold text-[#FDE68A]">
                      {f.title}
                    </span>
                    <span className="font-mono-code text-[11px] text-[#FCD34D]/80">
                      {f.jurisdictionName} — {f.timeline}
                    </span>
                  </div>
                  <ExternalLink size={12} className="text-[#FDE68A] shrink-0 mt-0.5" />
                </a>
              ))
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
