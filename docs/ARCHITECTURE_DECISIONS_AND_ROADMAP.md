# Durable Architecture Decisions, Cost Strategy & Engineering Roadmap

**Status:** Durable Cross-Agent Decision Record (synthesized from independent audit & planning review on `2026-12-12`)  
**Companion Specs:** `AGENTS.md`, `docs/DATA_QUALITY_HANDOFF_PACK.md`, `docs/PROPER_DATA_SPEC.md`

---

## 1. Core Architectural Principles (Agreed Across Reviews)

### 1.1 Assign Each OctoDB Store One Clear Responsibility (Decoupled Resilience)
Do **not** require all databases to succeed synchronously on every read or every record type. A transient semantic-search outage must never invalidate an otherwise verified structured tariff or sanctions lookup.

| Store / Tier | Responsibility | What Belongs Here | What Does NOT Belong Here |
| --- | --- | --- | --- |
| **Cloudflare R2 (Cold)** | Original evidence & reproducibility | Compressed authoritative raw snapshots (PDF/XML/JSON/CSV), SHA-256 content-addressed | Duplicate pages, raw HTML navigation/ads, anti-bot walls |
| **DuckLake / Parquet + Zstd (Warm)** | Versioned historical & analytical datasets | Full bulk sanctions lists, full tariff schedules, Chapter 99 overlays, daily corridor time-series, historical snapshots | Unfiltered web scrapes |
| **PostgreSQL (Hot — once provisioned)** | Operational app state & materialized serving | Sessions, messages, research runs, review queue, BI events, materialized Gold lookup tables | Multi-GB raw historical blobs |
| **ArcadeDB (Graph)** | Entity relationships & causal dependencies | Jurisdictions, legal instruments, products, components, suppliers, verified `OWNS_STAKE` edges, causal impact paths | Bulk flat lookup tables |
| **Qdrant (Selective Semantic)** | Semantic discovery & legal text retrieval | Approved statutes, regulatory interpretations, structured research reports | Tariff percentages, currency rates, registration numbers, raw HTML |
| **Epistemic Ledger** | Provenance, claims, beliefs & bitemporal validity | Source citations, effective/expiration dates, verification verdicts, audit trail | Ephemeral UI state |

### 1.2 Three-Tier Epistemic Separation (Don't Bottleneck Research)
Keep autonomous AI research moving without ever contaminating authoritative compliance decisions:
1. **Verified Evidence:** Authenticated, validated official government data (bulk feeds, structured statutory APIs).
2. **AI Research (`unverifiedResearchLeads`):** Useful live discoveries displayed with explicit qualification and provenance — never silently merged into active policy rules.
3. **Approved Policy (`activeRules`):** Reviewed rules authorized to drive definitive compliance verdicts (`livePolicyRules ⊆ approvedHistory`, enforcing `formal/policy_lifecycle.qnt`).

### 1.3 Separate Risk From Confidence (Evidence-Backed Answers)
Every assessment must expose **two independent axes** plus an explicit **Unknown** state:
- **Risk level:** High / Medium / Low / **Unknown**
- **Evidence confidence & coverage:** High / Partial / Low / **Insufficient Evidence**
- Never collapse missing data into a favorable clearance (`verified_clear` requires verified full coverage).
- Completeness is measured by **more than row count alone**: source publication version, expected geographic & program coverage, last successful sync, rejected/quarantined counts, SHA-256 checksums / ETag watermarks, and effective/expiration windows.

### 1.4 Budget-First Hybrid ETL + ELT Strategy
Operate leanly on existing OctoDB + LiteLLM infrastructure (no Airflow, Spark, Kafka, Snowflake, or Kubernetes):
- **Filter before storing or embedding:** Stream-extract, strip boilerplate/bot walls, deduplicate by SHA-256 content hash, and use incremental updates (`ETag` / `Last-Modified` / delta snapshots) before writing to Parquet, Qdrant, or calling LLMs.
- **Selective vector embeddings:** Only embed legal/regulatory text that genuinely needs semantic search; use quantization where supported in Qdrant.
- **Computational hierarchy for AI routing:** Use deterministic code/SQL/Rust for dates, tariffs, exact IDs, and hashing; fuzzy/IDF matching for names; lightweight models for classification; strong reasoning models only for complex legal interpretation and research planning; cache validated answers by content hash.
- **Re-use OctoDB as the shared data platform** so future projects (visual coding environment, VR research lab, other AI apps) share the same storage, compression, and cost-tracking layer.

---

## 2. Cross-Repo Infrastructure State (OctoDB PostgreSQL Cutover)

Track carefully before running any app-storage switch:
- **Workspace:** `geopolicy-checker` (`ec50ef92-48a7-4d0e-92c2-3f382e4613fd`)
- **Known OctoDB root cause:** PostgreSQL `template1` collation version mismatch (`2.36` vs `2.41`) broke default DB creation after role creation.
- **Current safety pin:** Global Risk Classifier `.env` is pinned to `OCTO_APP_STORAGE=graph` so all `649` existing app records (`51` sessions, `188` messages, `82` research runs, `1` certificate, `32` review items, `295` BI events — backed up privately) remain intact and readable.
- **Migration sequence (only after OctoDB PostgreSQL provisioning & registration are verified healthy):**
  1. Verify `SELECT 1` via Octo workspace SQL API and fix Octo's provisioning/cleanup/idempotency in `/Users/pujanbajracharya/development/octo-db`.
  2. Run `scripts/migrate-graph.ts` (dry-run → `--apply` → `--verify`) to reconcile all `649` records.
  3. Switch `OCTO_APP_STORAGE=postgres`, restart backends, verify saved chats & `/api/health`, keeping original graph records intact as fallback.
- **Already working independently of PostgreSQL:** OctoDB's native DuckLake / Parquet + Zstd analytics endpoint (`server/riskAnalytics.ts`), verified on `27` policy-owner regulatory inventory records.

---

## 3. Unified Phased Engineering Roadmap

### Phase 1 — Protect Existing Data & Fix Integrity Defects (Immediate)
- Complete read-only OctoDB backup snapshot (`ArcadeDB`, `Qdrant`, `Epistemic`, `R2` metadata).
- Write failing-first Red Tests (`R1–R7`) covering temporal windows, false `verified_clear`, off-topic/CAPTCHA quarantine, Quint invariant 1 (`livePolicyRules ⊆ approvedHistory`), failed write handling, admin auth, and real graph causal paths.
- Quarantine contaminated records (2021 EPA HFC, 2008 DHS US-VISIT, EU CAPTCHA snapshot, `7` `preview-*` rows).
- Gate hardcoded starter caches strictly behind `NODE_ENV === "test"` and enforce evidence-backed verdict types (`verified_clear` vs `duty_applicable` vs `unverified_coverage`).

### Phase 2 — Verification & Reliability Harness
- Expand static AST guardrails (`5 → 9` rules) to block swallowed DB writes, hardcoded serving caches, unverified clearances, and unauthenticated admin mutations.
- Add deterministic clock/date fixtures, adversarial ingestion fixtures, `tests/quint-conformance.test.ts` (binding TypeScript transitions to `formal/policy_lifecycle.qnt`), blind holdout evaluations, StrykerJS mutation testing on core risk/pipeline modules, and `npm run check:data` reconciliation.
- Note on formal verification limits: Quint simulations and bounded checks verify our *logic and invariants* within modeled bounds; upstream dataset accuracy still requires manifest checks, provenance, and continuous data profiling.

### Phase 3 — Authoritative Bulk Feeds & Data Intelligence Layer
- Replace 3-query sample fetchers with the verified feeds in `docs/PROPER_DATA_SPEC.md`:
  - **Sanctions:** Trade.gov CSL bulk CSV/JSON + EU FSF CSV/XML v1.1 + UK FCDO XML (replacing retired OFSI blob) + DHS UFLPA direct parse, using IDF-weighted token Jaccard + Jaro-Winkler entity resolution.
  - **Tariffs:** Full USITC HTS JSON (`35,819` rows) with indent inheritance + Chapter 99 overlay index + HS6 `[min, max]` ranges + UK Trade Tariff API v2.
  - **Corridors:** MARAD MSCI / UKMTO / canal advisories + circuit-breaker GDELT 7d-vs-90d Z-score + gated IMF PortWatch ArcGIS daily chokepoint counts.
  - **Statutes:** Federal Register v1 + EUR-Lex CELLAR direct REST (bypassing WAF) + UK Legislation Atom/XML + CPSC Recalls + Japan e-Gov v2 behind the WAP quarantine gate.
- Publish versioned Zstd Parquet batches into OctoDB DuckLake with `DatasetManifest` health profiling (completeness, freshness, duplicates, rejected rows, checksums).

### Phase 4 — Performance, Graph Analytics & Decision Intelligence
- **Speed & cost optimization:** Query planner (cached verified answers → parallel local retrieval → targeted live research only for missing gaps), incremental dependency-based recalculation, LiteLLM model routing with latency/token benchmarks, and performance budgets (`<100ms` tariff lookup, `<200ms` supplier screen, `<300ms` graph traversal, `<1s` local risk calc, `60 FPS` desktop / `72–90 FPS` VR).
- **Computational intelligence:** Real ArcadeDB / graph algorithms (betweenness centrality, min-cut bottlenecks, dependency propagation), data lineage + historical replay engine, sensitivity analysis, and multi-objective scenario optimization (cost vs. transit vs. risk constraints — with a small optional Python analytics service for OR-Tools / SciPy / Splink / Pandera where justified).

### Phase 5 — Autonomous Research Loop & Spatial Laboratory
- Value-of-information research planner that identifies which missing evidence reduces uncertainty most, retrieves and validates it, cross-checks conflicting claims with an independent evaluator, and updates API, MCP, chat, and VR laboratory views from the same evidence-backed assessment engine.

## 4. Live global research and forecasting

**Design target for phases 3–5.** Support research across **40 million+ documents** while keeping routine processing proportional to what changed. For example, when a regulator amends one rule, identify the affected products and routes, show the changed wording and reassess only the conclusions that depend on it.

### Phase 3 — Choose the processing path by source

| Source or task | Processing approach |
| --- | --- |
| Stable feeds such as tariff tables | Use ETL to validate, normalize and deduplicate changed records before loading lookup tables. Preserve source versions for audit. |
| Changing formats, regulatory PDFs and event archives | Use ELT to store unique source snapshots first. Extract and revise facts as schemas or models evolve, keeping publication, effective and first-seen dates separate. |
| Large volumes of new text | Use lightweight machine learning to classify changes by topic, product and jurisdiction. Track missed relevant changes on reviewed samples. |

### Phase 4 — Retrieve evidence for each question

Use SQL for exact values and the graph for dependencies. For questions about meaning, use retrieval-augmented generation (RAG) over relevant passages. Combine keyword search with selective embeddings, filter by jurisdiction and date, then rank the evidence. Context engineering means giving the model the relevant excerpts, source links, dates, conflicts and gaps within a fixed token budget.

Benchmark selective indexing against embedding every passage on the same representative sample. Compare evidence recall, update lag, index size, 95th-percentile query time and cost per supported answer before scaling up.

### Phase 5 — Test forecasts against history

Start with a measurable question such as whether a shipping corridor will experience a disruption in the next 30 days. Replay historical data using only evidence available at each prediction date. Compare machine learning forecasts with the historical disruption rate and check whether predicted probabilities match observed outcomes. Keep forecasts separate from verified facts and approved compliance decisions.
