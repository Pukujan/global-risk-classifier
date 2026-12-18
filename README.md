# Global Risk Guide

Live app: **[https://grc.design-bakery.com](https://grc.design-bakery.com)**

**Global Risk Guide** is an interactive 3D research workspace that helps founders, builders, sourcing teams, and engineering leads figure out **how to build, source, assemble, ship, use, or sell any physical product across the world** — without getting blindsided by hidden safety rules, tariffs, sanctions, forced-labor bans, or shipping bottlenecks.

Ask a plain question about any product and route — from an economical plastic recycling line or agricultural drone sprayer to gene-lab equipment or power electronics — and every view updates together in real time.

> For the local spatial lab workbench at `/vr`, see the [AI research lab plan](docs/AI_RESEARCH_LAB.md) (start with its “Resume here” section before continuing lab work).

---

## Who This Is For

Global Risk Guide supports two audiences seamlessly through the top-bar **Friendly | Technical** toggle:

- **Founders, Product Managers, Strategists & Everyday Builders (`Friendly` mode):** Run self-reliant initial hardware, sourcing, and compliance research in calm, plain everyday English before spending weeks waiting on customs brokers or legal counsel. Heavy charts, raw HS prefixes, and developer endpoints stay neatly tucked out of sight until you ask for them.
- **Hardware Engineers, Sourcing Leads & Trade Compliance Reviewers (`Technical` mode):** Inspect sub-assembly bills of materials, candidate HS/HTS classifications, stacked tariffs, restricted-party ownership graphs, official citations, calibration metrics, and `/v1` Open Risk Data endpoints.

---

## What It Actually Does

1. **Plain-Language & File-Driven Research:** Start by asking a question in Chat **or** uploading real project files (BOMs, CSVs, certificates, invoices, or ZIP archives).
2. **Chat & User Buttons Are the Single Authority:** Tell the assistant what you are building, correct it at any time (*"no, not that system — switch to a solar freeze dryer"*), or narrow/expand a multi-machine setup (*"drop the washer and dryer, just keep the lean 2 machines"*). Chat's structured actions and your explicit button clicks immediately update the active lineup across **3D Blueprint**, **3D Supply Network**, **3D Globe**, **Intelligence Hub**, and **360° VR** — never silently substituting unrelated machinery.
3. **Multi-Machine Lineups:** When your setup spans multiple machines (for example, a 4-stage recycling line or a lean 2-machine line), the workspace tracks and displays **every item in your lineup** as clickable pills on Blueprint and 3D Graph, and focuses rules, tariffs, and risks across those exact items.
4. **5-Role Trade Route Mapping:** Model real supply chains across **Made**, **Assemble**, **Transit**, **Use here**, and **Sell here** stops — distinguishing a self-operated factory machine from a retail consumer product.
5. **5-Pillar Risk Scoring & Alternate Hub Comparison:** Evaluate options across **Legal**, **Ethics / Forced Labor**, **Sanctions**, **Tariffs**, and **Logistics**, compare alternative manufacturing hubs side by side, and forecast 30-day shipping chokepoint disruptions.
6. **Print-Ready PDF Briefings:** Export a clean executive briefing covering your active lineup, route, risks, citations, and open gaps.

---

## Verified Official Data Sources & 3-Tier Honesty Guarantee

Global Risk Guide stores and syncs real public trade, sanctions, regulatory, and maritime datasets through a **Bronze → Silver → Gold** medallion pipeline backed by hybrid semantic and graph retrieval in **OctoDB**, paired with live official-portal lookups when you research a new product or country.

| Category | Official Sources & Feeds | What They Cover |
| :--- | :--- | :--- |
| **Tariffs & Trade Agreements** | **USITC HTSUS & Chapter 99 / Section 301 overlays**, **UK Trade Tariff v2**, **USMCA / EVFTA / RCEP / CEPA** rules of origin | Base MFN duties, stacked Section 301/232 surcharges, preferential FTA rates, and regional value content thresholds |
| **Sanctions, Forced Labor & Ownership** | **US Consolidated Screening List (CSL / BIS / OFAC)**, **DHS UFLPA Forced Labor Entity List**, **EU Financial Sanctions (FSF)**, **UK FCDO Sanctions List**, **GLEIF** corporate ownership graph | Restricted-party matching, forced-labor supply chain bans, and corporate parent/subsidiary ownership exposure |
| **Product Safety Laws, Standards & Recalls** | **US CPSC** recalls & **Federal Register** notices, **EU Safety Gate / Machinery & CE** rules, **UK UKCA / OPSS**, **India BIS / DGFT / CMVR / FMTTI**, **Vietnam QCVN / MOST**, **China CCC / MOFCOM** dual-use controls, curated **33-jurisdiction** regulatory inventory | Mandatory safety certifications, machinery directives, import authorizations, dual-use export controls, recalls, and pending bills |
| **Maritime & Geopolitical Disruption** | **IMF PortWatch** vessel transit counts *(Non-Commercial R&D)*, **GDELT** 90-day global maritime event volume & tone, official maritime advisories | 30-day shipping corridor disruption probabilities generated by a walk-forward online logistic forecaster and graded by out-of-sample **Brier Skill** |
| **User Uploads & Live Grounding** | Uploaded BOMs/certificates/invoices/ZIPs + live official-portal search + **OctoDB Hybrid RAG** | Grounds answers in your real suppliers and certificates first, plus newly discovered official notices for custom products |

### The 3-Tier Honesty Guarantee

Every answer and dashboard separates evidence into three clear tiers:
1. **Uploaded Factory Files:** Real BOMs, supplier lists, and certificates you upload (until uploaded, suppliers and certificates are explicitly flagged **not screened yet**).
2. **Verified Official Rules & Feeds:** Government sanctions lists, tariff schedules, recall feeds, and maritime datasets tracked with live freshness manifests inside **Data & Benchmarks**.
3. **Clearly Labeled Estimates:** Whenever prices, margins, or candidate HS codes come from general background knowledge rather than verified files or official feeds, the app flags them **up front as rough estimates** — never fabricating starter e-bike data or pretending unverified suppliers were cleared.

---

## Workspaces Inside the App

Every workspace has its own shareable URL, so browser **Back** / **Forward** navigation works naturally and refreshing keeps your active view and saved guide.

### 1. Intelligence Hub (`/`, Home)
Organized into seven focused sections with crisp Swiss paper-white styling in **Friendly** mode and obsidian high-contrast telemetry styling in **Technical** mode:
- **Risk Overview:** Five-pillar scorecard (`Legal`, `Ethics`, `Sanctions`, `Tariffs`, `Logistics`), 30-day corridor disruption forecasts, and product-scoped **Active Alerts & Verified Sources**. In **Friendly** mode, shows a **Plain-English Bottom Line** callout and neatly tucks heavy charts behind **Show detailed charts & scores**.
- **Suppliers & Factories:** Entity screening with corporate ownership checks and honest unverified status flags when supplier lists haven't been uploaded yet.
- **Trade & Duties:** Lane tariff lookups, stacked duties, and route cost tradeoffs.
- **Customs Rulings:** Domain-filtered regulatory coverage and searchable rules.
- **Logistics & Ports:** Corridor disruption forecasts and port transit context.
- **Uploads & Parts:** Drop BOMs, certificates, invoices, or ZIP archives to ground answers in real factory files (plus starter sample packs).
- **Data & Benchmarks:** Walk-forward online logistic corridor forecaster graded by **Brier Skill**, dataset freshness manifests, and `/v1` Open Risk Data endpoints (tucked behind **Show developer endpoints** in Friendly mode).

### 2. 3D Globe (`/globe`)
- Interactive 3D Earth with a 2D map toggle supporting **5 real-world route stop roles**: **Made**, **Assemble**, **Transit**, **Use here**, and **Sell here**.
- **Route Comparison vs. Switching:**
  - **Compare on globe** overlays a suggested route temporarily with dashed amber arcs, amber `PREVIEW` badges, and a top **Comparing:** bar (`Switch to this route` / `Dismiss`) without overwriting your saved route.
  - **Use this route** permanently switches your project's active route across every screen and marks the card **Active route**.
- **Product-scoped Country Drawers:** `Rules`, `Incidents`, and `Upcoming` filter strictly to your active product (with an optional **Show all** toggle). Clicking **Explain in Chat** explains a local notice without hijacking your active product.
- **Guided Walk (Route Briefing Tour):** Generates a concrete stop-by-stop action briefing powered by **`vibe/glm-5.3`**, incorporating your conversation history and live corridor risk forecasts.

### 3. 3D Blueprint (`/blueprint`)
- Breaks your product into physical sub-assemblies and raw materials generated live for your product (zero fake fallback parts).
- Renders **CAD ink drafting outlines** and studio daylight lighting on a dual-scale architectural grid in **Friendly** mode (calm callouts with subtle risk dots), or dark telemetry HUD styling in **Technical** mode (bracketed engineering codes and red **Risk Lock** badges).
- Features a **sculpted multi-layer Agricultural Drone Sprayer** (brushed motors & swept propellers lifted cleanly above a beveled cobalt X-frame unibody, compact Flight Controller PCB with header pins, and frosted graduated spray tank over a warm brushed-brass spray boom and nozzles).
- Click any part to inspect sourcing, tariffs, and transit days, or drag alternative country hubs directly onto parts to preview changes.

### 4. 3D Supply Network (`/graph`)
- **3D Orbit View:** Product at center surrounded by parts, raw materials, and country hubs.
- **2D Multi-Chain Flow:** Full 5-stage view from raw materials → sub-assemblies → origin hubs → shipping corridors → destination markets.

### 5. Research Chat & Generative Agent UI
- Powered by **`vibe/glm-5.3`** through the private LiteLLM fleet gateway with smooth gliding reveal (`requestAnimationFrame`).
- **Natural Workspace Steering:** Structured `[[WORKSPACE_ACTION:...]]` directives let Chat open any screen, switch Hub tabs, toggle **Friendly / Technical**, start **Guided Walk**, or launch **PDF Briefing** export.
- **Rich Visual Cards (`[[AGENT_UI:...]]`):** Substantive answers automatically render takeaway callouts, 2×2 KPI metric tiles labeled **Verified** vs. **Est.**, side-by-side comparison cards with visual risk bars, interactive **Action Checklists**, and workspace quick-jump chips.
- **Exploratory 3D Choice Cards (`[[A2UI_CHOICES:...]]`):** Load candidate product concepts straight into Blueprint in one click.
- **Anti-Hijack Protection & Printable PDF Briefings:** Explain-only rule lookups preserve your active product, and **Export PDF Briefing** produces a clean print-ready briefing sheet.

### 6. 360° VR Spatial Lab (`/vr`)
- Forward-facing glass displays with matte dark backplates (never mirrored backwards when orbiting behind), wired to real live 5-pillar risk figures and 5-role stop tags.
- Full spatial workbench prototype details live in [`docs/AI_RESEARCH_LAB.md`](docs/AI_RESEARCH_LAB.md).

---

## Friendly vs. Technical Modes & Global Design System

The top-bar **Friendly | Technical** toggle changes **both** visual theme and content depth:
- **Friendly (`.surface-clarity`):** Paper-white surfaces with precision cobalt accents, plain-English Chat answers, a **Plain-English Bottom Line** on Risk Overview, collapsed deep-dive charts and developer endpoints, and calmer Blueprint callout tags.
- **Technical (`:root`):** High-contrast obsidian surfaces with luminous cyan accents, engineering-grade Chat responses with candidate HS prefixes and standards citations, expanded deep-dive charts and `/v1` developer endpoints, and full Blueprint `Risk Lock` badges.
- **Global Token Rule (`AGENTS.md`):** Shared surfaces, Radix portals (`Select`, `Tooltip`, `HoverCard`, `Dialog`), and stateful buttons (`data-[state=on]`, `aria-pressed`) MUST use semantic theme tokens (`bg-background`, `bg-card`, `bg-secondary`, `bg-popover`, `text-foreground`, `text-muted-foreground`, `border-border`, `var(--accent)`), enforced automatically by Rule 10 (`no-raw-stateful-light-hex`) in `scripts/check-state-guards.ts`.

---

## Architecture, State Ownership & Verification

The app obeys a strict **3-Tier State Ownership** design and **Zero-Fake-Data Invariant**:
1. **URL — TanStack Router (`src/router.tsx`):** Owns active page (`/`, `/globe`, `/blueprint`, `/graph`, `/analytics`, `/vr`) and saved session (`?session=<id>`).
2. **Server Cache — TanStack Query (`src/App.tsx`):** Owns all remote API data; `supply-chain` queries stay disabled on a blank guide.
3. **Workflow Engine — XState v5 (`src/state/appMachine.ts`):** Owns the research lifecycle (`blank` → `researching` → `active`), `selectedProducts`, `routeStops`, `previewStops`, `hubOverrides`, and `requestSeq` race guards.

Every change is verified by:
- **10 Architectural & Design-System Guardrails (`npm run check:guards`):** Blocks orphaned actors, leaf cache mutations, sync loops, fake fallback data, swallowed DB writes, unverified clearances, unauthenticated admin routes, and raw light-only stateful hex colors.
- **Type & Production Build (`npm run build`):** Runs `tsc --noEmit && vite build`.
- **25 CI Test Files / 145 Tests (`npm run test:ci`):** Covers XState + `fast-check` fuzzing, 12 metamorphic invariants, 11 hidden holdout scenarios, Quint conformance, synthetic BOM/PDF & medallion pipelines, Agent UI parsing, 4-layer drone Blueprint geometry, and honesty regressions.

---

## Getting Started Locally

1. **Install dependencies:**
   ```bash
   npm install
   ```
2. **Add your private workspace settings:**
   Copy `.env.example` to `.env` and configure your OctoDB and model gateway settings. (Never commit `.env`.)
3. **Build and launch the app:**
   ```bash
   npm run build
   npm start
   ```
4. Open [http://localhost:3001](http://localhost:3001) in your browser.

### Useful Commands

- **Check all 10 guardrails:** `npm run check:guards`
- **Build TypeScript + Vite bundle:** `npm run build`
- **Run CI safety & behavior suite (25 files / 145 tests):** `npm run test:ci`
- **Run full suite including live integration tests:** `npm test`

---

## Governance & Container Deployment

- **Live ACS Governance (`AGENTS.md`):** Governed through `https://acs.design-bakery.com/mcp` and protected on `main`. Every PR opens with a plain-English problem sentence, fills the seven-row Plain PR Card, links its owning GitHub issue (`Closes #N` / `Refs #N`), embeds before/after visuals, and carries a `continuity.verification-receipt.v1` block.
- **Automatic PR Visuals:** `PR visuals capture` runs Playwright Chromium (`scripts/capture-pr-visuals.mjs`) and `PR visuals publish` stores side-by-side screenshots on `pr-assets`.
- **VPS Deployment:** `Dockerfile` and `deploy/docker-compose.vps.yml` run `grc-web` on the `study-os_edge` network behind `/healthz` and `/api/health`.

---

## Additional Guides

- [UX Flow & Workspace Journeys](docs/UX_FLOW.md)
- [Product Design Document](docs/PDD.md)
- [System Design Document](docs/SDD.md)
- [Validation, Metamorphic & Holdout Plan](docs/VALIDATION.md)
- [Architecture Decisions & Roadmap](docs/ARCHITECTURE_DECISIONS_AND_ROADMAP.md)
- [AI Research Lab Plan (`/vr`)](docs/AI_RESEARCH_LAB.md)
- [Behance Brand System & Case Study Showcase](docs/behance/README.md) ([Brand Mood Boards](docs/behance/BRAND_MOOD_BOARD.md))
- [Running Checks & Hosting on Your Private Server (VPS)](docs/VPS_RUNNER.md)
- [State Ownership & Design-System Rules for Contributors](AGENTS.md)
