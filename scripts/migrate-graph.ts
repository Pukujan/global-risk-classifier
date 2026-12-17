// Run with node --import tsx scripts/migrate-graph.ts [--apply|--verify].
// Keep application writes paused. The default only validates the graph.
// No graph changes, SQL overwrites or deletes. Interrupted inserts can be retried.
import { isDeepStrictEqual } from "node:util";
import { pathToFileURL } from "node:url";
import { octoClient, type OctoClient } from "../server/octoClient.js";
import { ensurePostgresSchema } from "../server/schema.js";

const workspace = "ec50ef92-48a7-4d0e-92c2-3f382e4613fd";
const collections = [
  ["AppSession", "chat_sessions", "title mode selectedProductJson factsJson selectedLocationsJson createdAt updatedAt"],
  ["AppMessage", "chat_messages", "sessionId role kind content payloadJson createdAt"],
  ["AppCertificate", "seller_certificates", "sessionId standard modelNumber issuer filename verified createdAt"],
  ["AppResearchRun", "research_runs", "sessionId productJson factsJson resultsJson asOfDate createdAt"],
  ["AppReviewItem", "review_queue", "itemType jurisdictionId title payloadJson status reviewerRole decisionNote createdAt resolvedAt"],
  ["AppBiEvent", "bi_events", "eventType sessionId jurisdictionId productId outcome metadataJson createdAt"],
] as const;
type Collection = typeof collections[number];
type Row = Record<string, unknown>;
type Snapshot = Map<string, Row>;
const pageSize = 100;

function required(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

function timestamp(value: unknown): string {
  required(typeof value === "string" && Number.isFinite(Date.parse(value)), "Invalid timestamp");
  return new Date(value).toISOString();
}

function convert([vertex, table, fields]: Collection, source: Row): Row {
  const row: Row = { id: source.key };
  const keys = fields.split(" ");
  for (const key of Object.keys(source)) {
    required(key.startsWith("@") || key === "key" || keys.includes(key), vertex + " has an unmapped field");
  }
  for (const key of keys) {
    const column = key.replace(/[A-Z]/g, c => "_" + c.toLowerCase());
    const value = source[key];
    const optional = (table === "chat_messages" && key === "payloadJson")
      || (table === "review_queue" && ["reviewerRole", "decisionNote", "resolvedAt"].includes(key))
      || (table === "bi_events" && ["sessionId", "jurisdictionId", "productId"].includes(key))
      || key === "selectedProductJson";
    if (optional && (value == null || value === "")) {
      row[column] = null;
      continue;
    }
    required(value != null, table + " missing " + key);
    if (key.endsWith("Json")) {
      required(typeof value === "string", table + " invalid " + key);
      try { row[column] = JSON.parse(value); }
      catch { throw new Error(table + " malformed " + key); }
    } else {
      row[column] = key.endsWith("At") ? timestamp(value) : value;
    }
  }
  if (table === "research_runs") {
    required(Array.isArray(row.results_json), "Invalid research results");
    row.locations_json = row.results_json.map(report => {
      required(typeof report?.jurisdictionId === "string", "Missing report jurisdiction");
      return report.jurisdictionId;
    });
    row.status = "completed"; // Same semantics as saveResearchRun in server/storage.ts.
  }
  return row;
}

async function snapshot(client: OctoClient, spec: Collection, graph: boolean): Promise<Snapshot> {
  const [vertex, table] = spec;
  const name = graph ? vertex : table;
  const query = (sql: string) => graph ? client.queryGraph<Row>(sql) : client.querySql<Row>(sql);
  const count = await query("SELECT count(*) AS n FROM " + name);
  required(count.ok && count.rows[0]?.n != null, "Cannot count " + name);
  const total = Number(count.rows[0].n);
  required(Number.isSafeInteger(total) && total >= 0, "Invalid count for " + name);
  const result: Snapshot = new Map();
  for (let i = 0; i < total; i += pageSize) {
    const page = await query(graph
      ? `SELECT FROM ${vertex} ORDER BY key SKIP ${i} LIMIT ${pageSize}`
      : `SELECT * FROM ${table} ORDER BY id LIMIT ${pageSize} OFFSET ${i}`);
    required(page.ok && page.rows.length === Math.min(pageSize, total - i), "Incomplete page for " + name);
    for (const source of page.rows) {
      const row = graph ? convert(spec, source) : source;
      if (!graph) {
        for (const key of ["created_at", "updated_at", "resolved_at"]) {
          if (row[key] != null) row[key] = timestamp(row[key]);
        }
      }
      required(typeof row.id === "string" && row.id && !result.has(row.id), "Missing or duplicate ID in " + name);
      result.set(row.id, row);
    }
  }
  return result;
}

export function missingRows(table: string, source: Snapshot, target: Snapshot) {
  for (const [id, row] of target) {
    required(source.has(id), table + " contains extra SQL records. Stopped without deleting them.");
    required(isDeepStrictEqual(row, source.get(id)), table + " has conflicting values. Stopped without overwriting.");
  }
  return [...source.values()].filter(row => !target.has(row.id as string));
}

export async function migrate(client: OctoClient, mode: "--apply" | "--verify" | "--dry-run") {
  required(client.workspaceId === workspace, "Unexpected Octo workspace");
  const read = (graph: boolean) => Promise.all(collections.map(spec => snapshot(client, spec, graph)));
  const source = await read(true);
  required(source.some(rows => rows.size > 0), "Empty graph");
  console.table(collections.map(([, table], i) => ({
    table, count: source[i].size,
    unmatchedSessions: [...source[i].values()].filter(r =>
      typeof r.session_id === "string" && !source[0].has(r.session_id)).length,
  })));
  if (mode === "--dry-run") return;
  if (mode === "--apply") {
    required(process.env.OCTO_WORKSPACE_ID === workspace, "Set explicit OCTO_WORKSPACE_ID for migration");
    required(await ensurePostgresSchema(client), "SQL workspace unavailable");
    const target = await read(false);
    const batches = collections.map(([, table], i) => missingRows(table, source[i], target[i]));
    for (const [i, [, table]] of collections.entries()) {
      const rows = batches[i];
      for (let j = 0; j < rows.length; j += 20) {
        const columns = Object.keys(rows[j]).join(", ");
        const insert = await client.querySql(
          `INSERT INTO ${table} (${columns}) SELECT ${columns} FROM jsonb_populate_recordset(NULL::${table}, $1::jsonb)
           ON CONFLICT (id) DO NOTHING`, [JSON.stringify(rows.slice(j, j + 20))]);
        required(insert.ok, "Insert failed for " + table + ". Verify before retrying.");
      }
    }
  }
  const target = await read(false);
  const current = await read(true);
  for (const [i, [, table]] of collections.entries()) {
    required(isDeepStrictEqual(source[i], current[i]), "Concurrent graph changes in " + table);
    required(missingRows(table, current[i], target[i]).length === 0, "Missing SQL records in " + table);
  }
  console.log("All six collections match by ID and field values.");
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const mode = process.argv[2] ?? "--dry-run";
  required(process.argv.length <= 3 && ["--dry-run", "--apply", "--verify"].includes(mode), "Unexpected arguments");
  await migrate(octoClient, mode as Parameters<typeof migrate>[1]);
}
