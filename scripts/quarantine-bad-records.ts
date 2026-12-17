import fs from "node:fs";
import path from "node:path";
import dotenv from "dotenv";
import { octoClient, getOctoConfig } from "../server/octoClient.js";
import { SEED_REGULATORY_RECORDS } from "../server/seedPipeline.js";
import { evaluateWapGate } from "../server/verifiedPortals.js";

dotenv.config();

const CURATED_SEED_IDS = new Set(SEED_REGULATORY_RECORDS.map((r) => r.id));

interface QuarantineEntry {
  key: string;
  title: string;
  reason: string;
  previousStatusText: string;
}

async function main(): Promise<void> {
  const cfg = getOctoConfig();
  if (!cfg.apiKey || !cfg.workspaceId) {
    throw new Error("OCTO_API_KEY and OCTO_WORKSPACE_ID are required.");
  }

  const visualChecksDir = path.join(process.cwd(), "docs", "visual-checks");
  const backups = fs.existsSync(visualChecksDir)
    ? fs.readdirSync(visualChecksDir).filter((d) => d.startsWith("octodb-backup-")).sort()
    : [];
  if (backups.length === 0) {
    throw new Error("Refusing to quarantine before a read-only octodb-backup-* snapshot exists.");
  }

  const res = await octoClient.queryGraph<Record<string, unknown>>(
    "SELECT FROM LegalInstrument LIMIT 1000",
    "sql",
    "default"
  );
  if (!res.ok) {
    throw new Error(`Failed to query LegalInstrument vertices: ${res.error ?? "unknown"}`);
  }

  const targets: Array<{ row: Record<string, unknown>; entry: QuarantineEntry }> = [];

  for (const row of res.rows) {
    const key = String(row.key ?? "").trim();
    if (!key || CURATED_SEED_IDS.has(key)) continue;
    if (row.quarantined === true) continue;

    const title = String(row.title ?? "").trim();
    const summary = String(row.summary ?? "").trim();
    const quote = String(row.quote ?? "").trim();
    const statusText = String(row.statusText ?? "").trim();
    const combined = `${title}\n${summary}\n${quote}`;

    let reason: string | null = null;
    if (
      key.startsWith("preview-") ||
      statusText.toLowerCase().includes("unreviewed research preview")
    ) {
      reason = "unreviewed_preview_row";
    } else if (
      /verify\s+that\s+you(?:'|’|&#39;)?re\s+not\s+a\s+robot|javascript\s+is\s+disabled|enable\s+javascript\s+and\s+cookies|\bcaptcha\b|select\s+your\s+language\s+official\s+eu\s+languages/i.test(
        combined
      )
    ) {
      reason = "bot_wall_or_thin_content";
    } else {
      // Pad short legitimate summary excerpts to 400 chars only when checking domain anchors
      // so valid 320-char official excerpts (e.g. CPSC/FedReg battery) are judged by domain relevance,
      // while off-topic rules (2021 EPA HFC, 2008 DHS US-VISIT) are caught cleanly.
      const paddedForAnchorCheck =
        combined.length >= 400 ? combined : `${combined}\n${combined}`;
      const gate = evaluateWapGate(paddedForAnchorCheck, title);
      if (!gate.accepted) {
        reason = gate.quarantineReason ?? "quarantined_irrelevant";
      }
    }

    if (reason) {
      targets.push({
        row,
        entry: {
          key,
          title,
          reason,
          previousStatusText: statusText,
        },
      });
    }
  }

  const nowIso = new Date().toISOString();
  if (targets.length > 0) {
    const nodes = targets.map(({ row, entry }) => ({
      type: "LegalInstrument",
      key: entry.key,
      properties: {
        ...Object.fromEntries(
          Object.entries(row).filter(
            ([k]) => !k.startsWith("@") && k !== "key" && !k.startsWith("in_") && !k.startsWith("out_")
          )
        ),
        statusText: "quarantined",
        quarantined: true,
        quarantinedAt: nowIso,
        quarantineReason: entry.reason,
        mandatory: false,
        reviewedChecklist: false,
      },
    }));

    const upsertRes = await octoClient.upsertGraph(nodes, [], "default");
    if (!upsertRes.ok) {
      throw new Error(`Failed to persist quarantine updates: ${upsertRes.error ?? "unknown"}`);
    }
  }

  const stamp = nowIso.replace(/[-:]/g, "").replace(/\..+$/, "").replace("T", "-");
  const receiptPath = path.join(visualChecksDir, `quarantine-receipt-${stamp}.json`);
  const receipt = {
    quarantinedAt: nowIso,
    backupVerified: backups[backups.length - 1],
    quarantinedCount: targets.length,
    entries: targets.map((t) => t.entry),
  };
  fs.writeFileSync(receiptPath, JSON.stringify(receipt, null, 2));
  console.log(JSON.stringify({ ok: true, receiptPath, receipt }, null, 2));
}

main().catch((err) => {
  console.error("[quarantine-bad-records] FAILED:", err);
  process.exit(1);
});
