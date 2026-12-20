import { createHash } from "node:crypto";
import * as zlib from "node:zlib";
import { parquetWriteBuffer } from "hyparquet-writer";
import type { OctoClient } from "./octoClient.js";

import type { DatasetManifest, DatasetSlug } from "./dataModel.js";

export interface Observation {
  record_id: string;
  source_kind: string;
  source_url: string;
  jurisdiction: string;
  payload: string;
}

type Dataset = DatasetSlug;
const columns = ["record_id", "source_kind", "source_url", "jurisdiction", "payload"] as const;
// Octo specs are workspace-scoped. Keep separate slugs as the feed schema evolves.
const specSlugs: Record<Dataset, string> = {
  "grc-regulatory-inventory": "grc-observation-counts",
  "grc-feed-observations": "grc-feed-counts",
  "grc-sanctions-csl": "grc-sanctions-csl-counts",
  "grc-sanctions-eu-fsf": "grc-sanctions-eu-fsf-counts",
  "grc-sanctions-uk-fcdo": "grc-sanctions-uk-fcdo-counts",
  "grc-sanctions-dhs-uflpa": "grc-sanctions-dhs-uflpa-counts",
  "grc-sanctions-gleif": "grc-sanctions-gleif-counts",
  "grc-tariffs-usitc": "grc-tariffs-usitc-counts",
  "grc-tariffs-us-ch99-overlays": "grc-tariffs-us-ch99-counts",
  "grc-tariffs-uk-v2": "grc-tariffs-uk-v2-counts",
  "grc-tariffs-eu-taric": "grc-tariffs-eu-taric-counts",
  "grc-tariffs-in-cbic": "grc-tariffs-in-cbic-counts",
  "grc-corridors-advisories": "grc-corridors-advisories-counts",
  "grc-corridors-gdelt-90d": "grc-corridors-gdelt-counts",
  "grc-corridors-portwatch-nc": "grc-corridors-portwatch-counts",
};

export function buildDatasetManifest(params: {
  dataset: DatasetSlug;
  versionId: string;
  snapshotId: string;
  sha256: string;
  rowCount: number;
  minRowCountThreshold: number;
  syncedAt: string;
  maxAgeHours: number;
  sourceUrl: string;
  licenseTier: DatasetManifest["licenseTier"];
  duckdbVerifiedJobId: string;
  asOfTimeMs?: number;
}): DatasetManifest {
  const ageHours = ((params.asOfTimeMs ?? Date.now()) - Date.parse(params.syncedAt)) / 3_600_000;
  let completenessStatus: DatasetManifest["completenessStatus"] = "verified_full";
  if (!params.snapshotId || !params.duckdbVerifiedJobId) {
    completenessStatus = "unverified";
  } else if (Number.isFinite(ageHours) && ageHours > params.maxAgeHours) {
    completenessStatus = "stale";
  } else if (params.rowCount < params.minRowCountThreshold) {
    completenessStatus = "partial_sample";
  }
  return {
    dataset: params.dataset,
    versionId: params.versionId,
    snapshotId: params.snapshotId,
    sha256: params.sha256,
    rowCount: params.rowCount,
    minRowCountThreshold: params.minRowCountThreshold,
    syncedAt: params.syncedAt,
    maxAgeHours: params.maxAgeHours,
    sourceUrl: params.sourceUrl,
    licenseTier: params.licenseTier,
    duckdbVerifiedJobId: params.duckdbVerifiedJobId,
    completenessStatus,
  };
}
const sql = "SELECT source_kind, count(*) AS records FROM data GROUP BY source_kind ORDER BY source_kind";
interface Spec { slug: string; specId: string; sql: string }
interface Version { id: string; dataset: string; rowCount: number }
interface Snapshot { id: string; datasetVersionId: string; rowCount: number }

export function prepareObservationBatch(dataset: Dataset, observations: Observation[]) {
  if (!observations.length) throw new Error("No observations to publish");
  const rows = [...observations].sort((a, b) => a.record_id.localeCompare(b.record_id));
  const bytes = Buffer.from(parquetWriteBuffer({
    columnData: columns.map(name => ({ name, type: "STRING", data: rows.map(row => row[name]) })),
    ...(zlib.zstdCompressSync ? {
      codec: "ZSTD" as const, compressors: { ZSTD: (data: Uint8Array) => zlib.zstdCompressSync(data) },
    } : {}),
  }));
  const hash = createHash("sha256").update(bytes).digest("hex");
  const exportedAt = new Date().toISOString();
  return {
    dataset, format: "parquet",
    schema: columns.map(name => ({ name, type: "VARCHAR" })),
    provenance: { source: dataset, exportedAt, sha256: hash, scope: "observations only, no policy approval" },
    idempotencyKey: dataset + ":" + hash,
    parts: [{ partition: exportedAt.slice(0, 10), dataBase64: bytes.toString("base64") }],
  };
}

/** Publish one immutable batch and verify the pinned snapshot through DuckDB, not the current cache. */
export async function publishObservations(
  client: Pick<OctoClient, "analytics">, dataset: Dataset, rows: Observation[]
) {
  const { datasetVersion: version, snapshot } = await client.analytics<{
    datasetVersion: Version; snapshot?: Snapshot;
  }>("datasets", prepareObservationBatch(dataset, rows));
  if (!version?.id || version.dataset !== dataset || version.rowCount !== rows.length ||
      !snapshot?.id || snapshot.datasetVersionId !== version.id || snapshot.rowCount !== rows.length) {
    throw new Error("Octo returned a missing or inconsistent dataset snapshot");
  }
  const specSlug = specSlugs[dataset];
  const { specs } = await client.analytics<{ specs: Spec[] }>("analytics/specs");
  const spec = specs.find(s => s.slug === specSlug && s.sql === sql) ??
    (await client.analytics<{ spec: Spec }>("analytics/specs", { dataset, slug: specSlug, sql })).spec;
  if (!spec?.specId) throw new Error("Octo did not register the observation count query");
  const { job } = await client.analytics<{ job: { id: string } }>("analytics/queries", {
    datasetVersionId: version.id, snapshotId: snapshot.id, querySpec: spec.specId,
  });
  if (!job?.id) throw new Error("Octo did not enqueue the observation count query");
  return verifyObservationJob(client, dataset, rows, job.id, { versionId: version.id, specId: spec.specId, snapshotId: snapshot.id });
}

/** A verification retry performs GETs only. No re-registration or re-enqueuing. */
export async function verifyObservationJob(
  client: Pick<OctoClient, "analytics">, dataset: Dataset, rows: Observation[], jobId: string,
  pin?: { versionId: string; specId: string; snapshotId: string }
) {
  if (!jobId) throw new Error("Missing job ID");
  const deadline = Date.now() + 120000;
  let pollMs = 500;
  do {
    const status = await client.analytics<{
      state: string; resultId?: string; errorCode?: string;
      result?: { querySpec: string; datasetVersionId: string };
    }>(
      `analytics/queries/${encodeURIComponent(jobId)}`
    );
    if (status.state === "completed" && status.resultId) {
      const querySpec = status.result?.querySpec;
      const versionId = status.result?.datasetVersionId;
      if (!querySpec || !versionId) throw new Error("Missing result metadata");
      let snapshotId = pin?.snapshotId;
      if (!pin) {
        const { specs } = await client.analytics<{ specs: Spec[] }>("analytics/specs");
        const { snapshots } = await client.analytics<{ snapshots: Snapshot[] }>(`datasets/${dataset}/snapshots`);
        snapshotId = snapshots.find(s => s.datasetVersionId === versionId && s.rowCount === rows.length)?.id;
        if (!snapshotId || !specs.some(s => s.specId === querySpec && s.slug === specSlugs[dataset] && s.sql === sql)) {
          throw new Error("Job does not match the requested dataset and count spec");
        }
      } else if (pin.specId !== querySpec || pin.versionId !== versionId) {
        throw new Error("Octo returned a different dataset version or query");
      }
      const result = await client.analytics<{
        rows: { source_kind: string; records: number | string }[]; truncated: boolean;
      }>(`analytics/results/${encodeURIComponent(status.resultId)}/rows`);
      const expected = new Map<string, number>();
      for (const row of rows) expected.set(row.source_kind, (expected.get(row.source_kind) ?? 0) + 1);
      for (const row of result.rows) {
        if (expected.get(row.source_kind) !== Number(row.records)) throw new Error("DuckDB count mismatch");
        expected.delete(row.source_kind);
      }
      if (result.truncated || expected.size) throw new Error("Incomplete DuckDB read-back");
      return { dataset, versionId, snapshotId, rowCount: rows.length,
        querySpec, jobId, resultId: status.resultId, counts: result.rows };
    }
    if (["failed", "cancelled", "dead", "completed"].includes(status.state)) {
      throw new Error(`Octo analytics job ${jobId} failed: ${status.errorCode ?? status.state}`);
    }
    if (!pin) break;
    const waitMs = Math.min(pollMs, Math.max(0, deadline - Date.now()));
    await new Promise(resolve => setTimeout(resolve, waitMs));
    pollMs = Math.min(5000, pollMs * 2);
  } while (Date.now() < deadline);
  throw new Error(`Octo analytics job ${jobId} still pending, snapshot unverified`);
}
