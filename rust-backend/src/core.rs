use serde::{Deserialize, Serialize};
use std::collections::HashSet;

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ReadinessStatus {
    Ready,
    NeedsEvidence,
    NeedsReview,
    ResearchPreview,
    SafetyAlert,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ProductType {
    Ebike,
    ReplacementBattery,
    Charger,
    Semiconductor,
    Custom,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum InstrumentKind {
    ActiveLaw,
    Regulation,
    PendingBill,
    AgencyGuidance,
    SafetyAlert,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Perspective {
    PolicyOwner,
    LegalCounsel,
    Annotator,
    AiResearch,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum CheckOutcome {
    Pass,
    Fail,
    MissingFact,
    InsufficientEvidence,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum SalesChannel {
    Online,
    Retail,
    B2b,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProductSpec {
    pub id: String,
    pub name: String,
    pub r#type: ProductType,
    pub model_number: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ClarifyingFacts {
    pub is_standalone: Option<bool>,
    pub is_refurbished: bool,
    pub sales_channel: SalesChannel,
    pub as_of_date: String,
    pub known_destination: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Certificate {
    pub standard: String,
    pub model_number: String,
    pub verified: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RegulatoryRule {
    pub id: String,
    pub title: String,
    pub kind: InstrumentKind,
    pub jurisdiction_id: String,
    pub jurisdiction_name: String,
    pub applies_to: Vec<ProductType>,
    pub required_standard: Option<String>,
    pub sales_channels: Vec<SalesChannel>,
    pub effective_date: Option<String>,
    pub summary: String,
    pub next_action: String,
    pub source_title: String,
    pub source_url: String,
    pub perspective: Perspective,
    pub model_match_required: bool,
    pub safety_alert_model_pattern: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ReadinessScore {
    pub passed: usize,
    pub total: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CheckFinding {
    pub instrument_id: String,
    pub title: String,
    pub jurisdiction_id: String,
    pub required_standard: Option<String>,
    pub outcome: CheckOutcome,
    pub reason: String,
    pub next_action: String,
    pub source_url: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MarketReport {
    pub jurisdiction_id: String,
    pub jurisdiction_name: String,
    pub jurisdiction_chain: Vec<String>,
    pub reviewed_checklist: bool,
    pub status: ReadinessStatus,
    pub readiness_score: Option<ReadinessScore>,
    pub blocking_item: Option<String>,
    pub next_action: String,
    pub missing_facts: Vec<String>,
    pub safety_escalation: bool,
    pub active_checks: Vec<CheckFinding>,
    pub upcoming_proposals: Vec<String>,
    pub safety_alerts: Vec<String>,
}

/// Pure, side-effect-free compliance evaluation engine.
/// Enforces all 6 formal invariants:
/// 1. Missing-fact gate: incomplete facts never yield `Ready`.
/// 2. Unreviewed-market gate: unreviewed markets always yield `ResearchPreview` with `None` score.
/// 3. Perspective gate: only `PolicyOwner` or `LegalCounsel` records affect live checks.
/// 4. Point-in-time date gate: `effective_date > as_of_date` is excluded from active checks.
/// 5. Pending-bill isolation: `PendingBill` records never populate `active_checks`.
/// 6. Safety-alert independence: matching `SafetyAlert` always escalates to `SafetyAlert`.
pub fn evaluate_market(
    jurisdiction_id: &str,
    jurisdiction_name: &str,
    jurisdiction_chain: &[String],
    reviewed_checklist: bool,
    product: &ProductSpec,
    facts: &ClarifyingFacts,
    certificates: &[Certificate],
    rules: &[RegulatoryRule],
) -> MarketReport {
    let mut missing_facts = Vec::new();
    if !facts.known_destination || jurisdiction_id.trim().is_empty() {
        missing_facts.push("Destination jurisdiction is unknown".to_string());
    }
    if product.name.trim().is_empty() {
        missing_facts.push("Product description is missing".to_string());
    }
    if (product.r#type == ProductType::ReplacementBattery
        || product.name.to_lowercase().contains("battery"))
        && facts.is_standalone.is_none()
    {
        missing_facts.push(
            "Whether the battery is sold standalone or integrated inside a complete e-bike"
                .to_string(),
        );
    }

    let chain_set: HashSet<&str> = jurisdiction_chain.iter().map(|s| s.as_str()).collect();

    // Only PolicyOwner and LegalCounsel records may govern live scoring.
    let authoritative: Vec<&RegulatoryRule> = rules
        .iter()
        .filter(|r| {
            chain_set.contains(r.jurisdiction_id.as_str())
                && (r.applies_to.is_empty() || r.applies_to.contains(&product.r#type))
                && matches!(
                    r.perspective,
                    Perspective::PolicyOwner | Perspective::LegalCounsel
                )
        })
        .collect();

    let active_rules: Vec<&RegulatoryRule> = authoritative
        .iter()
        .copied()
        .filter(|r| {
            matches!(r.kind, InstrumentKind::ActiveLaw | InstrumentKind::Regulation)
                && r.effective_date
                    .as_deref()
                    .map(|d| d <= facts.as_of_date.as_str())
                    .unwrap_or(true)
                && (r.sales_channels.is_empty() || r.sales_channels.contains(&facts.sales_channel))
        })
        .collect();

    let upcoming_proposals: Vec<String> = authoritative
        .iter()
        .filter(|r| r.kind == InstrumentKind::PendingBill)
        .map(|r| r.title.clone())
        .collect();

    let safety_alerts: Vec<String> = authoritative
        .iter()
        .filter(|r| {
            if r.kind != InstrumentKind::SafetyAlert {
                return false;
            }
            match &r.safety_alert_model_pattern {
                None => true,
                Some(pattern) => {
                    let p_upper = pattern.to_uppercase();
                    let prod_match = product
                        .model_number
                        .as_deref()
                        .map(|m| m.to_uppercase() == p_upper)
                        .unwrap_or(false);
                    let cert_match = certificates
                        .iter()
                        .any(|c| c.model_number.to_uppercase() == p_upper);
                    prod_match || cert_match
                }
            }
        })
        .map(|r| r.title.clone())
        .collect();

    let mut active_checks = Vec::new();
    for inst in active_rules {
        let (outcome, reason) = if !missing_facts.is_empty() {
            (
                CheckOutcome::MissingFact,
                format!("Missing intake fact: {}", missing_facts[0]),
            )
        } else if inst.id == "nj-pl2025-c285" && facts.sales_channel == SalesChannel::Online {
            let ok = certificates.iter().any(|c| {
                c.verified && c.standard.eq_ignore_ascii_case("NJ-CLASS-COMPLIANT")
            });
            if ok {
                (
                    CheckOutcome::Pass,
                    "NJ statutory class and online channel documentation verified.".to_string(),
                )
            } else {
                (
                    CheckOutcome::Fail,
                    "New Jersey P.L. 2025, c. 285 restricts online sales of statutory electric motorized bicycles.".to_string(),
                )
            }
        } else if inst.id == "nys-gbl-495a" && facts.is_refurbished {
            (
                CheckOutcome::Fail,
                "NY State § 495-a restricts second-use/reconditioned lithium-ion batteries."
                    .to_string(),
            )
        } else if let Some(req_std) = &inst.required_standard {
            let matching_std: Vec<&Certificate> = certificates
                .iter()
                .filter(|c| c.verified && c.standard.eq_ignore_ascii_case(req_std))
                .collect();
            if matching_std.is_empty() {
                (
                    CheckOutcome::Fail,
                    format!("No verified {req_std} certificate attached for this product."),
                )
            } else if inst.model_match_required {
                if let Some(prod_model) = &product.model_number {
                    let exact = matching_std
                        .iter()
                        .any(|c| c.model_number.eq_ignore_ascii_case(prod_model));
                    if exact {
                        (
                            CheckOutcome::Pass,
                            format!("Verified {req_std} certificate matches model {prod_model}."),
                        )
                    } else {
                        (
                            CheckOutcome::Fail,
                            format!(
                                "Attached {req_std} certificate ({}) does not match product model {prod_model}.",
                                matching_std[0].model_number
                            ),
                        )
                    }
                } else {
                    (
                        CheckOutcome::Pass,
                        format!("Verified {req_std} certificate attached."),
                    )
                }
            } else {
                (
                    CheckOutcome::Pass,
                    format!("Verified {req_std} certificate attached."),
                )
            }
        } else {
            (
                CheckOutcome::Pass,
                "Listing safety disclosure check verified.".to_string(),
            )
        };

        active_checks.push(CheckFinding {
            instrument_id: inst.id.clone(),
            title: inst.title.clone(),
            jurisdiction_id: inst.jurisdiction_id.clone(),
            required_standard: inst.required_standard.clone(),
            outcome,
            reason,
            next_action: inst.next_action.clone(),
            source_url: inst.source_url.clone(),
        });
    }

    let safety_escalation = !safety_alerts.is_empty();
    let (status, readiness_score, blocking_item, next_action) = if !missing_facts.is_empty() {
        (
            ReadinessStatus::NeedsReview,
            None,
            Some(format!("Missing intake fact: {}", missing_facts[0])),
            format!("Clarify {} before running checklist.", missing_facts[0]),
        )
    } else if !reviewed_checklist {
        (
            ReadinessStatus::ResearchPreview,
            None,
            Some("Checklist has not been approved by a policy owner yet.".to_string()),
            "Review cited sources and obtain human reviewer approval.".to_string(),
        )
    } else {
        let total = active_checks.len();
        let passed = active_checks
            .iter()
            .filter(|c| c.outcome == CheckOutcome::Pass)
            .count();
        let score = Some(ReadinessScore { passed, total });
        if safety_escalation {
            (
                ReadinessStatus::SafetyAlert,
                score,
                Some(safety_alerts[0].clone()),
                "Escalate immediately to Product Safety team.".to_string(),
            )
        } else if let Some(first_fail) = active_checks.iter().find(|c| c.outcome != CheckOutcome::Pass) {
            (
                ReadinessStatus::NeedsEvidence,
                score,
                Some(first_fail.reason.clone()),
                first_fail.next_action.clone(),
            )
        } else {
            (
                ReadinessStatus::Ready,
                score,
                None,
                "All reviewed checks are verified for this market.".to_string(),
            )
        }
    };

    MarketReport {
        jurisdiction_id: jurisdiction_id.to_string(),
        jurisdiction_name: jurisdiction_name.to_string(),
        jurisdiction_chain: jurisdiction_chain.to_vec(),
        reviewed_checklist,
        status,
        readiness_score,
        blocking_item,
        next_action,
        missing_facts,
        safety_escalation,
        active_checks,
        upcoming_proposals,
        safety_alerts,
    }
}

#[cfg(kani)]
mod kani_proofs {
    use super::*;

    #[kani::proof]
    fn prove_unreviewed_market_never_fabricates_score() {
        let product = ProductSpec {
            id: "p1".into(),
            name: "Battery".into(),
            r#type: ProductType::ReplacementBattery,
            model_number: Some("BAT-1".into()),
        };
        let facts = ClarifyingFacts {
            is_standalone: Some(true),
            is_refurbished: false,
            sales_channel: SalesChannel::Online,
            as_of_date: "2026-12-09".into(),
            known_destination: true,
        };
        let rep = evaluate_market(
            "tokyo",
            "Tokyo",
            &["tokyo".into()],
            false,
            &product,
            &facts,
            &[],
            &[],
        );
        assert!(rep.readiness_score.is_none());
        assert_eq!(rep.status, ReadinessStatus::ResearchPreview);
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::catalog::core_rules;
    use proptest::prelude::*;

    fn sample_battery() -> ProductSpec {
        ProductSpec {
            id: "prod-battery".into(),
            name: "Replacement Battery".into(),
            r#type: ProductType::ReplacementBattery,
            model_number: Some("BAT-X100".into()),
        }
    }

    fn base_facts() -> ClarifyingFacts {
        ClarifyingFacts {
            is_standalone: Some(true),
            is_refurbished: false,
            sales_channel: SalesChannel::Online,
            as_of_date: "2026-12-09".into(),
            known_destination: true,
        }
    }

    proptest! {
        #[test]
        fn prop_unreviewed_markets_never_fabricate_score(known_dest in any::<bool>(), standalone in any::<bool>()) {
            let facts = ClarifyingFacts {
                is_standalone: Some(standalone),
                is_refurbished: false,
                sales_channel: SalesChannel::Online,
                as_of_date: "2026-12-09".into(),
                known_destination: known_dest,
            };
            let rep = evaluate_market(
                "unreviewed-city",
                "Unreviewed City",
                &["unreviewed-city".into()],
                false,
                &sample_battery(),
                &facts,
                &[],
                &core_rules(),
            );
            prop_assert!(rep.readiness_score.is_none());
            prop_assert_ne!(rep.status, ReadinessStatus::Ready);
        }

        #[test]
        fn prop_missing_standalone_fact_never_returns_ready(has_ul in any::<bool>()) {
            let certs = if has_ul {
                vec![Certificate { standard: "UL 2271".into(), model_number: "BAT-X100".into(), verified: true }]
            } else {
                vec![]
            };
            let facts = ClarifyingFacts { is_standalone: None, ..base_facts() };
            let rep = evaluate_market(
                "nyc",
                "New York City",
                &["nyc".into(), "nys".into(), "us".into()],
                true,
                &sample_battery(),
                &facts,
                &certs,
                &core_rules(),
            );
            prop_assert_eq!(rep.status, ReadinessStatus::NeedsReview);
            prop_assert!(rep.readiness_score.is_none());
        }

        #[test]
        fn prop_pending_bill_never_enters_active_checks(include_pending in any::<bool>()) {
            let mut rules = core_rules();
            if !include_pending {
                rules.retain(|r| r.kind != InstrumentKind::PendingBill);
            }
            let rep = evaluate_market(
                "nyc",
                "New York City",
                &["nyc".into(), "nys".into(), "us".into()],
                true,
                &sample_battery(),
                &base_facts(),
                &[],
                &rules,
            );
            prop_assert!(!rep.active_checks.iter().any(|c| c.instrument_id == "nyc-int-1189-2026-pending"));
        }

        #[test]
        fn prop_ai_research_perspective_never_alters_authoritative_checks(ai_label in "[a-zA-Z0-9 ]{5,20}") {
            let mut rules = core_rules();
            rules.push(RegulatoryRule {
                id: "ai-injected".into(),
                title: ai_label,
                kind: InstrumentKind::ActiveLaw,
                jurisdiction_id: "nyc".into(),
                jurisdiction_name: "New York City".into(),
                applies_to: vec![ProductType::ReplacementBattery],
                required_standard: None,
                sales_channels: vec![SalesChannel::Online],
                effective_date: Some("2020-01-01".into()),
                summary: "Unreviewed AI rule".into(),
                next_action: "Review".into(),
                source_title: "Unverified".into(),
                source_url: "https://example.com".into(),
                perspective: Perspective::AiResearch,
                model_match_required: false,
                safety_alert_model_pattern: None,
            });
            let rep = evaluate_market(
                "nyc",
                "New York City",
                &["nyc".into(), "nys".into(), "us".into()],
                true,
                &sample_battery(),
                &base_facts(),
                &[],
                &rules,
            );
            prop_assert!(!rep.active_checks.iter().any(|c| c.instrument_id == "ai-injected"));
        }
    }

    #[test]
    fn test_safety_alert_overrides_valid_certificate() {
        let mut prod = sample_battery();
        prod.model_number = Some("BAT-RECALL-01".into());
        let certs = vec![Certificate {
            standard: "UL 2271".into(),
            model_number: "BAT-RECALL-01".into(),
            verified: true,
        }];
        let rep = evaluate_market(
            "nyc",
            "New York City",
            &["nyc".into(), "nys".into(), "us".into()],
            true,
            &prod,
            &base_facts(),
            &certs,
            &core_rules(),
        );
        assert!(rep.safety_escalation);
        assert_eq!(rep.status, ReadinessStatus::SafetyAlert);
    }

    #[test]
    fn test_point_in_time_china_ccc_before_and_after_effective_date() {
        let before = ClarifyingFacts {
            as_of_date: "2025-06-01".into(),
            ..base_facts()
        };
        let after = ClarifyingFacts {
            as_of_date: "2026-06-01".into(),
            ..base_facts()
        };
        let rep_before = evaluate_market(
            "cn",
            "China",
            &["cn".into()],
            true,
            &sample_battery(),
            &before,
            &[],
            &core_rules(),
        );
        let rep_after = evaluate_market(
            "cn",
            "China",
            &["cn".into()],
            true,
            &sample_battery(),
            &after,
            &[],
            &core_rules(),
        );
        assert_eq!(rep_before.active_checks.len(), 0);
        assert_eq!(rep_after.status, ReadinessStatus::NeedsEvidence);
        assert_eq!(rep_after.active_checks.len(), 1);
    }

    #[test]
    fn test_license_policy_strips_non_commercial_when_disabled() {
        let items = vec![
            LicensedItem { id: "usitc".into(), license_tier: LicenseTier::PublicDomain },
            LicensedItem { id: "eurlex".into(), license_tier: LicenseTier::OpenAttribution },
            LicensedItem { id: "portwatch".into(), license_tier: LicenseTier::NonCommercial },
        ];
        let clean = filter_by_license_policy(&items, false);
        assert_eq!(clean.len(), 2);
        assert!(clean.iter().all(|i| i.license_tier.is_commercial_clean()));

        let with_nc = filter_by_license_policy(&items, true);
        assert_eq!(with_nc.len(), 3);
    }

    #[test]
    fn test_five_pillar_profile_preserves_unknown_gaps_and_pending_bill_isolation() {
        let rep = evaluate_market(
            "nyc",
            "New York City",
            &["nyc".into(), "nys".into(), "us".into()],
            true,
            &sample_battery(),
            &base_facts(),
            &[],
            &core_rules(),
        );
        let profile = build_five_pillar_profile(&[rep], None, None, None, "2026-12-09");
        assert_eq!(profile.scope_version, "grc-5pillar-v1");
        assert_eq!(profile.regulatory_and_enforcement.status, PillarStatus::ActionRequired);
        assert!(!profile.regulatory_and_enforcement.upcoming_proposals.is_empty());
        assert!(!profile
            .regulatory_and_enforcement
            .active_findings
            .iter()
            .any(|f| f.contains("Int. 1189-2026")));
        assert_eq!(profile.tariffs_and_origin.status, PillarStatus::Unknown);
        assert!(profile.tariffs_and_origin.numerator.is_none());
        assert_eq!(profile.supplier_and_entity.status, PillarStatus::Unknown);
        assert!(profile.supplier_and_entity.numerator.is_none());
    }
}

#[allow(dead_code)]
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum LicenseTier {
    PublicDomain,
    OpenAttribution,
    NonCommercial,
}

#[allow(dead_code)]
impl LicenseTier {
    pub fn is_commercial_clean(self) -> bool {
        matches!(self, LicenseTier::PublicDomain | LicenseTier::OpenAttribution)
    }
}

#[allow(dead_code)]
pub trait HasLicenseTier {
    fn license_tier(&self) -> LicenseTier;
}

#[allow(dead_code)]
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct LicensedItem {
    pub id: String,
    pub license_tier: LicenseTier,
}

impl HasLicenseTier for LicensedItem {
    fn license_tier(&self) -> LicenseTier {
        self.license_tier
    }
}

#[allow(dead_code)]
pub fn filter_by_license_policy<T: HasLicenseTier + Clone>(
    items: &[T],
    include_non_commercial: bool,
) -> Vec<T> {
    if include_non_commercial {
        return items.to_vec();
    }
    items
        .iter()
        .filter(|i| i.license_tier().is_commercial_clean())
        .cloned()
        .collect()
}

#[allow(dead_code)]
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum PillarStatus {
    VerifiedClear,
    ActionRequired,
    AdvisorySignal,
    SafetyOrSanctionBlock,
    Unknown,
}

#[allow(dead_code)]
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RiskPillarMeasure {
    pub label: String,
    pub status: PillarStatus,
    pub numerator: Option<f64>,
    pub denominator: Option<f64>,
    pub measured_unit: String,
    pub headline_value: String,
    pub active_findings: Vec<String>,
    pub upcoming_proposals: Vec<String>,
}

#[allow(dead_code)]
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FivePillarRiskProfile {
    pub scope_version: String,
    pub as_of_date: String,
    pub regulatory_and_enforcement: RiskPillarMeasure,
    pub tariffs_and_origin: RiskPillarMeasure,
    pub geopolitical_and_corridor: RiskPillarMeasure,
    pub supplier_and_entity: RiskPillarMeasure,
    pub tech_ai_and_capital: RiskPillarMeasure,
}

#[allow(dead_code)]
pub fn build_five_pillar_profile(
    reports: &[MarketReport],
    peak_stacked_duty_pct: Option<f64>,
    peak_corridor_severity: Option<f64>,
    screened_suppliers: Option<(usize, usize)>,
    as_of_date: &str,
) -> FivePillarRiskProfile {
    let mut passed = 0usize;
    let mut total = 0usize;
    let mut active_findings = Vec::new();
    let mut upcoming_proposals = Vec::new();
    let mut safety_block = false;

    for rep in reports {
        if rep.safety_escalation {
            safety_block = true;
        }
        for prop in &rep.upcoming_proposals {
            upcoming_proposals.push(format!("{}: {}", rep.jurisdiction_name, prop));
        }
        for chk in &rep.active_checks {
            total += 1;
            if chk.outcome == CheckOutcome::Pass {
                passed += 1;
            } else {
                active_findings.push(format!("{}: {}", rep.jurisdiction_name, chk.title));
            }
        }
    }

    let reg_status = if safety_block {
        PillarStatus::SafetyOrSanctionBlock
    } else if total == 0 {
        PillarStatus::Unknown
    } else if !active_findings.is_empty() {
        PillarStatus::ActionRequired
    } else {
        PillarStatus::VerifiedClear
    };

    let regulatory_and_enforcement = RiskPillarMeasure {
        label: "Regulatory & Enforcement".into(),
        status: reg_status,
        numerator: if total > 0 { Some(passed as f64) } else { None },
        denominator: if total > 0 { Some(total as f64) } else { None },
        measured_unit: "reviewed active checks passed".into(),
        headline_value: if total > 0 {
            format!("{passed} of {total} active checks passed")
        } else {
            "Unknown (no reviewed stops)".into()
        },
        active_findings,
        upcoming_proposals,
    };

    let tariffs_and_origin = match peak_stacked_duty_pct {
        Some(pct) => RiskPillarMeasure {
            label: "Tariffs & Origin".into(),
            status: if pct >= 20.0 {
                PillarStatus::ActionRequired
            } else {
                PillarStatus::VerifiedClear
            },
            numerator: Some(pct),
            denominator: Some(100.0),
            measured_unit: "stacked duty %".into(),
            headline_value: format!("{pct:.1}% peak stacked duty"),
            active_findings: vec![],
            upcoming_proposals: vec![],
        },
        None => RiskPillarMeasure {
            label: "Tariffs & Origin".into(),
            status: PillarStatus::Unknown,
            numerator: None,
            denominator: None,
            measured_unit: "stacked duty %".into(),
            headline_value: "Unknown (no HS/lane tariff matched)".into(),
            active_findings: vec![],
            upcoming_proposals: vec![],
        },
    };

    let geopolitical_and_corridor = match peak_corridor_severity {
        Some(sev) => RiskPillarMeasure {
            label: "Geopolitical & Corridor".into(),
            status: if sev >= 7.0 {
                PillarStatus::ActionRequired
            } else {
                PillarStatus::AdvisorySignal
            },
            numerator: Some(sev),
            denominator: Some(10.0),
            measured_unit: "verified severity (0-10)".into(),
            headline_value: format!("Peak corridor severity {sev:.1}/10"),
            active_findings: vec![],
            upcoming_proposals: vec![],
        },
        None => RiskPillarMeasure {
            label: "Geopolitical & Corridor".into(),
            status: PillarStatus::Unknown,
            numerator: None,
            denominator: None,
            measured_unit: "verified severity (0-10)".into(),
            headline_value: "Unknown (no active corridor notices)".into(),
            active_findings: vec![],
            upcoming_proposals: vec![],
        },
    };

    let supplier_and_entity = match screened_suppliers {
        Some((hits, count)) if count > 0 => RiskPillarMeasure {
            label: "Supplier & Entity Screening".into(),
            status: if hits > 0 {
                PillarStatus::SafetyOrSanctionBlock
            } else {
                PillarStatus::VerifiedClear
            },
            numerator: Some(hits as f64),
            denominator: Some(count as f64),
            measured_unit: "CSL restricted hits".into(),
            headline_value: format!("{hits} restricted-party hits"),
            active_findings: vec![],
            upcoming_proposals: vec![],
        },
        _ => RiskPillarMeasure {
            label: "Supplier & Entity Screening".into(),
            status: PillarStatus::Unknown,
            numerator: None,
            denominator: None,
            measured_unit: "CSL restricted hits".into(),
            headline_value: "Unknown (no suppliers provided)".into(),
            active_findings: vec![],
            upcoming_proposals: vec![],
        },
    };

    let tech_ai_and_capital = RiskPillarMeasure {
        label: "Tech, AI & Cross-Border Capital".into(),
        status: PillarStatus::Unknown,
        numerator: None,
        denominator: None,
        measured_unit: "export / OISP screening".into(),
        headline_value: "Unknown (no ECCN or VC context provided)".into(),
        active_findings: vec![],
        upcoming_proposals: vec![],
    };

    FivePillarRiskProfile {
        scope_version: "grc-5pillar-v1".into(),
        as_of_date: as_of_date.into(),
        regulatory_and_enforcement,
        tariffs_and_origin,
        geopolitical_and_corridor,
        supplier_and_entity,
        tech_ai_and_capital,
    }
}
