import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { evaluateSingleJurisdiction } from "../server/researchEngine.js";
import type { RawRegulatoryRecord } from "../ontology/validator.js";

/**
 * Conformance model binding our TypeScript compliance/promotion filtering directly
 * to formal/policy_lifecycle.qnt invariants:
 *   1. livePolicyRules.subseteq(approvedHistory)
 *   2. pendingBills never fail active checks or lower readinessScore
 *   3. activeSafetyAlerts always set safetyEscalation = true
 */

interface ModelRule {
  id: string;
  perspective: "policy_owner" | "legal_counsel" | "ai_research";
  kind: "active_law" | "pending_bill" | "safety_alert";
  approved: boolean;
  effectiveDate: string | null;
}

type Op =
  | { type: "discover_ai"; id: string }
  | { type: "approve"; id: string }
  | { type: "reject"; id: string }
  | { type: "introduce_bill"; id: string }
  | { type: "raise_alert"; id: string };

describe("Quint Policy Lifecycle Conformance (formal/policy_lifecycle.qnt)", () => {
  it("preserves livePolicyRules ⊆ approvedHistory, pending-bill isolation, and safety-alert escalation under randomized traces", async () => {
    const opArb: fc.Arbitrary<Op> = fc.oneof(
      fc.record({ type: fc.constant("discover_ai" as const), id: fc.constantFrom("r_cn_ccc", "r_eu_2023", "r_ai_waiver") }),
      fc.record({ type: fc.constant("approve" as const), id: fc.constantFrom("r_cn_ccc", "r_eu_2023", "r_ai_waiver") }),
      fc.record({ type: fc.constant("reject" as const), id: fc.constantFrom("r_cn_ccc", "r_eu_2023", "r_ai_waiver") }),
      fc.record({ type: fc.constant("introduce_bill" as const), id: fc.constantFrom("bill_int_1189", "bill_eu_amend") }),
      fc.record({ type: fc.constant("raise_alert" as const), id: fc.constantFrom("alert_cpsc_01") })
    );

    await fc.assert(
      fc.asyncProperty(fc.array(opArb, { minLength: 1, maxLength: 20 }), async (ops) => {
        const store = new Map<string, ModelRule>();
        const approvedHistory = new Set<string>(["r_nyc_ul2271"]);
        store.set("r_nyc_ul2271", {
          id: "r_nyc_ul2271",
          perspective: "policy_owner",
          kind: "active_law",
          approved: true,
          effectiveDate: "2023-09-16",
        });

        for (const op of ops) {
          if (op.type === "discover_ai") {
            if (!store.has(op.id)) {
              store.set(op.id, {
                id: op.id,
                perspective: "ai_research",
                kind: "active_law",
                approved: false,
                effectiveDate: "2026-01-01",
              });
            }
          } else if (op.type === "approve") {
            const existing = store.get(op.id);
            if (existing && existing.kind !== "pending_bill") {
              approvedHistory.add(op.id);
              store.set(op.id, { ...existing, perspective: "policy_owner", approved: true });
            }
          } else if (op.type === "reject") {
            const existing = store.get(op.id);
            if (existing && !existing.approved) {
              store.delete(op.id);
            }
          } else if (op.type === "introduce_bill") {
            store.set(op.id, {
              id: op.id,
              perspective: "policy_owner",
              kind: "pending_bill",
              approved: true,
              effectiveDate: null,
            });
          } else if (op.type === "raise_alert") {
            store.set(op.id, {
              id: op.id,
              perspective: "policy_owner",
              kind: "safety_alert",
              approved: true,
              effectiveDate: "2026-01-01",
            });
          }
        }

        const allRecords: RawRegulatoryRecord[] = Array.from(store.values()).map((r) => ({
          id: r.id,
          title: `Rule ${r.id}`,
          kind: r.kind,
          jurisdictionId: "nyc",
          jurisdictionName: "New York City, NY, USA",
          jurisdictionLevel: "city_municipal",
          parentJurisdictionId: "nys",
          reviewedChecklist: true,
          appliesToProductTypes: ["replacement_battery"],
          requiredStandardCode: r.kind === "active_law" ? "UL 2271" : null,
          salesChannels: ["online"],
          mandatory: r.kind === "active_law",
          introducedDate: "2026-01-01",
          effectiveDate: r.effectiveDate,
          statusText: r.kind === "pending_bill" ? "Pending" : "Active",
          summary: `Requirement for ${r.id}`,
          nextAction: `Verify ${r.id}`,
          sourceTitle: "Official Notice",
          sourceUrl: "https://www.nyc.gov/site/dca/about/micromobility-notices.page",
          publisher: "NYC DCWP",
          quote: "Official rule text",
          perspective: r.perspective,
          modelMatchRequired: false,
        }));

        // Invariant 1: Only policy_owner / legal_counsel rules enter active livePolicyRules
        const livePolicyRecords = allRecords.filter(
          (r) =>
            r.kind !== "pending_bill" &&
            r.kind !== "safety_alert" &&
            (r.perspective === "policy_owner" || r.perspective === "legal_counsel")
        );
        for (const live of livePolicyRecords) {
          expect(approvedHistory.has(live.id)).toBe(true);
        }

        const approvedForEval = allRecords.filter(
          (r) => r.perspective === "policy_owner" || r.perspective === "legal_counsel"
        );
        const withBillsReport = await evaluateSingleJurisdiction({
          jurisdictionId: "nyc",
          product: { id: "p1", name: "Battery Pack", type: "replacement_battery", salesChannel: "online" },
          facts: { isStandalone: true, salesChannel: "online", knownDestination: true, asOfDate: "2026-12-16" },
          certificates: [],
          records: approvedForEval,
          skipExternalCalls: true,
        });
        const withoutBillsReport = await evaluateSingleJurisdiction({
          jurisdictionId: "nyc",
          product: { id: "p1", name: "Battery Pack", type: "replacement_battery", salesChannel: "online" },
          facts: { isStandalone: true, salesChannel: "online", knownDestination: true, asOfDate: "2026-12-16" },
          certificates: [],
          records: approvedForEval.filter((r) => r.kind !== "pending_bill"),
          skipExternalCalls: true,
        });

        // Invariant 2: Pending bills NEVER alter activeChecks or readinessScore
        expect(withBillsReport.activeChecks).toEqual(withoutBillsReport.activeChecks);
        expect(withBillsReport.readinessScore).toEqual(withoutBillsReport.readinessScore);

        // Invariant 3: Any active safety alert MUST escalate safetyEscalation = true
        const hasAlert = approvedForEval.some((r) => r.kind === "safety_alert");
        if (hasAlert) {
          expect(withBillsReport.safetyEscalation).toBe(true);
          expect(withBillsReport.status).toBe("safety_alert");
        }
      }),
      { numRuns: 50 }
    );
  });
});
