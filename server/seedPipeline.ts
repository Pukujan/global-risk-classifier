import "dotenv/config";
import { octoClient } from "./octoClient.js";
import { storage } from "./storage.js";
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
  errors: string[];
  candidatesCreated: CandidateConceptProposal[];
  ragSynced: boolean;
  epistemicSynced: boolean;
  graphSynced: boolean;
}

export async function ingestRegulatoryRecord(
  record: RawRegulatoryRecord
): Promise<IngestResult> {
  const validation = validateAgainstLivingOntology(record);
  if (!validation.valid) {
    return {
      recordId: record.id,
      valid: false,
      errors: validation.errors,
      candidatesCreated: [],
      ragSynced: false,
      epistemicSynced: false,
      graphSynced: false,
    };
  }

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

  // 1. Upsert into OctoDB Entity Graph (`default` namespace)
  let graphSynced = false;
  try {
    await storage.upsertRegulatoryRecordInGraph(record);
    graphSynced = true;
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

  // 3. Best-effort Hybrid RAG ingest (falls back silently if embedding provider times out)
  let ragSynced = false;
  try {
    const ragRes = await octoClient.ingestRagDocument({
      externalId: record.id,
      title: record.title,
      text: `${record.title}\nJurisdiction: ${record.jurisdictionName}\nKind: ${record.kind}\nEffective: ${record.effectiveDate ?? "pending"}\n${record.summary}\nSource: ${record.sourceUrl}`,
      metadata: {
        jurisdictionId: record.jurisdictionId,
        kind: record.kind,
        perspective: record.perspective,
      },
    });
    ragSynced = ragRes.ok;
  } catch {
    ragSynced = false;
  }

  return {
    recordId: record.id,
    valid: true,
    errors: [],
    candidatesCreated: validation.candidateConcepts,
    ragSynced,
    epistemicSynced,
    graphSynced,
  };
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
