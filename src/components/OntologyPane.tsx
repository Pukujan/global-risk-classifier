import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import type { ReviewQueueItem } from "../../server/types.js";

export interface OntologyData {
  schema: {
    id: string;
    name: string;
    title: string;
    version: string;
    effectiveVersion: string;
    description: string;
    classes: Array<{ name: string; description: string }>;
    relations: Array<{ name: string; domain: string; range: string }>;
  };
  candidates: ReviewQueueItem[];
  promotedConcepts: ReviewQueueItem[];
  graphStats: {
    provisioned: boolean;
    vertexCounts: Record<string, number>;
    totalVertices: number;
  };
  storedFilesCount: number;
  officialSources: Array<{
    id: string;
    jurisdictionId: string;
    title: string;
    url: string;
  }>;
}

interface OntologyPaneProps {
  data: OntologyData | null;
  onRefresh: () => Promise<void>;
}

type PrefetchItem = {
  sourceId: string;
  fetchProvider: string;
  fileId: string | null;
  standardsDetected: string[];
  candidatesStaged: string[];
  ingested: boolean;
  status?: string;
};

export function OntologyPane({ data, onRefresh }: OntologyPaneProps) {
  const [prefetchReport, setPrefetchReport] = useState<PrefetchItem[] | null>(
    null
  );

  const prefetchMutation = useMutation({
    mutationFn: async () => {
      const res = await fetch("/api/pipeline/prefetch", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      return (await res.json()) as { results?: PrefetchItem[] };
    },
    onSuccess: async (json) => {
      setPrefetchReport(json.results ?? null);
      await onRefresh();
    },
  });

  const promoteMutation = useMutation({
    mutationFn: async (id: string) => {
      await fetch(`/api/ontology/promote/${id}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ note: "Promoted from Living Ontology desk" }),
      });
    },
    onSuccess: async () => {
      await onRefresh();
    },
  });

  if (!data) {
    return (
      <div className="subview-scroll">
        <p style={{ color: "var(--muted)" }}>
          Loading Living Ontology & OctoDB graph state...
        </p>
      </div>
    );
  }

  return (
    <div className="subview-scroll">
      <div className="report-card">
        <div className="report-head">
          <div>
            <small style={{ color: "var(--muted)" }}>
              Core schema v{data.schema.version} · Effective Living Version v
              {data.schema.effectiveVersion}
            </small>
            <h3 style={{ margin: "2px 0 4px" }}>{data.schema.title}</h3>
            <p style={{ margin: 0, fontSize: 13, color: "var(--muted)" }}>
              {data.schema.description}
            </p>
          </div>
          <button
            type="button"
            className="btn-primary"
            disabled={prefetchMutation.isPending}
            onClick={() => prefetchMutation.mutate()}
          >
            {prefetchMutation.isPending
              ? "Fetching official feeds..."
              : "Run Live Pre-Fetch Pipeline"}
          </button>
        </div>

        <div className="kpi-grid">
          <div className="kpi-card">
            <small style={{ color: "var(--muted)" }}>OctoDB Graph Vertices</small>
            <strong>{data.graphStats.totalVertices}</strong>
          </div>
          <div className="kpi-card">
            <small style={{ color: "var(--muted)" }}>
              Archived Snapshots & Files
            </small>
            <strong>{data.storedFilesCount}</strong>
          </div>
          <div className="kpi-card">
            <small style={{ color: "var(--muted)" }}>Promoted Concepts</small>
            <strong>{data.promotedConcepts.length}</strong>
          </div>
          <div className="kpi-card">
            <small style={{ color: "var(--muted)" }}>Pending Candidates</small>
            <strong>{data.candidates.length}</strong>
          </div>
        </div>
      </div>

      {prefetchReport && (
        <div className="report-card">
          <h4 style={{ margin: 0 }}>Latest Live Pre-Fetch Ingestion Results</h4>
          {prefetchReport.map((item) => (
            <div key={item.sourceId} className="check-row">
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  gap: 8,
                }}
              >
                <strong>{item.sourceId}</strong>
                <span
                  style={{
                    fontSize: 11,
                    color: item.ingested ? "var(--mint)" : "var(--amber)",
                  }}
                >
                  {item.status ??
                    (item.ingested
                      ? `Ingested (${item.fetchProvider})`
                      : item.fetchProvider)}
                </span>
              </div>
              <small style={{ color: "var(--muted)" }}>
                Standards: {item.standardsDetected.join(", ") || "None detected"}{" "}
                · Candidates staged:{" "}
                {item.candidatesStaged.join(", ") || "None"}
              </small>
            </div>
          ))}
        </div>
      )}

      <div className="report-card">
        <h4 style={{ margin: 0 }}>
          Staged Candidate Concepts ({data.candidates.length})
        </h4>
        {data.candidates.length === 0 ? (
          <p style={{ margin: 0, fontSize: 13, color: "var(--muted)" }}>
            No pending ontology additions right now. When live ingestion
            discovers a new regulatory concept outside v1, it appears here for
            safe promotion.
          </p>
        ) : (
          data.candidates.map((cand) => (
            <div key={cand.id} className="check-row">
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  gap: 8,
                  alignItems: "center",
                }}
              >
                <div>
                  <strong>{cand.title}</strong>
                  <div style={{ fontSize: 12, color: "var(--muted)" }}>
                    Jurisdiction: {cand.jurisdictionId} ·{" "}
                    {String(
                      (cand.payload as { description?: string }).description ??
                        ""
                    )}
                  </div>
                </div>
                <button
                  type="button"
                  className="btn-primary"
                  disabled={promoteMutation.isPending}
                  onClick={() => promoteMutation.mutate(cand.id)}
                >
                  Promote to v1.{data.promotedConcepts.length + 1}
                </button>
              </div>
            </div>
          ))
        )}
      </div>

      {data.promotedConcepts.length > 0 && (
        <div className="report-card">
          <h4 style={{ margin: 0 }}>
            Promoted Living Concepts ({data.promotedConcepts.length})
          </h4>
          <div className="chip-row">
            {data.promotedConcepts.map((p) => (
              <span key={p.id} className="chip active">
                {String(
                  (p.payload as { conceptName?: string }).conceptName ?? p.title
                )}
              </span>
            ))}
          </div>
        </div>
      )}

      <div className="report-card">
        <h4 style={{ margin: 0 }}>Core Ontology Classes & Relations</h4>
        <div className="product-cards">
          {data.schema.classes.map((cls) => (
            <div key={cls.name} className="check-row">
              <strong>{cls.name}</strong>
              <small style={{ color: "var(--muted)" }}>{cls.description}</small>
            </div>
          ))}
        </div>
        <div className="chip-row" style={{ marginTop: 6 }}>
          {data.schema.relations.map((rel) => (
            <span key={rel.name} className="chip">
              {rel.domain} —[{rel.name}]→ {rel.range}
            </span>
          ))}
        </div>
      </div>

      <div className="report-card">
        <h4 style={{ margin: 0 }}>Live OctoDB Graph Breakdown</h4>
        <div className="chip-row">
          {Object.entries(data.graphStats.vertexCounts).map(([type, count]) => (
            <span key={type} className="chip">
              {type}: {count}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}
