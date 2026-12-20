import { storage } from "./storage.js";
import type { ReviewQueueItem } from "./types.js";
import { matchVerifiedOfficialUrl } from "./verifiedPortals.js";

/**
 * Curated multi-industry concepts vetted across global trade, safety, export control,
 * labor, sustainability, and AI governance frameworks. Unknown/novel concepts outside this
 * set require corroboration from >= 2 distinct verified official government URLs before
 * automatic promotion — otherwise they remain staged for human review.
 */
export const VETTED_MULTI_DOMAIN_CONCEPTS = new Set<string>([
  "export_controls",
  "customs_tariffs",
  "product_safety",
  "sustainability_energy_epr",
  "labor_human_rights",
  "corporate_governance_pe_vc",
  "cybersecurity_ai_privacy",
  "hardware",
  "software",
  "ai_model",
  "venture_capital",
  "type_approval",
  "import_licensing",
  "dual_use_control",
  "machinery_safety",
  "drone_airspace",
  "medical_device_conformity",
  "cbam_carbon",
  "forced_labor_traceability",
  "rohs_reach",
  "rf_telecom_approval",
  "emc_safety",
  "epr_packaging",
  "ce_marking",
  "bis_crs",
  "fcc_equipment",
  "ndaa_sourcing",
  // Existing core seed tags also map cleanly into domain packs
  "battery_certification",
  "system_certification",
  "online_sale_restriction",
  "listing_disclosure",
  "product_classification",
  "safety_recall",
  "mandatory_marking",
  "battery_category",
  "second_use_battery",
  "refurbished_restriction",
]);

/**
 * Overly generic administrative, structural, or document-kind labels that should never be
 * promoted or shown as domain compliance concepts in the Living Ontology.
 */
export const NOISY_GENERIC_ONTOLOGY_CONCEPTS = new Set<string>([
  "federal",
  "national",
  "state",
  "local",
  "city",
  "municipal",
  "country",
  "supranational",
  "global",
  "general",
  "unknown",
  "other",
  "multi",
  "regulation",
  "statute",
  "law",
  "rule",
  "bill",
  "notice",
  "guidance",
]);

export function isNoisyGenericConcept(slug: string): boolean {
  const clean = slug.trim().toLowerCase();
  return !clean || NOISY_GENERIC_ONTOLOGY_CONCEPTS.has(clean);
}

const DOMAIN_PACK_META: Array<{ domain: string; label: string; tags: Set<string> }> = [
  {
    domain: "product_safety",
    label: "Product Safety & Approvals",
    tags: new Set([
      "product_safety",
      "type_approval",
      "machinery_safety",
      "drone_airspace",
      "medical_device_conformity",
      "rf_telecom_approval",
      "emc_safety",
      "ce_marking",
      "bis_crs",
      "fcc_equipment",
      "battery_certification",
      "system_certification",
      "safety_recall",
      "mandatory_marking",
      "battery_category",
      "second_use_battery",
      "refurbished_restriction",
    ]),
  },
  {
    domain: "customs_tariffs",
    label: "Customs, Tariffs & Licensing",
    tags: new Set([
      "customs_tariffs",
      "import_licensing",
      "product_classification",
      "online_sale_restriction",
      "listing_disclosure",
    ]),
  },
  {
    domain: "export_controls",
    label: "Export Controls & Sanctions",
    tags: new Set(["export_controls", "dual_use_control", "ndaa_sourcing"]),
  },
  {
    domain: "sustainability_energy_epr",
    label: "Sustainability, Carbon & EPR",
    tags: new Set(["sustainability_energy_epr", "cbam_carbon", "rohs_reach", "epr_packaging"]),
  },
  {
    domain: "labor_human_rights",
    label: "Labor & Supply-Chain Ethics",
    tags: new Set(["labor_human_rights", "forced_labor_traceability"]),
  },
  {
    domain: "cybersecurity_ai_privacy",
    label: "AI, Cyber & Digital Rules",
    tags: new Set(["cybersecurity_ai_privacy", "ai_model", "software"]),
  },
  {
    domain: "corporate_governance_pe_vc",
    label: "Investment & Corporate Rules",
    tags: new Set(["corporate_governance_pe_vc", "venture_capital"]),
  },
];

export function classifyConceptDomainPack(slug: string): { domain: string; label: string } {
  for (const pack of DOMAIN_PACK_META) {
    if (pack.tags.has(slug)) {
      return { domain: pack.domain, label: pack.label };
    }
  }
  return { domain: "cross_domain", label: "Cross-Domain / General" };
}

export function extractConceptSlug(item: ReviewQueueItem): string {
  const payloadConcept =
    typeof item.payload?.conceptName === "string" ? item.payload.conceptName.trim() : "";
  if (payloadConcept) {
    return payloadConcept.toLowerCase().replace(/[^a-z0-9_]+/g, "_").replace(/^_+|_+$/g, "");
  }
  const idTagMatch = item.id.match(/^cand-(?:tag|kind|jlevel)-([a-z0-9_]+?)(?:-[a-z]{2,8})?$/i);
  if (idTagMatch?.[1]) {
    return idTagMatch[1].toLowerCase();
  }
  return item.title
    .replace(/^Proposed ontology concept:\s*/i, "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_]+/g, "_")
    .replace(/^_+|_+$/g, "");
}

function getSourceUrl(item: ReviewQueueItem): string {
  return typeof item.payload?.sourceUrl === "string" ? item.payload.sourceUrl.trim() : "";
}

export interface AutoPromotionVerdict {
  promote: boolean;
  confidence: number;
  reason: string;
  domainPack: string;
  evidenceUrls: string[];
}

/**
 * Evaluates a staged ontology candidate against strict safety & provenance gates:
 *   1. Source URL must belong to a verified official government/regulatory portal.
 *   2. Concept slug must be clean snake_case (3–49 chars).
 *   3. Either the concept is in the vetted multi-domain catalog (confidence 0.94)
 *      OR corroborated across >= 2 distinct verified official URLs (confidence 0.90).
 */
export function evaluateCandidateForAutoPromotion(
  candidate: ReviewQueueItem,
  allCandidates: ReviewQueueItem[]
): AutoPromotionVerdict {
  const slug = extractConceptSlug(candidate);
  const { domain } = classifyConceptDomainPack(slug);
  const srcUrl = getSourceUrl(candidate);

  if (isNoisyGenericConcept(slug)) {
    return {
      promote: false,
      confidence: 0.1,
      reason: "Generic administrative or structural label — excluded from domain ontology concepts.",
      domainPack: domain,
      evidenceUrls: srcUrl ? [srcUrl] : [],
    };
  }

  if (!srcUrl || !matchVerifiedOfficialUrl(srcUrl).verified) {
    return {
      promote: false,
      confidence: 0.25,
      reason: "Source URL is missing or not on a verified official government portal.",
      domainPack: domain,
      evidenceUrls: srcUrl ? [srcUrl] : [],
    };
  }

  if (!/^[a-z][a-z0-9_]{2,48}$/.test(slug)) {
    return {
      promote: false,
      confidence: 0.35,
      reason: "Concept label needs manual naming cleanup before promotion.",
      domainPack: domain,
      evidenceUrls: [srcUrl],
    };
  }

  const corroboratedUrls = new Set<string>([srcUrl]);
  for (const other of allCandidates) {
    if (other.id === candidate.id) continue;
    if (extractConceptSlug(other) !== slug) continue;
    const otherUrl = getSourceUrl(other);
    if (otherUrl && matchVerifiedOfficialUrl(otherUrl).verified) {
      corroboratedUrls.add(otherUrl);
    }
  }
  const evidenceUrls = Array.from(corroboratedUrls);

  if (VETTED_MULTI_DOMAIN_CONCEPTS.has(slug)) {
    return {
      promote: true,
      confidence: 0.94,
      reason: `Verified official portal source matching vetted multi-domain concept '${slug}'.`,
      domainPack: domain,
      evidenceUrls,
    };
  }

  if (evidenceUrls.length >= 2) {
    return {
      promote: true,
      confidence: 0.9,
      reason: `Corroborated across ${evidenceUrls.length} distinct verified official government URLs.`,
      domainPack: domain,
      evidenceUrls,
    };
  }

  return {
    promote: false,
    confidence: 0.62,
    reason: "Novel single-source concept — kept staged for human review until corroborated.",
    domainPack: domain,
    evidenceUrls,
  };
}

export async function autoPromoteVerifiedOntologyCandidates(): Promise<{
  evaluated: number;
  promoted: number;
  keptPending: number;
  rejectedNoise: number;
  promotedIds: string[];
}> {
  const queue = await storage.listReviewQueue();
  const allCandidates = queue.filter((q) => q.itemType === "ontology_candidate");

  let promoted = 0;
  let keptPending = 0;
  let rejectedNoise = 0;
  const promotedIds: string[] = [];

  // Track already-approved clean concept slugs so duplicates stay collapsed
  const approvedSlugs = new Set<string>();

  // Gate 0 sweep: reject generic/noisy labels from BOTH pending and legacy approved items
  for (const cand of allCandidates) {
    if (cand.status === "rejected") continue;
    const slug = extractConceptSlug(cand);
    if (isNoisyGenericConcept(slug)) {
      const cleaned: ReviewQueueItem = {
        ...cand,
        status: "rejected",
        reviewerRole: "auto_verified_gate",
        decisionNote: "Filtered out generic administrative label (not a domain compliance concept)",
        resolvedAt: new Date().toISOString(),
      };
      await storage.saveReviewItem(cleaned);
      rejectedNoise += 1;
      continue;
    }
    if (cand.status === "approved") {
      approvedSlugs.add(slug);
    }
  }

  const pending = allCandidates.filter(
    (q) => q.status === "pending" && !isNoisyGenericConcept(extractConceptSlug(q))
  );

  for (const cand of pending) {
    const slug = extractConceptSlug(cand);
    if (approvedSlugs.has(slug)) {
      const dup: ReviewQueueItem = {
        ...cand,
        status: "rejected",
        reviewerRole: "auto_verified_gate",
        decisionNote: "Duplicate of already-promoted concept",
        resolvedAt: new Date().toISOString(),
      };
      await storage.saveReviewItem(dup);
      rejectedNoise += 1;
      continue;
    }

    const verdict = evaluateCandidateForAutoPromotion(cand, allCandidates);
    if (!verdict.promote) {
      keptPending += 1;
      continue;
    }

    const updated: ReviewQueueItem = {
      ...cand,
      status: "approved",
      reviewerRole: "auto_verified_gate",
      decisionNote: `Auto-promoted (${Math.round(verdict.confidence * 100)}% confidence): ${verdict.reason}`,
      resolvedAt: new Date().toISOString(),
    };
    await storage.saveReviewItem(updated);
    await storage.recordBiEvent({
      id: `bi-autopromote-${updated.id}-${Date.now()}`,
      eventType: "review_decision",
      sessionId: null,
      jurisdictionId: updated.jurisdictionId,
      productId: null,
      outcome: "auto_promoted_to_ontology",
      metadata: {
        title: updated.title,
        confidence: verdict.confidence,
        domainPack: verdict.domainPack,
        evidenceCount: verdict.evidenceUrls.length,
      },
      createdAt: new Date().toISOString(),
    });
    approvedSlugs.add(slug);
    promoted += 1;
    promotedIds.push(updated.id);
  }

  return {
    evaluated: pending.length,
    promoted,
    keptPending,
    rejectedNoise,
    promotedIds,
  };
}

export interface JurisdictionHierarchyLadder {
  parentId: string;
  parentName: string;
  children: string[];
}

export interface PlaceTreeStatuteSummary {
  id: string;
  title: string;
  kind: string;
  sourceUrl: string;
  publisher: string;
  effectiveDate: string | null;
}

export interface PlaceTreeNode {
  id: string;
  code: string;
  name: string;
  level: string;
  region: string;
  parentId: string | null;
  statuteCount: number;
  inheritedStatuteCount: number;
  tariffSchedule: string | null;
  statutes: PlaceTreeStatuteSummary[];
  children: PlaceTreeNode[];
}

export interface ModularOntologySummary {
  coreSchemaVersion: string;
  geographies: Array<{ jurisdictionId: string; count: number }>;
  domainPacks: Array<{ domain: string; label: string; count: number }>;
  autoPromotedCount: number;
  manualPromotedCount: number;
  pendingCount: number;
  jurisdictionHierarchy?: JurisdictionHierarchyLadder[];
  bridgedHs6Count?: number;
  activeTariffLanesCount?: number;
  tariffByDestination?: Array<{ destinationId: string; hs6Count: number; laneCount: number }>;
  placeTree?: PlaceTreeNode[];
}

export function buildModularOntologySummary(
  allCandidates: ReviewQueueItem[],
  coreSchemaVersion = "1.0.0",
  graphContext?: {
    jurisdictionHierarchy?: JurisdictionHierarchyLadder[];
    bridgedHs6Count?: number;
    activeTariffLanesCount?: number;
    tariffByDestination?: Array<{ destinationId: string; hs6Count: number; laneCount: number }>;
    placeTree?: PlaceTreeNode[];
  }
): ModularOntologySummary {
  const geoCounts = new Map<string, number>();
  const packCounts = new Map<string, { label: string; count: number }>();
  const seenApprovedSlugs = new Set<string>();
  let autoPromotedCount = 0;
  let manualPromotedCount = 0;
  let pendingCount = 0;

  for (const item of allCandidates) {
    if (item.status === "rejected") continue;
    const slug = extractConceptSlug(item);
    if (isNoisyGenericConcept(slug)) continue;

    if (item.status === "approved") {
      if (seenApprovedSlugs.has(slug)) continue;
      seenApprovedSlugs.add(slug);
      if (item.reviewerRole === "auto_verified_gate") autoPromotedCount += 1;
      else manualPromotedCount += 1;
    } else if (item.status === "pending") {
      pendingCount += 1;
    }

    const jId = (item.jurisdictionId || "global").toLowerCase();
    geoCounts.set(jId, (geoCounts.get(jId) ?? 0) + 1);

    const { domain, label } = classifyConceptDomainPack(slug);
    const existing = packCounts.get(domain) ?? { label, count: 0 };
    existing.count += 1;
    packCounts.set(domain, existing);
  }

  const geographies = Array.from(geoCounts.entries())
    .map(([jurisdictionId, count]) => ({ jurisdictionId, count }))
    .sort((a, b) => b.count - a.count);

  const domainPacks = Array.from(packCounts.entries())
    .map(([domain, meta]) => ({ domain, label: meta.label, count: meta.count }))
    .sort((a, b) => b.count - a.count);

  return {
    coreSchemaVersion,
    geographies,
    domainPacks,
    autoPromotedCount,
    manualPromotedCount,
    pendingCount,
    ...(graphContext?.jurisdictionHierarchy
      ? { jurisdictionHierarchy: graphContext.jurisdictionHierarchy }
      : {}),
    ...(typeof graphContext?.bridgedHs6Count === "number"
      ? { bridgedHs6Count: graphContext.bridgedHs6Count }
      : {}),
    ...(typeof graphContext?.activeTariffLanesCount === "number"
      ? { activeTariffLanesCount: graphContext.activeTariffLanesCount }
      : {}),
    ...(graphContext?.tariffByDestination
      ? { tariffByDestination: graphContext.tariffByDestination }
      : {}),
    ...(graphContext?.placeTree
      ? { placeTree: graphContext.placeTree }
      : {}),
  };
}
