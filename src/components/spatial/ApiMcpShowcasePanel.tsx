import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  AlertTriangle,
  Check,
  Code2,
  Copy,
  ExternalLink,
  Layers,
  Scale,
  Search,
  ShieldAlert,
  ShieldCheck,
  Terminal,
} from "lucide-react";
import { SCORE_DOMAIN_META } from "../../routeUtils.js";
import type {
  ApiEnvelope,
  EffectiveLaneTariff,
  EntityScreeningHit,
  RiskPillarMeasure,
  ScoreDomain,
  V1RegulationsSearchResponse,
  V1RouteEvaluateResponse,
} from "../../../server/dataModel.js";
import type { ProductSpec, RouteStop } from "../../../server/types.js";

type ShowcaseTab = "evaluate" | "regulations" | "tariffs_csl" | "mcp";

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

function statusBadgeCls(status: RiskPillarMeasure["status"]): string {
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
  onApplyPresetToWorkspace,
}: {
  activeProducts: ProductSpec[];
  routeStops: RouteStop[];
  asOfDate: string;
  selectedDomain?: ScoreDomain;
  onSelectDomain: (domain?: ScoreDomain) => void;
  onApplyPresetToWorkspace?: (preset: {
    productName: string;
    stops: RouteStop[];
  }) => void;
}) {
  const [tab, setTab] = useState<ShowcaseTab>("evaluate");
  const [presetId, setPresetId] = useState<string>("robot-usmca");
  const [showRawJson, setShowRawJson] = useState<boolean>(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Tariffs & CSL live tester inputs
  const [tariffOrigin, setTariffOrigin] = useState<string>("cn");
  const [tariffDest, setTariffDest] = useState<string>("us");
  const [tariffHs6, setTariffHs6] = useState<string>("850760");
  const [entityQuery, setEntityQuery] = useState<string>("HiSilicon");
  const [regSearchInput, setRegSearchInput] = useState<string>("");
  const [mcpProbeResult, setMcpProbeResult] = useState<string | null>(null);
  const [mcpProbing, setMcpProbing] = useState<boolean>(false);

  const originBase =
    typeof window !== "undefined" ? window.location.origin : "";

  const hasWorkspaceContext =
    activeProducts.length > 0 && routeStops.length > 0;
  const selectedPreset =
    BENCHMARK_PRESETS.find((p) => p.id === presetId) ?? BENCHMARK_PRESETS[0];

  const evalPayload = useMemo(() => {
    if (hasWorkspaceContext) {
      const pName = activeProducts[0].name;
      const inferredHs6 = /battery/i.test(pName)
        ? "850760"
        : /robot|arm|machinery/i.test(pName)
        ? "847950"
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
    routeStops.find((s) => s.role === "sell")?.id ?? "";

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
  const activeRawEnvelope =
    tab === "evaluate"
      ? evaluateQuery.data
      : tab === "regulations"
      ? regulationsQuery.data
      : tab === "tariffs_csl"
      ? { tariffs: tariffsQuery.data, entities: entityScreenQuery.data }
      : openApiQuery.data;

  return (
    <div className="flex-1 overflow-y-auto p-4 grid gap-4 content-start">
      {/* Coverage & License Hygiene Banner */}
      <div className="rounded-[10px] border border-[#00F59B]/35 bg-[#061822]/90 p-3 grid gap-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="font-mono-code text-[11px] font-bold px-2 py-0.5 rounded bg-[#00F59B]/18 border border-[#00F59B]/50 text-[#00F59B]">
              OPEN API v1.0
            </span>
            <span className="text-xs font-semibold text-[#EBF4FA]">
              {coverage?.jurisdictionsTotal ?? 33} Verified Jurisdictions ·{" "}
              {coverage?.scoreBenchmarkMarkets ?? 22} Benchmark Markets
            </span>
          </div>
          <span className="font-mono-code text-[10px] px-2 py-0.5 rounded border border-[#38BDF8]/40 bg-[#0C2A3E]/80 text-[#BAE6FD]">
            {coverage?.nonCommercialFeedsEnabled
              ? "R&D + Open Feeds"
              : "100% Commercial-Clean"}
          </span>
        </div>
        <p className="m-0 text-xs text-[#90A8BC] leading-relaxed">
          Every 3D workspace view is backed by primary-source-cited{" "}
          <code className="text-[#7DD3FC]">/v1/*</code> REST endpoints and a{" "}
          <code className="text-[#00F59B]">5-tool /v1/mcp</code> JSON-RPC 2.0
          server with strict <code className="text-[#FDE68A]">pending_bill</code>{" "}
          isolation and <code className="text-[#BAE6FD]">unknownGaps[]</code>.
        </p>
      </div>

      {/* URL-Synced 7-Domain Taxonomy Pills */}
      <div className="grid gap-1.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-[#90A8BC]">
            Domain Taxonomy Filter (URL-Synced)
          </span>
          {selectedDomain && (
            <button
              type="button"
              onClick={() => onSelectDomain(undefined)}
              className="text-[11px] text-[#38BDF8] hover:underline cursor-pointer"
            >
              Reset filter
            </button>
          )}
        </div>
        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            aria-pressed={!selectedDomain}
            onClick={() => onSelectDomain(undefined)}
            className={`px-2.5 py-1 rounded-[7px] border text-[11px] font-semibold cursor-pointer transition-colors ${
              !selectedDomain
                ? "border-[#00F59B] bg-[#00F59B]/16 text-[#00F59B]"
                : "border-[#94C5E8]/18 bg-[#0D1924]/80 text-[#C2D6E6] hover:border-[#38BDF8]/45"
            }`}
          >
            All 7 Domains
          </button>
          {SCORE_DOMAIN_META.map((dom) => {
            const active = selectedDomain === dom.id;
            return (
              <button
                key={dom.id}
                type="button"
                aria-pressed={active}
                onClick={() => {
                  onSelectDomain(active ? undefined : dom.id);
                  if (!active && tab !== "regulations") {
                    setTab("regulations");
                  }
                }}
                className={`px-2.5 py-1 rounded-[7px] border text-[11px] font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                  active
                    ? "border-[#00F59B] bg-[#00F59B]/16 text-[#00F59B]"
                    : "border-[#94C5E8]/18 bg-[#0D1924]/80 text-[#C2D6E6] hover:border-[#38BDF8]/45"
                }`}
              >
                <span>{dom.shortLabel}</span>
                {dom.wedgeBadge && (
                  <span className="font-mono-code text-[9px] px-1 py-0.2 rounded bg-[#F59E0B]/20 border border-[#F59E0B]/45 text-[#FDE68A]">
                    {dom.wedgeBadge}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Interactive Endpoint Switcher */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-1 rounded-[9px] border border-[#94C5E8]/18 bg-[#04080B]/85 p-1">
        {(
          [
            ["evaluate", "5-Pillar Eval", Layers],
            ["regulations", "Regulations", Scale],
            ["tariffs_csl", "Tariffs & CSL", ShieldAlert],
            ["mcp", "MCP & Spec", Terminal],
          ] as const
        ).map(([id, label, Icon]) => (
          <button
            key={id}
            type="button"
            aria-pressed={tab === id}
            onClick={() => setTab(id)}
            className={`py-1.5 px-2 rounded-[7px] text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
              tab === id
                ? "bg-[#00F59B]/16 text-[#00F59B] border border-[#00F59B]/45"
                : "text-[#90A8BC] hover:text-[#EBF4FA] border border-transparent"
            }`}
          >
            <Icon size={13} />
            <span className="truncate">{label}</span>
          </button>
        ))}
      </div>

      {/* TAB 1: POST /v1/routes/evaluate */}
      {tab === "evaluate" && (
        <div className="grid gap-3">
          {!hasWorkspaceContext && (
            <div className="grid gap-1.5">
              <span className="text-[11px] text-[#90A8BC]">
                Active workspace is blank — previewing live benchmark payload:
              </span>
              <div className="flex flex-wrap gap-1.5">
                {BENCHMARK_PRESETS.map((p) => (
                  <button
                    key={p.id}
                    type="button"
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
            <code className="font-mono-code text-[11px] text-[#7DD3FC] truncate">
              POST /v1/routes/evaluate · {evalPayload.productName}
            </code>
            <button
              type="button"
              onClick={() =>
                void copyText(
                  "curl-eval",
                  `curl -s -X POST "${originBase}/v1/routes/evaluate" -H "Content-Type: application/json" -d '${JSON.stringify(evalPayload)}'`
                )
              }
              className="px-2 py-1 rounded border border-[#94C5E8]/24 bg-[#0D1924] text-[11px] font-semibold text-[#EBF4FA] hover:border-[#00F59B] inline-flex items-center gap-1 cursor-pointer shrink-0"
            >
              {copiedKey === "curl-eval" ? (
                <Check size={11} className="text-[#00F59B]" />
              ) : (
                <Copy size={11} />
              )}
              <span>cURL</span>
            </button>
          </div>

          {evaluateQuery.isPending ? (
            <div className="text-xs text-[#90A8BC] py-4">
              Evaluating 5-Pillar Risk Profile...
            </div>
          ) : evaluateQuery.data ? (
            <div className="grid gap-2.5">
              {Object.values(evaluateQuery.data.data.riskProfile.pillars).map(
                (p) => (
                  <div
                    key={p.pillar}
                    className="rounded-[9px] border border-[#94C5E8]/16 bg-[#0D1924]/80 p-3 grid gap-1.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-[#EBF4FA]">
                        {p.label}
                      </span>
                      <span
                        className={`font-mono-code text-[10px] px-2 py-0.5 rounded border ${statusBadgeCls(
                          p.status
                        )}`}
                      >
                        {p.headlineValue}
                      </span>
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
                        Isolated pending proposals:{" "}
                        {p.upcomingProposals.join(" · ")}
                      </div>
                    )}
                  </div>
                )
              )}

              {evaluateQuery.data.data.riskProfile.whatAffectsWhat.length >
                0 && (
                <div className="rounded-[9px] border border-[#38BDF8]/30 bg-[#081522]/90 p-3 grid gap-1.5">
                  <span className="text-xs font-semibold text-[#BAE6FD]">
                    Causal Propagation Paths (whatAffectsWhat)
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
                    Explicit Unknown Gaps (Zero-Fake-Data Invariant)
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
              className="w-full bg-transparent text-xs text-[#EBF4FA] outline-none"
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
            <div className="text-xs text-[#90A8BC] py-3">
              Searching OctoDB Hybrid RAG &amp; curated statutes...
            </div>
          ) : regulationsQuery.data ? (
            <div className="grid gap-2.5">
              <div className="flex flex-wrap gap-2 text-[11px] font-mono-code">
                <span className="px-2 py-0.5 rounded border border-[#00F59B]/40 bg-[#00F59B]/10 text-[#00F59B]">
                  Active: {regulationsQuery.data.data.activeRules.length}
                </span>
                <span className="px-2 py-0.5 rounded border border-[#F59E0B]/40 bg-[#3B2609]/60 text-[#FDE68A]">
                  Pending Bills (Isolated):{" "}
                  {regulationsQuery.data.data.pendingProposals.length}
                </span>
                <span className="px-2 py-0.5 rounded border border-[#F87171]/40 bg-[#3F1215]/60 text-[#FECACA]">
                  Recalls / Enforcement:{" "}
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
                  {g}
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
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[#EBF4FA]">
                Stacked Duty &amp; FTA Lookup (/v1/tariffs/lookup)
              </span>
              <div className="flex gap-1">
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

            <div className="grid grid-cols-3 gap-1.5">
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

            {(tariffsQuery.data?.data.tariffs ?? []).map((t) => (
              <div
                key={`${t.hs6Code}-${t.originId}-${t.destinationId}`}
                className="rounded-[8px] border border-[#38BDF8]/30 bg-[#081522] p-2.5 grid gap-1"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono-code text-xs font-semibold text-[#EBF4FA]">
                    HS {t.hs6Code} ({t.originId.toUpperCase()} →{" "}
                    {t.destinationId.toUpperCase()})
                  </span>
                  <span className="font-mono-code text-xs font-bold text-[#FDE68A]">
                    {t.stackedNonFtaPct}% stacked
                    {t.ftaProgram
                      ? ` · ${t.bestFtaPct}% ${t.ftaProgram}`
                      : ""}
                  </span>
                </div>
                {t.breakdown.map((b, i) => (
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
                {t.ftaProgram && (
                  <div className="text-[11px] text-[#00F59B]">
                    Preferential {t.ftaProgram}: {t.bestFtaPct}% (Requires{" "}
                    {t.requiredRvcPct ?? 50}% Regional Value Content)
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
                CSL Restricted Party &amp; 50% Contagion (/v1/entities/screen)
              </span>
              <div className="flex gap-1">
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
              placeholder="Enter supplier, manufacturer, or investor name..."
              className="h-8 rounded border border-[#94C5E8]/22 bg-[#04080B] px-2.5 text-xs text-[#EBF4FA] outline-none"
            />

            {(entityScreenQuery.data?.data.hits ?? []).length === 0 ? (
              <div className="text-xs text-[#00F59B] inline-flex items-center gap-1.5">
                <ShieldCheck size={13} />
                <span>
                  0 CSL hits for &ldquo;{entityQuery}&rdquo; (normalized:{" "}
                  <code>
                    {entityScreenQuery.data?.data.normalizedTokens || "—"}
                  </code>
                  )
                </span>
              </div>
            ) : (
              entityScreenQuery.data?.data.hits.map((h) => (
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
                    Effect: {h.effectiveRestriction}
                    {h.inheritedViaOwnershipContagion && h.parentEntityName
                      ? ` · Flagged via >=50% ownership contagion from ${h.parentEntityName}`
                      : ""}
                  </span>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* TAB 4: MCP JSON-RPC 2.0 Config & OpenAPI Spec */}
      {tab === "mcp" && (
        <div className="grid gap-3">
          <div className="rounded-[10px] border border-[#00F59B]/35 bg-[#061822]/90 p-3 grid gap-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[#EBF4FA]">
                Claude Desktop / Cursor MCP Config (/v1/mcp)
              </span>
              <button
                type="button"
                onClick={() => void copyText("mcp-json", mcpConfigJson)}
                className="px-2.5 py-1 rounded-[6px] border border-[#00F59B]/50 bg-[#00F59B]/16 text-[#00F59B] hover:bg-[#00F59B]/26 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
              >
                {copiedKey === "mcp-json" ? (
                  <Check size={11} />
                ) : (
                  <Copy size={11} />
                )}
                <span>
                  {copiedKey === "mcp-json" ? "Copied" : "Copy MCP JSON"}
                </span>
              </button>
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
      <div className="border-t border-[#94C5E8]/15 pt-2.5 grid gap-2">
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setShowRawJson((v) => !v)}
            className="text-xs font-semibold text-[#7DD3FC] hover:underline inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Code2 size={13} />
            <span>
              {showRawJson
                ? "Hide Raw /v1 ApiEnvelope JSON"
                : "Inspect Raw /v1 ApiEnvelope JSON"}
            </span>
          </button>
          {activeRawEnvelope && (
            <button
              type="button"
              onClick={() =>
                void copyText(
                  "raw-json",
                  JSON.stringify(activeRawEnvelope, null, 2)
                )
              }
              className="px-2 py-1 rounded border border-[#94C5E8]/20 bg-[#0D1924] text-[11px] text-[#C2D6E6] hover:text-[#EBF4FA] inline-flex items-center gap-1 cursor-pointer"
            >
              {copiedKey === "raw-json" ? (
                <Check size={11} className="text-[#00F59B]" />
              ) : (
                <Copy size={11} />
              )}
              <span>Copy JSON</span>
            </button>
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
}
