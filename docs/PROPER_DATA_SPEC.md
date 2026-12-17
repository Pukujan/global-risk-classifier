# Authoritative Data Feeds, Schemas & Completeness Specification (`PROPER_DATA_SPEC`)

**Status:** Phase 0 Complete — Ready for Architecture Review before Steps 1–4 (OctoDB Backup, Red Tests `R1–R7`, Quarantine & Parquet Serving Cutover)  
**Verified Against Live Upstream Endpoints:** `2026-12-12`  
**Target OctoDB Workspace:** `ec50ef92-48a7-4d0e-92c2-3f382e4613fd` (`geopolicy-checker`)  
**Companion Documents:** `AGENTS.md`, `docs/DATA_QUALITY_HANDOFF_PACK.md`, `docs/ARCHITECTURE_DECISIONS_AND_ROADMAP.md`

---

## 0. Phase 0 Working-Tree Baseline

Before designing upstream feed contracts, the uncommitted OctoDB storage + Parquet analytics cutover in the working tree was baselined without modifying any OctoDB records or overwriting cutover modules:

- **Scratch cleanup:** Deleted the untracked 69-byte stub `scripts/check_octodb_readonly.py`.
- **Working tree state:** `11` modified files + `6` new cutover files (`server/riskAnalytics.ts`, `scripts/migrate-graph.ts`, `scripts/migrate-graph.test.ts`, `scripts/publish-regulatory-inventory.ts`, `tests/riskAnalytics.test.ts`, `tests/storage-cutover.test.ts`) + `docs/DATA_QUALITY_HANDOFF_PACK.md`.
- **`npm run check:guards`:** **PASS** (`93` source files verified against all `5` architectural guardrails).
- **`npm run build`:** **PASS** (`tsc --noEmit` + Vite production bundle succeeded cleanly).
- **`npm test`:** **`104 / 105` PASS**, `1` live-environment failure:
  - `FAIL tests/live-integration.test.ts` → `L4` (`rag.ragUsed` returned `false` against live OctoDB Qdrant Hybrid RAG). Noted as pre-existing baseline state; not modified in Phase 0.

---

## 1. Pillar 1 — Restricted-Party & Ownership Screening

Replaces the 3-query sample fetcher (`syncSanctionsFromOfficialLists(["Huawei", "SMIC", "DJI"])`) and the 4-row hardcoded `entityCache`.

### 1.1 Empirically Verified Upstream Bulk Feeds

| Source | Verified Endpoint | Live Probe (`2026-12-12`) | Size / Volume | License Tier | Refresh Cadence |
| --- | --- | --- | --- | --- | --- |
| **U.S. Trade.gov CSL (CSV)** | `https://data.trade.gov/downloadable_consolidated_screening_list/v1/consolidated.csv` | `HTTP 200` (`1.85s`) | `17.01 MB`, `26,343` rows, `29` cols | `public_domain` | Daily (~05:00 ET) |
| **U.S. Trade.gov CSL (JSON)** | `https://data.trade.gov/downloadable_consolidated_screening_list/v1/consolidated.json` | `HTTP 200` (`59ms` HEAD) | `34.32 MB` | `public_domain` | Daily (~05:00 ET) |
| **EU Financial Sanctions (FSF)** | RSS index: `https://webgate.ec.europa.eu/fsd/fsf/public/rss` → CSV v1.1: `https://webgate.ec.europa.eu/fsd/fsf/public/files/csvFullSanctionsList_1_1/content?token=dG9rZW4tMjAxNw` (XML v1.1 also listed) | `HTTP 200` (`487ms` RSS; `lastBuildDate: 2026-12-13 03:25 GMT`) | Bulk CSV/XML v1.1 | `open_attribution` (CC-BY 4.0) | Daily / Event-driven |
| **UK Sanctions List (FCDO)** | `https://sanctionslist.fcdo.gov.uk/docs/UK-Sanctions-List.xml` | `HTTP 200` (`400ms` HEAD) | `22.30 MB` | `open_attribution` (OGL v3.0) | Daily / Event-driven |
| **DHS UFLPA Entity List** | `https://www.dhs.gov/uflpa-entity-list` + Federal Register DHS/FLETF notices (`conditions[agencies][]=homeland-security-department`) | `HTTP 200` (`184ms`) | `138.8 KB`, `213` HTML `<tr>` rows | `public_domain` | Event-driven |

> **Critical Live Discovery — Legacy UK OFSI URL Retired:**  
> `https://ofsistorage.blob.core.windows.net/publishlive/ConList.csv` returned **`HTTP 409 PublicAccessNotPermitted`**. The UK retired the standalone OFSI blob and consolidated into the FCDO **UK Sanctions List** (`sanctionslist.fcdo.gov.uk/docs/UK-Sanctions-List.xml`). All UK ingestion MUST target the FCDO XML feed.
>
> **License Hygiene Note (DHS UFLPA):**  
> DHS does not publish a native CSV/JSON file. Third-party mirrors such as OpenSanctions carry non-commercial restrictions (`CC-BY-NC-SA`) for commercial redistribution. Therefore, the commercial-clean pipeline MUST parse `dhs.gov/uflpa-entity-list` HTML tables directly and cross-verify additions against Federal Register FLETF notices (`public_domain`).

### 1.2 Verified Source Schema & Mapping to `SilverSanctionedEntity`

**Trade.gov CSL CSV Columns (29 verified):**
```text
_id, source, entity_number, type, programs, name, title, addresses,
federal_register_notice, start_date, end_date, standard_order,
license_requirement, license_policy, call_sign, vessel_type,
gross_tonnage, gross_registered_tonnage, vessel_flag, vessel_owner,
remarks, source_list_url, alt_names, citizenships, dates_of_birth,
nationalities, places_of_birth, source_information_url, ids
```

**Canonical Mapping Contract:**
- `entityId`: `csl:{_id}` / `eu-fsf:{Entity_LogicalId}` / `uk-fcdo:{UniqueID}` / `dhs-uflpa:{sha256(canonicalName)[:16]}`
- `canonicalName`: `name` (CSL) / primary `NameAlias_WholeName` (EU FSF) / primary `Name6` (UK FCDO)
- `aliases`: pipe/semicolon-split `alt_names` (CSL), all secondary `NameAlias` nodes (EU/UK), deduplicated
- `entityKind`: map `Entity` → `"company"`, `Individual` → `"person"`, `Vessel` → `"vessel"`, `Aircraft` → `"vessel"` (or extend enum if needed)
- `countryCode`: ISO-2 extracted from structured `addresses` / `nationalities` / `vessel_flag` (nullable if absent — never guessed)
- `listProgram`: deterministic map from `source`:
  - `Entity List (EL) - Bureau of Industry and Security` → `"BIS_ENTITY_LIST"`
  - `Military End User (MEU) List - Bureau of Industry and Security` → `"BIS_MEU"`
  - `Denied Persons List (DPL) - Bureau of Industry and Security` → `"BIS_DENIED_PERSONS"`
  - `Specially Designated Nationals (SDN) - Treasury Department` / `CAP` / `SSI` → `"OFAC_SDN"`
  - EU FSF → `"EU_FSF"`, UK FCDO → `"UK_OFSI"`, DHS UFLPA → `"DHS_UFLPA"`
- `restrictionEffect`: derived from `source` + `license_policy` (e.g., `"presumption of denial"` → `"license_presumption_denial"`, SDN/EU/UK asset freeze → `"prohibited"`, UFLPA → `"customs_detention_hold"`).
- `sourceUrl`: `source_list_url || source_information_url` (never empty; falls back to the feed's official landing page URL).
- `federalRegisterCitation` (new optional field): `federal_register_notice` from CSL.
- `validFrom` / `validTo`: `start_date` / `end_date` (ISO `YYYY-MM-DD`, nullable).

### 1.3 Low-False-Positive Entity Resolution & Ownership Contagion

The current `tokenSimilarity()` (`server/prefetchPipeline.ts:714-724`) uses raw substring containment (`c.includes(t) || t.includes(c)`), which causes severe false positives on short or generic tokens (`"ai"`, `"tech"`, `"global"`, `"inc"`).

**Replacement Deterministic Resolution Algorithm (FollowTheMoney / OpenSanctions-inspired):**
1. **Legal-Form & Punctuation Normalization:** Strip corporate suffixes (`ltd`, `limited`, `llc`, `inc`, `corp`, `corporation`, `co`, `gmbh`, `ag`, `sa`, `bv`, `nv`, `plc`, `pte`, `srl`, `kk`, `jsc`, `ojsc`, `pjsc`, `oo`, `ooo`), diacritics (NFKD), and punctuation. Keep tokens with length `>= 2` (or numeric IDs).
2. **Corpus-Weighted Token IDF Jaccard (`S_idf`):** Precompute inverse document frequency `idf(t) = log((N + 1) / (df(t) + 1)) + 1` over the full bulk corpus (`N >= 25,000`). Generic words (`technology`, `international`, `trading`, `electronics`, `group`, `holdings`) automatically receive low weight; distinctive tokens (`huawei`, `hisilicon`, `smic`, `kunlun`) receive high weight.
   - **Rule:** Never allow substring matching (`c.includes(t)`) for tokens shorter than `5` characters. Only allow exact token match or Jaro-Winkler `>= 0.92` on tokens of length `>= 5`.
3. **Full-String Jaro-Winkler (`S_jw`)** on normalized canonical string and each alias.
4. **Composite Score:** `score = 0.65 * S_idf + 0.35 * S_jw`, adjusted by:
   - **Identifier exact match** (LEI, IMO vessel number, passport/tax ID, BIS entity number) → `1.00`.
   - **Country mismatch penalty:** If query supplies `country` and candidate has a non-null conflicting `countryCode` (and no address in query country) → multiply score by `0.85`.
   - **Decision thresholds:**
     - `>= 0.88`: `"confirmed_match"` (blocks / flags directly)
     - `0.75 – 0.87`: `"potential_match_review"` (surfaces with warning, never silently cleared)
     - `< 0.75`: no match (only eligible for `"verified_clear"` if `DatasetManifest.completenessStatus === "verified_full"`).
5. **Ownership Contagion (OFAC/BIS 50% Rule):**
   - Never fabricate `parentEntityId` or `ownershipStakePct` in code.
   - Only assert `inheritedViaOwnershipContagion: true` when an explicit, provenance-backed `OWNS_STAKE` edge (`stakePct >= 50.0`, with `sourceUrl` + `retrievedAt`) exists in ArcadeDB or an official regulatory/corporate registry (e.g., GLEIF Level 2 parent-child relationships or explicit Federal Register affiliate listing). Otherwise return `ownershipGraphCoverage: "not_evaluated"` in `unknownGaps[]`.

---

## 2. Pillar 2 — Customs Tariffs, Chapter 99 Overlays & HS6 Duty Ranges

Replaces the 3-HS6 sample fetcher (`syncTariffsFromOfficialApis(["850760", "847950", "871160"])`) and fixes missing Chapter 99 additional duties + HS6 subheading ambiguity.

### 2.1 Empirically Verified Upstream Bulk & Structured Feeds

| Source | Verified Endpoint | Live Probe (`2026-12-12`) | Size / Volume | License Tier | Refresh Cadence |
| --- | --- | --- | --- | --- | --- |
| **USITC Full HTS Schedule (JSON)** | `https://hts.usitc.gov/reststop/exportList?format=JSON&from=0101&to=9999&styles=false` | `HTTP 200` (`2.20s`) | `12.65 MB`, **`35,819` rows** (`3,126` Ch. 99 rows; `4,659` rows with footnotes) | `public_domain` | Per HTS Revision (~monthly) |
| **USITC Chapter / Heading Range** | `https://hts.usitc.gov/reststop/exportList?format=JSON&from={from}&to={to}&styles=false` | `HTTP 200` (`225–425ms`) | Range-scoped JSON array | `public_domain` | On-demand / Revision |
| **UK Trade Tariff API v2 (Commodity)** | `https://www.trade-tariff.service.gov.uk/api/v2/commodities/{10-digit}` | `HTTP 200` (`342ms`) | `365 KB` JSON:API (`690` included resources for `8507600030`) | `open_attribution` (OGL v3.0) | Daily |
| **UK Trade Tariff API v2 (Subheading/Heading)** | `https://www.trade-tariff.service.gov.uk/api/v2/subheadings/{6-digit}` or `/headings/{4-digit}` | Public JSON:API | Enumerates all declarable 10-digit child commodities | `open_attribution` (OGL v3.0) | Daily |

### 2.2 Verified USITC HTS Schema & Hierarchical Inheritance Rules

**Sample Verified Row (`8507.60.00` + child `8507.60.00.30`):**
```json
{
  "htsno": "8507.60.00",
  "indent": "1",
  "description": "Lithium-ion batteries",
  "general": "3.4%",
  "special": "Free (A,AU,B,BH,C,CL,CO,D,E,IL,JO,KR,MA,OM,P,PA,PE,S,SG)",
  "other": "40%",
  "footnotes": []
}
```
```json
{
  "htsno": "8507.60.00.30",
  "indent": "3",
  "description": "Battery energy storage systems fully encased within a housing, as described in statistical note 2 to this chapter",
  "units": ["No.", "kg"],
  "general": "",
  "special": "",
  "other": "",
  "footnotes": []
}
```

**Critical Engineering Rules Discovered From Live Probe:**
1. **Indent Stack Inheritance:** In USITC's JSON export, 10-digit statistical reporting lines (`8507.60.00.10`, `.30`, `.90`) leave `general`, `special`, and `other` blank (`""`) because the legal duty rate is declared on their nearest ancestor 8-digit tariff line (`8507.60.00`, `indent: 1`). The parser MUST maintain a parent stack by `Number(row.indent)` and inherit `general`, `special`, `other`, and ancestor `footnotes` down to every declarable 10-digit leaf.
2. **Special Program Code Parsing:** Parse parenthetical codes in `special` (e.g., `S`/`S+` = USMCA, `AU` = Australia, `KR` = KORUS, `SG` = Singapore, `CL` = Chile, `IL` = Israel, `JP` = Japan, `A` = GSP) into structured `FTA_PREF` rows with the exact program rate (`0.0%` for `Free`, or parsed numeric rate when reduced rather than free).
3. **Chapter 99 Overlay Join (Solving Missing Section 301 / 232 / IEEPA Duties):**
   - Live probe confirmed `9903.88.01` carries `"general": "The duty provided in the applicable subheading plus 25%"` and `9903.88.02` carries `"The duty provided in the applicable subheading + 25%"`.
   - **Crucial finding:** `8507.60.00` has `footnotes: []` in the JSON export even though it is subject to Section 301 China tariffs! Chapter 99 applicability lives in **two places**:
     1. Inline `footnotes[]` on the base HTS line (4,659 rows have inline footnotes referencing `9903.*` / `9902.*`).
     2. **Chapter 99 Subchapter III U.S. Notes** (e.g., U.S. Note 20(b)/(d)/(f)/(s)/(u) for Section 301 China lists 1–4A and 2024–2026 4-year review increases, U.S. Note 16/19 for Section 232 steel/aluminum/derivatives, and USTR/Presidential Proclamation Federal Register notices for IEEPA reciprocal tariffs).
   - **Required Ingestion Contract:** Ingest both (a) all `35,819` USITC JSON rows (including all `3,126` Chapter 99 rows) AND (b) a versioned, provenance-cited **Chapter 99 Overlay Index** extracted from USITC Chapter 99 Notes + Federal Register USTR/Proclamation XML/JSON (`htsno_8_or_10` × `origin_country` → `ch99_heading`, `additional_rate_pct`, `effective_from`, `effective_to`, `legal_citation`, `source_url`).
   - If a destination is `US` and `origin` is subject to active Chapter 99 programs (`CN`, or Section 232 steel/aluminum chapters) but the Chapter 99 Overlay Index is stale or missing for that HS code, `/v1/tariffs/lookup` MUST append an explicit `unknownGaps[]` warning (`"chapter_99_overlay_unverified"`) and MUST NOT return `"verified_clear"`.

### 2.3 UK Trade Tariff API v2 Contract
- Query `/api/v2/commodities/{10-digit}` (or enumerate declarable 10-digit children under `/api/v2/subheadings/{6-digit}`).
- Extract `data.attributes.basic_duty_rate` (MFN Third-Country Duty) and join `data.relationships.import_measures.data` against `included[]` where `type === "measure"`:
  - `measure_type.id === "103"` → `MFN_BASE` (Third-country duty)
  - `measure_type.id === "142"` / `"143"` → `FTA_PREF` (Tariff preference / preferential quota), joined with `geographical_area.id` (ISO-2 or country group)
  - `measure_type.id === "551"` / `"552"` / `"553"` / `"554"` → `AD_CVD` (Anti-dumping / countervailing duties)
- Every row records `validity_start_date` → `validFrom`, `validity_end_date` → `validTo`, and `sourceUrl: "https://www.trade-tariff.service.gov.uk/commodities/{10-digit}"`.

### 2.4 HS6 Subheading Ambiguity Contract (Duty Ranges, Never Single Arbitrary Hit)
When a caller supplies only an **HS6** code (e.g., `850760`) instead of an 8-digit (EU CN) or 10-digit (US HTS / UK) national line:
- The tariff lookup response MUST return:
  - `resolutionLevel`: `"hs6_range"` (vs `"hs10_exact"`)
  - `minStackedRatePct` and `maxStackedRatePct` across all active declarable child national lines for `(hs6, origin, destination, asOfDate)`
  - `childLinesCount`: count of matching declarable national lines
  - `discriminators`: concise array of child `hs10Code` + `description` pairs showing why the rate varies (e.g., EV battery `8507.60.00.10` vs BESS `8507.60.00.30` vs Other `8507.60.00.90`)
- Never collapse an HS6 query to the first arbitrary matching row.

---

## 3. Pillar 3 — Calibrated Maritime & Geopolitical Corridor Disruption

Replaces `severityScore = Math.min(7.5, 4.0 + count)` on `maxrecords=3` GDELT queries and fixes the `windowDays` temporal bug (`D3`).

### 3.1 Empirically Verified Upstream Feeds

| Source | Verified Endpoint | Live Probe (`2026-12-12`) | License Tier | Role in Scoring |
| --- | --- | --- | --- | --- |
| **U.S. MARAD MSCI Advisories** | `https://www.maritime.dot.gov/msci-advisories` (deterministic HTML table parser; no official RSS/JSON exists) | `HTTP 200` (`85.8 KB`, verified `YYYY-NNN` advisory links) | `public_domain` | Primary `official_notice` (active window `issuedAt`..`expiresAt`) |
| **UKMTO Maritime Security Alerts** | `https://www.ukmto.org` (HTML/PDF watchkeeper advisories; no official RSS/JSON exists) | Official portal confirmed | `open_attribution` (OGL v3.0) | Primary `verified_incident` / `official_notice` |
| **Panama & Suez Canal Notices** | `pancanal.com` Advisories to Shipping / `suezcanal.gov.eg` Navigation Circulars | Official HTML/PDF notices | `open_attribution` | Primary `official_notice` (draft/transit restrictions) |
| **GDELT DOC 2.0 Timeline** | `https://api.gdeltproject.org/api/v2/doc/doc?query=...&mode=timelinevol&timespan=90d&format=json` (+ `mode=timelinetone`) | `HTTP 200` on simple query (`timeline[].data[]` daily `Volume Intensity` series); transient `fetch failed` observed on complex OR queries | `public_domain` | Secondary `media_signal` Z-score only; circuit-breaker protected |
| **IMF PortWatch ArcGIS FeatureServer** | `https://services9.arcgis.com/weJ1QsnbMYJlCHdG/arcgis/rest/services/Daily_Chokepoints_Data/FeatureServer/0/query` | `HTTP 200` (`314ms`, fresh to `2026-12-06`, all `28` chokepoints) | **`non_commercial`** (strictly gated by `ENABLE_NC_RESEARCH_FEEDS=true`) | Quantitative daily vessel transit calls & YoY `transitDeltaPct` |

### 3.2 Verified IMF PortWatch Chokepoint Directory Mapping

Directly verified from live `Daily_Chokepoints_Data/FeatureServer/0` (`date = '2026-12-06'`):

| Canonical `CorridorId` | IMF PortWatch `portid` | PortWatch `portname` | Verified Fields Available |
| --- | --- | --- | --- |
| `red_sea_suez` | `chokepoint1` | `Suez Canal` | `date`, `n_container`, `n_dry_bulk`, `n_general_cargo`, `n_roro`, `n_tanker`, `n_cargo`, `n_total`, `capacity_container`, `capacity` |
| `panama_canal` | `chokepoint2` | `Panama Canal` | Same 20-field schema |
| `bosporus` | `chokepoint3` | `Bosporus Strait` | Same 20-field schema |
| `bab_el_mandeb` | `chokepoint4` | `Bab el-Mandeb Strait` | Same 20-field schema |
| `strait_of_malacca` | `chokepoint5` | `Malacca Strait` | Same 20-field schema |
| `strait_of_hormuz` | `chokepoint6` | `Strait of Hormuz` | Same 20-field schema |
| `cape_of_good_hope` | `chokepoint7` | `Cape of Good Hope` | Same 20-field schema |
| `taiwan_strait` | `chokepoint11` | `Taiwan Strait` | Same 20-field schema |

### 3.3 Calibrated Temporal, Provenance & Anomaly Scoring Rules

1. **Mandatory Temporal Window Filtering (Fixes `D3`):**
   - Every query to `queryCorridorPulseRollup({ target, windowDays, asOfDate })` MUST filter events to:
     - `ev.occurredAt >= asOfDate - windowDays` AND `ev.occurredAt <= asOfDate`, **OR**
     - For standing official advisories with an explicit `expiresAt`, `ev.occurredAt <= asOfDate && ev.expiresAt >= asOfDate`.
   - Expired or out-of-window events (e.g., `2026-01-10` queried on `asOfDate = 2026-12-12` with `windowDays = 7` or `30`) MUST yield `verifiedIncidentsCount === 0`, `verifiedMeanSeverity === null`.
2. **Mandatory Provenance:** Every `SilverGeopoliticalEvent` MUST carry a non-empty `sourceUrl` (official advisory URL, ArcGIS query/portal URL, or GDELT timeline permalink). `/v1/corridors/pulse` MUST populate `provenance[]` from the actual in-window events — never `[]` when events are returned.
3. **Calibrated GDELT Baseline Z-Score (Never `4.0 + count`):**
   - Pull 90-day daily volume intensity (`timelinevol`) and tone (`timelinetone`) series.
   - Compute 83-day baseline mean $\mu_{base}$ and std $\sigma_{base}$ (days `-90` to `-8`), and 7-day recent mean $\mu_{7d}$ (days `-7` to `0`).
   - Volume anomaly: $Z_{vol} = (\mu_{7d} - \mu_{base}) / \max(\sigma_{base}, \epsilon)$.
   - Map $Z_{vol}$ + negative tone shift onto `[0.0, 10.0]` only as `verifiedTier: "media_signal"` (never `official_notice` or `verified_incident`).
   - **Circuit-Breaker Rule:** Because GDELT exhibited live connection failures, any timeout/error records `"gdelt_media_signal_unavailable"` in `unknownGaps[]` and preserves official advisory / PortWatch lanes without failing the endpoint or fabricating a score.
4. **Calibrated IMF PortWatch `transitDeltaPct` (Two-Lane Gated):**
   - Only included when `ENABLE_NC_RESEARCH_FEEDS=true`.
   - Compute genuine 7-day or 30-day rolling mean `n_total` vs. the exact same calendar window 1 year prior (YoY) from `Daily_Chokepoints_Data`:
     $$\text{transitDeltaPct} = \frac{\bar{n}_{\text{window}} - \bar{n}_{\text{yoy\_baseline}}}{\bar{n}_{\text{yoy\_baseline}}} \times 100$$
   - Never hardcode `-45%` or `-14.2%`.

---

## 4. Pillar 4 — Structured Statutory APIs & Write-Audit-Publish (WAP) Gate

Replaces blind `.gov` HTML scraping (`ingestLiveDiscoveryAsync`) and eliminates bot-wall / off-topic contamination (`D5`).

### 4.1 Empirically Verified Structured Statutory APIs

| Jurisdiction / Agency | Verified Structured Endpoint | Live Probe (`2026-12-12`) | License Tier | Key Advantage Over HTML Scraping |
| --- | --- | --- | --- | --- |
| **U.S. Federal Register API v1** | `https://www.federalregister.gov/api/v1/documents.json` with explicit `conditions[agencies][]` (`industry-and-security-bureau`, `trade-representative-office-of-united-states`, `consumer-product-safety-commission`, `treasury-department`, `customs-and-border-protection`) & `conditions[type][]` (`RULE`, `PROPOSED_RULE`, `NOTICE`) | `HTTP 200` (`123ms`, `771` BIS/USTR rules) | `public_domain` | Structured `document_number`, `agencies`, `effective_on`, `cfr_references`, `full_text_xml_url`; zero WAF |
| **EU EUR-Lex CELLAR REST** | `https://publications.europa.eu/resource/celex/{CELEX}` with `Accept: application/xhtml+xml`, `Accept-Language: en` | `HTTP 200` (`1.13 MB` clean XHTML for `32023R1542`) | `open_attribution` (CC-BY 4.0) | **Completely bypasses EUR-Lex web anti-bot/WAF challenge pages** |
| **EU Publications Office SPARQL** | `https://publications.europa.eu/webapi/rdf/sparql` (exact indexed literal queries ONLY; never `FILTER(STRSTARTS(...))`) | `HTTP 200` (exact CELEX lookup instant; `STRSTARTS` timed out at `25s`) | `open_attribution` (CC-BY 4.0) | Discovers CELEX IDs, amendment dates, and `in_force` status |
| **UK Legislation Atom/XML API** | `https://www.legislation.gov.uk/new/data.feed` and `https://www.legislation.gov.uk/{type}/{year}/{num}/data.xml` | `HTTP 200` (`80 KB` Atom/XML) | `open_attribution` (OGL v3.0) | Structured Crown Legislation XML with `validFrom` & extent |
| **U.S. CPSC Recalls REST API** | `https://www.saferproducts.gov/RestWebServices/Recall?format=json&ProductName=...&RecallDateStart=...` | `HTTP 200` (`47 KB` JSON for `battery` since `2025-01-01`) | `public_domain` | Structured `RecallID`, `Products`, `ManufacturerCountries`, `Hazards`, `Remedies`, `URL` |
| **Japan e-Gov Law API v2** | `https://laws.e-gov.go.jp/api/2/laws` | `HTTP 200` (`1.67s` JSON) | `open_attribution` | Structured `law_id`, `law_num`, `revision_info`, `promulgation_date` |

### 4.2 Deterministic Classification & Quarantine Gate (WAP)

Every candidate document MUST pass a deterministic **Write-Audit-Publish (WAP)** gate before entering any active serving store (ArcadeDB `LegalInstrument`, Qdrant RAG, or Epistemic Ledger):

1. **Anti-Bot / WAF / Thin-Content Rejection (Hard Reject → `ingested: false, quarantineReason: "bot_wall_or_thin_content"`):**
   - Reject if clean text length `< 400` characters.
   - Reject if text matches anti-bot signatures (case-insensitive): `verify that you're not a robot`, `javascript is disabled`, `enable javascript and cookies`, `checking your browser before accessing`, `cloudflare ray id`, `access denied - sucuri`, `captcha`, `please wait while we verify`.
2. **Explicit Domain Anchor Requirement (Fixes `D5` Default Fallback):**
   - Remove the permissive `product_safety` + `hardware` defaults in `extractMultiDomainMetadata()` (`server/verifiedPortals.ts:564, 582`).
   - A document MUST match at least **one explicit statutory/regulatory anchor** for its assigned `scoreDomain`:
     - `export_controls`: BIS, EAR, `15 CFR 730–774`, ECCN (`[0-9][A-E][0-9]{3}`), ITAR, DDTC, Entity List, OFAC, sanctions, `31 CFR 850`, CFIUS.
     - `customs_tariffs`: HTSUS, HS code, USITC, USTR, Section 301, Section 232, `19 CFR`, CBP, USMCA, rules of origin, anti-dumping, countervailing, UFLPA.
     - `product_safety`: CPSC, UL (`UL \d{3,5}`), IEC/ISO safety standard, CE marking, Low Voltage Directive, Battery Regulation `2023/1542`, RoHS, REACH, FDA medical/device, PSE, CCC.
     - `sustainability_energy_epr`: CBAM, EPR, WEEE, EUDR, CSDDD, battery passport, carbon border, recyclability.
     - `labor_human_rights`: UFLPA, forced labor, Uyghur, modern slavery, FLETF, `19 USC 1307`.
     - `cybersecurity_ai_privacy`: EU AI Act, `2024/1689`, GDPR, CRA, Cyber Resilience Act, NIST AI RMF, NIS2.
     - `corporate_governance_pe_vc`: CFIUS, OISP, `31 CFR 850`, COINS Act, outbound investment, beneficial ownership.
   - If **zero anchors match** (e.g., 2021 EPA hydrofluorocarbon proposed rule or 2008 DHS US-VISIT biometric enrollment rule), classify as `scoreDomain: null`, `modality: null`, and **quarantine (`ingested: false, status: "quarantined_irrelevant"`)** — NEVER inherit the active chat product (`semiconductor`) or default to `product_safety` + `hardware`.
3. **Quint Invariant 1 Enforcement (`livePolicyRules ⊆ approvedHistory`):**
   - All unreviewed `ai_research` or `preview-*` records MUST stay strictly in `review_queue` (`status: "quarantined_discovery"`).
   - `/v1/regulations/search` MUST filter `activeRules[]` to `perspective ∈ {"policy_owner", "legal_counsel"}` (approved history only). Unapproved `ai_research` hits may only appear in a clearly separated `unverifiedResearchLeads[]` array (never `activeRules[]`), with `unknownGaps[]` noting they are unapproved.
4. **3-Store Write Quorum (`Graph + RAG + Epistemic`):**
   - `ingestRegulatoryRecord()` MUST check `(await octoClient.upsertGraph(...)).ok`, `(await octoClient.ingestRag(...)).ok`, and `(await octoClient.createClaim(...)).ok`.
   - Only mark `synced = true` after all three succeed and read-back verification confirms persistence. If any store fails, record partial failure, do NOT mutate serving caches, and return `{ ok: false, failedStores }`.

---

## 5. `DatasetManifest`, Completeness Thresholds & Verdict Semantics

All authoritative bulk feeds are written as ZSTD-compressed Parquet batches via `server/riskAnalytics.ts` (`publishObservations` / typed Parquet datasets) into OctoDB `/api/workspaces/:id/datasets`, verified via pinned DuckDB snapshot read-back (`verifyObservationJob`), and sealed with an immutable **`DatasetManifest`**.

### 5.1 `DatasetManifest` Contract

```ts
export type DatasetCompletenessStatus =
  | "verified_full"       // Meets minRowCount, freshness SLA, and DuckDB read-back
  | "partial_sample"      // Below minRowCount or missing required overlay (e.g. Ch. 99)
  | "stale"               // Exceeded maxAgeHours SLA
  | "unverified";         // Missing snapshot, failed DuckDB read-back, or in-memory fallback

export interface DatasetManifest {
  dataset:
    | "grc-sanctions-csl"
    | "grc-sanctions-eu-fsf"
    | "grc-sanctions-uk-fcdo"
    | "grc-sanctions-dhs-uflpa"
    | "grc-tariffs-usitc"
    | "grc-tariffs-us-ch99-overlays"
    | "grc-tariffs-uk-v2"
    | "grc-corridors-advisories"
    | "grc-corridors-portwatch-nc"
    | "grc-regulatory-inventory";
  versionId: string;           // OctoDB datasetVersion.id
  snapshotId: string;          // OctoDB snapshot.id
  sha256: string;              // SHA-256 of ZSTD Parquet bytes
  rowCount: number;            // Verified by DuckDB read-back
  minRowCountThreshold: number;
  syncedAt: string;            // ISO-8601 UTC
  maxAgeHours: number;
  sourceUrl: string;
  licenseTier: "public_domain" | "open_attribution" | "non_commercial";
  duckdbVerifiedJobId: string; // Pinned verifyObservationJob jobId
  completenessStatus: DatasetCompletenessStatus;
}
```

### 5.2 Per-Dataset Completeness Thresholds (Empirically Calibrated)

| Dataset Slug | Minimum Row Count (`minRowCountThreshold`) | Freshness SLA (`maxAgeHours`) | Required for `verified_full` |
| --- | --- | --- | --- |
| `grc-sanctions-csl` | `20,000` (live: `26,343`) | `48h` | Full Trade.gov CSL bulk CSV/JSON + DuckDB count match |
| `grc-sanctions-eu-fsf` | `3,000` | `48h` | Full EU FSF CSV/XML v1.1 + DuckDB count match |
| `grc-sanctions-uk-fcdo` | `3,000` | `48h` | Full UK FCDO XML + DuckDB count match |
| `grc-sanctions-dhs-uflpa` | `100` (live: `213` table rows) | `168h` (7d) | Direct `dhs.gov/uflpa-entity-list` parse + DuckDB count match |
| `grc-tariffs-usitc` | `30,000` (live: `35,819`) | `720h` (30d) | Full `0101`–`9999` USITC JSON + indent inheritance + DuckDB count match |
| `grc-tariffs-us-ch99-overlays` | `500` | `168h` (7d) | Chapter 99 Note 20 / Section 232 / IEEPA overlay index |
| `grc-tariffs-uk-v2` | On-demand cached per 10-digit commodity | `168h` (7d) | Live UK Trade Tariff v2 response with `import_measures` |
| `grc-corridors-advisories` | `>= 0` (active advisories may legitimately be `0`, requires `syncedAt` within SLA) | `24h` | Successful fetch of MARAD MSCI + UKMTO + Canal checks |
| `grc-corridors-portwatch-nc` | `200` (28 chokepoints × ≥7 days; gated by `ENABLE_NC_RESEARCH_FEEDS=true`) | `192h` (8d — weekly Tue updates) | ArcGIS `Daily_Chokepoints_Data` YoY window + DuckDB read-back |
| `grc-regulatory-inventory` | `27` curated baseline + approved promotions | `168h` (7d) | 3-store reconciliation (`ArcadeDB == Qdrant == Epistemic == Parquet`) |

### 5.3 Strict Verdict Semantics (Fixes `D2` — Zero False `verified_clear`)

1. **Entity Screening (`/v1/entities/screen` & `/v1/routes/evaluate`):**
   - Match `>= 0.88` → `"restricted_match"` (or `"prohibited"`).
   - Match `0.75 – 0.87` → `"potential_match_review"`.
   - Zero matches AND **all** required sanctions manifests (`csl`, `eu-fsf`, `uk-fcdo`, `dhs-uflpa`) are `"verified_full"` → `"verified_clear"` (with `ownershipGraphCoverage` gap still noted if Level 2 ownership wasn't evaluated).
   - Zero matches AND **any** required sanctions manifest is NOT `"verified_full"` → **`"unverified_coverage"`** + explicit `unknownGaps[]` naming every missing/stale/partial dataset. **NEVER `"verified_clear"`.**
2. **Tariff Assessment (`/v1/tariffs/lookup` & `/v1/routes/evaluate`):**
   - Active duty `> 0%` (including `< 20%`, e.g., `3.4%` MFN) → **`"duty_applicable"`** (or `"elevated_tariff"` when `>= 20%`). **NEVER `"verified_clear"`.**
   - Verified `0.0%` duty (`Free` MFN or verified qualifying FTA) AND `usitc` + `us-ch99-overlays` (for US) manifests are `"verified_full"` AND exact 8/10-digit line matched → `"verified_clear"`.
   - Missing schedule, HS6-only range with unverified child line, or unverified Chapter 99 overlay → **`"unverified_coverage"`** + `unknownGaps[]`.

---

## 6. Next Steps (Awaiting Review Sign-Off Before Execution)

Once this specification is approved, execution proceeds in strict **Red-First SDD** order per `docs/DATA_QUALITY_HANDOFF_PACK.md` Section 3:
1. **Step 1:** Read-only OctoDB backup snapshot (`ArcadeDB`, `Qdrant`, `Epistemic`, `R2` metadata) to gitignored `docs/visual-checks/octodb-backup-<timestamp>/` and clean commit/verification of the existing Parquet cutover.
2. **Step 2:** Write failing Red Tests `R1–R7` (`tests/data-integrity-red.test.ts`) proving all 7 audit defects fail red before changing server logic.
3. **Step 3:** Quarantine contaminated OctoDB rows (2021 EPA HFC, 2008 DHS US-VISIT, EU anti-bot snapshot, 7 `preview-*` rows), gate `initBaselineEltCaches()` behind `NODE_ENV === "test"`, implement the verified bulk feed ingestion + WAP gate + 3-store quorum + Parquet/DuckDB serving + `ADMIN_API_TOKEN` auth guard + real `octoClient.queryGraph()` causal propagation.
4. **Step 4:** Expand AST guardrails (`5 → 9` rules), add `tests/quint-conformance.test.ts` + StrykerJS mutation testing + `npm run check:data`, and correct the workspace chunk count in `docs/DATA_API_MASTER_PLAN.md`.
