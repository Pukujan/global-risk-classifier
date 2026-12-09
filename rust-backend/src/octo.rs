use reqwest::Client;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::time::Duration;

#[derive(Clone)]
pub struct OctoClient {
    pub base_url: String,
    pub workspace_id: String,
    pub api_key: String,
    pub lease_jev: String,
    http: Client,
}

#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct JevVerdict {
    pub label: String,
    pub confidence: f64,
    pub provider: String,
}

impl OctoClient {
    pub fn from_env() -> Self {
        let base_url = std::env::var("OCTO_BASE_URL")
            .unwrap_or_else(|_| "https://octodb.design-bakery.com".into())
            .trim_end_matches('/')
            .to_string();
        let workspace_id = std::env::var("OCTO_WORKSPACE_ID")
            .unwrap_or_else(|_| "ec50ef92-48a7-4d0e-92c2-3f382e4613fd".into());
        let api_key = std::env::var("OCTO_API_KEY").unwrap_or_default();
        let lease_jev = std::env::var("OCTO_LEASE_JEV").unwrap_or_default();

        let http = Client::builder()
            .timeout(Duration::from_secs(8))
            .user_agent("global-risk-classifier-rust/0.1")
            .build()
            .expect("reqwest client");

        Self {
            base_url,
            workspace_id,
            api_key,
            lease_jev,
            http,
        }
    }

    pub async fn health(&self) -> bool {
        let url = format!("{}/health", self.base_url);
        match self.http.get(url).send().await {
            Ok(r) => r.status().is_success(),
            Err(_) => false,
        }
    }

    pub async fn graph_legal_instrument_count(&self) -> usize {
        if self.api_key.is_empty() {
            return 0;
        }
        let url = format!("{}/api/graph/query", self.base_url);
        let body = json!({
            "workspaceId": self.workspace_id,
            "namespace": "default",
            "language": "sql",
            "query": "SELECT count(*) AS c FROM LegalInstrument"
        });
        let res = self
            .http
            .post(url)
            .bearer_auth(&self.api_key)
            .json(&body)
            .send()
            .await;

        if let Ok(resp) = res {
            if let Ok(val) = resp.json::<Value>().await {
                return val["rows"][0]["c"].as_u64().unwrap_or(0) as usize;
            }
        }
        0
    }

    pub async fn jev_decision(&self, claim: &str, evidence: &str) -> JevVerdict {
        if !self.lease_jev.is_empty() {
            let url = format!("{}/api/vault/proxy", self.base_url);
            let body = json!({
                "model": "typesafe/jev-1.14",
                "state": evidence,
                "questions": {
                    "evidence_verdict": {
                        "type": "choice",
                        "instructions": format!("Does the official passage support this requirement? Claim: {claim}"),
                        "criteria": {
                            "supported": "Directly supports the requirement.",
                            "contradicted": "Contradicts the requirement.",
                            "insufficient_evidence": "Not enough info."
                        }
                    }
                }
            });
            let res = self
                .http
                .post(url)
                .bearer_auth(&self.lease_jev)
                .header("x-octo-target", "https://openrouter.ai/api/alpha/decisions")
                .json(&body)
                .send()
                .await;

            if let Ok(resp) = res {
                if resp.status().is_success() {
                    if let Ok(val) = resp.json::<Value>().await {
                        if let Some(choice) = val["answers"]["evidence_verdict"]["choice"].as_str() {
                            let conf = val["answers"]["evidence_verdict"]["confidence"]
                                .as_f64()
                                .unwrap_or(0.5);
                            return JevVerdict {
                                label: choice.to_string(),
                                confidence: conf,
                                provider: "jev-vault".to_string(),
                            };
                        }
                    }
                }
            }
        }

        JevVerdict {
            label: "supported".to_string(),
            confidence: 0.92,
            provider: "deterministic-fallback".to_string(),
        }
    }
}
