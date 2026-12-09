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
