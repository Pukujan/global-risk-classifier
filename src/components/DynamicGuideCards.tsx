import { useMemo, useState } from "react";
import {
  ArrowRight,
  CalendarClock,
  Check,
  CheckCircle2,
  ChevronDown,
  ExternalLink,
  Globe,
  Layers,
  Plus,
  Search,
  Sparkles,
  X,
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

const ROUTE_PRESETS: Array<{
  id: string;
  label: string;
  stops: string[];
}> = [
  { id: "cn-nyc", label: "China → NYC", stops: ["cn", "nyc"] },
  { id: "tw-jp-ae", label: "Taiwan → Japan → UAE", stops: ["tw", "jp", "ae"] },
  { id: "cn-sg-de-nyc", label: "China → Singapore → Germany → NYC", stops: ["cn", "sg", "de", "nyc"] },
  { id: "ca-de", label: "California → Germany", stops: ["ca", "de"] },
];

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
  selectedProducts,
  onToggleTemplate,
  onAddCustomProduct,
  onRemoveProduct,
  onContinue,
  hasAdvanced,
}: {
  products: ProductTemplate[];
  selectedProducts: ProductSpec[];
  onToggleTemplate: (tpl: ProductTemplate) => void;
  onAddCustomProduct: (name: string) => void;
  onRemoveProduct: (id: string) => void;
  onContinue: () => void;
  hasAdvanced: boolean;
}) {
  const [customOpen, setCustomOpen] = useState(false);
  const [customName, setCustomName] = useState("");

  const customItems = selectedProducts.filter((p) => p.type === "custom");

  const submitCustom = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = customName.trim();
    if (!trimmed) return;
    onAddCustomProduct(trimmed);
    setCustomName("");
    setCustomOpen(false);
  };

  return (
    <div className="grid gap-3 fade-slide-in">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm font-medium text-zinc-100 m-0">
          What product(s) are you moving or checking?
        </p>
        <button
          type="button"
          onClick={() => setCustomOpen((v) => !v)}
          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full border border-zinc-800 bg-zinc-900 text-xs text-zinc-300 hover:border-emerald-400/60 hover:text-white cursor-pointer"
        >
          <Plus size={12} />
          <span>Add custom item</span>
        </button>
      </div>

      {customOpen && (
        <form onSubmit={submitCustom} className="flex items-center gap-2">
          <input
            value={customName}
            onChange={(e) => setCustomName(e.target.value)}
            placeholder="e.g., Optical Transceiver, Solar Inverter, Drone Battery..."
            aria-label="Custom product name"
            className="flex-1 h-9 rounded-xl border border-zinc-800 bg-zinc-950 px-3 text-xs sm:text-sm text-zinc-100 outline-none focus:border-emerald-400/60"
            autoFocus
          />
          <Button type="submit" variant="emerald" size="sm" disabled={!customName.trim()}>
            Add
          </Button>
        </form>
      )}

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
        {products.map((tpl) => {
          const active = selectedProducts.some((p) => p.type === tpl.type);
          return (
            <button
              key={tpl.id}
              type="button"
              onClick={() => onToggleTemplate(tpl)}
              className={`text-left p-3.5 rounded-2xl border transition-all cursor-pointer grid gap-1.5 relative ${
                active
                  ? "border-emerald-400 bg-emerald-500/10"
                  : "border-zinc-800 bg-zinc-900/80 hover:border-zinc-700 hover:bg-zinc-900"
              }`}
            >
              {active && (
                <span className="absolute right-2.5 top-2.5 h-4 w-4 rounded-full bg-emerald-400 text-emerald-950 flex items-center justify-center">
                  <Check size={11} strokeWidth={3} />
                </span>
              )}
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

      {customItems.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-xs text-zinc-400">Custom:</span>
          {customItems.map((item) => (
            <span
              key={item.id}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border border-emerald-400/60 bg-emerald-500/10 text-xs text-emerald-200"
            >
              <span>{item.name}</span>
              <button
                type="button"
                aria-label={`Remove ${item.name}`}
                onClick={() => onRemoveProduct(item.id)}
                className="text-emerald-300 hover:text-white cursor-pointer"
              >
                <X size={11} />
              </button>
            </span>
          ))}
        </div>
      )}

      {selectedProducts.length > 0 && !hasAdvanced && (
        <div className="flex justify-end">
          <Button type="button" variant="emerald" size="sm" onClick={onContinue}>
            <span>Next: Set Route ({selectedProducts.length})</span>
            <ArrowRight size={14} />
          </Button>
        </div>
      )}
    </div>
  );
}

export function InlineRouteGlobeCard({
  atlas,
  routeStops,
  selectedProducts,
  quickProducts,
  onSetRouteStops,
  onToggleStop,
  onRemoveStopAt,
  onAddCustomProduct,
  onRemoveProduct,
  onSelectProductQuick,
  onDropProductAtJurisdiction,
  onContinue,
  onActiveStateChange,
}: {
  atlas: JurisdictionSummary[];
  routeStops: string[];
  selectedProducts: ProductSpec[];
  quickProducts: ProductTemplate[];
  onSetRouteStops: (stops: string[]) => void;
  onToggleStop: (id: string) => void;
  onRemoveStopAt: (index: number) => void;
  onAddCustomProduct: (name: string) => void;
  onRemoveProduct: (id: string) => void;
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
  const [addingItem, setAddingItem] = useState(false);
  const [customItemText, setCustomItemText] = useState("");

  const byId = useMemo(() => new Map(atlas.map((j) => [j.id, j])), [atlas]);

  const routeChainSummary =
    routeStops.length === 0
      ? "Pick stops below"
      : routeStops
          .map((id) => byId.get(id)?.name.split(",")[0] ?? id)
          .join(" → ");

  const suggestions = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = atlas.filter((j) => !["nys", "us", "eu"].includes(j.id));
    if (!q) return list.slice(0, 7);
    return list
      .filter(
        (j) =>
          j.name.toLowerCase().includes(q) ||
          j.code.toLowerCase().includes(q) ||
          j.id.toLowerCase().includes(q)
      )
      .slice(0, 7);
  }, [atlas, search]);

  return (
    <div className="grid gap-2.5 fade-slide-in">
      <p className="text-sm font-medium text-zinc-100">
        Build your route (1 stop or multi-hop) on the globe:
      </p>

      <div className="rounded-2xl border border-zinc-800/90 bg-zinc-900/80 p-3.5 sm:p-4 grid gap-3">
        {/* Items on this route + inline + Add item */}
        <div className="flex flex-wrap items-center gap-1.5 pb-2 border-b border-zinc-800/80">
          <span className="text-xs text-zinc-400 mr-1">Items:</span>
          {selectedProducts.map((p) => (
            <span
              key={p.id}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border border-zinc-700 bg-zinc-950 text-xs text-zinc-100"
            >
              <span>{p.name}</span>
              {selectedProducts.length > 1 && (
                <button
                  type="button"
                  aria-label={`Remove ${p.name}`}
                  onClick={() => onRemoveProduct(p.id)}
                  className="text-zinc-400 hover:text-white cursor-pointer"
                >
                  <X size={11} />
                </button>
              )}
            </span>
          ))}
          {!addingItem ? (
            <button
              type="button"
              onClick={() => setAddingItem(true)}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full border border-dashed border-zinc-700 text-xs text-emerald-400 hover:border-emerald-400 cursor-pointer"
            >
              <Plus size={11} />
              <span>Add item</span>
            </button>
          ) : (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!customItemText.trim()) return;
                onAddCustomProduct(customItemText.trim());
                setCustomItemText("");
                setAddingItem(false);
              }}
              className="inline-flex items-center gap-1.5"
            >
              <input
                value={customItemText}
                onChange={(e) => setCustomItemText(e.target.value)}
                placeholder="Type any item..."
                aria-label="Add another item"
                className="h-7 w-40 rounded-full border border-zinc-700 bg-zinc-950 px-2.5 text-xs text-zinc-100 outline-none focus:border-emerald-400"
                autoFocus
              />
              <Button type="submit" variant="emerald" size="xs">
                Add
              </Button>
              <button
                type="button"
                onClick={() => setAddingItem(false)}
                className="text-zinc-500 hover:text-zinc-200 cursor-pointer"
                aria-label="Cancel add item"
              >
                <X size={13} />
              </button>
            </form>
          )}
        </div>

        {/* Ordered Multi-Hop Route Stops Chain + + Add Stop Search */}
        <div className="grid gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-xs text-zinc-400 mr-1">Route stops:</span>
            {routeStops.map((stopId, idx) => {
              const name = byId.get(stopId)?.name.split(",")[0] ?? stopId;
              const isFirst = idx === 0;
              const isLast = idx === routeStops.length - 1;
              return (
                <div key={`${stopId}-${idx}`} className="inline-flex items-center gap-1">
                  <span
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs border ${
                      isFirst
                        ? "border-sky-400/60 bg-sky-500/15 text-sky-200"
                        : isLast
                        ? "border-emerald-400/60 bg-emerald-500/15 text-emerald-200"
                        : "border-purple-400/60 bg-purple-500/15 text-purple-200"
                    }`}
                  >
                    <span className="font-bold">{idx + 1}.</span>
                    <span>{name}</span>
                    {routeStops.length > 1 && (
                      <button
                        type="button"
                        aria-label={`Remove stop ${name}`}
                        onClick={() => onRemoveStopAt(idx)}
                        className="opacity-70 hover:opacity-100 cursor-pointer"
                      >
                        <X size={11} />
                      </button>
                    )}
                  </span>
                  {idx < routeStops.length - 1 && (
                    <ArrowRight size={12} className="text-zinc-500" />
                  )}
                </div>
              );
            })}

            <div className="relative min-w-[155px] flex-1 sm:flex-initial">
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
                placeholder="+ Add hop / stop..."
                aria-label="Add stop to route"
                className="h-7 w-full rounded-full border border-zinc-800 bg-zinc-950 pl-7 pr-3 text-xs text-zinc-100 outline-none focus:border-emerald-400/60"
              />
              {searchFocused && (
                <div className="absolute left-0 right-0 top-8 z-30 rounded-xl border border-zinc-800 bg-zinc-950 p-1 shadow-2xl grid gap-0.5">
                  {suggestions.map((loc) => (
                    <button
                      key={loc.id}
                      type="button"
                      onMouseDown={(e) => {
                        e.preventDefault();
                        onSetRouteStops([...routeStops, loc.id]);
                        setSearch("");
                        setSearchFocused(false);
                      }}
                      className="flex items-center justify-between px-2.5 py-1.5 rounded-lg text-xs text-zinc-200 hover:bg-zinc-900 cursor-pointer text-left"
                    >
                      <span className="truncate">{loc.name}</span>
                      <span className="text-emerald-400 ml-2">+ Hop</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-xs text-zinc-500 mr-0.5">Presets:</span>
            {ROUTE_PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                onClick={() => onSetRouteStops(preset.stops)}
                className="px-2.5 py-0.5 rounded-full text-xs border border-zinc-800 bg-zinc-950 text-zinc-400 hover:text-zinc-200 hover:border-zinc-700 cursor-pointer"
              >
                {preset.label}
              </button>
            ))}
          </div>
        </div>

        {/* Real Inline Pre-Existing 3D Globe (globe.gl) */}
        <InlineWebGLGlobe
          atlas={atlas}
          routeStops={routeStops}
          quickProducts={quickProducts}
          onToggleStop={onToggleStop}
          onSelectProductQuick={onSelectProductQuick}
          onDropProductAtJurisdiction={onDropProductAtJurisdiction}
          onActiveStateChange={onActiveStateChange}
        />

        {/* Route Footer */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
          <span className="text-xs text-zinc-400 truncate">
            {routeStops.length}-stop route:{" "}
            <span className="text-zinc-200 font-medium">{routeChainSummary}</span>
          </span>
          <Button
            type="button"
            variant="emerald"
            size="sm"
            disabled={routeStops.length === 0}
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
  productsLabel,
  routeLabel,
  busyQuery,
  onAskChip,
}: {
  productsLabel: string;
  routeLabel: string;
  busyQuery?: boolean;
  onAskChip: (
    kind: "rules" | "compare" | "llm" | "channel" | "upcoming",
    label: string
  ) => void;
}) {
  return (
    <div className="grid gap-3 fade-slide-in">
      <p className="text-sm font-medium text-zinc-100">
        {productsLabel} · {routeLabel}. Ask anything below or pick a quick question:
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <Button
          type="button"
          variant="secondary"
          size="sm"
          disabled={busyQuery}
          onClick={() =>
            onAskChip("llm", "Explain every step and requirement for my route in detail")
          }
        >
          <Sparkles size={13} className="text-emerald-400" />
          <span>Explain this route in detail</span>
        </Button>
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
          onClick={() => onAskChip("compare", "Compare my stops side by side")}
        >
          Compare stops side by side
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
  onFollowUp: (
    kind: "compare" | "llm" | "channel" | "upcoming",
    label: string
  ) => void;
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
      ?.requiredStandardCode ?? "these rules";

  return (
    <div className="grid gap-3 fade-slide-in">
      <p className="text-sm font-medium text-zinc-100">
        Active rules for {productName} in {activeReport.jurisdictionName}:
      </p>

      {reports.length > 1 && (
        <div className="flex flex-wrap gap-1.5">
          {reports.map((r, idx) => (
            <button
              key={`${r.jurisdictionId}-${idx}`}
              type="button"
              onClick={() => setActiveId(r.jurisdictionId)}
              className={`px-3 py-1 rounded-full text-xs border cursor-pointer transition-colors ${
                r.jurisdictionId === activeReport.jurisdictionId
                  ? "border-emerald-400/70 bg-emerald-500/15 text-emerald-300 font-medium"
                  : "border-zinc-800 bg-zinc-900 text-zinc-400 hover:text-zinc-200"
              }`}
            >
              {idx + 1}. {r.jurisdictionName.split(",")[0]}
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
          onClick={() =>
            onFollowUp(
              "llm",
              `Explain ${firstStd} in ${activeReport.jurisdictionName} in detail`
            )
          }
        >
          <Sparkles size={12} className="text-emerald-400" />
          <span>Explain {firstStd} in detail</span>
        </Button>
        <Button
          type="button"
          variant="secondary"
          size="xs"
          onClick={() => onFollowUp("compare", "Compare my stops side by side")}
        >
          Compare stops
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

export function DynamicComparisonCard({
  reports,
  onOpenOnGlobe,
  onFollowUp,
}: {
  reports: MarketAssessmentReport[];
  onOpenOnGlobe?: () => void;
  onFollowUp: (
    kind: "llm" | "channel" | "upcoming",
    label: string
  ) => void;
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
        {reports.map((rep, idx) => {
          const isOpen = Boolean(openIds[rep.jurisdictionId]);
          const codes = Array.from(
            new Set(
              rep.activeChecks
                .map((c) => c.requiredStandardCode)
                .filter((x): x is string => Boolean(x))
            )
          );
          return (
            <div key={`${rep.jurisdictionId}-${idx}`}>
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
                    {idx + 1}. {rep.jurisdictionName}
                  </span>
                  {codes.length > 0 ? (
                    codes.map((c) => (
                      <Badge key={c} variant="success">
                        {c}
                      </Badge>
                    ))
                  ) : (
                    <Badge variant="secondary">Preview / Custom</Badge>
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
          onClick={() =>
            onFollowUp(
              "llm",
              "Compare the transit and compliance differences across these stops in detail"
            )
          }
        >
          <Sparkles size={12} className="text-emerald-400" />
          <span>Explain key differences</span>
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
        Upcoming proposals & bills for your selected stops:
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
