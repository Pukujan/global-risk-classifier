import fs from "node:fs";
import path from "node:path";
import dotenv from "dotenv";
import { octoClient, getOctoConfig } from "../server/octoClient.js";

dotenv.config();

const VERTEX_TYPES = [
  "LegalInstrument",
  "Jurisdiction",
  "CertificationStandard",
  "AppSession",
  "AppMessage",
  "AppResearchRun",
  "AppReviewItem",
  "AppBiEvent",
  "AppCertificate",
] as const;

async function main(): Promise<void> {
  const cfg = getOctoConfig();
  if (!cfg.apiKey || !cfg.workspaceId) {
    throw new Error("OCTO_API_KEY and OCTO_WORKSPACE_ID are required for read-only backup.");
  }

  const stamp = new Date().toISOString().replace(/[-:]/g, "").replace(/\..+$/, "").replace("T", "-");
  const outDir = path.join(process.cwd(), "docs", "visual-checks", `octodb-backup-${stamp}`);
  fs.mkdirSync(outDir, { recursive: true });

  const graph: Record<string, unknown[]> = {};
  const graphErrors: Record<string, string> = {};
  for (const type of VERTEX_TYPES) {
    const res = await octoClient.queryGraph(`SELECT FROM ${type} LIMIT 2000`, "sql", "default");
    if (res.ok) {
      graph[type] = res.rows;
    } else {
      graph[type] = [];
      graphErrors[type] = res.error ?? "query_failed";
    }
  }

  const claimsRes = await octoClient.claimsAsOf(new Date().toISOString());
  const files = await octoClient.listFiles().catch(() => []);

  let datasets: Record<string, unknown> = {};
  for (const slug of ["grc-regulatory-inventory", "grc-feed-observations"]) {
    try {
      datasets[slug] = await octoClient.analytics(`datasets/${slug}/snapshots`);
    } catch (err) {
      datasets[slug] = { error: err instanceof Error ? err.message : String(err) };
    }
  }

  fs.writeFileSync(path.join(outDir, "graph.json"), JSON.stringify({ graph, graphErrors }, null, 2));
  fs.writeFileSync(path.join(outDir, "epistemic.json"), JSON.stringify(claimsRes, null, 2));
  fs.writeFileSync(path.join(outDir, "files.json"), JSON.stringify(files, null, 2));
  fs.writeFileSync(path.join(outDir, "datasets.json"), JSON.stringify(datasets, null, 2));

  const counts = Object.fromEntries(
    Object.entries(graph).map(([k, v]) => [k, Array.isArray(v) ? v.length : 0])
  );
  const summary = {
    backedUpAt: new Date().toISOString(),
    workspaceId: cfg.workspaceId,
    graphCounts: counts,
    epistemicClaimsCount: claimsRes.claims.length,
    filesCount: files.length,
    datasets,
  };
  fs.writeFileSync(path.join(outDir, "summary.json"), JSON.stringify(summary, null, 2));

  if ((counts.LegalInstrument ?? 0) === 0 && claimsRes.claims.length === 0) {
    throw new Error(`Backup verification failed: both LegalInstrument and epistemic claims are 0 in ${outDir}`);
  }

  console.log(JSON.stringify({ ok: true, outDir, summary }, null, 2));
}

main().catch((err) => {
  console.error("[backup-octodb] FAILED:", err);
  process.exit(1);
});
