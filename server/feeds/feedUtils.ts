import crypto from "node:crypto";
import { octoClient } from "../octoClient.js";
import {
  buildDatasetManifest,
  publishObservations,
  type Observation,
} from "../riskAnalytics.js";
import type { DatasetManifest, DatasetSlug } from "../dataModel.js";

export function sha256Hex(input: string | Buffer): string {
  return crypto.createHash("sha256").update(input).digest("hex");
}

/**
 * Deterministic RFC-4180 delimited parser (`,` or `;`) supporting BOM, quoted multiline values, and escaped "".
 */
export function parseCsvRecords(
  csvText: string,
  delimiter?: "," | ";"
): Array<Record<string, string>> {
  const clean = csvText.replace(/^\uFEFF/, "");
  const firstLine = clean.split(/\r?\n/, 1)[0] ?? "";
  const sep =
    delimiter ?? (firstLine.includes(";") && !firstLine.includes(",") ? ";" : ",");
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;

  for (let i = 0; i < clean.length; i += 1) {
    const ch = clean[i];
    if (inQuotes) {
      if (ch === '"') {
        if (clean[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === sep) {
      row.push(field);
      field = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && clean[i + 1] === "\n") i += 1;
      row.push(field);
      field = "";
      if (row.some((cell) => cell.length > 0)) {
        rows.push(row);
      }
      row = [];
    } else {
      field += ch;
    }
  }

  if (field.length > 0 || row.length > 0) {
    row.push(field);
    if (row.some((cell) => cell.length > 0)) {
      rows.push(row);
    }
  }

  if (rows.length < 2) return [];
  const headers = rows[0].map((h) => h.trim());
  const out: Array<Record<string, string>> = [];
  for (let r = 1; r < rows.length; r += 1) {
    const vals = rows[r];
    const obj: Record<string, string> = {};
    for (let c = 0; c < headers.length; c += 1) {
      const key = headers[c];
      if (!key) continue;
      obj[key] = (vals[c] ?? "").trim();
    }
    out.push(obj);
  }
  return out;
}

export function decodeXmlEntities(input: string): string {
  return input
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&#(\d+);/g, (_m, code) => {
      const n = Number(code);
      return Number.isFinite(n) ? String.fromCodePoint(n) : "";
    })
    .trim();
}

export function stripHtmlToText(html: string): string {
  return decodeXmlEntities(
    html
      .replace(/<script[\s\S]*?<\/script>/gi, " ")
      .replace(/<style[\s\S]*?<\/style>/gi, " ")
      .replace(/<\/(p|div|li|tr|h[1-6]|section|article|blockquote)>/gi, "\n")
      .replace(/<br\s*\/?>/gi, "\n")
      .replace(/<[^>]+>/g, " ")
  )
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/**
 * Compresses normalized records into <= 500-item JSON-array Observation chunks
 * so multi-10k datasets upload as lean ZSTD Parquet files and pass DuckDB read-back quickly.
 */
export function chunkRecordsAsObservations<T>(
  records: T[],
  params: {
    prefix: string;
    sourceKind: string;
    sourceUrl: string;
    jurisdiction: string;
    chunkSize?: number;
    serialize?: (item: T) => unknown;
  }
): Observation[] {
  const size = Math.max(1, params.chunkSize ?? 500);
  const out: Observation[] = [];
  for (let i = 0; i < records.length; i += size) {
    const slice = records.slice(i, i + size);
    const compacted = params.serialize ? slice.map(params.serialize) : slice;
    out.push({
      record_id: `${params.prefix}-${String(Math.floor(i / size) + 1).padStart(5, "0")}`,
      source_kind: params.sourceKind,
      source_url: params.sourceUrl,
      jurisdiction: params.jurisdiction,
      payload: JSON.stringify(compacted),
    });
  }
  return out;
}

/**
 * Archives feed observations to OctoDB DuckLake ZSTD Parquet + DuckDB verification,
 * returning an honest DatasetManifest (`"unverified"` whenever read-back fails or offline).
 */
export async function archiveFeedAndBuildManifest(params: {
  dataset: DatasetSlug;
  observations: Observation[];
  domainRowCount: number;
  minRowCountThreshold: number;
  maxAgeHours: number;
  sourceUrl: string;
  licenseTier: DatasetManifest["licenseTier"];
  syncedAt?: string;
  rawDigest?: string;
}): Promise<{ manifest: DatasetManifest; archivedOk: boolean; error?: string }> {
  const syncedAt = params.syncedAt ?? new Date().toISOString();
  const sha256 =
    params.rawDigest ??
    sha256Hex(params.observations.map((o) => `${o.record_id}:${o.payload}`).join("\n"));

  if (params.observations.length === 0 || !octoClient.hasApiKey) {
    return {
      archivedOk: false,
      error: params.observations.length === 0 ? "No observations to archive" : "OctoDB API key not configured",
      manifest: buildDatasetManifest({
        dataset: params.dataset,
        versionId: "",
        snapshotId: "",
        sha256,
        rowCount: params.domainRowCount,
        minRowCountThreshold: params.minRowCountThreshold,
        syncedAt,
        maxAgeHours: params.maxAgeHours,
        sourceUrl: params.sourceUrl,
        licenseTier: params.licenseTier,
        duckdbVerifiedJobId: "",
      }),
    };
  }

  try {
    const pub = await publishObservations(octoClient, params.dataset, params.observations);
    return {
      archivedOk: true,
      manifest: buildDatasetManifest({
        dataset: params.dataset,
        versionId: pub.versionId,
        snapshotId: pub.snapshotId ?? "",
        sha256,
        rowCount: params.domainRowCount,
        minRowCountThreshold: params.minRowCountThreshold,
        syncedAt,
        maxAgeHours: params.maxAgeHours,
        sourceUrl: params.sourceUrl,
        licenseTier: params.licenseTier,
        duckdbVerifiedJobId: pub.jobId,
      }),
    };
  } catch (err) {
    return {
      archivedOk: false,
      error: err instanceof Error ? err.message : "DuckLake verification failed",
      manifest: buildDatasetManifest({
        dataset: params.dataset,
        versionId: "",
        snapshotId: "",
        sha256,
        rowCount: params.domainRowCount,
        minRowCountThreshold: params.minRowCountThreshold,
        syncedAt,
        maxAgeHours: params.maxAgeHours,
        sourceUrl: params.sourceUrl,
        licenseTier: params.licenseTier,
        duckdbVerifiedJobId: "",
      }),
    };
  }
}

export async function fetchWithTimeout(
  url: string,
  init: RequestInit & { timeoutMs?: number } = {}
): Promise<Response> {
  const { timeoutMs = 15_000, ...rest } = init;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...rest, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}
