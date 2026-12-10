import { describe, expect, it } from "vitest";
import { createActor, type InspectionEvent } from "xstate";
import fc from "fast-check";
import {
  appMachine,
  dedupeStops,
  type AppMachineContext,
  type AppMachineEvent,
  type SpatialWorkspace,
} from "../src/state/appMachine.js";
import {
  pathToSpatialView,
  spatialViewToPath,
  validateWorkspaceSearch,
} from "../src/routeUtils.js";
import type { ProductSpec, RouteStop } from "../server/types.js";

const SAMPLE_PRODUCTS: ProductSpec[] = [
  {
    id: "prod-agri-gene",
    name: "Agri-Biotech & Gene Lab Systems",
    type: "custom",
    isStandalone: true,
    salesChannel: "online",
  },
  {
    id: "prod-semiconductor",
    name: "AI / Compute Chip",
    type: "semiconductor",
    isStandalone: true,
    salesChannel: "b2b",
  },
  {
    id: "prod-ebike",
    name: "Complete E-bike",
    type: "ebike",
    isStandalone: false,
    salesChannel: "online",
  },
  {
    id: "prod-desal",
    name: "Marine Desalination Units",
    type: "custom",
    isStandalone: true,
    salesChannel: "b2b",
  },
];

const SAMPLE_ROUTES: RouteStop[][] = [
  [
    { id: "cn", role: "origin" },
    { id: "in", role: "sell" },
  ],
  [
    { id: "tw", role: "origin" },
    { id: "jp", role: "transit" },
    { id: "ae", role: "sell" },
  ],
  [
    { id: "vn", role: "origin" },
    { id: "de", role: "sell" },
  ],
  [],
];

/**
 * Global SDD / PDD State Invariants checked after EVERY transition via XState inspect + fuzzing.
 */
function assertGlobalInvariants(
  stateValue: unknown,
  ctx: AppMachineContext,
  prevRequestSeq?: number
) {
  // INV-1: Blank state MUST have zero products, zero route stops, zero hub overrides, zero preview
  if (stateValue === "blank") {
    expect(ctx.selectedProducts).toEqual([]);
    expect(ctx.routeStops).toEqual([]);
    expect(ctx.hubOverrides).toEqual({});
    expect(ctx.previewStops).toBeNull();
    expect(ctx.walkActive).toBe(false);
  }

  // INV-2: Route stops NEVER contain duplicate jurisdiction IDs
  const ids = ctx.routeStops.map((s) => s.id);
  expect(new Set(ids).size).toBe(ids.length);

  // INV-3: requestSeq is strictly monotonic non-decreasing
  if (prevRequestSeq !== undefined) {
    expect(ctx.requestSeq).toBeGreaterThanOrEqual(prevRequestSeq);
  }

  // INV-4: If active state has no products, hubOverrides must be empty
  if (ctx.selectedProducts.length === 0) {
    expect(ctx.hubOverrides).toEqual({});
  }
}

describe("SDD / PDD State Machine Model & Guardrail Verification", () => {
  it("INV-1 & INV-2: Boots strictly blank (zero fake E-bike or CN -> SG -> NYC) and dedupeStops preserves []", () => {
    const actor = createActor(appMachine).start();
    const snap = actor.getSnapshot();
    expect(snap.value).toBe("blank");
    assertGlobalInvariants(snap.value, snap.context);
    expect(snap.context.activeSessionId).toBeNull();
    expect(dedupeStops([])).toEqual([]);
    actor.stop();
  });

  it("Model-Based Shortest-Path Traversal: Every reachable finite state transitions cleanly with runtime inspector", () => {
    const observedSnapshots: Array<{ value: unknown; seq: number }> = [];
    let lastSeq = 0;

    const actor = createActor(appMachine, {
      inspect: (ev: InspectionEvent) => {
        if (ev.type === "@xstate.snapshot") {
          const snap = ev.snapshot as unknown as {
            value: unknown;
            context: AppMachineContext;
          };
          if (snap?.context && "requestSeq" in snap.context) {
            assertGlobalInvariants(snap.value, snap.context, lastSeq);
            lastSeq = snap.context.requestSeq;
            observedSnapshots.push({ value: snap.value, seq: lastSeq });
          }
        }
      },
    }).start();

    // Path 1: blank -> researching -> active (via APPLY_CHAT_ACTIONS + FINISH_RESEARCH)
    actor.send({ type: "START_RESEARCH" });
    expect(actor.getSnapshot().value).toBe("researching");
    const seq1 = actor.getSnapshot().context.requestSeq;

    actor.send({
      type: "APPLY_CHAT_ACTIONS",
      requestSeq: seq1,
      setProducts: [SAMPLE_PRODUCTS[0]],
      setStops: SAMPLE_ROUTES[0],
    });
    actor.send({ type: "FINISH_RESEARCH", requestSeq: seq1 });
    expect(actor.getSnapshot().value).toBe("active");
    expect(actor.getSnapshot().context.selectedProducts[0].name).toBe(
      "Agri-Biotech & Gene Lab Systems"
    );
    expect(actor.getSnapshot().context.routeStops.map((s) => s.id)).toEqual([
      "cn",
      "in",
    ]);

    // Path 2: active -> hub override -> product switch clears overrides
    actor.send({
      type: "OVERRIDE_PART_HUB",
      partId: "part-1",
      override: {
        hubId: "vn",
        hubName: "Vietnam",
        code: "VN",
        tariffPct: 9,
        transitDays: 20,
        costTier: "-10% assembly",
        note: "Test override",
      },
    });
    expect(Object.keys(actor.getSnapshot().context.hubOverrides)).toEqual(["part-1"]);

    actor.send({ type: "SET_PRODUCTS", products: [SAMPLE_PRODUCTS[1]] });
    expect(actor.getSnapshot().context.hubOverrides).toEqual({});

    // Path 3: active -> RESET_GUIDE -> blank (absorbing reset)
    actor.send({ type: "RESET_GUIDE" });
    expect(actor.getSnapshot().value).toBe("blank");
    expect(actor.getSnapshot().context.selectedProducts).toEqual([]);
    expect(actor.getSnapshot().context.routeStops).toEqual([]);
    expect(actor.getSnapshot().context.activeSessionId).toBeNull();

    // Path 4: Late stale response after RESET_GUIDE is 100% REJECTED by isFreshSeq guard!
    actor.send({
      type: "APPLY_CHAT_ACTIONS",
      requestSeq: seq1, // Stale sequence from before reset!
      setProducts: [SAMPLE_PRODUCTS[2]], // Complete E-bike trying to sneak back in
      setStops: [
        { id: "cn", role: "origin" },
        { id: "sg", role: "transit" },
        { id: "nyc", role: "sell" },
      ],
    });
    expect(actor.getSnapshot().value).toBe("blank");
    expect(actor.getSnapshot().context.selectedProducts).toEqual([]);
    expect(actor.getSnapshot().context.routeStops).toEqual([]);

    // Path 5: blank -> researching -> cancel mid-flight via RESET_GUIDE -> late complete ignored
    actor.send({ type: "START_RESEARCH" });
    const cancelledSeq = actor.getSnapshot().context.requestSeq;
    actor.send({ type: "RESET_GUIDE" });
    actor.send({
      type: "APPLY_CHAT_ACTIONS",
      requestSeq: cancelledSeq,
      setProducts: [SAMPLE_PRODUCTS[2]],
    });
    actor.send({ type: "FINISH_RESEARCH", requestSeq: cancelledSeq });
    expect(actor.getSnapshot().value).toBe("blank");
    expect(actor.getSnapshot().context.selectedProducts).toEqual([]);

    // Path 6: blank -> ADD_STOP -> active -> REMOVE_STOP -> blank
    actor.send({ type: "ADD_STOP", id: "in" });
    expect(actor.getSnapshot().value).toBe("active");
    actor.send({ type: "REMOVE_STOP", index: 0 });
    expect(actor.getSnapshot().value).toBe("blank");

    expect(observedSnapshots.length).toBeGreaterThan(8);
    actor.stop();
  });

  it("Router URL Bijection: Every spatial workspace + VR route round-trips cleanly with search params", () => {
    const views: Array<{ workspace: SpatialWorkspace; overviewOpen: boolean }> = [
      { workspace: "globe", overviewOpen: false },
      { workspace: "blueprint", overviewOpen: false },
      { workspace: "graph", overviewOpen: false },
      { workspace: "analytics", overviewOpen: false },
      { workspace: "globe", overviewOpen: true },
    ];

    for (const v of views) {
      const path = spatialViewToPath(v.workspace, v.overviewOpen);
      const parsed = pathToSpatialView(path);
      expect(parsed).toEqual(v);
    }

    expect(validateWorkspaceSearch({ session: "  sess_42  " })).toEqual({
      session: "sess_42",
    });
    expect(validateWorkspaceSearch({ session: "   " })).toEqual({});
    expect(validateWorkspaceSearch({})).toEqual({});
  });

  it("Stateful Property Fuzzing (fast-check): 200 random multi-step event sequences never violate any invariant", () => {
    const eventArb: fc.Arbitrary<AppMachineEvent> = fc.oneof(
      fc.constant<AppMachineEvent>({ type: "START_RESEARCH" }),
      fc.constant<AppMachineEvent>({ type: "RESET_GUIDE" }),
      fc.constant<AppMachineEvent>({ type: "ESC" }),
      fc.constant<AppMachineEvent>({ type: "TOGGLE_OVERVIEW" }),
      fc.constant<AppMachineEvent>({ type: "CLOSE_PANEL" }),
      fc.record({
        type: fc.constant("SWITCH_WORKSPACE" as const),
        workspace: fc.constantFrom<SpatialWorkspace>(
          "globe",
          "blueprint",
          "graph",
          "analytics"
        ),
      }),
      fc.record({
        type: fc.constant("SET_PRODUCTS" as const),
        products: fc.oneof(
          fc.constant<ProductSpec[]>([]),
          fc.constantFrom(...SAMPLE_PRODUCTS).map((p) => [p])
        ),
      }),
      fc.record({
        type: fc.constant("SET_ROUTE" as const),
        stops: fc.constantFrom(...SAMPLE_ROUTES),
      }),
      fc.record({
        type: fc.constant("ADD_STOP" as const),
        id: fc.constantFrom("cn", "in", "vn", "mx", "de", "tw", "ae"),
      }),
      fc.record({
        type: fc.constant("REMOVE_STOP" as const),
        index: fc.integer({ min: 0, max: 3 }),
      }),
      fc.record({
        type: fc.constant("OPEN_SESSION" as const),
        sessionId: fc.constantFrom("sess-1", "sess-2", "sess-blank"),
        products: fc.oneof(
          fc.constant<ProductSpec[]>([]),
          fc.constantFrom(...SAMPLE_PRODUCTS).map((p) => [p])
        ),
        stops: fc.constantFrom(...SAMPLE_ROUTES),
        openChat: fc.boolean(),
      }),
      fc.record({
        type: fc.constant("APPLY_CHAT_ACTIONS" as const),
        requestSeq: fc.integer({ min: 0, max: 5 }), // Mix of stale & fresh seq numbers!
        setProducts: fc.option(
          fc.constantFrom(...SAMPLE_PRODUCTS).map((p) => [p]),
          { nil: undefined }
        ),
        setStops: fc.option(fc.constantFrom(...SAMPLE_ROUTES), {
          nil: undefined,
        }),
      }),
      fc.record({
        type: fc.constant("FINISH_RESEARCH" as const),
        requestSeq: fc.integer({ min: 0, max: 5 }),
      })
    );

    fc.assert(
      fc.property(fc.array(eventArb, { minLength: 5, maxLength: 35 }), (events) => {
        const actor = createActor(appMachine).start();
        let lastSeq = 0;

        for (const ev of events) {
          const prevSnap = actor.getSnapshot();
          actor.send(ev);
          const nextSnap = actor.getSnapshot();
          assertGlobalInvariants(nextSnap.value, nextSnap.context, lastSeq);
          lastSeq = nextSnap.context.requestSeq;

          // Stale requestSeq guard property: a stale APPLY_CHAT_ACTIONS MUST NEVER mutate products or stops
          if (
            ev.type === "APPLY_CHAT_ACTIONS" &&
            ev.requestSeq !== undefined &&
            ev.requestSeq !== prevSnap.context.requestSeq
          ) {
            expect(nextSnap.context.selectedProducts).toEqual(
              prevSnap.context.selectedProducts
            );
            expect(nextSnap.context.routeStops).toEqual(
              prevSnap.context.routeStops
            );
          }

          // Absorbing reset property: immediately after RESET_GUIDE, state MUST be pure blank
          if (ev.type === "RESET_GUIDE") {
            expect(nextSnap.value).toBe("blank");
            expect(nextSnap.context.selectedProducts).toEqual([]);
            expect(nextSnap.context.routeStops).toEqual([]);
            expect(nextSnap.context.activeSessionId).toBeNull();
          }
        }

        actor.stop();
      }),
      { numRuns: 200 }
    );
  });
});
