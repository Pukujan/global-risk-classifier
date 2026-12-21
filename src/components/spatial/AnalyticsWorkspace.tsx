import { useEffect, useMemo, useRef, useState } from "react";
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
  ArrowUpRight,
  BookOpen,
  CalendarClock,
  ChevronDown,
  ChevronRight,
  ExternalLink,
  FileText,
  Globe,
  History,
  Info,
  MapPin,
  MessageSquare,
  ShieldCheck,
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
import type { ProjectIngestResult } from "../../../server/projectIngest.js";
import {
  buildFivePillarScorecard,
  filterAnalyticsForResearch,
  filterCorridorsForRoute,
  type AnalyticsScope,
  type FivePillarScorecardItem,
} from "../../lib/analyticsPivot.js";
import { validateScorecardConsistency } from "../../lib/scorecardValidator.js";
import { HUB_ITEMS, type HubTabId } from "./WorkspaceShellNav.js";
import {
  DataBenchmarksView,
  LogisticsView,
  RulingsView,
  SuppliersView,
  TariffsView,
  UploadsView,
} from "./HubSubViews.js";
import {
  EvidenceDrawer,
  type EvidenceDrawerTarget,
} from "./EvidenceDrawer.js";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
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
  score: { label: "Readiness", color: "#15368a" },
} satisfies ChartConfig;

const historyConfig = {
  cumulativeRules: { label: "Rules in force", color: "#15368a" },
  newRules: { label: "New rules", color: "#7b8fb5" },
  batteryRules: { label: "Safety & energy", color: "#15368a" },
  chipRules: { label: "Trade & export", color: "#7b8fb5" },
  incidents: { label: "Incidents", color: "#e64528" },
  upcoming: { label: "Upcoming bills", color: "#d97706" },
} satisfies ChartConfig;

const hubConfig = {
  score: { label: "Overall", color: "#15368a" },
  legal: { label: "Legal", color: "#3b82f6" },
  esg: { label: "ESG", color: "#7b8fb5" },
  tariff: { label: "Est. duty (%)", color: "#d97706" },
} satisfies ChartConfig;

const regionConfig = {
  rules: { label: "Active rules", color: "#15368a" },
} satisfies ChartConfig;

const activityConfig = {
  guides: { label: "Guides updated", color: "#15368a" },
} satisfies ChartConfig;

const overviewCard =
  "min-w-0 rounded-lg border border-border bg-card p-4 sm:p-5 grid grid-cols-1 gap-4 content-start";
const chartFrame =
  "min-w-0 rounded-lg border border-border bg-background p-2.5";
const toggleGroupClass =
  "w-fit max-w-full flex-wrap gap-0.5 rounded-lg border border-border bg-card p-0.5";
const toggleItemClass =
  "h-9 cursor-pointer px-2.5 text-xs font-semibold text-muted-foreground hover:text-foreground data-[state=on]:bg-secondary data-[state=on]:text-[var(--accent)] data-[state=on]:ring-1 data-[state=on]:ring-[var(--line-strong)]";
const axisStyle = { axisLine: false, tickLine: false, tick: { fontSize: 11, fill: "#5b677a" } };
const gridStyle = { stroke: "#dce3ee", strokeOpacity: 0.9, vertical: false };

const pillarTones = {
  Low: "text-[#15368A]",
  Watch: "text-[#D97706]",
  Elevated: "text-[#E64528]",
};

function ScoreTrack({ score, tone }: { score: number; tone: string }) {
  return (
    <span aria-hidden className="block h-1.5 rounded-full bg-[#DCE3EE]">
      <span
        className={`block h-full rounded-full bg-current ${tone}`}
        style={{ width: `${Math.min(100, Math.max(0, score))}%` }}
      />
    </span>
  );
}

const PILLAR_DISPLAY_ORDER: FivePillarScorecardItem["key"][] = [
  "legal",
  "esg",
  "sanctions",
  "tariff",
  "geopolitical",
];

const PILLAR_SHORT_NAMES: Record<FivePillarScorecardItem["key"], string> = {
  legal: "LEGAL",
  esg: "ETHICS",
  sanctions: "SANCTIONS",
  tariff: "TARIFFS",
  geopolitical: "LOGISTICS",
};

function PillarRow({
  pillar,
  indexNum,
  audienceMode = "friendly",
  onInspect,
}: {
  pillar: FivePillarScorecardItem;
  indexNum: number;
  audienceMode?: "friendly" | "technical";
  onInspect?: (pillar: FivePillarScorecardItem) => void;
}) {
  const [detail, setDetail] = useState<"closed" | "preview" | "expanded">("closed");
  const expanded = detail === "expanded";
  const isAlert = pillar.riskLevel === "Elevated";
  const isUnscreened = pillar.score == null;
  const barTone = isAlert
    ? "bg-[#E53935]"
    : pillar.key === "geopolitical"
    ? "bg-[#5E7088]"
    : "bg-[#15368A]";
  const provenanceTone =
    pillar.provenance === "verified"
      ? "bg-[#ECFDF5] text-[#065F46] border-[#A7F3D0]"
      : pillar.provenance === "estimated"
      ? "bg-[#FFFBEB] text-[#92400E] border-[#FDE68A]"
      : "bg-[#F1F5F9] text-[#475569] border-[#CBD5E1]";

  return (
    <HoverCard
      open={detail === "preview"}
      openDelay={250}
      closeDelay={100}
      onOpenChange={(open) => {
        setDetail((current) => (current === "expanded" ? current : open ? "preview" : "closed"));
      }}
    >
      <HoverCardTrigger
        asChild
        onFocus={(event) => {
          // A tap opens the sources drawer. Only keyboard focus needs a preview.
          if (!event.currentTarget.matches(":focus-visible")) event.preventDefault();
        }}
      >
        <button
          type="button"
          onClick={() => {
            if (onInspect) {
              setDetail("closed");
              onInspect(pillar);
            } else {
              setDetail(expanded ? "closed" : "expanded");
            }
          }}
          className={`group flex w-full min-w-0 cursor-pointer flex-col justify-between gap-3.5 rounded-[10px] border bg-[#FFFFFF] px-5 py-4 text-left transition-colors min-h-[154px] ${
            isAlert
              ? "border-[#E53935]/40 border-t-[3px] border-t-[#E53935] hover:border-[#E53935]"
              : expanded
              ? "border-[#15368A]"
              : "border-[#E2E8F0] hover:border-[#15368A]/60"
          }`}
        >
          <span className="flex items-center justify-between gap-2 min-w-0">
            <span className="flex items-center gap-2 font-mono-code text-[11px] font-semibold uppercase tracking-[0.12em] text-[#5B677A] truncate">
              <span>{String(indexNum).padStart(2, "0")}</span>
              <span>{PILLAR_SHORT_NAMES[pillar.key]}</span>
            </span>
            <span
              className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-semibold tracking-wide ${provenanceTone}`}
            >
              {pillar.provenanceLabel}
            </span>
          </span>

          <div className="flex items-baseline flex-wrap gap-x-2 gap-y-0.5">
            {isUnscreened ? (
              <strong className="text-[28px] xl:text-[32px] leading-none font-semibold tracking-tight text-[#64748B]">
                —
              </strong>
            ) : (
              <strong
                className={`text-[32px] xl:text-[36px] leading-none font-semibold tracking-tight tabular-nums ${
                  isAlert ? "text-[#E53935]" : "text-[#0F172A]"
                }`}
              >
                {pillar.score}
                <span className="ml-0.5 text-[13px] font-medium text-[#64748B]">/100</span>
              </strong>
            )}
            <span
              className={`text-xs font-semibold ${
                isAlert
                  ? "text-[#E53935]"
                  : isUnscreened
                  ? "text-[#64748B]"
                  : pillar.riskLevel === "Watch"
                  ? "text-[#B45309]"
                  : "text-[#15368A]"
              }`}
            >
              · {pillar.directionLabel}
            </span>
          </div>

          {isUnscreened ? (
            <span
              aria-hidden
              className="block h-[6px] w-full rounded-full border border-dashed border-[#CBD5E1] bg-[#F8FAFC]"
            />
          ) : (
            <span aria-hidden className="block h-[6px] w-full overflow-hidden rounded-full bg-[#E8EEF5]">
              <span
                className={`block h-full rounded-full transition-all ${barTone}`}
                style={{ width: `${Math.min(100, Math.max(4, pillar.score ?? 0))}%` }}
              />
            </span>
          )}

          <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#5B677A] group-hover:text-[#15368A] transition-colors">
            <span>Sources &amp; breakdown</span>
            <ArrowUpRight size={11} className="shrink-0" />
          </span>

          {expanded && !onInspect && (
            <span className="border-t border-[#E2E8F0] pt-3 text-xs leading-relaxed text-[#5B677A]">
              <strong className="mb-0.5 block font-semibold text-[#0F172A]">{pillar.label}</strong>
              <span className="block text-[#0F172A]/85 mb-1">{pillar.headline}</span>
              {pillar.detail}
            </span>
          )}
        </button>
      </HoverCardTrigger>
      <HoverCardContent
        side="top"
        collisionPadding={16}
        className={`${
          audienceMode === "friendly" ? "surface-clarity " : ""
        }w-72 max-w-[calc(100vw-2rem)] [overflow-wrap:anywhere] border-border bg-popover p-3 text-xs leading-relaxed text-popover-foreground shadow-xl`}
      >
        <strong className="mb-1 block">{pillar.label}</strong>
        <p className="m-0 mb-1 text-[var(--accent)] font-medium">{pillar.headline}</p>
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
  const accent = tone === "danger" ? "text-[#E64528]" : "text-[#D97706]";
  const border = tone === "danger"
    ? "border-[#E64528]/50"
    : "border-[#D97706]/50";

  return (
    <div className={`min-w-0 rounded-lg border bg-[#FFFFFF] transition-colors ${expanded ? border : "border-[#DCE3EE] hover:border-[#15368A]/50"}`}>
      <button
        type="button"
        aria-expanded={expanded}
        onClick={onToggle}
        className="w-full text-left px-3 py-2.5 flex items-start justify-between gap-2 cursor-pointer"
      >
        <div className="min-w-0 grid gap-0.5">
          <span className="text-xs font-semibold leading-snug text-[#0F172A]">
            {title}
          </span>
          <span className="font-mono-code text-[11px] text-[#5B677A]">
            {subtitle}
          </span>
        </div>
        <span className={`${accent} shrink-0 mt-0.5`}>
          {expanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
        </span>
      </button>

      {expanded && (
        <div
          className="grid grid-cols-1 gap-2.5 border-t border-[#DCE3EE] px-3 pb-3 pt-2 fade-slide-in"
        >
          {detail && (
            <p className="m-0 text-xs leading-relaxed text-[#0F172A]">{detail}</p>
          )}
          {sourceTitle && (
            <div className="text-xs text-[#5B677A]">
              Source: <span className="text-[#0F172A]">{sourceTitle}</span>
            </div>
          )}
          <div className="flex flex-wrap items-center gap-2 pt-0.5">
            {feedKey && (
              <button
                type="button"
                onClick={() => onOpenFeedReader(feedKey)}
                className="px-2.5 py-1.5 rounded-[6px] border border-[#15368A]/45 bg-[#F5F7FA] text-[#15368A] hover:border-[#15368A] text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
              >
                <BookOpen size={11} />
                <span>All live notices</span>
              </button>
            )}
            <button
              type="button"
              onClick={onExplain}
              className="px-2.5 py-1.5 rounded-[6px] border border-[#15368A] bg-[#15368A] text-[#FFFFFF] hover:bg-[#15368A]/90 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
            >
              <MessageSquare size={11} />
              <span>Explain in Chat</span>
            </button>
            {sourceUrl && (
              <a
                href={sourceUrl}
                target="_blank"
                rel="noreferrer"
                className="px-2.5 py-1.5 rounded-[6px] border border-[#DCE3EE] bg-[#FFFFFF] text-[#0F172A] hover:border-[#15368A] text-xs font-semibold inline-flex items-center gap-1"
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
  audienceMode = "friendly",
  activeTopicLabel,
  selectedDomain,
  activeHubTab = "overview",
  onSelectHubTab,
  onUploadFiles,
  uploadingFiles = false,
  hasUploadedDocs = false,
  lastIngestResult = null,
  sessionId = null,
  onOpenProjects,
  onSelectDomain,
  onOpenApiPanel: _onOpenApiPanel,
  onLocateOrigin,
  onAskRule,
}: {
  analytics: ComplianceAnalyticsData | null;
  supplyChain: SupplyChainAnalysis | null;
  locations: LocationAnalyticsItem[];
  activeProducts?: ProductSpec[];
  routeStops?: RouteStop[];
  audienceMode?: "friendly" | "technical";
  activeTopicLabel?: string;
  selectedDomain?: ScoreDomain;
  activeHubTab?: HubTabId;
  onSelectHubTab?: (tab: HubTabId) => void;
  onUploadFiles?: (files: File[], note?: string) => void;
  uploadingFiles?: boolean;
  hasUploadedDocs?: boolean;
  lastIngestResult?: ProjectIngestResult | null;
  sessionId?: string | null;
  onOpenProjects?: () => void;
  onSelectDomain?: (domain?: ScoreDomain) => void;
  onOpenApiPanel?: () => void;
  onLocateOrigin: (jurisdictionId: string) => void;
  onAskRule: (question: string) => void;
}) {
  const hasActiveResearch = activeProducts.length > 0 || routeStops.length > 0;
  const [scopeOverride, setScopeOverride] = useState<AnalyticsScope | null>(null);
  const prevHasResearchRef = useRef(hasActiveResearch);
  useEffect(() => {
    if (!prevHasResearchRef.current && hasActiveResearch) {
      setScopeOverride(null);
    }
    prevHasResearchRef.current = hasActiveResearch;
  }, [hasActiveResearch]);
  const scope: AnalyticsScope = scopeOverride ?? "active";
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
        hasUploadedDocs,
      }),
    [supplyChain, analytics, corridorForecasts, routeStops, hasUploadedDocs]
  );

  // Closed-loop consistency validation & privacy-safe gap logging (once per unique signature)
  const lastLoggedSigRef = useRef<string>("");
  useEffect(() => {
    if (!hasActiveResearch || scope !== "active") return;
    const productName = activeProducts[0]?.name || activeTopicLabel || "";
    const report = validateScorecardConsistency({
      scorecard,
      routeStops,
      productName,
      hasUploadedDocs,
      screenedSupplierCount: 0,
    });
    if (report.anomalies.length === 0 && report.missingCoverage.length === 0) return;
    if (lastLoggedSigRef.current === report.signature) return;
    lastLoggedSigRef.current = report.signature;
    fetch("/api/scorecard-anomalies", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        sessionId: sessionId ?? undefined,
        productName,
        routeStops: routeStops.map((s) => ({ id: s.id, role: s.role })),
        anomalies: report.anomalies,
        missingCoverage: report.missingCoverage,
        signature: report.signature,
      }),
    }).catch(() => {});
  }, [hasActiveResearch, scope, scorecard, routeStops, activeProducts, activeTopicLabel, hasUploadedDocs, sessionId]);

  const [deepDiveOverride, setDeepDiveOverride] = useState<boolean | null>(null);
  const showDeepDive = deepDiveOverride ?? audienceMode === "technical";
  const [evidenceTarget, setEvidenceTarget] = useState<EvidenceDrawerTarget | null>(null);

  const orderedScorecard = useMemo(() => {
    const byKey = new Map(scorecard.map((item) => [item.key, item]));
    return PILLAR_DISPLAY_ORDER.map((k) => byKey.get(k)).filter(
      (item): item is FivePillarScorecardItem => Boolean(item)
    );
  }, [scorecard]);

  const topAttentionPillar = useMemo(() => {
    const scored = orderedScorecard.filter(
      (item): item is FivePillarScorecardItem & { score: number } => item.score != null
    );
    if (scored.length === 0) {
      return orderedScorecard.find((item) => item.riskLevel === "Unscreened") ?? null;
    }
    return scored.reduce<FivePillarScorecardItem | null>(
      (lowest, item) => (!lowest || lowest.score == null || item.score < lowest.score ? item : lowest),
      null
    );
  }, [orderedScorecard]);

  const corridorChartData = useMemo(() => {
    const scoped =
      hasActiveResearch && scope === "active" && routeStops.length > 0
        ? filterCorridorsForRoute(corridorForecasts, routeStops)
        : corridorForecasts;
    const displayList = scoped.length > 0 ? scoped : corridorForecasts;
    return [...displayList]
      .sort((a, b) => b.disruptionProb30d - a.disruptionProb30d)
      .slice(0, 5)
      .map((c) => ({
        id: c.corridorId,
        name: c.corridorId
          .replace("red_sea_suez", "Red Sea / Suez")
          .replace("taiwan_strait", "Taiwan Strait")
          .replace("panama_canal", "Panama Canal")
          .replace("strait_of_hormuz", "Strait of Hormuz")
          .replace("bab_el_mandeb", "Bab el-Mandeb")
          .replace("strait_of_malacca", "Strait of Malacca"),
        isElevated: c.disruptionProb30d >= 0.4,
        disruptionPct: Math.round(c.disruptionProb30d * 100),
        baselinePct: Math.round(c.baselineRate30d * 100),
        portwatchDelta: c.portwatchTransitDeltaPct,
        forecast: c,
      }));
  }, [corridorForecasts, hasActiveResearch, scope, routeStops]);

  const verifiedFeedAlerts = useMemo(() => {
    const items: Array<{
      id: string;
      title: string;
      sourceLabel: string;
      sourceUrl?: string;
      askPrompt: string;
      statusLabel: string;
      jurisdictionId?: string;
      jurisdictionName?: string;
      dateLabel?: string | null;
      excerpt: string;
    }> = [];
    const primary = analytics;
    const allowRawFallback = scope === "global" || !hasActiveResearch;
    const backup = allowRawFallback ? rawAnalytics : null;
    const incidents = primary ? primary.incidents : backup?.incidents ?? [];
    const upcoming = primary ? primary.futureOutlook : backup?.futureOutlook ?? [];
    const rules = primary ? primary.activeRulesList : backup?.activeRulesList ?? [];

    for (const inc of incidents.slice(0, 2)) {
      items.push({
        id: `alert-inc-${inc.id}`,
        title: inc.title,
        sourceLabel: inc.sourceTitle || "Safety Recall",
        sourceUrl: inc.sourceUrl,
        askPrompt: `Explain the safety incident "${inc.title}" in ${inc.jurisdictionName} and how it affects my route.`,
        statusLabel: "Safety Recall",
        jurisdictionName: inc.jurisdictionName,
        dateLabel: inc.date,
        excerpt: inc.summary || "",
      });
    }
    for (const fut of upcoming.slice(0, 2)) {
      if (items.length >= 4) break;
      items.push({
        id: `alert-fut-${fut.id}`,
        title: fut.title,
        sourceLabel: fut.sourceTitle || "Legislative Notice",
        sourceUrl: fut.sourceUrl,
        askPrompt: `Explain upcoming notice "${fut.title}" (${fut.jurisdictionName}) in plain English.`,
        statusLabel: "Pending Proposal",
        jurisdictionName: fut.jurisdictionName,
        dateLabel: fut.timeline,
        excerpt: fut.impact || "",
      });
    }
    for (const rule of rules) {
      if (items.length >= 4) break;
      items.push({
        id: `alert-rule-${rule.id}`,
        title: `${rule.title} (${rule.jurisdictionName.split(",")[0]})`,
        sourceLabel: rule.code || "Official Rule",
        sourceUrl: rule.sourceUrl,
        askPrompt: `Explain ${rule.title} (${rule.code}) in ${rule.jurisdictionName} in plain English.`,
        statusLabel: "Active Rule",
        jurisdictionId: rule.jurisdictionId,
        jurisdictionName: rule.jurisdictionName,
        dateLabel: rule.effectiveDate,
        excerpt: `${rule.title}${rule.code ? ` (${rule.code})` : ""} — ${rule.sourceTitle}.`,
      });
    }
    return items.slice(0, 4);
  }, [analytics, rawAnalytics, scope, hasActiveResearch]);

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
      accentCls: "text-[#15368A]",
    },
    {
      id: "incidents",
      label: "Safety incidents",
      value: totals?.incidents,
      icon: AlertTriangle,
      accentCls: "text-[#E64528]",
    },
    {
      id: "upcoming",
      label: "Upcoming bills",
      value: totals?.upcoming,
      icon: CalendarClock,
      accentCls: "text-[#D97706]",
    },
    {
      id: "markets",
      label: "Reviewed markets",
      value: totals?.reviewedMarkets,
      icon: Globe,
      accentCls: "text-[#15368A]",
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

  const activeHubMeta = HUB_ITEMS.find((h) => h.id === activeHubTab) ?? HUB_ITEMS[0];

  const workspace = (
    <div
      className={`${
        audienceMode === "friendly" ? "surface-clarity " : ""
      }fixed inset-0 overflow-y-auto overscroll-contain bg-background px-4 pt-[76px] pb-44 md:pl-[calc(var(--workspace-rail-w,220px)+32px)] md:pr-8 md:pb-36 text-foreground tabular-nums [overflow-wrap:anywhere] [&_button:focus-visible]:outline-2 [&_button:focus-visible]:outline-[var(--accent)]`}
    >
      <div id="hub-overview" className="max-w-6xl mx-auto grid grid-cols-1 gap-6">
        <header className="flex flex-wrap items-end justify-between gap-4 pb-1">
          <div className="grid min-w-0 grid-cols-1 gap-2">
            <div className="inline-flex items-center gap-2 font-mono-code text-[11px] font-semibold tracking-[0.14em] uppercase text-[#15368A]">
              <span className="inline-block size-2.5 bg-[#15368A]" />
              <span>Intelligence Hub · {activeHubMeta.eyebrow}</span>
            </div>
            <h1 className="m-0 text-3xl sm:text-[38px] xl:text-[42px] leading-[1.08] font-light tracking-[-0.025em] text-[#0F172A]">
              Route risk. <strong className="font-semibold text-[#15368A]">Mapped clearly.</strong>
            </h1>
            {hasActiveResearch && scope === "active" && (
              <p className="m-0 text-[13px] font-medium text-[#5B677A]">
                {activeProducts.length > 1
                  ? activeProducts.map((p) => p.name).join(" · ")
                  : activeProducts[0]?.name || activeTopicLabel || "Active research"}
                {routeStops.length > 0 ? ` · ${routeStops.map((s) => s.id.toUpperCase()).join(" → ")}` : ""}
              </p>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            {activeHubTab === "overview" ? (
              <button
                type="button"
                onClick={() => onSelectHubTab?.("uploads")}
                className="inline-flex items-center gap-2 rounded-full border border-[#DCE3EE] bg-[#FFFFFF] px-3.5 py-2 text-xs font-medium text-[#0F172A] shadow-[0_1px_2px_rgba(15,23,42,0.04)] hover:border-[#15368A]/50 transition-colors cursor-pointer"
              >
                <span
                  aria-hidden="true"
                  className={`size-2 rounded-full ${hasUploadedDocs ? "bg-[#16A34A]" : "bg-[#94C93D]"}`}
                />
                <span>
                  {hasUploadedDocs
                    ? "Official Rules + Factory Files Verified"
                    : "Official Rules + Estimated Blueprint"}
                </span>
              </button>
            ) : (
              hasActiveResearch && (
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
              )
            )}
          </div>
        </header>

        {/* Sub-navigation pills (primarily for mobile & tablet quick switching; desktop uses expanded rail) */}
        <nav
          aria-label="Intelligence sections"
          className="flex min-w-0 flex-wrap items-center gap-1.5 md:[@container_style(--workspace-rail-w:220px)]:hidden"
        >
          {HUB_ITEMS.map((tab) => {
            const Icon = tab.icon;
            const active = activeHubTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                aria-current={active ? "page" : undefined}
                onClick={() => onSelectHubTab?.(tab.id)}
                className={`h-8 px-2.5 rounded-[7px] border text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors ${
                  active
                    ? "border-[#15368A] bg-[#15368A] text-[#FFFFFF]"
                    : "border-[#DCE3EE] bg-[#FFFFFF] text-[#5B677A] hover:border-[#15368A]/50 hover:text-[#15368A]"
                }`}
              >
                <Icon size={13} />
                <span>{tab.shortLabel}</span>
              </button>
            );
          })}
        </nav>

        {activeHubTab === "suppliers" && (
          <SuppliersView
            supplyChain={supplyChain}
            routeStops={routeStops}
            hasUploadedDocs={hasUploadedDocs}
            onOpenUploads={() => onSelectHubTab?.("uploads")}
            onAskRule={onAskRule}
            onInspectEvidence={setEvidenceTarget}
          />
        )}

        {activeHubTab === "tariffs" && (
          <TariffsView
            supplyChain={supplyChain}
            routeStops={routeStops}
            onAskRule={onAskRule}
            onInspectEvidence={setEvidenceTarget}
          />
        )}

        {activeHubTab === "rulings" && (
          <RulingsView
            analytics={analytics}
            activeProducts={activeProducts}
            onAskRule={onAskRule}
            onInspectEvidence={setEvidenceTarget}
          />
        )}

        {activeHubTab === "logistics" && (
          <LogisticsView
            routeStops={routeStops}
            onAskRule={onAskRule}
            onInspectEvidence={setEvidenceTarget}
          />
        )}

        {activeHubTab === "uploads" && (
          <UploadsView
            hasUploadedDocs={hasUploadedDocs}
            uploadingFiles={uploadingFiles}
            onUploadFiles={onUploadFiles}
            onOpenProjects={onOpenProjects}
            lastIngestResult={lastIngestResult}
            onAskRule={onAskRule}
          />
        )}

        {activeHubTab === "benchmarks" && (
          <DataBenchmarksView
            onAskRule={onAskRule}
            audienceMode={audienceMode}
            onInspectEvidence={setEvidenceTarget}
          />
        )}

        {activeHubTab === "overview" && !hasActiveResearch && scope === "active" && !selectedDomain && (
          <section
            aria-label="Start a research search"
            className="rounded-[12px] border border-[#E2E8F0] bg-[#FFFFFF] px-6 py-8 sm:px-8 sm:py-10 grid gap-5"
          >
            <div className="grid gap-2 max-w-2xl">
              <div className="inline-flex items-center gap-2 font-mono-code text-[11px] font-semibold uppercase tracking-[0.12em] text-[#15368A]">
                <MessageSquare size={13} />
                <span>Ready when you are</span>
              </div>
              <h2 className="m-0 text-xl sm:text-2xl font-semibold tracking-tight text-[#0F172A]">
                Start a search in Chat to map your route
              </h2>
              <p className="m-0 text-sm text-[#5B677A] leading-relaxed">
                Your Risk Overview, suppliers, duties, and 3D views stay empty until you tell Chat what product or trade route you want to explore — no pre-loaded sample scores or unrelated country rules.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => onAskRule("Agricultural drone moving from China to India")}
                className="h-9 px-3.5 rounded-[8px] border border-[#DCE3EE] bg-[#F8FAFC] text-xs font-medium text-[#0F172A] hover:border-[#15368A] hover:text-[#15368A] transition-colors cursor-pointer"
              >
                Agricultural drone · China → India
              </button>
              <button
                type="button"
                onClick={() => onAskRule("Solar freeze dryer shipped from Vietnam to Germany")}
                className="h-9 px-3.5 rounded-[8px] border border-[#DCE3EE] bg-[#F8FAFC] text-xs font-medium text-[#0F172A] hover:border-[#15368A] hover:text-[#15368A] transition-colors cursor-pointer"
              >
                Solar freeze dryer · Vietnam → Germany
              </button>
              <button
                type="button"
                onClick={() => setScopeOverride("global")}
                className="h-9 px-3.5 rounded-[8px] border border-transparent bg-transparent text-xs font-medium text-[#5B677A] hover:bg-[#F1F5F9] hover:text-[#0F172A] transition-colors cursor-pointer"
              >
                Browse global rule catalog
              </button>
            </div>
          </section>
        )}

        {activeHubTab === "overview" && (hasActiveResearch || scope === "global" || Boolean(selectedDomain)) && (
        <>

        {/* Active Domain Benchmark Expandable Card (only when a specific domain is chosen) */}
        {onSelectDomain && selectedDomain && activeDomainMeta && (
          <section
            aria-label="Selected regulatory domain details"
            className="rounded-lg border border-[#15368A]/30 bg-[#FFFFFF] p-3.5 sm:p-4 grid gap-3 fade-slide-in"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm font-semibold text-[#0F172A]">
                  {activeDomainMeta.fullLabel}
                </span>
                {domainFeed.data && (
                  <Badge className="max-w-full whitespace-normal border-[#DCE3EE] bg-[#F5F7FA] text-[#15368A]">
                    {domainFeed.data.data.activeRules.length} active · {domainFeed.data.data.pendingProposals.length} pending
                  </Badge>
                )}
              </div>
              <button
                type="button"
                onClick={() => onSelectDomain(undefined)}
                className="text-xs font-medium text-[#15368A] hover:underline cursor-pointer"
              >
                Clear topic filter
              </button>
            </div>
            {domainFeed.isPending ? (
              <Skeleton role="status" aria-label="Loading domain rules" className="h-24" />
            ) : domainFeed.isError ? (
              <span className="text-xs text-[#5B677A]">Domain rules unavailable</span>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                {(domainFeed.data?.data.activeRules ?? []).slice(0, 6).map((rule) => (
                  <div
                    key={rule.docId}
                    className="rounded-[8px] border border-[#DCE3EE] bg-[#FFFFFF] p-2.5 grid gap-1"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="text-xs font-semibold text-[#0F172A] leading-snug">
                        {rule.title}
                      </span>
                      <span className="font-mono-code text-[10px] px-1.5 py-0.5 rounded border border-[#15368A]/35 bg-[#EEF2F7] text-[#15368A] shrink-0">
                        {rule.jurisdictionId.toUpperCase()}
                      </span>
                    </div>
                    <p className="m-0 text-[11px] text-[#5B677A] line-clamp-2">
                      {rule.excerpt}
                    </p>
                    <div className="flex items-center justify-between gap-2 pt-0.5 text-[11px]">
                      <span className="font-mono-code text-[#5B677A]">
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
                          className="text-[#15368A] hover:underline font-medium cursor-pointer"
                        >
                          Explain
                        </button>
                        {rule.sourceUrl && (
                          <a
                            href={rule.sourceUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="text-[#15368A] hover:underline inline-flex items-center gap-0.5"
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
                    className="rounded-[8px] border border-[#DCE3EE] bg-[#FFFFFF] p-2.5 grid gap-1"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-[#0F172A]">
                        {bill.title}
                      </span>
                      <span className="font-mono-code text-[10px] font-semibold text-[#0F172A] shrink-0 border-l-2 border-[#D97706] pl-1.5">
                        PENDING BILL
                      </span>
                    </div>
                    <p className="m-0 text-[11px] text-[#5B677A] line-clamp-2">
                      {bill.excerpt}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </section>
        )}
        {/* Above-the-Fold 5-Pillar Swiss Cards */}
        <section aria-label="5-Pillar Risk Scorecard" className="grid min-w-0 grid-cols-1">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5 has-[button[aria-expanded=true]]:items-start">
            {orderedScorecard.map((pillar, idx) => (
              <PillarRow
                key={pillar.key}
                pillar={pillar}
                indexNum={idx + 1}
                audienceMode={audienceMode}
                onInspect={(p) => setEvidenceTarget({ kind: "pillar", pillar: p })}
              />
            ))}
          </div>
        </section>

        {/* Above-the-Fold 2-Column Split: 30-Day Corridor Forecast + Active Alerts & Verified Sources */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <section className="min-w-0 rounded-[10px] border border-[#E2E8F0] bg-[#FFFFFF] p-6 flex flex-col gap-5">
            <div className="flex items-center justify-between gap-2">
              <h2 className="m-0 text-[15px] font-semibold tracking-tight text-[#0F172A]">
                30-Day Corridor Disruption Forecast
              </h2>
              <Tooltip>
                <TooltipTrigger asChild>
                  <button
                    type="button"
                    aria-label="Forecast sources"
                    className="cursor-help text-[#94A3B8] hover:text-[#15368A] transition-colors"
                  >
                    <Info size={14} />
                  </button>
                </TooltipTrigger>
                <TooltipContent
                  className={`${
                    audienceMode === "friendly" ? "surface-clarity " : ""
                  }max-w-64 border-border bg-popover text-xs text-popover-foreground`}
                >
                  Walk-forward probabilistic estimates from GDELT news sentiment and IMF PortWatch shipping flow.
                </TooltipContent>
              </Tooltip>
            </div>

            {corridorForecastsQuery.isPending ? (
              <Skeleton role="status" aria-label="Loading corridor forecasts" className="h-[192px]" />
            ) : corridorChartData.length === 0 ? (
              <p className="m-0 text-sm text-[#5B677A]">Corridor forecasts unavailable</p>
            ) : (
              <div className="relative grid gap-2 py-1">
                {corridorChartData.map((c) => (
                  <Tooltip key={c.id}>
                    <TooltipTrigger asChild>
                      <button
                        type="button"
                        onClick={() =>
                          setEvidenceTarget({ kind: "corridor", forecast: c.forecast })
                        }
                        className="group w-full rounded-[8px] px-2 py-2 -mx-2 hover:bg-[#F5F7FA] grid grid-cols-[minmax(112px,136px)_1fr_54px] items-center gap-3 text-[13px] text-left cursor-pointer transition-colors"
                      >
                        <span className="truncate font-medium text-[#1E293B] group-hover:text-[#15368A]">
                          {c.name}
                        </span>
                        <div className="relative h-6 flex items-center">
                          <div
                            aria-hidden="true"
                            className="pointer-events-none absolute inset-0 border-l border-[#E2E8F0]"
                            style={{
                              backgroundImage:
                                "repeating-linear-gradient(to right, transparent 0, transparent calc(20% - 1px), #EEF2F7 calc(20% - 1px), #EEF2F7 20%)",
                            }}
                          />
                          <div
                            className={`relative z-10 h-3.5 rounded-r-[4px] transition-all ${
                              c.isElevated ? "bg-[#E53935]" : "bg-[#15368A]"
                            }`}
                            style={{ width: `${Math.min(100, Math.max(6, c.disruptionPct))}%` }}
                          />
                        </div>
                        <span
                          className={`inline-flex items-center justify-end gap-0.5 font-semibold tabular-nums ${
                            c.isElevated ? "text-[#E53935]" : "text-[#15368A]"
                          }`}
                        >
                          <span>{c.disruptionPct}%</span>
                          <ArrowUpRight size={11} className="opacity-60 group-hover:opacity-100 shrink-0" />
                        </span>
                      </button>
                    </TooltipTrigger>
                    <TooltipContent
                      className={`${
                        audienceMode === "friendly" ? "surface-clarity " : ""
                      }border-border bg-popover text-xs text-popover-foreground shadow-md`}
                    >
                      <strong>{c.name}</strong>: {c.disruptionPct}% 30-day risk · {c.baselinePct}% historical baseline
                      {c.portwatchDelta != null && ` · ${c.portwatchDelta > 0 ? "+" : ""}${c.portwatchDelta}% ship traffic`}
                      <span className="block text-[10.5px] text-muted-foreground mt-0.5">
                        Click for breakdown &amp; official sources
                      </span>
                    </TooltipContent>
                  </Tooltip>
                ))}
              </div>
            )}
          </section>

          <section className="min-w-0 rounded-[10px] border border-[#E2E8F0] bg-[#FFFFFF] p-6 flex flex-col gap-3">
            <h2 className="m-0 text-[15px] font-semibold tracking-tight text-[#0F172A]">
              Active Alerts &amp; Verified Sources
            </h2>

            {verifiedFeedAlerts.length === 0 ? (
              <p className="m-0 py-6 text-sm text-[#5B677A]">
                No live alerts loaded for this market yet.
              </p>
            ) : (
              <div className="grid divide-y divide-[#EEF2F6]">
                {verifiedFeedAlerts.map((item, idx) => (
                  <div
                    key={item.id}
                    onClick={() =>
                      setEvidenceTarget({
                        kind: "ruling",
                        item: {
                          title: item.title,
                          jurisdictionId: item.jurisdictionId,
                          jurisdictionName: item.jurisdictionName,
                          statusLabel: item.statusLabel,
                          dateLabel: item.dateLabel,
                          excerpt: item.excerpt,
                          sourceUrl: item.sourceUrl,
                          sourceLabel: item.sourceLabel,
                          askPrompt: item.askPrompt,
                        },
                      })
                    }
                    className="py-3 first:pt-1 last:pb-0 flex items-center justify-between gap-3 min-w-0 cursor-pointer group hover:bg-[#F8FAFC] -mx-2 px-2 rounded-[7px] transition-colors"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="font-mono-code text-xs text-[#94A3B8] shrink-0">
                        {String(idx + 1).padStart(2, "0")}
                      </span>
                      <span className="text-[13px] font-medium text-[#0F172A] group-hover:text-[#15368A] truncate transition-colors">
                        {item.title}
                      </span>
                    </div>

                    {item.sourceUrl ? (
                      <a
                        href={item.sourceUrl}
                        target="_blank"
                        rel="noreferrer"
                        onClick={(e) => e.stopPropagation()}
                        className="shrink-0 whitespace-nowrap rounded-full border border-[#DCE3EE] bg-[#F8FAFC] hover:border-[#15368A] px-3 py-1 text-[11px] font-medium text-[#0F172A] hover:text-[#15368A] inline-flex items-center gap-1 transition-colors"
                      >
                        <span className="max-w-[130px] truncate">{item.sourceLabel}</span>
                        <ArrowUpRight size={11} className="shrink-0 text-[#5B677A]" />
                      </a>
                    ) : (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setEvidenceTarget({
                            kind: "ruling",
                            item: {
                              title: item.title,
                              jurisdictionName: item.jurisdictionName,
                              statusLabel: item.statusLabel,
                              dateLabel: item.dateLabel,
                              excerpt: item.excerpt,
                              sourceUrl: item.sourceUrl,
                              sourceLabel: item.sourceLabel,
                              askPrompt: item.askPrompt,
                            },
                          });
                        }}
                        className="shrink-0 whitespace-nowrap rounded-full border border-[#DCE3EE] bg-[#F8FAFC] hover:border-[#15368A] px-3 py-1 text-[11px] font-medium text-[#0F172A] hover:text-[#15368A] inline-flex items-center gap-1 cursor-pointer transition-colors"
                      >
                        <span className="max-w-[130px] truncate">{item.sourceLabel}</span>
                        <ArrowUpRight size={11} className="shrink-0 text-[#5B677A]" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>

        {/* Friendly-Mode Plain-English Summary Callout */}
        {audienceMode === "friendly" && topAttentionPillar && (
          <section className="rounded-[10px] border border-[#15368A]/20 border-l-[3px] border-l-[#15368A] bg-[#FFFFFF] px-5 py-4 flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0 grid gap-1">
              <div className="text-xs font-semibold uppercase tracking-[0.08em] text-[#15368A]">
                Plain-English Bottom Line
              </div>
              <p className="m-0 text-sm text-[#0F172A] leading-relaxed">
                <strong>{topAttentionPillar.label}</strong> needs the closest look right now:{" "}
                <span className="text-[#5B677A]">{topAttentionPillar.headline}</span>
              </p>
            </div>
            <button
              type="button"
              onClick={() =>
                onAskRule(
                  `Give me a simple plain-English action plan for "${topAttentionPillar.label}" on my current project.`
                )
              }
              className="shrink-0 px-3 py-1.5 rounded-[7px] border border-[#15368A] bg-[#15368A] text-[#FFFFFF] hover:bg-[#0F296B] text-xs font-semibold cursor-pointer"
            >
              Explain in Chat
            </button>
          </section>
        )}

        {/* Below-the-Fold Utility Strip + Deep Dive Analytics */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-[#DCE3EE]">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-semibold uppercase tracking-[0.1em] text-[#5B677A]">
              Deep-Dive Breakdown
            </span>
            <Badge className="border-[#DCE3EE] bg-[#FFFFFF] font-mono-code text-[#15368A]">
              {(() => {
                const scored = scorecard.filter((i): i is FivePillarScorecardItem & { score: number } => i.score != null);
                if (scored.length === 0) return "Avg —";
                const avg = Math.round(scored.reduce((sum, item) => sum + item.score, 0) / scored.length);
                return `Avg ${avg}/100 (${scored.length}/5)`;
              })()}
            </Badge>
            <button
              type="button"
              onClick={() => setDeepDiveOverride((prev) => !(prev ?? audienceMode === "technical"))}
              className="px-2.5 py-1 rounded-[7px] border border-[#DCE3EE] bg-[#FFFFFF] hover:border-[#15368A] text-xs font-medium text-[#15368A] cursor-pointer"
            >
              {showDeepDive ? "Hide detailed charts" : "Show detailed charts & scores"}
            </button>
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
                  className="h-10 w-auto max-w-full cursor-pointer gap-2 rounded-lg border-border bg-card px-3 text-xs font-semibold text-foreground tabular-nums"
                >
                  <span className="shrink-0 font-medium text-muted-foreground">Topic</span>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent
                  collisionPadding={12}
                  onKeyDown={(event) => event.stopPropagation()}
                  className={`${
                    audienceMode === "friendly" ? "surface-clarity " : ""
                  }z-[200] [&_[role=option]:focus]:text-[var(--accent)] border-border bg-popover text-popover-foreground tabular-nums shadow-xl [&_[role=option]]:cursor-pointer [&_[role=option]]:text-xs [&_[role=option]:focus]:bg-secondary [&_[data-state=checked]]:text-[var(--accent)]`}
                >
                  <SelectItem value="all">All {SCORE_DOMAIN_META.length} Domains</SelectItem>
                  {SCORE_DOMAIN_META.map((domain) => (
                    <SelectItem key={domain.id} value={domain.id}>{domain.shortLabel}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          </div>
        </div>

        {showDeepDive && (
        <>
        <section className={`${overviewCard} grid-rows-[auto_1fr]`}>
          <div className="grid gap-0.5">
            <h2 className="m-0 text-base font-semibold tracking-tight">Regulatory readiness</h2>
            <span className="text-xs text-[#5B677A]">Readiness by pillar, scored out of 100</span>
          </div>
          <div className={`${chartFrame} grid grid-cols-1 place-items-center`}>
            <ChartContainer config={radarConfig} className="aspect-auto h-[250px] w-full min-w-0 lg:h-[300px]">
              <RadarChart data={scorecard} outerRadius="64%">
                <PolarGrid stroke="#DCE3EE" />
                <PolarAngleAxis dataKey="shortLabel" tick={{ fill: "#5B677A", fontSize: 11 }} />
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
        </section>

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
                className={`group min-w-0 text-left rounded-lg border p-3 sm:p-4 flex flex-col justify-between gap-3 cursor-pointer transition-colors disabled:cursor-default ${
                  isOpen
                    ? "border-[#15368A] bg-[#F5F7FA]"
                    : "border-[#DCE3EE] bg-[#FFFFFF] enabled:hover:border-[#15368A]/50 enabled:hover:bg-[#F5F7FA]"
                }`}
              >
                <span className="inline-flex gap-2 items-center text-xs sm:text-sm font-medium text-[#0F172A]">
                  <Icon aria-hidden size={16} className={`shrink-0 ${accentCls}`} />
                  {label}
                </span>
                <span className="w-full flex items-center justify-between gap-1">
                  <span className="tabular-nums text-2xl sm:text-3xl font-semibold tracking-tight text-[#0F172A]">
                    {value?.toLocaleString() ?? "—"}
                  </span>
                  {value != null && <ChevronDown aria-hidden size={16} className={`text-[#15368A] motion-safe:transition-transform ${isOpen ? "rotate-180" : ""}`} />}
                </span>
              </button>
            );
          })}
        </div>

        {/* Interactive Drill-Down Panel for Clicked KPI Card */}
        {totals && activeDrill !== "none" && (
          <section className={`${overviewCard} fade-slide-in`}>
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                {activeDrill === "rules" && (
                  <ShieldCheck size={15} className="text-[#15368A]" />
                )}
                {activeDrill === "incidents" && (
                  <AlertTriangle size={15} className="text-[#E64528]" />
                )}
                {activeDrill === "upcoming" && (
                  <CalendarClock size={15} className="text-[#D97706]" />
                )}
                {activeDrill === "markets" && (
                  <Globe size={15} className="text-[#15368A]" />
                )}
                <h2 className="text-base font-semibold tracking-tight text-[#0F172A] m-0">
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
                className="h-7 w-7 rounded-[6px] border border-[#DCE3EE] bg-[#FFFFFF] text-[#5B677A] hover:text-[#0F172A] flex items-center justify-center cursor-pointer"
              >
                <X size={13} />
              </button>
            </div>

            {activeDrill === "rules" && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2 max-h-[42vh] overflow-y-auto pr-1">
                {(analytics?.activeRulesList ?? []).map((rule) => (
                  <div
                    key={rule.id}
                    className="rounded-[8px] border border-[#DCE3EE] bg-[#FFFFFF] p-3 grid gap-1.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="text-xs font-semibold text-[#0F172A] leading-snug">
                        {rule.title}
                      </span>
                      <span className="font-mono-code text-[11px] max-w-[45%] px-1.5 py-0.5 rounded-[5px] border border-[#15368A]/35 bg-[#EEF2F7] text-[#15368A] shrink-0">
                        {rule.code}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#5B677A]">
                      <span>{rule.jurisdictionName}</span>
                      <div className="flex items-center gap-2.5 shrink-0">
                        <button
                          type="button"
                          onClick={() =>
                            onAskRule(
                              `Explain ${rule.title} (${rule.code}) in ${rule.jurisdictionName} in plain English`
                            )
                          }
                          className="inline-flex items-center gap-1 text-[#15368A] hover:underline font-medium cursor-pointer"
                        >
                          <MessageSquare size={11} />
                          <span>Explain</span>
                        </button>
                        <a
                          href={rule.sourceUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-[#15368A] hover:underline"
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
                  <div className="text-xs text-[#5B677A]">{totals ? "None active" : "Incident data unavailable"}</div>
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
                  <div className="text-xs text-[#5B677A]">{totals ? "None tracked" : "Legislation data unavailable"}</div>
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
                    className="rounded-[8px] border border-[#DCE3EE] bg-[#FFFFFF] hover:border-[#15368A]/55 p-2.5 text-left grid grid-cols-1 gap-1 cursor-pointer transition-colors"
                  >
                    <div className="flex items-center justify-between gap-1.5">
                      <span className="text-xs font-semibold text-[#0F172A] truncate">
                        {loc.name.split(",")[0]}
                      </span>
                      <span className="font-mono-code text-[11px] text-[#15368A] shrink-0">
                        {loc.code}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 font-mono-code text-[11px] text-[#5B677A]">
                      <span>{loc.totalRules} rules</span>
                      <span>{loc.incidentsCount} alerts</span>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </section>
        )}

        {/* Regulatory history and outlook */}
        {historyTimeline.length > 0 && (
          <section className={overviewCard}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <TrendingUp size={15} className="text-[#15368A]" />
                <h2 className="text-base font-semibold tracking-tight text-[#0F172A] m-0">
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
              <span className="text-xs text-[#5B677A] mr-1">Milestones</span>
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
                        ? "border-[#15368A] bg-[#EEF2F7] text-[#15368A]"
                        : pt.isForecast
                        ? "border-[#D97706]/40 bg-[#D97706]/5 text-[#0F172A] hover:border-[#D97706]"
                        : "border-[#DCE3EE] bg-[#FFFFFF] text-[#5B677A] hover:border-[#15368A]/55"
                    }`}
                  >
                    <span>{pt.year}{pt.isForecast ? " forecast" : ""}</span>
                    <span className="text-[11px] opacity-75">({count})</span>
                  </button>
                );
              })}
            </div>

            {activeYearBucket && (
              <div className="rounded-[9px] border border-[#15368A]/30 bg-[#FFFFFF] p-3 grid gap-2 fade-slide-in">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[#0F172A]">
                    {activeYearBucket.isForecast
                      ? `${activeYearBucket.year} Scheduled & Forecast Milestones (${activeYearBucket.events.length})`
                      : `${activeYearBucket.year} Enforcement Milestones (${activeYearBucket.events.length})`}
                  </span>
                  <button
                    type="button"
                    onClick={() => setSelectedYear(null)}
                    className="text-xs text-[#5B677A] hover:text-[#0F172A] cursor-pointer"
                  >
                    Close
                  </button>
                </div>

                {activeYearBucket.events.length === 0 ? (
                  <div className="text-xs text-[#5B677A]">None recorded</div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2 max-h-[30vh] overflow-y-auto pr-1">
                    {activeYearBucket.events.map((ev) => (
                      <div
                        key={ev.id}
                        className="rounded-[8px] border border-[#DCE3EE] bg-[#FFFFFF] p-2.5 grid gap-1"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <span className="text-xs font-semibold text-[#0F172A] leading-snug">
                            {ev.title}
                          </span>
                          <span
                            className={`font-mono-code text-[11px] max-w-[45%] px-1.5 py-0.5 rounded-[4px] border shrink-0 ${
                              ev.kind === "incident"
                                ? "border-[#E64528]/45 bg-[#E64528]/5 text-[#0F172A]"
                                : ev.kind === "upcoming"
                                ? "border-[#D97706]/45 bg-[#D97706]/5 text-[#0F172A]"
                                : "border-[#15368A]/35 bg-[#EEF2F7] text-[#15368A]"
                            }`}
                          >
                            {ev.code}
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#5B677A]">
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
                              className="inline-flex items-center gap-1 text-[#15368A] hover:underline font-medium cursor-pointer"
                            >
                              <MessageSquare size={10} />
                              <span>Explain</span>
                            </button>
                            {ev.sourceUrl && (
                              <a
                                href={ev.sourceUrl}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex items-center gap-1 text-[#15368A] hover:underline"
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
          <section className={overviewCard}>
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-semibold tracking-tight text-[#0F172A] m-0">
                Assembly hub comparison
              </h2>
              {(activeProducts[0]?.name || supplyChain?.productCategory) && (
                <span className="text-xs text-[#15368A] text-right">
                  {activeProducts[0]?.name || supplyChain?.productCategory}
                </span>
              )}
            </div>

            {hubChart.length === 0 && (
              <div className="rounded-xl border border-dashed border-[#DCE3EE] bg-[#F5F7FA] px-5 py-9 text-center">
                <MapPin aria-hidden size={24} className="text-[#15368A] mx-auto mb-3" />
                <p className="m-0 text-sm text-[#5B677A]">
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
                  className="grid grid-cols-1 gap-1.5 rounded-lg border border-[#DCE3EE] bg-[#FFFFFF] p-2.5"
                >
                  <button
                    type="button"
                    onClick={() => onLocateOrigin(h.jurisdictionId)}
                    className="grid cursor-pointer grid-cols-1 gap-1.5 rounded-md p-1 text-left text-xs hover:bg-[#EEF2F7]"
                  >
                    <span className="flex items-center justify-between gap-2 font-semibold">
                      {h.name}
                      <MapPin size={14} className="shrink-0 text-[#15368A]" />
                    </span>
                    <span className="text-[#5B677A]">
                      {h.overallScore}/100 · ~{h.estimatedTariffPct}% duty · ~{h.transitDaysToDestination ?? h.transitDaysToUs}d to {h.destinationName ?? "market"}
                    </span>
                    <ScoreTrack
                      score={h.overallScore}
                      tone={h.overallScore >= 80 ? pillarTones.Low : h.overallScore >= 65 ? pillarTones.Watch : pillarTones.Elevated}
                    />
                  </button>
                  {(h.legalNotes || h.esgNotes || h.geopoliticalNotes) && (
                    <div className="text-[11px] text-[#5B677A] grid gap-0.5 leading-snug px-1">
                      {h.legalNotes && <div><b className="text-[#0F172A]">Legal:</b> {h.legalNotes}</div>}
                      {h.esgNotes && <div><b className="text-[#0F172A]">ESG:</b> {h.esgNotes}</div>}
                      {h.geopoliticalNotes && <div><b className="text-[#0F172A]">Geopolitics:</b> {h.geopoliticalNotes}</div>}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </section>

          <section className={overviewCard}>
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-semibold tracking-tight text-[#0F172A] m-0">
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
                  className="text-xs font-medium text-[#15368A] hover:underline cursor-pointer"
                >
                  Clear filter
                </button>
              )}
            </div>

            {totals ? (
              <div className="grid grid-cols-3 gap-1 rounded-xl border border-[#DCE3EE] bg-[#F5F7FA] p-1">
                {kpiCards.map(({ id, label, value, accentCls }) => {
                  if (id === "markets") return null;
                  return (
                    <button
                      key={id}
                      type="button"
                      aria-pressed={densityView === id}
                      onClick={() => setDensityView((previous) => previous === id ? "none" : id)}
                      className="cursor-pointer rounded-lg py-2 px-1 text-xs text-muted-foreground hover:bg-card aria-pressed:bg-secondary aria-pressed:text-[var(--accent)] aria-pressed:ring-1 aria-pressed:ring-[var(--line-strong)]"
                    >
                      {label}
                      <span className={`block text-lg font-semibold tabular-nums ${accentCls}`}>{value}</span>
                    </button>
                  );
                })}
              </div>
            ) : <p className="m-0 text-sm text-[#5B677A]">Coverage data unavailable</p>}

            {regionChart.length > 0 && (
              <div className="grid grid-cols-1 gap-2">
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
                              fill="var(--color-rules)"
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
                            ? "border-[#15368A] bg-[#EEF2F7] text-[#15368A]"
                            : "border-[#DCE3EE] bg-[#FFFFFF] text-[#5B677A] hover:border-[#15368A]/45"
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
                          ? "border-[#15368A] bg-[#EEF2F7]"
                          : "border-[#DCE3EE] bg-[#FFFFFF] hover:border-[#15368A]/50"
                      }`}
                    >
                      <div className="text-xs text-[#5B677A]">
                        {c.category}
                      </div>
                      <div
                        className={`mt-0.5 font-mono-code text-sm font-semibold ${
                          isSel ? "text-[#15368A]" : "text-[#0F172A]"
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
              <div className="rounded-[9px] border border-[#15368A]/30 bg-[#FFFFFF] p-3 grid gap-2 fade-slide-in">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[#0F172A]">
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
                    className="text-xs text-[#5B677A] hover:text-[#0F172A] cursor-pointer"
                  >
                    Hide
                  </button>
                </div>

                {densityView === "rules" && (
                  <div className="grid grid-cols-1 gap-1.5 max-h-[240px] overflow-y-auto pr-1">
                    {filteredDensityRules.length === 0 ? (
                      <div className="text-xs text-[#5B677A]">None matching</div>
                    ) : (
                      filteredDensityRules.map((rule) => (
                        <div
                          key={rule.id}
                          className="rounded-[7px] border border-[#DCE3EE] bg-[#FFFFFF] px-2.5 py-2 grid gap-1"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <span className="text-xs font-semibold text-[#0F172A] leading-snug">
                              {rule.title}
                            </span>
                            <span className="font-mono-code text-[11px] max-w-[45%] px-1.5 py-0.5 rounded-[4px] border border-[#15368A]/35 bg-[#EEF2F7] text-[#15368A] shrink-0">
                              {rule.code}
                            </span>
                          </div>
                          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#5B677A]">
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
                                    className="inline-flex items-center gap-0.5 text-[#15368A] hover:underline cursor-pointer"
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
                                className="inline-flex items-center gap-0.5 text-[#15368A] hover:underline font-medium cursor-pointer"
                              >
                                <MessageSquare size={10} />
                                <span>Explain</span>
                              </button>
                              <a
                                href={rule.sourceUrl}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex items-center gap-0.5 text-[#15368A] hover:underline"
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
                  <div className="grid grid-cols-1 gap-1.5 max-h-[260px] overflow-y-auto pr-1">
                    {(analytics?.incidents ?? []).length === 0 ? (
                      <div className="text-xs text-[#5B677A]">{totals ? "None active" : "Incident data unavailable"}</div>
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
                  <div className="grid grid-cols-1 gap-1.5 max-h-[260px] overflow-y-auto pr-1">
                    {(analytics?.futureOutlook ?? []).length === 0 ? (
                      <div className="text-xs text-[#5B677A]">{totals ? "None tracked" : "Legislation data unavailable"}</div>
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
          <section className={overviewCard}>
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <History size={15} className="text-[#15368A]" />
                <h2 className="text-base font-semibold tracking-tight text-[#0F172A] m-0">
                  Saved research activity
                </h2>
              </div>
              <span className="font-mono-code text-xs text-[#5B677A]">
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
          <section className={overviewCard}>
            <h3 className="text-base font-semibold tracking-tight text-[#0F172A] m-0 flex items-center gap-2">
              <AlertTriangle size={14} className="text-[#E64528]" />
              <span>Safety incidents</span>
            </h3>
            {(analytics?.incidents ?? []).length === 0 ? (
              <div className="rounded-[9px] border border-dashed border-[#DCE3EE] bg-[#F5F7FA] px-3.5 py-4 grid gap-2 text-xs text-[#5B677A]">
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
                    className="justify-self-start text-[#15368A] hover:underline font-semibold cursor-pointer"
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

          <section className={overviewCard}>
            <h3 className="text-base font-semibold tracking-tight text-[#0F172A] m-0 flex items-center gap-2">
              <CalendarClock size={14} className="text-[#D97706]" />
              <span>Upcoming legislation &amp; outlook</span>
            </h3>
            {(analytics?.futureOutlook ?? []).length === 0 ? (
              <div className="text-xs text-[#5B677A]">{totals ? "None tracked" : "Legislation data unavailable"}</div>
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
        </>
        )}
        </>
        )}
      </div>

      <Dialog.Root open={readerKey !== null} onOpenChange={(open) => { if (!open) setReaderKey(null); }}>
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-[150] bg-[#0F172A]/35 backdrop-blur-sm" />
          <Dialog.Content
            aria-describedby={undefined}
            onKeyDown={(event) => event.stopPropagation()}
            onCloseAutoFocus={(event) => {
              event.preventDefault();
              readerTrigger.current?.focus();
            }}
            className={`${
              audienceMode === "friendly" ? "surface-clarity " : ""
            }fixed text-popover-foreground tabular-nums [overflow-wrap:anywhere] z-[151] top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[95vw] max-w-3xl max-h-[84dvh] rounded-lg border border-border bg-popover shadow-2xl flex flex-col overflow-hidden`}
          >
            <header className="px-4 py-3 border-b border-[#DCE3EE] bg-[#FFFFFF] flex flex-wrap items-center justify-between gap-3 shrink-0">
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="h-8 w-8 rounded-[8px] border border-[#15368A]/35 bg-[#EEF2F7] text-[#15368A] flex items-center justify-center shrink-0">
                  <BookOpen size={15} />
                </span>
                <div className="min-w-0">
                  <Dialog.Title className="text-sm font-semibold text-[#0F172A] leading-snug m-0">
                    {readerData?.feedTitle ?? "Official Source Feed"}
                  </Dialog.Title>
                  <span className="text-xs text-[#5B677A]">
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
                    className="h-8 px-2.5 rounded-[7px] border border-[#15368A]/40 bg-[#F5F7FA] text-[#15368A] hover:border-[#15368A] text-xs font-semibold inline-flex items-center gap-1"
                  >
                    <span>Official portal</span>
                    <ExternalLink size={11} />
                  </a>
                )}
                <button
                  type="button"
                  onClick={() => setReaderKey(null)}
                  className="h-8 px-2.5 rounded-[7px] border border-[#DCE3EE] bg-[#FFFFFF] text-[#5B677A] hover:text-[#E64528] hover:border-[#E64528]/50 text-xs font-medium inline-flex items-center gap-1 cursor-pointer"
                >
                  <X size={13} />
                  <span>Close</span>
                </button>
              </div>
            </header>

            <div className="min-h-0 flex-1 overflow-y-auto bg-[#F5F7FA] p-3 sm:p-4 grid grid-cols-1 gap-3 content-start">
              {feed.isPending ? (
                <Skeleton role="status" aria-label="Loading official notices" className="h-32" />
              ) : (readerData?.items ?? []).length === 0 ? (
                <div className="rounded-[9px] border border-[#DCE3EE] bg-[#FFFFFF] p-4 text-xs text-[#5B677A]">
                  {feed.isError ? (
                    <button type="button" className="cursor-pointer text-[#15368A] underline underline-offset-4" onClick={() => void feed.refetch()}>
                      Feed unavailable. Try again
                    </button>
                  ) : "No notices available"}
                </div>
              ) : (
                (readerData?.items ?? []).map((doc) => (
                  <article
                    key={doc.id}
                    className="rounded-[10px] border border-[#DCE3EE] bg-[#FFFFFF] p-4 grid gap-2.5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-mono-code text-[11px] font-semibold px-2 py-0.5 rounded-[5px] border border-[#15368A]/40 bg-[#EEF2F7] text-[#15368A]">
                          {doc.docType}
                        </span>
                        <span className="font-mono-code text-xs text-[#5B677A]">
                          {doc.publishedDate}
                        </span>
                      </div>
                      <span className="text-xs font-medium text-[#15368A]">
                        {doc.agency}
                      </span>
                    </div>

                    <h3 className="text-sm font-semibold text-[#0F172A] leading-snug m-0">
                      {doc.title}
                    </h3>

                    {doc.summary && (
                      <p className="m-0 text-xs text-[#5B677A] leading-relaxed">
                        {doc.summary}
                      </p>
                    )}

                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <a
                        href={doc.webUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="px-2.5 py-1.5 rounded-[7px] border border-[#15368A]/45 bg-[#F5F7FA] text-[#15368A] hover:border-[#15368A] text-xs font-semibold inline-flex items-center gap-1"
                      >
                        <span>Official page</span>
                        <ExternalLink size={11} />
                      </a>
                      {doc.pdfUrl && (
                        <a
                          href={doc.pdfUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="px-2.5 py-1.5 rounded-[7px] border border-[#DCE3EE] bg-[#FFFFFF] text-[#0F172A] hover:border-[#15368A] text-xs font-semibold inline-flex items-center gap-1"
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
                        className="px-2.5 py-1.5 rounded-[7px] border border-[#15368A] bg-[#15368A] text-[#FFFFFF] hover:bg-[#15368A]/90 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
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

      <EvidenceDrawer
        target={evidenceTarget}
        audienceMode={audienceMode}
        analytics={analytics}
        supplyChain={supplyChain}
        routeStops={routeStops}
        corridorForecasts={corridorForecasts}
        onClose={() => setEvidenceTarget(null)}
        onSelectHubTab={onSelectHubTab}
        onAskRule={onAskRule}
      />
    </div>
  );

  return <TooltipProvider delayDuration={250}>{workspace}</TooltipProvider>;
}
