# System Design Document (SDD): Global Risk Classifier

**Architecture Principle:** Single Data Layer on **OctoDB** (`https://octodb.design-bakery.com`, workspace `geopolicy-checker`, id `ec50ef92-48a7-4d0e-92c2-3f382e4613fd`).  
Per the OctoDB adopter policy, no secondary SQLite, Redis, or external triple-store database is deployed alongside OctoDB.

---

## 1. High-Level System Architecture

```mermaid
flowchart TD
    UI["Three-Panel React UI (Sessions · Chat · Interactive Map)"] --> API["Express API + SSE Server"]
    API --> ORCH["Role 1: Orchestrator (OctoDB Graph + RAG + Ledger + Live TinyFish)"]
    ORCH --> RULES["Role 2: Deterministic Rules + Jev Decision Checker"]
    RULES --> SUM["Role 3: OpenRouter Chat Summarizer"]
    RULES --> OBS["Role 4: Phoenix Eval Annotations + BI Events"]

    ORCH <--> OCTO["OctoDB Workspace (geopolicy-checker)"]
    ORCH -- "Vault Proxy (tinyfish_api)" --> TF["TinyFish Web Research API"]
    RULES -- "Vault Proxy (openrouter-jev)" --> JEV["OpenRouter Jev Decisions API"]
    SUM -- "Vault Proxy (OPENROUTER_API_KEY)" --> LLM["OpenRouter Chat Completions"]
    OBS --> OCTO
```

---

## 2. OctoDB Single-Data-Layer Mapping

### 2.1 Dual-Mode Workspace State Adapter (`server/storage.ts`)
At startup, the backend probes `POST /api/workspaces/:id/query` (`SELECT 1`):
- **Mode A (`octo-postgres`)**: When the workspace's dedicated PostgreSQL 16 database is provisioned, `server/schema.ts` creates and uses relational tables (`chat_sessions`, `chat_messages`, `seller_certificates`, `research_runs`, `review_queue`, `bi_events`).
- **Mode B (`octo-graph`)**: When `POST /api/workspaces/:id/query` returns `DATABASE_NOT_PROVISIONED` (and respecting the workspace-scoped key boundary that does not provision databases), the adapter transparently persists those exact 6 collections in **OctoDB's ArcadeDB `default` namespace** via `POST /api/graph/upsert` and queries them via `POST /api/graph/query` (ArcadeDB SQL).
- `GET /api/health` reports the active `storageBackend` (`octo-postgres` or `octo-graph`).

### 2.2 All OctoDB Surfaces Used
| OctoDB Surface | Endpoints Used | Purpose in Global Risk Classifier |
| --- | --- | --- |
| **Entity Graph (`default` + `ledger`)** | `POST /api/graph/upsert`, `POST /api/graph/query`, `POST /api/graph/project` | Jurisdiction containment (`nyc -> nys -> us`, `nj -> us`, `de -> eu`, `cn`), product-to-component-to-standard links, and app-state vertices when in `octo-graph` mode. |
| **Bitemporal Epistemic Ledger** | `POST /api/epistemic/record`, `GET /api/epistemic/claims-as-of`, `GET /api/epistemic/belief-as-of` | Stores `entity`, `perspective` (`policy_owner` vs `ai_research`), `evidence` (URL + quote + locator), `claim` (with `validFrom`/`validTo` and `supersedesClaimId`), `belief`, and `claim_evidence`. |
| **Hybrid Search Library (RAG)** | `POST /api/rag/documents`, `POST /api/rag/query`, `POST /api/rag/links` | Stores cleaned regulatory passages and links related instruments (e.g., NYC municipal notices ↔ NY State § 495-a). Gracefully indexes `RegulatoryDoc` vertices in ArcadeDB if `503 EMBEDDING_PROVIDER_NOT_CONFIGURED` occurs. |
| **File Storage** | `POST /api/files/upload`, `GET /api/files` | Stores raw regulatory snapshots and seller-uploaded certificates. |
| **Phoenix Tracing & Evals** | `POST /api/workspaces/:id/otel/v1/span_annotations`, `GET /api/workspaces/:id/otel/read/*` | Records research evaluation scores, confidence ratings, and holdout test annotations into the workspace's isolated Phoenix project. |
| **Vault Credential Relay** | `POST /api/vault/open/lease`, `ANY /api/vault/proxy` | Leases short-lived `octo_tmp_...` working keys from `OCTO_VAULT_GRANT` so application code never holds raw third-party API secrets. |

---

## 3. Vault Relay Configuration (Zero Raw Vendor Secrets)

All external vendor calls go through OctoDB's Vault Proxy:

| Vendor Role | Vault Item ID | Label | Auth Scheme | Target Endpoint |
| --- | --- | --- | --- | --- |
| **Decision Judge (Jev)** | `29f66e5b-4b07-43aa-afdd-cfbdabb0ed0a` | `openrouter-jev` | `bearer` (default) | `https://openrouter.ai/api/alpha/decisions` |
| **Chat Summarizer (LLM)** | `858690ff-b847-46c1-b0dc-8ecd6f321d94` | `OPENROUTER_API_KEY` | `bearer` (default) | `https://openrouter.ai/api/v1/chat/completions` |
| **Live Web Research** | `ced60eec-0e16-4185-876b-e43f0af2aeb1` | `tinyfish_api` | `x-api-key` (`X-API-Key`) | `https://agent.tinyfish.ai/v1/automation/run-sse` (and TinySearch/TinyFetch) |

**Resilience Guarantee:** Every external Vault-proxied call enforces strict timeouts and logs whether a live vendor response or deterministic fallback was used, ensuring interactive sessions and automated tests never crash on transient upstream outages.

---

## 4. Living Ontology Architecture (`ontology/v1.yaml` & `ontology/validator.ts`)

- **Core Schema (`ontology/v1.yaml`):** LinkML-compatible YAML defining classes (`Jurisdiction`, `Product`, `Component`, `CertificationStandard`, `LegalInstrument`, `ComplianceRequirement`, `EvidenceSource`, `CandidateConcept`) and typed relations (`PART_OF`, `CONTAINS_COMPONENT`, `REQUIRES_STANDARD`, `APPLIES_TO`, `SUPERSEDES`, `PROPOSES_AMENDMENT_TO`, `SUPPORTED_BY`).
- **Drift-Safe Validation (`ontology/validator.ts`):**
  - Validates every ingested regulatory record before it enters OctoDB.
  - Known entity types and relationships map directly to `default` graph vertices/edges and `epistemic` claims.
  - Any unrecognized concept type or regulatory requirement attribute (e.g., `digital_battery_passport` or `epr_producer_registration`) is **never** silently dropped and **never** mutates `v1.yaml` in place—it is staged as a `CandidateConcept` in the Review Queue for human approval into `v2`.

---

## 5. Four-Role Query & Risk Classification Pipeline (`server/researchEngine.ts`)

1. **Role 1 — Orchestrator (Retrieval & Live Fallback)**
   - Resolves the jurisdiction containment chain from OctoDB's Entity Graph (e.g., `nyc` → `["nyc", "nys", "us"]`).
   - Queries OctoDB Epistemic Ledger / Regulatory Docs for rules valid at `asOfDate`, separating `active_law`, `pending_bill`, and `safety_alert`.
   - Checks attached `seller_certificates` for the current session.
   - If a market is unreviewed or `refresh: true`, invokes **TinyFish** via Vault Proxy, streams live progress events over SSE to the map pins, and passes findings through `ingestRegulatoryRecord` tagged with perspective `ai_research` (never `policy_owner`).
2. **Role 2 — Deterministic Rules + Jev Decision Checker (Scoring)**
   - **Deterministic Gateways:**
     - Missing intake facts (e.g., ambiguous standalone vs. integrated battery, unknown destination) → `needs_review` + `missingFacts[]`.
     - Effective-date gate: excludes instruments where `effectiveDate > asOfDate`.
     - Pending-bill isolation: `pending_bill` entries populate `upcomingProposals[]` only and never cause `activeChecks` to fail.
     - Safety-alert independence: matching `safety_alert` entries always set `safetyEscalation: true` and `status: "safety_alert"`.
     - Certificate model matching: requires explicit `modelNumber` + `standard` match to clear a certificate requirement.
     - Readiness score: `{ passed, total }` computed **only** when `isReviewedChecklist === true`; `null` otherwise.
   - **Jev Evidence Alignment:** Sends each active claim + retrieved official passage to `openrouter-jev` via Vault Proxy (`supported`, `contradicted`, `insufficient_evidence`). Low-confidence or `insufficient_evidence` verdicts create a `review_queue` entry.
3. **Role 3 — Chat Summarizer**
   - Calls `OPENROUTER_API_KEY` via Vault Proxy with **strictly** the computed scores, verified passages, timelines, and source URLs—instructed never to invent or override numeric scores. Falls back cleanly to a deterministic templated summary if upstream LLM is unreachable.
4. **Role 4 — Observability & BI**
   - Writes structured `bi_events` (`research_run`, `certificate_attached`, `hold_cleared`, `review_decision`, `holdout_eval`) to OctoDB storage.
   - Emits span/eval annotations to OctoDB's Phoenix endpoint (`traces.ingest` / `span_annotations`).

---

## 6. Workspace Relational Schema (Used in `octo-postgres` Mode; Mirrored as Typed Vertices in `octo-graph` Mode)

- `chat_sessions (id, title, mode, selected_product_json, clarifying_facts_json, selected_locations_json, created_at, updated_at)`
- `chat_messages (id, session_id, role, kind, content, payload_json, created_at)`
- `seller_certificates (id, session_id, standard, model_number, issuer, filename, verified, created_at)`
- `research_runs (id, session_id, product_json, locations_json, as_of_date, status, results_json, created_at)`
- `review_queue (id, item_type, jurisdiction_id, title, payload_json, status, reviewer_role, decision_note, created_at, resolved_at)`
- `bi_events (id, event_type, session_id, jurisdiction_id, product_id, outcome, metadata_json, created_at)`

---

## 7. API Endpoints

- `GET /api/health` — Live OctoDB health, active storage mode (`octo-postgres` | `octo-graph`), RAG mode, and Vault lease readiness.
- `GET /api/sessions`, `POST /api/sessions`, `GET /api/sessions/:id` — Persist and reload research sessions.
- `POST /api/chat/intake` — Parse product intent, return draggable SVG product cards and clarifying questions.
- `GET /api/locations/search?q=...` — Hierarchical location search across jurisdictions.
- `POST /api/research/run` — Execute assessment (or start async SSE run) and return `runId` + results.
- `GET /api/research/stream/:runId` — Server-Sent Events streaming per-jurisdiction progress pins and final report cards.
- `POST /api/certificates` — Attach a product/battery certificate to a session and re-evaluate affected markets.
- `GET /api/review-queue`, `POST /api/review-queue/:id/decision` — View and approve/reject policy gaps and Living Ontology candidate concepts.
- `GET /api/analytics/summary` — Aggregated Business Intelligence metrics.
- `GET /api/ontology` — Current `ontology/v1.yaml` classes/relations + pending candidate concepts.
