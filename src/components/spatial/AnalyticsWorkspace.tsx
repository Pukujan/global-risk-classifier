import { useState } from "react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  AlertTriangle,
  BookOpen,
  CalendarClock,
  ChevronDown,
  ChevronRight,
  ExternalLink,
  FileText,
  Globe,
  History,
  MapPin,
  MessageSquare,
  ShieldCheck,
  TrendingUp,
  X,
} from "lucide-react";
import type { ComplianceAnalyticsData } from "../AnalyticsDropdown.js";
import type { LocationAnalyticsItem } from "../FullScreenGlobe.js";
import type { SupplyChainAnalysis } from "../../../server/supplyChainEngine.js";
import {
  MeterBar,
  MetricGauge,
  ORBIT_ACCENT,
  ORBIT_CYAN,
  ORBIT_DANGER,
  ORBIT_WARN,
} from "./Instruments.js";

type DrillTab = "none" | "rules" | "incidents" | "upcoming" | "markets";
type HistoryMode = "cumulative" | "sector" | "yearly";
type OpenFeedKey = "fedreg" | "cpsc" | "legistar";

interface FormattedFeedDoc {
  id: string;
  title: string;
  docType: string;
  publishedDate: string;
  agency: string;
  summary: string;
  webUrl: string;
  pdfUrl: string | null;
}

interface FormattedFeedResponse {
  feedTitle: string;
  portalUrl: string;
  items: FormattedFeedDoc[];
}

export function AnalyticsWorkspace({
  analytics,
  supplyChain,
  locations,
  onLocateOrigin,
  onAskRule,
}: {
  analytics: ComplianceAnalyticsData | null;
  supplyChain: SupplyChainAnalysis | null;
  locations: LocationAnalyticsItem[];
  onLocateOrigin: (jurisdictionId: string) => void;
  onAskRule: (question: string) => void;
}) {
  const [activeDrill, setActiveDrill] = useState<DrillTab>("none");
  const [historyMode, setHistoryMode] = useState<HistoryMode>("cumulative");
  const [selectedYear, setSelectedYear] = useState<string | null>(null);
  const [densityView, setDensityView] = useState<
    "none" | "rules" | "incidents" | "upcoming"
  >("none");
  const [selectedRegion, setSelectedRegion] = useState<string | null>(null);
  const [selectedCategory, setSelectedCategory] = useState<string | null>(null);
  const [readerOpen, setReaderOpen] = useState(false);
  const [readerLoading, setReaderLoading] = useState(false);
  const [readerData, setReaderData] = useState<FormattedFeedResponse | null>(
    null
  );

  const handleOpenFeedReader = async (feedKey: OpenFeedKey) => {
    setReaderOpen(true);
    setReaderLoading(true);
    setReaderData(null);
    try {
      const res = await fetch(`/api/sources/feed?key=${feedKey}`);
      const json = (await res.json()) as FormattedFeedResponse;
      setReaderData(json);
    } catch {
      setReaderData({
        feedTitle: "Official Source Feed",
        portalUrl:
          feedKey === "fedreg"
            ? "https://www.federalregister.gov/documents/search?conditions%5Bterm%5D=lithium-ion+bicycle+battery"
            : feedKey === "cpsc"
            ? "https://www.cpsc.gov/Recalls"
            : "https://legistar.council.nyc.gov/Legislation.aspx",
        items: [],
      });
    } finally {
      setReaderLoading(false);
    }
  };

  const totals = analytics?.totals ?? {
    activeRules: 0,
    incidents: 0,
    upcoming: 0,
    reviewedMarkets: 0,
  };

  const toggleDrill = (tab: Exclude<DrillTab, "none">) => {
    setActiveDrill((prev) => (prev === tab ? "none" : tab));
  };

  const historyTimeline = analytics?.historyTimeline ?? [];
  const activityHistory = analytics?.activityHistory ?? [];
  const activeYearBucket = selectedYear
    ? historyTimeline.find((pt) => pt.year === selectedYear) ?? null
    : null;

  const hubChart = (supplyChain?.hubComparisons ?? []).map((h) => ({
    name: h.name.split(" ")[0],
    jurisdictionId: h.jurisdictionId,
    score: h.overallScore,
    tariff: h.estimatedTariffPct,
    days: h.transitDaysToUs,
  }));

  const regionChart = analytics?.byRegion ?? [];
  const categoryChart = analytics?.byCategory ?? [];

  const categoryTypeMap: Record<string, string> = {
    "E-bike": "ebike",
    Battery: "replacement_battery",
    Charger: "charger",
    Chip: "semiconductor",
  };

  const filteredDensityRules = (analytics?.activeRulesList ?? []).filter((r) => {
    if (selectedRegion && r.region && r.region !== selectedRegion) return false;
    if (selectedCategory) {
      const targetType = categoryTypeMap[selectedCategory];
      if (targetType && r.productTypes && !r.productTypes.includes(targetType)) {
        return false;
      }
    }
    return true;
  });

  const kpiCards: Array<{
    id: Exclude<DrillTab, "none">;
    label: string;
    value: number;
    accentCls: string;
  }> = [
    {
      id: "rules",
      label: "Active rules",
      value: totals.activeRules,
      accentCls: "text-[#00F59B]",
    },
    {
      id: "incidents",
      label: "Safety incidents",
      value: totals.incidents,
      accentCls: "text-[#F87171]",
    },
    {
      id: "upcoming",
      label: "Upcoming bills",
      value: totals.upcoming,
      accentCls: "text-[#F59E0B]",
    },
    {
      id: "markets",
      label: "Reviewed markets",
      value: totals.reviewedMarkets,
      accentCls: "text-[#38BDF8]",
    },
  ];

  return (
    <div className="fixed inset-0 bg-[#04080B] pt-[62px] pb-4 px-3 sm:px-5 overflow-y-auto">
      <div className="max-w-6xl mx-auto grid gap-4">
        {/* Clickable Top KPI Cards */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          {kpiCards.map((card) => {
            const isOpen = activeDrill === card.id;
            return (
              <button
                key={card.id}
                type="button"
                aria-expanded={isOpen}
                onClick={() => toggleDrill(card.id)}
                className={`text-left rounded-[10px] border px-3.5 py-2.5 flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                  isOpen
                    ? "border-[#00F59B] bg-[#00F59B]/12"
                    : "border-[#94C5E8]/18 bg-[#0D1924]/75 hover:border-[#38BDF8]/55 hover:bg-[#0D1924]"
                }`}
              >
                <div className="min-w-0">
                  <div className="text-[11px] font-medium text-[#90A8BC] truncate">
                    {card.label}
                  </div>
                  <div
                    className={`mt-0.5 font-mono-code text-lg font-semibold ${card.accentCls}`}
                  >
                    {card.value}
                  </div>
                </div>
                <span className="text-[#90A8BC] shrink-0">
                  {isOpen ? (
                    <ChevronDown size={15} className="text-[#00F59B]" />
                  ) : (
                    <ChevronRight size={15} />
                  )}
                </span>
              </button>
            );
          })}
        </div>

        {/* Interactive Drill-Down Panel for Clicked KPI Card */}
        {activeDrill !== "none" && (
          <section className="rounded-[12px] spatial-glass p-4 grid gap-3 fade-slide-in">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                {activeDrill === "rules" && (
                  <ShieldCheck size={15} className="text-[#00F59B]" />
                )}
                {activeDrill === "incidents" && (
                  <AlertTriangle size={15} className="text-[#F87171]" />
                )}
                {activeDrill === "upcoming" && (
                  <CalendarClock size={15} className="text-[#F59E0B]" />
                )}
                {activeDrill === "markets" && (
                  <Globe size={15} className="text-[#38BDF8]" />
                )}
                <h2 className="text-sm font-semibold text-[#EBF4FA] m-0">
                  {activeDrill === "rules"
                    ? `All Active Rules (${analytics?.activeRulesList.length ?? 0})`
                    : activeDrill === "incidents"
                    ? `Live Safety Incidents (${analytics?.incidents.length ?? 0})`
                    : activeDrill === "upcoming"
                    ? `Upcoming Bills & Outlook (${analytics?.futureOutlook.length ?? 0})`
                    : `Reviewed Markets (${locations.length})`}
                </h2>
              </div>
              <button
                type="button"
                aria-label="Close breakdown"
                onClick={() => setActiveDrill("none")}
                className="h-7 w-7 rounded-[6px] border border-[#94C5E8]/20 bg-[#0D1924] text-[#90A8BC] hover:text-[#EBF4FA] flex items-center justify-center cursor-pointer"
              >
                <X size={13} />
              </button>
            </div>

            {activeDrill === "rules" && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2 max-h-[42vh] overflow-y-auto pr-1">
                {(analytics?.activeRulesList ?? []).map((rule) => (
                  <div
                    key={rule.id}
                    className="rounded-[8px] border border-[#94C5E8]/16 bg-[#0D1924]/75 p-3 grid gap-1.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="text-xs font-semibold text-[#EBF4FA] leading-snug">
                        {rule.title}
                      </span>
                      <span className="font-mono-code text-[10px] px-1.5 py-0.5 rounded-[5px] border border-[#00F59B]/35 bg-[#00F59B]/10 text-[#00F59B] shrink-0">
                        {rule.code}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2 text-[11px] text-[#90A8BC]">
                      <span>{rule.jurisdictionName}</span>
                      <div className="flex items-center gap-2.5 shrink-0">
                        <button
                          type="button"
                          onClick={() =>
                            onAskRule(
                              `Explain ${rule.title} (${rule.code}) in ${rule.jurisdictionName} in plain English`
                            )
                          }
                          className="inline-flex items-center gap-1 text-[#00F59B] hover:underline font-medium cursor-pointer"
                        >
                          <MessageSquare size={11} />
                          <span>Explain</span>
                        </button>
                        <a
                          href={rule.sourceUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-[#38BDF8] hover:underline"
                        >
                          <span>Source</span>
                          <ExternalLink size={10} />
                        </a>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {activeDrill === "incidents" && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2 max-h-[42vh] overflow-y-auto pr-1">
                {(analytics?.incidents ?? []).length === 0 ? (
                  <div className="text-xs text-[#90A8BC]">None active</div>
                ) : (
                  (analytics?.incidents ?? []).map((inc) =>
                    inc.feedKey ? (
                      <button
                        key={inc.id}
                        type="button"
                        onClick={() => handleOpenFeedReader(inc.feedKey!)}
                        className="text-left rounded-[8px] border border-[#F87171]/30 bg-[#3F1215]/50 hover:bg-[#3F1215]/80 p-3 grid gap-1.5 cursor-pointer transition-colors"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <span className="text-xs font-semibold text-[#FECACA]">
                            {inc.title}
                          </span>
                          <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-[4px] border border-[#FECACA]/35 bg-[#081118]/50 text-[10px] font-semibold text-[#FECACA] shrink-0">
                            <BookOpen size={10} />
                            <span>Read</span>
                          </span>
                        </div>
                        <span className="font-mono-code text-[11px] text-[#FCA5A5]/80">
                          {inc.jurisdictionName} ({inc.date})
                        </span>
                        {inc.summary && (
                          <span className="text-xs text-[#FEE2E2]/80 leading-relaxed">
                            {inc.summary}
                          </span>
                        )}
                      </button>
                    ) : (
                      <a
                        key={inc.id}
                        href={inc.sourceUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="rounded-[8px] border border-[#F87171]/30 bg-[#3F1215]/50 hover:bg-[#3F1215]/80 p-3 grid gap-1 transition-colors"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <span className="text-xs font-semibold text-[#FECACA]">
                            {inc.title}
                          </span>
                          <ExternalLink
                            size={12}
                            className="text-[#FECACA] shrink-0 mt-0.5"
                          />
                        </div>
                        <span className="font-mono-code text-[11px] text-[#FCA5A5]/80">
                          {inc.jurisdictionName} ({inc.date})
                        </span>
                        {inc.summary && (
                          <span className="text-xs text-[#FEE2E2]/80 leading-relaxed">
                            {inc.summary}
                          </span>
                        )}
                      </a>
                    )
                  )
                )}
              </div>
            )}

            {activeDrill === "upcoming" && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2 max-h-[42vh] overflow-y-auto pr-1">
                {(analytics?.futureOutlook ?? []).length === 0 ? (
                  <div className="text-xs text-[#90A8BC]">None tracked</div>
                ) : (
                  (analytics?.futureOutlook ?? []).map((f) =>
                    f.feedKey ? (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => handleOpenFeedReader(f.feedKey!)}
                        className="text-left rounded-[8px] border border-[#F59E0B]/30 bg-[#3B2609]/50 hover:bg-[#3B2609]/80 p-3 grid gap-1.5 cursor-pointer transition-colors"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <span className="text-xs font-semibold text-[#FDE68A]">
                            {f.title}
                          </span>
                          <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-[4px] border border-[#FDE68A]/35 bg-[#081118]/50 text-[10px] font-semibold text-[#FDE68A] shrink-0">
                            <BookOpen size={10} />
                            <span>Read</span>
                          </span>
                        </div>
                        <span className="font-mono-code text-[11px] text-[#FCD34D]/80">
                          {f.jurisdictionName} — {f.timeline}
                        </span>
                        {f.impact && (
                          <span className="text-xs text-[#FEF3C7]/80 leading-relaxed">
                            {f.impact}
                          </span>
                        )}
                      </button>
                    ) : (
                      <a
                        key={f.id}
                        href={f.sourceUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="rounded-[8px] border border-[#F59E0B]/30 bg-[#3B2609]/50 hover:bg-[#3B2609]/80 p-3 grid gap-1 transition-colors"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <span className="text-xs font-semibold text-[#FDE68A]">
                            {f.title}
                          </span>
                          <ExternalLink
                            size={12}
                            className="text-[#FDE68A] shrink-0 mt-0.5"
                          />
                        </div>
                        <span className="font-mono-code text-[11px] text-[#FCD34D]/80">
                          {f.jurisdictionName} — {f.timeline}
                        </span>
                        {f.impact && (
                          <span className="text-xs text-[#FEF3C7]/80 leading-relaxed">
                            {f.impact}
                          </span>
                        )}
                      </a>
                    )
                  )
                )}
              </div>
            )}

            {activeDrill === "markets" && (
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2 max-h-[42vh] overflow-y-auto pr-1">
                {locations.map((loc) => (
                  <button
                    key={loc.id}
                    type="button"
                    onClick={() => onLocateOrigin(loc.id)}
                    className="rounded-[8px] border border-[#94C5E8]/18 bg-[#0D1924]/75 hover:border-[#00F59B]/55 p-2.5 text-left grid gap-1 cursor-pointer transition-colors"
                  >
                    <div className="flex items-center justify-between gap-1.5">
                      <span className="text-xs font-semibold text-[#EBF4FA] truncate">
                        {loc.name.split(",")[0]}
                      </span>
                      <span className="font-mono-code text-[10px] text-[#38BDF8] shrink-0">
                        {loc.code}
                      </span>
                    </div>
                    <div className="flex items-center gap-2 font-mono-code text-[10px] text-[#90A8BC]">
                      <span>{loc.totalRules} rules</span>
                      <span>{loc.incidentsCount} alerts</span>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </section>
        )}

        {/* Regulatory History & Outlook Timeline (2019–2027) */}
        {historyTimeline.length > 0 && (
          <section className="rounded-[12px] spatial-glass p-4 grid gap-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <TrendingUp size={15} className="text-[#00F59B]" />
                <h2 className="text-sm font-semibold text-[#EBF4FA] m-0">
                  Regulatory History &amp; Outlook (2019–2027)
                </h2>
              </div>

              <div className="flex items-center gap-1 rounded-[8px] border border-[#94C5E8]/18 bg-[#04080B]/75 p-0.5">
                {(
                  [
                    ["cumulative", "Cumulative"],
                    ["sector", "By sector"],
                    ["yearly", "Yearly"],
                  ] as Array<[HistoryMode, string]>
                ).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    aria-pressed={historyMode === id}
                    onClick={() => setHistoryMode(id)}
                    className={`px-2.5 py-1 rounded-[6px] text-[11px] font-semibold cursor-pointer transition-colors ${
                      historyMode === id
                        ? "bg-[#00F59B]/18 text-[#00F59B] border border-[#00F59B]/45"
                        : "text-[#90A8BC] hover:text-[#EBF4FA] border border-transparent"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div className="h-52 w-full rounded-[8px] border border-[#94C5E8]/15 bg-[#04080B]/75 p-2.5">
              <ResponsiveContainer width="100%" height="100%">
                {historyMode === "cumulative" ? (
                  <AreaChart
                    data={historyTimeline}
                    margin={{ top: 8, right: 16, left: -18, bottom: 0 }}
                  >
                    <CartesianGrid
                      stroke="#94C5E8"
                      strokeOpacity={0.12}
                      vertical={false}
                    />
                    <XAxis
                      dataKey="year"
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
                    <Area
                      type="monotone"
                      dataKey="cumulativeRules"
                      name="Total rules in force"
                      stroke={ORBIT_ACCENT}
                      strokeWidth={2}
                      fill={ORBIT_ACCENT}
                      fillOpacity={0.16}
                    />
                    <Area
                      type="monotone"
                      dataKey="newRules"
                      name="New rules that year"
                      stroke={ORBIT_CYAN}
                      strokeWidth={2}
                      fill={ORBIT_CYAN}
                      fillOpacity={0.12}
                    />
                  </AreaChart>
                ) : historyMode === "sector" ? (
                  <LineChart
                    data={historyTimeline}
                    margin={{ top: 8, right: 16, left: -18, bottom: 0 }}
                  >
                    <CartesianGrid
                      stroke="#94C5E8"
                      strokeOpacity={0.12}
                      vertical={false}
                    />
                    <XAxis
                      dataKey="year"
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
                    <Line
                      type="monotone"
                      dataKey="batteryRules"
                      name="E-bike & Battery rules"
                      stroke={ORBIT_ACCENT}
                      strokeWidth={2.2}
                      dot={{ r: 3.5, fill: ORBIT_ACCENT }}
                    />
                    <Line
                      type="monotone"
                      dataKey="chipRules"
                      name="AI & Chip controls"
                      stroke={ORBIT_CYAN}
                      strokeWidth={2.2}
                      dot={{ r: 3.5, fill: ORBIT_CYAN }}
                    />
                  </LineChart>
                ) : (
                  <BarChart
                    data={historyTimeline}
                    margin={{ top: 8, right: 16, left: -18, bottom: 0 }}
                  >
                    <CartesianGrid
                      stroke="#94C5E8"
                      strokeOpacity={0.12}
                      vertical={false}
                    />
                    <XAxis
                      dataKey="year"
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
                    <Bar
                      dataKey="newRules"
                      name="New active rules"
                      fill={ORBIT_ACCENT}
                      radius={[4, 4, 0, 0]}
                    />
                    <Bar
                      dataKey="incidents"
                      name="Safety incidents"
                      fill={ORBIT_DANGER}
                      radius={[4, 4, 0, 0]}
                    />
                    <Bar
                      dataKey="upcoming"
                      name="Upcoming / bills"
                      fill={ORBIT_WARN}
                      radius={[4, 4, 0, 0]}
                    />
                  </BarChart>
                )}
              </ResponsiveContainer>
            </div>

            {/* Clickable Year Selector for Inspecting Exact Historical Milestones */}
            <div className="flex flex-wrap items-center gap-1.5">
              {historyTimeline.map((pt) => {
                const isSel = selectedYear === pt.year;
                const count = pt.events.length;
                return (
                  <button
                    key={pt.year}
                    type="button"
                    aria-pressed={isSel}
                    onClick={() =>
                      setSelectedYear((prev) =>
                        prev === pt.year ? null : pt.year
                      )
                    }
                    className={`px-2.5 py-1 rounded-[7px] border font-mono-code text-[11px] font-semibold flex items-center gap-1.5 cursor-pointer transition-colors ${
                      isSel
                        ? "border-[#00F59B] bg-[#00F59B]/16 text-[#00F59B]"
                        : pt.isForecast
                        ? "border-[#F59E0B]/40 bg-[#3B2609]/45 text-[#FDE68A] hover:border-[#F59E0B]"
                        : "border-[#94C5E8]/18 bg-[#0D1924]/75 text-[#BDD0E0] hover:border-[#38BDF8]/55"
                    }`}
                  >
                    <span>{pt.year}</span>
                    <span className="text-[10px] opacity-75">({count})</span>
                  </button>
                );
              })}
            </div>

            {activeYearBucket && (
              <div className="rounded-[9px] border border-[#38BDF8]/30 bg-[#081522]/90 p-3 grid gap-2 fade-slide-in">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[#EBF4FA]">
                    {activeYearBucket.isForecast
                      ? `${activeYearBucket.year} Scheduled & Forecast Milestones (${activeYearBucket.events.length})`
                      : `${activeYearBucket.year} Enforcement Milestones (${activeYearBucket.events.length})`}
                  </span>
                  <button
                    type="button"
                    onClick={() => setSelectedYear(null)}
                    className="text-[11px] text-[#90A8BC] hover:text-[#EBF4FA] cursor-pointer"
                  >
                    Close
                  </button>
                </div>

                {activeYearBucket.events.length === 0 ? (
                  <div className="text-xs text-[#90A8BC]">None recorded</div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2 max-h-[30vh] overflow-y-auto pr-1">
                    {activeYearBucket.events.map((ev) => (
                      <div
                        key={ev.id}
                        className="rounded-[8px] border border-[#94C5E8]/16 bg-[#0D1924]/80 p-2.5 grid gap-1"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <span className="text-xs font-semibold text-[#EBF4FA] leading-snug">
                            {ev.title}
                          </span>
                          <span
                            className={`font-mono-code text-[10px] px-1.5 py-0.5 rounded-[4px] border shrink-0 ${
                              ev.kind === "incident"
                                ? "border-[#F87171]/45 bg-[#3F1215]/70 text-[#FECACA]"
                                : ev.kind === "upcoming"
                                ? "border-[#F59E0B]/45 bg-[#3B2609]/70 text-[#FDE68A]"
                                : "border-[#00F59B]/35 bg-[#00F59B]/10 text-[#00F59B]"
                            }`}
                          >
                            {ev.code}
                          </span>
                        </div>
                        <div className="flex items-center justify-between gap-2 text-[11px] text-[#90A8BC]">
                          <span className="truncate">
                            {ev.jurisdictionName} ({ev.date})
                          </span>
                          <div className="flex items-center gap-2 shrink-0">
                            <button
                              type="button"
                              onClick={() =>
                                onAskRule(
                                  `Explain ${ev.title} in ${ev.jurisdictionName} (${ev.date}) in plain English`
                                )
                              }
                              className="inline-flex items-center gap-1 text-[#00F59B] hover:underline font-medium cursor-pointer"
                            >
                              <MessageSquare size={10} />
                              <span>Explain</span>
                            </button>
                            {ev.sourceUrl && (
                              <a
                                href={ev.sourceUrl}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex items-center gap-1 text-[#38BDF8] hover:underline"
                              >
                                <span>Source</span>
                                <ExternalLink size={10} />
                              </a>
                            )}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </section>
        )}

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
                    <Bar
                      dataKey="score"
                      name="Overall Score"
                      fill={ORBIT_ACCENT}
                      radius={[4, 4, 0, 0]}
                      cursor="pointer"
                      onClick={(barData) => {
                        const jId = (
                          barData as unknown as { jurisdictionId?: string }
                        )?.jurisdictionId;
                        if (jId) onLocateOrigin(jId);
                      }}
                    />
                    <Bar
                      dataKey="tariff"
                      name="Est. Tariff %"
                      fill={ORBIT_WARN}
                      radius={[4, 4, 0, 0]}
                      cursor="pointer"
                      onClick={(barData) => {
                        const jId = (
                          barData as unknown as { jurisdictionId?: string }
                        )?.jurisdictionId;
                        if (jId) onLocateOrigin(jId);
                      }}
                    />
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
                  tone={
                    h.overallScore >= 80
                      ? "accent"
                      : h.overallScore >= 65
                      ? "cyan"
                      : "warn"
                  }
                  onClick={() => onLocateOrigin(h.jurisdictionId)}
                />
              ))}
            </div>
          </section>

          <section className="rounded-[12px] spatial-glass p-4 grid gap-3 content-start">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-[#EBF4FA] m-0">
                Global Regulatory Density
              </h2>
              {(selectedRegion || selectedCategory || densityView !== "none") && (
                <button
                  type="button"
                  onClick={() => {
                    setSelectedRegion(null);
                    setSelectedCategory(null);
                    setDensityView("none");
                  }}
                  className="text-[11px] font-medium text-[#38BDF8] hover:underline cursor-pointer"
                >
                  Clear filter
                </button>
              )}
            </div>

            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                aria-pressed={densityView === "rules"}
                onClick={() =>
                  setDensityView((prev) =>
                    prev === "rules" && !selectedRegion && !selectedCategory
                      ? "none"
                      : "rules"
                  )
                }
                className={`rounded-[10px] border py-2 px-1 flex flex-col items-center cursor-pointer transition-colors ${
                  densityView === "rules"
                    ? "border-[#00F59B]/60 bg-[#00F59B]/10"
                    : "border-[#94C5E8]/14 bg-[#0D1924]/55 hover:border-[#38BDF8]/45"
                }`}
              >
                <MetricGauge
                  value={totals.activeRules}
                  max={Math.max(30, totals.activeRules)}
                  label="Active rules"
                  tone="accent"
                  size={84}
                />
              </button>
              <button
                type="button"
                aria-pressed={densityView === "incidents"}
                onClick={() =>
                  setDensityView((prev) =>
                    prev === "incidents" ? "none" : "incidents"
                  )
                }
                className={`rounded-[10px] border py-2 px-1 flex flex-col items-center cursor-pointer transition-colors ${
                  densityView === "incidents"
                    ? "border-[#F87171]/60 bg-[#3F1215]/45"
                    : "border-[#94C5E8]/14 bg-[#0D1924]/55 hover:border-[#38BDF8]/45"
                }`}
              >
                <MetricGauge
                  value={totals.incidents}
                  max={Math.max(10, totals.incidents)}
                  label="Live recalls"
                  tone="danger"
                  size={84}
                />
              </button>
              <button
                type="button"
                aria-pressed={densityView === "upcoming"}
                onClick={() =>
                  setDensityView((prev) =>
                    prev === "upcoming" ? "none" : "upcoming"
                  )
                }
                className={`rounded-[10px] border py-2 px-1 flex flex-col items-center cursor-pointer transition-colors ${
                  densityView === "upcoming"
                    ? "border-[#F59E0B]/60 bg-[#3B2609]/45"
                    : "border-[#94C5E8]/14 bg-[#0D1924]/55 hover:border-[#38BDF8]/45"
                }`}
              >
                <MetricGauge
                  value={totals.upcoming}
                  max={Math.max(10, totals.upcoming)}
                  label="Upcoming"
                  tone="warn"
                  size={84}
                />
              </button>
            </div>

            {regionChart.length > 0 && (
              <div className="grid gap-2">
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
                        cursor={{ fill: "rgba(56,189,248,0.08)" }}
                        contentStyle={{
                          backgroundColor: "#081118",
                          border: "1px solid rgba(56,189,248,0.35)",
                          borderRadius: "8px",
                          fontSize: "12px",
                          color: "#EBF4FA",
                        }}
                      />
                      <Bar
                        dataKey="rules"
                        name="Rules"
                        radius={[4, 4, 0, 0]}
                        cursor="pointer"
                        onClick={(barData) => {
                          const reg = (
                            barData as unknown as { region?: string }
                          )?.region;
                          if (!reg) return;
                          setSelectedRegion((prev) =>
                            prev === reg ? null : reg
                          );
                          setDensityView("rules");
                        }}
                      >
                        {regionChart.map((entry, idx) => {
                          const active =
                            !selectedRegion || selectedRegion === entry.region;
                          return (
                            <Cell
                              key={entry.region}
                              fill={idx % 2 === 0 ? ORBIT_CYAN : ORBIT_ACCENT}
                              fillOpacity={active ? 1 : 0.28}
                            />
                          );
                        })}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                  {regionChart.map((entry) => {
                    const isSel = selectedRegion === entry.region;
                    return (
                      <button
                        key={entry.region}
                        type="button"
                        aria-pressed={isSel}
                        onClick={() => {
                          setSelectedRegion((prev) =>
                            prev === entry.region ? null : entry.region
                          );
                          setDensityView("rules");
                        }}
                        className={`px-2.5 py-1.5 rounded-[7px] border text-[11px] font-semibold flex items-center justify-between gap-1 cursor-pointer transition-colors ${
                          isSel
                            ? "border-[#38BDF8] bg-[#38BDF8]/16 text-[#BAE6FD]"
                            : "border-[#94C5E8]/16 bg-[#0D1924]/70 text-[#C2D6E6] hover:border-[#38BDF8]/45"
                        }`}
                      >
                        <span className="truncate">{entry.region}</span>
                        <span className="font-mono-code text-[10px] opacity-80">
                          {entry.rules}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {categoryChart.length > 0 && (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {categoryChart.map((c) => {
                  const isSel = selectedCategory === c.category;
                  return (
                    <button
                      key={c.category}
                      type="button"
                      aria-pressed={isSel}
                      onClick={() => {
                        setSelectedCategory((prev) =>
                          prev === c.category ? null : c.category
                        );
                        setDensityView("rules");
                      }}
                      className={`text-left rounded-[8px] border px-3 py-2 cursor-pointer transition-colors ${
                        isSel
                          ? "border-[#00F59B] bg-[#00F59B]/14"
                          : "border-[#94C5E8]/18 bg-[#0D1924]/75 hover:border-[#38BDF8]/50"
                      }`}
                    >
                      <div className="text-[11px] text-[#90A8BC] truncate">
                        {c.category}
                      </div>
                      <div
                        className={`mt-0.5 font-mono-code text-sm font-semibold ${
                          isSel ? "text-[#00F59B]" : "text-[#EBF4FA]"
                        }`}
                      >
                        {c.count}
                      </div>
                    </button>
                  );
                })}
              </div>
            )}

            {/* Inline Live Drill-Down Inside Global Regulatory Density */}
            {densityView !== "none" && (
              <div className="rounded-[9px] border border-[#38BDF8]/30 bg-[#081522]/90 p-3 grid gap-2 fade-slide-in">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[#EBF4FA]">
                    {densityView === "rules"
                      ? `${
                          [selectedRegion, selectedCategory]
                            .filter(Boolean)
                            .join(" / ") || "All active"
                        } rules (${filteredDensityRules.length})`
                      : densityView === "incidents"
                      ? `Live recalls (${analytics?.incidents.length ?? 0})`
                      : `Upcoming outlook (${analytics?.futureOutlook.length ?? 0})`}
                  </span>
                  <button
                    type="button"
                    onClick={() => setDensityView("none")}
                    className="text-[11px] text-[#90A8BC] hover:text-[#EBF4FA] cursor-pointer"
                  >
                    Hide
                  </button>
                </div>

                {densityView === "rules" && (
                  <div className="grid gap-1.5 max-h-[240px] overflow-y-auto pr-1">
                    {filteredDensityRules.length === 0 ? (
                      <div className="text-xs text-[#90A8BC]">None matching</div>
                    ) : (
                      filteredDensityRules.map((rule) => (
                        <div
                          key={rule.id}
                          className="rounded-[7px] border border-[#94C5E8]/16 bg-[#0D1924]/80 px-2.5 py-2 grid gap-1"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <span className="text-xs font-semibold text-[#EBF4FA] leading-snug">
                              {rule.title}
                            </span>
                            <span className="font-mono-code text-[10px] px-1.5 py-0.5 rounded-[4px] border border-[#00F59B]/35 bg-[#00F59B]/10 text-[#00F59B] shrink-0">
                              {rule.code}
                            </span>
                          </div>
                          <div className="flex items-center justify-between gap-2 text-[11px] text-[#90A8BC]">
                            <span className="truncate">
                              {rule.jurisdictionName}
                            </span>
                            <div className="flex items-center gap-2 shrink-0">
                              {rule.jurisdictionId &&
                                !["us", "eu", "nys"].includes(
                                  rule.jurisdictionId
                                ) && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      onLocateOrigin(rule.jurisdictionId!)
                                    }
                                    className="inline-flex items-center gap-0.5 text-[#BAE6FD] hover:underline cursor-pointer"
                                  >
                                    <MapPin size={10} />
                                    <span>Globe</span>
                                  </button>
                                )}
                              <button
                                type="button"
                                onClick={() =>
                                  onAskRule(
                                    `Explain ${rule.title} (${rule.code}) in ${rule.jurisdictionName} in plain English`
                                  )
                                }
                                className="inline-flex items-center gap-0.5 text-[#00F59B] hover:underline font-medium cursor-pointer"
                              >
                                <MessageSquare size={10} />
                                <span>Explain</span>
                              </button>
                              <a
                                href={rule.sourceUrl}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex items-center gap-0.5 text-[#38BDF8] hover:underline"
                              >
                                <span>Source</span>
                                <ExternalLink size={10} />
                              </a>
                            </div>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                )}

                {densityView === "incidents" && (
                  <div className="grid gap-1.5 max-h-[220px] overflow-y-auto pr-1">
                    {(analytics?.incidents ?? []).length === 0 ? (
                      <div className="text-xs text-[#90A8BC]">None active</div>
                    ) : (
                      (analytics?.incidents ?? []).map((inc) =>
                        inc.feedKey ? (
                          <button
                            key={inc.id}
                            type="button"
                            onClick={() => handleOpenFeedReader(inc.feedKey!)}
                            className="text-left rounded-[7px] border border-[#F87171]/30 bg-[#3F1215]/55 hover:bg-[#3F1215]/85 px-2.5 py-2 flex items-start justify-between gap-2 cursor-pointer transition-colors"
                          >
                            <div className="min-w-0 grid gap-0.5">
                              <span className="text-xs font-semibold text-[#FECACA] leading-snug">
                                {inc.title}
                              </span>
                              <span className="font-mono-code text-[10px] text-[#FCA5A5]/80">
                                {inc.jurisdictionName} ({inc.date})
                              </span>
                            </div>
                            <BookOpen
                              size={12}
                              className="text-[#FECACA] shrink-0 mt-0.5"
                            />
                          </button>
                        ) : (
                          <a
                            key={inc.id}
                            href={inc.sourceUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="rounded-[7px] border border-[#F87171]/30 bg-[#3F1215]/55 hover:bg-[#3F1215]/85 px-2.5 py-2 flex items-start justify-between gap-2 transition-colors"
                          >
                            <div className="min-w-0 grid gap-0.5">
                              <span className="text-xs font-semibold text-[#FECACA] leading-snug">
                                {inc.title}
                              </span>
                              <span className="font-mono-code text-[10px] text-[#FCA5A5]/80">
                                {inc.jurisdictionName} ({inc.date})
                              </span>
                            </div>
                            <ExternalLink
                              size={11}
                              className="text-[#FECACA] shrink-0 mt-0.5"
                            />
                          </a>
                        )
                      )
                    )}
                  </div>
                )}

                {densityView === "upcoming" && (
                  <div className="grid gap-1.5 max-h-[220px] overflow-y-auto pr-1">
                    {(analytics?.futureOutlook ?? []).length === 0 ? (
                      <div className="text-xs text-[#90A8BC]">None tracked</div>
                    ) : (
                      (analytics?.futureOutlook ?? []).map((f) =>
                        f.feedKey ? (
                          <button
                            key={f.id}
                            type="button"
                            onClick={() => handleOpenFeedReader(f.feedKey!)}
                            className="text-left rounded-[7px] border border-[#F59E0B]/30 bg-[#3B2609]/55 hover:bg-[#3B2609]/85 px-2.5 py-2 flex items-start justify-between gap-2 cursor-pointer transition-colors"
                          >
                            <div className="min-w-0 grid gap-0.5">
                              <span className="text-xs font-semibold text-[#FDE68A] leading-snug">
                                {f.title}
                              </span>
                              <span className="font-mono-code text-[10px] text-[#FCD34D]/80">
                                {f.jurisdictionName} — {f.timeline}
                              </span>
                            </div>
                            <BookOpen
                              size={12}
                              className="text-[#FDE68A] shrink-0 mt-0.5"
                            />
                          </button>
                        ) : (
                          <a
                            key={f.id}
                            href={f.sourceUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="rounded-[7px] border border-[#F59E0B]/30 bg-[#3B2609]/55 hover:bg-[#3B2609]/85 px-2.5 py-2 flex items-start justify-between gap-2 transition-colors"
                          >
                            <div className="min-w-0 grid gap-0.5">
                              <span className="text-xs font-semibold text-[#FDE68A] leading-snug">
                                {f.title}
                              </span>
                              <span className="font-mono-code text-[10px] text-[#FCD34D]/80">
                                {f.jurisdictionName} — {f.timeline}
                              </span>
                            </div>
                            <ExternalLink
                              size={11}
                              className="text-[#FDE68A] shrink-0 mt-0.5"
                            />
                          </a>
                        )
                      )
                    )}
                  </div>
                )}
              </div>
            )}
          </section>
        </div>

        {/* Saved Research Activity Timeline */}
        {activityHistory.length > 0 && (
          <section className="rounded-[12px] spatial-glass p-4 grid gap-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <History size={15} className="text-[#38BDF8]" />
                <h2 className="text-sm font-semibold text-[#EBF4FA] m-0">
                  Your Saved Research Activity
                </h2>
              </div>
              <span className="font-mono-code text-[11px] text-[#90A8BC]">
                {activityHistory.reduce((acc, d) => acc + d.guides, 0)} saved guides
              </span>
            </div>
            <div className="h-32 w-full rounded-[8px] border border-[#94C5E8]/15 bg-[#04080B]/75 p-2">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={activityHistory}
                  margin={{ top: 6, right: 12, left: -20, bottom: 0 }}
                >
                  <CartesianGrid
                    stroke="#94C5E8"
                    strokeOpacity={0.12}
                    vertical={false}
                  />
                  <XAxis
                    dataKey="date"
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
                  <Bar
                    dataKey="guides"
                    name="Guides updated"
                    fill={ORBIT_CYAN}
                    radius={[4, 4, 0, 0]}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </section>
        )}

        {/* Live Incidents & Upcoming Bills Feeds */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <section className="rounded-[12px] spatial-glass p-4 grid gap-2.5 content-start">
            <h3 className="text-sm font-semibold text-[#EBF4FA] m-0 flex items-center gap-2">
              <AlertTriangle size={14} className="text-[#F87171]" />
              <span>Live Safety Incidents</span>
            </h3>
            {(analytics?.incidents ?? []).length === 0 ? (
              <div className="text-xs text-[#90A8BC]">None active</div>
            ) : (
              (analytics?.incidents ?? []).slice(0, 6).map((inc) =>
                inc.feedKey ? (
                  <button
                    key={inc.id}
                    type="button"
                    onClick={() => handleOpenFeedReader(inc.feedKey!)}
                    className="text-left rounded-[8px] border border-[#F87171]/25 bg-[#3F1215]/45 hover:bg-[#3F1215]/75 px-3 py-2.5 flex items-start justify-between gap-2 cursor-pointer transition-colors"
                  >
                    <div className="min-w-0 grid gap-0.5">
                      <span className="text-xs font-semibold text-[#FECACA]">
                        {inc.title}
                      </span>
                      <span className="font-mono-code text-[11px] text-[#FCA5A5]/80">
                        {inc.jurisdictionName} ({inc.date})
                      </span>
                    </div>
                    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-[4px] border border-[#FECACA]/35 bg-[#081118]/50 text-[10px] font-semibold text-[#FECACA] shrink-0">
                      <BookOpen size={10} />
                      <span>Read</span>
                    </span>
                  </button>
                ) : (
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
                    <ExternalLink
                      size={12}
                      className="text-[#FECACA] shrink-0 mt-0.5"
                    />
                  </a>
                )
              )
            )}
          </section>

          <section className="rounded-[12px] spatial-glass p-4 grid gap-2.5 content-start">
            <h3 className="text-sm font-semibold text-[#EBF4FA] m-0 flex items-center gap-2">
              <CalendarClock size={14} className="text-[#F59E0B]" />
              <span>Upcoming Legislation &amp; Outlook</span>
            </h3>
            {(analytics?.futureOutlook ?? []).length === 0 ? (
              <div className="text-xs text-[#90A8BC]">None tracked</div>
            ) : (
              (analytics?.futureOutlook ?? []).slice(0, 6).map((f) =>
                f.feedKey ? (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => handleOpenFeedReader(f.feedKey!)}
                    className="text-left rounded-[8px] border border-[#F59E0B]/25 bg-[#3B2609]/45 hover:bg-[#3B2609]/75 px-3 py-2.5 flex items-start justify-between gap-2 cursor-pointer transition-colors"
                  >
                    <div className="min-w-0 grid gap-0.5">
                      <span className="text-xs font-semibold text-[#FDE68A]">
                        {f.title}
                      </span>
                      <span className="font-mono-code text-[11px] text-[#FCD34D]/80">
                        {f.jurisdictionName} — {f.timeline}
                      </span>
                    </div>
                    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-[4px] border border-[#FDE68A]/35 bg-[#081118]/50 text-[10px] font-semibold text-[#FDE68A] shrink-0">
                      <BookOpen size={10} />
                      <span>Read</span>
                    </span>
                  </button>
                ) : (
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
                    <ExternalLink
                      size={12}
                      className="text-[#FDE68A] shrink-0 mt-0.5"
                    />
                  </a>
                )
              )
            )}
          </section>
        </div>
      </div>

      {/* Cleanly Printed Official Open-Data Source Reader Modal */}
      {readerOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Official Source Reader"
          onClick={() => setReaderOpen(false)}
          className="fixed inset-0 z-50 bg-[#04080B]/78 backdrop-blur-sm p-3 sm:p-6 flex items-center justify-center fade-slide-in"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-3xl max-h-[84vh] rounded-[12px] spatial-glass shadow-[0_32px_90px_rgba(0,0,0,0.85)] flex flex-col overflow-hidden"
          >
            <header className="px-4 py-3 border-b border-[#94C5E8]/16 bg-[#081118]/95 flex items-center justify-between gap-3 shrink-0">
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="h-8 w-8 rounded-[8px] border border-[#00F59B]/35 bg-[#00F59B]/12 text-[#00F59B] flex items-center justify-center shrink-0">
                  <BookOpen size={15} />
                </span>
                <div className="min-w-0">
                  <h2 className="text-sm font-semibold text-[#EBF4FA] truncate m-0">
                    {readerData?.feedTitle ?? "Official Source Feed"}
                  </h2>
                  <span className="text-[11px] text-[#90A8BC]">
                    Live formatted official notices
                  </span>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {readerData?.portalUrl && (
                  <a
                    href={readerData.portalUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="h-8 px-2.5 rounded-[7px] border border-[#38BDF8]/40 bg-[#0C2A3E] text-[#BAE6FD] hover:border-[#38BDF8] text-xs font-semibold inline-flex items-center gap-1"
                  >
                    <span>Official portal</span>
                    <ExternalLink size={11} />
                  </a>
                )}
                <button
                  type="button"
                  onClick={() => setReaderOpen(false)}
                  className="h-8 px-2.5 rounded-[7px] border border-[#94C5E8]/24 bg-[#0D1924] text-[#C2D6E6] hover:text-[#FECACA] hover:border-[#F87171]/50 text-xs font-medium inline-flex items-center gap-1 cursor-pointer"
                >
                  <X size={13} />
                  <span>Close</span>
                </button>
              </div>
            </header>

            <div className="flex-1 overflow-y-auto p-4 grid gap-3 content-start">
              {readerLoading ? (
                <div className="py-10 grid place-items-center gap-2.5">
                  <div className="h-1.5 w-48 rounded-full bg-[#0D1924] border border-[#94C5E8]/18 overflow-hidden">
                    <div className="h-full w-2/3 rounded-full bg-[#00F59B] animate-pulse" />
                  </div>
                  <span className="text-xs text-[#90A8BC]">Loading...</span>
                </div>
              ) : (readerData?.items ?? []).length === 0 ? (
                <div className="rounded-[9px] border border-[#94C5E8]/16 bg-[#0D1924]/70 p-4 text-xs text-[#90A8BC]">
                  Feed unavailable
                </div>
              ) : (
                (readerData?.items ?? []).map((doc) => (
                  <article
                    key={doc.id}
                    className="rounded-[10px] border border-[#94C5E8]/18 bg-[#0D1924]/80 p-4 grid gap-2.5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-mono-code text-[10px] font-semibold px-2 py-0.5 rounded-[5px] border border-[#00F59B]/40 bg-[#00F59B]/12 text-[#00F59B]">
                          {doc.docType}
                        </span>
                        <span className="font-mono-code text-[11px] text-[#90A8BC]">
                          {doc.publishedDate}
                        </span>
                      </div>
                      <span className="text-[11px] font-medium text-[#7DD3FC]">
                        {doc.agency}
                      </span>
                    </div>

                    <h3 className="text-sm font-semibold text-[#EBF4FA] leading-snug m-0">
                      {doc.title}
                    </h3>

                    {doc.summary && (
                      <p className="m-0 text-xs text-[#C2D6E6] leading-relaxed">
                        {doc.summary}
                      </p>
                    )}

                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <a
                        href={doc.webUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="px-2.5 py-1.5 rounded-[7px] border border-[#38BDF8]/45 bg-[#0C2A3E] text-[#BAE6FD] hover:border-[#38BDF8] text-[11px] font-semibold inline-flex items-center gap-1"
                      >
                        <span>Official page</span>
                        <ExternalLink size={11} />
                      </a>
                      {doc.pdfUrl && (
                        <a
                          href={doc.pdfUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="px-2.5 py-1.5 rounded-[7px] border border-[#94C5E8]/25 bg-[#081118] text-[#EBF4FA] hover:border-[#38BDF8] text-[11px] font-semibold inline-flex items-center gap-1"
                        >
                          <FileText size={11} />
                          <span>Official PDF</span>
                        </a>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          setReaderOpen(false);
                          onAskRule(
                            `Explain "${doc.title}" (${doc.agency}, ${doc.publishedDate}) in plain English and how it affects my products.`
                          );
                        }}
                        className="px-2.5 py-1.5 rounded-[7px] border border-[#00F59B]/45 bg-[#00F59B]/14 text-[#00F59B] hover:bg-[#00F59B]/24 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                      >
                        <MessageSquare size={11} />
                        <span>Explain in Chat</span>
                      </button>
                    </div>
                  </article>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
