import { HandDesk } from "./hands/HandDesk.js";
import {ProductPicker} from "./components/spatial/ProductPicker.js";
import { useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate, useRouterState } from "@tanstack/react-router";
import { useMachine } from "@xstate/react";
import {
  pathToSpatialView,
  spatialViewToPath,
  type AppRoutePath,
} from "./router.js";
import {
  Activity,
  ArrowUp,
  Box,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  FileArchive,
  FileText,
  FolderOpen,
  GitBranch,
  Globe,
  GripVertical,
  Glasses,
  MapPin,
  MessageSquare,
  Network,
  Orbit,
  Paperclip,
  Pause,
  Play,
  Plus,
  Search,
  Share2,
  Sparkles,
  Terminal,
  X,
} from "lucide-react";
import {
  Bar,
  BarChart,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { GlobeCanvas } from "./components/GlobeCanvas.js";
import {
  GraphWalkBar,
  type GraphWalkStopItem,
} from "./components/GraphWalkBar.js";
import type { ComplianceAnalyticsData } from "./components/AnalyticsDropdown.js";
import {
  FoldedTurnPill,
  ReadyPromptBar,
  UpcomingLawsCard,
} from "./components/DynamicGuideCards.js";
import type { LocationAnalyticsItem } from "./components/FullScreenGlobe.js";
import { ProjectChatDrawer } from "./components/ProjectChatDrawer.js";
import { RichAnswerText } from "./components/RichAnswerText.js";
import { VisualBlockView } from "./components/VisualBlocks.js";
import { OntologyPane, type OntologyData } from "./components/OntologyPane.js";
import {
  AnalyticsDashboard,
  type AnalyticsSummaryData,
} from "./components/AnalyticsDashboard.js";
import { BlueprintWorkspace } from "./components/spatial/BlueprintWorkspace.js";
import { GraphWorkspace } from "./components/spatial/GraphWorkspace.js";
import { AnalyticsWorkspace } from "./components/spatial/AnalyticsWorkspace.js";
import { ApiMcpShowcasePanel } from "./components/spatial/ApiMcpShowcasePanel.js";
import { SpatialCockpit } from "./components/spatial/SpatialCockpit.js";
import type { ScoreDomain } from "../server/dataModel.js";
import { A2UIChoiceDeck } from "./components/spatial/A2UICards.js";
import type { StationId } from "./components/spatial/VRRoom360.js";
import type {
  VRLiveDashboardCallbacks,
  VRLiveDashboardData,
} from "./components/spatial/VRStationDashboards.js";
import { useGyroscope } from "./components/spatial/useGyroscope.js";
import type { A2UIChoiceCard } from "../server/tanstackAiStream.js";
import type {
  CopilotTourStep,
  IngestedFileSummary,
  ProjectIngestResult,
} from "../server/projectIngest.js";
import {
  buildHubOverride,
  LiveHubDock,
  type ComponentHubOverride,
  type SpatialHubPreset,
} from "./components/spatial/hubCatalog.js";
import {
  MetricGauge,
  ORBIT_ACCENT,
  ORBIT_CYAN,
  SpatialPanelHost,
  type PanelPlacement,
} from "./components/spatial/Instruments.js";
import {
  appMachine,
  buildProductSpec,
  DEFAULT_FACTS,
  dedupeStops,
  STARTER_PRODUCTS,
  type SpatialWorkspace,
} from "./state/appMachine.js";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type {
  ChatMessage,
  ChatSession,
  JurisdictionSummary,
  MarketAssessmentReport,
  ProductSpec,
  ResearchRunResult,
  RouteStop,
  RouteStopRole,
  VisualBlock,
  VisualStopSummary,
} from "../server/types.js";
import type { SupplyChainAnalysis } from "../server/supplyChainEngine.js";

type FollowUpKind = "llm" | "upcoming";

interface AlternativeRouteOption {
  id: string;
  title: string;
  summary: string;
  stops: RouteStop[];
}

interface AlternativesResult {
  prose?: string;
  avoid: string[];
  routes: AlternativeRouteOption[];
}

interface FollowUpTurn {
  id: string;
  userText: string;
  kind: FollowUpKind;
  reports?: MarketAssessmentReport[];
  roleStops?: VisualStopSummary[];
  answer?: string;
  streaming?: boolean;
  visual?: VisualBlock;
  choices?: A2UIChoiceCard[];
  sources?: Array<{ title: string; url: string }>;
  uploadedFiles?: IngestedFileSummary[];
  tourSteps?: CopilotTourStep[];
  folded?: boolean;
  walkStopId?: string;
  alternatives?: AlternativesResult;
  alternativesLoading?: boolean;
  alternativesError?: string;
}

const EXAMPLE_PROMPTS: Array<{
  id: string;
  label: string;
  prompt: string;
}> = [
  {
    id: "ex-silicon-usa",
    label: "Taiwan silicon chips + China hardware → USA assembly",
    prompt:
      "I want to start a company that sources silicon chips from Taiwan, combines them with hardware from China, and sells in the USA. Where is the most cost-efficient mass assembly hub and what rules apply?",
  },
  {
    id: "ex-ebike-us-states",
    label: "Build & sell e-bikes across multiple US states",
    prompt:
      "Best pipeline if I want to build and sell e-bikes in the USA across multiple states?",
  },
  {
    id: "ex-battery-eu",
    label: "Compare battery packs in Germany vs France",
    prompt:
      "Compare selling standalone lithium-ion battery packs in Germany vs France.",
  },
  {
    id: "ex-chips-uae",
    label: "AI compute chips: Taiwan → Japan → UAE",
    prompt:
      "Walk through export and transit rules for shipping AI compute chips from Taiwan through Japan to the UAE.",
  },
];

const ROUTE_PRESETS: Array<{
  id: string;
  label: string;
  stops: RouteStop[];
}> = [
  {
    id: "cn-nyc",
    label: "China → NYC",
    stops: [
      { id: "cn", role: "origin" },
      { id: "nyc", role: "sell" },
    ],
  },
  {
    id: "cn-sg-nyc",
    label: "China → Singapore → NYC",
    stops: [
      { id: "cn", role: "origin" },
      { id: "sg", role: "transit" },
      { id: "nyc", role: "sell" },
    ],
  },
  {
    id: "tw-jp-ae",
    label: "Taiwan → Japan → UAE",
    stops: [
      { id: "tw", role: "origin" },
      { id: "jp", role: "transit" },
      { id: "ae", role: "sell" },
    ],
  },
  {
    id: "cn-de-nyc",
    label: "China → Germany + NYC",
    stops: [
      { id: "cn", role: "origin" },
      { id: "de", role: "sell" },
      { id: "nyc", role: "sell" },
    ],
  },
];

const ROLE_TAG: Record<RouteStopRole, { label: string; cls: string }> = {
  origin: {
    label: "Made",
    cls: "bg-[#0C2A3E] text-[#BAE6FD] border-[#38BDF8]/40",
  },
  transit: {
    label: "Transit",
    cls: "bg-[#3B2609] text-[#FDE68A] border-[#F59E0B]/40",
  },
  sell: {
    label: "Sell",
    cls: "bg-[#0B3328] text-[#A7F3D0] border-[#00F59B]/40",
  },
};

const WORKSPACE_TABS: Array<{
  id: SpatialWorkspace;
  label: string;
  keyHint: string;
  icon: typeof Globe;
}> = [
  { id: "globe", label: "Globe", keyHint: "1", icon: Globe },
  { id: "blueprint", label: "Blueprint", keyHint: "2", icon: Box },
  { id: "graph", label: "3D Graph", keyHint: "3", icon: Network },
  { id: "analytics", label: "Analytics", keyHint: "4", icon: Activity },
];

function normalizeSavedLocations(locs: string[]): RouteStop[] {
  if (!locs || locs.length === 0) {
    return [];
  }
  if (locs.length === 1) return [{ id: locs[0], role: "sell" }];
  return dedupeStops(
    locs.map((id, idx) => ({
      id,
      role:
        idx === 0
          ? "origin"
          : idx === locs.length - 1
          ? "sell"
          : "transit",
    }))
  );
}

function normalizeRawStopList(raw: unknown): RouteStop[] {
  if (!Array.isArray(raw)) return [];
  const out: RouteStop[] = [];
  raw.forEach((entry, idx) => {
    if (typeof entry === "string" && entry.trim()) {
      const role: RouteStopRole =
        raw.length === 1
          ? "sell"
          : idx === 0
          ? "origin"
          : idx === raw.length - 1
          ? "sell"
          : "transit";
      out.push({ id: entry.trim(), role });
    } else if (entry && typeof entry === "object" && "id" in entry) {
      const id = String((entry as { id?: unknown }).id ?? "").trim();
      const rawRole = String((entry as { role?: unknown }).role ?? "");
      const role: RouteStopRole =
        rawRole === "origin" || rawRole === "transit" || rawRole === "sell"
          ? rawRole
          : idx === 0
          ? "origin"
          : idx === raw.length - 1
          ? "sell"
          : "transit";
      if (id) out.push({ id, role });
    }
  });
  return dedupeStops(out);
}

function normalizeAlternativesResponse(
  raw: Record<string, unknown> | null | undefined
): AlternativesResult {
  if (!raw) return { avoid: [], routes: [] };

  const avoidRaw = raw.whatToAvoid ?? raw.avoid ?? raw.avoids ?? [];
  const avoidList: string[] = [];
  if (typeof avoidRaw === "string" && avoidRaw.trim()) {
    avoidList.push(avoidRaw.trim());
  } else if (Array.isArray(avoidRaw)) {
    for (const item of avoidRaw) {
      if (typeof item === "string" && item.trim()) {
        avoidList.push(item.trim());
      } else if (item && typeof item === "object") {
        const obj = item as Record<string, unknown>;
        const text = String(
          obj.reason ?? obj.summary ?? obj.title ?? obj.label ?? ""
        ).trim();
        if (text) avoidList.push(text);
      }
    }
  }

  const routesRaw =
    raw.alternatives ?? raw.alternativeRoutes ?? raw.routes ?? [];
  const routes: AlternativeRouteOption[] = [];
  if (Array.isArray(routesRaw)) {
    routesRaw.forEach((item, idx) => {
      if (!item || typeof item !== "object") return;
      const obj = item as Record<string, unknown>;
      const stops = normalizeRawStopList(obj.stops ?? obj.routeStops);
      if (stops.length === 0) return;
      routes.push({
        id: String(obj.id ?? `alt-${idx}`),
        title: String(
          obj.title ?? obj.name ?? obj.label ?? `Alternative ${idx + 1}`
        ).trim(),
        summary: String(
          obj.whyBetter ??
            obj.summary ??
            obj.reason ??
            obj.rationale ??
            obj.note ??
            ""
        ).trim(),
        stops,
      });
    });
  }

  const prose = typeof raw.prose === "string" ? raw.prose.trim() : undefined;
  return { prose: prose || undefined, avoid: avoidList, routes };
}

export default function App() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const urlSessionId = useRouterState({
    select: (s) => (s.location.search as { session?: string })?.session ?? null,
  });
  const urlScoreDomain = useRouterState({
    select: (s) => (s.location.search as { domain?: ScoreDomain })?.domain,
  });
  const { workspace, overviewOpen } = pathToSpatialView(pathname);

  const [machineState, send] = useMachine(appMachine);
  const {
    activePanel,
    panelSide,
    mobileEdge,
    chatFullscreen: requestedChatFullscreen,
    overlay,
    activeSessionId,
    selectedProducts,
    routeStops,
    hubOverrides,
    previewStops,
    focusLocationId,
    selectedLocationId,
    facts,
    walkActive,
    walkIndex,
    walkPlaying,
    walkMuted,
    requestSeq,
  } = machineState.context;

  const goToWorkspace = (ws: SpatialWorkspace) => {
    setVrFocusRequest(null);
    send({ type: "SWITCH_WORKSPACE", workspace: ws });
    void navigate({
      to: spatialViewToPath(ws, false),
      search: (prev) => prev,
    });
  };

  const setVrOverview = (open: boolean) => {
    if (!open) setVrFocusRequest(null);
    send({ type: "SET_OVERVIEW", open });
    void navigate({
      to: open ? "/vr" : spatialViewToPath(workspace, false),
      search: (prev) => prev,
    });
  };

  const locateOnGlobe = (locationId: string) => {
    send({ type: "LOCATE_ON_GLOBE", locationId });
    if (pathname !== "/") {
      void navigate({ to: "/", search: (prev) => prev });
    }
  };

  const syncUrlSession = (sid: string | null) => {
    const targetPath = spatialViewToPath(workspace, overviewOpen) as AppRoutePath;
    void navigate({
      to: targetPath,
      search: (prev) => {
        if (sid && sid === prev.session) return prev;
        const next = { ...prev, session: sid ?? undefined };
        return next.session || next.domain || next.product || next.room ? next : {};
      },
      replace: true,
    });
  };

  const setUrlScoreDomain = (domain?: ScoreDomain) => {
    const targetPath = spatialViewToPath(workspace, overviewOpen) as AppRoutePath;
    void navigate({
      to: targetPath,
      search: (prev) => {
        const next = { ...prev, domain };
        return next.session || next.domain || next.product || next.room ? next : {};
      },
    });
  };

  const [isCompact, setIsCompact] = useState<boolean>(() =>
    typeof window !== "undefined" ? window.innerWidth < 960 : false
  );
  const chatFullscreen = requestedChatFullscreen || (isCompact && activePanel === "chat" && !overviewOpen);
  const [uploadedDocContext, setUploadedDocContext] = useState<string>("");
  const [uploadingFiles, setUploadingFiles] = useState<boolean>(false);
  const [chatDragOver, setChatDragOver] = useState<boolean>(false);
  const chatFileInputRef = useRef<HTMLInputElement>(null);
  const [copilotTour, setCopilotTour] = useState<{
    steps: CopilotTourStep[];
    index: number;
    playing: boolean;
  } | null>(null);
  const [sourcesTab, setSourcesTab] = useState<"sources" | "charts">("sources");
  const [locationQuestion, setLocationQuestion] = useState("");
  const [askInput, setAskInput] = useState("");
  const [placeSearchInput, setPlaceSearchInput] = useState("");
  const [shareCopied, setShareCopied] = useState(false);
  const [followUps, setFollowUps] = useState<FollowUpTurn[]>([]);
  const [chatHasBelow, setChatHasBelow] = useState(false);
  const [busyQuery, setBusyQuery] = useState(false);
  const [walkStops, setWalkStops] = useState<GraphWalkStopItem[]>([]);
  const [walkLoading, setWalkLoading] = useState(false);
  const [locDrill, setLocDrill] = useState<"rules" | "incidents" | "upcoming">(
    "rules"
  );
  const [locCategoryFilter, setLocCategoryFilter] = useState<
    "all" | "safety" | "trade" | "export" | "env"
  >("all");
  const [expandedLocRuleId, setExpandedLocRuleId] = useState<string | null>(
    null
  );
  const [activeDragHub, setActiveDragHub] = useState<SpatialHubPreset | null>(
    null
  );
  const [gestureCue, setGestureCue] = useState<string | null>(null);
  const [dragRouteIdx, setDragRouteIdx] = useState<number | null>(null);
  const [vrFocusRequest, setVrFocusRequest] = useState<{
    station: StationId;
    seq: number;
  } | null>(null);
  const [graphViewRequest, setGraphViewRequest] = useState<{
    mode: "3d" | "2d";
    seq: number;
  } | null>(null);
  const [projectsFullscreenDefault, setProjectsFullscreenDefault] =
    useState(false);
  const requestVrStation = (station: StationId) => {
    setVrFocusRequest((prev) => ({ station, seq: (prev?.seq ?? 0) + 1 }));
  };

  const gyro = useGyroscope(true);

  const topBarRef = useRef<HTMLDivElement | null>(null);
  const chatScrollRef = useRef<HTMLDivElement | null>(null);
  const activeStreamAbortRef = useRef<AbortController | null>(null);
  const requestSeqRef = useRef(requestSeq);
  requestSeqRef.current = requestSeq;
  const outsideDownRef = useRef<{
    x: number;
    y: number;
    panel: typeof activePanel;
  } | null>(null);
  const activePanelRef = useRef(activePanel);
  activePanelRef.current = activePanel;
  const lastPanelOpenAtRef = useRef<number>(0);
  const hydratedUrlSessionRef = useRef<string | null>(null);

  const sourcesModalOpen = overlay === "ontology";
  const panelPlacement: PanelPlacement = isCompact ? mobileEdge : panelSide;
  const globeShift: "none" | "left" | "right" | "up" | "down" =
    activePanel === "none" || chatFullscreen
      ? "none"
      : isCompact
      ? mobileEdge === "bottom"
        ? "up"
        : "down"
      : panelSide === "left"
      ? "right"
      : "left";

  useEffect(() => {
    const mq = window.matchMedia("(max-width: 959px)");
    const update = () => setIsCompact(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);

  const locationsQuery = useQuery<{ atlas: JurisdictionSummary[] }>({
    queryKey: ["locations"],
    queryFn: async () => (await fetch("/api/locations/search")).json(),
  });

  const sessionsQuery = useQuery<{ sessions: ChatSession[] }>({
    queryKey: ["sessions"],
    queryFn: async () => (await fetch("/api/sessions")).json(),
  });

  const locationMetricsQuery = useQuery<{ locations: LocationAnalyticsItem[] }>({
    queryKey: ["location-metrics"],
    queryFn: async () => (await fetch("/api/analytics/locations")).json(),
  });

  const complianceAnalyticsQuery = useQuery<ComplianceAnalyticsData>({
    queryKey: ["compliance-analytics"],
    queryFn: async () => (await fetch("/api/analytics/compliance")).json(),
  });

  const categoryQuery = useQuery<SupplyChainAnalysis | null>({
    queryKey: [
      "supply-chain",
      activeSessionId ?? "unsaved",
      selectedProducts.map((p) => `${p.id}:${p.type}:${p.name}`).join(","),
      routeStops.map((s) => `${s.id}:${s.role}`).join(","),
    ],
    enabled: selectedProducts.length > 0,
    staleTime: 300_000,
    queryFn: async ({signal}) => {
      if (selectedProducts.length === 0) return null;
      const res = await fetch("/api/supply-chain/analyze", {
        signal,
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          products: selectedProducts,
          exactProduct: selectedProducts[0]?.id?.startsWith("choice-"),
          routeStops,
          facts,
        }),
      });
      if (!res.ok) throw new Error("Blueprint unavailable");
      const json = (await res.json()) as
        | (SupplyChainAnalysis & { empty?: boolean })
        | { empty?: boolean; supplyChain?: null };
      if (!json || ("empty" in json && json.empty)) return null;
      return json as SupplyChainAnalysis;
    },
  });

  const category = selectedProducts[0]?.name;
  const focusProduct = useRouterState({select: state =>
    category && state.location.search.category === category ? state.location.search.product : undefined});
  const focusedSpec: ProductSpec | undefined = focusProduct ? selectedProducts.find(p=>p.name===focusProduct) ?? {
    type: "custom", id: "custom-" + focusProduct, name: focusProduct, isStandalone: true, salesChannel: facts.salesChannel
  } : undefined;
  const detailQuery = useQuery<SupplyChainAnalysis | null>({
    queryKey: ["supply-chain", "detail", activeSessionId, category, focusedSpec, routeStops],
    enabled: selectedProducts.length > 0 && !!focusedSpec,
    staleTime: 300_000,
    queryFn: async ({signal}) => {
      if (!focusedSpec) return null;
      const res = await fetch("/api/supply-chain/analyze", {
        signal, method: "POST", headers: {"Content-Type":"application/json"},
        body: JSON.stringify({products:[focusedSpec], exactProduct:true, routeStops, facts})
      });
      if(!res.ok) throw new Error("Blueprint unavailable");
      return res.json();
    }
  });
  const supplyChainQuery = focusedSpec ? detailQuery : categoryQuery;
  const firstProduct = categoryQuery.data?.productCategory || category;
  const latestChoices = followUps.at(-1)?.choices ?? [];
  const productPicker = category && firstProduct ? <ProductPicker category={category}
    current={supplyChainQuery.data?.productCategory || focusProduct || firstProduct}
    options={[...new Set([firstProduct, ...(categoryQuery.data?.productOptions ?? []),
      ...selectedProducts.slice(1).map(p=>p.name), ...latestChoices.map(c=>c.productName), ...(focusProduct ? [focusProduct] : [])])]}
    retry={supplyChainQuery.isError || supplyChainQuery.data?.unavailable ? () => void supplyChainQuery.refetch() : undefined}
    onChoose={name=>{
      if(name === (focusProduct || firstProduct)) return;
      send({type:"CLEAR_HUB_OVERRIDES"});
      void navigate({to: pathname as AppRoutePath, search:prev=>({...prev,
        category:name===firstProduct ? undefined : category,
        product:name===firstProduct ? undefined : name})});
    }}/> : null;

  const ontologyQuery = useQuery<OntologyData>({
    queryKey: ["ontology"],
    queryFn: async () => (await fetch("/api/ontology")).json(),
    enabled: sourcesModalOpen,
  });

  const analyticsQuery = useQuery<AnalyticsSummaryData>({
    queryKey: ["analytics"],
    queryFn: async () => (await fetch("/api/analytics/summary")).json(),
    enabled: sourcesModalOpen,
  });

  const createSessionMutation = useMutation({
    mutationFn: async (title: string) => {
      const res = await fetch("/api/sessions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title, mode: "guest" }),
      });
      return (await res.json()) as { session: ChatSession };
    },
    onSuccess: (data) => {
      send({ type: "SET_SESSION_ID", sessionId: data.session.id });
      syncUrlSession(data.session.id);
      queryClient.invalidateQueries({ queryKey: ["sessions"] });
    },
  });

  const atlas = locationsQuery.data?.atlas ?? [];
  const sessions = sessionsQuery.data?.sessions ?? [];
  const locationMetrics = locationMetricsQuery.data?.locations ?? [];

  // Hydrate `?session=<id>` from URL once on initial load / browser refresh
  useEffect(() => {
    if (!urlSessionId || hydratedUrlSessionRef.current === urlSessionId) return;
    if (activeSessionId === urlSessionId) {
      hydratedUrlSessionRef.current = urlSessionId;
      return;
    }
    const found = sessions.find((s) => s.id === urlSessionId);
    if (!found) return;
    hydratedUrlSessionRef.current = urlSessionId;
    void handleOpenSavedSession(found);
  }, [urlSessionId, sessions, activeSessionId]);

  const selectableAtlas = useMemo(
    () => atlas.filter((j) => !["nys", "us", "eu"].includes(j.id)),
    [atlas]
  );
  const byId = useMemo(() => new Map(atlas.map((j) => [j.id, j])), [atlas]);
  const metricsById = useMemo(
    () => new Map(locationMetrics.map((m) => [m.id, m])),
    [locationMetrics]
  );

  // Keyboard shortcuts: Esc unwinds layers, 1-4 switch multi-page routes
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (overviewOpen) {
          setVrOverview(false);
          return;
        }
        if (!sourcesModalOpen) send({ type: "ESC" });
        return;
      }
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      if (overviewOpen && ["1","2","3","4"].includes(e.key)) {
        requestVrStation((["globe","blueprint","graph","analytics"] as const)[Number(e.key)-1]);
        return;
      }
      if (e.key === "1") goToWorkspace("globe");
      if (e.key === "2") goToWorkspace("blueprint");
      if (e.key === "3") goToWorkspace("graph");
      if (e.key === "4") goToWorkspace("analytics");
      if (e.key === "g" || e.key === "G") {
        gyro.setEnabled((v) => !v);
      }
    };

    const onDocMouseDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        overlay === "route" &&
        topBarRef.current &&
        !topBarRef.current.contains(target)
      ) {
        send({ type: "CLOSE_OVERLAY" });
      }
    };

    const onDocPointerDown = (e: PointerEvent) => {
      if (activePanel === "none" || chatFullscreen || sourcesModalOpen) {
        outsideDownRef.current = null;
        return;
      }
      const el = e.target as HTMLElement | null;
      if (!el) return;
      if (
        el.closest('button, input, select, [role="button"], [data-spatial-panel="true"]') ||
        el.closest('[role="dialog"]') ||
        el.closest('[data-globe-controls="true"]') ||
        el.closest('[data-spatial-dock="true"]') ||
        el.closest('[data-vr-overview="true"]') ||
        (topBarRef.current && topBarRef.current.contains(el))
      ) {
        outsideDownRef.current = null;
        return;
      }
      outsideDownRef.current = {
        x: e.clientX,
        y: e.clientY,
        panel: activePanel,
      };
    };

    const onDocPointerUp = (e: PointerEvent) => {
      const down = outsideDownRef.current;
      outsideDownRef.current = null;
      if (!down) return;
      if (Math.hypot(e.clientX - down.x, e.clientY - down.y) >= 6) {
        // User dragged to orbit the 3D globe/blueprint/graph — keep panel open
        return;
      }
      window.setTimeout(() => {
        // Keep open if a click just triggered a location select, Explain, or panel switch
        if (
          Date.now() - lastPanelOpenAtRef.current < 250 ||
          activePanelRef.current !== down.panel
        ) {
          return;
        }
        send({ type: "CLOSE_PANEL" });
      }, 30);
    };

    document.addEventListener("keydown", onKeyDown);
    document.addEventListener("mousedown", onDocMouseDown);
    document.addEventListener("pointerdown", onDocPointerDown);
    document.addEventListener("pointerup", onDocPointerUp);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("mousedown", onDocMouseDown);
      document.removeEventListener("pointerdown", onDocPointerDown);
      document.removeEventListener("pointerup", onDocPointerUp);
    };
  }, [overlay, sourcesModalOpen, activePanel, chatFullscreen, send]);

  const routeKey = routeStops.map((s) => `${s.id}:${s.role}`).join("|");
  const productsKey = selectedProducts
    .map((p) => `${p.type}:${p.name}`)
    .join("|");
  useEffect(() => {
    setWalkStops([]);
    if (walkActive) send({ type: "STOP_WALK" });
  }, [routeKey, productsKey]);

  // Single source of truth: NEVER inject fake starter E-bike when selectedProducts is empty
  const displayedProduct = focusedSpec ?? (categoryQuery.data?.productOptions?.length && firstProduct
    ? { ...selectedProducts[0], type:"custom" as const, id:"custom-"+firstProduct, name:firstProduct } : undefined);
  const effectiveProducts = displayedProduct ? [displayedProduct] : selectedProducts;
  const hasProduct = selectedProducts.length > 0;
  const activeProductName = effectiveProducts[0]?.name ?? null;

  const routeTriggerLabel = useMemo(() => {
    if (routeStops.length === 0) return "No route";
    return routeStops
      .map((s) => byId.get(s.id)?.code ?? s.id.toUpperCase())
      .join(" → ");
  }, [routeStops, byId]);

  const routePlaceSuggestions = useMemo(() => {
    const q = placeSearchInput.trim().toLowerCase();
    if (!q) return selectableAtlas.slice(0, 6);
    return selectableAtlas
      .filter(
        (j) =>
          j.name.toLowerCase().includes(q) ||
          j.code.toLowerCase().includes(q) ||
          j.id.toLowerCase().includes(q)
      )
      .slice(0, 6);
  }, [selectableAtlas, placeSearchInput]);

  const selectedLoc = useMemo(
    () =>
      selectedLocationId
        ? selectableAtlas.find((l) => l.id === selectedLocationId) ?? null
        : null,
    [selectableAtlas, selectedLocationId]
  );
  const selectedMetrics = selectedLocationId
    ? metricsById.get(selectedLocationId) ?? null
    : null;

  const locationChartData = useMemo(() => {
    if (!selectedMetrics) return [];
    const dom = selectedMetrics.domains ?? {
      safety: selectedMetrics.totalRules,
      trade: 0,
      export: selectedMetrics.categories.chip,
      env: selectedMetrics.categories.battery,
    };
    return [
      { key: "safety" as const, label: "Safety", count: dom.safety },
      { key: "trade" as const, label: "Trade", count: dom.trade },
      { key: "export" as const, label: "Export", count: dom.export },
      { key: "env" as const, label: "Energy", count: dom.env },
    ];
  }, [selectedMetrics]);

  useEffect(() => {
    setLocDrill("rules");
    setLocCategoryFilter("all");
    setExpandedLocRuleId(null);
  }, [selectedLocationId]);

  const filteredLocationRules = useMemo(() => {
    const all = selectedMetrics?.rules ?? [];
    if (locCategoryFilter === "all") return all;
    return all.filter((r) =>
      Array.isArray(r.domains) ? r.domains.includes(locCategoryFilter) : true
    );
  }, [selectedMetrics, locCategoryFilter]);

  const scrollChatToBottom = () => {
    requestAnimationFrame(() => {
      if (chatScrollRef.current) {
        chatScrollRef.current.scrollTop = chatScrollRef.current.scrollHeight;
      }
    });
  };

  const ensureSessionId = async (): Promise<string> => {
    if (activeSessionId) return activeSessionId;
    const created = await createSessionMutation.mutateAsync("New guide");
    return created.session.id;
  };

  const syncSessionPatch = async (sid: string, patch: Partial<ChatSession>) => {
    await fetch(`/api/sessions/${sid}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(patch),
    });
    queryClient.invalidateQueries({ queryKey: ["sessions"] });
  };

  const fetchAssessments = async (
    stops: RouteStop[],
    overrideProducts?: ProductSpec[]
  ): Promise<MarketAssessmentReport[]> => {
    const sid = await ensureSessionId();
    const list = overrideProducts ?? effectiveProducts;
    const ids = stops.map((s) => s.id);
    const res = await fetch("/api/research/run", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        sessionId: sid,
        product: list[0],
        facts,
        jurisdictionIds: ids.length > 0 ? ids : ["nyc"],
        asyncStream: false,
      }),
    });
    const json = (await res.json()) as { result?: ResearchRunResult };
    return json.result?.reports ?? [];
  };

  const handleStartNewGuide = () => {
    activeStreamAbortRef.current?.abort();
    activeStreamAbortRef.current = null;
    setBusyQuery(false);
    setUploadingFiles(false);
    setUploadedDocContext("");
    setCopilotTour(null);
    setFollowUps([]);
    setWalkStops([]);
    send({ type: "RESET_GUIDE" });
    syncUrlSession(null);
    if (overviewOpen) {
      requestVrStation("chat");
    } else {
      window.setTimeout(() => {
        const el =
          document.getElementById("panel-ask-input") ??
          document.getElementById("fullscreen-ask-input");
        if (el instanceof HTMLInputElement) el.focus();
      }, 120);
    }
    setGestureCue("New guide ready — ask about any product");
    window.setTimeout(() => setGestureCue(null), 2000);
  };

  const inferProductFromSavedText = (
    text: string,
    salesChannel: ProductSpec["salesChannel"]
  ): ProductSpec | null => {
    const q = text.toLowerCase();
    if (/\b(e-?bike|e-?bikes|electric bike|micromobility|scooter)\b/.test(q)) {
      return null;
    }
    if (
      /\b(gene\s*tech\w*|genomic\w*|biotech\w*|bio-?lab|crispr|laboratory|lab\s+supplies)\b/.test(
        q
      )
    ) {
      const name = /\bagricultur|\bfarm|\bseed|\bcrop/.test(q)
        ? "Agri-Biotech & Gene Lab Systems"
        : "Biotech & Gene Lab Equipment";
      return {
        id: `prod-custom-${name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`,
        name,
        type: "custom",
        isStandalone: true,
        salesChannel,
      };
    }
    if (
      /\b(agricultur\w*|farm(?:ing)?|agritech|agri-?tech|precision\s+farm\w*|harvest\w*|crop)\b/.test(
        q
      )
    ) {
      const name = /\bdrone/.test(q)
        ? "Agricultural Drones"
        : /\birrigation\b/.test(q)
        ? "Smart Irrigation Systems"
        : /\bharvester|solar/.test(q)
        ? "Solar-Electric Harvesters"
        : "Agricultural Machinery";
      return {
        id: `prod-custom-${name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`,
        name,
        type: "custom",
        isStandalone: true,
        salesChannel,
      };
    }
    if (/\b(silicon|chip|chips|semiconductor|gpu|processor|wafer)\b/.test(q)) {
      return {
        id: "prod-semiconductor",
        name: "AI / Compute Chip",
        type: "semiconductor",
        modelNumber: "CHIP-H200-ADV",
        isStandalone: true,
        salesChannel,
      };
    }
    return null;
  };

  const handleOpenSavedSession = async (s: ChatSession) => {
    activeStreamAbortRef.current?.abort();
    activeStreamAbortRef.current = null;
    setBusyQuery(false);

    const savedFacts = s.facts ?? DEFAULT_FACTS;
    const initialSavedProduct = s.selectedProduct ?? null;
    const titleFallback =
      !initialSavedProduct || initialSavedProduct.type === "ebike"
        ? inferProductFromSavedText(s.title, savedFacts.salesChannel)
        : null;
    const initialProducts = titleFallback
      ? [titleFallback]
      : initialSavedProduct
      ? [initialSavedProduct]
      : [];

    send({
      type: "OPEN_SESSION",
      sessionId: s.id,
      products: initialProducts,
      stops: normalizeSavedLocations(s.selectedLocations),
      facts: savedFacts,
      openChat: true,
    });
    syncUrlSession(s.id);

    const r = await fetch(`/api/sessions/${s.id}`);
    const data = (await r.json()) as { messages?: ChatMessage[] };
    const textMsgs = (data.messages ?? []).filter((m) => m.kind === "text");
    const lastAssistant = [...textMsgs]
      .reverse()
      .find((m) => m.role === "assistant");
    const lastUser = [...textMsgs].reverse().find((m) => m.role === "user");

    // If an older saved session still had starter E-bike or empty saved product while the user's question was about another product, sync it cleanly
    if (
      (!initialSavedProduct || initialSavedProduct.type === "ebike") &&
      !titleFallback &&
      lastUser?.content
    ) {
      const msgFallback = inferProductFromSavedText(
        lastUser.content,
        savedFacts.salesChannel
      );
      if (msgFallback) {
        send({ type: "SET_PRODUCTS", products: [msgFallback] });
      }
    }

    if (lastAssistant) {
      setFollowUps([
        {
          id: `loaded-${Date.now()}`,
          userText: lastUser?.content ?? s.title,
          kind: "llm",
          answer: lastAssistant.content,
          folded: false,
        },
      ]);
      send({ type: "OPEN_CHAT" });
    } else {
      setFollowUps([]);
    }
  };

  const handleDeleteSession = async (sessionId: string) => {
    await fetch(`/api/sessions/${sessionId}`, { method: "DELETE" });
    if (activeSessionId === sessionId) {
      handleStartNewGuide();
    }
    queryClient.invalidateQueries({ queryKey: ["sessions"] });
  };

  const handleCopyShareBrief = async () => {
    const latest = [...followUps].reverse().find((t) => t.answer);
    const routeLine = routeStops
      .map(
        (s) =>
          `${byId.get(s.id)?.name.split(",")[0] ?? s.id} (${ROLE_TAG[s.role].label})`
      )
      .join(" -> ");
    const brief = [
      `Spatial Research Brief — ${effectiveProducts.map((p) => p.name).join(", ")}`,
      `Route: ${routeLine}`,
      latest?.answer ? `\n${latest.answer}` : "",
      latest?.sources?.length
        ? `\nSources:\n${latest.sources.map((s) => `- ${s.title}: ${s.url}`).join("\n")}`
        : "",
    ]
      .filter(Boolean)
      .join("\n");
    try {
      await navigator.clipboard.writeText(brief);
      setShareCopied(true);
      window.setTimeout(() => setShareCopied(false), 2000);
    } catch {
      // Clipboard unavailable
    }
  };

  const handleAsk = async (
    kind: FollowUpKind,
    userText: string,
    overrideStops?: RouteStop[],
    overrideProducts?: ProductSpec[]
  ) => {
    if (busyQuery) return;
    activeStreamAbortRef.current?.abort();
    const controller = new AbortController();
    activeStreamAbortRef.current = controller;
    const mySeq = requestSeqRef.current + 1;
    send({ type: "START_RESEARCH" });

    setBusyQuery(true);
    lastPanelOpenAtRef.current = Date.now();
    if (overviewOpen) {
      requestVrStation("chat");
    } else {
      send({ type: "OPEN_CHAT" });
    }

    try {
      const targetStops = overrideStops ?? routeStops;
      const activeProds = overrideProducts ?? effectiveProducts;

      if (kind === "upcoming") {
        const reports = await fetchAssessments(targetStops, activeProds);
        if (controller.signal.aborted) return;
        setFollowUps((prev) => [
          ...prev.map((turn) => ({ ...turn, folded: true })),
          {
            id: `turn_${Date.now()}`,
            userText,
            kind: "upcoming",
            reports,
            folded: false,
          },
        ]);
        send({ type: "FINISH_RESEARCH", requestSeq: mySeq });
        scrollChatToBottom();
        return;
      }

      const sid = await ensureSessionId();
      if (controller.signal.aborted) return;
      const cachedReports =
        [...followUps].reverse().find((t) => t.reports?.length)?.reports ?? [];
      const historyPayload = followUps.flatMap((t) => {
        const out: Array<{ role: "user" | "assistant"; content: string }> = [
          { role: "user", content: t.userText },
        ];
        if (t.answer) out.push({ role: "assistant", content: t.answer });
        return out;
      });

      const turnId = `turn_${Date.now()}`;
      setFollowUps((prev) => [
        ...prev.map((turn) => ({ ...turn, folded: true })),
        {
          id: turnId,
          userText,
          kind: "llm",
          answer: "",
          streaming: true,
          folded: false,
        },
      ]);
      scrollChatToBottom();

      const res = await fetch("/api/chat/stream", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({
          sessionId: sid,
          question: userText,
          products: activeProds,
          routeStops: targetStops,
          facts,
          history: historyPayload,
          cachedReports,
          documentContext: uploadedDocContext || undefined,
          spatialState: {
            workspace,
            overviewOpen,
            hubOverrides,
          },
        }),
      });

      if (!res.ok || !res.body) {
        throw new Error("Stream unavailable");
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let sseBuffer = "";
      let streamedText = "";

      const applyCompletePayload = (json: {
        answer?: string;
        visual?: VisualBlock;
        roleStops?: VisualStopSummary[];
        sources?: Array<{ title: string; url: string }>;
        reports?: MarketAssessmentReport[];
        normalizedStops?: RouteStop[];
        stopsInferred?: boolean;
        productsInferred?: boolean;
        effectiveProducts?: ProductSpec[];
        choices?: A2UIChoiceCard[];
        uiActions?: {
          setStops?: RouteStop[];
          setProducts?: ProductSpec[];
          focusLocationId?: string | null;
          switchWorkspace?: SpatialWorkspace;
          openVrRoom?: boolean;
        };
      }) => {
        if (controller.signal.aborted) return;
        const nextStops =
          json.uiActions?.setStops ??
          (json.stopsInferred && json.normalizedStops
            ? json.normalizedStops
            : undefined);
        const nextProducts =
          json.uiActions?.setProducts ??
          (json.productsInferred && json.effectiveProducts
            ? json.effectiveProducts
            : undefined);
        const nextFocus = json.uiActions?.focusLocationId;
        const nextWorkspace = json.uiActions?.switchWorkspace;
        const nextVrRoom = json.uiActions?.openVrRoom;

        if (
          nextStops ||
          nextProducts ||
          nextFocus !== undefined ||
          nextWorkspace ||
          nextVrRoom !== undefined
        ) {
          send({
            type: "APPLY_CHAT_ACTIONS",
            requestSeq: mySeq,
            setStops: nextStops,
            setProducts: nextProducts,
            focusLocationId: nextFocus,
            switchWorkspace: nextWorkspace,
            openVrRoom: nextVrRoom,
          });
          if (overviewOpen) {
            // Keep chat suggestions in the active lab.
          } else if (nextVrRoom === true) {
            void navigate({ to: "/vr", search: (prev) => prev });
          } else if (nextWorkspace) {
            void navigate({
              to: spatialViewToPath(nextWorkspace, false),
              search: (prev) => prev,
            });
          }
        }
        send({ type: "FINISH_RESEARCH", requestSeq: mySeq });
        queryClient.invalidateQueries({ queryKey: ["sessions"] });

        setFollowUps((prev) =>
          prev.map((t) =>
            t.id === turnId
              ? {
                  ...t,
                  streaming: false,
                  answer:
                    json.answer ||
                    streamedText ||
                    "Could not reach the assistant right now. Try again in a moment.",
                  visual: json.visual,
                  choices: json.choices,
                  roleStops: json.roleStops,
                  sources: json.sources,
                  reports: json.reports,
                }
              : t
          )
        );
        scrollChatToBottom();
      };

      const processEventBlock = (block: string) => {
        if (controller.signal.aborted) return;
        const lines = block.split("\n");
        let evName = "message";
        let dataStr = "";
        for (const line of lines) {
          if (line.startsWith("event:")) evName = line.slice(6).trim();
          else if (line.startsWith("data:")) dataStr += line.slice(5).trim();
        }
        if (!dataStr) return;
        try {
          const payload = JSON.parse(dataStr);
          if (evName === "meta") {
            if (Array.isArray(payload.roleStops)) {
              setFollowUps((prev) =>
                prev.map((t) =>
                  t.id === turnId ? { ...t, roleStops: payload.roleStops } : t
                )
              );
            }
            const metaStops =
              payload.stopsInferred && Array.isArray(payload.normalizedStops)
                ? (payload.normalizedStops as RouteStop[])
                : undefined;
            const metaProducts =
              payload.productsInferred && Array.isArray(payload.effectiveProducts)
                ? (payload.effectiveProducts as ProductSpec[])
                : undefined;
            if (metaStops || metaProducts) {
              send({
                type: "APPLY_CHAT_ACTIONS",
                requestSeq: mySeq,
                setStops: metaStops,
                setProducts: metaProducts,
              });
            }
          } else if (evName === "delta" && typeof payload.delta === "string") {
            streamedText += payload.delta;
            const snapshot = streamedText;
            setFollowUps((prev) =>
              prev.map((t) =>
                t.id === turnId ? { ...t, answer: snapshot } : t
              )
            );
            // Calm reading: do NOT yank scroll on every token; show the Jump pill if content grows below
            const el = chatScrollRef.current;
            if (el) {
              setChatHasBelow(el.scrollHeight - el.scrollTop - el.clientHeight > 48);
            }
          } else if (evName === "complete") {
            applyCompletePayload(payload);
          }
        } catch {
          // Ignore partial SSE JSON chunks
        }
      };

      while (true) {
        const { done, value } = await reader.read();
        if (done || controller.signal.aborted) break;
        sseBuffer += decoder.decode(value, { stream: true });
        const parts = sseBuffer.split("\n\n");
        sseBuffer = parts.pop() ?? "";
        for (const part of parts) {
          if (part.trim()) processEventBlock(part);
        }
      }
      if (!controller.signal.aborted && sseBuffer.trim()) {
        processEventBlock(sseBuffer);
      }

      if (!controller.signal.aborted) {
        send({ type: "FINISH_RESEARCH", requestSeq: mySeq });
        setFollowUps((prev) =>
          prev.map((t) => (t.id === turnId && t.streaming ? { ...t, streaming: false } : t))
        );
      }
    } catch (err) {
      if ((err as { name?: string })?.name !== "AbortError") {
        send({ type: "FINISH_RESEARCH", requestSeq: mySeq });
      }
    } finally {
      if (activeStreamAbortRef.current === controller) {
        activeStreamAbortRef.current = null;
        setBusyQuery(false);
      }
    }
  };

  const applyCopilotTourStep = (step: CopilotTourStep) => {
    if (overviewOpen) {
      requestVrStation(step.station);
    } else {
      goToWorkspace(step.workspace);
    }
  };

  const buildActiveCopilotSteps = (): CopilotTourStep[] => {
    const prod = activeProductName ?? "your product";
    const rLabel = routeStops.length > 0 ? routeTriggerLabel : "Global route";
    return [
      {
        id: "live-blueprint",
        station: "blueprint",
        workspace: "blueprint",
        title: `1. 3D Blueprint · ${prod}`,
        narration: `Inspect every major component of ${prod} in 3D, click any part to see its duties and lead time, or swap its sourcing hub live.`,
      },
      {
        id: "live-globe",
        station: "globe",
        workspace: "globe",
        title: `2. Global Route · ${rLabel}`,
        narration: `Follow how ${prod} moves across ${rLabel}. Click any country marker to inspect local customs, safety, and trade rules.`,
      },
      {
        id: "live-multichain",
        station: "multichain",
        workspace: "graph",
        title: "3. Multi-Tier Supply Chain",
        narration:
          "Trace raw materials, sub-assemblies, manufacturing hubs, and destination markets together across all five tiers.",
      },
      {
        id: "live-analytics",
        station: "analytics",
        workspace: "analytics",
        title: "4. Risks & Compliance",
        narration:
          "Review active rules, safety recalls, and upcoming regulatory changes scoped directly to your route.",
      },
    ];
  };

  const startCopilotTour = (customSteps?: CopilotTourStep[]) => {
    const steps =
      customSteps && customSteps.length > 0
        ? customSteps
        : buildActiveCopilotSteps();
    setCopilotTour({ steps, index: 0, playing: true });
    applyCopilotTourStep(steps[0]);
  };

  const stepCopilotTour = (delta: number) => {
    setCopilotTour((prev) => {
      if (!prev) return null;
      const nextIdx = prev.index + delta;
      if (nextIdx < 0 || nextIdx >= prev.steps.length) return null;
      applyCopilotTourStep(prev.steps[nextIdx]);
      return { ...prev, index: nextIdx };
    });
  };

  useEffect(() => {
    if (!copilotTour || !copilotTour.playing) return;
    const timer = window.setTimeout(() => {
      setCopilotTour((prev) => {
        if (!prev || !prev.playing) return prev;
        const nextIdx = prev.index + 1;
        if (nextIdx >= prev.steps.length) {
          return { ...prev, playing: false };
        }
        applyCopilotTourStep(prev.steps[nextIdx]);
        return { ...prev, index: nextIdx };
      });
    }, 6500);
    return () => window.clearTimeout(timer);
  }, [copilotTour?.index, copilotTour?.playing, copilotTour?.steps.length, overviewOpen]);

  // Instant yield: if user presses Escape during a guided tour, exit cleanly
  useEffect(() => {
    if (!copilotTour) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setCopilotTour(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [copilotTour !== null]);

  const handleUploadProjectFiles = async (files: File[], note?: string) => {
    if (files.length === 0 || busyQuery || uploadingFiles) return;
    activeStreamAbortRef.current?.abort();
    activeStreamAbortRef.current = null;
    const mySeq = requestSeqRef.current + 1;
    send({ type: "START_RESEARCH" });
    setUploadingFiles(true);
    setBusyQuery(true);
    lastPanelOpenAtRef.current = Date.now();
    if (overviewOpen) {
      requestVrStation("chat");
    } else {
      send({ type: "OPEN_CHAT" });
    }

    const fileLabel =
      files.length === 1
        ? files[0].name
        : `${files[0].name} + ${files.length - 1} more`;
    const userText = note
      ? `Uploaded ${fileLabel} — ${note}`
      : `Uploaded ${fileLabel}`;
    const turnId = `upload_${Date.now()}`;

    setFollowUps((prev) => [
      ...prev.map((t) => ({ ...t, folded: true })),
      {
        id: turnId,
        userText,
        kind: "llm",
        answer: "",
        streaming: true,
        folded: false,
      },
    ]);
    scrollChatToBottom();

    try {
      const sid = await ensureSessionId();
      const formData = new FormData();
      formData.append("sessionId", sid);
      if (note) formData.append("note", note);
      formData.append("facts", JSON.stringify(facts));
      for (const f of files) {
        formData.append("files", f, f.name);
      }

      const res = await fetch("/api/projects/ingest", {
        method: "POST",
        body: formData,
      });
      if (!res.ok) {
        const errJson = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(errJson.error || "Could not read those uploaded files.");
      }

      const data = (await res.json()) as ProjectIngestResult;
      if (data.documentContext) {
        setUploadedDocContext((prev) =>
          prev
            ? `${prev}\n\n${data.documentContext}`.slice(-12_000)
            : data.documentContext
        );
      }

      const nextProducts = data.productSpec ? [data.productSpec] : undefined;
      const nextStops = data.routeStops.length > 0 ? data.routeStops : undefined;
      if (nextProducts || nextStops) {
        send({
          type: "APPLY_CHAT_ACTIONS",
          requestSeq: mySeq,
          setProducts: nextProducts,
          setStops: nextStops,
        });
      }
      send({ type: "FINISH_RESEARCH", requestSeq: mySeq });
      queryClient.invalidateQueries({ queryKey: ["sessions"] });

      setFollowUps((prev) =>
        prev.map((t) =>
          t.id === turnId
            ? {
                ...t,
                streaming: false,
                answer: data.summaryMarkdown,
                uploadedFiles: data.filesProcessed,
                tourSteps: data.tourSteps,
              }
            : t
        )
      );
      setGestureCue(`Read ${data.filesProcessed.length} file${data.filesProcessed.length === 1 ? "" : "s"} → ${data.projectTitle}`);
      window.setTimeout(() => setGestureCue(null), 2600);
      scrollChatToBottom();
    } catch (err) {
      send({ type: "FINISH_RESEARCH", requestSeq: mySeq });
      setFollowUps((prev) =>
        prev.map((t) =>
          t.id === turnId
            ? {
                ...t,
                streaming: false,
                answer:
                  err instanceof Error
                    ? err.message
                    : "Could not read those uploaded files. Try a PDF, photo, CSV, or ZIP archive.",
              }
            : t
        )
      );
    } finally {
      setUploadingFiles(false);
      setBusyQuery(false);
    }
  };

  const handleSubmitAsk = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = askInput.trim();
    if (!q || busyQuery) return;
    setAskInput("");
    await handleAsk("llm", q);
  };

  const handleSuggestAlternatives = async (turnId: string) => {
    const targetTurn = followUps.find((t) => t.id === turnId);
    if (!targetTurn || targetTurn.alternativesLoading) return;

    setFollowUps((prev) =>
      prev.map((t) =>
        t.id === turnId
          ? { ...t, alternativesLoading: true, alternativesError: undefined }
          : t
      )
    );

    try {
      const sid = await ensureSessionId();
      const res = await fetch("/api/chat/alternatives", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sessionId: sid,
          products: effectiveProducts,
          routeStops,
          facts,
          question: targetTurn.userText,
          lastAnswer: targetTurn.answer ?? "",
        }),
      });
      const json = (await res.json()) as Record<string, unknown>;
      if (!res.ok) throw new Error(String(json.error ?? "Unavailable"));
      const parsed = normalizeAlternativesResponse(json);
      setFollowUps((prev) =>
        prev.map((t) =>
          t.id === turnId
            ? { ...t, alternativesLoading: false, alternatives: parsed }
            : t
        )
      );
      scrollChatToBottom();
    } catch {
      setFollowUps((prev) =>
        prev.map((t) =>
          t.id === turnId
            ? {
                ...t,
                alternativesLoading: false,
                alternativesError: "Could not load alternatives right now.",
              }
            : t
        )
      );
    }
  };

  const handleStartWalk = async () => {
    if (walkLoading || routeStops.length === 0) return;
    setWalkLoading(true);
    // Immediately switch to the 3D Globe so you watch the route prepare and fly stop-by-stop
    goToWorkspace("globe");
    send({ type: "CLOSE_PANEL" });
    send({ type: "FOCUS_LOCATION", locationId: routeStops[0]?.id ?? null });
    try {
      const res = await fetch("/api/graph-walk/script", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          products: effectiveProducts,
          routeStops,
          facts,
        }),
      });
      const json = (await res.json()) as
        | GraphWalkStopItem[]
        | { stops?: GraphWalkStopItem[]; script?: { stops?: GraphWalkStopItem[] } };

      const rawStops = Array.isArray(json)
        ? json
        : Array.isArray(json?.stops)
        ? json.stops
        : Array.isArray(json?.script?.stops)
        ? json.script.stops
        : [];

      if (rawStops.length > 0) {
        setWalkStops(rawStops);
        send({ type: "START_WALK", firstStopId: rawStops[0].id });
      }
    } finally {
      setWalkLoading(false);
    }
  };

  const handlePauseAndReadFull = () => {
    const stop = walkStops[walkIndex];
    if (!stop) {
      send({ type: "STOP_WALK" });
      return;
    }
    send({ type: "PAUSE_WALK_TO_CHAT", stopId: stop.id });
    setFollowUps((prev) => {
      const existing = prev.find((t) => t.walkStopId === stop.id);
      if (existing) {
        return prev.map((t) =>
          t.id === existing.id
            ? { ...t, folded: false }
            : { ...t, folded: true }
        );
      }
      return [
        ...prev.map((t) => ({ ...t, folded: true })),
        {
          id: `walk_${stop.id}_${Date.now()}`,
          userText: `${stop.name} (${stop.roleLabel})`,
          kind: "llm" as const,
          answer: stop.fullMarkdown || stop.spokenScript,
          sources: stop.sources,
          walkStopId: stop.id,
          folded: false,
        },
      ];
    });
    scrollChatToBottom();
  };

  const handleAdoptRoute = async (stops: RouteStop[]) => {
    send({ type: "ADOPT_ROUTE", stops });
    if (activeSessionId) {
      await syncSessionPatch(activeSessionId, {
        selectedLocations: stops.map((s) => s.id),
      });
    }
  };

  const handleAskInLocation = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = locationQuestion.trim();
    if (!q || !selectedLoc || busyQuery) return;
    setLocationQuestion("");
    await handleAsk("llm", `${selectedLoc.name.split(",")[0]}: ${q}`);
  };

  const primaryType = effectiveProducts[0]?.type ?? null;
  const inRoute = selectedLoc
    ? routeStops.some((s) => s.id === selectedLoc.id)
    : false;
  const selectedRouteIndex = selectedLoc
    ? routeStops.findIndex((s) => s.id === selectedLoc.id)
    : -1;

  const handleOverridePartHub = (partId: string, hubId: string) => {
    const ov = buildHubOverride(hubId);
    send({ type: "OVERRIDE_PART_HUB", partId, override: ov });
  };

  const handleDropHubOnRoute = (hubId: string, role: RouteStopRole) => {
    send({ type: "UPSERT_STOP_WITH_ROLE", id: hubId, role });
    const name = byId.get(hubId)?.name.split(",")[0] ?? hubId.toUpperCase();
    setGestureCue(`${name} → ${ROLE_TAG[role].label}`);
    window.setTimeout(() => setGestureCue(null), 1600);
  };

  const handleToggleGyro = () => {
    if (!gyro.enabled && gyro.hardwareSupported) {
      void gyro.requestHardwarePermission();
      return;
    }
    gyro.setEnabled((v) => !v);
  };

  const cockpitStats = useMemo(() => {
    const comps = hasProduct ? supplyChainQuery.data?.components ?? [] : [];
    const matCount = comps.reduce(
      (sum, c) => sum + Math.min(2, c.rawMaterials.length),
      0
    );
    const latest = followUps[followUps.length - 1];
    return {
      productName: hasProduct
        ? supplyChainQuery.data?.productCategory || activeProductName || "Product"
        : "New guide",
      routeLabel: routeTriggerLabel,
      stopCount: routeStops.length,
      partCount: comps.length,
      nodeCount: hasProduct
        ? 1 + comps.length + matCount + routeStops.length
        : routeStops.length,
      activeRules: complianceAnalyticsQuery.data?.totals.activeRules ?? 0,
      liveRecalls: complianceAnalyticsQuery.data?.totals.incidents ?? 0,
      upcomingCount: complianceAnalyticsQuery.data?.totals.upcoming ?? 0,
      latestChatLine:
        latest?.userText || "Ask about a product, material or trade route",
    };
  }, [
    hasProduct,
    activeProductName,
    supplyChainQuery.data,
    routeTriggerLabel,
    routeStops.length,
    complianceAnalyticsQuery.data,
    followUps,
  ]);

  const leftOccupied = activePanel !== "none" && !isCompact && panelSide === "left";
  const rightOccupied = activePanel !== "none" && !isCompact && panelSide === "right";

  const vrLiveData: VRLiveDashboardData = useMemo(
    () => ({
      productPicker,
      productName: cockpitStats.productName,
      hasProduct,
      routeLabel: routeTriggerLabel,
      routeStops,
      byId,
      metricsById,
      supplyChain: hasProduct ? supplyChainQuery.data ?? null : null,
      supplyChainLoading:
        hasProduct && (supplyChainQuery.isLoading || supplyChainQuery.isFetching),
      hubOverrides,
      analytics: complianceAnalyticsQuery.data ?? null,
      sessions,
      activeSessionId,
      followUps: followUps.map((t) => ({
        id: t.id,
        userText: t.userText,
        answer: t.answer,
        streaming: t.streaming,
        choices: t.choices,
        sources: t.sources,
        uploadedFiles: t.uploadedFiles,
        tourSteps: t.tourSteps,
      })),
      busyQuery,
      uploadingFiles,
    }),
    [
      productPicker,
      cockpitStats.productName,
      hasProduct,
      routeTriggerLabel,
      routeStops,
      byId,
      metricsById,
      supplyChainQuery.data,
      supplyChainQuery.isLoading,
      supplyChainQuery.isFetching,
      hubOverrides,
      complianceAnalyticsQuery.data,
      sessions,
      activeSessionId,
      followUps,
      busyQuery,
      uploadingFiles,
    ]
  );

  const vrCallbacks: VRLiveDashboardCallbacks = {
    onEnterFullScreen: (ws, graphMode) => {
      if (ws === "graph" && graphMode) {
        setGraphViewRequest((prev) => ({
          mode: graphMode,
          seq: (prev?.seq ?? 0) + 1,
        }));
      }
      goToWorkspace(ws);
    },
    onEnterFocusPanel: (panel) => {
      setVrOverview(false);
      if (panel === "chat") {
        send({ type: "OPEN_CHAT", fullscreen: true });
      } else {
        setProjectsFullscreenDefault(true);
        if (activePanel !== "projects") {
          send({ type: "TOGGLE_PANEL", panel: "projects" });
        }
      }
    },
    onAskQuestion: (q) => handleAsk("llm", q),
    onUploadFiles: (files, note) => void handleUploadProjectFiles(files, note),
    onStartCopilotTour: (steps) => startCopilotTour(steps),
    onLoadChoiceInBlueprint: (choice) => {
      const nextProd: ProductSpec = {
        id: `choice-${choice.productName
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, "-")}`,
        name: choice.productName,
        type: "custom",
        isStandalone: true,
        salesChannel: facts.salesChannel,
      };
      send({ type: "SET_PRODUCTS", products: [nextProd] });
      setGestureCue(`Blueprint → ${choice.productName}`);
      window.setTimeout(() => setGestureCue(null), 2000);
    },
    onDeepDiveChoice: (choice) => {
      const nextProd: ProductSpec = {
        id: `prod-custom-${choice.productName
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, "-")}`,
        name: choice.productName,
        type: "custom",
        isStandalone: true,
        salesChannel: facts.salesChannel,
      };
      send({ type: "SET_PRODUCTS", products: [nextProd] });
      handleAsk(
        "llm",
        `Break down the component sourcing hubs, tariffs, and import/export regulations for ${choice.productName} across my route`,
        undefined,
        [nextProd]
      );
    },
    onCycleStopRole: (idx) => send({ type: "CYCLE_ROLE", index: idx }),
    onRemoveStop: (idx) => send({ type: "REMOVE_STOP", index: idx }),
    onAddHubWithRole: (hubId, role) => handleDropHubOnRoute(hubId, role),
    onResetPartHub: (partId) => send({type:"CLEAR_PART_HUB",partId}),
    onOverridePartHub: (partId, hubId) => handleOverridePartHub(partId, hubId),
    onOpenSession: (id) => {
      const found = sessions.find((s) => s.id === id);
      if (found) void handleOpenSavedSession(found);
    },
    onDeleteSession: (id) => {
      void handleDeleteSession(id);
    },
    onStartNewGuide: () => {
      handleStartNewGuide();
    },
    onFocusStation: (id) => requestVrStation(id),
  };

  return (
    <SpatialCockpit
      workspace={workspace}
      overviewOpen={overviewOpen}
      vrFocusRequest={vrFocusRequest}
      chatOpen={activePanel === "chat"}
      leftOccupied={leftOccupied}
      rightOccupied={rightOccupied}
      isCompact={isCompact}
      gyroRootRef={gyro.rootRef}
      requestMotion={gyro.requestHardwarePermission}
      gyroRef={gyro.gyroRef}
      gyroEnabled={gyro.enabled}
      gestureCue={
        activeDragHub
          ? `Drop ${activeDragHub.name} onto a part or zone`
          : gestureCue
      }
      stats={cockpitStats}
      vrLiveData={vrLiveData}
      vrCallbacks={vrCallbacks}
      onSwitchWorkspace={(ws) => goToWorkspace(ws)}
      onOpenChat={() => send({ type: "OPEN_CHAT" })}
      onSetOverview={(open) => setVrOverview(open)}
      onEmitCue={setGestureCue}
      stage={
        <>
          {/* =====================================================================
              UNIFIED 3D WORKSPACES (Only Active Center Runs Live 60fps)
             ===================================================================== */}
          {workspace === "globe" && (
            <GlobeCanvas
              atlas={atlas}
              routeStops={routeStops}
              previewStops={previewStops}
              focusLocationId={focusLocationId}
              metricsById={metricsById}
              shift={globeShift}
              paused={overviewOpen || chatFullscreen}
              gyroRef={gyro.gyroRef}
              gyroEnabled={gyro.enabled}
              onToggleGyro={handleToggleGyro}
              activeDragHub={activeDragHub}
              onDropHubWithRole={handleDropHubOnRoute}
              onSelectLocation={(loc) => {
                lastPanelOpenAtRef.current = Date.now();
                send({ type: "SELECT_LOCATION", locationId: loc.id });
              }}
            />
          )}

          {workspace === "blueprint" && (
            <BlueprintWorkspace
              key={focusProduct ?? category}
              productPicker={productPicker}
              onOpenResearch={() => send({ type: "OPEN_CHAT" })}
              supplyChain={hasProduct ? supplyChainQuery.data ?? null : null}
              loading={hasProduct && supplyChainQuery.isFetching && !supplyChainQuery.data}
              isCompact={isCompact}
              paused={overviewOpen || chatFullscreen}
              gyroRef={gyro.gyroRef}
              gyroEnabled={gyro.enabled}
              activeDragHub={activeDragHub}
              hubOverrides={hubOverrides}
              onOverridePartHub={handleOverridePartHub}
              externalPanelOpen={activePanel !== "none" && !chatFullscreen}
              externalPanelSide={panelSide}
              onLocateOrigin={(id) => locateOnGlobe(id)}
              onPreviewAlternateOrigin={(altOriginId) => {
                const nonOriginStops = routeStops.filter(
                  (s) => s.role !== "origin" && s.id !== altOriginId
                );
                const nextStops: RouteStop[] = [
                  { id: altOriginId, role: "origin" },
                  ...(nonOriginStops.length > 0
                    ? nonOriginStops
                    : [{ id: "nyc", role: "sell" as const }]),
                ];
                send({ type: "SET_PREVIEW_ROUTE", stops: nextStops });
                if (pathname !== "/") {
                  void navigate({ to: "/", search: (prev) => prev });
                }
              }}
              onAskAboutPart={(q) => handleAsk("llm", q)}
            />
          )}

          {workspace === "graph" && (
            <GraphWorkspace
              loading={supplyChainQuery.isFetching && !supplyChainQuery.data}
              productPicker={productPicker}
              onOpenResearch={() => send({ type: "OPEN_CHAT" })}
              supplyChain={hasProduct ? supplyChainQuery.data ?? null : null}
              routeStops={routeStops}
              previewStops={previewStops}
              byId={byId}
              metricsById={metricsById}
              isCompact={isCompact}
              paused={overviewOpen || chatFullscreen}
              gyroRef={gyro.gyroRef}
              gyroEnabled={gyro.enabled}
              activeDragHub={activeDragHub}
              hubOverrides={hubOverrides}
              onOverridePartHub={handleOverridePartHub}
              onDropHubOnRoute={handleDropHubOnRoute}
              externalPanelOpen={activePanel !== "none" && !chatFullscreen}
              externalPanelSide={panelSide}
              preferredViewMode={graphViewRequest}
              onLocateOrigin={(id) => locateOnGlobe(id)}
              onAskAboutNode={(q) => handleAsk("llm", q)}
            />
          )}

          {workspace === "analytics" && (
            <AnalyticsWorkspace
              analytics={complianceAnalyticsQuery.data ?? null}
              supplyChain={hasProduct ? supplyChainQuery.data ?? null : null}
              locations={locationMetrics}
              activeProducts={effectiveProducts}
              routeStops={routeStops}
              activeTopicLabel={cockpitStats.productName}
              selectedDomain={urlScoreDomain}
              onSelectDomain={setUrlScoreDomain}
              onOpenApiPanel={() => send({ type: "TOGGLE_PANEL", panel: "api" })}
              onLocateOrigin={(id) => locateOnGlobe(id)}
              onAskRule={(q) => handleAsk("llm", q)}
            />
          )}

          {/* Live Draggable Country Hub Dock (Hover-Expandable, Drag Onto Parts/Nodes/Globe) */}
          {!overviewOpen &&
            !chatFullscreen &&
            !walkActive &&
            !walkLoading &&
            (workspace === "blueprint" ||
              workspace === "graph" ||
              (workspace === "globe" && activePanel === "none")) && (
              <LiveHubDock
                activeDragHub={activeDragHub}
                onStartHubDrag={setActiveDragHub}
                onEndHubDrag={() => setActiveDragHub(null)}
                onQuickPickHub={(hub) => {
                  if (workspace === "globe") {
                    handleDropHubOnRoute(hub.id, "origin");
                  } else {
                    const firstPart = supplyChainQuery.data?.components?.[0];
                    if (firstPart) {
                      handleOverridePartHub(firstPart.id, hub.id);
                      setGestureCue(
                        `${firstPart.component} → ${hub.name} (~${hub.tariffPct}%)`
                      );
                      window.setTimeout(() => setGestureCue(null), 1800);
                    }
                  }
                }}
                bottomOffsetClass={
                  workspace === "globe" ? "bottom-[72px]" : "bottom-3"
                }
              />
            )}
        </>
      }
    >

      {overviewOpen && (
        <HandDesk
          data={vrLiveData}
          page="vr"
          open={(target) => {
            if (target === "vr") setVrOverview(true);
            else if (overviewOpen) requestVrStation(target);
            else if (target === "chat") send({ type: "OPEN_CHAT" });
            else goToWorkspace(target);
          }}
          ask={(question) => void handleAsk("llm", question)}
        />
      )}
      {/* =====================================================================
          UNIFIED DARK SPATIAL TOP COMMAND BAR + VIRTUAL DESKTOP SWITCHER
         ===================================================================== */}
      {!chatFullscreen && !overviewOpen && (
        <header
          ref={topBarRef}
          className="workspace-bar fixed top-0 inset-x-0 h-[54px] z-[75] spatial-glass border-x-0 border-t-0 px-3 flex items-center justify-between gap-2"
        >
          {/* Left: Projects + Active Research Context Pill & Route */}
          <div className="flex items-center gap-1.5 min-w-0">
            <button
              type="button"
              aria-label="Projects" title="Projects & Examples"
              aria-pressed={!overviewOpen && activePanel === "projects"}
              onClick={() => {
                if (overviewOpen) {
                  requestVrStation("projects");
                } else {
                  setProjectsFullscreenDefault(false);
                  send({ type: "TOGGLE_PANEL", panel: "projects" });
                }
              }}
              className={`h-9 px-2 sm:px-2.5 rounded-[8px] border text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors shrink-0 ${
                activePanel === "projects"
                  ? "border-[#00F59B]/60 bg-[#00F59B]/15 text-[#00F59B]"
                  : "border-[#94C5E8]/20 bg-[#0D1924]/80 text-[#EBF4FA] hover:border-[#38BDF8]/50"
              }`}
            >
              <FolderOpen size={14} />
              <span className="hidden xl:inline">Projects</span>
            </button>

            {(hasProduct || routeStops.length > 0) ? (
              <div className="hidden sm:flex items-center h-9 rounded-[8px] border border-[#00F59B]/35 bg-[#071822]/90 overflow-hidden min-w-0 max-w-[180px] md:max-w-[260px] lg:max-w-[330px]">
                {hasProduct && (
                  <button
                    type="button"
                    title={`Active research: ${cockpitStats.productName}`}
                    onClick={() => send({ type: "OPEN_CHAT" })}
                    className="h-full px-2.5 text-xs font-semibold text-[#00F59B] hover:bg-[#00F59B]/10 truncate cursor-pointer min-w-0 max-w-[120px] md:max-w-[175px]"
                  >
                    {cockpitStats.productName}
                  </button>
                )}
                {hasProduct && routeStops.length > 0 && (
                  <span className="h-4 w-px bg-[#94C5E8]/20 shrink-0" />
                )}
                <button
                  type="button"
                  aria-label={`Edit route · ${routeTriggerLabel}`}
                  title="Edit active route"
                  aria-expanded={overlay === "route"}
                  onClick={() => send({ type: "TOGGLE_OVERLAY", overlay: "route" })}
                  className={`h-full px-2 text-xs font-semibold flex items-center gap-1 cursor-pointer transition-colors min-w-0 shrink-0 ${
                    overlay === "route"
                      ? "bg-[#00F59B]/15 text-[#00F59B]"
                      : "text-[#BAE6FD] hover:text-[#EBF4FA]"
                  }`}
                >
                  <span className="truncate font-mono-code text-[11px]">
                    {routeStops.length ? routeTriggerLabel : "Add route"}
                  </span>
                  <ChevronDown size={12} className="shrink-0" />
                </button>
              </div>
            ) : (
              <button
                type="button"
                aria-label="Edit route · No route" title="Add route"
                aria-expanded={overlay === "route"}
                onClick={() => send({ type: "TOGGLE_OVERLAY", overlay: "route" })}
                className={`h-9 px-2 rounded-[8px] border text-xs font-semibold hidden sm:flex items-center gap-1 cursor-pointer transition-colors min-w-0 max-w-[125px] ${
                  overlay === "route"
                    ? "border-[#00F59B]/60 bg-[#00F59B]/15 text-[#00F59B]"
                    : "border-[#94C5E8]/20 bg-[#0D1924]/80 text-[#EBF4FA] hover:border-[#38BDF8]/50"
                }`}
              >
                <span className="truncate font-mono-code text-[11px]">Add route</span>
                <ChevronDown size={13} className="shrink-0" />
              </button>
            )}
          </div>

          {/* Center: Spatial VR Room Switcher + Overview Toggle */}
          <nav
            aria-label="Virtual workspaces"
            className="flex items-center gap-1 rounded-[9px] border border-[#94C5E8]/18 bg-[#04080B]/75 p-1 shrink-0"
          >
            {WORKSPACE_TABS.map((tab) => {
              const Icon = tab.icon;
              const active = !overviewOpen && workspace === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  data-hand-page={tab.id}
                  aria-label={tab.label}
                  title={overviewOpen ? `Focus ${tab.label}` : tab.label}
                  aria-pressed={active}
                  onClick={() => {
                    if (overviewOpen) {
                      requestVrStation(tab.id);
                    } else {
                      goToWorkspace(tab.id);
                    }
                  }}
                  className={`h-8 px-2 sm:px-2.5 lg:px-3 rounded-[7px] text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap ${
                    active
                      ? "bg-[#00F59B]/16 text-[#00F59B] border border-[#00F59B]/45"
                      : "text-[#90A8BC] hover:text-[#EBF4FA] border border-transparent"
                  }`}
                >
                  <Icon size={16} />
                  <span className="hidden sm:inline">{tab.label}</span>
                </button>
              );
            })}
            <span className="h-4 w-px bg-[#94C5E8]/18 mx-0.5" />
            <button
              type="button"
              data-hand-page="vr"
              aria-label={overviewOpen ? "Exit 360° VR" : "Enter 360° VR"}
              title={overviewOpen ? "Exit 360° VR" : "Enter 360° VR"}
              aria-pressed={overviewOpen}
              onClick={() => setVrOverview(!overviewOpen)}
              className={`h-8 px-2 rounded-[7px] text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap ${
                overviewOpen
                  ? "bg-[#38BDF8]/18 text-[#7DD3FC] border border-[#38BDF8]/55"
                  : "text-[#90A8BC] hover:text-[#EBF4FA] border border-transparent"
              }`}
            >
              <Glasses size={17} />
              <span className="hidden sm:inline">{overviewOpen ? "Exit VR" : "360° VR"}</span>
            </button>
          </nav>

          {/* Right: Gyro + Authoritative Chat + Walk + Share */}
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              aria-label={gyro.enabled ? "Disable VR gyroscope" : "Enable VR gyroscope"}
              title={gyro.enabled ? "Disable gyroscope" : "Enable gyroscope"}
              aria-pressed={gyro.enabled}
              onClick={handleToggleGyro}
              className={`h-9 w-9 rounded-[8px] border hidden md:flex items-center justify-center cursor-pointer transition-colors ${
                gyro.enabled
                  ? "border-[#00F59B]/45 bg-[#00F59B]/12 text-[#00F59B]"
                  : "border-[#94C5E8]/20 bg-[#0D1924]/80 text-[#90A8BC] hover:text-[#EBF4FA]"
              }`}
            >
              <Orbit size={14} />
            </button>

            <button
              type="button"
              aria-label="Inspect /v1 API and MCP"
              title="Inspect /v1 Open Risk API & MCP"
              aria-pressed={!overviewOpen && activePanel === "api"}
              onClick={() => send({ type: "TOGGLE_PANEL", panel: "api" })}
              className={`h-9 px-2.5 rounded-[8px] border font-mono-code text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors ${
                activePanel === "api"
                  ? "border-[#00F59B] bg-[#00F59B]/18 text-[#00F59B]"
                  : "border-[#94C5E8]/20 bg-[#0D1924]/80 text-[#EBF4FA] hover:border-[#38BDF8]/50"
              }`}
            >
              <Terminal size={14} className="text-[#00F59B]" />
              <span className="hidden md:inline">/v1 API</span>
            </button>

            <button
              type="button"
              aria-label="Research chat" title="Research chat"
              aria-pressed={!overviewOpen && activePanel === "chat"}
              onClick={() => {
                if (overviewOpen) {
                  requestVrStation("chat");
                } else {
                  send({ type: "TOGGLE_PANEL", panel: "chat" });
                }
              }}
              className={`h-9 px-2.5 lg:px-3 rounded-[8px] border text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors ${
                activePanel === "chat"
                  ? "border-[#00F59B] bg-[#00F59B]/18 text-[#00F59B]"
                  : "border-[#94C5E8]/20 bg-[#0D1924]/80 text-[#EBF4FA] hover:border-[#00F59B]/45"
              }`}
            >
              <MessageSquare size={14} />
              <span className="hidden lg:inline">Chat</span>
            </button>

            <button
              type="button"
              disabled={walkLoading}
              onClick={handleStartWalk}
              className="h-9 px-2.5 rounded-[8px] border border-[#94C5E8]/20 bg-[#0D1924]/80 text-[#EBF4FA] hover:border-[#38BDF8]/50 text-xs font-semibold hidden lg:flex items-center gap-1.5 cursor-pointer transition-colors"
            >
              <Play size={13} className="text-[#38BDF8]" />
              <span>{walkLoading ? "Loading" : "Walk"}</span>
            </button>

            <button
              type="button"
              aria-label="Share brief" title={shareCopied ? "Copied" : "Copy brief"}
              onClick={handleCopyShareBrief}
              className="h-9 w-9 rounded-[8px] border border-[#94C5E8]/20 bg-[#0D1924]/80 text-[#EBF4FA] hover:border-[#38BDF8]/50 hidden sm:flex items-center justify-center cursor-pointer transition-colors"
            >
              {shareCopied ? (
                <Check size={14} className="text-[#00F59B]" />
              ) : (
                <Share2 size={14} className="text-[#38BDF8]" />
              )}
            </button>
          </div>

          {/* Route Popover */}
          {overlay === "route" && (
            <div className="absolute left-3 top-[58px] w-[390px] max-w-[calc(100vw-24px)] max-h-[70vh] overflow-y-auto rounded-[10px] spatial-glass p-3 grid gap-3 shadow-2xl fade-slide-in">
              <div className="grid gap-1.5">
                {routeStops.map((stop, idx) => {
                  const loc = byId.get(stop.id);
                  const name = loc?.name.split(",")[0] ?? stop.id;
                  const roleMeta = ROLE_TAG[stop.role];
                  return (
                    <div
                      key={`${stop.id}-${idx}`}
                      draggable
                      onDragStart={(e) => {
                        setDragRouteIdx(idx);
                        e.dataTransfer.effectAllowed = "move";
                      }}
                      onDragOver={(e) => {
                        e.preventDefault();
                        e.dataTransfer.dropEffect = "move";
                      }}
                      onDrop={(e) => {
                        e.preventDefault();
                        if (dragRouteIdx !== null && dragRouteIdx !== idx) {
                          send({
                            type: "REORDER_STOP",
                            fromIndex: dragRouteIdx,
                            toIndex: idx,
                          });
                        }
                        setDragRouteIdx(null);
                      }}
                      onDragEnd={() => setDragRouteIdx(null)}
                      className={`flex items-center justify-between gap-2 rounded-[8px] border px-2.5 py-1.5 transition-colors cursor-grab active:cursor-grabbing ${
                        dragRouteIdx === idx
                          ? "border-[#00F59B]/65 bg-[#00F59B]/12"
                          : "border-[#94C5E8]/15 bg-[#0D1924]/75"
                      }`}
                    >
                      <GripVertical
                        size={13}
                        className="text-[#7C8E9E] shrink-0"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          if (loc) send({ type: "LOCATE_ON_GLOBE", locationId: loc.id });
                        }}
                        className="text-xs font-semibold text-[#EBF4FA] truncate hover:text-[#00F59B] cursor-pointer text-left flex-1"
                      >
                        {name}
                      </button>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => send({ type: "CYCLE_ROLE", index: idx })}
                          aria-label={`Change role for ${name}`}
                          className={`px-2 py-1 rounded-[6px] border text-[11px] font-semibold cursor-pointer ${roleMeta.cls}`}
                        >
                          {roleMeta.label}
                        </button>
                        {routeStops.length > 1 && (
                          <button
                            type="button"
                            aria-label={`Remove ${name}`}
                            onClick={() =>
                              send({ type: "REMOVE_STOP", index: idx })
                            }
                            className="h-7 w-7 rounded-[6px] border border-[#94C5E8]/18 bg-[#081118] text-[#90A8BC] hover:text-[#EBF4FA] flex items-center justify-center cursor-pointer"
                          >
                            <X size={12} />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="grid gap-1.5 pt-2 border-t border-[#94C5E8]/14">
                <div className="relative">
                  <input
                    id="route-place-search"
                    value={placeSearchInput}
                    onChange={(e) => setPlaceSearchInput(e.target.value)}
                    placeholder=" "
                    aria-label="Add place"
                    className="peer w-full h-9 rounded-[8px] border border-[#94C5E8]/22 bg-[#04080B] px-3 text-xs text-[#EBF4FA] outline-none focus:border-[#00F59B]"
                  />
                  <label
                    htmlFor="route-place-search"
                    className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-xs text-[#90A8BC] transition-opacity peer-focus:opacity-0 peer-[:not(:placeholder-shown)]:opacity-0"
                  >
                    Add place
                  </label>
                </div>
                <div className="grid grid-cols-2 gap-1">
                  {routePlaceSuggestions.map((loc) => (
                    <button
                      key={loc.id}
                      type="button"
                      onClick={() => {
                        send({ type: "ADD_STOP", id: loc.id });
                        setPlaceSearchInput("");
                      }}
                      className="px-2 py-1.5 rounded-[6px] border border-[#94C5E8]/15 bg-[#0D1924]/75 hover:border-[#00F59B]/45 text-left text-xs font-medium text-[#EBF4FA] flex items-center justify-between gap-1 cursor-pointer"
                    >
                      <span className="truncate">{loc.name.split(",")[0]}</span>
                      <Plus size={12} className="text-[#00F59B] shrink-0" />
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-1.5 pt-2 border-t border-[#94C5E8]/14">
                {ROUTE_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => {
                      send({ type: "SET_ROUTE", stops: preset.stops });
                      send({ type: "CLOSE_OVERLAY" });
                    }}
                    className="px-2.5 py-2 rounded-[8px] border border-[#94C5E8]/16 bg-[#0D1924]/75 hover:border-[#00F59B]/45 text-left text-xs font-medium text-[#EBF4FA] cursor-pointer transition-colors"
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>
          )}
        </header>
      )}

      {/* =====================================================================
          UNIFIED DARK-GLASS PANEL HOST (Chat / Location / Projects)
         ===================================================================== */}
      {!overviewOpen && activePanel === "chat" && (
        <SpatialPanelHost
          title={
            hasProduct
              ? `Research Chat — ${activeProductName}`
              : "Research Chat — New guide"
          }
          icon={<MessageSquare size={15} />}
          placement={panelPlacement}
          fullscreen={chatFullscreen}
          canFullscreen={!isCompact}
          headerExtra={
            <div className="flex items-center gap-1.5">
              {hasProduct && (
                <button
                  type="button"
                  aria-label="Start guided room tour"
                  onClick={() => startCopilotTour()}
                  className="h-8 px-2.5 rounded-[8px] border border-[#38BDF8]/45 bg-[#0C2A3E]/85 text-[#BAE6FD] hover:border-[#00F59B] hover:text-[#00F59B] text-xs font-semibold inline-flex items-center gap-1 cursor-pointer transition-colors"
                >
                  <Sparkles size={12} />
                  <span>Tour</span>
                </button>
              )}
              <button
                type="button"
                aria-label="New research chat"
                onClick={handleStartNewGuide}
                className="h-8 px-2.5 rounded-[8px] border border-[#00F59B]/50 bg-[#00F59B]/14 text-[#00F59B] hover:bg-[#00F59B]/24 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer transition-colors"
              >
                <Plus size={13} />
                <span>New</span>
              </button>
            </div>
          }
          onFlip={() =>
            send({ type: isCompact ? "FLIP_MOBILE_EDGE" : "FLIP_PANEL_SIDE" })
          }
          onToggleFullscreen={() => send(isCompact ? {type:"CLOSE_PANEL"} : { type: "TOGGLE_FULLSCREEN" })}
          onClose={() => send({ type: "CLOSE_PANEL" })}
        >
          <input
            ref={chatFileInputRef}
            type="file"
            multiple
            accept=".pdf,.zip,.png,.jpg,.jpeg,.webp,.csv,.tsv,.txt,.md,.json,.yaml,.yml,.bom"
            className="hidden"
            onChange={(e) => {
              const files = e.target.files ? Array.from(e.target.files) : [];
              e.target.value = "";
              if (files.length > 0) {
                const note = askInput.trim();
                if (note) setAskInput("");
                void handleUploadProjectFiles(files, note || undefined);
              }
            }}
          />
          <div
            ref={chatScrollRef}
            onDragOver={(e) => {
              if (e.dataTransfer.types.includes("Files")) {
                e.preventDefault();
                setChatDragOver(true);
              }
            }}
            onDragLeave={() => setChatDragOver(false)}
            onDrop={(e) => {
              if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
                e.preventDefault();
                setChatDragOver(false);
                const files = Array.from(e.dataTransfer.files);
                const note = askInput.trim();
                if (note) setAskInput("");
                void handleUploadProjectFiles(files, note || undefined);
              }
            }}
            onScroll={() => {
              const el = chatScrollRef.current;
              if (!el) return;
              setChatHasBelow(el.scrollHeight - el.scrollTop - el.clientHeight > 48);
            }}
            className="flex-1 overflow-y-auto p-4 relative"
          >
            {chatDragOver && (
              <div className="sticky top-0 inset-x-0 z-30 mb-3 rounded-[10px] border-2 border-dashed border-[#00F59B] bg-[#04141E]/95 p-5 flex flex-col items-center justify-center gap-2 text-center pointer-events-none">
                <FileArchive size={26} className="text-[#00F59B]" />
                <span className="text-sm font-semibold text-[#EBF4FA]">
                  Drop PDFs, product photos, spreadsheets, or a full ZIP project
                </span>
                <span className="text-xs text-[#90A8BC]">
                  I'll unpack and read every file, then map your real parts and supply chain
                </span>
              </div>
            )}
            <div
              className={
                chatFullscreen
                  ? "max-w-4xl mx-auto grid gap-4 content-start"
                  : "grid gap-4 content-start"
              }
            >
              {followUps.length === 0 && !busyQuery && (
                <ReadyPromptBar
                  primaryProductType={primaryType}
                  productName={activeProductName}
                  hasRoute={routeStops.length > 0}
                  busyQuery={busyQuery}
                  onAskChip={(kind, label) => handleAsk(kind, label)}
                />
              )}

              {followUps.map((turn, idx) => {
                const visual = turn.visual?.type === "whiteboard" &&
                  (turn.visual.whiteboard?.nodes.length ?? 0) < 3 &&
                  !/\b(draw|diagram|sketch|whiteboard|visuali[sz]e|flowchart)\b/i.test(turn.userText) ? undefined : turn.visual;
                const isLatest = idx === followUps.length - 1;
                const turnStops =
                  turn.roleStops && turn.roleStops.length > 0
                    ? turn.roleStops.map((s) => ({
                        id: s.jurisdictionId,
                        name: s.name.split(",")[0],
                        role: s.role,
                      }))
                    : routeStops.map((s) => ({
                        id: s.id,
                        name: byId.get(s.id)?.name.split(",")[0] ?? s.id,
                        role: s.role,
                      }));

                return (
                  <div key={turn.id} className="grid gap-3">
                    <div className="flex justify-end">
                      <div className="max-w-[88%] rounded-2xl rounded-br-md border border-sky-200/15 bg-sky-300/10 px-4 py-3 text-sm leading-relaxed text-sky-50 break-words">
                        {turn.userText}
                      </div>
                    </div>

                    {turn.folded ? (
                      <FoldedTurnPill
                        icon="list"
                        title={visual?.title ?? "Previous answer"}
                        actionLabel="Open"
                        onExpand={() =>
                          setFollowUps((prev) =>
                            prev.map((t) =>
                              t.id === turn.id
                                ? { ...t, folded: false }
                                : { ...t, folded: true }
                            )
                          )
                        }
                      />
                    ) : (
                      <div className="grid gap-3">
                        {turnStops.length > 0 && (
                          <div className="flex flex-wrap gap-1.5">
                            {turnStops.map((st, sIdx) => (
                              <button
                                key={`${st.id}-${sIdx}`}
                                type="button"
                                onClick={() =>
                                  send({
                                    type: "LOCATE_ON_GLOBE",
                                    locationId: st.id,
                                  })
                                }
                                className={`inline-flex items-center gap-1 px-2 py-1 rounded-[6px] border text-[11px] font-semibold cursor-pointer hover:opacity-85 ${ROLE_TAG[st.role].cls}`}
                              >
                                <MapPin size={11} />
                                <span>{st.name}</span>
                              </button>
                            ))}
                          </div>
                        )}

                        {turn.kind === "upcoming" && turn.reports && (
                          <UpcomingLawsCard reports={turn.reports} />
                        )}

                        {turn.kind === "llm" && turn.uploadedFiles && turn.uploadedFiles.length > 0 && (
                          <div className="flex flex-wrap gap-1.5">
                            {turn.uploadedFiles.slice(0, 8).map((f, fIdx) => (
                              <span
                                key={`${f.name}-${fIdx}`}
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-[6px] border border-[#38BDF8]/35 bg-[#0C2A3E]/70 text-[11px] text-[#BAE6FD]"
                              >
                                <FileText size={11} className="text-[#00F59B]" />
                                <span className="truncate max-w-[180px]">{f.name}</span>
                              </span>
                            ))}
                            {turn.uploadedFiles.length > 8 && (
                              <span className="px-2 py-0.5 rounded-[6px] border border-[#94C5E8]/20 text-[11px] text-[#90A8BC]">
                                +{turn.uploadedFiles.length - 8} more files
                              </span>
                            )}
                          </div>
                        )}

                        {turn.kind === "llm" && turn.answer && (
                          <>
                            <RichAnswerText
                              text={turn.answer}
                              sources={turn.sources}
                              streaming={Boolean(turn.streaming)}
                            />
                            {turn.tourSteps && turn.tourSteps.length > 0 && (
                              <button
                                type="button"
                                onClick={() => startCopilotTour(turn.tourSteps)}
                                className="w-fit px-3 py-1.5 rounded-[8px] border border-[#00F59B]/55 bg-[#00F59B]/14 text-[#00F59B] hover:bg-[#00F59B]/24 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                              >
                                <Sparkles size={13} />
                                <span>Walk me around the workspace</span>
                              </button>
                            )}
                            {turn.choices && turn.choices.length > 0 && (
                              <A2UIChoiceDeck
                                choices={turn.choices}
                                onLoadInBlueprint={(choice) => {
                                  vrCallbacks.onLoadChoiceInBlueprint(choice);
                                  goToWorkspace("blueprint");
                                }}
                                onDeepDive={(choice) => {
                                  const nextProd: ProductSpec = {
                                    id: `prod-custom-${choice.productName
                                      .toLowerCase()
                                      .replace(/[^a-z0-9]+/g, "-")}`,
                                    name: choice.productName,
                                    type: "custom",
                                    isStandalone: true,
                                    salesChannel: facts.salesChannel,
                                  };
                                  send({
                                    type: "SET_PRODUCTS",
                                    products: [nextProd],
                                  });
                                  handleAsk(
                                    "llm",
                                    `Break down the component sourcing hubs, tariffs, and import/export regulations for ${choice.productName} across my route`,
                                    undefined,
                                    [nextProd]
                                  );
                                }}
                              />
                            )}
                            {visual && (
                              <div className="rounded-[10px] overflow-hidden bg-[#FAF9F6] text-[#111110] p-1">
                                <VisualBlockView block={visual} />
                              </div>
                            )}
                          </>
                        )}

                        {isLatest && turn.kind === "llm" && !busyQuery && (
                          <div className="pt-1 grid gap-2.5">
                            {!turn.alternatives && (
                              <button
                                type="button"
                                disabled={turn.alternativesLoading}
                                onClick={() =>
                                  handleSuggestAlternatives(turn.id)
                                }
                                className="w-fit px-3 py-1.5 rounded-[8px] border border-[#94C5E8]/25 bg-[#0D1924] text-[#EBF4FA] hover:border-[#00F59B]/50 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                              >
                                <GitBranch size={13} className="text-[#00F59B]" />
                                <span>
                                  {turn.alternativesLoading
                                    ? "Checking..."
                                    : "Suggest alternatives"}
                                </span>
                              </button>
                            )}

                            {turn.alternativesError && (
                              <div className="rounded-[8px] border border-[#F87171]/35 bg-[#3F1215]/60 px-3 py-2 text-xs text-[#FECACA]">
                                {turn.alternativesError}
                              </div>
                            )}

                            {turn.alternatives && (
                              <div className="grid gap-2.5 fade-slide-in">
                                {turn.alternatives.avoid.length > 0 && (
                                  <div className="rounded-[8px] border border-[#F87171]/30 bg-[#3F1215]/45 p-3 grid gap-1.5">
                                    <strong className="text-xs font-semibold text-[#FECACA]">
                                      What to avoid
                                    </strong>
                                    <ul className="m-0 pl-4 grid gap-1 text-xs text-[#FECACA]">
                                      {turn.alternatives.avoid.map((item, aIdx) => (
                                        <li key={aIdx}>{item}</li>
                                      ))}
                                    </ul>
                                  </div>
                                )}

                                {turn.alternatives.routes.map((alt) => {
                                  const isPreviewing =
                                    previewStops !== null &&
                                    previewStops
                                      .map((s) => `${s.id}:${s.role}`)
                                      .join("|") ===
                                      alt.stops
                                        .map((s) => `${s.id}:${s.role}`)
                                        .join("|");
                                  return (
                                    <div
                                      key={alt.id}
                                      className="rounded-[8px] border border-[#94C5E8]/20 bg-[#0D1924]/85 p-3 grid gap-2"
                                    >
                                      <div className="text-xs font-semibold text-[#EBF4FA]">
                                        {alt.title}
                                      </div>
                                      <div className="flex flex-wrap gap-1">
                                        {alt.stops.map((st, stIdx) => (
                                          <span
                                            key={`${st.id}-${stIdx}`}
                                            className={`px-1.5 py-0.5 rounded-[6px] border text-[11px] font-semibold ${ROLE_TAG[st.role].cls}`}
                                          >
                                            {byId.get(st.id)?.name.split(",")[0] ??
                                              st.id}
                                          </span>
                                        ))}
                                      </div>
                                      {alt.summary && (
                                        <p className="m-0 text-xs text-[#90A8BC] leading-relaxed">
                                          {alt.summary}
                                        </p>
                                      )}
                                      <div className="flex items-center gap-1.5">
                                        <button
                                          type="button"
                                          onClick={() => {
                                            send({
                                              type: "SET_PREVIEW_ROUTE",
                                              stops: isPreviewing
                                                ? null
                                                : alt.stops,
                                            });
                                            if (!isPreviewing && isCompact) {
                                              send({ type: "CLOSE_PANEL" });
                                            }
                                          }}
                                          className="px-2.5 py-1 rounded-[6px] border border-[#94C5E8]/25 bg-[#081118] text-xs font-semibold text-[#EBF4FA] hover:border-[#38BDF8] cursor-pointer"
                                        >
                                          {isPreviewing
                                            ? "Hide preview"
                                            : "Preview on globe"}
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() =>
                                            handleAdoptRoute(alt.stops)
                                          }
                                          className="px-2.5 py-1 rounded-[6px] border border-[#00F59B]/55 bg-[#00F59B]/15 text-xs font-semibold text-[#00F59B] hover:bg-[#00F59B]/25 cursor-pointer"
                                        >
                                          Use this route
                                        </button>
                                      </div>
                                    </div>
                                  );
                                })}
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}

              {uploadingFiles && (
                <div className="flex items-center gap-2 text-sm text-[#38BDF8] fade-slide-in">
                  <FileArchive size={15} className="animate-pulse" />
                  <span>Unpacking &amp; reading your uploaded files...</span>
                </div>
              )}

              {busyQuery && !uploadingFiles && (
                <div className="flex items-center gap-2 text-sm text-[#00F59B] fade-slide-in">
                  <Globe size={15} className="animate-spin" />
                  <span>Analyzing route &amp; supply chain</span>
                </div>
              )}
            </div>
          </div>

          {/* Docked Ask Input inside Dark-Glass Chat Panel */}
          <div className="relative p-2.5 shrink-0 border-t border-[#94C5E8]/15 bg-[#081118]/95">
            {chatHasBelow && (
              <button
                type="button"
                onClick={() => {
                  chatScrollRef.current?.scrollTo({
                    top: chatScrollRef.current.scrollHeight,
                    behavior: "smooth",
                  });
                }}
                className="absolute right-4 -top-9 z-20 px-2.5 py-1 rounded-full border border-[#00F59B]/55 bg-[#061822]/95 text-[#00F59B] text-[11px] font-semibold shadow-lg cursor-pointer hover:bg-[#0B2A38] fade-slide-in"
              >
                {busyQuery ? "↓ Streaming..." : "↓ Jump to latest"}
              </button>
            )}
            <form
              onSubmit={handleSubmitAsk}
              className={`${
                chatFullscreen ? "max-w-4xl mx-auto" : ""
              } rounded-[9px] border border-[#94C5E8]/22 bg-[#04080B] p-1.5 flex items-center gap-1.5 focus-within:border-[#00F59B]/60`}
            >
              <button
                type="button"
                disabled={busyQuery || uploadingFiles}
                onClick={() => chatFileInputRef.current?.click()}
                title="Attach PDF, product photo, spreadsheet, or full ZIP project"
                aria-label="Upload project files"
                className="h-9 w-9 rounded-[7px] border border-[#94C5E8]/22 bg-[#081118] text-[#90A8BC] hover:text-[#00F59B] hover:border-[#00F59B]/55 flex items-center justify-center cursor-pointer disabled:opacity-40 shrink-0 transition-colors"
              >
                <Paperclip size={15} />
              </button>
              <div className="relative flex-1 min-w-0">
                <input
                  id={chatFullscreen ? "fullscreen-ask-input" : "panel-ask-input"}
                  value={askInput}
                  onChange={(e) => setAskInput(e.target.value)}
                  placeholder=" "
                  aria-label="Research a product, material or trade route"
                  className="peer w-full h-9 bg-transparent px-1.5 text-sm text-[#EBF4FA] outline-none"
                />
                <label
                  htmlFor={
                    chatFullscreen ? "fullscreen-ask-input" : "panel-ask-input"
                  }
                  className="pointer-events-none absolute left-1.5 top-1/2 -translate-y-1/2 text-sm text-[#90A8BC] transition-opacity peer-focus:opacity-0 peer-[:not(:placeholder-shown)]:opacity-0"
                >
                  Ask anything or drop PDF / ZIP
                </label>
              </div>
              <button
                type="submit"
                disabled={!askInput.trim() || busyQuery}
                aria-label="Send"
                className="h-9 w-9 rounded-[7px] border border-[#00F59B]/60 bg-[#00F59B]/18 text-[#00F59B] hover:bg-[#00F59B]/28 flex items-center justify-center cursor-pointer disabled:opacity-40 shrink-0"
              >
                <ArrowUp size={15} />
              </button>
            </form>
          </div>
        </SpatialPanelHost>
      )}

      {/* Location Visual Telemetry Panel (Orbit-Ops Instrument Style) */}
      {!overviewOpen && activePanel === "location" && (
        <SpatialPanelHost
          title={selectedLoc?.name ?? "Location Telemetry"}
          icon={<MapPin size={15} />}
          placement={panelPlacement}
          onFlip={() =>
            send({ type: isCompact ? "FLIP_MOBILE_EDGE" : "FLIP_PANEL_SIDE" })
          }
          onClose={() => send({ type: "CLOSE_PANEL" })}
        >
          {selectedLoc && selectedMetrics ? (
            <>
              <div className="flex-1 overflow-y-auto p-4">
                <div className="spatial-focus-inner grid gap-4 content-start">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    {inRoute && selectedRouteIndex >= 0 && (
                      <button
                        type="button"
                        onClick={() =>
                          send({ type: "CYCLE_ROLE", index: selectedRouteIndex })
                        }
                        className={`px-2.5 py-1 rounded-[6px] border text-xs font-semibold cursor-pointer ${
                          ROLE_TAG[routeStops[selectedRouteIndex].role].cls
                        }`}
                      >
                        {ROLE_TAG[routeStops[selectedRouteIndex].role].label}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() =>
                        send({ type: "TOGGLE_STOP", id: selectedLoc.id })
                      }
                      className="px-2.5 py-1 rounded-[6px] border border-[#00F59B]/50 bg-[#00F59B]/14 text-[#00F59B] text-xs font-semibold cursor-pointer hover:bg-[#00F59B]/24"
                    >
                      {inRoute ? "In route" : "Add to route"}
                    </button>
                  </div>
                  <span className="font-mono-code text-xs text-[#90A8BC]">
                    {selectedLoc.code}
                  </span>
                </div>

                {/* Clickable Circular Gauges */}
                <div className="grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    aria-pressed={locDrill === "rules"}
                    onClick={() => setLocDrill("rules")}
                    className={`rounded-[10px] border py-2 px-1 flex flex-col items-center cursor-pointer transition-colors ${
                      locDrill === "rules"
                        ? "border-[#00F59B]/60 bg-[#00F59B]/10"
                        : "border-[#94C5E8]/14 bg-[#0D1924]/55 hover:border-[#38BDF8]/45"
                    }`}
                  >
                    <MetricGauge
                      value={selectedMetrics.totalRules}
                      max={Math.max(8, selectedMetrics.totalRules)}
                      label="Active rules"
                      tone="accent"
                      size={80}
                    />
                  </button>
                  <button
                    type="button"
                    aria-pressed={locDrill === "incidents"}
                    onClick={() => setLocDrill("incidents")}
                    className={`rounded-[10px] border py-2 px-1 flex flex-col items-center cursor-pointer transition-colors ${
                      locDrill === "incidents"
                        ? "border-[#F87171]/60 bg-[#3F1215]/45"
                        : "border-[#94C5E8]/14 bg-[#0D1924]/55 hover:border-[#38BDF8]/45"
                    }`}
                  >
                    <MetricGauge
                      value={selectedMetrics.incidentsCount}
                      max={Math.max(5, selectedMetrics.incidentsCount)}
                      label="Incidents"
                      tone="danger"
                      size={80}
                    />
                  </button>
                  <button
                    type="button"
                    aria-pressed={locDrill === "upcoming"}
                    onClick={() => setLocDrill("upcoming")}
                    className={`rounded-[10px] border py-2 px-1 flex flex-col items-center cursor-pointer transition-colors ${
                      locDrill === "upcoming"
                        ? "border-[#F59E0B]/60 bg-[#3B2609]/45"
                        : "border-[#94C5E8]/14 bg-[#0D1924]/55 hover:border-[#38BDF8]/45"
                    }`}
                  >
                    <MetricGauge
                      value={selectedMetrics.upcomingCount}
                      max={Math.max(5, selectedMetrics.upcomingCount)}
                      label="Upcoming"
                      tone="warn"
                      size={80}
                    />
                  </button>
                </div>

                {/* Interactive Risk Domain Bar Chart & Live Product Scan */}
                <div className="grid gap-2">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="text-xs font-semibold text-[#EBF4FA]">
                        By risk domain
                      </span>
                      <span className="font-mono-code text-[10px] px-1.5 py-0.5 rounded bg-[#0D1924] border border-[#94C5E8]/20 text-[#7DD3FC] truncate max-w-[160px]">
                        {effectiveProducts[0]?.name ?? "Global"}
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      {locCategoryFilter !== "all" && (
                        <button
                          type="button"
                          onClick={() => setLocCategoryFilter("all")}
                          className="text-[11px] font-medium text-[#38BDF8] hover:underline cursor-pointer"
                        >
                          Show all
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() =>
                          handleAsk(
                            "llm",
                            `Run a live regulatory, customs, tariff, and certification scan for ${
                              effectiveProducts[0]?.name ?? "my product"
                            } in ${selectedLoc.name.split(",")[0]} (include exact agencies, mandatory marks, origin rules, and duties)`
                          )
                        }
                        className="px-2 py-0.5 rounded-[6px] border border-[#00F59B]/45 bg-[#00F59B]/12 text-[#00F59B] hover:bg-[#00F59B]/22 text-[10px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Sparkles size={10} />
                        <span>Live scan</span>
                      </button>
                    </div>
                  </div>
                  <div className="h-32 w-full rounded-[8px] border border-[#94C5E8]/15 bg-[#04080B]/75 p-2">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart
                        data={locationChartData}
                        margin={{ top: 4, right: 6, left: -24, bottom: 0 }}
                      >
                        <XAxis
                          dataKey="label"
                          tick={{ fill: "#90A8BC", fontSize: 11 }}
                          axisLine={false}
                          tickLine={false}
                        />
                        <YAxis
                          tick={{ fill: "#7C8E9E", fontSize: 10 }}
                          axisLine={false}
                          tickLine={false}
                          allowDecimals={false}
                        />
                        <Tooltip
                          cursor={{ fill: "rgba(56,189,248,0.08)" }}
                          contentStyle={{
                            backgroundColor: "#081118",
                            border: "1px solid rgba(56,189,248,0.35)",
                            borderRadius: "8px",
                            fontSize: "12px",
                            color: "#EBF4FA",
                          }}
                        />
                        <Bar
                          dataKey="count"
                          name="Rules"
                          radius={[4, 4, 0, 0]}
                          cursor="pointer"
                          onClick={(barData) => {
                            const key = (
                              barData as unknown as {
                                key?: "safety" | "trade" | "export" | "env";
                              }
                            )?.key;
                            if (!key) return;
                            setLocDrill("rules");
                            setLocCategoryFilter((prev) =>
                              prev === key ? "all" : key
                            );
                          }}
                        >
                          {locationChartData.map((entry, idx) => {
                            const active =
                              locCategoryFilter === "all" ||
                              locCategoryFilter === entry.key;
                            return (
                              <Cell
                                key={entry.label}
                                fill={idx % 2 === 0 ? ORBIT_ACCENT : ORBIT_CYAN}
                                fillOpacity={active ? 1 : 0.28}
                              />
                            );
                          })}
                        </Bar>
                      </BarChart>
                    </ResponsiveContainer>
                  </div>

                  <div className="grid grid-cols-4 gap-1.5">
                    {locationChartData.map((entry) => {
                      const isSel = locCategoryFilter === entry.key;
                      return (
                        <button
                          key={entry.key}
                          type="button"
                          aria-pressed={isSel}
                          onClick={() => {
                            setLocDrill("rules");
                            setLocCategoryFilter((prev) =>
                              prev === entry.key ? "all" : entry.key
                            );
                          }}
                          className={`px-2 py-1.5 rounded-[7px] border text-[11px] font-semibold flex items-center justify-between gap-1 cursor-pointer transition-colors ${
                            isSel
                              ? "border-[#00F59B] bg-[#00F59B]/16 text-[#00F59B]"
                              : "border-[#94C5E8]/18 bg-[#0D1924]/75 text-[#C2D6E6] hover:border-[#38BDF8]/50"
                          }`}
                        >
                          <span className="truncate">{entry.label}</span>
                          <span className="font-mono-code text-[10px] opacity-80">
                            {entry.count}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Live Interactive Breakdown Based on Selected Gauge */}
                {locDrill === "rules" && (
                  <div className="grid gap-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-[#EBF4FA]">
                        {locCategoryFilter === "all"
                          ? `Active rules (${filteredLocationRules.length})`
                          : `${
                              locationChartData.find(
                                (c) => c.key === locCategoryFilter
                              )?.label ?? "Filtered"
                            } rules (${filteredLocationRules.length})`}
                      </span>
                    </div>

                    {filteredLocationRules.length === 0 ? (
                      <div className="rounded-[8px] border border-[#94C5E8]/16 bg-[#0D1924]/65 p-3 grid gap-2">
                        <span className="text-xs text-[#90A8BC]">
                          No specific{" "}
                          {locCategoryFilter === "all"
                            ? "domain"
                            : locationChartData
                                .find((c) => c.key === locCategoryFilter)
                                ?.label.toLowerCase()}{" "}
                          rules tracked for {selectedLoc.name.split(",")[0]} yet.
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            handleAsk(
                              "llm",
                              `What rules or permits apply to ${
                                locCategoryFilter === "all"
                                  ? effectiveProducts[0]?.name ?? "my product"
                                  : locationChartData.find(
                                      (c) => c.key === locCategoryFilter
                                    )?.label
                              } in ${selectedLoc.name.split(",")[0]}?`
                            )
                          }
                          className="w-fit px-2.5 py-1.5 rounded-[7px] border border-[#00F59B]/45 bg-[#00F59B]/14 text-[#00F59B] hover:bg-[#00F59B]/24 text-[11px] font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <MessageSquare size={12} />
                          <span>Check live in Chat</span>
                        </button>
                      </div>
                    ) : (
                      <div className="grid gap-2">
                        {filteredLocationRules.map((rule) => {
                          const isOpen = expandedLocRuleId === rule.id;
                          return (
                            <div
                              key={rule.id}
                              className={`rounded-[9px] border transition-colors ${
                                isOpen
                                  ? "border-[#00F59B]/55 bg-[#0A1C26]"
                                  : "border-[#94C5E8]/18 bg-[#0D1924]/75 hover:border-[#38BDF8]/50"
                              }`}
                            >
                              <button
                                type="button"
                                aria-expanded={isOpen}
                                onClick={() =>
                                  setExpandedLocRuleId((prev) =>
                                    prev === rule.id ? null : rule.id
                                  )
                                }
                                className="w-full text-left px-3 py-2.5 flex items-start justify-between gap-2 cursor-pointer"
                              >
                                <div className="min-w-0 grid gap-1">
                                  <span className="text-xs font-semibold text-[#EBF4FA] leading-snug">
                                    {rule.title}
                                  </span>
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    <span className="font-mono-code text-[10px] px-1.5 py-0.5 rounded-[4px] border border-[#00F59B]/35 bg-[#00F59B]/10 text-[#00F59B]">
                                      {rule.code}
                                    </span>
                                    <span className="font-mono-code text-[10px] text-[#90A8BC]">
                                      {rule.effectiveDate}
                                    </span>
                                  </div>
                                </div>
                                <span className="text-[#90A8BC] shrink-0 mt-0.5">
                                  {isOpen ? (
                                    <ChevronDown
                                      size={14}
                                      className="text-[#00F59B]"
                                    />
                                  ) : (
                                    <ChevronRight size={14} />
                                  )}
                                </span>
                              </button>

                              {isOpen && (
                                <div className="px-3 pb-3 pt-1 border-t border-[#94C5E8]/12 grid gap-2.5 fade-slide-in">
                                  <p className="m-0 text-xs text-[#C2D6E6] leading-relaxed">
                                    {rule.summary}
                                  </p>
                                  <div className="flex flex-wrap items-center gap-2">
                                    <button
                                      type="button"
                                      onClick={() =>
                                        handleAsk(
                                          "llm",
                                          `Explain ${rule.title} (${rule.code}) in ${selectedLoc.name.split(",")[0]} in plain English`
                                        )
                                      }
                                      className="px-2.5 py-1.5 rounded-[6px] border border-[#00F59B]/50 bg-[#00F59B]/15 text-[#00F59B] hover:bg-[#00F59B]/25 text-[11px] font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                                    >
                                      <MessageSquare size={11} />
                                      <span>Explain in Chat</span>
                                    </button>
                                    {rule.sourceUrl && (
                                      <a
                                        href={rule.sourceUrl}
                                        target="_blank"
                                        rel="noreferrer"
                                        className="px-2.5 py-1.5 rounded-[6px] border border-[#38BDF8]/40 bg-[#0C2A3E] text-[#BAE6FD] hover:border-[#38BDF8] text-[11px] font-semibold inline-flex items-center gap-1"
                                      >
                                        <span>Official source</span>
                                        <ExternalLink size={10} />
                                      </a>
                                    )}
                                  </div>
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}

                {locDrill === "incidents" && (
                  <div className="grid gap-2">
                    <span className="text-xs font-semibold text-[#FECACA]">
                      Safety incidents ({selectedMetrics.incidents.length})
                    </span>
                    {selectedMetrics.incidents.length === 0 ? (
                      <div className="rounded-[8px] border border-[#94C5E8]/16 bg-[#0D1924]/65 p-3 text-xs text-[#90A8BC]">
                        None active
                      </div>
                    ) : (
                      selectedMetrics.incidents.map((inc, idx) => {
                        const itemId = `loc-inc-${idx}`;
                        const isOpen = expandedLocRuleId === itemId;
                        return (
                          <div
                            key={itemId}
                            className={`rounded-[9px] border transition-colors ${
                              isOpen
                                ? "border-[#F87171]/65 bg-[#3F1215]/75"
                                : "border-[#F87171]/30 bg-[#3F1215]/50 hover:bg-[#3F1215]/70"
                            }`}
                          >
                            <button
                              type="button"
                              aria-expanded={isOpen}
                              onClick={() =>
                                setExpandedLocRuleId((prev) =>
                                  prev === itemId ? null : itemId
                                )
                              }
                              className="w-full text-left p-3 flex items-start justify-between gap-2 cursor-pointer"
                            >
                              <div className="min-w-0 grid gap-0.5">
                                <span className="text-xs font-semibold text-[#FECACA] leading-snug">
                                  {inc.title}
                                </span>
                                <span className="font-mono-code text-[10px] text-[#FCA5A5]/80">
                                  {inc.date}
                                </span>
                              </div>
                              <span className="text-[#FECACA] shrink-0 mt-0.5">
                                {isOpen ? (
                                  <ChevronDown size={14} />
                                ) : (
                                  <ChevronRight size={14} />
                                )}
                              </span>
                            </button>
                            {isOpen && (
                              <div className="px-3 pb-3 pt-2 border-t border-[#F87171]/22 grid gap-2.5 fade-slide-in">
                                {inc.summary && (
                                  <p className="m-0 text-xs text-[#FEE2E2]/90 leading-relaxed">
                                    {inc.summary}
                                  </p>
                                )}
                                <div className="flex flex-wrap items-center gap-2">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      handleAsk(
                                        "llm",
                                        `Explain the safety incident "${inc.title}" in ${selectedLoc.name.split(",")[0]} in plain English`
                                      )
                                    }
                                    className="px-2.5 py-1.5 rounded-[6px] border border-[#00F59B]/50 bg-[#00F59B]/15 text-[#00F59B] hover:bg-[#00F59B]/25 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                                  >
                                    <MessageSquare size={11} />
                                    <span>Explain in Chat</span>
                                  </button>
                                  {inc.sourceUrl && (
                                    <a
                                      href={inc.sourceUrl}
                                      target="_blank"
                                      rel="noreferrer"
                                      className="px-2.5 py-1.5 rounded-[6px] border border-[#94C5E8]/28 bg-[#081118]/85 text-[#EBF4FA] hover:border-[#38BDF8] text-[11px] font-semibold inline-flex items-center gap-1"
                                    >
                                      <span>Visit source website</span>
                                      <ExternalLink size={10} />
                                    </a>
                                  )}
                                </div>
                              </div>
                            )}
                          </div>
                        );
                      })
                    )}
                  </div>
                )}

                {locDrill === "upcoming" && (
                  <div className="grid gap-2">
                    <span className="text-xs font-semibold text-[#FDE68A]">
                      Upcoming bills ({selectedMetrics.upcoming.length})
                    </span>
                    {selectedMetrics.upcoming.length === 0 ? (
                      <div className="rounded-[8px] border border-[#94C5E8]/16 bg-[#0D1924]/65 p-3 text-xs text-[#90A8BC]">
                        None tracked
                      </div>
                    ) : (
                      selectedMetrics.upcoming.map((u, idx) => {
                        const itemId = `loc-up-${idx}`;
                        const isOpen = expandedLocRuleId === itemId;
                        return (
                          <div
                            key={itemId}
                            className={`rounded-[9px] border transition-colors ${
                              isOpen
                                ? "border-[#F59E0B]/65 bg-[#3B2609]/75"
                                : "border-[#F59E0B]/30 bg-[#3B2609]/50 hover:bg-[#3B2609]/70"
                            }`}
                          >
                            <button
                              type="button"
                              aria-expanded={isOpen}
                              onClick={() =>
                                setExpandedLocRuleId((prev) =>
                                  prev === itemId ? null : itemId
                                )
                              }
                              className="w-full text-left p-3 flex items-start justify-between gap-2 cursor-pointer"
                            >
                              <div className="min-w-0 grid gap-0.5">
                                <span className="text-xs font-semibold text-[#FDE68A] leading-snug">
                                  {u.title}
                                </span>
                                <span className="font-mono-code text-[10px] text-[#FCD34D]/80">
                                  {u.timeline}
                                </span>
                              </div>
                              <span className="text-[#FDE68A] shrink-0 mt-0.5">
                                {isOpen ? (
                                  <ChevronDown size={14} />
                                ) : (
                                  <ChevronRight size={14} />
                                )}
                              </span>
                            </button>
                            {isOpen && (
                              <div className="px-3 pb-3 pt-2 border-t border-[#F59E0B]/22 grid gap-2.5 fade-slide-in">
                                {u.summary && (
                                  <p className="m-0 text-xs text-[#FEF3C7]/90 leading-relaxed">
                                    {u.summary}
                                  </p>
                                )}
                                <div className="flex flex-wrap items-center gap-2">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      handleAsk(
                                        "llm",
                                        `Explain "${u.title}" in ${selectedLoc.name.split(",")[0]} (${u.timeline}) in plain English`
                                      )
                                    }
                                    className="px-2.5 py-1.5 rounded-[6px] border border-[#00F59B]/50 bg-[#00F59B]/15 text-[#00F59B] hover:bg-[#00F59B]/25 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                                  >
                                    <MessageSquare size={11} />
                                    <span>Explain in Chat</span>
                                  </button>
                                  {u.sourceUrl && (
                                    <a
                                      href={u.sourceUrl}
                                      target="_blank"
                                      rel="noreferrer"
                                      className="px-2.5 py-1.5 rounded-[6px] border border-[#94C5E8]/28 bg-[#081118]/85 text-[#EBF4FA] hover:border-[#38BDF8] text-[11px] font-semibold inline-flex items-center gap-1"
                                    >
                                      <span>Visit source website</span>
                                      <ExternalLink size={10} />
                                    </a>
                                  )}
                                </div>
                              </div>
                            )}
                          </div>
                        );
                      })
                    )}
                  </div>
                )}
                </div>
              </div>

              <form
                onSubmit={handleAskInLocation}
                className="p-2.5 shrink-0 border-t border-[#94C5E8]/15 bg-[#081118]/95 flex items-center gap-1.5"
              >
                <div className="relative flex-1 min-w-0">
                  <input
                    id="location-ask-input"
                    value={locationQuestion}
                    onChange={(e) => setLocationQuestion(e.target.value)}
                    placeholder=" "
                    aria-label={`Ask about ${selectedLoc.name.split(",")[0]}`}
                    className="peer w-full h-9 rounded-[8px] border border-[#94C5E8]/22 bg-[#04080B] px-3 text-sm text-[#EBF4FA] outline-none focus:border-[#00F59B]"
                  />
                  <label
                    htmlFor="location-ask-input"
                    className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-xs text-[#90A8BC] transition-opacity peer-focus:opacity-0 peer-[:not(:placeholder-shown)]:opacity-0 truncate max-w-[calc(100%-24px)]"
                  >
                    Ask about {selectedLoc.name.split(",")[0]}
                  </label>
                </div>
                <button
                  type="submit"
                  disabled={!locationQuestion.trim() || busyQuery}
                  aria-label="Send"
                  className="h-9 w-9 rounded-[7px] border border-[#00F59B]/60 bg-[#00F59B]/18 text-[#00F59B] flex items-center justify-center cursor-pointer disabled:opacity-40 shrink-0"
                >
                  <ArrowUp size={15} />
                </button>
              </form>
            </>
          ) : (
            <div className="p-4 grid grid-cols-2 gap-1.5 content-start overflow-y-auto">
              {selectableAtlas.map((loc) => (
                <button
                  key={loc.id}
                  type="button"
                  onClick={() =>
                    send({ type: "SELECT_LOCATION", locationId: loc.id })
                  }
                  className="px-3 py-2 rounded-[8px] border border-[#94C5E8]/18 bg-[#0D1924]/75 hover:border-[#00F59B]/45 text-left text-xs font-medium text-[#EBF4FA] flex items-center justify-between gap-1.5 cursor-pointer"
                >
                  <span className="truncate">{loc.name.split(",")[0]}</span>
                  <span className="font-mono-code text-[11px] text-[#90A8BC]">
                    {loc.code}
                  </span>
                </button>
              ))}
            </div>
          )}
        </SpatialPanelHost>
      )}

      {/* Projects & Saved Chats Panel */}
      {!overviewOpen && activePanel === "projects" && (
        <SpatialPanelHost
          title="Projects & Chats"
          icon={<FolderOpen size={15} />}
          placement={panelPlacement}
          defaultFullscreen={projectsFullscreenDefault}
          onFlip={() =>
            send({ type: isCompact ? "FLIP_MOBILE_EDGE" : "FLIP_PANEL_SIDE" })
          }
          onClose={() => {
            setProjectsFullscreenDefault(false);
            send({ type: "CLOSE_PANEL" });
          }}
        >
          <div className="flex-1 flex flex-col overflow-hidden spatial-focus-inner">
            <ProjectChatDrawer
              sessions={sessions}
              activeSessionId={activeSessionId}
              shareCopied={shareCopied}
              examples={EXAMPLE_PROMPTS}
              onStartNew={handleStartNewGuide}
              onOpenSession={handleOpenSavedSession}
              onDeleteSession={handleDeleteSession}
              onRunExample={(prompt) => {
                send({ type: "CLOSE_PANEL" });
                void handleAsk("llm", prompt);
              }}
              onCopyShareBrief={handleCopyShareBrief}
              onOpenOntology={() => {
                setSourcesTab("sources");
                send({ type: "TOGGLE_OVERLAY", overlay: "ontology" });
              }}
            />
          </div>
        </SpatialPanelHost>
      )}

      {/* Open /v1 Risk Data API & 5-Tool MCP Showcase Drawer */}
      {!overviewOpen && activePanel === "api" && (
        <SpatialPanelHost
          title="Open /v1 Risk Data API & MCP"
          icon={<Terminal size={15} />}
          placement={panelPlacement}
          onFlip={() =>
            send({ type: isCompact ? "FLIP_MOBILE_EDGE" : "FLIP_PANEL_SIDE" })
          }
          onClose={() => send({ type: "CLOSE_PANEL" })}
        >
          <ApiMcpShowcasePanel
            activeProducts={effectiveProducts}
            routeStops={routeStops}
            asOfDate={facts.asOfDate}
            selectedDomain={urlScoreDomain}
            onSelectDomain={setUrlScoreDomain}
            onOpenAnalytics={() => {
              send({ type: "CLOSE_PANEL" });
              goToWorkspace("analytics");
            }}
            onApplyPresetToWorkspace={({ productName, stops }) => {
              send({
                type: "SET_PRODUCTS",
                products: [
                  {
                    id: `prod-custom-${productName
                      .toLowerCase()
                      .replace(/[^a-z0-9]+/g, "-")}`,
                    name: productName,
                    type: "custom",
                    isStandalone: true,
                    salesChannel: facts.salesChannel,
                  },
                ],
              });
              send({ type: "SET_ROUTE", stops });
              goToWorkspace("globe");
            }}
          />
        </SpatialPanelHost>
      )}

      {/* Floating Preview Route Controls on Globe */}
      {workspace === "globe" && !overviewOpen && previewStops && previewStops.length > 0 && !chatFullscreen && (
        <div className="fixed top-[94px] left-1/2 -translate-x-1/2 z-30 max-w-[calc(100vw-24px)] rounded-[9px] border border-[#F59E0B]/55 bg-[#081118]/92 backdrop-blur-md px-3 py-2 flex flex-wrap items-center gap-2 shadow-[0_14px_40px_rgba(0,0,0,0.65)] fade-slide-in">
          <GitBranch size={13} className="text-[#F59E0B] shrink-0" />
          <span className="text-xs font-semibold text-[#FDE68A] truncate">
            Preview:{" "}
            {previewStops
              .map((s) => byId.get(s.id)?.name.split(",")[0] ?? s.id.toUpperCase())
              .join(" → ")}
          </span>
          <button
            type="button"
            onClick={() => handleAdoptRoute(previewStops)}
            className="px-2.5 py-1 rounded-[6px] border border-[#00F59B]/55 bg-[#00F59B]/16 text-[#00F59B] hover:bg-[#00F59B]/26 text-[11px] font-semibold cursor-pointer"
          >
            Use route
          </button>
          <button
            type="button"
            onClick={() => send({ type: "SET_PREVIEW_ROUTE", stops: null })}
            className="px-2 py-1 rounded-[6px] border border-[#94C5E8]/22 bg-[#0D1924] text-[#90A8BC] hover:text-[#EBF4FA] text-[11px] font-semibold cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Bottom Floating JARVIS Command Bar (Only on unobstructed Globe view) */}
      {workspace === "globe" && !overviewOpen && activePanel === "none" && !walkActive && !walkLoading && (
        <div className="fixed bottom-4 left-4 right-[66px] sm:left-1/2 sm:right-auto sm:-translate-x-1/2 sm:w-[540px] sm:max-w-[calc(100vw-160px)] z-30">
          <form
            onSubmit={handleSubmitAsk}
            className="research-entry spatial-glass flex items-center gap-2 p-1.5"
          >
            <Search size={18} className="text-sky-200 ml-2.5 shrink-0" />
            <div className="relative flex-1 min-w-0">
              <input
                id="bottom-ask-input"
                value={askInput}
                onChange={(e) => setAskInput(e.target.value)}
                placeholder=" "
                aria-label="Research a product, material or trade route"
                className="peer w-full h-10 bg-transparent px-1.5 text-sm text-[#EBF4FA] outline-none"
              />
              <label
                htmlFor="bottom-ask-input"
                className="pointer-events-none absolute left-1.5 top-1/2 -translate-y-1/2 text-sm text-[#90A8BC] transition-opacity peer-focus:opacity-0 peer-[:not(:placeholder-shown)]:opacity-0 truncate max-w-full"
              >
                <span className="sm:hidden">Research a product or route</span>
                <span className="hidden sm:inline">Ask about a product, material or trade route</span>
              </label>
            </div>
            <button
              type="submit"
              disabled={!askInput.trim() || busyQuery}
              aria-label="Send"
              className="h-10 w-10 rounded-[8px] border border-[#00F59B]/60 bg-[#00F59B]/18 text-[#00F59B] hover:bg-[#00F59B]/28 flex items-center justify-center cursor-pointer disabled:opacity-40 shrink-0"
            >
              <ArrowUp size={16} />
            </button>
          </form>
        </div>
      )}

      {/* Graph Walk Audio Narration Player (Visible while loading or actively walking on Globe) */}
      {workspace === "globe" && !overviewOpen && (walkActive || walkLoading) && (
        <GraphWalkBar
          stops={walkStops}
          activeIndex={walkIndex}
          playing={walkPlaying}
          loading={walkLoading}
          muted={walkMuted}
          pendingRouteLabels={routeStops.map(
            (s) => byId.get(s.id)?.name.split(",")[0] ?? s.id.toUpperCase()
          )}
          onStartWalk={handleStartWalk}
          onTogglePlay={() => send({ type: "TOGGLE_WALK_PLAY" })}
          onSelectStop={(idx) => {
            const stop = walkStops[idx];
            if (stop) send({ type: "WALK_STEP", index: idx, stopId: stop.id });
          }}
          onPrev={() => {
            const nextIdx = Math.max(0, walkIndex - 1);
            const stop = walkStops[nextIdx];
            if (stop) send({ type: "WALK_STEP", index: nextIdx, stopId: stop.id });
          }}
          onNext={() => {
            const nextIdx = Math.min(
              Math.max(0, walkStops.length - 1),
              walkIndex + 1
            );
            const stop = walkStops[nextIdx];
            if (stop) send({ type: "WALK_STEP", index: nextIdx, stopId: stop.id });
          }}
          onToggleMute={() => send({ type: "TOGGLE_MUTE" })}
          onPauseAndReadFull={handlePauseAndReadFull}
        />
      )}

      {/* Co-Pilot Guided Workspace Tour HUD (Works in both 2D and 360° VR; yields instantly on manual control) */}
      {copilotTour && copilotTour.steps[copilotTour.index] && (
        <div
          role="region"
          aria-label="Co-Pilot Guided Tour"
          className="fixed left-1/2 -translate-x-1/2 top-[68px] z-[65] w-[min(560px,calc(100vw-24px))] rounded-[12px] border border-[#00F59B]/55 bg-[#06141E]/95 backdrop-blur-md shadow-[0_18px_48px_rgba(0,0,0,0.65)] px-3.5 py-2.5 grid gap-1.5 fade-slide-in"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <span className="h-5 px-2 rounded-full bg-[#00F59B]/16 border border-[#00F59B]/45 text-[#00F59B] text-[10px] font-bold uppercase tracking-wider inline-flex items-center gap-1 shrink-0">
                <Sparkles size={10} />
                <span>Co-Pilot</span>
              </span>
              <span className="text-xs font-semibold text-[#EBF4FA] truncate">
                {copilotTour.steps[copilotTour.index].title}
              </span>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              <span className="font-mono-code text-[10px] text-[#90A8BC] mr-1">
                {copilotTour.index + 1}/{copilotTour.steps.length}
              </span>
              <button
                type="button"
                disabled={copilotTour.index === 0}
                onClick={() => stepCopilotTour(-1)}
                aria-label="Previous tour stop"
                className="h-6 w-6 rounded-[6px] border border-[#94C5E8]/22 bg-[#0D1924] text-[#C2D6E6] hover:border-[#38BDF8] flex items-center justify-center cursor-pointer disabled:opacity-35"
              >
                <ChevronLeft size={12} />
              </button>
              <button
                type="button"
                onClick={() =>
                  setCopilotTour((prev) =>
                    prev ? { ...prev, playing: !prev.playing } : null
                  )
                }
                aria-label={copilotTour.playing ? "Pause tour" : "Resume tour"}
                className="h-6 w-6 rounded-[6px] border border-[#00F59B]/45 bg-[#00F59B]/14 text-[#00F59B] flex items-center justify-center cursor-pointer"
              >
                {copilotTour.playing ? <Pause size={11} /> : <Play size={11} />}
              </button>
              <button
                type="button"
                disabled={copilotTour.index >= copilotTour.steps.length - 1}
                onClick={() => stepCopilotTour(1)}
                aria-label="Next tour stop"
                className="h-6 w-6 rounded-[6px] border border-[#94C5E8]/22 bg-[#0D1924] text-[#C2D6E6] hover:border-[#38BDF8] flex items-center justify-center cursor-pointer disabled:opacity-35"
              >
                <ChevronRight size={12} />
              </button>
              <button
                type="button"
                onClick={() => setCopilotTour(null)}
                aria-label="Exit guided tour"
                className="h-6 w-6 rounded-[6px] border border-[#94C5E8]/22 bg-[#0D1924] text-[#90A8BC] hover:text-[#FECACA] hover:border-[#F87171]/50 flex items-center justify-center cursor-pointer"
              >
                <X size={12} />
              </button>
            </div>
          </div>
          <p className="m-0 text-xs text-[#C2D6E6] leading-relaxed">
            {copilotTour.steps[copilotTour.index].narration}
          </p>
        </div>
      )}

      {/* Sources & Ontology Dialog */}
      <Dialog
        open={sourcesModalOpen}
        onOpenChange={(open) => {
          if (!open) send({ type: "CLOSE_OVERLAY" });
        }}
      >
        <DialogContent className="max-w-3xl max-h-[85vh] overflow-y-auto bg-[#FAF9F6] border-[1.5px] border-[#111110]/20 text-[#111110] rounded-[10px]">
          <DialogHeader>
            <DialogTitle className="font-serif-display text-2xl text-[#111110]">
              Sources &amp; Ontology
            </DialogTitle>
          </DialogHeader>
          <Tabs
            value={sourcesTab}
            onValueChange={(v) => setSourcesTab(v as "sources" | "charts")}
          >
            <TabsList className="bg-[#F1EFE9] border border-[#111110]/15">
              <TabsTrigger value="sources">Ontology</TabsTrigger>
              <TabsTrigger value="charts">Analytics</TabsTrigger>
            </TabsList>
            <TabsContent value="sources" className="mt-3">
              <OntologyPane
                data={ontologyQuery.data ?? null}
                onRefresh={async () => {
                  await queryClient.invalidateQueries({ queryKey: ["ontology"] });
                }}
              />
            </TabsContent>
            <TabsContent value="charts" className="mt-3">
              <AnalyticsDashboard
                analytics={analyticsQuery.data ?? null}
                atlas={atlas}
                onOpenGlobe={() => {
                  goToWorkspace("globe");
                  send({ type: "CLOSE_OVERLAY" });
                }}
                onStartNewChat={() => handleStartNewGuide()}
                onGoToGraph={() => setSourcesTab("sources")}
              />
            </TabsContent>
          </Tabs>
        </DialogContent>
      </Dialog>
    </SpatialCockpit>
  );
}
