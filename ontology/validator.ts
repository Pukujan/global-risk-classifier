import fs from "node:fs";
import path from "node:path";
import yaml from "js-yaml";

export interface OntologySchema {
  id: string;
  name: string;
  title: string;
  version: string;
  description: string;
  enums: Record<string, { permissible_values: string[] }>;
  classes: Record<string, { description?: string; attributes?: Record<string, unknown> }>;
  relations: Record<string, { domain: string; range: string }>;
}

export interface RawRegulatoryRecord {
  id: string;
  title: string;
  kind: string;
  jurisdictionId: string;
  jurisdictionName: string;
  jurisdictionLevel: string;
  parentJurisdictionId?: string | null;
  reviewedChecklist: boolean;
  appliesToProductTypes: string[];
  requiredStandardCode?: string | null;
  salesChannels?: string[];
  mandatory?: boolean;
  introducedDate?: string | null;
  enactedDate?: string | null;
  effectiveDate?: string | null;
  statusText?: string;
  supersedesInstrumentId?: string | null;
  summary: string;
  nextAction: string;
  sourceTitle: string;
  sourceUrl: string;
  publisher: string;
  quote: string;
  perspective: string;
  conceptTags?: string[];
  modelMatchRequired?: boolean;
  safetyAlertModelPattern?: string | null;
}

export interface CandidateConceptProposal {
  id: string;
  conceptName: string;
  proposedClass: string;
  description: string;
  sourceUrl: string;
  jurisdictionId: string;
  status: "pending_review";
}

export interface ValidationResult {
  valid: boolean;
  errors: string[];
  record: RawRegulatoryRecord;
  candidateConcepts: CandidateConceptProposal[];
}

let cachedSchema: OntologySchema | null = null;
let cachedRawYaml: string | null = null;

export function loadOntologySchema(customPath?: string): OntologySchema {
  if (cachedSchema && !customPath) return cachedSchema;
  const schemaPath =
    customPath ?? path.resolve(process.cwd(), "ontology/v1.yaml");
  const raw = fs.readFileSync(schemaPath, "utf8");
  const parsed = yaml.load(raw) as OntologySchema;
  if (!customPath) {
    cachedSchema = parsed;
    cachedRawYaml = raw;
  }
  return parsed;
}

export function getOntologyRawYaml(): string {
  if (cachedRawYaml) return cachedRawYaml;
  loadOntologySchema();
  return cachedRawYaml ?? "";
}

const CORE_KNOWN_CONCEPT_TAGS = new Set<string>([
  "battery_certification",
  "system_certification",
  "online_sale_restriction",
  "listing_disclosure",
  "product_classification",
  "safety_recall",
  "mandatory_marking",
  "battery_category",
  "second_use_battery",
  "refurbished_restriction",
]);

export function validateAgainstLivingOntology(
  record: RawRegulatoryRecord,
  schemaPath?: string
): ValidationResult {
  const schema = loadOntologySchema(schemaPath);
  const errors: string[] = [];
  const candidateConcepts: CandidateConceptProposal[] = [];

  const instrumentKinds = new Set(
    schema.enums.InstrumentKind?.permissible_values ?? []
  );
  const jurisdictionLevels = new Set(
    schema.enums.JurisdictionLevel?.permissible_values ?? []
  );
  const perspectives = new Set(
    schema.enums.PerspectiveKind?.permissible_values ?? []
  );

  if (!record.id?.trim()) errors.push("Missing record.id");
  if (!record.title?.trim()) errors.push("Missing record.title");
  if (!record.jurisdictionId?.trim()) errors.push("Missing record.jurisdictionId");
  if (!record.sourceUrl?.trim()) errors.push("Missing record.sourceUrl");

  if (!instrumentKinds.has(record.kind)) {
    candidateConcepts.push({
      id: `cand-kind-${record.kind}-${record.id}`,
      conceptName: record.kind,
      proposedClass: "InstrumentKind",
      description: `Unrecognized legal instrument kind '${record.kind}' found in ${record.title}`,
      sourceUrl: record.sourceUrl,
      jurisdictionId: record.jurisdictionId,
      status: "pending_review",
    });
  }

  if (!jurisdictionLevels.has(record.jurisdictionLevel)) {
    candidateConcepts.push({
      id: `cand-jlevel-${record.jurisdictionLevel}-${record.id}`,
      conceptName: record.jurisdictionLevel,
      proposedClass: "JurisdictionLevel",
      description: `Unrecognized jurisdiction level '${record.jurisdictionLevel}' for ${record.jurisdictionName}`,
      sourceUrl: record.sourceUrl,
      jurisdictionId: record.jurisdictionId,
      status: "pending_review",
    });
  }

  if (!perspectives.has(record.perspective)) {
    errors.push(`Invalid perspective '${record.perspective}'`);
  }

  for (const tag of record.conceptTags ?? []) {
    if (!CORE_KNOWN_CONCEPT_TAGS.has(tag)) {
      candidateConcepts.push({
        id: `cand-tag-${tag}-${record.jurisdictionId}`,
        conceptName: tag,
        proposedClass: "ComplianceRequirement",
        description: `New regulatory concept '${tag}' encountered while ingesting '${record.title}' (${record.jurisdictionName})`,
        sourceUrl: record.sourceUrl,
        jurisdictionId: record.jurisdictionId,
        status: "pending_review",
      });
    }
  }

  return {
    valid: errors.length === 0,
    errors,
    record,
    candidateConcepts,
  };
}
