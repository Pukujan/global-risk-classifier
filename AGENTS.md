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

## 4. Shell & Node Tooling (all agents)

- Node/npm live in `~/.local/node/bin` — not Homebrew, not `~/.nvm`, `~/.volta`, or `~/.asdf`.
- The Gemini desktop app's **built-in Connected Folders sandbox** cannot execute node:
  its PATH is only `/usr/bin:/bin:/usr/sbin:/sbin` and `~/.local/node` sits outside its
  file scope unless that folder is explicitly connected.
- **Gemini desktop app**: run all shell work in **Task mode (⌘.)** via the
  **Mac Access** connector's `run_command` tool — it has Full Access to the disk and
  resolves `node`/`npm`/`npx` natively. Plain chats fall back to the built-in sandbox.
- **Any other shell / Connected Folders sandbox**: prefix commands with `PATH="/Users/pujanbajracharya/.local/node/bin:$PATH"` (use the explicit absolute path rather than `$HOME/.local/node/bin`, because the Gemini built-in sandbox rewrites `$HOME` to `/Users/pujanbajracharya/.gemini/users/user1`).
- **Git remote auth (`push` / `pull` / `fetch`)**: NEVER run authenticated Git network commands inside the built-in Connected Folders sandbox (`client:run_command`). Because the sandbox rewrites `HOME`, Git misses `/Users/pujanbajracharya/.gitconfig` (which configures `gh auth git-credential`) and falls back to macOS `osxkeychain`, which the sandbox blocks with `fatal: failed to get: -50`. Always run `git push` / `git pull` / `git fetch` via the **Mac Access** connector's `run_command` tool (Task mode) or the bundled **Git MCP** server.
- Never report build/test/push results from a sandboxed shell that lacks node or keychain access —
  `command not found` and `osxkeychain -50` are environment failures, not project failures.

## 5. Global Design-System Token Rule (Enforced by `npm run check:guards`)

- Always style themed surfaces, Radix portals (`SelectContent`, `TooltipContent`, `HoverCardContent`, `Dialog.Content`), and stateful buttons (`data-[state=on]`, `aria-pressed`) using semantic theme tokens defined in `src/index.css` (`bg-background`, `bg-card`, `bg-secondary`, `bg-popover`, `text-foreground`, `text-muted-foreground`, `border-border`, `var(--accent)`, `var(--line-strong)`), where `.surface-clarity` scopes light Friendly mode and `:root` sets dark Technical mode.
- NEVER hardcode state-prefixed light hex backgrounds (`data-[state=on]:bg-[#FFFFFF]`, `data-[state=on]:bg-[#EEF2F7]`, `aria-pressed:bg-[#FFFFFF]`) or hardcode `"surface-clarity"` unconditionally on shared Technical/Friendly workspaces or portals (blocked by Rule 10 `no-raw-stateful-light-hex` in `scripts/check-state-guards.ts`).

<!-- oio:issue-log-guidance:start -->
Before filing an observational or operational issue log, read `.oio/ontology/ISSUE_LOG_ONTOLOGY.md`, `.oio/ontology/project.json`, and `.oio/ontology/AGENT_GUIDE.md`. Confirm the exact destination and filing action are authorized. On OIO, ACS, CGM, and PCM, do not submit an issue or write files without explicit human direction for that destination and action. A proposal can remain a local draft until directed. Never treat adoption as permission to write to an adopter or sibling repository.
<!-- oio:issue-log-guidance:end -->

<!-- acs:live-governance:start -->
## Live ACS Server Governance (All Agents & Harnesses)

This repository is governed through the shared **Agent Coordination System (ACS)** server (`https://acs.design-bakery.com/mcp`). Before starting any implementation, opening a pull request, or accessing project Octo collections:

1. **Fetch live governance & your group scope:** Call `stack_get_governance_and_scope` on the ACS server (`repo` = `Pukujan/global-risk-classifier`) to confirm your active role, saved team group, allowed collections/actions, and current delivery rules.
2. **Use group-scoped Octo access via ACS:** When an Octo project binding is active in ACS, use `stack_octo_request` rather than reading raw workspace keys from local files. Your permissions follow your team group live.
3. **Every change flows through an owning GitHub issue + rich pull request:**
   - Start from or open an issue describing the goal or problem, link child issues natively when splitting work, and never push directly to the default branch.
   - Open every pull request using `.github/pull_request_template.md`: open with a plain-English problem sentence above the table, fill all seven card rows (naming model and tool in **Written by**), include **Before and after** screenshots or tables whenever screen or user-facing files change, include a `verification-receipt` block when CI checks run, and close or reference the owning issue (`Closes #N` or `Refs #N`).
<!-- acs:live-governance:end -->
