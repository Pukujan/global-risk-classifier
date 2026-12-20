/**
 * Canonical Data Model, Licensing Envelope, 5-Pillar Risk Profile & Public /v1 API + MCP Contracts
 *
 * Single source of truth for:
 *   1. Open-source vs. commercial license hygiene (`LicenseTier`, `filterByLicensePolicy`)
 *   2. SCOREalytics-aligned regulatory & enforcement domains (`ScoreDomain`, `AssetModality`)
 *   3. DuckLake Silver/Gold typed records (Tariffs, Geopolitical Events, Sanctions, Full-Text Statutes)
 *   4. Transparent 5-Pillar Risk Profile & Multi-Hop Causal Propagation (`whatAffectsWhat`)
 *   5. FollowTheMoney-inspired Entity Name Normalization (`normalizeEntityTokens`)
 *   6. Public `/v1/*` REST API request/response contracts & MCP tool JSON Schemas
 */

import type { RouteStop, RouteStopRole } from "./types.js";

export type LicenseTier =
  | "public_domain"
  | "open_attribution"
  | "non_commercial";

export type AssetModality =
  | "hardware"
  | "software"
  | "ai_model"
  | "venture_capital"
  | "multi";

export type ScoreDomain =
  | "customs_tariffs"
  | "product_safety"
  | "export_controls"
  | "sustainability_energy_epr"
  | "labor_human_rights"
  | "corporate_governance_pe_vc"
  | "cybersecurity_ai_privacy";

export type RegulatoryInstrumentKind =
  | "active_law"
  | "regulation"
  | "pending_bill"
  | "enforcement_action"
  | "civil_litigation"
  | "agency_guidance"
  | "safety_alert";

export type PerspectiveAuthority =
  | "policy_owner"
  | "legal_counsel"
  | "annotator"
  | "ai_research";

export type DutyLayerKind =
  | "MFN_BASE"
  | "SECTION_301"
  | "SECTION_232"
  | "AD_CVD"
  | "FTA_PREF";

export type SanctionProgramKind =
  | "BIS_ENTITY_LIST"
  | "BIS_MEU"
  | "BIS_DENIED_PERSONS"
  | "OFAC_SDN"
  | "EU_FSF"
  | "UK_OFSI"
  | "DHS_UFLPA"
  | "TREASURY_OISP_COINS"
  | "CFIUS_MANDATORY";

export type EventVerificationTier =
  | "verified_incident"
  | "official_notice"
  | "media_signal";

export type CorridorId =
  | "taiwan_strait"
  | "red_sea_suez"
  | "bab_el_mandeb"
  | "strait_of_hormuz"
  | "panama_canal"
  | "strait_of_malacca"
  | "bosporus"
  | "cape_of_good_hope"
  | "us_mx_land_border"
  | "transpacific_container"
  | "transatlantic_container";

export interface SourceProvenance {
  sourceId: string;
  title: string;
  url: string;
  publisher: string;
  jurisdictionId: string;
  perspective: PerspectiveAuthority;
  licenseTier: LicenseTier;
  attributionText: string;
  contentHash?: string | null;
  retrievedAt: string;
  effectiveDate?: string | null;
  verbatimQuote?: string | null;
  jevVerdict?: {
    label: "supported" | "contradicted" | "insufficient_evidence";
    confidence: number;
    provider: "jev-vault" | "openrouter-direct" | "deterministic-fallback";
  };
}

export type DatasetCompletenessStatus =
  | "verified_full"
  | "partial_sample"
  | "stale"
  | "unverified";

export type DatasetSlug =
  | "grc-regulatory-inventory"
  | "grc-feed-observations"
  | "grc-sanctions-csl"
  | "grc-sanctions-eu-fsf"
  | "grc-sanctions-uk-fcdo"
  | "grc-sanctions-dhs-uflpa"
  | "grc-sanctions-gleif"
  | "grc-tariffs-usitc"
  | "grc-tariffs-us-ch99-overlays"
  | "grc-tariffs-uk-v2"
  | "grc-tariffs-eu-taric"
  | "grc-tariffs-in-cbic"
  | "grc-corridors-advisories"
  | "grc-corridors-gdelt-90d"
  | "grc-corridors-portwatch-nc";

export interface DatasetManifest {
  dataset: DatasetSlug;
  versionId: string;
  snapshotId: string;
  sha256: string;
  rowCount: number;
  minRowCountThreshold: number;
  syncedAt: string;
  maxAgeHours: number;
  sourceUrl: string;
  licenseTier: LicenseTier;
  duckdbVerifiedJobId: string;
  completenessStatus: DatasetCompletenessStatus;
}

export interface ApiEnvelope<T> {
  schemaVersion: "v1.0.0";
  asOfDate: string; // YYYY-MM-DD bitemporal evaluation anchor
  generatedAt: string; // ISO-8601 UTC timestamp
  nonCommercialFeedsEnabled: boolean;
  data: T;
  provenance: SourceProvenance[];
  unknownGaps: string[]; // Explicit missing coverage or unverified facts (Zero-Fake-Data invariant)
}

/**
 * Filters records according to whether non-commercial R&D feeds (`ENABLE_NC_RESEARCH_FEEDS=true`)
 * are enabled. Keeping this gate at the data-model boundary ensures flipping a single env flag
 * makes every `/v1/*` response 100% commercial-redistribution clean.
 */
export function isNonCommercialFeedsEnabled(): boolean {
  return process.env.ENABLE_NC_RESEARCH_FEEDS === "true";
}

export function isCommercialCleanTier(tier: LicenseTier): boolean {
  return tier === "public_domain" || tier === "open_attribution";
}

export function filterByLicensePolicy<T extends { licenseTier: LicenseTier }>(
  items: T[],
  includeNonCommercial = process.env.ENABLE_NC_RESEARCH_FEEDS === "true"
): T[] {
  if (includeNonCommercial) return items;
  return items.filter((item) => isCommercialCleanTier(item.licenseTier));
}

// ============================================================================
// DuckLake Bronze / Silver / Gold Typed Records
// ============================================================================

export interface BronzeRegulatorySnapshot {
  snapshotId: string;
  sourceId: string;
  jurisdictionId: string;
  sourceUrl: string;
  triggerMode: "cron_prefetch" | "live_cache_miss" | "project_upload";
  fetchProvider:
    | "official-open-api"
    | "polite-official-http"
    | "tinyfish-vault";
  contentHash: string; // SHA-256 hex
  licenseTier: LicenseTier;
  attributionText: string;
  r2FileId: string | null;
  rawMime: string;
  rawPayload: string;
  fetchedAt: string;
}

export interface SilverRegulatoryDocument {
  docId: string;
  snapshotId: string;
  contentHash: string;
  jurisdictionId: string;
  title: string;
  instrumentKind: RegulatoryInstrumentKind;
  perspective: PerspectiveAuthority;
  modality: AssetModality;
  scoreDomain: ScoreDomain;
  productDomains: string[];
  standardsExtracted: string[];
  hsChapters: string[];
  cleanMarkdown: string; // Full cleaned passage (up to 12,000+ chars for Qdrant chunking)
  verbatimQuote: string;
  publisher: string;
  sourceUrl: string;
  introducedDate: string | null;
  validFrom: string | null; // NULL for pending_bill (never fails active checks!)
  validTo: string | null; // NULL while currently in force
  licenseTier: LicenseTier;
  attributionText: string;
  ingestedAt: string;
  ragSyncedAt: string | null;
  graphSyncedAt: string | null;
}

export interface SilverTariffRate {
  tariffId: string;
  hs6Code: string;
  hs10Code: string | null;
  originId: string;
  destinationId: string;
  dutyLayer: DutyLayerKind;
  ratePct: number;
  ftaProgram: string | null;
  rvcThresholdPct: number | null;
  substantialTransformationRequired: boolean;
  legalCitation: string;
  sourceUrl: string;
  licenseTier: LicenseTier;
  attributionText: string;
  validFrom: string;
  validTo: string | null;
  ingestedAt: string;
}

export interface SilverGeopoliticalEvent {
  eventId: string;
  provider: "gdelt_v2" | "imf_portwatch" | "official_advisory";
  occurredAt: string;
  jurisdictionId: string | null;
  corridorId: CorridorId | null;
  actorPrimary: string | null;
  actorTarget: string | null;
  eventCategory:
    | "armed_conflict"
    | "port_blockade"
    | "chokepoint_congestion"
    | "sanctions_action"
    | "export_ban"
    | "tariff_retaliation"
    | "civil_unrest";
  verifiedTier: EventVerificationTier;
  severityScore: number; // 0.0 to 10.0
  toneScore: number | null;
  transitDeltaPct: number | null; // e.g., -42.5% vessel calls on IMF PortWatch
  licenseTier: LicenseTier;
  attributionText: string;
  sourceUrl: string | null;
  expiresAt?: string | null;
  ingestedAt: string;
}

export interface SilverSanctionedEntity {
  entityId: string;
  canonicalName: string;
  normalizedTokens: string;
  aliases: string[];
  entityKind: "company" | "person" | "vessel" | "vc_fund" | "state_organ";
  countryCode: string | null;
  listProgram: SanctionProgramKind;
  restrictionEffect:
    | "prohibited"
    | "license_presumption_denial"
    | "notifiable_vc_deal"
    | "customs_detention_hold";
  parentEntityId: string | null;
  ownershipStakePct: number | null; // Triggers OFAC/BIS 50% ownership contagion when >= 50.0
  lei?: string | null;
  federalRegisterCitation?: string | null;
  ownershipProvenanceUrl?: string | null;
  sourceUrl: string;
  licenseTier: LicenseTier;
  attributionText: string;
  validFrom: string;
  validTo: string | null;
  ingestedAt: string;
}

// ============================================================================
// Gold Serving Views & Transparent 5-Pillar Risk Profile
// ============================================================================

export interface EffectiveLaneTariff {
  hs6Code: string;
  originId: string;
  destinationId: string;
  stackedNonFtaPct: number; // MFN_BASE + SECTION_301 + SECTION_232 + AD_CVD
  resolutionLevel?: "hs6_range" | "hs10_exact";
  minStackedRatePct?: number;
  maxStackedRatePct?: number;
  childLinesCount?: number;
  discriminators?: Array<{ hs10Code: string; description: string; ratePct: number }>;
  breakdown: Array<{
    dutyLayer: DutyLayerKind;
    ratePct: number;
    legalCitation: string;
  }>;
  bestFtaPct: number | null;
  ftaProgram: string | null;
  requiredRvcPct: number | null;
  substantialTransformationRequired: boolean;
  sourceUrls: string[];
  latestEffectiveDate: string | null;
}

export interface CorridorPulseRollup {
  targetId: string;
  targetKind: "corridor" | "jurisdiction";
  windowDays: 7 | 30;
  verifiedIncidentsCount: number;
  verifiedMeanSeverity: number | null; // null if 0 verified incidents (never fake 0 as verified calm if unfed)
  mediaSpikesCount: number;
  portwatchTransitDeltaPct: number | null;
  licenseTier: LicenseTier;
  lastEventAt: string | null;
  provenanceSources?: Array<{
    eventId: string;
    title: string;
    url: string;
    provider: string;
    occurredAt: string;
    licenseTier: LicenseTier;
  }>;
}

export interface EntityScreeningHit {
  entityId: string;
  matchedName: string;
  canonicalName: string;
  matchScore: number; // 0.0 to 1.0 token similarity
  countryCode: string | null;
  entityKind: SilverSanctionedEntity["entityKind"];
  effectiveProgram: SanctionProgramKind;
  effectiveRestriction: SilverSanctionedEntity["restrictionEffect"];
  inheritedViaOwnershipContagion: boolean; // true when flagged via >= 50% sanctioned parent
  parentEntityName?: string | null;
  sourceUrl: string;
  licenseTier: LicenseTier;
}

export type RiskPillarKey =
  | "regulatory_and_enforcement"
  | "tariffs_and_origin"
  | "geopolitical_and_corridor"
  | "supplier_and_entity"
  | "tech_ai_and_capital";

/**
 * Follows docs/AI_RESEARCH_LAB.md Risk Policy strictly:
 * Never emit an opaque single black-box number. Report transparent numerator/denominator
 * checks where verified, separate active blocks from upcoming proposals, and keep
 * unassessed pillars explicitly `"unknown"` (`numerator: null, denominator: null`).
 */
export interface RiskPillarMeasure {
  pillar: RiskPillarKey;
  label: string;
  status:
    | "verified_clear"
    | "duty_applicable"
    | "action_required"
    | "advisory_signal"
    | "safety_or_sanction_block"
    | "unverified_coverage"
    | "unknown";
  numerator: number | null;
  denominator: number | null;
  measuredUnit: string; // e.g., "reviewed checks passed", "stacked duty %", "CSL hits"
  headlineValue: string; // e.g., "3 of 4 checks", "27.5% stacked (0% USMCA)", "Unknown (no suppliers provided)"
  activeFindings: string[];
  upcomingProposals: string[]; // Pending bills / future deadlines (e.g., EU AI Act Aug 2028) — never fail today's sale
  evidenceCount: number;
}

export interface CausalPropagationPath {
  triggerNodeType:
    | "GeopoliticalEvent"
    | "LegalInstrument"
    | "TariffRule"
    | "SanctionedEntity"
    | "VentureRule";
  triggerLabel: string;
  hops: Array<{
    relation: string;
    targetNodeType: string;
    targetLabel: string;
  }>;
  impactSummary: string;
  mitigationLever: string | null; // e.g., "Dual-source servo controller outside CN (~0.3x exposure)"
  sourceUrl: string | null;
}

export interface FivePillarRiskProfile {
  scopeVersion: "grc-5pillar-v1";
  asOfDate: string;
  modality: AssetModality;
  pillars: Record<RiskPillarKey, RiskPillarMeasure>;
  whatAffectsWhat: CausalPropagationPath[];
}

// ============================================================================
// FollowTheMoney-Inspired Entity Name Normalizer (Deterministic, Zero-LLM)
// ============================================================================

const CORPORATE_LEGAL_SUFFIXES = new Set([
  "co",
  "company",
  "corp",
  "corporation",
  "inc",
  "incorporated",
  "ltd",
  "limited",
  "llc",
  "llp",
  "lp",
  "plc",
  "gmbh",
  "ag",
  "kg",
  "ohg",
  "ug",
  "sa",
  "sas",
  "sarl",
  "spa",
  "srl",
  "bv",
  "nv",
  "ab",
  "oy",
  "oyj",
  "as",
  "asa",
  "pte",
  "pvt",
  "sdn",
  "bhd",
  "jsc",
  "pjsc",
  "ojsc",
  "ooo",
  "zao",
  "de",
  "cv",
  "kk",
  "kabushiki",
  "kaisha",
  "holdings",
  "holding",
  "group",
]);

/**
 * Normalizes corporate, fund, or person names for restricted-party fuzzy & token matching
 * (inspired by Trade.gov CSL & OpenSanctions FollowTheMoney name-cleaning rules).
 */
export function normalizeEntityTokens(rawName: string): string {
  const asciiFolded = rawName
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9\s]/g, " ");

  const allTokens = asciiFolded
    .split(/\s+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 2);

  const coreTokens = allTokens.filter((t) => !CORPORATE_LEGAL_SUFFIXES.has(t));
  return (coreTokens.length > 0 ? coreTokens : allTokens).join(" ");
}

// ============================================================================
// Public /v1/* REST API Request/Response Contracts & MCP Tool Definitions
// ============================================================================

export interface V1RegulationsSearchRequest {
  q: string;
  jurisdiction?: string;
  domain?: ScoreDomain;
  modality?: AssetModality;
  kind?: RegulatoryInstrumentKind;
  asOfDate?: string;
  allowLiveFallback?: boolean;
  limit?: number;
}

export interface V1RegulationsSearchResponse {
  query: string;
  ragReranked: boolean;
  liveFallbackTriggered: boolean;
  activeRules: Array<{
    docId: string;
    title: string;
    jurisdictionId: string;
    scoreDomain: ScoreDomain;
    modality: AssetModality;
    perspective: PerspectiveAuthority;
    standards: string[];
    effectiveDate: string | null;
    excerpt: string;
    sourceUrl: string;
    rerankScore: number | null;
  }>;
  pendingProposals: Array<{
    docId: string;
    title: string;
    jurisdictionId: string;
    scoreDomain: ScoreDomain;
    introducedDate: string | null;
    statusText: string;
    excerpt: string;
    sourceUrl: string;
  }>;
  enforcementAndRecalls: Array<{
    docId: string;
    title: string;
    kind: "enforcement_action" | "civil_litigation" | "safety_alert";
    jurisdictionId: string;
    scoreDomain: ScoreDomain;
    date: string | null;
    excerpt: string;
    sourceUrl: string;
  }>;
  unverifiedResearchLeads?: Array<{
    docId: string;
    title: string;
    jurisdictionId: string;
    scoreDomain: ScoreDomain;
    modality: AssetModality;
    perspective: PerspectiveAuthority;
    standards: string[];
    effectiveDate: string | null;
    excerpt: string;
    sourceUrl: string;
    rerankScore: number | null;
  }>;
}

export interface V1TariffLookupRequest {
  hsCode?: string;
  productQuery?: string;
  origin: string;
  transit?: string;
  destination: string;
  asOfDate?: string;
}

export interface V1EntityScreenRequest {
  name: string;
  country?: string;
  entityKind?: SilverSanctionedEntity["entityKind"];
  minScore?: number;
}

export interface V1CorridorPulseRequest {
  target: string; // corridorId or jurisdictionId
  windowDays?: 7 | 30;
}

export interface V1RouteEvaluateRequest {
  productName: string;
  modality?: AssetModality;
  hs6Code?: string;
  eccnCode?: string;
  salesChannel?: "online" | "retail" | "b2b";
  stops: RouteStop[];
  components?: Array<{
    name: string;
    originId: string;
    alternateOriginId?: string;
    hs6Code?: string;
  }>;
  suppliers?: Array<{ name: string; countryId?: string; tier?: 1 | 2 | 3 }>;
  ventureContext?: {
    investorCountryId: string;
    targetCountryId: string;
    hasBoardOrTechAccessRights?: boolean;
  };
  asOfDate?: string;
  allowLiveFallback?: boolean;
}

export interface V1RouteEvaluateResponse {
  productName: string;
  modality: AssetModality;
  stops: Array<{
    id: string;
    name: string;
    role: RouteStopRole;
    coverage: "reviewed" | "unreviewed";
  }>;
  riskProfile: FivePillarRiskProfile;
  tariffs: EffectiveLaneTariff[];
  entityHits: EntityScreeningHit[];
  corridorPulses: CorridorPulseRollup[];
}

export interface McpToolSpec {
  name: string;
  description: string;
  restEndpoint: string;
  inputSchema: Record<string, unknown>;
}

export const V1_MCP_TOOL_DEFINITIONS: readonly McpToolSpec[] = [
  {
    name: "search_regulations",
    description:
      "Search primary-source-cited laws, regulations, pending bills, enforcement actions, and safety recalls across 24 global jurisdictions with bitemporal as_of_date filtering and cross-encoder reranking.",
    restEndpoint: "GET /v1/regulations/search",
    inputSchema: {
      type: "object",
      properties: {
        q: {
          type: "string",
          description:
            "Search query (statute, standard, component, tariff action, or compliance topic).",
        },
        jurisdiction: {
          type: "string",
          description:
            "Optional jurisdiction ID (e.g., 'us', 'nyc', 'eu', 'uk', 'cn', 'tw', 'vn', 'in', 'mx', 'jp', 'kr', 'sg', 'br', 'au').",
        },
        domain: {
          type: "string",
          enum: [
            "customs_tariffs",
            "product_safety",
            "export_controls",
            "sustainability_energy_epr",
            "labor_human_rights",
            "corporate_governance_pe_vc",
            "cybersecurity_ai_privacy",
          ],
        },
        modality: {
          type: "string",
          enum: ["hardware", "software", "ai_model", "venture_capital", "multi"],
        },
        asOfDate: {
          type: "string",
          description: "YYYY-MM-DD bitemporal point-in-time evaluation anchor.",
        },
        allowLiveFallback: {
          type: "boolean",
          description:
            "If true and OctoDB RAG has 0 matches, fetch verified official government portals live.",
        },
      },
      required: ["q"],
    },
  },
  {
    name: "lookup_route_tariffs",
    description:
      "Look up stacked import duties (MFN base + Section 301 + Section 232 + AD/CVD) versus Free Trade Agreement preferential rates (USMCA, EVFTA, RCEP, UK) and Regional Value Content thresholds by HS6/HS10 code and trade lane.",
    restEndpoint: "GET /v1/tariffs/lookup",
    inputSchema: {
      type: "object",
      properties: {
        hsCode: {
          type: "string",
          description: "6- to 10-digit HS / HTS commodity code (e.g., '847950' for industrial robots).",
        },
        productQuery: {
          type: "string",
          description: "Plain-English product/component name if HS code is unknown.",
        },
        origin: { type: "string", description: "Origin country ID (e.g., 'cn', 'tw', 'vn', 'mx')." },
        destination: { type: "string", description: "Destination market ID (e.g., 'us', 'eu', 'uk')." },
        asOfDate: { type: "string", description: "YYYY-MM-DD effective date." },
      },
      required: ["origin", "destination"],
    },
  },
  {
    name: "screen_restricted_party",
    description:
      "Screen a supplier, manufacturer, joint-venture partner, or venture investor against official sanctions and export-control lists (Trade.gov CSL: BIS Entity List, MEU, Denied Persons, OFAC SDN, plus EU/UK lists) including 50%-ownership contagion.",
    restEndpoint: "GET /v1/entities/screen",
    inputSchema: {
      type: "object",
      properties: {
        name: { type: "string", description: "Legal or trading name of company, fund, or person." },
        country: { type: "string", description: "Optional ISO-2 country filter." },
        entityKind: {
          type: "string",
          enum: ["company", "person", "vessel", "vc_fund", "state_organ"],
        },
      },
      required: ["name"],
    },
  },
  {
    name: "get_corridor_pulse",
    description:
      "Retrieve rolling 7-day or 30-day geopolitical and maritime shipping corridor disruption metrics (taiwan_strait, red_sea_suez, panama_canal, strait_of_malacca, strait_of_hormuz, or country hubs).",
    restEndpoint: "GET /v1/corridors/pulse",
    inputSchema: {
      type: "object",
      properties: {
        target: {
          type: "string",
          description: "Corridor ID (e.g., 'taiwan_strait', 'red_sea_suez') or jurisdiction ID.",
        },
        windowDays: { type: "number", enum: [7, 30] },
      },
      required: ["target"],
    },
  },
  {
    name: "evaluate_global_risk",
    description:
      "Evaluate the complete 5-Pillar evidence-backed risk profile and multi-hop causal propagation paths (what_affects_what) across physical BOM routes, software/AI exports, named suppliers, and cross-border VC/JV deals.",
    restEndpoint: "POST /v1/routes/evaluate",
    inputSchema: {
      type: "object",
      properties: {
        productName: { type: "string" },
        modality: {
          type: "string",
          enum: ["hardware", "software", "ai_model", "venture_capital", "multi"],
        },
        hs6Code: { type: "string" },
        eccnCode: { type: "string" },
        stops: {
          type: "array",
          items: {
            type: "object",
            properties: {
              id: { type: "string" },
              role: { type: "string", enum: ["origin", "assemble", "transit", "use", "sell"] },
            },
            required: ["id", "role"],
          },
        },
        suppliers: {
          type: "array",
          items: {
            type: "object",
            properties: {
              name: { type: "string" },
              countryId: { type: "string" },
            },
            required: ["name"],
          },
        },
        asOfDate: { type: "string" },
        allowLiveFallback: { type: "boolean" },
      },
      required: ["productName", "stops"],
    },
  },
] as const;

// ============================================================================
// Phase 3: Calibrated GDELT 2.0 + Walk-Forward 30-Day Corridor Forecaster
// ============================================================================

export interface CorridorDailyObservation {
  date: string; // YYYY-MM-DD
  gdeltVolume: number; // GDELT daily volume intensity
  gdeltTone: number; // GDELT daily tone
  portwatchTransitDeltaPct: number | null; // Optional NC YoY vessel delta
  officialAdvisoryActive: boolean;
  disruptionOccurredNext30d?: boolean; // Ground truth label (never used in forward prediction)
}

export interface CorridorDisruptionForecast {
  kind: "statistical_forecast";
  corridorId: CorridorId | string;
  asOfDate: string;
  horizonDays: 30;
  disruptionProb30d: number;
  confidenceBand: { low: number; high: number };
  baselineRate30d: number;
  gdeltZVol: number | null;
  gdeltTone7d: number | null;
  portwatchTransitDeltaPct: number | null;
  activeOfficialAdvisories: number;
  drivers: string[];
  modelVersion:
    | "grc-corridor-online-logreg-v2"
    | "grc-corridor-prior-v1"
    | "grc-corridor-forecast-v1";
  nonCommercialFeaturesUsed: boolean;
  unknownGaps: string[];
}

export interface WalkForwardCalibrationBucket {
  bucketLabel: string;
  count: number;
  meanPredictedProb: number;
  observedDisruptionRate: number;
}

export interface WalkForwardBacktestReport {
  corridorId: string;
  horizonDays: 30;
  samples: number;
  brierModel: number;
  brierBaseline: number;
  brierSkillScore: number;
  brierPrior?: number;
  brierSkillPrior?: number;
  modelKind?: "online_logistic_regression" | "cold_start_prior";
  calibrationBuckets: WalkForwardCalibrationBucket[];
}
