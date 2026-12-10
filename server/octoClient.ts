import dotenv from "dotenv";
dotenv.config({ override: true });

export interface OctoConfig {
  baseUrl: string;
  workspaceId: string;
  apiKey: string;
  vaultGrant: string;
  vaultItemJev: string;
  vaultItemOpenRouter: string;
  vaultItemTinyFish: string;
  vaultItemInferHub: string;
  vaultItemMistral: string;
  chatModel: string;
  leaseJev: string;
  leaseOpenRouter: string;
  leaseTinyFish: string;
  leaseInferHub: string;
  leaseMistral: string;
}

export function getOctoConfig(): OctoConfig {
  return {
    baseUrl: (process.env.OCTO_BASE_URL ?? "https://octodb.design-bakery.com").replace(/\/+$/, ""),
    workspaceId: process.env.OCTO_WORKSPACE_ID ?? "ec50ef92-48a7-4d0e-92c2-3f382e4613fd",
    apiKey: process.env.OCTO_API_KEY ?? "",
    vaultGrant: process.env.OCTO_VAULT_GRANT ?? "",
    vaultItemJev: process.env.VAULT_ITEM_JEV ?? "29f66e5b-4b07-43aa-afdd-cfbdabb0ed0a",
    vaultItemOpenRouter: process.env.VAULT_ITEM_OPENROUTER ?? "858690ff-b847-46c1-b0dc-8ecd6f321d94",
    vaultItemTinyFish: process.env.VAULT_ITEM_TINYFISH ?? "ced60eec-0e16-4185-876b-e43f0af2aeb1",
    vaultItemInferHub: process.env.VAULT_ITEM_INFERHUB ?? "b6dacbc5-0f71-4b26-9a34-2819a11c2a8b",
    vaultItemMistral: process.env.VAULT_ITEM_MISTRAL ?? "937c4dc9-0736-4397-847f-9db71f1bbea0",
    chatModel: process.env.CHAT_MODEL ?? "cb/deepseek-v4.1-flash-sg",
    leaseJev: process.env.OCTO_LEASE_JEV ?? "",
    leaseOpenRouter: process.env.OCTO_LEASE_OPENROUTER ?? "",
    leaseTinyFish: process.env.OCTO_LEASE_TINYFISH ?? "",
    leaseInferHub: process.env.OCTO_LEASE_INFERHUB ?? "",
    leaseMistral: process.env.OCTO_LEASE_MISTRAL ?? "",
  };
}

interface LeaseCacheEntry {
  rawSecret: string;
  expiresAtMs: number;
  defaultTarget: string | null;
}

export class OctoClient {
  private readonly cfg: OctoConfig;
  private readonly leaseCache = new Map<string, LeaseCacheEntry>();

  constructor(config?: Partial<OctoConfig>) {
    this.cfg = { ...getOctoConfig(), ...config };
  }

  get workspaceId(): string {
    return this.cfg.workspaceId;
  }

  get baseUrl(): string {
    return this.cfg.baseUrl;
  }

  get hasApiKey(): boolean {
    return Boolean(this.cfg.apiKey);
  }

  get hasVaultGrant(): boolean {
    return Boolean(
      this.cfg.vaultGrant ||
        this.cfg.leaseInferHub ||
        this.cfg.leaseMistral ||
        this.cfg.leaseJev ||
        this.cfg.leaseTinyFish ||
        this.cfg.leaseOpenRouter
    );
  }

  private async request<T>(
    path: string,
    options: {
      method?: string;
      token?: string;
      headers?: Record<string, string>;
      body?: unknown;
      timeoutMs?: number;
    } = {}
  ): Promise<{ ok: boolean; status: number; data: T | null; rawText: string }> {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), options.timeoutMs ?? 10000);
    try {
      const headers: Record<string, string> = {
        "User-Agent": "global-risk-classifier/1.0",
        ...(options.headers ?? {}),
      };
      const bearer = options.token ?? this.cfg.apiKey;
      if (bearer) {
        headers.Authorization = `Bearer ${bearer}`;
      }
      if (options.body !== undefined && !headers["Content-Type"]) {
        headers["Content-Type"] = "application/json";
      }

      const res = await fetch(`${this.cfg.baseUrl}${path}`, {
        method: options.method ?? "GET",
        headers,
        body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
        signal: controller.signal,
      });

      const rawText = await res.text();
      let data: T | null = null;
      try {
        data = rawText ? (JSON.parse(rawText) as T) : null;
      } catch {
        data = null;
      }
      return { ok: res.ok, status: res.status, data, rawText };
    } catch (err) {
      return {
        ok: false,
        status: 0,
        data: null,
        rawText: err instanceof Error ? err.message : String(err),
      };
    } finally {
      clearTimeout(timeout);
    }
  }

  async health(): Promise<{ ok: boolean; data: Record<string, unknown> | null }> {
    const res = await this.request<Record<string, unknown>>("/health", {
      token: "",
      timeoutMs: 8000,
    });
    return { ok: res.ok, data: res.data };
  }

  async querySql<T = Record<string, unknown>>(
    sql: string,
    params?: unknown[]
  ): Promise<{
    ok: boolean;
    notProvisioned?: boolean;
    rows: T[];
    error?: string;
  }> {
    if (!this.cfg.apiKey) {
      return { ok: false, rows: [], error: "OCTO_API_KEY not configured" };
    }
    const res = await this.request<{ rows?: T[]; error?: string }>(
      `/api/workspaces/${this.cfg.workspaceId}/query`,
      {
        method: "POST",
        body: params ? { sql, params } : { sql },
        timeoutMs: 12000,
      }
    );
    if (!res.ok) {
      const errText = res.data?.error ?? res.rawText;
      const notProvisioned = errText.includes("DATABASE_NOT_PROVISIONED");
      return { ok: false, notProvisioned, rows: [], error: errText };
    }
    return { ok: true, rows: res.data?.rows ?? [] };
  }

  async upsertGraph(
    nodes: Array<{ type: string; key: string; properties: Record<string, unknown> }>,
    edges: Array<{
      type: string;
      fromType: string;
      fromKey: string;
      toType: string;
      toKey: string;
      properties?: Record<string, unknown>;
    }> = [],
    namespace = "default"
  ): Promise<{ ok: boolean; data: Record<string, unknown> | null; error?: string }> {
    const res = await this.request<Record<string, unknown>>("/api/graph/upsert", {
      method: "POST",
      body: {
        workspaceId: this.cfg.workspaceId,
        namespace,
        nodes,
        edges,
      },
      timeoutMs: 12000,
    });
    return {
      ok: res.ok,
      data: res.data,
      error: res.ok ? undefined : res.rawText,
    };
  }

  async queryGraph<T = Record<string, unknown>>(
    query: string,
    language: "sql" | "cypher" | "gremlin" = "sql",
    namespace = "default"
  ): Promise<{ ok: boolean; rows: T[]; error?: string }> {
    const res = await this.request<{ rows?: T[]; error?: string }>(
      "/api/graph/query",
      {
        method: "POST",
        body: {
          workspaceId: this.cfg.workspaceId,
          namespace,
          language,
          query,
        },
        timeoutMs: 10000,
      }
    );
    return {
      ok: res.ok,
      rows: res.data?.rows ?? [],
      error: res.ok ? undefined : res.data?.error ?? res.rawText,
    };
  }

  async projectLedgerGraph(): Promise<{ ok: boolean; data: Record<string, unknown> | null }> {
    const res = await this.request<Record<string, unknown>>("/api/graph/project", {
      method: "POST",
      body: { workspaceId: this.cfg.workspaceId },
      timeoutMs: 12000,
    });
    return { ok: res.ok, data: res.data };
  }

  async recordEpistemic(
    payload: Record<string, unknown>
  ): Promise<{ ok: boolean; data: Record<string, unknown> | null; error?: string }> {
    const res = await this.request<Record<string, unknown>>("/api/epistemic/record", {
      method: "POST",
      body: {
        workspaceId: this.cfg.workspaceId,
        ...payload,
      },
      timeoutMs: 10000,
    });
    return {
      ok: res.ok,
      data: res.data,
      error: res.ok ? undefined : res.rawText,
    };
  }

  async claimsAsOf(
    asOfRecorded: string,
    asOfValid?: string
  ): Promise<{ ok: boolean; claims: Array<Record<string, unknown>> }> {
    const qs = new URLSearchParams({
      workspaceId: this.cfg.workspaceId,
      asOfRecorded,
    });
    if (asOfValid) qs.set("asOfValid", asOfValid);
    const res = await this.request<{ claims?: Array<Record<string, unknown>> }>(
      `/api/epistemic/claims-as-of?${qs.toString()}`,
      { timeoutMs: 10000 }
    );
    return { ok: res.ok, claims: res.data?.claims ?? [] };
  }

  async ingestRagDocument(params: {
    externalId: string;
    title: string;
    text: string;
    metadata?: Record<string, unknown>;
  }): Promise<{ ok: boolean; status: number; data: Record<string, unknown> | null; error?: string }> {
    const res = await this.request<Record<string, unknown>>("/api/rag/documents", {
      method: "POST",
      body: {
        workspaceId: this.cfg.workspaceId,
        externalId: params.externalId,
        title: params.title,
        text: params.text,
        metadata: params.metadata ?? {},
      },
      timeoutMs: 6500,
    });
    return {
      ok: res.ok,
      status: res.status,
      data: res.data,
      error: res.ok ? undefined : res.rawText,
    };
  }

  async linkRagDocuments(params: {
    fromDocumentId: string;
    toDocumentId: string;
    relation: string;
  }): Promise<{ ok: boolean }> {
    const res = await this.request("/api/rag/links", {
      method: "POST",
      body: {
        workspaceId: this.cfg.workspaceId,
        ...params,
      },
      timeoutMs: 6500,
    });
    return { ok: res.ok };
  }

  async queryRag(
    query: string,
    options: { topK?: number; graph?: boolean } = {}
  ): Promise<{ ok: boolean; matches: Array<Record<string, unknown>> }> {
    const res = await this.request<{ matches?: Array<Record<string, unknown>> }>(
      "/api/rag/query",
      {
        method: "POST",
        body: {
          workspaceId: this.cfg.workspaceId,
          query,
          topK: options.topK ?? 6,
          graph: options.graph ?? true,
        },
        timeoutMs: 6500,
      }
    );
    return { ok: res.ok, matches: res.data?.matches ?? [] };
  }

  async uploadTextFile(params: {
    filename: string;
    content: string;
    mimeType?: string;
  }): Promise<{ ok: boolean; fileId?: string; error?: string }> {
    const res = await this.request<{ file?: { id?: string }; id?: string }>(
      "/api/files/upload",
      {
        method: "POST",
        body: {
          workspaceId: this.cfg.workspaceId,
          name: params.filename,
          mimeType: params.mimeType ?? "text/plain",
          data: Buffer.from(params.content, "utf8").toString("base64"),
        },
        timeoutMs: 10000,
      }
    );
    return {
      ok: res.ok,
      fileId: res.data?.file?.id ?? res.data?.id,
      error: res.ok ? undefined : res.rawText,
    };
  }

  async listFiles(): Promise<Array<Record<string, unknown>>> {
    const res = await this.request<Array<Record<string, unknown>>>(
      `/api/files?workspaceId=${this.cfg.workspaceId}`,
      { timeoutMs: 8000 }
    );
    return res.ok && Array.isArray(res.data) ? res.data : [];
  }

  async getGraphStats(): Promise<{
    provisioned: boolean;
    vertexCounts: Record<string, number>;
    totalVertices: number;
  }> {
    const types = [
      "Jurisdiction",
      "LegalInstrument",
      "CertificationStandard",
      "AppSession",
      "AppMessage",
      "AppCertificate",
      "AppResearchRun",
      "AppReviewItem",
      "AppBiEvent",
    ];
    const vertexCounts: Record<string, number> = {};
    let totalVertices = 0;
    const schemaRes = await this.request<{ provisioned?: boolean }>(
      `/api/graph/schema?workspaceId=${this.cfg.workspaceId}&namespace=default`,
      { timeoutMs: 6000 }
    );
    const provisioned = Boolean(schemaRes.data?.provisioned);
    if (!provisioned) {
      return { provisioned: false, vertexCounts, totalVertices };
    }

    await Promise.all(
      types.map(async (t) => {
        const res = await this.queryGraph<{ c?: number }>(
          `SELECT count(*) AS c FROM ${t}`,
          "sql",
          "default"
        );
        const c = Number(res.rows?.[0]?.c ?? 0);
        if (c > 0) {
          vertexCounts[t] = c;
          totalVertices += c;
        }
      })
    );
    return { provisioned, vertexCounts, totalVertices };
  }

  async recordPhoenixSpanAnnotation(annotation: {
    name: string;
    label: string;
    score?: number;
    explanation?: string;
    metadata?: Record<string, unknown>;
  }): Promise<{ ok: boolean }> {
    const res = await this.request(
      `/api/workspaces/${this.cfg.workspaceId}/otel/v1/span_annotations`,
      {
        method: "POST",
        body: {
          data: [
            {
              span_id: `grc_${Date.now().toString(16)}`,
              name: annotation.name,
              annotator_kind: "CODE",
              result: {
                label: annotation.label,
                score: annotation.score ?? 1,
                explanation: annotation.explanation ?? "",
              },
              metadata: annotation.metadata ?? {},
            },
          ],
        },
        timeoutMs: 5000,
      }
    );
    return { ok: res.ok };
  }

  private getPreMintedLease(itemId: string): LeaseCacheEntry | null {
    let raw = "";
    if (itemId === this.cfg.vaultItemInferHub && this.cfg.leaseInferHub) {
      raw = this.cfg.leaseInferHub;
    } else if (itemId === this.cfg.vaultItemMistral && this.cfg.leaseMistral) {
      raw = this.cfg.leaseMistral;
    } else if (itemId === this.cfg.vaultItemJev && this.cfg.leaseJev) {
      raw = this.cfg.leaseJev;
    } else if (itemId === this.cfg.vaultItemOpenRouter && this.cfg.leaseOpenRouter) {
      raw = this.cfg.leaseOpenRouter;
    } else if (itemId === this.cfg.vaultItemTinyFish && this.cfg.leaseTinyFish) {
      raw = this.cfg.leaseTinyFish;
    }
    if (!raw) return null;
    return {
      rawSecret: raw,
      expiresAtMs: Date.now() + 3600_000,
      defaultTarget: null,
    };
  }

  async leaseVaultKey(
    itemId: string,
    opts?: { authScheme?: string; authHeader?: string }
  ): Promise<LeaseCacheEntry | null> {
    if (!itemId) return null;
    const cacheKey = `${itemId}:${opts?.authScheme ?? "default"}:${opts?.authHeader ?? ""}`;
    const existing = this.leaseCache.get(cacheKey);
    if (existing && existing.expiresAtMs - Date.now() > 60_000) {
      return existing;
    }

    if (this.cfg.vaultGrant) {
      const res = await this.request<{
        rawSecret?: string;
        lease?: { expiresAt?: string };
        proxy?: { defaultTarget?: string | null };
      }>("/api/vault/open/lease", {
        method: "POST",
        token: this.cfg.vaultGrant,
        body: {
          itemId,
          ...(opts?.authScheme ? { authScheme: opts.authScheme } : {}),
          ...(opts?.authHeader ? { authHeader: opts.authHeader } : {}),
        },
        timeoutMs: 8000,
      });

      if (res.ok && res.data?.rawSecret) {
        const entry: LeaseCacheEntry = {
          rawSecret: res.data.rawSecret,
          expiresAtMs: res.data.lease?.expiresAt
            ? Date.parse(res.data.lease.expiresAt)
            : Date.now() + 3600_000,
          defaultTarget: res.data.proxy?.defaultTarget ?? null,
        };
        this.leaseCache.set(cacheKey, entry);
        return entry;
      }
    }

    const preMinted = this.getPreMintedLease(itemId);
    if (preMinted) {
      this.leaseCache.set(cacheKey, preMinted);
      return preMinted;
    }
    return null;
  }

  async callViaVaultProxy<T = Record<string, unknown>>(params: {
    itemId: string;
    targetUrl: string;
    body: unknown;
    authScheme?: string;
    authHeader?: string;
    timeoutMs?: number;
  }): Promise<{ ok: boolean; status: number; data: T | null; rawText: string }> {
    const lease = await this.leaseVaultKey(params.itemId, {
      authScheme: params.authScheme,
      authHeader: params.authHeader,
    });
    if (!lease) {
      return { ok: false, status: 0, data: null, rawText: "Vault lease unavailable" };
    }
    return this.request<T>("/api/vault/proxy", {
      method: "POST",
      token: lease.rawSecret,
      headers: {
        "x-octo-target": params.targetUrl,
      },
      body: params.body,
      timeoutMs: params.timeoutMs ?? 8000,
    });
  }
}

export const octoClient = new OctoClient();
