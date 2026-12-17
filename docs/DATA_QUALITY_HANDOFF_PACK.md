# Data Quality, Pipeline Hardening & Authoritative Feed Research — Session Handoff Pack

**Generated:** `2026-12-12T22:26-05:00`  
**Repository:** `/Users/pujanbajracharya/development/global risk classifier` (`HEAD` at `9768c73` on `main`, synced with `origin/main`, plus uncommitted OctoDB storage/analytics cutover in working tree)  
**Target OctoDB Workspace:** `ec50ef92-48a7-4d0e-92c2-3f382e4613fd` (`geopolicy-checker` on `https://octodb.design-bakery.com`)  
**Release Hold Status:** **HOLD PUBLIC API RELEASE & PIPELINE EXPANSION** until all 7 data-audit findings and toy-feed replacements below are verified end-to-end.

---

## 0. Execution Environment Rules for the Next Agent (Read First)

1. **Always run in Task Mode (`⌘.`) with the `Mac Access` MCP connector enabled** (see `AGENTS.md` Section 4):
   - Node/npm live at `/Users/pujanbajracharya/.local/node/bin` (`PATH="/Users/pujanbajracharya/.local/node/bin:$PATH"`).
   - Plain-chat Connected Folders sandboxes rewrite `$HOME`, block `osxkeychain` (`-50`), cannot execute `~/.local/node/bin/node`, and block authenticated network inspection scripts (`POLICY_DECISION_DENY`).
   - Run all `npm`, `tsx`, live OctoDB verification, and `git push` commands through **Mac Access `run_command`**.
2. **Inspect & Preserve Uncommitted Cutover Work Before Editing**:
   - The working tree currently contains an **uncommitted OctoDB storage + Parquet analytics cutover** (`11` modified files + `6` new files; plus a 69-byte scratch file `scripts/check_octodb_readonly.py` that should be deleted via `rm -f scripts/check_octodb_readonly.py`):
     - **New modules:** `server/riskAnalytics.ts`, `scripts/migrate-graph.ts`, `scripts/migrate-graph.test.ts`, `scripts/publish-regulatory-inventory.ts`, `tests/riskAnalytics.test.ts`, `tests/storage-cutover.test.ts`.
     - **Key architectural breakthrough already in working tree:** OctoDB's DuckDB/Parquet analytics engine is **separate** from `/api/workspaces/:id/query` (which is the PostgreSQL OLTP endpoint that returned `DATABASE_NOT_PROVISIONED`). `server/octoClient.ts` now exposes `octoClient.analytics(...)` hitting `/api/workspaces/:id/datasets` and `/api/workspaces/:id/analytics/{specs,queries,results}`, and `server/riskAnalytics.ts` writes ZSTD-compressed Parquet via `hyparquet-writer` with pinned DuckDB snapshot read-back verification (`verifyObservationJob`).
     - `server/prefetchPipeline.ts` lines `894`, `941`, `991` were also updated in the working tree to check `if (!(await octoClient.upsertGraph(...)).ok) continue;` instead of swallowing `.catch(() => {})`.
   - **First step on takeover:** Run `git status -sb`, `git diff`, and `npm run check:guards && npm run build && npm test` via Mac Access to baseline the uncommitted cutover before making new changes.
3. **Immutable Repo Invariants**:
   - **NEVER modify `ontology/v1.yaml`** (`8` classes, `7` relations — enforced by `L3` and `M7`).
   - Preserve all `5` existing frontend/state AST guardrails in `scripts/check-state-guards.ts` (and expand them to `9` rules as specified in Section 4).

---

## 1. Verified OctoDB Baseline & All Confirmed Data-Audit Defects

An independent audit of the code, running local API (`localhost:3001`), and live OctoDB workspace (`ec50ef92-48a7-4d0e-92c2-3f382e4613fd`) established the actual workspace inventory and 7 critical/high defects — **all confirmed 100% in source code**:

### 1.1 Actual Verified Workspace Inventory (vs. Overstated Doc Claims)
- **ArcadeDB Graph:** `41` `LegalInstrument` vertices (`27` curated `policy_owner` seeds + `14` AI/live/preview rows), `22` `Jurisdiction` vertices, `21` `CertificationStandard` vertices.
- **Qdrant Hybrid RAG:** `47` documents / `97` indexed chunks in this workspace.
  - *Doc defect (`docs/DATA_API_MASTER_PLAN.md:88, 131`):* Cited `137,055` vector points, which is the shared multi-tenant `octo_chunks_v1` collection total across the whole OctoDB instance, **not** this workspace's searchable corpus.
- **Epistemic Ledger:** `73` bitemporal claims.
- **Activity & Storage:** `51` sessions, `82` research runs, `32` pending reviews, `6` stored R2 files.
- **Existing Curated Data Health:** No bulk deletion or corruption of the `27` curated `SEED_REGULATORY_RECORDS`, **but** active stores contain contaminated live rows:
  1. A **2021 EPA hydrofluorocarbon proposed rule** and a **2008 DHS US-VISIT biometric enrollment regulation**, both auto-ingested today and misclassified under `semiconductor` + `hardware` + `product_safety`.
  2. An older **EU regulatory snapshot containing an anti-bot verification page** (`"verify that you're not a robot"` / `"javascript is disabled"`) and **`7` `preview-*` (`"unreviewed research preview"`) records** — currently masked at read time by `if` filters in `server/index.ts:1049-1056` rather than quarantined out of OctoDB.

### 1.2 Code-Verified Root Causes Still Requiring Remediation

| ID | Severity | Defect | Exact File & Line Root Cause |
| --- | --- | --- | --- |
| **D1** | Critical | **Hardcoded demo rows in live serving caches** (`6` tariffs, `4` BIS entities, `3` Jan 2026 corridor events) | `server/prefetchPipeline.ts:824-854` (`initBaselineEltCaches()`) runs unconditionally at module import. Furthermore, `syncTariffsFromOfficialApis(["850760","847950","871160"])`, `syncSanctionsFromOfficialLists(["Huawei","SMIC","DJI"])`, and `syncCorridorPulse()` are **toy 3-query sample fetchers** that mutate in-memory `Map` caches *before* confirming graph/Parquet persistence. |
| **D2** | Critical | **Unknown suppliers & `<20%` tariffs receive false `verified_clear`** | `server/index.ts:3535` returns `"verified_clear"` whenever `suppliers.length > 0` and `entityHits.length === 0` against a 4-company local cache. Line `3511` returns `"verified_clear"` whenever `maxDuty < 20%`. Zero dataset-completeness check exists. |
| **D3** | Critical | **Red Sea `7d` vs `30d` bug (`Jan 10` event served in December, severity `8.2`, `-45%`, `0` citations)** | `queryCorridorPulseRollup()` (`server/prefetchPipeline.ts:773-811`) parses `windowDays` (`7` or `30`) and echoes it back **without filtering `ev.occurredAt` against `asOfDate - windowDays`**. `server/index.ts:3363` passes `[]` for `provenance` (dropping `sourceUrl`). `tests/data-model-schema.test.ts:329-337` self-confirms `verifiedMeanSeverity > 7` without checking event dates. |
| **D4** | Critical | **Serving path disconnected from durable DuckDB/Parquet & 3-store write quorum incomplete** | `/v1/tariffs/lookup`, `/v1/entities/screen`, and `/v1/corridors/pulse` read strictly from volatile in-memory `Map`s. Also, `seedPipeline.ts:1544-1546` (`ingestRegulatoryRecord`) still sets `graphSynced = true` without checking `(await octoClient.upsertGraph(...)).ok` or performing 3-store (`Graph + RAG + Epistemic`) read-back verification. |
| **D5** | High | **Blind auto-ingestion, permissive default classification & Quint invariant violation** | `server/index.ts:1592-1604, 1972-1984, 3227-3240` calls `ingestLiveDiscoveryAsync()` on every `.gov` cold-start hit with zero relevance gate, passing the active chat product (`semiconductor`). `extractMultiDomainMetadata()` (`server/verifiedPortals.ts:564, 582`) defaults unmatched text to `scoreDomain = "product_safety"` and `modality = "hardware"`. Worse, `/v1/regulations/search` (`server/index.ts:3308`) injects unapproved `ai_research` Qdrant chunks directly into `activeRules[]`, violating `formal/policy_lifecycle.qnt` Invariant 1 (`livePolicyRules.subseteq(approvedHistory)`). |
| **D6** | High | **Causal `whatAffectsWhat` is a hardcoded loop, not graph propagation** | `server/index.ts:3454-3486` (`executeV1RouteEvaluate`) builds `CausalPropagationPath[]` by iterating over local `tariffs` and `entityHits` arrays without calling `octoClient.queryGraph()`. |
| **D7** | High | **Unauthenticated mutating & administrative endpoints** | `server/index.ts:98` enables global `cors()` with no auth/token guard on `POST /api/elt/run`, `POST /api/pipeline/prefetch`, `POST /api/ontology/promote/:id`, `POST /api/review-queue/:id/decision`, `POST /api/certificates`, `DELETE /api/sessions/:id`, or `POST /api/workshop/agent`. |

---

## 2. Phase 0 — Research Agenda First: How to Make the Data Genuinely Authoritative

**User priority for the next session:** *Start with deeper research on how to make the data genuinely proper before scaling ingestion or fixing surfaces haphazardly.*

Right now, even if every code bug in D1–D7 were patched, the pipeline's upstream extractors (`syncTariffsFromOfficialApis`, `syncSanctionsFromOfficialLists`, `syncCorridorPulse`, and `OFFICIAL_SOURCE_REGISTRY`) only pull tiny keyword samples (`3` HS6 codes, `3` company names, `3` GDELT article counts, `5` battery URLs). Research and design the **proper authoritative data contracts & open-feed ingestion architecture** across all 4 pillars first:

### 2.1 Restricted-Party & Ownership Screening (Replacing the 3-Query Toy CSL Fetcher)
- **Research Questions to Answer & Verify Against Live Endpoints:**
  1. **Bulk Consolidated Feed vs. Search API:** Trade.gov publishes the **complete Consolidated Screening List (CSL)** (`~25,000+` entities across BIS Entity List, MEU, Denied Persons, Unverified List, OFAC SDN/SSI, State Dept AECA/ISN, Treasury) as a single public-domain bulk downloadable JSON/CSV feed (`data.trade.gov` / static CSL download URL) with stable entity IDs, exact Federal Register citations, addresses, and `alt_names`. Verify the exact bulk URL, payload size (`~25–40 MB` raw JSON -> `~4–6 MB` ZSTD Parquet via `server/riskAnalytics.ts`), rate limits, and update cadence.
  2. **EU Financial Sanctions (`data.europa.eu` CC-BY 4.0) & UK OFSI Consolidated List (OGL v3.0):** Verify their direct machine-readable XML/JSON/CSV bulk URLs and schema mapping into `SilverSanctionedEntity`.
  3. ** DHS UFLPA Entity List (`dhs.gov/uflpa-entity-list`):** Verify machine-readable extraction for forced-labor supply-chain blocking.
  4. **Entity Resolution & Ownership Contagion Rigor:** Simple substring token overlap (`c.includes(t)` in `prefetchPipeline.ts:703`) causes severe false positives on short tokens (e.g., `"ai"`, `"tech"`, `"global"`). Research deterministic FollowTheMoney / OpenSanctions-grade scoring (IDF-weighted token Jaccard + Jaro-Winkler / trigram similarity + country/identifier disambiguation + explicit corporate parent-subsidiary edges rather than invented local `parentEntityId` fields).

### 2.2 Customs Tariffs, Chapter 99 Overlays & FTA Rules of Origin (Replacing the 3-HS6 Fetcher)
- **Research Questions to Answer:**
  1. **Why `hts.usitc.gov/reststop/search` failed to capture real risk:** Searching a 6-digit code like `850760` in USITC REST returns Column 1 General MFN duty (`3.4%`), **completely missing Chapter 99 additional duties** (Section 301 China `9903.88.*`, Section 232 steel/aluminum/derivatives `9903.80/81/85.*`, IEEPA reciprocal tariff headings) which live in USITC footnotes / `endnotes` and Chapter 99 statistical reporting numbers!
  2. **Bulk USITC HTS JSON/CSV Release + UK Trade Tariff API v2 (`trade-tariff.service.gov.uk/api/v2/commodities/{10-digit}`):** Verify how USITC's official full HTS JSON export represents base MFN rates, Special program codes (`S`/`S+` USMCA, `AU`, `KR`, `SG`, `JP`), and Chapter 99 footnote links, and how UK Trade Tariff v2 returns structured `import_measures` (MFN, tariff preferences, trade remedies) by origin country.
  3. **HS6 Subheading Ambiguity:** Tariffs are legally assessed at **8-digit (CN/EU) or 10-digit (US HTS / UK)** national lines, not HS6! When a user only supplies HS6 (e.g., `850760`), the data model should return **the exact `[minRatePct, maxRatePct]` duty range across child national tariff lines** + required product discriminators, never pretending a single arbitrary first-hit row is the sole legal rate.

### 2.3 Geopolitical & Maritime Corridor Disruption Metrics (Replacing `4.0 + articleCount`)
- **Research Questions to Answer:**
  1. **Calibrated Public-Domain Signals:** `severityScore = Math.min(7.5, 4.0 + count)` on `maxrecords=3` GDELT articles (`prefetchPipeline.ts:978`) is statistically meaningless (`3` articles always yields `7.0`!). Research proper anomaly scoring: GDELT 2.0 `timelinevol` / `timelinetone` 7-day vs. 90-day baseline Z-score + official maritime advisories (**U.S. MARAD MSCI Advisories**, **UKMTO warnings**, **Panama Canal Authority Advisories to Shipping**, **Suez Canal Authority circulars**) with real `occurredAt`, `expiresAt` / active-status windows, and mandatory `sourceUrl` provenance.
  2. **Two-Lane IMF PortWatch Integration (`ENABLE_NC_RESEARCH_FEEDS=true`):** Verify IMF PortWatch's public ArcGIS FeatureServer REST API for daily chokepoint transit call counts (`Suez Canal`, `Bab el-Mandeb`, `Panama Canal`, `Taiwan Strait`, `Malacca`, `Hormuz`) to compute genuine 7d/30d YoY `transitDeltaPct` instead of hardcoded `-45%`.

### 2.4 Regulatory Statutes, Chunking Quality & Write-Audit-Publish (WAP) Gate
- **Research Questions to Answer:**
  1. **Structured Official APIs Over Blind HTML Scraping:** Prefer **Federal Register REST API v1** (filtering explicitly by `agencies[]`: `industry-and-security-bureau`, `trade-representative-office-of-united-states`, `consumer-product-safety-commission`, `treasury-department`, `customs-and-border-protection`; and `type[]`: `RULE`, `PROPOSED_RULE`, `NOTICE`), **EUR-Lex SPARQL / CELLAR REST API** (avoiding EUR-Lex web WAF/Cloudflare challenges!), **legislation.gov.uk Atom/XML API**, **e-Gov Japan API v2**, and **U.S. CPSC `SaferProducts.gov` REST API**.
  2. **Strict Relevance & Quarantine Contract:** Design deterministic domain classification rules that **never** default unknown text to `product_safety` + `hardware`: require explicit statutory/agency/CFR/HS/ECCN anchors, reject anti-bot/WAF challenge pages (`< 400` clean legal chars or bot-wall signatures), and hold all `ai_research` discoveries in `review_queue` (`quarantined_discovery`) outside `activeRules[]` until promoted.

---

## 3. Disciplined Execution Sequence After Research Sign-Off

Once Phase 0 research produces a verified `docs/PROPER_DATA_SPEC.md` (with tested upstream feed URLs, sample schemas, and completeness thresholds), execute in strict **Red-First SDD** order:

1. **Step 1 — Read-Only OctoDB Backup Snapshot & Working-Tree Cleanup**:
   - Delete the 69-byte untracked `scripts/check_octodb_readonly.py` stub and commit/verify the existing `server/riskAnalytics.ts` + `scripts/migrate-graph.ts` work cleanly.
   - Snapshot all current OctoDB ArcadeDB vertices/edges (`41` `LegalInstrument`, `22` `Jurisdiction`, `App*`), Qdrant RAG documents (`47`), Epistemic claims (`73`), and R2 file metadata (`6`) to a gitignored local backup directory (`docs/visual-checks/octodb-backup-<timestamp>/`) before altering any database record.
2. **Step 2 — Write Failing Red Tests First (`tests/data-integrity-red.test.ts`)**:
   - Prove all 7 defects fail red **before** modifying server logic:
     - `R1`: `GET /v1/corridors/pulse?target=red_sea_suez&windowDays=7` and `30` with `asOfDate=2026-12-12` must exclude a `2026-01-10` event (`verifiedIncidentsCount === 0`), and any in-window incident must include non-empty `provenance[]`.
     - `R2`: Screening an unknown supplier (`"Unlisted Precision GmbH"`) when `DatasetManifest.completeness !== "verified_full"` must return `"unverified_coverage"` + `unknownGaps[]`, **never** `"verified_clear"`. Same for tariffs (`< 20%` duty is `"duty_applicable"`, never `"verified_clear"` unless verified `0%` with full schedule coverage).
     - `R3`: Feeding the 2021 EPA HFC rule, 2008 DHS US-VISIT rule, and `"Verify that you're not a robot"` HTML into ingestion must return `quarantined` / `rejected` (`ingested: false`), never `product_safety` + `hardware`.
     - `R4`: `/v1/regulations/search` must never place unapproved `perspective === "ai_research"` documents into `activeRules[]` (enforcing Quint Invariant 1: `livePolicyRules ⊆ approvedHistory`).
     - `R5`: Mocking `octoClient.upsertGraph` returning `{ ok: false, status: 500 }` must leave `graphSynced === false`, `synced === 0`, and serving cache untouched.
     - `R6`: `POST /api/elt/run`, `POST /api/pipeline/prefetch`, `POST /api/ontology/promote/:id`, and `POST /api/review-queue/:id/decision` without valid `ADMIN_API_TOKEN` must return `401`/`403`.
     - `R7`: `whatAffectsWhat` in `POST /v1/routes/evaluate` must derive hops from `octoClient.queryGraph()` results rather than synthetic array templates.
3. **Step 3 — Quarantine Contaminated OctoDB Rows & Implement WAP + 3-Store Quorum + Parquet Serving**:
   - Quarantine the 2021 HFC rule, 2008 US-VISIT rule, EU anti-bot snapshot, and `7` `preview-*` records out of active ArcadeDB/Qdrant serving (recording an audit receipt).
   - Gate `initBaselineEltCaches()` strictly behind `NODE_ENV === "test"` (opt-in test helper only).
   - Persist authoritative feeds (`Trade.gov CSL`, `USITC/UK Tariffs`, `Official Maritime/GDELT Pulse`, `Curated + Approved Statutes`) through OctoDB's ZSTD Parquet `datasets` + `analytics` snapshots (`server/riskAnalytics.ts`) + ArcadeDB causal projections, sealing a **`DatasetManifest`** (`datasetId`, `versionId`, `snapshotId`, `rowCount`, `syncedAt`, `completenessStatus`) verified via DuckDB read-back.
4. **Step 4 — Hard Automated Prevention Gates (AST + Quint Conformance + Mutation + `check:data`)**:
   - Expand `scripts/check-state-guards.ts` from `5` to `9` AST rules (`no-swallowed-db-writes`, `no-hardcoded-serving-caches`, `no-unverified-clear`, `no-unauthenticated-admin-mutations`).
   - Add `tests/quint-conformance.test.ts` (`fast-check` state-machine trace refinement binding TypeScript directly to `formal/policy_lifecycle.qnt`), bitemporal/tariff boundary property tests, and `StrykerJS` mutation testing on `server/dataModel.ts`, `server/prefetchPipeline.ts`, `server/verifiedPortals.ts`, and `server/riskAnalytics.ts`.
   - Add `npm run check:data` reconciling live ArcadeDB ↔ Qdrant ↔ Epistemic Ledger ↔ Octo Dataset Snapshots, and fix the `137,055` shared-collection figure in `docs/DATA_API_MASTER_PLAN.md` to actual workspace counts.
