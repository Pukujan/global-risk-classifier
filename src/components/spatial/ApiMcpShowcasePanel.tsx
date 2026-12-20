import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  AlertTriangle,
  ChartNoAxesCombined,
  Check,
  Code2,
  Copy,
  ExternalLink,
  Info,
  Layers,
  Scale,
  Search,
  ShieldAlert,
  Terminal,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import { Skeleton } from "@/components/ui/skeleton";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { SCORE_DOMAIN_META } from "../../routeUtils.js";
import type {
  ApiEnvelope,
  CorridorDisruptionForecast,
  DatasetManifest,
  EffectiveLaneTariff,
  EntityScreeningHit,
  RiskPillarMeasure,
  ScoreDomain,
  V1RegulationsSearchResponse,
  V1RouteEvaluateResponse,
} from "../../../server/dataModel.js";
import type { ProductSpec, RouteStop } from "../../../server/types.js";

type ShowcaseTab = "evaluate" | "regulations" | "tariffs_csl" | "forecast" | "mcp";

const CORRIDORS = [
  ["red_sea_suez", "Red Sea / Suez"],
  ["taiwan_strait", "Taiwan Strait"],
  ["panama_canal", "Panama Canal"],
  ["strait_of_hormuz", "Strait of Hormuz"],
  ["bab_el_mandeb", "Bab el-Mandeb"],
  ["strait_of_malacca", "Strait of Malacca"],
] as const;

const DATASET_NAMES: Record<DatasetManifest["dataset"], string> = {
  "grc-regulatory-inventory": "Regulations",
  "grc-feed-observations": "Source reports",
  "grc-sanctions-csl": "US screening list",
  "grc-sanctions-eu-fsf": "EU sanctions",
  "grc-sanctions-uk-fcdo": "UK sanctions",
  "grc-sanctions-dhs-uflpa": "US forced labor list",
  "grc-sanctions-gleif": "GLEIF ownership",
  "grc-tariffs-usitc": "US tariffs",
  "grc-tariffs-us-ch99-overlays": "US Chapter 99 duties",
  "grc-tariffs-uk-v2": "UK tariffs",
  "grc-tariffs-eu-taric": "EU tariffs",
  "grc-tariffs-in-cbic": "India tariffs",
  "grc-corridors-advisories": "Shipping advisories",
  "grc-corridors-gdelt-90d": "GDELT news",
  "grc-corridors-portwatch-nc": "IMF PortWatch",
};

const COMPLETENESS = {
  verified_full: ["Verified Full", "border-[#00F59B]/35 bg-[#00F59B]/10 text-[#00F59B]"],
  partial_sample: ["Partial Sample", "border-[#F59E0B]/40 bg-[#F59E0B]/10 text-[#FDE68A]"],
  stale: ["Stale", "border-[#F87171]/40 bg-[#F87171]/10 text-[#FECACA]"],
  unverified: ["Unverified", "border-dashed border-[#94C5E8]/45 text-[#C2D6E6]"],
} as const;

function LoadingResult({ label }: { label: string }) {
  return (
    <div role="status" aria-label={label} className="grid gap-2 py-1">
      <Skeleton className="h-4 w-2/3 bg-[#94C5E8]/12" />
      <Skeleton className="h-4 w-full bg-[#94C5E8]/12" />
    </div>
  );
}

function CopyButton({ label, hint, copied, onCopy }: {
  label: string;
  hint: string;
  copied: boolean;
  onCopy: () => void;
}) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          type="button"
          aria-label={hint}
          onClick={onCopy}
          className="inline-flex min-h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-md border border-[#94C5E8]/20 bg-[#0D1924] px-2 text-[11px] font-semibold text-[#EBF4FA] hover:border-[#00F59B]/60"
        >
          {copied ? <Check size={13} className="text-[#00F59B]" /> : <Copy size={13} />}
          <span aria-live="polite">{copied ? "Copied" : label}</span>
        </button>
      </TooltipTrigger>
      <TooltipContent collisionPadding={12} className="border-[#94C5E8]/16 bg-[#0D1924] text-xs">
        {hint}
      </TooltipContent>
    </Tooltip>
  );
}

function DatasetRow({ manifest }: { manifest: DatasetManifest }) {
  const [label, colors] = COMPLETENESS[manifest.completenessStatus];
  return (
    <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 border-t border-[#94C5E8]/10 py-1.5 text-[11px]">
      <div className="flex flex-wrap items-baseline gap-x-2">
        <span className="mr-auto font-medium text-[#EBF4FA]">{DATASET_NAMES[manifest.dataset]}</span>
        <time dateTime={manifest.syncedAt} title={manifest.syncedAt} className="text-[#90A8BC]">
          {manifest.syncedAt.slice(0, 10)}
        </time>
        <span className="text-[#C2D6E6]">
          {manifest.rowCount.toLocaleString()} {manifest.rowCount === 1 ? "row" : "rows"}
        </span>
      </div>
      <Badge className={`w-24 justify-center bg-transparent text-[10px] font-semibold ${colors}`}>
        {label}
      </Badge>
    </div>
  );
}

const probability = new Intl.NumberFormat("en", { style: "percent", maximumFractionDigits: 1 });

function describeDriver(driver: string) {
  if (driver.startsWith("GDELT 7d media volume surge")) return "News coverage rose sharply over the past week.";
  if (driver.startsWith("Negative media tone")) return "News reports have become unusually negative.";
  if (driver.startsWith("IMF PortWatch transit contraction")) return "Fewer vessels crossed this route than a year ago.";
  if (driver.startsWith("Within normal historical variability")) return "The available signals show no unusual change.";
  return driver;
}

function ForecastDetails({ forecast }: { forecast: CorridorDisruptionForecast }) {
  const { disruptionProb30d, confidenceBand, baselineRate30d, portwatchTransitDeltaPct } = forecast;
  const signals = [
    ["GDELT 90-day Z-score", forecast.gdeltZVol?.toFixed(2)],
    ["GDELT 7-day tone", forecast.gdeltTone7d?.toFixed(2)],
    ["Active official advisories", forecast.activeOfficialAdvisories],
    ["IMF PortWatch · year over year", portwatchTransitDeltaPct == null
      ? null
      : `${portwatchTransitDeltaPct > 0 ? "+" : ""}${portwatchTransitDeltaPct}% · Non-Commercial R&D`],
  ] as const;
  return (
    <div className="grid min-w-0 gap-3 rounded-[10px] border border-[#38BDF8]/25 bg-[#081118] p-3 text-xs text-[#C2D6E6] tabular-nums">
      <div className="flex flex-wrap items-center justify-between gap-2">
        {forecast.kind === "statistical_forecast" && (
          <strong className="rounded-lg border border-[#F59E0B]/50 bg-[#F59E0B]/10 px-2.5 py-1 text-[#FDE68A]">
            Statistical Forecast · Not Confirmed Law
          </strong>
        )}
        <span className="text-[11px] text-[#90A8BC]">As of {forecast.asOfDate}</span>
      </div>
      <div className="grid gap-2">
        <div className="flex flex-wrap items-baseline justify-between gap-1">
          <span className="font-semibold text-[#EBF4FA]">Chance of disruption in the next 30 days</span>
          <strong className="text-2xl text-[#38BDF8]">{probability.format(disruptionProb30d)}</strong>
        </div>
        <div aria-hidden="true" className="h-2 overflow-hidden rounded-full bg-[#94C5E8]/15">
          <div className="h-full rounded-full bg-[#38BDF8]" style={{ width: `${disruptionProb30d * 100}%` }} />
        </div>
        <div className="flex flex-wrap justify-between gap-1 text-[11px]">
          <span>Confidence band <b className="text-[#EBF4FA]">{probability.format(confidenceBand.low)} – {probability.format(confidenceBand.high)}</b></span>
          <span>Historical base rate <b className="text-[#EBF4FA]">{probability.format(baselineRate30d)}</b></span>
        </div>
        <span className="text-[11px] text-[#90A8BC]">The model uses a default base rate when there’s too little history.</span>
      </div>
      <div className="flex flex-wrap gap-1.5">
        {signals.map(([label, value]) => (
          <span key={label} className="rounded-xl border border-[#94C5E8]/20 bg-[#0D1924] px-2 py-1 text-[11px]">
            {label} <b className={value == null ? "text-[#90A8BC]" : "text-[#BAE6FD]"}>{value ?? "Unavailable"}</b>
          </span>
        ))}
      </div>
      <div>
        <strong className="text-[#EBF4FA]">What’s driving the forecast</strong>
        <ul className="mt-1 grid list-disc gap-1 pl-4 leading-relaxed">
          {forecast.drivers.map((driver) => <li key={driver}>{describeDriver(driver)}</li>)}
        </ul>
      </div>
      <aside className="grid gap-1 rounded-lg border border-dashed border-[#F59E0B]/40 bg-[#F59E0B]/5 p-2.5 text-[11px]">
        <strong className="flex items-center gap-1.5 text-[#FDE68A]"><AlertTriangle size={13} /> What’s unknown</strong>
        {forecast.unknownGaps.length === 0 && <span>No gaps reported.</span>}
        {forecast.unknownGaps.map((gap) => (
          <span key={gap}>
            {gap === "non_commercial_portwatch_disabled"
              ? "IMF PortWatch is excluded because its data is limited to non-commercial research."
              : gap === "insufficient_gdelt_history_for_90d_zscore"
              ? "There isn’t enough GDELT history to compare news volume with the past 90 days."
              : gap.replaceAll("_", " ")}
          </span>
        ))}
      </aside>
    </div>
  );
}

interface BenchmarkPreset {
  id: string;
  label: string;
  productName: string;
  hs6Code: string;
  eccnCode?: string;
  stops: RouteStop[];
  supplierName?: string;
}

const BENCHMARK_PRESETS: readonly BenchmarkPreset[] = [
  {
    id: "robot-usmca",
    label: "Industrial Robot · CN/MX → US (HS 847950)",
    productName: "6-Axis Industrial Robot Arm",
    hs6Code: "847950",
    stops: [
      { id: "cn", role: "origin" },
      { id: "mx", role: "origin" },
      { id: "us", role: "sell" },
    ],
  },
  {
    id: "battery-contagion",
    label: "Battery + Contagion · CN → NYC (HS 850760)",
    productName: "Standalone Lithium-Ion Storage Battery",
    hs6Code: "850760",
    stops: [
      { id: "cn", role: "origin" },
      { id: "us", role: "sell" },
      { id: "nyc", role: "sell" },
    ],
    supplierName: "HiSilicon Technologies",
  },
  {
    id: "ai-chip-export",
    label: "Frontier AI Compute · TW → EU (ECCN 3A090)",
    productName: "AI Accelerator Compute Module",
    hs6Code: "854231",
    eccnCode: "3A090",
    stops: [
      { id: "tw", role: "origin" },
      { id: "eu", role: "sell" },
    ],
  },
];

interface LiveBenchmarkData {
  generatedAt: string;
  totalDocsAndRecords: number;
  ragPassages: number;
  compression: {
    rawMb: number;
    zstdMb: number;
    ratio: number;
    r2FreePct: number;
  };
  incrementalSkipSavingsPct: number;
  ragQuantization: {
    bruteForceFloat32Mb: number;
    selectiveInt8Mb: number;
    vectorMemorySavingsFactor: number;
  };
  walkForwardBacktest: {
    samples: number;
    brierModel: number;
    brierBaseline: number;
    brierSkillScore: number;
  };
}

function statusBadgeCls(status: RiskPillarMeasure["status"]): string {
  if (status === "duty_applicable") {
    return "border-[#F59E0B]/55 bg-[#F59E0B]/10 text-[#F59E0B]";
  }
  if (status === "unverified_coverage") {
    return "border-dashed border-[#94C5E8]/60 bg-[#0D1924] text-[#FDE68A]";
  }
  if (status === "verified_clear") {
    return "border-[#00F59B]/45 bg-[#00F59B]/14 text-[#00F59B]";
  }
  if (status === "safety_or_sanction_block") {
    return "border-[#F87171]/55 bg-[#3F1215]/80 text-[#FECACA]";
  }
  if (status === "action_required") {
    return "border-[#F59E0B]/50 bg-[#3B2609]/75 text-[#FDE68A]";
  }
  if (status === "advisory_signal") {
    return "border-[#38BDF8]/45 bg-[#0C2A3E]/80 text-[#BAE6FD]";
  }
  return "border-[#94C5E8]/22 bg-[#0D1924] text-[#90A8BC]";
}

export function ApiMcpShowcasePanel({
  activeProducts,
  routeStops,
  asOfDate,
  selectedDomain,
  onSelectDomain,
  onOpenAnalytics,
  onApplyPresetToWorkspace,
}: {
  activeProducts: ProductSpec[];
  routeStops: RouteStop[];
  asOfDate: string;
  selectedDomain?: ScoreDomain;
  onSelectDomain: (domain?: ScoreDomain) => void;
  onOpenAnalytics?: () => void;
  onApplyPresetToWorkspace?: (preset: {
    productName: string;
    stops: RouteStop[];
  }) => void;
}) {
  const [tab, setTab] = useState<ShowcaseTab>("evaluate");
  const [corridorTarget, setCorridorTarget] = useState<(typeof CORRIDORS)[number][0]>("red_sea_suez");
  const [presetId, setPresetId] = useState<string>("robot-usmca");
  const [showRawJson, setShowRawJson] = useState<boolean>(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Tariffs & CSL live tester inputs (synced to active workspace context when present)
  const [tariffOrigin, setTariffOrigin] = useState<string>(
    routeStops.find((s) => s.role === "origin")?.id ?? "cn"
  );
  const [tariffDest, setTariffDest] = useState<string>(
    routeStops.find((s) => s.role === "sell" || s.role === "use")?.id ?? "us"
  );
  const [tariffHs6, setTariffHs6] = useState<string>("");
  const [entityQuery, setEntityQuery] = useState<string>("");
  const [regSearchInput, setRegSearchInput] = useState<string>("");
  const [mcpProbeResult, setMcpProbeResult] = useState<string | null>(null);
  const [mcpProbing, setMcpProbing] = useState<boolean>(false);

  const originBase =
    typeof window !== "undefined" ? window.location.origin : "";

  const hasWorkspaceContext = activeProducts.length > 0;
  const selectedPreset =
    BENCHMARK_PRESETS.find((p) => p.id === presetId) ?? BENCHMARK_PRESETS[0];

  useEffect(() => {
    const o = routeStops.find((s) => s.role === "origin")?.id;
    const d = routeStops.find((s) => s.role === "sell" || s.role === "use")?.id;
    if (o) setTariffOrigin(o);
    if (d) setTariffDest(d);
  }, [routeStops]);

  const evalPayload = useMemo(() => {
    if (hasWorkspaceContext) {
      const pName = activeProducts[0].name;
      const inferredHs6 = /battery/i.test(pName)
        ? "850760"
        : /robot|arm/i.test(pName)
        ? "847950"
        : /recycl/i.test(pName)
        ? "847780"
        : /e-?bike|bicycle/i.test(pName)
        ? "871160"
        : undefined;
      return {
        productName: pName,
        hs6Code: inferredHs6,
        stops: routeStops,
        suppliers: [] as Array<{ name: string; countryId?: string }>,
        asOfDate,
      };
    }
    return {
      productName: selectedPreset.productName,
      hs6Code: selectedPreset.hs6Code,
      eccnCode: selectedPreset.eccnCode,
      stops: selectedPreset.stops,
      suppliers: selectedPreset.supplierName
        ? [{ name: selectedPreset.supplierName, countryId: "cn" }]
        : [],
      asOfDate,
    };
  }, [hasWorkspaceContext, activeProducts, routeStops, asOfDate, selectedPreset]);

  const domainMeta = SCORE_DOMAIN_META.find((d) => d.id === selectedDomain);
  const effectiveRegQuery =
    regSearchInput.trim() ||
    domainMeta?.defaultQuery ||
    (hasWorkspaceContext ? activeProducts[0].name : "certification tariff");
  const effectiveJurisdiction =
    routeStops.find((s) => s.role === "sell" || s.role === "use")?.id ?? "";

  const openApiQuery = useQuery<{
    openapi: string;
    info: { title: string; version: string };
    "x-coverage": {
      jurisdictionsTotal: number;
      scoreBenchmarkMarkets: number;
      nonCommercialFeedsEnabled: boolean;
      mcpToolsCount: number;
    };
  }>({
    queryKey: ["v1-openapi"],
    queryFn: async () => {
      const r = await fetch("/v1/openapi.json");
      if (!r.ok) throw new Error("OpenAPI spec unavailable");
      return r.json();
    },
    staleTime: 300_000,
  });

  const manifestsQuery = useQuery<ApiEnvelope<{ manifests: DatasetManifest[] }>>({
    queryKey: ["v1-dataset-manifests"],
    queryFn: async ({ signal }) => {
      const r = await fetch("/v1/datasets/manifests", { signal });
      if (!r.ok) throw new Error("Dataset coverage unavailable");
      return r.json();
    },
    staleTime: 60_000,
  });

  const forecastQuery = useQuery<ApiEnvelope<CorridorDisruptionForecast>>({
    queryKey: ["v1-corridor-forecast", corridorTarget],
    enabled: tab === "forecast",
    queryFn: async ({ signal }) => {
      const r = await fetch(`/v1/corridors/forecast?target=${encodeURIComponent(corridorTarget)}`, { signal });
      if (!r.ok) throw new Error("Forecast unavailable");
      return r.json();
    },
    staleTime: 60_000,
  });

  const evaluateQuery = useQuery<ApiEnvelope<V1RouteEvaluateResponse>>({
    queryKey: ["v1-evaluate", evalPayload],
    enabled: tab === "evaluate",
    queryFn: async () => {
      const r = await fetch("/v1/routes/evaluate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(evalPayload),
      });
      if (!r.ok) throw new Error("Route evaluation failed");
      return r.json();
    },
    staleTime: 60_000,
  });

  const regulationsQuery = useQuery<ApiEnvelope<V1RegulationsSearchResponse>>({
    queryKey: [
      "v1-regulations",
      effectiveRegQuery,
      selectedDomain ?? "all",
      effectiveJurisdiction,
    ],
    enabled: tab === "regulations",
    queryFn: async () => {
      const qs = new URLSearchParams({ q: effectiveRegQuery, limit: "10" });
      if (selectedDomain) qs.set("domain", selectedDomain);
      if (effectiveJurisdiction) qs.set("jurisdiction", effectiveJurisdiction);
      const r = await fetch(`/v1/regulations/search?${qs.toString()}`);
      if (!r.ok) throw new Error("Regulations search failed");
      return r.json();
    },
    staleTime: 60_000,
  });

  const tariffsQuery = useQuery<
    ApiEnvelope<{
      origin: string;
      destination: string;
      hsCode: string | null;
      tariffs: EffectiveLaneTariff[];
    }>
  >({
    queryKey: ["v1-tariffs", tariffOrigin, tariffDest, tariffHs6],
    enabled: tab === "tariffs_csl" && Boolean(tariffOrigin && tariffDest),
    queryFn: async () => {
      const qs = new URLSearchParams({
        origin: tariffOrigin,
        destination: tariffDest,
      });
      if (tariffHs6.trim()) qs.set("hsCode", tariffHs6.trim());
      const r = await fetch(`/v1/tariffs/lookup?${qs.toString()}`);
      if (!r.ok) throw new Error("Tariff lookup failed");
      return r.json();
    },
    staleTime: 60_000,
  });

  const entityScreenQuery = useQuery<
    ApiEnvelope<{
      query: string;
      normalizedTokens: string;
      coverageStatus: "verified_full" | "unverified_coverage";
      hits: EntityScreeningHit[];
    }>
  >({
    queryKey: ["v1-entities", entityQuery],
    enabled: tab === "tariffs_csl" && entityQuery.trim().length >= 2,
    queryFn: async () => {
      const qs = new URLSearchParams({ name: entityQuery.trim() });
      const r = await fetch(`/v1/entities/screen?${qs.toString()}`);
      if (!r.ok) throw new Error("Entity screen failed");
      return r.json();
    },
    staleTime: 60_000,
  });

  const benchmarksQuery = useQuery<ApiEnvelope<LiveBenchmarkData | null>>({
    queryKey: ["v1-benchmarks"],
    enabled: tab === "forecast" || tab === "mcp",
    queryFn: async () => {
      const r = await fetch("/v1/benchmarks");
      if (!r.ok) throw new Error("Benchmarks unavailable");
      return r.json();
    },
    staleTime: 300_000,
  });

  const copyText = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      window.setTimeout(() => {
        setCopiedKey((prev) => (prev === key ? null : prev));
      }, 1800);
    } catch {
      // Clipboard unavailable
    }
  };

  const mcpConfigJson = useMemo(
    () =>
      JSON.stringify(
        {
          mcpServers: {
            "global-risk-classifier": {
              transport: "http",
              url: `${originBase}/v1/mcp`,
              description:
                "Free open-source global regulations, stacked tariffs, CSL 50%-contagion screening & 5-pillar risk evaluation",
            },
          },
        },
        null,
        2
      ),
    [originBase]
  );

  const runLiveMcpToolsList = async () => {
    setMcpProbing(true);
    try {
      const r = await fetch("/v1/mcp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          method: "tools/list",
        }),
      });
      const json = await r.json();
      setMcpProbeResult(JSON.stringify(json, null, 2));
    } catch {
      setMcpProbeResult('{"error":"Could not reach /v1/mcp"}');
    } finally {
      setMcpProbing(false);
    }
  };

  const coverage = openApiQuery.data?.["x-coverage"];
  const manifests = manifestsQuery.data?.data.manifests ?? [];
  const researchLeads = regulationsQuery.data?.data.unverifiedResearchLeads ?? [];
  const fullCoverage = entityScreenQuery.data?.data.coverageStatus === "verified_full";
  const activeRawEnvelope =
    tab === "evaluate"
      ? evaluateQuery.data
      : tab === "regulations"
      ? regulationsQuery.data
      : tab === "tariffs_csl"
      ? { tariffs: tariffsQuery.data, entities: entityScreenQuery.data }
      : tab === "forecast"
      ? forecastQuery.data
      : openApiQuery.data;

  const panel = (
    <div className="grid min-w-0 flex-1 grid-cols-1 content-start gap-4 overflow-y-auto bg-[#04080B] p-4 text-[#EBF4FA] tabular-nums [overflow-wrap:anywhere] [&_button:focus-visible]:outline-2 [&_button:focus-visible]:outline-sky-300 [&_input:focus]:border-[#38BDF8] [&_pre]:whitespace-pre-wrap">
      {/* Coverage & License Hygiene Banner */}
      <div className="rounded-[10px] border border-[#94C5E8]/16 bg-[#081118] p-3 grid gap-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Badge className="border-[#00F59B]/35 bg-[#00F59B]/10 font-mono-code text-[11px] font-bold text-[#00F59B]">
            OPEN API v1.0
          </Badge>
          {openApiQuery.isPending ? (
            <Skeleton role="status" aria-label="Loading API coverage" className="h-5 w-36" />
          ) : (
            <Badge className="border-[#38BDF8]/30 bg-[#38BDF8]/10 font-mono-code text-[10px] text-[#BAE6FD]">
              {!coverage ? "Source terms unavailable" : coverage.nonCommercialFeedsEnabled
                ? "R&D + Open Feeds"
                : "100% Commercial-Clean"}
            </Badge>
          )}
        </div>
        {coverage && (
          <span className="text-xs font-medium">
            {coverage.jurisdictionsTotal} jurisdictions · {coverage.scoreBenchmarkMarkets} benchmark markets
          </span>
        )}
      </div>

      <section className="rounded-[10px] border border-[#94C5E8]/16 bg-[#081118] px-3 py-2 text-[11px] text-[#90A8BC] tabular-nums">
        <div className="flex flex-wrap items-baseline justify-between gap-x-2 pb-1.5">
          <h3 className="m-0 flex items-center gap-1 text-xs font-semibold text-[#EBF4FA]">
            Dataset Freshness &amp; Coverage
            <Tooltip>
              <TooltipTrigger asChild>
                <button type="button" aria-label="About dataset coverage" className="cursor-help p-1 text-[#BAE6FD]">
                  <Info size={13} />
                </button>
              </TooltipTrigger>
              <TooltipContent collisionPadding={12} className="max-w-60 border-[#94C5E8]/16 bg-[#0D1924] text-xs">
                Dates show the last sync in UTC. Badges show how much of each source was verified.
              </TooltipContent>
            </Tooltip>
          </h3>
          {manifests.length > 0 && <span>Last updated · UTC</span>}
        </div>
        {manifestsQuery.isPending ? <LoadingResult label="Checking dataset coverage" /> : manifestsQuery.isError ? (
          <span className="text-[#FDE68A]">Unverified · Coverage could not be loaded.</span>
        ) : manifests.length === 0 ? (
          <span className="text-[#FDE68A]">Unverified · No updates have been reported yet.</span>
        ) : (
          <>
            {manifests.slice(0, 3).map((m) => <DatasetRow key={m.dataset} manifest={m} />)}
            {manifests.length > 3 && (
              <details>
                <summary className="cursor-pointer py-1 font-semibold text-[#38BDF8]">
                  {manifests.length - 3} more sources
                </summary>
                {manifests.slice(3).map((m) => <DatasetRow key={m.dataset} manifest={m} />)}
              </details>
            )}
          </>
        )}
      </section>

      {/* Compact Topic Filter + Quick Link to Visual Analytics Charts */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Select
          value={selectedDomain ?? "all"}
          onValueChange={(value) => {
            const domain = SCORE_DOMAIN_META.find((item) => item.id === value)?.id;
            onSelectDomain(domain);
            if (domain) setTab("regulations");
          }}
        >
          <SelectTrigger
            aria-label="Filter /v1 data by topic"
            className="h-10 w-auto max-w-full cursor-pointer gap-2 rounded-lg border-[#94C5E8]/16 bg-[#0D1924] px-3 text-xs font-semibold text-[#EBF4FA] tabular-nums"
          >
            <span className="shrink-0 font-medium text-[#90A8BC]">Topic</span>
            <SelectValue />
          </SelectTrigger>
<SelectContent
            data-spatial-panel="true"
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
        {onOpenAnalytics && (
          <button
            type="button"
            onClick={onOpenAnalytics}
            className="h-10 px-3 rounded-lg border border-[#38BDF8]/40 bg-[#0C2A3E]/80 text-[#BAE6FD] hover:border-[#00F59B]/55 hover:text-[#00F59B] text-[11px] font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
          >
            <ChartNoAxesCombined size={12} />
            <span>Open Analytics Charts</span>
          </button>
        )}
      </div>

      {/* Interactive Endpoint Switcher */}
      <div role="group" aria-label="API endpoints" className="flex flex-wrap gap-1 rounded-lg border border-[#94C5E8]/16 bg-[#081118] p-1">
        {(
          [
            ["evaluate", "5-Pillar", Layers],
            ["regulations", "Rules", Scale],
            ["tariffs_csl", "Tariffs & CSL", ShieldAlert],
            ["forecast", "Forecast", ChartNoAxesCombined],
            ["mcp", "MCP Spec", Terminal],
          ] as const
        ).map(([id, label, Icon]) => (
          <button
            key={id}
            type="button"
            aria-pressed={tab === id}
            onClick={() => setTab(id)}
            className={`min-h-9 grow basis-auto py-1.5 px-2 rounded-[7px] text-[11px] font-semibold flex items-center justify-center gap-1 cursor-pointer transition-colors whitespace-nowrap ${
              tab === id
                ? "bg-[#00F59B]/16 text-[#00F59B] border border-[#00F59B]/45"
                : "text-[#90A8BC] hover:text-[#EBF4FA] border border-transparent"
            }`}
          >
            <Icon size={12} className="shrink-0" />
            <span>{label}</span>
          </button>
        ))}
      </div>

      {/* TAB 1: POST /v1/routes/evaluate */}
      {tab === "evaluate" && (
        <div className="grid gap-3">
          {!hasWorkspaceContext && (
            <div className="grid gap-1.5">
              <span className="text-[11px] text-[#90A8BC]">
                Sample Benchmark Preview (no active search yet)
              </span>
              <div className="flex flex-wrap gap-1.5">
                {BENCHMARK_PRESETS.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    aria-pressed={presetId === p.id}
                    onClick={() => setPresetId(p.id)}
                    className={`px-2.5 py-1.5 rounded-[7px] border text-left text-[11px] font-semibold cursor-pointer transition-colors ${
                      presetId === p.id
                        ? "border-[#38BDF8] bg-[#0C2A3E]/85 text-[#BAE6FD]"
                        : "border-[#94C5E8]/16 bg-[#0D1924]/75 text-[#90A8BC] hover:text-[#EBF4FA]"
                    }`}
                  >
                    {p.label}
                  </button>
                ))}
              </div>
              {onApplyPresetToWorkspace && (
                <button
                  type="button"
                  onClick={() =>
                    onApplyPresetToWorkspace({
                      productName: selectedPreset.productName,
                      stops: selectedPreset.stops,
                    })
                  }
                  className="w-fit px-2.5 py-1 rounded-[6px] border border-[#00F59B]/45 bg-[#00F59B]/12 text-[#00F59B] hover:bg-[#00F59B]/22 text-[11px] font-semibold cursor-pointer"
                >
                  Load this route on 3D Globe
                </button>
              )}
            </div>
          )}

          <div className="flex items-center justify-between gap-2 rounded-[8px] border border-[#94C5E8]/16 bg-[#081118] px-3 py-2">
            <code className="min-w-0 font-mono-code text-[11px] text-[#7DD3FC]">
              POST /v1/routes/evaluate · {evalPayload.productName}
            </code>
            <CopyButton
              label="cURL"
              hint="Copy route evaluation as cURL"
              copied={copiedKey === "curl-eval"}
              onCopy={() => void copyText(
                "curl-eval",
                `curl -s -X POST "${originBase}/v1/routes/evaluate" -H "Content-Type: application/json" -d '${JSON.stringify(evalPayload)}'`
              )}
            />
          </div>

          {evaluateQuery.isPending ? (
            <LoadingResult label="Evaluating route risk" />
          ) : evaluateQuery.isError ? (
            <span role="status" className="text-xs text-[#FDE68A]">Route evaluation unavailable</span>
          ) : evaluateQuery.data ? (
            <div className="grid gap-2.5">
              {Object.values(evaluateQuery.data.data.riskProfile.pillars).map(
                (p) => (
                  <div
                    key={p.pillar}
                    className="rounded-[9px] border border-[#94C5E8]/16 bg-[#0D1924]/80 p-3 grid gap-1.5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-[#EBF4FA]">
                        {p.label}
                      </span>
                      <Badge className={`max-w-full whitespace-normal font-mono-code text-[10px] ${statusBadgeCls(p.status)}`}>
                        {p.headlineValue}
                      </Badge>
                    </div>
                    {p.activeFindings.length > 0 && (
                      <ul className="m-0 pl-4 text-[11px] text-[#C2D6E6] grid gap-0.5">
                        {p.activeFindings.slice(0, 3).map((f, idx) => (
                          <li key={idx}>{f}</li>
                        ))}
                      </ul>
                    )}
                    {p.upcomingProposals.length > 0 && (
                      <div className="text-[11px] text-[#FDE68A]">
                        Pending proposals ·{" "}
                        {p.upcomingProposals.join(" · ")}
                      </div>
                    )}
                  </div>
                )
              )}

              {evaluateQuery.data.data.riskProfile.whatAffectsWhat.length >
                0 && (
                <div className="rounded-[9px] border border-[#38BDF8]/30 bg-[#081118]/90 p-3 grid gap-1.5">
                  <span className="text-xs font-semibold text-[#BAE6FD]">
                    What affects this route
                  </span>
                  {evaluateQuery.data.data.riskProfile.whatAffectsWhat.map(
                    (c, idx) => (
                      <div
                        key={idx}
                        className="text-[11px] text-[#C2D6E6] border-t border-[#94C5E8]/12 pt-1.5 grid gap-0.5"
                      >
                        <strong className="text-[#EBF4FA]">
                          {c.triggerLabel}
                        </strong>
                        <span>{c.impactSummary}</span>
                        {c.mitigationLever && (
                          <span className="text-[#00F59B]">
                            Mitigation: {c.mitigationLever}
                          </span>
                        )}
                      </div>
                    )
                  )}
                </div>
              )}

              {evaluateQuery.data.unknownGaps.length > 0 && (
                <div className="rounded-[8px] border border-[#94C5E8]/20 bg-[#081118] p-2.5 grid gap-1">
                  <span className="text-[11px] font-semibold text-[#90A8BC] inline-flex items-center gap-1">
                    <AlertTriangle size={11} className="text-[#F59E0B]" />
                    Coverage gaps
                  </span>
                  {evaluateQuery.data.unknownGaps.map((g, i) => (
                    <span key={i} className="text-[11px] text-[#C2D6E6]">
                      • {g}
                    </span>
                  ))}
                </div>
              )}
            </div>
          ) : null}
        </div>
      )}

      {/* TAB 2: GET /v1/regulations/search */}
      {tab === "regulations" && (
        <div className="grid gap-3">
          <div className="flex items-center gap-1.5 rounded-[8px] border border-[#94C5E8]/22 bg-[#04080B] px-2.5 py-1.5">
            <Search size={14} className="text-[#38BDF8] shrink-0" />
            <input
              value={regSearchInput}
              onChange={(e) => setRegSearchInput(e.target.value)}
              placeholder={`Search statutes (${effectiveRegQuery})`}
              aria-label="Search /v1/regulations/search"
              className="min-w-0 w-full bg-transparent text-xs text-[#EBF4FA] outline-none"
            />
          </div>

          <div className="font-mono-code text-[11px] text-[#7DD3FC] rounded-[8px] border border-[#94C5E8]/16 bg-[#081118] px-3 py-2 break-all">
            GET /v1/regulations/search?q={encodeURIComponent(effectiveRegQuery)}
            {selectedDomain ? `&domain=${selectedDomain}` : ""}
            {effectiveJurisdiction
              ? `&jurisdiction=${effectiveJurisdiction}`
              : ""}
          </div>

          {regulationsQuery.isPending ? (
            <LoadingResult label="Searching regulations" />
          ) : regulationsQuery.isError ? (
            <span role="status" className="text-xs text-[#FDE68A]">Regulations unavailable</span>
          ) : regulationsQuery.data ? (
            <div className="grid gap-2.5">
              <div className="flex flex-wrap gap-2 text-[11px] font-mono-code">
                <span className="px-2 py-0.5 rounded border border-[#00F59B]/40 bg-[#00F59B]/10 text-[#00F59B]">
                  Approved active rules · {regulationsQuery.data.data.activeRules.length}
                </span>
                <span className="px-2 py-0.5 rounded border border-[#F59E0B]/40 bg-[#3B2609]/60 text-[#FDE68A]">
                  Pending bills ·{" "}
                  {regulationsQuery.data.data.pendingProposals.length}
                </span>
                <span className="px-2 py-0.5 rounded border border-[#F87171]/40 bg-[#3F1215]/60 text-[#FECACA]">
                  Recalls and enforcement ·{" "}
                  {regulationsQuery.data.data.enforcementAndRecalls.length}
                </span>
              </div>

              {regulationsQuery.data.data.activeRules.map((r) => (
                <div
                  key={r.docId}
                  className="rounded-[9px] border border-[#94C5E8]/16 bg-[#0D1924]/80 p-3 grid gap-1.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <span className="text-xs font-semibold text-[#EBF4FA] leading-snug">
                      {r.title}
                    </span>
                    <span className="font-mono-code text-[10px] px-1.5 py-0.5 rounded border border-[#38BDF8]/35 bg-[#0C2A3E]/70 text-[#BAE6FD] shrink-0">
                      {r.jurisdictionId.toUpperCase()} · {r.perspective}
                    </span>
                  </div>
                  <p className="m-0 text-[11px] text-[#C2D6E6] leading-relaxed">
                    {r.excerpt}
                  </p>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] font-mono-code text-[#90A8BC]">
                    <span>
                      Domain: {r.scoreDomain} · Modality: {r.modality}
                    </span>
                    {r.sourceUrl && (
                      <a
                        href={r.sourceUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="text-[#38BDF8] hover:underline inline-flex items-center gap-1"
                      >
                        <span>Primary Source</span>
                        <ExternalLink size={10} />
                      </a>
                    )}
                  </div>
                </div>
              ))}

              {researchLeads.length > 0 && (
                <section className="mt-1 grid gap-2 rounded-[9px] border border-dashed border-[#F59E0B]/45 bg-[#F59E0B]/5 p-3">
                  <h3 className="m-0 text-xs font-semibold text-[#FDE68A]">
                    Research leads awaiting review
                  </h3>
                  {researchLeads.map((lead) => (
                    <article key={lead.docId} className="grid gap-1 border-t border-[#F59E0B]/20 pt-2 text-[11px]">
                      <strong className="text-[#FEF3C7]">{lead.jurisdictionId.toUpperCase()} · {lead.title}</strong>
                      <p className="m-0 leading-relaxed text-[#C2D6E6]">{lead.excerpt}</p>
                      {lead.sourceUrl && (
                        <a href={lead.sourceUrl} target="_blank" rel="noreferrer" className="inline-flex w-fit items-center gap-1 text-[#FDE68A] hover:underline">
                          View research source <ExternalLink size={11} />
                        </a>
                      )}
                    </article>
                  ))}
                </section>
              )}

              {regulationsQuery.data.data.pendingProposals.map((p) => (
                <div
                  key={p.docId}
                  className="rounded-[9px] border border-[#F59E0B]/35 bg-[#3B2609]/40 p-3 grid gap-1"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-[#FDE68A]">
                      {p.title}
                    </span>
                    <span className="font-mono-code text-[10px] text-[#FCD34D]">
                      PENDING BILL
                    </span>
                  </div>
                  <p className="m-0 text-[11px] text-[#FEF3C7]/90">
                    {p.excerpt}
                  </p>
                </div>
              ))}

              {regulationsQuery.data.unknownGaps.map((g, idx) => (
                <div
                  key={idx}
                  className="rounded-[8px] border border-[#94C5E8]/18 bg-[#081118] p-2.5 text-xs text-[#90A8BC]"
                >
                  {g.includes("unverifiedResearchLeads[]")
                    ? "Unreviewed leads are excluded from active rules."
                    : g.replace("verified statutes or RAG passages", "verified rules or source excerpts")}
                </div>
              ))}
            </div>
          ) : null}
        </div>
      )}

      {/* TAB 3: GET /v1/tariffs/lookup & GET /v1/entities/screen */}
      {tab === "tariffs_csl" && (
        <div className="grid gap-4">
          {/* Stacked Tariff Calculator */}
          <div className="rounded-[10px] border border-[#94C5E8]/18 bg-[#0D1924]/80 p-3 grid gap-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[#EBF4FA]">
                Duties and trade agreements
              </span>
              <div className="flex flex-wrap gap-1">
                <button
                  type="button"
                  onClick={() => {
                    setTariffOrigin("cn");
                    setTariffDest("us");
                    setTariffHs6("850760");
                  }}
                  className="px-2 py-0.5 rounded border border-[#94C5E8]/20 text-[10px] font-mono-code text-[#BAE6FD] hover:border-[#38BDF8] cursor-pointer"
                >
                  CN→US 850760
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setTariffOrigin("mx");
                    setTariffDest("us");
                    setTariffHs6("847950");
                  }}
                  className="px-2 py-0.5 rounded border border-[#94C5E8]/20 text-[10px] font-mono-code text-[#00F59B] hover:border-[#00F59B] cursor-pointer"
                >
                  MX→US USMCA
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setTariffOrigin("vn");
                    setTariffDest("eu");
                    setTariffHs6("871160");
                  }}
                  className="px-2 py-0.5 rounded border border-[#94C5E8]/20 text-[10px] font-mono-code text-[#FDE68A] hover:border-[#F59E0B] cursor-pointer"
                >
                  VN→EU EVFTA
                </button>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-1.5 [&>input]:min-w-0">
              <input
                value={tariffOrigin}
                onChange={(e) => setTariffOrigin(e.target.value)}
                aria-label="Origin ISO code"
                placeholder="Origin (cn)"
                className="h-8 rounded border border-[#94C5E8]/22 bg-[#04080B] px-2 font-mono-code text-xs text-[#EBF4FA] outline-none"
              />
              <input
                value={tariffDest}
                onChange={(e) => setTariffDest(e.target.value)}
                aria-label="Destination ISO code"
                placeholder="Dest (us)"
                className="h-8 rounded border border-[#94C5E8]/22 bg-[#04080B] px-2 font-mono-code text-xs text-[#EBF4FA] outline-none"
              />
              <input
                value={tariffHs6}
                onChange={(e) => setTariffHs6(e.target.value)}
                aria-label="HS6 code"
                placeholder="HS6 (850760)"
                className="h-8 rounded border border-[#94C5E8]/22 bg-[#04080B] px-2 font-mono-code text-xs text-[#EBF4FA] outline-none"
              />
            </div>

            {tariffsQuery.isLoading && <LoadingResult label="Looking up tariffs" />}
            {(tariffsQuery.data?.data.tariffs ?? []).map((t) => (
              <div
                key={`${t.hs6Code}-${t.originId}-${t.destinationId}`}
                className="rounded-[8px] border border-[#38BDF8]/30 bg-[#081118] p-2.5 grid gap-1"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-mono-code text-xs font-semibold text-[#EBF4FA]">
                    HS {t.hs6Code} ({t.originId.toUpperCase()} →{" "}
                    {t.destinationId.toUpperCase()})
                  </span>
                  {t.resolutionLevel === "hs6_range" ? (
                    <div className="flex flex-wrap items-center gap-2 tabular-nums">
                      <strong className="text-sm text-[#FDE68A]">
                        {t.minStackedRatePct != null && t.maxStackedRatePct != null
                          ? `${t.minStackedRatePct}% – ${t.maxStackedRatePct}%`
                          : "Duty range unavailable"}
                      </strong>
                      {t.childLinesCount != null && (
                        <span className="rounded-full border border-[#38BDF8]/35 bg-[#38BDF8]/10 px-2 py-0.5 text-[10px] text-[#BAE6FD]">
                          {t.childLinesCount} subheadings
                        </span>
                      )}
                    </div>
                  ) : (
                    <strong className="text-xs tabular-nums text-[#FDE68A]">{t.stackedNonFtaPct}% total duty</strong>
                  )}
                </div>
                {t.resolutionLevel === "hs6_range" ? (
                  t.discriminators?.length ? (
                    <details className="mt-1 border-t border-[#94C5E8]/15 pt-1.5 text-[11px]">
                      <summary className="cursor-pointer font-semibold text-[#38BDF8]">
                        Compare subheadings ({t.discriminators.length} shown)
                      </summary>
                      {t.discriminators.map((line) => (
                        <div key={line.hs10Code} className="mt-2 grid grid-cols-[1fr_auto] gap-x-2 tabular-nums">
                          <strong className="text-[#EBF4FA]">HS {line.hs10Code}</strong>
                          <strong className="text-[#FDE68A]">{line.ratePct}%</strong>
                          <span className="col-span-2 text-[#C2D6E6]">{line.description}</span>
                        </div>
                      ))}
                    </details>
                  ) : null
                ) : t.breakdown.map((b, i) => (
                  <div
                    key={i}
                    className="text-[11px] text-[#C2D6E6] flex justify-between gap-2"
                  >
                    <span>
                      {b.dutyLayer}: {b.legalCitation}
                    </span>
                    <span className="font-mono-code text-[#BAE6FD] shrink-0">
                      +{b.ratePct}%
                    </span>
                  </div>
                ))}
                {t.ftaProgram && t.bestFtaPct != null && (
                  <div className="text-[11px] text-[#00F59B]">
                    {t.ftaProgram} preferential rate · {t.bestFtaPct}%
                    {t.requiredRvcPct != null && ` (requires ${t.requiredRvcPct}% regional value content)`}
                  </div>
                )}
              </div>
            ))}
            {tariffsQuery.data?.unknownGaps.map((g, i) => (
              <div key={i} className="text-[11px] text-[#90A8BC]">
                {g}
              </div>
            ))}
          </div>

          {/* Restricted-Party Screening with 50% Ownership Contagion */}
          <div className="rounded-[10px] border border-[#94C5E8]/18 bg-[#0D1924]/80 p-3 grid gap-2.5">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <span className="text-xs font-semibold text-[#EBF4FA]">
                Restricted parties and ownership
              </span>
              <div className="flex flex-wrap gap-1">
                {["HiSilicon", "Huawei", "SMIC", "DJI"].map((sample) => (
                  <button
                    key={sample}
                    type="button"
                    onClick={() => setEntityQuery(sample)}
                    className="px-2 py-0.5 rounded border border-[#94C5E8]/20 text-[10px] font-mono-code text-[#FECACA] hover:border-[#F87171] cursor-pointer"
                  >
                    {sample}
                  </button>
                ))}
              </div>
            </div>

            <input
              value={entityQuery}
              onChange={(e) => setEntityQuery(e.target.value)}
              aria-label="Screen supplier or entity name"
              placeholder="Supplier, manufacturer or investor"
              className="h-8 rounded border border-[#94C5E8]/22 bg-[#04080B] px-2.5 text-xs text-[#EBF4FA] outline-none"
            />

            {entityScreenQuery.isSuccess && (
              <span className={`w-fit rounded-full border px-2 py-0.5 text-[11px] font-semibold ${
                fullCoverage ? COMPLETENESS.verified_full[1] : statusBadgeCls("unverified_coverage")
              }`}>
                {fullCoverage ? "Verified Full Coverage" : "Unverified Coverage"}
              </span>
            )}
            {entityQuery.trim().length < 2 ? (
              <span className="text-xs text-[#90A8BC]">Enter at least two characters to search.</span>
            ) : entityScreenQuery.isPending ? (
              <LoadingResult label="Checking restricted party lists" />
            ) : entityScreenQuery.isError ? (
              <span role="status" className="text-xs text-[#FDE68A]">Screening is unavailable.</span>
            ) : entityScreenQuery.data.data.hits.length === 0 ? (
              <p className="m-0 text-xs text-[#C2D6E6]">
                No matches found for “{entityQuery}” in the lists checked.
                {!fullCoverage && " Incomplete coverage means restrictions may still apply."}
              </p>
            ) : (
              entityScreenQuery.data.data.hits.map((h) => (
                <div
                  key={h.entityId}
                  className="rounded-[8px] border border-[#F87171]/45 bg-[#3F1215]/60 p-2.5 grid gap-1"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-[#FECACA]">
                      {h.canonicalName}
                    </span>
                    <span className="font-mono-code text-[10px] px-1.5 py-0.5 rounded bg-[#F87171]/20 text-[#FECACA]">
                      {h.effectiveProgram} · score {h.matchScore}
                    </span>
                  </div>
                  <span className="text-[11px] text-[#FEE2E2]/90">
                    {h.effectiveRestriction.replaceAll("_", " ")}
                  </span>
                  {h.inheritedViaOwnershipContagion && (
                    <strong className="mt-1 flex items-start gap-1.5 rounded-md border border-[#F59E0B]/35 bg-[#F59E0B]/10 px-2 py-1.5 text-[11px] text-[#FDE68A]">
                      <AlertTriangle size={13} className="shrink-0" />
                      50% Ownership Contagion via {h.parentEntityName || "an unnamed parent"}
                    </strong>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {tab === "forecast" && (
        <section className="grid gap-3">
          <div role="group" aria-label="Shipping corridor" className="flex flex-wrap gap-1.5">
            {CORRIDORS.map(([id, name]) => (
              <button
                key={id}
                type="button"
                aria-pressed={corridorTarget === id}
                onClick={() => setCorridorTarget(id)}
                className={`cursor-pointer rounded-full border px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                  corridorTarget === id
                    ? "border-[#38BDF8]/70 bg-[#38BDF8]/15 text-[#BAE6FD]"
                    : "border-[#94C5E8]/20 bg-[#0D1924] text-[#C2D6E6] hover:border-[#38BDF8]/50"
                }`}
              >
                {name}
              </button>
            ))}
          </div>
          {forecastQuery.isPending ? (
            <LoadingResult label="Loading the 30-day forecast" />
          ) : forecastQuery.isError ? (
            <span role="status" className="text-xs text-[#FDE68A]">The forecast for this corridor is unavailable.</span>
          ) : (
            <ForecastDetails forecast={forecastQuery.data.data} />
          )}

          {benchmarksQuery.data?.data && (
            <div className="rounded-[10px] border border-[#1E2936] bg-[#0E141C] p-3 grid gap-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold text-[#F1F5F9]">
                  Measured Scale, Storage &amp; Forecast Benchmarks
                </span>
                <span className="font-mono-code text-[10px] text-[#78D5E3]">
                  {benchmarksQuery.data.data.totalDocsAndRecords.toLocaleString()} records
                </span>
              </div>
              <div className="grid grid-cols-2 gap-2 text-[11px]">
                <div className="rounded-[7px] border border-[#1E2936] bg-[#070A0E] p-2">
                  <div className="text-[#94A3B8]">Structured RAG Corpus</div>
                  <div className="font-mono-code text-sm font-bold text-[#F1F5F9]">
                    {benchmarksQuery.data.data.ragPassages.toLocaleString()} passages
                  </div>
                </div>
                <div className="rounded-[7px] border border-[#1E2936] bg-[#070A0E] p-2">
                  <div className="text-[#94A3B8]">DuckLake ZSTD Parquet</div>
                  <div className="font-mono-code text-sm font-bold text-[#78D5E3]">
                    {benchmarksQuery.data.data.compression.zstdMb} MB ({benchmarksQuery.data.data.compression.ratio}x)
                  </div>
                </div>
                <div className="rounded-[7px] border border-[#1E2936] bg-[#070A0E] p-2">
                  <div className="text-[#94A3B8]">Selective Vector RAM</div>
                  <div className="font-mono-code text-sm font-bold text-[#78D5E3]">
                    {benchmarksQuery.data.data.ragQuantization.selectiveInt8Mb} MB ({benchmarksQuery.data.data.ragQuantization.vectorMemorySavingsFactor}x smaller)
                  </div>
                </div>
                <div className="rounded-[7px] border border-[#1E2936] bg-[#070A0E] p-2">
                  <div className="text-[#94A3B8]">30d Forecast Skill Score</div>
                  <div className="font-mono-code text-sm font-bold text-[#F1F5F9]">
                    {benchmarksQuery.data.data.walkForwardBacktest.brierSkillScore} BSS
                  </div>
                </div>
              </div>
            </div>
          )}
        </section>
      )}

      {/* MCP JSON-RPC 2.0 Config & OpenAPI Spec */}
      {tab === "mcp" && (
        <div className="grid gap-3">
          <div className="rounded-[10px] border border-[#94C5E8]/16 bg-[#081118] p-3 grid gap-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[#EBF4FA]">Claude Desktop / Cursor</span>
              <CopyButton
                label="Copy MCP JSON"
                hint="Copy MCP configuration"
                copied={copiedKey === "mcp-json"}
                onCopy={() => void copyText("mcp-json", mcpConfigJson)}
              />
            </div>
            <pre className="m-0 p-2.5 rounded-[8px] bg-[#04080B] border border-[#94C5E8]/15 font-mono-code text-[11px] text-[#BAE6FD] overflow-x-auto">
              {mcpConfigJson}
            </pre>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={mcpProbing}
              onClick={() => void runLiveMcpToolsList()}
              className="px-3 py-1.5 rounded-[7px] border border-[#38BDF8]/45 bg-[#0C2A3E] text-[#BAE6FD] hover:border-[#38BDF8] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Terminal size={12} />
              <span>
                {mcpProbing
                  ? "Calling /v1/mcp..."
                  : "Test Live MCP tools/list"}
              </span>
            </button>
            <a
              href="/v1/openapi.json"
              target="_blank"
              rel="noreferrer"
              className="px-3 py-1.5 rounded-[7px] border border-[#94C5E8]/24 bg-[#0D1924] text-[#EBF4FA] hover:border-[#00F59B] text-xs font-semibold inline-flex items-center gap-1.5"
            >
              <Code2 size={12} className="text-[#00F59B]" />
              <span>Open /v1/openapi.json</span>
              <ExternalLink size={11} />
            </a>
          </div>

          {mcpProbeResult && (
            <pre className="m-0 p-2.5 rounded-[8px] bg-[#04080B] border border-[#00F59B]/30 font-mono-code text-[11px] text-[#A7F3D0] max-h-60 overflow-auto">
              {mcpProbeResult}
            </pre>
          )}
        </div>
      )}

      {/* Raw ApiEnvelope<T> JSON Drawer Toggle */}
      <Separator className="bg-[#94C5E8]/16" />
      <div className="grid min-w-0 grid-cols-1 gap-2">
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            aria-expanded={showRawJson}
            onClick={() => setShowRawJson((v) => !v)}
            className="text-xs font-semibold text-[#7DD3FC] hover:underline inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Code2 size={13} />
            <span>
              {showRawJson
                ? "Hide raw response"
                : "Inspect raw response"}
            </span>
          </button>
          {activeRawEnvelope && (
            <CopyButton
              label="Copy JSON"
              hint="Copy raw JSON response"
              copied={copiedKey === "raw-json"}
              onCopy={() => void copyText("raw-json", JSON.stringify(activeRawEnvelope, null, 2))}
            />
          )}
        </div>
        {showRawJson && (
          <pre className="m-0 p-3 rounded-[8px] bg-[#04080B] border border-[#94C5E8]/18 font-mono-code text-[11px] text-[#C2D6E6] max-h-72 overflow-auto">
            {JSON.stringify(activeRawEnvelope ?? {}, null, 2)}
          </pre>
        )}
      </div>
    </div>
  );

  return <TooltipProvider delayDuration={250}>{panel}</TooltipProvider>;
}
