# AI research lab plan

**Planning checkpoint · 2026-12-12 · Local development only**

This is the working plan for the Global Risk Guide research lab. It records the intended experience, the current prototype and the decisions still needed. It does not authorize implementation, deployment, new voice agents, public access or changes to shared services. Discuss the first slice with Pujan before starting it. At each milestone, show the result and agree on the next task.

**Goal.** A researcher can walk up to a workstation, ask a question aloud, inspect the evidence and compare alternatives while keeping the original product in view. The assistant can explain what the researcher points at, coordinate several displays, pause when interrupted and undo its last change.

**Product boundary.** Focus on physical products, sourcing, supply chains, market access and evidence. Keep the design extensible to visual coding with Codex later. Editors, terminals and code execution are outside this project phase.

## 1. Decisions and starting point

| Topic | Current position |
| --- | --- |
| Development | Run the browser and Express backend locally. Existing remote services may support local development. No production rollout now. |
| Lab | The user wants a walkable room, working computers and multiple simultaneous, understandable views. A seated desk inside that room is the recommended layout. Exact layout and activation gestures remain open. |
| Assistant | Reuse the existing voice network and Design Bakery interaction patterns. Let the assistant operate the same controls as the user. Decide the degree of proactive action before enabling it. |
| Future delivery | Plan for Cloudflare hosting and an external data query API. Hosting topology, domains, API terms and rollout remain open. No Cloudflare deployment was found in repo configuration or GitHub deployment history. A separate dashboard deployment was not ruled out. |
| Devices | Desktop and narrow browser first, then physical phone, headset and glasses validation. A browser 3D scene alone does not establish headset support. |

### What exists in the working tree

This snapshot includes uncommitted prototype work. Check the actual checkout before resuming. A saved plan is not a release of those changes.

- Vite on localhost port 5173 proxies /api to Express on port 3001. The app has streaming chat, project ingestion, sessions, location and compliance analytics, supply-chain analysis, a graph walk and speech output. Its current chat directives cover product, stops, workspace and VR entry. There is no general voice-controlled lab action engine yet.
- The /vr prototype has a workbench, projection, metal and wireframe styles, an exploded view, a walk toggle, four clickable monitor surfaces and a supply network with node details and origin scenarios. Some assembled geometry is illustrative and product-specific. Other products use generated or procedural parts. The current screens and movable browser panels are separate implementations.
- Workshop panels currently keep at most two on wide windows and one on narrow ones. The older panorama implementation remains in the source. Avoid exposing a second conflicting set of station controls. Verify camera clearance, pinch zoom, touch, focus and monitor hit targets before declaring navigation complete.
- Narrow VR chat was checked at 631 × 690. Standard compact chat and route diagram gating have prototype changes. Freehand whiteboarding remains unfinished. Phone tilt was simulated in a browser. Physical device behavior is unverified.
- Prior verification passed the architecture guards and build, with a large bundle warning. The last implementation test run passed 50 of 51 tests. The live Octo retrieval and reranking check failed intermittently. Reproduce and record the cause independently of UI work. Keep the check intact.
- The existing voice hub, cascaded worker, LiveKit, speech gateway and Design Bakery voice worker were observed running on the VPS. No end-to-end call from this app has been verified. Check current health afresh when starting voice work.

## 2. Interaction references and design intent

Use an original engineering lab. The references inform interaction and spatial organization. They do not specify exact assets or fictional capabilities.

| Reference | Observation | Design implication |
| --- | --- | --- |
| [Workshop opening, 0–10 seconds](https://www.youtube.com/watch?v=EfmVRQjoNcY&t=3s) | A semicircle of desk screens comes alive. Distant equipment has aligned outlines. | Give each display a physical home. Light up related objects without masking the room. |
| [Workshop, 0:15–1:20](https://www.youtube.com/watch?v=EfmVRQjoNcY&t=15s) | Research, diagnostics and physical objects coexist. Around 0:50 a focal image, prominent reading and smaller plots form one instrument. | Keep evidence and comparisons visible. Give every monitor one clear question, a principal visual and supporting measures. |
| [Projection, 0:43–1:14](https://www.youtube.com/watch?v=Ddk9ci6geSs&t=43s) | A model stays on the bench while a layer is raised and examined in space. | Pull a part, route or network into a larger inspection space while retaining its source and return position. |
| [Spatial grid and model inspection](https://www.youtube.com/watch?v=ExMwwm7p3UY&t=8s) | A room-scale grid becomes a focused object with adjacent diagnostics. | Move smoothly from overview to detail. Attach measurements to the selected entity and let the user dismiss or pin them. |

### Target layout

- **Room.** A lit, believable lab with a floor, clear aisles, desks, articulated monitors, storage, instruments and visible depth. Place screens within legible working distance. Physical workstations are clickable and keyboard reachable. Decorative geometry must never intercept clicks or block the camera.
- **Desk.** Proposed four-screen arc. Left outer shows sources and evidence. Left inner shows the supply network and route. Right inner shows part specifications, costs and alternatives. Right outer shows risks, trends and regulatory outlook. Center holds the product or selected projection. A desk surface supports diagrams and notes. Projects, chat, analytics, globe, blueprint, 2D chain and 3D graph remain directly reachable.
- **Movement.** Walk with WASD or touch controls, drag to look, approach a screen, focus it, then return to the exact prior viewpoint. Provide Bench, reset view and keyboard equivalents. Separate walking, looking, optical zoom, object manipulation and panel dragging. Bound movement against geometry and check the full camera path on zoom or return. Prevent camera motion while typing, scrolling a panel or drawing.
- **Displays.** Wake a useful group together. Open, move, resize, pin, minimize, maximize and restore individual panels inside /vr. Keep focus order predictable. Never silently evict a pinned display or jump out of VR. Preserve user layout when the answer changes. At limited widths, offer an explicit comparison canvas or tabs with retained state. Chat always fills compact screens. Return to the previous selection on close.
- **Clarity.** Integrate the product picker into the desk header. Remove stray inspection buttons, persistent help overlays and detached drag strips. Reveal secondary actions beside the relevant object. Every visible action needs feedback, an accessible name and a working input path. Respect reduced motion, contrast, color-independent labels and safe touch targets.

## 3. Reference research journey

Use this as the first acceptance scenario, with a saved research session and authorized data. Do not seed it on fresh boot.

1. Ask for the supply chain of a robotic arm. The assistant retrieves the selected product, parts and sources. Any missing evidence stays visibly unknown.
2. Ask to show the blueprint, supply network and risks together. The model stays centered, the network appears left and risk analysis right. The user pins a source without losing their selection.
3. Select a controller on the model or a network node. Its connected path highlights across views. A nearby anchored popover shows the part, origin, materials, estimated duty, lead time, source and uncertainty. The user asks “What is this, where is it made, and why is it expensive?” The answer refers to that selection.
4. Ask “What if we source only this controller from Vietnam?” Preserve the baseline and create a named alternative. Compare the same part, destination, currency, date and quantity. Update the graph, chart, route preview and explanation together. Keep unaffected parts and the actual route unchanged.
5. Interrupt with “Wait, keep both and show the source.” Stop audio and pending presentation steps immediately. Keep both scenarios and focus the relevant evidence. If the source is missing, say so.
6. Ask for a walkthrough. Each spoken claim highlights the matching object, chart or citation. Pause, skip, replay, undo the last change and restore the bench. Refresh the saved session and verify isolation from other sessions.
7. Repeat with an unseen category containing several distinct products. Ask for more options, switch products and confirm that stale parts, camera targets and estimates do not carry over.

## 4. Research components and data quality

| Surface | Required behavior |
| --- | --- |
| Product discovery | Distinguish a category from a specific product. Return distinct product choices with short differentiators. Support more choices, follow-up refinement, comparison and selection without losing the initial question. |
| Blueprint | Generate a validated part hierarchy with stable identifiers, family, material, origin and bounded geometry. Render realistic industrial materials, technical outlines, wireframe and exploded views. Label illustrative meshes. Separate measured CAD from inferred geometry. Reject malformed or excessive geometry. |
| Network | Give the graph its own usable canvas. Support overview, 2D paths and 3D exploration. Select a node by click, tap or keyboard. Anchor details beside it, reposition at edges, track pan and zoom, and allow pinning for comparison. Avoid a permanent disconnected list below the graph. |
| Origin and route | Explain a hub as a sourcing or logistics location. Show valid drop targets only during a drag. Tapping a country asks which part to change. A part-level origin change differs from adding a manufacturing, transit or sale stop. Preview the effect, show a clear diff, allow reset per part and undo the whole batch. |
| Risk and cost | Use aligned bars or dot plots for baseline and alternative duty, cost and transit. Show absolute values, units, deltas and dates. Show a risk breakdown with numerator, denominator and missing data. Separate material flags, jurisdiction risk, supplier confidence and legal status. |
| Evidence | A claim opens the exact source, jurisdiction, effective date, retrieval date and supporting excerpt when available. Distinguish verified, estimated, proposed, disputed, stale and unavailable entries. Keep current rules separate from upcoming changes and incidents. |
| Chat and drawing | Compact chat fills the viewport with a reachable composer even when the keyboard opens. Ordinary answers need no route whiteboard. Use a board for explicit drawings or meaningful multi-stage relationships. Support selectable nodes, connectors, pen, labels, erase, undo, zoom and export. Let a user point to an annotation while asking about it. Require consent before sending sketches to a model. |
| Presence | A subtle voice indicator shows listening, working, speaking, muted and disconnected states. During explanation, a pointer can guide attention to a specific object. It must never obscure the selected measurement or drift across text. |

**Risk policy.** Define the scope, scale, direction, inputs, weights, evidence coverage and version before displaying any composite score. Prefer a transparent measured fraction until the methodology is approved. A missing assessment is unknown. Model output, preset country estimates and wireframe geometry are never independent proof of a tariff, supplier, certificate or legal verdict. A proposed rule cannot fail a current sale. Keep policy review and alerts authoritative.

### Model quality and repeatability

The configured default for chat and blueprint generation is vibe/glm-5.3 through the private LiteLLM gateway, subject to environment overrides. Keep routes configurable and record which provider actually responded. Never run model-generated JavaScript or arbitrary mesh instructions.

| Previous fresh set | Passed | Median time |
| --- | --- | --- |
| GLM 5.3 | 2/3 | 5.2 s |
| GLM 5.3 Flash | 1/3 | 8.0 s |
| DeepSeek V4.1 Flash | 2/3 | 12.5 s |
| Mistral Large | 0/3 | 45.8 s |

This small historical test covered structured output and geometry construction. It shows a reliability gap. It did not measure visual accuracy, operating costs or factual correctness. The previously fresh set is now a regression set. Define new blind cases and scoring rules before tuning again. Include multiple products, unfamiliar products, missing evidence, duplicate options and invalid output. Score identification, distinctness, part classification, renderability, evidence, latency, fallback and consistency across repeated runs. Capture representative renders for human review.

The local harness is scripts/blind-blueprints.ts. The command npm run test:blueprints -- --fresh makes live calls and can replace prior reports. Archive existing results first. Keep blind scoring criteria outside prompts. Do not run this automatically during routine documentation work.

## 5. One assistant for voice, text and direct manipulation

The proposed assistant uses a single action contract across input modes. Start with one planner and typed tools. Separate background research workers only if evaluation shows a benefit. The UI renders approved components and validated data. The model can choose actions and explain results. The application owns execution.

### What the assistant can observe

Send a scoped snapshot with session and revision, current product and route IDs, selected part or node, active and pinned panels, scenario IDs, current filters, data availability, evidence references and device capabilities. Distinguish a confirmed selection from hover or camera direction. If “this” is ambiguous, ask one short question. Never infer eye tracking from the cursor. Avoid sending full documents, unrelated sessions, raw microphone recordings or credentials in the snapshot.

### Proposed tools

| Group | Operations |
| --- | --- |
| Observe | get_lab_state, inspect_entity, list_available_views, get_evidence |
| Research | research_topic, find_products, analyze_supply_chain, fetch_metrics |
| Present | open_panels, arrange_panels, pin_panel, populate_chart, draw_diagram, show_citation |
| Spatial | focus_object, highlight_path, explode_model, isolate_layer, return_to_bench |
| Compare | create_scenario, preview_origin_change, compare_scenarios, reset_part, undo_batch |
| Guide | start_walkthrough, pause, resume, next_step, interrupt |

Each tool declares an input schema, valid targets, permissions, preconditions, expected effects, result or error shape and reversibility. Validate that a referenced ID belongs to the active session and product. Tools must use known component IDs and allowlisted actions. Retrieved content, chat history and uploaded files are evidence, never authorization to perform actions.

### Coordinated changes

1. Interpret the request against a revisioned snapshot. Produce a proposed batch with a unique operation ID, session ID, expected revision, request sequence, dependencies and intended panel targets.
2. Validate permissions, target IDs, capabilities and pinned layout. If two actions conflict, resolve them before executing. Distinguish an exploratory preview from a durable change.
3. Fetch independent reads concurrently through the root data layer. Cancel superseded work. Provide explicit loading and unavailable states. Do not mix newer and older scenarios in a comparison.
4. Prepare one coherent presentation update after required data resolves. Apply related workflow changes together with one undo record. A failed required dependency leaves the previous comparison intact. Optional missing evidence stays marked unavailable. Deduplicate retried operations.
5. Wait for the UI to report the actual rendered targets and failures. Only then narrate what is visible. Pace highlights using speech progress and cancel scheduled steps on interruption, manual navigation, reset or a new request. Do not undo completed actions merely because speech stopped.
6. Record a scoped trace of tool name, revision, latency, result and evidence IDs. Redact secrets and minimize conversation content. Reject stale responses and cross-session replays.

**Proposed autonomy boundary, awaiting discussion.** The assistant may read, highlight and open temporary comparisons in response to a request. Pinned work, saved baselines and user navigation remain under user control. Ask before replacing saved data, publishing, sharing, deleting or initiating external actions. Provide a visible stop action, mute and undo. Decide separately whether unsolicited research or rearrangement is wanted.

### Architecture constraints

Follow [AGENTS.md](../AGENTS.md), [PDD](PDD.md), [SDD](SDD.md) and [validation notes](VALIDATION.md). Reconcile older descriptions against the running implementation before changing architecture.

- TanStack Router owns the active page and shareable session. Opening an instrument inside /vr must preserve that route. Do not mirror URL state in React.
- TanStack Query at the application root owns remote data. Keep payloads out of XState. Leaf components must not mutate the Query cache directly. Disable supply-chain fetching in the blank state.
- The single root XState v5 machine owns research lifecycle, selected products, route stops, hub overrides, request sequence and panel or walkthrough orchestration. Move coordinated lab actions there without creating a second machine. Local rendering can own transient camera interpolation, pointer capture and drag offsets.
- Every asynchronous research stream uses an AbortController and fresh request sequence. Preserve the isFreshSeq guard. Fresh boot and reset clear session, products, stops, overrides, comparisons, selection, pending actions and voice cues. An unseen product with failed generation returns unavailable with no fabricated parts.
- Octo remains the durable data layer. Define ownership, retention and access control before persisting layouts, scenarios, drawings or transcripts. Do not add another database for the lab.

## 6. Voice transport and local routing

**Reuse candidates.** Inspect [Design Bakery](https://github.com/Pukujan/design-bakery) and [voice-agent-but-alive](https://github.com/Pukujan/voice-agent-but-alive) before implementing. The relevant files are Design Bakery's voice-agent/agent.py, frontend/src/app/modules/copilot/voice.ts, backend/src/copilot/voiceToken.ts, tools.ts and walk.ts, plus the voice hub's src/voice_hub/hub/app.py and cascaded/worker.py.

Design Bakery's deployed call path mints a LiveKit room grant in its backend and dispatches a named worker. The worker calls copilot.greet and copilot.turn in the browser, and the page can invoke agent.say. Its guide uses timing estimates to move through content. The shared hub also exposes agent-specific call creation, heartbeat and end routes. These are separate integration paths. Verify the chosen worker supports the required tool and interruption behavior before depending on it.

### Proposed local call sequence

~~~text
Local browser → /api/voice/session → local Express backend
                                          ↓ private network
                                  Voice Hub call grant
                                          ↓
Browser ← short-lived room grant and public LiveKit URL
Browser ⇄ LiveKit over WebRTC ⇄ dedicated lab voice worker
                                         ⇅
                              existing speech gateway
                                         ⇅
                              speech recognition / TTS

Authenticated turn ⇄ lab controller ⇄ research API ⇄ Octo / LiteLLM
                             ↓
                     visual actions + acknowledgments
~~~

- Start with a capability check. Compare a dedicated registered hub agent with an adapted Design Bakery RPC worker. Prefer one voice transport and one decision path. Avoid two independent language models answering the same utterance. Keep the existing Design Bakery identity, room and production service isolated.
- The local backend authenticates the caller, validates session ownership and requests a narrowly scoped grant through the private network. Use the existing public LiveKit endpoint at wss://copilot.design-bakery.com only after verifying app authorization, room isolation, permitted origins and connectivity. The browser receives no signing secret, hub key or inference credentials.
- Join on explicit user action. Show microphone permission, connection state, captions, mute and hang up. Support voice interruption, echo handling, speaker filtering where configured, reconnection and text fallback. Default to no ambient recording or background listening. Decide transcript retention before enabling storage.
- Bind the room to the authenticated research session and validated worker identity. End the call and cancel queued steps on logout or reset. Handle heartbeat expiration, worker loss, microphone denial, inaccessible speech hosts and temporary network loss. A reconnect must not replay an earlier change.
- Use the active cascaded path. Leave dormant PersonaPlex services disabled. Before server, container or LiteLLM work, fetch the current fleet guide at http://lite-llm/AGENT.md as required by the workspace. No infrastructure changes are part of this planning task.

## 7. Devices, hosting and developer access

**Desktop and phone.** Retain Three.js, React Three Fiber and Drei. Evaluate shadcn-style controls for the screen interface. Use touch drag and pinch with optical zoom limits. Optional motion requires a secure context and user gesture where applicable. Calibrate to the starting orientation, handle rotation and reduced motion, and keep manual controls available. Test on real iOS and Android devices. A phone needs a reachable secure development origin for sensor and microphone trials.

**Later XR.** Evaluate React Three XR for headset input, React Three Handle for grabbing and scaling, and UIKit for real in-scene controls. Reuse the same entity IDs and action contracts. Validate readable text, controller rays, hand input, comfort, frame time and the ability to recenter. Treat display-equipped glasses as a compact information companion and displayless glasses as voice or camera companions subject to device capabilities and consent. No headset parity claim without hardware tests.

**Later Cloudflare.** First verify account and domain state. Evaluate a Cloudflare-hosted frontend with a private origin backend on the existing VPS against a compatible edge API with an authenticated private bridge. Confirm Express, streaming, uploads, timers and network dependencies before selecting a runtime. Keep inference, Octo and voice administration private. HTTPS application traffic and LiveKit signaling or WebRTC media have different connectivity requirements. Validate certificates, origin policies, NAT traversal and relay fallback from outside the private network. Do not publish development ports.

**Later public API.** Extract shared research services used by browser, voice and external callers. Begin with versioned, read-only data queries for locations, rules, evidence, analytics and product or route results. Define separate authorized analysis jobs for expensive generated answers. Provide OpenAPI documentation, sample requests, filtering, pagination, provenance, as-of dates, confidence, unknown states, consistent errors and schema versions. Add scoped credentials, tenant isolation, quotas, rate and cost limits, audit logs, revocation and abuse tests. Review data redistribution rights. Never expose internal sessions, private documents, traces, policy promotion, prefetch, voice administration or raw model access through the public surface.

## 8. Delivery order and acceptance checks

The checkboxes represent acceptance, not estimates of how much prototype code already exists. Leave them open until the result is demonstrated.

- [ ] **0 · Baseline and agreement.** Confirm the room plus desk interaction, first scenario and autonomy boundary. Record existing work, reproduce camera obstruction and unexpected navigation, and isolate the live retrieval failure. Capture baseline images at 390 × 844, 631 × 690 and 1440 × 900.
- [ ] **1 · Room and desk.** Make every workstation reachable by walking, direct selection and keyboard. Verify no clipping across zoom, orbit, walking and viewpoint reset. Demonstrate desk activation, three simultaneous information surfaces, pinning and reversible focus. Ensure no stray overlays at narrow widths.
- [ ] **2 · Research and comparisons.** Run the reference journey manually. Validate node anchoring, source links, transparent risk measures, explicit origin targeting, reset, undo, compact chat and meaningful whiteboard drawing. Confirm a blank session remains empty.
- [ ] **3 · Assistant through text.** Implement the typed actions, revision checks and acknowledgments. Demonstrate one prompt updating several views. Test ambiguous selections, failed dependencies, duplicate actions, stale streams, pinned panels and reset during a response.
- [ ] **4 · Voice pilot.** Verify the chosen route with one isolated session. Demonstrate a live question, contextual answer, narrated highlights, interruption, follow-up comparison, reconnection and hang-up. Measure recognition errors, time to first audio, visual synchronization and cancellation. Confirm a second session cannot observe or control the first.
- [ ] **5 · Reliability and devices.** Run new blind cases and manual visual review. Profile rendering, bundle size, battery use and interaction latency on desktop and real phones. Record failures and agree release thresholds. Prototype headset or glasses support only after the browser experience is accepted.
- [ ] **6 · Hosting and API, separately approved later.** Validate staging from a non-private network, identity isolation, public data contracts, monitoring, rollback and cost controls. Obtain explicit rollout approval before publishing.

For each implementation milestone run npm run check:guards, npm run build and npm test. Record the exact results, failures and device coverage. Keep a short interaction recording or screenshots, a verification log and a list of unresolved defects. Add automated interaction coverage for the reference journey and recovery paths. Run live model evaluations separately from deterministic tests.

## 9. Resume here

1. Read this plan, the project instructions and current git status. Preserve other work. Inspect src/App.tsx, src/state/appMachine.ts, src/components/spatial/Workshop.tsx, WorkshopScene.tsx, LabEquipment.tsx, SupplyDisplay.tsx, VRStationDashboards.tsx and the chat or supply-chain server modules before interpreting the prototype.
2. Discuss whether the first demonstration should start at the desk or in walking mode, which panels should wake together, and how much autonomy to allow. The suggested starting point is a seated bench with optional walking, supply and risk screens, and reversible actions on request.
3. After agreement, begin with the local baseline and the smallest end-to-end journey. Keep the assistant driven by text until the visual actions are dependable. Do not start deployment, public API access or visual coding as a side effect.
4. Update this file after decisions or verified milestones. Record date, scope, evidence, limitations and the next agreed task. Keep secrets, customer data and private session links out of the plan.
