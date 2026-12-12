import type { SpatialWorkspace } from "./state/appMachine.js";
import type { ScoreDomain } from "../server/dataModel.js";

export type AppRoutePath = "/" | "/blueprint" | "/graph" | "/analytics" | "/vr";

export const VALID_SCORE_DOMAINS: readonly ScoreDomain[] = [
  "customs_tariffs",
  "product_safety",
  "export_controls",
  "sustainability_energy_epr",
  "labor_human_rights",
  "corporate_governance_pe_vc",
  "cybersecurity_ai_privacy",
] as const;

export const SCORE_DOMAIN_META: ReadonlyArray<{
  id: ScoreDomain;
  shortLabel: string;
  fullLabel: string;
  defaultQuery: string;
  wedgeBadge?: string;
}> = [
  {
    id: "customs_tariffs",
    shortLabel: "Customs & Tariffs",
    fullLabel: "Customs, Tariffs & Rules of Origin",
    defaultQuery: "tariff origin USMCA Section 301",
    wedgeBadge: "Live Wedge",
  },
  {
    id: "product_safety",
    shortLabel: "Product Safety",
    fullLabel: "Consumer & Industrial Product Safety",
    defaultQuery: "safety certification UL CE conformity",
  },
  {
    id: "export_controls",
    shortLabel: "Export Controls",
    fullLabel: "Strategic & Dual-Use Export Controls",
    defaultQuery: "export control semiconductor dual-use",
  },
  {
    id: "sustainability_energy_epr",
    shortLabel: "Sustainability & EPR",
    fullLabel: "Sustainability, Energy & Circular EPR",
    defaultQuery: "battery passport EPR recycling",
  },
  {
    id: "labor_human_rights",
    shortLabel: "Labor & UFLPA",
    fullLabel: "Forced Labor & Supply-Chain Human Rights",
    defaultQuery: "forced labor due diligence UFLPA",
  },
  {
    id: "corporate_governance_pe_vc",
    shortLabel: "PE / VC & Corporate",
    fullLabel: "Cross-Border PE / VC, CFIUS & Governance",
    defaultQuery: "outbound investment venture CFIUS",
  },
  {
    id: "cybersecurity_ai_privacy",
    shortLabel: "Responsible AI & Cyber",
    fullLabel: "Responsible AI, Cybersecurity & Privacy",
    defaultQuery: "AI Act cybersecurity radio telecom",
  },
];

export interface WorkspaceSearch {
  room?: "panorama";
  session?: string;
  product?: string;
  category?: string;
  domain?: ScoreDomain;
}

export function validateWorkspaceSearch(
  search: Record<string, unknown>
): WorkspaceSearch {
  const raw = typeof search.session === "string" ? search.session.trim() : "";
  const result: WorkspaceSearch = raw ? { session: raw } : {};
  if (search.room === "panorama") result.room = "panorama";
  if (typeof search.product === "string" && typeof search.category === "string"
    && search.product.trim() && search.product.length <= 120 && search.category.trim()) {
    result.product = search.product.trim();
    result.category = search.category;
  }
  if (
    typeof search.domain === "string" &&
    (VALID_SCORE_DOMAINS as readonly string[]).includes(search.domain.trim())
  ) {
    result.domain = search.domain.trim() as ScoreDomain;
  }
  return result;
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
