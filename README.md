# Global Risk Classifier

A **Product Compliance & Market Access** assistant that helps sellers, marketplaces, logistics teams, and safety reviewers answer:

> *"Can I sell or ship this exact product in this market today, what rules or proposals could change that, and what evidence is missing?"*

## Durable Design & Validation Docs

- [Product Design Document (`docs/PDD.md`)](docs/PDD.md)
- [System Design Document (`docs/SDD.md`)](docs/SDD.md)
- [Metamorphic & Hidden Holdout Validation Plan (`docs/VALIDATION.md`)](docs/VALIDATION.md)
- [Living Ontology v1 (`ontology/v1.yaml`)](ontology/v1.yaml)

## Architecture

- **Single Data Layer (OctoDB):** Stores workspace state, entity graph (`default` + projected `ledger`), bitemporal epistemic ledger (`entity`, `perspective`, `evidence`, `claim`, `belief`), hybrid search library, raw certificate/snapshot files, Phoenix eval annotations, and Vault-relayed vendor credentials (`openrouter-jev`, `OPENROUTER_API_KEY`, `tinyfish_api`).
- **Four-Role Classification Pipeline (`server/researchEngine.ts`):**
  1. **Orchestrator:** Resolves jurisdiction chains, retrieves dated active/pending/safety records, and invokes TinyFish live on unreviewed markets.
  2. **Deterministic Rules + Jev Decision Checker:** Enforces missing-fact gates, effective-date filtering, pending-bill isolation, safety-alert independence, model-specific certificate matching, and evidence support checks.
  3. **Chat Summarizer:** Generates concise plain-English findings strictly from verified evidence and computed scores.
  4. **Observability & BI:** Logs business events and Phoenix span annotations.
- **Three-Panel Chat-and-Map UI (`src/`):** Saved sessions sidebar, chat-led intake with draggable SVG product cards and inline certificate verification, and an interactive world map with drag-and-drop and live pulsing research pins.

## Quick Start

```bash
cp .env.example .env   # Fill in your OctoDB workspace & Vault keys
npm install
npm run seed           # Populate OctoDB graph & epistemic ledger
npm run build          # Type-check & build production bundle
npm test               # Run metamorphic (M1–M8) & hidden holdout (H1–H6) suites
npm start              # Serve API + UI on http://localhost:3001
```
