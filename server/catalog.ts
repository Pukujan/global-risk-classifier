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
  {
    id: "prod-semiconductor",
    type: "semiconductor",
    name: "AI / Advanced Chip",
    shortDesc: "High-performance compute IC / accelerator subject to export controls",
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
    lon: -74.006,
    lat: 40.7128,
    region: "americas",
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
    lon: -78.8784,
    lat: 42.8864,
    region: "americas",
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
    lon: -75.5,
    lat: 43.0,
    region: "americas",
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
    lon: -74.4057,
    lat: 39.8,
    region: "americas",
    code: "NJ",
  },
  {
    id: "ca",
    name: "California, USA",
    level: "state_province",
    parentId: "us",
    reviewedChecklist: true,
    x: 14,
    y: 39,
    lon: -119.4179,
    lat: 36.7783,
    region: "americas",
    code: "CA",
  },
  {
    id: "tx",
    name: "Texas, USA",
    level: "state_province",
    parentId: "us",
    reviewedChecklist: true,
    x: 20,
    y: 42,
    lon: -99.9018,
    lat: 31.9686,
    region: "americas",
    code: "TX",
  },
  {
    id: "us",
    name: "United States (Federal)",
    level: "country",
    parentId: null,
    reviewedChecklist: true,
    x: 20,
    y: 37,
    lon: -98.5795,
    lat: 39.8283,
    region: "americas",
    code: "US",
  },
  {
    id: "toronto",
    name: "Toronto, Canada",
    level: "city_municipal",
    parentId: "ca_country",
    reviewedChecklist: true,
    x: 24,
    y: 29,
    lon: -79.3832,
    lat: 43.6532,
    region: "americas",
    code: "YYZ",
  },
  {
    id: "de",
    name: "Germany",
    level: "country",
    parentId: "eu",
    reviewedChecklist: true,
    x: 51,
    y: 28,
    lon: 10.4515,
    lat: 51.1657,
    region: "europe",
    code: "DE",
  },
  {
    id: "fr",
    name: "France",
    level: "country",
    parentId: "eu",
    reviewedChecklist: true,
    x: 48,
    y: 31,
    lon: 2.2137,
    lat: 46.2276,
    region: "europe",
    code: "FR",
  },
  {
    id: "nl",
    name: "Netherlands",
    level: "country",
    parentId: "eu",
    reviewedChecklist: true,
    x: 49,
    y: 27,
    lon: 5.2913,
    lat: 52.1326,
    region: "europe",
    code: "NL",
  },
  {
    id: "london",
    name: "London, United Kingdom",
    level: "city_municipal",
    parentId: "uk",
    reviewedChecklist: true,
    x: 47,
    y: 27,
    lon: -0.1276,
    lat: 51.5072,
    region: "europe",
    code: "LON",
  },
  {
    id: "eu",
    name: "European Union",
    level: "supranational",
    parentId: null,
    reviewedChecklist: true,
    x: 49,
    y: 30,
    lon: 9.0,
    lat: 49.0,
    region: "europe",
    code: "EU",
  },
  {
    id: "ae",
    name: "United Arab Emirates",
    level: "country",
    parentId: null,
    reviewedChecklist: true,
    x: 63,
    y: 46,
    lon: 54.3773,
    lat: 24.4539,
    region: "middle_east",
    code: "AE",
  },
  {
    id: "sa",
    name: "Saudi Arabia",
    level: "country",
    parentId: null,
    reviewedChecklist: true,
    x: 60,
    y: 47,
    lon: 45.0792,
    lat: 23.8859,
    region: "middle_east",
    code: "SA",
  },
  {
    id: "cn",
    name: "China",
    level: "country",
    parentId: null,
    reviewedChecklist: true,
    x: 78,
    y: 39,
    lon: 104.1954,
    lat: 35.8617,
    region: "asia",
    code: "CN",
  },
  {
    id: "kr",
    name: "South Korea",
    level: "country",
    parentId: null,
    reviewedChecklist: true,
    x: 83,
    y: 38,
    lon: 127.7669,
    lat: 35.9078,
    region: "asia",
    code: "KR",
  },
  {
    id: "jp",
    name: "Japan",
    level: "country",
    parentId: null,
    reviewedChecklist: true,
    x: 87,
    y: 38,
    lon: 138.2529,
    lat: 36.2048,
    region: "asia",
    code: "JP",
  },
  {
    id: "tw",
    name: "Taiwan",
    level: "country",
    parentId: null,
    reviewedChecklist: true,
    x: 82,
    y: 46,
    lon: 120.9605,
    lat: 23.6978,
    region: "asia",
    code: "TW",
  },
  {
    id: "sg",
    name: "Singapore",
    level: "country",
    parentId: null,
    reviewedChecklist: true,
    x: 77,
    y: 56,
    lon: 103.8198,
    lat: 1.3521,
    region: "asia",
    code: "SG",
  },
  {
    id: "tokyo",
    name: "Tokyo, Japan",
    level: "city_municipal",
    parentId: "jp_unreviewed",
    reviewedChecklist: false,
    x: 86,
    y: 39,
    lon: 139.6917,
    lat: 35.6895,
    region: "asia",
    code: "TYO",
  },
  {
    id: "osaka",
    name: "Osaka, Japan",
    level: "city_municipal",
    parentId: "jp_unreviewed",
    reviewedChecklist: false,
    x: 84,
    y: 41,
    lon: 135.5023,
    lat: 34.6937,
    region: "asia",
    code: "OSA",
  },
  {
    id: "vn",
    name: "Vietnam",
    level: "country",
    parentId: null,
    reviewedChecklist: true,
    x: 78,
    y: 50,
    lon: 106.6297,
    lat: 14.0583,
    region: "asia",
    code: "VN",
  },
  {
    id: "mx",
    name: "Mexico",
    level: "country",
    parentId: null,
    reviewedChecklist: true,
    x: 18,
    y: 47,
    lon: -100.3161,
    lat: 25.6866,
    region: "americas",
    code: "MX",
  },
  {
    id: "my",
    name: "Malaysia",
    level: "country",
    parentId: null,
    reviewedChecklist: true,
    x: 76,
    y: 54,
    lon: 100.3327,
    lat: 5.4141,
    region: "asia",
    code: "MY",
  },
  {
    id: "in",
    name: "India",
    level: "country",
    parentId: null,
    reviewedChecklist: true,
    x: 70,
    y: 48,
    lon: 77.5946,
    lat: 12.9716,
    region: "asia",
    code: "IN",
  },
  {
    id: "au",
    name: "Australia",
    level: "country",
    parentId: null,
    reviewedChecklist: true,
    x: 84,
    y: 74,
    lon: 133.7751,
    lat: -25.2744,
    region: "asia",
    code: "AU",
  },
  {
    id: "br",
    name: "Brazil",
    level: "country",
    parentId: null,
    reviewedChecklist: true,
    x: 34,
    y: 66,
    lon: -51.9253,
    lat: -14.235,
    region: "americas",
    code: "BR",
  },
  {
    id: "id",
    name: "Indonesia",
    level: "country",
    parentId: null,
    reviewedChecklist: true,
    x: 80,
    y: 60,
    lon: 113.9213,
    lat: -0.7893,
    region: "asia",
    code: "ID",
  },
];

const JURISDICTION_ID_ALIASES: Record<string, string> = {
  gb: "uk",
};

const EXTERNAL_PARENT_NAMES: Record<string, string> = {
  uk: "United Kingdom",
  ca_country: "Canada",
};

export function resolveJurisdictionChain(jurisdictionId: string): string[] {
  const raw = jurisdictionId.trim().toLowerCase();
  const startId = JURISDICTION_ID_ALIASES[raw] ?? raw;
  const byId = new Map(JURISDICTION_ATLAS.map((j) => [j.id.toLowerCase(), j]));
  const chain: string[] = [];
  let cursor = byId.get(startId);
  const visited = new Set<string>();
  while (cursor && !visited.has(cursor.id.toLowerCase())) {
    const cid = cursor.id.toLowerCase();
    chain.push(cid);
    visited.add(cid);
    if (!cursor.parentId) break;
    const parentId = cursor.parentId.toLowerCase();
    if (parentId.endsWith("_unreviewed")) break;
    const next = byId.get(parentId);
    if (next) {
      cursor = next;
    } else {
      if (!visited.has(parentId)) {
        chain.push(parentId);
        visited.add(parentId);
      }
      break;
    }
  }
  return chain.length > 0 ? chain : [startId];
}

export function getJurisdictionHierarchyLadders(): Array<{
  parentId: string;
  parentName: string;
  children: string[];
}> {
  const byId = new Map(JURISDICTION_ATLAS.map((j) => [j.id.toLowerCase(), j]));
  const grouped = new Map<string, string[]>();

  for (const j of JURISDICTION_ATLAS) {
    if (!j.parentId) continue;
    const pId = j.parentId.toLowerCase();
    if (pId.endsWith("_unreviewed")) continue;
    const list = grouped.get(pId) ?? [];
    list.push(j.code || j.id.toUpperCase());
    grouped.set(pId, list);
  }

  return Array.from(grouped.entries())
    .map(([parentId, children]) => {
      const parentLoc = byId.get(parentId);
      const parentName =
        parentLoc?.name ?? EXTERNAL_PARENT_NAMES[parentId] ?? parentId.toUpperCase();
      return {
        parentId,
        parentName,
        children: Array.from(new Set(children)).sort(),
      };
    })
    .sort((a, b) => b.children.length - a.children.length);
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
