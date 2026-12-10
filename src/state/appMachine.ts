import { assign, setup } from "xstate";
import type {
  ClarifyingFacts,
  ProductSpec,
  RouteStop,
  RouteStopRole,
} from "../../server/types.js";
import type { ProductTemplate } from "../../server/catalog.js";

export type SpatialWorkspace = "globe" | "blueprint" | "graph" | "analytics";
export type ActivePanel = "none" | "chat" | "location" | "projects";
export type AppOverlay = "none" | "examples" | "route" | "ontology";

export interface AppMachineContext {
  workspace: SpatialWorkspace;
  overviewOpen: boolean;
  activePanel: ActivePanel;
  panelSide: "left" | "right";
  mobileEdge: "bottom" | "top";
  chatFullscreen: boolean;
  overlay: AppOverlay;
  selectedProducts: ProductSpec[];
  routeStops: RouteStop[];
  previewStops: RouteStop[] | null;
  focusLocationId: string | null;
  selectedLocationId: string | null;
  facts: ClarifyingFacts;
  walkActive: boolean;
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
  | { type: "SWITCH_WORKSPACE"; workspace: SpatialWorkspace }
  | { type: "TOGGLE_OVERVIEW" }
  | { type: "SET_OVERVIEW"; open: boolean }
  | { type: "TOGGLE_PANEL"; panel: Exclude<ActivePanel, "none"> }
  | { type: "OPEN_CHAT"; fullscreen?: boolean }
  | { type: "TOGGLE_FULLSCREEN" }
  | { type: "FLIP_PANEL_SIDE" }
  | { type: "FLIP_MOBILE_EDGE" }
  | { type: "CLOSE_PANEL" }
  | { type: "TOGGLE_OVERLAY"; overlay: Exclude<AppOverlay, "none"> }
  | { type: "CLOSE_OVERLAY" }
  | { type: "SELECT_LOCATION"; locationId: string }
  | { type: "FOCUS_LOCATION"; locationId: string | null }
  | { type: "LOCATE_ON_GLOBE"; locationId: string }
  | { type: "SET_PRODUCTS"; products: ProductSpec[] }
  | { type: "SET_ROUTE"; stops: RouteStop[] }
  | { type: "ADD_STOP"; id: string }
  | { type: "TOGGLE_STOP"; id: string }
  | { type: "CYCLE_ROLE"; index: number }
  | { type: "SET_STOP_ROLE"; index: number; role: RouteStopRole }
  | { type: "REORDER_STOP"; fromIndex: number; toIndex: number }
  | { type: "UPSERT_STOP_WITH_ROLE"; id: string; role: RouteStopRole }
  | { type: "REMOVE_STOP"; index: number }
  | { type: "SET_PREVIEW_ROUTE"; stops: RouteStop[] | null }
  | { type: "ADOPT_ROUTE"; stops: RouteStop[] }
  | {
      type: "APPLY_CHAT_ACTIONS";
      setStops?: RouteStop[];
      setProducts?: ProductSpec[];
      focusLocationId?: string | null;
      switchWorkspace?: SpatialWorkspace;
      openVrRoom?: boolean;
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
  id: "spatialResearchOS",
  context: {
    workspace: "globe",
    overviewOpen: false,
    activePanel: "none",
    panelSide: "left",
    mobileEdge: "bottom",
    chatFullscreen: false,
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
    facts: DEFAULT_FACTS,
    walkActive: false,
    walkIndex: 0,
    walkPlaying: false,
    walkMuted: false,
  },
  on: {
    SWITCH_WORKSPACE: {
      actions: assign(({ event }) => ({
        workspace: event.workspace,
        overviewOpen: false,
        overlay: "none",
        chatFullscreen: false,
        walkActive: event.workspace === "globe" ? undefined : false,
        walkPlaying: event.workspace === "globe" ? undefined : false,
      })),
    },
    TOGGLE_OVERVIEW: {
      actions: assign(({ context }) => ({
        overviewOpen: !context.overviewOpen,
        overlay: "none",
        chatFullscreen: false,
      })),
    },
    SET_OVERVIEW: {
      actions: assign(({ event }) => ({
        overviewOpen: event.open,
        overlay: "none",
        chatFullscreen: false,
      })),
    },
    TOGGLE_PANEL: {
      actions: assign(({ context, event }) => ({
        overlay: "none",
        chatFullscreen: false,
        activePanel:
          context.activePanel === event.panel ? "none" : event.panel,
      })),
    },
    OPEN_CHAT: {
      actions: assign(({ context, event }) => ({
        overlay: "none",
        activePanel: "chat",
        chatFullscreen:
          event.fullscreen !== undefined
            ? event.fullscreen
            : context.chatFullscreen,
      })),
    },
    TOGGLE_FULLSCREEN: {
      actions: assign(({ context }) => ({
        overlay: "none",
        activePanel: "chat",
        chatFullscreen: !context.chatFullscreen,
      })),
    },
    FLIP_PANEL_SIDE: {
      actions: assign(({ context }) => ({
        panelSide: context.panelSide === "left" ? "right" : "left",
      })),
    },
    FLIP_MOBILE_EDGE: {
      actions: assign(({ context }) => ({
        mobileEdge: context.mobileEdge === "bottom" ? "top" : "bottom",
      })),
    },
    CLOSE_PANEL: {
      actions: assign({
        activePanel: "none",
        chatFullscreen: false,
      }),
    },
    TOGGLE_OVERLAY: {
      actions: assign(({ context, event }) => ({
        overlay: context.overlay === event.overlay ? "none" : event.overlay,
      })),
    },
    CLOSE_OVERLAY: {
      actions: assign({ overlay: "none" }),
    },
    SELECT_LOCATION: {
      actions: assign(({ event }) => ({
        overlay: "none",
        chatFullscreen: false,
        activePanel: "location",
        selectedLocationId: event.locationId,
        focusLocationId: event.locationId,
      })),
    },
    FOCUS_LOCATION: {
      actions: assign(({ event }) => ({
        focusLocationId: event.locationId,
      })),
    },
    LOCATE_ON_GLOBE: {
      actions: assign(({ event }) => ({
        workspace: "globe",
        overlay: "none",
        chatFullscreen: false,
        selectedLocationId: event.locationId,
        focusLocationId: event.locationId,
        activePanel: "location",
      })),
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
          routeStops: dedupeStops([
            ...context.routeStops,
            { id: event.id, role },
          ]),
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
    SET_STOP_ROLE: {
      actions: assign(({ context, event }) => ({
        routeStops: context.routeStops.map((s, i) =>
          i === event.index ? { ...s, role: event.role } : s
        ),
        previewStops: null,
      })),
    },
    REORDER_STOP: {
      actions: assign(({ context, event }) => {
        const list = [...context.routeStops];
        if (
          event.fromIndex < 0 ||
          event.fromIndex >= list.length ||
          event.toIndex < 0 ||
          event.toIndex >= list.length ||
          event.fromIndex === event.toIndex
        ) {
          return {};
        }
        const [moved] = list.splice(event.fromIndex, 1);
        list.splice(event.toIndex, 0, moved);
        return { routeStops: list, previewStops: null };
      }),
    },
    UPSERT_STOP_WITH_ROLE: {
      actions: assign(({ context, event }) => {
        const existsIdx = context.routeStops.findIndex(
          (s) => s.id === event.id
        );
        if (existsIdx >= 0) {
          return {
            routeStops: context.routeStops.map((s, i) =>
              i === existsIdx ? { ...s, role: event.role } : s
            ),
            previewStops: null,
          };
        }
        const next = [...context.routeStops];
        if (event.role === "origin") {
          next.unshift({ id: event.id, role: "origin" });
        } else if (event.role === "transit") {
          const insertAt = Math.max(1, next.length - 1);
          next.splice(insertAt, 0, { id: event.id, role: "transit" });
        } else {
          next.push({ id: event.id, role: "sell" });
        }
        return { routeStops: dedupeStops(next), previewStops: null };
      }),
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
      actions: assign(({ context, event }) => ({
        previewStops: event.stops ? dedupeStops(event.stops) : null,
        workspace: event.stops ? "globe" : context.workspace,
        chatFullscreen: event.stops ? false : context.chatFullscreen,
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
        workspace: event.switchWorkspace ?? context.workspace,
        overviewOpen:
          event.openVrRoom !== undefined
            ? event.openVrRoom
            : event.switchWorkspace
            ? false
            : context.overviewOpen,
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
      })),
    },
    SET_FACTS: {
      actions: assign(({ event }) => ({ facts: event.facts })),
    },
    START_WALK: {
      actions: assign(({ event }) => ({
        workspace: "globe",
        overlay: "none",
        activePanel: "none",
        chatFullscreen: false,
        walkActive: true,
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
        walkActive: false,
        walkPlaying: false,
        activePanel: "chat",
        overlay: "none",
        focusLocationId: event.stopId,
      })),
    },
    STOP_WALK: {
      actions: assign({
        walkActive: false,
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
        workspace: "globe",
        activePanel: "none",
        chatFullscreen: false,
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
        walkActive: false,
        walkIndex: 0,
        walkPlaying: false,
      }),
    },
    ESC: {
      actions: assign(({ context }) => {
        if (context.overviewOpen) return { overviewOpen: false };
        if (context.overlay !== "none") return { overlay: "none" };
        if (context.chatFullscreen) return { chatFullscreen: false };
        if (context.activePanel !== "none") return { activePanel: "none" };
        if (context.walkActive) {
          return { walkActive: false, walkPlaying: false };
        }
        return {};
      }),
    },
  },
});
