# Global Risk Guide

**Global Risk Guide** is an interactive 3D research workspace that helps founders, builders, sourcing teams, and operations leaders figure out **how to build, source, ship, and sell any physical product across the world** — without getting blindsided by hidden safety rules, tariffs, or supply-chain bottlenecks.

Ask a plain question about any product and market — from agricultural gene-lab equipment in India to AI compute hardware or solar harvesters — and every screen in the workspace updates together in real time.

---

## What You Can Explore Inside the App

Every workspace has its own shareable page address, so your browser's **Back** and **Forward** buttons work naturally and refreshing keeps you right where you were.

### 1. 3D Globe (Home)
- Shows your active manufacturing, transit, and destination route across an interactive glowing 3D Earth.
- Click any country hub to inspect its local rules, safety alerts, upcoming laws, or run a fresh live scan for your product.
- Drag country hubs directly onto your route to add or swap manufacturing, transit, and sales stops.

### 2. 3D Blueprint
- Breaks your product down into its real physical sub-assemblies and raw materials — generated live for whatever product you're researching, never padded with fake placeholder parts.
- Explode or assemble the 3D wireframe view, click any part to see where it's sourced, compare tariffs and shipping times across countries, and drag alternative country hubs onto any part to preview cost and duty changes instantly.

### 3. 3D Supply Network & 2D Multi-Chain Flow
- **3D Orbit View:** Visualizes your product at the center surrounded by its parts, raw materials, and country hubs in 3D space.
- **2D Multi-Chain Flow:** Maps the full 5-stage journey from raw materials → sub-assemblies → origin hubs → shipping corridors → destination markets. Click any card once to highlight its entire connected chain, or click it again to open its full details panel.

### 4. Analytics & Regulatory Outlook
- Automatically filters to your **active route** (for example, China → India) so you only see the rules, recalls, and upcoming changes relevant to the countries you're actually researching — with a one-click toggle if you ever want to browse the full global catalog.
- Includes live hub comparisons, historical rule trends, and risk domain breakdowns.

### 5. Research Chat
- Ask anything in plain English — from market gaps and product ideas to customs rules, tariffs, and alternative shipping routes.
- Streams clear, structured answers with interactive choice cards you can load straight into Blueprint with one click.
- Includes a direct **+ New** button right in the Chat header to cancel any running search and start a completely clean blank guide with zero leftover product or route data.

### 6. 360-Degree Spatial Room
- Puts all seven workspaces around you in a spacious 360-degree starry dome anchored by a glowing holographic centerpiece pedestal and floor light beams.
- **Left-Side Angled Screen Switcher:** Inspired by macOS Stage Manager, stacked 3D-angled miniature cards (with fanned stacks for multi-view spaces) let you jump between screens or close open panels in one click.
- **Adapts to Every Screen Size:**
  - *Full Desktop:* Pinned angled preview strip and full bottom compass controls.
  - *Split-Pane & Laptops:* Compact auto-peek icon dock that fans out on hover, plus a neat Tools menu so nothing ever clips.
  - *Tablets:* One-finger drag to look around, two-finger pinch to fly forward and backward, and optional device-tilt gyroscope.
  - *Phones:* Clean full-width focus sheets with left/right swipe between screens and a compact bottom screen picker.

---

## How We Keep State Clean & Prevent Fake Data

The app follows a strict three-part ownership design so screens never drift out of sync:

1. **The Page Address** owns which workspace and saved guide you are viewing.
2. **The Data Cache** owns remote server data and never fetches a supply chain when you're on a blank new guide.
3. **The Central State Machine** owns your active research lifecycle (**Blank**, **Researching**, and **Active**), guaranteeing that clicking **+ New** wipes every screen cleanly and that late responses from cancelled searches are automatically ignored.

Every change to the repository is checked automatically by our quality workflow:
- **Architectural Guardrails:** Automatically scans every source file to block duplicate state machines, background sync loops, and fake starter or fallback data.
- **Type & Build Verification:** Confirms the entire app compiles cleanly with zero errors.
- **State-Graph & Randomized Fuzz Testing:** Runs 200 randomized multi-step click, cancel, and navigation sequences to verify no race conditions or stale states can slip through.
- **Metamorphic & Hidden Holdout Checks:** Tests unseen real-world industries and countries to prove fresh questions never inherit stale data from previous sessions.

---

## Getting Started Locally

1. **Install dependencies:**
   ```bash
   npm install
   ```
2. **Add your private workspace settings:**
   Copy `.env.example` to `.env` and fill in your private database and research model keys. (Never commit `.env`.)
3. **Build and launch the app:**
   ```bash
   npm run build
   npm start
   ```
4. Open [http://localhost:3001](http://localhost:3001) in your browser.

### Useful Commands

- **Check state & architecture guardrails:** `npm run check:guards`
- **Run all automated safety & state checks:** `npm run test:ci`
- **Run full suite including live database checks:** `npm test`
- **Build for production:** `npm run build`

---

## Additional Guides

- [Running Checks & Hosting on Your Private Server (VPS)](docs/VPS_RUNNER.md)
- [Product Design Document](docs/PDD.md)
- [System Design Document](docs/SDD.md)
- [Validation & Holdout Testing Plan](docs/VALIDATION.md)
- [State Ownership Rules for Contributors](AGENTS.md)
