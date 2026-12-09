import { beforeEach, describe, expect, it } from "vitest";
import {
  checkRefreshCooldown,
  recordRefreshTimestamp,
  resetCooldownCacheForTests,
} from "../server/cooldown.js";
import {
  computeContentHash,
  OFFICIAL_SOURCE_REGISTRY,
  POLITE_BOT_USER_AGENT,
} from "../server/prefetchPipeline.js";

describe("Open Feeds, Unchanged-Content Skip & Guest Cooldown", () => {
  beforeEach(() => {
    resetCooldownCacheForTests();
  });

  it("Prefers official open APIs/feeds and uses an identifiable polite bot User-Agent", () => {
    const openApis = OFFICIAL_SOURCE_REGISTRY.filter((s) => s.feedType === "open_api");
    expect(openApis.length).toBeGreaterThanOrEqual(3);
    expect(POLITE_BOT_USER_AGENT).toContain("GlobalRiskClassifierBot");
  });

  it("Content-hash normalization detects identical text vs real content changes", () => {
    const hashA = computeContentHash("NYC requires   UL 2271\nfor storage batteries.");
    const hashB = computeContentHash("NYC requires UL 2271 for storage batteries.");
    const hashC = computeContentHash("NYC updated rules: UL 2271 and UL 2849 required.");

    expect(hashA).toBe(hashB);
    expect(hashC).not.toBe(hashA);
  });

  it("Guest refresh cooldown blocks rapid repeat refreshes while allowing reviewer mode", async () => {
    const market = "cooldown-test-nyc";
    const t0 = 1_700_000_000_000;

    const first = await checkRefreshCooldown(market, "guest", 60, t0);
    expect(first.allowed).toBe(true);

    await recordRefreshTimestamp(market, t0, false);

    const fiveMinLater = await checkRefreshCooldown(market, "guest", 60, t0 + 5 * 60_000);
    expect(fiveMinLater.allowed).toBe(false);
    expect(fiveMinLater.notice).toContain("cooldown");
    expect(fiveMinLater.nextAllowedAt).toBeTruthy();

    const reviewerCheck = await checkRefreshCooldown(market, "reviewer", 60, t0 + 5 * 60_000);
    expect(reviewerCheck.allowed).toBe(true);

    const afterWindow = await checkRefreshCooldown(market, "guest", 60, t0 + 61 * 60_000);
    expect(afterWindow.allowed).toBe(true);
  });
});
