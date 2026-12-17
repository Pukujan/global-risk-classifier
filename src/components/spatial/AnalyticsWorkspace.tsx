import { useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import * as Dialog from "@radix-ui/react-dialog";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  PolarAngleAxis,
  PolarGrid,
  PolarRadiusAxis,
  Radar,
  RadarChart,
  XAxis,
  YAxis,
} from "recharts";
import {
  AlertTriangle,
  BookOpen,
  CalendarClock,
  ChevronDown,
  ChevronRight,
  Compass,
  ExternalLink,
  FileText,
  Globe,
  History,
  Info,
  MapPin,
  MessageSquare,
  ShieldCheck,
  Terminal,
  TrendingUp,
  X,
} from "lucide-react";
import { SCORE_DOMAIN_META } from "../../routeUtils.js";
import type {
  ApiEnvelope,
  CorridorDisruptionForecast,
  ScoreDomain,
  V1RegulationsSearchResponse,
} from "../../../server/dataModel.js";
import type { ComplianceAnalyticsData } from "../AnalyticsDropdown.js";
import type { LocationAnalyticsItem } from "../FullScreenGlobe.js";
import type { SupplyChainAnalysis } from "../../../server/supplyChainEngine.js";
import type { ProductSpec, RouteStop } from "../../../server/types.js";
import {
  buildFivePillarScorecard,
  filterAnalyticsForResearch,
  type AnalyticsScope,
  type FivePillarScorecardItem,
} from "../../lib/analyticsPivot.js";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import { Skeleton } from "@/components/ui/skeleton";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import {
  ChartContainer,
  ChartLegend,
  ChartLegendContent,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from "@/components/ui/chart";
import { HoverCard, HoverCardContent, HoverCardTrigger } from "@/components/ui/hover-card";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";

const radarConfig = {
  score: { label: "Readiness", color: "#00f59b" },
} satisfies ChartConfig;

const corridorConfig = {
  disruptionPct: { label: "30-day risk (%)", color: "#38bdf8" },
  baselinePct: { label: "Baseline (%)", color: "#f59e0b" },
} satisfies ChartConfig;

const historyConfig = {
  cumulativeRules: { label: "Rules in force", color: "#00f59b" },
  newRules: { label: "New rules", color: "#38bdf8" },
  batteryRules: { label: "Safety & energy", color: "#00f59b" },
  chipRules: { label: "Trade & export", color: "#38bdf8" },
  incidents: { label: "Incidents", color: "#f87171" },
  upcoming: { label: "Upcoming bills", color: "#f59e0b" },
} satisfies ChartConfig;

const hubConfig = {
  score: { label: "Overall", color: "#00f59b" },
  legal: { label: "Legal", color: "#38bdf8" },
  esg: { label: "ESG", color: "#60a5fa" },
  tariff: { label: "Est. duty (%)", color: "#f59e0b" },
} satisfies ChartConfig;

const regionConfig = {
  rules: { label: "Active rules", color: "#38bdf8" },
  selected: { color: "#00f59b" },
} satisfies ChartConfig;

const activityConfig = {
  guides: { label: "Guides updated", color: "#60a5fa" },
} satisfies ChartConfig;

const chartFrame = "min-w-0 rounded-lg border border-[#94C5E8]/16 bg-[#04080B] p-2";
const toggleGroupClass = "w-fit max-w-full flex-wrap gap-0.5 rounded-lg border border-[#94C5E8]/16 bg-[#04080B] p-0.5";
const toggleItemClass = "h-9 cursor-pointer px-2.5 text-xs font-semibold text-[#90A8BC] hover:text-[#EBF4FA] data-[state=on]:bg-[#00F59B]/15 data-[state=on]:text-[#00F59B]";
const axisStyle = { axisLine: false, tickLine: false, tick: { fontSize: 11, fill: "#90a8bc" } };
const gridStyle = { stroke: "#94c5e8", strokeOpacity: 0.12, vertical: false };

const pillarTones = {
  Low: "text-[#00F59B]",
  Watch: "text-[#F59E0B]",
  Elevated: "text-[#F87171]",
};

function ScoreTrack({ score, tone }: { score: number; tone: string }) {
  return (
    <span aria-hidden className="block h-1.5 rounded-full bg-[#94C5E8]/15">
      <span
        className={`block h-full rounded-full bg-current ${tone}`}
        style={{ width: `${Math.min(100, Math.max(0, score))}%` }}
      />
    </span>
  );
}

function PillarRow({ pillar }: { pillar: FivePillarScorecardItem }) {
  const [detail, setDetail] = useState<"closed" | "preview" | "expanded">("closed");
  const expanded = detail === "expanded";
  const tone = pillarTones[pillar.riskLevel];

  return (
    <HoverCard
      open={detail === "preview"}
      openDelay={250}
      closeDelay={100}
      onOpenChange={(open) => {
        setDetail((current) => current === "expanded" ? current : open ? "preview" : "closed");
      }}
    >
      <HoverCardTrigger
        asChild
        onFocus={(event) => {
          // A tap opens the inline detail. Only keyboard focus needs a preview.
          if (!event.currentTarget.matches(":focus-visible")) event.preventDefault();
        }}
      >
        <button
          type="button"
          aria-expanded={expanded}
          onClick={() => setDetail(expanded ? "closed" : "expanded")}
          className="grid w-full min-w-0 cursor-pointer grid-cols-1 gap-1.5 rounded-lg border border-[#94C5E8]/16 bg-[#0D1924] px-3 py-2.5 text-left text-xs hover:border-[#38BDF8]/50"
        >
          <span className="flex items-center justify-between gap-2">
            <span className="flex min-w-0 items-center gap-1.5 font-semibold text-[#EBF4FA]">
              {pillar.label}
              <ChevronDown aria-hidden size={13} className={`shrink-0 text-[#90A8BC] ${expanded ? "rotate-180" : ""}`} />
            </span>
            <Badge className={`border-current/30 bg-transparent text-[11px] ${tone}`}>
              {pillar.riskLevel}
            </Badge>
          </span>
          <span className="leading-relaxed text-[#C2D6E6]">
            <strong className="font-mono-code text-[#EBF4FA]">{pillar.score}/100</strong>
            {" · "}{pillar.headline}
          </span>
          <ScoreTrack score={pillar.score} tone={tone} />
          {expanded && <span className="pt-1 leading-relaxed text-[#C2D6E6]">{pillar.detail}</span>}
        </button>
      </HoverCardTrigger>
      <HoverCardContent
        side="top"
        collisionPadding={16}
        className="w-72 max-w-[calc(100vw-2rem)] border-[#94C5E8]/25 bg-[#0D1924] p-3 text-xs leading-relaxed text-[#EBF4FA] shadow-xl"
      >
        {pillar.detail}
      </HoverCardContent>
    </HoverCard>
  );
}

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

function ExpandableNoticeCard({
  tone,
  title,
  subtitle,
  detail,
  sourceTitle,
  sourceUrl,
  feedKey,
  expanded,
  onToggle,
  onOpenFeedReader,
  onExplain,
}: {
  tone: "danger" | "warn";
  title: string;
  subtitle: string;
  detail: string;
  sourceTitle: string;
  sourceUrl: string;
  feedKey?: OpenFeedKey;
  expanded: boolean;
  onToggle: () => void;
  onOpenFeedReader: (key: OpenFeedKey) => void;
  onExplain: () => void;
}) {
  const isDanger = tone === "danger";
  const boxCls = isDanger
    ? expanded
      ? "border-[#F87171]/65 bg-[#3F1215]/75"
      : "border-[#F87171]/28 bg-[#3F1215]/45 hover:bg-[#3F1215]/70"
    : expanded
    ? "border-[#F59E0B]/65 bg-[#3B2609]/75"
    : "border-[#F59E0B]/28 bg-[#3B2609]/45 hover:bg-[#3B2609]/70";
  const titleCls = isDanger ? "text-[#FECACA]" : "text-[#FDE68A]";
  const subCls = isDanger ? "text-[#FCA5A5]/85" : "text-[#FCD34D]/85";
  const bodyCls = isDanger ? "text-[#FEE2E2]/90" : "text-[#FEF3C7]/90";
  const dividerCls = isDanger
    ? "border-[#F87171]/22"
    : "border-[#F59E0B]/22";

  return (
    <div className={`rounded-[9px] border transition-colors ${boxCls}`}>
      <button
        type="button"
        aria-expanded={expanded}
        onClick={onToggle}
        className="w-full text-left px-3 py-2.5 flex items-start justify-between gap-2 cursor-pointer"
      >
        <div className="min-w-0 grid gap-0.5">
          <span className={`text-xs font-semibold leading-snug ${titleCls}`}>
            {title}
          </span>
          <span className={`font-mono-code text-xs ${subCls}`}>
            {subtitle}
          </span>
        </div>
        <span className={`${titleCls} shrink-0 mt-0.5`}>
          {expanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
        </span>
      </button>

      {expanded && (
        <div
          className={`px-3 pb-3 pt-2 border-t ${dividerCls} grid gap-2.5 fade-slide-in`}
        >
          {detail && (
            <p className={`m-0 text-xs leading-relaxed ${bodyCls}`}>{detail}</p>
          )}
          {sourceTitle && (
            <div className="text-xs text-[#90A8BC]">
              Source: <span className="text-[#EBF4FA]">{sourceTitle}</span>
            </div>
          )}
          <div className="flex flex-wrap items-center gap-2 pt-0.5">
            {feedKey && (
              <button
                type="button"
                onClick={() => onOpenFeedReader(feedKey)}
                className="px-2.5 py-1.5 rounded-[6px] border border-[#38BDF8]/45 bg-[#0C2A3E] text-[#BAE6FD] hover:border-[#38BDF8] text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
              >
                <BookOpen size={11} />
                <span>All live notices</span>
              </button>
            )}
            <button
              type="button"
              onClick={onExplain}
              className="px-2.5 py-1.5 rounded-[6px] border border-[#00F59B]/45 bg-[#00F59B]/14 text-[#00F59B] hover:bg-[#00F59B]/24 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
            >
              <MessageSquare size={11} />
              <span>Explain in Chat</span>
            </button>
            {sourceUrl && (
              <a
                href={sourceUrl}
                target="_blank"
                rel="noreferrer"
                className="px-2.5 py-1.5 rounded-[6px] border border-[#94C5E8]/28 bg-[#081118]/85 text-[#EBF4FA] hover:border-[#38BDF8] text-xs font-semibold inline-flex items-center gap-1"
              >
                <span>Visit source website</span>
                <ExternalLink size={11} />
              </a>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export function AnalyticsWorkspace({
  analytics: rawAnalytics,
  supplyChain,
  locations,
  activeProducts = [],
  routeStops = [],
  activeTopicLabel,
  selectedDomain,
  onSelectDomain,
  onOpenApiPanel,
  onLocateOrigin,
  onAskRule,
}: {
  analytics: ComplianceAnalyticsData | null;
  supplyChain: SupplyChainAnalysis | null;
  locations: LocationAnalyticsItem[];
  activeProducts?: ProductSpec[];
  routeStops?: RouteStop[];
  activeTopicLabel?: string;
  selectedDomain?: ScoreDomain;
  onSelectDomain?: (domain?: ScoreDomain) => void;
  onOpenApiPanel?: () => void;
  onLocateOrigin: (jurisdictionId: string) => void;
  onAskRule: (question: string) => void;
}) {
  const hasActiveResearch = activeProducts.length > 0 || routeStops.length > 0;
  const [scopeOverride, setScopeOverride] = useState<AnalyticsScope | null>(null);
  const scope: AnalyticsScope = hasActiveResearch
    ? scopeOverride ?? "active"
    : "global";
  const analytics = useMemo(
    () =>
      filterAnalyticsForResearch(rawAnalytics, {
        products: activeProducts,
        routeStops,
        scope,
      }),
    [rawAnalytics, activeProducts, routeStops, scope]
  );

  const corridorForecastsQuery = useQuery<ApiEnvelope<{ forecasts: CorridorDisruptionForecast[] }>>({
    queryKey: ["v1-corridors-forecasts"],
    queryFn: async ({ signal }) => {
      const res = await fetch("/v1/corridors/forecasts", { signal });
      if (!res.ok) throw new Error("Corridor forecasts unavailable");
      return res.json();
    },
    staleTime: 120_000,
  });
  const corridorForecasts = corridorForecastsQuery.data?.data?.forecasts ?? [];

  const scorecard = useMemo(
    () =>
      buildFivePillarScorecard({
        supplyChain,
        filteredAnalytics: analytics,
        corridorForecasts,
        routeStops,
      }),
    [supplyChain, analytics, corridorForecasts, routeStops]
  );

  const corridorChartData = useMemo(
    () =>
      corridorForecasts.map((c) => ({
        name: c.corridorId
          .replace("red_sea_suez", "Red Sea")
          .replace("taiwan_strait", "Taiwan St.")
          .replace("panama_canal", "Panama")
          .replace("strait_of_hormuz", "Hormuz")
          .replace("bab_el_mandeb", "Bab el-Mandeb")
          .replace("strait_of_malacca", "Malacca"),
        disruptionPct: Math.round(c.disruptionProb30d * 1000) / 10,
        baselinePct: Math.round(c.baselineRate30d * 1000) / 10,
        portwatchDelta: c.portwatchTransitDeltaPct,
      })),
    [corridorForecasts]
  );

  const [activeDrill, setActiveDrill] = useState<DrillTab>("none");
  const [historyMode, setHistoryMode] = useState<HistoryMode>("cumulative");
  const [selectedYear, setSelectedYear] = useState<string | null>(null);
  const [densityView, setDensityView] = useState<
    "none" | "rules" | "incidents" | "upcoming"
  >("none");
  const [selectedRegion, setSelectedRegion] = useState<string | null>(null);
  const [selectedCategory, setSelectedCategory] = useState<string | null>(null);
  const [readerKey, setReaderKey] = useState<OpenFeedKey | null>(null);
  const readerTrigger = useRef<HTMLElement | null>(null);
  const feed = useQuery<FormattedFeedResponse>({
    queryKey: ["official-notices", readerKey],
    enabled: readerKey !== null,
    queryFn: async ({ signal }) => {
      const response = await fetch(`/api/sources/feed?key=${readerKey}`, { signal });
      if (!response.ok) throw new Error("Could not load official notices");
      return response.json();
    },
    retry: 1,
  });
  const readerData = feed.data;
  const portalUrl = readerData?.portalUrl || (readerKey && {
    fedreg: "https://www.federalregister.gov/documents/search",
    cpsc: "https://www.cpsc.gov/Recalls",
    legistar: "https://council.nyc.gov/legislation/",
  }[readerKey]);
  const [expandedNoticeKey, setExpandedNoticeKey] = useState<string | null>(
    null
  );
  const activeDomainMeta = SCORE_DOMAIN_META.find((d) => d.id === selectedDomain);
  const domainFeed = useQuery<ApiEnvelope<V1RegulationsSearchResponse>>({
    queryKey: ["analytics-v1-domain", selectedDomain],
    enabled: Boolean(selectedDomain && activeDomainMeta),
    queryFn: async ({ signal }) => {
      const qs = new URLSearchParams({
        q: activeDomainMeta?.defaultQuery ?? "compliance",
        limit: "8",
      });
      if (selectedDomain) qs.set("domain", selectedDomain);
      const response = await fetch(`/v1/regulations/search?${qs.toString()}`, {
        signal,
      });
      if (!response.ok) throw new Error("Could not load /v1 domain feed");
      return response.json();
    },
    staleTime: 60_000,
  });

  const toggleNotice = (key: string) => {
    setExpandedNoticeKey((prev) => (prev === key ? null : key));
  };

  const handleOpenFeedReader = (feedKey: OpenFeedKey) => {
    readerTrigger.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setReaderKey(feedKey);
  };

  const totals = analytics?.totals;

  const toggleDrill = (tab: Exclude<DrillTab, "none">) => {
    setActiveDrill((prev) => (prev === tab ? "none" : tab));
  };

  const historyTimeline = analytics?.historyTimeline ?? [];
  const activityHistory = analytics?.activityHistory ?? [];
  const activeYearBucket = selectedYear
    ? historyTimeline.find((pt) => pt.year === selectedYear) ?? null
    : null;

  const hubChart = (supplyChain?.hubComparisons ?? []).map((h) => ({
    name: h.name
      .replace(/^South Korea\b/i, "S. Korea")
      .replace(/^United Kingdom\b/i, "UK")
      .replace(/^United States\b/i, "USA")
      .split(" (")[0]
      .slice(0, 12),
    jurisdictionId: h.jurisdictionId,
    score: h.overallScore,
    legal: h.regulatoryEase,
    esg: h.esgRiskScore,
    tariff: h.estimatedTariffPct,
  }));

  const regionChart = analytics?.byRegion ?? [];
  const categoryChart = analytics?.byCategory ?? [];

  const categoryDomainMap: Record<string, "safety" | "trade" | "export" | "env"> = {
    "Safety & Certs": "safety",
    "Trade & Origin": "trade",
    "Tech & Export": "export",
    "Energy & Env": "env",
  };

  const filteredDensityRules = (analytics?.activeRulesList ?? []).filter((r) => {
    if (selectedRegion && r.region && r.region !== selectedRegion) return false;
    if (selectedCategory) {
      const targetDomain = categoryDomainMap[selectedCategory];
      if (targetDomain && r.domains && !r.domains.includes(targetDomain)) {
        return false;
      }
    }
    return true;
  });

  const kpiCards: Array<{
    id: Exclude<DrillTab, "none">;
    label: string;
    value: number | undefined;
    icon: typeof Globe;
    accentCls: string;
  }> = [
    {
      id: "rules",
      label: "Active rules",
      value: totals?.activeRules,
      icon: ShieldCheck,
      accentCls: "text-[#6CE6C2]",
    },
    {
      id: "incidents",
      label: "Safety incidents",
      value: totals?.incidents,
      icon: AlertTriangle,
      accentCls: "text-[#FDA4A4]",
    },
    {
      id: "upcoming",
      label: "Upcoming bills",
      value: totals?.upcoming,
      icon: CalendarClock,
      accentCls: "text-[#FCD07A]",
    },
    {
      id: "markets",
      label: "Reviewed markets",
      value: totals?.reviewedMarkets,
      icon: Globe,
      accentCls: "text-[#8AD6FF]",
    },
  ];

  const historyAxes = (
    <>
      <CartesianGrid {...gridStyle} />
      <XAxis dataKey="year" {...axisStyle} minTickGap={14} />
      <YAxis {...axisStyle} width={36} allowDecimals={false} />
      <ChartTooltip content={<ChartTooltipContent />} />
      <ChartLegend itemSorter={null} content={<ChartLegendContent />} />
    </>
  );

  const workspace = (
    <div className="fixed inset-0 overflow-y-auto overscroll-contain bg-[#04080B] px-4 pt-[78px] pb-24 text-[#EBF4FA] tabular-nums [overflow-wrap:anywhere] sm:px-6 [&_button:focus-visible]:outline-2 [&_button:focus-visible]:outline-sky-300">
      <div className="max-w-6xl mx-auto grid grid-cols-1 gap-5">
        <header className="flex flex-wrap items-center justify-between gap-3">
          <div className="grid gap-1">
            <h1 className="m-0 text-2xl sm:text-3xl font-semibold tracking-tight text-[#EBF4FA]">
              Risk &amp; compliance
            </h1>
            <p className="m-0 text-sm text-[#ACC5D9]">
              {hasActiveResearch && scope === "active"
                ? `Focused on ${activeTopicLabel || activeProducts[0]?.name || "current research"}${
                    routeStops.length > 0
                      ? ` · ${routeStops.map((s) => s.id.toUpperCase()).join(" → ")}`
                      : ""
                  }`
                : totals
                ? "Global catalog across reviewed markets"
                : "No compliance data to display."}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {hasActiveResearch && (
              <ToggleGroup
                type="single"
                aria-label="Analytics scope"
                value={scope}
                onValueChange={(value) => {
                  if (value === "active" || value === "global") setScopeOverride(value);
                }}
                className={toggleGroupClass}
              >
                <ToggleGroupItem value="active" className={toggleItemClass}>Active Research</ToggleGroupItem>
                <ToggleGroupItem value="global" className={toggleItemClass}>Global Catalog</ToggleGroupItem>
              </ToggleGroup>
            )}
            {onSelectDomain && (
              <Select
                value={selectedDomain ?? "all"}
                onValueChange={(value) => {
                  const domain = SCORE_DOMAIN_META.find((item) => item.id === value)?.id;
                  onSelectDomain(domain);
                }}
              >
                <SelectTrigger
                  aria-label="Filter regulations by domain"
                  className="h-10 w-auto max-w-full cursor-pointer gap-2 rounded-lg border-[#94C5E8]/16 bg-[#0D1924] px-3 text-xs font-semibold text-[#EBF4FA] tabular-nums"
                >
                  <span className="shrink-0 font-medium text-[#90A8BC]">Topic</span>
                  <SelectValue />
                </SelectTrigger>
<SelectContent
                  collisionPadding={12}
                  onKeyDown={(event) => event.stopPropagation()}
                  className="z-[200] border-[#94C5E8]/16 bg-[#0D1924] text-[#EBF4FA] tabular-nums shadow-xl [&_[role=option]]:cursor-pointer [&_[role=option]]:text-xs [&_[role=option]:focus]:bg-[#38BDF8]/15 [&_[data-state=checked]]:text-[#00F59B]"
                >
                  <SelectItem value="all">All {SCORE_DOMAIN_META.length} Domains</SelectItem>
                  {SCORE_DOMAIN_META.map((domain) => (
                    <SelectItem key={domain.id} value={domain.id}>{domain.shortLabel}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
            {onOpenApiPanel && (
              <button
                type="button"
                onClick={onOpenApiPanel}
                className="px-3 py-2 rounded-[9px] border border-[#00F59B]/50 bg-[#00F59B]/14 text-[#00F59B] hover:bg-[#00F59B]/24 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
              >
                <Terminal size={14} />
                <span>/v1 API</span>
              </button>
            )}
          </div>
        </header>

        {/* Active Domain Benchmark Expandable Card (only when a specific domain is chosen) */}
        {onSelectDomain && selectedDomain && activeDomainMeta && (
          <section
            aria-label="Selected regulatory domain details"
            className="rounded-2xl border border-[#38BDF8]/30 bg-[#081118] p-3.5 sm:p-4 grid gap-3 fade-slide-in"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm font-semibold text-[#EBF4FA]">
                  {activeDomainMeta.fullLabel}
                </span>
                {domainFeed.data && (
                  <Badge className="border-[#38BDF8]/30 bg-[#38BDF8]/10 text-[#BAE6FD]">
                    {domainFeed.data.data.activeRules.length} active · {domainFeed.data.data.pendingProposals.length} pending
                  </Badge>
                )}
              </div>
              <button
                type="button"
                onClick={() => onSelectDomain(undefined)}
                className="text-xs font-medium text-[#38BDF8] hover:underline cursor-pointer"
              >
                Clear topic filter
              </button>
            </div>
            {domainFeed.isPending ? (
              <Skeleton role="status" aria-label="Loading domain rules" className="h-24" />
            ) : domainFeed.isError ? (
              <span className="text-xs text-[#FDE68A]">Domain rules unavailable</span>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                {(domainFeed.data?.data.activeRules ?? []).slice(0, 6).map((rule) => (
                  <div
                    key={rule.docId}
                    className="rounded-[8px] border border-[#94C5E8]/16 bg-[#0D1924]/85 p-2.5 grid gap-1"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="text-xs font-semibold text-[#EBF4FA] leading-snug">
                        {rule.title}
                      </span>
                      <span className="font-mono-code text-[10px] px-1.5 py-0.5 rounded border border-[#00F59B]/35 bg-[#00F59B]/10 text-[#00F59B] shrink-0">
                        {rule.jurisdictionId.toUpperCase()}
                      </span>
                    </div>
                    <p className="m-0 text-[11px] text-[#C2D6E6] line-clamp-2">
                      {rule.excerpt}
                    </p>
                    <div className="flex items-center justify-between gap-2 pt-0.5 text-[11px]">
                      <span className="font-mono-code text-[#90A8BC]">
                        {rule.modality} · {rule.perspective}
                      </span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            onAskRule(
                              `Explain ${rule.title} in ${rule.jurisdictionId.toUpperCase()} under ${activeDomainMeta.shortLabel}`
                            )
                          }
                          className="text-[#00F59B] hover:underline font-medium cursor-pointer"
                        >
                          Explain
                        </button>
                        {rule.sourceUrl && (
                          <a
                            href={rule.sourceUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="text-[#38BDF8] hover:underline inline-flex items-center gap-0.5"
                          >
                            <span>Source</span>
                            <ExternalLink size={10} />
                          </a>
                        )}
                      </div>
                    </div>
                  </div>
                ))}
                {(domainFeed.data?.data.pendingProposals ?? []).slice(0, 2).map((bill) => (
                  <div
                    key={bill.docId}
                    className="rounded-[8px] border border-[#F59E0B]/35 bg-[#3B2609]/45 p-2.5 grid gap-1"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-[#FDE68A]">
                        {bill.title}
                      </span>
                      <span className="font-mono-code text-[10px] text-[#FCD34D] shrink-0">
                        PENDING BILL
                      </span>
                    </div>
                    <p className="m-0 text-[11px] text-[#FEF3C7]/90 line-clamp-2">
                      {bill.excerpt}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </section>
        )}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2 sm:gap-3">
          {kpiCards.map(({ id, label, value, accentCls, icon: Icon }) => {
            const isOpen = activeDrill === id;
            return (
              <button
                key={id}
                type="button"
                disabled={value == null}
                aria-expanded={isOpen}
                onClick={() => toggleDrill(id)}
                className={`group text-left rounded-2xl border p-3 sm:p-4 flex flex-col justify-between gap-3 cursor-pointer transition-colors disabled:cursor-default ${
                  isOpen
                    ? "border-sky-300/70 bg-[#14324B]"
                    : "border-[#94C5E8]/16 bg-[#081118] enabled:hover:border-sky-200/45 enabled:hover:bg-[#11263A]"
                }`}
              >
                <span className="inline-flex gap-2 items-center text-xs sm:text-sm font-medium text-[#C9DEED]">
                  <Icon aria-hidden size={16} className={`shrink-0 ${accentCls}`} />
                  {label}
                </span>
                <span className="w-full flex items-center justify-between">
                  <span className="tabular-nums text-2xl sm:text-3xl font-semibold tracking-tight text-white">
                    {value?.toLocaleString() ?? "—"}
                  </span>
                  {value != null && <ChevronDown aria-hidden size={16} className={`text-sky-200 motion-safe:transition-transform ${isOpen ? "rotate-180" : ""}`} />}
                </span>
              </button>
            );
          })}
        </div>

        {/* Interactive Drill-Down Panel for Clicked KPI Card */}
        {totals && activeDrill !== "none" && (
          <section className="min-w-0 rounded-2xl border border-[#94C5E8]/16 bg-[#081118] p-4 sm:p-5 grid grid-cols-1 gap-4 content-start fade-slide-in">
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
                <h2 className="text-base font-semibold tracking-tight text-[#EBF4FA] m-0">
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
                      <span className="font-mono-code text-[11px] px-1.5 py-0.5 rounded-[5px] border border-[#00F59B]/35 bg-[#00F59B]/10 text-[#00F59B] shrink-0">
                        {rule.code}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2 text-xs text-[#90A8BC]">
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
                  <div className="text-xs text-[#90A8BC]">{totals ? "None active" : "Incident data unavailable"}</div>
                ) : (
                  (analytics?.incidents ?? []).map((inc) => {
                    const key = `kpi-inc-${inc.id}`;
                    return (
                      <ExpandableNoticeCard
                        key={key}
                        tone="danger"
                        title={inc.title}
                        subtitle={`${inc.jurisdictionName} (${inc.date})`}
                        detail={inc.summary}
                        sourceTitle={inc.sourceTitle}
                        sourceUrl={inc.sourceUrl}
                        feedKey={inc.feedKey}
                        expanded={expandedNoticeKey === key}
                        onToggle={() => toggleNotice(key)}
                        onOpenFeedReader={handleOpenFeedReader}
                        onExplain={() =>
                          onAskRule(
                            `Explain the safety incident "${inc.title}" in ${inc.jurisdictionName} in plain English and how it affects my products.`
                          )
                        }
                      />
                    );
                  })
                )}
              </div>
            )}

            {activeDrill === "upcoming" && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2 max-h-[42vh] overflow-y-auto pr-1">
                {(analytics?.futureOutlook ?? []).length === 0 ? (
                  <div className="text-xs text-[#90A8BC]">{totals ? "None tracked" : "Legislation data unavailable"}</div>
                ) : (
                  (analytics?.futureOutlook ?? []).map((f) => {
                    const key = `kpi-up-${f.id}`;
                    return (
                      <ExpandableNoticeCard
                        key={key}
                        tone="warn"
                        title={f.title}
                        subtitle={`${f.jurisdictionName} — ${f.timeline}`}
                        detail={f.impact}
                        sourceTitle={f.sourceTitle}
                        sourceUrl={f.sourceUrl}
                        feedKey={f.feedKey}
                        expanded={expandedNoticeKey === key}
                        onToggle={() => toggleNotice(key)}
                        onOpenFeedReader={handleOpenFeedReader}
                        onExplain={() =>
                          onAskRule(
                            `Explain "${f.title}" (${f.jurisdictionName}, ${f.timeline}) in plain English and what to prepare for.`
                          )
                        }
                      />
                    );
                  })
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
                      <span className="font-mono-code text-[11px] text-[#38BDF8] shrink-0">
                        {loc.code}
                      </span>
                    </div>
                    <div className="flex items-center gap-2 font-mono-code text-[11px] text-[#90A8BC]">
                      <span>{loc.totalRules} rules</span>
                      <span>{loc.incidentsCount} alerts</span>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </section>
        )}

        {/* 5-Pillar Risk Scorecard Radar + 30-Day Maritime Corridor Forecasts */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <section className="min-w-0 rounded-2xl border border-[#94C5E8]/16 bg-[#081118] p-4 sm:p-5 grid grid-cols-1 gap-4 content-start">
            <div className="flex items-center justify-between gap-2">
              <div className="grid gap-0.5">
                <h2 className="text-base font-semibold tracking-tight text-[#EBF4FA] m-0">
                  5-Pillar Risk Scorecard
                </h2>
                <span className="text-xs text-[#90A8BC]">Higher scores mean lower exposure</span>
              </div>
              <Badge className="border-[#00F59B]/35 bg-[#00F59B]/10 font-mono-code text-[#00F59B]">
                Avg {Math.round(scorecard.reduce((sum, item) => sum + item.score, 0) / scorecard.length)}/100
              </Badge>
            </div>

            <div className={chartFrame}>
              <ChartContainer config={radarConfig} className="aspect-auto h-[250px] w-full">
                <RadarChart data={scorecard} outerRadius="70%">
                  <PolarGrid stroke="#94C5E8" strokeOpacity={0.24} />
                  <PolarAngleAxis dataKey="shortLabel" tick={{ fill: "#C2D6E6", fontSize: 11 }} />
                  <PolarRadiusAxis angle={90} domain={[0, 100]} tick={false} axisLine={false} />
                  <ChartTooltip content={<ChartTooltipContent />} />
                  <Radar
                    dataKey="score"
                    stroke="var(--color-score)"
                    strokeWidth={2}
                    fill="var(--color-score)"
                    fillOpacity={0.2}
                    dot={{ r: 3, fill: "var(--color-score)" }}
                  />
                </RadarChart>
              </ChartContainer>
            </div>

            <div className="grid grid-cols-1 gap-2">
              {scorecard.map((pillar) => <PillarRow key={pillar.key} pillar={pillar} />)}
            </div>
          </section>

          <section className="min-w-0 rounded-2xl border border-[#94C5E8]/16 bg-[#081118] p-4 sm:p-5 grid grid-cols-1 gap-4 content-start">
            <div className="grid gap-0.5">
              <h2 className="m-0 flex items-center gap-2 text-base font-semibold tracking-tight">
                <Compass size={16} className="shrink-0 text-[#38BDF8]" />
                30-Day Maritime Chokepoint Forecast
              </h2>
              <div className="flex items-center gap-1 text-xs text-[#90A8BC]">
                Disruption risk vs. historical baseline
                <Tooltip>
                  <TooltipTrigger asChild>
                    <button type="button" aria-label="Forecast sources" className="cursor-help px-1 text-[#BAE6FD]">
                      <Info size={14} />
                    </button>
                  </TooltipTrigger>
                  <TooltipContent className="max-w-64 border-[#94C5E8]/16 bg-[#0D1924] text-xs">
                    Estimates use GDELT news and IMF PortWatch ship traffic when available.
                  </TooltipContent>
                </Tooltip>
              </div>
            </div>

            {corridorForecastsQuery.isPending ? (
              <Skeleton role="status" aria-label="Loading corridor forecasts" className="h-[253px]" />
            ) : corridorChartData.length === 0 ? (
              <p className="m-0 text-sm text-[#90A8BC]">Corridor forecasts unavailable</p>
            ) : (
              <>
                <div className={chartFrame}>
                  <ChartContainer config={corridorConfig} className="aspect-auto h-[235px] w-full">
                    <BarChart layout="vertical" data={corridorChartData} margin={{ right: 14, top: 4 }}>
                      <CartesianGrid {...gridStyle} vertical horizontal={false} />
                      <XAxis type="number" {...axisStyle} unit="%" tickCount={5} height={24} />
                      <YAxis
                        type="category"
                        dataKey="name"
                        {...axisStyle}
                        interval={0}
                        width={100}
                        tickFormatter={(name: string) => name.replaceAll(" ", "\u00a0")}
                      />
                      <ChartTooltip content={<ChartTooltipContent />} />
                      <ChartLegend itemSorter={null} content={<ChartLegendContent />} />
                      <Bar dataKey="disruptionPct" fill="var(--color-disruptionPct)" radius={[0, 3, 3, 0]} />
                      <Bar dataKey="baselinePct" fill="var(--color-baselinePct)" radius={[0, 3, 3, 0]} />
                    </BarChart>
                  </ChartContainer>
                </div>

                <div className="grid gap-2 text-xs">
                  <div className="flex items-center justify-between text-[#90A8BC]">
                    <span>{corridorChartData.length} corridors</span>
                    <span>30-day risk / baseline</span>
                  </div>
                  <Separator className="bg-[#94C5E8]/16" />
                  {corridorChartData.map((c) => (
                    <div key={c.name} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#94C5E8]/16 bg-[#0D1924] px-3 py-3.5">
                      <span className="font-semibold">{c.name}</span>
                      <span className="font-mono-code text-[#90A8BC]">
                        <span className="text-[#7DD3FC]">{c.disruptionPct}%</span>
                        {" / "}<span className="text-[#FCD34D]">{c.baselinePct}%</span>
                        {c.portwatchDelta != null && ` · ${c.portwatchDelta > 0 ? "+" : ""}${c.portwatchDelta}% ships`}
                      </span>
                    </div>
                  ))}
                </div>
              </>
            )}
          </section>
        </div>

        {/* Regulatory history and outlook */}
        {historyTimeline.length > 0 && (
          <section className="min-w-0 rounded-2xl border border-[#94C5E8]/16 bg-[#081118] p-4 sm:p-5 grid grid-cols-1 gap-4 content-start">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <TrendingUp size={15} className="text-[#00F59B]" />
                <h2 className="text-base font-semibold tracking-tight text-[#EBF4FA] m-0">
                  Regulatory history &amp; outlook
                </h2>
              </div>

              <ToggleGroup
                type="single"
                aria-label="History mode"
                value={historyMode}
                onValueChange={(value) => {
                  if (value === "cumulative" || value === "sector" || value === "yearly") setHistoryMode(value);
                }}
                className={toggleGroupClass}
              >
                <ToggleGroupItem value="cumulative" className={toggleItemClass}>Cumulative</ToggleGroupItem>
                <ToggleGroupItem value="sector" className={toggleItemClass}>By sector</ToggleGroupItem>
                <ToggleGroupItem value="yearly" className={toggleItemClass}>Yearly</ToggleGroupItem>
              </ToggleGroup>
            </div>

            <div className={chartFrame}>
              <ChartContainer config={historyConfig} className="aspect-auto h-[235px] w-full">
                {historyMode === "cumulative" ? (
                  <AreaChart data={historyTimeline} margin={{ right: 16, top: 8 }}>
                    {historyAxes}
                    <Area type="monotone" dataKey="cumulativeRules" stroke="var(--color-cumulativeRules)" strokeWidth={2} fill="var(--color-cumulativeRules)" fillOpacity={0.16} />
                    <Area type="monotone" dataKey="newRules" stroke="var(--color-newRules)" strokeWidth={2} fill="var(--color-newRules)" fillOpacity={0.12} />
                  </AreaChart>
                ) : historyMode === "sector" ? (
                  <LineChart data={historyTimeline} margin={{ right: 16, top: 8 }}>
                    {historyAxes}
                    <Line type="monotone" dataKey="batteryRules" stroke="var(--color-batteryRules)" strokeWidth={2} dot={{ r: 3, fill: "var(--color-batteryRules)" }} />
                    <Line type="monotone" dataKey="chipRules" stroke="var(--color-chipRules)" strokeWidth={2} dot={{ r: 3, fill: "var(--color-chipRules)" }} />
                  </LineChart>
                ) : (
                  <BarChart data={historyTimeline} margin={{ right: 16, top: 8 }}>
                    {historyAxes}
                    <Bar dataKey="newRules" fill="var(--color-newRules)" radius={[3, 3, 0, 0]} />
                    <Bar dataKey="incidents" fill="var(--color-incidents)" radius={[3, 3, 0, 0]} />
                    <Bar dataKey="upcoming" fill="var(--color-upcoming)" radius={[3, 3, 0, 0]} />
                  </BarChart>
                )}
              </ChartContainer>
            </div>

            {/* Clickable Year Selector for Inspecting Exact Historical Milestones */}
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-xs text-[#ACC5D9] mr-1">Milestones</span>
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
                    className={`px-2.5 py-2 rounded-[7px] border font-mono-code text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors ${
                      isSel
                        ? "border-[#00F59B] bg-[#00F59B]/16 text-[#00F59B]"
                        : pt.isForecast
                        ? "border-[#F59E0B]/40 bg-[#3B2609]/45 text-[#FDE68A] hover:border-[#F59E0B]"
                        : "border-[#94C5E8]/18 bg-[#0D1924]/75 text-[#BDD0E0] hover:border-[#38BDF8]/55"
                    }`}
                  >
                    <span>{pt.year}{pt.isForecast ? " forecast" : ""}</span>
                    <span className="text-[11px] opacity-75">({count})</span>
                  </button>
                );
              })}
            </div>

            {activeYearBucket && (
              <div className="rounded-[9px] border border-[#38BDF8]/30 bg-[#0D1924] p-3 grid gap-2 fade-slide-in">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[#EBF4FA]">
                    {activeYearBucket.isForecast
                      ? `${activeYearBucket.year} Scheduled & Forecast Milestones (${activeYearBucket.events.length})`
                      : `${activeYearBucket.year} Enforcement Milestones (${activeYearBucket.events.length})`}
                  </span>
                  <button
                    type="button"
                    onClick={() => setSelectedYear(null)}
                    className="text-xs text-[#90A8BC] hover:text-[#EBF4FA] cursor-pointer"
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
                            className={`font-mono-code text-[11px] px-1.5 py-0.5 rounded-[4px] border shrink-0 ${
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
                        <div className="flex items-center justify-between gap-2 text-xs text-[#90A8BC]">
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
          <section className="min-w-0 rounded-2xl border border-[#94C5E8]/16 bg-[#081118] p-4 sm:p-5 grid grid-cols-1 gap-4 content-start">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-semibold tracking-tight text-[#EBF4FA] m-0">
                Assembly hub comparison
              </h2>
              {supplyChain?.productCategory && (
                <span className="text-xs text-sky-200 text-right">{supplyChain.productCategory}</span>
              )}
            </div>

            {hubChart.length === 0 && (
              <div className="rounded-xl border border-dashed border-sky-200/20 bg-sky-200/[0.025] px-5 py-9 text-center">
                <MapPin aria-hidden size={24} className="text-sky-200 mx-auto mb-3" />
                <p className="m-0 text-sm text-[#C2D6E6]">
                  {supplyChain ? "No comparable assembly hubs are available for this product." : "Research a product to compare hub scores, duties and transit times."}
                </p>
              </div>
            )}
            {hubChart.length > 0 && (
              <div className={chartFrame}>
                <ChartContainer config={hubConfig} className="aspect-auto h-[235px] w-full">
                  <BarChart data={hubChart} margin={{ top: 8, right: 8 }}>
                    <CartesianGrid {...gridStyle} />
                    <XAxis dataKey="name" {...axisStyle} />
                    <YAxis domain={[0, 100]} width={36} {...axisStyle} />
                    <ChartTooltip content={<ChartTooltipContent />} />
                    <ChartLegend itemSorter={null} content={<ChartLegendContent className="gap-x-3 gap-y-1" />} />
                    {(["score", "legal", "esg", "tariff"] as const).map((key) => (
                      <Bar
                        key={key}
                        dataKey={key}
                        fill={`var(--color-${key})`}
                        radius={[3, 3, 0, 0]}
                        cursor="pointer"
                        onClick={(_, index) => onLocateOrigin(hubChart[index].jurisdictionId)}
                      />
                    ))}
                  </BarChart>
                </ChartContainer>
              </div>
            )}

            <div className="grid gap-2">
              {(supplyChain?.hubComparisons ?? []).map((h) => (
                <div
                  key={h.id}
                  className="grid grid-cols-1 gap-1.5 rounded-lg border border-[#94C5E8]/16 bg-[#0D1924] p-2.5"
                >
                  <button
                    type="button"
                    onClick={() => onLocateOrigin(h.jurisdictionId)}
                    className="grid cursor-pointer grid-cols-1 gap-1.5 rounded-md p-1 text-left text-xs hover:bg-[#38BDF8]/10"
                  >
                    <span className="flex items-center justify-between gap-2 font-semibold">
                      {h.name}
                      <MapPin size={14} className="shrink-0 text-[#38BDF8]" />
                    </span>
                    <span className="text-[#C2D6E6]">
                      {h.overallScore}/100 · ~{h.estimatedTariffPct}% duty · ~{h.transitDaysToDestination ?? h.transitDaysToUs}d to {h.destinationName ?? "market"}
                    </span>
                    <ScoreTrack
                      score={h.overallScore}
                      tone={h.overallScore >= 80 ? "text-[#00F59B]" : h.overallScore >= 65 ? "text-[#38BDF8]" : "text-[#F59E0B]"}
                    />
                  </button>
                  {(h.legalNotes || h.esgNotes || h.geopoliticalNotes) && (
                    <div className="text-[11px] text-[#90A8BC] grid gap-0.5 leading-snug px-1">
                      {h.legalNotes && <div><b className="text-[#BAE6FD]">Legal:</b> {h.legalNotes}</div>}
                      {h.esgNotes && <div><b className="text-[#6CE6C2]">ESG:</b> {h.esgNotes}</div>}
                      {h.geopoliticalNotes && <div><b className="text-[#FDE68A]">Geopolitics:</b> {h.geopoliticalNotes}</div>}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </section>

          <section className="min-w-0 rounded-2xl border border-[#94C5E8]/16 bg-[#081118] p-4 sm:p-5 grid grid-cols-1 gap-4 content-start">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-semibold tracking-tight text-[#EBF4FA] m-0">
                Regulatory coverage
              </h2>
              {(selectedRegion || selectedCategory || densityView !== "none") && (
                <button
                  type="button"
                  onClick={() => {
                    setSelectedRegion(null);
                    setSelectedCategory(null);
                    setDensityView("none");
                  }}
                  className="text-xs font-medium text-[#38BDF8] hover:underline cursor-pointer"
                >
                  Clear filter
                </button>
              )}
            </div>

            {totals ? (
              <div className="grid grid-cols-3 gap-1 rounded-xl border border-sky-200/10 bg-[#04080B] p-1">
                {kpiCards.map(({ id, label, value, accentCls }) => {
                  if (id === "markets") return null;
                  return (
                    <button
                      key={id}
                      type="button"
                      aria-pressed={densityView === id}
                      onClick={() => setDensityView((previous) => previous === id ? "none" : id)}
                      className="cursor-pointer rounded-lg py-2 px-1 text-xs text-[#BCD3E6] hover:bg-white/5 aria-pressed:bg-sky-200/15 aria-pressed:text-white"
                    >
                      {label}
                      <span className={`block text-lg font-semibold tabular-nums ${accentCls}`}>{value}</span>
                    </button>
                  );
                })}
              </div>
            ) : <p className="m-0 text-sm text-[#ACC5D9]">Coverage data unavailable</p>}

            {regionChart.length > 0 && (
              <div className="grid gap-2">
                <div className={chartFrame}>
                  <ChartContainer config={regionConfig} className="aspect-auto h-[235px] w-full">
                    <BarChart layout="vertical" data={regionChart} margin={{ right: 12, top: 4 }}>
                      <CartesianGrid {...gridStyle} vertical horizontal={false} />
                      <XAxis type="number" {...axisStyle} allowDecimals={false} />
                      <YAxis type="category" dataKey="region" {...axisStyle} width={94} interval={0} />
                      <ChartTooltip content={<ChartTooltipContent />} />
                      <Bar
                        dataKey="rules"
                        fill="var(--color-rules)"
                        radius={[0, 4, 4, 0]}
                        cursor="pointer"
                        onClick={(_, index) => {
                          const reg = regionChart[index].region;
                          setSelectedRegion((prev) =>
                            prev === reg ? null : reg
                          );
                          setDensityView("rules");
                        }}
                      >
                        {regionChart.map((entry) => {
                          const active =
                            !selectedRegion || selectedRegion === entry.region;
                          return (
                            <Cell
                              key={entry.region}
                              fill={selectedRegion === entry.region ? "var(--color-selected)" : "var(--color-rules)"}
                              fillOpacity={active ? 1 : 0.28}
                            />
                          );
                        })}
                      </Bar>
                    </BarChart>
                  </ChartContainer>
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
                        className={`px-2.5 py-1.5 rounded-[7px] border text-xs font-semibold flex items-center justify-between gap-1 cursor-pointer transition-colors ${
                          isSel
                            ? "border-[#38BDF8] bg-[#38BDF8]/16 text-[#BAE6FD]"
                            : "border-[#94C5E8]/16 bg-[#0D1924]/70 text-[#C2D6E6] hover:border-[#38BDF8]/45"
                        }`}
                      >
                        <span className="truncate">{entry.region}</span>
                        <span className="font-mono-code text-[11px] opacity-80">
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
                      <div className="text-xs text-[#A8C0D3]">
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

            {/* Inline Live Drill-Down Inside Regulatory coverage */}
            {densityView !== "none" && (
              <div className="rounded-[9px] border border-[#38BDF8]/30 bg-[#0D1924] p-3 grid gap-2 fade-slide-in">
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
                    className="text-xs text-[#90A8BC] hover:text-[#EBF4FA] cursor-pointer"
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
                            <span className="font-mono-code text-[11px] px-1.5 py-0.5 rounded-[4px] border border-[#00F59B]/35 bg-[#00F59B]/10 text-[#00F59B] shrink-0">
                              {rule.code}
                            </span>
                          </div>
                          <div className="flex items-center justify-between gap-2 text-xs text-[#90A8BC]">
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
                  <div className="grid gap-1.5 max-h-[260px] overflow-y-auto pr-1">
                    {(analytics?.incidents ?? []).length === 0 ? (
                      <div className="text-xs text-[#90A8BC]">{totals ? "None active" : "Incident data unavailable"}</div>
                    ) : (
                      (analytics?.incidents ?? []).map((inc) => {
                        const key = `den-inc-${inc.id}`;
                        return (
                          <ExpandableNoticeCard
                            key={key}
                            tone="danger"
                            title={inc.title}
                            subtitle={`${inc.jurisdictionName} (${inc.date})`}
                            detail={inc.summary}
                            sourceTitle={inc.sourceTitle}
                            sourceUrl={inc.sourceUrl}
                            feedKey={inc.feedKey}
                            expanded={expandedNoticeKey === key}
                            onToggle={() => toggleNotice(key)}
                            onOpenFeedReader={handleOpenFeedReader}
                            onExplain={() =>
                              onAskRule(
                                `Explain the safety incident "${inc.title}" in ${inc.jurisdictionName} in plain English and how it affects my products.`
                              )
                            }
                          />
                        );
                      })
                    )}
                  </div>
                )}

                {densityView === "upcoming" && (
                  <div className="grid gap-1.5 max-h-[260px] overflow-y-auto pr-1">
                    {(analytics?.futureOutlook ?? []).length === 0 ? (
                      <div className="text-xs text-[#90A8BC]">{totals ? "None tracked" : "Legislation data unavailable"}</div>
                    ) : (
                      (analytics?.futureOutlook ?? []).map((f) => {
                        const key = `den-up-${f.id}`;
                        return (
                          <ExpandableNoticeCard
                            key={key}
                            tone="warn"
                            title={f.title}
                            subtitle={`${f.jurisdictionName} — ${f.timeline}`}
                            detail={f.impact}
                            sourceTitle={f.sourceTitle}
                            sourceUrl={f.sourceUrl}
                            feedKey={f.feedKey}
                            expanded={expandedNoticeKey === key}
                            onToggle={() => toggleNotice(key)}
                            onOpenFeedReader={handleOpenFeedReader}
                            onExplain={() =>
                              onAskRule(
                                `Explain "${f.title}" (${f.jurisdictionName}, ${f.timeline}) in plain English and what to prepare for.`
                              )
                            }
                          />
                        );
                      })
                    )}
                  </div>
                )}
              </div>
            )}
          </section>
        </div>

        {/* Saved Research Activity Timeline */}
        {activityHistory.length > 0 && (
          <section className="min-w-0 rounded-2xl border border-[#94C5E8]/16 bg-[#081118] p-4 sm:p-5 grid grid-cols-1 gap-4 content-start">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <History size={15} className="text-[#38BDF8]" />
                <h2 className="text-base font-semibold tracking-tight text-[#EBF4FA] m-0">
                  Saved research activity
                </h2>
              </div>
              <span className="font-mono-code text-xs text-[#90A8BC]">
                {activityHistory.reduce((acc, d) => acc + d.guides, 0)} saved guides
              </span>
            </div>
            <div className={chartFrame}>
              <ChartContainer config={activityConfig} className="aspect-auto h-[235px] w-full">
                <AreaChart data={activityHistory} margin={{ top: 8, right: 16 }}>
                  <CartesianGrid {...gridStyle} />
                  <XAxis dataKey="date" {...axisStyle} minTickGap={16} />
                  <YAxis {...axisStyle} width={32} allowDecimals={false} />
                  <ChartTooltip content={<ChartTooltipContent />} />
                  <Area
                    type="monotone"
                    dataKey="guides"
                    stroke="var(--color-guides)"
                    strokeWidth={2}
                    fill="var(--color-guides)"
                    fillOpacity={0.18}
                    dot={{ r: 3, fill: "var(--color-guides)" }}
                  />
                </AreaChart>
              </ChartContainer>
            </div>
          </section>
        )}

        {/* Live Incidents & Upcoming Bills Feeds */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <section className="min-w-0 rounded-2xl border border-[#94C5E8]/16 bg-[#081118] p-4 sm:p-5 grid grid-cols-1 gap-4 content-start">
            <h3 className="text-base font-semibold tracking-tight text-[#EBF4FA] m-0 flex items-center gap-2">
              <AlertTriangle size={14} className="text-[#F87171]" />
              <span>Safety incidents</span>
            </h3>
            {(analytics?.incidents ?? []).length === 0 ? (
              <div className="rounded-[9px] border border-dashed border-[#94C5E8]/20 bg-[#081522]/70 px-3.5 py-4 grid gap-2 text-xs text-[#90A8BC]">
                <span>
                  {hasActiveResearch && scope === "active"
                    ? "No matching safety recalls recorded for this active product and route."
                    : totals
                    ? "None active"
                    : "Incident data unavailable"}
                </span>
                {hasActiveResearch && scope === "active" && (
                  <button
                    type="button"
                    onClick={() => setScopeOverride("global")}
                    className="justify-self-start text-[#38BDF8] hover:underline font-semibold cursor-pointer"
                  >
                    View all global recalls →
                  </button>
                )}
              </div>
            ) : (
              (analytics?.incidents ?? []).slice(0, 6).map((inc) => {
                const key = `feed-inc-${inc.id}`;
                return (
                  <ExpandableNoticeCard
                    key={key}
                    tone="danger"
                    title={inc.title}
                    subtitle={`${inc.jurisdictionName} (${inc.date})`}
                    detail={inc.summary}
                    sourceTitle={inc.sourceTitle}
                    sourceUrl={inc.sourceUrl}
                    feedKey={inc.feedKey}
                    expanded={expandedNoticeKey === key}
                    onToggle={() => toggleNotice(key)}
                    onOpenFeedReader={handleOpenFeedReader}
                    onExplain={() =>
                      onAskRule(
                        `Explain the safety incident "${inc.title}" in ${inc.jurisdictionName} in plain English and how it affects my products.`
                      )
                    }
                  />
                );
              })
            )}
          </section>

          <section className="min-w-0 rounded-2xl border border-[#94C5E8]/16 bg-[#081118] p-4 sm:p-5 grid grid-cols-1 gap-4 content-start">
            <h3 className="text-base font-semibold tracking-tight text-[#EBF4FA] m-0 flex items-center gap-2">
              <CalendarClock size={14} className="text-[#F59E0B]" />
              <span>Upcoming legislation &amp; outlook</span>
            </h3>
            {(analytics?.futureOutlook ?? []).length === 0 ? (
              <div className="text-xs text-[#90A8BC]">{totals ? "None tracked" : "Legislation data unavailable"}</div>
            ) : (
              (analytics?.futureOutlook ?? []).slice(0, 6).map((f) => {
                const key = `feed-up-${f.id}`;
                return (
                  <ExpandableNoticeCard
                    key={key}
                    tone="warn"
                    title={f.title}
                    subtitle={`${f.jurisdictionName} — ${f.timeline}`}
                    detail={f.impact}
                    sourceTitle={f.sourceTitle}
                    sourceUrl={f.sourceUrl}
                    feedKey={f.feedKey}
                    expanded={expandedNoticeKey === key}
                    onToggle={() => toggleNotice(key)}
                    onOpenFeedReader={handleOpenFeedReader}
                    onExplain={() =>
                      onAskRule(
                        `Explain "${f.title}" (${f.jurisdictionName}, ${f.timeline}) in plain English and what to prepare for.`
                      )
                    }
                  />
                );
              })
            )}
          </section>
        </div>
      </div>

      <Dialog.Root open={readerKey !== null} onOpenChange={(open) => { if (!open) setReaderKey(null); }}>
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-[150] bg-[#04080B]/80 backdrop-blur-sm" />
          <Dialog.Content
            aria-describedby={undefined}
            onKeyDown={(event) => event.stopPropagation()}
            onCloseAutoFocus={(event) => {
              event.preventDefault();
              readerTrigger.current?.focus();
            }}
            className="fixed tabular-nums [overflow-wrap:anywhere] z-[151] top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[95vw] max-w-3xl max-h-[84dvh] rounded-2xl border border-sky-200/20 bg-[#081118] shadow-2xl flex flex-col overflow-hidden"
          >
            <header className="px-4 py-3 border-b border-[#94C5E8]/16 bg-[#081118]/95 flex flex-wrap items-center justify-between gap-3 shrink-0">
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="h-8 w-8 rounded-[8px] border border-[#00F59B]/35 bg-[#00F59B]/12 text-[#00F59B] flex items-center justify-center shrink-0">
                  <BookOpen size={15} />
                </span>
                <div className="min-w-0">
                  <Dialog.Title className="text-sm font-semibold text-[#EBF4FA] truncate m-0">
                    {readerData?.feedTitle ?? "Official Source Feed"}
                  </Dialog.Title>
                  <span className="text-xs text-[#90A8BC]">
                    Official notices
                  </span>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {portalUrl && (
                  <a
                    href={portalUrl}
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
                  onClick={() => setReaderKey(null)}
                  className="h-8 px-2.5 rounded-[7px] border border-[#94C5E8]/24 bg-[#0D1924] text-[#C2D6E6] hover:text-[#FECACA] hover:border-[#F87171]/50 text-xs font-medium inline-flex items-center gap-1 cursor-pointer"
                >
                  <X size={13} />
                  <span>Close</span>
                </button>
              </div>
            </header>

            <div className="flex-1 overflow-y-auto p-4 grid gap-3 content-start">
              {feed.isPending ? (
                <Skeleton role="status" aria-label="Loading official notices" className="h-32" />
              ) : (readerData?.items ?? []).length === 0 ? (
                <div className="rounded-[9px] border border-[#94C5E8]/16 bg-[#0D1924]/70 p-4 text-xs text-[#90A8BC]">
                  {feed.isError ? (
                    <button type="button" className="cursor-pointer text-sky-200 underline underline-offset-4" onClick={() => void feed.refetch()}>
                      Feed unavailable. Try again
                    </button>
                  ) : "No notices available"}
                </div>
              ) : (
                (readerData?.items ?? []).map((doc) => (
                  <article
                    key={doc.id}
                    className="rounded-[10px] border border-[#94C5E8]/18 bg-[#0D1924]/80 p-4 grid gap-2.5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-mono-code text-[11px] font-semibold px-2 py-0.5 rounded-[5px] border border-[#00F59B]/40 bg-[#00F59B]/12 text-[#00F59B]">
                          {doc.docType}
                        </span>
                        <span className="font-mono-code text-xs text-[#90A8BC]">
                          {doc.publishedDate}
                        </span>
                      </div>
                      <span className="text-xs font-medium text-[#7DD3FC]">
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
                        className="px-2.5 py-1.5 rounded-[7px] border border-[#38BDF8]/45 bg-[#0C2A3E] text-[#BAE6FD] hover:border-[#38BDF8] text-xs font-semibold inline-flex items-center gap-1"
                      >
                        <span>Official page</span>
                        <ExternalLink size={11} />
                      </a>
                      {doc.pdfUrl && (
                        <a
                          href={doc.pdfUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="px-2.5 py-1.5 rounded-[7px] border border-[#94C5E8]/25 bg-[#081118] text-[#EBF4FA] hover:border-[#38BDF8] text-xs font-semibold inline-flex items-center gap-1"
                        >
                          <FileText size={11} />
                          <span>Official PDF</span>
                        </a>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          setReaderKey(null);
                          onAskRule(
                            `Explain "${doc.title}" (${doc.agency}, ${doc.publishedDate}) in plain English and how it affects my products.`
                          );
                        }}
                        className="px-2.5 py-1.5 rounded-[7px] border border-[#00F59B]/45 bg-[#00F59B]/14 text-[#00F59B] hover:bg-[#00F59B]/24 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                      >
                        <MessageSquare size={11} />
                        <span>Explain in Chat</span>
                      </button>
                    </div>
                  </article>
                ))
              )}
            </div>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </div>
  );

  return <TooltipProvider delayDuration={250}>{workspace}</TooltipProvider>;
}
