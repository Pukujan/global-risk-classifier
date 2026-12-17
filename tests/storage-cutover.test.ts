import { afterEach, describe, expect, it, vi } from "vitest";
import { OctoClient } from "../server/octoClient.js";
import { OctoStorageAdapter } from "../server/storage.js";

afterEach(() => vi.unstubAllEnvs());

describe("Octo storage cutover", () => {
  it("keeps graph reads pinned even when SQL is ready", async () => {
    vi.stubEnv("OCTO_APP_STORAGE", "graph");
    const client = new OctoClient();
    const sql = vi.spyOn(client, "querySql").mockResolvedValue({ ok: true, rows: [] });
    expect(await new OctoStorageAdapter(client).init()).toBe("octo-graph");
    expect(sql).not.toHaveBeenCalled();
  });

  it("never silently switches back to graph when PostgreSQL is down", async () => {
    vi.stubEnv("OCTO_APP_STORAGE", "postgres");
    const client = new OctoClient();
    vi.spyOn(client, "querySql").mockResolvedValue({ ok: false, rows: [] });
    await expect(new OctoStorageAdapter(client).init()).rejects.toThrow("pinned");
  });

  it("surfaces failed reads and writes instead of reporting an empty history or success", async () => {
    vi.stubEnv("OCTO_APP_STORAGE", "postgres");
    const client = new OctoClient();
    const sql = vi.spyOn(client, "querySql").mockResolvedValue({ ok: true, rows: [] });
    const store = new OctoStorageAdapter(client);
    expect(await store.init()).toBe("octo-postgres");
    sql.mockResolvedValue({ ok: false, rows: [] });
    await expect(store.listSessions()).rejects.toThrow("PostgreSQL");
    await expect(store.deleteSession("test")).rejects.toThrow("PostgreSQL");
  });
});
