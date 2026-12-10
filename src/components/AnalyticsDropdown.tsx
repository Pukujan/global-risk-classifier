import { useState } from "react";
import { Bar, BarChart, Cell, ResponsiveContainer, XAxis, YAxis } from "recharts";
import { AlertTriangle, CalendarClock, ExternalLink, Globe, ShieldCheck, X } from "lucide-react";
import { Button } from "@/components/ui/button";

export interface ComplianceHistoryEvent {
  id: string;
  title: string;
  code: string;
  kind: "rule" | "incident" | "upcoming";
  date: string;
  jurisdictionName: string;
  sourceUrl: string;
}

export interface ComplianceHistoryPoint {
  year: string;
  isForecast: boolean;
  newRules: number;
  cumulativeRules: number;
  batteryRules: number;
  chipRules: number;
  incidents: number;
  upcoming: number;
  events: ComplianceHistoryEvent[];
}

export interface ComplianceAnalyticsData {
  totals: {
    activeRules: number;
    incidents: number;
    upcoming: number;
    reviewedMarkets: number;
  };
  byRegion: Array<{
    region: string;
    rules: number;
    upcoming: number;
    incidents: number;
  }>;
  byCategory: Array<{ key?: string; category: string; count: number }>;
  historyTimeline?: ComplianceHistoryPoint[];
  activityHistory?: Array<{ date: string; guides: number }>;
  incidents: Array<{
    id: string;
    title: string;
    jurisdictionName: string;
    date: string;
    summary: string;
    sourceTitle: string;
    sourceUrl: string;
    feedKey?: "fedreg" | "cpsc" | "legistar";
  }>;
  futureOutlook: Array<{
    id: string;
    title: string;
    jurisdictionName: string;
    timeline: string;
    impact: string;
    sourceTitle: string;
    sourceUrl: string;
    feedKey?: "fedreg" | "cpsc" | "legistar";
  }>;
  activeRulesList: Array<{
    id: string;
    code: string;
    title: string;
    jurisdictionId?: string;
    jurisdictionName: string;
    region?: string;
    productTypes?: string[];
    domains?: Array<"safety" | "trade" | "export" | "env">;
    effectiveDate?: string;
    sourceTitle: string;
    sourceUrl: string;
  }>;
}

type AnalyticsTab = "overview" | "rules" | "incidents" | "forecast";

export function AnalyticsDropdown({
  data,
  onOpenFullGlobe,
  onClose,
}: {
  data: ComplianceAnalyticsData | null;
  onOpenFullGlobe: () => void;
  onClose: () => void;
}) {
  const [tab, setTab] = useState<AnalyticsTab>("overview");

  return (
    <div className="absolute left-0 top-12 w-[390px] max-w-[calc(100vw-32px)] max-h-[82vh] flex flex-col rounded-[10px] border-[1.5px] border-[#111110]/22 bg-[#FFFFFF] shadow-[3px_3px_0_rgba(17,17,16,0.14)] z-40 overflow-hidden fade-slide-in">
      <div className="px-4 py-3 shrink-0 border-b border-[#111110]/14 flex items-center justify-between gap-2 bg-[#FAF9F6]">
        <div className="flex items-center gap-2">
          <ShieldCheck size={15} className="text-[#0B4F3A]" />
          <span className="text-sm font-semibold text-[#111110]">
            Risk &amp; Compliance
          </span>
        </div>
        <button
          type="button"
          aria-label="Close"
          onClick={onClose}
          className="h-8 w-8 rounded-[8px] border border-[#111110]/18 bg-[#FFFFFF] text-[#111110] hover:bg-[#F1EFE9] flex items-center justify-center cursor-pointer"
        >
          <X size={14} />
        </button>
      </div>

      {/* In-Place Tab Bar */}
      <div className="px-3 py-2 shrink-0 border-b border-[#111110]/12 bg-[#FAF9F6] grid grid-cols-4 gap-1">
        {(
          [
            ["overview", "Overview"],
            ["rules", "Rules"],
            ["incidents", "Incidents"],
            ["forecast", "Forecast"],
          ] as Array<[AnalyticsTab, string]>
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className={`min-h-[34px] rounded-[6px] text-xs font-semibold cursor-pointer transition-colors ${
              tab === id
                ? "bg-[#0B4F3A] text-[#FAF9F6]"
                : "bg-[#FFFFFF] text-[#3D3C38] border border-[#111110]/14 hover:bg-[#F1EFE9] hover:text-[#111110]"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      <div className="p-4 flex-1 overflow-y-auto grid gap-4 content-start">
        {tab === "overview" && (
          <>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setTab("rules")}
                className="text-left rounded-[8px] border-[1.5px] border-[#083D2C]/25 bg-[#D7ECE2] hover:bg-[#C7E4D6] p-2.5 grid gap-0.5 cursor-pointer transition-colors"
              >
                <span className="text-xs font-medium text-[#083D2C]">Active rules</span>
                <strong className="text-lg font-semibold text-[#083D2C]">
                  {data?.totals.activeRules ?? 0}
                </strong>
              </button>
              <button
                type="button"
                onClick={() => setTab("incidents")}
                className="text-left rounded-[8px] border-[1.5px] border-[#7A2318]/25 bg-[#F8E3DF] hover:bg-[#F3D3CD] p-2.5 grid gap-0.5 cursor-pointer transition-colors"
              >
                <span className="text-xs font-medium text-[#7A2318]">Incidents</span>
                <strong className="text-lg font-semibold text-[#7A2318]">
                  {data?.totals.incidents ?? 0}
                </strong>
              </button>
              <button
                type="button"
                onClick={() => setTab("forecast")}
                className="text-left rounded-[8px] border-[1.5px] border-[#4F3205]/25 bg-[#F6E4C4] hover:bg-[#EFD7AC] p-2.5 grid gap-0.5 cursor-pointer transition-colors"
              >
                <span className="text-xs font-medium text-[#4F3205]">Upcoming</span>
                <strong className="text-lg font-semibold text-[#4F3205]">
                  {data?.totals.upcoming ?? 0}
                </strong>
              </button>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenFullGlobe();
                }}
                className="text-left rounded-[8px] border-[1.5px] border-[#103252]/25 bg-[#DBE9F5] hover:bg-[#CBE0F2] p-2.5 grid gap-0.5 cursor-pointer transition-colors"
              >
                <span className="text-xs font-medium text-[#103252]">Markets</span>
                <strong className="text-lg font-semibold text-[#103252]">
                  {data?.totals.reviewedMarkets ?? 0}
                </strong>
              </button>
            </div>

            {data?.byRegion && (
              <div className="grid gap-1.5">
                <span className="text-xs font-semibold text-[#111110]">
                  Active rules by region
                </span>
                <div className="h-32 w-full rounded-[8px] border border-[#111110]/14 bg-[#FAF9F6] p-2">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={data.byRegion}
                      margin={{ top: 4, right: 6, left: -24, bottom: 0 }}
                    >
                      <XAxis
                        dataKey="region"
                        tick={{ fill: "#3D3C38", fontSize: 10.5 }}
                        axisLine={false}
                        tickLine={false}
                      />
                      <YAxis
                        tick={{ fill: "#3D3C38", fontSize: 10 }}
                        axisLine={false}
                        tickLine={false}
                        allowDecimals={false}
                      />
                      <Bar dataKey="rules" radius={[4, 4, 0, 0]}>
                        {data.byRegion.map((entry, idx) => (
                          <Cell
                            key={entry.region}
                            fill={
                              idx === 0
                                ? "#0B4F3A"
                                : idx === 1
                                ? "#235C8D"
                                : idx === 2
                                ? "#A86C14"
                                : "#3FA37A"
                            }
                          />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
            )}

            {data?.byCategory && (
              <div className="grid gap-1.5">
                <span className="text-xs font-semibold text-[#111110]">
                  Rules by product
                </span>
                <div className="h-28 w-full rounded-[8px] border border-[#111110]/14 bg-[#FAF9F6] p-2">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={data.byCategory}
                      margin={{ top: 4, right: 6, left: -24, bottom: 0 }}
                    >
                      <XAxis
                        dataKey="category"
                        tick={{ fill: "#3D3C38", fontSize: 11 }}
                        axisLine={false}
                        tickLine={false}
                      />
                      <YAxis
                        tick={{ fill: "#3D3C38", fontSize: 10 }}
                        axisLine={false}
                        tickLine={false}
                        allowDecimals={false}
                      />
                      <Bar dataKey="count" radius={[4, 4, 0, 0]} fill="#0B4F3A" />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
            )}
          </>
        )}

        {tab === "rules" && (
          <div className="grid gap-2">
            {(data?.activeRulesList ?? []).map((rule) => (
              <div
                key={rule.id}
                className="rounded-[8px] border border-[#111110]/14 bg-[#FAF9F6] p-3 grid gap-1.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono-code text-[11px] font-semibold px-1.5 py-0.5 rounded-[5px] bg-[#D7ECE2] text-[#083D2C]">
                    {rule.code}
                  </span>
                  <span className="text-xs text-[#3D3C38] truncate">
                    {rule.jurisdictionName}
                  </span>
                </div>
                <strong className="text-xs font-semibold text-[#111110] leading-snug">
                  {rule.title}
                </strong>
                <a
                  href={rule.sourceUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-xs font-medium text-[#0B4F3A] underline underline-offset-2"
                >
                  <span>{rule.sourceTitle}</span>
                  <ExternalLink size={11} />
                </a>
              </div>
            ))}
          </div>
        )}

        {tab === "incidents" && (
          <div className="grid gap-2.5">
            {(data?.incidents ?? []).map((inc) => (
              <div
                key={inc.id}
                className="rounded-[8px] border-[1.5px] border-[#7A2318]/25 bg-[#F8E3DF]/55 p-3 grid gap-1.5"
              >
                <div className="flex items-start gap-2">
                  <AlertTriangle
                    size={15}
                    className="text-[#7A2318] shrink-0 mt-0.5"
                  />
                  <strong className="text-xs font-semibold text-[#111110] leading-snug">
                    {inc.title}
                  </strong>
                </div>
                <p className="m-0 text-xs text-[#3D3C38] leading-relaxed">
                  {inc.summary}
                </p>
                <div className="flex items-center justify-between gap-2 pt-0.5">
                  <span className="font-mono-code text-[11px] text-[#7A2318]">
                    {inc.date}
                  </span>
                  <a
                    href={inc.sourceUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-xs font-medium text-[#0B4F3A] underline underline-offset-2"
                  >
                    <span>{inc.sourceTitle}</span>
                    <ExternalLink size={11} />
                  </a>
                </div>
              </div>
            ))}
          </div>
        )}

        {tab === "forecast" && (
          <div className="grid gap-2.5">
            {(data?.futureOutlook ?? []).map((item) => (
              <div
                key={item.id}
                className="rounded-[8px] border-[1.5px] border-[#4F3205]/22 bg-[#F6E4C4]/45 p-3 grid gap-1.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#4F3205]">
                    <CalendarClock size={12} />
                    <span>{item.timeline}</span>
                  </span>
                  <span className="text-[11px] text-[#3D3C38] truncate">
                    {item.jurisdictionName}
                  </span>
                </div>
                <strong className="text-xs font-semibold text-[#111110] leading-snug">
                  {item.title}
                </strong>
                <p className="m-0 text-xs text-[#3D3C38] leading-relaxed">
                  {item.impact}
                </p>
                <a
                  href={item.sourceUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-xs font-medium text-[#0B4F3A] underline underline-offset-2"
                >
                  <span>{item.sourceTitle}</span>
                  <ExternalLink size={11} />
                </a>
              </div>
            ))}
          </div>
        )}

        <div className="pt-2 border-t border-[#111110]/12">
          <Button
            type="button"
            variant="brand"
            size="sm"
            className="w-full"
            onClick={() => {
              onClose();
              onOpenFullGlobe();
            }}
          >
            <Globe size={14} />
            <span>Open full-screen globe</span>
          </Button>
        </div>
      </div>
    </div>
  );
}
