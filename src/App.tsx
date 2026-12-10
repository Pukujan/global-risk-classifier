import { useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Activity,
  ArrowUp,
  ChevronRight,
  ExternalLink,
  Globe,
  Maximize2,
  PanelLeft,
  Plus,
  SlidersHorizontal,
  X,
} from "lucide-react";
import {
  FoldedTurnPill,
  InlineRouteGlobeCard,
  ProductPickerWidget,
  ReadyPromptBar,
  UpcomingLawsCard,
} from "./components/DynamicGuideCards.js";
import { RichAnswerText } from "./components/RichAnswerText.js";
import { VisualBlockView } from "./components/VisualBlocks.js";
import {
  AnalyticsDropdown,
  type AnalyticsDropdownData,
  type TraceItem,
} from "./components/AnalyticsDropdown.js";
import {
  FullScreenGlobe,
  type LocationAnalyticsItem,
} from "./components/FullScreenGlobe.js";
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
} from "../server/types.js";
import type { ProductTemplate } from "../server/catalog.js";

type FollowUpKind = "llm" | "upcoming";

interface FollowUpTurn {
  id: string;
  userText: string;
  kind: FollowUpKind;
  reports?: MarketAssessmentReport[];
  answer?: string;
  visual?: VisualBlock;
  sources?: Array<{ title: string; url: string }>;
  folded?: boolean;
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

function defaultStopsForProduct(type: ProductSpec["type"]): RouteStop[] {
  if (type === "semiconductor") {
    return [
      { id: "tw", role: "origin" },
      { id: "jp", role: "transit" },
      { id: "ae", role: "sell" },
    ];
  }
  if (type === "ebike") {
    return [
      { id: "cn", role: "origin" },
      { id: "sg", role: "transit" },
      { id: "nyc", role: "sell" },
    ];
  }
  return [
    { id: "cn", role: "origin" },
    { id: "nyc", role: "sell" },
  ];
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

export default function App() {
  const queryClient = useQueryClient();

  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [popoverOpen, setPopoverOpen] = useState(false);
  const [analyticsDropdownOpen, setAnalyticsDropdownOpen] = useState(false);
  const [fullGlobeOpen, setFullGlobeOpen] = useState(false);
  const [sourcesModalOpen, setSourcesModalOpen] = useState(false);
  const [sourcesTab, setSourcesTab] = useState<"sources" | "charts">("sources");

  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const [selectedProducts, setSelectedProducts] = useState<ProductSpec[]>([]);
  const [routeStops, setRouteStops] = useState<RouteStop[]>([
    { id: "cn", role: "origin" },
    { id: "sg", role: "transit" },
    { id: "nyc", role: "sell" },
  ]);
  const [facts, setFacts] = useState<ClarifyingFacts>(DEFAULT_FACTS);

  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [globeFolded, setGlobeFolded] = useState(false);
  const [followUps, setFollowUps] = useState<FollowUpTurn[]>([]);
  const [chatInput, setChatInput] = useState("");
  const [busyQuery, setBusyQuery] = useState(false);

  const scrollRef = useRef<HTMLDivElement | null>(null);
  const popoverRef = useRef<HTMLDivElement | null>(null);
  const analyticsRef = useRef<HTMLDivElement | null>(null);

  const locationsQuery = useQuery<{ atlas: JurisdictionSummary[] }>({
    queryKey: ["locations"],
    queryFn: async () => (await fetch("/api/locations/search")).json(),
  });

  const sessionsQuery = useQuery<{ sessions: ChatSession[] }>({
    queryKey: ["sessions"],
    queryFn: async () => (await fetch("/api/sessions")).json(),
  });

  const ontologyQuery = useQuery<OntologyData>({
    queryKey: ["ontology"],
    queryFn: async () => (await fetch("/api/ontology")).json(),
    enabled: sourcesModalOpen,
  });

  const analyticsQuery = useQuery<AnalyticsSummaryData & AnalyticsDropdownData>({
    queryKey: ["analytics"],
    queryFn: async () => (await fetch("/api/analytics/summary")).json(),
    enabled: sourcesModalOpen || analyticsDropdownOpen,
  });

  const tracesQuery = useQuery<{
    traces: TraceItem[];
    graphStats?: { totalVertices?: number };
  }>({
    queryKey: ["traces"],
    queryFn: async () => (await fetch("/api/traces")).json(),
    enabled: analyticsDropdownOpen,
  });

  const locationMetricsQuery = useQuery<{ locations: LocationAnalyticsItem[] }>({
    queryKey: ["location-metrics"],
    queryFn: async () => (await fetch("/api/analytics/locations")).json(),
    enabled: fullGlobeOpen,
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

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setPopoverOpen(false);
        setAnalyticsDropdownOpen(false);
        setSidebarOpen(false);
      }
    };
    const onDocClick = (e: MouseEvent) => {
      if (
        popoverOpen &&
        popoverRef.current &&
        !popoverRef.current.contains(e.target as Node)
      ) {
        setPopoverOpen(false);
      }
      if (
        analyticsDropdownOpen &&
        analyticsRef.current &&
        !analyticsRef.current.contains(e.target as Node)
      ) {
        setAnalyticsDropdownOpen(false);
      }
    };
    document.addEventListener("keydown", onKeyDown);
    document.addEventListener("mousedown", onDocClick);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("mousedown", onDocClick);
    };
  }, [popoverOpen, analyticsDropdownOpen]);

  const atlas = locationsQuery.data?.atlas ?? [];
  const sessions = sessionsQuery.data?.sessions ?? [];
  const byId = useMemo(() => new Map(atlas.map((j) => [j.id, j])), [atlas]);

  const routeLabel = useMemo(() => {
    if (routeStops.length === 0) return "Route";
    return routeStops
      .map((s) => byId.get(s.id)?.name.split(",")[0] ?? s.id)
      .join(" → ");
  }, [byId, routeStops]);

  const scrollToBottom = () => {
    requestAnimationFrame(() => {
      if (scrollRef.current) {
        scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
      }
    });
  };

  const ensureSessionId = async (): Promise<string> => {
    if (activeSessionId) return activeSessionId;
    const created = await createSessionMutation.mutateAsync(
      selectedProducts[0]?.name ?? "New guide"
    );
    return created.session.id;
  };

  const syncSessionPatch = async (
    sid: string,
    patch: Partial<ChatSession>
  ) => {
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
    const list =
      overrideProducts ??
      (selectedProducts.length > 0
        ? selectedProducts
        : [buildProductSpec(STARTER_PRODUCTS[0], facts.salesChannel)]);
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
    setActiveSessionId(null);
    setSelectedProducts([]);
    setRouteStops([
      { id: "cn", role: "origin" },
      { id: "sg", role: "transit" },
      { id: "nyc", role: "sell" },
    ]);
    setFacts(DEFAULT_FACTS);
    setStep(1);
    setGlobeFolded(false);
    setFollowUps([]);
    setSidebarOpen(false);
    setPopoverOpen(false);
  };

  const handleOpenSavedSession = async (s: ChatSession) => {
    setSidebarOpen(false);
    setActiveSessionId(s.id);
    setSelectedProducts(s.selectedProduct ? [s.selectedProduct] : []);
    setFacts(s.facts ?? DEFAULT_FACTS);
    setRouteStops(normalizeSavedLocations(s.selectedLocations));
    const r = await fetch(`/api/sessions/${s.id}`);
    const data = (await r.json()) as { messages?: ChatMessage[] };
    const textMsgs = (data.messages ?? []).filter((m) => m.kind === "text");
    if (s.selectedProduct) {
      setStep(3);
      setGlobeFolded(true);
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
      } else {
        setFollowUps([]);
      }
    } else {
      setStep(1);
      setGlobeFolded(false);
      setFollowUps([]);
    }
  };

  const handleToggleProductTemplate = (tpl: ProductTemplate) => {
    const exists = selectedProducts.some((p) => p.type === tpl.type);
    const next = exists
      ? selectedProducts.filter((p) => p.type !== tpl.type)
      : [...selectedProducts, buildProductSpec(tpl, facts.salesChannel)];
    setSelectedProducts(next);

    if (next.length === 1 && step === 1) {
      setRouteStops(defaultStopsForProduct(next[0].type));
    }
  };

  const handleAddCustomProduct = (name: string) => {
    const customSpec: ProductSpec = {
      id: `prod-custom-${Date.now()}`,
      name,
      type: "custom",
      isStandalone: true,
      salesChannel: facts.salesChannel,
    };
    setSelectedProducts((prev) => [...prev, customSpec]);
  };

  const handleRemoveProduct = (id: string) => {
    setSelectedProducts((prev) => prev.filter((p) => p.id !== id));
  };

  const handleProceedToGlobe = async () => {
    if (selectedProducts.length === 0) return;
    setStep(2);
    setGlobeFolded(false);
    scrollToBottom();
    const sid = await ensureSessionId();
    await syncSessionPatch(sid, {
      selectedProduct: selectedProducts[0],
      selectedLocations: routeStops.map((s) => s.id),
      title: `${selectedProducts[0].name} — ${routeLabel}`,
    });
  };

  const handleToggleStop = (id: string) => {
    setRouteStops((prev) => {
      if (prev.some((s) => s.id === id)) {
        return prev.length > 1 ? prev.filter((s) => s.id !== id) : prev;
      }
      const role: RouteStopRole = prev.length === 0 ? "origin" : "sell";
      return [...prev, { id, role }];
    });
  };

  const handleCycleStopRole = (index: number) => {
    setRouteStops((prev) =>
      prev.map((s, i) => (i === index ? { ...s, role: nextRole(s.role) } : s))
    );
  };

  const handleRemoveStopAt = (index: number) => {
    setRouteStops((prev) =>
      prev.length > 1 ? prev.filter((_, i) => i !== index) : prev
    );
  };

  const handleDropProductAtJurisdiction = async (
    tpl: ProductTemplate,
    loc: JurisdictionSummary
  ) => {
    const spec = buildProductSpec(tpl, facts.salesChannel);
    setSelectedProducts((prev) =>
      prev.some((p) => p.type === spec.type) ? prev : [...prev, spec]
    );
    const nextStops: RouteStop[] = routeStops.some((s) => s.id === loc.id)
      ? routeStops
      : [
          ...routeStops,
          { id: loc.id, role: routeStops.length === 0 ? "origin" : "sell" },
        ];
    setRouteStops(nextStops);
    if (step < 2) setStep(2);

    const sid = await ensureSessionId();
    await syncSessionPatch(sid, {
      selectedProduct: spec,
      selectedLocations: nextStops.map((s) => s.id),
      title: `${spec.name} — ${loc.name.split(",")[0]}`,
    });
  };

  const handleContinueFromGlobe = () => {
    setGlobeFolded(true);
    setStep(3);
    scrollToBottom();
  };

  const handleAsk = async (
    kind: FollowUpKind,
    userText: string,
    overrideStops?: RouteStop[],
    overrideProducts?: ProductSpec[]
  ) => {
    if (busyQuery) return;
    setBusyQuery(true);
    setGlobeFolded(true);
    setStep(3);

    try {
      const targetStops = overrideStops ?? routeStops;

      if (kind === "upcoming") {
        const reports = await fetchAssessments(targetStops, overrideProducts);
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
        scrollToBottom();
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
          products: overrideProducts ?? selectedProducts,
          routeStops: targetStops,
          facts,
          history: historyPayload,
          cachedReports,
        }),
      });
      const json = (await res.json()) as {
        answer?: string;
        visual?: VisualBlock;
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
          sources: json.sources,
          reports: json.reports,
          folded: false,
        },
      ]);
      scrollToBottom();
    } finally {
      setBusyQuery(false);
    }
  };

  const handleSendChat = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = chatInput.trim();
    if (!q || busyQuery) return;
    setChatInput("");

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

  const primaryType = selectedProducts[0]?.type ?? "ebike";

  return (
    <div className="min-h-[100dvh] h-[100dvh] w-full flex flex-col bg-[#FAF9F6] text-[#111110] overflow-hidden relative">
      {/* Minimal Legora Header */}
      <header className="h-14 shrink-0 border-b border-[#111110]/15 px-4 flex items-center justify-between gap-2 bg-[#FFFFFF] z-20 relative">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            aria-label="Open menu"
            onClick={() => setSidebarOpen((v) => !v)}
            className="h-10 w-10 rounded-[8px] border-[1.5px] border-[#111110]/18 bg-[#FAF9F6] text-[#111110] hover:bg-[#F1EFE9] flex items-center justify-center cursor-pointer shrink-0"
          >
            <PanelLeft size={17} />
          </button>
          <button
            type="button"
            onClick={handleStartNewGuide}
            className="text-base font-semibold tracking-tight text-[#111110] truncate cursor-pointer"
          >
            Global Risk Guide
          </button>
        </div>

        <div className="flex items-center gap-2 relative">
          <button
            type="button"
            aria-label="Full screen globe"
            onClick={() => {
              setAnalyticsDropdownOpen(false);
              setPopoverOpen(false);
              setFullGlobeOpen(true);
            }}
            className="h-10 w-10 rounded-[8px] border-[1.5px] border-[#111110]/18 bg-[#FAF9F6] text-[#0B4F3A] hover:bg-[#F1EFE9] flex items-center justify-center cursor-pointer"
          >
            <Maximize2 size={16} />
          </button>

          <div className="relative" ref={analyticsRef}>
            <button
              type="button"
              aria-label="Analytics and traces"
              onClick={() => {
                setPopoverOpen(false);
                setAnalyticsDropdownOpen((v) => !v);
              }}
              className={`h-10 px-3 rounded-[8px] border-[1.5px] text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors ${
                analyticsDropdownOpen
                  ? "bg-[#0B4F3A] text-[#FAF9F6] border-[#0B4F3A]"
                  : "border-[#111110]/18 bg-[#FAF9F6] text-[#111110] hover:bg-[#F1EFE9]"
              }`}
            >
              <Activity size={15} />
              <span className="hidden sm:inline">Analytics</span>
            </button>

            {analyticsDropdownOpen && (
              <AnalyticsDropdown
                analytics={analyticsQuery.data ?? null}
                traces={tracesQuery.data?.traces ?? []}
                totalVertices={tracesQuery.data?.graphStats?.totalVertices ?? 0}
                onOpenFullGlobe={() => setFullGlobeOpen(true)}
                onOpenOntology={() => {
                  setSourcesTab("sources");
                  setSourcesModalOpen(true);
                }}
                onClose={() => setAnalyticsDropdownOpen(false)}
              />
            )}
          </div>

          <div className="relative" ref={popoverRef}>
            <button
              type="button"
              aria-label="Options"
              onClick={() => {
                setAnalyticsDropdownOpen(false);
                setPopoverOpen((v) => !v);
              }}
              className="h-10 w-10 rounded-[8px] border-[1.5px] border-[#111110]/18 bg-[#FAF9F6] text-[#111110] hover:bg-[#F1EFE9] flex items-center justify-center cursor-pointer"
            >
              <SlidersHorizontal size={16} />
            </button>

            {popoverOpen && (
              <div className="absolute right-0 top-12 w-60 rounded-[10px] border-[1.5px] border-[#111110]/20 bg-[#FFFFFF] p-2.5 shadow-[3px_3px_0_rgba(17,17,16,0.14)] grid gap-1.5 z-40 fade-slide-in">
                <button
                  type="button"
                  onClick={() => {
                    setPopoverOpen(false);
                    setSourcesTab("sources");
                    setSourcesModalOpen(true);
                  }}
                  className="w-full flex items-center justify-between px-3 py-2 rounded-[8px] text-sm font-medium text-[#111110] hover:bg-[#F1EFE9] cursor-pointer"
                >
                  <span>Sources &amp; Ontology</span>
                  <ChevronRight size={14} className="text-[#3D3C38]" />
                </button>
                <a
                  href="/moodboard.html"
                  target="_blank"
                  rel="noreferrer"
                  onClick={() => setPopoverOpen(false)}
                  className="w-full flex items-center justify-between px-3 py-2 rounded-[8px] text-sm font-medium text-[#0B4F3A] hover:bg-[#F1EFE9]"
                >
                  <span>Brand Board</span>
                  <ExternalLink size={14} />
                </a>
              </div>
            )}
          </div>
        </div>
      </header>

      {/* Slide-Over Sessions Drawer */}
      {sidebarOpen && (
        <>
          <div
            onClick={() => setSidebarOpen(false)}
            className="fixed inset-0 bg-[#111110]/35 z-30"
          />
          <aside className="fixed inset-y-0 left-0 w-72 max-w-[85vw] bg-[#FFFFFF] border-r-[1.5px] border-[#111110]/20 z-40 flex flex-col p-4 gap-3 shadow-xl">
            <div className="flex items-center justify-between">
              <span className="text-sm font-semibold text-[#111110]">
                Saved guides
              </span>
              <button
                type="button"
                aria-label="Close"
                onClick={() => setSidebarOpen(false)}
                className="h-9 w-9 rounded-[8px] border border-[#111110]/18 flex items-center justify-center text-[#111110] hover:bg-[#F1EFE9] cursor-pointer"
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
                      : "bg-[#FAF9F6] text-[#111110] border-[#111110]/12 hover:bg-[#F1EFE9]"
                  }`}
                >
                  {s.title}
                </button>
              ))}
            </div>
          </aside>
        </>
      )}

      {/* Calm Single-Column Chat Stream */}
      <main
        ref={scrollRef}
        className="flex-1 overflow-y-auto px-4 py-6 sm:py-8"
      >
        <div className="max-w-3xl mx-auto grid gap-6">
          {/* Step 1: Product Picker */}
          {step === 1 && (
            <ProductPickerWidget
              products={STARTER_PRODUCTS}
              selectedProducts={selectedProducts}
              onToggleTemplate={handleToggleProductTemplate}
              onAddCustomProduct={handleAddCustomProduct}
              onRemoveProduct={handleRemoveProduct}
              onContinue={handleProceedToGlobe}
              hasAdvanced={false}
            />
          )}

          {/* Step 2: Role-Aware 3D Globe (Folds automatically at Step 3) */}
          {step >= 2 && (
            <>
              {globeFolded ? (
                <FoldedTurnPill
                  icon="globe"
                  title={routeLabel}
                  actionLabel="Open map"
                  onExpand={() => setGlobeFolded(false)}
                />
              ) : (
                <InlineRouteGlobeCard
                  atlas={atlas}
                  routeStops={routeStops}
                  selectedProducts={selectedProducts}
                  quickProducts={STARTER_PRODUCTS}
                  onSetRouteStops={setRouteStops}
                  onToggleStop={handleToggleStop}
                  onCycleStopRole={handleCycleStopRole}
                  onRemoveStopAt={handleRemoveStopAt}
                  onAddCustomProduct={handleAddCustomProduct}
                  onRemoveProduct={handleRemoveProduct}
                  onSelectProductQuick={(tpl) => {
                    const spec = buildProductSpec(tpl, facts.salesChannel);
                    setSelectedProducts((prev) =>
                      prev.some((p) => p.type === spec.type)
                        ? prev
                        : [...prev, spec]
                    );
                  }}
                  onDropProductAtJurisdiction={handleDropProductAtJurisdiction}
                  onContinue={handleContinueFromGlobe}
                />
              )}
            </>
          )}

          {/* Step 3: Clean Quick Prompts when ready */}
          {step >= 3 && followUps.length === 0 && !busyQuery && (
            <ReadyPromptBar
              primaryProductType={primaryType}
              busyQuery={busyQuery}
              onAskChip={(kind, label) => handleAsk(kind, label)}
            />
          )}

          {/* Dynamic Visual + Prose Conversation Turns */}
          {followUps.map((turn) => (
            <div key={turn.id} className="grid gap-4">
              <div className="flex justify-end">
                <div className="max-w-[85%] rounded-[8px] border-[1.5px] border-[#111110]/18 bg-[#ECEAE2] px-4 py-2.5 text-[15px] text-[#111110]">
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
                <div className="grid gap-4">
                  {turn.kind === "upcoming" && turn.reports && (
                    <UpcomingLawsCard reports={turn.reports} />
                  )}
                  {turn.kind === "llm" && turn.answer && (
                    <>
                      <RichAnswerText
                        text={turn.answer}
                        sources={turn.sources}
                      />
                      {turn.visual && <VisualBlockView block={turn.visual} />}
                    </>
                  )}
                </div>
              )}
            </div>
          ))}

          {busyQuery && (
            <div className="flex items-center gap-2 text-sm text-[#3D3C38] fade-slide-in">
              <Globe size={15} className="text-[#0B4F3A] animate-spin" />
              <span>Working</span>
            </div>
          )}
        </div>
      </main>

      {/* Bottom Composer */}
      <footer className="shrink-0 px-4 py-3 bg-[#FFFFFF] border-t border-[#111110]/15">
        <div className="max-w-3xl mx-auto grid gap-2.5">
          {step >= 3 && followUps.length > 0 && !busyQuery && (
            <ReadyPromptBar
              primaryProductType={primaryType}
              busyQuery={busyQuery}
              onAskChip={(kind, label) => handleAsk(kind, label)}
            />
          )}
          <form onSubmit={handleSendChat} className="flex items-center gap-2">
            <input
              value={chatInput}
              onChange={(e) => setChatInput(e.target.value)}
              aria-label="Ask"
              className="flex-1 min-h-[44px] rounded-[8px] border-[1.5px] border-[#111110]/22 bg-[#FAF9F6] px-3.5 text-[15px] text-[#111110] outline-none focus:border-[#0B4F3A]"
            />
            <Button
              type="submit"
              variant="brand"
              size="icon"
              disabled={!chatInput.trim() || busyQuery}
              aria-label="Send"
            >
              <ArrowUp size={17} />
            </Button>
          </form>
        </div>
      </footer>

      {/* Full-Screen Interactive Globe with Location Charts */}
      {fullGlobeOpen && (
        <FullScreenGlobe
          atlas={atlas}
          routeStops={routeStops}
          locationMetrics={locationMetricsQuery.data?.locations ?? []}
          onToggleStop={handleToggleStop}
          onClose={() => setFullGlobeOpen(false)}
        />
      )}

      {/* Sources & Analytics Dialog */}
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
                  setStep(2);
                  setGlobeFolded(false);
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
