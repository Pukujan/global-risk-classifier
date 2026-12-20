import * as Dialog from "@radix-ui/react-dialog";
import {
  AlertTriangle,
  ArrowUpRight,
  BookOpen,
  Database,
  ExternalLink,
  FileUp,
  MessageSquare,
  Scale,
  ShieldCheck,
  Ship,
  TrendingUp,
  X,
} from "lucide-react";
import type {
  CorridorDisruptionForecast,
  EffectiveLaneTariff,
} from "../../../server/dataModel.js";
import type {
  ComponentOriginItem,
  SupplyChainAnalysis,
} from "../../../server/supplyChainEngine.js";
import type { RouteStop } from "../../../server/types.js";
import type { ComplianceAnalyticsData } from "../AnalyticsDropdown.js";
import {
  formatCorridorName,
  type FivePillarScorecardItem,
} from "../../lib/analyticsPivot.js";
import {
  FEED_PORTAL_MAP,
  getCorridorSourceLinks,
  getJurisdictionPortals,
  SANCTIONS_REGISTRY_PORTALS,
  type OfficialSourceLink,
} from "../../lib/sourceCatalog.js";
import type { HubTabId } from "./WorkspaceShellNav.js";

const FORECAST_GAP_LABELS: Record<string, string> = {
  insufficient_gdelt_history_for_90d_zscore:
    "Not enough 90-day news history collected yet to measure news spikes — relying on ship traffic and historical baseline for now.",
  gdelt_media_signal_unavailable:
    "Global news signal feed is temporarily unavailable for this shipping lane.",
  non_commercial_portwatch_disabled:
    "Research ship-traffic trend feed is turned off in commercial-only mode.",
};

export function formatForecastGap(gap: string): string {
  const trimmed = gap.trim();
  if (!trimmed) return "";
  if (FORECAST_GAP_LABELS[trimmed]) return FORECAST_GAP_LABELS[trimmed];
  if (/^[a-z0-9_]+$/.test(trimmed) && trimmed.includes("_")) {
    const words = trimmed.replace(/_/g, " ");
    return words.charAt(0).toUpperCase() + words.slice(1) + ".";
  }
  return trimmed;
}

export type EvidenceDrawerTarget =
  | { kind: "pillar"; pillar: FivePillarScorecardItem }
  | { kind: "corridor"; forecast: CorridorDisruptionForecast }
  | { kind: "tariff"; tariff: EffectiveLaneTariff }
  | { kind: "part_tariff"; part: ComponentOriginItem }
  | {
      kind: "ruling";
      item: {
        title: string;
        jurisdictionId?: string;
        jurisdictionName?: string;
        statusLabel: string;
        dateLabel?: string | null;
        excerpt: string;
        sourceUrl?: string | null;
        sourceLabel?: string;
        domain?: string;
        askPrompt?: string;
      };
    }
  | {
      kind: "feed";
      feed: {
        dataset: string;
        label: string;
        rowCount: number;
        syncedAt: string;
        statusLabel: string;
        statusTone?: "verified" | "partial" | "stale" | "pending";
      };
    }
  | {
      kind: "supplier_part";
      part: ComponentOriginItem;
      hasUploadedDocs: boolean;
    };

function SourceLinkRow({ link }: { link: OfficialSourceLink }) {
  return (
    <a
      href={link.url}
      target="_blank"
      rel="noreferrer"
      className="group rounded-lg border border-border bg-background px-3 py-2.5 flex items-start justify-between gap-2.5 hover:border-[var(--accent)] transition-colors"
    >
      <div className="min-w-0 grid gap-0.5">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-xs font-semibold text-foreground group-hover:text-[var(--accent)] transition-colors">
            {link.label}
          </span>
          {link.badge && (
            <span className="rounded border border-border bg-secondary px-1.5 py-0.5 font-mono-code text-[9.5px] font-semibold text-muted-foreground">
              {link.badge}
            </span>
          )}
        </div>
        {(link.agency || link.note) && (
          <span className="text-[11px] leading-snug text-muted-foreground">
            {link.note || link.agency}
          </span>
        )}
      </div>
      <ExternalLink
        size={13}
        className="shrink-0 mt-0.5 text-muted-foreground group-hover:text-[var(--accent)] transition-colors"
      />
    </a>
  );
}

function SectionHeading({ children }: { children: React.ReactNode }) {
  return (
    <h3 className="m-0 font-mono-code text-[10.5px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">
      {children}
    </h3>
  );
}

function ProvenancePill({
  label,
  tone,
}: {
  label: string;
  tone: "verified" | "estimated" | "unscreened" | "alert";
}) {
  const cls =
    tone === "verified"
      ? "border-[#10B981]/35 bg-[#10B981]/12 text-[#059669]"
      : tone === "estimated"
      ? "border-[#D97706]/35 bg-[#D97706]/12 text-[#B45309]"
      : tone === "alert"
      ? "border-[#E53935]/35 bg-[#E53935]/12 text-[#DC2626]"
      : "border-border bg-secondary text-muted-foreground";
  return (
    <span className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10.5px] font-semibold ${cls}`}>
      {label}
    </span>
  );
}

export function EvidenceDrawer({
  target,
  audienceMode = "friendly",
  analytics,
  supplyChain,
  routeStops = [],
  corridorForecasts = [],
  onClose,
  onSelectHubTab,
  onAskRule,
}: {
  target: EvidenceDrawerTarget | null;
  audienceMode?: "friendly" | "technical";
  analytics?: ComplianceAnalyticsData | null;
  supplyChain?: SupplyChainAnalysis | null;
  routeStops?: RouteStop[];
  corridorForecasts?: CorridorDisruptionForecast[];
  onClose: () => void;
  onSelectHubTab?: (tab: HubTabId) => void;
  onAskRule?: (question: string) => void;
}) {
  const stopIds = routeStops.map((s) => s.id);
  const routePortals = getJurisdictionPortals(stopIds.length > 0 ? stopIds : ["us", "eu"]);

  const handleTabJump = (tab: HubTabId) => {
    onClose();
    onSelectHubTab?.(tab);
  };

  const handleAsk = (question: string) => {
    onClose();
    onAskRule?.(question);
  };

  const headerMeta = (() => {
    if (!target) return { eyebrow: "", title: "", icon: BookOpen };
    switch (target.kind) {
      case "pillar":
        return {
          eyebrow: "Scorecard Evidence & Sources",
          title: target.pillar.label,
          icon: ShieldCheck,
        };
      case "corridor":
        return {
          eyebrow: "30-Day Maritime Forecast Proof",
          title: formatCorridorName(target.forecast.corridorId),
          icon: Ship,
        };
      case "tariff":
        return {
          eyebrow: "Stacked Duty Breakdown",
          title: `HS ${target.tariff.hs6Code} · ${target.tariff.originId.toUpperCase()} → ${target.tariff.destinationId.toUpperCase()}`,
          icon: TrendingUp,
        };
      case "part_tariff":
        return {
          eyebrow: "Part Tariff & Hub Sources",
          title: target.part.component,
          icon: TrendingUp,
        };
      case "ruling":
        return {
          eyebrow: target.item.statusLabel,
          title: target.item.title,
          icon: Scale,
        };
      case "feed":
        return {
          eyebrow: "Official Data Feed",
          title: target.feed.label,
          icon: Database,
        };
      case "supplier_part":
        return {
          eyebrow: "Supplier Screening Sources",
          title: target.part.component,
          icon: ShieldCheck,
        };
    }
  })();

  const HeaderIcon = headerMeta.icon;

  return (
    <Dialog.Root open={Boolean(target)} onOpenChange={(open) => !open && onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-[95] bg-black/35 backdrop-blur-[2px]" />
        <Dialog.Content
          aria-describedby={undefined}
          className={`${
            audienceMode === "friendly" ? "surface-clarity " : ""
          }fixed right-0 top-0 bottom-0 z-[100] w-full max-w-[460px] bg-card text-foreground border-l border-border shadow-2xl flex flex-col outline-none slide-in-right`}
        >
          {/* Sticky Header */}
          <div className="shrink-0 flex items-start justify-between gap-3 px-5 py-4 border-b border-border bg-card">
            <div className="min-w-0 grid gap-1">
              <div className="inline-flex items-center gap-1.5 font-mono-code text-[10.5px] font-semibold uppercase tracking-[0.12em] text-[var(--accent)]">
                <HeaderIcon size={13} className="shrink-0" />
                <span className="truncate">{headerMeta.eyebrow}</span>
              </div>
              <Dialog.Title className="m-0 text-base font-semibold leading-snug text-foreground">
                {headerMeta.title}
              </Dialog.Title>
            </div>
            <Dialog.Close asChild>
              <button
                type="button"
                aria-label="Close sources drawer"
                className="shrink-0 size-8 rounded-lg border border-border bg-background text-muted-foreground hover:text-foreground hover:border-[var(--accent)] inline-flex items-center justify-center cursor-pointer transition-colors"
              >
                <X size={15} />
              </button>
            </Dialog.Close>
          </div>

          {/* Scrollable Evidence Body */}
          <div className="flex-1 overflow-y-auto overscroll-contain px-5 py-4 grid gap-5 content-start">
            {target?.kind === "pillar" && (
              <PillarEvidenceBody
                pillar={target.pillar}
                analytics={analytics ?? null}
                supplyChain={supplyChain ?? null}
                corridorForecasts={corridorForecasts}
                routePortals={routePortals}
                onSelectHubTab={handleTabJump}
                onAskRule={handleAsk}
              />
            )}

            {target?.kind === "corridor" && (
              <CorridorEvidenceBody
                forecast={target.forecast}
                onSelectHubTab={handleTabJump}
                onAskRule={handleAsk}
              />
            )}

            {target?.kind === "tariff" && (
              <TariffEvidenceBody
                tariff={target.tariff}
                onAskRule={handleAsk}
              />
            )}

            {target?.kind === "part_tariff" && (
              <PartTariffEvidenceBody
                part={target.part}
                destinationIds={routeStops
                  .filter((s) => s.role === "sell" || s.role === "use")
                  .map((s) => s.id)}
                onSelectHubTab={handleTabJump}
                onAskRule={handleAsk}
              />
            )}

            {target?.kind === "ruling" && (
              <RulingEvidenceBody
                item={target.item}
                onAskRule={handleAsk}
              />
            )}

            {target?.kind === "feed" && (
              <FeedEvidenceBody
                feed={target.feed}
                onAskRule={handleAsk}
              />
            )}

            {target?.kind === "supplier_part" && (
              <SupplierPartEvidenceBody
                part={target.part}
                hasUploadedDocs={target.hasUploadedDocs}
                onSelectHubTab={handleTabJump}
                onAskRule={handleAsk}
              />
            )}
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

function PillarEvidenceBody({
  pillar,
  analytics,
  supplyChain,
  corridorForecasts,
  routePortals,
  onSelectHubTab,
  onAskRule,
}: {
  pillar: FivePillarScorecardItem;
  analytics: ComplianceAnalyticsData | null;
  supplyChain: SupplyChainAnalysis | null;
  corridorForecasts: CorridorDisruptionForecast[];
  routePortals: OfficialSourceLink[];
  onSelectHubTab: (tab: HubTabId) => void;
  onAskRule: (q: string) => void;
}) {
  const pillTone =
    pillar.provenance === "verified"
      ? "verified"
      : pillar.provenance === "estimated"
      ? "estimated"
      : "unscreened";

  const rules = (analytics?.activeRulesList ?? []).slice(0, 6);
  const incidents = (analytics?.incidents ?? []).slice(0, 4);
  const hubs = supplyChain?.hubComparisons ?? [];
  const targetTab: HubTabId =
    pillar.key === "sanctions"
      ? "suppliers"
      : pillar.key === "tariff"
      ? "tariffs"
      : pillar.key === "geopolitical"
      ? "logistics"
      : pillar.key === "legal"
      ? "rulings"
      : "uploads";

  const targetTabLabel: Record<HubTabId, string> = {
    overview: "Risk Overview",
    suppliers: "Open Suppliers & Factories",
    tariffs: "Open Trade & Duties",
    rulings: "Open Customs Rulings",
    logistics: "Open Logistics & Ports",
    uploads: "Open Uploads & Parts",
    benchmarks: "Open Data & Benchmarks",
  };

  return (
    <>
      <div className="rounded-xl border border-border bg-secondary/50 p-4 grid gap-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-baseline gap-2">
            <strong className="text-3xl font-semibold tracking-tight tabular-nums text-foreground">
              {pillar.score == null ? "—" : pillar.score}
            </strong>
            {pillar.score != null && (
              <span className="text-xs font-medium text-muted-foreground">/100</span>
            )}
            <span className="text-xs font-semibold text-muted-foreground">
              · {pillar.directionLabel}
            </span>
          </div>
          <ProvenancePill label={pillar.provenanceLabel} tone={pillTone} />
        </div>
        <p className="m-0 text-xs font-medium text-foreground">{pillar.headline}</p>
        <p className="m-0 text-xs leading-relaxed text-muted-foreground">{pillar.detail}</p>
      </div>

      {/* How this score is built */}
      <div className="grid gap-2">
        <SectionHeading>How this score is built</SectionHeading>
        <div className="rounded-lg border border-border bg-background px-3.5 py-2.5 text-xs leading-relaxed text-muted-foreground">
          {pillar.key === "legal" &&
            "Combines matched active regulations and safety recalls along your route with hub regulatory-readiness notes. Higher scores mean fewer hurdles and recalls."}
          {pillar.key === "tariff" &&
            "Derived from the lowest landed duty across your active sourcing hubs (official HTS/UK tariff schedules when verified, otherwise estimated rates)."}
          {pillar.key === "esg" &&
            "Reflects tier-2 forced-labor and sustainability due-diligence exposure for your active origins. Attaching factory BOM or audit docs upgrades this from Estimated to Verified."}
          {pillar.key === "sanctions" &&
            "Stays honestly unscreened until you upload supplier names or run a company lookup against Trade.gov CSL, OFAC SDN, DHS UFLPA, EU FSF, and UK FCDO lists."}
          {pillar.key === "geopolitical" &&
            "Blends active-route 30-day maritime chokepoint disruption forecasts (IMF PortWatch, GDELT news spikes, maritime advisories) with hub stability notes."}
        </div>
      </div>

      {/* Pillar-specific live evidence */}
      {pillar.key === "legal" && (rules.length > 0 || incidents.length > 0) && (
        <div className="grid gap-2">
          <SectionHeading>
            Matched rules &amp; recalls ({rules.length + incidents.length})
          </SectionHeading>
          <div className="grid gap-2">
            {incidents.map((inc) => (
              <div
                key={`ev-inc-${inc.id}`}
                className="rounded-lg border border-border bg-background px-3 py-2.5 flex items-start justify-between gap-2"
              >
                <div className="min-w-0 grid gap-0.5">
                  <span className="text-[10px] font-mono-code font-semibold uppercase text-[#DC2626]">
                    Recall · {inc.jurisdictionName}
                  </span>
                  <span className="text-xs font-medium text-foreground">{inc.title}</span>
                </div>
                {inc.sourceUrl && (
                  <a
                    href={inc.sourceUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="shrink-0 text-[11px] font-semibold text-[var(--accent)] hover:underline inline-flex items-center gap-0.5"
                  >
                    <span>Source</span>
                    <ArrowUpRight size={11} />
                  </a>
                )}
              </div>
            ))}
            {rules.map((r) => (
              <div
                key={`ev-rule-${r.id}`}
                className="rounded-lg border border-border bg-background px-3 py-2.5 flex items-start justify-between gap-2"
              >
                <div className="min-w-0 grid gap-0.5">
                  <span className="text-[10px] font-mono-code text-muted-foreground">
                    {r.code || "RULE"} · {r.jurisdictionName}
                  </span>
                  <span className="text-xs font-medium text-foreground">{r.title}</span>
                </div>
                {r.sourceUrl && (
                  <a
                    href={r.sourceUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="shrink-0 text-[11px] font-semibold text-[var(--accent)] hover:underline inline-flex items-center gap-0.5"
                  >
                    <span>Source</span>
                    <ArrowUpRight size={11} />
                  </a>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {pillar.key === "tariff" && hubs.length > 0 && (
        <div className="grid gap-2">
          <SectionHeading>Hub duty comparisons</SectionHeading>
          <div className="grid gap-2">
            {hubs.slice(0, 4).map((h) => (
              <div
                key={h.id}
                className="rounded-lg border border-border bg-background px-3 py-2.5 flex items-center justify-between gap-2 text-xs"
              >
                <div className="min-w-0">
                  <div className="font-semibold text-foreground truncate">{h.name}</div>
                  <div className="text-[11px] text-muted-foreground truncate">
                    ~{h.transitDaysToDestination ?? h.transitDaysToUs}d transit
                  </div>
                </div>
                <span className="font-mono-code font-semibold text-[var(--accent)] shrink-0">
                  ~{Math.round(h.estimatedTariffPct)}% duty
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {pillar.key === "geopolitical" && corridorForecasts.length > 0 && (
        <div className="grid gap-2">
          <SectionHeading>Tracked maritime corridors</SectionHeading>
          <div className="grid gap-2">
            {corridorForecasts.slice(0, 4).map((c) => (
              <div
                key={c.corridorId}
                className="rounded-lg border border-border bg-background px-3 py-2.5 flex items-center justify-between gap-2 text-xs"
              >
                <span className="font-medium text-foreground">
                  {formatCorridorName(c.corridorId)}
                </span>
                <span className="font-mono-code font-semibold text-[var(--accent)]">
                  {Math.round(c.disruptionProb30d * 100)}% 30d risk
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Official primary sources */}
      <div className="grid gap-2">
        <SectionHeading>Official source portals</SectionHeading>
        <div className="grid gap-2">
          {pillar.key === "sanctions"
            ? SANCTIONS_REGISTRY_PORTALS.map((link) => (
                <SourceLinkRow key={link.url} link={link} />
              ))
            : pillar.key === "geopolitical"
            ? getCorridorSourceLinks("global").map((link) => (
                <SourceLinkRow key={link.url} link={link} />
              ))
            : routePortals.map((link) => (
                <SourceLinkRow key={link.url} link={link} />
              ))}
        </div>
      </div>

      {/* Actions */}
      <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-border">
        <button
          type="button"
          onClick={() => onSelectHubTab(targetTab)}
          className="h-9 px-3.5 rounded-lg bg-[var(--accent)] text-[var(--accent-foreground)] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer hover:opacity-90 transition-opacity"
        >
          <span>{targetTabLabel[targetTab]}</span>
          <ArrowUpRight size={13} />
        </button>
        <button
          type="button"
          onClick={() =>
            onAskRule(
              `Explain my "${pillar.label}" score (${pillar.score == null ? "Not screened" : `${pillar.score}/100`}) and the exact steps to improve it.`
            )
          }
          className="h-9 px-3.5 rounded-lg border border-border bg-background text-foreground hover:border-[var(--accent)] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
        >
          <MessageSquare size={13} />
          <span>Explain in Chat</span>
        </button>
      </div>
    </>
  );
}

function CorridorEvidenceBody({
  forecast,
  onSelectHubTab,
  onAskRule,
}: {
  forecast: CorridorDisruptionForecast;
  onSelectHubTab: (tab: HubTabId) => void;
  onAskRule: (q: string) => void;
}) {
  const pct = Math.round(forecast.disruptionProb30d * 100);
  const lowPct = Math.round(forecast.confidenceBand.low * 100);
  const highPct = Math.round(forecast.confidenceBand.high * 100);
  const basePct = Math.round(forecast.baselineRate30d * 100);
  const elevated = pct >= 40;
  const links = getCorridorSourceLinks(forecast.corridorId);

  const modelLabel =
    forecast.modelVersion === "grc-corridor-online-logreg-v2"
      ? "Online Logistic ML"
      : "Cold-Start Prior";

  return (
    <>
      <div className="rounded-xl border border-border bg-secondary/50 p-4 grid gap-3">
        <div className="flex items-center justify-between gap-2">
          <div>
            <div className="text-[11px] font-medium text-muted-foreground">
              30-day disruption chance
            </div>
            <div
              className={`text-3xl font-semibold tabular-nums tracking-tight ${
                elevated ? "text-[#DC2626]" : "text-foreground"
              }`}
            >
              {pct}%
            </div>
          </div>
          <ProvenancePill
            label={elevated ? "Elevated watch" : "Baseline watch"}
            tone={elevated ? "alert" : "verified"}
          />
        </div>
        <div className="grid grid-cols-2 gap-2 text-xs">
          <div className="rounded-lg border border-border bg-background px-3 py-2">
            <div className="text-[10.5px] text-muted-foreground">Confidence range</div>
            <div className="font-mono-code font-semibold text-foreground">
              {lowPct}% – {highPct}%
            </div>
          </div>
          <div className="rounded-lg border border-border bg-background px-3 py-2">
            <div className="text-[10.5px] text-muted-foreground">Historical baseline</div>
            <div className="font-mono-code font-semibold text-foreground">{basePct}%</div>
          </div>
          <div className="rounded-lg border border-border bg-background px-3 py-2">
            <div className="text-[10.5px] text-muted-foreground">PortWatch ship traffic</div>
            <div className="font-mono-code font-semibold text-foreground">
              {forecast.portwatchTransitDeltaPct === null
                ? "Unavailable"
                : `${forecast.portwatchTransitDeltaPct > 0 ? "+" : ""}${forecast.portwatchTransitDeltaPct}% YoY`}
            </div>
          </div>
          <div className="rounded-lg border border-border bg-background px-3 py-2">
            <div className="text-[10.5px] text-muted-foreground">Official advisories</div>
            <div className="font-mono-code font-semibold text-foreground">
              {forecast.activeOfficialAdvisories} active
            </div>
          </div>
          <div className="rounded-lg border border-border bg-background px-3 py-2">
            <div className="text-[10.5px] text-muted-foreground">GDELT 90d volume Z</div>
            <div className="font-mono-code font-semibold text-foreground">
              {forecast.gdeltZVol === null ? "Insufficient history" : forecast.gdeltZVol.toFixed(2)}
            </div>
          </div>
          <div className="rounded-lg border border-border bg-background px-3 py-2">
            <div className="text-[10.5px] text-muted-foreground">GDELT 7d tone</div>
            <div className="font-mono-code font-semibold text-foreground">
              {forecast.gdeltTone7d === null ? "Unavailable" : forecast.gdeltTone7d.toFixed(2)}
            </div>
          </div>
        </div>
        <div className="text-[11px] text-muted-foreground">
          Model: <strong className="text-foreground">{modelLabel}</strong> · Updated{" "}
          {forecast.asOfDate.slice(0, 10)}
        </div>
      </div>

      {forecast.drivers.length > 0 && (
        <div className="grid gap-2">
          <SectionHeading>What drove this percentage</SectionHeading>
          <ul className="m-0 pl-4 grid gap-1.5 text-xs leading-relaxed text-foreground">
            {forecast.drivers.map((d, idx) => (
              <li key={idx}>{d}</li>
            ))}
          </ul>
        </div>
      )}

      {forecast.unknownGaps.length > 0 && (
        <div className="rounded-lg border border-[#D97706]/35 bg-[#D97706]/10 p-3 grid gap-1.5">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-[#B45309]">
            <AlertTriangle size={13} />
            <span>Data gaps to keep in mind</span>
          </div>
          <ul className="m-0 pl-4 grid gap-1 text-[11.5px] leading-snug text-foreground">
            {forecast.unknownGaps.map((gap, idx) => (
              <li key={idx}>{formatForecastGap(gap)}</li>
            ))}
          </ul>
        </div>
      )}

      <div className="grid gap-2">
        <SectionHeading>Official monitoring sources</SectionHeading>
        <div className="grid gap-2">
          {links.map((link) => (
            <SourceLinkRow key={link.url} link={link} />
          ))}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-border">
        <button
          type="button"
          onClick={() => onSelectHubTab("logistics")}
          className="h-9 px-3.5 rounded-lg bg-[var(--accent)] text-[var(--accent-foreground)] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer hover:opacity-90 transition-opacity"
        >
          <span>Open Logistics &amp; Ports</span>
          <ArrowUpRight size={13} />
        </button>
        <button
          type="button"
          onClick={() =>
            onAskRule(
              `Analyze shipping delay and safer rerouting options around ${formatCorridorName(
                forecast.corridorId
              )} (${pct}% 30-day risk).`
            )
          }
          className="h-9 px-3.5 rounded-lg border border-border bg-background text-foreground hover:border-[var(--accent)] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
        >
          <MessageSquare size={13} />
          <span>Ask Chat about rerouting</span>
        </button>
      </div>
    </>
  );
}

function TariffEvidenceBody({
  tariff,
  onAskRule,
}: {
  tariff: EffectiveLaneTariff;
  onAskRule: (q: string) => void;
}) {
  const portals = getJurisdictionPortals([tariff.destinationId, tariff.originId]);

  return (
    <>
      <div className="rounded-xl border border-border bg-secondary/50 p-4 grid gap-2.5">
        <div className="flex items-center justify-between gap-2">
          <strong className="text-3xl font-semibold tabular-nums text-foreground">
            {tariff.stackedNonFtaPct}%
          </strong>
          <ProvenancePill
            label={
              tariff.resolutionLevel === "hs10_exact" ? "Exact line" : "HS6 schedule"
            }
            tone="verified"
          />
        </div>
        <div className="text-xs text-muted-foreground">
          {tariff.ftaProgram && tariff.bestFtaPct !== null
            ? `Preferential ${tariff.ftaProgram} rate: ${tariff.bestFtaPct}%`
            : "No preferential FTA override recorded for this lane."}
          {tariff.requiredRvcPct !== null
            ? ` · RVC threshold ${tariff.requiredRvcPct}%`
            : ""}
          {tariff.latestEffectiveDate
            ? ` · Updated ${tariff.latestEffectiveDate.slice(0, 10)}`
            : ""}
        </div>
      </div>

      <div className="grid gap-2">
        <SectionHeading>Duty layer breakdown</SectionHeading>
        <div className="grid gap-2">
          {tariff.breakdown.map((layer, idx) => (
            <div
              key={`${layer.dutyLayer}-${idx}`}
              className="rounded-lg border border-border bg-background px-3 py-2.5 flex items-start justify-between gap-2 text-xs"
            >
              <div className="min-w-0 grid gap-0.5">
                <span className="font-semibold text-foreground">
                  {layer.dutyLayer.replace(/_/g, " ")}
                </span>
                <span className="text-[11px] text-muted-foreground">
                  {layer.legalCitation || "Official customs tariff schedule"}
                </span>
              </div>
              <span className="font-mono-code font-semibold text-foreground shrink-0">
                {layer.ratePct}%
              </span>
            </div>
          ))}
        </div>
      </div>

      <div className="grid gap-2">
        <SectionHeading>Official customs citations &amp; portals</SectionHeading>
        <div className="grid gap-2">
          {tariff.sourceUrls.map((url, idx) => (
            <SourceLinkRow
              key={`${url}-${idx}`}
              link={{
                label: `Primary schedule citation #${idx + 1}`,
                url,
                note: url,
                badge: "Official",
              }}
            />
          ))}
          {portals.map((link) => (
            <SourceLinkRow key={link.url} link={link} />
          ))}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-border">
        <button
          type="button"
          onClick={() =>
            onAskRule(
              `Explain the stacked import duties for HS ${tariff.hs6Code} from ${tariff.originId.toUpperCase()} to ${tariff.destinationId.toUpperCase()} (${tariff.stackedNonFtaPct}% total).`
            )
          }
          className="h-9 px-3.5 rounded-lg bg-[var(--accent)] text-[var(--accent-foreground)] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer hover:opacity-90 transition-opacity"
        >
          <MessageSquare size={13} />
          <span>Explain in Chat</span>
        </button>
      </div>
    </>
  );
}

function PartTariffEvidenceBody({
  part,
  destinationIds,
  onSelectHubTab,
  onAskRule,
}: {
  part: ComponentOriginItem;
  destinationIds: string[];
  onSelectHubTab: (tab: HubTabId) => void;
  onAskRule: (q: string) => void;
}) {
  const verified =
    part.primaryTariffSource === "verified_official" ||
    part.alternateTariffSource === "verified_official";
  const portals = getJurisdictionPortals([
    part.primaryOriginId,
    part.alternateOriginId,
    ...destinationIds,
  ]);

  return (
    <>
      <div className="rounded-xl border border-border bg-secondary/50 p-4 grid gap-2.5">
        <div className="flex items-center justify-between gap-2">
          <span className="font-mono-code text-xs font-semibold text-foreground">
            {part.hs6Code ? `HS ${part.hs6Code}` : "HS code pending"}
          </span>
          <ProvenancePill
            label={verified ? "Verified Official" : "Estimated"}
            tone={verified ? "verified" : "estimated"}
          />
        </div>
        <div className="grid grid-cols-2 gap-2 text-xs">
          <div className="rounded-lg border border-border bg-background px-3 py-2">
            <div className="text-[10.5px] text-muted-foreground">Primary origin</div>
            <div className="font-semibold text-foreground">{part.primaryOriginName}</div>
            <div className="font-mono-code text-[var(--accent)]">{part.primaryTariffPct}% duty</div>
          </div>
          <div className="rounded-lg border border-border bg-background px-3 py-2">
            <div className="text-[10.5px] text-muted-foreground">Alternate hub</div>
            <div className="font-semibold text-foreground">{part.alternateOriginName}</div>
            <div className="font-mono-code text-[var(--accent)]">{part.alternateTariffPct}% duty</div>
          </div>
        </div>
        {(part.tariffCitation || part.tariffNote) && (
          <p className="m-0 text-xs leading-relaxed text-muted-foreground">
            {part.tariffCitation || part.tariffNote}
          </p>
        )}
      </div>

      <div className="grid gap-2">
        <SectionHeading>Official customs portals</SectionHeading>
        <div className="grid gap-2">
          {portals.map((link) => (
            <SourceLinkRow key={link.url} link={link} />
          ))}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-border">
        <button
          type="button"
          onClick={() => onSelectHubTab("tariffs")}
          className="h-9 px-3.5 rounded-lg bg-[var(--accent)] text-[var(--accent-foreground)] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer hover:opacity-90 transition-opacity"
        >
          <span>Open Trade &amp; Duties</span>
          <ArrowUpRight size={13} />
        </button>
        <button
          type="button"
          onClick={() =>
            onAskRule(
              `Verify the HS code and stacked customs duties for "${part.component}" from ${part.primaryOriginName} vs. ${part.alternateOriginName}.`
            )
          }
          className="h-9 px-3.5 rounded-lg border border-border bg-background text-foreground hover:border-[var(--accent)] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
        >
          <MessageSquare size={13} />
          <span>Explain in Chat</span>
        </button>
      </div>
    </>
  );
}

function RulingEvidenceBody({
  item,
  onAskRule,
}: {
  item: Extract<EvidenceDrawerTarget, { kind: "ruling" }>["item"];
  onAskRule: (q: string) => void;
}) {
  const portals = item.jurisdictionId
    ? getJurisdictionPortals([item.jurisdictionId], 4)
    : [];

  return (
    <>
      <div className="rounded-xl border border-border bg-secondary/50 p-4 grid gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <ProvenancePill
            label={item.statusLabel}
            tone={/pending|planning/i.test(item.statusLabel) ? "estimated" : "verified"}
          />
          {item.jurisdictionName && (
            <span className="text-xs font-medium text-muted-foreground">
              {item.jurisdictionName}
            </span>
          )}
          {item.dateLabel && (
            <span className="font-mono-code text-[11px] text-muted-foreground">
              · {item.dateLabel}
            </span>
          )}
        </div>
        {item.excerpt && (
          <p className="m-0 text-xs leading-relaxed text-foreground">{item.excerpt}</p>
        )}
      </div>

      {item.sourceUrl && /^https?:\/\//i.test(item.sourceUrl) && (
        <div className="grid gap-2">
          <SectionHeading>Direct official source</SectionHeading>
          <SourceLinkRow
            link={{
              label: item.sourceLabel || "Visit official source document",
              url: item.sourceUrl,
              note: item.sourceUrl,
              badge: "Official",
            }}
          />
        </div>
      )}

      {portals.length > 0 && (
        <div className="grid gap-2">
          <SectionHeading>Jurisdiction portals</SectionHeading>
          <div className="grid gap-2">
            {portals.map((link) => (
              <SourceLinkRow key={link.url} link={link} />
            ))}
          </div>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-border">
        <button
          type="button"
          onClick={() =>
            onAskRule(
              item.askPrompt ||
                `Explain how "${item.title}" applies to my active product and route.`
            )
          }
          className="h-9 px-3.5 rounded-lg bg-[var(--accent)] text-[var(--accent-foreground)] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer hover:opacity-90 transition-opacity"
        >
          <MessageSquare size={13} />
          <span>Explain in Chat</span>
        </button>
      </div>
    </>
  );
}

function FeedEvidenceBody({
  feed,
  onAskRule,
}: {
  feed: Extract<EvidenceDrawerTarget, { kind: "feed" }>["feed"];
  onAskRule: (q: string) => void;
}) {
  const portal = FEED_PORTAL_MAP[feed.dataset];
  const pillTone =
    feed.statusTone === "verified"
      ? "verified"
      : feed.statusTone === "stale"
      ? "alert"
      : feed.statusTone === "partial"
      ? "estimated"
      : "unscreened";

  return (
    <>
      <div className="rounded-xl border border-border bg-secondary/50 p-4 grid gap-2.5">
        <div className="flex items-center justify-between gap-2">
          <span className="font-mono-code text-xs font-semibold text-foreground">
            {feed.rowCount.toLocaleString()} indexed records
          </span>
          <ProvenancePill label={feed.statusLabel} tone={pillTone} />
        </div>
        <div className="text-xs text-muted-foreground">
          Last synced: <strong className="text-foreground">{feed.syncedAt.slice(0, 10)}</strong>
        </div>
        {portal && (
          <p className="m-0 text-xs leading-relaxed text-foreground">{portal.summary}</p>
        )}
      </div>

      {portal && (
        <div className="grid gap-2">
          <SectionHeading>Official source agency</SectionHeading>
          <SourceLinkRow
            link={{
              label: portal.agency,
              url: portal.url,
              note: portal.url,
              badge: "Primary Feed",
            }}
          />
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-border">
        <button
          type="button"
          onClick={() =>
            onAskRule(
              `Explain what the "${feed.label}" data source covers and how it affects my risk results.`
            )
          }
          className="h-9 px-3.5 rounded-lg bg-[var(--accent)] text-[var(--accent-foreground)] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer hover:opacity-90 transition-opacity"
        >
          <MessageSquare size={13} />
          <span>Ask in Chat</span>
        </button>
      </div>
    </>
  );
}

function SupplierPartEvidenceBody({
  part,
  hasUploadedDocs,
  onSelectHubTab,
  onAskRule,
}: {
  part: ComponentOriginItem;
  hasUploadedDocs: boolean;
  onSelectHubTab: (tab: HubTabId) => void;
  onAskRule: (q: string) => void;
}) {
  return (
    <>
      <div className="rounded-xl border border-border bg-secondary/50 p-4 grid gap-2">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-semibold text-foreground">
            Origin: {part.primaryOriginName}
          </span>
          <ProvenancePill
            label={hasUploadedDocs ? "BOM Linked" : "Vendor Unverified"}
            tone={hasUploadedDocs ? "verified" : "estimated"}
          />
        </div>
        <p className="m-0 text-xs leading-relaxed text-muted-foreground">
          {hasUploadedDocs
            ? "Supplier names from your attached project files are screened against the public registries below."
            : "No private supplier or factory names were uploaded yet, so sub-tier contractors remain flagged as unverified. Attach a BOM or supplier sheet to screen exact legal names."}
        </p>
      </div>

      <div className="grid gap-2">
        <SectionHeading>Official screening registries</SectionHeading>
        <div className="grid gap-2">
          {SANCTIONS_REGISTRY_PORTALS.map((link) => (
            <SourceLinkRow key={link.url} link={link} />
          ))}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-border">
        {!hasUploadedDocs && (
          <button
            type="button"
            onClick={() => onSelectHubTab("uploads")}
            className="h-9 px-3.5 rounded-lg bg-[var(--accent)] text-[var(--accent-foreground)] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer hover:opacity-90 transition-opacity"
          >
            <FileUp size={13} />
            <span>Upload BOM / Certs</span>
          </button>
        )}
        <button
          type="button"
          onClick={() =>
            onAskRule(
              `Screen supplier and corporate parent ownership risks for "${part.component}" sourced from ${part.primaryOriginName}.`
            )
          }
          className="h-9 px-3.5 rounded-lg border border-border bg-background text-foreground hover:border-[var(--accent)] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
        >
          <MessageSquare size={13} />
          <span>Check ownership in Chat</span>
        </button>
      </div>
    </>
  );
}
