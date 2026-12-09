import { useCallback, useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Activity,
  ArrowUp,
  CheckCircle2,
  ChevronDown,
  Globe,
  Network,
  PanelLeft,
  Plus,
  Settings2,
  ShieldCheck,
  Sparkles,
  XCircle,
} from "lucide-react";
import { WorldMapDrawer } from "./components/WorldMapDrawer.js";
import { OntologyPane, type OntologyData } from "./components/OntologyPane.js";
import { ReportCard } from "./components/ReportCard.js";
import { ReportComparisonCharts } from "./components/ReportComparisonCharts.js";
import {
  MarketDetailSheet,
  type DetailTab,
} from "./components/MarketDetailSheet.js";
import {
  AnalyticsDashboard,
  type AnalyticsSummaryData,
} from "./components/AnalyticsDashboard.js";
import { ProductSvgIcon } from "./components/ProductIcons.js";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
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
  ReviewQueueItem,
} from "../server/types.js";
import type { ProductTemplate } from "../server/catalog.js";

type ModalTab = "ontology" | "review" | "analytics";
type QueueFilter = "all" | "pending" | "approved" | "rejected";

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
    shortDesc: "Electric bicycle with integrated drive & battery",
    defaultStandalone: false,
  },
  {
    id: "prod-battery",
    type: "replacement_battery",
    name: "Replacement Battery",
    shortDesc: "Standalone lithium-ion battery pack",
    defaultStandalone: true,
  },
  {
    id: "prod-charger",
    type: "charger",
    name: "E-bike Charger",
    shortDesc: "External lithium-ion battery charger",
    defaultStandalone: true,
  },
  {
    id: "prod-semiconductor",
    type: "semiconductor",
    name: "AI / Advanced Chip",
    shortDesc: "Compute IC / accelerator export & compliance",
    defaultStandalone: true,
  },
];

function isCompactLayout() {
  return typeof window !== "undefined" && window.innerWidth < 1320;
}

function isPhoneLayout() {
  return typeof window !== "undefined" && window.innerWidth < 920;
}

export default function App() {
  const queryClient = useQueryClient();
  const [sidebarOpen, setSidebarOpen] = useState(() =>
    typeof window !== "undefined" ? window.innerWidth >= 1180 : true
  );
  const [mapOpen, setMapOpen] = useState(false);
  const [workspaceModal, setWorkspaceModal] = useState<ModalTab | null>(null);
  const [queueFilter, setQueueFilter] = useState<QueueFilter>("all");
  const [showDetails, setShowDetails] = useState(false);
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const [chatInput, setChatInput] = useState("");
  const [isRunning, setIsRunning] = useState(false);
  const [progressMap, setProgressMap] = useState<
    Record<string, { message: string; progress: number }>
  >({});
  const [dropSuggestions, setDropSuggestions] = useState<
    JurisdictionSummary[] | null
  >(null);
  const [detailSheet, setDetailSheet] = useState<{
    report: MarketAssessmentReport;
    productModel?: string;
    initialTab: DetailTab;
  } | null>(null);

  const openMapDrawer = useCallback(() => {
    if (isCompactLayout()) {
      setSidebarOpen(false);
    }
    setMapOpen(true);
  }, []);

  const openSidebarDrawer = useCallback(() => {
    if (isCompactLayout()) {
      setMapOpen(false);
    }
    setSidebarOpen(true);
  }, []);

  // Prevent sidebar + map from ever crushing the center chat pane on smaller viewports
  useEffect(() => {
    const onResize = () => {
      if (window.innerWidth < 1320 && sidebarOpen && mapOpen) {
        setSidebarOpen(false);
      }
    };
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, [sidebarOpen, mapOpen]);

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

  const activeSessionQuery = useQuery({
    queryKey: ["session", activeSessionId],
    enabled: Boolean(activeSessionId),
    queryFn: async () => {
      const r = await fetch(`/api/sessions/${activeSessionId}`);
      if (!r.ok) throw new Error("Session not found");
      return (await r.json()) as {
        session: ChatSession;
        messages: ChatMessage[];
      };
    },
  });

  const reviewQueueQuery = useQuery({
    queryKey: ["review-queue"],
    queryFn: async () => {
      const r = await fetch("/api/review-queue");
      return (await r.json()) as { items: ReviewQueueItem[] };
    },
  });

  const analyticsQuery = useQuery({
    queryKey: ["analytics"],
    queryFn: async () => {
      const r = await fetch("/api/analytics/summary");
      return (await r.json()) as AnalyticsSummaryData;
    },
  });

  const ontologyQuery = useQuery({
    queryKey: ["ontology"],
    queryFn: async () => {
      const r = await fetch("/api/ontology");
      return (await r.json()) as OntologyData;
    },
  });

  const createSessionMutation = useMutation({
    mutationFn: async () => {
      const res = await fetch("/api/sessions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title: "New chat" }),
      });
      return (await res.json()) as {
        session: ChatSession;
        messages: ChatMessage[];
      };
    },
    onSuccess: (data) => {
      queryClient.setQueryData(["session", data.session.id], data);
      queryClient.setQueryData<{ sessions: ChatSession[] }>(
        ["sessions"],
        (old) => ({
          sessions: [data.session, ...(old?.sessions ?? [])],
        })
      );
      setActiveSessionId(data.session.id);
      setDropSuggestions(null);
      setMapOpen(false);
      if (isPhoneLayout()) setSidebarOpen(false);
    },
  });

  useEffect(() => {
    if (
      activeSessionId ||
      !sessionsQuery.isSuccess ||
      createSessionMutation.isPending
    ) {
      return;
    }
    const first = sessionsQuery.data.sessions[0];
    if (first) {
      setActiveSessionId(first.id);
    } else {
      createSessionMutation.mutate();
    }
  }, [
    activeSessionId,
    sessionsQuery.isSuccess,
    sessionsQuery.data,
    createSessionMutation.isPending,
  ]);

  const patchSessionMutation = useMutation({
    mutationFn: async ({
      sessionId,
      patch,
    }: {
      sessionId: string;
      patch: Partial<ChatSession>;
    }) => {
      const res = await fetch(`/api/sessions/${sessionId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
      });
      return (await res.json()) as { session: ChatSession };
    },
    onMutate: async ({ sessionId, patch }) => {
      queryClient.setQueryData<{
        session: ChatSession;
        messages: ChatMessage[];
      }>(["session", sessionId], (old) =>
        old ? { ...old, session: { ...old.session, ...patch } } : old
      );
    },
    onSuccess: (data) => {
      queryClient.setQueryData<{
        session: ChatSession;
        messages: ChatMessage[];
      }>(["session", data.session.id], (old) =>
        old ? { ...old, session: data.session } : old
      );
      queryClient.invalidateQueries({ queryKey: ["sessions"] });
    },
  });

  const sendChatMutation = useMutation({
    mutationFn: async ({
      sessionId,
      text,
    }: {
      sessionId: string;
      text: string;
    }) => {
      const res = await fetch("/api/chat/intake", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sessionId, text }),
      });
      return (await res.json()) as {
        session: ChatSession;
        userMsg: ChatMessage;
        assistantMsg: ChatMessage;
      };
    },
    onSuccess: (data) => {
      queryClient.setQueryData<{
        session: ChatSession;
        messages: ChatMessage[];
      }>(["session", data.session.id], (old) => ({
        session: data.session,
        messages: [...(old?.messages ?? []), data.userMsg, data.assistantMsg],
      }));
      queryClient.invalidateQueries({ queryKey: ["sessions"] });
      if (!isPhoneLayout()) {
        openMapDrawer();
      }
    },
  });

  const reviewDecisionMutation = useMutation({
    mutationFn: async ({
      id,
      status,
    }: {
      id: string;
      status: "approved" | "rejected";
    }) => {
      await fetch(`/api/review-queue/${id}/decision`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          status,
          reviewerRole: "policy_owner",
          decisionNote: `${status} in workspace desk`,
        }),
      });
    },
    onSuccess: () => refreshDeskStats(),
  });

  const refreshDeskStats = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ["review-queue"] }),
      queryClient.invalidateQueries({ queryKey: ["analytics"] }),
      queryClient.invalidateQueries({ queryKey: ["ontology"] }),
    ]);
  };

  const activeSession = activeSessionQuery.data?.session ?? null;
  const messages = activeSessionQuery.data?.messages ?? [];
  const sessions = sessionsQuery.data?.sessions ?? [];
  const atlas = locationsQuery.data?.atlas ?? [];
  const reviewQueue = reviewQueueQuery.data?.items ?? [];
  const analytics = analyticsQuery.data ?? null;
  const ontologyData = ontologyQuery.data ?? null;

  const filteredQueue = useMemo(() => {
    if (queueFilter === "all") return reviewQueue;
    return reviewQueue.filter((i) => i.status === queueFilter);
  }, [reviewQueue, queueFilter]);

  const pendingCount = reviewQueue.filter((i) => i.status === "pending").length;
  const isFreshWelcome =
    messages.length <= 1 && !activeSession?.selectedProduct;

  const updateSessionPatch = (patch: Partial<ChatSession>) => {
    if (!activeSession) return;
    patchSessionMutation.mutate({ sessionId: activeSession.id, patch });
  };

  const handleSendChat = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeSession || !chatInput.trim()) return;
    const text = chatInput.trim();
    setChatInput("");
    sendChatMutation.mutate({ sessionId: activeSession.id, text });
  };

  const selectProduct = (tpl: ProductTemplate, openDrawer = true) => {
    const product: ProductSpec = {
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
      salesChannel: activeSession?.facts.salesChannel ?? "online",
    };
    updateSessionPatch({
      selectedProduct: product,
      facts: {
        ...(activeSession?.facts ?? DEFAULT_FACTS),
        isStandalone: tpl.defaultStandalone,
      },
    });
    if (openDrawer && !isPhoneLayout()) {
      openMapDrawer();
    }
  };

  const toggleLocation = (id: string) => {
    if (!activeSession) return;
    const exists = activeSession.selectedLocations.includes(id);
    const next = exists
      ? activeSession.selectedLocations.filter((x) => x !== id)
      : [...activeSession.selectedLocations, id];
    updateSessionPatch({ selectedLocations: next });
  };

  const addLocation = (id: string) => {
    if (!activeSession) return;
    if (activeSession.selectedLocations.includes(id)) return;
    updateSessionPatch({
      selectedLocations: [...activeSession.selectedLocations, id],
    });
  };

  const runResearch = async (overrideLocations?: string[], refresh = false) => {
    if (!activeSession?.selectedProduct) return;
    const targets = overrideLocations ?? activeSession.selectedLocations;
    if (targets.length === 0) {
      openMapDrawer();
      return;
    }

    setIsRunning(true);
    if (!isPhoneLayout()) {
      openMapDrawer();
    }
    const initialProgress: Record<
      string,
      { message: string; progress: number }
    > = {};
    for (const id of targets) {
      initialProgress[id] = { message: "Checking rules...", progress: 15 };
    }
    setProgressMap(initialProgress);

    const res = await fetch("/api/research/run", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        sessionId: activeSession.id,
        product: activeSession.selectedProduct,
        facts: activeSession.facts,
        jurisdictionIds: targets,
        refresh,
        asyncStream: true,
      }),
    });
    const { runId } = (await res.json()) as { runId: string };

    const es = new EventSource(`/api/research/stream/${runId}`);
    es.addEventListener("progress", (ev) => {
      const payload = JSON.parse((ev as MessageEvent).data) as {
        jurisdictionId?: string;
        message: string;
        progress: number;
      };
      if (payload.jurisdictionId) {
        setProgressMap((prev) => ({
          ...prev,
          [payload.jurisdictionId!]: {
            message: payload.message,
            progress: payload.progress,
          },
        }));
      }
    });
    es.addEventListener("complete", (ev) => {
      const payload = JSON.parse((ev as MessageEvent).data) as {
        result: ResearchRunResult;
        message: ChatMessage;
      };
      queryClient.setQueryData<{
        session: ChatSession;
        messages: ChatMessage[];
      }>(["session", activeSession.id], (old) =>
        old ? { ...old, messages: [...old.messages, payload.message] } : old
      );
      setIsRunning(false);
      es.close();
      refreshDeskStats();
      if (isPhoneLayout()) {
        setMapOpen(false);
      }
    });
    es.addEventListener("error", () => {
      setIsRunning(false);
      es.close();
    });
  };

  const attachCertificate = async (params: {
    standard: string;
    modelNumber: string;
    filename: string;
  }) => {
    if (!activeSession) return;
    const res = await fetch("/api/certificates", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        sessionId: activeSession.id,
        ...params,
      }),
    });
    const data = (await res.json()) as { message?: ChatMessage };
    if (data.message) {
      queryClient.setQueryData<{
        session: ChatSession;
        messages: ChatMessage[];
      }>(["session", activeSession.id], (old) =>
        old ? { ...old, messages: [...old.messages, data.message!] } : old
      );
    }
    refreshDeskStats();
  };

  const handleProductDragStart = (
    e: React.DragEvent,
    tpl: ProductTemplate
  ) => {
    const serialized = JSON.stringify(tpl);
    e.dataTransfer.effectAllowed = "copy";
    e.dataTransfer.setData("application/x-grc-product", serialized);
    e.dataTransfer.setData("text/plain", serialized);
    if (!mapOpen) {
      openMapDrawer();
    }
  };

  const showScrim =
    (sidebarOpen && isCompactLayout()) || (mapOpen && isCompactLayout());

  return (
    <div className="shell">
      {showScrim && (
        <div
          className="mobile-scrim"
          aria-hidden="true"
          onClick={() => {
            setSidebarOpen(false);
            setMapOpen(false);
          }}
        />
      )}

      {/* CHAT SIDEBAR */}
      <aside
        className={`cg-sidebar${sidebarOpen ? "" : " collapsed"}`}
        aria-label="Chat history"
      >
        <div className="cg-side-top">
          <div className="cg-brand">
            <span className="cg-brand-dot" aria-hidden="true">
              <Sparkles size={13} />
            </span>
            <span>Risk Classifier</span>
          </div>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label="Hide sidebar"
            onClick={() => setSidebarOpen(false)}
          >
            <PanelLeft size={15} />
          </Button>
        </div>

        <Button
          type="button"
          variant="secondary"
          className="w-full justify-start"
          disabled={createSessionMutation.isPending}
          onClick={() => createSessionMutation.mutate()}
        >
          <Plus size={15} />
          <span>New chat</span>
        </Button>

        <div className="cg-session-label">Recent</div>
        <div className="cg-sessions">
          {sessions.map((s) => (
            <button
              key={s.id}
              type="button"
              className={`cg-session-item${
                s.id === activeSession?.id ? " active" : ""
              }`}
              onClick={() => {
                setActiveSessionId(s.id);
                setDropSuggestions(null);
                if (isPhoneLayout()) setSidebarOpen(false);
              }}
            >
              {s.title}
            </button>
          ))}
        </div>

        <div className="cg-side-footer">
          <Button
            type="button"
            variant="ghost"
            className="w-full justify-between px-2.5"
            onClick={() => {
              setWorkspaceModal("ontology");
              refreshDeskStats();
              if (isPhoneLayout()) setSidebarOpen(false);
            }}
          >
            <span className="inline-flex items-center gap-2 text-xs">
              <Settings2 size={14} />
              <span>Graph, Queue & Charts</span>
            </span>
            {pendingCount > 0 && (
              <Badge variant="warning" className="px-2 py-0 text-[10px]">
                {pendingCount}
              </Badge>
            )}
          </Button>
        </div>
      </aside>

      {/* CENTER CHAT STAGE — NEVER HIDDEN */}
      <main className="cg-main">
        <header className="cg-header">
          <div className="cg-header-left">
            {!sidebarOpen && (
              <Button
                type="button"
                variant="outline"
                size="icon"
                aria-label="Open sidebar"
                onClick={openSidebarDrawer}
              >
                <PanelLeft size={16} />
              </Button>
            )}
            <span className="cg-title">
              {activeSession?.title ?? "New chat"}
            </span>
          </div>

          <div className="cg-header-right">
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="hidden sm:inline-flex"
              onClick={() => {
                setWorkspaceModal("analytics");
                refreshDeskStats();
              }}
            >
              <Activity size={14} className="text-sky-400" />
              <span>Charts</span>
            </Button>
            <Button
              type="button"
              variant={mapOpen ? "emerald" : "secondary"}
              size="sm"
              onClick={() => (mapOpen ? setMapOpen(false) : openMapDrawer())}
            >
              <Globe size={15} />
              <span>3D Globe</span>
              {activeSession && activeSession.selectedLocations.length > 0 && (
                <span className="count-pill">
                  {activeSession.selectedLocations.length}
                </span>
              )}
            </Button>
          </div>
        </header>

        <div className="cg-thread-scroll">
          <div className="cg-thread">
            {isFreshWelcome ? (
              <div className="welcome-hero">
                <h1>What product do you want to check?</h1>
                <p>
                  Pick a product below, drag it onto the 3D Globe, or describe
                  it in chat.
                </p>
                <div className="product-grid">
                  {STARTER_PRODUCTS.map((tpl) => (
                    <button
                      key={tpl.id}
                      type="button"
                      draggable
                      onDragStart={(e) => handleProductDragStart(e, tpl)}
                      onClick={() => selectProduct(tpl)}
                      className="p-card"
                    >
                      <ProductSvgIcon type={tpl.type} />
                      <strong>{tpl.name}</strong>
                      <small>{tpl.shortDesc}</small>
                      <span className="p-card-hint">Drag to globe or tap</span>
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              messages.map((msg) =>
                msg.role === "user" ? (
                  <div key={msg.id} className="msg-u">
                    {msg.content}
                  </div>
                ) : (
                  <div key={msg.id} className="msg-a">
                    <div className="msg-avatar" aria-hidden="true">
                      <Sparkles size={14} />
                    </div>
                    <div className="msg-content">
                      <div className="msg-text">{msg.content}</div>

                      {msg.kind === "intake_cards" && (
                        <div className="product-grid">
                          {(
                            (
                              msg.payload as {
                                products?: ProductTemplate[];
                              }
                            )?.products ?? STARTER_PRODUCTS
                          ).map((tpl) => {
                            const selected =
                              activeSession?.selectedProduct?.type === tpl.type;
                            return (
                              <button
                                key={tpl.id}
                                type="button"
                                draggable
                                onDragStart={(e) =>
                                  handleProductDragStart(e, tpl)
                                }
                                onClick={() => selectProduct(tpl)}
                                className={`p-card${selected ? " selected" : ""}`}
                              >
                                <ProductSvgIcon type={tpl.type} />
                                <strong>{tpl.name}</strong>
                                <small>{tpl.shortDesc}</small>
                                <span className="p-card-hint">
                                  Drag to globe or tap
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      )}

                      {msg.kind === "report" &&
                        Boolean((msg.payload as ResearchRunResult)?.reports) && (
                          <div className="grid gap-3">
                            {(msg.payload as ResearchRunResult).reports.length >
                              1 && (
                              <ReportComparisonCharts
                                reports={
                                  (msg.payload as ResearchRunResult).reports
                                }
                                onSelectMarket={(rep, tab) =>
                                  setDetailSheet({
                                    report: rep,
                                    productModel: (
                                      msg.payload as ResearchRunResult
                                    ).product.modelNumber,
                                    initialTab: tab ?? "overview",
                                  })
                                }
                              />
                            )}
                            <div
                              className={`grid grid-cols-1 gap-3 ${
                                mapOpen && sidebarOpen ? "" : "xl:grid-cols-2"
                              }`}
                            >
                              {(msg.payload as ResearchRunResult).reports.map(
                                (rep) => (
                                  <ReportCard
                                    key={rep.jurisdictionId}
                                    report={rep}
                                    onOpenDetail={(r, tab) =>
                                      setDetailSheet({
                                        report: r,
                                        productModel: (
                                          msg.payload as ResearchRunResult
                                        ).product.modelNumber,
                                        initialTab: tab ?? "overview",
                                      })
                                    }
                                    onRefresh={(jId) =>
                                      runResearch([jId], true)
                                    }
                                  />
                                )
                              )}
                            </div>
                          </div>
                        )}
                    </div>
                  </div>
                )
              )
            )}

            {dropSuggestions && (
              <Card className="border-emerald-500/35 bg-emerald-500/10">
                <CardContent className="p-3.5 grid gap-2">
                  <strong className="text-xs text-emerald-300">
                    Choose the exact location for that drop:
                  </strong>
                  <div className="flex flex-wrap gap-1.5">
                    {dropSuggestions.map((loc) => (
                      <Button
                        key={loc.id}
                        type="button"
                        variant="secondary"
                        size="xs"
                        onClick={() => {
                          addLocation(loc.id);
                          setDropSuggestions(null);
                        }}
                      >
                        + {loc.name}
                      </Button>
                    ))}
                  </div>
                </CardContent>
              </Card>
            )}

            {activeSession?.selectedProduct && (
              <Card>
                <CardContent className="p-4 grid gap-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <strong className="text-sm text-zinc-100">
                        {activeSession.selectedProduct.name}
                      </strong>
                      <div className="text-xs text-zinc-400">
                        {activeSession.selectedLocations.length === 0
                          ? "Pick markets below or drop onto the 3D Globe"
                          : `${activeSession.selectedLocations.length} market(s) ready`}
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => setShowDetails((d) => !d)}
                      >
                        <span>Options</span>
                        <ChevronDown size={13} />
                      </Button>
                      <Button
                        type="button"
                        variant="emerald"
                        size="sm"
                        disabled={isRunning}
                        onClick={() => runResearch()}
                      >
                        {isRunning
                          ? "Checking..."
                          : activeSession.selectedLocations.length === 0
                          ? "Open Globe"
                          : `Run Check (${activeSession.selectedLocations.length})`}
                      </Button>
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-1.5">
                    <Button
                      type="button"
                      variant="secondary"
                      size="xs"
                      onClick={() => {
                        updateSessionPatch({ selectedLocations: ["nyc"] });
                        openMapDrawer();
                      }}
                    >
                      1 market (NYC)
                    </Button>
                    <Button
                      type="button"
                      variant="secondary"
                      size="xs"
                      onClick={() => {
                        updateSessionPatch({
                          selectedLocations: ["nyc", "ca", "tx", "nj"],
                        });
                        openMapDrawer();
                      }}
                    >
                      Compare US states
                    </Button>
                    <Button
                      type="button"
                      variant="secondary"
                      size="xs"
                      onClick={() => {
                        updateSessionPatch({
                          selectedLocations: [
                            "nyc",
                            "ca",
                            "cn",
                            "kr",
                            "jp",
                            "de",
                            "fr",
                            "ae",
                            "sa",
                          ],
                        });
                        openMapDrawer();
                      }}
                    >
                      US vs Asia vs EU vs Middle East
                    </Button>
                  </div>

                  {showDetails && (
                    <div className="details-row">
                      <label>
                        Channel
                        <select
                          value={activeSession.facts.salesChannel}
                          onChange={(e) =>
                            updateSessionPatch({
                              facts: {
                                ...activeSession.facts,
                                salesChannel: e.target
                                  .value as ClarifyingFacts["salesChannel"],
                              },
                            })
                          }
                        >
                          <option value="online">Online</option>
                          <option value="retail">Retail</option>
                          <option value="b2b">B2B</option>
                        </select>
                      </label>
                      <label>
                        Date
                        <input
                          type="date"
                          value={activeSession.facts.asOfDate}
                          onChange={(e) =>
                            updateSessionPatch({
                              facts: {
                                ...activeSession.facts,
                                asOfDate: e.target.value,
                              },
                            })
                          }
                        />
                      </label>
                      <label>
                        Model #
                        <input
                          style={{ width: 120 }}
                          value={activeSession.selectedProduct.modelNumber ?? ""}
                          onChange={(e) =>
                            updateSessionPatch({
                              selectedProduct: {
                                ...activeSession.selectedProduct!,
                                modelNumber: e.target.value,
                              },
                            })
                          }
                        />
                      </label>
                    </div>
                  )}
                </CardContent>
              </Card>
            )}

            {isRunning && (
              <div className="running-banner">
                <Sparkles size={15} />
                <span>
                  Verifying rules, dates, and live AI evidence across your selected markets...
                </span>
              </div>
            )}
          </div>
        </div>

        <div className="cg-composer-wrap">
          <form className="cg-composer" onSubmit={handleSendChat}>
            <input
              aria-label="Message"
              placeholder="Ask about a product (e.g., e-bike replacement battery, AI chip)..."
              value={chatInput}
              onChange={(e) => setChatInput(e.target.value)}
            />
            <button
              type="submit"
              className="cg-send-btn"
              aria-label="Send message"
              disabled={!chatInput.trim() || sendChatMutation.isPending}
            >
              <ArrowUp size={16} />
            </button>
          </form>
          <div className="cg-disclaimer">
            Testing preview · Verify cited official sources before acting on sales, shipments, or recalls.
          </div>
        </div>
      </main>

      {/* OPENABLE 3D GLOBE & VECTOR WORLD MAP DRAWER */}
      <WorldMapDrawer
        open={mapOpen}
        atlas={atlas}
        selectedLocations={activeSession?.selectedLocations ?? []}
        progressByJurisdiction={progressMap}
        isRunning={isRunning}
        activeProductName={activeSession?.selectedProduct?.name}
        quickProducts={STARTER_PRODUCTS}
        onClose={() => setMapOpen(false)}
        onToggleLocation={toggleLocation}
        onAddLocation={addLocation}
        onSelectProductQuick={(tpl) => selectProduct(tpl, false)}
        onDropProductOnMap={(productJson, nearest) => {
          const tpl = JSON.parse(productJson) as ProductTemplate;
          selectProduct(tpl, true);
          setDropSuggestions(nearest);
        }}
        onRunResearch={() => runResearch()}
      />

      {/* LAYERED MARKET DETAIL PAGE */}
      <MarketDetailSheet
        open={Boolean(detailSheet)}
        report={detailSheet?.report ?? null}
        productModel={detailSheet?.productModel}
        initialTab={detailSheet?.initialTab}
        onClose={() => setDetailSheet(null)}
        onRefresh={(jId) => runResearch([jId], true)}
        onAttachCertificate={attachCertificate}
      />

      {/* WORKSPACE DIALOG: KNOWLEDGE GRAPH, REVIEW QUEUE & ANALYTICS CHARTS */}
      <Dialog
        open={Boolean(workspaceModal)}
        onOpenChange={(next) => !next && setWorkspaceModal(null)}
      >
        <DialogContent className="max-w-5xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Network className="h-4 w-4 text-emerald-400" />
              <span>Workspace Desk</span>
            </DialogTitle>
            <DialogDescription>
              Visual knowledge map, policy approval queue, and live charts.
            </DialogDescription>
          </DialogHeader>

          <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-4">
            <Tabs
              value={workspaceModal ?? "ontology"}
              onValueChange={(v) => setWorkspaceModal(v as ModalTab)}
            >
              <TabsList className="mb-4">
                <TabsTrigger value="ontology">
                  <Network className="h-3.5 w-3.5" />
                  <span>Knowledge Graph</span>
                </TabsTrigger>
                <TabsTrigger value="review">
                  <ShieldCheck className="h-3.5 w-3.5" />
                  <span>Review Queue ({pendingCount})</span>
                </TabsTrigger>
                <TabsTrigger value="analytics">
                  <Activity className="h-3.5 w-3.5" />
                  <span>Analytics Charts</span>
                </TabsTrigger>
              </TabsList>

              <TabsContent value="ontology">
                <OntologyPane data={ontologyData} onRefresh={refreshDeskStats} />
              </TabsContent>

              <TabsContent value="review" className="grid gap-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap gap-1.5">
                    {(["all", "pending", "approved", "rejected"] as QueueFilter[]).map(
                      (f) => (
                        <Button
                          key={f}
                          type="button"
                          size="xs"
                          variant={queueFilter === f ? "emerald" : "secondary"}
                          onClick={() => setQueueFilter(f)}
                        >
                          {f.charAt(0).toUpperCase() + f.slice(1)}
                        </Button>
                      )
                    )}
                  </div>

                  <Button
                    type="button"
                    variant="outline"
                    size="xs"
                    onClick={() =>
                      updateSessionPatch({
                        mode:
                          activeSession?.mode === "reviewer"
                            ? "guest"
                            : "reviewer",
                      })
                    }
                  >
                    <span>
                      Mode:{" "}
                      {activeSession?.mode === "reviewer"
                        ? "Reviewer"
                        : "Guest"}{" "}
                      (Switch)
                    </span>
                  </Button>
                </div>

                {filteredQueue.length === 0 ? (
                  <Card>
                    <CardContent className="p-5 text-sm text-zinc-400">
                      No items match this filter.
                    </CardContent>
                  </Card>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {filteredQueue.map((item) => (
                      <Card key={item.id}>
                        <CardContent className="p-4 grid gap-3">
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <div className="text-[11px] text-zinc-400 uppercase tracking-wide">
                                {item.itemType.replace("_", " ")} ·{" "}
                                {item.jurisdictionId}
                              </div>
                              <h4 className="text-sm font-semibold text-zinc-100 mt-0.5">
                                {item.title}
                              </h4>
                            </div>
                            <Badge
                              variant={
                                item.status === "approved"
                                  ? "success"
                                  : item.status === "rejected"
                                  ? "danger"
                                  : "warning"
                              }
                            >
                              {item.status}
                            </Badge>
                          </div>

                          {item.status === "pending" && (
                            <div className="flex flex-wrap gap-2">
                              <Button
                                type="button"
                                variant="emerald"
                                size="xs"
                                onClick={() =>
                                  reviewDecisionMutation.mutate({
                                    id: item.id,
                                    status: "approved",
                                  })
                                }
                              >
                                <CheckCircle2 className="h-3.5 w-3.5" />
                                <span>Approve</span>
                              </Button>
                              <Button
                                type="button"
                                variant="destructive"
                                size="xs"
                                onClick={() =>
                                  reviewDecisionMutation.mutate({
                                    id: item.id,
                                    status: "rejected",
                                  })
                                }
                              >
                                <XCircle className="h-3.5 w-3.5" />
                                <span>Reject</span>
                              </Button>
                            </div>
                          )}
                        </CardContent>
                      </Card>
                    ))}
                  </div>
                )}
              </TabsContent>

              <TabsContent value="analytics">
                <AnalyticsDashboard
                  analytics={analytics}
                  atlas={atlas}
                  storageBackend={healthQuery.data?.storageBackend}
                  vaultConfigured={healthQuery.data?.vaultConfigured}
                  onOpenGlobe={() => {
                    setWorkspaceModal(null);
                    openMapDrawer();
                  }}
                  onGoToGraph={() => setWorkspaceModal("ontology")}
                  onStartNewChat={() => {
                    setWorkspaceModal(null);
                    createSessionMutation.mutate();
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
