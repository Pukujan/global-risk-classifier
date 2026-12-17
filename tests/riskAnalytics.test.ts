import { afterEach, describe, expect, it, vi } from "vitest";
import { OctoClient, octoClient } from "../server/octoClient.js";
import { syncTariffsFromOfficialApis } from "../server/prefetchPipeline.js";
import { prepareObservationBatch, publishObservations, verifyObservationJob } from "../server/riskAnalytics.js";

const client = new OctoClient({ baseUrl: "https://octo.invalid", workspaceId: "local", apiKey: "test" });
const dataset = "grc-feed-observations";
const feed = [{ record_id: "1", source_kind: "tariff", source_url: "https://example.org", jurisdiction: "us", payload: "[]" }];
const version = { id: "v1", dataset, rowCount: 1 };
const snapshot = { id: "s1", datasetVersionId: version.id, rowCount: 1 };
const spec = {
  slug: "grc-feed-counts", specId: "ws:grc-feed-counts@1",
  sql: "SELECT source_kind, count(*) AS records FROM data GROUP BY source_kind ORDER BY source_kind",
};
const result = { datasetVersionId: version.id, querySpec: spec.specId };
const status = { state: "completed", resultId: "r1", result };
const rows = [{ source_kind: "tariff", records: 1 }];

function mockRequests(...answers: unknown[]) {
  const fetch = vi.fn(async (_url: string, _init: RequestInit) => Response.json(answers.shift()));
  vi.stubGlobal("fetch", fetch);
  return fetch;
}

afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); vi.useRealTimers(); });

describe("Octo native analytics", () => {
  it("writes deterministic Parquet, skips empty batches and never calls workspace SQL", async () => {
    expect(() => prepareObservationBatch(dataset, [])).toThrow("No observations");
    const second = { ...feed[0], record_id: "2" };
    const a = prepareObservationBatch(dataset, [...feed, second]);
    const b = prepareObservationBatch(dataset, [second, ...feed]);
    expect(a.idempotencyKey).toBe(b.idempotencyKey);
    const bytes = Buffer.from(a.parts[0].dataBase64, "base64");
    expect(bytes.subarray(-4).toString()).toBe("PAR1");
    const fetch = mockRequests({ datasetVersion: version, snapshot }, { specs: [] }, { spec },
      { job: { id: "j1" } }, status, { rows, truncated: false });
    const out = await publishObservations(client, dataset, feed);
    expect(out.counts).toEqual(rows);
    expect(fetch.mock.calls.map(([url]) => url.split("/local/")[1])).toEqual([
      "datasets", "analytics/specs", "analytics/specs", "analytics/queries",
      "analytics/queries/j1", "analytics/results/r1/rows",
    ]);
    expect(JSON.parse(String(fetch.mock.calls[3][1].body))).toEqual({
      snapshotId: "s1", datasetVersionId: "v1", querySpec: spec.specId,
    });
  });

  it("resumes an existing job with GET requests only", async () => {
    const fetch = mockRequests(status, { specs: [spec] }, { snapshots: [snapshot] }, { rows, truncated: false });
    await expect(verifyObservationJob(client, dataset, feed, "j1")).resolves.toMatchObject({ snapshotId: "s1" });
    expect(fetch.mock.calls.every(([, init]) => init.method === "GET")).toBe(true);
  });

  it("rejects incomplete versions, wrong results and missing categories", async () => {
    mockRequests({ datasetVersion: version });
    await expect(publishObservations(client, dataset, feed)).rejects.toThrow("inconsistent");
    mockRequests({ datasetVersion: version, snapshot }, { specs: [spec] }, { job: { id: "j1" } },
      { ...status, result: { ...result, datasetVersionId: "other" } });
    await expect(publishObservations(client, dataset, feed)).rejects.toThrow("different dataset");
    mockRequests(status, { specs: [spec] }, { snapshots: [snapshot] }, { rows: [] });
    await expect(verifyObservationJob(client, dataset, feed, "j1")).rejects.toThrow("Incomplete");
  });

  it("archives only the fetched response and never counts failed graph writes as synced", async () => {
    const payload = [{ htsno: "1234.56", general: "4%" }];
    mockRequests(payload);
    const graph = vi.spyOn(octoClient, "upsertGraph").mockResolvedValue({ ok: false, data: null });
    const observations: typeof feed = [];
    const result = await syncTariffsFromOfficialApis(["123456"], observations);
    expect(graph).toHaveBeenCalledTimes(1);
    expect(result.synced).toBe(0);
    expect(observations).toHaveLength(1);
    expect(JSON.parse(observations[0].payload)).toEqual(payload);
  });

  it("allows queued workers to complete after 30 seconds without resubmitting", async () => {
    vi.useFakeTimers();
    const fetch = mockRequests({ datasetVersion: version, snapshot }, { specs: [spec] }, { job: { id: "j1" } },
      ...Array(12).fill({ state: "queued" }), status, { rows, truncated: false });
    const job = publishObservations(client, dataset, feed);
    await vi.advanceTimersByTimeAsync(60000);
    await expect(job).resolves.toMatchObject({ rowCount: 1 });
    expect(fetch.mock.calls.filter(([, init]) => init.method === "POST")).toHaveLength(2);
  });
});
