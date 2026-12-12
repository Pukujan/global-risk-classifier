# Desktop hands and voice • delivery and ownership

12 December 2026 · Local development · Product owner Pujan · Interaction lead Codex · ETL lead Gemini

## Verified checkpoint

The Mac project contains the desktop prototype. This document supersedes the earlier disconnected checkpoint in the [private handoff](https://chatgpt.com/space/page_6ee956f4c9fc8191adc52f296526e7a5). All code remains local. Physical webcam, microphone, browser rendering and performance are unverified. The prototype supports commands and research questions. A continuous conversational agent and multi-monitor synchronization are later stages.

| Check | Pre-hands snapshot | With desktop interaction |
| --- | --- | --- |
| Full test suite | 47 passed, 4 failed | 72 passed, 4 failed |
| New automated coverage | — | 25 passed across camera lifecycle, voice, tracking, grabs, handoff and navigation |
| Architecture | — | All five checks passed across 86 source files |
| Production build | — | Passed with a large-chunk warning |

The same four checks failed in both runs. L1 used the deterministic fallback instead of Jev, L2 could not verify the Octo graph, L4 failed live retrieval and reranking, and H11 could not generate a live custom supply chain. The comparison isolates the input changes under these test conditions. It does not establish the cause of the live failures. Gemini owns investigation with working service access. Codex owns a repeat browser and device pass when a permitted preview is available. The current environment denied Vite permission to listen on loopback.

## What we are building

A researcher should be able to select an existing product, inspect it with either hand, open two views, carry a component from one to the other and ask a question about it without typing. In the room, the user can place a part reference near the workbench and turn back to it. The research assistant should eventually work alongside the researcher on a separate display, with the same visible controls and evidence.

This is the input workstream of [AI Research Lab](AI_RESEARCH_LAB.md). The data workstream continues under [the data/API plan](DATA_API_MASTER_PLAN.md). Local development only. No public hosting, new agent registration, production changes or transfer of backend ownership.

## Responsibility and boundaries

| Area | Owner | Files and decision authority |
| --- | --- | --- |
| Product experience and acceptance | Pujan | Decide whether hand reach, responsiveness, voice behavior and screen layout are comfortable. Approve hardware readiness and any deployment separately. |
| Desktop input and rendering | Codex | `src/hands/`, hand tests, hit testing in GlobeCanvas, BlueprintWorkspace, GraphWorkspace, LabEquipment and WorkshopScene, hand affordances in Workshop, VRStationDashboards and SupplyDisplay. Own device cleanup, accessibility and rollback. |
| UI integration | Codex | HandDesk mount and callbacks in `src/App.tsx`, direct MediaPipe declaration and matching lock entry. Coordinate edits to shared files before handoff. |
| ETL and data correctness | Gemini when available | Existing ingestion, schema, provenance, validators, database, graph projections, retrieval, server APIs, pipeline scripts and live tests. Continue existing work without a dependency on hand tracking. No model assets, device logic or UI gesture events in ETL. |
| Shared contract | Gemini proposes data changes, Codex reviews consumers | Stable product, session, component and jurisdiction IDs, source links, units, freshness and unavailable states. Agree on a sample response and test before changing a consumed field. Coordinate server type, lockfile and App edits. |
| Voice | Codex owns client, Pujan approves service configuration | Browser speech commands use the existing research path. Later reuse the approved voice network. Decide provider, retention, transport and interruption policy before connecting a remote agent. |
| Merge and release | Codex verifies, Pujan approves release | Review just the hand-related diff. Keep failures visible. Do not commit someone else's pending changes as part of this handoff. |

**Parallel workflow.** The shared checkout already contains uncommitted frontend and pipeline edits. The shared Git metadata denied branch creation. A temporary local clone under `/tmp/hand-work.1dbcgA/lab` has branch `codex/spatial-hands` off `3fa1ca9`. Its working files include the new implementation. The separate `/tmp/hand-work.1dbcgA/spatial-hands.patch` contains only the changes relative to the pre-hands working files. It requires that same workshop baseline. Use `git apply --check` before applying it in a different checkout. Do not apply it twice. The branch ref itself has no new commit. The project working files contain the implementation. Keep the working files as the source of truth. The temporary clone is disposable. No shared branch switch, push or remote deployment. The workshop files predate this change and some are untracked. Do not stage the entire checkout or drop the workshop files when moving this work.

## Current slice and how to use it

Start Vite with `npm run dev` and the existing backend with `npm run dev:server` in separate terminals. Use localhost or HTTPS, a fine pointer and a viewport at least 960 CSS pixels wide. Open **Hands & voice** at bottom left. Camera and speech are independent. A camera permission prompt requires a real browser action. Start with hands apart, fingers relaxed and thumb away from index. Use Fine, Normal or Far to change reach. The room supports two simultaneous displays at 1060 × 580 or larger.

| Intent | Input and expected behavior |
| --- | --- |
| Point and click | The mirrored fingertip ring follows each hand. Briefly pinch thumb to index and release on a supported control. Camera loss cancels capture. Use ordinary input for permission dialogs, file selection, deletion and native controls. |
| Move two things | Hold a different workshop header in each hand and move independently. Drag a panel's non-button header area. A pinch drag in scrollable content scrolls. |
| Change hands | Pinch the same object with the second hand before releasing the first. The remaining hand continues the grab. Release both to finish. |
| Work in 3D | Pinch the workshop product to translate. Change apparent palm size to move it toward or away from the camera. Twist and spread with both hands to rotate and resize. Sustained spread separates the parts and closing reassembles them. The Hands & voice reset restores the projection. |
| Use flat workspaces | Rotate a 3D globe, graph or blueprint with one hand. Use both for globe zoom, graph spacing or blueprint separation. Pinch a location, node or part to inspect it. Pinch and swipe over unused background to switch views. |
| Carry a part | Drag a part label from a workshop network or blueprint onto a second open panel. Its contextual Ask action uses the component name. Drag a label into empty room space for a 3D pin. Re-grab a pin to reposition. Drag to the dock or a workspace tab to carry an ID across views, then drag the chip to its destination. The original data remains unchanged. |
| Speak | Enable browser speech, then say “Open graph”, “Open workshop”, “Click”, “Reset view”, “Ask where this is made” or “Stop listening”. Click requires one open hand. Research includes names of currently held, resolved parts. In the room, opening a workspace focuses a room display. |
| Stop | Stop camera, mute voice or press Escape. Leaving the tab stops capture. Reset clears pins and carried items. Existing mouse, keyboard and touch paths remain available. |

## Technical ownership

- TanStack Router owns page and session search. Use existing navigation helpers. The input component consumes the current page as a prop.
- TanStack Query owns remote data. Targets carry identifiers. Resolve them against current query results. Blank sessions stay empty. No background supply-chain load on blank, no fallback products or estimates.
- Root XState owns research and workflow. Speech and pin questions use the existing research callback, abort controller and sequence check. No second root machine. Capture, smoothing and local view transforms stay outside research state.
- The tracker worker accepts at most one in-flight bitmap and returns up to two landmark sets. The main thread assigns hands, smooths motion, confirms pinch transitions, captures a live target and emits incremental transforms. Never infer a release from tracking loss. Target adapters unregister when views unmount.
- The camera is opt-in. No frame upload, recording or persistent landmark history. Default model and runtime asset requests go to Google storage and jsDelivr. For local assets set `VITE_HAND_MODEL_URL` and `VITE_HAND_WASM_URL` to a compatible hand model and the MediaPipe 0.10.17 WASM directory. Speech recognition may send audio to the browser provider. Explicit Ask and Research commands enter the normal research flow and may be saved there.
- A single webcam estimates relative depth from palm size. It cannot measure absolute 3D position. Carried references are session-local. Room pins disappear when the room unmounts. Dropping a part never silently changes sourcing, duties or routes.

## Delivery order and exit criteria

| Stage | Deliverable | Exit criterion |
| --- | --- | --- |
| 0 · Environment | Codex checks the active room and running preview, preserves Gemini's changes | A local desktop browser can load the actual app and model. Blocked in this runtime. |
| 1 · Input | Codex implements two-hand capture, feedback, pinch, transfer, room movement and speech commands | Automated checks plus the physical pass below. Code integrated, device sign-off pending. |
| 2 · Comfort | Codex and Pujan tune sensitivity, neutral rest, depth, hit targets, pointer cancellation and lighting tolerance | Complete the physical pass twice, including a seated run without reaching past the desk. Capture observations and timings. |
| 3 · Research | Codex and Gemini validate component identity against live data and evidence | A named part moves between panels, the answer cites that same part, unknowns stay unknown and stale results cannot cross a session change. |
| 4 · Conversation | Codex integrates the approved voice service with captions, interrupt, mute, replay and contextual pointing | Agent resolves held and pointed references at speech time. Ambiguity prompts clarification. No ambient microphone, duplicate prompts or unsolicited actions. |
| 5 · Saved studio | Codex proposes a versioned layout contract, Gemini reviews storage and isolation | Restore positions and pins on session reload, remove missing items safely, support undo and a dedicated agent workspace. Validate one ultrawide before synchronized windows on multiple physical monitors. |
| 6 · Release | Codex reruns guards, build, tests and device checks, Pujan reviews | No unresolved regressions or unauthorized changes. No headset, public deployment or mobile hand input claim without a separate validation pass. |

## Physical verification checklist

1. Check blank boot and + New. No product, synthetic route, pin, automatic camera or mic request. Deny permission, retry, hide the tab and unplug the camera. Confirm the camera indicator extinguishes and controls recover.
2. At 1440 × 900 and 1920 × 1080 point at all corners. Try either hand. Count successful clicks out of 20 per hand. Test poor light, crossings, resting hands, a brief occlusion and a lost grab. Target at least 18 of 20 intended clicks and zero unwanted activations while resting for a minute.
3. Use an authorized saved product. Open two displays. Move each separately and simultaneously. Transfer the same product between hands ten times, then spread, squeeze, rotate, push, pull and reset. Check for jumps and stuck grabs.
4. Drag a component to another display and onto the bench, change the camera and verify the pin stays in world space. Carry it across views. Switch product or session and verify no stale references.
5. Test spoken navigation, a single-hand click, a question while holding two parts and stop. Inspect the actual research request and visible result. Reject unknown commands. Never send audio or camera footage to ETL.
6. Capture desktop screenshots, frame timing and device details with permission. Target at least 24 tracker updates per second and under 120 ms median motion-to-feedback on the reference desktop. These targets still need measurement. Retest mouse, keyboard, narrow screens, reduced motion and no-camera paths.

## Verification and rollback

Run `npm run check:guards`, `npm run build` and `npm test` before merge or push. For rapid iteration run `npx vitest run tests/hand-*.test.ts`. Keep live integration failures visible. The guard command now runs the same script with `node --import tsx` so the tsx CLI does not need an IPC socket.

Disable camera and speech to return to ordinary input. For code rollback, remove the HandDesk mount, registration adapters and part transfer handlers together, restore only the hand-specific hunks in shared files and remove the new hand modules and tests. Preserve Gemini's pipeline, existing workshop and earlier UI changes. Never reset the shared tree wholesale.

## Workshop tools on /vr

Open **Lab tools** in the workshop. The older Hands & voice command mode still requires a command prefix. Enabling conversational voice switches off command mode, and vice versa.

| Control | Behavior | Ownership |
| --- | --- | --- |
| Talk | Ask about the selected component, current suppliers, recent findings and visible screens. Try “Show sourcing and risk side by side”. Speech continues for the browser recognition session. Interrupt cancels the pending reply and playback. “Stop” turns off voice. | LabAssistant uses the browser speech service and the configured chat model via the server. Only explicit research goes to the existing App workflow. |
| Auto-arrange | Opt in to sending new research summaries to the assistant for layout suggestions. It can place up to two allowed displays on wide screens, focus a known part and change assembly view. | Workshop owns the local layout. The model cannot edit records or execute arbitrary commands. |
| Construction | Component geometry arrives in a single response. A staggered assembly starts when the real model becomes available. Reduced motion skips it. | WorkshopScene uses the existing query result. |
| Draw | Pinch or drag to sketch. Select a part first to attach a sketch and short note. Reopen that part’s sketch to edit it. | SpatialBoard keeps drawings in memory for the current product and session. |
| Scan | Review a still. Identify sends one JPEG to the server’s configured vision model. Correct the proposed name and choose Research components. No component is inferred as verified from a photo. | Server uses GRC_VISION_MODEL on GRC_LITELLM_URL. A vision-capable chat completions model with JSON output is required. Manual product entry remains available. |
| Scenarios | Duplicate as B, switch one or more suppliers, and compare estimated transit days and tariff percentage points per component. A follows the live baseline. | LabTools holds temporary alternate selections only. Research tradeoffs sends a question through the existing research flow. |

Browser speech services may process audio remotely. Conversation sends finalized utterances, recent answers and workshop context to the model. Close the tools or hide the tab to stop capture. No changes to Gemini’s ETL ownership, URL navigation, query ownership or XState research guards.
