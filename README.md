# Global Risk Classifier

A **Product Compliance & Market Access** assistant that helps sellers, marketplaces, and compliance teams answer:

> *"Can I sell or ship this exact product in this market today, what rules or proposals could change that, and what evidence is missing?"*

## Planned Architecture

- **Single Data Layer ([OctoDB](https://octodb.design-bakery.com/)):** Stores workspace state and sessions, hybrid search over regulatory documents, a bitemporal claim ledger, entity graphs (location hierarchies, products, certifications, rules), raw source files, scheduled analytics summaries, and built-in Phoenix traces.
- **Live & Scheduled Research (TinyFish):** Fetches and monitors official government, regulatory, and safety portals on a schedule for priority markets and live on-demand for new locations.
- **Living Ontology:** A versioned domain schema guiding entity and claim extraction so new regulatory concepts can be proposed and approved without breaking existing records.
- **Chat-and-Map Interface:** A three-panel workspace (saved sessions, chat-led product selection and findings, and an interactive multi-jurisdiction map showing live research progress).

## Repository Contents

- `chatgpt-transcript.md` — Initial design and planning conversation transcript.
