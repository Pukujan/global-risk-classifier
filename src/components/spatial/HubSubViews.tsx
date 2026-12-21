import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  AlertTriangle,
  ArrowUpRight,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Copy,
  Database,
  Download,
  ExternalLink,
  FileSpreadsheet,
  FileText,
  FileUp,
  Info,
  RefreshCw,
  Scale,
  Search,
  ShieldAlert,
  ShieldCheck,
  Ship,
  Sparkles,
  Terminal,
  TrendingUp,
  XCircle,
} from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  XAxis,
  YAxis,
} from "recharts";
import type {
  ApiEnvelope,
  CorridorDisruptionForecast,
  EffectiveLaneTariff,
  EntityScreeningHit,
  V1RegulationsSearchResponse,
} from "../../../server/dataModel.js";
import type { SupplyChainAnalysis } from "../../../server/supplyChainEngine.js";
import type { GoldenSuiteReport } from "../../../server/goldenBenchmark.js";
import type { ProductSpec, RouteStop } from "../../../server/types.js";
import type { ProjectIngestResult } from "../../../server/projectIngest.js";
import type { ComplianceAnalyticsData } from "../AnalyticsDropdown.js";
import {
  filterCorridorsForRoute,
  formatCorridorName,
} from "../../lib/analyticsPivot.js";
import {
  FEED_PORTAL_MAP,
  SANCTIONS_REGISTRY_PORTALS,
} from "../../lib/sourceCatalog.js";
import type { EvidenceDrawerTarget } from "./EvidenceDrawer.js";
import { Badge } from "@/components/ui/badge";
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from "@/components/ui/chart";

const CARD_CLS =
  "rounded-xl border border-border bg-card p-4 sm:p-5 text-card-foreground";

const SAMPLE_FILES: Array<{
  id: string;
  title: string;
  subtitle: string;
  fileName: string;
  mimeType: string;
  note: string;
  content: string;
}> = [
  {
    id: "drone-bom",
    title: "Agricultural Drone Sprayer BOM",
    subtitle: "6-part CSV with origins, HS hints & brushless motors",
    fileName: "agri-drone-sprayer-bom.csv",
    mimeType: "text/csv",
    note: "Screen Agricultural Drone Sprayer BOM for India import (CN -> IN)",
    content: [
      "part_number,component,hs_code,origin,manufacturer,notes",
      "FRAME-CF-20L,Carbon X-Frame Airframe,880699,CN,Shenzhen Aeroframe Ltd,Carbon structural chassis",
      "FC-TW-V4,Flight Controller Board,854231,TW,Formosa Avionics Inc,Navigation MCU + IMU",
      "MOTOR-BL-6S,Brushless Propulsion Motor,850132,CN,Dongguan Thrust Co,4x outrunner stator motors",
      "PUMP-BR-12V,Agricultural Spray Tank & Nozzle Boom,842482,CN,Ningbo Fluidics,Brass 4-nozzle pressure boom",
      "BAT-LI-22AH,Lithium Flight Battery Pack,850760,CN,CellCore Power Systems,22Ah 12S LiPo UN 38.3",
      "GEN-RADAR-01,Terrain Avoidance Radar Sensor,852610,KR,Seoul Sense Corp,Millimeter-wave module",
    ].join("\n"),
  },
  {
    id: "valid-cert",
    title: "Valid UL 2271 Battery Certificate",
    subtitle: "Exact matching model + accredited lab number",
    fileName: "UL2271-Cert-BAT-LI-22AH.txt",
    mimeType: "text/plain",
    note: "Verify safety certificate against battery model BAT-LI-22AH",
    content: [
      "CERTIFICATE OF COMPLIANCE",
      "Standard: UL 2271 & UN 38.3",
      "Product: Lithium-Ion Light Electric & UAV Flight Battery Pack",
      "Model Number: BAT-LI-22AH",
      "Accredited Lab: Intertek Testing Services (Lab ID ITL-44920)",
      "Issue Date: 2026-08-14",
      "Status: PASS — Thermal runaway propagation & crush tests verified.",
    ].join("\n"),
  },
  {
    id: "wrong-model-cert",
    title: "Wrong-Model Certificate Mismatch",
    subtitle: "Tests automatic block when model number mismatches",
    fileName: "UL2271-WrongModel-X99.txt",
    mimeType: "text/plain",
    note: "Verify certificate against active battery model BAT-LI-22AH",
    content: [
      "CERTIFICATE OF COMPLIANCE",
      "Standard: UL 2271",
      "Model Number: LEGACY-PACK-X99",
      "Accredited Lab: UL Solutions (File MH-88012)",
      "Issue Date: 2024-03-11",
      "Note: Issued for unrelated indoor scooter pack X99.",
    ].join("\n"),
  },
  {
    id: "robotics-bom",
    title: "Robotics BOM + Subsidiary Check",
    subtitle: "Tests multi-part HS lookup + corporate parent screening",
    fileName: "robotics-actuator-bom.csv",
    mimeType: "text/csv",
    note: "Screen 6-axis industrial robot BOM and corporate ownership",
    content: [
      "part_number,component,hs_code,origin,manufacturer,notes",
      "ACT-HARM-80,Harmonic Servo Actuator,850152,JP,Kyoto Motion Drives,Zero-backlash strain wave gear",
      "CTRL-FPGA-9,Motion Safety PLC Module,853710,DE,Munich Control GmbH,EtherCAT dual-channel",
      "LIDAR-3D-16,Optical Vision Gimbal,901380,US,Boston Photonics Corp,Time-of-flight head",
      "CHASSIS-AL,Cast Aluminum Manipulator Base,847990,VN,Haiphong Precision Alloy,Machined housing",
    ].join("\n"),
  },
];

export function ThreeTierTruthRibbon({
  hasProduct,
  hasUploadedDocs,
  onOpenUploads,
}: {
  hasProduct: boolean;
  hasUploadedDocs: boolean;
  onOpenUploads: () => void;
}) {
  return (
    <div className="rounded-xl border border-[#DCE3EE] bg-[#FFFFFF] p-3.5 flex flex-wrap items-center justify-between gap-3">
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <span className="inline-flex items-center gap-1.5 rounded-md border border-[#DCE3EE] bg-[#F5F7FA] px-2.5 py-1 font-medium text-[#0F172A]">
          <span
            className={`size-2 rounded-full ${
              hasUploadedDocs ? "bg-[#15368A]" : "bg-[#94A3B8]"
            }`}
          />
          1. Uploaded Factory Files:{" "}
          <strong className={hasUploadedDocs ? "text-[#15368A]" : "text-[#5B677A]"}>
            {hasUploadedDocs ? "Active" : "None attached"}
          </strong>
        </span>

        <span className="inline-flex items-center gap-1.5 rounded-md border border-[#DCE3EE] bg-[#F5F7FA] px-2.5 py-1 font-medium text-[#0F172A]">
          <span
            className={`size-2 rounded-full ${
              hasProduct ? "bg-[#7B8FB5]" : "bg-[#94A3B8]"
            }`}
          />
          2. Part Breakdown:{" "}
          <strong className="text-[#0F172A]">
            {hasUploadedDocs
              ? "Factory verified"
              : hasProduct
              ? "Estimated starter blueprint"
              : "Waiting for product"}
          </strong>
        </span>

        <span className="inline-flex items-center gap-1.5 rounded-md border border-[#DCE3EE] bg-[#F5F7FA] px-2.5 py-1 font-medium text-[#0F172A]">
          <span className="size-2 rounded-full bg-[#9CD615]" />
          3. Official Rules &amp; Lists: <strong className="text-[#15368A]">Verified Feeds</strong>
        </span>
      </div>

      {!hasUploadedDocs && (
        <button
          type="button"
          onClick={onOpenUploads}
          className="px-3 py-1.5 rounded-[7px] bg-[#15368A] hover:bg-[#0F296B] text-[#FFFFFF] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
        >
          <FileUp size={13} />
          <span>Upload BOM / Certs</span>
        </button>
      )}
    </div>
  );
}

export function SuppliersView({
  supplyChain,
  routeStops,
  hasUploadedDocs,
  onOpenUploads,
  onAskRule,
  onInspectEvidence,
}: {
  supplyChain: SupplyChainAnalysis | null;
  routeStops: RouteStop[];
  hasUploadedDocs: boolean;
  onOpenUploads: () => void;
  onAskRule: (q: string) => void;
  onInspectEvidence?: (target: EvidenceDrawerTarget) => void;
}) {
  const [queryName, setQueryName] = useState("");
  const [submittedName, setSubmittedName] = useState("");
  const [countryFilter, setCountryFilter] = useState("");

  const screenQuery = useQuery<
    ApiEnvelope<{
      query: string;
      coverageStatus: "verified_full" | "unverified_coverage";
      hits: EntityScreeningHit[];
    }>
  >({
    queryKey: ["v1-entity-screen-hub", submittedName, countryFilter],
    enabled: Boolean(submittedName.trim()),
    queryFn: async () => {
      const sp = new URLSearchParams({ name: submittedName.trim() });
      if (countryFilter.trim()) sp.set("country", countryFilter.trim().toLowerCase());
      const res = await fetch(`/v1/entities/screen?${sp.toString()}`);
      return res.json();
    },
  });

  const hits = screenQuery.data?.data?.hits ?? [];
  const coverage = screenQuery.data?.data?.coverageStatus;
  const parts = supplyChain?.components ?? [];

  return (
    <div id="hub-suppliers" className="grid gap-5">
      <ThreeTierTruthRibbon
        hasProduct={Boolean(supplyChain)}
        hasUploadedDocs={hasUploadedDocs}
        onOpenUploads={onOpenUploads}
      />

      {/* Interactive Sanctions & GLEIF Ownership Screening */}
      <section className={CARD_CLS}>
        <div className="flex flex-wrap items-start justify-between gap-3 mb-4">
          <h2 className="m-0 text-base font-semibold text-[#0F172A]">
            Company, Contractor &amp; Corporate Parent Screening
          </h2>
          {coverage && (
            <Badge
              className={
                coverage === "verified_full"
                  ? "border-[#15368A]/25 bg-[#EEF2F7] text-[#15368A]"
                  : "border-[#E64528]/35 bg-[#FEF2F2] text-[#E64528]"
              }
            >
              {coverage === "verified_full" ? "All Feeds Verified" : "Partial Coverage"}
            </Badge>
          )}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (queryName.trim()) setSubmittedName(queryName.trim());
          }}
          className="grid grid-cols-1 sm:grid-cols-[1fr_7rem_auto] items-end gap-2 mb-4"
        >
          <label className="grid gap-1 text-[11px] font-medium text-[#5B677A]">
            Supplier or Entity Name
            <span className="relative">
              <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-[#5B677A]" />
              <input
                value={queryName}
                onChange={(e) => setQueryName(e.target.value)}
                aria-label="Supplier or factory name"
                className="w-full h-10 pl-8 pr-3 rounded-[8px] border border-[#DCE3EE] bg-[#F5F7FA] text-xs text-[#0F172A] outline-none focus:border-[#15368A]"
              />
            </span>
          </label>
          <label className="grid gap-1 text-[11px] font-medium text-[#5B677A]">
            Country
            <input
              value={countryFilter}
              onChange={(e) => setCountryFilter(e.target.value)}
              aria-label="Country code filter"
              className="w-full h-10 px-3 rounded-[8px] border border-[#DCE3EE] bg-[#F5F7FA] text-xs font-mono-code text-[#0F172A] outline-none focus:border-[#15368A]"
            />
          </label>
          <button
            type="submit"
            className="h-10 px-4 rounded-[8px] bg-[#15368A] hover:bg-[#0F296B] text-[#FFFFFF] text-xs font-semibold cursor-pointer"
          >
            Screen Entity
          </button>
        </form>

        {!submittedName.trim() ? (
          <div className="rounded-[8px] border border-[#DCE3EE] bg-[#F5F7FA] p-3 text-xs text-[#475569] flex flex-wrap items-center justify-between gap-2">
            <span>
              Type any supplier, factory, or parent company above to screen against official sanctions &amp; forced-labor lists
              {routeStops.length ? ` along ${routeStops.map((s) => s.id.toUpperCase()).join(" → ")}` : ""}.
            </span>
            <button
              type="button"
              onClick={() => {
                setQueryName("Huawei");
                setSubmittedName("Huawei");
              }}
              className="px-2.5 py-1 rounded-[6px] border border-[#DCE3EE] bg-[#FFFFFF] hover:border-[#15368A] text-[11px] font-semibold text-[#15368A] cursor-pointer"
            >
              Try sample entity check
            </button>
          </div>
        ) : screenQuery.isFetching ? (
          <div className="text-xs text-[#5B677A] py-4">Checking official sanctions &amp; UFLPA lists…</div>
        ) : hits.length === 0 ? (
          <div className="rounded-[8px] border border-[#DCE3EE] bg-[#F5F7FA] p-3 text-xs text-[#475569] flex items-center justify-between gap-2">
            <span>
              No exact sanctions hit returned for <strong>{submittedName}</strong>
              {routeStops.length ? ` along ${routeStops.map((s) => s.id.toUpperCase()).join(" → ")}` : ""}. Always verify private Tier-2 subcontractors via legal name or LEI.
            </span>
          </div>
        ) : (
          <div className="grid gap-2.5">
            {hits.slice(0, 8).map((h) => (
              <div
                key={h.entityId}
                className="rounded-[8px] border border-[#E64528]/35 bg-[#FEF2F2]/60 p-3 flex flex-wrap items-start justify-between gap-2"
              >
                <div className="grid gap-0.5">
                  <div className="flex items-center gap-2">
                    <ShieldAlert size={14} className="text-[#E64528] shrink-0" />
                    <span className="text-xs font-semibold text-[#0F172A]">{h.canonicalName}</span>
                    <span className="px-1.5 py-0.5 rounded bg-[#E64528] text-[#FFFFFF] font-mono-code text-[10px] font-bold">
                      LOCK · {Math.round(h.matchScore * 100)}%
                    </span>
                  </div>
                    <div className="text-[11px] text-[#5B677A]">
                    Program: <strong>{h.effectiveProgram}</strong> · Effect: {h.effectiveRestriction}
                    {h.inheritedViaOwnershipContagion && h.parentEntityName
                      ? ` · Parent: ${h.parentEntityName}`
                      : ""}
                    {h.countryCode ? ` · Country: ${h.countryCode.toUpperCase()}` : ""}
                  </div>
                </div>
                {h.sourceUrl && (
                  <a
                    href={h.sourceUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="text-xs font-semibold text-[#15368A] hover:underline inline-flex items-center gap-1"
                  >
                    <span>Official record</span>
                    <ExternalLinkFallback />
                  </a>
                )}
              </div>
            ))}
          </div>
        )}

        <div className="mt-4 pt-3.5 border-t border-[#DCE3EE] grid gap-2">
          <div className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#5B677A]">
            Official Screening Registries
          </div>
          <div className="flex flex-wrap gap-1.5">
            {SANCTIONS_REGISTRY_PORTALS.map((portal) => (
              <a
                key={portal.url}
                href={portal.url}
                target="_blank"
                rel="noreferrer"
                className="rounded-full border border-[#DCE3EE] bg-[#F8FAFC] hover:border-[#15368A] hover:text-[#15368A] px-2.5 py-1 text-[11px] font-medium text-[#0F172A] inline-flex items-center gap-1 transition-colors"
              >
                <span>{portal.label}</span>
                <ExternalLink size={10} className="text-[#5B677A] shrink-0" />
              </a>
            ))}
          </div>
        </div>
      </section>

      {/* Active Product Part Suppliers & Private Contractor Gaps */}
      <section className={CARD_CLS}>
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <div>
            <h3 className="m-0 text-sm font-semibold text-[#0F172A]">
              Part-by-Part Vendor &amp; Contractor Readiness
            </h3>
            <p className="m-0 mt-0.5 text-xs text-[#5B677A]">
              {hasUploadedDocs
                ? "Showing uploaded supplier names screened against public lists."
                : "No private supplier names uploaded yet — Tier-2 contractors stay honestly flagged unverified until you attach a BOM or vendor table."}
            </p>
          </div>
        </div>

        {parts.length === 0 ? (
          <div className="rounded-[8px] border border-[#DCE3EE] bg-[#F5F7FA] p-4 text-xs text-[#5B677A]">
            Pick a product or upload a Parts List to audit part-level suppliers and corporate parents.
          </div>
        ) : (
          <div className="grid gap-2">
            {parts.map((comp) => (
              <div
                key={comp.id}
                className="rounded-[8px] border border-[#DCE3EE] bg-[#F5F7FA]/70 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2"
              >
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-[#0F172A]">{comp.component}</div>
                  <div className="text-[11px] text-[#5B677A]">
                    Origin: <strong>{comp.primaryOriginName}</strong> · Hub note: {comp.whereToSource}
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <span
                    className={`px-2 py-0.5 rounded text-[11px] font-medium ${
                      hasUploadedDocs
                        ? "border border-[#15368A]/25 bg-[#FFFFFF] text-[#15368A]"
                        : "border border-[#D97706]/35 bg-[#FFFBEB] text-[#B45309]"
                    }`}
                  >
                    {hasUploadedDocs ? "BOM Linked" : "Vendor Unverified"}
                  </span>
                  {onInspectEvidence && (
                    <button
                      type="button"
                      onClick={() =>
                        onInspectEvidence({
                          kind: "supplier_part",
                          part: comp,
                          hasUploadedDocs,
                        })
                      }
                      className="px-2.5 py-1 rounded-[6px] border border-[#DCE3EE] bg-[#FFFFFF] hover:border-[#15368A] text-[11px] font-semibold text-[#0F172A] hover:text-[#15368A] inline-flex items-center gap-1 cursor-pointer"
                    >
                      <span>Sources</span>
                      <ArrowUpRight size={11} />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() =>
                      onAskRule(
                        `Screen third-party supplier & GLEIF corporate ownership risks for "${comp.component}" sourced from ${comp.primaryOriginName}.`
                      )
                    }
                    className="px-2.5 py-1 rounded-[6px] border border-[#DCE3EE] bg-[#FFFFFF] hover:border-[#15368A] text-[11px] font-semibold text-[#15368A] cursor-pointer"
                  >
                    Check ownership
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

function ExternalLinkFallback() {
  return <ArrowUpRight size={12} />;
}

export function TariffsView({
  supplyChain,
  routeStops,
  onAskRule,
  onInspectEvidence,
}: {
  supplyChain: SupplyChainAnalysis | null;
  routeStops: RouteStop[];
  onAskRule: (q: string) => void;
  onInspectEvidence?: (target: EvidenceDrawerTarget) => void;
}) {
  const defaultOrigin =
    routeStops.find((s) => s.role === "origin")?.id ??
    supplyChain?.components?.[0]?.primaryOriginId ??
    "";
  const defaultDest =
    routeStops.find((s) => s.role === "sell" || s.role === "use")?.id ?? "";
  const defaultHsCode = supplyChain?.components?.[0]?.hs6Code ?? "";

  const [origin, setOrigin] = useState(defaultOrigin);
  const [destination, setDestination] = useState(defaultDest);
  const [hsCode, setHsCode] = useState(defaultHsCode);

  useEffect(() => {
    setOrigin(defaultOrigin);
  }, [defaultOrigin]);
  useEffect(() => {
    setDestination(defaultDest);
  }, [defaultDest]);
  useEffect(() => {
    if (defaultHsCode) setHsCode(defaultHsCode);
    else setHsCode("");
  }, [defaultHsCode]);

  const tariffQuery = useQuery<
    ApiEnvelope<{ origin: string; destination: string; hsCode: string | null; tariffs: EffectiveLaneTariff[] }>
  >({
    queryKey: ["v1-tariff-hub", origin, destination, hsCode],
    enabled: Boolean(origin.trim() && destination.trim()),
    queryFn: async () => {
      const sp = new URLSearchParams({ origin: origin.trim(), destination: destination.trim() });
      if (hsCode.trim()) sp.set("hsCode", hsCode.trim());
      const res = await fetch(`/v1/tariffs/lookup?${sp.toString()}`);
      return res.json();
    },
  });

  const tariffs = tariffQuery.data?.data?.tariffs ?? [];
  const gaps = tariffQuery.data?.unknownGaps ?? [];
  const parts = supplyChain?.components ?? [];

  return (
    <div id="hub-tariffs" className="grid gap-5">
      <section className={CARD_CLS}>
        <div className="flex flex-wrap items-start justify-between gap-3 mb-4">
          <h2 className="m-0 text-base font-semibold text-[#0F172A]">
            Stacked Duties &amp; HS Tariff Schedule Lookup
          </h2>
          <TrendingUp size={18} className="text-[#15368A]" />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 mb-4">
          <label className="grid min-w-0 gap-1 text-[11px] font-medium text-[#5B677A]">
            Origin Country Code
            <input
              value={origin}
              onChange={(e) => setOrigin(e.target.value)}
              className="h-9 w-full min-w-0 px-3 rounded-[7px] border border-[#DCE3EE] bg-[#F5F7FA] text-xs font-mono-code text-[#0F172A] outline-none focus:border-[#15368A]"
            />
          </label>
          <label className="grid min-w-0 gap-1 text-[11px] font-medium text-[#5B677A]">
            Destination Market Code
            <input
              value={destination}
              onChange={(e) => setDestination(e.target.value)}
              className="h-9 w-full min-w-0 px-3 rounded-[7px] border border-[#DCE3EE] bg-[#F5F7FA] text-xs font-mono-code text-[#0F172A] outline-none focus:border-[#15368A]"
            />
          </label>
          <label className="grid min-w-0 gap-1 text-[11px] font-medium text-[#5B677A]">
            HS6 / HS8 Code
            <input
              value={hsCode}
              onChange={(e) => setHsCode(e.target.value)}
              className="h-9 w-full min-w-0 px-3 rounded-[7px] border border-[#DCE3EE] bg-[#F5F7FA] text-xs font-mono-code text-[#0F172A] outline-none focus:border-[#15368A]"
            />
          </label>
        </div>

        {tariffs.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[#DCE3EE] text-[11px] text-[#5B677A]">
                  <th className="py-2 pr-3 font-semibold">HS Code</th>
                  <th className="py-2 pr-3 font-semibold">Corridor</th>
                  <th className="py-2 pr-3 font-semibold">Base MFN</th>
                  <th className="py-2 pr-3 font-semibold">Surcharges</th>
                  <th className="py-2 pr-3 font-semibold">Stacked Total</th>
                  <th className="py-2 font-semibold text-right">Sources</th>
                </tr>
              </thead>
              <tbody>
                {tariffs.slice(0, 12).map((t) => {
                  const mfnPct =
                    t.breakdown.find((b) => b.dutyLayer === "MFN_BASE")?.ratePct ?? 0;
                  const extraPct = Math.max(0, Math.round((t.stackedNonFtaPct - mfnPct) * 10) / 10);
                  return (
                    <tr
                      key={`${t.hs6Code}-${t.originId}-${t.destinationId}`}
                      onClick={() => onInspectEvidence?.({ kind: "tariff", tariff: t })}
                      className={`border-b border-[#DCE3EE]/70 transition-colors ${
                        onInspectEvidence ? "hover:bg-[#F5F7FA] cursor-pointer" : ""
                      }`}
                    >
                      <td className="py-2.5 pr-3 font-mono-code font-semibold text-[#15368A]">{t.hs6Code}</td>
                      <td className="py-2.5 pr-3 font-mono-code">
                        {t.originId.toUpperCase()} → {t.destinationId.toUpperCase()}
                      </td>
                      <td className="py-2.5 pr-3 font-mono-code">{mfnPct}%</td>
                      <td className="py-2.5 pr-3 font-mono-code">
                        {extraPct}%{t.ftaProgram && t.bestFtaPct !== null ? ` (${t.ftaProgram} ${t.bestFtaPct}%)` : ""}
                      </td>
                      <td className="py-2.5 pr-3 font-mono-code font-bold text-[#0F172A]">
                        {t.stackedNonFtaPct}%
                      </td>
                      <td className="py-2.5 text-right">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onInspectEvidence?.({ kind: "tariff", tariff: t });
                          }}
                          className="text-[11px] font-semibold text-[#15368A] hover:underline inline-flex items-center gap-0.5 cursor-pointer"
                        >
                          <span>Sources</span>
                          <ArrowUpRight size={11} />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : !origin.trim() || !destination.trim() ? (
          <div className="rounded-[10px] border border-dashed border-[#CBD5E1] bg-[#F8FAFC] p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="grid gap-1">
              <strong className="text-sm font-semibold text-[#0F172A]">
                No trade route searched yet
              </strong>
              <p className="m-0 text-xs text-[#5B677A] leading-relaxed">
                Ask Chat about a product and trade route to view matching duties and tariff schedules here — no pre-filled sample rows.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onAskRule("Compare import duties for my product and route")}
              className="shrink-0 h-8 px-3 rounded-[8px] border border-[#15368A] bg-[#15368A] text-[#FFFFFF] hover:bg-[#0F296B] text-xs font-semibold cursor-pointer"
            >
              Ask Chat
            </button>
          </div>
        ) : (
          <div className="rounded-[8px] border border-[#DCE3EE] bg-[#F5F7FA] p-3 text-xs text-[#5B677A]">
            {gaps[0] ?? "Enter an origin, destination, and HS code (e.g. 850760, 880699, 850132) to view stacked duty math."}
          </div>
        )}
      </section>

      {parts.length > 0 && (
        <section className={CARD_CLS}>
          <h3 className="m-0 mb-3 text-sm font-semibold text-[#0F172A]">
            Active Product Hub &amp; Tariff Comparison
          </h3>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[#DCE3EE] text-[11px] text-[#5B677A]">
                  <th className="py-2 pr-3 font-semibold">Part</th>
                  <th className="py-2 pr-3 font-semibold">Current Origin</th>
                  <th className="py-2 pr-3 font-semibold">Alternate Hub</th>
                  <th className="py-2 pr-3 font-semibold">Duty Delta</th>
                  <th className="py-2 font-semibold">Action</th>
                </tr>
              </thead>
              <tbody>
                {parts.map((p) => (
                  <tr key={p.id} className="border-b border-[#DCE3EE]/70">
                    <td className="py-2.5 pr-3 font-medium text-[#0F172A]">{p.component}</td>
                    <td className="py-2.5 pr-3">
                      {p.primaryOriginName} <span className="font-mono-code text-[#5B677A]">({p.primaryTariffPct}%)</span>
                    </td>
                    <td className="py-2.5 pr-3">
                      {p.alternateOriginName} <span className="font-mono-code text-[#15368A]">({p.alternateTariffPct}%)</span>
                    </td>
                    <td className="py-2.5 pr-3 font-mono-code font-semibold text-[#15368A]">
                      {p.primaryTariffPct - p.alternateTariffPct > 0
                        ? `-${p.primaryTariffPct - p.alternateTariffPct}% savings`
                        : "Neutral"}
                    </td>
                    <td className="py-2.5">
                      <div className="flex flex-wrap items-center gap-2.5">
                        {onInspectEvidence && (
                          <button
                            type="button"
                            onClick={() => onInspectEvidence({ kind: "part_tariff", part: p })}
                            className="text-[11px] font-semibold text-[#0F172A] hover:text-[#15368A] hover:underline inline-flex items-center gap-0.5 cursor-pointer"
                          >
                            <span>Sources</span>
                            <ArrowUpRight size={11} />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() =>
                            onAskRule(
                              `Compare exact stacked customs duties for "${p.component}" shipping from ${p.primaryOriginName} vs. ${p.alternateOriginName}.`
                            )
                          }
                          className="text-[11px] font-semibold text-[#15368A] hover:underline inline-flex items-center gap-1 cursor-pointer"
                        >
                          <span>Explain in Chat</span>
                          <ArrowUpRight size={12} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}

export function RulingsView({
  analytics,
  activeProducts,
  onAskRule,
  onInspectEvidence,
}: {
  analytics: ComplianceAnalyticsData | null;
  activeProducts: ProductSpec[];
  onAskRule: (q: string) => void;
  onInspectEvidence?: (target: EvidenceDrawerTarget) => void;
}) {
  const defaultQuery = activeProducts.map((p) => p.name).slice(0, 2).join(" ") || "";
  const [searchQ, setSearchQ] = useState(defaultQuery);
  const [submittedQ, setSubmittedQ] = useState(defaultQuery);

  useEffect(() => {
    setSearchQ(defaultQuery);
    setSubmittedQ(defaultQuery);
  }, [defaultQuery]);

  const searchQuery = useQuery<ApiEnvelope<V1RegulationsSearchResponse>>({
    queryKey: ["v1-regs-hub", submittedQ],
    enabled: Boolean(submittedQ.trim()),
    queryFn: async () => {
      const sp = new URLSearchParams({ q: submittedQ.trim(), limit: "12" });
      const res = await fetch(`/v1/regulations/search?${sp.toString()}`);
      return res.json();
    },
  });

  const docs = searchQuery.data?.data?.activeRules ?? [];
  const pendingSearch = searchQuery.data?.data?.pendingProposals ?? [];
  const upcoming = analytics?.futureOutlook ?? [];

  return (
    <div id="hub-alerts" className="grid gap-5">
      <section className={CARD_CLS}>
        <div className="flex flex-wrap items-start justify-between gap-3 mb-4">
          <h2 className="m-0 text-base font-semibold text-[#0F172A]">
            Customs Rulings, Official Laws &amp; Structured Legal Search
          </h2>
          <Scale size={18} className="text-[#15368A]" />
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (searchQ.trim()) setSubmittedQ(searchQ.trim());
          }}
          className="grid grid-cols-1 sm:grid-cols-[1fr_auto] items-end gap-2 mb-4"
        >
          <label className="grid gap-1 text-[11px] font-medium text-[#5B677A]">
            Rule, Standard, or Customs Keyword
            <span className="relative">
              <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-[#5B677A]" />
              <input
                value={searchQ}
                onChange={(e) => setSearchQ(e.target.value)}
                aria-label="Search customs rulings and regulations"
                className="w-full h-10 pl-8 pr-3 rounded-[8px] border border-[#DCE3EE] bg-[#F5F7FA] text-xs text-[#0F172A] outline-none focus:border-[#15368A]"
              />
            </span>
          </label>
          <button
            type="submit"
            className="h-10 px-4 rounded-[8px] bg-[#15368A] hover:bg-[#0F296B] text-[#FFFFFF] text-xs font-semibold cursor-pointer"
          >
            Search Rules
          </button>
        </form>

        <div className="grid gap-2.5">
          {docs.length === 0 ? (
            <div className="rounded-[8px] border border-[#DCE3EE] bg-[#F5F7FA] p-3 text-xs text-[#5B677A]">
              {searchQuery.isFetching
                ? "Searching statutory & regulatory corpus…"
                : `No indexed matches for "${submittedQ}". Try broader product or HS terms.`}
            </div>
          ) : (
            docs.map((doc) => (
              <div
                key={doc.docId}
                onClick={() =>
                  onInspectEvidence?.({
                    kind: "ruling",
                    item: {
                      title: doc.title,
                      jurisdictionId: doc.jurisdictionId,
                      jurisdictionName: doc.jurisdictionId.toUpperCase(),
                      statusLabel: "Active Rule",
                      dateLabel: doc.effectiveDate,
                      excerpt: doc.excerpt,
                      sourceUrl: doc.sourceUrl,
                      sourceLabel: `Official ${doc.jurisdictionId.toUpperCase()} record`,
                      domain: doc.scoreDomain,
                      askPrompt: `Explain how "${doc.title}" (${doc.jurisdictionId.toUpperCase()}) applies to my product.`,
                    },
                  })
                }
                className={`rounded-[8px] border border-[#DCE3EE] bg-[#F5F7FA]/65 p-3 flex flex-wrap items-start justify-between gap-2 transition-colors ${
                  onInspectEvidence ? "hover:border-[#15368A]/60 cursor-pointer" : ""
                }`}
              >
                <div className="grid gap-1 min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-mono-code text-[10px] font-semibold px-1.5 py-0.5 rounded bg-[#FFFFFF] border border-[#DCE3EE] text-[#15368A]">
                      {doc.jurisdictionId.toUpperCase()}
                    </span>
                    <span className="text-[11px] font-medium text-[#5B677A]">{doc.scoreDomain}</span>
                    {doc.effectiveDate && (
                      <span className="text-[11px] font-mono-code text-[#5B677A]">· {doc.effectiveDate}</span>
                    )}
                  </div>
                  <div className="text-xs font-semibold text-[#0F172A]">{doc.title}</div>
                  <p className="m-0 text-xs text-[#475569] line-clamp-2">{doc.excerpt}</p>
                </div>
                <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                  {doc.sourceUrl && /^https?:\/\//i.test(doc.sourceUrl) && (
                    <a
                      href={doc.sourceUrl}
                      target="_blank"
                      rel="noreferrer"
                      onClick={(e) => e.stopPropagation()}
                      className="px-2.5 py-1.5 rounded-[6px] border border-[#DCE3EE] bg-[#FFFFFF] hover:border-[#15368A] text-[11px] font-semibold text-[#0F172A] hover:text-[#15368A] inline-flex items-center gap-1"
                    >
                      <span>Official source</span>
                      <ExternalLink size={11} />
                    </a>
                  )}
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onAskRule(`Explain how "${doc.title}" (${doc.jurisdictionId.toUpperCase()}) applies to my product.`);
                    }}
                    className="px-2.5 py-1.5 rounded-[6px] border border-[#DCE3EE] bg-[#FFFFFF] hover:border-[#15368A] text-[11px] font-semibold text-[#15368A] inline-flex items-center gap-1 cursor-pointer shrink-0"
                  >
                    <span>Explain</span>
                    <ArrowUpRight size={12} />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
        {pendingSearch.length > 0 && (
          <div className="mt-4 pt-3 border-t border-[#DCE3EE] grid gap-2">
            <div className="text-[11px] font-mono-code uppercase tracking-wider text-[#5B677A]">
              Matching Pending Proposals (Planning Only)
            </div>
            {pendingSearch.slice(0, 4).map((p) => (
              <div
                key={p.docId}
                onClick={() =>
                  onInspectEvidence?.({
                    kind: "ruling",
                    item: {
                      title: p.title,
                      jurisdictionId: p.jurisdictionId,
                      jurisdictionName: p.jurisdictionId.toUpperCase(),
                      statusLabel: "Pending Proposal",
                      dateLabel: p.introducedDate,
                      excerpt: p.excerpt,
                      sourceUrl: p.sourceUrl,
                      sourceLabel: `Official ${p.jurisdictionId.toUpperCase()} proposal`,
                      domain: p.scoreDomain,
                    },
                  })
                }
                className={`rounded-[7px] border border-[#DCE3EE] bg-[#F5F7FA] px-3 py-2 text-xs text-[#0F172A] flex flex-wrap items-center justify-between gap-2 transition-colors ${
                  onInspectEvidence ? "hover:border-[#15368A]/60 cursor-pointer" : ""
                }`}
              >
                <span className="truncate flex-1 min-w-0">{p.jurisdictionId.toUpperCase()} · {p.title}</span>
                <div className="flex items-center gap-2 shrink-0">
                  {p.sourceUrl && /^https?:\/\//i.test(p.sourceUrl) && (
                    <a
                      href={p.sourceUrl}
                      target="_blank"
                      rel="noreferrer"
                      onClick={(e) => e.stopPropagation()}
                      className="text-[11px] font-semibold text-[#15368A] hover:underline inline-flex items-center gap-0.5"
                    >
                      <span>Source</span>
                      <ExternalLink size={10} />
                    </a>
                  )}
                  <Badge className="border-[#D97706]/30 bg-[#FFFBEB] text-[#B45309] shrink-0">Pending</Badge>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {upcoming.length > 0 && (
        <section className={CARD_CLS}>
          <h3 className="m-0 mb-3 text-sm font-semibold text-[#0F172A]">
            Upcoming Proposals &amp; Regulatory Effective Dates
          </h3>
          <div className="grid gap-2">
            {upcoming.slice(0, 8).map((u) => (
              <div
                key={`${u.id}-${u.title}`}
                onClick={() =>
                  onInspectEvidence?.({
                    kind: "ruling",
                    item: {
                      title: u.title,
                      jurisdictionName: u.jurisdictionName,
                      statusLabel: "Planning Only",
                      dateLabel: u.timeline,
                      excerpt: u.impact || "",
                      sourceUrl: u.sourceUrl,
                      sourceLabel: u.sourceTitle || "Official notice",
                    },
                  })
                }
                className={`rounded-[8px] border border-[#DCE3EE] bg-[#F5F7FA]/70 px-3 py-2 flex flex-wrap items-center justify-between gap-2 transition-colors ${
                  onInspectEvidence ? "hover:border-[#15368A]/60 cursor-pointer" : ""
                }`}
              >
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-semibold text-[#0F172A]">{u.title}</div>
                  <div className="text-[11px] text-[#5B677A]">
                    {u.jurisdictionName} · {u.timeline}
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {u.sourceUrl && /^https?:\/\//i.test(u.sourceUrl) && (
                    <a
                      href={u.sourceUrl}
                      target="_blank"
                      rel="noreferrer"
                      onClick={(e) => e.stopPropagation()}
                      className="text-[11px] font-semibold text-[#15368A] hover:underline inline-flex items-center gap-0.5"
                    >
                      <span>Source</span>
                      <ExternalLink size={10} />
                    </a>
                  )}
                  <Badge className="border-[#D97706]/30 bg-[#FFFBEB] text-[#B45309]">
                    Planning Only
                  </Badge>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

const LOGISTICS_CHART_CFG = {
  probabilityPct: {
    label: "30-Day Disruption Chance (%)",
    color: "#15368A",
  },
} satisfies ChartConfig;

export function LogisticsView({
  routeStops,
  onAskRule,
  onInspectEvidence,
}: {
  routeStops: RouteStop[];
  onAskRule: (q: string) => void;
  onInspectEvidence?: (target: EvidenceDrawerTarget) => void;
}) {
  const forecastsQuery = useQuery<ApiEnvelope<{ forecasts: CorridorDisruptionForecast[] }>>({
    queryKey: ["v1-corridors-forecasts-hub"],
    queryFn: async () => {
      const res = await fetch("/v1/corridors/forecasts");
      return res.json();
    },
  });

  const forecasts = forecastsQuery.data?.data?.forecasts ?? [];
  const activeRouteIds = new Set(
    routeStops.length > 0
      ? filterCorridorsForRoute(forecasts, routeStops).map((c) => c.corridorId)
      : []
  );
  const orderedForecasts = [...forecasts].sort((a, b) => {
    const aActive = activeRouteIds.has(a.corridorId) ? 1 : 0;
    const bActive = activeRouteIds.has(b.corridorId) ? 1 : 0;
    if (aActive !== bActive) return bActive - aActive;
    return b.disruptionProb30d - a.disruptionProb30d;
  });
  const chartRows = orderedForecasts.map((f) => ({
    corridorId: f.corridorId,
    label: formatCorridorName(f.corridorId),
    probabilityPct: Math.round(f.disruptionProb30d * 100),
    baseRatePct: Math.round(f.baselineRate30d * 100),
    isElevated: f.disruptionProb30d >= 0.4,
    forecast: f,
  }));

  return (
    <div id="hub-corridors" className="grid gap-5">
      <section className={CARD_CLS}>
        <div className="flex flex-wrap items-start justify-between gap-3 mb-4">
          <div className="grid gap-0.5">
            <h2 className="m-0 text-base font-semibold text-[#0F172A]">
              Maritime Chokepoints &amp; 30-Day Disruption Forecasts
            </h2>
            <p className="m-0 text-xs text-[#5B677A]">
              Click any bar or corridor card to inspect the forecast breakdown, ship-traffic signals, and official maritime sources.
            </p>
          </div>
          <Ship size={18} className="text-[#15368A]" />
        </div>

        {chartRows.length > 0 && (
          <div className="mb-5">
            <ChartContainer config={LOGISTICS_CHART_CFG} className="h-[240px] w-full aspect-auto">
              <BarChart data={chartRows} layout="vertical" margin={{ top: 6, right: 20, left: 10, bottom: 4 }}>
                <CartesianGrid stroke="#DCE3EE" horizontal={false} />
                <XAxis type="number" domain={[0, 100]} unit="%" tick={{ fill: "#5B677A", fontSize: 11 }} />
                <YAxis type="category" dataKey="label" width={132} tick={{ fill: "#0F172A", fontSize: 11 }} />
                <ChartTooltip content={<ChartTooltipContent />} />
                <Bar
                  dataKey="probabilityPct"
                  name="30-Day Disruption Risk %"
                  radius={[0, 5, 5, 0]}
                  className={onInspectEvidence ? "cursor-pointer" : undefined}
                  onClick={(barData) => {
                    const f = (barData as { forecast?: CorridorDisruptionForecast })?.forecast;
                    if (f && onInspectEvidence) {
                      onInspectEvidence({ kind: "corridor", forecast: f });
                    }
                  }}
                >
                  {chartRows.map((row) => (
                    <Cell key={row.corridorId} fill={row.isElevated ? "#E64528" : "#15368A"} />
                  ))}
                </Bar>
              </BarChart>
            </ChartContainer>
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {orderedForecasts.map((f) => {
            const pct = Math.round(f.disruptionProb30d * 100);
            const elevated = pct >= 40;
            const onActiveRoute = activeRouteIds.has(f.corridorId);
            return (
              <div
                key={f.corridorId}
                onClick={() => onInspectEvidence?.({ kind: "corridor", forecast: f })}
                className={`rounded-xl border p-3.5 grid gap-1.5 transition-colors ${
                  elevated
                    ? "border-[#E64528]/40 bg-[#FEF2F2]/40 hover:border-[#E64528]"
                    : onActiveRoute
                    ? "border-[#15368A]/45 bg-[#EEF2F7]/55 hover:border-[#15368A]"
                    : "border-[#DCE3EE] bg-[#F5F7FA]/65 hover:border-[#15368A]/60"
                } ${onInspectEvidence ? "cursor-pointer" : ""}`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                    <span className="text-xs font-semibold text-[#0F172A]">
                      {formatCorridorName(f.corridorId)}
                    </span>
                    {onActiveRoute && (
                      <span className="rounded-full border border-[#15368A]/30 bg-[#FFFFFF] px-1.5 py-0.5 text-[10px] font-semibold text-[#15368A]">
                        On your route
                      </span>
                    )}
                  </div>
                  <span
                    className={`font-mono-code text-sm font-bold ${
                      elevated ? "text-[#E64528]" : "text-[#15368A]"
                    }`}
                  >
                    {pct}%
                  </span>
                </div>
                <div className="text-[11px] text-[#5B677A]">
                  Confidence {Math.round(f.confidenceBand.low * 100)}–{Math.round(f.confidenceBand.high * 100)}% · PortWatch YoY:{" "}
                  {f.portwatchTransitDeltaPct === null
                    ? "Unavailable"
                    : `${f.portwatchTransitDeltaPct > 0 ? "+" : ""}${f.portwatchTransitDeltaPct}%`}{" "}
                  · GDELT 90d Z:{" "}
                  {f.gdeltZVol === null ? "Insufficient history" : f.gdeltZVol.toFixed(2)}
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onInspectEvidence?.({ kind: "corridor", forecast: f });
                    }}
                    className="text-[11px] font-semibold text-[#0F172A] hover:text-[#15368A] hover:underline inline-flex items-center gap-0.5 cursor-pointer"
                  >
                    <span>View sources &amp; breakdown</span>
                    <ArrowUpRight size={11} />
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onAskRule(
                        `Analyze shipping delay & insurance exposure on ${formatCorridorName(f.corridorId)} (${pct}% 30-day risk) and propose safer rerouting.`
                      );
                    }}
                    className="text-[11px] font-semibold text-[#15368A] hover:underline inline-flex items-center gap-1 cursor-pointer"
                  >
                    <span>Reroute options</span>
                    <ArrowUpRight size={12} />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}

export function UploadsView({
  hasUploadedDocs,
  uploadingFiles,
  onUploadFiles,
  onOpenProjects,
  lastIngestResult = null,
  onAskRule,
}: {
  hasUploadedDocs: boolean;
  uploadingFiles: boolean;
  onUploadFiles?: (files: File[], note?: string) => void;
  onOpenProjects?: () => void;
  lastIngestResult?: ProjectIngestResult | null;
  onAskRule?: (question: string) => void;
}) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [selectedSlotLabel, setSelectedSlotLabel] = useState("BOM / Spec / Certificate");
  const [loadingFullSample, setLoadingFullSample] = useState(false);
  const [partSearch, setPartSearch] = useState("");
  const [partFilter, setPartFilter] = useState<
    "all" | "confirmed" | "review" | "high_duty" | "missing_hs"
  >("all");
  const [partPage, setPartPage] = useState(0);
  const [pageQuestion, setPageQuestion] = useState("");
  const PAGE_SIZE = 25;

  useEffect(() => {
    setPartPage(0);
  }, [lastIngestResult, partSearch, partFilter]);

  const triggerSlotPicker = (slotLabel: string) => {
    setSelectedSlotLabel(slotLabel);
    inputRef.current?.click();
  };

  const runSamplePack = (sample: (typeof SAMPLE_FILES)[number]) => {
    if (!onUploadFiles || uploadingFiles) return;
    const file = new File([sample.content], sample.fileName, { type: sample.mimeType });
    onUploadFiles([file], sample.note);
  };

  const runFullScaleDossierSample = async () => {
    if (!onUploadFiles || uploadingFiles || loadingFullSample) return;
    setLoadingFullSample(true);
    try {
      const res = await fetch("/api/benchmarks/golden-packets/full-scale-drone-bom-dossier/download");
      if (!res.ok) return;
      const blob = await res.blob();
      const file = new File([blob], "full-scale-drone-bom-dossier.zip", {
        type: "application/zip",
      });
      onUploadFiles(
        [file],
        "Screen full-scale 85-part Excel BOM (.xlsx) and 6-page compliance dossier (.pdf)"
      );
    } finally {
      setLoadingFullSample(false);
    }
  };

  const allParts = lastIngestResult?.extractedParts ?? [];
  const summary = lastIngestResult?.bomScreeningSummary;
  const certs = lastIngestResult?.extractedCertificates ?? [];
  const files = lastIngestResult?.filesProcessed ?? [];
  const totalPages = files.reduce((acc, f) => acc + (f.pageCount ?? 0), 0);
  const totalSheets = files.reduce((acc, f) => acc + (f.sheetCount ?? 0), 0);
  const evalDateIso = new Date().toISOString().slice(0, 10);

  const isCertExpired = (expiryDate: string | null) => {
    if (!expiryDate) return false;
    const iso = expiryDate.match(/^(\d{4}-\d{2}-\d{2})/)?.[1];
    if (iso) return iso < evalDateIso;
    const ts = Date.parse(expiryDate);
    return Number.isFinite(ts) && new Date(ts).toISOString().slice(0, 10) < evalDateIso;
  };

  const filteredParts = allParts.filter((p) => {
    if (partFilter === "confirmed") {
      if (p.sanctionsVerdict !== "confirmed_match") return false;
    } else if (partFilter === "review") {
      if (p.sanctionsVerdict !== "potential_match") return false;
    } else if (partFilter === "high_duty") {
      if (typeof p.dutyPct !== "number" || p.dutyPct < 20) return false;
    } else if (partFilter === "missing_hs") {
      if ((p.hsCode ?? "").replace(/\D/g, "").length >= 4) return false;
    }
    const q = partSearch.trim().toLowerCase();
    if (!q) return true;
    return [p.name, p.partNumber, p.supplier, p.hsCode, p.originCountry, p.subAssembly, p.sourceSheet]
      .filter(Boolean)
      .some((v) => String(v).toLowerCase().includes(q));
  });

  const sortedParts =
    partFilter === "high_duty"
      ? [...filteredParts].sort((a, b) => (b.dutyPct ?? -1) - (a.dutyPct ?? -1))
      : filteredParts;

  const pageCount = Math.max(1, Math.ceil(sortedParts.length / PAGE_SIZE));
  const safePage = Math.min(partPage, pageCount - 1);
  const visibleParts = sortedParts.slice(safePage * PAGE_SIZE, (safePage + 1) * PAGE_SIZE);
  const confirmedSanctionsCount =
    summary?.confirmedSanctionsHitsCount ??
    allParts.filter((p) => p.sanctionsVerdict === "confirmed_match").length;
  const reviewSanctionsCount =
    summary?.reviewSanctionsHitsCount ??
    allParts.filter((p) => p.sanctionsVerdict === "potential_match").length;
  const highDutyCount =
    summary?.highDutyPartsCount ??
    allParts.filter((p) => typeof p.dutyPct === "number" && p.dutyPct >= 20).length;
  const missingHsCount = allParts.filter(
    (p) => (p.hsCode ?? "").replace(/\D/g, "").length < 4
  ).length;
  const dutyDest = summary?.dutyDestination ?? "US";
  const expiredCertCount = certs.filter((c) => isCertExpired(c.expiryDate)).length;
  const fileAlertCount = files.filter((f) => f.status === "error").length;

  return (
    <div id="hub-uploads" className="grid gap-5">
      <ThreeTierTruthRibbon
        hasProduct={true}
        hasUploadedDocs={hasUploadedDocs}
        onOpenUploads={() => triggerSlotPicker("BOM or Certificate")}
      />

      <input
        ref={inputRef}
        type="file"
        multiple
        accept=".csv,.tsv,.txt,.md,.json,.pdf,.xlsx,.xls,.zip"
        className="hidden"
        onChange={(e) => {
          const filesPicked = Array.from(e.target.files ?? []);
          if (filesPicked.length > 0 && onUploadFiles) {
            onUploadFiles(filesPicked, `Screen uploaded ${selectedSlotLabel}`);
          }
          e.target.value = "";
        }}
      />

      {/* 4 Clean Guided Upload Slots */}
      <section className={CARD_CLS}>
        <div className="flex flex-wrap items-start justify-between gap-3 mb-4">
          <div className="grid gap-0.5">
            <h2 className="m-0 text-base font-semibold text-foreground">
              Upload Factory Files for Exact Screening
            </h2>
            <p className="m-0 text-xs text-muted-foreground">
              Reads full multi-page PDFs, multi-sheet Excel (.xlsx) workbooks, CSV/TSV BOMs, and ZIP archives without cutting off rows.
            </p>
          </div>
          {onOpenProjects && (
            <button
              type="button"
              onClick={onOpenProjects}
              className="px-3 py-1.5 rounded-[7px] border border-border bg-secondary hover:border-[var(--accent)] text-xs font-semibold text-[var(--accent)] cursor-pointer"
            >
              Open Saved Projects
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {[
            { label: "Parts List (BOM CSV / XLSX)", desc: "Multi-sheet Excel & CSV — part numbers, HS codes & origins", icon: FileSpreadsheet },
            { label: "Product Spec Sheet (PDF)", desc: "Multi-page spec sheets, battery Wh, voltage & RF details", icon: FileText },
            { label: "Safety Certificate (UL / CE / UN 38.3)", desc: "Checks every page for model match, lab ID & expiry", icon: ShieldCheck },
            { label: "Supplier & Factory List", desc: "Screens every vendor row against official sanctions lists", icon: CheckCircle2 },
          ].map((slot) => {
            const Icon = slot.icon;
            return (
              <button
                key={slot.label}
                type="button"
                disabled={uploadingFiles || !onUploadFiles}
                onClick={() => triggerSlotPicker(slot.label)}
                className="rounded-xl border border-border bg-secondary/60 hover:border-[var(--accent)] hover:bg-card p-4 text-left flex items-start justify-between gap-3 cursor-pointer transition-colors disabled:opacity-50"
              >
                <div className="flex items-start gap-3">
                  <div className="h-9 w-9 rounded-lg border border-border bg-card flex items-center justify-center shrink-0">
                    <Icon size={17} className="text-[var(--accent)]" />
                  </div>
                  <div>
                    <div className="text-xs font-semibold text-foreground">{slot.label}</div>
                    <div className="text-[11px] text-muted-foreground mt-0.5">{slot.desc}</div>
                  </div>
                </div>
                <ArrowUpRight size={15} className="text-[var(--accent)] shrink-0 mt-0.5" />
              </button>
            );
          })}
        </div>
      </section>

      {/* Full-Scale Sample + One-Click Synthetic Sample Packs */}
      <section className={CARD_CLS}>
        <div className="flex items-center gap-2 mb-3">
          <Sparkles size={16} className="text-[var(--accent)]" />
          <h3 className="m-0 text-sm font-semibold text-foreground">
            One-Click Sample Files to Test Real Ingestion
          </h3>
        </div>

        <div className="mb-3 rounded-xl border border-[var(--accent)]/35 bg-secondary/75 p-3.5 flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0 grid gap-0.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-semibold text-foreground">
                Full-Scale 85-Part Excel BOM + 6-Page PDF Dossier
              </span>
              <Badge className="border-[var(--accent)]/30 bg-card text-[var(--accent)]">
                Recommended
              </Badge>
            </div>
            <div className="text-[11px] text-muted-foreground">
              2-sheet Excel workbook (85 parts) + 6-page compliance PDF with buried sanctions hits (rows 54 &amp; 78) and an expired FCC report on page 4.
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <a
              href="/api/benchmarks/golden-packets/full-scale-drone-bom-dossier/download"
              download="full-scale-drone-bom-dossier.zip"
              className="px-2.5 py-1.5 rounded-lg border border-border bg-card hover:border-[var(--accent)] text-[11px] font-semibold text-foreground inline-flex items-center gap-1"
            >
              <Download size={12} />
              <span>Download ZIP</span>
            </a>
            <button
              type="button"
              disabled={uploadingFiles || loadingFullSample || !onUploadFiles}
              onClick={() => void runFullScaleDossierSample()}
              className="px-3 py-1.5 rounded-lg bg-[#15368A] hover:bg-[#0F296B] text-[#FFFFFF] text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
            >
              <span>{loadingFullSample ? "Loading…" : "Test Full 85-Part BOM"}</span>
              <ArrowUpRight size={12} />
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          {SAMPLE_FILES.map((sample) => (
            <button
              key={sample.id}
              type="button"
              disabled={uploadingFiles || !onUploadFiles}
              onClick={() => runSamplePack(sample)}
              className="rounded-lg border border-border bg-card hover:border-[var(--accent)] hover:bg-secondary/60 px-3.5 py-2.5 text-left flex items-center justify-between gap-2 cursor-pointer transition-colors disabled:opacity-50"
            >
              <div className="min-w-0">
                <div className="text-xs font-semibold text-foreground truncate">{sample.title}</div>
                <div className="text-[11px] text-muted-foreground truncate">{sample.subtitle}</div>
              </div>
              <span className="px-2 py-1 rounded bg-[#15368A] text-[#FFFFFF] text-[10px] font-semibold inline-flex items-center gap-1 shrink-0">
                <span>Test</span>
                <ArrowUpRight size={11} />
              </span>
            </button>
          ))}
        </div>
        <div className="mt-3 flex items-center gap-1.5 text-[11px] text-muted-foreground">
          <Info size={13} className="shrink-0" />
          <span>Running a sample file streams live analysis through your backend ingestion &amp; screening pipeline.</span>
        </div>
      </section>

      {/* Interactive Ingested BOM & Document Inspector */}
      {lastIngestResult && (
        <section aria-label="Ingested package inspector" className={CARD_CLS}>
          <div className="flex flex-wrap items-start justify-between gap-3 mb-4">
            <div className="grid gap-0.5">
              <h3 className="m-0 text-base font-semibold text-foreground">
                Ingested Package: {lastIngestResult.projectTitle}
              </h3>
              <p className="m-0 text-xs text-muted-foreground">
                Every readable row, page, certificate, and supplier screening result from your latest upload.
              </p>
            </div>
            {onAskRule && (
              <div className="flex flex-wrap items-center gap-2">
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    const q = pageQuestion.trim();
                    if (!q) return;
                    onAskRule(q);
                    setPageQuestion("");
                  }}
                  className="flex items-center gap-1.5"
                >
                  <input
                    type="text"
                    value={pageQuestion}
                    onChange={(e) => setPageQuestion(e.target.value)}
                    placeholder="Ask Chat about any page or clause…"
                    aria-label="Ask Chat about any uploaded page or clause"
                    className="h-8 w-56 sm:w-64 px-2.5 rounded-lg border border-border bg-secondary/70 text-xs text-foreground placeholder:text-muted-foreground outline-none focus:border-[var(--accent)]"
                  />
                  <button
                    type="submit"
                    disabled={!pageQuestion.trim()}
                    className="h-8 px-2.5 rounded-lg border border-border bg-card hover:border-[var(--accent)] text-[11px] font-semibold text-foreground cursor-pointer disabled:opacity-45"
                  >
                    Ask
                  </button>
                </form>
                <button
                  type="button"
                  onClick={() =>
                    onAskRule(
                      `Summarize all flagged risks, confirmed sanctions hits, expired certificates, high-duty parts, and missing items from my uploaded package (${lastIngestResult.projectTitle}).`
                    )
                  }
                  className="h-8 px-3 rounded-lg bg-[#15368A] hover:bg-[#0F296B] text-[#FFFFFF] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Sparkles size={13} />
                  <span>Summarize Risks</span>
                </button>
              </div>
            )}
          </div>

          {/* 4 Summary KPI Tiles */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-5">
            <div className="rounded-xl border border-border bg-secondary/60 p-3">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                Files Processed
              </div>
              <div className="text-xl font-bold text-foreground mt-1">{files.length}</div>
              <div className="text-[11px] text-muted-foreground mt-0.5">
                {totalPages > 0 ? `${totalPages} PDF pages` : "0 PDF pages"}
                {totalSheets > 0 ? ` · ${totalSheets} sheets` : ""}
              </div>
              {lastIngestResult.indexedPageCount ? (
                <div className="text-[10px] text-[var(--accent)] font-medium mt-0.5">
                  {lastIngestResult.indexedPageCount} pages/tabs indexed for Chat Q&amp;A
                </div>
              ) : null}
            </div>
            <div className="rounded-xl border border-border bg-secondary/60 p-3">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                Parts Extracted
              </div>
              <div className="flex flex-wrap items-center gap-2 mt-1">
                <span className="text-xl font-bold text-foreground">{allParts.length}</span>
                {summary?.maxDutyPct !== null && summary?.maxDutyPct !== undefined && (
                  <Badge className="border-border bg-card text-foreground">
                    Max {summary.maxDutyPct}%
                  </Badge>
                )}
              </div>
              <div className="text-[11px] text-muted-foreground mt-0.5">
                {summary
                  ? `${summary.uniqueSuppliers} suppliers · ${summary.dutiesMatchedCount} duties (→ ${dutyDest})`
                  : "Parsed across upload"}
              </div>
            </div>
            <div className="rounded-xl border border-border bg-secondary/60 p-3">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                Certificates Checked
              </div>
              <div className="flex items-center gap-2 mt-1">
                <span className="text-xl font-bold text-foreground">{certs.length}</span>
                {expiredCertCount > 0 && (
                  <Badge className="border-[#DC2626]/40 bg-[#FEF2F2] text-[#B91C1C]">
                    {expiredCertCount} expired
                  </Badge>
                )}
              </div>
              <div className="text-[11px] text-muted-foreground mt-0.5">
                {certs.length > 0 ? "Isolated per file & page" : "No certificates detected"}
              </div>
            </div>
            <div className="rounded-xl border border-border bg-secondary/60 p-3">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                Sanctions &amp; File Alerts
              </div>
              <div className="flex flex-wrap items-center gap-1.5 mt-1">
                <span
                  className={`text-xl font-bold ${
                    confirmedSanctionsCount + fileAlertCount > 0
                      ? "text-[#DC2626]"
                      : "text-foreground"
                  }`}
                >
                  {confirmedSanctionsCount + fileAlertCount}
                </span>
                {confirmedSanctionsCount > 0 && (
                  <Badge className="border-[#DC2626]/40 bg-[#FEF2F2] text-[#B91C1C]">
                    {confirmedSanctionsCount} confirmed
                  </Badge>
                )}
                {reviewSanctionsCount > 0 && (
                  <Badge className="border-[#D97706]/40 bg-[#FFFBEB] text-[#B45309]">
                    {reviewSanctionsCount} review
                  </Badge>
                )}
              </div>
              <div className="text-[11px] text-muted-foreground mt-0.5">
                {fileAlertCount > 0 ? `${fileAlertCount} unreadable file(s)` : "All files parsed cleanly"}
              </div>
            </div>
          </div>

          {/* Files Read List */}
          {files.length > 0 && (
            <div className="mb-5">
              <h4 className="m-0 mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Files Read
              </h4>
              <div className="grid gap-1.5">
                {files.map((f, idx) => (
                  <div
                    key={`${f.name}-${idx}`}
                    className="rounded-lg border border-border bg-secondary/40 px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0 flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-foreground break-all">{f.name}</span>
                      <span className="text-[10px] uppercase font-mono-code px-1.5 py-0.5 rounded border border-border bg-card text-muted-foreground">
                        {f.kind}
                      </span>
                      {f.pageCount ? (
                        <span className="text-[11px] text-muted-foreground">{f.pageCount} pages</span>
                      ) : null}
                      {f.sheetCount ? (
                        <span className="text-[11px] text-muted-foreground">{f.sheetCount} sheets</span>
                      ) : null}
                      {f.rowCount !== undefined ? (
                        <span className="text-[11px] text-muted-foreground">{f.rowCount} rows</span>
                      ) : null}
                    </div>
                    <Badge
                      className={
                        f.status === "read"
                          ? "border-[#0F9D7A]/35 bg-[#ECFDF5] text-[#047857]"
                          : f.status === "error"
                          ? "border-[#DC2626]/40 bg-[#FEF2F2] text-[#B91C1C]"
                          : "border-border bg-card text-muted-foreground"
                      }
                    >
                      {f.status === "read" ? "Read" : f.status === "error" ? "Error" : "Skipped"}
                    </Badge>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Extracted Certificates Table */}
          {certs.length > 0 && (
            <div className="mb-5">
              <h4 className="m-0 mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Extracted Certificates
              </h4>
              <div className="overflow-x-auto rounded-lg border border-border">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-secondary/70 border-b border-border text-[10px] uppercase tracking-wider text-muted-foreground">
                      <th className="py-2 px-3 font-semibold">Standard</th>
                      <th className="py-2 px-3 font-semibold">Model</th>
                      <th className="py-2 px-3 font-semibold">Testing Lab</th>
                      <th className="py-2 px-3 font-semibold">Expiry Date</th>
                      <th className="py-2 px-3 font-semibold">Source / Page</th>
                      <th className="py-2 px-3 font-semibold">Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {certs.map((c, idx) => {
                      const expired = isCertExpired(c.expiryDate);
                      return (
                        <tr
                          key={`${c.standard}-${c.pageNumber ?? idx}-${idx}`}
                          className="border-b last:border-b-0 border-border bg-card"
                        >
                          <td className="py-2 px-3 font-semibold text-foreground">{c.standard}</td>
                          <td className="py-2 px-3 font-mono-code text-foreground">
                            {c.modelNumber ?? "—"}
                          </td>
                          <td className="py-2 px-3 text-muted-foreground">
                            {c.accreditationLab ?? "—"}
                          </td>
                          <td className="py-2 px-3 font-mono-code text-foreground">
                            {c.expiryDate ?? "—"}
                          </td>
                          <td className="py-2 px-3 text-muted-foreground">
                            {c.sourceFile ?? "upload"}
                            {c.pageNumber ? ` · p.${c.pageNumber}` : ""}
                          </td>
                          <td className="py-2 px-3">
                            <Badge
                              className={
                                expired
                                  ? "border-[#DC2626]/40 bg-[#FEF2F2] text-[#B91C1C]"
                                  : c.expiryDate
                                  ? "border-[#0F9D7A]/35 bg-[#ECFDF5] text-[#047857]"
                                  : "border-border bg-secondary text-muted-foreground"
                              }
                            >
                              {expired ? "Expired" : c.expiryDate ? "Valid" : "No date"}
                            </Badge>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Searchable, Filterable, Paginated BOM Parts Table */}
          {allParts.length > 0 && (
            <div>
              <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                <h4 className="m-0 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Bill of Materials ({filteredParts.length} of {allParts.length} parts)
                </h4>
                <div className="flex flex-wrap items-center gap-1.5">
                  {(
                    [
                      { id: "all", label: `All Parts (${allParts.length})` },
                      { id: "confirmed", label: `Confirmed Sanctions (${confirmedSanctionsCount})` },
                      { id: "review", label: `Needs Review (${reviewSanctionsCount})` },
                      { id: "high_duty", label: `High Duty ≥20% (${highDutyCount})` },
                      { id: "missing_hs", label: `Missing HS (${missingHsCount})` },
                    ] as const
                  ).map((btn) => (
                    <button
                      key={btn.id}
                      type="button"
                      aria-pressed={partFilter === btn.id}
                      onClick={() => setPartFilter(btn.id)}
                      className={`px-2.5 py-1 rounded-full border text-[11px] font-semibold cursor-pointer transition-colors ${
                        partFilter === btn.id
                          ? "border-[var(--accent)] bg-secondary text-[var(--accent)]"
                          : "border-border bg-card text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      {btn.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="relative mb-3">
                <Search
                  size={14}
                  className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground"
                />
                <input
                  type="text"
                  value={partSearch}
                  onChange={(e) => setPartSearch(e.target.value)}
                  placeholder="Search part name, MPN, supplier, HS code, origin, or sheet…"
                  aria-label="Search uploaded BOM parts"
                  className="w-full h-9 pl-8 pr-3 rounded-lg border border-border bg-secondary/60 text-xs text-foreground placeholder:text-muted-foreground outline-none focus:border-[var(--accent)]"
                />
              </div>

              <div className="overflow-x-auto rounded-lg border border-border">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-secondary/70 border-b border-border text-[10px] uppercase tracking-wider text-muted-foreground">
                      <th className="py-2 px-3 font-semibold"># / Sheet</th>
                      <th className="py-2 px-3 font-semibold">Part &amp; MPN</th>
                      <th className="py-2 px-3 font-semibold">Origin</th>
                      <th className="py-2 px-3 font-semibold">Supplier</th>
                      <th className="py-2 px-3 font-semibold">HS Code</th>
                      <th className="py-2 px-3 font-semibold text-right">
                        Est. Duty (→ {dutyDest})
                      </th>
                      <th className="py-2 px-3 font-semibold text-right">Qty</th>
                    </tr>
                  </thead>
                  <tbody>
                    {visibleParts.length === 0 ? (
                      <tr>
                        <td
                          colSpan={7}
                          className="py-6 px-3 text-center text-xs text-muted-foreground bg-card"
                        >
                          No parts match your current search or filter.
                        </td>
                      </tr>
                    ) : (
                      visibleParts.map((p, idx) => {
                        const isConfirmed = p.sanctionsVerdict === "confirmed_match";
                        const isReview = p.sanctionsVerdict === "potential_match";
                        const hasDuty = typeof p.dutyPct === "number";
                        const isHighDuty = hasDuty && (p.dutyPct as number) >= 20;
                        return (
                          <tr
                            key={`${p.rowNumber ?? idx}-${p.partNumber ?? ""}-${p.name}`}
                            className={`border-b last:border-b-0 border-border ${
                              isConfirmed
                                ? "bg-[#FEF2F2]/75"
                                : isReview
                                ? "bg-[#FFFBEB]/65"
                                : "bg-card"
                            }`}
                          >
                            <td className="py-2 px-3 whitespace-nowrap text-muted-foreground">
                              <span className="font-mono-code font-semibold text-foreground">
                                {p.rowNumber ?? safePage * PAGE_SIZE + idx + 1}
                              </span>
                              {p.sourceSheet ? (
                                <div className="text-[10px] text-muted-foreground truncate max-w-[140px]">
                                  {p.sourceSheet}
                                </div>
                              ) : null}
                            </td>
                            <td className="py-2 px-3">
                              <div className="font-semibold text-foreground">{p.name}</div>
                              <div className="text-[10px] text-muted-foreground flex flex-wrap gap-1.5">
                                {p.partNumber && (
                                  <span className="font-mono-code">{p.partNumber}</span>
                                )}
                                {p.subAssembly && <span>· {p.subAssembly}</span>}
                              </div>
                            </td>
                            <td className="py-2 px-3 font-mono-code text-foreground whitespace-nowrap">
                              {p.originCountry ? p.originCountry.toUpperCase() : "—"}
                            </td>
                            <td className="py-2 px-3">
                              <div className="text-foreground">{p.supplier ?? "—"}</div>
                              {isConfirmed && (
                                <div className="mt-0.5 flex flex-wrap items-center gap-1">
                                  <Badge className="border-[#DC2626]/40 bg-[#FEF2F2] text-[#B91C1C]">
                                    <ShieldAlert size={10} className="mr-1" />
                                    Confirmed Hit
                                  </Badge>
                                  {p.sanctionsProgram && (
                                    <span className="text-[10px] text-[#B91C1C] font-semibold">
                                      {p.sanctionsProgram}
                                    </span>
                                  )}
                                </div>
                              )}
                              {isReview && (
                                <div className="mt-0.5 flex flex-wrap items-center gap-1">
                                  <Badge className="border-[#D97706]/40 bg-[#FFFBEB] text-[#B45309]">
                                    <AlertTriangle size={10} className="mr-1" />
                                    Needs Review
                                  </Badge>
                                  {p.matchedEntityName && (
                                    <span className="text-[10px] text-[#B45309] font-medium truncate max-w-[200px]">
                                      Possible: {p.matchedEntityName}
                                    </span>
                                  )}
                                </div>
                              )}
                            </td>
                            <td className="py-2 px-3 font-mono-code text-foreground whitespace-nowrap">
                              {p.hsCode ?? "—"}
                            </td>
                            <td className="py-2 px-3 font-mono-code text-right whitespace-nowrap">
                              {hasDuty ? (
                                <div className="grid justify-items-end gap-0.5">
                                  <span
                                    className={
                                      isHighDuty
                                        ? "font-bold text-[#DC2626]"
                                        : "font-medium text-foreground"
                                    }
                                  >
                                    {p.dutyPct}%
                                  </span>
                                  {typeof p.dutyFtaPct === "number" && (
                                    <span className="text-[10px] text-[#047857] font-medium">
                                      FTA {p.dutyFtaPct}%
                                    </span>
                                  )}
                                </div>
                              ) : (
                                <span className="text-muted-foreground">—</span>
                              )}
                            </td>
                            <td className="py-2 px-3 font-mono-code text-foreground text-right whitespace-nowrap">
                              {p.quantity ?? "—"}
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>

              {filteredParts.length > PAGE_SIZE && (
                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                  <span>
                    Showing {safePage * PAGE_SIZE + 1}–
                    {Math.min((safePage + 1) * PAGE_SIZE, filteredParts.length)} of{" "}
                    {filteredParts.length} parts
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={safePage === 0}
                      onClick={() => setPartPage((p) => Math.max(0, p - 1))}
                      className="px-2.5 py-1 rounded-md border border-border bg-card text-foreground text-[11px] font-semibold cursor-pointer disabled:opacity-40"
                    >
                      Previous
                    </button>
                    <span className="font-mono-code text-[11px]">
                      {safePage + 1} / {pageCount}
                    </span>
                    <button
                      type="button"
                      disabled={safePage >= pageCount - 1}
                      onClick={() => setPartPage((p) => Math.min(pageCount - 1, p + 1))}
                      className="px-2.5 py-1 rounded-md border border-border bg-card text-foreground text-[11px] font-semibold cursor-pointer disabled:opacity-40"
                    >
                      Next
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </section>
      )}

      {hasUploadedDocs && !lastIngestResult && (
        <div className="rounded-xl border border-[var(--accent)]/30 bg-secondary px-4 py-3 text-xs text-[var(--accent)] flex items-center gap-2 font-medium">
          <AlertTriangle size={14} className="shrink-0" />
          <span>Uploaded document context is attached to your active research session.</span>
        </div>
      )}
    </div>
  );
}

interface BenchmarkReportData {
  generatedAt: string;
  totalDocsAndRecords: number;
  sanctionsRows: number;
  tariffRows: number;
  ragPassages: number;
  compression: {
    rawMb: number;
    zstdMb: number;
    ratio: number;
    r2FreePct: number;
    durationMs: number;
  };
  incrementalSkipSavingsPct: number;
  ragQuantization: {
    bruteForceVectors: number;
    selectiveVectors: number;
    bruteForceFloat32Mb: number;
    selectiveInt8Mb: number;
    vectorMemorySavingsFactor: number;
  };
  latencyMs: {
    entityScreening32k: { p50Ms: number; p95Ms: number; p99Ms: number };
    tariffLookup5kWindow: { p50Ms: number; p95Ms: number; p99Ms: number };
    corridorForecast360d: { p50Ms: number; p95Ms: number; p99Ms: number };
  };
  walkForwardBacktest: {
    corridorId: string;
    horizonDays: number;
    samples: number;
    brierModel: number;
    brierBaseline: number;
    brierSkillScore: number;
    brierPrior?: number;
    brierSkillPrior?: number;
    modelKind?: "online_logistic_regression" | "cold_start_prior";
  };
}

interface DatasetManifestRow {
  dataset: string;
  rowCount: number;
  syncedAt: string;
  completenessStatus: "verified_full" | "partial_sample" | "stale" | "unverified";
}

const FEED_LABELS: Record<string, string> = {
  "grc-regulatory-inventory": "Regulatory Rules & Laws",
  "grc-feed-observations": "Official Federal Notices",
  "grc-sanctions-csl": "U.S. Consolidated Screening List",
  "grc-sanctions-eu-fsf": "EU Financial Sanctions",
  "grc-sanctions-uk-fcdo": "UK Sanctions List",
  "grc-sanctions-dhs-uflpa": "U.S. Forced Labor Entity List",
  "grc-sanctions-gleif": "Global Corporate Parents",
  "grc-tariffs-usitc": "U.S. Customs Tariff Lines",
  "grc-tariffs-us-ch99-overlays": "Section 301 & Extra Duties",
  "grc-tariffs-uk-v2": "UK Trade Tariffs",
  "grc-tariffs-eu-taric": "EU TARIC Customs Tariffs",
  "grc-tariffs-in-cbic": "India CBIC Customs Tariffs",
  "grc-corridors-advisories": "Maritime Advisories",
  "grc-corridors-gdelt-90d": "Global News Volume & Tone",
  "grc-corridors-portwatch-nc": "Port Transit Counts (R&D)",
};

const CLARITY_STATUS: Record<string, { label: string; cls: string }> = {
  verified_full: {
    label: "Verified Full",
    cls: "border-[#0F9D7A]/30 bg-[#ECFDF5] text-[#047857]",
  },
  partial_sample: {
    label: "Partial Coverage",
    cls: "border-[#D97706]/30 bg-[#FFFBEB] text-[#B45309]",
  },
  stale: {
    label: "Needs Refresh",
    cls: "border-[#DC2626]/30 bg-[#FEF2F2] text-[#B91C1C]",
  },
  unverified: {
    label: "Pending Verification",
    cls: "border-[#DCE3EE] bg-[#F5F7FA] text-[#5B677A]",
  },
};

const forecastCompConfig = {
  brier: { label: "Brier Error (lower is better)", color: "#15368A" },
} satisfies ChartConfig;

export function DataBenchmarksView({
  onAskRule,
  audienceMode = "technical",
  onInspectEvidence,
}: {
  onAskRule?: (question: string) => void;
  audienceMode?: "friendly" | "technical";
  onInspectEvidence?: (target: EvidenceDrawerTarget) => void;
}) {
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [showRawBenchmark, setShowRawBenchmark] = useState(false);
  const [endpointsOverride, setEndpointsOverride] = useState<boolean | null>(null);
  const [expandedPacketId, setExpandedPacketId] = useState<string | null>("clean-ebike-pass-nyc");
  const showEndpoints = endpointsOverride ?? audienceMode === "technical";

  const goldenSuiteQuery = useQuery<GoldenSuiteReport>({
    queryKey: ["golden-benchmark-suite"],
    queryFn: async ({ signal }) => {
      const r = await fetch("/api/benchmarks/golden-suite", { signal });
      if (!r.ok) throw new Error("Could not load live verification scorecard");
      return r.json();
    },
    staleTime: 60_000,
  });

  const handleRerunGoldenSuite = async () => {
    try {
      await fetch("/api/benchmarks/golden-suite?refresh=true");
      await goldenSuiteQuery.refetch();
    } catch {
      await goldenSuiteQuery.refetch();
    }
  };

  const benchmarksQuery = useQuery<ApiEnvelope<BenchmarkReportData>>({
    queryKey: ["v1-benchmarks"],
    queryFn: async ({ signal }) => {
      const r = await fetch("/v1/benchmarks", { signal });
      if (!r.ok) throw new Error("Could not load benchmark metrics");
      return r.json();
    },
    staleTime: 120_000,
  });

  const manifestsQuery = useQuery<ApiEnvelope<{ manifests: DatasetManifestRow[] }>>({
    queryKey: ["v1-dataset-manifests"],
    queryFn: async ({ signal }) => {
      const r = await fetch("/v1/datasets/manifests", { signal });
      if (!r.ok) throw new Error("Could not load official feed status");
      return r.json();
    },
    staleTime: 60_000,
  });

  const openApiQuery = useQuery<{
    openapi?: string;
    info?: { version?: string };
    "x-coverage"?: {
      jurisdictionsTotal: number;
      scoreBenchmarkMarkets: number;
      mcpToolsCount: number;
    };
  }>({
    queryKey: ["v1-openapi"],
    queryFn: async ({ signal }) => {
      const r = await fetch("/v1/openapi.json", { signal });
      if (!r.ok) throw new Error("Could not load /v1 schema");
      return r.json();
    },
    staleTime: 300_000,
  });

  const b = benchmarksQuery.data?.data;
  const wf = b?.walkForwardBacktest;
  const manifests = manifestsQuery.data?.data.manifests ?? [];
  const cov = openApiQuery.data?.["x-coverage"];

  const forecastChartRows = wf
    ? [
        {
          model: "Historical Average",
          brier: wf.brierBaseline,
          fill: "#7B8FB5",
        },
        {
          model: "Static Prior",
          brier: wf.brierPrior ?? wf.brierModel,
          fill: "#3B82F6",
        },
        {
          model: "Online Logistic ML",
          brier: wf.brierModel,
          fill: "#15368A",
        },
      ]
    : [];

  const copyValue = (id: string, text: string) => {
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      void navigator.clipboard.writeText(text);
    }
    setCopiedId(id);
    window.setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1800);
  };

  const origin =
    typeof window !== "undefined" ? window.location.origin : "https://grc.design-bakery.com";

  return (
    <div id="hub-benchmarks" className="grid gap-5">
      {/* 1. Measured Corpus Scale, Storage Compression & Search Memory */}
      <section className={CARD_CLS}>
        <div className="flex flex-wrap items-start justify-between gap-3 mb-4">
          <div>
            <div className="flex items-center gap-2">
              <Database size={16} className="text-[#15368A]" />
              <h2 className="m-0 text-base font-semibold text-[#0F172A]">
                Measured Corpus Scale, Storage &amp; Speed
              </h2>
            </div>
            <p className="m-0 mt-1 text-xs text-[#5B677A]">
              Live verification from the medallion pipeline — selective legal text indexing keeps structured tariff and sanctions tables exact.
            </p>
          </div>
          {b && (
            <Badge className="border-[#DCE3EE] bg-[#F5F7FA] font-mono-code text-[#15368A]">
              {b.totalDocsAndRecords.toLocaleString()} total verified records
            </Badge>
          )}
        </div>

        {benchmarksQuery.isPending ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {[1, 2, 3, 4].map((k) => (
              <div key={k} className="h-24 rounded-lg border border-[#DCE3EE] bg-[#F5F7FA] animate-pulse" />
            ))}
          </div>
        ) : !b ? (
          <div className="rounded-lg border border-[#DCE3EE] bg-[#F5F7FA] p-4 text-xs text-[#5B677A]">
            Scale benchmark measurements are temporarily unavailable.
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="rounded-xl border border-[#DCE3EE] bg-[#F5F7FA] p-3.5 grid gap-1">
              <span className="text-[11px] font-medium text-[#5B677A]">
                Legal &amp; Policy Passages
              </span>
              <span className="text-2xl font-semibold tracking-tight text-[#0F172A] tabular-nums">
                {b.ragPassages.toLocaleString()}
              </span>
              <span className="text-[11px] text-[#5B677A]">
                +{b.sanctionsRows.toLocaleString()} entities · +{b.tariffRows.toLocaleString()} duties
              </span>
            </div>

            <div className="rounded-xl border border-[#DCE3EE] bg-[#F5F7FA] p-3.5 grid gap-1">
              <span className="text-[11px] font-medium text-[#5B677A]">
                Lakehouse Snapshot Footprint
              </span>
              <span className="text-2xl font-semibold tracking-tight text-[#15368A] tabular-nums">
                {b.compression.zstdMb} MB
              </span>
              <span className="text-[11px] text-[#5B677A]">
                {b.compression.ratio}x smaller ({b.compression.rawMb} MB raw) · {b.incrementalSkipSavingsPct}% unchanged skip
              </span>
            </div>

            <div className="rounded-xl border border-[#DCE3EE] bg-[#F5F7FA] p-3.5 grid gap-1">
              <span className="text-[11px] font-medium text-[#5B677A]">
                Selective Vector Memory
              </span>
              <span className="text-2xl font-semibold tracking-tight text-[#0F172A] tabular-nums">
                {b.ragQuantization.selectiveInt8Mb} MB
              </span>
              <span className="text-[11px] text-[#5B677A]">
                {b.ragQuantization.vectorMemorySavingsFactor}x smaller than brute-force ({b.ragQuantization.bruteForceFloat32Mb} MB)
              </span>
            </div>

            <div className="rounded-xl border border-[#DCE3EE] bg-[#F5F7FA] p-3.5 grid gap-1">
              <span className="text-[11px] font-medium text-[#5B677A]">
                Median Lane &amp; Forecast Speed
              </span>
              <span className="text-2xl font-semibold tracking-tight text-[#047857] tabular-nums">
                {b.latencyMs.tariffLookup5kWindow.p50Ms} ms
              </span>
              <span className="text-[11px] text-[#5B677A]">
                Tariff lookup · {b.latencyMs.corridorForecast360d.p50Ms} ms forecast
              </span>
            </div>
          </div>
        )}
      </section>

      {/* 1b. Objective Multi-File BOM, Point-in-Time & Sealed Hidden Holdout Scorecard */}
      <section className={CARD_CLS}>
        <div className="flex flex-wrap items-start justify-between gap-3 mb-4">
          <div>
            <div className="flex items-center gap-2">
              <ShieldCheck size={16} className="text-[#047857]" />
              <h2 className="m-0 text-base font-semibold text-[#0F172A]">
                Objective Ground-Truth &amp; Hidden Holdout Verification
              </h2>
            </div>
            <p className="m-0 mt-1 text-xs text-[#5B677A]">
              Real multi-file BOM spreadsheets, PDF certificates, historical effective-date checks, and 6 sealed unseen holdout tracks run directly against your live loaded feeds.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {goldenSuiteQuery.data && (
              <Badge
                className={
                  goldenSuiteQuery.data.passRatePct === 100
                    ? "border-[#047857]/30 bg-[#ECFDF5] font-mono-code text-[#047857]"
                    : "border-[#B45309]/30 bg-[#FFFBEB] font-mono-code text-[#B45309]"
                }
              >
                {goldenSuiteQuery.data.passedChecks}/{goldenSuiteQuery.data.totalChecks} checks passed ({goldenSuiteQuery.data.passRatePct}%)
              </Badge>
            )}
            <button
              type="button"
              onClick={() => void handleRerunGoldenSuite()}
              disabled={goldenSuiteQuery.isFetching}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#DCE3EE] bg-[#F5F7FA] px-2.5 py-1.5 text-xs font-medium text-[#0F172A] hover:border-[#15368A] hover:text-[#15368A] disabled:opacity-50"
            >
              <RefreshCw
                size={13}
                className={goldenSuiteQuery.isFetching ? "animate-spin" : ""}
              />
              <span>{goldenSuiteQuery.isFetching ? "Checking..." : "Re-run Checks"}</span>
            </button>
          </div>
        </div>

        {goldenSuiteQuery.isPending ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {[1, 2, 3, 4, 5, 6].map((k) => (
              <div key={k} className="h-24 rounded-xl border border-[#DCE3EE] bg-[#F5F7FA] animate-pulse" />
            ))}
          </div>
        ) : goldenSuiteQuery.isError || !goldenSuiteQuery.data ? (
          <div className="rounded-lg border border-[#DCE3EE] bg-[#F5F7FA] p-4 text-xs text-[#5B677A]">
            Live verification scorecard is temporarily unavailable. Try clicking Re-run Checks.
          </div>
        ) : (
          <div className="grid gap-4">
            <div className="flex flex-wrap items-center gap-2 text-[11px] text-[#5B677A]">
              <span className="inline-flex items-center gap-1.5 rounded-md border border-[#DCE3EE] bg-[#F5F7FA] px-2 py-1">
                <span
                  className={`h-2 w-2 rounded-full ${
                    goldenSuiteQuery.data.dataState.liveTariffsLoaded
                      ? "bg-[#047857]"
                      : "bg-[#B45309]"
                  }`}
                />
                Tariffs: {goldenSuiteQuery.data.dataState.activeTariffLanes.toLocaleString()} lanes ({goldenSuiteQuery.data.dataState.bridgedHs6Count.toLocaleString()} HS6)
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-md border border-[#DCE3EE] bg-[#F5F7FA] px-2 py-1">
                <span
                  className={`h-2 w-2 rounded-full ${
                    goldenSuiteQuery.data.dataState.liveSanctionsLoaded
                      ? "bg-[#047857]"
                      : "bg-[#B45309]"
                  }`}
                />
                Sanctions: {goldenSuiteQuery.data.dataState.liveSanctionsLoaded ? "Full live lists loaded" : "Warming up / partial"}
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-md border border-[#DCE3EE] bg-[#F5F7FA] px-2 py-1">
                Baseline laws: {goldenSuiteQuery.data.dataState.baselineLawsCount}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {goldenSuiteQuery.data.tracks.map((track) => {
                const ok = track.passRatePct === 100;
                return (
                  <div
                    key={track.id}
                    className="rounded-xl border border-[#DCE3EE] bg-[#F5F7FA] p-3.5 grid gap-1.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-[#0F172A]">
                        {track.label}
                      </span>
                      <span
                        className={`text-[11px] font-mono-code font-semibold ${
                          ok ? "text-[#047857]" : "text-[#B45309]"
                        }`}
                      >
                        {track.passedChecks}/{track.totalChecks} · {track.passRatePct}%
                      </span>
                    </div>
                    <div className="h-1.5 w-full rounded-full bg-[#DCE3EE] overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all ${
                          ok ? "bg-[#047857]" : "bg-[#B45309]"
                        }`}
                        style={{ width: `${track.passRatePct}%` }}
                      />
                    </div>
                    <p className="m-0 text-[11px] text-[#5B677A] leading-snug">
                      {track.description}
                    </p>
                  </div>
                );
              })}
            </div>

            <div className="grid gap-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="m-0 text-xs font-semibold uppercase tracking-wider text-[#5B677A]">
                  Downloadable Test Packets (with Answer Keys)
                </h3>
                <span className="text-[11px] text-[#5B677A]">
                  Drop any ZIP straight into Uploads to double-check live
                </span>
              </div>

              {goldenSuiteQuery.data.publicPackets.map((pkt) => {
                const isOpen = expandedPacketId === pkt.id;
                return (
                  <div
                    key={pkt.id}
                    className="rounded-xl border border-[#DCE3EE] bg-white overflow-hidden"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 bg-[#F8FAFC]">
                      <button
                        type="button"
                        onClick={() => setExpandedPacketId(isOpen ? null : pkt.id)}
                        className="flex items-center gap-2 text-left min-w-0 flex-1"
                      >
                        {isOpen ? (
                          <ChevronDown size={14} className="text-[#5B677A] shrink-0" />
                        ) : (
                          <ChevronRight size={14} className="text-[#5B677A] shrink-0" />
                        )}
                        {pkt.allPassed ? (
                          <CheckCircle2 size={14} className="text-[#047857] shrink-0" />
                        ) : (
                          <XCircle size={14} className="text-[#B45309] shrink-0" />
                        )}
                        <span className="text-xs font-semibold text-[#0F172A] truncate">
                          {pkt.title}
                        </span>
                        <span className="text-[11px] font-mono-code text-[#5B677A] shrink-0">
                          {pkt.passedChecks}/{pkt.totalChecks}
                        </span>
                      </button>
                      <a
                        href={`/api/benchmarks/golden-packets/${pkt.id}/download`}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-[#DCE3EE] bg-white px-2.5 py-1 text-[11px] font-medium text-[#15368A] hover:border-[#15368A] shrink-0"
                      >
                        <Download size={12} />
                        <span>Download ZIP</span>
                      </a>
                    </div>

                    {isOpen && (
                      <div className="border-t border-[#DCE3EE] p-3.5 grid gap-2.5">
                        <p className="m-0 text-xs text-[#5B677A]">{pkt.summary}</p>
                        <div className="flex flex-wrap gap-1.5">
                          {pkt.files.map((fname) => (
                            <span
                              key={fname}
                              className="rounded-md border border-[#DCE3EE] bg-[#F5F7FA] px-2 py-0.5 font-mono-code text-[10.5px] text-[#334155]"
                            >
                              {fname}
                            </span>
                          ))}
                        </div>
                        <div className="grid gap-1.5">
                          {pkt.checks.map((chk) => (
                            <div
                              key={chk.id}
                              className="rounded-lg border border-[#DCE3EE] bg-[#F8FAFC] px-3 py-2 flex flex-wrap items-start justify-between gap-2 text-[11.5px]"
                            >
                              <div className="flex items-start gap-2 min-w-0 flex-1">
                                {chk.passed ? (
                                  <CheckCircle2 size={13} className="text-[#047857] shrink-0 mt-0.5" />
                                ) : (
                                  <XCircle size={13} className="text-[#B45309] shrink-0 mt-0.5" />
                                )}
                                <div className="min-w-0">
                                  <div className="font-medium text-[#0F172A]">{chk.label}</div>
                                  <div className="text-[11px] text-[#5B677A] mt-0.5">
                                    Expected: <span className="text-[#334155]">{chk.expected}</span> · Actual:{" "}
                                    <span className={chk.passed ? "text-[#047857] font-medium" : "text-[#B45309] font-medium"}>
                                      {chk.actual}
                                    </span>
                                  </div>
                                </div>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            <div className="rounded-xl border border-[#DCE3EE] bg-[#F5F7FA] p-3.5 grid gap-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold text-[#0F172A]">
                  Sealed Hidden Holdout Tracks (H7–H12)
                </span>
                <span className="text-[11px] font-mono-code text-[#047857] font-semibold">
                  {goldenSuiteQuery.data.hiddenHoldoutSummary.passedTracks}/
                  {goldenSuiteQuery.data.hiddenHoldoutSummary.trackCount} tracks passing (
                  {goldenSuiteQuery.data.hiddenHoldoutSummary.passRatePct}%)
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                {goldenSuiteQuery.data.hiddenHoldoutSummary.tracks.map((ht) => (
                  <div
                    key={ht.id}
                    className="rounded-lg border border-[#DCE3EE] bg-white px-2.5 py-2 flex items-center justify-between gap-2 text-[11px]"
                  >
                    <span className="flex items-center gap-1.5 min-w-0 text-[#0F172A]">
                      {ht.allPassed ? (
                        <CheckCircle2 size={12} className="text-[#047857] shrink-0" />
                      ) : (
                        <XCircle size={12} className="text-[#B45309] shrink-0" />
                      )}
                      <span className="truncate font-medium">
                        {ht.id}: {ht.label}
                      </span>
                    </span>
                    <span className="font-mono-code text-[#5B677A] shrink-0">
                      {ht.passedChecks}/{ht.totalChecks}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </section>
      {wf && (
        <section className={CARD_CLS}>
          <div className="flex flex-wrap items-start justify-between gap-3 mb-4">
            <div>
              <div className="flex items-center gap-2">
                <TrendingUp size={16} className="text-[#15368A]" />
                <h2 className="m-0 text-base font-semibold text-[#0F172A]">
                  Corridor Forecasting Accuracy &amp; Online Learning
                </h2>
              </div>
              <p className="m-0 mt-1 text-xs text-[#5B677A]">
                Tested over {wf.samples} rolling out-of-sample days using strictly matured 30-day delayed outcomes. Brier Skill acts as the impartial referee grading every model.
              </p>
            </div>
            <Badge className="border-[#15368A]/25 bg-[#EEF2F7] font-mono-code text-[#15368A]">
              {wf.modelKind === "online_logistic_regression"
                ? "Active: Online Logistic ML"
                : "Active: Cold-Start Prior"}
            </Badge>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-center">
            <div className="lg:col-span-5 grid gap-2.5">
              <div className="rounded-xl border border-[#15368A]/35 bg-[#EEF2F7]/65 p-3.5 flex items-center justify-between gap-3">
                <div>
                  <div className="text-xs font-semibold text-[#15368A]">
                    Walk-Forward Online Logistic Regression
                  </div>
                  <div className="text-[11px] text-[#5B677A] mt-0.5">
                    Self-updating weights promoted only when 30-day delayed checks beat the prior
                  </div>
                </div>
                <div className="text-right shrink-0">
                  <div className="text-lg font-bold text-[#15368A] tabular-nums">
                    {wf.brierSkillScore} BSS
                  </div>
                  <div className="text-[11px] text-[#5B677A] font-mono-code">
                    error {wf.brierModel}
                  </div>
                </div>
              </div>

              <div className="rounded-xl border border-[#DCE3EE] bg-[#F5F7FA] p-3.5 flex items-center justify-between gap-3">
                <div>
                  <div className="text-xs font-semibold text-[#0F172A]">
                    Cold-Start Logistic Prior
                  </div>
                  <div className="text-[11px] text-[#5B677A] mt-0.5">
                    Safe fallback before a corridor builds 45+ balanced outcome windows
                  </div>
                </div>
                <div className="text-right shrink-0">
                  <div className="text-base font-semibold text-[#0F172A] tabular-nums">
                    {wf.brierSkillPrior ?? wf.brierSkillScore} BSS
                  </div>
                  <div className="text-[11px] text-[#5B677A] font-mono-code">
                    error {wf.brierPrior ?? wf.brierModel}
                  </div>
                </div>
              </div>

              <div className="rounded-xl border border-[#DCE3EE] bg-[#FFFFFF] p-3.5 flex items-center justify-between gap-3">
                <div>
                  <div className="text-xs font-semibold text-[#5B677A]">
                    Historical Rolling Average (Baseline)
                  </div>
                  <div className="text-[11px] text-[#5B677A] mt-0.5">
                    Simple trailing disruption base rate without live signal adaptation
                  </div>
                </div>
                <div className="text-right shrink-0">
                  <div className="text-base font-semibold text-[#5B677A] tabular-nums">
                    0.00 BSS
                  </div>
                  <div className="text-[11px] text-[#5B677A] font-mono-code">
                    error {wf.brierBaseline}
                  </div>
                </div>
              </div>
            </div>

            <div className="lg:col-span-7 rounded-xl border border-[#DCE3EE] bg-[#F5F7FA] p-4">
              <div className="flex items-center justify-between gap-2 mb-2">
                <span className="text-xs font-semibold text-[#0F172A]">
                  30-Day Forecast Error Comparison (Lower Brier Error Wins)
                </span>
                {onAskRule && (
                  <button
                    type="button"
                    onClick={() =>
                      onAskRule(
                        "Explain how the 30-day online logistic forecaster avoids future leakage and beats historical averages."
                      )
                    }
                    className="text-[11px] font-semibold text-[#15368A] hover:underline cursor-pointer"
                  >
                    Ask in Chat →
                  </button>
                )}
              </div>
              <ChartContainer config={forecastCompConfig} className="h-[190px] w-full aspect-auto">
                <BarChart data={forecastChartRows} layout="vertical" margin={{ left: 10, right: 20, top: 8, bottom: 4 }}>
                  <CartesianGrid horizontal={false} stroke="#DCE3EE" />
                  <XAxis
                    type="number"
                    domain={[0, Math.max(0.32, Number((wf.brierBaseline * 1.15).toFixed(2)))]}
                    tick={{ fontSize: 11, fill: "#5B677A" }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    type="category"
                    dataKey="model"
                    width={132}
                    tick={{ fontSize: 11, fill: "#0F172A" }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <ChartTooltip content={<ChartTooltipContent />} />
                  <Bar dataKey="brier" radius={[0, 6, 6, 0]} barSize={24}>
                    {forecastChartRows.map((entry) => (
                      <Cell key={entry.model} fill={entry.fill} />
                    ))}
                  </Bar>
                </BarChart>
              </ChartContainer>
            </div>
          </div>
        </section>
      )}

      {/* 3. Live Official Data Feed Freshness */}
      <section className={CARD_CLS}>
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <div>
            <h2 className="m-0 text-base font-semibold text-[#0F172A]">
              Official Data Feed Freshness &amp; Coverage
            </h2>
            <p className="m-0 mt-0.5 text-xs text-[#5B677A]">
              Live snapshot status across sanctions authorities, tariff schedules, laws, and shipping notices.
            </p>
          </div>
          {cov && (
            <span className="text-xs font-mono-code text-[#5B677A]">
              {cov.jurisdictionsTotal} jurisdictions · {cov.scoreBenchmarkMarkets} scored markets
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
          {manifests.map((m) => {
            const meta = CLARITY_STATUS[m.completenessStatus] ?? CLARITY_STATUS.unverified;
            const feedLabel = FEED_LABELS[m.dataset] ?? m.dataset;
            const hasPortal = Boolean(FEED_PORTAL_MAP[m.dataset]);
            const statusTone =
              m.completenessStatus === "verified_full"
                ? "verified"
                : m.completenessStatus === "partial_sample"
                ? "partial"
                : m.completenessStatus === "stale"
                ? "stale"
                : "pending";
            return (
              <button
                key={m.dataset}
                type="button"
                onClick={() =>
                  onInspectEvidence?.({
                    kind: "feed",
                    feed: {
                      dataset: m.dataset,
                      label: feedLabel,
                      rowCount: m.rowCount,
                      syncedAt: m.syncedAt,
                      statusLabel: meta.label,
                      statusTone,
                    },
                  })
                }
                className="text-left rounded-lg border border-[#DCE3EE] bg-[#F5F7FA]/85 hover:border-[#15368A] hover:bg-[#FFFFFF] px-3 py-2.5 flex items-center justify-between gap-2 cursor-pointer transition-colors"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-1 text-xs font-semibold text-[#0F172A]">
                    <span className="truncate">{feedLabel}</span>
                    {hasPortal && (
                      <ArrowUpRight size={11} className="shrink-0 text-[#5B677A]" />
                    )}
                  </div>
                  <div className="text-[11px] font-mono-code text-[#5B677A]">
                    {m.rowCount.toLocaleString()} rows · {m.syncedAt.slice(0, 10)}
                  </div>
                </div>
                <span className={`px-2 py-0.5 rounded-full border text-[10px] font-semibold shrink-0 ${meta.cls}`}>
                  {meta.label}
                </span>
              </button>
            );
          })}
        </div>
      </section>

      {/* 4. Developer /v1 API & Open Schema Reference */}
      <section className={CARD_CLS}>
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <div className="flex items-center gap-2">
            <Terminal size={16} className="text-[#15368A]" />
            <div>
              <h2 className="m-0 text-base font-semibold text-[#0F172A]">
                Open Risk Data Endpoints ({cov?.mcpToolsCount ?? 5} MCP Tools Ready)
              </h2>
              {audienceMode === "friendly" && !showEndpoints && (
                <p className="m-0 mt-0.5 text-xs text-[#5B677A]">
                  Optional developer endpoints for syncing external spreadsheets or scripts.
                </p>
              )}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {audienceMode === "friendly" && (
              <button
                type="button"
                onClick={() => setEndpointsOverride((prev) => !(prev ?? false))}
                className="px-2.5 py-1 rounded-[7px] border border-[#DCE3EE] bg-[#F5F7FA] hover:border-[#15368A] text-xs font-medium text-[#15368A] cursor-pointer"
              >
                {showEndpoints ? "Hide developer endpoints" : "Show developer endpoints"}
              </button>
            )}
            {b && showEndpoints && (
              <button
                type="button"
                onClick={() => setShowRawBenchmark((v) => !v)}
                className="px-2.5 py-1 rounded-[7px] border border-[#DCE3EE] bg-[#F5F7FA] hover:border-[#15368A] text-xs font-medium text-[#15368A] cursor-pointer"
              >
                {showRawBenchmark ? "Hide raw JSON" : "Inspect benchmark JSON"}
              </button>
            )}
          </div>
        </div>

        {showEndpoints && (
        <>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
          {[
            { id: "eval", method: "POST", path: "/v1/routes/evaluate", desc: "Score multi-stop product & route compliance" },
            { id: "tariff", method: "GET", path: "/v1/tariffs/lookup?origin=cn&destination=in&hsCode=850760", desc: "Stacked duties, Chapter 99 & FTA rules" },
            { id: "entity", method: "POST", path: "/v1/entities/screen", desc: "Restricted party + 50% parent ownership screening" },
            { id: "forecast", method: "GET", path: "/v1/corridors/forecasts", desc: "30-day calibrated corridor disruption forecasts" },
            { id: "bench", method: "GET", path: "/v1/benchmarks", desc: "Live corpus scale, compression & Brier metrics" },
            { id: "spec", method: "GET", path: "/v1/openapi.json", desc: "Machine-readable OpenAPI v1 specification" },
          ].map((ep) => {
            const fullUrl = `${origin}${ep.path}`;
            return (
              <div
                key={ep.id}
                className="rounded-lg border border-[#DCE3EE] bg-[#F5F7FA]/80 px-3 py-2 flex items-center justify-between gap-2"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="px-1.5 py-0.5 rounded bg-[#15368A] text-[#FFFFFF] text-[10px] font-mono-code font-semibold shrink-0">
                      {ep.method}
                    </span>
                    <code className="text-[11px] font-mono-code text-[#0F172A] truncate">
                      {ep.path}
                    </code>
                  </div>
                  <div className="text-[11px] text-[#5B677A] mt-0.5 truncate">{ep.desc}</div>
                </div>
                <button
                  type="button"
                  aria-label={`Copy ${ep.path}`}
                  onClick={() => copyValue(ep.id, fullUrl)}
                  className="h-7 px-2 rounded border border-[#DCE3EE] bg-[#FFFFFF] hover:border-[#15368A] text-[11px] text-[#15368A] flex items-center gap-1 shrink-0 cursor-pointer"
                >
                  {copiedId === ep.id ? <Check size={12} /> : <Copy size={12} />}
                  <span>{copiedId === ep.id ? "Copied" : "Copy"}</span>
                </button>
              </div>
            );
          })}
        </div>

        {showRawBenchmark && b && (
          <pre className="mt-3 max-h-64 overflow-auto rounded-lg border border-[#DCE3EE] bg-[#F5F7FA] p-3 text-[11px] font-mono-code text-[#0F172A]">
            {JSON.stringify(b, null, 2)}
          </pre>
        )}
        </>
        )}
      </section>
    </div>
  );
}
