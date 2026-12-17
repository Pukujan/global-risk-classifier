import { octoClient } from "../server/octoClient.js";
import { prepareObservationBatch, publishObservations, verifyObservationJob } from "../server/riskAnalytics.js";

// Read only public reference metadata. Chat text, uploaded documents and review records are excluded.
const graph = await octoClient.queryGraph<{
  key: string; jurisdictionId: string; perspective: string; kind: string; sourceUrl: string;
}>("SELECT key,jurisdictionId,perspective,kind,sourceUrl FROM LegalInstrument LIMIT 1000");
const count = await octoClient.queryGraph<{ c: number }>("SELECT count(*) AS c FROM LegalInstrument");
if (!graph.ok || !count.ok || Number(count.rows[0]?.c) !== graph.rows.length) {
  throw new Error("Regulatory inventory incomplete, publication cancelled");
}
const rows = graph.rows.filter(r => r.perspective === "policy_owner" && !r.key.startsWith("preview-"))
  .map(r => ({
    record_id: r.key, source_kind: r.kind, jurisdiction: r.jurisdictionId, source_url: r.sourceUrl,
    payload: JSON.stringify({ perspective: r.perspective }),
  }));
const dataset = "grc-regulatory-inventory";
const args = process.argv.slice(2);
if (args[0] === "--verify-job" && args.length === 2) {
  console.log(await verifyObservationJob(octoClient, dataset, rows, args[1]));
} else if (args[0] === "--publish" && args.length === 1) {
  console.log(await publishObservations(octoClient, dataset, rows));
} else if (args.length) {
  throw new Error("Usage: [--publish | --verify-job JOB_ID]");
} else {
  const batch = prepareObservationBatch(dataset, rows);
  console.log({ dryRun: true, dataset, rows: rows.length, hash: batch.provenance.sha256 });
}
