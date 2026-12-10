# Architecture & State Ownership Spec (SDD / PDD)

All contributors and coding agents MUST obey this strict **3-Tier State Ownership Rule** and **Zero-Fake-Data Invariant**. Any violation is blocked by `npm run check:guards` and `npm test`.

## 1. Strict 3-Tier State Ownership

1. **URL — TanStack Router (`src/router.tsx`)**:
   - Owns shareable navigation and view state: active workspace page (`/`, `/blueprint`, `/graph`, `/analytics`, `/vr`) and active saved session (`?session=<id>`).
   - Never duplicate active page state in React `useState` or copy URL state via `useEffect` loops.
2. **Server Cache — TanStack Query (`src/App.tsx`)**:
   - Owns all remote server data (`locations`, `sessions`, `location-metrics`, `compliance-analytics`, `supply-chain`, `ontology`, `analytics`).
   - Never copy TanStack Query payloads into XState context.
   - Never call `queryClient.setQueryData` inside leaf UI components (`src/components/**`).
   - `supply-chain` queries MUST remain disabled (`enabled: selectedProducts.length > 0`) when in `blank` state.
3. **Workflow Engine — XState v5 (`src/state/appMachine.ts`)**:
   - Lifted ONCE at the root shell (`src/App.tsx`) above the router outlet — never instantiated inside leaf/page components.
   - Owns the research lifecycle (`blank` → `researching` → `active`), `activeSessionId`, `selectedProducts`, `routeStops`, `hubOverrides`, `requestSeq` race-condition guard, and walk/panel orchestration.

## 2. Non-Negotiable Invariants

- **Zero Fake Starter Data**: Fresh boot and `RESET_GUIDE` (`+ New`) MUST transition to `blank` with `selectedProducts = []`, `routeStops = []`, `hubOverrides = {}`, `activeSessionId = null`. Never silently inject `Complete E-bike`, `UL 2849`, or `CN → SG → NYC`.
- **Zero Fake Fallback Data**: Unseen custom products in `server/supplyChainEngine.ts` MUST be generated live or return `unavailable: true` with `components: []` — never fabricate lithium battery or e-bike parts.
- **Race-Safe Transitions**: Every async research stream increments `requestSeq` and passes an `AbortController`. Late responses with a stale `requestSeq` are rejected by XState's `isFreshSeq` guard.

## 3. Mandatory Verification Gates

Run before every merge or push:
- `npm run check:guards` (0-second TypeScript AST guardrail check)
- `npm run build` (TypeScript + Vite production build)
- `npm test` (State-graph model checking, `fast-check` property fuzzing, metamorphic, hidden holdouts, and live integration)
