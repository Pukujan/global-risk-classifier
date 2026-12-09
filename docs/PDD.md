# Product Design Document (PDD): Global Risk Classifier

**Product Category:** Product Compliance & Market Access Intelligence  
**OctoDB Workspace:** `geopolicy-checker`  
**Status:** Prototype & Validation Build (`Testing preview · Review required`)

---

## 1. Executive Summary & Problem Statement

Sellers, dropshippers, marketplaces, logistics carriers, and product safety teams face a recurring, high-stakes operational question:

> **"Can I sell or ship this exact product in this market today, what rules or proposals could change that, and what evidence is missing?"**

Regulatory requirements change frequently across **countries, states/provinces, and municipalities** (for example, New York City municipal battery laws, New York State § 495-a, New Jersey P.L. 2025 c. 285, EU Batteries Regulation 2023/1542, and China mandatory CCC certification). Treating legal compliance as a simple "yes/no" AI chat causes three dangerous failures:
1. Confusing a **pending bill** with **currently enforceable law**.
2. Missing **nested local rules** (applying a state rule while ignoring a stricter city rule).
3. Mixing up **AI research findings** with **policy-owner-approved rules**, or ignoring urgent **safety/recall alerts**.

**Global Risk Classifier** solves this by combining a chat-led interactive map workspace with a single auditable data backbone (**OctoDB**), live web research (**TinyFish**), fast claim verification (**Jev**), and a **Living Ontology** that grows safely as new regions and regulations are discovered.

---

## 2. Target Users & Value Proposition

| Persona | Primary Question | Core Value Gained |
| --- | --- | --- |
| **Seller / Dropshipper** *(Primary Demo User)* | "Is this SKU ready to list and ship to this location?" | Clear readiness status, exact missing supplier document (e.g., model-specific UL 2271 certificate), and side-by-side market comparison. |
| **Marketplace Compliance Team** | "Which listings lack mandatory safety evidence?" | Automated listing checks, clear remediation prompts for sellers, and instant lot/order exposure scoping when a safety alert arrives. |
| **Logistics & Fulfillment Carrier** | "Can this battery route safely with required labels?" | Route- and channel-specific restrictions plus required shipping documentation checks. |
| **Product Safety & Legal Owner** | "What changed, and who approved the live rule?" | Separate handling of active laws, upcoming bills, and recall alerts, with human review escalation before any AI research affects live policy. |

---

## 3. Core Functional Pillars

### 3.1 Three-Layer Regulatory Separation
Every market assessment strictly separates three independent decision layers:
1. **Current Active Rules & Today's Sale Readiness**
   - Evaluates only laws/regulations whose `effectiveDate <= asOfDate`.
   - Checks product classification, sales channel, required certifications, and uploaded seller evidence.
   - Outcome is one of:
     - `ready` — All mandatory reviewed checks verified.
     - `needs_evidence` — A mandatory check is missing or a certificate does not match the exact product/battery model.
     - `needs_review` — Key intake facts are missing (e.g., standalone vs. integrated battery, unknown destination) or legal applicability is disputed.
     - `research_preview` — Unreviewed market; sources and open questions are surfaced, **readiness score is left blank (`null`)**.
2. **Upcoming Proposals (Pending Bills)**
   - Tracked in a dedicated **Timeline / On the Radar** section (e.g., NYC Council `Int. 1189-2026`).
   - **Invariant:** A pending bill **never** fails today's active sale checks or lowers today's readiness score. It informs inventory planning and supplier lead-time risk.
3. **Safety, Reporting & Recall Alerts**
   - Evaluated independently of legislation status and certificate validity.
   - **Invariant:** A matching safety or recall notice always triggers `safetyEscalation: true` (`safety_alert`) regardless of whether a valid certificate is attached or a bill is pending.

### 3.2 Readiness Scoring Policy
- **Reviewed Markets Only:** Scores are expressed strictly as `X of Y required checks verified` (for example, `4 of 5`).
- **Mandatory Blocking Rule:** If any mandatory check fails (such as a certificate missing the exact battery model number), overall status stays `needs_evidence` even if all other checks pass.
- **No Fabricated Scores:** When a user drops a product onto an unreviewed location, live research runs in `research_preview` mode and displays sourced findings with **Score pending review** (`null`).

### 3.3 Access Modes & Safety Notice
- **Guest Preview:** Visitors can run real lookups, drag products onto the map, compare markets, attach sample certificates, and reopen saved sessions.
- **Client / Reviewer Mode:** Allows reviewers and policy owners to inspect pending escalations, promote/reject AI-researched claims, and approve proposed ontology concepts.
- **Persistent Disclaimer:** Every report and export carries:
  > **Testing preview · Review required** — This report is a research starting point and may have incomplete coverage. Verify cited official sources and obtain appropriate reviewer approval before relying on findings for a sale, shipment, refund, or recall.

---

## 4. Three-Panel Chat-and-Map User Experience

The user interface follows a **chat-first, three-panel research desk** layout:

1. **Left Panel — Sessions & Navigation**
   - Brand header (`Global Risk Classifier`), `+ New chat` button, saved session history persisted in OctoDB, Guest / Reviewer mode switch, and quick views for **Research Desk**, **Review Queue**, and **Business Analytics**.
2. **Center Panel — Chat-Led Workflow**
   - **Intake:** User types a product goal (e.g., *"I want to sell an e-bike replacement battery"*). The assistant responds with selectable, **draggable SVG product cards** (`E-bike`, `Replacement Battery`, `E-bike Charger`, or custom typed product) plus clarifying chips (standalone vs. integrated, sales channel, assessment date).
   - **Jurisdiction Scope:** Assistant asks *"One jurisdiction or compare several?"*
   - **Pre-Run Confirmation:** Displays the chosen product, clarifying facts, and target locations for user confirmation before launching research.
   - **Streaming Reports:** Displays per-market cards with Status badge, Readiness Score, Blocking Item & Next Action, inline **Attach/Upload Certificate** control (to test clearing a hold in real time), Active Rules, Timeline (Historical / Active / Pending Proposals), Safety Alerts, Official Source links, and a **Refresh research** trigger.
3. **Right Panel — Interactive World Map**
   - Dedicated location search (`Country, state, city or district`) with hierarchical suggestions.
   - Interactive SVG world map supporting **drag-and-drop** of product cards directly onto regions, disambiguation prompts when a drop lands near multiple jurisdictions, editable selected-location chips, and **pulsing live progress pins** while research runs.

---

## 5. Human Review Escalation & Living Ontology Loop

1. **Automated Gap & Low-Confidence Flagging:** When a query hits missing facts, unreviewed markets, conflicting sources, or low-confidence Jev verdicts (`insufficient_evidence` or confidence below threshold), the case is queued in the **Review Queue**.
2. **Answer-Key Protection:** Automated TinyFish discoveries are recorded strictly under the `ai_research` perspective and **never** overwrite `policy_owner`-approved rules. Only an authorized reviewer/owner decision promotes a rule into the authoritative checklist.
3. **Living Ontology Growth:** When extraction encounters a regulatory concept not yet in `ontology/v1.yaml` (e.g., EU Digital Battery Passport), it stages a `CandidateConcept` for review rather than failing or silently mutating the schema.

---

## 6. Business Intelligence & Observability KPIs

The Analytics view tracks:
- **Market Demand & Coverage Gaps:** Most queried products and jurisdictions, plus unreviewed markets triggering live research.
- **Revenue / Hold Recovery:** Queries blocked by missing evidence vs. holds cleared after certificate attachment.
- **Future & Safety Exposure:** Queries touching pending legislation or active safety alerts.
- **Review & Evaluation Health:** Open review-queue items, Phoenix trace annotations, and automated metamorphic + holdout pass rates.
