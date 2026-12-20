import "dotenv/config";
import crypto from "node:crypto";
import { octoClient } from "./octoClient.js";
import { storage } from "./storage.js";
import {
  chunkLegalDocumentForRag,
  evaluateWapGate,
  extractMultiDomainMetadata,
  getVerifiedPortalForJurisdiction,
  matchVerifiedOfficialUrl,
  type WapQuarantineReason,
} from "./verifiedPortals.js";
import { projectRegulatoryDocToGraph } from "./graphProjectors.js";
import type { SilverRegulatoryDocument } from "./dataModel.js";
import {
  validateAgainstLivingOntology,
  type CandidateConceptProposal,
  type RawRegulatoryRecord,
} from "../ontology/validator.js";

export const SEED_REGULATORY_RECORDS: RawRegulatoryRecord[] = [
  {
    id: "nyc-ul2271-storage-battery",
    title: "NYC Local Law 39 · Standalone Lithium-Ion Storage Battery Certification (UL 2271)",
    kind: "active_law",
    jurisdictionId: "nyc",
    jurisdictionName: "New York City, NY, USA",
    jurisdictionLevel: "city_municipal",
    parentJurisdictionId: "nys",
    reviewedChecklist: true,
    appliesToProductTypes: ["replacement_battery"],
    requiredStandardCode: "UL 2271",
    salesChannels: ["online", "retail", "b2b"],
    mandatory: true,
    introducedDate: "2023-03-20",
    enactedDate: "2023-03-20",
    effectiveDate: "2023-09-16",
    statusText: "In force",
    summary:
      "Storage batteries for powered mobility devices sold or offered for sale in New York City must be certified to UL 2271 and identify the exact battery model.",
    nextAction: "Attach a UL 2271 test certificate matching the exact battery model number.",
    sourceTitle: "NYC Consumer & Worker Protection · Micromobility Notices",
    sourceUrl: "https://www.nyc.gov/site/dca/about/micromobility-notices.page",
    publisher: "NYC DCWP",
    quote:
      "Storage batteries for powered bicycles or powered mobility devices must be listed and labeled as meeting UL 2271.",
    perspective: "policy_owner",
    conceptTags: ["battery_certification", "listing_disclosure"],
    modelMatchRequired: true,
  },
  {
    id: "nyc-ul2849-ebike-system",
    title: "NYC Local Law 39 · Complete E-bike Electrical System Certification (UL 2849)",
    kind: "active_law",
    jurisdictionId: "nyc",
    jurisdictionName: "New York City, NY, USA",
    jurisdictionLevel: "city_municipal",
    parentJurisdictionId: "nys",
    reviewedChecklist: true,
    appliesToProductTypes: ["ebike"],
    requiredStandardCode: "UL 2849",
    salesChannels: ["online", "retail", "b2b"],
    mandatory: true,
    introducedDate: "2023-03-20",
    enactedDate: "2023-03-20",
    effectiveDate: "2023-09-16",
    statusText: "In force",
    summary:
      "Powered bicycles sold in New York City must have their complete electrical system certified to UL 2849, with online listing disclosures added Sept 2024.",
    nextAction: "Provide UL 2849 system certification and confirm online safety disclosures.",
    sourceTitle: "NYC DCWP · Powered Mobility Device Rules",
    sourceUrl: "https://www.nyc.gov/site/dca/about/micromobility-notices.page",
    publisher: "NYC DCWP",
    quote:
      "Powered bicycles sold in NYC must meet UL 2849 and display required online safety certification notices.",
    perspective: "policy_owner",
    conceptTags: ["system_certification", "listing_disclosure"],
    modelMatchRequired: true,
  },
  {
    id: "nyc-online-posting-2024",
    title: "NYC Online Micromobility Listing Safety Posting Requirement",
    kind: "regulation",
    jurisdictionId: "nyc",
    jurisdictionName: "New York City, NY, USA",
    jurisdictionLevel: "city_municipal",
    parentJurisdictionId: "nys",
    reviewedChecklist: true,
    appliesToProductTypes: ["ebike", "replacement_battery", "charger"],
    requiredStandardCode: null,
    salesChannels: ["online"],
    mandatory: true,
    introducedDate: "2024-06-01",
    enactedDate: "2024-08-01",
    effectiveDate: "2024-09-01",
    statusText: "In force",
    summary:
      "Online listings targeting NYC buyers must display battery safety certification notices and manufacturer/testing lab disclosures.",
    nextAction: "Verify online product listing includes required NYC safety disclosure block.",
    sourceTitle: "NYC DCWP · Online Listing Notice Update",
    sourceUrl: "https://www.nyc.gov/site/dca/about/micromobility-notices.page",
    publisher: "NYC DCWP",
    quote:
      "Online sellers must post safety certification disclosures alongside powered mobility listings.",
    perspective: "policy_owner",
    conceptTags: ["listing_disclosure"],
    modelMatchRequired: false,
  },
  {
    id: "nyc-int-1189-2026-pending",
    title: "NYC Council Int. 1189-2026 · Expanded Unsafe Battery Restrictions & Penalties",
    kind: "pending_bill",
    jurisdictionId: "nyc",
    jurisdictionName: "New York City, NY, USA",
    jurisdictionLevel: "city_municipal",
    parentJurisdictionId: "nys",
    reviewedChecklist: true,
    appliesToProductTypes: ["ebike", "replacement_battery", "charger"],
    requiredStandardCode: null,
    salesChannels: ["online", "retail", "b2b"],
    mandatory: false,
    introducedDate: "2026-04-14",
    enactedDate: null,
    effectiveDate: null,
    statusText: "Laid over in committee (Pending bill — not yet law)",
    summary:
      "Proposed NYC bill expanding restrictions on uncertified micromobility batteries and increasing civil penalties; tracked separately for supplier planning.",
    nextAction: "Monitor committee vote; audit exposed SKUs and supplier certification lead times.",
    sourceTitle: "New York City Council · Legislation Portal (Int. 1189-2026)",
    sourceUrl: "https://council.nyc.gov/legislation/",
    publisher: "New York City Council",
    quote:
      "Int. 1189-2026 proposes broader restrictions on unsafe lithium-ion devices and increased enforcement penalties.",
    perspective: "policy_owner",
    conceptTags: ["battery_certification"],
    modelMatchRequired: false,
  },
  {
    id: "nys-gbl-495a",
    title: "NY State General Business Law § 495-a · Lithium-Ion & Second-Use Batteries",
    kind: "active_law",
    jurisdictionId: "nys",
    jurisdictionName: "New York State, USA",
    jurisdictionLevel: "state_province",
    parentJurisdictionId: "us",
    reviewedChecklist: true,
    appliesToProductTypes: ["ebike", "replacement_battery"],
    requiredStandardCode: "UL 2271",
    salesChannels: ["online", "retail", "b2b"],
    mandatory: true,
    introducedDate: "2024-04-20",
    enactedDate: "2024-05-03",
    effectiveDate: "2024-08-01",
    statusText: "In force statewide",
    summary:
      "New York State § 495-a mandates UL 2849 / UL 2271 / EN 15194 compliance for micromobility batteries and restricts reconditioned/second-use lithium-ion packs.",
    nextAction: "Confirm battery is new (not second-use/reconditioned) and holds UL 2271 / UL 2849 / EN 15194.",
    sourceTitle: "New York State General Business Law § 495-a",
    sourceUrl: "https://www.nysenate.gov/legislation/laws/GBS/495-A",
    publisher: "New York State Senate",
    quote:
      "No person shall distribute, assemble, recondition, sell or offer for sale a lithium-ion battery unless certified to UL 2271, UL 2849, or EN 15194.",
    perspective: "policy_owner",
    conceptTags: ["battery_certification", "second_use_battery", "refurbished_restriction"],
    modelMatchRequired: true,
  },
  {
    id: "nj-pl2025-c285",
    title: "New Jersey P.L. 2025, c. 285 · Electric Motorized Bicycle Classification & Online Sale Restriction",
    kind: "active_law",
    jurisdictionId: "nj",
    jurisdictionName: "New Jersey, USA",
    jurisdictionLevel: "state_province",
    parentJurisdictionId: "us",
    reviewedChecklist: true,
    appliesToProductTypes: ["ebike"],
    requiredStandardCode: "NJ-CLASS-COMPLIANT",
    salesChannels: ["online"],
    mandatory: true,
    introducedDate: "2025-01-14",
    enactedDate: "2025-06-30",
    effectiveDate: "2025-07-01",
    statusText: "In force",
    summary:
      "New Jersey law establishes a temporary internet-sale restriction for statutory electric motorized bicycles; product class and online channel require verification.",
    nextAction: "Verify statutory e-bike class and confirm whether online sales channel is restricted in NJ.",
    sourceTitle: "New Jersey Legislature · P.L. 2025, c. 285",
    sourceUrl: "https://pub.njleg.gov/bills/2024/PL25/285_.PDF",
    publisher: "New Jersey Legislature",
    quote:
      "Sets statutory definitions and temporary internet-sale restrictions for covered electric motorized bicycles.",
    perspective: "policy_owner",
    conceptTags: ["online_sale_restriction", "product_classification"],
    modelMatchRequired: false,
  },
  {
    id: "eu-reg-2023-1542",
    title: "EU Batteries Regulation (EU) 2023/1542 · LMT Battery Category & Conformity",
    kind: "regulation",
    jurisdictionId: "eu",
    jurisdictionName: "European Union",
    jurisdictionLevel: "supranational",
    parentJurisdictionId: null,
    reviewedChecklist: true,
    appliesToProductTypes: ["ebike", "replacement_battery"],
    requiredStandardCode: "CE-EU-2023-1542",
    salesChannels: ["online", "retail", "b2b"],
    mandatory: true,
    introducedDate: "2020-12-10",
    enactedDate: "2023-07-12",
    effectiveDate: "2024-02-18",
    statusText: "In force (phased obligations)",
    summary:
      "Light Means of Transport (LMT) batteries in the EU require EU Batteries Regulation conformity documentation, CE marking, and identification of the EU economic operator.",
    nextAction: "Confirm LMT battery category, EU Declaration of Conformity, and EU producer registration.",
    sourceTitle: "EUR-Lex · Regulation (EU) 2023/1542",
    sourceUrl: "https://eur-lex.europa.eu/eli/reg/2023/1542/oj",
    publisher: "EUR-Lex",
    quote:
      "LMT batteries placed on the EU market shall comply with sustainability, safety, labeling, and conformity assessment requirements.",
    perspective: "policy_owner",
    conceptTags: ["battery_category", "mandatory_marking"],
    modelMatchRequired: true,
  },
  {
    id: "cn-samr-ccc-2025",
    title: "China SAMR Mandatory CCC Certification for E-bike Lithium-Ion Batteries & Chargers",
    kind: "regulation",
    jurisdictionId: "cn",
    jurisdictionName: "China",
    jurisdictionLevel: "country",
    parentJurisdictionId: null,
    reviewedChecklist: true,
    appliesToProductTypes: ["ebike", "replacement_battery", "charger"],
    requiredStandardCode: "CCC",
    salesChannels: ["online", "retail", "b2b"],
    mandatory: true,
    introducedDate: "2024-07-12",
    enactedDate: "2024-07-12",
    effectiveDate: "2025-11-01",
    statusText: "Mandatory from November 1, 2025",
    summary:
      "SAMR prohibits manufacturing, importing, or selling covered electric bicycle lithium-ion batteries and chargers in China without CCC certification and marking.",
    nextAction: "Request valid model-specific CCC certificate and CCC marking proof.",
    sourceTitle: "China SAMR · Mandatory CCC Announcement",
    sourceUrl:
      "https://www.samr.gov.cn/zw/zfxxgk/fdzdgknr/rzjgs/art/2024/art_39caec2eab454e09a47d7212a292555d.html",
    publisher: "SAMR China",
    quote:
      "Starting November 1, 2025, electric bicycle lithium-ion batteries and chargers must obtain CCC certification and bear the CCC mark before sale.",
    perspective: "policy_owner",
    conceptTags: ["battery_certification", "mandatory_marking"],
    modelMatchRequired: true,
  },
  {
    id: "us-cpsc-sample-recall-bat-recall-01",
    title: "CPSC Safety Alert · Thermal Runaway Hazard on Lithium-Ion Pack Model BAT-RECALL-01",
    kind: "safety_alert",
    jurisdictionId: "us",
    jurisdictionName: "United States (Federal)",
    jurisdictionLevel: "country",
    parentJurisdictionId: null,
    reviewedChecklist: true,
    appliesToProductTypes: ["replacement_battery", "ebike"],
    requiredStandardCode: null,
    salesChannels: ["online", "retail", "b2b"],
    mandatory: true,
    introducedDate: "2026-08-15",
    enactedDate: "2026-08-15",
    effectiveDate: "2026-08-15",
    statusText: "Active safety notice",
    summary:
      "Safety notice affecting battery packs matching model pattern BAT-RECALL-01 due to overheating/fire hazard; requires immediate stop-sale and safety escalation.",
    nextAction: "Escalate immediately to Product Safety team; quarantine matching lots and prepare CPSC notice.",
    sourceTitle: "U.S. CPSC · Micromobility Battery Safety Recalls",
    sourceUrl: "https://www.cpsc.gov/Recalls",
    publisher: "U.S. CPSC",
    quote:
      "Consumers and sellers should immediately stop using and selling affected lithium-ion battery packs matching the recalled model series.",
    perspective: "policy_owner",
    conceptTags: ["safety_recall"],
    modelMatchRequired: false,
    safetyAlertModelPattern: "BAT-RECALL-01",
  },
  {
    id: "ca-ul2271-battery",
    title: "California E-Bike & Battery Safety Law · Accredited Lab UL 2271 Battery Testing",
    kind: "active_law",
    jurisdictionId: "ca",
    jurisdictionName: "California, USA",
    jurisdictionLevel: "state_province",
    parentJurisdictionId: "us",
    reviewedChecklist: true,
    appliesToProductTypes: ["replacement_battery"],
    requiredStandardCode: "UL 2271",
    salesChannels: ["online", "retail", "b2b"],
    mandatory: true,
    introducedDate: "2024-02-15",
    enactedDate: "2024-09-29",
    effectiveDate: "2026-01-01",
    statusText: "In force",
    summary:
      "California prohibits distributing, selling, leasing, or renting standalone lithium-ion e-bike batteries unless tested by an accredited lab to UL 2271.",
    nextAction: "Provide accredited-lab UL 2271 test certificate matching the exact battery model.",
    sourceTitle: "California Legislature · Micromobility Battery Safety",
    sourceUrl: "https://leginfo.legislature.ca.gov/",
    publisher: "California Legislature",
    quote:
      "Standalone e-bike batteries distributed, sold, leased, or rented in California must meet UL 2271 tested by an accredited laboratory.",
    perspective: "policy_owner",
    conceptTags: ["battery_certification"],
    modelMatchRequired: true,
  },
  {
    id: "ca-ul2849-ebike",
    title: "California E-Bike System Law · Accredited Lab UL 2849",
    kind: "active_law",
    jurisdictionId: "ca",
    jurisdictionName: "California, USA",
    jurisdictionLevel: "state_province",
    parentJurisdictionId: "us",
    reviewedChecklist: true,
    appliesToProductTypes: ["ebike"],
    requiredStandardCode: "UL 2849",
    salesChannels: ["online", "retail", "b2b"],
    mandatory: true,
    introducedDate: "2024-02-15",
    enactedDate: "2024-09-29",
    effectiveDate: "2026-01-01",
    statusText: "In force",
    summary:
      "Complete electric bicycles sold, leased, or rented in California require accredited-lab UL 2849 electrical system certification.",
    nextAction: "Attach UL 2849 system certificate covering battery, charger, and drive system.",
    sourceTitle: "California Legislature · Micromobility Safety",
    sourceUrl: "https://leginfo.legislature.ca.gov/",
    publisher: "California Legislature",
    quote:
      "E-bike electrical systems distributed or sold in California must be certified to UL 2849.",
    perspective: "policy_owner",
    conceptTags: ["system_certification"],
    modelMatchRequired: true,
  },
  {
    id: "tx-baseline-un383",
    title: "Texas · Federal Transport Baseline (UN 38.3 Shipping Safety)",
    kind: "regulation",
    jurisdictionId: "tx",
    jurisdictionName: "Texas, USA",
    jurisdictionLevel: "state_province",
    parentJurisdictionId: "us",
    reviewedChecklist: true,
    appliesToProductTypes: ["ebike", "replacement_battery"],
    requiredStandardCode: "UN 38.3",
    salesChannels: ["online", "retail", "b2b"],
    mandatory: true,
    introducedDate: "2020-01-01",
    enactedDate: "2020-01-01",
    effectiveDate: "2020-01-01",
    statusText: "In force (no state UL mandate; federal UN 38.3 shipping applies)",
    summary:
      "Texas has no state-specific UL 2271/UL 2849 retail mandate, so federal DOT/PHMSA UN 38.3 lithium-ion transport testing governs shipping into the state.",
    nextAction: "Attach UN 38.3 lithium-ion transport test summary for shipping compliance.",
    sourceTitle: "U.S. DOT PHMSA · Lithium Battery Transport (49 CFR / UN 38.3)",
    sourceUrl: "https://www.phmsa.dot.gov/lithiumbatteries",
    publisher: "U.S. DOT PHMSA",
    quote:
      "Lithium-ion cells and batteries offered for transport must pass UN 38.3 test criteria and maintain test summaries.",
    perspective: "policy_owner",
    conceptTags: ["battery_certification"],
    modelMatchRequired: false,
  },
  {
    id: "kr-kc-62133-2",
    title: "South Korea KATS · Mandatory KC 62133-2 Safety Certification & Local Importer",
    kind: "regulation",
    jurisdictionId: "kr",
    jurisdictionName: "South Korea",
    jurisdictionLevel: "country",
    parentJurisdictionId: null,
    reviewedChecklist: true,
    appliesToProductTypes: ["ebike", "replacement_battery"],
    requiredStandardCode: "KC 62133-2",
    salesChannels: ["online", "retail", "b2b"],
    mandatory: true,
    introducedDate: "2022-01-01",
    enactedDate: "2022-01-01",
    effectiveDate: "2022-07-01",
    statusText: "In force",
    summary:
      "Lithium-ion battery packs for light means of transport in South Korea require KC 62133-2 type-testing, factory audit, and registration held by a local Korean importer.",
    nextAction: "Obtain KC 62133-2 certificate for the exact battery model and designate a local Korean certificate holder.",
    sourceTitle: "KATS · Korea Certification (KC) Battery Safety",
    sourceUrl: "https://www.kats.go.kr/",
    publisher: "Korea Agency for Technology and Standards",
    quote:
      "Lithium-ion batteries for personal mobility and e-bikes require mandatory KC 62133-2 certification and KC marking.",
    perspective: "policy_owner",
    conceptTags: ["battery_certification", "mandatory_marking"],
    modelMatchRequired: true,
  },
  {
    id: "jp-denan-pse",
    title: "Japan METI DENAN Law · Circular PSE Mark (J62133 / JIS C 8712)",
    kind: "regulation",
    jurisdictionId: "jp",
    jurisdictionName: "Japan",
    jurisdictionLevel: "country",
    parentJurisdictionId: null,
    reviewedChecklist: true,
    appliesToProductTypes: ["replacement_battery", "charger"],
    requiredStandardCode: "PSE",
    salesChannels: ["online", "retail", "b2b"],
    mandatory: true,
    introducedDate: "2019-02-01",
    enactedDate: "2019-02-01",
    effectiveDate: "2019-02-01",
    statusText: "In force",
    summary:
      "Covered standalone lithium-ion battery packs (>= 400 Wh/L) and external chargers in Japan require DENAN technical testing (J62133/JIS), Circular PSE marking, and METI importer filing.",
    nextAction: "Provide PSE conformity report (J62133) and confirm registered Japanese importer METI notification.",
    sourceTitle: "METI Japan · Electrical Appliance & Material Safety Act (DENAN)",
    sourceUrl: "https://www.meti.go.jp/english/policy/economy/consumer/pse/",
    publisher: "METI Japan",
    quote:
      "Regulated lithium-ion storage batteries and chargers must satisfy DENAN technical standards and bear the PSE mark before sale in Japan.",
    perspective: "policy_owner",
    conceptTags: ["battery_certification", "mandatory_marking"],
    modelMatchRequired: true,
  },
  {
    id: "fr-eu-triman-epr",
    title: "France · National Triman Recycling Mark & AGEC Battery Producer ID",
    kind: "regulation",
    jurisdictionId: "fr",
    jurisdictionName: "France",
    jurisdictionLevel: "country",
    parentJurisdictionId: "eu",
    reviewedChecklist: true,
    appliesToProductTypes: ["ebike", "replacement_battery"],
    requiredStandardCode: "FR-EPR-TRIMAN",
    salesChannels: ["online", "retail", "b2b"],
    mandatory: true,
    introducedDate: "2020-02-10",
    enactedDate: "2020-02-10",
    effectiveDate: "2022-01-01",
    statusText: "In force alongside EU 2023/1542",
    summary:
      "In addition to EU Batteries Regulation 2023/1542, France requires a national Unique Producer Identifier (UIN) and Triman sorting/info-tri labeling on batteries sold online or in retail.",
    nextAction: "Register French battery EPR Unique Identifier (UIN) and include Triman sorting labels.",
    sourceTitle: "Ministère de la Transition écologique · Loi AGEC & Triman",
    sourceUrl: "https://www.ecologie.gouv.fr/",
    publisher: "Government of France",
    quote:
      "Products and batteries placed on the French market must display Triman sorting instructions and hold a valid EPR producer UIN.",
    perspective: "policy_owner",
    conceptTags: ["mandatory_marking"],
    modelMatchRequired: false,
  },
  {
    id: "ae-moiat-ecas",
    title: "UAE MoIAT · Mandatory ECAS Conformity Assessment (IEC 62133 / GSO)",
    kind: "regulation",
    jurisdictionId: "ae",
    jurisdictionName: "United Arab Emirates",
    jurisdictionLevel: "country",
    parentJurisdictionId: null,
    reviewedChecklist: true,
    appliesToProductTypes: ["ebike", "replacement_battery", "charger"],
    requiredStandardCode: "ECAS",
    salesChannels: ["online", "retail", "b2b"],
    mandatory: true,
    introducedDate: "2021-01-01",
    enactedDate: "2021-01-01",
    effectiveDate: "2021-06-01",
    statusText: "In force",
    summary:
      "Regulated batteries and electrical mobility devices entering the UAE require MoIAT Emirates Conformity Assessment System (ECAS) certification backed by IEC 62133 / GSO safety reports.",
    nextAction: "Attach a valid MoIAT ECAS Certificate of Conformity for this exact battery model.",
    sourceTitle: "UAE MoIAT · Emirates Conformity Assessment System (ECAS)",
    sourceUrl: "https://moiat.gov.ae/en/services/ecas",
    publisher: "UAE Ministry of Industry & Advanced Technology",
    quote:
      "Regulated electrical products and batteries must hold a valid ECAS Certificate of Conformity prior to placement on the UAE market.",
    perspective: "policy_owner",
    conceptTags: ["battery_certification", "mandatory_marking"],
    modelMatchRequired: true,
  },
  {
    id: "sa-saso-saber",
    title: "Saudi Arabia SASO · SABER PCoC/SCoC & Technical Regulation for Batteries",
    kind: "regulation",
    jurisdictionId: "sa",
    jurisdictionName: "Saudi Arabia",
    jurisdictionLevel: "country",
    parentJurisdictionId: null,
    reviewedChecklist: true,
    appliesToProductTypes: ["ebike", "replacement_battery", "charger"],
    requiredStandardCode: "SASO-SABER",
    salesChannels: ["online", "retail", "b2b"],
    mandatory: true,
    introducedDate: "2021-01-01",
    enactedDate: "2021-01-01",
    effectiveDate: "2021-07-01",
    statusText: "In force",
    summary:
      "Saudi Arabia requires SASO Technical Regulation conformity, bilingual Arabic/English safety labeling, and SABER Product (PCoC) plus Shipment (SCoC) certificates for customs clearance.",
    nextAction: "Register model in SABER (PCoC + SCoC) with Arabic/English safety labels and IEC test report.",
    sourceTitle: "SASO · Saudi Technical Regulation for Electrical Batteries (SABER)",
    sourceUrl: "https://saber.sa/",
    publisher: "Saudi Standards, Metrology and Quality Org (SASO)",
    quote:
      "Electric batteries imported into Saudi Arabia must obtain SABER PCoC and SCoC and comply with SASO bilingual safety labeling.",
    perspective: "policy_owner",
    conceptTags: ["battery_certification", "mandatory_marking"],
    modelMatchRequired: true,
  },
  {
    id: "us-bis-ear-semiconductor",
    title: "U.S. BIS Export Administration Regulations (15 CFR 742/744) · Advanced IC & Export Licensing",
    kind: "regulation",
    jurisdictionId: "us",
    jurisdictionName: "United States (Federal)",
    jurisdictionLevel: "country",
    parentJurisdictionId: null,
    reviewedChecklist: true,
    appliesToProductTypes: ["semiconductor"],
    requiredStandardCode: "BIS-ECCN-LICENSE",
    salesChannels: ["online", "retail", "b2b"],
    mandatory: true,
    introducedDate: "2022-10-07",
    enactedDate: "2023-10-17",
    effectiveDate: "2023-11-17",
    statusText: "In force",
    summary:
      "Advanced compute integrated circuits above EAR performance thresholds require ECCN classification (3A090/4A090), end-user screening, and BIS export authorization for covered destinations.",
    nextAction: "Confirm ECCN classification, run denied-party screening, and attach BIS license or License Exception (e.g., NAC/ACA).",
    sourceTitle: "U.S. Bureau of Industry & Security · Advanced Computing Rules",
    sourceUrl: "https://www.bis.gov/",
    publisher: "U.S. Department of Commerce BIS",
    quote:
      "Advanced computing items and semiconductor manufacturing equipment require export licenses or verified exceptions depending on destination and end-user.",
    perspective: "policy_owner",
    conceptTags: ["product_classification"],
    modelMatchRequired: true,
  },
  {
    id: "cn-mofcom-dualuse-semi",
    title: "China MOFCOM / GAC · Dual-Use Semiconductor & Customs Import/Export Control",
    kind: "regulation",
    jurisdictionId: "cn",
    jurisdictionName: "China",
    jurisdictionLevel: "country",
    parentJurisdictionId: null,
    reviewedChecklist: true,
    appliesToProductTypes: ["semiconductor"],
    requiredStandardCode: "CN-DUALUSE-CLEARANCE",
    salesChannels: ["online", "retail", "b2b"],
    mandatory: true,
    introducedDate: "2024-09-15",
    enactedDate: "2024-12-01",
    effectiveDate: "2024-12-01",
    statusText: "In force",
    summary:
      "Covered semiconductor materials, dual-use ICs, and origin-restricted chips entering or leaving China require MOFCOM dual-use licensing, customs HS verification, and U.S. FDPR screening.",
    nextAction: "Attach MOFCOM dual-use clearance / customs declaration and verify non-restricted origin.",
    sourceTitle: "MOFCOM · Regulations on Export Control of Dual-Use Items",
    sourceUrl: "https://www.mofcom.gov.cn/",
    publisher: "China MOFCOM",
    quote:
      "Dual-use semiconductor items and critical materials require licensing and end-use verification at customs.",
    perspective: "policy_owner",
    conceptTags: ["product_classification"],
    modelMatchRequired: true,
  },
  {
    id: "eu-dualuse-2021-821",
    title: "EU Dual-Use Regulation (EU) 2021/821 & RoHS · Semiconductor Compliance",
    kind: "regulation",
    jurisdictionId: "eu",
    jurisdictionName: "European Union",
    jurisdictionLevel: "supranational",
    parentJurisdictionId: null,
    reviewedChecklist: true,
    appliesToProductTypes: ["semiconductor"],
    requiredStandardCode: "EU-DUALUSE-2021-821",
    salesChannels: ["online", "retail", "b2b"],
    mandatory: true,
    introducedDate: "2021-05-20",
    enactedDate: "2021-06-11",
    effectiveDate: "2021-09-09",
    statusText: "In force",
    summary:
      "Semiconductor components and high-performance ICs placed on or exported from the EU require Annex I dual-use screening under Regulation (EU) 2021/821 alongside EU RoHS conformity.",
    nextAction: "Provide EU Dual-Use screening declaration and RoHS compliance file.",
    sourceTitle: "EUR-Lex · Dual-Use Regulation (EU) 2021/821",
    sourceUrl: "https://eur-lex.europa.eu/eli/reg/2021/821/oj",
    publisher: "EUR-Lex",
    quote:
      "Exports, brokering, technical assistance, and transit of dual-use semiconductor items are subject to Union control lists.",
    perspective: "policy_owner",
    conceptTags: ["product_classification"],
    modelMatchRequired: true,
  },
  {
    id: "nl-export-control-semi",
    title: "Netherlands · National Strategic Semiconductor Export Control Decree",
    kind: "regulation",
    jurisdictionId: "nl",
    jurisdictionName: "Netherlands",
    jurisdictionLevel: "country",
    parentJurisdictionId: "eu",
    reviewedChecklist: true,
    appliesToProductTypes: ["semiconductor"],
    requiredStandardCode: "NL-CDI-LICENSE",
    salesChannels: ["online", "retail", "b2b"],
    mandatory: true,
    introducedDate: "2023-06-30",
    enactedDate: "2023-06-30",
    effectiveDate: "2023-09-01",
    statusText: "In force alongside EU 2021/821",
    summary:
      "The Netherlands enforces national licensing through the Central Import & Export Office (CDIU) for covered advanced semiconductor equipment and technology beyond the EU common list.",
    nextAction: "Obtain Dutch CDIU national export authorization in addition to EU 2021/821 screening.",
    sourceTitle: "Government of the Netherlands · Strategic Goods & Semiconductors",
    sourceUrl: "https://www.government.nl/topics/export-controls-of-strategic-goods",
    publisher: "Government of the Netherlands",
    quote:
      "National licensing obligations apply to specified advanced semiconductor manufacturing and compute technologies.",
    perspective: "policy_owner",
    conceptTags: ["product_classification"],
    modelMatchRequired: true,
  },
  {
    id: "tw-moea-shtc-semi",
    title: "Taiwan MOEA · Strategic High-Tech Commodities (SHTC) Semiconductor Permit",
    kind: "regulation",
    jurisdictionId: "tw",
    jurisdictionName: "Taiwan",
    jurisdictionLevel: "country",
    parentJurisdictionId: null,
    reviewedChecklist: true,
    appliesToProductTypes: ["semiconductor"],
    requiredStandardCode: "TW-SHTC-PERMIT",
    salesChannels: ["online", "retail", "b2b"],
    mandatory: true,
    introducedDate: "2022-04-01",
    enactedDate: "2022-04-01",
    effectiveDate: "2022-04-01",
    statusText: "In force",
    summary:
      "Taiwan International Trade Administration (MOEA) requires SHTC export/re-export permits and end-user assurances for covered high-performance chips and foundry wafers.",
    nextAction: "Attach MOEA SHTC permit and end-user statement matching the chip model.",
    sourceTitle: "Taiwan MOEA · Strategic High-Tech Commodities (SHTC)",
    sourceUrl: "https://www.trade.gov.tw/",
    publisher: "Taiwan MOEA TITA",
    quote:
      "Exports and re-exports of listed strategic high-tech semiconductor commodities require a valid SHTC permit.",
    perspective: "policy_owner",
    conceptTags: ["product_classification"],
    modelMatchRequired: true,
  },
  {
    id: "kr-motie-strategic-semi",
    title: "South Korea MOTIE · Foreign Trade Act Strategic Semiconductor Clearance",
    kind: "regulation",
    jurisdictionId: "kr",
    jurisdictionName: "South Korea",
    jurisdictionLevel: "country",
    parentJurisdictionId: null,
    reviewedChecklist: true,
    appliesToProductTypes: ["semiconductor"],
    requiredStandardCode: "KR-STRATEGIC-CLEARANCE",
    salesChannels: ["online", "retail", "b2b"],
    mandatory: true,
    introducedDate: "2023-01-01",
    enactedDate: "2023-01-01",
    effectiveDate: "2023-01-01",
    statusText: "In force",
    summary:
      "South Korea MOTIE / KOSTI requires strategic-item determination and export/transfer clearance for controlled memory, logic ICs, and semiconductor tooling.",
    nextAction: "Attach KOSTI/MOTIE strategic-item determination or permit for this chip model.",
    sourceTitle: "MOTIE / KOSTI · Strategic Items Export Control",
    sourceUrl: "https://www.yestrade.go.kr/",
    publisher: "South Korea MOTIE",
    quote:
      "Controlled semiconductor devices and equipment require MOTIE strategic item classification and clearance.",
    perspective: "policy_owner",
    conceptTags: ["product_classification"],
    modelMatchRequired: true,
  },
  {
    id: "jp-meti-fefta-semi",
    title: "Japan METI · FEFTA Catch-All & Semiconductor Export Permit",
    kind: "regulation",
    jurisdictionId: "jp",
    jurisdictionName: "Japan",
    jurisdictionLevel: "country",
    parentJurisdictionId: null,
    reviewedChecklist: true,
    appliesToProductTypes: ["semiconductor"],
    requiredStandardCode: "JP-FEFTA-PERMIT",
    salesChannels: ["online", "retail", "b2b"],
    mandatory: true,
    introducedDate: "2023-05-23",
    enactedDate: "2023-05-23",
    effectiveDate: "2023-07-23",
    statusText: "In force",
    summary:
      "Japan METI enforces Foreign Exchange and Foreign Trade Act (FEFTA) export permits for 23+ semiconductor categories and catch-all end-use controls.",
    nextAction: "Obtain METI FEFTA export/re-export authorization and end-use declaration.",
    sourceTitle: "Japan METI · Security Export Control (FEFTA)",
    sourceUrl: "https://www.meti.go.jp/policy/anpo/englishpage.html",
    publisher: "METI Japan",
    quote:
      "Specified semiconductor items and technologies require METI permission under the Foreign Exchange and Foreign Trade Act.",
    perspective: "policy_owner",
    conceptTags: ["product_classification"],
    modelMatchRequired: true,
  },
  {
    id: "sg-stgc-semi",
    title: "Singapore Customs · Strategic Goods (Control) Act Transshipment Permit",
    kind: "regulation",
    jurisdictionId: "sg",
    jurisdictionName: "Singapore",
    jurisdictionLevel: "country",
    parentJurisdictionId: null,
    reviewedChecklist: true,
    appliesToProductTypes: ["semiconductor"],
    requiredStandardCode: "SG-STGC-PERMIT",
    salesChannels: ["online", "retail", "b2b"],
    mandatory: true,
    introducedDate: "2022-01-01",
    enactedDate: "2022-01-01",
    effectiveDate: "2022-01-01",
    statusText: "In force",
    summary:
      "Singapore requires a Strategic Goods Control (STGC) permit for export, transshipment, or transit of controlled high-performance integrated circuits and encryption chips.",
    nextAction: "File TradeNet Strategic Goods permit and confirm end-user compliance.",
    sourceTitle: "Singapore Customs · Strategic Goods Control",
    sourceUrl:
      "https://www.customs.gov.sg/permits-and-licences/trade-controls-and-prohibitions/strategic-goods-control/strategic-goods-control-overview/",
    publisher: "Singapore Customs",
    quote:
      "Any export, transshipment, or transit of listed strategic semiconductor goods requires a valid Strategic Goods permit.",
    perspective: "policy_owner",
    conceptTags: ["product_classification"],
    modelMatchRequired: true,
  },
  {
    id: "ae-eocn-bis-semi",
    title: "UAE EOCN & U.S. BIS Country-Group · Advanced AI Chip & Strategic Import Authorization",
    kind: "regulation",
    jurisdictionId: "ae",
    jurisdictionName: "United Arab Emirates",
    jurisdictionLevel: "country",
    parentJurisdictionId: null,
    reviewedChecklist: true,
    appliesToProductTypes: ["semiconductor"],
    requiredStandardCode: "UAE-EOCN-BIS-LICENSE",
    salesChannels: ["online", "retail", "b2b"],
    mandatory: true,
    introducedDate: "2023-10-17",
    enactedDate: "2023-10-17",
    effectiveDate: "2023-11-17",
    statusText: "In force (dual UAE + U.S. BIS licensing)",
    summary:
      "High-performance AI accelerators and advanced chips entering the UAE require both UAE Executive Office for Control & Non-Proliferation (EOCN) import clearance and U.S. BIS D:5/regional export authorization.",
    nextAction: "Attach approved UAE EOCN strategic import permit and U.S. BIS validated license.",
    sourceTitle: "UAE EOCN & U.S. BIS · Regional Advanced Computing Controls",
    sourceUrl: "https://www.uaeiec.gov.ae/",
    publisher: "UAE EOCN / U.S. BIS",
    quote:
      "Shipments of advanced compute semiconductors to covered Middle East destinations require verified BIS authorization and national strategic goods clearance.",
    perspective: "policy_owner",
    conceptTags: ["product_classification"],
    modelMatchRequired: true,
  },
  {
    id: "sa-cst-bis-semi",
    title: "Saudi Arabia CST / ZATCA & U.S. BIS · Advanced AI Chip Authorization",
    kind: "regulation",
    jurisdictionId: "sa",
    jurisdictionName: "Saudi Arabia",
    jurisdictionLevel: "country",
    parentJurisdictionId: null,
    reviewedChecklist: true,
    appliesToProductTypes: ["semiconductor"],
    requiredStandardCode: "SA-CST-BIS-LICENSE",
    salesChannels: ["online", "retail", "b2b"],
    mandatory: true,
    introducedDate: "2023-10-17",
    enactedDate: "2023-10-17",
    effectiveDate: "2023-11-17",
    statusText: "In force (dual Saudi + U.S. BIS licensing)",
    summary:
      "High-performance compute semiconductors shipped to Saudi Arabia require Saudi CST/ZATCA import clearance alongside U.S. BIS licensing and data-center end-use assurances.",
    nextAction: "Attach U.S. BIS export authorization and Saudi CST/ZATCA clearance for this chip model.",
    sourceTitle: "Saudi CST / ZATCA & U.S. BIS · Advanced Semiconductor Controls",
    sourceUrl: "https://www.cst.gov.sa/",
    publisher: "Saudi CST / U.S. BIS",
    quote:
      "Controlled high-performance semiconductors imported into Saudi Arabia require BIS licensing and national telecom/customs authorization.",
    perspective: "policy_owner",
    conceptTags: ["product_classification"],
    modelMatchRequired: true,
  },
  // --- Global Manufacturing, Trade & Multi-Industry Hub Coverage (VN, IN, MX, MY, UK, CA) ---
  {
    id: "vn-stameq-cr-mark",
    title: "Vietnam STAMEQ / MOST · CR Conformity Mark & National Technical Regulations (QCVN)",
    kind: "active_law",
    jurisdictionId: "vn",
    jurisdictionName: "Vietnam",
    jurisdictionLevel: "country",
    parentJurisdictionId: null,
    reviewedChecklist: true,
    appliesToProductTypes: ["custom", "ebike", "replacement_battery", "charger", "semiconductor"],
    requiredStandardCode: "VN-QCVN-CR",
    salesChannels: ["online", "retail", "b2b"],
    mandatory: true,
    introducedDate: "2007-11-21",
    enactedDate: "2007-11-21",
    effectiveDate: "2008-07-01",
    statusText: "In force (Law on Product & Goods Quality)",
    summary:
      "Products in Vietnam's Group 2 regulated list (electrical equipment, machinery, power assemblies, industrial hardware) require QCVN conformity assessment and CR marking overseen by MOST / STAMEQ before domestic sale or customs release.",
    nextAction: "Verify Group 2 HS code applicability and secure STAMEQ CR conformity certificate where required.",
    sourceTitle: "Vietnam STAMEQ · National Technical Standards & Quality",
    sourceUrl: "https://tcvn.gov.vn/",
    publisher: "Directorate for Standards, Metrology and Quality of Vietnam (STAMEQ)",
    quote:
      "Group 2 products and goods potentially causing unsafety must declare conformity to applicable QCVN technical regulations and bear the CR mark.",
    perspective: "policy_owner",
    conceptTags: ["product_classification"],
    modelMatchRequired: false,
  },
  {
    id: "vn-customs-origin-decree31",
    title: "Vietnam Customs & MOIT · Rules of Origin (C/O Form D / EUR.1) & Transshipment Verification",
    kind: "regulation",
    jurisdictionId: "vn",
    jurisdictionName: "Vietnam",
    jurisdictionLevel: "country",
    parentJurisdictionId: null,
    reviewedChecklist: true,
    appliesToProductTypes: ["custom", "ebike", "replacement_battery", "charger", "semiconductor"],
    requiredStandardCode: "VN-CO-ORIGIN",
    salesChannels: ["online", "retail", "b2b"],
    mandatory: true,
    introducedDate: "2018-03-08",
    enactedDate: "2018-03-08",
    effectiveDate: "2018-03-08",
    statusText: "In force (Decree 31/2018/ND-CP)",
    summary:
      "Exports manufactured or assembled in Vietnam must document substantial transformation and local value content to qualify for Certificate of Origin under EVFTA, CPTPP, RCEP, or non-preferential U.S. customs origin rules.",
    nextAction: "Maintain supplier BOM origin affidavits and obtain MOIT Certificate of Origin before export shipment.",
    sourceTitle: "General Department of Vietnam Customs · Origin & Export Procedures",
    sourceUrl: "https://www.customs.gov.vn/",
    publisher: "General Department of Vietnam Customs / MOIT",
    quote:
      "Exported goods claiming Vietnamese origin must satisfy applicable tariff-shift or regional value content criteria under Decree 31/2018/ND-CP.",
    perspective: "policy_owner",
    conceptTags: ["product_classification"],
    modelMatchRequired: false,
  },
  {
    id: "vn-mic-ict-type-approval",
    title: "Vietnam MIC · Radio, Telecom & Smart Hardware Type Approval (QCVN / ICT Mark)",
    kind: "regulation",
    jurisdictionId: "vn",
    jurisdictionName: "Vietnam",
    jurisdictionLevel: "country",
    parentJurisdictionId: null,
    reviewedChecklist: true,
    appliesToProductTypes: ["custom", "semiconductor", "ebike"],
    requiredStandardCode: "VN-MIC-ICT",
    salesChannels: ["online", "retail", "b2b"],
    mandatory: true,
    introducedDate: "2020-05-14",
    enactedDate: "2020-05-14",
    effectiveDate: "2020-07-01",
    statusText: "In force (Circular 02/2024/TT-BTTTT)",
    summary:
      "Connected hardware, wireless modules, smart controllers, drones, and telecom-enabled machinery imported or sold in Vietnam require MIC type approval testing and ICT conformity declaration.",
    nextAction: "Submit RF/EMC lab test reports to VNTA / MIC and apply the ICT mark on compliant wireless devices.",
    sourceTitle: "Vietnam Ministry of Information and Communications (MIC)",
    sourceUrl: "https://mic.gov.vn/",
    publisher: "Vietnam Ministry of Information and Communications",
    quote:
      "Radio and information technology equipment listed under MIC circulars requires conformity certification and declaration prior to market circulation.",
    perspective: "policy_owner",
    conceptTags: ["product_classification"],
    modelMatchRequired: false,
  },
  {
    id: "vn-us-transshipment-audit-2026",
    title: "U.S.–Vietnam Origin Verification & Anti-Circumvention Audit Tightening",
    kind: "pending_bill",
    jurisdictionId: "vn",
    jurisdictionName: "Vietnam",
    jurisdictionLevel: "country",
    parentJurisdictionId: null,
    reviewedChecklist: true,
    appliesToProductTypes: ["custom", "ebike", "replacement_battery", "charger", "semiconductor"],
    requiredStandardCode: null,
    salesChannels: ["online", "retail", "b2b"],
    mandatory: false,
    introducedDate: "2025-11-10",
    enactedDate: null,
    effectiveDate: "2026-09-01",
    statusText: "Active enforcement & 2026–2027 audit expansion",
    summary:
      "Joint customs audits are scrutinizing final-assembly shipments leaving Vietnam with high Chinese sub-assembly content, requiring deeper factory-floor transformation records to avoid retroactive Section 301 or anti-circumvention duties.",
    nextAction: "Document local manufacturing steps, sub-assembly invoices, and value-added percentages for every Vietnam-assembled SKU.",
    sourceTitle: "U.S. CBP & Vietnam MOIT · Origin Compliance Guidance",
    sourceUrl: "https://www.cbp.gov/trade/priority-issues/trade-agreements",
    publisher: "U.S. CBP / Vietnam MOIT",
    quote:
      "Importers claiming non-Chinese country of origin for Vietnam-assembled hardware must substantiate substantial transformation beyond simple kitting.",
    perspective: "policy_owner",
    conceptTags: ["product_classification"],
    modelMatchRequired: false,
  },
  {
    id: "in-bis-crs-isi-safety",
    title: "India BIS · Compulsory Registration Scheme (CRS) & ISI Product Safety Standards",
    kind: "active_law",
    jurisdictionId: "in",
    jurisdictionName: "India",
    jurisdictionLevel: "country",
    parentJurisdictionId: null,
    reviewedChecklist: true,
    appliesToProductTypes: ["custom", "ebike", "replacement_battery", "charger", "semiconductor"],
    requiredStandardCode: "IN-BIS-CRS",
    salesChannels: ["online", "retail", "b2b"],
    mandatory: true,
    introducedDate: "2016-03-21",
    enactedDate: "2016-03-21",
    effectiveDate: "2017-10-12",
    statusText: "In force (BIS Act 2016 & QCOs)",
    summary:
      "Electronics, power supplies, batteries, motors, and covered industrial components imported into or sold in India must undergo BIS-recognized Indian lab testing and carry a valid BIS CRS or ISI registration mark.",
    nextAction: "Check applicable Indian Standard (IS) Quality Control Orders and obtain BIS registration before shipping to India.",
    sourceTitle: "Bureau of Indian Standards (BIS) · CRS & QCO Portal",
    sourceUrl: "https://www.bis.gov.in/",
    publisher: "Bureau of Indian Standards",
    quote:
      "No person shall manufacture, import, distribute, or sell goods notified under Compulsory Registration Orders without the Standard Mark under BIS.",
    perspective: "policy_owner",
    conceptTags: ["product_classification"],
    modelMatchRequired: false,
  },
  {
    id: "in-dgft-foreign-trade",
    title: "India DGFT · Foreign Trade Policy, IEC Registration & Customs Import Licensing",
    kind: "regulation",
    jurisdictionId: "in",
    jurisdictionName: "India",
    jurisdictionLevel: "country",
    parentJurisdictionId: null,
    reviewedChecklist: true,
    appliesToProductTypes: ["custom", "ebike", "replacement_battery", "charger", "semiconductor"],
    requiredStandardCode: "IN-DGFT-IEC",
    salesChannels: ["online", "retail", "b2b"],
    mandatory: true,
    introducedDate: "2023-03-31",
    enactedDate: "2023-03-31",
    effectiveDate: "2023-04-01",
    statusText: "In force (Foreign Trade Policy 2023)",
    summary:
      "Commercial importers bringing machinery, industrial electronics, or sub-assemblies into India require an active Importer-Exporter Code (IEC), accurate HSN tariff classification, and restricted-item import authorizations where applicable.",
    nextAction: "Verify HSN duty rate, check DGFT restricted-item notifications, and file clearance through ICEGATE with an active IEC.",
    sourceTitle: "Directorate General of Foreign Trade (DGFT) · India",
    sourceUrl: "https://www.dgft.gov.in/",
    publisher: "Directorate General of Foreign Trade, India",
    quote:
      "Every commercial import or export consignment into India requires an active IEC and compliance with ITC (HS) import policy conditions.",
    perspective: "policy_owner",
    conceptTags: ["product_classification"],
    modelMatchRequired: false,
  },
  {
    id: "in-machinery-cmvr-fmtti",
    title: "India CMVR & FMTTI · Agricultural & Powered Industrial Machinery Type Approval",
    kind: "regulation",
    jurisdictionId: "in",
    jurisdictionName: "India",
    jurisdictionLevel: "country",
    parentJurisdictionId: null,
    reviewedChecklist: true,
    appliesToProductTypes: ["custom"],
    requiredStandardCode: "IN-FMTTI-CMVR",
    salesChannels: ["online", "retail", "b2b"],
    mandatory: true,
    introducedDate: "2021-06-15",
    enactedDate: "2021-06-15",
    effectiveDate: "2022-01-01",
    statusText: "In force (MoA&FW / CMVR standards)",
    summary:
      "Mechanized agricultural equipment, autonomous field machinery, and subsidy-eligible farm hardware in India require FMTTI / state testing and CMVR safety or TREM emissions compliance for commercial deployment.",
    nextAction: "Schedule FMTTI or ARAI machine test report and verify DGCA certification if unmanned aerial sprayers/drones are included.",
    sourceTitle: "Ministry of Agriculture & Farmers Welfare · Farm Mechanization",
    sourceUrl: "https://agricoop.gov.in/",
    publisher: "Ministry of Agriculture & Farmers Welfare, India",
    quote:
      "Agricultural machinery deployed under commercial or subsidized Indian programs requires accredited testing and safety approval.",
    perspective: "policy_owner",
    conceptTags: ["product_classification"],
    modelMatchRequired: false,
  },
  {
    id: "in-qco-epr-expansion-2026",
    title: "India Quality Control Orders (QCOs) & Electronics / Machinery EPR Expansion",
    kind: "pending_bill",
    jurisdictionId: "in",
    jurisdictionName: "India",
    jurisdictionLevel: "country",
    parentJurisdictionId: null,
    reviewedChecklist: true,
    appliesToProductTypes: ["custom", "ebike", "replacement_battery", "charger", "semiconductor"],
    requiredStandardCode: null,
    salesChannels: ["online", "retail", "b2b"],
    mandatory: false,
    introducedDate: "2025-09-01",
    enactedDate: null,
    effectiveDate: "2026-10-01",
    statusText: "Phased 2026–2027 QCO enforcement",
    summary:
      "India's DPIIT and Ministry of Heavy Industries are phasing in broader mandatory BIS Quality Control Orders for industrial machinery, electrical sub-assemblies, and extended producer responsibility (EPR) recycling quotas.",
    nextAction: "Track DPIIT QCO effective dates for your component HS codes and register on the CPCB EPR portal if selling packaged electronics or batteries.",
    sourceTitle: "India DPIIT & CPCB · Quality Control Orders & EPR",
    sourceUrl: "https://dpiit.gov.in/",
    publisher: "DPIIT / CPCB India",
    quote:
      "Additional machinery and electrical component categories are scheduled for mandatory BIS conformity certification across 2026–2027.",
    perspective: "policy_owner",
    conceptTags: ["product_classification"],
    modelMatchRequired: false,
  },
  {
    id: "mx-nom-safety-standards",
    title: "Mexico NOM · Mandatory Product Safety & Commercial Labeling (NOM-001 / NOM-003 / NOM-024)",
    kind: "active_law",
    jurisdictionId: "mx",
    jurisdictionName: "Mexico",
    jurisdictionLevel: "country",
    parentJurisdictionId: null,
    reviewedChecklist: true,
    appliesToProductTypes: ["custom", "ebike", "replacement_battery", "charger", "semiconductor"],
    requiredStandardCode: "MX-NOM",
    salesChannels: ["online", "retail", "b2b"],
    mandatory: true,
    introducedDate: "2020-07-01",
    enactedDate: "2020-07-01",
    effectiveDate: "2020-10-01",
    statusText: "In force (Law on Quality Infrastructure)",
    summary:
      "Electrical, electronic, and mechanical products entering Mexico for domestic commerce must hold accredited NOM safety certification and Spanish-language commercial labeling (NOM-024) prior to customs release.",
    nextAction: "Obtain NOM certificate from an accredited Mexican certification body (NYCE / ANCE) or confirm IMMEX temporary-import exemption for export-only manufacturing.",
    sourceTitle: "Secretaría de Economía · Official Mexican Standards (NOM)",
    sourceUrl: "https://www.gob.mx/se",
    publisher: "Secretaría de Economía, Mexico",
    quote:
      "Goods subject to Official Mexican Standards must demonstrate conformity at Mexican customs before domestic commercialization.",
    perspective: "policy_owner",
    conceptTags: ["product_classification"],
    modelMatchRequired: false,
  },
  {
    id: "mx-usmca-origin-rvc",
    title: "Mexico / North America · USMCA Rules of Origin & Regional Value Content (RVC)",
    kind: "active_law",
    jurisdictionId: "mx",
    jurisdictionName: "Mexico",
    jurisdictionLevel: "country",
    parentJurisdictionId: null,
    reviewedChecklist: true,
    appliesToProductTypes: ["custom", "ebike", "replacement_battery", "charger", "semiconductor"],
    requiredStandardCode: "USMCA-ORIGIN",
    salesChannels: ["online", "retail", "b2b"],
    mandatory: true,
    introducedDate: "2020-01-29",
    enactedDate: "2020-01-29",
    effectiveDate: "2020-07-01",
    statusText: "In force (USMCA / T-MEC)",
    summary:
      "Products assembled in Mexico can enter the U.S. and Canada duty-free (~0–4%) only if they meet USMCA tariff-shift or Regional Value Content thresholds with signed Certificates of Origin.",
    nextAction: "Calculate Regional Value Content on your BOM and issue a USMCA Certificate of Origin covering all qualifying shipments.",
    sourceTitle: "USTR · USMCA Agreement & Rules of Origin",
    sourceUrl: "https://ustr.gov/trade-agreements/free-trade-agreements/united-states-mexico-canada-agreement",
    publisher: "Office of the United States Trade Representative",
    quote:
      "Preferential USMCA tariff treatment requires verifiable proof that finished goods satisfy product-specific origin and regional value content rules.",
    perspective: "policy_owner",
    conceptTags: ["product_classification"],
    modelMatchRequired: false,
  },
  {
    id: "mx-immex-export-program",
    title: "Mexico IMMEX · Temporary Duty-Deferred Import & Export Manufacturing Regime",
    kind: "regulation",
    jurisdictionId: "mx",
    jurisdictionName: "Mexico",
    jurisdictionLevel: "country",
    parentJurisdictionId: null,
    reviewedChecklist: true,
    appliesToProductTypes: ["custom", "ebike", "replacement_battery", "charger", "semiconductor"],
    requiredStandardCode: "MX-IMMEX",
    salesChannels: ["online", "retail", "b2b"],
    mandatory: false,
    introducedDate: "2006-11-01",
    enactedDate: "2006-11-01",
    effectiveDate: "2006-11-13",
    statusText: "In force (Export manufacturing regime)",
    summary:
      "Allows certified Mexican factories and shelter manufacturers to import raw inputs and sub-assemblies free of Mexican VAT/tariffs for assembly and re-export, with strict Annex 24 inventory reconciliation.",
    nextAction: "Verify your Mexican contract manufacturer's active IMMEX & VAT certification and Annex 24 customs tracking.",
    sourceTitle: "Secretaría de Economía · IMMEX Program",
    sourceUrl: "https://www.gob.mx/se",
    publisher: "Secretaría de Economía, Mexico",
    quote:
      "IMMEX-authorized manufacturers may temporarily import inputs for transformation and export while maintaining electronic Annex 24 customs ledgers.",
    perspective: "policy_owner",
    conceptTags: ["product_classification"],
    modelMatchRequired: false,
  },
  {
    id: "mx-usmca-2026-review",
    title: "USMCA 2026 Joint Review & Stricter North American Content Proposals",
    kind: "pending_bill",
    jurisdictionId: "mx",
    jurisdictionName: "Mexico",
    jurisdictionLevel: "country",
    parentJurisdictionId: null,
    reviewedChecklist: true,
    appliesToProductTypes: ["custom", "ebike", "replacement_battery", "charger", "semiconductor"],
    requiredStandardCode: null,
    salesChannels: ["online", "retail", "b2b"],
    mandatory: false,
    introducedDate: "2026-01-15",
    enactedDate: null,
    effectiveDate: "2026-07-01",
    statusText: "Scheduled July 2026 trilateral review",
    summary:
      "The mandatory 6-year USMCA review evaluates tighter rules-of-origin thresholds for electronics, EVs, batteries, and industrial machinery assembled in Mexico using non-North American sub-assemblies.",
    nextAction: "Stress-test BOM regional value content against higher North American sourcing thresholds ahead of 2026–2027 changes.",
    sourceTitle: "USTR · USMCA 2026 Joint Review",
    sourceUrl: "https://ustr.gov/trade-agreements/free-trade-agreements/united-states-mexico-canada-agreement",
    publisher: "USTR / Secretaría de Economía",
    quote:
      "The USMCA Parties shall conduct a joint review of the operation of the Agreement on its sixth anniversary in July 2026.",
    perspective: "policy_owner",
    conceptTags: ["product_classification"],
    modelMatchRequired: false,
  },
  {
    id: "my-sirim-st-safety",
    title: "Malaysia SIRIM QAS & Energy Commission (ST) · Product Safety & EMC Certification",
    kind: "active_law",
    jurisdictionId: "my",
    jurisdictionName: "Malaysia",
    jurisdictionLevel: "country",
    parentJurisdictionId: null,
    reviewedChecklist: true,
    appliesToProductTypes: ["custom", "ebike", "replacement_battery", "charger", "semiconductor"],
    requiredStandardCode: "MY-SIRIM-ST",
    salesChannels: ["online", "retail", "b2b"],
    mandatory: true,
    introducedDate: "2019-01-01",
    enactedDate: "2019-01-01",
    effectiveDate: "2019-01-01",
    statusText: "In force (Electricity Regulations / MCMC)",
    summary:
      "Electrical goods, power adapters, and wireless hardware sold or imported into Malaysia require SIRIM QAS / ST Certificate of Approval (CoA) and MCMC radio certification where applicable.",
    nextAction: "Obtain SIRIM QAS product certification and apply the SIRIM-ST label before clearing regulated goods for local sale.",
    sourceTitle: "SIRIM QAS International · Malaysia Product Certification",
    sourceUrl: "https://www.sirim-qas.com.my/",
    publisher: "SIRIM QAS International / Suruhanjaya Tenaga",
    quote:
      "Controlled electrical and communications equipment must carry SIRIM-ST or MCMC conformity approval prior to sale in Malaysia.",
    perspective: "policy_owner",
    conceptTags: ["product_classification"],
    modelMatchRequired: false,
  },
  {
    id: "my-sta-2010-export",
    title: "Malaysia Strategic Trade Act 2010 (MITI) · Export & Transshipment Permits",
    kind: "active_law",
    jurisdictionId: "my",
    jurisdictionName: "Malaysia",
    jurisdictionLevel: "country",
    parentJurisdictionId: null,
    reviewedChecklist: true,
    appliesToProductTypes: ["custom", "semiconductor"],
    requiredStandardCode: "MY-STA-2010",
    salesChannels: ["online", "retail", "b2b"],
    mandatory: true,
    introducedDate: "2010-06-10",
    enactedDate: "2010-06-10",
    effectiveDate: "2011-01-01",
    statusText: "In force (MITI Strategic Trade Secretariat)",
    summary:
      "Governs export, transshipment, and transit permits for semiconductors, advanced packaging, precision manufacturing gear, and dual-use industrial electronics routed through Penang and Malaysian ports.",
    nextAction: "Screen controlled HS/ECCN items against Malaysia's Strategic Items List and file MITI ePermit before export or transit.",
    sourceTitle: "MITI Malaysia · Strategic Trade Act 2010",
    sourceUrl: "https://www.miti.gov.my/",
    publisher: "Ministry of Investment, Trade and Industry (MITI), Malaysia",
    quote:
      "Export, transshipment, or brokering of listed strategic items from or through Malaysia requires a valid MITI Strategic Trade permit.",
    perspective: "policy_owner",
    conceptTags: ["product_classification"],
    modelMatchRequired: false,
  },
  {
    id: "my-customs-atiga-rcep",
    title: "Malaysia Royal Customs · ASEAN ATIGA & RCEP Preferential Origin Rules",
    kind: "regulation",
    jurisdictionId: "my",
    jurisdictionName: "Malaysia",
    jurisdictionLevel: "country",
    parentJurisdictionId: null,
    reviewedChecklist: true,
    appliesToProductTypes: ["custom", "ebike", "replacement_battery", "charger", "semiconductor"],
    requiredStandardCode: "MY-RCEP-ORIGIN",
    salesChannels: ["online", "retail", "b2b"],
    mandatory: false,
    introducedDate: "2022-03-18",
    enactedDate: "2022-03-18",
    effectiveDate: "2022-03-18",
    statusText: "In force (RCEP / ATIGA)",
    summary:
      "Enables reduced or zero regional duties for hardware assembled or tested in Malaysia when qualifying under ASEAN ATIGA (40% regional value content) or RCEP cumulative origin rules.",
    nextAction: "Document regional component sourcing and apply for MITI Preferential Certificate of Origin (PCO) for ASEAN/RCEP lanes.",
    sourceTitle: "Royal Malaysian Customs Department · Trade & Origin",
    sourceUrl: "https://www.customs.gov.my/",
    publisher: "Royal Malaysian Customs Department",
    quote:
      "Exporters claiming preferential ATIGA or RCEP tariffs must substantiate regional value content or change-in-tariff-classification rules.",
    perspective: "policy_owner",
    conceptTags: ["product_classification"],
    modelMatchRequired: false,
  },
  {
    id: "uk-ukca-ce-safety",
    title: "United Kingdom · UKCA / CE Product Safety & Electrical Equipment Regulations",
    kind: "active_law",
    jurisdictionId: "london",
    jurisdictionName: "London, UK",
    jurisdictionLevel: "country",
    parentJurisdictionId: null,
    reviewedChecklist: true,
    appliesToProductTypes: ["custom", "ebike", "replacement_battery", "charger", "semiconductor"],
    requiredStandardCode: "UK-UKCA-CE",
    salesChannels: ["online", "retail", "b2b"],
    mandatory: true,
    introducedDate: "2023-08-01",
    enactedDate: "2023-08-01",
    effectiveDate: "2024-01-01",
    statusText: "In force (Indefinite CE + UKCA recognition)",
    summary:
      "Manufactured products placed on the Great Britain market must comply with UK product safety, EMC, and machinery regulations (accepting both UKCA and CE conformity marks) with a traceable UK importer record.",
    nextAction: "Maintain UK/EU Declaration of Conformity, technical safety file, and UK importer address labeling.",
    sourceTitle: "GOV.UK · Using the UKCA and CE Marking",
    sourceUrl: "https://www.gov.uk/guidance/using-the-ukca-marking",
    publisher: "UK Department for Business and Trade",
    quote:
      "Businesses placing regulated goods on the Great Britain market must maintain conformity documentation under UKCA or recognized CE rules.",
    perspective: "policy_owner",
    conceptTags: ["product_classification"],
    modelMatchRequired: false,
  },
  {
    id: "uk-ecju-export-controls",
    title: "United Kingdom ECJU · Strategic & Dual-Use Export Control Licensing",
    kind: "regulation",
    jurisdictionId: "london",
    jurisdictionName: "London, UK",
    jurisdictionLevel: "country",
    parentJurisdictionId: null,
    reviewedChecklist: true,
    appliesToProductTypes: ["custom", "semiconductor"],
    requiredStandardCode: "UK-ECJU-DUALUSE",
    salesChannels: ["online", "retail", "b2b"],
    mandatory: true,
    introducedDate: "2021-01-01",
    enactedDate: "2021-01-01",
    effectiveDate: "2021-01-01",
    statusText: "In force (Export Control Order 2008 / Retained Dual-Use)",
    summary:
      "Controls export and technology transfer from the UK of advanced semiconductors, robotics, encrypted telecom hardware, and precision industrial systems.",
    nextAction: "Check the UK Strategic Export Control Lists via SPIRE / LITE before exporting dual-use technology.",
    sourceTitle: "GOV.UK · Export Control Joint Unit (ECJU)",
    sourceUrl: "https://www.gov.uk/government/organisations/export-control-joint-unit",
    publisher: "UK Export Control Joint Unit",
    quote:
      "Exporters of controlled dual-use goods, software, or technology from the UK must obtain an Open or Standard Individual Export Licence.",
    perspective: "policy_owner",
    conceptTags: ["product_classification"],
    modelMatchRequired: false,
  },
  {
    id: "ca-csa-ised-safety",
    title: "Canada · CSA Electrical Safety & ISED Wireless Equipment Certification",
    kind: "active_law",
    jurisdictionId: "toronto",
    jurisdictionName: "Toronto, Canada",
    jurisdictionLevel: "country",
    parentJurisdictionId: null,
    reviewedChecklist: true,
    appliesToProductTypes: ["custom", "ebike", "replacement_battery", "charger", "semiconductor"],
    requiredStandardCode: "CA-CSA-ISED",
    salesChannels: ["online", "retail", "b2b"],
    mandatory: true,
    introducedDate: "2019-01-01",
    enactedDate: "2019-01-01",
    effectiveDate: "2019-01-01",
    statusText: "In force (Canadian Electrical Code / ISED RSS)",
    summary:
      "Electrical and powered equipment sold in Canada requires SCC-accredited certification (CSA, cUL, or cETL), and wireless/RF hardware requires ISED certification and bilingual English/French compliance markings.",
    nextAction: "Confirm cUL / CSA safety listing and ISED radio certification prior to Canadian distribution.",
    sourceTitle: "Innovation, Science and Economic Development Canada (ISED)",
    sourceUrl: "https://ised-isde.canada.ca/",
    publisher: "ISED Canada / Standards Council of Canada",
    quote:
      "Electrical equipment connected to Canadian power and radio-frequency apparatus must hold accredited safety and ISED certification.",
    perspective: "policy_owner",
    conceptTags: ["product_classification"],
    modelMatchRequired: false,
  },
  {
    id: "ca-cbsa-carm-origin",
    title: "Canada CBSA · CARM Importer Portal & USMCA / CUSMA Customs Origin Rules",
    kind: "regulation",
    jurisdictionId: "toronto",
    jurisdictionName: "Toronto, Canada",
    jurisdictionLevel: "country",
    parentJurisdictionId: null,
    reviewedChecklist: true,
    appliesToProductTypes: ["custom", "ebike", "replacement_battery", "charger", "semiconductor"],
    requiredStandardCode: "CA-CBSA-CARM",
    salesChannels: ["online", "retail", "b2b"],
    mandatory: true,
    introducedDate: "2024-10-21",
    enactedDate: "2024-10-21",
    effectiveDate: "2024-10-21",
    statusText: "In force (CBSA CARM Release 3)",
    summary:
      "Commercial importers into Canada must register on the CBSA CARM Client Portal, post Release Prior to Payment financial security, and provide CUSMA / USMCA origin documentation for duty-free North American lanes.",
    nextAction: "Register business number on CBSA CARM portal and verify HS tariff codes and CUSMA origin certificates.",
    sourceTitle: "Canada Border Services Agency · CARM",
    sourceUrl: "https://www.cbsa-asfc.gc.ca/",
    publisher: "Canada Border Services Agency (CBSA)",
    quote:
      "All commercial importers into Canada must account for duties, taxes, and preferential origin claims through the CBSA CARM portal.",
    perspective: "policy_owner",
    conceptTags: ["product_classification"],
    modelMatchRequired: false,
  },
  {
    id: "eu-cbam-2023-956",
    title: "EU Carbon Border Adjustment Mechanism (CBAM · Regulation (EU) 2023/956)",
    kind: "active_law",
    jurisdictionId: "eu",
    jurisdictionName: "European Union",
    jurisdictionLevel: "supranational",
    parentJurisdictionId: null,
    reviewedChecklist: true,
    appliesToProductTypes: ["custom"],
    requiredStandardCode: null,
    salesChannels: ["online", "retail", "b2b"],
    mandatory: false,
    introducedDate: "2023-05-10",
    enactedDate: "2023-05-16",
    effectiveDate: "2023-10-01",
    statusText: "In force (Definitive CBAM regime begins Jan 2026)",
    summary:
      "Establishes the EU Carbon Border Adjustment Mechanism (CBAM) requiring importers of carbon-intensive goods (steel, aluminum, cement, fertilizers, electricity, hydrogen) to report embedded emissions and surrender CBAM certificates.",
    nextAction: "Collect verified supplier embedded-emissions data for covered steel, aluminum, and input materials.",
    sourceTitle: "EUR-Lex · Regulation (EU) 2023/956 (CBAM)",
    sourceUrl: "https://eur-lex.europa.eu/eli/reg/2023/956/oj",
    publisher: "European Union",
    quote:
      "Regulation (EU) 2023/956 establishes a carbon border adjustment mechanism to address greenhouse gas emissions embedded in imported goods.",
    perspective: "policy_owner",
    conceptTags: ["cbam_carbon", "sustainability_energy_epr"],
    modelMatchRequired: false,
  },
  {
    id: "eu-ai-act-2024-1689",
    title: "EU Artificial Intelligence Act (Regulation (EU) 2024/1689)",
    kind: "active_law",
    jurisdictionId: "eu",
    jurisdictionName: "European Union",
    jurisdictionLevel: "supranational",
    parentJurisdictionId: null,
    reviewedChecklist: true,
    appliesToProductTypes: ["custom", "semiconductor"],
    requiredStandardCode: "EU-AI-ACT",
    salesChannels: ["online", "retail", "b2b"],
    mandatory: true,
    introducedDate: "2021-04-21",
    enactedDate: "2024-06-13",
    effectiveDate: "2024-08-01",
    statusText: "In force (Phased compliance obligations 2025–2027)",
    summary:
      "Harmonized EU rules for placing artificial intelligence systems and AI-enabled products on the market, setting risk tiers, conformity assessments, transparency notices, and prohibited AI practices.",
    nextAction: "Classify embedded AI models or software against EU AI Act risk tiers before EU market placement.",
    sourceTitle: "EUR-Lex · Regulation (EU) 2024/1689 (EU AI Act)",
    sourceUrl: "https://eur-lex.europa.eu/eli/reg/2024/1689/oj",
    publisher: "European Union",
    quote:
      "Regulation (EU) 2024/1689 lays down harmonised rules on artificial intelligence across the European Union.",
    perspective: "policy_owner",
    conceptTags: ["ai_model", "cybersecurity_ai_privacy"],
    modelMatchRequired: false,
  },
  {
    id: "us-uflpa-forced-labor",
    title: "U.S. Uyghur Forced Labor Prevention Act (UFLPA · Public Law 117-78)",
    kind: "active_law",
    jurisdictionId: "us",
    jurisdictionName: "United States (Federal)",
    jurisdictionLevel: "country",
    parentJurisdictionId: null,
    reviewedChecklist: true,
    appliesToProductTypes: ["custom"],
    requiredStandardCode: null,
    salesChannels: ["online", "retail", "b2b"],
    mandatory: false,
    introducedDate: "2021-12-14",
    enactedDate: "2021-12-23",
    effectiveDate: "2022-06-21",
    statusText: "In force (DHS FLETF Entity List & CBP detention enforcement)",
    summary:
      "Establishes a rebuttable presumption banning U.S. imports of goods mined, produced, or manufactured wholly or in part in Xinjiang or by entities on the DHS UFLPA Entity List—covering solar polysilicon, cotton apparel, aluminum, batteries, and electronics inputs.",
    nextAction: "Screen sub-tier suppliers and raw material origins against the DHS UFLPA Entity List and keep traceability records.",
    sourceTitle: "DHS · UFLPA Entity List",
    sourceUrl: "https://www.dhs.gov/uflpa-entity-list",
    publisher: "U.S. Department of Homeland Security / CBP",
    quote:
      "Goods linked to the UFLPA Entity List are subject to a rebuttable presumption of prohibition under Section 307 of the Tariff Act.",
    perspective: "policy_owner",
    conceptTags: ["forced_labor_traceability", "labor_human_rights"],
    modelMatchRequired: false,
  },
  {
    id: "in-dgca-drone-rules-2021",
    title: "India DGCA · Drone Rules 2021 & Digital Sky Unmanned Aircraft Type Certification",
    kind: "active_law",
    jurisdictionId: "in",
    jurisdictionName: "India",
    jurisdictionLevel: "country",
    parentJurisdictionId: null,
    reviewedChecklist: true,
    appliesToProductTypes: ["custom"],
    requiredStandardCode: "IN-DGCA-UAS",
    salesChannels: ["online", "retail", "b2b"],
    mandatory: true,
    introducedDate: "2021-08-25",
    enactedDate: "2021-08-25",
    effectiveDate: "2021-08-25",
    statusText: "In force (DGCA Digital Sky / Drone (Amendment) Rules)",
    summary:
      "Governs unmanned aircraft systems (drones and agricultural sprayer drones) operated or sold in India, requiring DGCA Type Certification, Digital Sky registration (UIN), and adherence to DGFT import restrictions on foreign-built drones.",
    nextAction: "Confirm DGFT import eligibility and schedule DGCA Type Certification via the Digital Sky portal.",
    sourceTitle: "India DGCA · Digital Sky / Drone Rules 2021",
    sourceUrl: "https://www.dgca.gov.in/",
    publisher: "Directorate General of Civil Aviation (India)",
    quote:
      "No person shall operate an unmanned aircraft system in India unless it holds a valid Type Certificate and Unique Identification Number.",
    perspective: "policy_owner",
    conceptTags: ["drone_airspace", "type_approval"],
    modelMatchRequired: false,
  },
];

let perspectiveIdsCache: Record<string, string> = {};

async function ensurePerspectiveId(name: string): Promise<string | null> {
  if (perspectiveIdsCache[name]) return perspectiveIdsCache[name];
  const res = await octoClient.recordEpistemic({
    kind: "perspective",
    name,
    description: `Global Risk Classifier perspective: ${name}`,
  });
  const id = (res.data?.perspective as { id?: string } | undefined)?.id ?? null;
  if (id) perspectiveIdsCache[name] = id;
  return id;
}

export interface IngestResult {
  recordId: string;
  valid: boolean;
  ingested?: boolean;
  quarantineReason?: WapQuarantineReason | null;
  errors: string[];
  candidatesCreated: CandidateConceptProposal[];
  ragSynced: boolean;
  epistemicSynced: boolean;
  graphSynced: boolean;
  quorumMet?: boolean;
  failedStores?: Array<"graph" | "epistemic" | "rag">;
  contentHash?: string;
}

const ingestedContentHashes = new Set<string>();

export async function ingestRegulatoryRecord(
  record: RawRegulatoryRecord,
  options?: { fullText?: string; skipIfDuplicateHash?: boolean }
): Promise<IngestResult> {
  const validation = validateAgainstLivingOntology(record);
  if (!validation.valid) {
    return {
      recordId: record.id,
      valid: false,
      ingested: false,
      quarantineReason: null,
      errors: validation.errors,
      candidatesCreated: [],
      ragSynced: false,
      epistemicSynced: false,
      graphSynced: false,
      quorumMet: false,
      failedStores: [],
    };
  }

  const rawBody = (options?.fullText?.trim() || `${record.summary}\n${record.quote}`).trim();
  if (record.perspective !== "policy_owner" && record.perspective !== "legal_counsel") {
    const gate = evaluateWapGate(rawBody, record.title);
    if (!gate.accepted) {
      return {
        recordId: record.id,
        valid: false,
        ingested: false,
        quarantineReason: gate.quarantineReason,
        errors: [gate.quarantineReason ?? "quarantined"],
        candidatesCreated: [],
        ragSynced: false,
        epistemicSynced: false,
        graphSynced: false,
        quorumMet: false,
        failedStores: [],
      };
    }
  }

  const extracted = extractMultiDomainMetadata(rawBody, record.title);
  const fullPassage = extracted.cleanPassage;
  const contentHash = crypto
    .createHash("sha256")
    .update(`${record.jurisdictionId}|${record.sourceUrl}|${fullPassage.slice(0, 4000)}`)
    .digest("hex");

  if (options?.skipIfDuplicateHash && ingestedContentHashes.has(contentHash)) {
    return {
      recordId: record.id,
      valid: true,
      errors: [],
      candidatesCreated: [],
      ragSynced: true,
      epistemicSynced: true,
      graphSynced: true,
      contentHash,
    };
  }
  ingestedContentHashes.add(contentHash);

  const portalMatch =
    matchVerifiedOfficialUrl(record.sourceUrl).portal ??
    getVerifiedPortalForJurisdiction(record.jurisdictionId);
  const licenseTier = portalMatch?.licenseTier ?? "open_attribution";
  const attributionText =
    portalMatch?.attributionText ?? `Source: ${record.publisher} (${record.sourceUrl})`;

  // Stage any unseen Living Ontology concepts into review_queue without mutating v1.yaml
  for (const cand of validation.candidateConcepts) {
    await storage.saveReviewItem({
      id: cand.id,
      itemType: "ontology_candidate",
      jurisdictionId: cand.jurisdictionId,
      title: `Proposed ontology concept: ${cand.conceptName}`,
      payload: { ...cand },
      status: "pending",
      reviewerRole: null,
      decisionNote: null,
      createdAt: new Date().toISOString(),
      resolvedAt: null,
    });
    await storage.recordBiEvent({
      id: `bi-cand-${cand.id}-${Date.now()}`,
      eventType: "ontology_candidate",
      sessionId: null,
      jurisdictionId: cand.jurisdictionId,
      productId: null,
      outcome: "staged_for_review",
      metadata: { conceptName: cand.conceptName, proposedClass: cand.proposedClass },
      createdAt: new Date().toISOString(),
    });
  }

  // 1. Upsert into OctoDB Entity Graph (`default` namespace) + v2 Causal Graph Projector
  let graphSynced = false;
  try {
    await storage.upsertRegulatoryRecordInGraph(record);
    const silverDoc: SilverRegulatoryDocument = {
      docId: record.id,
      snapshotId: `snap-${contentHash.slice(0, 12)}`,
      contentHash,
      jurisdictionId: record.jurisdictionId,
      title: record.title,
      instrumentKind:
        record.kind === "active_law" ||
        record.kind === "regulation" ||
        record.kind === "pending_bill" ||
        record.kind === "safety_alert" ||
        record.kind === "agency_guidance"
          ? record.kind
          : extracted.inferredKind,
      perspective:
        record.perspective === "policy_owner" || record.perspective === "legal_counsel"
          ? record.perspective
          : "ai_research",
      modality: extracted.modality,
      scoreDomain: extracted.scoreDomain,
      productDomains: record.appliesToProductTypes,
      standardsExtracted: Array.from(
        new Set([
          ...(record.requiredStandardCode ? [record.requiredStandardCode] : []),
          ...extracted.standards,
        ])
      ),
      hsChapters: extracted.hsChapters,
      cleanMarkdown: fullPassage,
      verbatimQuote: record.quote,
      publisher: record.publisher,
      sourceUrl: record.sourceUrl,
      introducedDate: record.introducedDate ?? null,
      validFrom: record.effectiveDate ?? null,
      validTo: null,
      licenseTier,
      attributionText,
      ingestedAt: new Date().toISOString(),
      ragSyncedAt: null,
      graphSyncedAt: new Date().toISOString(),
    };
    const v2Batch = projectRegulatoryDocToGraph(silverDoc);
    let v2Ok = true;
    if (v2Batch.nodes.length > 0 || v2Batch.edges.length > 0) {
      const v2Res = await octoClient.upsertGraph(v2Batch.nodes, v2Batch.edges, "default");
      v2Ok = Boolean(v2Res?.ok);
    }
    graphSynced = v2Ok;
  } catch {
    graphSynced = false;
  }

  // 2. Record into OctoDB Bitemporal Epistemic Ledger
  let epistemicSynced = false;
  try {
    const perspectiveId = await ensurePerspectiveId(record.perspective);
    const entityRes = await octoClient.recordEpistemic({
      kind: "entity",
      name: record.jurisdictionName,
      entityType: "Jurisdiction",
      externalId: record.jurisdictionId,
    });
    const entityId = (entityRes.data?.entity as { id?: string } | undefined)?.id;

    const evRes = await octoClient.recordEpistemic({
      kind: "evidence",
      locator: record.sourceUrl,
      quote: record.quote,
    });
    const evidenceId = (evRes.data?.evidence as { id?: string } | undefined)?.id;

    const claimPayload: Record<string, unknown> = {
      kind: "claim",
      statement: `[${record.jurisdictionId}:${record.kind}] ${record.title} — ${record.summary}`,
    };
    if (entityId) claimPayload.entityId = entityId;
    if (record.effectiveDate) {
      claimPayload.validFrom = `${record.effectiveDate}T00:00:00Z`;
    }
    const claimRes = await octoClient.recordEpistemic(claimPayload);
    const claimId = (claimRes.data?.claim as { id?: string } | undefined)?.id;

    if (claimId && evidenceId) {
      await octoClient.recordEpistemic({
        kind: "claim_evidence",
        claimId,
        evidenceId,
        stance: "supports",
      });
    }
    if (claimId && perspectiveId) {
      await octoClient.recordEpistemic({
        kind: "belief",
        perspectiveId,
        claimId,
        stance: "believes",
        confidence: record.perspective === "policy_owner" ? 0.99 : 0.72,
      });
    }
    epistemicSynced = Boolean(claimId);
  } catch {
    epistemicSynced = false;
  }

  // 3. Full-text Hybrid RAG ingest (section-chunked up to 10,000 normalized chars)
  let ragSynced = false;
  try {
    const structuredChunks = chunkLegalDocumentForRag({
      title: record.title,
      text: fullPassage,
      jurisdictionName: record.jurisdictionName,
      scoreDomain: extracted.scoreDomain,
      modality: extracted.modality,
      kind: extracted.inferredKind,
      effectiveDate: record.effectiveDate ?? null,
      sourceUrl: record.sourceUrl,
    });
    const ragText = [
      ...structuredChunks,
      `Standards: ${extracted.standards.join(", ") || record.requiredStandardCode || "general"}`,
      `Source: ${record.sourceUrl}`,
      `Attribution: ${attributionText}`,
    ]
      .filter(Boolean)
      .join("\n\n")
      .slice(0, 10_000);

    const ragRes = await octoClient.ingestRagDocument({
      externalId: record.id,
      title: record.title,
      text: ragText,
      metadata: {
        jurisdictionId: record.jurisdictionId,
        kind: extracted.inferredKind,
        perspective: record.perspective,
        scoreDomain: extracted.scoreDomain,
        modality: extracted.modality,
        effectiveDate: record.effectiveDate ?? null,
        standards: extracted.standards,
        hsChapters: extracted.hsChapters,
        licenseTier,
        attributionText,
        contentHash,
        sourceUrl: record.sourceUrl,
      },
    });
    ragSynced = ragRes.ok;
  } catch {
    ragSynced = false;
  }

  const failedStores: Array<"graph" | "epistemic" | "rag"> = [];
  if (!graphSynced) failedStores.push("graph");
  if (!epistemicSynced) failedStores.push("epistemic");
  if (!ragSynced) failedStores.push("rag");
  const quorumMet = failedStores.length === 0;

  return {
    recordId: record.id,
    valid: true,
    ingested: quorumMet,
    quarantineReason: null,
    errors: [],
    candidatesCreated: validation.candidateConcepts,
    ragSynced,
    epistemicSynced,
    graphSynced,
    quorumMet,
    failedStores,
    contentHash,
  };
}

/**
 * Non-blocking post-response write-back helper for Speed-2 live verified portal discoveries.
 * Enforces WAP quality gate before writing to Graph + RAG + Epistemic Ledger (`ai_research` only).
 */
export async function ingestLiveDiscoveryAsync(params: {
  title: string;
  url: string;
  fullText: string;
  jurisdictionId: string;
  jurisdictionName: string;
  publisher: string;
  productType?: RawRegulatoryRecord["appliesToProductTypes"][number];
}): Promise<IngestResult | null> {
  const urlCheck = matchVerifiedOfficialUrl(params.url);
  if (!urlCheck.verified) return null;

  const gate = evaluateWapGate(params.fullText, params.title);
  if (!gate.accepted) {
    return {
      recordId: "",
      valid: false,
      ingested: false,
      quarantineReason: gate.quarantineReason,
      errors: [gate.quarantineReason ?? "quarantined"],
      candidatesCreated: [],
      ragSynced: false,
      epistemicSynced: false,
      graphSynced: false,
      quorumMet: false,
      failedStores: [],
    };
  }

  const extracted = extractMultiDomainMetadata(params.fullText, params.title);
  const hashPrefix = crypto
    .createHash("sha256")
    .update(`${params.jurisdictionId}|${params.url}`)
    .digest("hex")
    .slice(0, 12);

  const kind: RawRegulatoryRecord["kind"] =
    extracted.inferredKind === "active_law" ||
    extracted.inferredKind === "regulation" ||
    extracted.inferredKind === "pending_bill" ||
    extracted.inferredKind === "safety_alert"
      ? extracted.inferredKind
      : "agency_guidance";

  const rec: RawRegulatoryRecord = {
    id: `live-${params.jurisdictionId}-${hashPrefix}`,
    title: params.title.slice(0, 180),
    kind,
    jurisdictionId: params.jurisdictionId,
    jurisdictionName: params.jurisdictionName,
    jurisdictionLevel: params.jurisdictionId === "eu" ? "supranational" : "country",
    parentJurisdictionId: urlCheck.portal?.parentId ?? null,
    reviewedChecklist: false,
    appliesToProductTypes: [params.productType ?? "custom"],
    requiredStandardCode: extracted.standards[0] ?? null,
    salesChannels: ["online", "retail", "b2b"],
    mandatory: false,
    effectiveDate: null,
    statusText: "Live verified-portal discovery (ai_research — advisory)",
    summary: extracted.cleanPassage.slice(0, 480),
    nextAction: "Verify primary government citation before relying on live discovery in production.",
    sourceTitle: params.title.slice(0, 140),
    sourceUrl: params.url,
    publisher: params.publisher,
    quote: extracted.cleanPassage.slice(0, 320),
    perspective: "ai_research",
    conceptTags: extracted.conceptTags,
  };

  return ingestRegulatoryRecord(rec, {
    fullText: extracted.cleanPassage,
    skipIfDuplicateHash: true,
  });
}

export async function runSeed(): Promise<void> {
  const mode = await storage.init();
  console.log(`OctoDB storage mode: ${mode}`);

  let okCount = 0;
  for (const record of SEED_REGULATORY_RECORDS) {
    let res = await ingestRegulatoryRecord(record);
    if (!res.graphSynced) {
      // Single retry on transient upstream rate-limit/timeout
      await new Promise((r) => setTimeout(r, 400));
      res = await ingestRegulatoryRecord(record);
    }
    if (res.valid && res.graphSynced) okCount += 1;
    console.log(
      `Seeded ${record.id}: graph=${res.graphSynced} epistemic=${res.epistemicSynced} rag=${res.ragSynced}`
    );
  }

  // Link NYC <-> NYS regulatory relationship in graph
  await octoClient.upsertGraph(
    [],
    [
      {
        type: "PART_OF",
        fromType: "Jurisdiction",
        fromKey: "buffalo",
        toType: "Jurisdiction",
        toKey: "nys",
      },
      {
        type: "PART_OF",
        fromType: "Jurisdiction",
        fromKey: "nyc",
        toType: "Jurisdiction",
        toKey: "nys",
      },
      {
        type: "PART_OF",
        fromType: "Jurisdiction",
        fromKey: "nys",
        toType: "Jurisdiction",
        toKey: "us",
      },
      {
        type: "PART_OF",
        fromType: "Jurisdiction",
        fromKey: "nj",
        toType: "Jurisdiction",
        toKey: "us",
      },
      {
        type: "PART_OF",
        fromType: "Jurisdiction",
        fromKey: "ca",
        toType: "Jurisdiction",
        toKey: "us",
      },
      {
        type: "PART_OF",
        fromType: "Jurisdiction",
        fromKey: "tx",
        toType: "Jurisdiction",
        toKey: "us",
      },
      {
        type: "PART_OF",
        fromType: "Jurisdiction",
        fromKey: "de",
        toType: "Jurisdiction",
        toKey: "eu",
      },
      {
        type: "PART_OF",
        fromType: "Jurisdiction",
        fromKey: "fr",
        toType: "Jurisdiction",
        toKey: "eu",
      },
      {
        type: "PART_OF",
        fromType: "Jurisdiction",
        fromKey: "nl",
        toType: "Jurisdiction",
        toKey: "eu",
      },
    ],
    "default"
  );

  // Project epistemic ledger into reserved `ledger` graph namespace
  const proj = await octoClient.projectLedgerGraph();
  console.log("Ledger graph projection:", proj.ok ? "ok" : "skipped");
  console.log(`Completed seed: ${okCount}/${SEED_REGULATORY_RECORDS.length} records active.`);
}

// Allow running directly via `npm run seed`
const isMain = process.argv[1]?.endsWith("seedPipeline.ts");
if (isMain) {
  runSeed()
    .then(() => process.exit(0))
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
}
