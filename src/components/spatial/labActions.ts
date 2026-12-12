import type { StationId } from "./VRRoom360.js";
import type { VRLiveDashboardData } from "./VRStationDashboards.js";
const stations: StationId[] = [
  "globe",
  "blueprint",
  "graph",
  "analytics",
  "multichain",
  "projects",
  "chat",
];
export type Action = {
  screens?: StationId[];
  model?: "assemble" | "explode";
  partId?: string;
};
export function safeAction(
  input: Record<string, unknown>,
  parts: string[],
  wide: boolean,
): Action {
  const screens = Array.isArray(input.screens)
    ? [...new Set(input.screens.filter((s) => stations.includes(s)))]
    : undefined;
  return {
    screens:
      screens && (screens.length || !(input.screens as unknown[]).length)
        ? screens.slice(0, wide ? 2 : 1)
        : undefined,
    model:
      input.model === "assemble" || input.model === "explode"
        ? input.model
        : undefined,
    partId:
      typeof input.partId === "string" && parts.includes(input.partId)
        ? input.partId
        : undefined,
  };
}
export function localAction(text: string) {
  const q = text
    .toLowerCase()
    .trim()
    .replace(/[.!?]+$/, "");
  if (/^(clear|close|hide) (the |all )?(screens|displays|panels)$/.test(q))
    return { answer: "Displays cleared.", screens: [] };
  if (/^(explode|assemble|reassemble)( the (model|product))?$/.test(q))
    return {
      answer: "Updating the model.",
      model: q.startsWith("explode") ? "explode" : "assemble",
    };
  if (!/^(show|open|compare|display) /.test(q)) return;
  const aliases: Record<string, StationId> = {
    map: "globe",
    route: "globe",
    network: "graph",
    sourcing: "graph",
    risk: "analytics",
  };
  const screens = q
    .replace(/^(show|open|compare|display) /, "")
    .replace(/ side by side$/, "")
    .split(/ (?:and|with) /)
    .map((k) => k.replace(/^the /, ""))
    .map((k) => (Object.hasOwn(aliases, k) ? aliases[k] : (k as StationId)));
  if (screens.every((k) => stations.includes(k)))
    return { answer: "Opening your displays.", screens };
}
type Part = NonNullable<
  VRLiveDashboardData["supplyChain"]
>["components"][number];
export function alternatives(
  p: Part,
  override: VRLiveDashboardData["hubOverrides"][string] | undefined,
) {
  const primary = {
    name: p.primaryOriginName,
    id: p.primaryOriginId,
    days: p.primaryTransitDays,
    tariff: p.primaryTariffPct,
  };
  const alternate = {
    name: p.alternateOriginName,
    id: p.alternateOriginId,
    days: p.alternateTransitDays,
    tariff: p.alternateTariffPct,
  };
  const base = override
    ? {
        name: override.hubName,
        id: override.hubId,
        days: override.transitDays,
        tariff: override.tariffPct,
      }
    : primary;
  return { base, next: base.id === alternate.id ? primary : alternate };
}
