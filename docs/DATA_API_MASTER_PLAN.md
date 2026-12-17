# Master Architecture, Quantitative Measurement & Build Handoff Plan: Open-Source Global Risk Data API, DuckLake ELT & 3D Showcase

**Updated:** 2026-12-12  
**Schema & Data Model Author:** Carbon (`server/dataModel.ts`, `server/ducklakeSchema.ts`, `server/verifiedPortals.ts`, `server/graphProjectors.ts`)  
**Implementation Target:** Neon Build Handoff  
**Positioning:** 100% Free & Open-Source Regulatory, Tariff, Entity & Geopolitical Risk **Data API (`/v1/*`) + MCP Server**, using the hosted **3D Globe / Blueprint / Spatial Lab** as its live interactive showcase and R&D portfolio benchmark.  
**Data Backbone:** Single-data-layer **OctoDB** (`DuckLake 1.1` R2 ZSTD Parquet + `DuckDB v1.5.6` + `PostgreSQL 16.16` catalog + `Qdrant` Hybrid RAG + `ArcadeDB` Causal Graph + `Bitemporal Epistemic Ledger` + `Phoenix OTel` + `Octo Vault` / `Jev 1.14`).

---

## 1. Strategic R&D Goal & SCOREalytics (`SCORE`) Benchmark Positioning

### 1.1 Why We Are Building This
1. **Pure Open-Source Data-as-a-Service for Developers & AI Agents:** Expose deterministic, primary-source-cited, bitemporally dated (`asOfDate`) legal, tariff, sanctions, and supply-chain risk data via a **free versioned REST API (`/v1/*`)** and **Model Context Protocol (MCP) server**.
2. **Interactive 3D Frontend as the Live Showcase:** Every globe pin, 3D BOM sub-component, supply-chain graph edge, and analytics chart consumes the exact same underlying OctoDB data layer—with an **"Inspect `/v1` API JSON / Copy MCP Config"** drawer so engineers, founders, and hiring teams can verify every citation and schema field live.
3. **Direct R&D Benchmark & Portfolio Wedge for SCOREalytics (`SCORE`):**
   - **SCOREalytics (`SCORE` / `Sententio` / `Custodio`)** (Baker McKenzie spin-out; SOC 2 Type 1 completed Nov 2026) focuses on verified-source regulatory, civil litigation, and enforcement intelligence across **corporates, law firms, and private equity due diligence**, emphasizing zero fabricated citations, lawyer-in-the-loop curation, and multi-domain risk prioritization across **22 listed jurisdictions**.
   - **Shipping SCORE's `"Coming Soon"` Roadmap First:**

| Domain Group | SCOREalytics Current Status | Our Open-Source API & R&D Wedge |
| --- | --- | --- |
| **Customs, Tariffs & Supply-Chain BOMs** | **Listed as `"Coming Soon"`** | **#1 Live Differentiator:** Stacked HS6/HS10 duties (`MFN + Section 301 + Section 232 + AD/CVD` vs. `USMCA/EVFTA/RCEP`), substantial-transformation RVC checks, and 3D BOM sub-component propagation (`Servo Controller`, `Battery Cell`, `Compute Module`). |
| **Sustainability, Energy & EPR** | Active (carbon markets, EPR/circular economy, waste, disclosure, greenwashing) | EU Batteries Regulation `2023/1542` & 2027 Digital Battery Passport, France `AGEC/Triman` EPR, India CPCB EPR, EU `CBAM`, and energy-hardware compliance. |
| **Labor, Human Rights & Consumer Safety** | Active (human rights, consumer/end-user protection) | `DHS UFLPA` forced-labor entity contagion, `U.S. CPSC` / `EU Safety Gate` product recalls, municipal/national electrical & machinery safety (`UL 2849/2271/1740`, `ISO 10218`, `CE`, `CCC`, `PSE`, `KC`, `NOM`, `BIS`, `QCVN`). |
| **Corporate Governance, PE & Venture Capital** | Active (PE deal diligence, governance, sustainable finance) | Cross-border **PE / Venture Capital & JV screening**: U.S. Treasury Outbound Investment (`31 CFR Part 850` & Oct 2026 `COINS Act` NPRM), inbound `CFIUS`, and `Trade.gov CSL` >= 50% ownership contagion. |
| **Cybersecurity, Responsible AI & Data Privacy** | Active / Expanding | `EU AI Act` (`Regulation (EU) 2024/1689` + July 2026 Digital Omnibus `Regulation (EU) 2026/1744`: Art. 50 & GPAI active Aug 2026; Annex III Dec 2027; Annex I product-embedded AI Aug 2028), `BIS EAR` (`ECCN 3A090`, `5D002` encryption software, `15 CFR § 734` deemed exports). |
| **Delivery Surface** | Closed enterprise SaaS dashboard ("Request a Demo") | **100% Free Open-Source `/v1/*` REST API + 5-Tool MCP Server + Live 3D Spatial Showcase**, backed by formal verification (`Quint` + `Rust` + `Jev 1.14` + `8` Metamorphic & `6` Holdout invariants). |

### 1.2 Exact Geographic Parity + Sub-National Depth (`22` SCORE Markets + `11` Hubs = `33` Jurisdictions)
`server/verifiedPortals.ts` maps all **22 SCOREalytics benchmark jurisdictions** (`isScoreBenchmarkMarket: true`) plus **11 sub-national municipal/state and manufacturing corridor hubs** (`33` total):
- **EMEA (`5` SCORE markets + `5` EU/GCC hubs):** European Union, Qatar, South Africa, Türkiye, United Kingdom *(+ Germany, France, Netherlands, UAE, Saudi Arabia)*.
- **THE AMERICAS (`6` SCORE markets + `5` U.S. sub-national hubs):** Argentina, Brazil, Canada, Chile, Mexico, United States *(+ New York City, New York State, New Jersey, California, Texas)*.
- **APAC (`11` SCORE markets + `1` ASEAN hub):** Australia, China, India, Indonesia, Japan, New Zealand, Philippines, South Korea, Singapore, Taiwan, Vietnam *(+ Malaysia)*.

---

## 2. Two-Lane Licensing & Open-Source Data Hygiene

To keep the repository and public `/v1/*` API **100% free and commercial-clean** today while preserving non-commercial R&D calibration datasets for internal learning and benchmarking:

1. **Git Repository (`MIT` / `Apache-2.0` Code Only) vs. Runtime Data (`OctoDB`):**
   - Never commit `CC BY-NC` or proprietary third-party data dumps into Git. Only clean extractor code, DDL, schemas, and statutory metadata live in the repository.
2. **Row-Level `license_tier` & `attribution_text` Enforcement (`filterByLicensePolicy` in `server/dataModel.ts`):**
   - **Lane A — Core Commercial-Clean Open Feeds (`Always On` in Public `/v1/*` API):**
     - `license_tier = 'public_domain'`: U.S. Federal Government (`17 U.S.C. § 105`) — `USITC HTS REST API` (`hts.usitc.gov/reststop`), `Trade.gov Consolidated Screening List (CSL)`, `U.S. Federal Register API`, `U.S. CPSC Recalls API`, Treasury OISP / BIS EAR notices.
     - `license_tier = 'open_attribution'`: `EUR-Lex` & `data.europa.eu` including EU Financial Sanctions (`CC BY 4.0`, Commission Decision `2011/833/EU`), `UK Trade Tariff API v2` & `UK OFSI` (`Open Government Licence v3.0`), `OECD ICIO` (`CC BY 4.0`), `GDELT 2.0`, and official legislative/gazette citations across all 33 jurisdictions.
   - **Lane B — Non-Commercial R&D & Calibration Feeds (`ENABLE_NC_RESEARCH_FEEDS=true` Only):**
     - `license_tier = 'non_commercial'`:
       - **`IMF PortWatch`** (`portwatch.imf.org`, `2,099` ports, `28` chokepoints, `1.24M` daily records): Used in R&D mode to validate maritime disruption baselines and denoise GDELT media spikes.
       - **`OpenSanctions`** (`CC BY-NC 4.0` bulk dataset, `1.81M` entities across `507` sources): Used offline/R&D-only as a precision/recall benchmark to calibrate our open-source `normalizeEntityTokens()` FollowTheMoney-style entity matcher against `Trade.gov CSL` + `EU FSF` + `UK OFSI`.
     - **Explicitly Excluded Feeds (`restricted_internal` / Not Redistributed):** `ACLED` (restrictive EULA) and `UN Comtrade` raw bulk re-dissemination (requires \$12,000/yr Pro 2 redistribution license).
     - When `ENABLE_NC_RESEARCH_FEEDS` is unset or `false` (default on public API), `DUCKLAKE_V1_QUERIES` and `filterByLicensePolicy()` enforce `license_tier IN ('public_domain', 'open_attribution')` automatically.

---

## 3. Unified OctoDB Architecture: Three-Speed ELT + DuckLake + Qdrant + ArcadeDB

Our self-hosted OctoDB (`https://octodb.design-bakery.com`, workspace `geopolicy-checker`) combines `PostgreSQL 16.16`, `Cloudflare R2` (`bucket: "octo"`), `DuckDB v1.5.6` (`DuckLake 1.1`), `Qdrant` (`octo_chunks_v1`, `qwen3-embedding:0.6b`, `paragraph-aware-v2`, cross-encoder reranking), `ArcadeDB` graph, `Epistemic Ledger`, and `Octo Vault` (`Jev 1.14` runtime leases).

1. **Speed 1 — Fast Serving Path (`35–450 ms` on every `/v1/*` and chat query):**
   - Queries **DuckLake Gold Views** (`tariffs`, `entities`, `corridors`, `domain_risk_matrix`) + **Qdrant Hybrid RAG** (`/api/rag/query`, `graph: true`) + **ArcadeDB Causal Graph**.
2. **Speed 2 — Live Verified-Portal Cache-Miss Scout (`1.8–4.5 s`, `0 ms` stream block via async write-back):**
   - Triggers whenever `ragMatchesCount === 0`, top rerank score is below threshold (`0.42`), or `allowLiveFallback=true`.
   - Calls `buildVerifiedLiveSearchQuery()` (`server/verifiedPortals.ts`) using the caller's **actual `question` tokens** (e.g., `"Servo Controller"`, `"Section 232"`, `"COINS Act"`, `"5D002"`) + active product + route domains—eliminating the old bug that ignored `question` and hardcoded `"lithium-ion battery"`.
   - Fetches the full official statutory/agency page via polite HTTP first, falling back to TinyFish (`api.fetch.tinyfish.ai/v1/fetch`) via an Octo Vault runtime lease (`OCTO_VAULT_GRANT_TOKEN`, never exposing raw external keys to worker agents).
   - After `res.end()`, asynchronously writes the full `10,000`-char normalized document (`extractMultiDomainMetadata()`) to `bronze.raw_regulatory_snapshots`, `silver.regulatory_documents`, Qdrant `/api/rag/documents` + `/api/rag/links`, ArcadeDB (`projectRegulatoryDocToGraph()`), and Epistemic Ledger (`perspective = 'ai_research'`).
3. **Speed 3 — Scheduled 12-Hour Incremental Batch ELT (`server/elt/`):**
   - Polls public-domain & open-government feeds every 12 hours (`00:00` and `12:00 UTC`), short-circuiting via SHA-256 `content_hash` when upstream payloads have not changed, followed by nightly DuckLake Parquet compaction (`buildDuckLakeMaintenanceSql()`).

---

## 4. Public Open-Source Data API (`/v1/*`) & 5-Tool MCP Server Contract

All REST endpoints (`server/dataModel.ts`) return `ApiEnvelope<T>` with `apiVersion: "v1"`, `asOfDate`, `licensePolicy`, `provenance[]`, `unknownGaps[]` (Zero-Fake-Data invariant), and `latencyMs`, and map 1-to-1 to `V1_MCP_TOOL_DEFINITIONS`:

| REST Endpoint | MCP Tool Name | Primary Backing Store | Purpose & Key Output |
| --- | --- | --- | --- |
| `GET /v1/regulations/search` | `search_regulations` | Qdrant Hybrid RAG + `silver.regulatory_documents` (+ Speed 2 fallback) | Cross-encoder reranked passages split strictly into `activeRules`, `pendingProposals` (`pending_bill` isolated!), and `enforcementAndRecalls`. |
| `GET /v1/tariffs/lookup` | `lookup_route_tariffs` | `gold.effective_lane_tariffs` | Stacked `MFN + Section 301 + Section 232 + AD/CVD` duty %, FTA preference (`USMCA`, `EVFTA`, `RCEP`), RVC threshold, and official tariff citations. |
| `GET /v1/entities/screen` | `screen_entity` | `gold.entity_screening_contagion` | Normalized token + bigram match across `Trade.gov CSL`, `EU FSF`, `UK OFSI`, `DHS UFLPA`, and `Treasury OISP`, flagging >= 50% parent ownership contagion. |
| `GET /v1/corridors/pulse` | `get_corridor_pulse` | `gold.corridor_geopolitical_pulse` | 7d vs. 30d `GDELT` escalation velocity + official maritime/customs notices (+ optional `IMF PortWatch` delta in `including_nc_research` mode). |
| `POST /v1/routes/evaluate` | `evaluate_global_risk` | All 4 Gold views + Qdrant + ArcadeDB `GRAPH_V2` | Deterministic **5-Pillar Evidence-Backed Risk Profile** (`regulatoryReadiness`, `tariffAndOrigin`, `geopoliticalCorridor`, `supplierAndEntity`, `techAiAndCapital`) + multi-hop `causalPaths[]` (`what_affects_what`). |

---

## 5. Complete Quantitative Measurement, Storage, Memory, R2 Operations & Latency Estimates

All sizing estimates below are anchored to verified upstream dataset cardinalities, our shared OctoDB instance baseline (`137,055` points across the shared multi-tenant `octo_chunks_v1` collection; `47` documents / `97` indexed chunks isolated to this `geopolicy-checker` workspace, `41` `LegalInstrument` + `22` `Jurisdiction` + `21` `CertificationStandard` ArcadeDB vertices, `73` epistemic claims, `6` R2 objects), and Cloudflare R2's permanent Standard storage free tier (`10 GB-month` = `10,240 MB`, `1,000,000` Class A writes/mo, `10,000,000` Class B reads/mo, `\$0` egress).

### 5.1 DuckLake Dataset Cardinality & ZSTD Parquet Storage Budget (Cloudflare R2)

DuckLake writes Parquet files with `WITH (parquet_compression = 'zstd')` (`server/ducklakeSchema.ts`). Dictionary encoding on repeated `jurisdiction_id`, `hs6_code`, `list_program`, and `license_tier` columns plus ZSTD level-3 compression yields `3.4x–6.2x` compression over raw JSON/CSV:

| DuckLake Table / Feed | License Tier | Active Row Count (Year 1) | Avg Raw Row Size | Raw Uncompressed | ZSTD Ratio | Active `silver.*` Parquet | `bronze.*` + 60d Snapshots | Year 1 Total R2 | Year 3 Projected R2 |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| **USITC HTS + UK Trade Tariff + EU/FTA Schedules** (`tariff_rates`) | `public_domain` / `open_attribution` | `185,000` | `620 B` | `114.7 MB` | `5.8x` | `19.8 MB` | `14.2 MB` | `34.0 MB` | `62.0 MB` |
| **Regulatory Statutes, Notices, Enforcement & Recalls** (`regulatory_documents`, full `10k`-char passages across 33 jurisdictions) | `public_domain` / `open_attribution` | `25,000` | `11.5 KB` | `287.5 MB` | `3.9x` | `73.7 MB` | `48.5 MB` | `122.2 MB` | `295.0 MB` |
| **Trade.gov CSL + EU FSF + UK OFSI + UFLPA Entities** (`sanctioned_entities`) | `public_domain` / `open_attribution` | `95,000` | `1.1 KB` | `104.5 MB` | `4.6x` | `22.7 MB` | `16.3 MB` | `39.0 MB` | `74.0 MB` |
| **GDELT 2.0 Filtered Trade/Corridor/Sanctions Events** (`geopolitical_events`, rolling 365d corridor-filtered) | `open_attribution` | `420,000` | `780 B` | `327.6 MB` | `5.4x` | `60.7 MB` | `35.0 MB` | `95.7 MB` | `228.0 MB` |
| **OECD ICIO Bilateral Value-Added Exposure Matrix** | `open_attribution` | `48,000` | `340 B` | `16.3 MB` | `6.0x` | `2.7 MB` | `1.3 MB` | `4.0 MB` | `8.0 MB` |
| **Live Speed-2 Scout Cache-Miss Captures** (`50` new pages/day) | `public_domain` / `open_attribution` | `18,250` | `9.2 KB` | *(included in `25k` docs above)* | `3.9x` | `2.4 MB` delta | `2.7 MB` | `5.1 MB` | `15.0 MB` |
| **Core Commercial-Clean Subtotal (`ENABLE_NC_RESEARCH_FEEDS=false`)** | **100% Commercial-Clean** | **`773,000` rows** | — | **`850.6 MB`** | **`4.67x`** | **`182.0 MB`** | **`118.0 MB`** | **`300.0 MB` (`2.93%` of R2 Free Tier)** | **`682.0 MB` (`6.66%` of R2 Free Tier)** |
| *(Optional Lane B)* **IMF PortWatch Daily Chokepoint & Port Series** (`2019–2027`) | `non_commercial` | `1,250,000` | `145 B` | `181.3 MB` | `6.4x` | `28.3 MB` | `8.7 MB` | `37.0 MB` | `54.0 MB` |
| *(Optional Lane B)* **OpenSanctions Full Calibration Corpus** (`507` sources) | `non_commercial` | `1,812,000` | `290 B` | `525.5 MB` | `5.6x` | `93.8 MB` | `24.2 MB` | `118.0 MB` | `165.0 MB` |
| **Full R&D Subtotal (Lane A + Optional Lane B Enabled)** | **Two-Lane Tagged** | **`3,835,000` rows** | — | **`1,557.4 MB`** | **`5.12x`** | **`304.1 MB`** | **`150.9 MB`** | **`455.0 MB` (`4.44%` of R2 Free Tier)** | **`901.0 MB` (`8.80%` of R2 Free Tier)** |

**Storage Verdict:** Even after 3 full years of bitemporal history and with **both** commercial-clean and optional R&D calibration datasets enabled (`901 MB`), total DuckLake R2 usage remains **under 9% of Cloudflare R2's permanent 10,240 MB free tier** (`\$0.00/month` storage cost).

### 5.2 Cloudflare R2 Monthly Operations & Cost Math (Class A & Class B)

A common failure mode with naive streaming into object storage is writing one tiny Parquet file per row (`100k+ PUTs/day`), which exhausts R2's `1,000,000` monthly Class A free tier. Our ELT design prevents small-file explosion via **batched 12-hour micro-partitions + SHA-256 hash short-circuiting + nightly `buildDuckLakeMaintenanceSql()` compaction**:

| Operation Source | R2 Class | Formula (30-Day Month) | Monthly Ops | % of R2 Free Tier | Monthly Cost |
| --- | --- | --- | ---: | ---: | ---: |
| **12-Hour Scheduled Batch ELT Writes** | Class A (`PUT`/`LIST`) | `2 runs/day × 8 tables × ~1.5 changed files/table × 30 days` | `720` | `0.07%` | `\$0.00` |
| **Speed-2 Live Scout Async Write-Backs** (batched 60s flush buffer, up to 45 flushes/day) | Class A (`PUT`) | `45 flushes/day × 2 tables (bronze + silver) × 30 days` *(worst-case active traffic)* | `2,700` | `0.27%` | `\$0.00` |
| **Nightly DuckLake Compaction & Snapshot Expiry** (`merge_adjacent_files` + `rewrite_data_files` + `cleanup_old_files`) | Class A (`PUT`/`LIST`) + Free `DELETE` | `1 run/day × 8 tables × 2 rewritten files × 30 days` (`DeleteObject` is free) | `480` | `0.05%` | `\$0.00` |
| **Total Monthly Class A Operations** | **Class A (`1,000,000` free)** | — | **`3,900` ops/mo** | **`0.39%` of free tier** | **`\$0.00`** |
| **DuckDB Parquet Footer & Row-Group HTTP Range Reads** (60s in-memory hot LRU cache on `/v1/tariffs` & `/v1/corridors`) | Class B (`GET`/`HEAD`) | `~5,500 uncached DuckLake queries/day × 1.1 Parquet range GETs × 30 days` | `181,500` | `1.82%` | `\$0.00` |
| **Scheduled ELT & Compaction Reads** | Class B (`GET`/`HEAD`) | `2 runs/day × 24 file reads × 30 days` | `1,440` | `0.01%` | `\$0.00` |
| **Total Monthly Class B Operations** | **Class B (`10,000,000` free)** | — | **`182,940` ops/mo** | **`1.83%` of free tier** | **`\$0.00`** |
| **R2 Bandwidth Egress to OctoDB VPS** | Egress (`\$0/GB`) | Unlimited free egress on Cloudflare R2 | `~18 GB/mo` | `0.00%` | `\$0.00` |

**R2 Cost Verdict:** Total Cloudflare R2 bill is **`\$0.00/month`** with more than **`250x` headroom on Class A writes** and **`54x` headroom on Class B reads** before touching paid tiers (`\$4.50/1M` Class A, `\$0.36/1M` Class B).

### 5.3 Self-Hosted OctoDB VPS RAM & Local SSD Budget

Because DuckLake stores analytical Parquet tables on R2 while PostgreSQL, Qdrant, DuckDB, and ArcadeDB run inside the self-hosted OctoDB stack (`octodb.design-bakery.com`), VPS RAM and local NVMe SSD must be budgeted across all four engines:

- **Qdrant Vector Index (`octo_chunks_v1`, `qwen3-embedding:0.6b` @ `1,024` dims):**
  - *Shared instance / workspace baseline:* `137,055` points across the shared multi-tenant `octo_chunks_v1` collection (`47` documents / `97` indexed chunks in this workspace).
  - *Added Year-1 corpus:* `25,000` full-text regulatory/enforcement documents (`<= 10,000` chars each) chunked via `paragraph-aware-v2` (`~4.0` chunks/doc) = `~100,000` new vector points -> **`~237,055` total points**.
  - *Raw Float32 vector math:* `237,055 × 1,024 dims × 4 bytes = 971.0 MB` raw vectors (`~1.32 GB` RAM with HNSW graph links `m=16` + payload indexes).
  - *With Qdrant `int8` Scalar Quantization (`always_ram: true`, originals `on_disk: true`):* Vector RAM drops `4x` to **`~385 MB` RAM** + **`1.65 GB` local SSD** with `< 0.5%` recall loss (especially because OctoDB runs cross-encoder reranking on the top candidates!).
- **DuckDB v1.5.6 In-Process Analytical Worker:**
  - Configured with `SET memory_limit = '512MB'; SET threads = 2;` and local `1 GB` SSD temp spill directory. Scanning a `20–74 MB` ZSTD Parquet table uses **`90–240 MB` peak transient RAM**.
- **ArcadeDB Causal Entity & BOM Graph:**
  - *Baseline:* `690` vertices.
  - *Year-1 target:* `33` Jurisdictions + `25,000` LegalInstruments/EnforcementActions + `15,000` high-risk `Supplier`/CSL contagion nodes + `5,000` `TariffRule`/`CertificationStandard`/`SoftwareOrAiSystem` nodes = **`~45,000` vertices** and **`~140,000` typed edges** (`GRAPH_V2` in `server/graphProjectors.ts`) -> **`~320 MB` JVM/heap RAM** and **`~210 MB` local SSD**.
- **PostgreSQL 16.16 (DuckLake Metadata Catalog + Bitemporal Epistemic Ledger):**
  - Stores DuckLake snapshot/file pointers (`< 5,000` active file records after nightly compaction) + `~35,000` epistemic claims -> **`256 MB` shared buffers RAM** and **`< 120 MB` local SSD**.

| OctoDB Engine | Year-1 Cardinality | Peak / Steady RAM | Local VPS SSD | Tuning Guardrail |
| --- | --- | ---: | ---: | --- |
| **Qdrant + Cross-Encoder Reranker** | `237,055` chunks (`1,024`-dim) | `385 MB` (int8 SQ) – `1,320 MB` (FP32) + `650 MB` embedding/rerank model | `1.65 GB` | Enable `int8` scalar quantization once `octo_chunks_v1` crosses `200k` points. |
| **DuckDB v1.5.6 (DuckLake Reader/Writer)** | `773k–3.8M` Parquet rows | `512 MB` hard cap | `1.00 GB` (spill/cache) | Enforce `SET memory_limit = '512MB'` & nightly `buildDuckLakeMaintenanceSql()`. |
| **ArcadeDB Causal Graph** | `~45k` vertices / `~140k` edges | `320 MB` | `0.21 GB` | Index `id` and `(sourceId, targetId, relation)` for 1–3 hop traversal. |
| **PostgreSQL 16.16 (Catalog + Ledger)** | `< 5k` Parquet files / `~35k` claims | `256 MB` | `0.12 GB` | Expire DuckLake snapshots older than 30 days (`ducklake_expire_snapshots`). |
| **Total Self-Hosted OctoDB Footprint** | **All 33 Jurisdictions + 7 Domains** | **`~2.1 GB` (quantized) – `~3.0 GB` (FP32)** | **`~3.0 GB` NVMe SSD** | Fits comfortably inside a single **`4 GB–8 GB` RAM VPS** alongside Node/Rust API. |

### 5.4 End-to-End Latency SLAs & Scheduled ELT Runtime Budget

| Path / Operation | Target p50 | Target p95 | Bottleneck & Architectural Mitigation |
| --- | ---: | ---: | --- |
| `GET /v1/tariffs/lookup` (`gold.effective_lane_tariffs`) | `35 ms` | `95 ms` | ZSTD row-group min/max pruning on `(origin_id, destination_id, hs6_code)` + 60s LRU cache. |
| `GET /v1/entities/screen` (`gold.entity_screening_contagion`) | `45 ms` | `120 ms` | Pre-computed `normalized_tokens` (`normalizeEntityTokens()`) + 1-hop parent contagion join in Gold view. |
| `GET /v1/corridors/pulse` (`gold.corridor_geopolitical_pulse`) | `40 ms` | `110 ms` | Rolling 7d/30d window materialized over `corridor_id` partition. |
| `GET /v1/regulations/search` *(Speed-1 Warm Qdrant Hit)* | `210 ms` | `450 ms` | Parallel `octoClient.queryRag` (`top_k=12`, cross-encoder rerank) + `silver.regulatory_documents` filter. |
| `GET /v1/regulations/search` *(Speed-2 Cold-Start Official Portal Scout)* | `2,100 ms` | `4,400 ms` | Polite direct `.gov`/`eur-lex` HTTP fetch (`800–1,500 ms`), TinyFish Vault fallback (`2.5–4.0 s`), **async post-response OctoDB write-back (`0 ms` blocking stream close)**. |
| `POST /v1/routes/evaluate` *(Full 5-Pillar + Causal Graph)* | `260 ms` | `580 ms` | `Promise.all` executing Tariff Gold + Entity Gold + Corridor Gold + Qdrant RAG + ArcadeDB 2-hop traversal concurrently. |
| **12-Hour Incremental Batch ELT Run** (`server/elt/runner.ts`) | `48 s` | `115 s` | SHA-256 `content_hash` skips unchanged schedules/lists; only changed Federal Register/EUR-Lex/CPSC docs trigger `qwen3-embedding:0.6b` chunking. |

---

## 6. Authoritative Carbon-to-Neon Schema & Build Handoff Blueprint

### 6.1 Canonical Carbon-Authored Schema & Data-Model Files (DO NOT DUPLICATE OR BREAK)

Carbon has authored and verified the **4 canonical schema, data-model, DuckLake DDL, verified-portal, and graph-projection modules** directly in `server/`. **Neon MUST import and wire directly against these 4 files** rather than inventing parallel interfaces or ad-hoc SQL schemas:

1. **`server/dataModel.ts` (`20.5 KB` — Canonical Domain, Licensing, ELT, `/v1/*` REST & MCP Contracts):**
   - Exports `LicenseTier`, `isCommercialCleanLicense()`, `filterByLicensePolicy()`, `AssetModality`, `ScoreDomain`, `RegulatoryInstrumentKind`, `PerspectiveAuthority`, `SourceProvenance`, `UnknownDataGap`, `ApiEnvelope<T>`.
   - Exports `BronzeRegulatorySnapshot`, `SilverRegulatoryDocument`, `SilverTariffRate`, `SilverSanctionedEntity`, `SilverGeopoliticalEvent`, `EffectiveLaneTariff`, `EntityScreeningHit`, `CorridorPulseRollup`.
   - Exports transparent `FivePillarRiskProfile`, `PillarAssessment`, `CausalPropagationPath` (`what_affects_what`), deterministic FollowTheMoney-style `normalizeEntityTokens()`, all 5 `/v1/*` request/response TypeScript contracts, and `V1_MCP_TOOL_DEFINITIONS`.
2. **`server/ducklakeSchema.ts` (`13.8 KB` — DuckLake 1.1 Medallion DDL, Compaction & Parameterized SQL):**
   - Exports `DUCKLAKE_SCHEMA_DDL` (`bronze.*`, `silver.*`, `gold.*` with `WITH (parquet_compression = 'zstd')`), `buildDuckLakeMaintenanceSql()` (`ducklake_merge_adjacent_files`, `ducklake_rewrite_data_files`, `ducklake_expire_snapshots`, `ducklake_cleanup_old_files`), and `DUCKLAKE_V1_QUERIES` (`lookupEffectiveTariffs`, `screenEntities`, `corridorPulse`, `domainRiskMatrix`, `checkSnapshotHashExists`).
3. **`server/verifiedPortals.ts` (`30.2 KB` — All 22 SCORE Markets + 11 Hubs = 33 Verified Jurisdictions & Query-Aware Extractor):**
   - Exports `VERIFIED_JURISDICTION_PORTALS` (`33` jurisdictions, `getScoreBenchmarkMarkets().length === 22`), `getVerifiedPortalForJurisdiction()`, `matchVerifiedOfficialUrl()`, `buildVerifiedLiveSearchQuery()` (fixes ignored `question` + removes hardcoded `"lithium-ion battery"`), and `extractMultiDomainMetadata()` (retains up to `10,000` clean chars across all 7 `ScoreDomain` categories and 5 `AssetModality` types, strictly isolating `pending_bill`).
4. **`server/graphProjectors.ts` (`7.5 KB` — Ontology v2 Causal Graph Schema & Deterministic ArcadeDB Projectors):**
   - Exports `GRAPH_V2_VERTEX_TYPES` (`15` classes extending frozen `ontology/v1.yaml`), `GRAPH_V2_EDGE_RELATIONS` (`17` causal relations), and pure mappers: `projectRegulatoryDocToGraph()`, `projectSanctionedEntityToGraph()`, `projectCorridorEventToGraph()`, and `projectTariffRuleToGraph()`.

### 6.2 Strict Repo & Verification Invariants Neon Must Preserve (`AGENTS.md` / `docs/VALIDATION.md`)

1. **`ontology/v1.yaml` IS IMMUTABLE:** Never modify `ontology/v1.yaml` (`8` classes, `7` relations) — existing `L3` ontology validator and `M7` metamorphic tests assert exact v1 counts. Place additive v2 YAML documentation in `ontology/v2.yaml` if needed, and execute v2 graph projections via `server/graphProjectors.ts`.
2. **3-Tier Frontend State Ownership (`npm run check:guards`):**
   - Tier 1 URL state (`TanStack Router` in `src/router.tsx`), Tier 2 Server cache (`TanStack Query` in `src/queries.ts`), Tier 3 Coupled UI workflow (`single root XState v5 machine` in `src/App.tsx`). Zero `useState` for shared server/URL workflow state; zero fake fallback scores (`unknownGaps[]` whenever data is missing).
3. **Epistemic & Proposal Isolation (`M1`–`M8`, `H1`–`H6`):**
   - Curated baseline rules stay `perspective = 'policy_owner'`; live web/ELT discoveries stay `perspective = 'ai_research'` until promoted.
   - `instrumentKind === 'pending_bill'` (including NPRMs like the Oct 2026 Treasury COINS Act NPRM or NYC Council pending bills) **never** inflates `activeRules` blockers or mandatory certification counts (`H1`).
4. **Octo Vault Lease Hygiene (`Jev 1.14`):**
   - External crawl/provider secrets (`TinyFish`, optional `Trade.gov` API token) must be accessed through Octo Vault leases (`OCTO_VAULT_GRANT_TOKEN` in `server/octoClient.ts`), never hardcoded or logged.

### 6.3 Step-by-Step Build Sequence for Neon (Milestones 1 → 5)

#### Milestone 1 — Wire `verifiedPortals.ts` & Full-Text `10,000`-Char Flywheel into Live Chat & Seed Pipeline
- **`server/knowledgeGuide.ts` & `server/researchEngine.ts`:**
  - Replace hardcoded battery search strings in `runColdStartWebLookup()` and `runLiveTinyFishLookup()` with `buildVerifiedLiveSearchQuery({ question, products, stops, includeSiteFilter: true })` from `server/verifiedPortals.ts`.
  - Trigger Speed-2 live lookup whenever `ragMatchesCount === 0` or top rerank score `< 0.42`, verify URLs with `matchVerifiedOfficialUrl()`, fetch full page text (polite HTTP first -> TinyFish Vault fallback), and parse via `extractMultiDomainMetadata()`.
- **`server/seedPipeline.ts`, `server/tanstackAiStream.ts` & `server/index.ts`:**
  - Update `ingestRegulatoryRecord()` to send full `cleanPassage` (`<= 10,000` chars, never truncated to 320 chars!) + `scoreDomain`, `modality`, `licenseTier`, and `attributionText` into OctoDB `/api/rag/documents`, `/api/rag/links`, and `projectRegulatoryDocToGraph()`.
  - Trigger non-blocking async ingestion after `res.end()` on Speed-2 cache-miss discoveries so subsequent queries hit Qdrant in `< 350 ms`.

#### Milestone 2 — DuckLake Adapter & Scheduled 12-Hour Public-Domain ELT (`server/elt/`)
- **`server/octoClient.ts`:** Add `execDuckLakeSql(sql, params)` and `initDuckLakeSchemas()` executing `DUCKLAKE_SCHEMA_DDL` and `buildDuckLakeMaintenanceSql()` from `server/ducklakeSchema.ts`.
- **`server/elt/` connectors (importing row interfaces from `server/dataModel.ts`):**
  1. `server/elt/usitcAndUkTariffs.ts` (`USITC HTS REST` + `UK Trade Tariff v2` -> `bronze.raw_tariff_feeds` & `silver.tariff_rates`).
  2. `server/elt/sanctionsScreening.ts` (`Trade.gov CSL` + `EU FSF` + `UK OFSI` using `normalizeEntityTokens()` -> `silver.sanctioned_entities` + `projectSanctionedEntityToGraph()`).
  3. `server/elt/regulatoryFeeds.ts` (`U.S. Federal Register` BIS/USTR/Treasury/CPSC + `EUR-Lex` -> `silver.regulatory_documents` + Qdrant `/api/rag/documents`).
  4. `server/elt/corridorPulse.ts` (`GDELT 2.0` corridor filter + gated `ENABLE_NC_RESEARCH_FEEDS === 'true'` `IMF PortWatch` ArcGIS pull -> `silver.geopolitical_events`).
  5. `server/elt/runner.ts` (SHA-256 `checkSnapshotHashExists` dedup, batched 60s flush buffer, 12-hour cron scheduler + manual admin trigger `POST /api/elt/run`).

#### Milestone 3 — Public Free `/v1/*` REST Router, OpenAPI 3.1 & 5-Tool MCP Server
- **`server/v1Router.ts` (mounted in `server/index.ts`):**
  - Implement `GET /v1/regulations/search`, `GET /v1/tariffs/lookup`, `GET /v1/entities/screen`, `GET /v1/corridors/pulse`, `POST /v1/routes/evaluate`, and `GET /v1/openapi.json` returning exact `ApiEnvelope<T>` shapes from `server/dataModel.ts` and enforcing `filterByLicensePolicy(rows, process.env.ENABLE_NC_RESEARCH_FEEDS === 'true')`.
  - Compute `FivePillarRiskProfile` using transparent weighted formulas documented in `PillarAssessment.formulaSummary` and multi-hop `CausalPropagationPath[]` from ArcadeDB.
- **`mcp/server.ts`:**
  - Expose `V1_MCP_TOOL_DEFINITIONS` from `server/dataModel.ts` over MCP stdio and HTTP SSE (`/v1/mcp`) calling the same service functions as `server/v1Router.ts`.

#### Milestone 4 — Rust Verified Core Parity (`rust-backend/`) & Schema Tests (`tests/`)
- **`rust-backend/src/`:** Mirror `FivePillarRiskProfile` and `pending_bill` / `license_tier` guard invariants in the Rust service where applicable.
- **`tests/data-model-schema.test.ts`:**
  - Verify `getScoreBenchmarkMarkets().length === 22` and `VERIFIED_JURISDICTION_PORTALS.length === 33`.
  - Verify `buildVerifiedLiveSearchQuery` includes `"Servo Controller"` / `"Section 232"` and never injects `"lithium-ion battery"` on robotics/AI routes.
  - Verify `filterByLicensePolicy` strips `non_commercial` and `restricted_internal` rows when `allowNcResearch = false`.
  - Verify `extractMultiDomainMetadata` classifies `COINS Act` -> `corporate_governance_pe_vc` (`pending_bill` on NPRM), `EU AI Act` -> `cybersecurity_ai_privacy`, `Section 232` -> `customs_tariffs`, and preserves up to `10,000` chars.

#### Milestone 5 — 3D Showcase `"Inspect /v1 API & MCP"` Drawer & SCORE Domain Filters (`src/`)
- Add SCORE domain filter pills (`Customs & Tariffs`, `Product Safety`, `Export Controls`, `Sustainability & EPR`, `Labor & UFLPA`, `Responsible AI & Cyber`, `PE / VC & Corporate`) wired through TanStack Router URL search params + TanStack Query (`/v1/*`).
- Add a sleek **"Inspect `/v1` API JSON & Copy MCP Config"** drawer on the 3D Globe / Blueprint view showing the live `ApiEnvelope`, primary citations, license attributions, and ready-to-paste Claude/Cursor MCP JSON config.

### 6.4 Mandatory Verification Gate After Every Milestone
```bash
npm run check:guards && npm run build && npm test
```
