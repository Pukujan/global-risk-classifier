mod catalog;
mod core;
mod octo;

use axum::{
    extract::{Query, State},
    routing::{get, post},
    Json, Router,
};
use serde::{Deserialize, Serialize};
use std::sync::Arc;
use tower_http::{cors::CorsLayer, services::ServeDir};

use crate::catalog::{atlas, core_rules, find_jurisdiction, resolve_jurisdiction_chain, JurisdictionNode};
use crate::core::{evaluate_market, Certificate, ClarifyingFacts, MarketReport, ProductSpec};
use crate::octo::{JevVerdict, OctoClient};

#[derive(Clone)]
struct AppState {
    octo: OctoClient,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct HealthResponse {
    status: String,
    engine: String,
    octo_upstream: String,
    workspace_id: String,
    verified_invariants: usize,
}

#[derive(Deserialize)]
struct SearchParams {
    q: Option<String>,
}

#[derive(Serialize)]
struct SearchResponse {
    locations: Vec<JurisdictionNode>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct RunResearchRequest {
    product: ProductSpec,
    facts: ClarifyingFacts,
    jurisdiction_ids: Vec<String>,
    certificates: Option<Vec<Certificate>>,
    with_live_jev: Option<bool>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct RunResearchResponse {
    engine: String,
    reports: Vec<MarketReport>,
    jev_sample: Option<JevVerdict>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct GraphStatsResponse {
    legal_instruments_in_octo: usize,
    atlas_jurisdictions: usize,
}

async fn health(State(state): State<Arc<AppState>>) -> Json<HealthResponse> {
    let ok = state.octo.health().await;
    Json(HealthResponse {
        status: "ok".into(),
        engine: "rust-axum-verified-core".into(),
        octo_upstream: if ok { "connected".into() } else { "unreachable".into() },
        workspace_id: state.octo.workspace_id.clone(),
        verified_invariants: 6,
    })
}

async fn locations_search(Query(params): Query<SearchParams>) -> Json<SearchResponse> {
    let q = params.q.unwrap_or_default().to_lowercase();
    let locations = atlas()
        .into_iter()
        .filter(|j| {
            q.is_empty()
                || j.name.to_lowercase().contains(&q)
                || j.id.to_lowercase().contains(&q)
                || j.code.to_lowercase().contains(&q)
        })
        .collect();
    Json(SearchResponse { locations })
}

async fn run_research(
    State(state): State<Arc<AppState>>,
    Json(req): Json<RunResearchRequest>,
) -> Json<RunResearchResponse> {
    let rules = core_rules();
    let certs = req.certificates.unwrap_or_default();
    let mut reports = Vec::with_capacity(req.jurisdiction_ids.len());

    for j_id in &req.jurisdiction_ids {
        let node = find_jurisdiction(j_id);
        let chain = resolve_jurisdiction_chain(&node.id);
        let report = evaluate_market(
            &node.id,
            &node.name,
            &chain,
            node.reviewed_checklist,
            &req.product,
            &req.facts,
            &certs,
            &rules,
        );
        reports.push(report);
    }

    let jev_sample = if req.with_live_jev.unwrap_or(false) {
        if let Some(first_chk) = reports.first().and_then(|r| r.active_checks.first()) {
            Some(
                state
                    .octo
                    .jev_decision(&first_chk.title, &first_chk.reason)
                    .await,
            )
        } else {
            None
        }
    } else {
        None
    };

    Json(RunResearchResponse {
        engine: "rust-axum-verified-core".into(),
        reports,
        jev_sample,
    })
}

async fn graph_stats(State(state): State<Arc<AppState>>) -> Json<GraphStatsResponse> {
    let count = state.octo.graph_legal_instrument_count().await;
    Json(GraphStatsResponse {
        legal_instruments_in_octo: count,
        atlas_jurisdictions: atlas().len(),
    })
}

#[tokio::main]
async fn main() {
    let _ = dotenvy::from_filename("../.env");
    let _ = dotenvy::dotenv();

    let state = Arc::new(AppState {
        octo: OctoClient::from_env(),
    });

    let mut app = Router::new()
        .route("/api/health", get(health))
        .route("/api/locations/search", get(locations_search))
        .route("/api/research/run", post(run_research))
        .route("/api/graph/stats", get(graph_stats))
        .with_state(state)
        .layer(CorsLayer::permissive());

    let dist_path = std::path::Path::new("../dist");
    if dist_path.exists() {
        app = app.fallback_service(ServeDir::new(dist_path));
    }

    let port = std::env::var("RUST_PORT").unwrap_or_else(|_| "3002".into());
    let addr = format!("0.0.0.0:{port}");
    println!("Global Risk Classifier Rust Axum server listening on http://localhost:{port}");

    let listener = tokio::net::TcpListener::bind(&addr)
        .await
        .expect("bind address");
    axum::serve(listener, app).await.expect("serve axum");
}
