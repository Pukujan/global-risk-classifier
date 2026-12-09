import { octoClient } from "./octoClient.js";

export interface CooldownCheckResult {
  allowed: boolean;
  nextAllowedAt: string | null;
  notice: string | null;
}

const memoryLastRefresh = new Map<string, number>();

export function resetCooldownCacheForTests(): void {
  memoryLastRefresh.clear();
}

export async function checkRefreshCooldown(
  jurisdictionId: string,
  mode: "guest" | "reviewer",
  cooldownMinutes = Number(process.env.REFRESH_COOLDOWN_MINUTES ?? 60),
  nowMs = Date.now()
): Promise<CooldownCheckResult> {
  if (mode === "reviewer") {
    return { allowed: true, nextAllowedAt: null, notice: null };
  }

  let lastMs = memoryLastRefresh.get(jurisdictionId) ?? null;

  if (lastMs === null && octoClient.hasApiKey) {
    try {
      const safeKey = jurisdictionId.replace(/[^a-zA-Z0-9_-]/g, "");
      const res = await octoClient.queryGraph<{ lastRefreshedAtMs?: number }>(
        `SELECT FROM MarketRefreshCooldown WHERE key = '${safeKey}' LIMIT 1`,
        "sql",
        "default"
      );
      const stored = res.rows?.[0]?.lastRefreshedAtMs;
      if (typeof stored === "number" && stored > 0) {
        lastMs = stored;
        memoryLastRefresh.set(jurisdictionId, stored);
      }
    } catch {
      // Fall back to in-memory cache silently
    }
  }

  if (lastMs === null) {
    return { allowed: true, nextAllowedAt: null, notice: null };
  }

  const windowMs = cooldownMinutes * 60_000;
  const elapsed = nowMs - lastMs;
  if (elapsed < windowMs) {
    const nextAllowedAt = new Date(lastMs + windowMs).toISOString();
    const minsLeft = Math.max(1, Math.ceil((windowMs - elapsed) / 60_000));
    return {
      allowed: false,
      nextAllowedAt,
      notice: `Guest refresh cooldown active for this market — cached verified rules were returned instead. Try refreshing again in ~${minsLeft} minute(s).`,
    };
  }

  return { allowed: true, nextAllowedAt: null, notice: null };
}

export async function recordRefreshTimestamp(
  jurisdictionId: string,
  nowMs = Date.now(),
  persistToOcto = true
): Promise<void> {
  memoryLastRefresh.set(jurisdictionId, nowMs);
  if (!persistToOcto || !octoClient.hasApiKey) return;

  try {
    await octoClient.upsertGraph(
      [
        {
          type: "MarketRefreshCooldown",
          key: jurisdictionId,
          properties: {
            lastRefreshedAtMs: nowMs,
            lastRefreshedAt: new Date(nowMs).toISOString(),
          },
        },
      ],
      [],
      "default"
    );
  } catch {
    // Non-fatal
  }
}
