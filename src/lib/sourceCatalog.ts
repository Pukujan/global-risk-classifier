import { VERIFIED_JURISDICTION_PORTALS } from "../../server/verifiedPortals.js";

export interface OfficialSourceLink {
  label: string;
  agency?: string;
  url: string;
  note?: string;
  badge?: string;
}

const JURISDICTION_ALIAS_MAP: Record<string, string> = {
  uk: "london",
  gb: "london",
  ny: "nys",
  canada: "toronto",
  ca_prov: "toronto",
  tokyo: "jp",
  osaka: "jp",
  china: "cn",
  india: "in",
  taiwan: "tw",
  vietnam: "vn",
  germany: "de",
  france: "fr",
  netherlands: "nl",
  japan: "jp",
  korea: "kr",
  singapore: "sg",
  malaysia: "my",
  mexico: "mx",
  brazil: "br",
  usa: "us",
};

const CORE_CORRIDOR_PORTALS: Record<string, OfficialSourceLink> = {
  portwatch: {
    label: "IMF PortWatch Chokepoint Tracker",
    agency: "International Monetary Fund / Oxford",
    url: "https://portwatch.imf.org/",
    note: "Daily vessel transit counts & year-over-year shipping volume anomalies across global chokepoints.",
    badge: "Shipping Flow",
  },
  gdelt: {
    label: "GDELT 2.0 Global Event Monitor",
    agency: "The GDELT Project",
    url: "https://www.gdeltproject.org/",
    note: "Rolling 90-day news intensity spikes and tone pressure tracked per corridor.",
    badge: "News Signal",
  },
  marad: {
    label: "U.S. MARAD Maritime Advisories",
    agency: "U.S. Dept. of Transportation",
    url: "https://www.maritime.dot.gov/msci-advisories",
    note: "Official commercial vessel security & navigation advisories worldwide.",
    badge: "Official Advisory",
  },
  ukmto: {
    label: "UKMTO Regional Maritime Advisories",
    agency: "United Kingdom Maritime Trade Operations",
    url: "https://www.ukmto.org/",
    note: "Active incident alerts covering the Red Sea, Bab el-Mandeb, Gulf of Aden & Strait of Hormuz.",
    badge: "Regional Watch",
  },
  panama: {
    label: "Panama Canal Authority Advisories",
    agency: "Autoridad del Canal de Panamá",
    url: "https://pancanal.com/en/advisories/",
    note: "Official transit draft limits, lock bookings, and water-level advisories.",
    badge: "Canal Authority",
  },
};

export function getCorridorSourceLinks(corridorId: string): OfficialSourceLink[] {
  const key = corridorId.trim().toLowerCase();
  const out: OfficialSourceLink[] = [
    CORE_CORRIDOR_PORTALS.portwatch,
    CORE_CORRIDOR_PORTALS.gdelt,
    CORE_CORRIDOR_PORTALS.marad,
  ];
  if (
    key.includes("red_sea") ||
    key.includes("suez") ||
    key.includes("bab_el_mandeb") ||
    key.includes("hormuz")
  ) {
    out.push(CORE_CORRIDOR_PORTALS.ukmto);
  }
  if (key.includes("panama")) {
    out.push(CORE_CORRIDOR_PORTALS.panama);
  }
  return out;
}

export const CORRIDOR_SOURCE_LINKS: readonly OfficialSourceLink[] = [
  CORE_CORRIDOR_PORTALS.portwatch,
  CORE_CORRIDOR_PORTALS.gdelt,
  CORE_CORRIDOR_PORTALS.marad,
  CORE_CORRIDOR_PORTALS.ukmto,
  CORE_CORRIDOR_PORTALS.panama,
];

export const FEED_PORTAL_MAP: Record<
  string,
  { agency: string; url: string; summary: string }
> = {
  "grc-regulatory-inventory": {
    agency: "Multi-Jurisdiction Official Gazettes",
    url: "https://www.federalregister.gov/",
    summary:
      "Curated active product rules, safety approvals, and pending bills indexed across 33 reviewed jurisdictions.",
  },
  "grc-feed-observations": {
    agency: "U.S. Federal Register & Official Notices",
    url: "https://www.federalregister.gov/documents/search",
    summary:
      "Live government rule notices, proposed standards, and effective-date announcements synced incrementally.",
  },
  "grc-sanctions-csl": {
    agency: "U.S. International Trade Administration",
    url: "https://www.trade.gov/consolidated-screening-list",
    summary:
      "Combined U.S. BIS Entity List, OFAC SDN, Denied Persons, and Military End User screening records.",
  },
  "grc-sanctions-eu-fsf": {
    agency: "European Commission (EU FSF)",
    url: "https://finance.ec.europa.eu/eu-and-world/sanctions-restrictive-measures/overview-sanctions-and-related-resources_en",
    summary:
      "Consolidated European Union financial sanctions and restrictive measures entity registry.",
  },
  "grc-sanctions-uk-fcdo": {
    agency: "UK Foreign, Commonwealth & Development Office",
    url: "https://www.gov.uk/government/publications/the-uk-sanctions-list",
    summary:
      "Official United Kingdom sanctions list covering designated companies, individuals, and vessels.",
  },
  "grc-sanctions-dhs-uflpa": {
    agency: "U.S. Department of Homeland Security",
    url: "https://www.dhs.gov/uflpa-entity-list",
    summary:
      "Forced Labor Enforcement Task Force entity list used for U.S. customs detention risk screening.",
  },
  "grc-sanctions-gleif": {
    agency: "Global Legal Entity Identifier Foundation",
    url: "https://www.gleif.org/en/lei-data/access-and-use-lei-data",
    summary:
      "Corporate parent-subsidiary ownership graph supporting 50%-rule sanctions contagion checks.",
  },
  "grc-tariffs-usitc": {
    agency: "U.S. International Trade Commission",
    url: "https://hts.usitc.gov/",
    summary:
      "Official Harmonized Tariff Schedule (HTS) base MFN duty rates across HS6 and HS10 product codes.",
  },
  "grc-tariffs-us-ch99-overlays": {
    agency: "Office of the U.S. Trade Representative",
    url: "https://ustr.gov/issue-areas/enforcement/section-301-investigations/tariff-actions",
    summary:
      "Section 301 and Chapter 99 surcharge overlays stacked on top of base U.S. import duties.",
  },
  "grc-tariffs-uk-v2": {
    agency: "UK Trade Tariff (HM Revenue & Customs)",
    url: "https://www.trade-tariff.service.gov.uk/find_commodity",
    summary:
      "Official United Kingdom Global Tariff commodity codes, duty rates, and trade preferences.",
  },
  "grc-tariffs-eu-taric": {
    agency: "European Union TARIC (via UK Trade Tariff XI API v2)",
    url: "https://www.trade-tariff.service.gov.uk/xi/find_commodity",
    summary:
      "Official EU TARIC third-country MFN duties, FTA preferences, and anti-dumping measures across major HS chapters.",
  },
  "grc-tariffs-in-cbic": {
    agency: "Central Board of Indirect Taxes & Customs (India CBIC)",
    url: "https://www.cbic.gov.in/",
    summary:
      "Verified India First Schedule Basic Customs Duty (BCD), 10% Social Welfare Surcharge (SWS), and CEPA/AIFTA preferences.",
  },
  "grc-corridors-advisories": {
    agency: "U.S. MARAD & Regional Maritime Authorities",
    url: "https://www.maritime.dot.gov/msci-advisories",
    summary:
      "Active maritime security warnings and transit advisories fed directly into 30-day chokepoint forecasts.",
  },
  "grc-corridors-gdelt-90d": {
    agency: "The GDELT Project (2.0 DOC API)",
    url: "https://www.gdeltproject.org/",
    summary:
      "Rolling 90-day global news volume and sentiment baseline used to detect emerging corridor disruptions.",
  },
  "grc-corridors-portwatch-nc": {
    agency: "IMF PortWatch (Research Feature)",
    url: "https://portwatch.imf.org/",
    summary:
      "Non-commercial research vessel-transit trend indicators comparing recent ship calls against prior-year norms.",
  },
};

export const SANCTIONS_REGISTRY_PORTALS: readonly OfficialSourceLink[] = [
  {
    label: "Trade.gov CSL",
    agency: "U.S. Commerce / Treasury / State",
    url: "https://www.trade.gov/consolidated-screening-list",
    note: "BIS Entity List, MEU, Denied Persons, and OFAC listings combined.",
    badge: "U.S.",
  },
  {
    label: "OFAC SDN List",
    agency: "U.S. Treasury",
    url: "https://sanctionssearch.ofac.treas.gov/",
    note: "Specially Designated Nationals & blocked persons lookup.",
    badge: "U.S.",
  },
  {
    label: "DHS UFLPA Entity List",
    agency: "U.S. Homeland Security",
    url: "https://www.dhs.gov/uflpa-entity-list",
    note: "Forced-labor enforcement entity list for U.S. imports.",
    badge: "Forced Labor",
  },
  {
    label: "EU Sanctions Map (FSF)",
    agency: "European Commission",
    url: "https://finance.ec.europa.eu/eu-and-world/sanctions-restrictive-measures/overview-sanctions-and-related-resources_en",
    note: "Consolidated EU financial sanctions & restrictive measures.",
    badge: "EU",
  },
  {
    label: "UK Sanctions List",
    agency: "UK FCDO",
    url: "https://www.gov.uk/government/publications/the-uk-sanctions-list",
    note: "Official United Kingdom sanctions designations.",
    badge: "UK",
  },
  {
    label: "GLEIF Ownership Search",
    agency: "Global LEI Foundation",
    url: "https://search.gleif.org/",
    note: "Public corporate parent-subsidiary hierarchy & LEI verification.",
    badge: "Ownership",
  },
];

export function getJurisdictionPortals(
  jurisdictionIds: string[],
  maxLinks = 6
): OfficialSourceLink[] {
  const out: OfficialSourceLink[] = [];
  const seenUrls = new Set<string>();
  const normalizedIds: string[] = [];

  for (const raw of jurisdictionIds) {
    const clean = raw.trim().toLowerCase();
    if (!clean) continue;
    const mapped = JURISDICTION_ALIAS_MAP[clean] ?? clean;
    if (!normalizedIds.includes(mapped)) normalizedIds.push(mapped);
  }

  for (const jId of normalizedIds) {
    const entry = VERIFIED_JURISDICTION_PORTALS.find(
      (p) => p.jurisdictionId.toLowerCase() === jId
    );
    if (!entry || entry.officialDomains.length === 0) continue;

    const domain = entry.officialDomains[0];
    const url = `https://${domain}`;
    if (seenUrls.has(url)) continue;
    seenUrls.add(url);

    out.push({
      label: entry.name,
      agency: entry.primaryAgencies[0] ?? domain,
      url,
      note: entry.primaryAgencies.slice(0, 3).join(" · "),
      badge: entry.isoCode,
    });

    if (out.length >= maxLinks) return out;
  }

  // If few jurisdictions were passed, include one extra secondary portal (e.g. customs/tariffs) per jurisdiction
  if (out.length < maxLinks) {
    for (const jId of normalizedIds) {
      const entry = VERIFIED_JURISDICTION_PORTALS.find(
        (p) => p.jurisdictionId.toLowerCase() === jId
      );
      if (!entry || entry.officialDomains.length < 2) continue;
      for (const domain of entry.officialDomains.slice(1, 3)) {
        const url = `https://${domain}`;
        if (seenUrls.has(url)) continue;
        seenUrls.add(url);
        out.push({
          label: `${entry.name} (${domain})`,
          agency: entry.primaryAgencies[1] ?? entry.primaryAgencies[0] ?? domain,
          url,
          badge: entry.isoCode,
        });
        if (out.length >= maxLinks) return out;
      }
    }
  }

  return out;
}
