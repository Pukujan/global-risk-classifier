import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowUp,
  ChevronDown,
  Map as MapIcon,
  PanelLeft,
  Plus,
  Settings2,
  Sparkles,
  X,
} from "lucide-react";
import { WorldMapDrawer } from "./components/WorldMapDrawer.js";
import { OntologyPane, type OntologyData } from "./components/OntologyPane.js";
import { ReportCard } from "./components/ReportCard.js";
import { ProductSvgIcon } from "./components/ProductIcons.js";
import type {
  ChatMessage,
  ChatSession,
  ClarifyingFacts,
  JurisdictionSummary,
  ProductSpec,
  ResearchRunResult,
  ReviewQueueItem,
} from "../server/types.js";
import type { ProductTemplate } from "../server/catalog.js";

type ModalTab = "ontology" | "review" | "analytics";

interface AnalyticsSummary {
  totalSessions: number;
  totalResearchRuns: number;
  certificatesAttached: number;
  holdsCleared: number;
  pendingReviewCount: number;
  ontologyCandidatesCount: number;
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

export default function App() {
  const queryClient = useQueryClient();
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [mapOpen, setMapOpen] = useState(false);
  const [workspaceModal, setWorkspaceModal] = useState<ModalTab | null>(null);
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
      return (await r.json()) as AnalyticsSummary;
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
      setMapOpen(true);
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
    if (openDrawer) setMapOpen(true);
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
      setMapOpen(true);
      return;
    }

    setIsRunning(true);
    setMapOpen(true);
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

  return (
    <div className="shell">
      {/* MINIMAL CHATGPT SIDEBAR */}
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
          <button
            type="button"
            className="icon-btn-sm"
            aria-label="Hide sidebar"
            onClick={() => setSidebarOpen(false)}
          >
            <PanelLeft size={14} />
          </button>
        </div>

        <button
          type="button"
          className="cg-new-btn"
          disabled={createSessionMutation.isPending}
          onClick={() => createSessionMutation.mutate()}
        >
          <Plus size={15} />
          <span>New chat</span>
        </button>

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
              }}
            >
              {s.title}
            </button>
          ))}
        </div>

        <div className="cg-side-footer">
          <button
            type="button"
            className="cg-settings-btn"
            onClick={() => {
              setWorkspaceModal("ontology");
              refreshDeskStats();
            }}
          >
            <span style={{ display: "inline-flex", alignItems: "center", gap: 7 }}>
              <Settings2 size={14} />
              <span>Ontology & Queue</span>
            </span>
            {pendingCount > 0 && <span className="dot-badge">{pendingCount}</span>}
          </button>
        </div>
      </aside>

      {/* CENTER CHATGPT CONVERSATION STAGE */}
      <main className="cg-main">
        <header className="cg-header">
          <div className="cg-header-left">
            {!sidebarOpen && (
              <button
                type="button"
                className="icon-btn"
                aria-label="Open sidebar"
                onClick={() => setSidebarOpen(true)}
              >
                <PanelLeft size={16} />
              </button>
            )}
            <span className="cg-title">
              {activeSession?.title ?? "New chat"}
            </span>
          </div>

          <div className="cg-header-right">
            <button
              type="button"
              className={`map-toggle-btn${mapOpen ? " active" : ""}`}
              onClick={() => setMapOpen((v) => !v)}
            >
              <MapIcon size={15} />
              <span>Map</span>
              {activeSession && activeSession.selectedLocations.length > 0 && (
                <span className="count-pill">
                  {activeSession.selectedLocations.length}
                </span>
              )}
            </button>
          </div>
        </header>

        <div className="cg-thread-scroll">
          <div className="cg-thread">
            {isFreshWelcome ? (
              <div className="welcome-hero">
                <h1>What product do you want to check?</h1>
                <p>
                  Pick or drag an item onto the map, or describe it below. We’ll
                  check today’s rules, pending proposals, and safety notices.
                </p>
                <div className="product-grid">
                  {STARTER_PRODUCTS.map((tpl) => (
                    <button
                      key={tpl.id}
                      type="button"
                      draggable
                      onDragStart={(e) => {
                        e.dataTransfer.setData(
                          "application/x-grc-product",
                          JSON.stringify(tpl)
                        );
                        setMapOpen(true);
                      }}
                      onClick={() => selectProduct(tpl)}
                      className="p-card"
                    >
                      <ProductSvgIcon type={tpl.type} />
                      <strong>{tpl.name}</strong>
                      <small>{tpl.shortDesc}</small>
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
                                onDragStart={(e) => {
                                  e.dataTransfer.setData(
                                    "application/x-grc-product",
                                    JSON.stringify(tpl)
                                  );
                                  setMapOpen(true);
                                }}
                                onClick={() => selectProduct(tpl)}
                                className={`p-card${selected ? " selected" : ""}`}
                              >
                                <ProductSvgIcon type={tpl.type} />
                                <strong>{tpl.name}</strong>
                                <small>{tpl.shortDesc}</small>
                              </button>
                            );
                          })}
                        </div>
                      )}

                      {msg.kind === "report" &&
                        Boolean((msg.payload as ResearchRunResult)?.reports) && (
                          <div style={{ display: "grid", gap: 12 }}>
                            {(msg.payload as ResearchRunResult).reports.map(
                              (rep) => (
                                <ReportCard
                                  key={rep.jurisdictionId}
                                  report={rep}
                                  productModel={
                                    (msg.payload as ResearchRunResult).product
                                      .modelNumber
                                  }
                                  onAttachCertificate={attachCertificate}
                                  onRefresh={(jId) => runResearch([jId], true)}
                                />
                              )
                            )}
                          </div>
                        )}
                    </div>
                  </div>
                )
              )
            )}

            {dropSuggestions && (
              <div className="confirm-card">
                <strong>Choose the exact location for that drop:</strong>
                <div className="quick-chips">
                  {dropSuggestions.map((loc) => (
                    <button
                      key={loc.id}
                      type="button"
                      className="q-chip"
                      onClick={() => {
                        addLocation(loc.id);
                        setDropSuggestions(null);
                      }}
                    >
                      + {loc.name}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {activeSession?.selectedProduct && (
              <div className="confirm-card">
                <div className="confirm-top">
                  <div>
                    <strong>{activeSession.selectedProduct.name}</strong>
                    <div style={{ fontSize: 12, color: "var(--muted)" }}>
                      {activeSession.selectedLocations.length === 0
                        ? "Pick 1 location or compare several on the Map"
                        : `${activeSession.selectedLocations.length} market(s) selected`}
                    </div>
                  </div>
                  <div style={{ display: "flex", gap: 7, alignItems: "center" }}>
                    <button
                      type="button"
                      className="btn-ghost"
                      onClick={() => setShowDetails((d) => !d)}
                    >
                      <span>Details</span>
                      <ChevronDown size={13} />
                    </button>
                    <button
                      type="button"
                      className="btn-accent"
                      disabled={isRunning}
                      onClick={() => runResearch()}
                    >
                      {isRunning
                        ? "Checking..."
                        : activeSession.selectedLocations.length === 0
                        ? "Choose on Map"
                        : `Run Check (${activeSession.selectedLocations.length})`}
                    </button>
                  </div>
                </div>

                <div className="quick-chips">
                  <button
                    type="button"
                    className="q-chip"
                    onClick={() => {
                      updateSessionPatch({ selectedLocations: ["nyc"] });
                      setMapOpen(true);
                    }}
                  >
                    1 market (NYC)
                  </button>
                  <button
                    type="button"
                    className="q-chip"
                    onClick={() => {
                      updateSessionPatch({
                        selectedLocations: ["nyc", "ca", "tx", "nj"],
                      });
                      setMapOpen(true);
                    }}
                  >
                    Compare US states
                  </button>
                  <button
                    type="button"
                    className="q-chip"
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
                      setMapOpen(true);
                    }}
                  >
                    US vs Asia vs EU vs Middle East
                  </button>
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
              </div>
            )}

            {isRunning && (
              <div className="running-banner">
                <Sparkles size={15} />
                <span>
                  Verifying rules, dates, and Jev (OpenRouter) evidence across your selected markets...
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

      {/* OPENABLE REAL VECTOR WORLD MAP DRAWER */}
      <WorldMapDrawer
        open={mapOpen}
        atlas={atlas}
        selectedLocations={activeSession?.selectedLocations ?? []}
        progressByJurisdiction={progressMap}
        isRunning={isRunning}
        onClose={() => setMapOpen(false)}
        onToggleLocation={toggleLocation}
        onAddLocation={addLocation}
        onDropProductOnMap={(productJson, nearest) => {
          const tpl = JSON.parse(productJson) as ProductTemplate;
          selectProduct(tpl, true);
          setDropSuggestions(nearest);
        }}
        onRunResearch={() => runResearch()}
      />

      {/* ONTOLOGY, REVIEW QUEUE & ANALYTICS MODAL */}
      {workspaceModal && (
        <div
          className="modal-backdrop"
          onClick={() => setWorkspaceModal(null)}
        >
          <div
            className="modal-sheet"
            onClick={(e) => e.stopPropagation()}
          >
            <header className="modal-head">
              <div className="modal-tabs">
                <button
                  type="button"
                  className={`region-pill${
                    workspaceModal === "ontology" ? " active" : ""
                  }`}
                  onClick={() => setWorkspaceModal("ontology")}
                >
                  Living Ontology
                </button>
                <button
                  type="button"
                  className={`region-pill${
                    workspaceModal === "review" ? " active" : ""
                  }`}
                  onClick={() => setWorkspaceModal("review")}
                >
                  Review Queue ({pendingCount})
                </button>
                <button
                  type="button"
                  className={`region-pill${
                    workspaceModal === "analytics" ? " active" : ""
                  }`}
                  onClick={() => setWorkspaceModal("analytics")}
                >
                  Analytics & Status
                </button>
              </div>
              <button
                type="button"
                className="icon-btn"
                onClick={() => setWorkspaceModal(null)}
                aria-label="Close workspace panel"
              >
                <X size={16} />
              </button>
            </header>

            <div className="modal-body">
              {workspaceModal === "ontology" && (
                <OntologyPane data={ontologyData} onRefresh={refreshDeskStats} />
              )}

              {workspaceModal === "review" && (
                <div className="subview-scroll">
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <span className="muted-hint">
                      Mode: {activeSession?.mode === "reviewer" ? "Reviewer" : "Guest"}
                    </span>
                    <button
                      type="button"
                      className="btn-secondary"
                      onClick={() =>
                        updateSessionPatch({
                          mode:
                            activeSession?.mode === "reviewer"
                              ? "guest"
                              : "reviewer",
                        })
                      }
                    >
                      Switch to{" "}
                      {activeSession?.mode === "reviewer"
                        ? "Guest Mode"
                        : "Reviewer Mode"}
                    </button>
                  </div>
                  {reviewQueue.map((item) => (
                    <div key={item.id} className="report-card">
                      <div className="report-head">
                        <div>
                          <small className="muted-hint">
                            {item.itemType.replace("_", " ")} ·{" "}
                            {item.jurisdictionId}
                          </small>
                          <h4 style={{ margin: "2px 0 0" }}>{item.title}</h4>
                        </div>
                        <span
                          className={`status-badge ${
                            item.status === "approved" ? "status-ready" : ""
                          }`}
                        >
                          {item.status}
                        </span>
                      </div>
                      {item.status === "pending" && (
                        <div className="chip-row">
                          <button
                            type="button"
                            className="btn-primary"
                            onClick={() =>
                              reviewDecisionMutation.mutate({
                                id: item.id,
                                status: "approved",
                              })
                            }
                          >
                            Approve as Policy Owner
                          </button>
                          <button
                            type="button"
                            className="btn-secondary"
                            onClick={() =>
                              reviewDecisionMutation.mutate({
                                id: item.id,
                                status: "rejected",
                              })
                            }
                          >
                            Reject
                          </button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}

              {workspaceModal === "analytics" && (
                <div className="kpi-grid">
                  <div className="kpi-card">
                    <small className="muted-hint">Saved Chats</small>
                    <strong>{analytics?.totalSessions ?? 0}</strong>
                  </div>
                  <div className="kpi-card">
                    <small className="muted-hint">Checks Run</small>
                    <strong>{analytics?.totalResearchRuns ?? 0}</strong>
                  </div>
                  <div className="kpi-card">
                    <small className="muted-hint">Holds Cleared</small>
                    <strong>{analytics?.holdsCleared ?? 0}</strong>
                  </div>
                  <div className="kpi-card">
                    <small className="muted-hint">OctoDB Storage</small>
                    <strong style={{ fontSize: 15 }}>
                      {healthQuery.data?.storageBackend ?? "connected"}
                    </strong>
                  </div>
                  <div className="kpi-card">
                    <small className="muted-hint">Jev OpenRouter</small>
                    <strong style={{ fontSize: 15 }}>
                      {healthQuery.data?.vaultConfigured ? "Vault Live" : "Fallback"}
                    </strong>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
