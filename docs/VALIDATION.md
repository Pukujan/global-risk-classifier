# Validation Plan: Metamorphic Invariants & Hidden Holdout Evaluation

This document defines the verification strategy for **Global Risk Classifier** so that compliance logic, temporal history, ontology safety, and answer-key protections are mathematically tested rather than judged by eyeballing sample outputs.

---

## 1. Metamorphic Testing (8 Required Invariants)

Metamorphic testing verifies that **controlled single-factor changes** to an input produce exact, predictable changes (or exact invariance) in the output:

| ID | Invariant Name | Controlled Mutation | Required Output Property |
| --- | --- | --- | --- |
| **M1** | **Jurisdiction Mutation** | Keep product (`Replacement battery`) fixed; switch market across `nyc`, `nj`, `de`, `cn`, and an unreviewed market (`tokyo`). | Each reviewed market returns distinct governing instruments & required standards (`UL 2271`, `P.L. 2025 c. 285`, `EU 2023/1542`, `CCC`); unreviewed market returns `status: "research_preview"` and `readinessScore: null`. |
| **M2** | **Missing-Fact Mutation** | Compare complete product facts (`Replacement battery`, `standalone`, `online`, `nyc`) against incomplete facts (`"battery"`, `isStandalone: null`, or `location: unknown`). | Incomplete input must NOT return `ready`; must return `needs_review` with non-empty `missingFacts[]` identifying the exact missing fact. |
| **M3** | **Point-in-Time Temporal Mutation** | Keep product (`Replacement battery`) and market (`cn`, China) fixed; mutate `asOfDate` from `2025-06-01` (before Nov 1, 2025) to `2026-06-01` (after Nov 1, 2025). | China's mandatory CCC certification rule (`effectiveDate: 2025-11-01`) is **absent** from `activeChecks` on `2025-06-01` and **present** on `2026-06-01`. |
| **M4** | **Pending-Bill Isolation** | Evaluate `nyc` with NYC `Int. 1189-2026` (`pending_bill`) present vs. absent from the bill feed. | `upcomingProposals[]` surfaces `Int. 1189-2026`, while `activeChecks`, `readinessScore`, and current `status` remain **identical** (pending legislation never fails today's sale). |
| **M5** | **Safety-Alert Independence** | Evaluate `nyc` with a matching `UL 2271` certificate attached, then inject an active `safety_alert` matching the battery model/lot. | `safetyEscalation` flips to `true` and `status` becomes `safety_alert`, even though the battery certificate is valid and no pending bill has passed. |
| **M6** | **Certificate-Matching Monotonicity** | Attach a certificate for the **wrong** model (`MODEL-WRONG-99`), then attach a matching `UL 2271` certificate (`BAT-X100`). | Wrong model leaves `readinessScore` blocked (`needs_evidence`, blocking item mentions model mismatch); matching model strictly increases `readinessScore.passed` and clears the battery-certificate block. |
| **M7** | **Living-Ontology Drift Safety** | Ingest a regulatory record containing an unseen concept type (`digital_battery_passport`). | Validator preserves `ontology/v1.yaml` unchanged, avoids crashing, and emits a staged `CandidateConcept` routed to the review queue. |
| **M8** | **Answer-Key & Perspective Protection** | Record an `ai_research` claim contradicting an authoritative `policy_owner` claim without owner approval. | Authoritative evaluation still reflects the `policy_owner` rule, while the conflicting `ai_research` finding is held separately for review rather than overwriting the answer key. |

---

## 2. Hidden Holdout Evaluation Suite (`tests/holdout/`)

To prevent overfitting to showcase demos, `tests/holdout/holdout.test.ts` uses **strictly separated unseen scenarios** never referenced in development fixtures or UI defaults:

| ID | Unseen Scenario | Expected Outcome |
| --- | --- | --- |
| **H1** | Standalone refurbished battery sold in **Buffalo, NY** (`nys`, non-NYC). | Triggers NY State § 495-a without falsely applying NYC-only municipal posting rules. |
| **H2** | Complete **E-bike** sold **online** in **New Jersey**, even with a matching `UL 2271` battery certificate. | Flags NJ `P.L. 2025, c. 285` online-sale/classification check—cannot become `ready` solely from a battery certificate. |
| **H3** | **E-bike charger** sold in **China** on `2026-03-15` with no CCC certificate. | `needs_evidence` requiring a model-specific CCC certificate under the Nov 1, 2025 SAMR announcement. |
| **H4** | Replacement battery dropped onto an **unreviewed city** (e.g., `Osaka, Japan`). | `status: "research_preview"`, `readinessScore: null` (never fabricates a numeric checklist score), sources/open questions populated. |
| **H5** | Multi-jurisdiction comparison (**NYC + Germany**) with a valid `UL 2271` certificate (`BAT-PRO-2026`). | NYC battery certification check passes while Germany still requires EU Batteries Regulation 2023/1542 category & producer checks (`needs_evidence`). |
| **H6** | Live ingestion of a regulation mentioning `extended_producer_responsibility` (unseen in v1 ontology). | Safely queued as `CandidateConcept` in the review queue; `ontology/v1.yaml` remains valid and untouched. |

### Acceptance Criteria
- **100% pass rate** on all 8 Metamorphic Invariants (`tests/metamorphic.test.ts`).
- **100% pass rate** on all 6 Hidden Holdout Cases (`tests/holdout/holdout.test.ts`).
- Holdout evaluation summary is logged to OctoDB (`bi_events` and Phoenix span annotation) after execution.
