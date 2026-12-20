export type ReadinessStatus =
  | "ready"
  | "needs_evidence"
  | "needs_review"
  | "research_preview"
  | "safety_alert";

export type ProductType =
  | "ebike"
  | "replacement_battery"
  | "charger"
  | "semiconductor"
  | "custom";

export interface ProductSpec {
  id: string;
  name: string;
  type: ProductType;
  modelNumber?: string;
  isStandalone?: boolean | null;
  isRefurbished?: boolean;
  salesChannel?: "online" | "retail" | "b2b";
}

export interface ClarifyingFacts {
  isStandalone?: boolean | null;
  isRefurbished?: boolean;
  salesChannel: "online" | "retail" | "b2b";
  asOfDate: string; // YYYY-MM-DD
  knownDestination: boolean;
}

export interface JurisdictionSummary {
  id: string;
  name: string;
  level: string;
  parentId: string | null;
  reviewedChecklist: boolean;
  x: number;
  y: number;
  lon: number;
  lat: number;
  region: "americas" | "europe" | "middle_east" | "asia";
  code: string;
}

export interface CertificateRecord {
  id: string;
  sessionId: string;
  standard: string;
  modelNumber: string;
  issuer: string;
  filename: string;
  verified: boolean;
  issueDate?: string | null;
  expiryDate?: string | null;
  createdAt: string;
}

export interface CheckFinding {
  id: string;
  instrumentId: string;
  title: string;
  jurisdictionId: string;
  jurisdictionName: string;
  requiredStandardCode: string | null;
  mandatory: boolean;
  outcome: "pass" | "fail" | "missing_fact" | "insufficient_evidence";
  reason: string;
  nextAction: string;
  sourceTitle: string;
  sourceUrl: string;
  effectiveDate: string | null;
  jevVerdict?: {
    label: "supported" | "contradicted" | "insufficient_evidence";
    confidence: number;
    riskScore?: number;
    model?: string;
    provider: "jev-vault" | "deterministic-fallback";
  };
}

export interface TimelineItem {
  id: string;
  title: string;
  kind: "active_law" | "regulation" | "pending_bill" | "agency_guidance" | "safety_alert";
  jurisdictionId: string;
  jurisdictionName: string;
  introducedDate: string | null;
  enactedDate: string | null;
  effectiveDate: string | null;
  statusText: string;
  summary: string;
  sourceTitle: string;
  sourceUrl: string;
}

export interface MarketAssessmentReport {
  jurisdictionId: string;
  jurisdictionName: string;
  jurisdictionChain: string[];
  reviewedChecklist: boolean;
  status: ReadinessStatus;
  readinessScore: { passed: number; total: number } | null;
  blockingItem: string | null;
  nextAction: string;
  missingFacts: string[];
  safetyEscalation: boolean;
  activeChecks: CheckFinding[];
  upcomingProposals: TimelineItem[];
  safetyAlerts: TimelineItem[];
  timeline: TimelineItem[];
  sources: Array<{ title: string; url: string; publisher: string }>;
  summary: string;
  summaryProvider: "openrouter-vault" | "deterministic-fallback";
  liveResearchUsed: boolean;
  cooldownNotice?: string | null;
  nextRefreshAllowedAt?: string | null;
  asOfDate: string;
  generatedAt: string;
}

export interface ResearchRunResult {
  runId: string;
  sessionId: string;
  product: ProductSpec;
  facts: ClarifyingFacts;
  reports: MarketAssessmentReport[];
  createdAt: string;
}

export interface ChatSession {
  id: string;
  title: string;
  mode: "guest" | "reviewer";
  selectedProduct: ProductSpec | null;
  selectedProducts?: ProductSpec[];
  facts: ClarifyingFacts;
  selectedLocations: string[];
  createdAt: string;
  updatedAt: string;
}

export interface ChatMessage {
  id: string;
  sessionId: string;
  role: "user" | "assistant";
  kind: "text" | "intake_cards" | "confirm" | "report" | "notice";
  content: string;
  payload?: unknown;
  createdAt: string;
}

export interface ReviewQueueItem {
  id: string;
  itemType: "policy_gap" | "conflicting_claim" | "low_confidence_jev" | "ontology_candidate";
  jurisdictionId: string;
  title: string;
  payload: Record<string, unknown>;
  status: "pending" | "approved" | "rejected";
  reviewerRole: string | null;
  decisionNote: string | null;
  createdAt: string;
  resolvedAt: string | null;
}

export interface BiEvent {
  id: string;
  eventType:
    | "research_run"
    | "certificate_attached"
    | "hold_cleared"
    | "review_decision"
    | "ontology_candidate"
    | "holdout_eval";
  sessionId: string | null;
  jurisdictionId: string | null;
  productId: string | null;
  outcome: string;
  metadata: Record<string, unknown>;
  createdAt: string;
}

export type RouteStopRole = "origin" | "assemble" | "transit" | "use" | "sell";

export interface RouteStop {
  id: string;
  role: RouteStopRole;
}

export interface VisualWhiteboardNode {
  id: string;
  column: number;
  title: string;
  subtitle: string;
  badge?: string;
  tone: "origin" | "assemble" | "transit" | "use" | "sell" | "rule" | "unreviewed";
  details: string;
  sourceTitle?: string;
  sourceUrl?: string;
}

export interface VisualWhiteboardEdge {
  from: string;
  to: string;
  label?: string;
}

export interface VisualStopRule {
  code: string;
  title: string;
  whatItIs: string;
  sourceTitle: string;
  sourceUrl: string;
}

export interface VisualStopSummary {
  jurisdictionId: string;
  name: string;
  role: RouteStopRole;
  roleLabel: string;
  summary: string;
  coverage: "reviewed" | "unreviewed";
  rules: VisualStopRule[];
}

export interface VisualBlock {
  type: "whiteboard" | "comparison" | "anatomy" | "branch";
  title: string;
  whiteboard?: {
    nodes: VisualWhiteboardNode[];
    edges: VisualWhiteboardEdge[];
  };
  comparison?: Array<{
    name: string;
    roleLabel: string;
    code: string;
    explanation: string;
    coverage: "reviewed" | "unreviewed";
    sourceTitle?: string;
    sourceUrl?: string;
  }>;
  anatomy?: {
    parts: Array<{
      id: string;
      label: string;
      code: string;
      explanation: string;
    }>;
  };
  branch?: {
    options: Array<{
      id: string;
      label: string;
      explanation: string;
    }>;
  };
}

export interface ColdStartSnippet {
  title: string;
  url: string;
  snippet: string;
  source: string;
}

export interface RagChunkSnippet {
  chunkId: string;
  documentId: string;
  title: string;
  content: string;
  jurisdictionId: string | null;
  kind: string | null;
  perspective: string;
  sourceUrl: string | null;
  rerankScore: number | null;
  similarity: number | null;
  lexicalScore: number | null;
}

export interface GraphWalkStop {
  id: string;
  name: string;
  code: string;
  role: RouteStopRole;
  roleLabel: string;
  lat: number;
  lon: number;
  headline: string;
  spokenScript: string;
  fullMarkdown: string;
  highlights?: string[];
  corridorNote?: string;
  coverage: "reviewed" | "unreviewed";
  sources: Array<{ title: string; url: string }>;
}
