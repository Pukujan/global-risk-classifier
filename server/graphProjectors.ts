/**
 * ArcadeDB Causal Graph Projectors & Living Graph v2 Node/Edge Specification
 *
 * Maps DuckLake Silver records (`SilverRegulatoryDocument`, `SilverSanctionedEntity`,
 * `SilverGeopoliticalEvent`, `SilverTariffRate`) into typed vertices and causal edges
 * inside OctoDB's ArcadeDB `default` namespace—powering multi-hop `whatAffectsWhat`
 * propagation without mutating `ontology/v1.yaml`.
 */

import type {
  SilverGeopoliticalEvent,
  SilverRegulatoryDocument,
  SilverSanctionedEntity,
  SilverTariffRate,
} from "./dataModel.js";
import { JURISDICTION_ATLAS, resolveJurisdictionChain } from "./catalog.js";

export const GRAPH_V2_VERTEX_TYPES = [
  "Jurisdiction",
  "Product",
  "Component",
  "RawMaterial",
  "CertificationStandard",
  "LegalInstrument",
  "ComplianceRequirement",
  "TariffRule",
  "MaritimeOrTradeCorridor",
  "EntityCounterparty",
  "GeopoliticalEvent",
  "VentureOrCapitalDeal",
  "SoftwareOrAiSystem",
  "EvidenceSource",
  "CandidateConcept",
] as const;

export const GRAPH_V2_EDGE_RELATIONS = {
  PART_OF: { domain: "Jurisdiction", range: "Jurisdiction" },
  CONTAINS_COMPONENT: { domain: "Product", range: "Component" },
  REQUIRES_RAW_MATERIAL: { domain: "Component", range: "RawMaterial" },
  SOURCED_FROM: { domain: "Component", range: "Jurisdiction" },
  MANUFACTURED_BY: { domain: "Component", range: "EntityCounterparty" },
  OWNED_BY: { domain: "EntityCounterparty", range: "EntityCounterparty" },
  ROUTED_VIA: { domain: "Product", range: "MaritimeOrTradeCorridor" },
  AFFECTS_CORRIDOR: {
    domain: "GeopoliticalEvent",
    range: "MaritimeOrTradeCorridor",
  },
  AFFECTS_JURISDICTION: { domain: "GeopoliticalEvent", range: "Jurisdiction" },
  GOVERNED_BY_TARIFF: { domain: "Product", range: "TariffRule" },
  FINANCED_BY: {
    domain: "VentureOrCapitalDeal",
    range: "EntityCounterparty",
  },
  EMBEDS_AI_OR_SOFTWARE: {
    domain: "Product",
    range: "SoftwareOrAiSystem",
  },
  REQUIRES_STANDARD: {
    domain: "LegalInstrument",
    range: "CertificationStandard",
  },
  APPLIES_TO: { domain: "LegalInstrument", range: "Jurisdiction" },
  SUPERSEDES: { domain: "LegalInstrument", range: "LegalInstrument" },
  PROPOSES_AMENDMENT_TO: {
    domain: "LegalInstrument",
    range: "LegalInstrument",
  },
  SUPPORTED_BY: {
    domain: "ComplianceRequirement",
    range: "EvidenceSource",
  },
} as const;

export interface GraphUpsertBatch {
  nodes: Array<{
    type: string;
    key: string;
    properties: Record<string, unknown>;
  }>;
  edges: Array<{
    type: string;
    fromType: string;
    fromKey: string;
    toType: string;
    toKey: string;
    properties?: Record<string, unknown>;
  }>;
}

export function projectRegulatoryDocToGraph(
  doc: SilverRegulatoryDocument
): GraphUpsertBatch {
  const nodes: GraphUpsertBatch["nodes"] = [
    {
      type: "LegalInstrument",
      key: doc.docId,
      properties: {
        title: doc.title,
        kind: doc.instrumentKind,
        jurisdictionId: doc.jurisdictionId,
        scoreDomain: doc.scoreDomain,
        modality: doc.modality,
        perspective: doc.perspective,
        introducedDate: doc.introducedDate ?? "",
        effectiveDate: doc.validFrom ?? "",
        validTo: doc.validTo ?? "",
        summary: doc.cleanMarkdown.slice(0, 500),
        quote: doc.verbatimQuote,
        publisher: doc.publisher,
        sourceUrl: doc.sourceUrl,
        licenseTier: doc.licenseTier,
        attributionText: doc.attributionText,
        contentHash: doc.contentHash,
      },
    },
  ];

  const edges: GraphUpsertBatch["edges"] = [
    {
      type: "APPLIES_TO",
      fromType: "LegalInstrument",
      fromKey: doc.docId,
      toType: "Jurisdiction",
      toKey: doc.jurisdictionId,
    },
  ];

  // Reinforce Place-Tree inheritance (City -> State -> Country -> Trade Bloc)
  const placeChain = resolveJurisdictionChain(doc.jurisdictionId);
  for (let i = 0; i < placeChain.length - 1; i += 1) {
    edges.push({
      type: "PART_OF",
      fromType: "Jurisdiction",
      fromKey: placeChain[i],
      toType: "Jurisdiction",
      toKey: placeChain[i + 1],
    });
  }

  for (const stdCode of doc.standardsExtracted) {
    nodes.push({
      type: "CertificationStandard",
      key: stdCode,
      properties: {
        code: stdCode,
        scoreDomain: doc.scoreDomain,
        modality: doc.modality,
      },
    });
    edges.push({
      type: "REQUIRES_STANDARD",
      fromType: "LegalInstrument",
      fromKey: doc.docId,
      toType: "CertificationStandard",
      toKey: stdCode,
    });
  }

  return { nodes, edges };
}

export function projectSanctionedEntityToGraph(
  entity: SilverSanctionedEntity
): GraphUpsertBatch {
  const nodes: GraphUpsertBatch["nodes"] = [
    {
      type: "EntityCounterparty",
      key: entity.entityId,
      properties: {
        canonicalName: entity.canonicalName,
        normalizedTokens: entity.normalizedTokens,
        entityKind: entity.entityKind,
        countryCode: entity.countryCode ?? "",
        listProgram: entity.listProgram,
        restrictionEffect: entity.restrictionEffect,
        ownershipStakePct: entity.ownershipStakePct ?? 0,
        sourceUrl: entity.sourceUrl,
        licenseTier: entity.licenseTier,
        attributionText: entity.attributionText,
        validFrom: entity.validFrom,
      },
    },
  ];

  const edges: GraphUpsertBatch["edges"] = [];
  if (entity.parentEntityId) {
    edges.push({
      type: "OWNED_BY",
      fromType: "EntityCounterparty",
      fromKey: entity.entityId,
      toType: "EntityCounterparty",
      toKey: entity.parentEntityId,
      properties: {
        ownershipStakePct: entity.ownershipStakePct ?? 0,
      },
    });
  }

  return { nodes, edges };
}

export function projectCorridorEventToGraph(
  ev: SilverGeopoliticalEvent
): GraphUpsertBatch {
  const nodes: GraphUpsertBatch["nodes"] = [
    {
      type: "GeopoliticalEvent",
      key: ev.eventId,
      properties: {
        eventId: ev.eventId,
        provider: ev.provider,
        occurredAt: ev.occurredAt,
        expiresAt: ev.expiresAt ?? "",
        corridorId: ev.corridorId ?? "",
        jurisdictionId: ev.jurisdictionId ?? "",
        actorPrimary: ev.actorPrimary ?? "",
        actorTarget: ev.actorTarget ?? "",
        eventCategory: ev.eventCategory,
        verifiedTier: ev.verifiedTier,
        severityScore: ev.severityScore,
        toneScore: ev.toneScore ?? null,
        transitDeltaPct: ev.transitDeltaPct ?? null,
        licenseTier: ev.licenseTier,
        attributionText: ev.attributionText,
        sourceUrl: ev.sourceUrl ?? "",
        ingestedAt: ev.ingestedAt,
      },
    },
  ];

  const edges: GraphUpsertBatch["edges"] = [];
  if (ev.corridorId) {
    nodes.push({
      type: "MaritimeOrTradeCorridor",
      key: ev.corridorId,
      properties: {
        id: ev.corridorId,
        name: ev.corridorId.replace(/_/g, " "),
      },
    });
    edges.push({
      type: "AFFECTS_CORRIDOR",
      fromType: "GeopoliticalEvent",
      fromKey: ev.eventId,
      toType: "MaritimeOrTradeCorridor",
      toKey: ev.corridorId,
    });
  }
  if (ev.jurisdictionId) {
    edges.push({
      type: "AFFECTS_JURISDICTION",
      fromType: "GeopoliticalEvent",
      fromKey: ev.eventId,
      toType: "Jurisdiction",
      toKey: ev.jurisdictionId,
    });
  }

  return { nodes, edges };
}

export function projectJurisdictionHierarchyToGraph(): GraphUpsertBatch {
  const nodes: GraphUpsertBatch["nodes"] = [];
  const edges: GraphUpsertBatch["edges"] = [];
  const seenNodes = new Set<string>();
  const seenEdges = new Set<string>();

  const addNode = (key: string, props: Record<string, unknown>) => {
    const k = key.toLowerCase();
    if (seenNodes.has(k)) return;
    seenNodes.add(k);
    nodes.push({ type: "Jurisdiction", key: k, properties: props });
  };

  for (const j of JURISDICTION_ATLAS) {
    const id = j.id.toLowerCase();
    const rawParent = j.parentId?.toLowerCase() ?? null;
    const parentId = rawParent && !rawParent.endsWith("_unreviewed") ? rawParent : null;
    addNode(id, {
      name: j.name,
      level: j.level,
      code: j.code,
      parentId: parentId ?? "",
      reviewedChecklist: j.reviewedChecklist,
    });
    if (parentId) {
      if (parentId === "uk") {
        addNode("uk", {
          name: "United Kingdom",
          level: "country",
          code: "UK",
          parentId: "",
          reviewedChecklist: true,
        });
      } else if (parentId === "ca_country") {
        addNode("ca_country", {
          name: "Canada",
          level: "country",
          code: "CA",
          parentId: "",
          reviewedChecklist: true,
        });
      }
      const ek = `${id}->${parentId}`;
      if (!seenEdges.has(ek)) {
        seenEdges.add(ek);
        edges.push({
          type: "PART_OF",
          fromType: "Jurisdiction",
          fromKey: id,
          toType: "Jurisdiction",
          toKey: parentId,
        });
      }
    }
  }

  return { nodes, edges };
}

export function projectTariffRuleToGraph(
  rule: SilverTariffRate
): GraphUpsertBatch {
  const hs6Key = `hs6:${rule.hs6Code}`;
  return {
    nodes: [
      {
        type: "Component",
        key: hs6Key,
        properties: {
          hs6Code: rule.hs6Code,
          kind: "customs_commodity",
        },
      },
      {
        type: "TariffRule",
        key: rule.tariffId,
        properties: {
          hs6Code: rule.hs6Code,
          hs10Code: rule.hs10Code ?? "",
          originId: rule.originId,
          destinationId: rule.destinationId,
          dutyLayer: rule.dutyLayer,
          ratePct: rule.ratePct,
          ftaProgram: rule.ftaProgram ?? "",
          rvcThresholdPct: rule.rvcThresholdPct ?? 0,
          legalCitation: rule.legalCitation,
          sourceUrl: rule.sourceUrl,
          licenseTier: rule.licenseTier,
          validFrom: rule.validFrom,
        },
      },
    ],
    edges: [
      {
        type: "GOVERNED_BY_TARIFF",
        fromType: "Component",
        fromKey: hs6Key,
        toType: "TariffRule",
        toKey: rule.tariffId,
      },
      {
        type: "APPLIES_TO",
        fromType: "TariffRule",
        fromKey: rule.tariffId,
        toType: "Jurisdiction",
        toKey: rule.destinationId,
      },
    ],
  };
}
