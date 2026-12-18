# Validation Plan: Guardrails, Metamorphic Invariants & Hidden Holdout Evaluation

This document defines the verification strategy for **Global Risk Guide** so that compliance logic, temporal history, ontology safety, state ownership, design-system tokens, AI honesty, and 3D Blueprint geometry are automatically checked rather than judged by eyeballing sample outputs.

---

## 1. Automated Verification Stack (`25 CI Test Files / 145 Tests`)

| Layer | File / Command | What It Verifies |
| --- | --- | --- |
| **10 AST & Design-System Guardrails** | `npm run check:guards` (`scripts/check-state-guards.ts`) | Scans all `src/` and `server/` files: bans orphaned `useMachine` actors, leaf `setQueryData`, effect sync loops, fake starter/fallback data, swallowed DB writes, hardcoded serving caches, unverified `verified_clear` verdicts, unauthenticated admin mutations, and Rule 10 raw stateful light hex backgrounds (`no-raw-stateful-light-hex`). |
| **TypeScript + Vite Build** | `npm run build` | Confirms clean full-stack typing (`tsc --noEmit`) and production bundle output. |
| **State-Graph & Fuzz Testing** | `tests/state-invariants.test.ts` | XState v5 + `fast-check` randomized multi-step click, cancel, session, and navigation sequences ensuring blank resets and monotonic `requestSeq` race guards. |
| **Quint Conformance** | `tests/quint-conformance.test.ts` | Binds runtime TypeScript transitions to `formal/policy_lifecycle.qnt` safety invariants. |
| **Metamorphic Suite (12 Invariants)** | `tests/metamorphic.test.ts` | Verifies M1–M12 controlled single-factor mutations produce exact expected behavior or invariance. |
| **Hidden Holdout Suite (11 Cases)** | `tests/holdout/holdout.test.ts` | Verifies H1–H11 unseen jurisdictions, rules, and custom industrial domains never fall back to E-bike/NYC defaults. |
| **Workspace Actions, Honesty, Agent UI & Drone Blueprint** | `tests/workspaceActionsAndHonesty.test.ts` | Verifies natural map/walk routing, `explainOnly` anti-hijack guard, 5-role stops (`use`/`assemble`), location/Hub notice filtering, temporary `SET_PREVIEW_ROUTE` vs. `ADOPT_ROUTE`, nested `[[AGENT_UI:...]]` parsing alongside `A2UI_CHOICES` & `WORKSPACE_ACTION`, and 4-layer sculpted Agricultural Drone Sprayer geometry across both palettes. |
| **Synthetic BOM/PDF, Medallion & RAG Evals** | `tests/synthetic-bom-pdd-and-randomized.test.ts`, `tests/synthetic-pdf-and-medallion.test.ts`, `tests/rag-and-forecast-evals.test.ts` | Validates certificate model matching, corrupted-PDF honesty, entity contagion, medallion parsing, RAG relevance gating, and walk-forward corridor forecasting benchmarks. |

---

## 2. Metamorphic Testing (12 Required Invariants — `tests/metamorphic.test.ts`)

| ID | Invariant Name | Controlled Mutation | Required Output Property |
| --- | --- | --- | --- |
| **M1** | **Jurisdiction Mutation** | Keep product (`Replacement battery`) fixed; switch market across `nyc`, `nj`, `de`, `cn`, and an unreviewed market (`tokyo`). | Each reviewed market returns distinct governing instruments & required standards (`UL 2271`, `P.L. 2025 c. 285`, `EU 2023/1542`, `CCC`); unreviewed market returns `status: "research_preview"` and `readinessScore: null`. |
| **M2** | **Missing-Fact Mutation** | Compare complete facts against incomplete facts (`"battery"`, `isStandalone: null`, or unknown location). | Incomplete input cannot return `ready`; returns `needs_review` with non-empty `missingFacts[]`. |
| **M3** | **Point-in-Time Temporal Mutation** | Mutate `asOfDate` across China's mandatory CCC effective date (`2025-11-01`). | Rule is absent before `2025-11-01` and present after. |
| **M4** | **Pending-Bill Isolation** | Evaluate `nyc` with pending bill `Int. 1189-2026` present vs. absent. | Surfaces in `upcomingProposals[]` only; `activeChecks`, `readinessScore`, and `status` stay identical. |
| **M5** | **Safety-Alert Independence** | Inject an active `safety_alert` alongside a valid matching `UL 2271` certificate. | `safetyEscalation` flips `true` and `status` becomes `safety_alert`. |
| **M6** | **Certificate-Matching Monotonicity** | Attach wrong-model cert, then matching `UL 2271` cert. | Wrong model keeps blocking check; matching model strictly increases `readinessScore.passed`. |
| **M7** | **Living-Ontology Drift Safety** | Ingest an unseen concept type (`digital_battery_passport`). | Preserves `ontology/v1.yaml` unchanged and emits a staged `CandidateConcept`. |
| **M8** | **Answer-Key & Perspective Protection** | Record conflicting `ai_research` claim against `policy_owner` truth. | Authoritative evaluation keeps `policy_owner` rule; AI claim stays held for review. |
| **M9** | **History / Order Independence** | Ask about India agri-biotech after differing prior session states. | Produces identical product & route regardless of prior session history. |
| **M10** | **Absorbing Idempotency** | Compare `RESET_GUIDE` once vs. twice vs. fresh blank boot. | All three produce the exact same clean blank state. |
| **M11** | **Zero-Fake-Data Invariant** | Pass empty inputs and unseen custom products. | Never fabricates E-bike or lithium battery parts. |
| **M12** | **Case & Punctuation Permutation Invariance** | Vary casing/punctuation on custom product & country queries. | Extracts identical normalized product and destination. |

---

## 3. Hidden Holdout Evaluation Suite (11 Unseen Cases — `tests/holdout/holdout.test.ts`)

| ID | Unseen Scenario | Expected Outcome |
| --- | --- | --- |
| **H1** | Standalone refurbished battery in **Buffalo, NY** (`nys`, non-NYC). | Triggers NY State § 495-a without false NYC-only municipal rules. |
| **H2** | Complete **E-bike** sold **online** in **New Jersey** with valid `UL 2271` battery cert. | Flags NJ `P.L. 2025, c. 285` even with valid battery cert. |
| **H3** | **E-bike charger** sold in **China** on `2026-03-15` with no CCC cert. | `needs_evidence` requiring model-specific CCC cert. |
| **H4** | Replacement battery on unreviewed city (**Osaka, Japan**). | `status: "research_preview"`, `readinessScore: null`. |
| **H5** | Multi-jurisdiction (**NYC + Germany**) with valid `UL 2271` cert. | NYC battery check passes while Germany flags EU Batteries Reg 2023/1542. |
| **H6** | Unseen **EPR** concept ingestion. | Queued as `CandidateConcept` without mutating `ontology/v1.yaml`; logged to OctoDB. |
| **H7** | Unseen **CRISPR gene sequencing reagents & thermal cyclers** in **India**. | Never falls back to E-bike or NYC. |
| **H8** | Unseen **marine desalination units** for **UAE**. | Infers custom product & UAE destination cleanly. |
| **H9** | Unseen **surgical robotics** in **Germany**. | Infers custom product & Germany market cleanly. |
| **H10** | Unseen **industrial coffee roasters** in **Mexico**. | Infers custom product & Mexico market cleanly. |
| **H11** | Live supply-chain generation for **Agri-Biotech & Gene Lab Systems**. | Produces real domain parts (zero fake lithium battery parts). |

---

## 4. Acceptance Criteria
- **10/10 guardrails passing** (`npm run check:guards`).
- **100% pass rate** on all **25 CI test files / 145 tests** (`npm run test:ci`), including 12/12 Metamorphic Invariants and 11/11 Hidden Holdout Cases.
- **Zero browser console/page errors** during live Chrome verification across **Friendly** and **Technical** modes.
