import { OctoClient, octoClient } from "./octoClient.js";
import { ensurePostgresSchema } from "./schema.js";
import { supabaseClient } from "./supabaseClient.js";
import type {
  BiEvent,
  CertificateRecord,
  ChatMessage,
  ChatSession,
  ClarifyingFacts,
  ProductSpec,
  ResearchRunResult,
  ReviewQueueItem,
} from "./types.js";
import type { RawRegulatoryRecord } from "../ontology/validator.js";

export type StorageBackendMode = "supabase" | "octo-postgres" | "octo-graph";

function sqlEscape(value: string): string {
  return value.replace(/\\/g, "\\\\").replace(/'/g, "\\'");
}

function parseJsonField<T>(raw: unknown, fallback: T): T {
  if (raw === null || raw === undefined) return fallback;
  if (typeof raw === "string") {
    try {
      return JSON.parse(raw) as T;
    } catch {
      return fallback;
    }
  }
  return raw as T;
}

const DEFAULT_FACTS: ClarifyingFacts = {
  isStandalone: true,
  isRefurbished: false,
  salesChannel: "online",
  asOfDate: "2026-12-09",
  knownDestination: true,
};

export class OctoStorageAdapter {
  private mode: StorageBackendMode | null = null;
  private initPromise: Promise<StorageBackendMode> | null = null;

  constructor(private readonly client: OctoClient = octoClient) {}

  private async sql<T = Record<string, unknown>>(statement: string, params?: unknown[]) {
    const result = await this.client.querySql<T>(statement, params);
    if (!result.ok) throw new Error("Octo PostgreSQL operation failed");
    return result;
  }

  async init(): Promise<StorageBackendMode> {
    if (this.mode) return this.mode;
    if (!this.initPromise) {
      this.initPromise = (async () => {
        const pin = process.env.OCTO_APP_STORAGE;
        if (pin && pin !== "graph" && pin !== "postgres") throw new Error("Invalid OCTO_APP_STORAGE");
        if (pin === "graph") {
          this.mode = "octo-graph";
          return this.mode;
        }
        if (!pin && supabaseClient.isConfigured && (await supabaseClient.ping())) {
          this.mode = "supabase";
          return this.mode;
        }
        const pgReady = await ensurePostgresSchema(this.client);
        if (!pgReady && pin === "postgres") {
          throw new Error("PostgreSQL unavailable. Storage is pinned to prevent divergent writes.");
        }
        this.mode = pgReady ? "octo-postgres" : "octo-graph";
        return this.mode;
      })();
    }
    return this.initPromise;
  }

  async getMode(): Promise<StorageBackendMode> {
    return this.init();
  }

  // ---------- Sessions ----------

  async listSessions(): Promise<ChatSession[]> {
    const mode = await this.init();
    if (mode === "supabase") {
      const res = await supabaseClient.select<Record<string, unknown>>(
        "chat_sessions",
        "select=*&order=updated_at.desc&limit=50"
      );
      return res.rows.map((r) => ({
        id: String(r.id),
        title: String(r.title),
        mode: (r.mode === "reviewer" ? "reviewer" : "guest") as "guest" | "reviewer",
        selectedProduct: parseJsonField(r.selected_product_json, null),
        facts: parseJsonField(r.facts_json, DEFAULT_FACTS),
        selectedLocations: parseJsonField(r.selected_locations_json, []),
        createdAt: String(r.created_at),
        updatedAt: String(r.updated_at),
      }));
    }
    if (mode === "octo-postgres") {
      const res = await this.sql<Record<string, unknown>>(
        "SELECT * FROM chat_sessions ORDER BY updated_at DESC LIMIT 50"
      );
      return res.rows.map((r) => ({
        id: String(r.id),
        title: String(r.title),
        mode: (r.mode === "reviewer" ? "reviewer" : "guest") as "guest" | "reviewer",
        selectedProduct: parseJsonField(r.selected_product_json, null),
        facts: parseJsonField(r.facts_json, DEFAULT_FACTS),
        selectedLocations: parseJsonField(r.selected_locations_json, []),
        createdAt: String(r.created_at),
        updatedAt: String(r.updated_at),
      }));
    }

    const res = await this.client.queryGraph<Record<string, unknown>>(
      "SELECT FROM AppSession ORDER BY updatedAt DESC LIMIT 50"
    );
    return res.rows
      .filter((r) => !(r.deleted === true || r.deleted === "true" || Boolean(r.deletedAt)))
      .map((r) => ({
        id: String(r.key),
        title: String(r.title ?? "Untitled session"),
        mode: (r.mode === "reviewer" ? "reviewer" : "guest") as "guest" | "reviewer",
        selectedProduct: parseJsonField(r.selectedProductJson, null),
        selectedProducts: parseJsonField<ProductSpec[] | undefined>(r.selectedProductsJson, undefined),
        facts: parseJsonField(r.factsJson, DEFAULT_FACTS),
        selectedLocations: parseJsonField(r.selectedLocationsJson, []),
        createdAt: String(r.createdAt ?? ""),
        updatedAt: String(r.updatedAt ?? ""),
      }));
  }

  async getSession(sessionId: string): Promise<ChatSession | null> {
    const mode = await this.init();
    if (mode === "supabase") {
      const res = await supabaseClient.select<Record<string, unknown>>(
        "chat_sessions",
        `select=*&id=eq.${encodeURIComponent(sessionId)}&limit=1`
      );
      const r = res.rows[0];
      if (!r) return null;
      return {
        id: String(r.id),
        title: String(r.title),
        mode: (r.mode === "reviewer" ? "reviewer" : "guest") as "guest" | "reviewer",
        selectedProduct: parseJsonField(r.selected_product_json, null),
        facts: parseJsonField(r.facts_json, DEFAULT_FACTS),
        selectedLocations: parseJsonField(r.selected_locations_json, []),
        createdAt: String(r.created_at),
        updatedAt: String(r.updated_at),
      };
    }
    if (mode === "octo-postgres") {
      const res = await this.sql<Record<string, unknown>>(
        "SELECT * FROM chat_sessions WHERE id = $1 LIMIT 1",
        [sessionId]
      );
      const r = res.rows[0];
      if (!r) return null;
      return {
        id: String(r.id),
        title: String(r.title),
        mode: (r.mode === "reviewer" ? "reviewer" : "guest") as "guest" | "reviewer",
        selectedProduct: parseJsonField(r.selected_product_json, null),
        facts: parseJsonField(r.facts_json, DEFAULT_FACTS),
        selectedLocations: parseJsonField(r.selected_locations_json, []),
        createdAt: String(r.created_at),
        updatedAt: String(r.updated_at),
      };
    }

    const res = await this.client.queryGraph<Record<string, unknown>>(
      `SELECT FROM AppSession WHERE key = '${sqlEscape(sessionId)}' LIMIT 1`
    );
    const r = res.rows[0];
    if (!r || r.deleted === true || r.deleted === "true" || Boolean(r.deletedAt)) return null;
    return {
      id: String(r.key),
      title: String(r.title ?? "Untitled session"),
      mode: (r.mode === "reviewer" ? "reviewer" : "guest") as "guest" | "reviewer",
      selectedProduct: parseJsonField(r.selectedProductJson, null),
      selectedProducts: parseJsonField<ProductSpec[] | undefined>(r.selectedProductsJson, undefined),
      facts: parseJsonField(r.factsJson, DEFAULT_FACTS),
      selectedLocations: parseJsonField(r.selectedLocationsJson, []),
      createdAt: String(r.createdAt ?? ""),
      updatedAt: String(r.updatedAt ?? ""),
    };
  }

  async saveSession(session: ChatSession): Promise<void> {
    const mode = await this.init();
    if (mode === "supabase") {
      await supabaseClient.upsert("chat_sessions", {
        id: session.id,
        title: session.title,
        mode: session.mode,
        selected_product_json: session.selectedProduct,
        facts_json: session.facts,
        selected_locations_json: session.selectedLocations,
        created_at: session.createdAt,
        updated_at: session.updatedAt,
      });
      return;
    }
    if (mode === "octo-postgres") {
      await this.sql(
        `INSERT INTO chat_sessions (id, title, mode, selected_product_json, facts_json, selected_locations_json, created_at, updated_at)
         VALUES ($1, $2, $3, $4::jsonb, $5::jsonb, $6::jsonb, $7, $8)
         ON CONFLICT (id) DO UPDATE SET
           title = EXCLUDED.title,
           mode = EXCLUDED.mode,
           selected_product_json = EXCLUDED.selected_product_json,
           facts_json = EXCLUDED.facts_json,
           selected_locations_json = EXCLUDED.selected_locations_json,
           updated_at = EXCLUDED.updated_at`,
        [
          session.id,
          session.title,
          session.mode,
          JSON.stringify(session.selectedProduct),
          JSON.stringify(session.facts),
          JSON.stringify(session.selectedLocations),
          session.createdAt,
          session.updatedAt,
        ]
      );
      return;
    }

    await this.client.upsertGraph([
      {
        type: "AppSession",
        key: session.id,
        properties: {
          title: session.title,
          mode: session.mode,
          selectedProductJson: JSON.stringify(session.selectedProduct),
          selectedProductsJson: JSON.stringify(
            session.selectedProducts ?? (session.selectedProduct ? [session.selectedProduct] : [])
          ),
          factsJson: JSON.stringify(session.facts),
          selectedLocationsJson: JSON.stringify(session.selectedLocations),
          deleted: false,
          createdAt: session.createdAt,
          updatedAt: session.updatedAt,
        },
      },
    ]);
  }

  async deleteSession(sessionId: string): Promise<void> {
    const mode = await this.init();
    if (mode === "supabase") {
      await supabaseClient.remove("chat_messages", `session_id=eq.${encodeURIComponent(sessionId)}`);
      await supabaseClient.remove("chat_sessions", `id=eq.${encodeURIComponent(sessionId)}`);
      return;
    }
    if (mode === "octo-postgres") {
      await this.sql(
        "WITH removed AS (DELETE FROM chat_messages WHERE session_id = $1) DELETE FROM chat_sessions WHERE id = $1",
        [sessionId]
      );
      return;
    }
    await this.client.executeGraph(
      `DELETE VERTEX AppMessage WHERE sessionId = '${sqlEscape(sessionId)}'`
    );
    const sessionDel = await this.client.executeGraph(
      `DELETE VERTEX AppSession WHERE key = '${sqlEscape(sessionId)}'`
    );
    if (!sessionDel.ok) {
      await this.client.upsertGraph([
        {
          type: "AppSession",
          key: sessionId,
          properties: {
            deleted: true,
            deletedAt: new Date().toISOString(),
          },
        },
      ]);
    }
  }

  // ---------- Messages ----------

  async listMessages(sessionId: string): Promise<ChatMessage[]> {
    const mode = await this.init();
    if (mode === "supabase") {
      const res = await supabaseClient.select<Record<string, unknown>>(
        "chat_messages",
        `select=*&session_id=eq.${encodeURIComponent(sessionId)}&order=created_at.asc`
      );
      return res.rows.map((r) => ({
        id: String(r.id),
        sessionId: String(r.session_id),
        role: (r.role === "user" ? "user" : "assistant") as "user" | "assistant",
        kind: (r.kind as ChatMessage["kind"]) ?? "text",
        content: String(r.content),
        payload: parseJsonField(r.payload_json, undefined),
        createdAt: String(r.created_at),
      }));
    }
    if (mode === "octo-postgres") {
      const res = await this.sql<Record<string, unknown>>(
        "SELECT * FROM chat_messages WHERE session_id = $1 ORDER BY created_at ASC",
        [sessionId]
      );
      return res.rows.map((r) => ({
        id: String(r.id),
        sessionId: String(r.session_id),
        role: (r.role === "user" ? "user" : "assistant") as "user" | "assistant",
        kind: (r.kind as ChatMessage["kind"]) ?? "text",
        content: String(r.content),
        payload: parseJsonField(r.payload_json, undefined),
        createdAt: String(r.created_at),
      }));
    }

    const res = await this.client.queryGraph<Record<string, unknown>>(
      `SELECT FROM AppMessage WHERE sessionId = '${sqlEscape(sessionId)}' ORDER BY createdAt ASC`
    );
    return res.rows.map((r) => ({
      id: String(r.key),
      sessionId: String(r.sessionId),
      role: (r.role === "user" ? "user" : "assistant") as "user" | "assistant",
      kind: (r.kind as ChatMessage["kind"]) ?? "text",
      content: String(r.content ?? ""),
      payload: parseJsonField(r.payloadJson, undefined),
      createdAt: String(r.createdAt ?? ""),
    }));
  }

  async addMessage(msg: ChatMessage): Promise<void> {
    const mode = await this.init();
    if (mode === "supabase") {
      await supabaseClient.upsert("chat_messages", {
        id: msg.id,
        session_id: msg.sessionId,
        role: msg.role,
        kind: msg.kind,
        content: msg.content,
        payload_json: msg.payload ?? null,
        created_at: msg.createdAt,
      });
      return;
    }
    if (mode === "octo-postgres") {
      await this.sql(
        `INSERT INTO chat_messages (id, session_id, role, kind, content, payload_json, created_at)
         VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7)
         ON CONFLICT (id) DO NOTHING`,
        [
          msg.id,
          msg.sessionId,
          msg.role,
          msg.kind,
          msg.content,
          msg.payload !== undefined ? JSON.stringify(msg.payload) : null,
          msg.createdAt,
        ]
      );
      return;
    }

    await this.client.upsertGraph([
      {
        type: "AppMessage",
        key: msg.id,
        properties: {
          sessionId: msg.sessionId,
          role: msg.role,
          kind: msg.kind,
          content: msg.content,
          payloadJson: msg.payload !== undefined ? JSON.stringify(msg.payload) : "",
          createdAt: msg.createdAt,
        },
      },
    ]);
  }

  // ---------- Certificates ----------

  async listCertificates(sessionId: string): Promise<CertificateRecord[]> {
    const mode = await this.init();
    if (mode === "supabase") {
      const res = await supabaseClient.select<Record<string, unknown>>(
        "certificates",
        `select=*&session_id=eq.${encodeURIComponent(sessionId)}&order=created_at.desc`
      );
      return res.rows.map((r) => ({
        id: String(r.id),
        sessionId: String(r.session_id),
        standard: String(r.standard),
        modelNumber: String(r.model_number),
        issuer: String(r.issuer),
        filename: String(r.filename),
        verified: Boolean(r.verified),
        createdAt: String(r.created_at),
      }));
    }
    if (mode === "octo-postgres") {
      const res = await this.sql<Record<string, unknown>>(
        "SELECT * FROM seller_certificates WHERE session_id = $1 ORDER BY created_at DESC",
        [sessionId]
      );
      return res.rows.map((r) => ({
        id: String(r.id),
        sessionId: String(r.session_id),
        standard: String(r.standard),
        modelNumber: String(r.model_number),
        issuer: String(r.issuer),
        filename: String(r.filename),
        verified: Boolean(r.verified),
        createdAt: String(r.created_at),
      }));
    }

    const res = await this.client.queryGraph<Record<string, unknown>>(
      `SELECT FROM AppCertificate WHERE sessionId = '${sqlEscape(sessionId)}' ORDER BY createdAt DESC`
    );
    return res.rows.map((r) => ({
      id: String(r.key),
      sessionId: String(r.sessionId),
      standard: String(r.standard ?? ""),
      modelNumber: String(r.modelNumber ?? ""),
      issuer: String(r.issuer ?? ""),
      filename: String(r.filename ?? ""),
      verified: Boolean(r.verified),
      createdAt: String(r.createdAt ?? ""),
    }));
  }

  async saveCertificate(cert: CertificateRecord): Promise<void> {
    const mode = await this.init();
    if (mode === "supabase") {
      await supabaseClient.upsert("certificates", {
        id: cert.id,
        session_id: cert.sessionId,
        standard: cert.standard,
        model_number: cert.modelNumber,
        issuer: cert.issuer,
        filename: cert.filename,
        verified: cert.verified,
        created_at: cert.createdAt,
      });
      return;
    }
    if (mode === "octo-postgres") {
      await this.sql(
        `INSERT INTO seller_certificates (id, session_id, standard, model_number, issuer, filename, verified, created_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
         ON CONFLICT (id) DO UPDATE SET verified = EXCLUDED.verified`,
        [
          cert.id,
          cert.sessionId,
          cert.standard,
          cert.modelNumber,
          cert.issuer,
          cert.filename,
          cert.verified,
          cert.createdAt,
        ]
      );
      return;
    }

    await this.client.upsertGraph([
      {
        type: "AppCertificate",
        key: cert.id,
        properties: {
          sessionId: cert.sessionId,
          standard: cert.standard,
          modelNumber: cert.modelNumber,
          issuer: cert.issuer,
          filename: cert.filename,
          verified: cert.verified,
          createdAt: cert.createdAt,
        },
      },
    ]);
  }

  // ---------- Research Runs ----------

  async saveResearchRun(run: ResearchRunResult): Promise<void> {
    const mode = await this.init();
    if (mode === "octo-postgres") {
      await this.sql(
        `INSERT INTO research_runs (id, session_id, product_json, locations_json, as_of_date, status, results_json, created_at, facts_json)
         VALUES ($1, $2, $3::jsonb, $4::jsonb, $5, $6, $7::jsonb, $8, $9::jsonb)
         ON CONFLICT (id) DO UPDATE SET status = EXCLUDED.status, results_json = EXCLUDED.results_json, facts_json = EXCLUDED.facts_json`,
        [
          run.runId,
          run.sessionId,
          JSON.stringify(run.product),
          JSON.stringify(run.reports.map((r) => r.jurisdictionId)),
          run.facts.asOfDate,
          "completed",
          JSON.stringify(run.reports),
          run.createdAt,
          JSON.stringify(run.facts),
        ]
      );
      return;
    }

    await this.client.upsertGraph([
      {
        type: "AppResearchRun",
        key: run.runId,
        properties: {
          sessionId: run.sessionId,
          productJson: JSON.stringify(run.product),
          factsJson: JSON.stringify(run.facts),
          resultsJson: JSON.stringify(run.reports),
          asOfDate: run.facts.asOfDate,
          createdAt: run.createdAt,
        },
      },
    ]);
  }

  // ---------- Review Queue ----------

  async listReviewQueue(): Promise<ReviewQueueItem[]> {
    const mode = await this.init();
    if (mode === "octo-postgres") {
      const res = await this.sql<Record<string, unknown>>(
        "SELECT * FROM review_queue ORDER BY created_at DESC LIMIT 100"
      );
      return res.rows.map((r) => ({
        id: String(r.id),
        itemType: r.item_type as ReviewQueueItem["itemType"],
        jurisdictionId: String(r.jurisdiction_id),
        title: String(r.title),
        payload: parseJsonField(r.payload_json, {}),
        status: (r.status as ReviewQueueItem["status"]) ?? "pending",
        reviewerRole: r.reviewer_role ? String(r.reviewer_role) : null,
        decisionNote: r.decision_note ? String(r.decision_note) : null,
        createdAt: String(r.created_at),
        resolvedAt: r.resolved_at ? String(r.resolved_at) : null,
      }));
    }

    const res = await this.client.queryGraph<Record<string, unknown>>(
      "SELECT FROM AppReviewItem ORDER BY createdAt DESC LIMIT 100"
    );
    return res.rows.map((r) => ({
      id: String(r.key),
      itemType: (r.itemType as ReviewQueueItem["itemType"]) ?? "policy_gap",
      jurisdictionId: String(r.jurisdictionId ?? ""),
      title: String(r.title ?? ""),
      payload: parseJsonField(r.payloadJson, {}),
      status: (r.status as ReviewQueueItem["status"]) ?? "pending",
      reviewerRole: r.reviewerRole ? String(r.reviewerRole) : null,
      decisionNote: r.decisionNote ? String(r.decisionNote) : null,
      createdAt: String(r.createdAt ?? ""),
      resolvedAt: r.resolvedAt ? String(r.resolvedAt) : null,
    }));
  }

  async saveReviewItem(item: ReviewQueueItem): Promise<void> {
    const mode = await this.init();
    if (mode === "octo-postgres") {
      await this.sql(
        `INSERT INTO review_queue (id, item_type, jurisdiction_id, title, payload_json, status, reviewer_role, decision_note, created_at, resolved_at)
         VALUES ($1, $2, $3, $4, $5::jsonb, $6, $7, $8, $9, $10)
         ON CONFLICT (id) DO UPDATE SET
           status = EXCLUDED.status,
           reviewer_role = EXCLUDED.reviewer_role,
           decision_note = EXCLUDED.decision_note,
           resolved_at = EXCLUDED.resolved_at`,
        [
          item.id,
          item.itemType,
          item.jurisdictionId,
          item.title,
          JSON.stringify(item.payload),
          item.status,
          item.reviewerRole,
          item.decisionNote,
          item.createdAt,
          item.resolvedAt,
        ]
      );
      return;
    }

    await this.client.upsertGraph([
      {
        type: "AppReviewItem",
        key: item.id,
        properties: {
          itemType: item.itemType,
          jurisdictionId: item.jurisdictionId,
          title: item.title,
          payloadJson: JSON.stringify(item.payload),
          status: item.status,
          reviewerRole: item.reviewerRole ?? "",
          decisionNote: item.decisionNote ?? "",
          createdAt: item.createdAt,
          resolvedAt: item.resolvedAt ?? "",
        },
      },
    ]);
  }

  // ---------- BI Events ----------

  async recordBiEvent(ev: BiEvent): Promise<void> {
    const mode = await this.init();
    if (mode === "octo-postgres") {
      await this.sql(
        `INSERT INTO bi_events (id, event_type, session_id, jurisdiction_id, product_id, outcome, metadata_json, created_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8)
         ON CONFLICT (id) DO NOTHING`,
        [
          ev.id,
          ev.eventType,
          ev.sessionId,
          ev.jurisdictionId,
          ev.productId,
          ev.outcome,
          JSON.stringify(ev.metadata),
          ev.createdAt,
        ]
      );
      return;
    }

    await this.client.upsertGraph([
      {
        type: "AppBiEvent",
        key: ev.id,
        properties: {
          eventType: ev.eventType,
          sessionId: ev.sessionId ?? "",
          jurisdictionId: ev.jurisdictionId ?? "",
          productId: ev.productId ?? "",
          outcome: ev.outcome,
          metadataJson: JSON.stringify(ev.metadata),
          createdAt: ev.createdAt,
        },
      },
    ]);
  }

  async listBiEvents(): Promise<BiEvent[]> {
    const mode = await this.init();
    if (mode === "octo-postgres") {
      const res = await this.sql<Record<string, unknown>>(
        "SELECT * FROM bi_events ORDER BY created_at DESC LIMIT 200"
      );
      return res.rows.map((r) => ({
        id: String(r.id),
        eventType: r.event_type as BiEvent["eventType"],
        sessionId: r.session_id ? String(r.session_id) : null,
        jurisdictionId: r.jurisdiction_id ? String(r.jurisdiction_id) : null,
        productId: r.product_id ? String(r.product_id) : null,
        outcome: String(r.outcome),
        metadata: parseJsonField(r.metadata_json, {}),
        createdAt: String(r.created_at),
      }));
    }

    const res = await this.client.queryGraph<Record<string, unknown>>(
      "SELECT FROM AppBiEvent ORDER BY createdAt DESC LIMIT 200"
    );
    return res.rows.map((r) => ({
      id: String(r.key),
      eventType: (r.eventType as BiEvent["eventType"]) ?? "research_run",
      sessionId: r.sessionId ? String(r.sessionId) : null,
      jurisdictionId: r.jurisdictionId ? String(r.jurisdictionId) : null,
      productId: r.productId ? String(r.productId) : null,
      outcome: String(r.outcome ?? ""),
      metadata: parseJsonField(r.metadataJson, {}),
      createdAt: String(r.createdAt ?? ""),
    }));
  }

  // ---------- Regulatory Graph Documents (OctoDB Graph Cache / Index) ----------

  async upsertRegulatoryRecordInGraph(record: RawRegulatoryRecord): Promise<void> {
    const nodes: Array<{ type: string; key: string; properties: Record<string, unknown> }> = [
      {
        type: "Jurisdiction",
        key: record.jurisdictionId,
        properties: {
          name: record.jurisdictionName,
          level: record.jurisdictionLevel,
          parentId: record.parentJurisdictionId ?? "",
          reviewedChecklist: record.reviewedChecklist,
        },
      },
      {
        type: "LegalInstrument",
        key: record.id,
        properties: {
          title: record.title,
          kind: record.kind,
          jurisdictionId: record.jurisdictionId,
          jurisdictionName: record.jurisdictionName,
          appliesToProductTypesJson: JSON.stringify(record.appliesToProductTypes),
          requiredStandardCode: record.requiredStandardCode ?? "",
          salesChannelsJson: JSON.stringify(record.salesChannels ?? ["online", "retail", "b2b"]),
          mandatory: record.mandatory ?? true,
          introducedDate: record.introducedDate ?? "",
          enactedDate: record.enactedDate ?? "",
          effectiveDate: record.effectiveDate ?? "",
          statusText: record.statusText ?? "",
          supersedesInstrumentId: record.supersedesInstrumentId ?? "",
          summary: record.summary,
          nextAction: record.nextAction,
          sourceTitle: record.sourceTitle,
          sourceUrl: record.sourceUrl,
          publisher: record.publisher,
          quote: record.quote,
          perspective: record.perspective,
          modelMatchRequired: record.modelMatchRequired ?? false,
          safetyAlertModelPattern: record.safetyAlertModelPattern ?? "",
        },
      },
    ];

    const edges: Array<{
      type: string;
      fromType: string;
      fromKey: string;
      toType: string;
      toKey: string;
      properties?: Record<string, unknown>;
    }> = [
      {
        type: "APPLIES_TO",
        fromType: "LegalInstrument",
        fromKey: record.id,
        toType: "Jurisdiction",
        toKey: record.jurisdictionId,
      },
    ];

    if (record.parentJurisdictionId) {
      edges.push({
        type: "PART_OF",
        fromType: "Jurisdiction",
        fromKey: record.jurisdictionId,
        toType: "Jurisdiction",
        toKey: record.parentJurisdictionId,
      });
    }

    if (record.requiredStandardCode) {
      nodes.push({
        type: "CertificationStandard",
        key: record.requiredStandardCode,
        properties: { code: record.requiredStandardCode },
      });
      edges.push({
        type: "REQUIRES_STANDARD",
        fromType: "LegalInstrument",
        fromKey: record.id,
        toType: "CertificationStandard",
        toKey: record.requiredStandardCode,
      });
    }

    const res = await this.client.upsertGraph(nodes, edges, "default");
    if (!res.ok) {
      throw new Error(`upsertRegulatoryRecordInGraph failed for ${record.id}: ${res.error}`);
    }
  }

  async listRegulatoryRecordsFromGraph(): Promise<RawRegulatoryRecord[]> {
    const res = await this.client.queryGraph<Record<string, unknown>>(
      "SELECT FROM LegalInstrument LIMIT 200",
      "sql",
      "default"
    );
    return res.rows.map((r) => ({
      id: String(r.key),
      title: String(r.title ?? ""),
      kind: String(r.kind ?? "regulation"),
      jurisdictionId: String(r.jurisdictionId ?? ""),
      jurisdictionName: String(r.jurisdictionName ?? ""),
      jurisdictionLevel: "state_province",
      reviewedChecklist: true,
      appliesToProductTypes: parseJsonField(r.appliesToProductTypesJson, []),
      requiredStandardCode: r.requiredStandardCode ? String(r.requiredStandardCode) : null,
      salesChannels: parseJsonField(r.salesChannelsJson, ["online", "retail", "b2b"]),
      mandatory: r.mandatory !== false,
      introducedDate: r.introducedDate ? String(r.introducedDate) : null,
      enactedDate: r.enactedDate ? String(r.enactedDate) : null,
      effectiveDate: r.effectiveDate ? String(r.effectiveDate) : null,
      statusText: r.statusText ? String(r.statusText) : "",
      supersedesInstrumentId: r.supersedesInstrumentId ? String(r.supersedesInstrumentId) : null,
      summary: String(r.summary ?? ""),
      nextAction: String(r.nextAction ?? ""),
      sourceTitle: String(r.sourceTitle ?? ""),
      sourceUrl: String(r.sourceUrl ?? ""),
      publisher: String(r.publisher ?? ""),
      quote: String(r.quote ?? ""),
      perspective: String(r.perspective ?? "policy_owner"),
      modelMatchRequired: Boolean(r.modelMatchRequired),
      safetyAlertModelPattern: r.safetyAlertModelPattern
        ? String(r.safetyAlertModelPattern)
        : null,
    }));
  }
}

export const storage = new OctoStorageAdapter();
