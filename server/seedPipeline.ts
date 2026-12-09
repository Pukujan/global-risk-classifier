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
    sourceTitle: "NYC Council Legistar · Int. 1189-2026",
    sourceUrl:
      "https://nyc.csv.legistar.com/LegislationDetail.aspx?GUID=4C899EDE-4218-4EB2-B5C5-91F3CA85D99F&ID=8320350",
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
    const res = await ingestRegulatoryRecord(record);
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
        fromKey: "de",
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
