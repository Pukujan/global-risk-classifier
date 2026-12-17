import dotenv from "dotenv";
import { octoClient, getOctoConfig } from "../server/octoClient.js";

dotenv.config();

async function main(): Promise<void> {
  const cfg = getOctoConfig();
  if (!cfg.apiKey || !cfg.workspaceId) {
    throw new Error("OCTO_API_KEY and OCTO_WORKSPACE_ID are required for check:data.");
  }

  const graphRes = await octoClient.queryGraph<Record<string, unknown>>(
    "SELECT FROM LegalInstrument LIMIT 1000",
    "sql",
    "default"
  );
  if (!graphRes.ok) {
    throw new Error(`ArcadeDB LegalInstrument query failed: ${graphRes.error ?? "unknown"}`);
  }

  const contaminatedActive: Array<{ key: string; reason: string }> = [];
  let quarantinedCount = 0;
  let activePolicyOwnerCount = 0;

  for (const row of graphRes.rows) {
    const key = String(row.key ?? "");
    const title = String(row.title ?? "");
    const summary = String(row.summary ?? "");
    const statusText = String(row.statusText ?? "");
    const isQuarantined = row.quarantined === true || statusText.toLowerCase() === "quarantined";

    if (isQuarantined) {
      quarantinedCount += 1;
      continue;
    }

    if (row.perspective === "policy_owner") {
      activePolicyOwnerCount += 1;
    }

    const hay = `${title}\n${summary}`.toLowerCase();
    if (key.startsWith("preview-") || statusText.toLowerCase().includes("unreviewed research preview")) {
      contaminatedActive.push({ key, reason: "unquarantined_preview_row" });
    } else if (
      hay.includes("verify that you're not a robot") ||
      hay.includes("verify that you’re not a robot") ||
      hay.includes("javascript is disabled") ||
      hay.includes("select your language official eu languages")
    ) {
      contaminatedActive.push({ key, reason: "unquarantined_bot_wall_or_nav_chrome" });
    } else if (hay.includes("hydrofluorocarbon") || hay.includes("us-visit")) {
      contaminatedActive.push({ key, reason: "unquarantined_off_topic_rule" });
    }
  }

  const claimsRes = await octoClient.claimsAsOf(new Date().toISOString());
  let snapshotsCount = 0;
  try {
    const snapRes = await octoClient.analytics<{ snapshots?: unknown[] }>(
      "datasets/grc-regulatory-inventory/snapshots"
    );
    snapshotsCount = Array.isArray(snapRes.snapshots) ? snapRes.snapshots.length : 0;
  } catch {
    snapshotsCount = 0;
  }

  const summary = {
    workspaceId: cfg.workspaceId,
    legalInstrumentsTotal: graphRes.rows.length,
    activePolicyOwnerCount,
    quarantinedCount,
    contaminatedActive,
    epistemicClaimsCount: claimsRes.claims.length,
    regulatorySnapshotsCount: snapshotsCount,
  };

  console.log(JSON.stringify(summary, null, 2));

  if (contaminatedActive.length > 0) {
    console.error("[check:data] FAILED: unquarantined contaminated records found.");
    process.exit(1);
  }
  if (activePolicyOwnerCount < 27) {
    console.error("[check:data] FAILED: expected at least 27 active policy_owner records.");
    process.exit(1);
  }
  console.log("[check:data] PASS — Live OctoDB reconciled with 0 active contaminated records.");
}

main().catch((err) => {
  console.error("[check:data] FAILED:", err);
  process.exit(1);
});
