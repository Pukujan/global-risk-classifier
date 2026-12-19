import type { RouteStop } from "../../server/types.js";
import type { FivePillarScorecardItem } from "./analyticsPivot.js";

export type ScorecardAnomalyCode =
  | "duty_contradiction"
  | "us_law_leak"
  | "wrong_ocean_chokepoint"
  | "unscreened_fake_score"
  | "empty_rules_unlabeled_high_score";

export interface ScorecardAnomaly {
  code: ScorecardAnomalyCode;
  severity: "warning" | "error";
  pillarKey: FivePillarScorecardItem["key"];
  message: string;
}

export interface MissingCoverageGap {
  domain: "legal" | "tariffs" | "sanctions";
  destinationId: string;
  productName: string;
  reason: string;
}

export interface ScorecardValidationReport {
  ok: boolean;
  anomalies: ScorecardAnomaly[];
  missingCoverage: MissingCoverageGap[];
  signature: string;
}

const US_OR_NA_IDS = new Set(["us", "nyc", "ny", "ca", "tx", "nj", "mx", "ca_prov", "toronto", "canada"]);
const EAST_ASIA_IDS = new Set(["cn", "jp", "tokyo", "osaka", "kr", "tw", "hk"]);
const OFFICIAL_TARIFF_DEST_IDS = new Set(["us", "nyc", "ny", "ca", "tx", "nj", "uk", "gb"]);

function hasActiveChokepointWarning(text: string): string | null {
  if (!text) return null;
  const segments = text
    .split(/(?<=[.!?])\s+|\s*[·;•\n]\s*/)
    .map((s) => s.trim())
    .filter(Boolean);

  for (const seg of segments) {
    const match = seg.match(/\b(hormuz|bab[\s-]?el[\s-]?mandeb|red sea|suez)\b/i);
    if (!match) continue;
    const isNegated = /\b(no|zero|without|bypasses?|avoids?|excludes?|outside|never|not via)\b/i.test(seg);
    if (!isNegated) {
      return match[0];
    }
  }
  return null;
}

function getDestinationId(routeStops: RouteStop[]): string {
  const dest =
    routeStops.find((s) => s.role === "sell" || s.role === "use") ??
    routeStops[routeStops.length - 1];
  return (dest?.id ?? "global").trim().toLowerCase() || "global";
}

function stableHash(input: string): string {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(36);
}

export function validateScorecardConsistency(params: {
  scorecard: FivePillarScorecardItem[];
  routeStops: RouteStop[];
  productName: string;
  hasUploadedDocs?: boolean;
  screenedSupplierCount?: number;
}): ScorecardValidationReport {
  const anomalies: ScorecardAnomaly[] = [];
  const missingCoverage: MissingCoverageGap[] = [];

  const stopIds = params.routeStops.map((s) => s.id.trim().toLowerCase()).filter(Boolean);
  const destinationId = getDestinationId(params.routeStops);
  const cleanProductName = params.productName.trim().slice(0, 120) || "unspecified_product";
  const includesUs = stopIds.some((id) => US_OR_NA_IDS.has(id));
  const isEastAsiaOnly = stopIds.length > 0 && stopIds.every((id) => EAST_ASIA_IDS.has(id));
  const isNaOverland = stopIds.length > 0 && stopIds.every((id) => US_OR_NA_IDS.has(id));

  const byKey = new Map<FivePillarScorecardItem["key"], FivePillarScorecardItem>();
  for (const item of params.scorecard) {
    byKey.set(item.key, item);
  }

  const legal = byKey.get("legal");
  const tariff = byKey.get("tariff");
  const esg = byKey.get("esg");
  const geo = byKey.get("geopolitical");
  const sanctions = byKey.get("sanctions");

  // 1. duty_contradiction
  if (legal && tariff) {
    const legalText = `${legal.headline} ${legal.detail}`;
    const claimsDutyFree = /\b0%\s*duty\b|\bduty[- ]?free\b/i.test(legalText);
    const pctMatch = tariff.headline.match(/~?(\d+(?:\.\d+)?)\s*%/);
    const claimedTariff = pctMatch ? Number(pctMatch[1]) : NaN;
    if (claimsDutyFree && Number.isFinite(claimedTariff) && claimedTariff >= 5) {
      anomalies.push({
        code: "duty_contradiction",
        severity: "error",
        pillarKey: "tariff",
        message: `Legal notes cite duty-free / 0% duty, while Tariffs reports ~${claimedTariff}%.`,
      });
    }
  }

  // 2. us_law_leak
  if (!includesUs && stopIds.length > 0) {
    for (const pillar of [esg, legal, tariff]) {
      if (!pillar) continue;
      const text = `${pillar.headline} ${pillar.detail}`;
      if (/\b(UFLPA|U\.?S\.?\s+CBP)\b/i.test(text)) {
        anomalies.push({
          code: "us_law_leak",
          severity: "warning",
          pillarKey: pillar.key,
          message: `Non-U.S. route (${destinationId}) references U.S.-only rules in ${pillar.shortLabel}.`,
        });
      }
    }
  }

  // 3. wrong_ocean_chokepoint
  if (geo && (isEastAsiaOnly || isNaOverland)) {
    const hit = hasActiveChokepointWarning(`${geo.headline}. ${geo.detail}`);
    if (hit) {
      anomalies.push({
        code: "wrong_ocean_chokepoint",
        severity: "error",
        pillarKey: "geopolitical",
        message: `${isEastAsiaOnly ? "East-Asia-only" : "North America overland"} route cites active ${hit} chokepoint risk.`,
      });
    }
  }

  // 4. unscreened_fake_score
  const hasDocs = Boolean(params.hasUploadedDocs);
  const screenedCount = params.screenedSupplierCount ?? 0;
  if (
    sanctions &&
    sanctions.score !== null &&
    !hasDocs &&
    screenedCount === 0 &&
    sanctions.headline !== "Restricted party hit"
  ) {
    anomalies.push({
      code: "unscreened_fake_score",
      severity: "error",
      pillarKey: "sanctions",
      message: `Sanctions shows numeric score ${sanctions.score} without uploaded docs or screened suppliers.`,
    });
  }

  // 5. empty_rules_unlabeled_high_score
  if (legal) {
    const mentionsEmptyRules =
      /\b0\s+(verified|active)\s+rules?\b|\bno\s+(official|verified)\s+rules?\s+loaded\b/i.test(
        legal.headline
      );
    const highUnlabeled = legal.score !== null && legal.score >= 80 && legal.provenance !== "estimated";
    if (mentionsEmptyRules && (legal.provenance === "verified" || highUnlabeled)) {
      anomalies.push({
        code: "empty_rules_unlabeled_high_score",
        severity: "warning",
        pillarKey: "legal",
        message: `Legal reports no official rules loaded while displaying ${legal.provenanceLabel} score ${legal.score ?? "n/a"}.`,
      });
    }
  }

  // Missing coverage gaps (zero PII)
  if (stopIds.length > 0 && !OFFICIAL_TARIFF_DEST_IDS.has(destinationId)) {
    missingCoverage.push({
      domain: "tariffs",
      destinationId,
      productName: cleanProductName,
      reason: `Destination '${destinationId}' is outside the current official tariff schedule feed.`,
    });
  }
  if (legal && legal.provenance !== "verified") {
    missingCoverage.push({
      domain: "legal",
      destinationId,
      productName: cleanProductName,
      reason: `Official catalog rules are not loaded yet (${legal.provenanceLabel}).`,
    });
  }
  if (sanctions && sanctions.provenance === "unscreened") {
    missingCoverage.push({
      domain: "sanctions",
      destinationId,
      productName: cleanProductName,
      reason: "No supplier roster or BOM documents have been uploaded for restricted-party screening.",
    });
  }

  const sigPayload = JSON.stringify({
    dest: destinationId,
    prod: cleanProductName.toLowerCase(),
    stops: stopIds,
    anomalies: anomalies.map((a) => `${a.code}:${a.pillarKey}`).sort(),
    gaps: missingCoverage.map((g) => `${g.domain}:${g.destinationId}`).sort(),
  });

  return {
    ok: anomalies.length === 0,
    anomalies,
    missingCoverage,
    signature: `scv-${stableHash(sigPayload)}`,
  };
}
