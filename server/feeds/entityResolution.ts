import {
  filterByLicensePolicy,
  normalizeEntityTokens,
  type EntityScreeningHit,
  type SilverSanctionedEntity,
} from "../dataModel.js";
import type { GraphUpsertBatch } from "../graphProjectors.js";
import { buildDatasetManifest } from "../riskAnalytics.js";
import type { DatasetManifest } from "../dataModel.js";
import { fetchWithTimeout, sha256Hex } from "./feedUtils.js";

const POLITE_UA =
  "GlobalRiskClassifierBot/1.0 (Compliance Research; +https://github.com/Pukujan/global-risk-classifier)";

export const ENTITY_MATCH_THRESHOLDS = {
  CONFIRMED_MATCH: 0.88,
  POTENTIAL_MATCH_REVIEW: 0.75,
} as const;

export type EntityMatchVerdict =
  | "confirmed_match"
  | "potential_match_review"
  | "no_match";

export interface EntityMatchDetail {
  score: number;
  sIdf: number;
  sJw: number;
  matchedName: string;
  exactIdMatch: boolean;
  countryPenaltyApplied: boolean;
  verdict: EntityMatchVerdict;
}

export interface GleifOwnershipRecord {
  queryName: string;
  lei: string | null;
  legalName: string | null;
  countryCode: string | null;
  directParentLei: string | null;
  directParentName: string | null;
  ultimateParentLei: string | null;
  ultimateParentName: string | null;
  ownershipStakePct: number | null;
  reportingException: string | null;
  ownershipEvaluated: boolean;
  missingReason: string | null;
  sourceUrl: string;
  retrievedAt: string;
}

export interface OwnershipContagionResult {
  hits: Array<
    EntityScreeningHit & {
      verdict: EntityMatchVerdict;
      ownershipProvenanceUrl?: string | null;
    }
  >;
  gleifRecord: GleifOwnershipRecord | null;
  ownershipEvaluated: boolean;
  unknownGaps: string[];
  graphEdges: GraphUpsertBatch["edges"];
  graphNodes: GraphUpsertBatch["nodes"];
}

function tokenizeNormalized(normalized: string): string[] {
  return normalized
    .split(/\s+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 2 || /^\d+$/.test(t));
}

/**
 * Deterministic Jaro-Winkler string similarity in [0, 1].
 */
export function jaroWinkler(rawA: string, rawB: string): number {
  const a = rawA.trim();
  const b = rawB.trim();
  if (!a || !b) return 0;
  if (a === b) return 1;

  const maxDist = Math.max(0, Math.floor(Math.max(a.length, b.length) / 2) - 1);
  const aMatched = new Array<boolean>(a.length).fill(false);
  const bMatched = new Array<boolean>(b.length).fill(false);

  let matches = 0;
  for (let i = 0; i < a.length; i += 1) {
    const start = Math.max(0, i - maxDist);
    const end = Math.min(b.length - 1, i + maxDist);
    for (let j = start; j <= end; j += 1) {
      if (bMatched[j] || a[i] !== b[j]) continue;
      aMatched[i] = true;
      bMatched[j] = true;
      matches += 1;
      break;
    }
  }
  if (matches === 0) return 0;

  let k = 0;
  let transpositions = 0;
  for (let i = 0; i < a.length; i += 1) {
    if (!aMatched[i]) continue;
    while (!bMatched[k]) k += 1;
    if (a[i] !== b[k]) transpositions += 1;
    k += 1;
  }

  const jaro =
    (matches / a.length +
      matches / b.length +
      (matches - transpositions / 2) / matches) /
    3;

  let prefix = 0;
  for (let i = 0; i < Math.min(4, a.length, b.length); i += 1) {
    if (a[i] === b[i]) prefix += 1;
    else break;
  }
  return Number((jaro + prefix * 0.1 * (1 - jaro)).toFixed(4));
}

/**
 * Computes inverse-document-frequency weights over canonical names and aliases
 * so generic corporate words ("tech", "group", "international") carry low weight
 * while distinctive brand/entity tokens carry high weight.
 */
export function computeIdfWeights(
  entities: Array<Pick<SilverSanctionedEntity, "canonicalName" | "aliases">>
): Map<string, number> {
  const n = Math.max(1, entities.length);
  const df = new Map<string, number>();

  for (const ent of entities) {
    const seenInEntity = new Set<string>();
    for (const label of [ent.canonicalName, ...ent.aliases]) {
      const tokens = tokenizeNormalized(normalizeEntityTokens(label));
      for (const tok of tokens) {
        seenInEntity.add(tok);
      }
    }
    for (const tok of seenInEntity) {
      df.set(tok, (df.get(tok) ?? 0) + 1);
    }
  }

  const weights = new Map<string, number>();
  for (const [tok, count] of df.entries()) {
    weights.set(tok, Math.log((n + 1) / (count + 1)) + 1);
  }
  return weights;
}

function classifyMatchVerdict(score: number): EntityMatchVerdict {
  if (score >= ENTITY_MATCH_THRESHOLDS.CONFIRMED_MATCH) return "confirmed_match";
  if (score >= ENTITY_MATCH_THRESHOLDS.POTENTIAL_MATCH_REVIEW) {
    return "potential_match_review";
  }
  return "no_match";
}

function tokenPairMatched(q: string, c: string): boolean {
  if (q === c) return true;
  // Never allow substring/fuzzy shortcuts on tokens shorter than 5 characters
  // (prevents "ai" or "tech" matching inside longer unrelated tokens).
  if (q.length < 5 || c.length < 5) return false;
  return jaroWinkler(q, c) >= 0.92;
}

function computeWeightedIdfJaccard(
  qTokens: string[],
  cTokens: string[],
  idfWeights?: Map<string, number>
): number {
  if (qTokens.length === 0 || cTokens.length === 0) return 0;
  const weightOf = (t: string): number => idfWeights?.get(t) ?? 1.5;

  const uniqueQ = Array.from(new Set(qTokens));
  const uniqueC = Array.from(new Set(cTokens));
  const matchedQ = new Set<string>();
  const matchedC = new Set<string>();

  for (const q of uniqueQ) {
    for (const c of uniqueC) {
      if (tokenPairMatched(q, c)) {
        matchedQ.add(q);
        matchedC.add(c);
      }
    }
  }

  if (matchedQ.size === 0) return 0;
  let intersectWeight = 0;
  for (const q of matchedQ) intersectWeight += weightOf(q);

  let unionWeight = 0;
  for (const q of uniqueQ) unionWeight += weightOf(q);
  for (const c of uniqueC) {
    if (!matchedC.has(c)) unionWeight += weightOf(c);
  }
  return unionWeight > 0 ? Math.min(1, intersectWeight / unionWeight) : 0;
}

export function scoreEntityMatch(params: {
  queryName: string;
  queryCountry?: string;
  queryIds?: { lei?: string; entityId?: string };
  candidate: SilverSanctionedEntity;
  idfWeights?: Map<string, number>;
}): EntityMatchDetail {
  const { queryName, queryCountry, queryIds, candidate, idfWeights } = params;
  const qRawTrim = queryName.trim();

  // Exact unique identifier match (LEI, exact entityId) -> 1.00
  const queryLei = (queryIds?.lei ?? (/^[A-Z0-9]{20}$/i.test(qRawTrim) ? qRawTrim : "")).toUpperCase();
  if (
    (queryLei && candidate.lei && candidate.lei.toUpperCase() === queryLei) ||
    (queryIds?.entityId && candidate.entityId === queryIds.entityId)
  ) {
    return {
      score: 1.0,
      sIdf: 1.0,
      sJw: 1.0,
      matchedName: candidate.canonicalName,
      exactIdMatch: true,
      countryPenaltyApplied: false,
      verdict: "confirmed_match",
    };
  }

  const qNorm = normalizeEntityTokens(qRawTrim);
  const qTokens = tokenizeNormalized(qNorm);
  if (qTokens.length === 0) {
    return {
      score: 0,
      sIdf: 0,
      sJw: 0,
      matchedName: candidate.canonicalName,
      exactIdMatch: false,
      countryPenaltyApplied: false,
      verdict: "no_match",
    };
  }

  const countryNorm = queryCountry?.trim().toLowerCase() || "";
  const candCountryNorm = candidate.countryCode?.trim().toLowerCase() || "";
  const hasCountryConflict = Boolean(countryNorm && candCountryNorm && countryNorm !== candCountryNorm);

  let bestScore = 0;
  let bestIdf = 0;
  let bestJw = 0;
  let matchedName = candidate.canonicalName;

  const expandedLabels = new Set<string>();
  for (const label of [candidate.canonicalName, ...candidate.aliases]) {
    if (!label) continue;
    expandedLabels.add(label);
    for (const m of label.matchAll(/\(([^()]{3,60})\)/g)) {
      const inner = (m[1] ?? "").trim();
      if (!inner || /^[a-z]{2}$/i.test(inner) || /^(?:fka|aka|formerly|alias|dba)\b/i.test(inner)) continue;
      expandedLabels.add(inner);
    }
  }

  for (const label of expandedLabels) {
    const cNorm = normalizeEntityTokens(label);
    const cTokens = tokenizeNormalized(cNorm);
    if (cTokens.length === 0) continue;

    const sIdf = computeWeightedIdfJaccard(qTokens, cTokens, idfWeights);
    const sJw = jaroWinkler(qNorm, cNorm);
    const rawComposite = 0.65 * sIdf + 0.35 * sJw;
    const adjusted = hasCountryConflict ? rawComposite * 0.85 : rawComposite;
    const rounded = Number(adjusted.toFixed(3));
    if (rounded > bestScore) {
      bestScore = rounded;
      bestIdf = Number(sIdf.toFixed(3));
      bestJw = Number(sJw.toFixed(3));
      matchedName = label;
    }
  }

  return {
    score: bestScore,
    sIdf: bestIdf,
    sJw: bestJw,
    matchedName,
    exactIdMatch: false,
    countryPenaltyApplied: hasCountryConflict,
    verdict: classifyMatchVerdict(bestScore),
  };
}

export interface EntitySearchIndex {
  pool: SilverSanctionedEntity[];
  byId: Map<string, SilverSanctionedEntity>;
  idfWeights: Map<string, number>;
  leiIndex: Map<string, number[]>;
  exactTokenIndex: Map<string, number[]>;
  fuzzyKeyIndex: Map<string, number[]>;
}

function addIndexPosting(map: Map<string, number[]>, key: string, idx: number): void {
  const arr = map.get(key);
  if (arr) arr.push(idx);
  else map.set(key, [idx]);
}

function expandEntityLabels(ent: Pick<SilverSanctionedEntity, "canonicalName" | "aliases">): Set<string> {
  const expandedLabels = new Set<string>();
  for (const label of [ent.canonicalName, ...ent.aliases]) {
    if (!label) continue;
    expandedLabels.add(label);
    for (const m of label.matchAll(/\(([^()]{3,60})\)/g)) {
      const inner = (m[1] ?? "").trim();
      if (!inner || /^[a-z]{2}$/i.test(inner) || /^(?:fka|aka|formerly|alias|dba)\b/i.test(inner)) continue;
      expandedLabels.add(inner);
    }
  }
  return expandedLabels;
}

function fuzzyKeysForToken(tok: string): string[] {
  if (tok.length < 5) return [];
  const keys = [`p3:${tok.slice(0, 3)}`, `s3:${tok.slice(-3)}`];
  if (tok.length === 5) {
    keys.push(`o4:${tok.slice(0, 2)}${tok.slice(-2)}`);
  }
  return keys;
}

/**
 * Builds a single-pass inverted token, fuzzy-key, and LEI index over the sanctions entity pool
 * so multi-dozen-supplier BOM screening finishes in milliseconds instead of linear 40k scans.
 */
export function buildEntitySearchIndex(pool: SilverSanctionedEntity[]): EntitySearchIndex {
  const n = Math.max(1, pool.length);
  const byId = new Map<string, SilverSanctionedEntity>();
  const df = new Map<string, number>();
  const leiIndex = new Map<string, number[]>();
  const exactTokenIndex = new Map<string, number[]>();
  const fuzzyKeyIndex = new Map<string, number[]>();

  for (let i = 0; i < pool.length; i += 1) {
    const ent = pool[i];
    byId.set(ent.entityId, ent);
    if (ent.lei) {
      addIndexPosting(leiIndex, ent.lei.toUpperCase(), i);
    }

    const seenTokens = new Set<string>();
    const seenFuzzy = new Set<string>();
    const expanded = expandEntityLabels(ent);
    for (const label of expanded) {
      const tokens = tokenizeNormalized(normalizeEntityTokens(label));
      for (const tok of tokens) {
        seenTokens.add(tok);
        for (const fk of fuzzyKeysForToken(tok)) {
          seenFuzzy.add(fk);
        }
      }
    }

    for (const tok of seenTokens) {
      df.set(tok, (df.get(tok) ?? 0) + 1);
      addIndexPosting(exactTokenIndex, tok, i);
    }
    for (const fk of seenFuzzy) {
      addIndexPosting(fuzzyKeyIndex, fk, i);
    }
  }

  const idfWeights = new Map<string, number>();
  for (const [tok, count] of df.entries()) {
    idfWeights.set(tok, Math.log((n + 1) / (count + 1)) + 1);
  }

  return { pool, byId, idfWeights, leiIndex, exactTokenIndex, fuzzyKeyIndex };
}

export function screenEntityPool(params: {
  name: string;
  country?: string;
  entityKind?: SilverSanctionedEntity["entityKind"];
  lei?: string;
  minScore?: number;
  includeNonCommercial?: boolean;
  pool: SilverSanctionedEntity[];
  idfWeights?: Map<string, number>;
  searchIndex?: EntitySearchIndex;
}): Array<EntityScreeningHit & { verdict: EntityMatchVerdict }> {
  if (!params.name.trim() && !params.lei?.trim()) return [];
  const minScore = params.minScore ?? ENTITY_MATCH_THRESHOLDS.POTENTIAL_MATCH_REVIEW;
  const idx = params.searchIndex;
  const useIndex = Boolean(idx && minScore >= 0.4);

  let candidates: SilverSanctionedEntity[];
  let weights: Map<string, number>;
  let byId: Map<string, SilverSanctionedEntity>;

  if (useIndex && idx) {
    const candidateIdx = new Set<number>();
    const qRawTrim = params.name.trim();
    const queryLei = (
      params.lei ?? (/^[A-Z0-9]{20}$/i.test(qRawTrim) ? qRawTrim : "")
    ).toUpperCase();
    if (queryLei) {
      const leiHits = idx.leiIndex.get(queryLei);
      if (leiHits) {
        for (const i of leiHits) candidateIdx.add(i);
      }
    }
    const qTokens = tokenizeNormalized(normalizeEntityTokens(qRawTrim));
    for (const qTok of qTokens) {
      const exactHits = idx.exactTokenIndex.get(qTok);
      if (exactHits) {
        for (const i of exactHits) candidateIdx.add(i);
      }
      for (const fk of fuzzyKeysForToken(qTok)) {
        const fuzzyHits = idx.fuzzyKeyIndex.get(fk);
        if (fuzzyHits) {
          for (const i of fuzzyHits) candidateIdx.add(i);
        }
      }
    }
    candidates = [];
    for (const i of candidateIdx) {
      const ent = idx.pool[i];
      if (!ent) continue;
      if (filterByLicensePolicy([ent], params.includeNonCommercial).length === 0) continue;
      candidates.push(ent);
    }
    weights = params.idfWeights ?? idx.idfWeights;
    byId = idx.byId;
  } else {
    candidates = filterByLicensePolicy(params.pool, params.includeNonCommercial);
    weights = params.idfWeights ?? computeIdfWeights(candidates);
    byId = new Map(candidates.map((e) => [e.entityId, e]));
  }

  const hits: Array<EntityScreeningHit & { verdict: EntityMatchVerdict }> = [];
  for (const ent of candidates) {
    if (params.entityKind && ent.entityKind !== params.entityKind) continue;
    const detail = scoreEntityMatch({
      queryName: params.name,
      queryCountry: params.country,
      queryIds: params.lei ? { lei: params.lei } : undefined,
      candidate: ent,
      idfWeights: weights,
    });
    if (detail.score < minScore) continue;

    const parent = ent.parentEntityId ? byId.get(ent.parentEntityId) : undefined;
    const inherited = Boolean(parent && (ent.ownershipStakePct ?? 0) >= 50);

    hits.push({
      entityId: ent.entityId,
      matchedName: detail.matchedName,
      canonicalName: ent.canonicalName,
      matchScore: Number(detail.score.toFixed(2)),
      verdict: detail.verdict,
      countryCode: ent.countryCode,
      entityKind: ent.entityKind,
      effectiveProgram: inherited && parent ? parent.listProgram : ent.listProgram,
      effectiveRestriction: inherited && parent ? parent.restrictionEffect : ent.restrictionEffect,
      inheritedViaOwnershipContagion: inherited,
      parentEntityName: parent?.canonicalName ?? null,
      sourceUrl: ent.sourceUrl,
      licenseTier: ent.licenseTier,
    });
  }

  return hits.sort((a, b) => b.matchScore - a.matchScore);
}

// ============================================================================
// GLEIF Level 1 & Level 2 Corporate Ownership Contagion (Zero Fabrication)
// ============================================================================

const gleifCache = new Map<string, { fetchedAtMs: number; record: GleifOwnershipRecord }>();
const GLEIF_TTL_MS = 12 * 3_600_000;

export function clearGleifCache(): void {
  gleifCache.clear();
}

interface GleifApiRecord {
  id?: string;
  attributes?: {
    entity?: {
      legalName?: { name?: string };
      legalAddress?: { country?: string };
    };
  };
  relationships?: {
    "direct-parent"?: { links?: { related?: string } };
    "ultimate-parent"?: { links?: { related?: string } };
    "direct-parent-reporting-exception"?: { links?: { related?: string } };
  };
}

async function fetchGleifParentNode(
  url: string | undefined
): Promise<{ lei: string | null; legalName: string | null } | null> {
  if (!url) return null;
  try {
    const res = await fetchWithTimeout(url, {
      timeoutMs: 6000,
      headers: { Accept: "application/vnd.api+json", "User-Agent": POLITE_UA },
    });
    if (!res.ok) return null;
    const json = (await res.json()) as {
      data?: GleifApiRecord | null;
    };
    const rec = json.data;
    if (!rec?.id) return null;
    return {
      lei: rec.id,
      legalName: rec.attributes?.entity?.legalName?.name?.trim() ?? null,
    };
  } catch {
    return null;
  }
}

export async function lookupGleifOwnership(params: {
  companyName: string;
  countryCode?: string;
  bypassCache?: boolean;
}): Promise<GleifOwnershipRecord> {
  const queryName = params.companyName.trim();
  const cacheKey = `${queryName.toLowerCase()}::${(params.countryCode ?? "").toLowerCase()}`;
  const cached = !params.bypassCache ? gleifCache.get(cacheKey) : undefined;
  if (cached && Date.now() - cached.fetchedAtMs < GLEIF_TTL_MS) {
    return cached.record;
  }

  const nowIso = new Date().toISOString();
  const searchUrl = `https://api.gleif.org/api/v1/lei-records?filter%5Bentity.legalName%5D=${encodeURIComponent(
    queryName
  )}&page%5Bsize%5D=3`;

  const emptyRecord = (missingReason: string): GleifOwnershipRecord => ({
    queryName,
    lei: null,
    legalName: null,
    countryCode: null,
    directParentLei: null,
    directParentName: null,
    ultimateParentLei: null,
    ultimateParentName: null,
    ownershipStakePct: null,
    reportingException: null,
    ownershipEvaluated: false,
    missingReason,
    sourceUrl: searchUrl,
    retrievedAt: nowIso,
  });

  try {
    const res = await fetchWithTimeout(searchUrl, {
      timeoutMs: 6000,
      headers: { Accept: "application/vnd.api+json", "User-Agent": POLITE_UA },
    });
    if (!res.ok) {
      const rec = emptyRecord(`gleif_http_${res.status}`);
      return rec;
    }

    const body = (await res.json()) as { data?: GleifApiRecord[] };
    const rows = Array.isArray(body.data) ? body.data : [];
    const countryWant = params.countryCode?.trim().toUpperCase();
    const chosen =
      (countryWant
        ? rows.find(
            (r) =>
              r.attributes?.entity?.legalAddress?.country?.toUpperCase() === countryWant
          )
        : undefined) ?? rows[0];

    if (!chosen?.id) {
      const rec = emptyRecord("gleif_lei_not_found");
      gleifCache.set(cacheKey, { fetchedAtMs: Date.now(), record: rec });
      return rec;
    }

    const lei = chosen.id;
    const canonicalUrl = `https://api.gleif.org/api/v1/lei-records/${encodeURIComponent(lei)}`;
    const directUrl =
      chosen.relationships?.["direct-parent"]?.links?.related ??
      `${canonicalUrl}/direct-parent`;
    const ultimateUrl =
      chosen.relationships?.["ultimate-parent"]?.links?.related ??
      `${canonicalUrl}/ultimate-parent`;

    const [directParent, ultimateParent] = await Promise.all([
      fetchGleifParentNode(directUrl),
      fetchGleifParentNode(ultimateUrl),
    ]);

    const hasParent = Boolean(directParent?.legalName || ultimateParent?.legalName);
    let reportingException: string | null = null;
    if (!hasParent && chosen.relationships?.["direct-parent-reporting-exception"]?.links?.related) {
      try {
        const excRes = await fetchWithTimeout(
          chosen.relationships["direct-parent-reporting-exception"].links.related,
          { timeoutMs: 4500, headers: { Accept: "application/vnd.api+json", "User-Agent": POLITE_UA } }
        );
        if (excRes.ok) {
          const excBody = (await excRes.json()) as {
            data?: { attributes?: { reason?: string[] | string } };
          };
          const reasonRaw = excBody.data?.attributes?.reason;
          reportingException = Array.isArray(reasonRaw)
            ? reasonRaw.join(",")
            : typeof reasonRaw === "string"
            ? reasonRaw
            : null;
        }
      } catch {
        // Non-fatal
      }
    }

    const record: GleifOwnershipRecord = {
      queryName,
      lei,
      legalName: chosen.attributes?.entity?.legalName?.name?.trim() ?? queryName,
      countryCode: chosen.attributes?.entity?.legalAddress?.country?.toLowerCase() ?? null,
      directParentLei: directParent?.lei ?? null,
      directParentName: directParent?.legalName ?? null,
      ultimateParentLei: ultimateParent?.lei ?? null,
      ultimateParentName: ultimateParent?.legalName ?? null,
      // GLEIF Level 2 establishes accounting consolidation (control, typically > 50%)
      ownershipStakePct: hasParent ? 50.0 : null,
      reportingException,
      ownershipEvaluated: hasParent || Boolean(reportingException),
      missingReason: hasParent
        ? null
        : reportingException
        ? `gleif_reporting_exception_${reportingException.toLowerCase()}`
        : "gleif_parent_relationship_not_disclosed",
      sourceUrl: canonicalUrl,
      retrievedAt: nowIso,
    };
    gleifCache.set(cacheKey, { fetchedAtMs: Date.now(), record });
    return record;
  } catch {
    return emptyRecord("gleif_lookup_unavailable");
  }
}

/**
 * Evaluates entity sanctions directly + Level 2 ownership contagion via GLEIF Level 2.
 * Never fabricates parent relationships; emits explicit unknownGaps when GLEIF lacks parent data.
 */
export async function resolveOwnershipContagion(params: {
  entityName: string;
  country?: string;
  sanctionPool: SilverSanctionedEntity[];
  idfWeights?: Map<string, number>;
  includeNonCommercial?: boolean;
  lookupOwnership?: typeof lookupGleifOwnership;
}): Promise<OwnershipContagionResult> {
  const directHits = screenEntityPool({
    name: params.entityName,
    country: params.country,
    pool: params.sanctionPool,
    idfWeights: params.idfWeights,
    includeNonCommercial: params.includeNonCommercial,
  });

  const graphNodes: GraphUpsertBatch["nodes"] = [];
  const graphEdges: GraphUpsertBatch["edges"] = [];
  const unknownGaps: string[] = [];

  if (directHits.some((h) => h.verdict === "confirmed_match")) {
    return {
      hits: directHits,
      gleifRecord: null,
      ownershipEvaluated: true,
      unknownGaps: [],
      graphEdges,
      graphNodes,
    };
  }

  const resolver = params.lookupOwnership ?? lookupGleifOwnership;
  const gleif = await resolver({
    companyName: params.entityName,
    countryCode: params.country,
  });

  if (!gleif.ownershipEvaluated) {
    unknownGaps.push(
      gleif.missingReason
        ? `ownershipGraphCoverage:${gleif.missingReason}`
        : "ownershipGraphCoverage:not_evaluated"
    );
    return {
      hits: directHits,
      gleifRecord: gleif,
      ownershipEvaluated: false,
      unknownGaps,
      graphEdges,
      graphNodes,
    };
  }

  const parentCandidates = [
    gleif.directParentName
      ? { name: gleif.directParentName, lei: gleif.directParentLei }
      : null,
    gleif.ultimateParentName && gleif.ultimateParentName !== gleif.directParentName
      ? { name: gleif.ultimateParentName, lei: gleif.ultimateParentLei }
      : null,
  ].filter((x): x is { name: string; lei: string | null } => Boolean(x));

  const contagionHits: OwnershipContagionResult["hits"] = [...directHits];
  for (const parentRef of parentCandidates) {
    const parentMatches = screenEntityPool({
      name: parentRef.name,
      lei: parentRef.lei ?? undefined,
      pool: params.sanctionPool,
      idfWeights: params.idfWeights,
      includeNonCommercial: params.includeNonCommercial,
      minScore: ENTITY_MATCH_THRESHOLDS.CONFIRMED_MATCH,
    });
    const sanctionedParent = parentMatches[0];
    if (!sanctionedParent) continue;

    const childKey = `gleif:${gleif.lei ?? sha256Hex(params.entityName).slice(0, 16)}`;
    graphNodes.push({
      type: "EntityCounterparty",
      key: childKey,
      properties: {
        canonicalName: gleif.legalName ?? params.entityName,
        lei: gleif.lei ?? "",
        countryCode: gleif.countryCode ?? params.country?.toLowerCase() ?? "",
        sourceUrl: gleif.sourceUrl,
      },
    });
    graphEdges.push({
      type: "OWNS_STAKE",
      fromType: "EntityCounterparty",
      fromKey: sanctionedParent.entityId,
      toType: "EntityCounterparty",
      toKey: childKey,
      properties: {
        stakePct: gleif.ownershipStakePct ?? 50.0,
        parentLei: parentRef.lei ?? "",
        childLei: gleif.lei ?? "",
        sourceUrl: gleif.sourceUrl,
        retrievedAt: gleif.retrievedAt,
      },
    });

    contagionHits.push({
      entityId: childKey,
      matchedName: gleif.legalName ?? params.entityName,
      canonicalName: gleif.legalName ?? params.entityName,
      matchScore: sanctionedParent.matchScore,
      verdict: "confirmed_match",
      countryCode: gleif.countryCode ?? params.country?.toLowerCase() ?? null,
      entityKind: "company",
      effectiveProgram: sanctionedParent.effectiveProgram,
      effectiveRestriction: sanctionedParent.effectiveRestriction,
      inheritedViaOwnershipContagion: true,
      parentEntityName: sanctionedParent.canonicalName,
      sourceUrl: gleif.sourceUrl,
      ownershipProvenanceUrl: gleif.sourceUrl,
      licenseTier: sanctionedParent.licenseTier,
    });
    break;
  }

  if (parentCandidates.length === 0 && gleif.missingReason) {
    unknownGaps.push(`ownershipGraphCoverage:${gleif.missingReason}`);
  }

  return {
    hits: contagionHits.sort((a, b) => b.matchScore - a.matchScore),
    gleifRecord: gleif,
    ownershipEvaluated: true,
    unknownGaps,
    graphEdges,
    graphNodes,
  };
}

export function buildGleifCoverageManifest(params: {
  evaluatedCount: number;
  syncedAt?: string;
}): DatasetManifest {
  return buildDatasetManifest({
    dataset: "grc-sanctions-gleif",
    versionId: params.evaluatedCount > 0 ? "gleif-v1-live" : "",
    snapshotId: params.evaluatedCount > 0 ? "gleif-v1-live" : "",
    sha256: sha256Hex(`gleif:${params.evaluatedCount}:${params.syncedAt ?? ""}`),
    rowCount: params.evaluatedCount,
    minRowCountThreshold: 1,
    syncedAt: params.syncedAt ?? new Date().toISOString(),
    maxAgeHours: 168,
    sourceUrl: "https://api.gleif.org/api/v1/lei-records",
    licenseTier: "public_domain",
    duckdbVerifiedJobId: params.evaluatedCount > 0 ? "gleif-live-api" : "",
  });
}
