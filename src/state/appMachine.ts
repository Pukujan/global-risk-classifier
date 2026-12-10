import { assign, setup } from "xstate";
import type {
  ClarifyingFacts,
  ProductSpec,
  RouteStop,
  RouteStopRole,
} from "../../server/types.js";
import type { ProductTemplate } from "../../server/catalog.js";

export type AppView =
  | "explore"
  | "panel_chat"
  | "panel_location"
  | "fullscreen_chat"
  | "walking";

export type AppOverlay =
  | "none"
  | "examples"
  | "product"
  | "route"
  | "analytics"
  | "guides"
  | "ontology";

export interface AppMachineContext {
  view: AppView;
  overlay: AppOverlay;
  selectedProducts: ProductSpec[];
  routeStops: RouteStop[];
  previewStops: RouteStop[] | null;
  focusLocationId: string | null;
  selectedLocationId: string | null;
  facts: ClarifyingFacts;
  walkIndex: number;
  walkPlaying: boolean;
  walkMuted: boolean;
}

export const DEFAULT_FACTS: ClarifyingFacts = {
  isStandalone: true,
  isRefurbished: false,
  salesChannel: "online",
  asOfDate: "2026-12-10",
  knownDestination: true,
};

export const STARTER_PRODUCTS: ProductTemplate[] = [
  {
    id: "prod-ebike",
    type: "ebike",
    name: "Complete E-bike",
    shortDesc: "Electric bike with drive & battery",
    defaultStandalone: false,
  },
  {
    id: "prod-battery",
    type: "replacement_battery",
    name: "Battery Pack",
    shortDesc: "Standalone lithium-ion battery pack",
    defaultStandalone: true,
  },
  {
    id: "prod-charger",
    type: "charger",
    name: "E-bike Charger",
    shortDesc: "External lithium-ion charger",
    defaultStandalone: true,
  },
  {
    id: "prod-semiconductor",
    type: "semiconductor",
    name: "AI / Compute Chip",
    shortDesc: "Processor or compute accelerator",
    defaultStandalone: true,
  },
];

export function buildProductSpec(
  tpl: ProductTemplate,
  salesChannel: ClarifyingFacts["salesChannel"]
): ProductSpec {
  return {
    id: tpl.id,
    name: tpl.name,
    type: tpl.type,
    modelNumber:
      tpl.type === "replacement_battery"
        ? "BAT-X100"
        : tpl.type === "ebike"
        ? "EBK-2026"
        : tpl.type === "semiconductor"
        ? "CHIP-H200-ADV"
        : "CHG-42V",
    isStandalone: tpl.defaultStandalone,
    salesChannel,
  };
}

export function dedupeStops(stops: RouteStop[]): RouteStop[] {
  const seen = new Set<string>();
  const out: RouteStop[] = [];
  for (const s of stops) {
    if (!s?.id || seen.has(s.id)) continue;
    seen.add(s.id);
    out.push({ id: s.id, role: s.role });
  }
  return out.length > 0
    ? out
    : [
        { id: "cn", role: "origin" },
        { id: "nyc", role: "sell" },
      ];
}

function nextRole(role: RouteStopRole): RouteStopRole {
  if (role === "origin") return "transit";
  if (role === "transit") return "sell";
  return "origin";
}

export type AppMachineEvent =
  | { type: "TOGGLE_OVERLAY"; overlay: Exclude<AppOverlay, "none"> }
  | { type: "CLOSE_OVERLAY" }
  | { type: "OPEN_CHAT"; fullscreen?: boolean }
  | { type: "TOGGLE_FULLSCREEN" }
  | { type: "SELECT_LOCATION"; locationId: string }
  | { type: "FOCUS_LOCATION"; locationId: string | null }
  | { type: "CLOSE_PANEL" }
  | { type: "TOGGLE_PRODUCT"; template: ProductTemplate }
  | { type: "ADD_CUSTOM_PRODUCT"; name: string }
  | { type: "REMOVE_PRODUCT"; id: string }
  | { type: "SET_PRODUCTS"; products: ProductSpec[] }
  | { type: "SET_ROUTE"; stops: RouteStop[] }
  | { type: "ADD_STOP"; id: string }
  | { type: "TOGGLE_STOP"; id: string }
  | { type: "CYCLE_ROLE"; index: number }
  | { type: "REMOVE_STOP"; index: number }
  | { type: "SET_PREVIEW_ROUTE"; stops: RouteStop[] | null }
  | { type: "ADOPT_ROUTE"; stops: RouteStop[] }
  | {
      type: "APPLY_CHAT_ACTIONS";
      setStops?: RouteStop[];
      setProducts?: ProductSpec[];
      focusLocationId?: string | null;
      openView?: "panel_chat" | "fullscreen_chat";
    }
  | { type: "SET_FACTS"; facts: ClarifyingFacts }
  | { type: "START_WALK"; firstStopId: string }
  | { type: "WALK_STEP"; index: number; stopId: string }
  | { type: "TOGGLE_WALK_PLAY" }
  | { type: "PAUSE_WALK_TO_CHAT"; stopId: string }
  | { type: "STOP_WALK" }
  | { type: "TOGGLE_MUTE" }
  | { type: "RESET_GUIDE" }
  | { type: "ESC" };

export const appMachine = setup({
  types: {
    context: {} as AppMachineContext,
    events: {} as AppMachineEvent,
  },
}).createMachine({
  id: "globalRiskGuide",
  context: {
    view: "explore",
    overlay: "none",
    selectedProducts: [buildProductSpec(STARTER_PRODUCTS[0], DEFAULT_FACTS.salesChannel)],
    routeStops: [
      { id: "cn", role: "origin" },
      { id: "sg", role: "transit" },
      { id: "nyc", role: "sell" },
    ],
    previewStops: null,
    focusLocationId: null,
    selectedLocationId: null,
    facts: DEFAULT_FACTS,
    walkIndex: 0,
    walkPlaying: false,
    walkMuted: false,
  },
  on: {
    TOGGLE_OVERLAY: {
      actions: assign(({ context, event }) => ({
        overlay: context.overlay === event.overlay ? "none" : event.overlay,
      })),
    },
    CLOSE_OVERLAY: {
      actions: assign({ overlay: "none" }),
    },
    OPEN_CHAT: {
      actions: assign(({ context, event }) => ({
        overlay: "none",
        view: event.fullscreen
          ? "fullscreen_chat"
          : context.view === "fullscreen_chat"
          ? "fullscreen_chat"
          : "panel_chat",
      })),
    },
    TOGGLE_FULLSCREEN: {
      actions: assign(({ context }) => ({
        overlay: "none",
        view:
          context.view === "fullscreen_chat"
            ? "panel_chat"
            : "fullscreen_chat",
      })),
    },
    SELECT_LOCATION: {
      actions: assign(({ event }) => ({
        overlay: "none",
        view: "panel_location",
        selectedLocationId: event.locationId,
        focusLocationId: event.locationId,
      })),
    },
    FOCUS_LOCATION: {
      actions: assign(({ event }) => ({
        focusLocationId: event.locationId,
      })),
    },
    CLOSE_PANEL: {
      actions: assign({
        view: "explore",
        overlay: "none",
      }),
    },
    TOGGLE_PRODUCT: {
      actions: assign(({ context, event }) => {
        const exists = context.selectedProducts.some(
          (p) => p.type === event.template.type
        );
        const next = exists
          ? context.selectedProducts.filter((p) => p.type !== event.template.type)
          : [
              ...context.selectedProducts,
              buildProductSpec(event.template, context.facts.salesChannel),
            ];
        return {
          selectedProducts:
            next.length > 0
              ? next
              : [buildProductSpec(event.template, context.facts.salesChannel)],
        };
      }),
    },
    ADD_CUSTOM_PRODUCT: {
      actions: assign(({ context, event }) => {
        const trimmed = event.name.trim();
        if (!trimmed) return {};
        return {
          selectedProducts: [
            ...context.selectedProducts,
            {
              id: `prod-custom-${Date.now()}`,
              name: trimmed,
              type: "custom",
              isStandalone: true,
              salesChannel: context.facts.salesChannel,
            },
          ],
        };
      }),
    },
    REMOVE_PRODUCT: {
      actions: assign(({ context, event }) => {
        const next = context.selectedProducts.filter((p) => p.id !== event.id);
        return {
          selectedProducts:
            next.length > 0 ? next : context.selectedProducts,
        };
      }),
    },
    SET_PRODUCTS: {
      actions: assign(({ event }) => ({
        selectedProducts:
          event.products.length > 0
            ? event.products
            : [buildProductSpec(STARTER_PRODUCTS[0], DEFAULT_FACTS.salesChannel)],
      })),
    },
    SET_ROUTE: {
      actions: assign(({ event }) => ({
        routeStops: dedupeStops(event.stops),
        previewStops: null,
        focusLocationId: null,
      })),
    },
    ADD_STOP: {
      actions: assign(({ context, event }) => {
        const role: RouteStopRole =
          context.routeStops.length === 0 ? "origin" : "sell";
        return {
          routeStops: dedupeStops([
            ...context.routeStops,
            { id: event.id, role },
          ]),
          previewStops: null,
        };
      }),
    },
    TOGGLE_STOP: {
      actions: assign(({ context, event }) => {
        const exists = context.routeStops.some((s) => s.id === event.id);
        if (exists) {
          if (context.routeStops.length <= 1) return {};
          return {
            routeStops: context.routeStops.filter((s) => s.id !== event.id),
            previewStops: null,
          };
        }
        const role: RouteStopRole =
          context.routeStops.length === 0 ? "origin" : "sell";
        return {
          routeStops: dedupeStops([...context.routeStops, { id: event.id, role }]),
          previewStops: null,
        };
      }),
    },
    CYCLE_ROLE: {
      actions: assign(({ context, event }) => ({
        routeStops: context.routeStops.map((s, i) =>
          i === event.index ? { ...s, role: nextRole(s.role) } : s
        ),
        previewStops: null,
      })),
    },
    REMOVE_STOP: {
      actions: assign(({ context, event }) => {
        if (context.routeStops.length <= 1) return {};
        return {
          routeStops: context.routeStops.filter((_, i) => i !== event.index),
          previewStops: null,
        };
      }),
    },
    SET_PREVIEW_ROUTE: {
      actions: assign(({ event }) => ({
        previewStops: event.stops ? dedupeStops(event.stops) : null,
        focusLocationId: null,
      })),
    },
    ADOPT_ROUTE: {
      actions: assign(({ event }) => ({
        routeStops: dedupeStops(event.stops),
        previewStops: null,
        focusLocationId: null,
      })),
    },
    APPLY_CHAT_ACTIONS: {
      actions: assign(({ context, event }) => ({
        routeStops: event.setStops
          ? dedupeStops(event.setStops)
          : context.routeStops,
        selectedProducts:
          event.setProducts && event.setProducts.length > 0
            ? event.setProducts
            : context.selectedProducts,
        previewStops: event.setStops ? null : context.previewStops,
        focusLocationId:
          event.focusLocationId !== undefined
            ? event.focusLocationId
            : context.focusLocationId,
        view: event.openView ?? context.view,
      })),
    },
    SET_FACTS: {
      actions: assign(({ event }) => ({
        facts: event.facts,
      })),
    },
    START_WALK: {
      actions: assign(({ event }) => ({
        overlay: "none",
        view: "walking",
        walkIndex: 0,
        walkPlaying: true,
        focusLocationId: event.firstStopId,
      })),
    },
    WALK_STEP: {
      actions: assign(({ event }) => ({
        walkIndex: event.index,
        focusLocationId: event.stopId,
      })),
    },
    TOGGLE_WALK_PLAY: {
      actions: assign(({ context }) => ({
        walkPlaying: !context.walkPlaying,
      })),
    },
    PAUSE_WALK_TO_CHAT: {
      actions: assign(({ event }) => ({
        view: "panel_chat",
        overlay: "none",
        walkPlaying: false,
        focusLocationId: event.stopId,
      })),
    },
    STOP_WALK: {
      actions: assign({
        view: "explore",
        walkPlaying: false,
      }),
    },
    TOGGLE_MUTE: {
      actions: assign(({ context }) => ({
        walkMuted: !context.walkMuted,
      })),
    },
    RESET_GUIDE: {
      actions: assign({
        view: "explore",
        overlay: "none",
        selectedProducts: [
          buildProductSpec(STARTER_PRODUCTS[0], DEFAULT_FACTS.salesChannel),
        ],
        routeStops: [
          { id: "cn", role: "origin" },
          { id: "sg", role: "transit" },
          { id: "nyc", role: "sell" },
        ],
        previewStops: null,
        focusLocationId: null,
        selectedLocationId: null,
        walkIndex: 0,
        walkPlaying: false,
      }),
    },
    ESC: {
      actions: assign(({ context }) => {
        if (context.overlay !== "none") return { overlay: "none" };
        if (context.view === "fullscreen_chat") return { view: "panel_chat" };
        if (context.view !== "explore") {
          return { view: "explore", walkPlaying: false };
        }
        return {};
      }),
    },
  },
});
