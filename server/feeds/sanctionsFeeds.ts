import {
  isNonCommercialFeedsEnabled,
  normalizeEntityTokens,
  type DatasetManifest,
  type DatasetSlug,
  type SanctionProgramKind,
  type SilverSanctionedEntity,
} from "../dataModel.js";
import {
  archiveFeedAndBuildManifest,
  chunkRecordsAsObservations,
  decodeXmlEntities,
  fetchWithTimeout,
  parseCsvRecords,
  sha256Hex,
  stripHtmlToText,
} from "./feedUtils.js";

const POLITE_UA =
  "GlobalRiskClassifierBot/1.0 (Compliance Research; +https://github.com/Pukujan/global-risk-classifier)";

export const TRADE_GOV_CSL_CSV_URL =
  "https://data.trade.gov/downloadable_consolidated_screening_list/v1/consolidated.csv";
export const EU_FSF_CSV_URL =
  "https://webgate.ec.europa.eu/fsd/fsf/public/files/csvFullSanctionsList_1_1/content";
export const EU_FSF_OPENSANCTIONS_CSV_URL =
  "https://data.opensanctions.org/datasets/latest/eu_fsf/targets.simple.csv";
export const UK_FCDO_XML_URL =
  "https://sanctionslist.fcdo.gov.uk/docs/UK-Sanctions-List.xml";
export const DHS_UFLPA_HTML_URL = "https://www.dhs.gov/uflpa-entity-list";

const lastFeedHashes = new Map<DatasetSlug, string>();

export function clearSanctionsFeedHashCache(): void {
  lastFeedHashes.clear();
}

const COUNTRY_NAME_TO_ISO2: Record<string, string> = {
  china: "cn",
  "people's republic of china": "cn",
  prc: "cn",
  "hong kong": "hk",
  russia: "ru",
  "russian federation": "ru",
  iran: "ir",
  "north korea": "kp",
  belarus: "by",
  syria: "sy",
  myanmar: "mm",
  burma: "mm",
  venezuela: "ve",
  cuba: "cu",
  "united states": "us",
  usa: "us",
  "united kingdom": "uk",
  uk: "uk",
  taiwan: "tw",
  vietnam: "vn",
  singapore: "sg",
  malaysia: "my",
  uae: "ae",
  "united arab emirates": "ae",
};

function extractIso2FromText(raw: string | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (/^[A-Za-z]{2}$/.test(trimmed)) return trimmed.toLowerCase();

  // Trade.gov CSL addresses often end segments with `, CN` or `CN;` or `Country: CN`
  const tokenMatch = trimmed.match(/(?:^|[,;\s:])([A-Z]{2})(?=[;\s,]|$)/);
  if (tokenMatch?.[1]) {
    const code = tokenMatch[1].toLowerCase();
    if (!["st", "rd", "no", "po", "na"].includes(code)) return code;
  }

  const lower = trimmed.toLowerCase();
  for (const [name, iso] of Object.entries(COUNTRY_NAME_TO_ISO2)) {
    if (lower.includes(name)) return iso;
  }
  return null;
}

function mapCslProgram(source: string): SanctionProgramKind {
  const s = source.toLowerCase();
  if (s.includes("entity list")) return "BIS_ENTITY_LIST";
  if (s.includes("military end user") || s.includes("meu")) return "BIS_MEU";
  if (s.includes("denied persons") || s.includes("dpl")) return "BIS_DENIED_PERSONS";
  if (s.includes("uflpa") || s.includes("fletf")) return "DHS_UFLPA";
  if (s.includes("sdn") || s.includes("ofac") || s.includes("treasury") || s.includes("cap") || s.includes("ssi")) {
    return "OFAC_SDN";
  }
  return "BIS_ENTITY_LIST";
}

function mapCslRestriction(
  program: SanctionProgramKind,
  licensePolicy: string
): SilverSanctionedEntity["restrictionEffect"] {
  if (program === "DHS_UFLPA") return "customs_detention_hold";
  if (program === "OFAC_SDN" || program === "BIS_DENIED_PERSONS") return "prohibited";
  if (licensePolicy.toLowerCase().includes("denial")) return "license_presumption_denial";
  return "license_presumption_denial";
}

function splitAliases(raw: string, canonicalName: string): string[] {
  if (!raw.trim()) return [];
  const canonLower = canonicalName.trim().toLowerCase();
  const seen = new Set<string>([canonLower]);
  const out: string[] = [];
  for (const part of raw.split(/[;|]+/)) {
    const clean = part.trim().replace(/^"(.*)"$/, "$1");
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(clean);
    if (out.length >= 16) break;
  }
  return out;
}

function extractLeiFromIds(raw: string | undefined): string | null {
  if (!raw) return null;
  const match = raw.match(/\bLEI[:\s#-]*([A-Z0-9]{20})\b/i);
  return match?.[1] ? match[1].toUpperCase() : null;
}

function normalizeIsoDate(raw: string | undefined, fallback: string): string {
  if (!raw) return fallback;
  const trimmed = raw.trim();
  const ymd = trimmed.match(/(\d{4})[-/](\d{2})[-/](\d{2})/);
  if (ymd) return `${ymd[1]}-${ymd[2]}-${ymd[3]}`;
  const dmy = trimmed.match(/(\d{2})[-/](\d{2})[-/](\d{4})/);
  if (dmy) return `${dmy[3]}-${dmy[2]}-${dmy[1]}`;
  return fallback;
}

/**
 * Pure parser for official Trade.gov Consolidated Screening List (CSL) CSV (29 columns).
 */
export function parseTradeGovCslCsv(
  csvText: string,
  nowIso = new Date().toISOString()
): SilverSanctionedEntity[] {
  const rows = parseCsvRecords(csvText, ",");
  const out: SilverSanctionedEntity[] = [];

  for (const row of rows) {
    const name = (row.name ?? "").trim();
    if (!name) continue;
    const idRaw = (row._id || row.entity_number || "").trim();
    const source = (row.source ?? "").trim();
    const program = mapCslProgram(source);
    const kindRaw = (row.type ?? "").toLowerCase();
    const entityKind: SilverSanctionedEntity["entityKind"] = kindRaw.includes("individual")
      ? "person"
      : kindRaw.includes("vessel") || kindRaw.includes("aircraft")
      ? "vessel"
      : "company";

    const countryCode =
      extractIso2FromText(row.addresses) ??
      extractIso2FromText(row.vessel_flag) ??
      extractIso2FromText(row.nationalities) ??
      null;

    out.push({
      entityId: `csl:${idRaw || sha256Hex(name).slice(0, 16)}`,
      canonicalName: name,
      normalizedTokens: normalizeEntityTokens(name),
      aliases: splitAliases(row.alt_names ?? "", name),
      entityKind,
      countryCode,
      listProgram: program,
      restrictionEffect: mapCslRestriction(program, row.license_policy ?? ""),
      parentEntityId: null,
      ownershipStakePct: null,
      lei: extractLeiFromIds(row.ids),
      federalRegisterCitation: (row.federal_register_notice ?? "").trim() || null,
      sourceUrl:
        (row.source_information_url ?? "").trim() ||
        (row.source_list_url ?? "").trim() ||
        "https://www.trade.gov/consolidated-screening-list",
      licenseTier: "public_domain",
      attributionText: "Trade.gov Consolidated Screening List (Public Domain)",
      validFrom: normalizeIsoDate(row.start_date, nowIso.slice(0, 10)),
      validTo: row.end_date?.trim() ? normalizeIsoDate(row.end_date, "") || null : null,
      ingestedAt: nowIso,
    });
  }
  return out;
}

/**
 * Pure parser for EU Consolidated Financial Sanctions List CSV v1.1 (semicolon-delimited).
 * Groups multi-row aliases by `Entity_LogicalId`.
 */
export function parseEuFsfCsv(
  csvText: string,
  nowIso = new Date().toISOString()
): SilverSanctionedEntity[] {
  const rows = parseCsvRecords(csvText);
  const grouped = new Map<
    string,
    {
      names: string[];
      kind: SilverSanctionedEntity["entityKind"];
      countryCode: string | null;
      sourceUrl: string;
      validFrom: string;
    }
  >();

  for (const row of rows) {
    const logicalId = (row.Entity_LogicalId || row.entity_logicalid || "").trim();
    const wholeName = (row.NameAlias_WholeName || row.namealias_wholename || "").trim();
    if (!logicalId || !wholeName) continue;

    const subjectType = (
      row.Entity_SubjectType_ClassificationCode ||
      row.Entity_SubjectType ||
      ""
    ).toUpperCase();
    const kind: SilverSanctionedEntity["entityKind"] =
      subjectType === "P" || subjectType.includes("PERSON") ? "person" : "company";
    const country =
      extractIso2FromText(row.Address_CountryIso2Code) ??
      extractIso2FromText(row.Citizenship_CountryIso2Code) ??
      extractIso2FromText(row.Address_CountryDescription);
    const sourceUrl =
      (row.Entity_Regulation_PublicationUrl ?? "").trim() ||
      "https://data.europa.eu/data/datasets/consolidated-list-of-persons-groups-and-entities-subject-to-eu-financial-sanctions";
    const validFrom = normalizeIsoDate(
      row.Entity_Regulation_EntryIntoForceDate,
      nowIso.slice(0, 10)
    );

    const existing = grouped.get(logicalId);
    if (!existing) {
      grouped.set(logicalId, {
        names: [wholeName],
        kind,
        countryCode: country,
        sourceUrl,
        validFrom,
      });
    } else {
      if (!existing.names.some((n) => n.toLowerCase() === wholeName.toLowerCase())) {
        existing.names.push(wholeName);
      }
      if (!existing.countryCode && country) existing.countryCode = country;
    }
  }

  const out: SilverSanctionedEntity[] = [];
  for (const [logicalId, info] of grouped.entries()) {
    const canonicalName = info.names[0];
    out.push({
      entityId: `eu-fsf:${logicalId}`,
      canonicalName,
      normalizedTokens: normalizeEntityTokens(canonicalName),
      aliases: info.names.slice(1, 17),
      entityKind: info.kind,
      countryCode: info.countryCode,
      listProgram: "EU_FSF",
      restrictionEffect: "prohibited",
      parentEntityId: null,
      ownershipStakePct: null,
      sourceUrl: info.sourceUrl,
      licenseTier: "open_attribution",
      attributionText: "EU Consolidated Financial Sanctions List (CC-BY 4.0)",
      validFrom: info.validFrom,
      validTo: null,
      ingestedAt: nowIso,
    });
  }
  return out;
}

/**
 * Pure parser for EU Financial Sanctions Files (FSF) mirrored by OpenSanctions
 * (`targets.simple.csv`) — strictly marked `non_commercial` (CC-BY-NC-SA 4.0)
 * and only enabled when `ENABLE_NC_RESEARCH_FEEDS=true`.
 */
export function parseOpenSanctionsEuFsfCsv(
  csvText: string,
  nowIso = new Date().toISOString()
): SilverSanctionedEntity[] {
  const rows = parseCsvRecords(csvText);
  const out: SilverSanctionedEntity[] = [];
  const seenIds = new Set<string>();

  for (const row of rows) {
    const rawId = (row.id ?? "").trim();
    const canonicalName = (row.name ?? "").trim();
    if (!rawId || !canonicalName) continue;
    if (seenIds.has(rawId)) continue;
    seenIds.add(rawId);

    const schema = (row.schema ?? "").trim().toLowerCase();
    const entityKind: SilverSanctionedEntity["entityKind"] =
      schema === "person"
        ? "person"
        : schema === "vessel" || schema === "airplane"
        ? "vessel"
        : "company";

    const countryCode =
      extractIso2FromText((row.countries ?? "").split(/[;,]/)[0]) ?? null;
    const aliases = splitAliases(row.aliases ?? "", canonicalName);
    const lei = extractLeiFromIds(row.identifiers);
    const validFrom = normalizeIsoDate(row.first_seen, nowIso.slice(0, 10));

    out.push({
      entityId: `eu-fsf:${rawId}`,
      canonicalName,
      normalizedTokens: normalizeEntityTokens(canonicalName),
      aliases,
      entityKind,
      countryCode,
      listProgram: "EU_FSF",
      restrictionEffect: "prohibited",
      parentEntityId: null,
      ownershipStakePct: null,
      sourceUrl: EU_FSF_OPENSANCTIONS_CSV_URL,
      licenseTier: "non_commercial",
      attributionText:
        "EU Financial Sanctions Files via OpenSanctions (CC-BY-NC-SA 4.0 · Non-Commercial R&D)",
      validFrom,
      validTo: null,
      ingestedAt: nowIso,
      ...(lei ? { lei } : {}),
    });
  }
  return out;
}

/**
 * Pure parser for official UK FCDO Sanctions List XML (`UK-Sanctions-List.xml`).
 */
export function parseUkFcdoXml(
  xmlText: string,
  nowIso = new Date().toISOString()
): SilverSanctionedEntity[] {
  const out: SilverSanctionedEntity[] = [];
  const designationBlocks = xmlText.match(/<Designation\b[^>]*>[\s\S]*?<\/Designation>/gi) ?? [];

  for (const block of designationBlocks) {
    const tagVal = (tag: string): string => {
      const m = block.match(new RegExp(`<${tag}\\b[^>]*>([\\s\\S]*?)<\\/${tag}>`, "i"));
      return m?.[1] ? decodeXmlEntities(m[1]).trim() : "";
    };

    const uniqueId = tagVal("UniqueID") || tagVal("OFSIGroupID");
    const kindRaw = tagVal("IndividualEntityShip").toLowerCase();
    const entityKind: SilverSanctionedEntity["entityKind"] = kindRaw.includes("individual")
      ? "person"
      : kindRaw.includes("ship")
      ? "vessel"
      : "company";

    const nameBlocks = block.match(/<Name\b[^>]*>[\s\S]*?<\/Name>/gi) ?? [];
    const parsedNames: string[] = [];
    for (const nb of nameBlocks) {
      const partTags = ["Name1", "Name2", "Name3", "Name4", "Name5", "Name6"];
      const name6Match = nb.match(/<Name6\b[^>]*>([\s\S]*?)<\/Name6>/i);
      const name6 = name6Match?.[1] ? decodeXmlEntities(name6Match[1]).trim() : "";
      const joined = partTags
        .map((t) => {
          const m = nb.match(new RegExp(`<${t}\\b[^>]*>([\\s\\S]*?)<\\/${t}>`, "i"));
          return m?.[1] ? decodeXmlEntities(m[1]).trim() : "";
        })
        .filter(Boolean)
        .join(" ")
        .trim();
      const candidate = entityKind === "person" && joined ? joined : name6 || joined;
      if (candidate && !parsedNames.some((n) => n.toLowerCase() === candidate.toLowerCase())) {
        parsedNames.push(candidate);
      }
    }

    const canonicalName = parsedNames[0];
    if (!canonicalName) continue;

    const countryCode =
      extractIso2FromText(tagVal("AddressCountry")) ??
      extractIso2FromText(tagVal("CountryOfBirth")) ??
      null;

    out.push({
      entityId: `uk-fcdo:${uniqueId || sha256Hex(canonicalName).slice(0, 16)}`,
      canonicalName,
      normalizedTokens: normalizeEntityTokens(canonicalName),
      aliases: parsedNames.slice(1, 17),
      entityKind,
      countryCode,
      listProgram: "UK_OFSI",
      restrictionEffect: "prohibited",
      parentEntityId: null,
      ownershipStakePct: null,
      sourceUrl: "https://www.gov.uk/government/publications/the-uk-sanctions-list",
      licenseTier: "open_attribution",
      attributionText: "UK FCDO Sanctions List (OGL v3.0)",
      validFrom: normalizeIsoDate(tagVal("DateDesignated"), nowIso.slice(0, 10)),
      validTo: null,
      ingestedAt: nowIso,
    });
  }
  return out;
}

/**
 * Pure parser for official DHS UFLPA Entity List HTML table (`public_domain`).
 * Never uses NC third-party mirrors like OpenSanctions.
 */
export function parseDhsUflpaHtml(
  htmlText: string,
  nowIso = new Date().toISOString()
): SilverSanctionedEntity[] {
  const out: SilverSanctionedEntity[] = [];
  const seen = new Set<string>();
  const tableBlocks = htmlText.match(/<table\b[^>]*>[\s\S]*?<\/table>/gi) ?? [htmlText];

  for (const table of tableBlocks) {
    const trMatches = table.match(/<tr\b[^>]*>[\s\S]*?<\/tr>/gi) ?? [];
    for (const tr of trMatches) {
      if (/<th\b/i.test(tr) && !/<td\b/i.test(tr)) continue;
      const tds = Array.from(tr.matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/gi)).map((m) =>
        stripHtmlToText(m[1] ?? "")
      );
      if (tds.length === 0) continue;
      const rawName = tds[0].trim();
      if (!rawName || rawName.length < 3 || /^entity\s*name$/i.test(rawName)) continue;

      // Split optional "(also known as ...)" or "; f.k.a. ..." aliases
      const parts = rawName.split(/\s*\((?:also\s+known\s+as|a\.k\.a\.?|f\.k\.a\.?)[:\s]*([^)]+)\)\s*/i);
      const canonicalName = (parts[0] ?? rawName).replace(/[;\s]+$/, "").trim();
      if (!canonicalName) continue;
      const key = canonicalName.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);

      const aliases = parts[1]
        ? splitAliases(parts[1].replace(/,\s*/g, ";"), canonicalName)
        : [];
      const effectiveDate = tds.find((cell) => /\d{4}[-/]\d{2}[-/]\d{2}|\b[A-Za-z]+\s+\d{1,2},\s+\d{4}\b/.test(cell));
      const parsedDate = effectiveDate && !Number.isNaN(Date.parse(effectiveDate))
        ? new Date(effectiveDate).toISOString().slice(0, 10)
        : nowIso.slice(0, 10);

      out.push({
        entityId: `dhs-uflpa:${sha256Hex(canonicalName).slice(0, 16)}`,
        canonicalName,
        normalizedTokens: normalizeEntityTokens(canonicalName),
        aliases,
        entityKind: "company",
        countryCode: "cn",
        listProgram: "DHS_UFLPA",
        restrictionEffect: "customs_detention_hold",
        parentEntityId: null,
        ownershipStakePct: null,
        sourceUrl: DHS_UFLPA_HTML_URL,
        licenseTier: "public_domain",
        attributionText: "U.S. DHS UFLPA Entity List (Public Domain)",
        validFrom: parsedDate,
        validTo: null,
        ingestedAt: nowIso,
      });
    }
  }
  return out;
}

export interface SanctionsFeedSyncResult {
  dataset: DatasetSlug;
  entities: SilverSanctionedEntity[];
  manifest: DatasetManifest | null;
  skippedUnchanged: boolean;
  error?: string;
}

async function runSingleSanctionsFeed(params: {
  dataset: DatasetSlug;
  url: string;
  minRowCountThreshold: number;
  maxAgeHours: number;
  licenseTier: DatasetManifest["licenseTier"];
  parser: (raw: string, nowIso: string) => SilverSanctionedEntity[];
  forceRefresh?: boolean;
  archiveToDuckLake?: boolean;
  timeoutMs?: number;
}): Promise<SanctionsFeedSyncResult> {
  try {
    const res = await fetchWithTimeout(params.url, {
      timeoutMs: params.timeoutMs ?? 25_000,
      headers: { "User-Agent": POLITE_UA, Accept: "*/*" },
    });
    if (!res.ok) {
      return {
        dataset: params.dataset,
        entities: [],
        manifest: null,
        skippedUnchanged: false,
        error: `HTTP ${res.status} from ${params.url}`,
      };
    }

    const rawText = await res.text();
    const rawHash = sha256Hex(rawText);
    if (!params.forceRefresh && lastFeedHashes.get(params.dataset) === rawHash) {
      return {
        dataset: params.dataset,
        entities: [],
        manifest: null,
        skippedUnchanged: true,
      };
    }

    const nowIso = new Date().toISOString();
    const entities = params.parser(rawText, nowIso);
    if (entities.length > 0) {
      lastFeedHashes.set(params.dataset, rawHash);
    }

    const observations = chunkRecordsAsObservations(entities, {
      prefix: params.dataset,
      sourceKind: "sanctions",
      sourceUrl: params.url,
      jurisdiction: params.dataset.includes("eu")
        ? "eu"
        : params.dataset.includes("uk")
        ? "uk"
        : "us",
      chunkSize: 500,
      serialize: (e) => ({
        id: e.entityId,
        name: e.canonicalName,
        kind: e.entityKind,
        cc: e.countryCode,
        prog: e.listProgram,
        eff: e.restrictionEffect,
        lei: e.lei ?? null,
      }),
    });

    if (params.archiveToDuckLake === false) {
      return {
        dataset: params.dataset,
        entities,
        manifest: null,
        skippedUnchanged: false,
      };
    }

    const { manifest } = await archiveFeedAndBuildManifest({
      dataset: params.dataset,
      observations,
      domainRowCount: entities.length,
      minRowCountThreshold: params.minRowCountThreshold,
      maxAgeHours: params.maxAgeHours,
      sourceUrl: params.url,
      licenseTier: params.licenseTier,
      syncedAt: nowIso,
      rawDigest: rawHash,
    });

    return {
      dataset: params.dataset,
      entities,
      manifest,
      skippedUnchanged: false,
    };
  } catch (err) {
    return {
      dataset: params.dataset,
      entities: [],
      manifest: null,
      skippedUnchanged: false,
      error: err instanceof Error ? err.message : "Sanctions feed fetch failed",
    };
  }
}

export async function fetchTradeGovCslBulk(options?: {
  forceRefresh?: boolean;
  archiveToDuckLake?: boolean;
}): Promise<SanctionsFeedSyncResult> {
  return runSingleSanctionsFeed({
    dataset: "grc-sanctions-csl",
    url: TRADE_GOV_CSL_CSV_URL,
    minRowCountThreshold: 20_000,
    maxAgeHours: 48,
    licenseTier: "public_domain",
    parser: parseTradeGovCslCsv,
    forceRefresh: options?.forceRefresh,
    archiveToDuckLake: options?.archiveToDuckLake,
    timeoutMs: 30_000,
  });
}

export async function fetchEuFsfBulk(options?: {
  forceRefresh?: boolean;
  archiveToDuckLake?: boolean;
}): Promise<SanctionsFeedSyncResult> {
  const official = await runSingleSanctionsFeed({
    dataset: "grc-sanctions-eu-fsf",
    url: EU_FSF_CSV_URL,
    minRowCountThreshold: 3_000,
    maxAgeHours: 48,
    licenseTier: "open_attribution",
    parser: parseEuFsfCsv,
    forceRefresh: options?.forceRefresh,
    archiveToDuckLake: false,
    timeoutMs: 30_000,
  });

  if (official.entities.length > 0 || official.skippedUnchanged) {
    if (options?.archiveToDuckLake !== false && official.entities.length > 0) {
      return runSingleSanctionsFeed({
        dataset: "grc-sanctions-eu-fsf",
        url: EU_FSF_CSV_URL,
        minRowCountThreshold: 3_000,
        maxAgeHours: 48,
        licenseTier: "open_attribution",
        parser: parseEuFsfCsv,
        forceRefresh: true,
        archiveToDuckLake: true,
        timeoutMs: 30_000,
      });
    }
    return official;
  }

  // Commercial-clean default: never pull CC-BY-NC-SA OpenSanctions mirror unless NC R&D feeds are explicitly enabled.
  if (isNonCommercialFeedsEnabled()) {
    const ncMirror = await runSingleSanctionsFeed({
      dataset: "grc-sanctions-eu-fsf",
      url: EU_FSF_OPENSANCTIONS_CSV_URL,
      minRowCountThreshold: 3_000,
      maxAgeHours: 48,
      licenseTier: "non_commercial",
      parser: parseOpenSanctionsEuFsfCsv,
      forceRefresh: options?.forceRefresh,
      archiveToDuckLake: options?.archiveToDuckLake,
      timeoutMs: 45_000,
    });
    if (ncMirror.entities.length > 0 || ncMirror.skippedUnchanged) {
      return ncMirror;
    }
  }

  // Archive empty official manifest so freshness dashboard honestly marks it unverified.
  if (options?.archiveToDuckLake !== false) {
    return runSingleSanctionsFeed({
      dataset: "grc-sanctions-eu-fsf",
      url: EU_FSF_CSV_URL,
      minRowCountThreshold: 3_000,
      maxAgeHours: 48,
      licenseTier: "open_attribution",
      parser: parseEuFsfCsv,
      forceRefresh: true,
      archiveToDuckLake: true,
      timeoutMs: 15_000,
    });
  }
  return official;
}

export async function fetchUkFcdoBulk(options?: {
  forceRefresh?: boolean;
  archiveToDuckLake?: boolean;
}): Promise<SanctionsFeedSyncResult> {
  return runSingleSanctionsFeed({
    dataset: "grc-sanctions-uk-fcdo",
    url: UK_FCDO_XML_URL,
    minRowCountThreshold: 3_000,
    maxAgeHours: 48,
    licenseTier: "open_attribution",
    parser: parseUkFcdoXml,
    forceRefresh: options?.forceRefresh,
    archiveToDuckLake: options?.archiveToDuckLake,
    timeoutMs: 30_000,
  });
}

export async function fetchDhsUflpaList(options?: {
  forceRefresh?: boolean;
  archiveToDuckLake?: boolean;
}): Promise<SanctionsFeedSyncResult> {
  return runSingleSanctionsFeed({
    dataset: "grc-sanctions-dhs-uflpa",
    url: DHS_UFLPA_HTML_URL,
    minRowCountThreshold: 100,
    maxAgeHours: 168,
    licenseTier: "public_domain",
    parser: parseDhsUflpaHtml,
    forceRefresh: options?.forceRefresh,
    archiveToDuckLake: options?.archiveToDuckLake,
    timeoutMs: 25_000,
  });
}

export async function syncAllSanctionsFeeds(options?: {
  forceRefresh?: boolean;
  archiveToDuckLake?: boolean;
}): Promise<{
  results: SanctionsFeedSyncResult[];
  entities: SilverSanctionedEntity[];
  manifests: DatasetManifest[];
}> {
  const fetchers: Array<{
    name: string;
    run: () => Promise<SanctionsFeedSyncResult>;
  }> = [
    { name: "trade_gov_csl", run: () => fetchTradeGovCslBulk(options) },
    { name: "eu_fsf", run: () => fetchEuFsfBulk(options) },
    { name: "uk_fcdo", run: () => fetchUkFcdoBulk(options) },
    { name: "dhs_uflpa", run: () => fetchDhsUflpaList(options) },
  ];

  const results: SanctionsFeedSyncResult[] = [];
  const entities: SilverSanctionedEntity[] = [];
  const manifests: DatasetManifest[] = [];

  for (const fetcher of fetchers) {
    try {
      const value = await fetcher.run();
      results.push(value);
      entities.push(...value.entities);
      if (value.manifest) manifests.push(value.manifest);
    } catch (err) {
      console.warn(
        `Sanctions feed ${fetcher.name} failed:`,
        err instanceof Error ? err.message : String(err)
      );
    }
  }
  return { results, entities, manifests };
}
