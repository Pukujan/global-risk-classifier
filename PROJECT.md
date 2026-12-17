# Global Risk Classifier — Project Definition (`PROJECT.md`)

[AI research lab plan](docs/AI_RESEARCH_LAB.md) covers the local prototype, voice integration, spatial controls, validation and future hosting. Start with its “Resume here” section before continuing lab work.

[Master Build & Verification Plan](docs/MASTER_PLAN_AND_VERIFICATION.md) is the durable plan of record covering our Deep Wedge + Broad Backbone scope, Bronze/Silver/Gold DuckLake + GLEIF + structured RAG + GDELT 2.0 forecasting architecture, 10-layer verification stack, synthetic PDF tests, and phased OIO GitHub issue roadmap.

**Mission:** Build a fast, auditable, formally verified **Product Compliance & Market Access** desk—combining an interactive Chat-and-Map interface, a Living Ontology, a single **OctoDB** data & trace backbone, and a **Rust + Quint Verified Core**—while serving as a hands-on engineering craft project for learning **Rust (Axum)**, **TanStack Query**, and **formal verification**.

---

## 1. Strategic Focus & Competitive Reality

**Long-term research goal.** Build an AI-powered pipeline for live global research and forecasting across **40 million+ documents**. Start with product compliance and market access, then use changes in regulations, trade and shipping conditions to investigate emerging supply chain risks. The [engineering roadmap](docs/ARCHITECTURE_DECISIONS_AND_ROADMAP.md#4-live-global-research-and-forecasting) describes how hybrid ETL/ELT, machine learning and context engineering fit together. The document count is a design target.

- **Target Problem:** Answering *"Can we store, ship, or sell **this exact product and model number** in **this exact jurisdiction** on **this date**, what proof is missing, what proposals are pending, and are there active safety alerts?"*
- **Incumbent Landscape:** Enterprise platforms already exist across pieces of this space—**Assent / Sphera** (BOM & EU Battery Passports), **Enhesa / C2P / SCOREalytics** (macro & regulatory intelligence), **Descartes / SAP GTS / Thomson Reuters** (export controls), and **Zonos / Avalara** (cross-border duties).
- **Where We Differentiate Long-Term:**
  1. **Self-serve speed & clarity** for hardware brands, importers, and regional marketplaces ignored by \$50k+/year enterprise contracts.
  2. **Closing the operational loop** from law → exact SKU/model certificate check → clearing holds.
  3. **Mathematically checked core invariants** (a pending bill can *never* fail today's sale; an unapproved AI finding can *never* overwrite policy-owner truth; an unreviewed market *never* fabricates a score; safety alerts *always* escalate).

---

## 2. Technology Stack (Path A — Verified, Fast & Modular)

| Layer | Technology | Role |
| --- | --- | --- |
| **Web Frontend** | React + TypeScript + **TanStack Query** | Three-panel workspace (Saved Sessions · Chat & Report Cards · Drag-and-Drop Map + Living Ontology + Review Queue + Analytics). |
| **Primary Backend & API** | **Rust + Axum + Tokio** (`rust-backend/`) | High-speed, memory-safe HTTP API + pure **Verified Risk Core** (`core.rs`) checked with **Proptest** randomized property proofs and **Kani** harnesses. |
| **Companion TS/Ingestion Runner** | Node.js + TypeScript (`server/`) | Existing full-featured API, SSE stream, polite open-feed pre-fetch (`prefetchPipeline.ts`), and Vitest metamorphic/holdout suites. |
| **Protocol Formal Verifier** | **Quint** (`formal/policy_lifecycle.qnt`) | Exhaustively checks state-machine invariants across AI discoveries, human review queues, ontology promotions, pending bills, and safety alerts. |
| **Single Data & AI Backbone** | **OctoDB** (`geopolicy-checker`) | Entity Graph (`default` + `ledger`), Bitemporal Claim Ledger, Hybrid Search, File Storage, Phoenix Tracing, and Vault Relay (**Jev 1.14**, **TinyFish**, **OpenRouter**). |

---

## 3. Product Verticals & Global Coverage

1. **Lithium-Ion Batteries & Micromobility *(Primary Wedge)*:**
   - **US:** New York City (UL 2271 / UL 2849 + online safety notice + pending `Int. 1189-2026`), Buffalo / NY State (§ 495-a + second-use restrictions), New Jersey (`P.L. 2025, c. 285`), California (accredited UL 2271 / UL 2849), Texas (federal UN 38.3 baseline).
   - **Asia:** China (mandatory CCC), South Korea (KC 62133-2 + local holder), Japan (METI DENAN Circular PSE).
   - **EU:** Germany & France (EU Batteries Reg 2023/1542 + France Triman / AGEC producer ID).
   - **Middle East:** UAE (MoIAT ECAS) & Saudi Arabia (SASO SABER PCoC/SCoC).
2. **AI / Advanced Semiconductors *(Second Lane)*:**
   - **US (BIS EAR)**, **China (MOFCOM)**, **Taiwan (MOEA SHTC)**, **South Korea (MOTIE)**, **Japan (METI FEFTA)**, **Singapore (STGC transshipment)**, **EU (Dual-Use 2021/821) + Netherlands (CDIU)**, **UAE (EOCN + BIS)**, and **Saudi Arabia (CST/ZATCA + BIS)**.

---

## 4. Phased Roadmap

- **Phase 1 *(Complete)*:** Three-panel Chat + Map + Living Ontology UI, OctoDB single data layer, live Jev 1.14 verdicts, polite open-feed pre-fetch with unchanged-content skip, guest refresh cooldown, 27 seeded rules, Quint formal spec, TanStack Query UI, and Rust + Axum Verified Core.
- **Phase 2 *(Real Document Wedge)*:** Real factory PDF certificate parsing (extracting model numbers, standard versions, issue dates, and testing-lab accreditation), plus validation interviews with battery/hardware sellers.
- **Phase 3 *(Full Supply-Chain Routes)*:** Origin → Transit Hub → Warehouse Fire Code → Destination evaluation in Living Ontology v2.
- **Phase 4 *(Developer API & Webhooks)*:** Self-serve API keys, catalog monitoring webhooks for recalls/new laws, and checkout/warehouse integrations.

---

## 5. Guided File Map (For Learning Rust, TanStack & Formal Verification)

- **Quint State-Machine Proof:** [`formal/policy_lifecycle.qnt`](formal/policy_lifecycle.qnt) — Read this first to see how formal invariants protect the human review & ontology promotion pipeline.
- **Rust Verified Risk Core:** [`rust-backend/src/core.rs`](rust-backend/src/core.rs) — Pure Rust compliance engine with `proptest!` invariant proofs and `#[cfg(kani)]` formal harnesses.
- **Rust Catalog & Rules:** [`rust-backend/src/catalog.rs`](rust-backend/src/catalog.rs) — Jurisdiction hierarchies across US, Asia, EU, and Middle East.
- **Rust OctoDB & Jev Client:** [`rust-backend/src/octo.rs`](rust-backend/src/octo.rs) — Async `reqwest` client talking to OctoDB and TypeSafe Jev 1.14.
- **Rust Axum Server:** [`rust-backend/src/main.rs`](rust-backend/src/main.rs) — High-speed HTTP API exposing the Verified Core.
- **TanStack Query Frontend:** [`src/App.tsx`](src/App.tsx) & [`src/main.tsx`](src/main.tsx) — Reactive caching, mutations, and query invalidation.
- **Durable Specs:** [`docs/PDD.md`](docs/PDD.md), [`docs/SDD.md`](docs/SDD.md), [`docs/VALIDATION.md`](docs/VALIDATION.md), [`ontology/v1.yaml`](ontology/v1.yaml).
