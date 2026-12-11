/**
 * Optional Temporary Supabase REST Storage Client
 *
 * Automatically activates when SUPABASE_URL and a Supabase token
 * (SUPABASE_TOKEN, SUPABASE_SERVICE_ROLE_KEY, or SUPABASE_ANON_KEY)
 * are configured in .env. Zero extra dependencies; uses native fetch
 * against Supabase's PostgREST endpoint.
 */

export interface SupabaseConfig {
  url: string;
  token: string;
  configured: boolean;
}

export function getSupabaseConfig(): SupabaseConfig {
  const url = (process.env.SUPABASE_URL ?? "").trim().replace(/\/+$/, "");
  const token = (
    process.env.SUPABASE_TOKEN ??
    process.env.SUPABASE_SERVICE_ROLE_KEY ??
    process.env.SUPABASE_ANON_KEY ??
    ""
  ).trim();
  return {
    url,
    token,
    configured: Boolean(url && token),
  };
}

export class SupabaseRestClient {
  get isConfigured(): boolean {
    return getSupabaseConfig().configured;
  }

  private headers(prefer?: string): Record<string, string> {
    const { token } = getSupabaseConfig();
    const h: Record<string, string> = {
      apikey: token,
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    };
    if (prefer) h.Prefer = prefer;
    return h;
  }

  async select<T>(
    table: string,
    query: string = ""
  ): Promise<{ ok: boolean; rows: T[]; error?: string }> {
    const { url, configured } = getSupabaseConfig();
    if (!configured) return { ok: false, rows: [], error: "Supabase not configured" };
    try {
      const sep = query ? (query.startsWith("?") ? query : `?${query}`) : "";
      const res = await fetch(`${url}/rest/v1/${table}${sep}`, {
        method: "GET",
        headers: this.headers(),
      });
      if (!res.ok) {
        return { ok: false, rows: [], error: `HTTP ${res.status}` };
      }
      const rows = (await res.json()) as T[];
      return { ok: true, rows: Array.isArray(rows) ? rows : [] };
    } catch (err) {
      return {
        ok: false,
        rows: [],
        error: err instanceof Error ? err.message : "Network error",
      };
    }
  }

  async upsert(
    table: string,
    row: Record<string, unknown>
  ): Promise<{ ok: boolean; error?: string }> {
    const { url, configured } = getSupabaseConfig();
    if (!configured) return { ok: false, error: "Supabase not configured" };
    try {
      const res = await fetch(`${url}/rest/v1/${table}`, {
        method: "POST",
        headers: this.headers("resolution=merge-duplicates,return=minimal"),
        body: JSON.stringify(row),
      });
      if (!res.ok) return { ok: false, error: `HTTP ${res.status}` };
      return { ok: true };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : "Network error",
      };
    }
  }

  async remove(
    table: string,
    filterQuery: string
  ): Promise<{ ok: boolean; error?: string }> {
    const { url, configured } = getSupabaseConfig();
    if (!configured) return { ok: false, error: "Supabase not configured" };
    try {
      const res = await fetch(`${url}/rest/v1/${table}?${filterQuery}`, {
        method: "DELETE",
        headers: this.headers("return=minimal"),
      });
      if (!res.ok) return { ok: false, error: `HTTP ${res.status}` };
      return { ok: true };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : "Network error",
      };
    }
  }

  async ping(): Promise<boolean> {
    const r = await this.select("chat_sessions", "select=id&limit=1");
    return r.ok;
  }
}

export const supabaseClient = new SupabaseRestClient();
