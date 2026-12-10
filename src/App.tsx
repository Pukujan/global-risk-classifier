import { useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Activity,
  AlertTriangle,
  ArrowUp,
  CalendarClock,
  Check,
  ChevronDown,
  ChevronRight,
  ExternalLink,
  GitBranch,
  Globe,
  MapPin,
  Menu,
  Plus,
  Search,
  X,
} from "lucide-react";
import {
  Bar,
  BarChart,
  Cell,
  ResponsiveContainer,
  XAxis,
  YAxis,
} from "recharts";
import { GlobeCanvas } from "./components/GlobeCanvas.js";
import {
  GraphWalkBar,
  type GraphWalkStopItem,
} from "./components/GraphWalkBar.js";
import {
  AnalyticsDropdown,
  type ComplianceAnalyticsData,
} from "./components/AnalyticsDropdown.js";
import {
  FoldedTurnPill,
  ReadyPromptBar,
  UpcomingLawsCard,
} from "./components/DynamicGuideCards.js";
import type { LocationAnalyticsItem } from "./components/FullScreenGlobe.js";
import { ProductSvgIcon } from "./components/ProductIcons.js";
import { RichAnswerText } from "./components/RichAnswerText.js";
import { VisualBlockView } from "./components/VisualBlocks.js";
import { OntologyPane, type OntologyData } from "./components/OntologyPane.js";
import {
  AnalyticsDashboard,
  type AnalyticsSummaryData,
} from "./components/AnalyticsDashboard.js";
import { Button } from "@/components/ui/button";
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
  ClarifyingFacts,
  JurisdictionSummary,
  MarketAssessmentReport,
  ProductSpec,
  ResearchRunResult,
  RouteStop,
  RouteStopRole,
  VisualBlock,
  VisualStopSummary,
} from "../server/types.js";
import type { ProductTemplate } from "../server/catalog.js";

type FollowUpKind = "llm" | "upcoming";
type PanelTab = "chat" | "location";
type LocationMetricTab = "rules" | "incidents" | "upcoming";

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
  visual?: VisualBlock;
  sources?: Array<{ title: string; url: string }>;
  folded?: boolean;
  walkStopId?: string;
  alternatives?: AlternativesResult;
  alternativesLoading?: boolean;
  alternativesError?: string;
}

const DEFAULT_FACTS: ClarifyingFacts = {
  isStandalone: true,
  isRefurbished: false,
  salesChannel: "online",
  asOfDate: "2026-12-09",
  knownDestination: true,
};

const STARTER_PRODUCTS: ProductTemplate[] = [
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

const ROLE_SLAB: Record<RouteStopRole, { label: string; cls: string }> = {
  origin: {
    label: "Made",
    cls: "bg-[#DBE9F5] text-[#103252] border-[#103252]/25",
  },
  transit: {
    label: "Transit",
    cls: "bg-[#F6E4C4] text-[#4F3205] border-[#4F3205]/25",
  },
  sell: {
    label: "Sell",
    cls: "bg-[#D7ECE2] text-[#083D2C] border-[#083D2C]/25",
  },
};

function buildProductSpec(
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

function nextRole(role: RouteStopRole): RouteStopRole {
  if (role === "origin") return "transit";
  if (role === "transit") return "sell";
  return "origin";
}

function normalizeSavedLocations(locs: string[]): RouteStop[] {
  if (!locs || locs.length === 0) {
    return [
      { id: "cn", role: "origin" },
      { id: "sg", role: "transit" },
      { id: "nyc", role: "sell" },
    ];
  }
  if (locs.length === 1) return [{ id: locs[0], role: "sell" }];
  return locs.map((id, idx) => ({
    id,
    role:
      idx === 0
        ? "origin"
        : idx === locs.length - 1
        ? "sell"
        : "transit",
  }));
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
  return out;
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
      const title = String(
        obj.title ?? obj.name ?? obj.label ?? `Alternative ${idx + 1}`
      ).trim();
      const summary = String(
        obj.whyBetter ?? obj.summary ?? obj.reason ?? obj.rationale ?? obj.note ?? ""
      ).trim();
      routes.push({
        id: String(obj.id ?? `alt-${idx}`),
        title,
        summary,
        stops,
      });
    });
  }

  const prose = typeof raw.prose === "string" ? raw.prose.trim() : undefined;
  return { prose: prose || undefined, avoid: avoidList, routes };
}

function matchAtlasLocation(
  text: string,
  atlas: JurisdictionSummary[]
): JurisdictionSummary | null {
  const clean = text.trim().toLowerCase();
  if (!clean || clean.length < 2) return null;

  const aliases: Record<string, string> = {
    uae: "ae",
    "united arab emirates": "ae",
    nyc: "nyc",
    "new york city": "nyc",
    "new york": "nyc",
    uk: "london",
    "united kingdom": "london",
    london: "london",
    usa: "nyc",
    "united states": "nyc",
    canada: "toronto",
    toronto: "toronto",
    china: "cn",
    singapore: "sg",
    germany: "de",
    france: "fr",
    netherlands: "nl",
    japan: "jp",
    taiwan: "tw",
    "south korea": "kr",
    korea: "kr",
    "saudi arabia": "sa",
    california: "ca",
    texas: "tx",
    "new jersey": "nj",
    buffalo: "buffalo",
    tokyo: "tokyo",
    osaka: "osaka",
  };

  if (aliases[clean]) {
    const exact = atlas.find((j) => j.id === aliases[clean]);
    if (exact) return exact;
  }

  for (const loc of atlas) {
    if (["nys", "us", "eu"].includes(loc.id)) continue;
    const shortName = loc.name.split(",")[0].toLowerCase();
    if (
      clean === loc.id.toLowerCase() ||
      clean === loc.code.toLowerCase() ||
      clean === shortName ||
      clean === loc.name.toLowerCase()
    ) {
      return loc;
    }
  }
  return null;
}

export default function App() {
  const queryClient = useQueryClient();

  const [isMobile, setIsMobile] = useState<boolean>(() =>
    typeof window !== "undefined" ? window.innerWidth < 640 : false
  );

  // Floating drawers, popovers, modals
  const [menuDrawerOpen, setMenuDrawerOpen] = useState(false);
  const [productMenuOpen, setProductMenuOpen] = useState(false);
  const [routeMenuOpen, setRouteMenuOpen] = useState(false);
  const [analyticsDropdownOpen, setAnalyticsDropdownOpen] = useState(false);
  const [sourcesModalOpen, setSourcesModalOpen] = useState(false);
  const [sourcesTab, setSourcesTab] = useState<"sources" | "charts">("sources");

  // Left floating Legora panel
  const [panelOpen, setPanelOpen] = useState(false);
  const [panelTab, setPanelTab] = useState<PanelTab>("chat");
  const [selectedLocationId, setSelectedLocationId] = useState<string | null>(
    null
  );
  const [activeLocationMetric, setActiveLocationMetric] =
    useState<LocationMetricTab>("rules");
  const [locationQuestion, setLocationQuestion] = useState("");

  // Active workspace / route / product state
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const [selectedProducts, setSelectedProducts] = useState<ProductSpec[]>(() => [
    buildProductSpec(STARTER_PRODUCTS[0], DEFAULT_FACTS.salesChannel),
  ]);
  const [routeStops, setRouteStops] = useState<RouteStop[]>([
    { id: "cn", role: "origin" },
    { id: "sg", role: "transit" },
    { id: "nyc", role: "sell" },
  ]);
  const [previewStops, setPreviewStops] = useState<RouteStop[] | null>(null);
  const [focusLocationId, setFocusLocationId] = useState<string | null>(null);
  const [facts, setFacts] = useState<ClarifyingFacts>(DEFAULT_FACTS);

  // Omnibox & inline custom/place inputs
  const [omniboxInput, setOmniboxInput] = useState("");
  const [omniboxFocused, setOmniboxFocused] = useState(false);
  const [customItemInput, setCustomItemInput] = useState("");
  const [placeSearchInput, setPlaceSearchInput] = useState("");

  // Chat turns
  const [followUps, setFollowUps] = useState<FollowUpTurn[]>([]);
  const [busyQuery, setBusyQuery] = useState(false);

  // Graph Walk narration state
  const [walkStops, setWalkStops] = useState<GraphWalkStopItem[]>([]);
  const [walkIndex, setWalkIndex] = useState(0);
  const [walkPlaying, setWalkPlaying] = useState(false);
  const [walkLoading, setWalkLoading] = useState(false);
  const [walkMuted, setWalkMuted] = useState(false);

  const omniboxRef = useRef<HTMLDivElement | null>(null);
  const analyticsRef = useRef<HTMLDivElement | null>(null);
  const chatScrollRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const mq = window.matchMedia("(max-width: 639px)");
    const update = () => setIsMobile(mq.matches);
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
    enabled: analyticsDropdownOpen,
  });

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
      setActiveSessionId(data.session.id);
      queryClient.invalidateQueries({ queryKey: ["sessions"] });
    },
  });

  const atlas = locationsQuery.data?.atlas ?? [];
  const sessions = sessionsQuery.data?.sessions ?? [];
  const locationMetrics = locationMetricsQuery.data?.locations ?? [];

  const selectableAtlas = useMemo(
    () => atlas.filter((j) => !["nys", "us", "eu"].includes(j.id)),
    [atlas]
  );
  const byId = useMemo(() => new Map(atlas.map((j) => [j.id, j])), [atlas]);
  const metricsById = useMemo(
    () => new Map(locationMetrics.map((m) => [m.id, m])),
    [locationMetrics]
  );

  // Esc & outside-click dismissal across floating layers
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (sourcesModalOpen) return;
      if (menuDrawerOpen) {
        setMenuDrawerOpen(false);
        return;
      }
      if (analyticsDropdownOpen) {
        setAnalyticsDropdownOpen(false);
        return;
      }
      if (productMenuOpen || routeMenuOpen) {
        setProductMenuOpen(false);
        setRouteMenuOpen(false);
        return;
      }
      if (panelOpen) {
        setPanelOpen(false);
      }
    };

    const onDocMouseDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (omniboxRef.current && !omniboxRef.current.contains(target)) {
        setProductMenuOpen(false);
        setRouteMenuOpen(false);
        setOmniboxFocused(false);
      }
      if (
        analyticsDropdownOpen &&
        analyticsRef.current &&
        !analyticsRef.current.contains(target)
      ) {
        setAnalyticsDropdownOpen(false);
      }
    };

    document.addEventListener("keydown", onKeyDown);
    document.addEventListener("mousedown", onDocMouseDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("mousedown", onDocMouseDown);
    };
  }, [
    sourcesModalOpen,
    menuDrawerOpen,
    analyticsDropdownOpen,
    productMenuOpen,
    routeMenuOpen,
    panelOpen,
  ]);

  // Reset walk narration when route or products change
  const routeKey = routeStops.map((s) => `${s.id}:${s.role}`).join("|");
  const productsKey = selectedProducts.map((p) => `${p.type}:${p.name}`).join("|");
  useEffect(() => {
    setWalkStops([]);
    setWalkIndex(0);
    setWalkPlaying(false);
  }, [routeKey, productsKey]);

  // Sync globe camera whenever active walk stop advances
  useEffect(() => {
    if (walkStops.length === 0) return;
    const stop = walkStops[walkIndex];
    if (stop?.id) {
      setFocusLocationId(stop.id);
    }
  }, [walkStops, walkIndex]);

  const effectiveProducts = useMemo(
    () =>
      selectedProducts.length > 0
        ? selectedProducts
        : [buildProductSpec(STARTER_PRODUCTS[0], facts.salesChannel)],
    [selectedProducts, facts.salesChannel]
  );

  const productTriggerLabel = useMemo(() => {
    if (selectedProducts.length === 0) return "Product";
    if (selectedProducts.length === 1) return selectedProducts[0].name;
    return `${selectedProducts[0].name} +${selectedProducts.length - 1}`;
  }, [selectedProducts]);

  const routeTriggerLabel = useMemo(() => {
    if (routeStops.length === 0) return "Route";
    return routeStops
      .map((s) => byId.get(s.id)?.code ?? s.id.toUpperCase())
      .join(" → ");
  }, [routeStops, byId]);

  const omniboxPlaceMatches = useMemo(() => {
    const q = omniboxInput.trim().toLowerCase();
    if (!omniboxFocused || q.length < 2 || q.includes("?")) return [];
    if (q.split(/\s+/).length > 3) return [];
    return selectableAtlas
      .filter(
        (j) =>
          j.name.toLowerCase().includes(q) ||
          j.code.toLowerCase().includes(q) ||
          j.id.toLowerCase().includes(q)
      )
      .slice(0, 4);
  }, [omniboxInput, omniboxFocused, selectableAtlas]);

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
    return [
      { label: "E-bike", count: selectedMetrics.categories.ebike },
      { label: "Battery", count: selectedMetrics.categories.battery },
      { label: "Charger", count: selectedMetrics.categories.charger },
      { label: "Chip", count: selectedMetrics.categories.chip },
    ];
  }, [selectedMetrics]);

  const scrollChatToBottom = () => {
    requestAnimationFrame(() => {
      if (chatScrollRef.current) {
        chatScrollRef.current.scrollTop = chatScrollRef.current.scrollHeight;
      }
    });
  };

  const ensureSessionId = async (): Promise<string> => {
    if (activeSessionId) return activeSessionId;
    const created = await createSessionMutation.mutateAsync(
      effectiveProducts[0]?.name ?? "New guide"
    );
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

  const handleSelectLocationOnGlobe = (loc: JurisdictionSummary) => {
    setProductMenuOpen(false);
    setRouteMenuOpen(false);
    setAnalyticsDropdownOpen(false);
    setSelectedLocationId(loc.id);
    setFocusLocationId(loc.id);
    setActiveLocationMetric("rules");
    setPanelTab("location");
    setPanelOpen(true);
  };

  const handleStartNewGuide = () => {
    setActiveSessionId(null);
    setSelectedProducts([
      buildProductSpec(STARTER_PRODUCTS[0], DEFAULT_FACTS.salesChannel),
    ]);
    setRouteStops([
      { id: "cn", role: "origin" },
      { id: "sg", role: "transit" },
      { id: "nyc", role: "sell" },
    ]);
    setPreviewStops(null);
    setFocusLocationId(null);
    setFacts(DEFAULT_FACTS);
    setFollowUps([]);
    setWalkStops([]);
    setWalkIndex(0);
    setWalkPlaying(false);
    setPanelOpen(false);
    setMenuDrawerOpen(false);
    setProductMenuOpen(false);
    setRouteMenuOpen(false);
  };

  const handleOpenSavedSession = async (s: ChatSession) => {
    setMenuDrawerOpen(false);
    setActiveSessionId(s.id);
    setSelectedProducts(
      s.selectedProduct
        ? [s.selectedProduct]
        : [buildProductSpec(STARTER_PRODUCTS[0], DEFAULT_FACTS.salesChannel)]
    );
    setFacts(s.facts ?? DEFAULT_FACTS);
    setRouteStops(normalizeSavedLocations(s.selectedLocations));
    setPreviewStops(null);
    setFocusLocationId(null);

    const r = await fetch(`/api/sessions/${s.id}`);
    const data = (await r.json()) as { messages?: ChatMessage[] };
    const textMsgs = (data.messages ?? []).filter((m) => m.kind === "text");
    const lastAssistant = [...textMsgs]
      .reverse()
      .find((m) => m.role === "assistant");
    const lastUser = [...textMsgs].reverse().find((m) => m.role === "user");
    if (lastAssistant) {
      setFollowUps([
        {
          id: `loaded-${Date.now()}`,
          userText: lastUser?.content ?? "Saved guide",
          kind: "llm",
          answer: lastAssistant.content,
          folded: false,
        },
      ]);
      setPanelTab("chat");
      setPanelOpen(true);
    } else {
      setFollowUps([]);
      setPanelOpen(false);
    }
  };

  const handleToggleProductTemplate = (tpl: ProductTemplate) => {
    const exists = selectedProducts.some((p) => p.type === tpl.type);
    const next = exists
      ? selectedProducts.filter((p) => p.type !== tpl.type)
      : [...selectedProducts, buildProductSpec(tpl, facts.salesChannel)];
    setSelectedProducts(next);
  };

  const handleAddCustomProduct = (e: React.FormEvent) => {
    e.preventDefault();
    const name = customItemInput.trim();
    if (!name) return;
    const customSpec: ProductSpec = {
      id: `prod-custom-${Date.now()}`,
      name,
      type: "custom",
      isStandalone: true,
      salesChannel: facts.salesChannel,
    };
    setSelectedProducts((prev) => [...prev, customSpec]);
    setCustomItemInput("");
  };

  const handleToggleStop = (id: string) => {
    setPreviewStops(null);
    setRouteStops((prev) => {
      if (prev.some((s) => s.id === id)) {
        return prev.length > 1 ? prev.filter((s) => s.id !== id) : prev;
      }
      const role: RouteStopRole = prev.length === 0 ? "origin" : "sell";
      return [...prev, { id, role }];
    });
  };

  const handleCycleStopRole = (index: number) => {
    setPreviewStops(null);
    setRouteStops((prev) =>
      prev.map((s, i) => (i === index ? { ...s, role: nextRole(s.role) } : s))
    );
  };

  const handleRemoveStopAt = (index: number) => {
    setPreviewStops(null);
    setRouteStops((prev) =>
      prev.length > 1 ? prev.filter((_, i) => i !== index) : prev
    );
  };

  const handleAsk = async (
    kind: FollowUpKind,
    userText: string,
    overrideStops?: RouteStop[],
    overrideProducts?: ProductSpec[]
  ) => {
    if (busyQuery) return;
    setBusyQuery(true);
    setProductMenuOpen(false);
    setRouteMenuOpen(false);
    setAnalyticsDropdownOpen(false);
    setPanelTab("chat");
    setPanelOpen(true);

    try {
      const targetStops = overrideStops ?? routeStops;
      const activeProds = overrideProducts ?? effectiveProducts;

      if (kind === "upcoming") {
        const reports = await fetchAssessments(targetStops, activeProds);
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
        scrollChatToBottom();
        return;
      }

      const sid = await ensureSessionId();
      const cachedReports =
        [...followUps].reverse().find((t) => t.reports?.length)?.reports ?? [];
      const historyPayload = followUps.flatMap((t) => {
        const out: Array<{ role: "user" | "assistant"; content: string }> = [
          { role: "user", content: t.userText },
        ];
        if (t.answer) out.push({ role: "assistant", content: t.answer });
        return out;
      });

      const res = await fetch("/api/chat/ask", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sessionId: sid,
          question: userText,
          products: activeProds,
          routeStops: targetStops,
          facts,
          history: historyPayload,
          cachedReports,
        }),
      });
      const json = (await res.json()) as {
        answer?: string;
        visual?: VisualBlock;
        roleStops?: VisualStopSummary[];
        sources?: Array<{ title: string; url: string }>;
        reports?: MarketAssessmentReport[];
      };

      setFollowUps((prev) => [
        ...prev.map((turn) => ({ ...turn, folded: true })),
        {
          id: `turn_${Date.now()}`,
          userText,
          kind: "llm",
          answer:
            json.answer ??
            "Could not reach the assistant right now. Try again in a moment.",
          visual: json.visual,
          roleStops: json.roleStops,
          sources: json.sources,
          reports: json.reports,
          folded: false,
        },
      ]);
      scrollChatToBottom();
    } finally {
      setBusyQuery(false);
    }
  };

  const handleSubmitOmnibox = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = omniboxInput.trim();
    if (!q || busyQuery) return;
    setOmniboxInput("");
    setOmniboxFocused(false);

    const lower = q.toLowerCase();
    let activeProds = selectedProducts;
    if (activeProds.length === 0) {
      const match =
        lower.includes("chip") || lower.includes("semi")
          ? STARTER_PRODUCTS[3]
          : lower.includes("charger")
          ? STARTER_PRODUCTS[2]
          : lower.includes("bike")
          ? STARTER_PRODUCTS[0]
          : STARTER_PRODUCTS[1];
      activeProds = [buildProductSpec(match, facts.salesChannel)];
      setSelectedProducts(activeProds);
    }

    await handleAsk("llm", q, undefined, activeProds);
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
      if (!res.ok) {
        throw new Error(String(json.error ?? "Unavailable"));
      }
      const parsed = normalizeAlternativesResponse(json);
      setFollowUps((prev) =>
        prev.map((t) =>
          t.id === turnId
            ? {
                ...t,
                alternativesLoading: false,
                alternatives: parsed,
              }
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
    if (walkLoading) return;
    setWalkLoading(true);
    setProductMenuOpen(false);
    setRouteMenuOpen(false);
    setAnalyticsDropdownOpen(false);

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
        setWalkIndex(0);
        setWalkPlaying(true);
        setFocusLocationId(rawStops[0].id);
      }
    } finally {
      setWalkLoading(false);
    }
  };

  const handlePauseAndReadFull = () => {
    setWalkPlaying(false);
    const stop = walkStops[walkIndex];
    if (!stop) return;

    setFocusLocationId(stop.id);
    setPanelTab("chat");
    setPanelOpen(true);

    setFollowUps((prev) => {
      const existing = prev.find((t) => t.walkStopId === stop.id);
      if (existing) {
        return prev.map((t) =>
          t.id === existing.id ? { ...t, folded: false } : { ...t, folded: true }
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

  const handleChatContentClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const el = e.target as Element | null;
    if (!el || el.closest("a") || el.closest("button")) return;

    // Click inside VisualWhiteboard SVG node
    const svgGroup = el.closest("g");
    if (svgGroup && svgGroup.closest("svg")) {
      const text = svgGroup.textContent ?? "";
      for (const loc of selectableAtlas) {
        const shortName = loc.name.split(",")[0];
        if (
          text.includes(shortName) ||
          text.includes(loc.name) ||
          text.includes(loc.code)
        ) {
          setFocusLocationId(loc.id);
          return;
        }
      }
    }

    // Click on highlighted inline text or code span naming a country/city
    const inlineEl = el.closest("strong, code, em");
    if (inlineEl?.textContent) {
      const matched = matchAtlasLocation(inlineEl.textContent, selectableAtlas);
      if (matched) {
        setFocusLocationId(matched.id);
      }
    }
  };

  const handleAdoptRoute = async (stops: RouteStop[]) => {
    setRouteStops(stops);
    setPreviewStops(null);
    setFocusLocationId(null);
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
    const shortName = selectedLoc.name.split(",")[0];
    await handleAsk("llm", `${shortName}: ${q}`);
  };

  const primaryType = effectiveProducts[0]?.type ?? "ebike";
  const inRoute = selectedLoc
    ? routeStops.some((s) => s.id === selectedLoc.id)
    : false;
  const selectedRouteIndex = selectedLoc
    ? routeStops.findIndex((s) => s.id === selectedLoc.id)
    : -1;

  return (
    <div className="fixed inset-0 overflow-hidden bg-[#131E29] text-[#111110]">
      {/* Full-Bleed Interactive 3D Globe + 2D Map */}
      <GlobeCanvas
        atlas={atlas}
        routeStops={routeStops}
        previewStops={previewStops}
        focusLocationId={focusLocationId}
        paused={isMobile && (panelOpen || sourcesModalOpen)}
        onSelectLocation={handleSelectLocationOnGlobe}
      />

      {/* Top-Left Floating Google Maps Omnibox + 2 Compact Dropdowns */}
      <div
        ref={omniboxRef}
        className="fixed top-4 left-4 z-30 w-[390px] max-w-[calc(100vw-124px)]"
      >
        <form
          onSubmit={handleSubmitOmnibox}
          className="rounded-[10px] border-[1.5px] border-[#111110]/22 bg-[#FAF9F6] shadow-[2px_2px_0_rgba(17,17,16,0.16)] p-1.5 flex items-center gap-1.5 relative"
        >
          <Search size={16} className="text-[#3D3C38] ml-1.5 shrink-0" />
          <div className="relative flex-1 min-w-0">
            <input
              id="omnibox-ask-input"
              value={omniboxInput}
              onFocus={() => setOmniboxFocused(true)}
              onChange={(e) => {
                setOmniboxInput(e.target.value);
                setOmniboxFocused(true);
              }}
              placeholder=" "
              aria-label="Ask or search places"
              className="peer w-full h-9 bg-transparent px-1.5 text-sm text-[#111110] outline-none"
            />
            <label
              htmlFor="omnibox-ask-input"
              className="pointer-events-none absolute left-1.5 top-1/2 -translate-y-1/2 text-sm text-[#3D3C38] transition-opacity peer-focus:opacity-0 peer-[:not(:placeholder-shown)]:opacity-0 truncate max-w-full"
            >
              Ask or search
            </label>
          </div>
          <Button
            type="submit"
            variant="brand"
            size="icon"
            disabled={!omniboxInput.trim() || busyQuery}
            aria-label="Send"
            className="h-9 w-9 shrink-0"
          >
            <ArrowUp size={16} />
          </Button>
        </form>

        {/* Instant Place Match Popover while searching */}
        {omniboxPlaceMatches.length > 0 && (
          <div className="mt-1.5 rounded-[10px] border-[1.5px] border-[#111110]/22 bg-[#FFFFFF] shadow-[2px_2px_0_rgba(17,17,16,0.14)] p-1 grid gap-0.5 fade-slide-in">
            {omniboxPlaceMatches.map((loc) => (
              <button
                key={loc.id}
                type="button"
                onClick={() => {
                  setOmniboxInput("");
                  setOmniboxFocused(false);
                  handleSelectLocationOnGlobe(loc);
                }}
                className="w-full px-2.5 py-2 rounded-[8px] flex items-center justify-between gap-2 text-left text-xs font-medium text-[#111110] hover:bg-[#F1EFE9] cursor-pointer"
              >
                <span className="flex items-center gap-2 min-w-0">
                  <MapPin size={13} className="text-[#0B4F3A] shrink-0" />
                  <span className="truncate">{loc.name}</span>
                </span>
                <span className="font-mono-code text-[11px] text-[#3D3C38] shrink-0">
                  {loc.code}
                </span>
              </button>
            ))}
          </div>
        )}

        {/* 2 Compact Dropdown Triggers */}
        <div className="mt-2 flex items-center gap-2">
          <button
            type="button"
            aria-expanded={productMenuOpen}
            onClick={() => {
              setRouteMenuOpen(false);
              setAnalyticsDropdownOpen(false);
              setProductMenuOpen((v) => !v);
            }}
            className={`h-[36px] px-2.5 rounded-[8px] border-[1.5px] text-xs font-semibold flex items-center gap-1.5 cursor-pointer shadow-[2px_2px_0_rgba(17,17,16,0.14)] transition-colors max-w-[50%] ${
              productMenuOpen
                ? "bg-[#0B4F3A] text-[#FAF9F6] border-[#0B4F3A]"
                : "bg-[#FAF9F6] text-[#111110] border-[#111110]/22 hover:bg-[#F1EFE9]"
            }`}
          >
            <span className="truncate">{productTriggerLabel}</span>
            <ChevronDown size={14} className="shrink-0" />
          </button>

          <button
            type="button"
            aria-expanded={routeMenuOpen}
            onClick={() => {
              setProductMenuOpen(false);
              setAnalyticsDropdownOpen(false);
              setRouteMenuOpen((v) => !v);
            }}
            className={`h-[36px] px-2.5 rounded-[8px] border-[1.5px] text-xs font-semibold flex items-center justify-between gap-1.5 cursor-pointer shadow-[2px_2px_0_rgba(17,17,16,0.14)] transition-colors min-w-0 flex-1 ${
              routeMenuOpen
                ? "bg-[#0B4F3A] text-[#FAF9F6] border-[#0B4F3A]"
                : "bg-[#FAF9F6] text-[#111110] border-[#111110]/22 hover:bg-[#F1EFE9]"
            }`}
          >
            <span className="truncate font-mono-code text-[11px]">
              {routeTriggerLabel}
            </span>
            <ChevronDown size={14} className="shrink-0" />
          </button>
        </div>

        {/* Product Dropdown */}
        {productMenuOpen && (
          <div className="mt-2 w-[390px] max-w-[calc(100vw-32px)] rounded-[10px] border-[1.5px] border-[#111110]/22 bg-[#FFFFFF] shadow-[3px_3px_0_rgba(17,17,16,0.16)] p-3 grid gap-2.5 fade-slide-in">
            <div className="grid grid-cols-2 gap-2">
              {STARTER_PRODUCTS.map((tpl) => {
                const active = selectedProducts.some(
                  (p) => p.type === tpl.type
                );
                return (
                  <button
                    key={tpl.id}
                    type="button"
                    onClick={() => handleToggleProductTemplate(tpl)}
                    className={`p-2.5 rounded-[8px] border-[1.5px] text-left flex items-center gap-2 cursor-pointer transition-colors relative ${
                      active
                        ? "border-[#0B4F3A] bg-[#D7ECE2] text-[#083D2C]"
                        : "border-[#111110]/18 bg-[#FAF9F6] text-[#111110] hover:bg-[#F1EFE9]"
                    }`}
                  >
                    <span className="shrink-0">
                      <ProductSvgIcon type={tpl.type} />
                    </span>
                    <span className="text-xs font-semibold leading-tight flex-1">
                      {tpl.name}
                    </span>
                    {active && <Check size={13} strokeWidth={2.5} />}
                  </button>
                );
              })}
            </div>

            {selectedProducts.some((p) => p.type === "custom") && (
              <div className="flex flex-wrap gap-1.5">
                {selectedProducts
                  .filter((p) => p.type === "custom")
                  .map((p) => (
                    <span
                      key={p.id}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[8px] border border-[#083D2C]/25 bg-[#D7ECE2] text-xs font-semibold text-[#083D2C]"
                    >
                      <span>{p.name}</span>
                      <button
                        type="button"
                        aria-label={`Remove ${p.name}`}
                        onClick={() =>
                          setSelectedProducts((prev) =>
                            prev.filter((item) => item.id !== p.id)
                          )
                        }
                        className="cursor-pointer hover:opacity-70"
                      >
                        <X size={12} />
                      </button>
                    </span>
                  ))}
              </div>
            )}

            <form
              onSubmit={handleAddCustomProduct}
              className="flex items-center gap-1.5 pt-1 border-t border-[#111110]/12"
            >
              <div className="relative flex-1 min-w-0">
                <input
                  id="custom-product-input"
                  value={customItemInput}
                  onChange={(e) => setCustomItemInput(e.target.value)}
                  placeholder=" "
                  aria-label="Custom item"
                  className="peer w-full h-9 rounded-[8px] border-[1.5px] border-[#111110]/20 bg-[#FAF9F6] px-2.5 text-xs text-[#111110] outline-none focus:border-[#0B4F3A]"
                />
                <label
                  htmlFor="custom-product-input"
                  className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-xs text-[#3D3C38] transition-opacity peer-focus:opacity-0 peer-[:not(:placeholder-shown)]:opacity-0"
                >
                  Custom item
                </label>
              </div>
              <Button
                type="submit"
                variant="brand"
                size="sm"
                disabled={!customItemInput.trim()}
              >
                <Plus size={13} />
                <span>Add</span>
              </Button>
            </form>
          </div>
        )}

        {/* Route Dropdown */}
        {routeMenuOpen && (
          <div className="mt-2 w-[390px] max-w-[calc(100vw-32px)] max-h-[68vh] overflow-y-auto rounded-[10px] border-[1.5px] border-[#111110]/22 bg-[#FFFFFF] shadow-[3px_3px_0_rgba(17,17,16,0.16)] p-3 grid gap-3 fade-slide-in">
            <div className="grid gap-1.5">
              {routeStops.map((stop, idx) => {
                const loc = byId.get(stop.id);
                const name = loc?.name.split(",")[0] ?? stop.id;
                const roleMeta = ROLE_SLAB[stop.role];
                return (
                  <div
                    key={`${stop.id}-${idx}`}
                    className="flex items-center justify-between gap-2 rounded-[8px] border border-[#111110]/15 bg-[#FAF9F6] px-2.5 py-1.5"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        if (loc) setFocusLocationId(loc.id);
                      }}
                      className="text-xs font-semibold text-[#111110] truncate hover:text-[#0B4F3A] cursor-pointer text-left flex-1"
                    >
                      {name}
                    </button>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleCycleStopRole(idx)}
                        aria-label={`Change role for ${name}`}
                        className={`px-2 py-1 rounded-[6px] border text-[11px] font-semibold cursor-pointer ${roleMeta.cls}`}
                      >
                        {roleMeta.label}
                      </button>
                      {routeStops.length > 1 && (
                        <button
                          type="button"
                          aria-label={`Remove ${name}`}
                          onClick={() => handleRemoveStopAt(idx)}
                          className="h-7 w-7 rounded-[6px] border border-[#111110]/15 bg-[#FFFFFF] text-[#3D3C38] hover:text-[#111110] flex items-center justify-center cursor-pointer"
                        >
                          <X size={12} />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="grid gap-1.5 pt-2 border-t border-[#111110]/12">
              <div className="relative">
                <input
                  id="route-place-search"
                  value={placeSearchInput}
                  onChange={(e) => setPlaceSearchInput(e.target.value)}
                  placeholder=" "
                  aria-label="Add place"
                  className="peer w-full h-9 rounded-[8px] border-[1.5px] border-[#111110]/20 bg-[#FAF9F6] px-3 text-xs text-[#111110] outline-none focus:border-[#0B4F3A]"
                />
                <label
                  htmlFor="route-place-search"
                  className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-xs text-[#3D3C38] transition-opacity peer-focus:opacity-0 peer-[:not(:placeholder-shown)]:opacity-0"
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
                      const nextRoleVal: RouteStopRole =
                        routeStops.length === 0 ? "origin" : "sell";
                      setPreviewStops(null);
                      setRouteStops((prev) => [
                        ...prev,
                        { id: loc.id, role: nextRoleVal },
                      ]);
                      setPlaceSearchInput("");
                    }}
                    className="px-2 py-1.5 rounded-[6px] border border-[#111110]/14 bg-[#FAF9F6] hover:bg-[#F1EFE9] text-left text-xs font-medium text-[#111110] flex items-center justify-between gap-1 cursor-pointer"
                  >
                    <span className="truncate">{loc.name.split(",")[0]}</span>
                    <Plus size={12} className="text-[#0B4F3A] shrink-0" />
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-1.5 pt-2 border-t border-[#111110]/12">
              {ROUTE_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => {
                    setPreviewStops(null);
                    setRouteStops(preset.stops);
                    setFocusLocationId(null);
                    setRouteMenuOpen(false);
                  }}
                  className="px-2.5 py-2 rounded-[8px] border border-[#111110]/16 bg-[#FAF9F6] hover:bg-[#D7ECE2] hover:border-[#083D2C]/30 text-left text-xs font-medium text-[#111110] cursor-pointer transition-colors"
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Top-Right Floating Icon Pair */}
      <div
        ref={analyticsRef}
        className="fixed top-4 right-4 z-30 flex items-center gap-2"
      >
        <button
          type="button"
          aria-label="Analytics"
          onClick={() => {
            setProductMenuOpen(false);
            setRouteMenuOpen(false);
            setMenuDrawerOpen(false);
            setAnalyticsDropdownOpen((v) => !v);
          }}
          className={`h-[40px] px-3 rounded-[8px] border-[1.5px] text-xs font-semibold flex items-center gap-1.5 cursor-pointer shadow-[2px_2px_0_rgba(17,17,16,0.16)] transition-colors ${
            analyticsDropdownOpen
              ? "bg-[#0B4F3A] text-[#FAF9F6] border-[#0B4F3A]"
              : "bg-[#FAF9F6] text-[#111110] border-[#111110]/22 hover:bg-[#F1EFE9]"
          }`}
        >
          <Activity size={15} />
          <span className="hidden sm:inline">Analytics</span>
        </button>

        <button
          type="button"
          aria-label="Menu"
          onClick={() => {
            setProductMenuOpen(false);
            setRouteMenuOpen(false);
            setAnalyticsDropdownOpen(false);
            setMenuDrawerOpen((v) => !v);
          }}
          className="h-[40px] w-[40px] rounded-[8px] border-[1.5px] border-[#111110]/22 bg-[#FAF9F6] text-[#111110] hover:bg-[#F1EFE9] shadow-[2px_2px_0_rgba(17,17,16,0.16)] flex items-center justify-center cursor-pointer"
        >
          <Menu size={17} />
        </button>

        {analyticsDropdownOpen && (
          <AnalyticsDropdown
            data={complianceAnalyticsQuery.data ?? null}
            onOpenFullGlobe={() => {
              setAnalyticsDropdownOpen(false);
              setPanelOpen(false);
              setFocusLocationId(null);
            }}
            onClose={() => setAnalyticsDropdownOpen(false)}
          />
        )}
      </div>

      {/* Left Floating Legora Reading / Chat / Location Panel */}
      {panelOpen && (
        <aside className="fixed top-[116px] left-4 bottom-20 w-[390px] max-w-[calc(100vw-32px)] z-20 rounded-[10px] border-[1.5px] border-[#111110]/22 bg-[#FAF9F6] shadow-[3px_3px_0_rgba(17,17,16,0.18)] flex flex-col overflow-hidden fade-slide-in">
          {/* 2-Tab Header + Close */}
          <div className="px-3 py-2 shrink-0 border-b border-[#111110]/15 bg-[#FFFFFF] flex items-center justify-between gap-2">
            <div className="grid grid-cols-2 gap-1 flex-1 bg-[#F1EFE9] p-1 rounded-[8px] border border-[#111110]/12">
              <button
                type="button"
                onClick={() => setPanelTab("chat")}
                className={`h-[32px] rounded-[6px] text-xs font-semibold cursor-pointer transition-colors ${
                  panelTab === "chat"
                    ? "bg-[#0B4F3A] text-[#FAF9F6]"
                    : "text-[#3D3C38] hover:text-[#111110]"
                }`}
              >
                Chat
              </button>
              <button
                type="button"
                onClick={() => setPanelTab("location")}
                className={`h-[32px] rounded-[6px] text-xs font-semibold cursor-pointer transition-colors ${
                  panelTab === "location"
                    ? "bg-[#0B4F3A] text-[#FAF9F6]"
                    : "text-[#3D3C38] hover:text-[#111110]"
                }`}
              >
                Location
              </button>
            </div>

            <button
              type="button"
              aria-label="Close panel"
              onClick={() => setPanelOpen(false)}
              className="h-[34px] w-[34px] rounded-[8px] border border-[#111110]/18 bg-[#FAF9F6] text-[#111110] hover:bg-[#F1EFE9] flex items-center justify-center cursor-pointer shrink-0"
            >
              <X size={15} />
            </button>
          </div>

          {/* Chat Tab (kept mounted so scroll position persists across tab switches) */}
          <div
            ref={chatScrollRef}
            onClick={handleChatContentClick}
            className={
              panelTab === "chat"
                ? "flex-1 overflow-y-auto p-3.5 grid gap-4 content-start"
                : "hidden"
            }
          >
            {followUps.length === 0 && !busyQuery && (
              <ReadyPromptBar
                primaryProductType={primaryType}
                busyQuery={busyQuery}
                onAskChip={(kind, label) => handleAsk(kind, label)}
              />
            )}

            {followUps.map((turn, idx) => {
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
                    <div className="max-w-[88%] rounded-[8px] border-[1.5px] border-[#111110]/18 bg-[#ECEAE2] px-3 py-2 text-sm text-[#111110]">
                      {turn.userText}
                    </div>
                  </div>

                  {turn.folded ? (
                    <FoldedTurnPill
                      icon="list"
                      title={turn.visual?.title ?? turn.userText}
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
                          {turnStops.map((st, sIdx) => {
                            const roleMeta = ROLE_SLAB[st.role];
                            return (
                              <button
                                key={`${st.id}-${sIdx}`}
                                type="button"
                                onClick={() => setFocusLocationId(st.id)}
                                className={`inline-flex items-center gap-1 px-2 py-1 rounded-[6px] border text-[11px] font-semibold cursor-pointer hover:opacity-85 ${roleMeta.cls}`}
                              >
                                <MapPin size={11} />
                                <span>{st.name}</span>
                              </button>
                            );
                          })}
                        </div>
                      )}

                      {turn.kind === "upcoming" && turn.reports && (
                        <UpcomingLawsCard reports={turn.reports} />
                      )}

                      {turn.kind === "llm" && turn.answer && (
                        <>
                          <RichAnswerText
                            text={turn.answer}
                            sources={turn.sources}
                          />
                          {turn.visual && (
                            <VisualBlockView block={turn.visual} />
                          )}
                        </>
                      )}

                      {isLatest && turn.kind === "llm" && !busyQuery && (
                        <div className="pt-1 grid gap-2.5">
                          {!turn.alternatives && (
                            <div>
                              <Button
                                type="button"
                                variant="secondary"
                                size="sm"
                                disabled={turn.alternativesLoading}
                                onClick={() =>
                                  handleSuggestAlternatives(turn.id)
                                }
                              >
                                <GitBranch size={14} />
                                <span>
                                  {turn.alternativesLoading
                                    ? "Checking..."
                                    : "Suggest alternatives"}
                                </span>
                              </Button>
                            </div>
                          )}

                          {turn.alternativesError && (
                            <div className="rounded-[8px] border border-[#7A2318]/25 bg-[#F8E3DF] px-3 py-2 text-xs text-[#7A2318]">
                              {turn.alternativesError}
                            </div>
                          )}

                          {turn.alternatives && (
                            <div className="grid gap-2.5 fade-slide-in">
                              {turn.alternatives.prose && (
                                <p className="m-0 text-xs text-[#3D3C38] leading-relaxed">
                                  {turn.alternatives.prose}
                                </p>
                              )}
                              {turn.alternatives.avoid.length > 0 && (
                                <div className="rounded-[8px] border-[1.5px] border-[#7A2318]/25 bg-[#F8E3DF] p-3 grid gap-1.5">
                                  <strong className="text-xs font-semibold text-[#7A2318]">
                                    What to avoid
                                  </strong>
                                  <ul className="m-0 pl-4 grid gap-1 text-xs text-[#7A2318]">
                                    {turn.alternatives.avoid.map((item, aIdx) => (
                                      <li key={aIdx}>{item}</li>
                                    ))}
                                  </ul>
                                </div>
                              )}

                              {turn.alternatives.routes.length > 0 && (
                                <div className="grid gap-2">
                                  <strong className="text-xs font-semibold text-[#111110]">
                                    Alternative routes
                                  </strong>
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
                                        className="rounded-[8px] border-[1.5px] border-[#111110]/20 bg-[#FFFFFF] shadow-[2px_2px_0_rgba(17,17,16,0.10)] p-3 grid gap-2"
                                      >
                                        <div className="text-xs font-semibold text-[#111110]">
                                          {alt.title}
                                        </div>
                                        <div className="flex flex-wrap gap-1">
                                          {alt.stops.map((st, stIdx) => {
                                            const name =
                                              byId
                                                .get(st.id)
                                                ?.name.split(",")[0] ?? st.id;
                                            return (
                                              <span
                                                key={`${st.id}-${stIdx}`}
                                                className={`px-1.5 py-0.5 rounded-[6px] border text-[11px] font-semibold ${ROLE_SLAB[st.role].cls}`}
                                              >
                                                {name}
                                              </span>
                                            );
                                          })}
                                        </div>
                                        {alt.summary && (
                                          <p className="m-0 text-xs text-[#3D3C38] leading-relaxed">
                                            {alt.summary}
                                          </p>
                                        )}
                                        <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                                          <Button
                                            type="button"
                                            variant={
                                              isPreviewing
                                                ? "default"
                                                : "secondary"
                                            }
                                            size="xs"
                                            onClick={() => {
                                              if (isPreviewing) {
                                                setPreviewStops(null);
                                              } else {
                                                setPreviewStops(alt.stops);
                                                setFocusLocationId(null);
                                              }
                                            }}
                                          >
                                            <span>
                                              {isPreviewing
                                                ? "Hide preview"
                                                : "Preview on globe"}
                                            </span>
                                          </Button>
                                          <Button
                                            type="button"
                                            variant="brand"
                                            size="xs"
                                            onClick={() =>
                                              handleAdoptRoute(alt.stops)
                                            }
                                          >
                                            <span>Use this route</span>
                                          </Button>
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
                  )}
                </div>
              );
            })}

            {busyQuery && (
              <div className="flex items-center gap-2 text-sm text-[#3D3C38] fade-slide-in">
                <Globe size={15} className="text-[#0B4F3A] animate-spin" />
                <span>Working</span>
              </div>
            )}
          </div>

          {/* Location Tab (kept mounted so scroll position persists across tab switches) */}
          <div
            className={
              panelTab === "location"
                ? "flex-1 flex flex-col overflow-hidden"
                : "hidden"
            }
          >
            {selectedLoc && selectedMetrics ? (
              <>
                <div className="flex-1 overflow-y-auto p-4 grid gap-3.5 content-start">
                  <div className="flex items-start justify-between gap-2">
                    <h2 className="font-serif-display text-[28px] leading-[1.08] text-[#111110] m-0">
                      {selectedLoc.name}
                    </h2>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {inRoute && selectedRouteIndex >= 0 && (
                        <button
                          type="button"
                          onClick={() =>
                            handleCycleStopRole(selectedRouteIndex)
                          }
                          aria-label="Cycle route role"
                          className={`min-h-[34px] px-2 rounded-[8px] border text-xs font-semibold cursor-pointer ${
                            ROLE_SLAB[routeStops[selectedRouteIndex].role].cls
                          }`}
                        >
                          {ROLE_SLAB[routeStops[selectedRouteIndex].role].label}
                        </button>
                      )}
                      <Button
                        type="button"
                        variant={inRoute ? "secondary" : "brand"}
                        size="xs"
                        onClick={() => handleToggleStop(selectedLoc.id)}
                      >
                        {inRoute ? "In route" : "Add stop"}
                      </Button>
                    </div>
                  </div>

                  {/* Clickable Rules / Incidents / Upcoming Slabs */}
                  <div className="grid grid-cols-3 gap-2">
                    <button
                      type="button"
                      onClick={() => setActiveLocationMetric("rules")}
                      className={`text-left rounded-[8px] border-[1.5px] px-2.5 py-2 cursor-pointer transition-colors ${
                        activeLocationMetric === "rules"
                          ? "border-[#083D2C] bg-[#D7ECE2]"
                          : "border-[#083D2C]/20 bg-[#D7ECE2]/70 hover:bg-[#D7ECE2]"
                      }`}
                    >
                      <span className="text-[11px] font-medium text-[#083D2C] block">
                        Rules
                      </span>
                      <strong className="text-base font-semibold text-[#083D2C]">
                        {selectedMetrics.totalRules}
                      </strong>
                    </button>

                    <button
                      type="button"
                      onClick={() => setActiveLocationMetric("incidents")}
                      className={`text-left rounded-[8px] border-[1.5px] px-2.5 py-2 cursor-pointer transition-colors ${
                        activeLocationMetric === "incidents"
                          ? "border-[#7A2318] bg-[#F8E3DF]"
                          : "border-[#7A2318]/20 bg-[#F8E3DF]/70 hover:bg-[#F8E3DF]"
                      }`}
                    >
                      <span className="text-[11px] font-medium text-[#7A2318] block">
                        Incidents
                      </span>
                      <strong className="text-base font-semibold text-[#7A2318]">
                        {selectedMetrics.incidentsCount}
                      </strong>
                    </button>

                    <button
                      type="button"
                      onClick={() => setActiveLocationMetric("upcoming")}
                      className={`text-left rounded-[8px] border-[1.5px] px-2.5 py-2 cursor-pointer transition-colors ${
                        activeLocationMetric === "upcoming"
                          ? "border-[#4F3205] bg-[#F6E4C4]"
                          : "border-[#4F3205]/20 bg-[#F6E4C4]/70 hover:bg-[#F6E4C4]"
                      }`}
                    >
                      <span className="text-[11px] font-medium text-[#4F3205] block">
                        Upcoming
                      </span>
                      <strong className="text-base font-semibold text-[#4F3205]">
                        {selectedMetrics.upcomingCount}
                      </strong>
                    </button>
                  </div>

                  {/* Rules by product Recharts bar chart */}
                  {activeLocationMetric === "rules" && (
                    <div className="grid gap-1.5">
                      <span className="text-xs font-semibold text-[#111110]">
                        Rules by product
                      </span>
                      <div className="h-32 w-full rounded-[8px] border-[1.5px] border-[#111110]/15 bg-[#FFFFFF] p-2">
                        <ResponsiveContainer width="100%" height="100%">
                          <BarChart
                            data={locationChartData}
                            margin={{ top: 4, right: 6, left: -24, bottom: 0 }}
                          >
                            <XAxis
                              dataKey="label"
                              tick={{ fill: "#3D3C38", fontSize: 11 }}
                              axisLine={false}
                              tickLine={false}
                            />
                            <YAxis
                              tick={{ fill: "#3D3C38", fontSize: 10 }}
                              axisLine={false}
                              tickLine={false}
                              allowDecimals={false}
                            />
                            <Bar dataKey="count" radius={[4, 4, 0, 0]}>
                              {locationChartData.map((entry, idx) => (
                                <Cell
                                  key={entry.label}
                                  fill={idx % 2 === 0 ? "#0B4F3A" : "#235C8D"}
                                />
                              ))}
                            </Bar>
                          </BarChart>
                        </ResponsiveContainer>
                      </div>
                    </div>
                  )}

                  {activeLocationMetric === "incidents" && (
                    <div className="grid gap-1.5">
                      {selectedMetrics.incidents.length === 0 ? (
                        <div className="rounded-[8px] border border-[#111110]/14 bg-[#FFFFFF] px-3 py-2 text-xs text-[#3D3C38]">
                          None active
                        </div>
                      ) : (
                        selectedMetrics.incidents.map((inc, idx) => (
                          <a
                            key={idx}
                            href={inc.sourceUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="rounded-[8px] border border-[#7A2318]/25 bg-[#F8E3DF]/70 hover:bg-[#F8E3DF] px-3 py-2 text-xs text-[#7A2318] font-medium flex items-center justify-between gap-2"
                          >
                            <span className="flex items-center gap-1.5 min-w-0">
                              <AlertTriangle size={13} className="shrink-0" />
                              <span className="truncate">{inc.title}</span>
                            </span>
                            <ExternalLink size={12} className="shrink-0" />
                          </a>
                        ))
                      )}
                    </div>
                  )}

                  {activeLocationMetric === "upcoming" && (
                    <div className="grid gap-1.5">
                      {selectedMetrics.upcoming.length === 0 ? (
                        <div className="rounded-[8px] border border-[#111110]/14 bg-[#FFFFFF] px-3 py-2 text-xs text-[#3D3C38]">
                          None tracked
                        </div>
                      ) : (
                        selectedMetrics.upcoming.map((u, idx) => (
                          <a
                            key={idx}
                            href={u.sourceUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="rounded-[8px] border border-[#4F3205]/25 bg-[#F6E4C4]/65 hover:bg-[#F6E4C4] px-3 py-2 text-xs text-[#4F3205] font-medium flex items-center justify-between gap-2"
                          >
                            <span className="flex items-center gap-1.5 min-w-0">
                              <CalendarClock size={13} className="shrink-0" />
                              <span className="truncate">
                                {u.title} — {u.timeline}
                              </span>
                            </span>
                            <ExternalLink size={12} className="shrink-0" />
                          </a>
                        ))
                      )}
                    </div>
                  )}

                  {/* Clickable Standard Codes */}
                  {selectedMetrics.standards.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {selectedMetrics.standards.slice(0, 6).map((std) => (
                        <button
                          key={std}
                          type="button"
                          onClick={() =>
                            handleAsk(
                              "llm",
                              `Explain ${std} in ${selectedLoc.name.split(",")[0]} in plain English`
                            )
                          }
                          className="font-mono-code text-[11px] font-medium px-2.5 py-1.5 rounded-[6px] border-[1.5px] border-[#111110]/20 bg-[#FFFFFF] hover:bg-[#0B4F3A] hover:text-[#FAF9F6] text-[#111110] cursor-pointer transition-colors"
                        >
                          {std}
                        </button>
                      ))}
                    </div>
                  )}

                  {selectedMetrics.sources.length > 0 && (
                    <div className="flex flex-wrap gap-2">
                      {selectedMetrics.sources.slice(0, 2).map((src) => (
                        <a
                          key={src.url}
                          href={src.url}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-xs font-medium text-[#0B4F3A] underline underline-offset-2"
                        >
                          <span>{src.title}</span>
                          <ExternalLink size={11} />
                        </a>
                      ))}
                    </div>
                  )}
                </div>

                {/* Quick bottom input for this country */}
                <form
                  onSubmit={handleAskInLocation}
                  className="p-2.5 shrink-0 border-t border-[#111110]/15 bg-[#FFFFFF] flex items-center gap-1.5"
                >
                  <div className="relative flex-1 min-w-0">
                    <input
                      id="location-ask-input"
                      value={locationQuestion}
                      onChange={(e) => setLocationQuestion(e.target.value)}
                      placeholder=" "
                      aria-label={`Ask about ${selectedLoc.name.split(",")[0]}`}
                      className="peer w-full h-10 rounded-[8px] border-[1.5px] border-[#111110]/20 bg-[#FAF9F6] px-3 text-sm text-[#111110] outline-none focus:border-[#0B4F3A]"
                    />
                    <label
                      htmlFor="location-ask-input"
                      className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-xs text-[#3D3C38] transition-opacity peer-focus:opacity-0 peer-[:not(:placeholder-shown)]:opacity-0 truncate max-w-[calc(100%-24px)]"
                    >
                      Ask about {selectedLoc.name.split(",")[0]}
                    </label>
                  </div>
                  <Button
                    type="submit"
                    variant="brand"
                    size="icon"
                    disabled={!locationQuestion.trim() || busyQuery}
                    aria-label="Send"
                    className="h-10 w-10 shrink-0"
                  >
                    <ArrowUp size={15} />
                  </Button>
                </form>
              </>
            ) : (
              <div className="flex-1 overflow-y-auto p-3.5 grid gap-2 content-start">
                <div className="grid grid-cols-2 gap-1.5">
                  {selectableAtlas.map((loc) => (
                    <button
                      key={loc.id}
                      type="button"
                      onClick={() => handleSelectLocationOnGlobe(loc)}
                      className="px-3 py-2.5 rounded-[8px] border-[1.5px] border-[#111110]/16 bg-[#FFFFFF] hover:bg-[#D7ECE2] text-left text-xs font-medium text-[#111110] flex items-center justify-between gap-1.5 cursor-pointer"
                    >
                      <span className="truncate">{loc.name.split(",")[0]}</span>
                      <span className="font-mono-code text-[11px] text-[#3D3C38]">
                        {loc.code}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        </aside>
      )}

      {/* Slide-Over Saved Guides Drawer + Brand Board + Sources & Ontology */}
      {menuDrawerOpen && (
        <>
          <div
            onClick={() => setMenuDrawerOpen(false)}
            className="fixed inset-0 bg-[#111110]/35 z-40"
          />
          <aside className="fixed inset-y-0 right-0 w-80 max-w-[88vw] bg-[#FFFFFF] border-l-[1.5px] border-[#111110]/22 z-50 flex flex-col p-4 gap-3 shadow-xl fade-slide-in">
            <div className="flex items-center justify-between">
              <h2 className="font-serif-display text-2xl text-[#111110] m-0">
                Saved guides
              </h2>
              <button
                type="button"
                aria-label="Close"
                onClick={() => setMenuDrawerOpen(false)}
                className="h-9 w-9 rounded-[8px] border border-[#111110]/18 bg-[#FAF9F6] flex items-center justify-center text-[#111110] hover:bg-[#F1EFE9] cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>

            <Button
              type="button"
              variant="brand"
              className="w-full justify-start"
              onClick={handleStartNewGuide}
            >
              <Plus size={15} />
              <span>New guide</span>
            </Button>

            <div className="flex-1 overflow-y-auto grid gap-1.5 content-start">
              {sessions.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => handleOpenSavedSession(s)}
                  className={`w-full text-left px-3 py-2.5 rounded-[8px] text-xs font-medium truncate cursor-pointer border transition-colors ${
                    s.id === activeSessionId
                      ? "bg-[#D7ECE2] text-[#083D2C] border-[#083D2C]/25"
                      : "bg-[#FAF9F6] text-[#111110] border-[#111110]/14 hover:bg-[#F1EFE9]"
                  }`}
                >
                  {s.title}
                </button>
              ))}
            </div>

            <div className="pt-3 border-t border-[#111110]/14 grid gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setMenuDrawerOpen(false);
                  setSourcesTab("sources");
                  setSourcesModalOpen(true);
                }}
                className="w-full flex items-center justify-between px-3 py-2.5 rounded-[8px] border border-[#111110]/16 bg-[#FAF9F6] text-xs font-semibold text-[#111110] hover:bg-[#F1EFE9] cursor-pointer"
              >
                <span>Sources &amp; Ontology</span>
                <ChevronRight size={14} className="text-[#3D3C38]" />
              </button>
              <a
                href="/moodboard.html"
                target="_blank"
                rel="noreferrer"
                onClick={() => setMenuDrawerOpen(false)}
                className="w-full flex items-center justify-between px-3 py-2.5 rounded-[8px] border border-[#111110]/16 bg-[#FAF9F6] text-xs font-semibold text-[#0B4F3A] hover:bg-[#F1EFE9]"
              >
                <span>Brand Board</span>
                <ExternalLink size={14} />
              </a>
            </div>
          </aside>
        </>
      )}

      {/* Bottom-Center Graph Walk Narration Player */}
      <GraphWalkBar
        stops={walkStops}
        activeIndex={walkIndex}
        playing={walkPlaying}
        loading={walkLoading}
        muted={walkMuted}
        onStartWalk={handleStartWalk}
        onTogglePlay={() => setWalkPlaying((p) => !p)}
        onPrev={() => setWalkIndex((i) => Math.max(0, i - 1))}
        onNext={() =>
          setWalkIndex((i) => Math.min(Math.max(0, walkStops.length - 1), i + 1))
        }
        onToggleMute={() => setWalkMuted((m) => !m)}
        onPauseAndReadFull={handlePauseAndReadFull}
      />

      {/* Sources & Ontology Dialog */}
      <Dialog open={sourcesModalOpen} onOpenChange={setSourcesModalOpen}>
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
                  setSourcesModalOpen(false);
                  setPanelOpen(false);
                  setFocusLocationId(null);
                }}
                onStartNewChat={() => {
                  setSourcesModalOpen(false);
                  handleStartNewGuide();
                }}
                onGoToGraph={() => setSourcesTab("sources")}
              />
            </TabsContent>
          </Tabs>
        </DialogContent>
      </Dialog>
    </div>
  );
}
