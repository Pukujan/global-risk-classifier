# Global Risk Classifier — Human-First UX & 5-Screen Flow

## Core Design Principles
1. **Zero 10-Page Walls of Text**: Never dump raw reports or multi-paragraph rules onto the page. Every view leads with **Icons + Status Pills + Visual Charts + Crisp 1-Line Phrases**.
2. **Openable Everything**: Market rows, rule reasons, and advanced date/model options live inside smooth **openable dropdowns** that expand only when the user wants details.
3. **Guided Step-by-Step Journey**: First-time users follow an obvious 4-step path (`Pick Product -> Pick Markets -> Openable Results Table -> Clear Holds`) with large green forward buttons and zero guesswork.
4. **No Hover Tooltip Spam**: Replace cryptic icon-only tooltips with clear visible labels and scannable chips.
5. **Visual Chat Guide**: Chat never dumps giant prose walls; it renders compact visual status cards with 1-click buttons to jump straight to the Matrix Table, Fix Vault, or 3D Globe.

## 5-Screen Architecture

```mermaid
flowchart LR
  Nav["Left Nav Rail (Desktop) / Bottom Bar (Phone)"]
  S1["1. Guided Check\n(4-Step Wizard)"]
  S2["2. 3D Globe\n(Full Interactive Earth + 2D Toggle)"]
  S3["3. Matrix Table\n(Filterable Openable Market Rows)"]
  S4["4. Fix Vault\n(1 Proof -> Unlocks Multiple Markets)"]
  S5["5. Insights\n(Charts + Node Map + Approval Queue)"]
  Chat["Visual Chat Guide\n(Right Drawer / Overlay via 'Ask Guide')"]

  Nav --> S1
  Nav --> S2
  Nav --> S3
  Nav --> S4
  Nav --> S5
  S1 <--> Chat
  S3 <--> Chat
  S4 <--> Chat
```

## Step-by-Step User Journey (`Guided Check`)
1. **Step 1 — Pick Product**: Choose from 4 large icon cards (`Complete E-bike`, `Replacement Battery`, `E-bike Charger`, `AI / Advanced Chip`), tap **Channel** (`Online`, `Retail`, `B2B`) & **Condition** (`New`, `Refurbished`), optionally open `More options (Date & Model #)`, then press **Next: Choose Markets**.
2. **Step 2 — Pick Markets (with Embedded 3D Globe)**: Click 1-tap regional packs (`US States`, `Global Clash`, `Europe`, `Asia`, `Middle East`) or spin/scroll-zoom the 3D Globe to tap pins or drop a product directly. Press **Run Check**.
3. **Step 3 — Openable Market Matrix**: View the side-by-side **Readiness Bar Chart** and **Status Split Donut**, followed by the **Openable Dropdown Market Table** where clicking any row opens `Checklist`, `Timeline`, and `Quick Fix` tabs right inline.
4. **Step 4 — Smart Fix Vault**: Missing certificates are grouped by standard (`UL 2271` unlocks NYC, California, New Jersey together). Press **Attach & Clear** once to resolve multiple holds cleanly.
