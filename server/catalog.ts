import type { JurisdictionSummary, ProductType } from "./types.js";

export interface ProductTemplate {
  id: string;
  type: ProductType;
  name: string;
  shortDesc: string;
  defaultStandalone: boolean;
}

export const PRODUCT_TEMPLATES: ProductTemplate[] = [
  {
    id: "prod-ebike",
    type: "ebike",
    name: "Complete E-bike",
    shortDesc: "Electric bicycle sold with integrated battery & drive system",
    defaultStandalone: false,
  },
  {
    id: "prod-battery",
    type: "replacement_battery",
    name: "Replacement Battery",
    shortDesc: "Standalone lithium-ion storage battery pack for micromobility",
    defaultStandalone: true,
  },
  {
    id: "prod-charger",
    type: "charger",
    name: "E-bike Charger",
    shortDesc: "External lithium-ion battery charger sold separately or bundled",
    defaultStandalone: true,
  },
];

export const JURISDICTION_ATLAS: JurisdictionSummary[] = [
  {
    id: "nyc",
    name: "New York City, NY, USA",
    level: "city_municipal",
    parentId: "nys",
    reviewedChecklist: true,
    x: 27,
    y: 34,
    code: "NYC",
  },
  {
    id: "buffalo",
    name: "Buffalo, NY, USA",
    level: "city_municipal",
    parentId: "nys",
    reviewedChecklist: true,
    x: 24,
    y: 33,
    code: "BUF",
  },
  {
    id: "nys",
    name: "New York State, USA",
    level: "state_province",
    parentId: "us",
    reviewedChecklist: true,
    x: 25,
    y: 32,
    code: "NY",
  },
  {
    id: "nj",
    name: "New Jersey, USA",
    level: "state_province",
    parentId: "us",
    reviewedChecklist: true,
    x: 29,
    y: 38,
    code: "NJ",
  },
  {
    id: "us",
    name: "United States (Federal)",
    level: "country",
    parentId: null,
    reviewedChecklist: true,
    x: 20,
    y: 37,
    code: "US",
  },
  {
    id: "de",
    name: "Germany",
    level: "country",
    parentId: "eu",
    reviewedChecklist: true,
    x: 51,
    y: 28,
    code: "DE",
  },
  {
    id: "eu",
    name: "European Union",
    level: "supranational",
    parentId: null,
    reviewedChecklist: true,
    x: 49,
    y: 30,
    code: "EU",
  },
  {
    id: "cn",
    name: "China",
    level: "country",
    parentId: null,
    reviewedChecklist: true,
    x: 78,
    y: 39,
    code: "CN",
  },
  {
    id: "tokyo",
    name: "Tokyo, Japan",
    level: "city_municipal",
    parentId: "jp",
    reviewedChecklist: false,
    x: 86,
    y: 39,
    code: "TYO",
  },
  {
    id: "osaka",
    name: "Osaka, Japan",
    level: "city_municipal",
    parentId: "jp",
    reviewedChecklist: false,
    x: 84,
    y: 41,
    code: "OSA",
  },
  {
    id: "london",
    name: "London, United Kingdom",
    level: "city_municipal",
    parentId: "uk",
    reviewedChecklist: false,
    x: 47,
    y: 27,
    code: "LON",
  },
  {
    id: "toronto",
    name: "Toronto, Canada",
    level: "city_municipal",
    parentId: "ca",
    reviewedChecklist: false,
    x: 24,
    y: 29,
    code: "YYZ",
  },
];

export function resolveJurisdictionChain(jurisdictionId: string): string[] {
  const byId = new Map(JURISDICTION_ATLAS.map((j) => [j.id, j]));
  const chain: string[] = [];
  let cursor = byId.get(jurisdictionId);
  const visited = new Set<string>();
  while (cursor && !visited.has(cursor.id)) {
    chain.push(cursor.id);
    visited.add(cursor.id);
    cursor = cursor.parentId ? byId.get(cursor.parentId) : undefined;
  }
  return chain.length > 0 ? chain : [jurisdictionId];
}

export function searchLocations(query: string): JurisdictionSummary[] {
  const q = query.trim().toLowerCase();
  if (!q) return JURISDICTION_ATLAS;
  return JURISDICTION_ATLAS.filter(
    (j) =>
      j.name.toLowerCase().includes(q) ||
      j.id.toLowerCase().includes(q) ||
      j.code.toLowerCase().includes(q)
  );
}
