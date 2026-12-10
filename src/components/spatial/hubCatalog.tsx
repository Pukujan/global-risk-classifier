import { useState } from "react";
import { GripVertical, Layers } from "lucide-react";

export interface SpatialHubPreset {
  id: string;
  code: string;
  name: string;
  tariffPct: number;
  transitDays: number;
  costTier: string;
  riskBias: number;
  note: string;
}

export const DRAGGABLE_HUBS: SpatialHubPreset[] = [
  {
    id: "cn",
    code: "CN",
    name: "China",
    tariffPct: 25,
    transitDays: 24,
    costTier: "Lowest unit cost",
    riskBias: 72,
    note: "Deepest component ecosystem and lowest factory price, offset by higher U.S. Section 301 tariffs.",
  },
  {
    id: "tw",
    code: "TW",
    name: "Taiwan",
    tariffPct: 8,
    transitDays: 22,
    costTier: "Mid-high precision",
    riskBias: 42,
    note: "Leading precision metalwork and semiconductor packaging with lower U.S. duty exposure than mainland China.",
  },
  {
    id: "kr",
    code: "KR",
    name: "South Korea",
    tariffPct: 4,
    transitDays: 19,
    costTier: "Premium cell quality",
    riskBias: 28,
    note: "Strong KORUS trade preference and top-tier battery cell & electronics compliance documentation.",
  },
  {
    id: "vn",
    code: "VN",
    name: "Vietnam",
    tariffPct: 9,
    transitDays: 23,
    costTier: "Competitive assembly",
    riskBias: 36,
    note: "Rapidly scaling hardware and final-assembly corridor with lower tariff burden into Western markets.",
  },
  {
    id: "in",
    code: "IN",
    name: "India",
    tariffPct: 7,
    transitDays: 26,
    costTier: "Competitive scale",
    riskBias: 38,
    note: "Growing industrial manufacturing incentives and strong domestic market access across South Asia.",
  },
  {
    id: "mx",
    code: "MX",
    name: "Mexico",
    tariffPct: 2,
    transitDays: 7,
    costTier: "Nearshore fast freight",
    riskBias: 24,
    note: "USMCA nearshore final assembly cuts transit from weeks to days and minimizes U.S. import tariffs.",
  },
  {
    id: "de",
    code: "DE",
    name: "Germany",
    tariffPct: 5,
    transitDays: 14,
    costTier: "High engineering",
    riskBias: 22,
    note: "High-precision EU engineering base with direct single-market access and strict CE/battery traceability.",
  },
  {
    id: "sg",
    code: "SG",
    name: "Singapore",
    tariffPct: 3,
    transitDays: 21,
    costTier: "Premier trade hub",
    riskBias: 20,
    note: "Top bonded free-trade transit and regional distribution hub with streamlined customs clearance.",
  },
  {
    id: "ca",
    code: "US",
    name: "USA",
    tariffPct: 0,
    transitDays: 4,
    costTier: "Highest local labor",
    riskBias: 18,
    note: "Zero import tariff for domestic distribution and fastest fulfillment, with higher assembly labor cost.",
  },
];

export const HUB_BY_ID = new Map(DRAGGABLE_HUBS.map((h) => [h.id, h]));

export interface ComponentHubOverride {
  hubId: string;
  hubName: string;
  code: string;
  tariffPct: number;
  transitDays: number;
  costTier: string;
  note: string;
}

export function findHubPreset(hubId: string): SpatialHubPreset | undefined {
  return HUB_BY_ID.get(hubId);
}

export function buildHubOverride(hubId: string): ComponentHubOverride {
  const found = HUB_BY_ID.get(hubId);
  if (found) {
    return {
      hubId: found.id,
      hubName: found.name,
      code: found.code,
      tariffPct: found.tariffPct,
      transitDays: found.transitDays,
      costTier: found.costTier,
      note: found.note,
    };
  }
  return {
    hubId,
    hubName: hubId.toUpperCase(),
    code: hubId.slice(0, 2).toUpperCase(),
    tariffPct: 8,
    transitDays: 20,
    costTier: "Regional hub",
    note: "Custom sourcing hub override applied live.",
  };
}

export const SPATIAL_HUB_MIME = "application/x-spatial-hub";

export function LiveHubDock({
  activeDragHub,
  onStartHubDrag,
  onEndHubDrag,
  onQuickPickHub,
  bottomOffsetClass = "bottom-3",
}: {
  activeDragHub: SpatialHubPreset | null;
  onStartHubDrag: (hub: SpatialHubPreset) => void;
  onEndHubDrag: () => void;
  onQuickPickHub?: (hub: SpatialHubPreset) => void;
  bottomOffsetClass?: string;
}) {
  const [expanded, setExpanded] = useState(false);
  const open = expanded || Boolean(activeDragHub);

  return (
    <div
      data-spatial-dock="true"
      onMouseEnter={() => setExpanded(true)}
      onMouseLeave={() => {
        if (!activeDragHub) setExpanded(false);
      }}
      className={`fixed left-1/2 -translate-x-1/2 z-30 transition-all duration-300 ease-out ${bottomOffsetClass}`}
    >
      <div
        className={`rounded-[11px] spatial-glass shadow-[0_14px_40px_rgba(0,0,0,0.65)] transition-all duration-300 flex items-center gap-1.5 ${
          open
            ? "px-2.5 py-1.5 max-w-[min(96vw,1060px)]"
            : "px-3 py-1.5 opacity-85 hover:opacity-100"
        }`}
      >
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#7DD3FC] whitespace-nowrap cursor-pointer shrink-0 pr-1"
        >
          <Layers size={12} className="text-[#00F59B]" />
          <span>Hubs</span>
        </button>

        {open && (
          <div className="flex items-center gap-1 overflow-x-auto no-scrollbar py-0.5">
            {DRAGGABLE_HUBS.map((hub) => {
              const isDragging = activeDragHub?.id === hub.id;
              return (
                <div
                  key={hub.id}
                  draggable
                  role="button"
                  tabIndex={0}
                  onDragStart={(e) => {
                    e.dataTransfer.setData(SPATIAL_HUB_MIME, hub.id);
                    e.dataTransfer.setData("text/plain", hub.id);
                    e.dataTransfer.effectAllowed = "copyMove";
                    onStartHubDrag(hub);
                  }}
                  onDragEnd={() => onEndHubDrag()}
                  onClick={() => onQuickPickHub?.(hub)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      onQuickPickHub?.(hub);
                    }
                  }}
                  className={`inline-flex items-center gap-1 px-2 py-1 rounded-[7px] border text-[11px] font-semibold whitespace-nowrap select-none cursor-grab active:cursor-grabbing transition-all shrink-0 ${
                    isDragging
                      ? "border-[#00F59B] bg-[#00F59B]/22 text-[#00F59B] scale-95"
                      : "border-[#94C5E8]/22 bg-[#0D1924]/85 text-[#EBF4FA] hover:border-[#00F59B]/60 hover:text-[#00F59B]"
                  }`}
                >
                  <GripVertical size={10} className="text-[#7C8E9E]" />
                  <span>{hub.name}</span>
                  <span className="font-mono-code text-[10px] text-[#90A8BC]">
                    ~{hub.tariffPct}%
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
