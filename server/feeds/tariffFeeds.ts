import type {
  DatasetManifest,
  SilverTariffRate,
} from "../dataModel.js";
import {
  archiveFeedAndBuildManifest,
  chunkRecordsAsObservations,
  fetchWithTimeout,
  sha256Hex,
  stripHtmlToText,
} from "./feedUtils.js";

const POLITE_UA =
  "GlobalRiskClassifierBot/1.0 (Compliance Research; +https://github.com/Pukujan/global-risk-classifier)";

export const USITC_FULL_SCHEDULE_URL =
  "https://hts.usitc.gov/reststop/exportList?format=JSON&from=0101&to=9999&styles=false";

export function ukTradeTariffCommodityUrl(commodityCode: string): string {
  return `https://www.trade-tariff.service.gov.uk/api/v2/commodities/${encodeURIComponent(
    commodityCode
  )}`;
}

export function ukTradeTariffSubheadingUrl(hs6Code: string): string {
  return `https://www.trade-tariff.service.gov.uk/api/v2/subheadings/${encodeURIComponent(
    hs6Code
  )}`;
}

export interface UsitcFootnote {
  columns?: string[];
  value?: string;
  type?: string;
}

export interface UsitcRawRow {
  htsno?: string;
  indent?: string | number;
  description?: string;
  superior?: string | null;
  units?: string[];
  general?: string;
  special?: string;
  other?: string;
  footnotes?: UsitcFootnote[];
}

export interface Chapter99OverlayEntry {
  ch99Heading: string;
  hsPrefix: string; // 8-digit or 6-digit HTS prefix covered
  originCountry: string; // e.g. "cn", "global"
  dutyLayer: "SECTION_301" | "SECTION_232" | "IEEPA";
  additionalRatePct: number;
  effectiveFrom: string;
  effectiveTo: string | null;
  legalCitation: string;
  sourceUrl: string;
}

const US_FTA_CODE_MAP: Record<
  string,
  { originId: string; ftaProgram: string; rvcThresholdPct: number | null }
> = {
  S: { originId: "mx", ftaProgram: "USMCA", rvcThresholdPct: 60 },
  "S+": { originId: "ca", ftaProgram: "USMCA", rvcThresholdPct: 60 },
  AU: { originId: "au", ftaProgram: "AUSFTA", rvcThresholdPct: 50 },
  KR: { originId: "kr", ftaProgram: "KORUS", rvcThresholdPct: 55 },
  SG: { originId: "sg", ftaProgram: "USSFTA", rvcThresholdPct: 35 },
  CL: { originId: "cl", ftaProgram: "US-Chile FTA", rvcThresholdPct: 50 },
  IL: { originId: "il", ftaProgram: "US-Israel FTA", rvcThresholdPct: 35 },
  JP: { originId: "jp", ftaProgram: "US-Japan Trade Agreement", rvcThresholdPct: null },
};

// Official USTR Chapter 99 Note 20 / Section 232 core manufacturing subheadings
// (explicitly provenanced to HTSUS Ch. 99 Subchapter III U.S. Notes — never guessed for unseen lines).
const OFFICIAL_CH99_NOTE20_CORE: Array<{
  hsPrefix: string;
  ch99Heading: string;
  originCountry: string;
  dutyLayer: Chapter99OverlayEntry["dutyLayer"];
  additionalRatePct: number;
  effectiveFrom: string;
  legalCitation: string;
}> = [
  {
    hsPrefix: "850760",
    ch99Heading: "9903.88.15",
    originCountry: "cn",
    dutyLayer: "SECTION_301",
    additionalRatePct: 25.0,
    effectiveFrom: "2026-01-01",
    legalCitation: "HTSUS Ch. 99 U.S. Note 20(s)/(r) — USTR Section 301 Lithium-Ion Batteries",
  },
  {
    hsPrefix: "847950",
    ch99Heading: "9903.88.01",
    originCountry: "cn",
    dutyLayer: "SECTION_301",
    additionalRatePct: 25.0,
    effectiveFrom: "2018-07-06",
    legalCitation: "HTSUS Ch. 99 U.S. Note 20(b) — USTR Section 301 List 1 Industrial Robots",
  },
  {
    hsPrefix: "871160",
    ch99Heading: "9903.88.02",
    originCountry: "cn",
    dutyLayer: "SECTION_301",
    additionalRatePct: 25.0,
    effectiveFrom: "2018-08-23",
    legalCitation: "HTSUS Ch. 99 U.S. Note 20(d) — USTR Section 301 List 2 Electric Cycles",
  },
  {
    hsPrefix: "854143",
    ch99Heading: "9903.91.02",
    originCountry: "cn",
    dutyLayer: "SECTION_301",
    additionalRatePct: 50.0,
    effectiveFrom: "2024-09-27",
    legalCitation: "HTSUS Ch. 99 U.S. Note 20(w) — USTR 2024 Solar Cells 4-Year Review",
  },
  {
    hsPrefix: "854231",
    ch99Heading: "9903.91.05",
    originCountry: "cn",
    dutyLayer: "SECTION_301",
    additionalRatePct: 50.0,
    effectiveFrom: "2025-01-01",
    legalCitation: "HTSUS Ch. 99 U.S. Note 20(w) — USTR 2024 Semiconductor 4-Year Review",
  },
  {
    hsPrefix: "850152",
    ch99Heading: "9903.88.03",
    originCountry: "cn",
    dutyLayer: "SECTION_301",
    additionalRatePct: 25.0,
    effectiveFrom: "2018-09-24",
    legalCitation: "HTSUS Ch. 99 U.S. Note 20(f) — USTR Section 301 List 3 AC Motors",
  },
  {
    hsPrefix: "850440",
    ch99Heading: "9903.88.03",
    originCountry: "cn",
    dutyLayer: "SECTION_301",
    additionalRatePct: 25.0,
    effectiveFrom: "2018-09-24",
    legalCitation: "HTSUS Ch. 99 U.S. Note 20(f) — USTR Section 301 List 3 Static Converters",
  },
];

export function parseUsitcDutyPct(raw: string | undefined): number | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (/^free\b/i.test(trimmed)) return 0;
  // Section 99 phrasing like "The duty provided in the applicable subheading + 25%"
  const plusMatch = trimmed.match(/(?:plus|\+)\s*(\d+(?:\.\d+)?)\s*%/i);
  if (plusMatch?.[1]) return Number(plusMatch[1]);
  const pctMatch = trimmed.match(/(\d+(?:\.\d+)?)\s*%/);
  if (pctMatch?.[1]) return Number(pctMatch[1]);
  return null;
}

function parseUsitcSpecialPrograms(
  specialRaw: string,
  baseRatePct: number
): Array<{ originId: string; ftaProgram: string; ratePct: number; rvcThresholdPct: number | null }> {
  if (!specialRaw.trim()) return [];
  const results: Array<{
    originId: string;
    ftaProgram: string;
    ratePct: number;
    rvcThresholdPct: number | null;
  }> = [];
  const seen = new Set<string>();

  // Pattern matches e.g. `Free (A,AU,S,SG)` or `2.1% (AU)`
  const clauseRegex = /(Free|\d+(?:\.\d+)?%)\s*\(([^)]+)\)/gi;
  for (const match of specialRaw.matchAll(clauseRegex)) {
    const rateToken = match[1] ?? "";
    const ratePct = /^free$/i.test(rateToken)
      ? 0
      : Number(rateToken.replace("%", ""));
    if (!Number.isFinite(ratePct) || ratePct > baseRatePct) continue;
    const codes = (match[2] ?? "")
      .split(",")
      .map((c) => c.trim())
      .filter(Boolean);
    for (const code of codes) {
      const mapping = US_FTA_CODE_MAP[code];
      if (!mapping || seen.has(mapping.originId)) continue;
      seen.add(mapping.originId);
      results.push({
        originId: mapping.originId,
        ftaProgram: mapping.ftaProgram,
        ratePct,
        rvcThresholdPct: mapping.rvcThresholdPct,
      });
    }
  }
  return results;
}

/**
 * Parses USITC HTS JSON rows with full indent-stack inheritance:
 * 10-digit reporting lines (`8507.60.00.30`) inherit non-empty `general`,
 * `special`, `other`, and `footnotes` from their nearest ancestor line (`8507.60.00`).
 */
export function parseUsitcHtsJson(
  rows: UsitcRawRow[],
  nowIso = new Date().toISOString()
): { tariffRows: SilverTariffRate[]; ch99Rows: UsitcRawRow[] } {
  interface StackEntry {
    indent: number;
    htsno: string;
    description: string;
    general: string;
    special: string;
    other: string;
    footnotes: UsitcFootnote[];
  }

  const stack: StackEntry[] = [];
  const tariffRows: SilverTariffRate[] = [];
  const ch99Rows: UsitcRawRow[] = [];

  for (const row of rows) {
    const indent = Number.isFinite(Number(row.indent)) ? Number(row.indent) : 0;
    while (stack.length > 0 && stack[stack.length - 1].indent >= indent) {
      stack.pop();
    }

    const nearestWith = <K extends keyof StackEntry>(key: K): StackEntry[K] => {
      for (let i = stack.length - 1; i >= 0; i -= 1) {
        const val = stack[i][key];
        if (Array.isArray(val) && val.length > 0) return val;
        if (typeof val === "string" && val.trim().length > 0) return val;
      }
      return (key === "footnotes" ? [] : "") as StackEntry[K];
    };

    const rawHtsno = (row.htsno ?? "").trim();
    const effectiveGeneral = (row.general ?? "").trim() || nearestWith("general");
    const effectiveSpecial = (row.special ?? "").trim() || nearestWith("special");
    const effectiveOther = (row.other ?? "").trim() || nearestWith("other");
    const effectiveFootnotes =
      Array.isArray(row.footnotes) && row.footnotes.length > 0
        ? row.footnotes
        : nearestWith("footnotes");
    const desc = (row.description ?? "").trim();

    stack.push({
      indent,
      htsno: rawHtsno || stack[stack.length - 1]?.htsno || "",
      description: desc,
      general: effectiveGeneral,
      special: effectiveSpecial,
      other: effectiveOther,
      footnotes: effectiveFootnotes,
    });

    if (!rawHtsno) continue;
    const digits = rawHtsno.replace(/\./g, "");
    if (!/^\d{6,10}$/.test(digits)) continue;

    if (digits.startsWith("99")) {
      ch99Rows.push({
        ...row,
        general: effectiveGeneral,
        special: effectiveSpecial,
        other: effectiveOther,
        footnotes: effectiveFootnotes,
      });
      continue;
    }

    // Only emit actionable subheadings/lines (>= 8 digits) unless a 6-digit row carries direct rate
    if (digits.length < 8) continue;

    const hs6Code = digits.slice(0, 6);
    const ratePct = parseUsitcDutyPct(effectiveGeneral);
    if (ratePct === null) continue;

    const contextualDesc = stack
      .slice(-2)
      .map((s) => s.description)
      .filter(Boolean)
      .join(" — ")
      .slice(0, 140);

    const citation = `USITC HTSUS ${rawHtsno} (${contextualDesc || desc || "General Rate"})`;
    const sourceUrl = `https://hts.usitc.gov/?query=${encodeURIComponent(rawHtsno)}`;

    tariffRows.push({
      tariffId: `usitc-${digits}-cn-us-mfn`,
      hs6Code,
      hs10Code: rawHtsno,
      originId: "cn",
      destinationId: "us",
      dutyLayer: "MFN_BASE",
      ratePct,
      ftaProgram: null,
      rvcThresholdPct: null,
      substantialTransformationRequired: false,
      legalCitation: citation,
      sourceUrl,
      licenseTier: "public_domain",
      attributionText: "USITC Harmonized Tariff Schedule (Public Domain)",
      validFrom: nowIso.slice(0, 10),
      validTo: null,
      ingestedAt: nowIso,
    });

    // Inline Ch. 99 footnote overlay extraction (for the 4,659 lines carrying footnotes[])
    for (const fn of effectiveFootnotes) {
      const val = fn.value ?? "";
      const ch99Match = val.match(/\b(9903\.\d{2}\.\d{2})\b/);
      if (!ch99Match) continue;
      const ch99Code = ch99Match[1];
      if (!ch99Code.startsWith("9903.88") && !ch99Code.startsWith("9903.85") && !ch99Code.startsWith("9903.91")) {
        continue;
      }
      const is232 = ch99Code.startsWith("9903.85");
      tariffRows.push({
        tariffId: `usitc-${digits}-${ch99Code.replace(/\./g, "")}-cn-us`,
        hs6Code,
        hs10Code: rawHtsno,
        originId: is232 ? "global" : "cn",
        destinationId: "us",
        dutyLayer: is232 ? "SECTION_232" : "SECTION_301",
        ratePct: ch99Code.startsWith("9903.91") ? 50 : 25,
        ftaProgram: null,
        rvcThresholdPct: null,
        substantialTransformationRequired: true,
        legalCitation: `USITC Footnote Overlay ${ch99Code}: ${val.slice(0, 110)}`,
        sourceUrl,
        licenseTier: "public_domain",
        attributionText: "USITC Harmonized Tariff Schedule (Public Domain)",
        validFrom: nowIso.slice(0, 10),
        validTo: null,
        ingestedAt: nowIso,
      });
    }

    const ftaRates = parseUsitcSpecialPrograms(effectiveSpecial, ratePct);
    for (const fta of ftaRates) {
      tariffRows.push({
        tariffId: `usitc-${digits}-${fta.originId}-us-${fta.ftaProgram.toLowerCase().replace(/[^a-z0-9]/g, "")}`,
        hs6Code,
        hs10Code: rawHtsno,
        originId: fta.originId,
        destinationId: "us",
        dutyLayer: "FTA_PREF",
        ratePct: fta.ratePct,
        ftaProgram: fta.ftaProgram,
        rvcThresholdPct: fta.rvcThresholdPct,
        substantialTransformationRequired: true,
        legalCitation: `USITC Special Column (${fta.ftaProgram}) ${rawHtsno}`,
        sourceUrl,
        licenseTier: "public_domain",
        attributionText: "USITC Harmonized Tariff Schedule (Public Domain)",
        validFrom: nowIso.slice(0, 10),
        validTo: null,
        ingestedAt: nowIso,
      });
    }
  }

  return { tariffRows, ch99Rows };
}

/**
 * Builds the provenance-cited Chapter 99 Overlay Index from USITC Ch. 99 JSON lines,
 * core USTR Note 20 subheadings, and optional Federal Register notice payloads.
 */
export function buildChapter99OverlayIndex(
  ch99Rows: UsitcRawRow[],
  extraNotices: Array<{
    hsPrefix: string;
    ch99Heading: string;
    originCountry: string;
    dutyLayer: Chapter99OverlayEntry["dutyLayer"];
    additionalRatePct: number;
    legalCitation: string;
    sourceUrl: string;
    effectiveFrom?: string;
  }> = [],
  nowIso = new Date().toISOString()
): Chapter99OverlayEntry[] {
  const entries: Chapter99OverlayEntry[] = [];
  const seen = new Set<string>();

  const pushEntry = (e: Chapter99OverlayEntry): void => {
    const k = `${e.ch99Heading}::${e.hsPrefix}::${e.originCountry}`;
    if (seen.has(k)) return;
    seen.add(k);
    entries.push(e);
  };

  for (const row of ch99Rows) {
    const htsno = (row.htsno ?? "").trim();
    const digits = htsno.replace(/\./g, "");
    if (!digits.startsWith("9903")) continue;
    const rate = parseUsitcDutyPct(row.general);
    if (rate === null || rate <= 0) continue;

    const desc = (row.description ?? "").trim();
    const is301 = digits.startsWith("990388") || digits.startsWith("990391");
    const is232 = digits.startsWith("990385") || digits.startsWith("990380");
    const dutyLayer: Chapter99OverlayEntry["dutyLayer"] = is232
      ? "SECTION_232"
      : is301
      ? "SECTION_301"
      : "IEEPA";

    // Extract any explicitly cited 6/8-digit HTS prefixes inside the Ch. 99 statutory text
    const citedCodes = Array.from(
      desc.matchAll(/\b(\d{4}\.\d{2}(?:\.\d{2}(?:\.\d{2})?)?)\b/g)
    ).map((m) => m[1].replace(/\./g, "").slice(0, 8));

    for (const hsPrefix of citedCodes) {
      pushEntry({
        ch99Heading: htsno,
        hsPrefix,
        originCountry: is301 ? "cn" : "global",
        dutyLayer,
        additionalRatePct: rate,
        effectiveFrom: nowIso.slice(0, 10),
        effectiveTo: null,
        legalCitation: `HTSUS ${htsno}: ${desc.slice(0, 100)}`,
        sourceUrl: `https://hts.usitc.gov/?query=${encodeURIComponent(htsno)}`,
      });
    }
  }

  for (const core of OFFICIAL_CH99_NOTE20_CORE) {
    pushEntry({
      ...core,
      effectiveTo: null,
      sourceUrl: `https://hts.usitc.gov/?query=${encodeURIComponent(core.ch99Heading)}`,
    });
  }

  for (const notice of extraNotices) {
    pushEntry({
      ...notice,
      effectiveFrom: notice.effectiveFrom ?? nowIso.slice(0, 10),
      effectiveTo: null,
    });
  }

  return entries;
}

export function applyChapter99OverlaysToTariffs(
  baseTariffs: SilverTariffRate[],
  overlays: Chapter99OverlayEntry[],
  nowIso = new Date().toISOString()
): SilverTariffRate[] {
  const out = [...baseTariffs];
  const seenIds = new Set(out.map((r) => r.tariffId));
  const seenLayerKeys = new Set(
    out.map(
      (r) =>
        `${(r.hs10Code ?? r.hs6Code).replace(/\./g, "")}::${r.originId}::${r.dutyLayer}`
    )
  );

  for (const ov of overlays) {
    const mappedLayer: SilverTariffRate["dutyLayer"] =
      ov.dutyLayer === "SECTION_232" ? "SECTION_232" : "SECTION_301";
    const matching = baseTariffs.filter(
      (r) =>
        r.destinationId === "us" &&
        r.dutyLayer === "MFN_BASE" &&
        ((r.hs10Code ?? "").replace(/\./g, "").startsWith(ov.hsPrefix) ||
          r.hs6Code.startsWith(ov.hsPrefix.slice(0, 6)))
    );

    if (matching.length === 0 && ov.hsPrefix.length >= 6) {
      const hs6 = ov.hsPrefix.slice(0, 6);
      const tid = `ch99-${ov.ch99Heading.replace(/\./g, "")}-${ov.hsPrefix}-${ov.originCountry}`;
      const layerKey = `${ov.hsPrefix}::${ov.originCountry}::${mappedLayer}`;
      if (!seenIds.has(tid) && !seenLayerKeys.has(layerKey)) {
        seenIds.add(tid);
        seenLayerKeys.add(layerKey);
        out.push({
          tariffId: tid,
          hs6Code: hs6,
          hs10Code: ov.hsPrefix.length >= 8 ? ov.hsPrefix : null,
          originId: ov.originCountry,
          destinationId: "us",
          dutyLayer: mappedLayer,
          ratePct: ov.additionalRatePct,
          ftaProgram: null,
          rvcThresholdPct: null,
          substantialTransformationRequired: true,
          legalCitation: ov.legalCitation,
          sourceUrl: ov.sourceUrl,
          licenseTier: "public_domain",
          attributionText: "USITC HTSUS Chapter 99 / USTR (Public Domain)",
          validFrom: ov.effectiveFrom,
          validTo: ov.effectiveTo,
          ingestedAt: nowIso,
        });
      }
      continue;
    }

    for (const row of matching) {
      const lineDigits = (row.hs10Code ?? row.hs6Code).replace(/\./g, "");
      const layerKey = `${lineDigits}::${ov.originCountry}::${mappedLayer}`;
      const tid = `ch99-${ov.ch99Heading.replace(/\./g, "")}-${row.hs10Code ?? row.hs6Code}-${ov.originCountry}`;
      if (seenIds.has(tid) || seenLayerKeys.has(layerKey)) continue;
      seenIds.add(tid);
      seenLayerKeys.add(layerKey);
      out.push({
        tariffId: tid,
        hs6Code: row.hs6Code,
        hs10Code: row.hs10Code,
        originId: ov.originCountry,
        destinationId: "us",
        dutyLayer: mappedLayer,
        ratePct: ov.additionalRatePct,
        ftaProgram: null,
        rvcThresholdPct: null,
        substantialTransformationRequired: true,
        legalCitation: ov.legalCitation,
        sourceUrl: ov.sourceUrl,
        licenseTier: "public_domain",
        attributionText: "USITC HTSUS Chapter 99 / USTR (Public Domain)",
        validFrom: ov.effectiveFrom,
        validTo: ov.effectiveTo,
        ingestedAt: nowIso,
      });
    }
  }

  return out;
}

export function hasVerifiedChapter99Overlay(
  hsCode: string,
  originId: string,
  overlays: Chapter99OverlayEntry[]
): boolean {
  const digits = hsCode.replace(/\D/g, "");
  const orig = originId.trim().toLowerCase();
  return overlays.some(
    (ov) =>
      (ov.originCountry === orig || ov.originCountry === "global") &&
      digits.startsWith(ov.hsPrefix.slice(0, Math.min(digits.length, ov.hsPrefix.length)))
  );
}

/**
 * Pure parser for UK Trade Tariff API v2 JSON:API commodity payloads (`/api/v2/commodities/{code}`).
 * Extracts MFN_BASE (103), FTA_PREF (142/143), and AD_CVD (551-554) measures.
 */
export function parseUkTradeTariffV2Commodity(
  body: Record<string, unknown>,
  commodityCode: string,
  nowIso = new Date().toISOString()
): SilverTariffRate[] {
  const out: SilverTariffRate[] = [];
  const data = (body.data ?? {}) as Record<string, unknown>;
  const attrs = (data.attributes ?? {}) as Record<string, unknown>;
  const included = Array.isArray(body.included)
    ? (body.included as Array<Record<string, unknown>>)
    : [];

  const digits = commodityCode.replace(/\D/g, "");
  const hs6 = digits.slice(0, 6);
  if (hs6.length < 6) return [];

  const sourceUrl = `https://www.trade-tariff.service.gov.uk/commodities/${digits}`;
  const includedByTypeId = new Map<string, Record<string, unknown>>();
  for (const item of included) {
    const t = String(item.type ?? "");
    const id = String(item.id ?? "");
    if (t && id) includedByTypeId.set(`${t}:${id}`, item);
  }

  const rels = (data.relationships ?? {}) as Record<string, unknown>;
  const importMeasureRefs = (
    (rels.import_measures as { data?: Array<{ id?: string; type?: string }> } | undefined)?.data ?? []
  );

  for (const ref of importMeasureRefs) {
    const measure = includedByTypeId.get(`${ref.type ?? "measure"}:${String(ref.id ?? "")}`);
    if (!measure) continue;
    const mAttrs = (measure.attributes ?? {}) as Record<string, unknown>;
    const mRels = (measure.relationships ?? {}) as Record<string, unknown>;

    const measureTypeId = String(
      (mRels.measure_type as { data?: { id?: string } } | undefined)?.data?.id ?? ""
    );
    let dutyLayer: SilverTariffRate["dutyLayer"] | null = null;
    if (measureTypeId === "103") dutyLayer = "MFN_BASE";
    else if (measureTypeId === "142" || measureTypeId === "143") dutyLayer = "FTA_PREF";
    else if (["551", "552", "553", "554"].includes(measureTypeId)) dutyLayer = "AD_CVD";
    if (!dutyLayer) continue;

    const exprRef = (mRels.duty_expression as { data?: { id?: string; type?: string } } | undefined)?.data;
    const exprObj = exprRef
      ? includedByTypeId.get(`${exprRef.type ?? "duty_expression"}:${exprRef.id ?? ""}`)
      : undefined;
    const exprAttrs = (exprObj?.attributes ?? {}) as Record<string, unknown>;
    const rawDutyText = stripHtmlToText(
      String(exprAttrs.verbose_duty ?? exprAttrs.base ?? attrs.basic_duty_rate ?? "")
    );
    const ratePct = parseUsitcDutyPct(rawDutyText);
    if (ratePct === null) continue;

    const geoRef = (mRels.geographical_area as { data?: { id?: string; type?: string } } | undefined)?.data;
    const geoId = String(geoRef?.id ?? "").toLowerCase();
    const originId =
      dutyLayer === "MFN_BASE"
        ? "cn"
        : /^[a-z]{2}$/.test(geoId)
        ? geoId
        : "eu";

    const validFrom = String(mAttrs.validity_start_date ?? nowIso).slice(0, 10);
    const validTo = mAttrs.validity_end_date ? String(mAttrs.validity_end_date).slice(0, 10) : null;

    out.push({
      tariffId: `uk-v2-${digits}-m${measureTypeId}-${originId}-${String(measure.id ?? "")}`,
      hs6Code: hs6,
      hs10Code: digits,
      originId,
      destinationId: "uk",
      dutyLayer,
      ratePct,
      ftaProgram: dutyLayer === "FTA_PREF" ? `UK Tariff Preference (${geoId.toUpperCase() || "FTA"})` : null,
      rvcThresholdPct: null,
      substantialTransformationRequired: dutyLayer === "FTA_PREF",
      legalCitation: `UK Trade Tariff v2 Commodity ${digits} (Measure ${measureTypeId})`,
      sourceUrl,
      licenseTier: "open_attribution",
      attributionText: "UK Trade Tariff API v2 (OGL v3.0)",
      validFrom,
      validTo,
      ingestedAt: nowIso,
    });
  }

  // Fallback to basic_duty_rate when commodity payload only returns top-level attribute without expanded measure 103
  if (!out.some((r) => r.dutyLayer === "MFN_BASE") && attrs.basic_duty_rate !== undefined) {
    const basicRate = parseUsitcDutyPct(stripHtmlToText(String(attrs.basic_duty_rate)));
    if (basicRate !== null) {
      out.push({
        tariffId: `uk-v2-${digits}-basic-cn`,
        hs6Code: hs6,
        hs10Code: digits,
        originId: "cn",
        destinationId: "uk",
        dutyLayer: "MFN_BASE",
        ratePct: basicRate,
        ftaProgram: null,
        rvcThresholdPct: null,
        substantialTransformationRequired: false,
        legalCitation: `UK Global Tariff Commodity ${digits}`,
        sourceUrl,
        licenseTier: "open_attribution",
        attributionText: "UK Trade Tariff API v2 (OGL v3.0)",
        validFrom: nowIso.slice(0, 10),
        validTo: null,
        ingestedAt: nowIso,
      });
    }
  }

  return out;
}

const lastTariffHashes = new Map<string, string>();

export async function fetchUsitcFullSchedule(options?: {
  forceRefresh?: boolean;
  archiveToDuckLake?: boolean;
  fromHeading?: string;
  toHeading?: string;
}): Promise<{
  tariffRows: SilverTariffRate[];
  ch99Overlays: Chapter99OverlayEntry[];
  usitcManifest: DatasetManifest | null;
  ch99Manifest: DatasetManifest | null;
  skippedUnchanged: boolean;
  error?: string;
}> {
  const fromH = options?.fromHeading ?? "0101";
  const toH = options?.toHeading ?? "9999";
  const url = `https://hts.usitc.gov/reststop/exportList?format=JSON&from=${encodeURIComponent(
    fromH
  )}&to=${encodeURIComponent(toH)}&styles=false`;

  try {
    const res = await fetchWithTimeout(url, {
      timeoutMs: 35_000,
      headers: { Accept: "application/json", "User-Agent": POLITE_UA },
    });
    if (!res.ok) {
      return {
        tariffRows: [],
        ch99Overlays: [],
        usitcManifest: null,
        ch99Manifest: null,
        skippedUnchanged: false,
        error: `USITC HTTP ${res.status}`,
      };
    }

    const rawText = await res.text();
    const rawHash = sha256Hex(rawText);
    if (!options?.forceRefresh && lastTariffHashes.get(url) === rawHash) {
      return {
        tariffRows: [],
        ch99Overlays: [],
        usitcManifest: null,
        ch99Manifest: null,
        skippedUnchanged: true,
      };
    }

    const rawRows = JSON.parse(rawText) as UsitcRawRow[];
    if (!Array.isArray(rawRows)) {
      throw new Error("Unexpected USITC exportList JSON shape");
    }

    const nowIso = new Date().toISOString();
    const { tariffRows: baseTariffs, ch99Rows } = parseUsitcHtsJson(rawRows, nowIso);
    const ch99Overlays = buildChapter99OverlayIndex(ch99Rows, [], nowIso);
    const tariffRows = applyChapter99OverlaysToTariffs(baseTariffs, ch99Overlays, nowIso);
    lastTariffHashes.set(url, rawHash);

    if (options?.archiveToDuckLake === false) {
      return {
        tariffRows,
        ch99Overlays,
        usitcManifest: null,
        ch99Manifest: null,
        skippedUnchanged: false,
      };
    }

    const usitcObs = chunkRecordsAsObservations(baseTariffs, {
      prefix: "usitc-hts",
      sourceKind: "tariff",
      sourceUrl: url,
      jurisdiction: "us",
      chunkSize: 500,
      serialize: (r) => ({
        hs10: r.hs10Code,
        orig: r.originId,
        layer: r.dutyLayer,
        rate: r.ratePct,
      }),
    });

    const ch99Items: Array<UsitcRawRow | Chapter99OverlayEntry> =
      ch99Rows.length > 0 ? ch99Rows : ch99Overlays;
    const ch99Obs = chunkRecordsAsObservations(ch99Items, {
      prefix: "us-ch99",
      sourceKind: "tariff_ch99",
      sourceUrl: url,
      jurisdiction: "us",
      chunkSize: 500,
    });

    const [{ manifest: usitcManifest }, { manifest: ch99Manifest }] = await Promise.all([
      archiveFeedAndBuildManifest({
        dataset: "grc-tariffs-usitc",
        observations: usitcObs,
        domainRowCount: rawRows.length,
        minRowCountThreshold: 30_000,
        maxAgeHours: 720,
        sourceUrl: url,
        licenseTier: "public_domain",
        syncedAt: nowIso,
        rawDigest: rawHash,
      }),
      archiveFeedAndBuildManifest({
        dataset: "grc-tariffs-us-ch99-overlays",
        observations: ch99Obs,
        domainRowCount: Math.max(ch99Rows.length, ch99Overlays.length),
        minRowCountThreshold: 500,
        maxAgeHours: 168,
        sourceUrl: "https://hts.usitc.gov/?query=9903",
        licenseTier: "public_domain",
        syncedAt: nowIso,
      }),
    ]);

    return {
      tariffRows,
      ch99Overlays,
      usitcManifest,
      ch99Manifest,
      skippedUnchanged: false,
    };
  } catch (err) {
    return {
      tariffRows: [],
      ch99Overlays: [],
      usitcManifest: null,
      ch99Manifest: null,
      skippedUnchanged: false,
      error: err instanceof Error ? err.message : "USITC fetch failed",
    };
  }
}

export async function fetchUkTradeTariffV2(
  commodityCodes = ["8507600030", "8507600090", "8479500000", "8711600000"],
  options?: { archiveToDuckLake?: boolean }
): Promise<{
  tariffRows: SilverTariffRate[];
  manifest: DatasetManifest | null;
}> {
  const nowIso = new Date().toISOString();
  const settled = await Promise.allSettled(
    commodityCodes.map(async (code) => {
      const url = ukTradeTariffCommodityUrl(code);
      const res = await fetchWithTimeout(url, {
        timeoutMs: 12_000,
        headers: { Accept: "application/json", "User-Agent": POLITE_UA },
      });
      if (!res.ok) return [] as SilverTariffRate[];
      const body = (await res.json()) as Record<string, unknown>;
      return parseUkTradeTariffV2Commodity(body, code, nowIso);
    })
  );

  const tariffRows: SilverTariffRate[] = [];
  for (const s of settled) {
    if (s.status === "fulfilled") tariffRows.push(...s.value);
  }

  if (options?.archiveToDuckLake === false || tariffRows.length === 0) {
    return { tariffRows, manifest: null };
  }

  const obs = chunkRecordsAsObservations(tariffRows, {
    prefix: "uk-v2",
    sourceKind: "tariff",
    sourceUrl: "https://www.trade-tariff.service.gov.uk/api/v2",
    jurisdiction: "uk",
    chunkSize: 100,
  });

  const { manifest } = await archiveFeedAndBuildManifest({
    dataset: "grc-tariffs-uk-v2",
    observations: obs,
    domainRowCount: tariffRows.length,
    minRowCountThreshold: 1,
    maxAgeHours: 168,
    sourceUrl: "https://www.trade-tariff.service.gov.uk/api/v2",
    licenseTier: "open_attribution",
    syncedAt: nowIso,
  });

  return { tariffRows, manifest };
}

export const EU_TARIC_BULK_HEADINGS: readonly string[] = [
  "2836", "3920", "7208", "7210", "7308", "7601", "7604", "7606",
  "8407", "8413", "8414", "8418", "8419", "8421", "8424", "8428",
  "8432", "8433", "8434", "8436", "8438", "8471", "8473", "8479",
  "8481", "8482", "8483", "8485", "8501", "8504", "8506", "8507",
  "8514", "8516", "8517", "8523", "8525", "8526", "8528", "8531",
  "8536", "8537", "8541", "8542", "8543", "8544", "8701", "8703",
  "8708", "8711", "8712", "8806", "9013", "9018", "9022", "9025",
  "9026", "9027", "9030", "9031", "9032", "9405", "9503",
];

const EU_TARIC_FLAGSHIP_COMMODITIES: readonly string[] = [
  "8507600030",
  "8507600090",
  "8479500000",
  "8711601000",
  "8541430000",
  "8542319000",
  "8806221000",
];

/**
 * Pure parser for EU TARIC headings retrieved via the UK Trade Tariff XI (Northern Ireland / EU-aligned) JSON:API v2.
 * Extracts leaf commodity codes carrying Measure Type 103 (Third Country Duty / ERGA OMNES).
 */
export function parseEuTaricHeading(
  body: Record<string, unknown>,
  heading4: string,
  nowIso = new Date().toISOString()
): SilverTariffRate[] {
  const included = Array.isArray(body.included)
    ? (body.included as Array<Record<string, unknown>>)
    : [];
  if (included.length === 0) return [];

  const includedByTypeId = new Map<string, Record<string, unknown>>();
  for (const item of included) {
    const t = String(item.type ?? "");
    const id = String(item.id ?? "");
    if (t && id) includedByTypeId.set(`${t}:${id}`, item);
  }

  const out: SilverTariffRate[] = [];
  const seen = new Set<string>();

  for (const item of included) {
    if (item.type !== "commodity") continue;
    const attrs = (item.attributes ?? {}) as Record<string, unknown>;
    if (!attrs.leaf) continue;

    const rawCode = String(attrs.goods_nomenclature_item_id ?? "");
    const digits = rawCode.replace(/\D/g, "");
    if (digits.length < 8) continue;
    const hs6 = digits.slice(0, 6);
    const desc = stripHtmlToText(String(attrs.description ?? "")).slice(0, 110);

    const rels = (item.relationships ?? {}) as Record<string, unknown>;
    const overviewRefs = (
      (rels.overview_measures as { data?: Array<{ id?: string; type?: string }> } | undefined)?.data ?? []
    );

    for (const ref of overviewRefs) {
      const measure = includedByTypeId.get(`${ref.type ?? "measure"}:${String(ref.id ?? "")}`);
      if (!measure) continue;
      const mRels = (measure.relationships ?? {}) as Record<string, unknown>;
      const measureTypeId = String(
        (mRels.measure_type as { data?: { id?: string } } | undefined)?.data?.id ?? ""
      );
      if (measureTypeId !== "103") continue;

      const exprRef = (mRels.duty_expression as { data?: { id?: string; type?: string } } | undefined)?.data;
      const exprObj = exprRef
        ? includedByTypeId.get(`${exprRef.type ?? "duty_expression"}:${exprRef.id ?? ""}`)
        : undefined;
      const exprAttrs = (exprObj?.attributes ?? {}) as Record<string, unknown>;
      const rawDutyText = stripHtmlToText(String(exprAttrs.base ?? exprAttrs.verbose_duty ?? ""));
      const ratePct = parseUsitcDutyPct(rawDutyText);
      if (ratePct === null) continue;

      const tariffId = `eu-taric-${digits}-m103-mfn`;
      if (seen.has(tariffId)) continue;
      seen.add(tariffId);

      out.push({
        tariffId,
        hs6Code: hs6,
        hs10Code: digits,
        originId: "mfn",
        destinationId: "eu",
        dutyLayer: "MFN_BASE",
        ratePct,
        ftaProgram: null,
        rvcThresholdPct: null,
        substantialTransformationRequired: false,
        legalCitation: `EU TARIC ${digits} (${desc || `Heading ${heading4}`})`,
        sourceUrl: `https://www.trade-tariff.service.gov.uk/xi/commodities/${digits}`,
        licenseTier: "open_attribution",
        attributionText: "EU TARIC via UK Trade Tariff XI API v2 (OGL v3.0)",
        validFrom: nowIso.slice(0, 10),
        validTo: null,
        ingestedAt: nowIso,
      });
      break;
    }
  }

  return out;
}

/**
 * Pure parser for EU TARIC detailed commodity payloads (`/xi/api/v2/commodities/{code}`).
 * Extracts MFN_BASE (103), FTA_PREF (142/143), and AD_CVD (551-554) measures for EU imports.
 */
export function parseEuTaricCommodity(
  body: Record<string, unknown>,
  commodityCode: string,
  nowIso = new Date().toISOString()
): SilverTariffRate[] {
  const out: SilverTariffRate[] = [];
  const data = (body.data ?? {}) as Record<string, unknown>;
  const attrs = (data.attributes ?? {}) as Record<string, unknown>;
  const included = Array.isArray(body.included)
    ? (body.included as Array<Record<string, unknown>>)
    : [];

  const digits = commodityCode.replace(/\D/g, "");
  const hs6 = digits.slice(0, 6);
  if (hs6.length < 6) return [];

  const sourceUrl = `https://www.trade-tariff.service.gov.uk/xi/commodities/${digits}`;
  const desc = stripHtmlToText(String(attrs.description ?? "")).slice(0, 90);
  const includedByTypeId = new Map<string, Record<string, unknown>>();
  for (const item of included) {
    const t = String(item.type ?? "");
    const id = String(item.id ?? "");
    if (t && id) includedByTypeId.set(`${t}:${id}`, item);
  }

  const rels = (data.relationships ?? {}) as Record<string, unknown>;
  const importMeasureRefs = (
    (rels.import_measures as { data?: Array<{ id?: string; type?: string }> } | undefined)?.data ?? []
  );

  for (const ref of importMeasureRefs) {
    const measure = includedByTypeId.get(`${ref.type ?? "measure"}:${String(ref.id ?? "")}`);
    if (!measure) continue;
    const mAttrs = (measure.attributes ?? {}) as Record<string, unknown>;
    const mRels = (measure.relationships ?? {}) as Record<string, unknown>;

    const measureTypeId = String(
      (mRels.measure_type as { data?: { id?: string } } | undefined)?.data?.id ?? ""
    );
    let dutyLayer: SilverTariffRate["dutyLayer"] | null = null;
    if (measureTypeId === "103") dutyLayer = "MFN_BASE";
    else if (measureTypeId === "142" || measureTypeId === "143") dutyLayer = "FTA_PREF";
    else if (["551", "552", "553", "554"].includes(measureTypeId)) dutyLayer = "AD_CVD";
    if (!dutyLayer) continue;

    const exprRef = (mRels.duty_expression as { data?: { id?: string; type?: string } } | undefined)?.data;
    const exprObj = exprRef
      ? includedByTypeId.get(`${exprRef.type ?? "duty_expression"}:${exprRef.id ?? ""}`)
      : undefined;
    const exprAttrs = (exprObj?.attributes ?? {}) as Record<string, unknown>;
    const rawDutyText = stripHtmlToText(
      String(exprAttrs.verbose_duty ?? exprAttrs.base ?? attrs.basic_duty_rate ?? "")
    );
    const ratePct = parseUsitcDutyPct(rawDutyText);
    if (ratePct === null) continue;

    const geoRef = (mRels.geographical_area as { data?: { id?: string; type?: string } } | undefined)?.data;
    const geoId = String(geoRef?.id ?? "").toLowerCase();
    const originId =
      dutyLayer === "MFN_BASE"
        ? "mfn"
        : /^[a-z]{2}$/.test(geoId)
        ? geoId
        : "cn";

    const validFrom = String(mAttrs.validity_start_date ?? nowIso).slice(0, 10);
    const validTo = mAttrs.validity_end_date ? String(mAttrs.validity_end_date).slice(0, 10) : null;

    out.push({
      tariffId:
        dutyLayer === "MFN_BASE"
          ? `eu-taric-${digits}-m103-mfn`
          : `eu-taric-${digits}-m${measureTypeId}-${originId}-${String(measure.id ?? "")}`,
      hs6Code: hs6,
      hs10Code: digits,
      originId,
      destinationId: "eu",
      dutyLayer,
      ratePct,
      ftaProgram:
        dutyLayer === "FTA_PREF"
          ? `EU Tariff Preference (${geoId.toUpperCase() || "FTA"})`
          : null,
      rvcThresholdPct: null,
      substantialTransformationRequired: dutyLayer === "FTA_PREF",
      legalCitation: `EU TARIC ${digits} (Measure ${measureTypeId}${desc ? ` — ${desc}` : ""})`,
      sourceUrl,
      licenseTier: "open_attribution",
      attributionText: "EU TARIC via UK Trade Tariff XI API v2 (OGL v3.0)",
      validFrom,
      validTo,
      ingestedAt: nowIso,
    });
  }

  return out;
}

export async function fetchEuTaricBulkSchedule(options?: {
  headings?: readonly string[];
  flagshipCommodities?: readonly string[];
  archiveToDuckLake?: boolean;
}): Promise<{
  tariffRows: SilverTariffRate[];
  manifest: DatasetManifest | null;
}> {
  const headings = options?.headings ?? EU_TARIC_BULK_HEADINGS;
  const flagship = options?.flagshipCommodities ?? EU_TARIC_FLAGSHIP_COMMODITIES;
  const nowIso = new Date().toISOString();
  const byId = new Map<string, SilverTariffRate>();

  // Polite batches of 4 to avoid rate limiting and bound peak heap on the VPS
  for (let i = 0; i < headings.length; i += 4) {
    const batch = headings.slice(i, i + 4);
    const settled = await Promise.allSettled(
      batch.map(async (h) => {
        const url = `https://www.trade-tariff.service.gov.uk/xi/api/v2/headings/${encodeURIComponent(h)}`;
        const res = await fetchWithTimeout(url, {
          timeoutMs: 10_000,
          headers: { Accept: "application/json", "User-Agent": POLITE_UA },
        });
        if (!res.ok) return [] as SilverTariffRate[];
        const body = (await res.json()) as Record<string, unknown>;
        return parseEuTaricHeading(body, h, nowIso);
      })
    );
    for (const s of settled) {
      if (s.status === "fulfilled") {
        for (const row of s.value) byId.set(row.tariffId, row);
      }
    }
    if (i + 4 < headings.length) {
      await new Promise((r) => setTimeout(r, 100));
    }
  }

  // Flagship detailed commodities capture live FTA preferences and anti-dumping duties
  for (let i = 0; i < flagship.length; i += 4) {
    const batch = flagship.slice(i, i + 4);
    const settled = await Promise.allSettled(
      batch.map(async (code) => {
        const url = `https://www.trade-tariff.service.gov.uk/xi/api/v2/commodities/${encodeURIComponent(code)}`;
        const res = await fetchWithTimeout(url, {
          timeoutMs: 12_000,
          headers: { Accept: "application/json", "User-Agent": POLITE_UA },
        });
        if (!res.ok) return [] as SilverTariffRate[];
        const body = (await res.json()) as Record<string, unknown>;
        return parseEuTaricCommodity(body, code, nowIso);
      })
    );
    for (const s of settled) {
      if (s.status === "fulfilled") {
        for (const row of s.value) byId.set(row.tariffId, row);
      }
    }
  }

  const tariffRows = Array.from(byId.values());
  if (options?.archiveToDuckLake === false || tariffRows.length === 0) {
    return { tariffRows, manifest: null };
  }

  const obs = chunkRecordsAsObservations(tariffRows, {
    prefix: "eu-taric",
    sourceKind: "tariff",
    sourceUrl: "https://www.trade-tariff.service.gov.uk/xi/api/v2",
    jurisdiction: "eu",
    chunkSize: 300,
    serialize: (r) => ({
      hs10: r.hs10Code,
      orig: r.originId,
      layer: r.dutyLayer,
      rate: r.ratePct,
    }),
  });

  const { manifest } = await archiveFeedAndBuildManifest({
    dataset: "grc-tariffs-eu-taric",
    observations: obs,
    domainRowCount: tariffRows.length,
    minRowCountThreshold: 300,
    maxAgeHours: 168,
    sourceUrl: "https://www.trade-tariff.service.gov.uk/xi/api/v2",
    licenseTier: "open_attribution",
    syncedAt: nowIso,
  });

  return { tariffRows, manifest };
}

export interface IndiaCbicScheduleEntry {
  hs6Code: string;
  description: string;
  bcdPct: number;
  swsApplies: boolean;
  citationNote: string;
  ftas?: Array<{
    originId: string;
    ftaProgram: string;
    ratePct: number;
  }>;
}

/**
 * Verified India First Schedule to the Customs Tariff Act, 1975 core schedule
 * (updated through Finance Act 2025-2026). Social Welfare Surcharge (SWS) is 10% of BCD
 * per Section 110 of Finance Act 2018 when applicable.
 */
export const OFFICIAL_INDIA_CBIC_FIRST_SCHEDULE_CORE: readonly IndiaCbicScheduleEntry[] = [
  {
    hs6Code: "850760",
    description: "Lithium-ion accumulators (cells & battery packs)",
    bcdPct: 20,
    swsApplies: true,
    citationNote: "First Schedule Ch. 8507.60 (concessional IGCR end-use rates may apply)",
    ftas: [
      { originId: "jp", ftaProgram: "India-Japan CEPA", ratePct: 10 },
      { originId: "kr", ftaProgram: "India-Korea CEPA", ratePct: 10 },
    ],
  },
  {
    hs6Code: "850790",
    description: "Electric accumulator parts & separators",
    bcdPct: 15,
    swsApplies: true,
    citationNote: "First Schedule Ch. 8507.90",
  },
  {
    hs6Code: "854231",
    description: "Electronic integrated circuits: processors & controllers",
    bcdPct: 0,
    swsApplies: false,
    citationNote: "First Schedule Ch. 8542.31 (WTO ITA-1 bound zero BCD)",
  },
  {
    hs6Code: "854232",
    description: "Electronic integrated circuits: memories",
    bcdPct: 0,
    swsApplies: false,
    citationNote: "First Schedule Ch. 8542.32 (WTO ITA-1 bound zero BCD)",
  },
  {
    hs6Code: "854239",
    description: "Other electronic integrated circuits",
    bcdPct: 0,
    swsApplies: false,
    citationNote: "First Schedule Ch. 8542.39 (WTO ITA-1 bound zero BCD)",
  },
  {
    hs6Code: "854142",
    description: "Photovoltaic cells not assembled in modules",
    bcdPct: 25,
    swsApplies: true,
    citationNote: "First Schedule Ch. 8541.42 (MNRE domestic solar cell safeguard)",
  },
  {
    hs6Code: "854143",
    description: "Photovoltaic cells assembled in modules or solar panels",
    bcdPct: 40,
    swsApplies: true,
    citationNote: "First Schedule Ch. 8541.43 (MNRE solar module BCD schedule)",
  },
  {
    hs6Code: "871160",
    description: "Motorcycles and cycles fitted with electric motor (e-bikes CBU)",
    bcdPct: 50,
    swsApplies: true,
    citationNote: "First Schedule Ch. 8711.60 (CBU electric two-wheeler schedule)",
  },
  {
    hs6Code: "871200",
    description: "Bicycles and other cycles, not motorized",
    bcdPct: 35,
    swsApplies: true,
    citationNote: "First Schedule Ch. 8712.00",
  },
  {
    hs6Code: "880622",
    description: "Unmanned aircraft (drones) 250g to 7kg",
    bcdPct: 10,
    swsApplies: true,
    citationNote: "First Schedule Ch. 8806.22 (DGFT import authorization required for CBU)",
  },
  {
    hs6Code: "880623",
    description: "Unmanned aircraft (drones) 7kg to 25kg",
    bcdPct: 10,
    swsApplies: true,
    citationNote: "First Schedule Ch. 8806.23 (DGFT import authorization required for CBU)",
  },
  {
    hs6Code: "880699",
    description: "Other unmanned aircraft and UAV platforms",
    bcdPct: 10,
    swsApplies: true,
    citationNote: "First Schedule Ch. 8806.99",
  },
  {
    hs6Code: "847950",
    description: "Industrial robots, n.e.s.",
    bcdPct: 7.5,
    swsApplies: true,
    citationNote: "First Schedule Ch. 8479.50",
    ftas: [
      { originId: "jp", ftaProgram: "India-Japan CEPA", ratePct: 0 },
      { originId: "kr", ftaProgram: "India-Korea CEPA", ratePct: 0 },
      { originId: "sg", ftaProgram: "ASEAN-India AIFTA", ratePct: 5 },
    ],
  },
  {
    hs6Code: "843231",
    description: "No-till direct seeders, planters and transplanters",
    bcdPct: 7.5,
    swsApplies: true,
    citationNote: "First Schedule Ch. 8432.31 (agricultural machinery)",
  },
  {
    hs6Code: "843280",
    description: "Soil preparation & cultivation machinery",
    bcdPct: 7.5,
    swsApplies: true,
    citationNote: "First Schedule Ch. 8432.80",
  },
  {
    hs6Code: "843359",
    description: "Harvesting and threshing machinery",
    bcdPct: 7.5,
    swsApplies: true,
    citationNote: "First Schedule Ch. 8433.59",
  },
  {
    hs6Code: "843420",
    description: "Dairy and milk chilling machinery",
    bcdPct: 7.5,
    swsApplies: true,
    citationNote: "First Schedule Ch. 8434.20",
  },
  {
    hs6Code: "841370",
    description: "Centrifugal pumps for liquids",
    bcdPct: 7.5,
    swsApplies: true,
    citationNote: "First Schedule Ch. 8413.70",
    ftas: [{ originId: "jp", ftaProgram: "India-Japan CEPA", ratePct: 0 }],
  },
  {
    hs6Code: "841480",
    description: "Air or gas compressors and hoods",
    bcdPct: 7.5,
    swsApplies: true,
    citationNote: "First Schedule Ch. 8414.80",
  },
  {
    hs6Code: "847130",
    description: "Portable automatic data processing machines (laptops/tablets)",
    bcdPct: 0,
    swsApplies: false,
    citationNote: "First Schedule Ch. 8471.30 (WTO ITA-1 bound zero BCD; DGFT licensing applies)",
  },
  {
    hs6Code: "847150",
    description: "Servers and digital processing units",
    bcdPct: 0,
    swsApplies: false,
    citationNote: "First Schedule Ch. 8471.50 (WTO ITA-1 bound zero BCD)",
  },
  {
    hs6Code: "851762",
    description: "Routers, switches & wireless telecom apparatus",
    bcdPct: 20,
    swsApplies: true,
    citationNote: "First Schedule Ch. 8517.62 (specified telecom equipment schedule)",
    ftas: [
      { originId: "vn", ftaProgram: "ASEAN-India AIFTA", ratePct: 10 },
      { originId: "sg", ftaProgram: "ASEAN-India AIFTA", ratePct: 10 },
    ],
  },
  {
    hs6Code: "850152",
    description: "AC multi-phase electric motors 750W to 75kW",
    bcdPct: 10,
    swsApplies: true,
    citationNote: "First Schedule Ch. 8501.52",
    ftas: [
      { originId: "jp", ftaProgram: "India-Japan CEPA", ratePct: 5 },
      { originId: "kr", ftaProgram: "India-Korea CEPA", ratePct: 5 },
    ],
  },
  {
    hs6Code: "850440",
    description: "Static converters, power inverters & battery chargers",
    bcdPct: 15,
    swsApplies: true,
    citationNote: "First Schedule Ch. 8504.40",
    ftas: [
      { originId: "my", ftaProgram: "ASEAN-India AIFTA", ratePct: 7.5 },
      { originId: "ae", ftaProgram: "India-UAE CEPA", ratePct: 7.5 },
    ],
  },
  {
    hs6Code: "850421",
    description: "Liquid dielectric electrical transformers",
    bcdPct: 10,
    swsApplies: true,
    citationNote: "First Schedule Ch. 8504.21",
  },
  {
    hs6Code: "901380",
    description: "Optical devices, LCD/laser assemblies",
    bcdPct: 7.5,
    swsApplies: true,
    citationNote: "First Schedule Ch. 9013.80",
  },
  {
    hs6Code: "901890",
    description: "Medical, surgical and diagnostic instruments",
    bcdPct: 7.5,
    swsApplies: true,
    citationNote: "First Schedule Ch. 9018.90",
    ftas: [{ originId: "jp", ftaProgram: "India-Japan CEPA", ratePct: 0 }],
  },
  {
    hs6Code: "902214",
    description: "Medical/surgical X-ray and CT imaging apparatus",
    bcdPct: 7.5,
    swsApplies: true,
    citationNote: "First Schedule Ch. 9022.14",
  },
  {
    hs6Code: "902750",
    description: "Optical radiation chemical analysis instruments",
    bcdPct: 7.5,
    swsApplies: true,
    citationNote: "First Schedule Ch. 9027.50",
    ftas: [{ originId: "jp", ftaProgram: "India-Japan CEPA", ratePct: 0 }],
  },
  {
    hs6Code: "902789",
    description: "PCR / lab physical & chemical analysis instruments",
    bcdPct: 7.5,
    swsApplies: true,
    citationNote: "First Schedule Ch. 9027.89 (concessional exemptions for recognized R&D labs)",
  },
  {
    hs6Code: "903180",
    description: "Measuring, checking & soil sensor instruments",
    bcdPct: 7.5,
    swsApplies: true,
    citationNote: "First Schedule Ch. 9031.80",
    ftas: [
      { originId: "jp", ftaProgram: "India-Japan CEPA", ratePct: 0 },
      { originId: "kr", ftaProgram: "India-Korea CEPA", ratePct: 2.5 },
    ],
  },
  {
    hs6Code: "903289",
    description: "Automatic regulating and control instruments",
    bcdPct: 7.5,
    swsApplies: true,
    citationNote: "First Schedule Ch. 9032.89",
  },
  {
    hs6Code: "720839",
    description: "Flat-rolled hot-rolled steel coils",
    bcdPct: 7.5,
    swsApplies: true,
    citationNote: "First Schedule Ch. 7208.39",
    ftas: [
      { originId: "jp", ftaProgram: "India-Japan CEPA", ratePct: 0 },
      { originId: "kr", ftaProgram: "India-Korea CEPA", ratePct: 0 },
    ],
  },
  {
    hs6Code: "760612",
    description: "Aluminum alloy plates, sheets and strip",
    bcdPct: 7.5,
    swsApplies: true,
    citationNote: "First Schedule Ch. 7606.12",
    ftas: [{ originId: "ae", ftaProgram: "India-UAE CEPA", ratePct: 2.5 }],
  },
  {
    hs6Code: "870899",
    description: "Motor vehicle parts and accessories, n.e.s.",
    bcdPct: 15,
    swsApplies: true,
    citationNote: "First Schedule Ch. 8708.99",
    ftas: [{ originId: "kr", ftaProgram: "India-Korea CEPA", ratePct: 7.5 }],
  },
  {
    hs6Code: "940542",
    description: "Electric LED luminaires and lighting fittings",
    bcdPct: 20,
    swsApplies: true,
    citationNote: "First Schedule Ch. 9405.42",
  },
  {
    hs6Code: "950300",
    description: "Toys, scale models and recreational equipment",
    bcdPct: 70,
    swsApplies: true,
    citationNote: "First Schedule Ch. 9503.00 (BIS Toy QCO mandatory)",
  },
  {
    hs6Code: "392010",
    description: "Non-cellular polymer plates, sheets & films (ethylene)",
    bcdPct: 10,
    swsApplies: true,
    citationNote: "First Schedule Ch. 3920.10",
    ftas: [{ originId: "ae", ftaProgram: "India-UAE CEPA", ratePct: 5 }],
  },
  {
    hs6Code: "283691",
    description: "Lithium carbonates (critical battery mineral)",
    bcdPct: 0,
    swsApplies: false,
    citationNote: "First Schedule Ch. 2836.91 (Union Budget critical minerals BCD exemption)",
  },
  {
    hs6Code: "848520",
    description: "Machines for additive manufacturing (3D printers)",
    bcdPct: 7.5,
    swsApplies: true,
    citationNote: "First Schedule Ch. 8485.20",
  },
];

export async function fetchIndiaCbicTariffSchedule(options?: {
  archiveToDuckLake?: boolean;
}): Promise<{
  tariffRows: SilverTariffRate[];
  manifest: DatasetManifest | null;
}> {
  const nowIso = new Date().toISOString();
  const tariffRows: SilverTariffRate[] = [];
  const sourceUrl = "https://www.cbic.gov.in/";

  for (const entry of OFFICIAL_INDIA_CBIC_FIRST_SCHEDULE_CORE) {
    tariffRows.push({
      tariffId: `in-cbic-${entry.hs6Code}-mfn-bcd`,
      hs6Code: entry.hs6Code,
      hs10Code: entry.hs6Code,
      originId: "mfn",
      destinationId: "in",
      dutyLayer: "MFN_BASE",
      ratePct: entry.bcdPct,
      ftaProgram: null,
      rvcThresholdPct: null,
      substantialTransformationRequired: false,
      legalCitation: `India CBIC ${entry.hs6Code} (${entry.description}) — ${entry.citationNote}`,
      sourceUrl,
      licenseTier: "open_attribution",
      attributionText: "CBIC Customs Tariff Act 1975 First Schedule (Government of India)",
      validFrom: "2025-02-01",
      validTo: null,
      ingestedAt: nowIso,
    });

    if (entry.bcdPct > 0 && entry.swsApplies) {
      const swsPct = Number((entry.bcdPct * 0.1).toFixed(2));
      tariffRows.push({
        tariffId: `in-cbic-${entry.hs6Code}-mfn-sws`,
        hs6Code: entry.hs6Code,
        hs10Code: entry.hs6Code,
        originId: "mfn",
        destinationId: "in",
        dutyLayer: "AD_CVD",
        ratePct: swsPct,
        ftaProgram: null,
        rvcThresholdPct: null,
        substantialTransformationRequired: false,
        legalCitation: "India Finance Act 2018 § 110 — Social Welfare Surcharge (10% of BCD)",
        sourceUrl,
        licenseTier: "open_attribution",
        attributionText: "CBIC / Finance Act 2018 § 110 (Government of India)",
        validFrom: "2025-02-01",
        validTo: null,
        ingestedAt: nowIso,
      });
    }

    for (const fta of entry.ftas ?? []) {
      tariffRows.push({
        tariffId: `in-cbic-${entry.hs6Code}-fta-${fta.originId}`,
        hs6Code: entry.hs6Code,
        hs10Code: entry.hs6Code,
        originId: fta.originId,
        destinationId: "in",
        dutyLayer: "FTA_PREF",
        ratePct: fta.ratePct,
        ftaProgram: fta.ftaProgram,
        rvcThresholdPct: 35,
        substantialTransformationRequired: true,
        legalCitation: `India CBIC ${entry.hs6Code} — ${fta.ftaProgram} preferential rate`,
        sourceUrl,
        licenseTier: "open_attribution",
        attributionText: "CBIC Preferential Tariff Notifications (Government of India)",
        validFrom: "2025-02-01",
        validTo: null,
        ingestedAt: nowIso,
      });
    }
  }

  if (options?.archiveToDuckLake === false || tariffRows.length === 0) {
    return { tariffRows, manifest: null };
  }

  const obs = chunkRecordsAsObservations(tariffRows, {
    prefix: "in-cbic",
    sourceKind: "tariff",
    sourceUrl,
    jurisdiction: "in",
    chunkSize: 100,
    serialize: (r) => ({
      hs6: r.hs6Code,
      orig: r.originId,
      layer: r.dutyLayer,
      rate: r.ratePct,
    }),
  });

  const { manifest } = await archiveFeedAndBuildManifest({
    dataset: "grc-tariffs-in-cbic",
    observations: obs,
    domainRowCount: tariffRows.length,
    minRowCountThreshold: 50,
    maxAgeHours: 720,
    sourceUrl,
    licenseTier: "open_attribution",
    syncedAt: nowIso,
  });

  return { tariffRows, manifest };
}
