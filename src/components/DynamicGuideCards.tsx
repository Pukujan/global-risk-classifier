import { useMemo, useState } from "react";
import {
  ArrowRight,
  CalendarClock,
  CheckCircle2,
  ChevronDown,
  ExternalLink,
  Globe,
  Layers,
  Search,
  Sparkles,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import { ProductSvgIcon } from "./ProductIcons.js";
import { InlineWebGLGlobe } from "./InlineWebGLGlobe.js";
import type {
  ClarifyingFacts,
  JurisdictionSummary,
  MarketAssessmentReport,
  ProductSpec,
} from "../../server/types.js";
import type { ProductTemplate } from "../../server/catalog.js";

const ORIGIN_OPTIONS = [
  { id: "cn", label: "China" },
  { id: "ca", label: "California" },
  { id: "tw", label: "Taiwan" },
  { id: "de", label: "Germany" },
];

const DEST_QUICK_PICKS: Array<{
  id: string;
  label: string;
  ids: string[];
}> = [
  { id: "nyc", label: "New York", ids: ["nyc"] },
  { id: "de", label: "Germany", ids: ["de"] },
  { id: "jp", label: "Japan", ids: ["jp"] },
  { id: "ae", label: "UAE", ids: ["ae"] },
  { id: "mix", label: "US + EU + Asia", ids: ["nyc", "de", "jp"] },
];

const PLAIN_STANDARD_GUIDE: Record<
  string,
  { what: string; who: string; prep: string }
> = {
  "UL 2271": {
    what: "Lab safety test checking lithium-ion battery packs against fire and impact.",
    who: "Anyone selling or shipping standalone e-bike batteries in New York or California.",
    prep: "Request an accredited UL 2271 test report matching your battery model number.",
  },
  "UL 2849": {
    what: "Whole-system electrical safety test covering the bike, battery, and charger together.",
    who: "Sellers offering complete e-bikes into NYC or New Jersey.",
    prep: "Confirm the UL 2849 mark is on both the product listing and frame label.",
  },
  "UN 38.3": {
    what: "International transport safety test required before lithium batteries board planes or ships.",
    who: "Every cross-border lithium battery or e-bike shipment worldwide.",
    prep: "Keep the UN 38.3 test summary on file for your freight carrier or forwarder.",
  },
  "CE-EU-2023-1542": {
    what: "European Union battery safety, labeling, and responsible-party conformity mark.",
    who: "Any seller placing batteries or e-bikes onto the EU market.",
    prep: "Prepare a technical file, affix CE marking, and name an EU contact.",
  },
  "BIS-ECCN-LICENSE": {
    what: "Export control review based on compute speed and destination country.",
    who: "High-performance AI and accelerator chip shipments crossing regulated borders.",
    prep: "Verify hardware specs against current ECCN thresholds before shipping.",
  },
};

export function FoldedTurnPill({
  icon,
  title,
  meta,
  actionLabel,
  onExpand,
}: {
  icon: "globe" | "list";
  title: string;
  meta?: string;
  actionLabel: string;
  onExpand: () => void;
}) {
  return (
    <div className="rounded-2xl border border-zinc-800/90 bg-zinc-900/75 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 fade-slide-in">
      <div className="flex items-center gap-2.5 min-w-0">
        {icon === "globe" ? (
          <Globe size={15} className="text-emerald-400 shrink-0" />
        ) : (
          <Layers size={15} className="text-sky-400 shrink-0" />
        )}
        <span className="text-xs sm:text-sm font-medium text-zinc-100 truncate">
          {title}
        </span>
        {meta && (
          <Badge variant="secondary" className="text-[11px]">
            {meta}
          </Badge>
        )}
      </div>
      <Button type="button" variant="secondary" size="xs" onClick={onExpand}>
        <span>{actionLabel}</span>
      </Button>
    </div>
  );
}

export function ProductPickerWidget({
  products,
  selectedType,
  onPick,
}: {
  products: ProductTemplate[];
  selectedType?: string;
  onPick: (tpl: ProductTemplate) => void;
}) {
  return (
    <div className="grid gap-3 fade-slide-in">
      <p className="text-sm font-medium text-zinc-100">
        What product are you checking?
      </p>
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
        {products.map((tpl) => {
          const active = selectedType === tpl.type;
          return (
            <button
              key={tpl.id}
              type="button"
              onClick={() => onPick(tpl)}
              className={`text-left p-3.5 rounded-2xl border transition-all cursor-pointer grid gap-1.5 ${
                active
                  ? "border-emerald-400 bg-emerald-500/10"
                  : "border-zinc-800 bg-zinc-900/80 hover:border-zinc-700 hover:bg-zinc-900"
              }`}
            >
              <div className="text-emerald-400">
                <ProductSvgIcon type={tpl.type} />
              </div>
              <strong className="text-xs sm:text-sm font-semibold text-zinc-100">
                {tpl.name}
              </strong>
              <span className="text-xs text-zinc-400 line-clamp-2">
                {tpl.shortDesc}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function InlineRouteGlobeCard({
  atlas,
  originId,
  destinationIds,
  quickProducts,
  onChangeOrigin,
  onToggleDestination,
  onSetDestinations,
  onSelectProductQuick,
  onDropProductAtJurisdiction,
  onContinue,
  onActiveStateChange,
}: {
  atlas: JurisdictionSummary[];
  originId: string;
  destinationIds: string[];
  quickProducts: ProductTemplate[];
  onChangeOrigin: (id: string) => void;
  onToggleDestination: (id: string) => void;
  onSetDestinations: (ids: string[]) => void;
  onSelectProductQuick: (tpl: ProductTemplate) => void;
  onDropProductAtJurisdiction: (
    tpl: ProductTemplate,
    loc: JurisdictionSummary
  ) => void;
  onContinue: () => void;
  onActiveStateChange?: (isLive3D: boolean) => void;
}) {
  const [search, setSearch] = useState("");
  const [searchFocused, setSearchFocused] = useState(false);

  const byId = useMemo(() => new Map(atlas.map((j) => [j.id, j])), [atlas]);
  const originName = byId.get(originId)?.name.split(",")[0] ?? "China";
  const destLabel =
    destinationIds.length === 0
      ? "Pick a destination"
      : destinationIds
          .map((id) => byId.get(id)?.name.split(",")[0] ?? id)
          .join(", ");

  const suggestions = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = atlas.filter((j) => !["nys", "us", "eu"].includes(j.id));
    if (!q) return list.slice(0, 6);
    return list
      .filter(
        (j) =>
          j.name.toLowerCase().includes(q) ||
          j.code.toLowerCase().includes(q) ||
          j.id.toLowerCase().includes(q)
      )
      .slice(0, 6);
  }, [atlas, search]);

  return (
    <div className="grid gap-2.5 fade-slide-in">
      <p className="text-sm font-medium text-zinc-100">
        Where does it start, and where is it going?
      </p>

      <div className="rounded-2xl border border-zinc-800/90 bg-zinc-900/80 p-3.5 sm:p-4 grid gap-3">
        {/* Origin & Quick Destination Selectors */}
        <div className="grid gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-xs text-zinc-400 mr-1">Origin:</span>
            {ORIGIN_OPTIONS.map((o) => (
              <button
                key={o.id}
                type="button"
                onClick={() => onChangeOrigin(o.id)}
                className={`px-2.5 py-1 rounded-full text-xs border cursor-pointer transition-colors ${
                  originId === o.id
                    ? "border-sky-400/70 bg-sky-500/15 text-sky-300 font-medium"
                    : "border-zinc-800 bg-zinc-950 text-zinc-400 hover:text-zinc-200"
                }`}
              >
                {o.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-xs text-zinc-400 mr-1">Destination:</span>
            {DEST_QUICK_PICKS.map((pick) => {
              const active =
                pick.ids.length === destinationIds.length &&
                pick.ids.every((id) => destinationIds.includes(id));
              return (
                <button
                  key={pick.id}
                  type="button"
                  onClick={() => onSetDestinations(pick.ids)}
                  className={`px-2.5 py-1 rounded-full text-xs border cursor-pointer transition-colors ${
                    active
                      ? "border-emerald-400/70 bg-emerald-500/15 text-emerald-300 font-medium"
                      : "border-zinc-800 bg-zinc-950 text-zinc-400 hover:text-zinc-200"
                  }`}
                >
                  {pick.label}
                </button>
              );
            })}

            <div className="relative ml-auto min-w-[160px] flex-1 sm:flex-initial">
              <Search
                size={12}
                className="absolute left-2.5 top-1/2 -translate-y-1/2 text-zinc-500"
              />
              <input
                value={search}
                onFocus={() => setSearchFocused(true)}
                onBlur={() => setTimeout(() => setSearchFocused(false), 160)}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setSearchFocused(true);
                }}
                placeholder="Add city or country..."
                aria-label="Search city or country"
                className="h-7 w-full rounded-full border border-zinc-800 bg-zinc-950 pl-7 pr-3 text-xs text-zinc-100 outline-none focus:border-emerald-400/60"
              />
              {searchFocused && (
                <div className="absolute left-0 right-0 top-8 z-30 rounded-xl border border-zinc-800 bg-zinc-950 p-1 shadow-2xl grid gap-0.5">
                  {suggestions.map((loc) => {
                    const selected = destinationIds.includes(loc.id);
                    return (
                      <button
                        key={loc.id}
                        type="button"
                        onMouseDown={(e) => {
                          e.preventDefault();
                          if (!selected) {
                            onSetDestinations([...destinationIds, loc.id]);
                          }
                          setSearch("");
                          setSearchFocused(false);
                        }}
                        className="flex items-center justify-between px-2.5 py-1.5 rounded-lg text-xs text-zinc-200 hover:bg-zinc-900 cursor-pointer text-left"
                      >
                        <span className="truncate">{loc.name}</span>
                        <span className="text-emerald-400 ml-2">
                          {selected ? "Selected" : "+ Add"}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Real Inline Pre-Existing 3D Globe (globe.gl) */}
        <InlineWebGLGlobe
          atlas={atlas}
          originId={originId}
          destinationIds={destinationIds}
          quickProducts={quickProducts}
          onToggleDestination={onToggleDestination}
          onSelectProductQuick={onSelectProductQuick}
          onDropProductAtJurisdiction={onDropProductAtJurisdiction}
          onActiveStateChange={onActiveStateChange}
        />

        {/* Route Footer */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
          <span className="text-xs text-zinc-400 truncate">
            {originName} → <span className="text-zinc-200 font-medium">{destLabel}</span>
          </span>
          <Button
            type="button"
            variant="emerald"
            size="sm"
            disabled={destinationIds.length === 0}
            onClick={onContinue}
          >
            <span>Continue</span>
            <ArrowRight size={14} />
          </Button>
        </div>
      </div>
    </div>
  );
}

export function ReadyPromptBar({
  productName,
  routeLabel,
  topStandard,
  busyQuery,
  onAskChip,
}: {
  productName: string;
  routeLabel: string;
  topStandard?: string | null;
  busyQuery?: boolean;
  onAskChip: (kind: "rules" | "compare" | "explain" | "channel" | "upcoming", label: string) => void;
}) {
  const stdLabel = topStandard ?? "required tests";
  return (
    <div className="grid gap-3 fade-slide-in">
      <p className="text-sm font-medium text-zinc-100">
        {productName} · {routeLabel}. What would you like to know?
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <Button
          type="button"
          variant="secondary"
          size="sm"
          disabled={busyQuery}
          onClick={() => onAskChip("rules", "What rules apply today?")}
        >
          What rules apply today?
        </Button>
        <Button
          type="button"
          variant="secondary"
          size="sm"
          disabled={busyQuery}
          onClick={() => onAskChip("compare", "Compare Germany vs Japan")}
        >
          Compare Germany vs Japan
        </Button>
        <Button
          type="button"
          variant="secondary"
          size="sm"
          disabled={busyQuery}
          onClick={() => onAskChip("explain", `Explain ${stdLabel} simply`)}
        >
          Explain {stdLabel} simply
        </Button>
        <Button
          type="button"
          variant="secondary"
          size="sm"
          disabled={busyQuery}
          onClick={() => onAskChip("channel", "Online vs wholesale?")}
        >
          Online vs wholesale?
        </Button>
        <Button
          type="button"
          variant="secondary"
          size="sm"
          disabled={busyQuery}
          onClick={() => onAskChip("upcoming", "Any upcoming laws?")}
        >
          Any upcoming laws?
        </Button>
      </div>
    </div>
  );
}

export function ActiveRulesCard({
  reports,
  productName,
  onFollowUp,
}: {
  reports: MarketAssessmentReport[];
  productName: string;
  onFollowUp: (kind: "compare" | "explain" | "channel" | "upcoming", label: string) => void;
}) {
  const [activeId, setActiveId] = useState(
    reports[0]?.jurisdictionId ?? ""
  );
  const [openIds, setOpenIds] = useState<Record<string, boolean>>({});

  const activeReport =
    reports.find((r) => r.jurisdictionId === activeId) ?? reports[0];
  if (!activeReport) return null;

  const firstStd =
    activeReport.activeChecks.find((c) => c.requiredStandardCode)
      ?.requiredStandardCode ?? "UL 2271";

  return (
    <div className="grid gap-3 fade-slide-in">
      <p className="text-sm font-medium text-zinc-100">
        Rules for {productName} in {activeReport.jurisdictionName}:
      </p>

      {reports.length > 1 && (
        <div className="flex flex-wrap gap-1.5">
          {reports.map((r) => (
            <button
              key={r.jurisdictionId}
              type="button"
              onClick={() => setActiveId(r.jurisdictionId)}
              className={`px-3 py-1 rounded-full text-xs border cursor-pointer transition-colors ${
                r.jurisdictionId === activeReport.jurisdictionId
                  ? "border-emerald-400/70 bg-emerald-500/15 text-emerald-300 font-medium"
                  : "border-zinc-800 bg-zinc-900 text-zinc-400 hover:text-zinc-200"
              }`}
            >
              {r.jurisdictionName.split(",")[0]}
            </button>
          ))}
        </div>
      )}

      <div className="grid gap-2">
        {activeReport.activeChecks.length === 0 ? (
          <div className="rounded-2xl border border-zinc-800 bg-zinc-900/75 px-4 py-3 text-xs text-zinc-300">
            No mandatory test requirements recorded for today's date in{" "}
            {activeReport.jurisdictionName}.
          </div>
        ) : (
          activeReport.activeChecks.map((chk) => {
            const isOpen = Boolean(openIds[chk.id]);
            return (
              <Collapsible
                key={chk.id}
                open={isOpen}
                onOpenChange={(next) =>
                  setOpenIds((p) => ({ ...p, [chk.id]: next }))
                }
                className="rounded-2xl border border-zinc-800/90 bg-zinc-900/75 overflow-hidden"
              >
                <CollapsibleTrigger asChild>
                  <button
                    type="button"
                    className="w-full px-4 py-3 flex items-center justify-between gap-3 text-left cursor-pointer hover:bg-zinc-900"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <CheckCircle2
                        size={15}
                        className="text-emerald-400 shrink-0"
                      />
                      <span className="text-xs sm:text-sm font-medium text-zinc-100 truncate">
                        {chk.title}
                      </span>
                      {chk.requiredStandardCode && (
                        <Badge variant="success">
                          {chk.requiredStandardCode}
                        </Badge>
                      )}
                    </div>
                    <span className="inline-flex items-center gap-1 text-xs text-zinc-400 shrink-0">
                      <span>{isOpen ? "Hide" : "Open"}</span>
                      <ChevronDown
                        size={14}
                        className={`transition-transform ${
                          isOpen ? "rotate-180" : ""
                        }`}
                      />
                    </span>
                  </button>
                </CollapsibleTrigger>
                <CollapsibleContent className="border-t border-zinc-800/80 px-4 py-3 grid gap-2 text-xs text-zinc-300">
                  <p className="m-0 text-zinc-400">{chk.reason}</p>
                  <div className="flex flex-wrap items-center gap-2">
                    <Button type="button" variant="outline" size="xs" asChild>
                      <a href={chk.sourceUrl} target="_blank" rel="noreferrer">
                        <span>{chk.sourceTitle}</span>
                        <ExternalLink size={12} />
                      </a>
                    </Button>
                  </div>
                </CollapsibleContent>
              </Collapsible>
            );
          })
        )}
      </div>

      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          variant="secondary"
          size="xs"
          onClick={() => onFollowUp("explain", `Explain ${firstStd} simply`)}
        >
          Explain {firstStd} simply
        </Button>
        <Button
          type="button"
          variant="secondary"
          size="xs"
          onClick={() => onFollowUp("compare", "Compare Germany vs Japan")}
        >
          Compare Germany vs Japan
        </Button>
        <Button
          type="button"
          variant="secondary"
          size="xs"
          onClick={() => onFollowUp("channel", "Online vs wholesale?")}
        >
          Online vs wholesale?
        </Button>
        <Button
          type="button"
          variant="secondary"
          size="xs"
          onClick={() => onFollowUp("upcoming", "Any upcoming laws?")}
        >
          Any upcoming laws?
        </Button>
      </div>
    </div>
  );
}

export function DynamicComparisonCard({
  reports,
  onOpenOnGlobe,
  onFollowUp,
}: {
  reports: MarketAssessmentReport[];
  onOpenOnGlobe?: () => void;
  onFollowUp: (kind: "explain" | "channel" | "upcoming", label: string) => void;
}) {
  const [openIds, setOpenIds] = useState<Record<string, boolean>>(() =>
    reports[0] ? { [reports[0].jurisdictionId]: true } : {}
  );

  return (
    <div className="grid gap-3 fade-slide-in">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm font-medium text-zinc-100">
          Side-by-side comparison. Tap any market to open details.
        </p>
        {onOpenOnGlobe && (
          <Button type="button" variant="outline" size="xs" onClick={onOpenOnGlobe}>
            <Globe size={12} className="text-emerald-400" />
            <span>Show on 3D Globe</span>
          </Button>
        )}
      </div>

      <div className="rounded-2xl border border-zinc-800/90 bg-zinc-900/75 divide-y divide-zinc-800/80 overflow-hidden">
        {reports.map((rep) => {
          const isOpen = Boolean(openIds[rep.jurisdictionId]);
          const codes = Array.from(
            new Set(
              rep.activeChecks
                .map((c) => c.requiredStandardCode)
                .filter((x): x is string => Boolean(x))
            )
          );
          return (
            <div key={rep.jurisdictionId}>
              <button
                type="button"
                onClick={() =>
                  setOpenIds((p) => ({
                    ...p,
                    [rep.jurisdictionId]: !p[rep.jurisdictionId],
                  }))
                }
                className="w-full px-4 py-3 flex items-center justify-between gap-3 text-left hover:bg-zinc-900 cursor-pointer"
              >
                <div className="flex flex-wrap items-center gap-2 min-w-0">
                  <span className="text-xs sm:text-sm font-semibold text-zinc-100">
                    {rep.jurisdictionName}
                  </span>
                  {codes.length > 0 ? (
                    codes.map((c) => (
                      <Badge key={c} variant="success">
                        {c}
                      </Badge>
                    ))
                  ) : (
                    <Badge variant="secondary">Standard intake</Badge>
                  )}
                </div>
                <span className="inline-flex items-center gap-1 text-xs text-zinc-400 shrink-0">
                  <span>{isOpen ? "Hide" : "Open"}</span>
                  <ChevronDown
                    size={14}
                    className={`transition-transform ${isOpen ? "rotate-180" : ""}`}
                  />
                </span>
              </button>

              {isOpen && (
                <div className="px-4 pb-3.5 pt-1 grid gap-2 text-xs text-zinc-400">
                  {rep.activeChecks.length === 0 ? (
                    <span>Open-ended preview rules — verify cited portal below.</span>
                  ) : (
                    rep.activeChecks.map((chk) => (
                      <div key={chk.id} className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-zinc-300">• {chk.title}</span>
                        <a
                          href={chk.sourceUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-sky-400 hover:underline"
                        >
                          <span>{chk.sourceTitle}</span>
                          <ExternalLink size={11} />
                        </a>
                      </div>
                    ))
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>

      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          variant="secondary"
          size="xs"
          onClick={() => onFollowUp("channel", "Online vs wholesale?")}
        >
          Online vs wholesale?
        </Button>
        <Button
          type="button"
          variant="secondary"
          size="xs"
          onClick={() => onFollowUp("upcoming", "Any upcoming laws?")}
        >
          Any upcoming laws?
        </Button>
      </div>
    </div>
  );
}

export function PlainExplainerCard({
  standardCode,
  onFollowUp,
}: {
  standardCode: string;
  onFollowUp: (kind: "rules" | "compare" | "channel", label: string) => void;
}) {
  const entry = PLAIN_STANDARD_GUIDE[standardCode] ?? {
    what: `${standardCode} is a safety or customs compliance check for this product category.`,
    who: "Sellers importing, shipping, or retailing regulated products in that market.",
    prep: "Keep test documentation or conformity declarations from your supplier ready.",
  };

  return (
    <div className="grid gap-3 fade-slide-in">
      <p className="text-sm font-medium text-zinc-100">
        {standardCode} in plain English:
      </p>
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
        <div className="rounded-2xl border border-zinc-800/90 bg-zinc-900/75 p-3.5 grid gap-1.5">
          <span className="text-xs font-semibold text-emerald-400">
            What it is
          </span>
          <span className="text-xs text-zinc-300">{entry.what}</span>
        </div>
        <div className="rounded-2xl border border-zinc-800/90 bg-zinc-900/75 p-3.5 grid gap-1.5">
          <span className="text-xs font-semibold text-sky-400">
            Who needs it
          </span>
          <span className="text-xs text-zinc-300">{entry.who}</span>
        </div>
        <div className="rounded-2xl border border-zinc-800/90 bg-zinc-900/75 p-3.5 grid gap-1.5">
          <span className="text-xs font-semibold text-amber-400">
            What to prepare
          </span>
          <span className="text-xs text-zinc-300">{entry.prep}</span>
        </div>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          variant="secondary"
          size="xs"
          onClick={() => onFollowUp("rules", "What rules apply today?")}
        >
          Back to active rules
        </Button>
        <Button
          type="button"
          variant="secondary"
          size="xs"
          onClick={() => onFollowUp("channel", "Online vs wholesale?")}
        >
          Online vs wholesale?
        </Button>
      </div>
    </div>
  );
}

export function ChannelToggleCard({
  product,
  channel,
  onSelectChannel,
}: {
  product: ProductSpec | null;
  channel: ClarifyingFacts["salesChannel"];
  onSelectChannel: (ch: ClarifyingFacts["salesChannel"]) => void;
}) {
  const details =
    channel === "online"
      ? [
          "Product page must display safety mark/certification details clearly.",
          "Destination rules still apply when shipping directly to local buyers.",
        ]
      : channel === "retail"
      ? [
          "Physical label and safety mark must appear directly on the unit/packaging.",
          "Retail stores need test documentation available during local inspections.",
        ]
      : [
          "Include transport test records (e.g., UN 38.3) with bulk shipping invoices.",
          "Downstream distributors will ask for copies of product safety certificates.",
        ];

  return (
    <div className="grid gap-3 fade-slide-in">
      <p className="text-sm font-medium text-zinc-100">
        How selling channel changes requirements{product ? ` for ${product.name}` : ""}:
      </p>
      <div className="rounded-2xl border border-zinc-800/90 bg-zinc-900/75 p-4 grid gap-3">
        <div className="flex flex-wrap gap-1.5">
          {(
            [
              { id: "online", label: "Online Store" },
              { id: "retail", label: "Local Retail" },
              { id: "b2b", label: "Wholesale B2B" },
            ] as const
          ).map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => onSelectChannel(c.id)}
              className={`px-3 py-1 rounded-full text-xs border cursor-pointer transition-colors ${
                channel === c.id
                  ? "border-emerald-400/70 bg-emerald-500/15 text-emerald-300 font-medium"
                  : "border-zinc-800 bg-zinc-950 text-zinc-400 hover:text-zinc-200"
              }`}
            >
              {c.label}
            </button>
          ))}
        </div>
        <div className="grid gap-1.5 text-xs text-zinc-300">
          {details.map((line) => (
            <div key={line} className="flex items-start gap-2">
              <Sparkles size={12} className="text-emerald-400 mt-0.5 shrink-0" />
              <span>{line}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export function UpcomingLawsCard({
  reports,
}: {
  reports: MarketAssessmentReport[];
}) {
  const proposals = useMemo(
    () =>
      reports.flatMap((r) =>
        r.upcomingProposals.map((p) => ({
          ...p,
          market: r.jurisdictionName,
        }))
      ),
    [reports]
  );

  return (
    <div className="grid gap-3 fade-slide-in">
      <p className="text-sm font-medium text-zinc-100">
        Upcoming proposals & bills for your selected markets:
      </p>
      {proposals.length === 0 ? (
        <div className="rounded-2xl border border-zinc-800 bg-zinc-900/75 px-4 py-3 text-xs text-zinc-400">
          No pending proposals recorded for the markets in this route.
        </div>
      ) : (
        <div className="grid gap-2">
          {proposals.map((p) => (
            <div
              key={p.id}
              className="rounded-2xl border border-zinc-800/90 bg-zinc-900/75 p-3.5 flex flex-wrap items-center justify-between gap-2"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <CalendarClock size={15} className="text-amber-400 shrink-0" />
                <div className="min-w-0">
                  <div className="text-xs sm:text-sm font-medium text-zinc-100 truncate">
                    {p.title}
                  </div>
                  <div className="text-xs text-zinc-400 truncate">
                    {p.market}
                  </div>
                </div>
              </div>
              <Button type="button" variant="outline" size="xs" asChild>
                <a href={p.sourceUrl} target="_blank" rel="noreferrer">
                  <span>{p.sourceTitle}</span>
                  <ExternalLink size={12} />
                </a>
              </Button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
