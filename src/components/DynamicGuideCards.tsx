import { useMemo, useState } from "react";
import {
  ArrowRight,
  CalendarClock,
  Check,
  ExternalLink,
  Globe,
  Layers,
  Plus,
  Search,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { ProductSvgIcon } from "./ProductIcons.js";
import { InlineWebGLGlobe } from "./InlineWebGLGlobe.js";
import type {
  JurisdictionSummary,
  MarketAssessmentReport,
  ProductSpec,
  RouteStop,
  RouteStopRole,
} from "../../server/types.js";
import type { ProductTemplate } from "../../server/catalog.js";

const ROUTE_PRESETS: Array<{
  id: string;
  label: string;
  stops: RouteStop[];
}> = [
  {
    id: "cn-nyc",
    label: "China → NYC",
    stops: [
      { id: "cn", role: "origin" },
      { id: "nyc", role: "sell" },
    ],
  },
  {
    id: "cn-sg-nyc",
    label: "China → Singapore → NYC",
    stops: [
      { id: "cn", role: "origin" },
      { id: "sg", role: "transit" },
      { id: "nyc", role: "sell" },
    ],
  },
  {
    id: "tw-jp-ae",
    label: "Taiwan → Japan → UAE",
    stops: [
      { id: "tw", role: "origin" },
      { id: "jp", role: "transit" },
      { id: "ae", role: "sell" },
    ],
  },
  {
    id: "cn-de-nyc",
    label: "China → Germany + NYC",
    stops: [
      { id: "cn", role: "origin" },
      { id: "de", role: "sell" },
      { id: "nyc", role: "sell" },
    ],
  },
];

const ROLE_SLAB_META: Record<
  RouteStopRole,
  { label: string; cls: string }
> = {
  origin: {
    label: "Made",
    cls: "bg-[#DBE9F5] text-[#103252] border-[#103252]/25",
  },
  assemble: {
    label: "Assemble",
    cls: "bg-[#E0E7FF] text-[#312E81] border-[#312E81]/25",
  },
  transit: {
    label: "Transit",
    cls: "bg-[#F6E4C4] text-[#4F3205] border-[#4F3205]/25",
  },
  use: {
    label: "Use here",
    cls: "bg-[#D1FAE5] text-[#065F46] border-[#065F46]/25",
  },
  sell: {
    label: "Sell",
    cls: "bg-[#D7ECE2] text-[#083D2C] border-[#083D2C]/25",
  },
};

export function FoldedTurnPill({
  icon,
  title,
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
    <button type="button" onClick={onExpand}
      className="group flex w-full items-center gap-2.5 py-2 text-left text-sm text-slate-300 hover:text-sky-100">
      {icon === "globe" ? <Globe size={15}/> : <Layers size={15}/>}
      <span className="truncate">{title}</span>
      <span className="ml-auto flex items-center gap-1 text-xs text-sky-200">{actionLabel}<ArrowRight size={13}/></span>
    </button>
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
    <div className="grid gap-3.5 fade-slide-in">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-serif-display text-[30px] leading-[1.1] text-[#111110] m-0">
          What are you moving or selling?
        </h2>
        <Button
          type="button"
          variant="secondary"
          size="sm"
          onClick={() => setCustomOpen((v) => !v)}
        >
          <Plus size={14} />
          <span>Custom item</span>
        </Button>
      </div>

      {customOpen && (
        <form onSubmit={submitCustom} className="flex items-center gap-2">
          <input
            value={customName}
            onChange={(e) => setCustomName(e.target.value)}
            aria-label="Custom item"
            className="flex-1 min-h-[44px] rounded-[8px] border-[1.5px] border-[#111110]/25 bg-[#FFFFFF] px-3.5 text-sm text-[#111110] outline-none focus:border-[#0B4F3A]"
            autoFocus
          />
          <Button type="submit" variant="brand" disabled={!customName.trim()}>
            Add
          </Button>
        </form>
      )}

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {products.map((tpl) => {
          const active = selectedProducts.some((p) => p.type === tpl.type);
          return (
            <button
              key={tpl.id}
              type="button"
              onClick={() => onToggleTemplate(tpl)}
              className={`text-left p-4 rounded-[10px] border-[1.5px] transition-all cursor-pointer grid gap-2 relative shadow-[2px_2px_0_rgba(17,17,16,0.10)] ${
                active
                  ? "border-[#0B4F3A] bg-[#D7ECE2] text-[#083D2C]"
                  : "border-[#111110]/18 bg-[#FFFFFF] text-[#111110] hover:bg-[#F6F4EE]"
              }`}
            >
              {active && (
                <span className="absolute right-2.5 top-2.5 h-5 w-5 rounded-[6px] bg-[#0B4F3A] text-[#FAF9F6] flex items-center justify-center">
                  <Check size={12} strokeWidth={3} />
                </span>
              )}
              <div className={active ? "text-[#083D2C]" : "text-[#0B4F3A]"}>
                <ProductSvgIcon type={tpl.type} />
              </div>
              <strong className="text-sm font-semibold">{tpl.name}</strong>
            </button>
          );
        })}
      </div>

      {customItems.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          {customItems.map((item) => (
            <span
              key={item.id}
              className="inline-flex items-center gap-1.5 min-h-[36px] px-3 rounded-[8px] border-[1.5px] border-[#083D2C]/30 bg-[#D7ECE2] text-sm font-medium text-[#083D2C]"
            >
              <span>{item.name}</span>
              <button
                type="button"
                aria-label={`Remove ${item.name}`}
                onClick={() => onRemoveProduct(item.id)}
                className="text-[#083D2C] hover:opacity-70 cursor-pointer"
              >
                <X size={13} />
              </button>
            </span>
          ))}
        </div>
      )}

      {selectedProducts.length > 0 && !hasAdvanced && (
        <div className="flex justify-end">
          <Button type="button" variant="brand" onClick={onContinue}>
            <span>Set route</span>
            <ArrowRight size={15} />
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
  onCycleStopRole,
  onRemoveStopAt,
  onAddCustomProduct,
  onRemoveProduct,
  onSelectProductQuick,
  onDropProductAtJurisdiction,
  onContinue,
  onActiveStateChange,
}: {
  atlas: JurisdictionSummary[];
  routeStops: RouteStop[];
  selectedProducts: ProductSpec[];
  quickProducts: ProductTemplate[];
  onSetRouteStops: (stops: RouteStop[]) => void;
  onToggleStop: (id: string) => void;
  onCycleStopRole: (index: number) => void;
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
    <div className="grid gap-3 fade-slide-in">
      <div className="slab-card p-3.5 sm:p-4 grid gap-3.5">
        {/* Selected Items Row */}
        <div className="flex flex-wrap items-center gap-2 pb-3 border-b border-[#111110]/12">
          {selectedProducts.map((p) => (
            <span
              key={p.id}
              className="inline-flex items-center gap-1.5 min-h-[34px] px-2.5 rounded-[8px] border-[1.5px] border-[#111110]/18 bg-[#F1EFE9] text-xs font-semibold text-[#111110]"
            >
              <span>{p.name}</span>
              {selectedProducts.length > 1 && (
                <button
                  type="button"
                  aria-label={`Remove ${p.name}`}
                  onClick={() => onRemoveProduct(p.id)}
                  className="text-[#3D3C38] hover:text-[#111110] cursor-pointer"
                >
                  <X size={12} />
                </button>
              )}
            </span>
          ))}
          {!addingItem ? (
            <button
              type="button"
              onClick={() => setAddingItem(true)}
              className="inline-flex items-center gap-1 min-h-[34px] px-2.5 rounded-[8px] border-[1.5px] border-dashed border-[#111110]/25 bg-[#FAF9F6] text-xs font-medium text-[#0B4F3A] hover:bg-[#F1EFE9] cursor-pointer"
            >
              <Plus size={12} />
              <span>Item</span>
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
                aria-label="New item"
                className="h-8 w-40 rounded-[8px] border-[1.5px] border-[#111110]/25 bg-[#FFFFFF] px-2.5 text-xs text-[#111110] outline-none focus:border-[#0B4F3A]"
                autoFocus
              />
              <Button type="submit" variant="brand" size="xs">
                Add
              </Button>
              <button
                type="button"
                onClick={() => setAddingItem(false)}
                className="h-8 w-8 rounded-[8px] border border-[#111110]/18 flex items-center justify-center text-[#3D3C38] hover:text-[#111110] cursor-pointer"
                aria-label="Cancel"
              >
                <X size={13} />
              </button>
            </form>
          )}
        </div>

        {/* Role-Aware Route Stops + Search */}
        <div className="grid gap-2.5">
          <div className="flex flex-wrap items-center gap-2">
            {routeStops.map((stop, idx) => {
              const name = byId.get(stop.id)?.name.split(",")[0] ?? stop.id;
              const roleMeta = ROLE_SLAB_META[stop.role];
              return (
                <div
                  key={`${stop.id}-${idx}`}
                  className={`inline-flex items-center gap-1.5 min-h-[38px] px-2.5 rounded-[8px] border-[1.5px] text-xs font-semibold ${roleMeta.cls}`}
                >
                  <button
                    type="button"
                    onClick={() => onCycleStopRole(idx)}
                    aria-label={`Change role for ${name}`}
                    className="inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <span>{name}</span>
                    <span className="opacity-75">— {roleMeta.label}</span>
                  </button>
                  {routeStops.length > 1 && (
                    <button
                      type="button"
                      aria-label={`Remove ${name}`}
                      onClick={() => onRemoveStopAt(idx)}
                      className="ml-0.5 opacity-75 hover:opacity-100 cursor-pointer"
                    >
                      <X size={12} />
                    </button>
                  )}
                </div>
              );
            })}

            <div className="relative min-w-[155px] flex-1 sm:flex-initial">
              <Search
                size={13}
                className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[#3D3C38]"
              />
              <input
                value={search}
                onFocus={() => setSearchFocused(true)}
                onBlur={() => setTimeout(() => setSearchFocused(false), 160)}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setSearchFocused(true);
                }}
                aria-label="Add place"
                className="h-[38px] w-full rounded-[8px] border-[1.5px] border-[#111110]/20 bg-[#FAF9F6] pl-8 pr-3 text-xs text-[#111110] outline-none focus:border-[#0B4F3A]"
              />
              {searchFocused && (
                <div className="absolute left-0 right-0 top-10 z-30 rounded-[8px] border-[1.5px] border-[#111110]/20 bg-[#FFFFFF] p-1 shadow-lg grid gap-0.5">
                  {suggestions.map((loc) => (
                    <button
                      key={loc.id}
                      type="button"
                      onMouseDown={(e) => {
                        e.preventDefault();
                        const nextRole: RouteStopRole =
                          routeStops.length === 0 ? "origin" : "sell";
                        onSetRouteStops([...routeStops, { id: loc.id, role: nextRole }]);
                        setSearch("");
                        setSearchFocused(false);
                      }}
                      className="flex items-center justify-between px-2.5 py-2 rounded-[6px] text-xs font-medium text-[#111110] hover:bg-[#F1EFE9] cursor-pointer text-left"
                    >
                      <span className="truncate">{loc.name}</span>
                      <Plus size={12} className="text-[#0B4F3A] shrink-0" />
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {ROUTE_PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                onClick={() => onSetRouteStops(preset.stops)}
                className="min-h-[32px] px-2.5 rounded-[8px] text-xs font-medium border-[1.5px] border-[#111110]/15 bg-[#FAF9F6] text-[#3D3C38] hover:text-[#111110] hover:bg-[#F1EFE9] cursor-pointer"
              >
                {preset.label}
              </button>
            ))}
          </div>
        </div>

        {/* Inline 3D Globe / 2D Map */}
        <InlineWebGLGlobe
          atlas={atlas}
          routeStops={routeStops}
          quickProducts={quickProducts}
          onToggleStop={onToggleStop}
          onSelectProductQuick={onSelectProductQuick}
          onDropProductAtJurisdiction={onDropProductAtJurisdiction}
          onActiveStateChange={onActiveStateChange}
        />

        {/* Primary Action */}
        <div className="flex justify-end pt-1">
          <Button
            type="button"
            variant="brand"
            disabled={routeStops.length === 0}
            onClick={onContinue}
          >
            <span>Continue</span>
            <ArrowRight size={15} />
          </Button>
        </div>
      </div>
    </div>
  );
}

export function ReadyPromptBar({
  primaryProductType,
  productName,
  hasRoute = false,
  busyQuery,
  tone = "telemetry",
  onAskChip,
}: {
  primaryProductType: ProductSpec["type"] | null;
  productName?: string | null;
  hasRoute?: boolean;
  busyQuery?: boolean;
  tone?: "clarity" | "telemetry";
  onAskChip: (kind: "llm" | "upcoming", label: string) => void;
}) {
  const isClarity = tone === "clarity";
  // Blank / fresh guide state: strictly industry-neutral starter prompts (ZERO hardcoded e-bike/UL 2849!)
  if (!primaryProductType) {
    const starterChips = [
      {
        label: "Agri-biotech & gene lab in India",
        prompt:
          "What are the agriculture gaps in India and what supply chain works best for precision machinery or gene technology lab supplies?",
      },
      {
        label: "AI compute chips · Taiwan → USA",
        prompt:
          "Compare sourcing silicon chips from Taiwan and assembling AI compute hardware for the U.S. market, including export controls and tariffs.",
      },
      {
        label: "Solar harvesters · Vietnam → EU",
        prompt:
          "Break down the parts, tariffs, and regulations to assemble solar-electric agricultural harvesters in Vietnam and sell in Europe.",
      },
      {
        label: "Compare global manufacturing hubs",
        prompt:
          "Compare Vietnam, Mexico, India, and Taiwan as manufacturing hubs for electronics and industrial equipment.",
      },
    ];

    return (
      <section className="grid gap-5 py-2 fade-slide-in">
        <div>
          <h3 className={`text-[22px] leading-tight font-semibold tracking-tight ${isClarity ? "text-[#0F172A]" : "text-[#F1F5F9]"}`}>
            What are you researching?
          </h3>
          <p className={`mt-2 text-sm leading-relaxed ${isClarity ? "text-[#5B677A]" : "text-[#94A3B8]"}`}>
            Describe a product and where you plan to sell it, or attach a parts list.
          </p>
        </div>
        <div>
          <h4 className={`mb-2 text-xs font-semibold ${isClarity ? "text-[#15368A]" : "text-[#78D5E3]"}`}>Try an example</h4>
          <div className="grid gap-2 [grid-template-columns:repeat(auto-fit,minmax(min(100%,260px),1fr))]">
            {starterChips.map((chip) => (
              <button
                key={chip.label}
                type="button"
                disabled={busyQuery}
                onClick={() => onAskChip("llm", chip.prompt)}
                className={`group flex items-center justify-between gap-3 text-left rounded-xl border px-3.5 py-3 text-[13px] font-medium cursor-pointer transition-colors disabled:opacity-45 ${
                  isClarity
                    ? "border-[#DCE3EE] bg-[#FFFFFF] text-[#0F172A] hover:border-[#15368A] hover:bg-[#F5F7FA]"
                    : "border-[#1E2936] bg-[#0E141C] text-[#F1F5F9] hover:border-[#78D5E3]/50 hover:bg-[#141B24]"
                }`}
              >
                {chip.label}
                <ArrowRight size={15} className={`shrink-0 ${isClarity ? "text-[#15368A]/70 group-hover:text-[#15368A]" : "text-[#78D5E3]/70 group-hover:text-[#78D5E3]"}`} />
              </button>
            ))}
          </div>
        </div>
      </section>
    );
  }

  const isMobility =
    primaryProductType === "ebike" ||
    primaryProductType === "replacement_battery" ||
    primaryProductType === "charger";
  const shortProd = productName?.trim() || "my product";

  const explainLabel =
    primaryProductType === "semiconductor"
      ? "Explain export controls"
      : isMobility
      ? "Explain UL 2849"
      : "Key standards & duties";
  const explainPrompt =
    primaryProductType === "semiconductor"
      ? `Explain how semiconductor export controls work for ${shortProd} on my route in plain English`
      : isMobility
      ? "Explain UL 2849 in plain English"
      : `Explain the key safety standards, customs certifications, and tariffs for ${shortProd} on my route`;

  return (
    <div className="flex flex-wrap items-center gap-2 fade-slide-in">
      {hasRoute && (
        <Button
          type="button"
          variant="brand"
          size="sm"
          disabled={busyQuery}
          onClick={() =>
            onAskChip(
              "llm",
              `Walk me through what rules apply for ${shortProd} at each stop on my route`
            )
          }
        >
          <span>Route rules</span>
        </Button>
      )}
      <Button
        type="button"
        variant={hasRoute ? "secondary" : "brand"}
        size="sm"
        disabled={busyQuery}
        onClick={() =>
          onAskChip(
            "llm",
            `Compare manufacturing hubs and tariffs for ${shortProd}`
          )
        }
      >
        <span>Compare hubs</span>
      </Button>
      <Button
        type="button"
        variant="secondary"
        size="sm"
        disabled={busyQuery}
        onClick={() => onAskChip("llm", explainPrompt)}
      >
        <span>{explainLabel}</span>
      </Button>
      <Button
        type="button"
        variant="secondary"
        size="sm"
        disabled={busyQuery}
        onClick={() =>
          onAskChip(
            "llm",
            `What changes if I sell ${shortProd} wholesale (B2B) instead of direct online?`
          )
        }
      >
        <span>Online vs B2B</span>
      </Button>
      {hasRoute && (
        <Button
          type="button"
          variant="secondary"
          size="sm"
          disabled={busyQuery}
          onClick={() => onAskChip("upcoming", "Any upcoming laws?")}
        >
          <span>Upcoming</span>
        </Button>
      )}
    </div>
  );
}

export function UpcomingLawsCard({
  reports,
}: {
  reports: MarketAssessmentReport[];
}) {
  const allUpcoming = reports.flatMap((r) =>
    r.upcomingProposals.map((p) => ({ ...p, market: r.jurisdictionName }))
  );

  return (
    <div className="grid gap-3 fade-slide-in">
      <h3 className="font-serif-display text-[26px] leading-[1.15] text-[#111110] m-0">
        Proposed updates being tracked
      </h3>

      {allUpcoming.length === 0 ? (
        <div className="slab-card px-4 py-3.5 text-sm text-[#3D3C38]">
          None tracked
        </div>
      ) : (
        <div className="grid gap-2.5">
          {allUpcoming.map((item) => (
            <div key={item.id} className="slab-card px-4 py-3.5 grid gap-2">
              <div className="flex items-start gap-2.5">
                <CalendarClock
                  size={16}
                  className="text-[#4F3205] mt-0.5 shrink-0"
                />
                <div className="grid gap-1 min-w-0">
                  <strong className="text-sm font-semibold text-[#111110]">
                    {item.title}
                  </strong>
                  <p className="m-0 text-sm text-[#3D3C38] leading-relaxed">
                    {item.summary}
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2 pl-6">
                <a
                  href={item.sourceUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-xs font-medium text-[#0B4F3A] underline underline-offset-2"
                >
                  <span>{item.sourceTitle}</span>
                  <ExternalLink size={12} />
                </a>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
