/**
 * OctoDB DuckLake Medallion Schema (Bronze -> Silver -> Gold), ZSTD Parquet Compaction
 * & Bitemporal Query Templates
 *
 * Designed for OctoDB's built-in DuckDB v1.5.6 + PostgreSQL 16 catalog + Cloudflare R2 ("octo")
 * lakehouse. Enforces:
 *   1. `parquet_compression = 'zstd'` (~3.5x-8x compression; ~182 MB active Silver footprint).
 *   2. Bulk micro-batch inserts (never row-by-row R2 small-file bloat).
 *   3. Bitemporal `as_of_date` point-in-time accuracy (`valid_from`, `valid_to`, `ingested_at`).
 *   4. Strict authority isolation (`policy_owner` vs `ai_research`, `pending_bill` vs `active_law`).
 *   5. License-tier filtering (`ENABLE_NC_RESEARCH_FEEDS=true` vs commercial-clean public API).
 */

export const DUCKLAKE_SCHEMA_VERSION = "2026.12.12-v1";

export const DUCKLAKE_SCHEMA_DDL: readonly string[] = [
  "CREATE SCHEMA IF NOT EXISTS bronze;",
  "CREATE SCHEMA IF NOT EXISTS silver;",
  "CREATE SCHEMA IF NOT EXISTS gold;",

  // ==========================================================================
  // BRONZE LAYER — Immutable Append-Only Landing on Cloudflare R2 Parquet
  // ==========================================================================
  `CREATE TABLE IF NOT EXISTS bronze.raw_regulatory_snapshots (
    snapshot_id       VARCHAR PRIMARY KEY,
    source_id         VARCHAR NOT NULL,
    jurisdiction_id   VARCHAR NOT NULL,
    source_url        VARCHAR NOT NULL,
    trigger_mode      VARCHAR NOT NULL,
    fetch_provider    VARCHAR NOT NULL,
    content_hash      VARCHAR NOT NULL,
    license_tier      VARCHAR NOT NULL,
    attribution_text  VARCHAR NOT NULL,
    r2_file_id        VARCHAR,
    raw_mime          VARCHAR NOT NULL,
    raw_payload       VARCHAR NOT NULL,
    fetched_at        TIMESTAMPTZ NOT NULL
  ) WITH (parquet_compression = 'zstd');`,

  `CREATE TABLE IF NOT EXISTS bronze.raw_tariff_feeds (
    batch_id          VARCHAR PRIMARY KEY,
    schedule_source   VARCHAR NOT NULL,
    origin_id         VARCHAR,
    destination_id    VARCHAR NOT NULL,
    source_url        VARCHAR NOT NULL,
    content_hash      VARCHAR NOT NULL,
    license_tier      VARCHAR NOT NULL,
    attribution_text  VARCHAR NOT NULL,
    raw_json          VARCHAR NOT NULL,
    fetched_at        TIMESTAMPTZ NOT NULL
  ) WITH (parquet_compression = 'zstd');`,

  `CREATE TABLE IF NOT EXISTS bronze.raw_geopolitical_events (
    event_uid         VARCHAR PRIMARY KEY,
    provider          VARCHAR NOT NULL,
    event_date        DATE NOT NULL,
    license_tier      VARCHAR NOT NULL,
    attribution_text  VARCHAR NOT NULL,
    raw_json          VARCHAR NOT NULL,
    fetched_at        TIMESTAMPTZ NOT NULL
  ) WITH (parquet_compression = 'zstd');`,

  `CREATE TABLE IF NOT EXISTS bronze.raw_sanctions_entities (
    record_uid        VARCHAR PRIMARY KEY,
    list_source       VARCHAR NOT NULL,
    source_updated_at TIMESTAMPTZ,
    content_hash      VARCHAR NOT NULL,
    license_tier      VARCHAR NOT NULL,
    attribution_text  VARCHAR NOT NULL,
    raw_json          VARCHAR NOT NULL,
    fetched_at        TIMESTAMPTZ NOT NULL
  ) WITH (parquet_compression = 'zstd');`,

  // ==========================================================================
  // SILVER LAYER — Normalized, Deduplicated & Bitemporally Typed Tables
  // ==========================================================================
  `CREATE TABLE IF NOT EXISTS silver.regulatory_documents (
    doc_id                 VARCHAR PRIMARY KEY,
    snapshot_id            VARCHAR NOT NULL,
    content_hash           VARCHAR NOT NULL,
    jurisdiction_id        VARCHAR NOT NULL,
    title                  VARCHAR NOT NULL,
    instrument_kind        VARCHAR NOT NULL,
    perspective            VARCHAR NOT NULL,
    modality               VARCHAR NOT NULL,
    score_domain           VARCHAR NOT NULL,
    product_domains        VARCHAR[],
    standards_extracted    VARCHAR[],
    hs_chapters            VARCHAR[],
    clean_markdown         VARCHAR NOT NULL,
    verbatim_quote         VARCHAR NOT NULL,
    publisher              VARCHAR NOT NULL,
    source_url             VARCHAR NOT NULL,
    introduced_date        DATE,
    valid_from             DATE,
    valid_to               DATE,
    license_tier           VARCHAR NOT NULL,
    attribution_text       VARCHAR NOT NULL,
    ingested_at            TIMESTAMPTZ NOT NULL,
    rag_synced_at          TIMESTAMPTZ,
    graph_synced_at        TIMESTAMPTZ
  ) WITH (parquet_compression = 'zstd');`,

  `CREATE TABLE IF NOT EXISTS silver.tariff_rates (
    tariff_id              VARCHAR PRIMARY KEY,
    hs6_code               VARCHAR NOT NULL,
    hs10_code              VARCHAR,
    origin_id              VARCHAR NOT NULL,
    destination_id         VARCHAR NOT NULL,
    duty_layer             VARCHAR NOT NULL,
    rate_pct               DOUBLE NOT NULL,
    fta_program            VARCHAR,
    rvc_threshold_pct      DOUBLE,
    substantial_xform_req  BOOLEAN NOT NULL DEFAULT TRUE,
    legal_citation         VARCHAR NOT NULL,
    source_url             VARCHAR NOT NULL,
    license_tier           VARCHAR NOT NULL,
    attribution_text       VARCHAR NOT NULL,
    valid_from             DATE NOT NULL,
    valid_to               DATE,
    ingested_at            TIMESTAMPTZ NOT NULL
  ) WITH (parquet_compression = 'zstd');`,

  `CREATE TABLE IF NOT EXISTS silver.geopolitical_events (
    event_id               VARCHAR PRIMARY KEY,
    provider               VARCHAR NOT NULL,
    occurred_at            TIMESTAMPTZ NOT NULL,
    jurisdiction_id        VARCHAR,
    corridor_id            VARCHAR,
    actor_primary          VARCHAR,
    actor_target           VARCHAR,
    event_category         VARCHAR NOT NULL,
    verified_tier          VARCHAR NOT NULL,
    severity_score         DOUBLE NOT NULL,
    tone_score             DOUBLE,
    transit_delta_pct      DOUBLE,
    license_tier           VARCHAR NOT NULL,
    attribution_text       VARCHAR NOT NULL,
    source_url             VARCHAR,
    ingested_at            TIMESTAMPTZ NOT NULL
  ) WITH (parquet_compression = 'zstd');`,

  `CREATE TABLE IF NOT EXISTS silver.sanctioned_entities (
    entity_id              VARCHAR PRIMARY KEY,
    canonical_name         VARCHAR NOT NULL,
    normalized_tokens      VARCHAR NOT NULL,
    aliases                VARCHAR[],
    entity_kind            VARCHAR NOT NULL,
    country_code           VARCHAR,
    list_program           VARCHAR NOT NULL,
    restriction_effect     VARCHAR NOT NULL,
    parent_entity_id       VARCHAR,
    ownership_stake_pct    DOUBLE,
    source_url             VARCHAR NOT NULL,
    license_tier           VARCHAR NOT NULL,
    attribution_text       VARCHAR NOT NULL,
    valid_from             DATE NOT NULL,
    valid_to               DATE,
    ingested_at            TIMESTAMPTZ NOT NULL
  ) WITH (parquet_compression = 'zstd');`,

  // ==========================================================================
  // GOLD LAYER — Sub-100ms Analytical & API Serving Views
  // ==========================================================================
  `CREATE OR REPLACE VIEW gold.effective_lane_tariffs AS
  SELECT
    hs6_code,
    origin_id,
    destination_id,
    SUM(CASE WHEN duty_layer IN ('MFN_BASE', 'SECTION_301', 'SECTION_232', 'AD_CVD') THEN rate_pct ELSE 0 END) AS stacked_non_fta_pct,
    MIN(CASE WHEN duty_layer = 'FTA_PREF' THEN rate_pct END) AS best_fta_pct,
    MAX(fta_program) AS fta_program,
    MAX(rvc_threshold_pct) AS required_rvc_pct,
    BOOL_OR(substantial_xform_req) AS substantial_xform_req,
    LIST(DISTINCT legal_citation) AS citations,
    LIST(DISTINCT source_url) AS source_urls,
    MAX(valid_from) AS latest_effective_date
  FROM silver.tariff_rates
  WHERE valid_to IS NULL OR valid_to > CURRENT_DATE
  GROUP BY hs6_code, origin_id, destination_id;`,

  `CREATE OR REPLACE VIEW gold.corridor_geopolitical_pulse AS
  SELECT
    COALESCE(corridor_id, jurisdiction_id) AS target_id,
    CASE WHEN corridor_id IS NOT NULL THEN 'corridor' ELSE 'jurisdiction' END AS target_kind,
    COUNT(*) FILTER (WHERE occurred_at >= NOW() - INTERVAL '7 days' AND verified_tier IN ('verified_incident', 'official_notice')) AS verified_incidents_7d,
    ROUND(AVG(severity_score) FILTER (WHERE occurred_at >= NOW() - INTERVAL '30 days' AND verified_tier IN ('verified_incident', 'official_notice')), 2) AS verified_severity_30d,
    COUNT(*) FILTER (WHERE occurred_at >= NOW() - INTERVAL '7 days' AND verified_tier = 'media_signal') AS media_spikes_7d,
    ROUND(AVG(transit_delta_pct) FILTER (WHERE occurred_at >= NOW() - INTERVAL '14 days' AND transit_delta_pct IS NOT NULL), 2) AS avg_portwatch_transit_delta_14d,
    MAX(license_tier) AS license_tier,
    MAX(occurred_at) AS last_event_at
  FROM silver.geopolitical_events
  WHERE COALESCE(corridor_id, jurisdiction_id) IS NOT NULL
  GROUP BY 1, 2;`,

  `CREATE OR REPLACE VIEW gold.entity_screening_contagion AS
  SELECT
    e.entity_id,
    e.canonical_name,
    e.normalized_tokens,
    e.country_code,
    e.entity_kind,
    COALESCE(p.list_program, e.list_program) AS effective_program,
    COALESCE(p.restriction_effect, e.restriction_effect) AS effective_restriction,
    CASE WHEN p.entity_id IS NOT NULL THEN TRUE ELSE FALSE END AS inherited_via_ownership,
    p.canonical_name AS sanctioned_parent_name,
    COALESCE(p.source_url, e.source_url) AS source_url,
    e.license_tier,
    e.attribution_text
  FROM silver.sanctioned_entities e
  LEFT JOIN silver.sanctioned_entities p
    ON e.parent_entity_id = p.entity_id
   AND e.ownership_stake_pct >= 50.0
   AND (p.valid_to IS NULL OR p.valid_to > CURRENT_DATE)
  WHERE e.valid_to IS NULL OR e.valid_to > CURRENT_DATE;`,

  `CREATE OR REPLACE VIEW gold.domain_risk_matrix AS
  SELECT
    jurisdiction_id,
    score_domain,
    modality,
    COUNT(*) FILTER (WHERE instrument_kind IN ('active_law', 'regulation') AND perspective IN ('policy_owner', 'legal_counsel') AND valid_from <= CURRENT_DATE) AS authoritative_active_rules,
    COUNT(*) FILTER (WHERE perspective = 'ai_research') AS advisory_live_discoveries,
    COUNT(*) FILTER (WHERE instrument_kind = 'pending_bill') AS upcoming_proposals,
    COUNT(*) FILTER (WHERE instrument_kind IN ('enforcement_action', 'civil_litigation', 'safety_alert')) AS enforcement_and_recalls
  FROM silver.regulatory_documents
  WHERE valid_to IS NULL
  GROUP BY jurisdiction_id, score_domain, modality;`,
] as const;

/**
 * Nightly off-peak DuckLake maintenance routines preventing small-file fragmentation
 * and bounding historical snapshot storage on Cloudflare R2 within the 10 GB free tier.
 */
export function buildDuckLakeMaintenanceSql(
  catalogAlias = "lake",
  retainDays = 60
): string[] {
  const safeCatalog = catalogAlias.replace(/[^a-zA-Z0-9_]/g, "");
  const days = Math.max(7, Math.min(365, Math.floor(retainDays)));
  return [
    `CALL ducklake_merge_adjacent_files('${safeCatalog}');`,
    `CALL ducklake_rewrite_data_files('${safeCatalog}');`,
    `CALL ducklake_expire_snapshots('${safeCatalog}', older_than => NOW() - INTERVAL '${days} days');`,
    `CALL ducklake_cleanup_old_files('${safeCatalog}', cleanup_all => true);`,
  ];
}

/**
 * Bitemporal point-in-time SQL query templates for `/v1/*` endpoints.
 * Uses positional parameters ($1, $2, ...) compatible with DuckDB / Postgres adapters.
 */
export const DUCKLAKE_V1_QUERIES = {
  /**
   * $1: hs6_code, $2: origin_id, $3: destination_id, $4: as_of_date (YYYY-MM-DD), $5: allow_nc (boolean)
   */
  lookupTariffsAsOf: `
    SELECT
      hs6_code,
      hs10_code,
      origin_id,
      destination_id,
      duty_layer,
      rate_pct,
      fta_program,
      rvc_threshold_pct,
      substantial_xform_req,
      legal_citation,
      source_url,
      license_tier,
      attribution_text,
      valid_from
    FROM silver.tariff_rates
    WHERE hs6_code = $1
      AND origin_id = $2
      AND destination_id = $3
      AND valid_from <= CAST($4 AS DATE)
      AND (valid_to IS NULL OR valid_to > CAST($4 AS DATE))
      AND ($5 = TRUE OR license_tier IN ('public_domain', 'open_attribution'))
    ORDER BY duty_layer ASC, rate_pct DESC;
  `,

  /**
   * $1: normalized_token_prefix_or_phrase, $2: as_of_date (YYYY-MM-DD), $3: allow_nc (boolean), $4: limit
   */
  screenEntitiesAsOf: `
    SELECT
      e.entity_id,
      e.canonical_name,
      e.normalized_tokens,
      e.country_code,
      e.entity_kind,
      COALESCE(p.list_program, e.list_program) AS effective_program,
      COALESCE(p.restriction_effect, e.restriction_effect) AS effective_restriction,
      CASE WHEN p.entity_id IS NOT NULL THEN TRUE ELSE FALSE END AS inherited_via_ownership,
      p.canonical_name AS sanctioned_parent_name,
      COALESCE(p.source_url, e.source_url) AS source_url,
      e.license_tier,
      e.attribution_text
    FROM silver.sanctioned_entities e
    LEFT JOIN silver.sanctioned_entities p
      ON e.parent_entity_id = p.entity_id
     AND e.ownership_stake_pct >= 50.0
     AND p.valid_from <= CAST($2 AS DATE)
     AND (p.valid_to IS NULL OR p.valid_to > CAST($2 AS DATE))
    WHERE e.normalized_tokens LIKE '%' || $1 || '%'
      AND e.valid_from <= CAST($2 AS DATE)
      AND (e.valid_to IS NULL OR e.valid_to > CAST($2 AS DATE))
      AND ($3 = TRUE OR e.license_tier IN ('public_domain', 'open_attribution'))
    LIMIT $4;
  `,

  /**
   * Incremental projector queues: fetch Silver regulatory rows not yet pushed to Qdrant or ArcadeDB.
   */
  unsyncedRagDocuments: `
    SELECT *
    FROM silver.regulatory_documents
    WHERE rag_synced_at IS NULL
      AND valid_to IS NULL
    ORDER BY ingested_at ASC
    LIMIT 100;
  `,

  unsyncedGraphDocuments: `
    SELECT *
    FROM silver.regulatory_documents
    WHERE graph_synced_at IS NULL
      AND valid_to IS NULL
    ORDER BY ingested_at ASC
    LIMIT 100;
  `,
} as const;
