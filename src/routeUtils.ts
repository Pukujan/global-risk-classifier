import type { SpatialWorkspace } from "./state/appMachine.js";

export type AppRoutePath = "/" | "/blueprint" | "/graph" | "/analytics" | "/vr";

export interface WorkspaceSearch {
  session?: string;
}

export function validateWorkspaceSearch(
  search: Record<string, unknown>
): WorkspaceSearch {
  const raw = typeof search.session === "string" ? search.session.trim() : "";
  return raw ? { session: raw } : {};
}

export function pathToSpatialView(pathname: string): {
  workspace: SpatialWorkspace;
  overviewOpen: boolean;
} {
  const clean = pathname.replace(/\/+$/, "") || "/";
  if (clean === "/vr") return { workspace: "globe", overviewOpen: true };
  if (clean === "/blueprint") return { workspace: "blueprint", overviewOpen: false };
  if (clean === "/graph") return { workspace: "graph", overviewOpen: false };
  if (clean === "/analytics") return { workspace: "analytics", overviewOpen: false };
  return { workspace: "globe", overviewOpen: false };
}

export function spatialViewToPath(
  workspace: SpatialWorkspace,
  overviewOpen = false
): AppRoutePath {
  if (overviewOpen) return "/vr";
  if (workspace === "blueprint") return "/blueprint";
  if (workspace === "graph") return "/graph";
  if (workspace === "analytics") return "/analytics";
  return "/";
}
