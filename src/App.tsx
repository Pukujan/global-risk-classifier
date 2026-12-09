import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { MapPane } from "./components/MapPane.js";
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

type ActiveTab = "desk" | "ontology" | "review" | "analytics";

interface AnalyticsSummary {
  totalSessions: number;
  totalResearchRuns: number;
  certificatesAttached: number;
  holdsCleared: number;
  pendingReviewCount: number;
  ontologyCandidatesCount: number;
  byOutcome: Record<string, number>;
  byMarket: Record<string, number>;
}

const DEFAULT_FACTS: ClarifyingFacts = {
  isStandalone: true,
  isRefurbished: false,
  salesChannel: "online",
  asOfDate: "2026-12-09",
  knownDestination: true,
};

export default function App() {
  const queryClient = useQueryClient();
  const [activeTab, setActiveTab] = useState<ActiveTab>("desk");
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
      return (await r.json()) as { storageBackend?: string };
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
        body: JSON.stringify({ title: "New Compliance Research" }),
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
      setActiveTab("desk");
    },
  });

  // Automatically select first session or create one on initial load
  useEffect(() => {
    if (activeSessionId || !sessionsQuery.isSuccess || createSessionMutation.isPending) {
      return;
    }
    const first = sessionsQuery.data.sessions[0];
    if (first) {
      setActiveSessionId(first.id);
    } else {
      createSessionMutation.mutate();
    }
  }, [activeSessionId, sessionsQuery.isSuccess, sessionsQuery.data, createSessionMutation.isPending]);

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
          decisionNote: `${status} in reviewer desk`,
        }),
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["review-queue"] });
      queryClient.invalidateQueries({ queryKey: ["analytics"] });
      queryClient.invalidateQueries({ queryKey: ["ontology"] });
    },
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
  const storageBackend = healthQuery.data?.storageBackend ?? "connecting";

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

  const selectProduct = (tpl: ProductTemplate) => {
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
    if (targets.length === 0) return;

    setIsRunning(true);
    const initialProgress: Record<
      string,
      { message: string; progress: number }
    > = {};
    for (const id of targets) {
      initialProgress[id] = {
        message: "Queued for verification...",
        progress: 10,
      };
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

  const pendingCount = reviewQueue.filter((i) => i.status === "pending").length;

  return (
    <div className="app">
      {/* LEFT SIDEBAR */}
      <aside className="sidebar" aria-label="Sessions and workspace views">
        <div className="brand">
          <span className="brand-mark" aria-hidden="true">
            ◎
          </span>
          <span>Global Risk Classifier</span>
        </div>

        <button
          type="button"
          className="btn-new"
          disabled={createSessionMutation.isPending}
          onClick={() => createSessionMutation.mutate()}
        >
          + New research chat
        </button>

        <nav className="nav-tabs" aria-label="Workspace panels">
          <button
            type="button"
            className={`nav-tab${activeTab === "desk" ? " active" : ""}`}
            onClick={() => setActiveTab("desk")}
          >
            <span>Research Desk</span>
          </button>
          <button
            type="button"
            className={`nav-tab${activeTab === "ontology" ? " active" : ""}`}
            onClick={() => {
              setActiveTab("ontology");
              refreshDeskStats();
            }}
          >
            <span>Living Ontology</span>
            {ontologyData && ontologyData.candidates.length > 0 && (
              <span className="pill-count">
                {ontologyData.candidates.length}
              </span>
            )}
          </button>
          <button
            type="button"
            className={`nav-tab${activeTab === "review" ? " active" : ""}`}
            onClick={() => {
              setActiveTab("review");
              refreshDeskStats();
            }}
          >
            <span>Review Queue</span>
            {pendingCount > 0 && (
              <span className="pill-count">{pendingCount}</span>
            )}
          </button>
          <button
            type="button"
            className={`nav-tab${activeTab === "analytics" ? " active" : ""}`}
            onClick={() => {
              setActiveTab("analytics");
              refreshDeskStats();
            }}
          >
            <span>Analytics</span>
          </button>
        </nav>

        <div className="side-label">Saved sessions</div>
        <div className="sessions-list">
          {sessions.map((s) => (
            <button
              key={s.id}
              type="button"
              className={`session-btn${
                s.id === activeSession?.id ? " current" : ""
              }`}
              onClick={() => {
                setActiveTab("desk");
                setActiveSessionId(s.id);
                setDropSuggestions(null);
              }}
            >
              {s.title}
            </button>
          ))}
        </div>

        <div className="mode-footer">
          <div>OctoDB · {storageBackend}</div>
          <div className="mode-switch">
            <button
              type="button"
              className={`mode-btn${
                activeSession?.mode !== "reviewer" ? " active" : ""
              }`}
              onClick={() => updateSessionPatch({ mode: "guest" })}
            >
              Guest Preview
            </button>
            <button
              type="button"
              className={`mode-btn${
                activeSession?.mode === "reviewer" ? " active" : ""
              }`}
              onClick={() => updateSessionPatch({ mode: "reviewer" })}
            >
              Reviewer Mode
            </button>
          </div>
        </div>
      </aside>

      {/* CENTER PANEL */}
      <section className="center-pane" aria-label="Workspace center view">
        <header className="pane-head">
          <span className="pane-title">
            {activeTab === "desk"
              ? activeSession?.title ?? "Research chat"
              : activeTab === "ontology"
              ? "Living Ontology & Ingestion Pipeline"
              : activeTab === "review"
              ? "Human Review & Escalation Queue"
              : "Market Access Business Intelligence"}
          </span>
          <span className="badge-preview">
            Testing preview · Review required
          </span>
        </header>

        {activeTab === "desk" && (
          <>
            <div className="chat-history">
              <div className="thread">
                {messages.map((msg) =>
                  msg.role === "user" ? (
                    <div key={msg.id} className="msg-user">
                      {msg.content}
                    </div>
                  ) : (
                    <div key={msg.id} className="msg-assistant">
                      <div className="avatar" aria-hidden="true">
                        G
                      </div>
                      <div className="msg-body">
                        <div>{msg.content}</div>

                        {msg.kind === "intake_cards" && (
                          <div className="product-cards">
                            {(
                              (
                                msg.payload as {
                                  products?: ProductTemplate[];
                                }
                              )?.products ?? []
                            ).map((tpl) => {
                              const selected =
                                activeSession?.selectedProduct?.type ===
                                tpl.type;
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
                                  }}
                                  onClick={() => selectProduct(tpl)}
                                  className={`product-card${
                                    selected ? " selected" : ""
                                  }`}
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
                          Boolean(
                            (msg.payload as ResearchRunResult)?.reports
                          ) && (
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
                )}

                {dropSuggestions && (
                  <div className="confirm-box">
                    <strong>Where did you want to drop that product?</strong>
                    <div className="chip-row">
                      {dropSuggestions.map((loc) => (
                        <button
                          key={loc.id}
                          type="button"
                          className="chip"
                          onClick={() => {
                            addLocation(loc.id);
                            setDropSuggestions(null);
                          }}
                        >
                          {loc.name}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {activeSession?.selectedProduct && (
                  <div className="confirm-box">
                    <div
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        gap: 8,
                        flexWrap: "wrap",
                      }}
                    >
                      <strong>
                        Confirm intake: {activeSession.selectedProduct.name}
                      </strong>
                      <small style={{ color: "var(--muted)" }}>
                        {activeSession.selectedLocations.length === 0
                          ? "Select 1 or more locations on the map →"
                          : `${activeSession.selectedLocations.length} jurisdiction(s) selected`}
                      </small>
                    </div>

                    <div className="facts-grid">
                      <label>
                        Channel:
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
                          <option value="online">Online sale</option>
                          <option value="retail">In-store retail</option>
                          <option value="b2b">B2B / Wholesale</option>
                        </select>
                      </label>

                      <label>
                        As-of date:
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
                        Model #:
                        <input
                          style={{ width: 120 }}
                          value={
                            activeSession.selectedProduct.modelNumber ?? ""
                          }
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

                    <div className="chip-row">
                      <button
                        type="button"
                        className="btn-primary"
                        disabled={
                          isRunning ||
                          activeSession.selectedLocations.length === 0
                        }
                        onClick={() => runResearch()}
                      >
                        {isRunning
                          ? "Running verification..."
                          : `Confirm & Run Research (${activeSession.selectedLocations.length})`}
                      </button>
                      <button
                        type="button"
                        className="chip"
                        onClick={() =>
                          updateSessionPatch({
                            selectedLocations: ["nyc", "nj", "de", "cn"],
                          })
                        }
                      >
                        Compare NYC + NJ + Germany + China
                      </button>
                      <button
                        type="button"
                        className="chip"
                        onClick={() =>
                          updateSessionPatch({
                            selectedLocations: [
                              "nyc",
                              "ca",
                              "tx",
                              "cn",
                              "kr",
                              "jp",
                              "de",
                              "fr",
                              "ae",
                              "sa",
                            ],
                          })
                        }
                      >
                        Compare US vs Asia vs EU vs Middle East (10)
                      </button>
                      <button
                        type="button"
                        className="chip"
                        onClick={() =>
                          updateSessionPatch({
                            selectedProduct: {
                              id: "prod-semiconductor",
                              name: "AI / Advanced Semiconductor Chip",
                              type: "semiconductor",
                              modelNumber: "CHIP-H200-ADV",
                              isStandalone: true,
                              salesChannel: activeSession.facts.salesChannel,
                            },
                            selectedLocations: [
                              "ca",
                              "cn",
                              "tw",
                              "kr",
                              "jp",
                              "sg",
                              "nl",
                              "de",
                              "ae",
                              "sa",
                            ],
                          })
                        }
                      >
                        Compare Semiconductor Markets (10)
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>

            <div className="composer">
              <form className="composer-form" onSubmit={handleSendChat}>
                <input
                  aria-label="Describe what you want to sell or ship"
                  placeholder="Type a product (e.g., e-bike replacement battery or AI chip)..."
                  value={chatInput}
                  onChange={(e) => setChatInput(e.target.value)}
                />
                <button
                  type="submit"
                  className="btn-primary"
                  disabled={sendChatMutation.isPending}
                >
                  Send
                </button>
              </form>
              <p className="disclaimer">
                Testing preview · Verify cited official sources and obtain
                reviewer approval before acting on sales, shipments, refunds, or
                recalls.
              </p>
            </div>
          </>
        )}

        {activeTab === "ontology" && (
          <OntologyPane data={ontologyData} onRefresh={refreshDeskStats} />
        )}

        {activeTab === "review" && (
          <div className="subview-scroll">
            {reviewQueue.length === 0 && (
              <p style={{ color: "var(--muted)" }}>
                No items in the review queue yet. Drop a product on an
                unreviewed city (like Tokyo) or ingest a new concept to trigger
                review escalations.
              </p>
            )}
            {reviewQueue.map((item) => (
              <div key={item.id} className="report-card">
                <div className="report-head">
                  <div>
                    <small style={{ color: "var(--muted)" }}>
                      {item.itemType.replace("_", " ")} · {item.jurisdictionId}
                    </small>
                    <h4 style={{ margin: "2px 0 0" }}>{item.title}</h4>
                  </div>
                  <span
                    className={`status-badge status-${
                      item.status === "approved" ? "ready" : "needs_review"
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
                      disabled={reviewDecisionMutation.isPending}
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
                      disabled={reviewDecisionMutation.isPending}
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

        {activeTab === "analytics" && (
          <div className="subview-scroll">
            <div className="kpi-grid">
              <div className="kpi-card">
                <small style={{ color: "var(--muted)" }}>Saved Sessions</small>
                <strong>{analytics?.totalSessions ?? 0}</strong>
              </div>
              <div className="kpi-card">
                <small style={{ color: "var(--muted)" }}>
                  Market Assessments
                </small>
                <strong>{analytics?.totalResearchRuns ?? 0}</strong>
              </div>
              <div className="kpi-card">
                <small style={{ color: "var(--muted)" }}>
                  Certificates Attached
                </small>
                <strong>{analytics?.certificatesAttached ?? 0}</strong>
              </div>
              <div className="kpi-card">
                <small style={{ color: "var(--muted)" }}>Holds Cleared</small>
                <strong>{analytics?.holdsCleared ?? 0}</strong>
              </div>
              <div className="kpi-card">
                <small style={{ color: "var(--muted)" }}>Open Reviews</small>
                <strong>{analytics?.pendingReviewCount ?? 0}</strong>
              </div>
              <div className="kpi-card">
                <small style={{ color: "var(--muted)" }}>
                  Ontology Candidates
                </small>
                <strong>{analytics?.ontologyCandidatesCount ?? 0}</strong>
              </div>
            </div>
          </div>
        )}
      </section>

      {/* RIGHT MAP PANEL */}
      <MapPane
        atlas={atlas}
        selectedLocations={activeSession?.selectedLocations ?? []}
        progressByJurisdiction={progressMap}
        isRunning={isRunning}
        onToggleLocation={toggleLocation}
        onAddLocation={addLocation}
        onDropProductOnMap={(productJson, nearest) => {
          const tpl = JSON.parse(productJson) as ProductTemplate;
          selectProduct(tpl);
          setDropSuggestions(nearest);
        }}
      />
    </div>
  );
}
