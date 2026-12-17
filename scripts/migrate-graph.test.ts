import { afterEach, describe, expect, it, vi } from "vitest";
import type { OctoClient } from "../server/octoClient.js";
import { migrate, missingRows } from "./migrate-graph.js";

const workspaceId = "ec50ef92-48a7-4d0e-92c2-3f382e4613fd";
function fixture() {
  vi.stubEnv("OCTO_WORKSPACE_ID", workspaceId);
  vi.spyOn(console, "table").mockImplementation(() => {});
  const source = [{
    key: "run", sessionId: "unavailable", productJson: "{}", factsJson: '{"original":true}',
    resultsJson: '[{"jurisdictionId":"fr"}]', asOfDate: "2026-01-02", createdAt: "2026-01-02T01:00:00Z",
  }];
  const copied: Record<string, unknown>[] = [];
  const result = (sql: string, rows: unknown[]) =>
    ({ ok: true, rows: sql.includes("count(*)") ? [{ n: String(rows.length) }] : rows });
  const queryGraph = vi.fn(async (sql: string) => result(sql, sql.includes("AppResearchRun") ? source : []));
  const querySql = vi.fn(async (sql: string, args?: string[]) => {
    if (sql.startsWith("INSERT")) {
      expect(sql).toContain("ON CONFLICT (id) DO NOTHING");
      copied.push(...JSON.parse(args![0]));
    }
    return result(sql, sql.includes("research_runs") ? copied : []);
  });
  return { client: { workspaceId, queryGraph, querySql } as unknown as OctoClient, copied, querySql, source };
}

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("graph migration", () => {
  it("keeps original research facts and session references and can resume without duplicating rows", async () => {
    const { client, copied, querySql } = fixture();
    await migrate(client, "--dry-run");
    expect(querySql).not.toHaveBeenCalled();
    await migrate(client, "--apply");
    await migrate(client, "--apply");
    expect(copied).toEqual([expect.objectContaining({
      session_id: "unavailable", facts_json: { original: true }, locations_json: ["fr"],
    })]);
    copied[0].facts_json = {};
    await expect(migrate(client, "--verify")).rejects.toThrow(/conflicting/);
  });
  it("fails before writes for invalid graph input or the wrong workspace", async () => {
    const { client, source, querySql } = fixture();
    vi.stubEnv("OCTO_WORKSPACE_ID", "other");
    await expect(migrate(client, "--apply")).rejects.toThrow(/OCTO_WORKSPACE_ID/);
    source[0].factsJson = "{";
    await expect(migrate(client, "--dry-run")).rejects.toThrow(/malformed/);
    expect(querySql).not.toHaveBeenCalled();
  });
  it("refuses SQL-only records", () => {
    expect(() => missingRows("table", new Map(), new Map([["id", { id: "id" }]]))).toThrow(/extra SQL/);
  });
});
