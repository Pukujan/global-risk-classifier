# Global Risk Guide — UX Flow & Workspace Journeys

This document describes the live user experience and navigation model at **[https://grc.design-bakery.com](https://grc.design-bakery.com)**.

## Core Design Principles

1. **Depth-Driven Hybrid + Genuine Friendly / Technical Modes:** Reading and decision screens default to calm Swiss paper-white with cobalt accents (`Friendly`), while 3D spatial views sit on sleek matte dark telemetry (`Technical`). Toggling **Friendly | Technical** in the top bar changes **both** the semantic theme tokens (`:root` vs. `.surface-clarity`) **and** content depth across Chat, Intelligence Hub, and 3D Blueprint.
2. **Zero Fake Starter or Fallback Data:** Fresh boot and `+ New` start completely blank. Unseen custom products either generate live parts or report `unavailable` cleanly — never fabricating e-bike or battery placeholders.
3. **Honest Provenance (`Verified` vs. `Est.`):** Every figure, rule, and screening state distinguishes verified official data or uploaded factory files from directional background estimates. Supplier screening never reports "cleared" unless real supplier files were uploaded and checked.
4. **Five Real-World Route Stop Roles:** Stops distinguish **Made** (`origin`), **Assemble** (`assemble`), **Transit** (`transit`), **Use here** (`use`), and **Sell here** (`sell`) across the Globe, Blueprint, 3D Graph, Guided Walk, and 360° VR lab.
5. **Visual Communication in Chat:** Substantive replies render structured **Generative Agent UI** cards (takeaway banner, 2×2 KPI tiles, side-by-side comparison cards with risk bars, interactive Action Checklists, and workspace quick-jump chips) alongside clean Markdown prose and tables — never raw Mermaid code dumps.

---

## Live Workspace Architecture

```mermaid
flowchart LR
  Nav["Left Nav Rail (Desktop) / Bottom Bar (Phone)"]
  Hub["Intelligence Hub (/)\n7 tabs: Risk Overview · Suppliers · Trade · Rulings · Logistics · Uploads · Data & Benchmarks"]
  Globe["3D Globe (/globe)\n2D/3D Earth · 5 Roles · Compare vs Switch · Guided Walk"]
  BP["3D Blueprint (/blueprint)\nCAD Ink Drafting · Explode/Assemble · Hub Overrides"]
  Graph["3D Supply Graph (/graph)\n3D Orbit + 2D 5-Stage Chain"]
  VR["360° VR Spatial Lab (/vr)\nForward-Facing Panels · Live 5-Pillar Data"]
  Chat["Research Chat Drawer\n& Persistent Bottom Ask Bar"]
  PDF["Printable PDF Briefing"]

  Nav --> Hub
  Nav --> Globe
  Nav --> BP
  Nav --> Graph
  Nav --> VR
  Hub <--> Chat
  Globe <--> Chat
  BP <--> Chat
  Graph <--> Chat
  Chat --> PDF
```

---

## Key User Journeys

### 1. Starting Fresh & Researching a Product
- Click **Projects & Uploads → + New** to clear products, route stops, overrides, and preview routes back to a clean blank state.
- Type any product and goal into the persistent bottom Ask bar (or open **Chat** and upload a BOM/PDF/ZIP in **Uploads & Parts**).
- Chat streams smoothly from `vibe/glm-5.3`, emits structured `[[AGENT_UI:...]]` visual cards, optional `[[A2UI_CHOICES:...]]` concept cards (**Load 3D Blueprint**), and `[[WORKSPACE_ACTION:...]]` directives to steer the workspace automatically.

### 2. Switching Between Friendly & Technical Depth Modes
- **Friendly Mode (`.surface-clarity`):**
  - Calm paper-white surfaces with precision cobalt accents (`#15368a`).
  - Plain-English Chat answers leading with the bottom line.
  - **Risk Overview** shows a **Plain-English Bottom Line** callout and collapses heavy statistical charts behind **Show detailed charts & scores**.
  - **Data & Benchmarks** tucks `/v1` API endpoints behind **Show developer endpoints**.
  - **3D Blueprint** draws crisp dark CAD ink outlines on a dual-scale drafting grid sheet with calm part callouts (subtle red attention dots instead of loud `LOCK` badges).
- **Technical Mode (`:root`):**
  - High-contrast obsidian surfaces with luminous cyan accents (`#78d5e3`).
  - Engineering-grade Chat responses with candidate HS/HTS prefixes (marked estimated unless verified), regulatory frameworks, and verification thresholds.
  - Deep-dive charts, `/v1` Open Risk Data endpoints, and raw benchmark JSON open upfront.
  - **3D Blueprint** displays dark radial HUD framing and bracketed engineering codes with red **Risk Lock** badges.
- All Hub controls (`Active Research | Global Catalog`, breakdown mode toggles, coverage pills), Blueprint `Assembly` toggle, and Radix portals (`Tooltip`, `HoverCard`, `Select`, `Dialog`) inherit semantic CSS tokens cleanly across both modes.

### 3. Comparing vs. Adopting Alternative Routes
- Clicking **Suggest alternatives** on any Chat answer renders alternative route cards with two distinct actions:
  - **Compare on globe** — Temporary test drive. Switches immediately to `/globe`, keeps your saved route pill untouched, rotates the 3D Globe to face the candidate stops with dashed amber arcs and `PREVIEW · <ROLE>` floating badges, highlights the card with **Hide comparison**, and shows a top **Comparing:** bar (**Switch to this route** / **Dismiss**). When desktop Chat is docked open on the left, the banner shifts right so nothing clips.
  - **Use this route** — Permanent switch across your entire project. Updates the saved route everywhere, clears any active comparison, navigates to `/globe`, and flips that card's badge to **Active route**.

### 4. Inspecting Country Drawers Without Product Hijacking
- Clicking any country or hub marker on the 3D Globe opens the **Location Details** drawer (`Rules`, `Incidents`, `Upcoming`), automatically filtered to the active product (with an optional **Show all** toggle).
- Clicking **Explain in Chat** runs in `explainOnly` mode so unrelated local rules (such as consumer e-bike battery notices) are explained clearly **without** overwriting your active research product.

### 5. Running a Guided Walk (Route Briefing Tour)
- Open **Workspace actions (`...`) → Guided Walk** (or say *"start guided walk"* in Chat).
- Builds a stop-by-stop action briefing via **`vibe/glm-5.3`** using your active conversation history and live corridor forecasts (for example, `1/2 Made · China` export checks followed by `2/2 Use here · New Jersey, USA` equipment import and local permit checks, with **Read full** to expand the complete write-up).

### 6. Exporting a Printable Briefing
- Open **Workspace actions (`...`) → Export PDF Briefing** (or click the **PDF Brief** quick-action chip in Chat) to open the Swiss editorial print-ready briefing sheet.
