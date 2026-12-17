# Global Risk Guide — Master Build, Medallion Data & Verification Plan

**Status:** Durable Execution Plan of Record (`2026-12-16`)  
**Repository:** `Pukujan/global-risk-classifier`  
**Companion Specifications:** [`PROJECT.md`](../PROJECT.md), [`AGENTS.md`](../AGENTS.md), [`docs/PDD.md`](PDD.md), [`docs/SDD.md`](SDD.md), [`docs/VALIDATION.md`](VALIDATION.md), [`docs/PROPER_DATA_SPEC.md`](PROPER_DATA_SPEC.md), [`docs/DATA_QUALITY_HANDOFF_PACK.md`](DATA_QUALITY_HANDOFF_PACK.md), [`docs/ARCHITECTURE_DECISIONS_AND_ROADMAP.md`](ARCHITECTURE_DECISIONS_AND_ROADMAP.md), [`docs/AI_RESEARCH_LAB.md`](AI_RESEARCH_LAB.md)

---

## 1. Product Identity, Business Scope & Sub-Component Honesty (PDD Extension)

Global Risk Guide is a self-serve global compliance, tariff, sanctions, and supply-chain intelligence desk paired with a live 3D hardware workspace and open `/v1` data layer. It answers a concrete question for hardware brands, importers, cross-border sellers, marketplaces, and compliance reviewers:

> *Can we source, ship, and sell this exact product and its parts from these suppliers, along this route, into these jurisdictions on this date—what stacked duties apply, is any vendor linked via ownership to a sanctioned entity, what laws or recalls block today's sale, and what shipping disruptions are emerging?*

### 1.1 Deep Wedge + Broad Backbone Strategy
Instead of pretending every product on Earth has a hand-audited regulatory checklist or restricting the app to one toy SKU, the platform combines two complementary layers:

1. **Two Deeply Curated Product Wedges (Strict Check-by-Check Rules):**
   - **Lithium-Ion Batteries & Micromobility:** Complete e-bikes, standalone replacement battery packs, and chargers across municipal, state, and national fire and electrical safety regimes (UL 2849, UL 2271, UN 38.3, NY State § 495-a, NJ P.L. 2025 c. 285, EU Batteries Regulation 2023/1542, China CCC, Japan PSE, Korea KC).
   - **Advanced Electronics, Robotics & AI Hardware:** Industrial robots, servo controllers, compute modules, and advanced semiconductors spanning BIS EAR / export controls, Section 301 and Section 232 surcharges, and EU AI Act timelines.
2. **Broad 33-Jurisdiction Physical-Goods Backbone (Honest Global Coverage):**
   - Authoritative bulk feeds cover 22 national benchmark markets and 11 sub-national/manufacturing hubs across 7 compliance domains (`customs_tariffs`, `product_safety`, `export_controls`, `sustainability_energy_epr`, `labor_human_rights`, `corporate_governance_pe_vc`, `cybersecurity_ai_privacy`).
   - Any physical product—such as a commercial coffee roaster, surgical robot, or marine desalination unit—receives real tariff schedules, sanctions screening, GLEIF corporate ownership resolution, maritime corridor monitoring, and live official-portal discovery.
   - Any market or product without a human-reviewed checklist stays explicitly marked `research_preview` or `unverified_coverage` with a `null` readiness score.

### 1.2 Three-Tier Sub-Component Truth
No external database knows a company's private factory Bill of Materials (BOM) until that company provides it. The workspace enforces three clear levels of component truth:

1. **User-Uploaded BOM / Spec PDF / Project ZIP (Exact Truth):** Uploaded spreadsheets, PDFs, notes, and ZIP archives (`server/projectIngest.ts`) supply the exact parts, model numbers, suppliers, and origins, which are screened directly against DuckLake tariffs, sanctions, GLEIF ownership, and corridor feeds.
2. **Live Engineering Decomposition for Unseen Chat Products (Inferred Starting Blueprint):** When a user asks about an unfamiliar product in chat with no files attached, `server/supplyChainEngine.ts` generates 4 to 6 functional sub-assemblies and raw materials for a procedural 3D exploded view. Every generated part's HS tariff exposure is cross-checked against DuckLake official rates and labeled clearly as an inferred starting blueprint rather than verified factory truth. If generation fails, the engine returns `unavailable: true` with `components: []`—never falling back to e-bike parts.
3. **Interactive Part Refinement:** Selecting any part in 3D Blueprint or Supply Network to swap origins, attach a vendor, or upload a certificate immediately updates calculations against verified datasets.

### 1.3 Real Business Document & Synthetic PDF Verification Suite
To test real-world document ingestion without relying on private customer PDFs, the repository will maintain four reproducible synthetic business PDF fixtures:
1. **Valid UL 2271 Battery Certificate PDF:** Includes accredited lab identifier, exact battery model number, standard code, and issue date—verifying automatic field extraction clears the matching certificate hold.
2. **Wrong-Model Certificate PDF:** Matches the standard (`UL 2271`) for a mismatched model number—verifying the hold remains blocked on model mismatch.
3. **Multi-Part Hardware Spec & Supplier BOM PDF:** Multi-page spec and BOM (for example, an industrial robotic arm) containing parts, origin countries, HS codes, and vendors including a subsidiary tied via GLEIF to a restricted parent—verifying end-to-end `PDF -> Parts -> Tariffs -> Sanctions/GLEIF -> Route Risk`.
4. **Thin / Unreadable / Irrelevant PDF:** Proves graceful gap reporting without crashes or fabricated parts.

---

## 2. System, Medallion, RAG & Forecasting Architecture (SDD Extension)

### 2.1 Single Data Layer Role Separation (OctoDB)
All persistence stays on OctoDB (`geopolicy-checker`) with each engine assigned one strict responsibility so transient outages in one store never corrupt verified results in another:

| Tier / Store | Role | What Lives Here | What Never Goes Here |
| --- | --- | --- | --- |
| **DuckLake (Cloudflare R2 ZSTD Parquet)** | Versioned analytical warehouse across **Bronze / Silver / Gold** | Raw official bulk snapshots (Bronze); normalized tariffs, sanctions, GLEIF ownership links, dated corridor events, and clean regulatory text (Silver); pre-joined lane tariffs, screening views, corridor rollups, and 5-pillar risk views (Gold) | Unfiltered HTML chrome or anti-bot pages |
| **ArcadeDB Graph** | Multi-hop causal & ownership dependencies | Jurisdictions, legal instruments, products, components, suppliers, verified GLEIF `OWNS_STAKE` edges, and `whatAffectsWhat` impact paths | Bulk flat tariff schedules |
| **Qdrant Hybrid RAG** | Selective semantic & keyword legal prose search | Quality-gated, section-chunked legal prose with structured metadata passports (`jurisdictionId`, `scoreDomain`, `modality`, `perspective`, `validFrom`, `validTo`, `sourceUrl`) | Tariff numbers, currency rates, raw HTML, or unapproved AI chunks mixed into `activeRules` |
| **Epistemic Ledger** | Bitemporal provenance & authority separation | Claims, supporting quotes, effective/expiration windows, and `policy_owner` vs `ai_research` beliefs | Ephemeral UI state |
| **Octo Vault** | Short-lived credential leases | TinyFish live search/fetch, Jev evidence alignment, and OpenRouter chat summarization | Raw keys in repo or client code |

### 2.2 Two-Step TinyFish Live Search Fast Path
TinyFish live search (`api.search.tinyfish.ai` / `api.fetch.tinyfish.ai` via Octo Vault) never blocks the user waiting for a full ETL cycle:
1. **Before the model answers (~2–4 s):** When local coverage has a gap or refresh is requested, TinyFish and official APIs search verified government portals in parallel. An in-memory Write-Audit-Publish (WAP) quality gate filters out anti-bot screens, thin pages, and off-topic results immediately, feeding clean official excerpts to the model clearly labeled as unreviewed research leads.
2. **After the response streams (0 ms user wait):** Clean pages pass asynchronously through deduplication (`SHA-256`), Bronze snapshot archival, Silver normalization, structure-aware legal chunking into Qdrant RAG, ArcadeDB graph projection, and the human Review Queue (`ai_research` perspective only).

### 2.3 Two-Lane Licensing & Authoritative Multi-Country Feeds
- **Lane A — Commercial-Clean Default (`public_domain`, `open_attribution`):** Trade.gov CSL (~26,343 rows), EU Financial Sanctions CSV/XML (CC-BY 4.0), UK FCDO XML Sanctions List (OGL v3.0), DHS UFLPA entity table, GLEIF Level 1/2 corporate ownership API, full USITC HTS JSON (~35,819 rows with indent inheritance and Chapter 99 overlays), UK Trade Tariff API v2, MARAD MSCI & UKMTO/Canal advisories, GDELT 2.0 90-day timelines, U.S. Federal Register v1, EUR-Lex CELLAR REST (bypassing WAF), UK Legislation XML, U.S. CPSC Recalls REST, and Japan e-Gov v2.
- **Lane B — Non-Commercial R&D Calibration (`ENABLE_NC_RESEARCH_FEEDS=true`):** Enables **IMF PortWatch** daily chokepoint vessel transit series across 28 chokepoints (`Daily_Chokepoints_Data/FeatureServer/0`) and offline OpenSanctions matcher calibration, while `filterByLicensePolicy()` guarantees public commercial-clean mode stays isolated whenever the flag is off.

### 2.4 Scale (100k+ Docs/Records) & Measurable Optimization Targets
1. **Scale target:** ~65k+ bulk tariff/sanctions/GLEIF rows + ~25k full-text multi-jurisdiction statutory/recall documents chunked into **100,000+ structured RAG passages** + rolling GDELT 2.0 & IMF PortWatch daily corridor series.
2. **Measurable telemetry & benchmarks (recorded automatically):**
   - **ZSTD Parquet Compression Ratio:** Raw upstream JSON/CSV/XML vs. ZSTD Parquet in DuckLake (target `4x–6x`, keeping total storage within Cloudflare R2's permanent 10 GB free tier at `\$0/month`).
   - **Incremental Skip Savings:** Content-hash and ETag checks skipping unchanged schedules on 12-hour runs (target `90%+` reduction in redundant network downloads, writes, and embeddings).
   - **Selective RAG vs. Brute-Force Indexing:** Benchmarking prose-only section chunking + Qdrant scalar quantization against indexing all raw rows/HTML—measuring vector memory reduction (~4x), p50/p95 query latency, and passage recall.
   - **Batched Compaction Savings:** Nightly DuckLake compaction + micro-batching keeping R2 Class A/B operations well below free-tier ceilings.
   - **Forecast Calibration:** Walk-forward historical backtesting comparing the 30-day GDELT 2.0 + PortWatch corridor forecaster against the historical base disruption rate (Brier score & calibration buckets, zero future lookahead).

---

## 3. Complete 10-Layer Verification Architecture

| Layer | Suite / Mechanism | What It Proves |
| --- | --- | --- |
| **1** | **PDD / SDD & 3-Tier State Ownership** | Router owns URL/session; TanStack Query owns server cache; single root XState v5 owns workflow (`blank` starts empty). |
| **2** | **8 Metamorphic Invariants (`tests/metamorphic.test.ts`)** | Single-factor mutations (jurisdiction, missing facts, `asOfDate`, pending bill isolation, safety alerts, certificate model match, ontology drift, answer-key protection) hold cleanly. |
| **3** | **Hidden Holdout Suite (`tests/holdout/holdout.test.ts`)** | Unseen jurisdictions and unseen industries never leak starter e-bike or NYC assumptions. |
| **4** | **Red-First Data Integrity Suite (`tests/data-integrity-red.test.ts`)** | Proves defects `D1–D7` fail red before fixes, then pass green permanently (`R1–R7`). |
| **5** | **Formal State-Machine & Core Proofs** | `formal/policy_lifecycle.qnt` + `tests/quint-conformance.test.ts` + Rust `proptest` / `kani` (`rust-backend/src/core.rs`). |
| **6** | **9 Static AST Guardrails (`scripts/check-state-guards.ts`)** | Blocks orphaned actors, leaf `setQueryData`, `useEffect` sync loops, fake custom fallbacks, fake initial state, swallowed DB writes, unguarded starter caches, false `verified_clear`, and unauthenticated admin endpoints. |
| **7** | **WAP Gate, `DatasetManifest` & Adversarial Ingestion Fuzzing** | Anti-bot pages, `<400`-char fragments, off-topic rules, and short generic supplier names are quarantined or resolved safely. |
| **8** | **Mutation Testing & Cross-Store Reconciliation (`npm run check:data`)** | Verifies tests catch injected tariff/temporal/resolution bugs and reconciles ArcadeDB ↔ Qdrant ↔ Epistemic ↔ DuckLake snapshots. |
| **9** | **RAG Evals & Walk-Forward Forecast Backtesting** | Measures passage recall, citation faithfulness, authority isolation, and strictly point-in-time 30-day forecast calibration. |
| **10** | **Live Shared Agent Chrome Browser Verification** | End-to-end visual, interaction, and viewport checks across desktop (`1440×900`) and mobile (`390×844` / `631×690`). |

---

## 4. Multi-Agent Coordination via ACS

This repository adopts the full **Agent Stack** (`CGM + ACS + OIO + PCM`) pinned in [`stack-manifest.json`](../stack-manifest.json) and [`.coord/assignment.json`](../.coord/assignment.json):
- **Decision Boss / Full-Stack Lead (Antigravity):** Owns architecture, 3-tier state rules, DuckLake Medallion pipelines, GLEIF, GDELT 2.0 forecasting, RAG, backend APIs, verification gates, and Codex task orchestration.
- **Visual Design Specialist (`coder1` — Codex CLI):** Receives tightly scoped frontend and 3D spatial lab visual briefs against frozen backend data contracts. All Codex changes are reviewed, checked with `npm run check:guards && npm run build`, and visually verified in shared Agent Chrome by the lead.
- **Durable Issue Governance (OIO):** All phases and operational investigations are tracked in GitHub Issues on `Pukujan/global-risk-classifier` under `.oio/ontology/project.json`.

---

## 5. Phased Delivery Roadmap & Durable Issue Map

| Phase | Scope & Deliverables | OIO GitHub Issue |
| --- | --- | --- |
| **Master Epic** | End-to-end build & 10-layer verification program | [#1](https://github.com/Pukujan/global-risk-classifier/issues/1) |
| **Phase 1** | Read-only OctoDB backup, Red tests `R1–R7` for defects `D1–D7`, bad-row quarantine, 9 AST rules, Quint conformance, `npm run check:data` | [#2](https://github.com/Pukujan/global-risk-classifier/issues/2) |
| **Phase 2** | Bronze→Silver→Gold DuckLake Medallion feeds (CSL, EU FSF, UK FCDO, UFLPA, USITC 35.8k + Ch. 99 + HS6 ranges, UK Tariff v2, MARAD, structured statutes), GLEIF 50% ownership, WAP→section-chunked RAG, `ENABLE_NC_RESEARCH_FEEDS=true` IMF PortWatch, generated-part DuckLake cross-check, 4 Synthetic PDFs | [#3](https://github.com/Pukujan/global-risk-classifier/issues/3) |
| **Phase 3** | GDELT 2.0 90-day anomaly Z-score + circuit breaker, walk-forward backtested 30-day forecaster, RAG recall/groundedness evals, mutation testing, measurable 100k+ storage/compression/latency benchmarks | [#4](https://github.com/Pukujan/global-risk-classifier/issues/4) |
| **Phase 4** | Codex-assisted frontend & 3D spatial lab visual polish + live Agent Chrome verification | [#5](https://github.com/Pukujan/global-risk-classifier/issues/5) |
