import { OctoClient } from "./octoClient.js";

const POSTGRES_DDL = `
CREATE TABLE IF NOT EXISTS chat_sessions (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  mode TEXT NOT NULL DEFAULT 'guest',
  selected_product_json JSONB,
  facts_json JSONB NOT NULL,
  selected_locations_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS chat_messages (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL,
  role TEXT NOT NULL,
  kind TEXT NOT NULL,
  content TEXT NOT NULL,
  payload_json JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS seller_certificates (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL,
  standard TEXT NOT NULL,
  model_number TEXT NOT NULL,
  issuer TEXT NOT NULL,
  filename TEXT NOT NULL,
  verified BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS research_runs (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL,
  product_json JSONB NOT NULL,
  facts_json JSONB,
  locations_json JSONB NOT NULL,
  as_of_date TEXT NOT NULL,
  status TEXT NOT NULL,
  results_json JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE research_runs ADD COLUMN IF NOT EXISTS facts_json JSONB;

CREATE TABLE IF NOT EXISTS review_queue (
  id TEXT PRIMARY KEY,
  item_type TEXT NOT NULL,
  jurisdiction_id TEXT NOT NULL,
  title TEXT NOT NULL,
  payload_json JSONB NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  reviewer_role TEXT,
  decision_note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  resolved_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS bi_events (
  id TEXT PRIMARY KEY,
  event_type TEXT NOT NULL,
  session_id TEXT,
  jurisdiction_id TEXT,
  product_id TEXT,
  outcome TEXT NOT NULL,
  metadata_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
`;

export async function ensurePostgresSchema(client: OctoClient): Promise<boolean> {
  const probe = await client.querySql("SELECT 1 AS ok");
  if (!probe.ok) {
    return false;
  }
  const statements = POSTGRES_DDL.split(";")
    .map((s) => s.trim())
    .filter(Boolean);
  for (const stmt of statements) {
    const res = await client.querySql(stmt);
    if (!res.ok) {
      throw new Error(`Failed migrating OctoDB Postgres schema: ${res.error}`);
    }
  }
  return true;
}
