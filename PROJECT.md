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
| **Web Frontend** | React + TypeScript + **TanStack Router** + **TanStack Query** + **XState v5** + **Tailwind Semantic Tokens** | Multi-view workspace: **Intelligence Hub** (`/` with 7 tabs), **3D Globe** (`/globe`), **3D Blueprint** (`/blueprint`), **3D Supply Graph** (`/graph`), **360° VR Lab** (`/vr`), **Research Chat** drawer with Generative Agent UI cards, and **Friendly / Technical** depth & theme modes (`:root` / `.surface-clarity`). |
| **Primary Backend & API** | **Rust + Axum + Tokio** (`rust-backend/`) | High-speed, memory-safe HTTP API + pure **Verified Risk Core** (`core.rs`) checked with **Proptest** randomized property proofs and **Kani** harnesses. |
| **Live Companion API & Streaming Server** | Node.js + Express + TypeScript (`server/`) | Production server at `https://grc.design-bakery.com`: SSE chat streaming (`vibe/glm-5.3` via LiteLLM fleet gateway + Vault fallback), live 3D supply-chain generation, Guided Walk briefing generator, PDF/ZIP project ingest, walk-forward corridor forecaster, and `/v1` Open Risk Data API + MCP tools. |
| **Protocol Formal Verifier** | **Quint** (`formal/policy_lifecycle.qnt`) | Exhaustively checks state-machine invariants across AI discoveries, human review queues, ontology promotions, pending bills, and safety alerts. |
| **Single Data & AI Backbone** | **OctoDB** (`geopolicy-checker`) | Entity Graph (`default` + `ledger`), Bitemporal Claim Ledger, Hybrid Search, File Storage, Phoenix Tracing, DuckLake/Parquet analytics, and Vault Credential Relay (**Jev 1.14**, **TinyFish**, **OpenRouter / Mistral**). |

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

- **Phase 1 *(Complete)*:** OctoDB single data layer, live Jev 1.14 verdicts, polite open-feed pre-fetch with unchanged-content skip, 27 seeded rules, Quint formal spec, and Rust + Axum Verified Core.
- **Phase 2 *(Complete & Live at `https://grc.design-bakery.com`)*:** Depth-Driven Hybrid UI (`Intelligence Hub` with 7 tabs, `3D Globe`, `3D Blueprint` CAD ink drafting & sculpted drone, `3D Supply Graph`, `360° VR Lab`), 5 real-world route stop roles (`origin`, `assemble`, `transit`, `use`, `sell`), temporary route comparison vs. adoption, `vibe/glm-5.3` Chat & Guided Walk, Generative Agent UI visual cards, **Friendly vs. Technical** depth modes with global semantic CSS tokens (enforced by Rule 10), BOM/PDF project ingestion, and anti-hijack explain-only protections.
- **Phase 3 *(Live & Expanding)*:** Multi-stop supply-chain routes, walk-forward online logistic corridor disruption forecasting (graded by Brier Skill on 30-day delayed labels), Data & Benchmarks live manifests, and `/v1` Open Risk Data endpoints + MCP tools (`routes/evaluate`, `tariffs/lookup`, `entities/screen`, `corridors/forecasts`, `regulations/search`, `benchmarks`, `openapi.json`).
- **Phase 4 *(Next)*:** Expanded bulk authoritative feed coverage (EU sanctions, full maritime advisories), self-serve API keys, catalog monitoring webhooks, and OctoDB PostgreSQL cutover once workspace template collation is fixed.

---

## 5. Guided File Map

- **3-Tier State & Routing:** [`src/router.tsx`](src/router.tsx), [`src/state/appMachine.ts`](src/state/appMachine.ts), [`src/App.tsx`](src/App.tsx)
- **Global Theme & Design System:** [`src/index.css`](src/index.css) (`:root` / `.surface-clarity`), [`AGENTS.md`](AGENTS.md)
- **Chat Visual Cards & Blueprint Craft:** [`src/components/spatial/ChatVisualWidgets.tsx`](src/components/spatial/ChatVisualWidgets.tsx), [`src/components/spatial/BlueprintWorkspace.tsx`](src/components/spatial/BlueprintWorkspace.tsx), [`src/components/spatial/machinery.ts`](src/components/spatial/machinery.ts), [`src/components/GlobeCanvas.tsx`](src/components/GlobeCanvas.tsx)
- **Intelligence Hub & Benchmarks:** [`src/components/spatial/AnalyticsWorkspace.tsx`](src/components/spatial/AnalyticsWorkspace.tsx), [`src/components/spatial/HubSubViews.tsx`](src/components/spatial/HubSubViews.tsx)
- **AI Streaming & Structured Actions:** [`server/tanstackAiStream.ts`](server/tanstackAiStream.ts), [`server/spatialPrompt.ts`](server/spatialPrompt.ts), [`server/index.ts`](server/index.ts)
- **Automated Guardrails & Tests:** [`scripts/check-state-guards.ts`](scripts/check-state-guards.ts) (Rules 1–10), [`tests/workspaceActionsAndHonesty.test.ts`](tests/workspaceActionsAndHonesty.test.ts), [`tests/metamorphic.test.ts`](tests/metamorphic.test.ts), [`tests/holdout/holdout.test.ts`](tests/holdout/holdout.test.ts)
- **Quint State-Machine Proof:** [`formal/policy_lifecycle.qnt`](formal/policy_lifecycle.qnt)
- **Rust Verified Risk Core:** [`rust-backend/src/core.rs`](rust-backend/src/core.rs), [`rust-backend/src/catalog.rs`](rust-backend/src/catalog.rs), [`rust-backend/src/octo.rs`](rust-backend/src/octo.rs), [`rust-backend/src/main.rs`](rust-backend/src/main.rs)
- **Durable Specs:** [`docs/UX_FLOW.md`](docs/UX_FLOW.md), [`docs/PDD.md`](docs/PDD.md), [`docs/SDD.md`](docs/SDD.md), [`docs/VALIDATION.md`](docs/VALIDATION.md), [`ontology/v1.yaml`](ontology/v1.yaml).
