// Formal specification of Global Risk Classifier's policy approval,
// Living Ontology promotion, pending-bill isolation, and safety-alert lifecycle.
module policy_lifecycle {
  type RuleId = str
  type ConceptId = str
  type MarketId = str

  var aiDiscoveries: Set[RuleId]
  var reviewQueue: Set[RuleId]
  var livePolicyRules: Set[RuleId]
  var approvedHistory: Set[RuleId]

  var stagedConcepts: Set[ConceptId]
  var promotedConcepts: Set[ConceptId]
  var ontologyVersion: int

  var pendingBills: Set[RuleId]
  var activeSafetyAlerts: Set[RuleId]
  var guestCooldownMarkets: Set[MarketId]

  val CANDIDATE_RULES = Set("r_nyc_ul2271", "r_cn_ccc", "r_eu_2023", "r_ai_waiver")
  val CANDIDATE_BILLS = Set("bill_int_1189_2026", "bill_eu_amendment")
  val CANDIDATE_ALERTS = Set("alert_cpsc_recall_01")
  val CANDIDATE_CONCEPTS = Set("digital_battery_passport", "extended_producer_responsibility", "carbon_footprint")
  val MARKETS = Set("nyc", "ca", "de", "cn")

  action init = all {
    aiDiscoveries' = Set(),
    reviewQueue' = Set(),
    livePolicyRules' = Set("r_nyc_ul2271"),
    approvedHistory' = Set("r_nyc_ul2271"),
    stagedConcepts' = Set(),
    promotedConcepts' = Set(),
    ontologyVersion' = 1,
    pendingBills' = Set(),
    activeSafetyAlerts' = Set(),
    guestCooldownMarkets' = Set(),
  }

  // AI / TinyFish discovers a candidate rule; it enters reviewQueue ONLY, never livePolicyRules.
  action discoverAiClaim(r: RuleId): bool = all {
    not(r.in(livePolicyRules)),
    not(r.in(pendingBills)),
    aiDiscoveries' = aiDiscoveries.union(Set(r)),
    reviewQueue' = reviewQueue.union(Set(r)),
    livePolicyRules' = livePolicyRules,
    approvedHistory' = approvedHistory,
    stagedConcepts' = stagedConcepts,
    promotedConcepts' = promotedConcepts,
    ontologyVersion' = ontologyVersion,
    pendingBills' = pendingBills,
    activeSafetyAlerts' = activeSafetyAlerts,
    guestCooldownMarkets' = guestCooldownMarkets,
  }

  // Policy owner explicitly approves a queued rule into livePolicyRules.
  action approveReviewToLive(r: RuleId): bool = all {
    r.in(reviewQueue),
    not(r.in(pendingBills)),
    reviewQueue' = reviewQueue.exclude(Set(r)),
    livePolicyRules' = livePolicyRules.union(Set(r)),
    approvedHistory' = approvedHistory.union(Set(r)),
    aiDiscoveries' = aiDiscoveries,
    stagedConcepts' = stagedConcepts,
    promotedConcepts' = promotedConcepts,
    ontologyVersion' = ontologyVersion,
    pendingBills' = pendingBills,
    activeSafetyAlerts' = activeSafetyAlerts,
    guestCooldownMarkets' = guestCooldownMarkets,
  }

  // Policy owner rejects a queued AI claim.
  action rejectReview(r: RuleId): bool = all {
    r.in(reviewQueue),
    reviewQueue' = reviewQueue.exclude(Set(r)),
    aiDiscoveries' = aiDiscoveries,
    livePolicyRules' = livePolicyRules,
    approvedHistory' = approvedHistory,
    stagedConcepts' = stagedConcepts,
    promotedConcepts' = promotedConcepts,
    ontologyVersion' = ontologyVersion,
    pendingBills' = pendingBills,
    activeSafetyAlerts' = activeSafetyAlerts,
    guestCooldownMarkets' = guestCooldownMarkets,
  }

  // Living Ontology: unseen concept is staged without bumping ontologyVersion yet.
  action stageOntologyCandidate(c: ConceptId): bool = all {
    not(c.in(promotedConcepts)),
    stagedConcepts' = stagedConcepts.union(Set(c)),
    aiDiscoveries' = aiDiscoveries,
    reviewQueue' = reviewQueue,
    livePolicyRules' = livePolicyRules,
    approvedHistory' = approvedHistory,
    promotedConcepts' = promotedConcepts,
    ontologyVersion' = ontologyVersion,
    pendingBills' = pendingBills,
    activeSafetyAlerts' = activeSafetyAlerts,
    guestCooldownMarkets' = guestCooldownMarkets,
  }

  // Reviewer promotes staged concept, bumping ontologyVersion monotonically.
  action promoteCandidateConcept(c: ConceptId): bool = all {
    c.in(stagedConcepts),
    not(c.in(promotedConcepts)),
    stagedConcepts' = stagedConcepts.exclude(Set(c)),
    promotedConcepts' = promotedConcepts.union(Set(c)),
    ontologyVersion' = ontologyVersion + 1,
    aiDiscoveries' = aiDiscoveries,
    reviewQueue' = reviewQueue,
    livePolicyRules' = livePolicyRules,
    approvedHistory' = approvedHistory,
    pendingBills' = pendingBills,
    activeSafetyAlerts' = activeSafetyAlerts,
    guestCooldownMarkets' = guestCooldownMarkets,
  }

  // Pending bills are tracked separately and never enter live active rules.
  action registerPendingBill(b: RuleId): bool = all {
    not(b.in(livePolicyRules)),
    pendingBills' = pendingBills.union(Set(b)),
    aiDiscoveries' = aiDiscoveries,
    reviewQueue' = reviewQueue,
    livePolicyRules' = livePolicyRules,
    approvedHistory' = approvedHistory,
    stagedConcepts' = stagedConcepts,
    promotedConcepts' = promotedConcepts,
    ontologyVersion' = ontologyVersion,
    activeSafetyAlerts' = activeSafetyAlerts,
    guestCooldownMarkets' = guestCooldownMarkets,
  }

  // Safety alerts escalate independently of pending bills or approvals.
  action triggerSafetyAlert(a: RuleId): bool = all {
    activeSafetyAlerts' = activeSafetyAlerts.union(Set(a)),
    aiDiscoveries' = aiDiscoveries,
    reviewQueue' = reviewQueue,
    livePolicyRules' = livePolicyRules,
    approvedHistory' = approvedHistory,
    stagedConcepts' = stagedConcepts,
    promotedConcepts' = promotedConcepts,
    ontologyVersion' = ontologyVersion,
    pendingBills' = pendingBills,
    guestCooldownMarkets' = guestCooldownMarkets,
  }

  action recordGuestRefresh(m: MarketId): bool = all {
    guestCooldownMarkets' = guestCooldownMarkets.union(Set(m)),
    aiDiscoveries' = aiDiscoveries,
    reviewQueue' = reviewQueue,
    livePolicyRules' = livePolicyRules,
    approvedHistory' = approvedHistory,
    stagedConcepts' = stagedConcepts,
    promotedConcepts' = promotedConcepts,
    ontologyVersion' = ontologyVersion,
    pendingBills' = pendingBills,
    activeSafetyAlerts' = activeSafetyAlerts,
  }

  action step = any {
    nondet r = CANDIDATE_RULES.oneOf()
    any {
      discoverAiClaim(r),
      approveReviewToLive(r),
      rejectReview(r),
    },
    nondet c = CANDIDATE_CONCEPTS.oneOf()
    any {
      stageOntologyCandidate(c),
      promoteCandidateConcept(c),
    },
    nondet b = CANDIDATE_BILLS.oneOf()
    registerPendingBill(b),
    nondet a = CANDIDATE_ALERTS.oneOf()
    triggerSafetyAlert(a),
    nondet m = MARKETS.oneOf()
    recordGuestRefresh(m),
  }

  // INVARIANT 1: No unapproved AI discovery can ever enter livePolicyRules.
  val noUnapprovedAiInLivePolicy =
    livePolicyRules.subseteq(approvedHistory)

  // INVARIANT 2: Pending bills and active live rules remain strictly disjoint.
  val pendingBillNeverInActiveLiveRules =
    pendingBills.intersect(livePolicyRules) == Set()

  // INVARIANT 3: Living Ontology version strictly equals 1 + number of promoted concepts.
  val ontologyVersionMatchesPromotions =
    ontologyVersion == 1 + promotedConcepts.size()

  // INVARIANT 4: Staged and promoted concepts are disjoint.
  val stagedAndPromotedDisjoint =
    stagedConcepts.intersect(promotedConcepts) == Set()

  val allInvariants = all {
    noUnapprovedAiInLivePolicy,
    pendingBillNeverInActiveLiveRules,
    ontologyVersionMatchesPromotions,
    stagedAndPromotedDisjoint,
  }
}
