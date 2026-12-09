import { useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowUp,
  ChevronRight,
  Globe,
  PanelLeft,
  Plus,
  Share,
  SlidersHorizontal,
  Sparkles,
  X,
} from "lucide-react";
import {
  ActiveRulesCard,
  ChannelToggleCard,
  DynamicComparisonCard,
  FoldedTurnPill,
  InlineRouteGlobeCard,
  ProductPickerWidget,
  ReadyPromptBar,
  UpcomingLawsCard,
} from "./components/DynamicGuideCards.js";
import { RichAnswerText } from "./components/RichAnswerText.js";
import { OntologyPane, type OntologyData } from "./components/OntologyPane.js";
import {
  AnalyticsDashboard,
  type AnalyticsSummaryData,
} from "./components/AnalyticsDashboard.js";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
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
} from "../server/types.js";
import type { ProductTemplate } from "../server/catalog.js";

type FollowUpKind = "rules" | "compare" | "llm" | "channel" | "upcoming";

interface FollowUpTurn {
  id: string;
  userText: string;
  kind: FollowUpKind;
  reports?: MarketAssessmentReport[];
  answer?: string;
  modelUsed?: string;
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

function defaultStopsForProduct(type: ProductSpec["type"]): string[] {
  if (type === "semiconductor") return ["tw", "jp", "ae"];
  if (type === "ebike") return ["ca", "de"];
  return ["cn", "nyc"];
}

export default function App() {
  const queryClient = useQueryClient();

  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [popoverOpen, setPopoverOpen] = useState(false);
  const [sourcesModalOpen, setSourcesModalOpen] = useState(false);
  const [sourcesTab, setSourcesTab] = useState<"sources" | "charts">("sources");

  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const [selectedProducts, setSelectedProducts] = useState<ProductSpec[]>([]);
  const [routeStops, setRouteStops] = useState<string[]>(["cn", "nyc"]);
  const [facts, setFacts] = useState<ClarifyingFacts>(DEFAULT_FACTS);

  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [globeFolded, setGlobeFolded] = useState(false);
  const [isLive3D, setIsLive3D] = useState(false);
  const [followUps, setFollowUps] = useState<FollowUpTurn[]>([]);
  const [busyQuery, setBusyQuery] = useState(false);
  const [chatInput, setChatInput] = useState("");
  const [popoverNote, setPopoverNote] = useState(
    "Save or share this guided check"
  );

  const popoverRef = useRef<HTMLDivElement | null>(null);
  const popoverBtnRef = useRef<HTMLButtonElement | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);

  const healthQuery = useQuery({
    queryKey: ["health"],
    queryFn: async () => {
      const r = await fetch("/api/health");
      return (await r.json()) as {
        storageBackend?: string;
        vaultConfigured?: boolean;
      };
    },
  });

  const locationsQuery = useQuery({
    queryKey: ["locations"],
    queryFn: async () => {
      const r = await fetch("/api/locations/search");
      return (await r.json()) as { atlas: JurisdictionSummary[] };
    },
  });

  const sessionsQuery = useQuery({
    queryKey: ["sessions"],
    queryFn: async () => {
      const r = await fetch("/api/sessions");
      return (await r.json()) as { sessions: ChatSession[] };
    },
  });

  const ontologyQuery = useQuery({
    queryKey: ["ontology"],
    enabled: sourcesModalOpen,
    queryFn: async () => {
      const r = await fetch("/api/ontology");
      return (await r.json()) as OntologyData;
    },
  });

  const analyticsQuery = useQuery({
    queryKey: ["analytics"],
    enabled: sourcesModalOpen,
    queryFn: async () => {
      const r = await fetch("/api/analytics/summary");
      return (await r.json()) as AnalyticsSummaryData;
    },
  });

  const createSessionMutation = useMutation({
    mutationFn: async (title: string = "New guide") => {
      const res = await fetch("/api/sessions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title }),
      });
      return (await res.json()) as {
        session: ChatSession;
        messages: ChatMessage[];
      };
    },
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ["sessions"] });
      setActiveSessionId(data.session.id);
    },
  });

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        popoverOpen &&
        popoverRef.current &&
        !popoverRef.current.contains(target) &&
        popoverBtnRef.current &&
        !popoverBtnRef.current.contains(target)
      ) {
        setPopoverOpen(false);
      }
    };
    document.addEventListener("mousedown", onDocClick);
    return () => document.removeEventListener("mousedown", onDocClick);
  }, [popoverOpen]);

  const atlas = locationsQuery.data?.atlas ?? [];
  const sessions = sessionsQuery.data?.sessions ?? [];
  const byId = useMemo(() => new Map(atlas.map((j) => [j.id, j])), [atlas]);

  const productsLabel = useMemo(() => {
    if (selectedProducts.length === 0) return "Product";
    return selectedProducts.map((p) => p.name).join(" + ");
  }, [selectedProducts]);

  const routeLabel = useMemo(() => {
    if (routeStops.length === 0) return "Select route";
    return routeStops
      .map((id) => byId.get(id)?.name.split(",")[0] ?? id)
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
    stops: string[],
    overrideProducts?: ProductSpec[]
  ): Promise<MarketAssessmentReport[]> => {
    const sid = await ensureSessionId();
    const list =
      overrideProducts ??
      (selectedProducts.length > 0
        ? selectedProducts
        : [buildProductSpec(STARTER_PRODUCTS[1], facts.salesChannel)]);
    const res = await fetch("/api/research/run", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        sessionId: sid,
        product: list[0],
        facts,
        jurisdictionIds: stops.length > 0 ? stops : ["nyc"],
        asyncStream: false,
      }),
    });
    const json = (await res.json()) as { result?: ResearchRunResult };
    return json.result?.reports ?? [];
  };

  const handleStartNewGuide = () => {
    setActiveSessionId(null);
    setSelectedProducts([]);
    setRouteStops(["cn", "nyc"]);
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
    setRouteStops(
      s.selectedLocations.length > 0 ? s.selectedLocations : ["cn", "nyc"]
    );
    const r = await fetch(`/api/sessions/${s.id}`);
    const data = (await r.json()) as { messages?: ChatMessage[] };
    const reportMsg = [...(data.messages ?? [])]
      .reverse()
      .find((m) => m.kind === "report");
    if (s.selectedProduct) {
      setStep(3);
      setGlobeFolded(true);
      if (reportMsg?.payload) {
        const res = reportMsg.payload as ResearchRunResult;
        setFollowUps([
          {
            id: `loaded-${Date.now()}`,
            userText: "What rules apply today?",
            kind: "rules",
            reports: res.reports,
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

  // Multi-product Step 1 toggles + custom item addition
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
      selectedLocations: routeStops,
      title: `${selectedProducts[0].name} · ${routeStops.join("→").toUpperCase()}`,
    });
  };

  const handleToggleStop = (id: string) => {
    setRouteStops((prev) => {
      if (prev.includes(id)) {
        return prev.length > 1 ? prev.filter((x) => x !== id) : prev;
      }
      return [...prev, id];
    });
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
    const nextStops = routeStops.includes(loc.id)
      ? routeStops
      : [...routeStops, loc.id];
    setRouteStops(nextStops);
    if (step < 2) setStep(2);

    const sid = await ensureSessionId();
    await syncSessionPatch(sid, {
      selectedProduct: spec,
      selectedLocations: nextStops,
      title: `${spec.name} · ${nextStops.join("→").toUpperCase()}`,
    });
  };

  const handleContinueFromGlobe = () => {
    setGlobeFolded(true);
    setStep(3);
    scrollToBottom();
  };

  // Query-driven visual & live LLM question handler
  const handleAsk = async (
    kind: FollowUpKind,
    userText: string,
    overrideStops?: string[],
    overrideProducts?: ProductSpec[]
  ) => {
    if (busyQuery) return;
    setBusyQuery(true);
    setGlobeFolded(true);
    setStep(3);

    try {
      const targetStops =
        overrideStops ??
        (kind === "compare" && routeStops.length < 2 ? ["de", "jp"] : routeStops);

      if (kind === "rules" || kind === "compare" || kind === "upcoming") {
        const reports = await fetchAssessments(targetStops, overrideProducts);
        setFollowUps((prev) => [
          ...prev.map((turn) => ({ ...turn, folded: true })),
          {
            id: `turn_${Date.now()}`,
            userText,
            kind,
            reports,
            folded: false,
          },
        ]);
        scrollToBottom();
        return;
      }

      if (kind === "channel") {
        setFollowUps((prev) => [
          ...prev.map((turn) => ({ ...turn, folded: true })),
          { id: `turn_${Date.now()}`, userText, kind: "channel", folded: false },
        ]);
        scrollToBottom();
        return;
      }

      // Real live LLM call via POST /api/chat/ask with full conversation memory!
      const sid = await ensureSessionId();
      const cachedReports =
        [...followUps].reverse().find((t) => t.reports?.length)?.reports ?? [];
      const historyPayload = followUps.flatMap((t) => {
        const out: Array<{ role: "user" | "assistant"; content: string }> = [
          { role: "user", content: t.userText },
        ];
        if (t.answer) {
          out.push({ role: "assistant", content: t.answer });
        } else if (t.reports?.length) {
          out.push({
            role: "assistant",
            content: t.reports.map((r) => `${r.jurisdictionName}: ${r.summary}`).join(" | "),
          });
        }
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
        modelUsed?: string;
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
            "Could not reach the live assistant right now. Try again in a moment.",
          modelUsed: json.modelUsed,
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

  // Bottom Composer Submit
  const handleSendChat = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = chatInput.trim();
    if (!q || busyQuery) return;
    setChatInput("");

    const lower = q.toLowerCase();

    // Ensure at least one product context exists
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

    // Only use specialized UI widgets when explicitly asked for comparison table or channel toggle;
    // ALL explanation & general questions go straight to the real live LLM!
    if (
      (lower.includes("compare") || /\bvs\b/.test(lower)) &&
      !lower.includes("explain")
    ) {
      const parsed: string[] = [];
      if (lower.includes("taiwan")) parsed.push("tw");
      if (lower.includes("china")) parsed.push("cn");
      if (lower.includes("singapore")) parsed.push("sg");
      if (lower.includes("germany") || lower.includes("eu")) parsed.push("de");
      if (lower.includes("japan")) parsed.push("jp");
      if (lower.includes("nyc") || lower.includes("new york"))
        parsed.push("nyc");
      if (lower.includes("uae")) parsed.push("ae");
      if (lower.includes("california") || lower.includes("ca"))
        parsed.push("ca");
      await handleAsk(
        "compare",
        q,
        parsed.length >= 2 ? parsed : undefined,
        activeProds
      );
      return;
    }

    if (
      (lower.includes("wholesale") && lower.includes("online")) ||
      lower === "online vs wholesale?"
    ) {
      await handleAsk("channel", q, undefined, activeProds);
      return;
    }

    await handleAsk("llm", q, undefined, activeProds);
  };

  return (
    <div className="min-h-[100dvh] h-[100dvh] w-full flex flex-col bg-[#0E0E10] text-[#F4F4F6] overflow-hidden relative">
      {/* Calm Minimal Top Bar */}
      <header className="h-14 shrink-0 border-b border-white/[0.07] px-3 sm:px-5 flex items-center justify-between gap-2 bg-[#0E0E10] z-20 relative">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            aria-label="Open menu"
            onClick={() => setSidebarOpen((v) => !v)}
            className="h-8 w-8 rounded-lg border border-white/[0.08] bg-[#18181B] text-zinc-300 hover:text-white flex items-center justify-center cursor-pointer shrink-0"
          >
            <PanelLeft size={16} />
          </button>
          <span className="text-sm font-semibold tracking-tight truncate">
            Global Risk Guide
          </span>
          {step >= 2 && (
            <span className="hidden sm:inline-flex text-xs px-2.5 py-0.5 rounded-full border border-white/[0.08] bg-[#18181B] text-zinc-400 truncate max-w-[300px]">
              {routeLabel}
            </span>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <span className="hidden sm:inline-flex items-center gap-1.5 text-xs px-2.5 py-1 rounded-full border border-white/[0.08] bg-[#18181B] text-zinc-400">
            <span
              className={`h-2 w-2 rounded-full ${
                isLive3D ? "bg-emerald-400" : "bg-zinc-600"
              }`}
            />
            <span>{isLive3D ? "3D live" : "3D idle"}</span>
          </span>

          <button
            type="button"
            aria-label="Share route"
            onClick={() => {
              setPopoverOpen(true);
              setPopoverNote("Route link & checklist ready");
            }}
            className="h-8 w-8 rounded-full text-zinc-300 hover:bg-[#18181B] hover:text-white flex items-center justify-center cursor-pointer"
          >
            <Share size={15} />
          </button>

          <button
            ref={popoverBtnRef}
            type="button"
            aria-label="Outputs and Sources menu"
            onClick={() => setPopoverOpen((v) => !v)}
            className={`h-8 w-8 rounded-full border flex items-center justify-center cursor-pointer transition-colors ${
              popoverOpen
                ? "border-emerald-400/50 bg-[#242426] text-emerald-300"
                : "border-white/[0.09] bg-[#242426] text-zinc-200 hover:text-white"
            }`}
          >
            <SlidersHorizontal size={15} />
          </button>
        </div>

        {/* Minimalist Floating Outputs / Sources Popover */}
        {popoverOpen && (
          <div
            ref={popoverRef}
            className="absolute right-3 sm:right-5 top-14 w-72 rounded-[20px] border border-white/[0.09] bg-[#242426] p-4 shadow-2xl z-40 grid gap-2.5 fade-slide-in"
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-zinc-200">
                Outputs
              </span>
              <button
                type="button"
                onClick={() => {
                  setPopoverOpen(false);
                  handleAsk("compare", "Compare my stops side by side");
                }}
                className="h-6 w-6 rounded-md text-zinc-400 hover:text-white hover:bg-white/[0.06] flex items-center justify-center cursor-pointer"
                aria-label="Create comparison output"
              >
                <Plus size={14} />
              </button>
            </div>
            <button
              type="button"
              onClick={() => {
                setPopoverOpen(false);
                handleAsk("rules", "What rules apply today?");
              }}
              className="text-left text-xs text-zinc-400 hover:text-zinc-200 pb-2.5 border-b border-white/[0.08] cursor-pointer"
            >
              {popoverNote}
            </button>

            <div className="flex items-center justify-between pt-0.5">
              <span className="text-xs font-semibold text-zinc-200">
                Sources
              </span>
              <span className="text-[11px] text-emerald-400">
                {healthQuery.data?.storageBackend ? "Connected" : "Ready"}
              </span>
            </div>

            <div className="grid gap-1">
              <button
                type="button"
                onClick={() => {
                  setPopoverOpen(false);
                  setSourcesTab("sources");
                  setSourcesModalOpen(true);
                }}
                className="w-full flex items-center justify-between px-2.5 py-2 rounded-xl text-xs text-zinc-200 hover:bg-white/[0.06] cursor-pointer"
              >
                <span className="flex items-center gap-2">
                  <span className="h-2 w-2 rounded-full bg-emerald-400" />
                  <span>Official gov portals</span>
                </span>
                <ChevronRight size={14} className="text-zinc-500" />
              </button>

              <button
                type="button"
                onClick={() => {
                  setPopoverOpen(false);
                  setSourcesTab("sources");
                  setSourcesModalOpen(true);
                }}
                className="w-full flex items-center justify-between px-2.5 py-2 rounded-xl text-xs text-zinc-200 hover:bg-white/[0.06] cursor-pointer"
              >
                <span className="flex items-center gap-2">
                  <span className="h-2 w-2 rounded-full bg-sky-400" />
                  <span>Live web lookup</span>
                </span>
                <ChevronRight size={14} className="text-zinc-500" />
              </button>

              <button
                type="button"
                onClick={() => {
                  setPopoverOpen(false);
                  setSourcesTab("charts");
                  setSourcesModalOpen(true);
                }}
                className="w-full flex items-center justify-between px-2.5 py-2 rounded-xl text-xs text-zinc-200 hover:bg-white/[0.06] cursor-pointer"
              >
                <span className="flex items-center gap-2">
                  <span className="h-2 w-2 rounded-full bg-zinc-400" />
                  <span>Saved knowledge & charts</span>
                </span>
                <ChevronRight size={14} className="text-zinc-500" />
              </button>
            </div>
          </div>
        )}
      </header>

      {/* Openable Slide-Over Left Sidebar */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 bg-black/60 backdrop-blur-[2px] z-30"
          onClick={() => setSidebarOpen(false)}
          aria-hidden="true"
        />
      )}
      <aside
        className={`fixed top-0 bottom-0 left-0 w-72 bg-[#141417] border-r border-white/[0.08] z-40 p-3.5 flex flex-col gap-3 transition-transform duration-200 ${
          sidebarOpen ? "translate-x-0" : "-translate-x-full pointer-events-none"
        }`}
        aria-label="Navigation sidebar"
      >
        <div className="flex items-center justify-between">
          <span className="text-sm font-semibold text-zinc-100">
            Global Risk Guide
          </span>
          <button
            type="button"
            aria-label="Close menu"
            onClick={() => setSidebarOpen(false)}
            className="h-8 w-8 rounded-lg text-zinc-400 hover:text-white hover:bg-white/[0.06] flex items-center justify-center cursor-pointer"
          >
            <X size={16} />
          </button>
        </div>

        <Button
          type="button"
          variant="secondary"
          size="sm"
          className="w-full justify-start"
          onClick={handleStartNewGuide}
        >
          <Plus size={14} />
          <span>New guide</span>
        </Button>

        <div className="text-xs font-medium text-zinc-500 px-1 pt-1">
          Multi-Hop Examples
        </div>
        <div className="grid gap-1">
          <button
            type="button"
            onClick={() => {
              setSidebarOpen(false);
              setSelectedProducts([
                buildProductSpec(STARTER_PRODUCTS[3], facts.salesChannel),
              ]);
              setRouteStops(["tw", "jp", "ae"]);
              setStep(2);
              setGlobeFolded(false);
              setFollowUps([]);
            }}
            className="text-left px-2.5 py-2 rounded-lg text-xs text-zinc-300 hover:bg-white/[0.06] cursor-pointer truncate"
          >
            AI Chip · Taiwan → Japan → UAE
          </button>
          <button
            type="button"
            onClick={() => {
              setSidebarOpen(false);
              setSelectedProducts([
                buildProductSpec(STARTER_PRODUCTS[1], facts.salesChannel),
              ]);
              setRouteStops(["cn", "sg", "de", "nyc"]);
              setStep(2);
              setGlobeFolded(false);
              setFollowUps([]);
            }}
            className="text-left px-2.5 py-2 rounded-lg text-xs text-zinc-300 hover:bg-white/[0.06] cursor-pointer truncate"
          >
            Battery · China → SG → DE → NYC
          </button>
        </div>

        <div className="text-xs font-medium text-zinc-500 px-1 pt-2">
          Recent Guides
        </div>
        <div className="flex-1 min-h-0 overflow-y-auto grid gap-1 content-start">
          {sessions.slice(0, 12).map((s) => (
            <button
              key={s.id}
              type="button"
              onClick={() => handleOpenSavedSession(s)}
              className={`text-left px-2.5 py-2 rounded-lg text-xs truncate cursor-pointer ${
                s.id === activeSessionId
                  ? "bg-[#18181B] text-white"
                  : "text-zinc-400 hover:bg-white/[0.05] hover:text-zinc-200"
              }`}
            >
              {s.title}
            </button>
          ))}
        </div>

        <div className="border-t border-white/[0.08] pt-2.5">
          <button
            type="button"
            onClick={() => {
              setSidebarOpen(false);
              setSourcesTab("sources");
              setSourcesModalOpen(true);
            }}
            className="w-full text-left px-2.5 py-2 rounded-lg text-xs text-zinc-400 hover:text-zinc-200 hover:bg-white/[0.05] cursor-pointer"
          >
            Sources & Workspace Data
          </button>
        </div>
      </aside>

      {/* Main Dynamic Visual Chat Thread */}
      <main
        ref={scrollRef}
        className="flex-1 min-h-0 overflow-y-auto px-3 sm:px-6 py-6"
      >
        <div className="max-w-3xl mx-auto grid gap-5">
          {/* Onboarding Step 1: Multi-product + Custom Items */}
          <ProductPickerWidget
            products={STARTER_PRODUCTS}
            selectedProducts={selectedProducts}
            onToggleTemplate={handleToggleProductTemplate}
            onAddCustomProduct={handleAddCustomProduct}
            onRemoveProduct={handleRemoveProduct}
            onContinue={handleProceedToGlobe}
            hasAdvanced={step >= 2}
          />

          {/* Onboarding Step 2: Inline Multi-Hop 3D Globe (auto-folds on Step 3!) */}
          {step >= 2 && selectedProducts.length > 0 && (
            <>
              <div className="justify-self-end rounded-2xl rounded-br-sm border border-white/[0.08] bg-[#242426] px-4 py-2 text-xs sm:text-sm font-medium text-zinc-100 fade-slide-in">
                {productsLabel}
              </div>

              {globeFolded ? (
                <FoldedTurnPill
                  icon="globe"
                  title={`Route (${routeStops.length} stops): ${routeLabel}`}
                  meta="3D paused"
                  actionLabel="Reopen 3D ↗"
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
                  onRemoveStopAt={handleRemoveStopAt}
                  onAddCustomProduct={handleAddCustomProduct}
                  onRemoveProduct={handleRemoveProduct}
                  onSelectProductQuick={(tpl) =>
                    setSelectedProducts((prev) =>
                      prev.some((p) => p.type === tpl.type)
                        ? prev
                        : [...prev, buildProductSpec(tpl, facts.salesChannel)]
                    )
                  }
                  onDropProductAtJurisdiction={handleDropProductAtJurisdiction}
                  onContinue={handleContinueFromGlobe}
                  onActiveStateChange={setIsLive3D}
                />
              )}
            </>
          )}

          {/* Onboarding Step 3: Calm Ready Prompt */}
          {step >= 3 && selectedProducts.length > 0 && (
            <ReadyPromptBar
              productsLabel={productsLabel}
              routeLabel={routeLabel}
              busyQuery={busyQuery}
              onAskChip={(kind, label) => handleAsk(kind, label)}
            />
          )}

          {/* Live AI & Query-Driven Turns */}
          {followUps.map((turn) => (
            <div key={turn.id} className="grid gap-3">
              <div className="justify-self-end rounded-2xl rounded-br-sm border border-white/[0.08] bg-[#242426] px-4 py-2 text-xs sm:text-sm font-medium text-zinc-100 fade-slide-in">
                {turn.userText}
              </div>

              {turn.folded ? (
                <FoldedTurnPill
                  icon="list"
                  title={turn.userText}
                  actionLabel="Open ▾"
                  onExpand={() =>
                    setFollowUps((prev) =>
                      prev.map((x) =>
                        x.id === turn.id ? { ...x, folded: false } : x
                      )
                    )
                  }
                />
              ) : turn.kind === "llm" && turn.answer ? (
                <RichAnswerText
                  answer={turn.answer}
                  modelUsed={turn.modelUsed}
                  sources={turn.sources}
                />
              ) : turn.kind === "rules" && turn.reports ? (
                <ActiveRulesCard
                  reports={turn.reports}
                  productName={productsLabel}
                  onFollowUp={(kind, label) => handleAsk(kind, label)}
                />
              ) : turn.kind === "compare" && turn.reports ? (
                <DynamicComparisonCard
                  reports={turn.reports}
                  onOpenOnGlobe={() => {
                    if (turn.reports) {
                      setRouteStops(turn.reports.map((r) => r.jurisdictionId));
                    }
                    setGlobeFolded(false);
                  }}
                  onFollowUp={(kind, label) => handleAsk(kind, label)}
                />
              ) : turn.kind === "channel" ? (
                <ChannelToggleCard
                  product={selectedProducts[0] ?? null}
                  channel={facts.salesChannel}
                  onSelectChannel={(ch) => {
                    setFacts((f) => ({ ...f, salesChannel: ch }));
                    if (activeSessionId) {
                      syncSessionPatch(activeSessionId, {
                        facts: { ...facts, salesChannel: ch },
                      });
                    }
                  }}
                />
              ) : turn.kind === "upcoming" && turn.reports ? (
                <UpcomingLawsCard reports={turn.reports} />
              ) : null}
            </div>
          ))}

          {busyQuery && (
            <div className="inline-flex items-center gap-2 text-xs text-emerald-400 py-1">
              <Sparkles size={14} className="animate-pulse" />
              <span>Thinking with live rules and route context...</span>
            </div>
          )}
        </div>
      </main>

      {/* Floating Bottom Pill Composer */}
      <footer className="shrink-0 px-3 sm:px-6 pt-2 pb-[calc(14px+env(safe-area-inset-bottom))] bg-gradient-to-t from-[#0E0E10] via-[#0E0E10] to-transparent">
        <form
          onSubmit={handleSendChat}
          className="max-w-3xl mx-auto flex items-center gap-2 rounded-full border border-white/[0.12] bg-[#18181B] pl-4 pr-1.5 py-1.5 shadow-xl"
        >
          <input
            aria-label="Ask anything about your products or route"
            placeholder="Ask anything (e.g., explain Japan FEFTA pls, what happens at stop 2?)..."
            value={chatInput}
            onChange={(e) => setChatInput(e.target.value)}
            className="flex-1 min-w-0 bg-transparent border-0 outline-none text-xs sm:text-sm text-zinc-100 placeholder:text-zinc-500"
          />
          <button
            type="submit"
            aria-label="Send message"
            disabled={!chatInput.trim() || busyQuery}
            className="h-8 w-8 rounded-full bg-emerald-400 text-emerald-950 flex items-center justify-center shrink-0 cursor-pointer disabled:opacity-40"
          >
            <ArrowUp size={16} />
          </button>
        </form>
      </footer>

      {/* Optional Tucked-Away Sources & Charts Dialog */}
      <Dialog open={sourcesModalOpen} onOpenChange={setSourcesModalOpen}>
        <DialogContent className="max-w-4xl">
          <DialogHeader>
            <DialogTitle>Sources & Saved Data</DialogTitle>
            <DialogDescription>
              Official feeds, live knowledge graph, and workspace charts.
            </DialogDescription>
          </DialogHeader>
          <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-4">
            <Tabs
              value={sourcesTab}
              onValueChange={(v) => setSourcesTab(v as "sources" | "charts")}
            >
              <TabsList className="mb-4">
                <TabsTrigger value="sources">Official Sources & Graph</TabsTrigger>
                <TabsTrigger value="charts">Activity Charts</TabsTrigger>
              </TabsList>
              <TabsContent value="sources">
                <OntologyPane
                  data={ontologyQuery.data ?? null}
                  onRefresh={async () => {
                    await Promise.all([
                      queryClient.invalidateQueries({ queryKey: ["ontology"] }),
                      queryClient.invalidateQueries({ queryKey: ["analytics"] }),
                    ]);
                  }}
                />
              </TabsContent>
              <TabsContent value="charts">
                <AnalyticsDashboard
                  analytics={analyticsQuery.data ?? null}
                  atlas={atlas}
                  storageBackend={healthQuery.data?.storageBackend}
                  vaultConfigured={healthQuery.data?.vaultConfigured}
                  onOpenGlobe={() => {
                    setSourcesModalOpen(false);
                    setStep(2);
                    setGlobeFolded(false);
                  }}
                  onGoToGraph={() => setSourcesTab("sources")}
                  onStartNewChat={() => {
                    setSourcesModalOpen(false);
                    handleStartNewGuide();
                  }}
                />
              </TabsContent>
            </Tabs>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
