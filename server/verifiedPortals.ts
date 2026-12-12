/**
 * Verified Official Government & Regulatory Portal Registry (All 22 SCOREalytics Markets + 11 Sub-National/Corridor Hubs = 33 Jurisdictions)
 * & Multi-Domain Standard / Statute / Modality Extractor
 *
 * Fixes three critical retrieval gaps:
 *   1. Replaces hardcoded 5-URL battery-only registry with all 22 SCOREalytics benchmark jurisdictions
 *      plus 11 sub-national municipal/state hubs (NYC, NYS, NJ, CA, TX), EU member states (DE, FR, NL),
 *      and manufacturing/trade corridors (MY, AE, SA) = 33 verified jurisdictions total.
 *   2. Tags every portal with `licenseTier` ('public_domain' | 'open_attribution') and `attributionText`
 *      for 100% open-source and public API compliance.
 *   3. Provides `buildVerifiedLiveSearchQuery()` (actually reading the user's `question`, sub-components,
 *      HS/ECCN codes, and statutes—never appending hardcoded "lithium-ion battery" to non-battery products!)
 *      and `extractMultiDomainMetadata()` covering Tariffs, Safety, Export Controls, ESG/EPR, Labor/UFLPA,
 *      PE/VC Investment (COINS Act / CFIUS), and Responsible AI (EU AI Act / EAR 5D002).
 */

import type {
  AssetModality,
  LicenseTier,
  RegulatoryInstrumentKind,
  ScoreDomain,
} from "./dataModel.js";
import type { ProductSpec, RouteStop } from "./types.js";

export interface VerifiedJurisdictionPortal {
  jurisdictionId: string;
  name: string;
  isoCode: string;
  parentId: string | null;
  scoreRegion: "EMEA" | "AMERICAS" | "APAC";
  isScoreBenchmarkMarket: boolean;
  officialDomains: readonly string[];
  primaryAgencies: readonly string[];
  licenseTier: LicenseTier;
  attributionText: string;
}

/**
 * Complete registry covering all 22 SCOREalytics benchmark markets + 11 sub-national/corridor hubs (33 total):
 *   - EMEA (5 SCORE markets): EU, Qatar, South Africa, Turkiye, United Kingdom (+ DE, FR, NL, AE, SA)
 *   - AMERICAS (6 SCORE markets): Argentina, Brazil, Canada, Chile, Mexico, United States (+ NYC, NYS, NJ, CA, TX)
 *   - APAC (11 SCORE markets): Australia, China, India, Indonesia, Japan, New Zealand, Philippines,
 *                              South Korea, Singapore, Taiwan, Vietnam (+ Malaysia)
 */
export const VERIFIED_JURISDICTION_PORTALS: readonly VerifiedJurisdictionPortal[] = [
  // ======================== THE AMERICAS ========================
  {
    jurisdictionId: "us",
    name: "United States (Federal)",
    isoCode: "US",
    parentId: null,
    scoreRegion: "AMERICAS",
    isScoreBenchmarkMarket: true,
    officialDomains: [
      "federalregister.gov",
      "usitc.gov",
      "ustr.gov",
      "bis.gov",
      "cbp.gov",
      "home.treasury.gov",
      "cpsc.gov",
      "fcc.gov",
      "ecfr.gov",
      "trade.gov",
    ],
    primaryAgencies: [
      "U.S. Federal Register",
      "USITC (HTS Tariffs)",
      "USTR (Section 301 / FTAs)",
      "Commerce BIS (EAR / Section 232)",
      "Treasury OISP / CFIUS",
      "U.S. CPSC & FCC",
    ],
    licenseTier: "public_domain",
    attributionText: "U.S. Federal Government Public Domain (17 U.S.C. § 105)",
  },
  {
    jurisdictionId: "nyc",
    name: "New York City, NY, USA",
    isoCode: "US-NYC",
    parentId: "nys",
    scoreRegion: "AMERICAS",
    isScoreBenchmarkMarket: false,
    officialDomains: ["nyc.gov", "council.nyc.gov", "legistar.council.nyc.gov"],
    primaryAgencies: ["NYC DCWP", "New York City Council"],
    licenseTier: "open_attribution",
    attributionText: "Source: City of New York Official Portal (nyc.gov)",
  },
  {
    jurisdictionId: "nys",
    name: "New York State, USA",
    isoCode: "US-NY",
    parentId: "us",
    scoreRegion: "AMERICAS",
    isScoreBenchmarkMarket: false,
    officialDomains: ["nysenate.gov", "ny.gov", "dos.ny.gov"],
    primaryAgencies: ["New York State Senate", "NY Department of State"],
    licenseTier: "open_attribution",
    attributionText: "Source: State of New York Official Legislation (nysenate.gov)",
  },
  {
    jurisdictionId: "nj",
    name: "New Jersey, USA",
    isoCode: "US-NJ",
    parentId: "us",
    scoreRegion: "AMERICAS",
    isScoreBenchmarkMarket: false,
    officialDomains: ["njleg.state.nj.us", "pub.njleg.gov", "nj.gov"],
    primaryAgencies: ["New Jersey Legislature", "NJ Division of Consumer Affairs"],
    licenseTier: "open_attribution",
    attributionText: "Source: New Jersey Legislature (njleg.gov)",
  },
  {
    jurisdictionId: "ca",
    name: "California, USA",
    isoCode: "US-CA",
    parentId: "us",
    scoreRegion: "AMERICAS",
    isScoreBenchmarkMarket: false,
    officialDomains: ["leginfo.legislature.ca.gov", "ca.gov", "cppa.ca.gov", "arb.ca.gov"],
    primaryAgencies: ["California Legislature", "CARB", "CPPA (Privacy & AI)"],
    licenseTier: "open_attribution",
    attributionText: "Source: State of California Official Legislative Information",
  },
  {
    jurisdictionId: "tx",
    name: "Texas, USA",
    isoCode: "US-TX",
    parentId: "us",
    scoreRegion: "AMERICAS",
    isScoreBenchmarkMarket: false,
    officialDomains: ["capitol.texas.gov", "statutes.capitol.texas.gov", "texasattorneygeneral.gov"],
    primaryAgencies: ["Texas Legislature", "Texas OAG"],
    licenseTier: "open_attribution",
    attributionText: "Source: Texas Legislature Online",
  },
  {
    jurisdictionId: "toronto",
    name: "Canada",
    isoCode: "CA",
    parentId: null,
    scoreRegion: "AMERICAS",
    isScoreBenchmarkMarket: true,
    officialDomains: [
      "laws-lois.justice.gc.ca",
      "gazette.gc.ca",
      "cbsa-asfc.gc.ca",
      "ised-isde.canada.ca",
      "international.gc.ca",
    ],
    primaryAgencies: ["Justice Laws Canada", "CBSA (CARM / Tariffs)", "ISED Canada"],
    licenseTier: "open_attribution",
    attributionText: "Contains information licensed under the Open Government Licence – Canada",
  },
  {
    jurisdictionId: "mx",
    name: "Mexico",
    isoCode: "MX",
    parentId: null,
    scoreRegion: "AMERICAS",
    isScoreBenchmarkMarket: true,
    officialDomains: ["dof.gob.mx", "gob.mx", "snice.gob.mx"],
    primaryAgencies: ["Diario Oficial de la Federación (DOF)", "Secretaría de Economía (NOM / IMMEX / SNICE)"],
    licenseTier: "open_attribution",
    attributionText: "Source: Gobierno de México / Diario Oficial de la Federación (dof.gob.mx)",
  },
  {
    jurisdictionId: "br",
    name: "Brazil",
    isoCode: "BR",
    parentId: null,
    scoreRegion: "AMERICAS",
    isScoreBenchmarkMarket: true,
    officialDomains: ["planalto.gov.br", "in.gov.br", "gov.br"],
    primaryAgencies: ["Diário Oficial da União", "INMETRO", "ANATEL", "MDIC / SECEX", "ANPD"],
    licenseTier: "open_attribution",
    attributionText: "Source: Portal da Legislação / Diário Oficial da União (Brasil)",
  },
  {
    jurisdictionId: "ar",
    name: "Argentina",
    isoCode: "AR",
    parentId: null,
    scoreRegion: "AMERICAS",
    isScoreBenchmarkMarket: true,
    officialDomains: ["boletinoficial.gob.ar", "argentina.gob.ar", "afip.gob.ar"],
    primaryAgencies: ["Boletín Oficial de la República Argentina", "Secretaría de Comercio", "ARCA / Aduana"],
    licenseTier: "open_attribution",
    attributionText: "Source: Boletín Oficial de la República Argentina",
  },
  {
    jurisdictionId: "cl",
    name: "Chile",
    isoCode: "CL",
    parentId: null,
    scoreRegion: "AMERICAS",
    isScoreBenchmarkMarket: true,
    officialDomains: ["bcn.cl", "diariooficial.interior.gob.cl", "aduana.cl", "sec.cl"],
    primaryAgencies: ["Biblioteca del Congreso Nacional (Ley Chile)", "Servicio Nacional de Aduanas", "SEC"],
    licenseTier: "open_attribution",
    attributionText: "Source: Biblioteca del Congreso Nacional de Chile (bcn.cl)",
  },

  // ======================== EMEA ========================
  {
    jurisdictionId: "eu",
    name: "European Union",
    isoCode: "EU",
    parentId: null,
    scoreRegion: "EMEA",
    isScoreBenchmarkMarket: true,
    officialDomains: [
      "eur-lex.europa.eu",
      "ec.europa.eu",
      "data.europa.eu",
      "ai-act-service-desk.ec.europa.eu",
      "echa.europa.eu",
    ],
    primaryAgencies: [
      "EUR-Lex Official Journal",
      "European Commission (TARIC / Dual-Use / Safety Gate / AI Office)",
      "ECHA (REACH)",
    ],
    licenseTier: "open_attribution",
    attributionText: "© European Union, EUR-Lex (eur-lex.europa.eu) — CC BY 4.0 (Decision 2011/833/EU)",
  },
  {
    jurisdictionId: "de",
    name: "Germany",
    isoCode: "DE",
    parentId: "eu",
    scoreRegion: "EMEA",
    isScoreBenchmarkMarket: false,
    officialDomains: ["gesetze-im-internet.de", "recht.bund.de", "bafa.de", "zoll.de", "bsi.bund.de"],
    primaryAgencies: ["Bundesgesetzblatt", "BAFA (Export Control & Supply Chain Due Diligence)", "BSI"],
    licenseTier: "open_attribution",
    attributionText: "Source: Bundesministerium der Justiz / BAFA (Germany)",
  },
  {
    jurisdictionId: "fr",
    name: "France",
    isoCode: "FR",
    parentId: "eu",
    scoreRegion: "EMEA",
    isScoreBenchmarkMarket: false,
    officialDomains: ["legifrance.gouv.fr", "economie.gouv.fr", "ecologie.gouv.fr", "douane.gouv.fr", "cnil.fr"],
    primaryAgencies: ["Légifrance", "Ministère de la Transition écologique (AGEC / EPR)", "SBDU", "CNIL"],
    licenseTier: "open_attribution",
    attributionText: "Source: Légifrance / République Française (Licence Ouverte 2.0)",
  },
  {
    jurisdictionId: "nl",
    name: "Netherlands",
    isoCode: "NL",
    parentId: "eu",
    scoreRegion: "EMEA",
    isScoreBenchmarkMarket: false,
    officialDomains: ["wetten.overheid.nl", "government.nl", "rijksoverheid.nl", "nvwa.nl"],
    primaryAgencies: ["Overheid.nl", "CDIU (Strategic Goods & Semiconductor Export Controls)"],
    licenseTier: "open_attribution",
    attributionText: "Source: Overheid.nl / Government of the Netherlands (CC0 / Public Legal Texts)",
  },
  {
    jurisdictionId: "london",
    name: "United Kingdom",
    isoCode: "GB",
    parentId: null,
    scoreRegion: "EMEA",
    isScoreBenchmarkMarket: true,
    officialDomains: [
      "legislation.gov.uk",
      "gov.uk",
      "trade-tariff.service.gov.uk",
      "ico.org.uk",
    ],
    primaryAgencies: [
      "legislation.gov.uk",
      "UK Trade Tariff",
      "ECJU (Export Control Joint Unit)",
      "OPSS (UKCA / Product Safety) & OFSI",
    ],
    licenseTier: "open_attribution",
    attributionText: "Contains public sector information licensed under the Open Government Licence v3.0",
  },
  {
    jurisdictionId: "tr",
    name: "Türkiye",
    isoCode: "TR",
    parentId: null,
    scoreRegion: "EMEA",
    isScoreBenchmarkMarket: true,
    officialDomains: ["resmigazete.gov.tr", "mevzuat.gov.tr", "ticaret.gov.tr", "kvkk.gov.tr"],
    primaryAgencies: ["Resmî Gazete", "Ministry of Trade (TAREKS / Customs)", "KVKK"],
    licenseTier: "open_attribution",
    attributionText: "Source: T.C. Resmî Gazete / Mevzuat Bilgi Sistemi (Türkiye)",
  },
  {
    jurisdictionId: "za",
    name: "South Africa",
    isoCode: "ZA",
    parentId: null,
    scoreRegion: "EMEA",
    isScoreBenchmarkMarket: true,
    officialDomains: ["gov.za", "gpwonline.co.za", "nrcs.org.za", "sars.gov.za", "icasa.org.za"],
    primaryAgencies: ["South African Government Gazette", "NRCS (LOA Safety)", "SARS Customs", "ICASA"],
    licenseTier: "open_attribution",
    attributionText: "Source: Government of South Africa Official Gazette (gov.za)",
  },
  {
    jurisdictionId: "qa",
    name: "Qatar",
    isoCode: "QA",
    parentId: null,
    scoreRegion: "EMEA",
    isScoreBenchmarkMarket: true,
    officialDomains: ["almeezan.qa", "moci.gov.qa", "customs.gov.qa", "cra.gov.qa"],
    primaryAgencies: ["Al Meezan Qatar Legal Portal", "MOCI / QS Standards", "General Authority of Customs"],
    licenseTier: "open_attribution",
    attributionText: "Source: Al Meezan — Qatar Legal Portal (almeezan.qa)",
  },
  {
    jurisdictionId: "ae",
    name: "United Arab Emirates",
    isoCode: "AE",
    parentId: null,
    scoreRegion: "EMEA",
    isScoreBenchmarkMarket: false,
    officialDomains: ["uaelegislation.gov.ae", "moiat.gov.ae", "uaeiec.gov.ae", "tdra.gov.ae"],
    primaryAgencies: ["UAE Legislation Portal", "MoIAT (ECAS)", "EOCN (Strategic Goods)"],
    licenseTier: "open_attribution",
    attributionText: "Source: UAE Official Legislation Portal & MoIAT",
  },
  {
    jurisdictionId: "sa",
    name: "Saudi Arabia",
    isoCode: "SA",
    parentId: null,
    scoreRegion: "EMEA",
    isScoreBenchmarkMarket: false,
    officialDomains: ["laws.boe.gov.sa", "saso.gov.sa", "saber.sa", "zatca.gov.sa", "cst.gov.sa", "sdaia.gov.sa"],
    primaryAgencies: ["Saudi Bureau of Experts", "SASO / SABER", "ZATCA Customs", "CST & SDAIA"],
    licenseTier: "open_attribution",
    attributionText: "Source: Kingdom of Saudi Arabia Official Regulatory Portals",
  },

  // ======================== APAC ========================
  {
    jurisdictionId: "cn",
    name: "China",
    isoCode: "CN",
    parentId: null,
    scoreRegion: "APAC",
    isScoreBenchmarkMarket: true,
    officialDomains: ["gov.cn", "samr.gov.cn", "mofcom.gov.cn", "customs.gov.cn", "cac.gov.cn", "cnca.gov.cn"],
    primaryAgencies: ["SAMR / CNCA (CCC Certification)", "MOFCOM (Dual-Use Export Control)", "GACC Customs", "CAC (AI & Data)"],
    licenseTier: "open_attribution",
    attributionText: "Source: Official Government Regulatory Publications of the PRC",
  },
  {
    jurisdictionId: "jp",
    name: "Japan",
    isoCode: "JP",
    parentId: null,
    scoreRegion: "APAC",
    isScoreBenchmarkMarket: true,
    officialDomains: ["elaws.e-gov.go.jp", "meti.go.jp", "customs.go.jp", "ppc.go.jp", "tele.soumu.go.jp"],
    primaryAgencies: ["e-Gov Law Search", "METI (DENAN PSE & FEFTA Export Control)", "Japan Customs", "MIC / PPC"],
    licenseTier: "open_attribution",
    attributionText: "Source: e-Gov Law Search / METI Japan (Government of Japan Standard Terms 2.0)",
  },
  {
    jurisdictionId: "kr",
    name: "South Korea",
    isoCode: "KR",
    parentId: null,
    scoreRegion: "APAC",
    isScoreBenchmarkMarket: true,
    officialDomains: ["law.go.kr", "kats.go.kr", "motie.go.kr", "yestrade.go.kr", "customs.go.kr", "pipc.go.kr"],
    primaryAgencies: ["Korean Law Information Center", "KATS (KC Mark)", "MOTIE / Yestrade (Strategic Goods)", "PIPC"],
    licenseTier: "open_attribution",
    attributionText: "Source: National Law Information Center / MOTIE (Republic of Korea KOGL)",
  },
  {
    jurisdictionId: "tw",
    name: "Taiwan",
    isoCode: "TW",
    parentId: null,
    scoreRegion: "APAC",
    isScoreBenchmarkMarket: true,
    officialDomains: ["law.moj.gov.tw", "trade.gov.tw", "bsmi.gov.tw", "web.customs.gov.tw"],
    primaryAgencies: ["Laws & Regulations Database (MOJ)", "MOEA TITA (SHTC Export Control)", "BSMI Safety"],
    licenseTier: "open_attribution",
    attributionText: "Source: Laws & Regulations Database of Taiwan (Open Government Data License)",
  },
  {
    jurisdictionId: "sg",
    name: "Singapore",
    isoCode: "SG",
    parentId: null,
    scoreRegion: "APAC",
    isScoreBenchmarkMarket: true,
    officialDomains: ["sso.agc.gov.sg", "customs.gov.sg", "enterprisesg.gov.sg", "imda.gov.sg", "pdpc.gov.sg"],
    primaryAgencies: ["Singapore Statutes Online", "Singapore Customs (Strategic Goods)", "EnterpriseSG (CPSO)", "IMDA / PDPC"],
    licenseTier: "open_attribution",
    attributionText: "Source: Singapore Statutes Online / Singapore Open Data Licence",
  },
  {
    jurisdictionId: "vn",
    name: "Vietnam",
    isoCode: "VN",
    parentId: null,
    scoreRegion: "APAC",
    isScoreBenchmarkMarket: true,
    officialDomains: ["vbpl.vn", "chinhphu.vn", "tcvn.gov.vn", "customs.gov.vn", "moit.gov.vn", "mic.gov.vn"],
    primaryAgencies: ["National Database of Legal Documents", "STAMEQ (QCVN / CR Mark)", "MOIT & Vietnam Customs", "MIC"],
    licenseTier: "open_attribution",
    attributionText: "Source: Vietnam National Database of Legal Documents & STAMEQ",
  },
  {
    jurisdictionId: "in",
    name: "India",
    isoCode: "IN",
    parentId: null,
    scoreRegion: "APAC",
    isScoreBenchmarkMarket: true,
    officialDomains: ["indiacode.nic.in", "egazette.gov.in", "bis.gov.in", "dgft.gov.in", "dpiit.gov.in", "cbic.gov.in", "meity.gov.in"],
    primaryAgencies: ["India Code / eGazette", "BIS (CRS & QCOs)", "DGFT (Foreign Trade & SCOMET)", "CBIC Customs & MeitY"],
    licenseTier: "open_attribution",
    attributionText: "Source: Government of India Official Gazette / BIS / DGFT",
  },
  {
    jurisdictionId: "au",
    name: "Australia",
    isoCode: "AU",
    parentId: null,
    scoreRegion: "APAC",
    isScoreBenchmarkMarket: true,
    officialDomains: ["legislation.gov.au", "abf.gov.au", "productsafety.gov.au", "acma.gov.au", "dfat.gov.au", "oaic.gov.au"],
    primaryAgencies: ["Federal Register of Legislation", "ACCC Product Safety", "ACMA (RCM Mark)", "ABF Customs & DFAT Sanctions"],
    licenseTier: "open_attribution",
    attributionText: "Source: Federal Register of Legislation (Australia) — CC BY 4.0",
  },
  {
    jurisdictionId: "nz",
    name: "New Zealand",
    isoCode: "NZ",
    parentId: null,
    scoreRegion: "APAC",
    isScoreBenchmarkMarket: true,
    officialDomains: ["legislation.govt.nz", "customs.govt.nz", "worksafe.govt.nz", "mbie.govt.nz", "mfat.govt.nz"],
    primaryAgencies: ["New Zealand Legislation", "NZ Customs Service", "WorkSafe / Energy Safety", "MFAT Export Controls"],
    licenseTier: "open_attribution",
    attributionText: "Source: New Zealand Legislation — CC BY 4.0",
  },
  {
    jurisdictionId: "id",
    name: "Indonesia",
    isoCode: "ID",
    parentId: null,
    scoreRegion: "APAC",
    isScoreBenchmarkMarket: true,
    officialDomains: ["peraturan.go.id", "bsn.go.id", "kemendag.go.id", "beacukai.go.id", "komdigi.go.id"],
    primaryAgencies: ["Peraturan.go.id", "BSN (SNI Mandatory Standards)", "Ministry of Trade", "Bea Cukai Customs", "Komdigi SDPPI"],
    licenseTier: "open_attribution",
    attributionText: "Source: JDIH Nasional / Peraturan.go.id (Republic of Indonesia)",
  },
  {
    jurisdictionId: "ph",
    name: "Philippines",
    isoCode: "PH",
    parentId: null,
    scoreRegion: "APAC",
    isScoreBenchmarkMarket: true,
    officialDomains: ["officialgazette.gov.ph", "dti.gov.ph", "bps.dti.gov.ph", "customs.gov.ph", "ntc.gov.ph", "privacy.gov.ph"],
    primaryAgencies: ["Official Gazette of the Philippines", "DTI-BPS (PS / ICC Mark)", "Bureau of Customs", "NTC & NPC"],
    licenseTier: "open_attribution",
    attributionText: "Source: Official Gazette of the Republic of the Philippines",
  },
  {
    jurisdictionId: "my",
    name: "Malaysia",
    isoCode: "MY",
    parentId: null,
    scoreRegion: "APAC",
    isScoreBenchmarkMarket: false,
    officialDomains: ["lom.agc.gov.my", "miti.gov.my", "sirim-qas.com.my", "customs.gov.my", "mcmc.gov.my"],
    primaryAgencies: ["AGC Federal Legislation", "MITI (Strategic Trade Act 2010)", "SIRIM QAS / ST", "Royal Malaysian Customs"],
    licenseTier: "open_attribution",
    attributionText: "Source: MITI / AGC Official Portals (Malaysia)",
  },
] as const;

const PORTAL_BY_ID = new Map<string, VerifiedJurisdictionPortal>(
  VERIFIED_JURISDICTION_PORTALS.map((p) => [p.jurisdictionId, p])
);

export function getVerifiedPortalForJurisdiction(
  jurisdictionId: string
): VerifiedJurisdictionPortal | undefined {
  return PORTAL_BY_ID.get(jurisdictionId.trim().toLowerCase());
}

export function getScoreBenchmarkMarkets(): VerifiedJurisdictionPortal[] {
  return VERIFIED_JURISDICTION_PORTALS.filter((p) => p.isScoreBenchmarkMarket);
}

/**
 * Checks whether a candidate URL returned by live search belongs to an official
 * allowlisted legislative, regulatory, customs, or standards authority domain.
 */
export function matchVerifiedOfficialUrl(rawUrl: string): {
  verified: boolean;
  domain: string | null;
  portal: VerifiedJurisdictionPortal | null;
} {
  try {
    const parsed = new URL(rawUrl.trim());
    const host = parsed.hostname.toLowerCase().replace(/^www\./, "");
    for (const portal of VERIFIED_JURISDICTION_PORTALS) {
      for (const allowed of portal.officialDomains) {
        if (host === allowed || host.endsWith(`.${allowed}`)) {
          return { verified: true, domain: allowed, portal };
        }
      }
    }
    // Generic sovereign government suffixes (.gov, .gov.*, .gouv.*, .gob.*, .go.*)
    if (/\.(gov|gouv|gob|govt)(\.[a-z]{2})?$/.test(host) || /\.go\.[a-z]{2}$/.test(host)) {
      return { verified: true, domain: host, portal: null };
    }
    return { verified: false, domain: host, portal: null };
  } catch {
    return { verified: false, domain: null, portal: null };
  }
}

const QUESTION_STOPWORDS = new Set([
  "can",
  "you",
  "please",
  "tell",
  "me",
  "about",
  "what",
  "are",
  "the",
  "for",
  "and",
  "with",
  "from",
  "into",
  "that",
  "this",
  "find",
  "anything",
  "anyhting",
  "research",
  "explain",
  "how",
  "does",
  "work",
  "apply",
  "my",
  "our",
  "in",
  "to",
  "of",
  "on",
  "is",
  "it",
  "if",
  "there",
  "supply",
  "chain",
]);

/**
 * Builds a query-aware live search string combining the user's ACTUAL question terms
 * (sub-components like "Servo Controller", legal actions like "Section 232", HS/ECCN codes,
 * or AI/VC statutes) with active product & target jurisdiction names + verified site hints.
 *
 * NEVER injects hardcoded "lithium-ion battery" unless the product/question is actually about batteries!
 */
export function buildVerifiedLiveSearchQuery(params: {
  question?: string;
  products: ProductSpec[];
  stops: RouteStop[];
  includeSiteFilter?: boolean;
}): {
  searchQuery: string;
  federalRegisterTerm: string;
  targetDomains: string[];
} {
  const rawQ = (params.question ?? "").trim();
  const primaryProduct = params.products[0]?.name?.trim() ?? "";

  // Extract high-signal phrases (Section 232/301, UL/ISO/ECCN/HS codes, COINS Act, EU AI Act, etc.)
  const statutoryMatches =
    rawQ.match(
      /\b(?:section\s*\d{3}|ul\s*\d{3,5}|iso\s*\d{4,5}|eccn\s*[0-9a-z]{5}|5d002|3a090|hts?\s*\d{4,10}|coins\s+act|cfius|eu\s+ai\s+act|uflpa|usmca|cbam|31\s*cfr\s*850|15\s*cfr\s*734)\b/gi
    ) ?? [];

  const meaningfulWords = rawQ
    .replace(/[^a-zA-Z0-9.\s-]/g, " ")
    .split(/\s+/)
    .map((w) => w.trim())
    .filter((w) => w.length >= 3 && !QUESTION_STOPWORDS.has(w.toLowerCase()));

  const stopPortals: VerifiedJurisdictionPortal[] = [];
  for (const stop of params.stops) {
    const p = getVerifiedPortalForJurisdiction(stop.id);
    if (p) stopPortals.push(p);
    if (p?.parentId) {
      const parent = getVerifiedPortalForJurisdiction(p.parentId);
      if (parent && !stopPortals.some((x) => x.jurisdictionId === parent.jurisdictionId)) {
        stopPortals.push(parent);
      }
    }
  }

  const targetDomains = Array.from(
    new Set(stopPortals.flatMap((p) => p.officialDomains.slice(0, 4)))
  ).slice(0, 6);

  const stopNames = Array.from(
    new Set(
      params.stops
        .filter((s) => s.role === "sell" || params.stops.length === 1)
        .map((s) => getVerifiedPortalForJurisdiction(s.id)?.name.split(",")[0] ?? s.id)
    )
  ).slice(0, 2);

  const coreTokens: string[] = [];
  for (const phrase of statutoryMatches) {
    if (!coreTokens.some((t) => t.toLowerCase() === phrase.toLowerCase())) {
      coreTokens.push(phrase);
    }
  }
  for (const w of meaningfulWords.slice(0, 8)) {
    if (!coreTokens.some((t) => t.toLowerCase().includes(w.toLowerCase()))) {
      coreTokens.push(w);
    }
  }
  if (
    primaryProduct &&
    !coreTokens.some((t) => t.toLowerCase().includes(primaryProduct.toLowerCase()))
  ) {
    coreTokens.push(primaryProduct);
  }

  const federalRegisterTerm = coreTokens.slice(0, 6).join(" ").trim() || primaryProduct;

  const siteClause =
    params.includeSiteFilter && targetDomains.length > 0
      ? `(${targetDomains.slice(0, 4).map((d) => `site:${d}`).join(" OR ")})`
      : "official regulation tariff compliance";

  const searchQuery = [...coreTokens.slice(0, 8), ...stopNames, siteClause]
    .filter(Boolean)
    .join(" ")
    .slice(0, 280)
    .trim();

  return {
    searchQuery,
    federalRegisterTerm,
    targetDomains,
  };
}

/**
 * Multi-domain regulatory, tariff, enforcement, AI, and VC extractor covering
 * all 7 SCOREalytics + Supply-Chain domains and 5 asset modalities.
 */
export function extractMultiDomainMetadata(
  text: string,
  title = ""
): {
  standards: string[];
  hsChapters: string[];
  conceptTags: string[];
  scoreDomain: ScoreDomain;
  modality: AssetModality;
  inferredKind: RegulatoryInstrumentKind;
  cleanPassage: string;
} {
  const combined = `${title}\n${text}`;

  const standardsSet = new Set<string>();
  const stdPatterns: Array<[RegExp, string]> = [
    [/\bUL\s*(?:standard\s*)?2849\b/i, "UL 2849"],
    [/\bUL\s*(?:standard\s*)?2271\b/i, "UL 2271"],
    [/\bUL\s*(?:standard\s*)?1740\b/i, "UL 1740"],
    [/\bUL\s*(?:standard\s*)?3100\b/i, "UL 3100"],
    [/\bISO\s*10218\b/i, "ISO 10218"],
    [/\bISO\/IEC\s*42001\b/i, "ISO/IEC 42001"],
    [/\bEN\s*15194\b/i, "EN 15194"],
    [/\bEN\s*60204(?:-1)?\b/i, "EN 60204-1"],
    [/\b2006\/42\/EC\b|\b2023\/1230\b/i, "EU-MACHINERY"],
    [/\b2023\/1542\b/i, "CE-EU-2023-1542"],
    [/\b2024\/1689\b|\bEU\s+AI\s+Act\b/i, "EU-AI-ACT-2024-1689"],
    [/\b2021\/821\b/i, "EU-DUALUSE-2021-821"],
    [/\bUN\s*38\.3\b/i, "UN 38.3"],
    [/\bFCC\s+Part\s+15\b|\b47\s+CFR\s+Part\s+15\b/i, "FCC-PART-15"],
    [/\bECCN\s*3A090\b|\b3A090\b/i, "ECCN-3A090"],
    [/\bECCN\s*5D002\b|\b5D002\b/i, "ECCN-5D002"],
    [/\b15\s*CFR\s*(?:Part\s*)?734\b|\bdeemed\s+export/i, "EAR-734-DEEMED-EXPORT"],
    [/\b31\s*CFR\s*(?:Part\s*)?850\b|\bCOINS\s+Act\b|\bOutbound\s+Investment\s+Security/i, "TREASURY-OISP-850"],
    [/\bCFIUS\b/i, "CFIUS"],
    [/\bSection\s+301\b/i, "US-SECTION-301"],
    [/\bSection\s+232\b/i, "US-SECTION-232"],
    [/\bUFLPA\b|\bUyghur\s+Forced\s+Labor/i, "DHS-UFLPA"],
    [/\bUSMCA\b|\bCUSMA\b|\bT-MEC\b/i, "USMCA-ORIGIN"],
    [/\bCCC\b/i, "CCC"],
    [/\bKC\s*62133-2\b/i, "KC 62133-2"],
    [/\bPSE\b/i, "PSE"],
    [/\bUKCA\b/i, "UK-UKCA-CE"],
    [/\bNOM-\d{3}\b/i, "MX-NOM"],
    [/\bQCVN\b/i, "VN-QCVN-CR"],
    [/\bBIS\b.*\b(?:CRS|ISI|QCO)\b/i, "IN-BIS-CRS"],
    [/\bCBAM\b/i, "EU-CBAM"],
  ];
  for (const [re, code] of stdPatterns) {
    if (re.test(combined)) standardsSet.add(code);
  }

  const hsSet = new Set<string>();
  const hsMatches = combined.match(/\b(?:HS|HTS|HTSUS|HSN)\s*(?:code\s*)?(\d{4}(?:\.\d{2}){0,2})\b/gi) ?? [];
  for (const raw of hsMatches.slice(0, 6)) {
    const digits = raw.replace(/\D/g, "").slice(0, 6);
    if (digits.length >= 4) hsSet.add(digits);
  }

  const conceptTags: string[] = [];
  if (/section\s+301|section\s+232|tariff|customs\s+duty|anti-dumping|countervailing|rules\s+of\s+origin|usmca/i.test(combined)) {
    conceptTags.push("tariff_and_origin");
  }
  if (/31\s*cfr\s*850|coins\s+act|outbound\s+investment|cfius|venture\s+capital|foreign\s+direct\s+investment/i.test(combined)) {
    conceptTags.push("cross_border_investment_screening");
  }
  if (/eu\s+ai\s+act|2024\/1689|general-purpose\s+ai|gpai|model\s+weights|5d002|deemed\s+export/i.test(combined)) {
    conceptTags.push("ai_and_software_governance");
  }
  if (/uflpa|forced\s+labor|modern\s+slavery|supply\s+chain\s+due\s+diligence/i.test(combined)) {
    conceptTags.push("forced_labor_due_diligence");
  }
  if (/battery\s+passport|extended\s+producer\s+responsibility|\bepr\b|cbam|carbon\s+footprint|greenwashing/i.test(combined)) {
    conceptTags.push("sustainability_and_epr");
  }
  if (/recall|hazard|overheat|fire\s+risk|burn\s+hazard/i.test(combined)) {
    conceptTags.push("safety_recall");
  }
  if (conceptTags.length === 0) {
    conceptTags.push("product_classification");
  }

  // Classify SCOREalytics domain
  let scoreDomain: ScoreDomain = "product_safety";
  if (conceptTags.includes("cross_border_investment_screening")) {
    scoreDomain = "corporate_governance_pe_vc";
  } else if (conceptTags.includes("ai_and_software_governance") || /\bcybersecurity|gdpr|data\s+privacy\b/i.test(combined)) {
    scoreDomain = "cybersecurity_ai_privacy";
  } else if (conceptTags.includes("tariff_and_origin")) {
    scoreDomain = "customs_tariffs";
  } else if (/\bexport\s+control|dual-use|3a090|entity\s+list|fefta|shtc\b/i.test(combined)) {
    scoreDomain = "export_controls";
  } else if (conceptTags.includes("forced_labor_due_diligence")) {
    scoreDomain = "labor_human_rights";
  } else if (conceptTags.includes("sustainability_and_epr")) {
    scoreDomain = "sustainability_energy_epr";
  }

  // Classify Asset Modality
  let modality: AssetModality = "hardware";
  if (scoreDomain === "corporate_governance_pe_vc") {
    modality = "venture_capital";
  } else if (/\b(?:eu\s+ai\s+act|gpai|frontier\s+model|model\s+weights|super\s+intelligence)\b/i.test(combined)) {
    modality = /\b(?:robot|machinery|medical\s+device|annex\s+i)\b/i.test(combined) ? "multi" : "ai_model";
  } else if (/\b(?:5d002|source\s+code|object\s+code|saas|encryption\s+software)\b/i.test(combined)) {
    modality = "software";
  }

  // Classify Instrument Kind (strictly separating pending proposals, recalls, enforcement & active rules)
  let inferredKind: RegulatoryInstrumentKind = "agency_guidance";
  if (/\brecall\b|\bimmediate\s+stop-sale\b|\bburn\/fire\s+hazard\b/i.test(combined)) {
    inferredKind = "safety_alert";
  } else if (/\bnotice\s+of\s+proposed\s+rulemaking\b|\bnprm\b|\bpending\s+bill\b|\bproposed\s+rule\b|\blaid\s+over\s+in\s+committee\b/i.test(combined)) {
    inferredKind = "pending_bill";
  } else if (/\bsettlement\b|\bcivil\s+penalty\b|\benforcement\s+action\b|\bconsent\s+decree\b/i.test(combined)) {
    inferredKind = "enforcement_action";
  } else if (/\blawsuit\b|\bclass\s+action\b|\bjudgment\b|\blitigation\b/i.test(combined)) {
    inferredKind = "civil_litigation";
  } else if (/\bfinal\s+rule\b|\bregulation\s+\(eu\)\b|\bact\b|\blocal\s+law\b/i.test(combined)) {
    inferredKind = "regulation";
  }

  // Retain up to 10,000 characters of clean normalized text for OctoDB Qdrant paragraph-aware-v2 chunking!
  const cleanPassage = text.replace(/\s+/g, " ").trim().slice(0, 10_000);

  return {
    standards: Array.from(standardsSet),
    hsChapters: Array.from(hsSet),
    conceptTags,
    scoreDomain,
    modality,
    inferredKind,
    cleanPassage,
  };
}
