import { useState, useRef, useLayoutEffect } from "react";
import { createPortal } from "react-dom";
import { Network, X } from "lucide-react";
import {
  DashboardHeader,
  type VRHeaderDragHandler,
  type VRLiveDashboardCallbacks,
  type VRLiveDashboardData,
} from "./VRStationDashboards.js";
import {
  DRAGGABLE_HUBS,
  SPATIAL_HUB_MIME,
  findHubPreset,
} from "./hubCatalog.js";
import { materialProfile } from "./LabEquipment.js";

type Props = { data: VRLiveDashboardData; callbacks: VRLiveDashboardCallbacks };
export function RiskStrip({ data }: { data: VRLiveDashboardData }) {
  const bins = materialProfile(data);
  const total = bins.reduce((n, b) => n + b.count, 0);
  if (!total) return null;
  const colors = ["#ff937c", "#fbc569", "#60dcc2"];
  return (
    <div className="py-2 text-xs text-slate-300">
      <div className="flex justify-between gap-2">
        <span>Material risk · {total} inputs</span>
        <b>{Math.round((100 * bins[0].count) / total)}% high risk</b>
      </div>
      <div className="my-2 h-1.5 rounded-full overflow-hidden flex">
        {bins.map(({ level, count }, i) => (
          <div
            key={level}
            style={{
              width: (100 * count) / total + "%",
              background: colors[i],
            }}
          />
        ))}
      </div>
      <div className="flex gap-4">
        {bins.map(({ level, count }, i) => (
          <span key={level} style={{ color: colors[i] }}>
            {count} {level}
          </span>
        ))}
      </div>
    </div>
  );
}
export function SupplyDisplay({
  data,
  callbacks,
  onCollapse,
  onDragMove,
}: Props & {
  onCollapse: () => void;
  onDragMove?: VRHeaderDragHandler;
  fillHeight?: boolean;
}) {
  const parts = data.supplyChain?.components ?? [];
  const [pick, set] = useState<{
    id: string;
    anchor: HTMLElement;
    kind: string;
  } | null>(null);
  const [drag, setDrag] = useState("");
  const [msg, say] = useState("");
  const part = parts.find((p) => p.id === pick?.id);
  const pop = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (!pick || !part) return;
    const anchor = pick.anchor;
    const position = () => {
      const el = pop.current;
      if (!el) return;
      const r = anchor.getBoundingClientRect();
      const left =
        r.right + el.offsetWidth + 12 < innerWidth
          ? r.right + 8
          : r.left - el.offsetWidth - 8;
      const top =
        left < 0
          ? r.bottom + el.offsetHeight + 12 < innerHeight
            ? r.bottom + 6
            : r.top - el.offsetHeight - 6
          : r.top;
      el.style.left = Math.max(8, left) + "px";
      el.style.top =
        Math.max(8, Math.min(innerHeight - el.offsetHeight - 8, top)) + "px";
    };
    position();
    const outside = (e: PointerEvent) => {
      if (!pop.current?.contains(e.target as Node)) set(null);
    };
    const close = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopImmediatePropagation();
        set(null);
        anchor.focus();
      }
    };
    document.addEventListener("pointerdown", outside, true);
    window.addEventListener("scroll", position, true);
    window.addEventListener("resize", position);
    window.addEventListener("keydown", close, true);
    return () => {
      document.removeEventListener("pointerdown", outside, true);
      window.removeEventListener("scroll", position, true);
      window.removeEventListener("resize", position);
      window.removeEventListener("keydown", close, true);
    };
  }, [pick, part, data.hubOverrides]);
  function change(p: (typeof parts)[number], id: string) {
    const hub = findHubPreset(id);
    if (id && !hub) return;
    if (!id || id === p.primaryOriginId) callbacks.onResetPartHub(p.id);
    else callbacks.onOverridePartHub(p.id, id);
    say(p.component + " → " + (hub?.name ?? p.primaryOriginName));
  }
  const ov = part && data.hubOverrides[part.id];
  return (
    <div className="flex flex-col h-full text-left supply-monitor">
      <DashboardHeader
        title="Supply network"
        icon={<Network size={16} />}
        accentCls="text-cyan-200"
        onDragMove={onDragMove}
        onCollapse={onCollapse}
        onFullScreen={() => callbacks.onEnterFullScreen("graph")}
      />
      {!parts.length ? (
        <button onClick={() => callbacks.onFocusStation("chat")}>
          {data.supplyChainLoading
            ? "Loading parts…"
            : "Research a product to map its parts →"}
        </button>
      ) : (
        <>
          <div className="overflow-auto flex-1 min-h-0 flex flex-col gap-3">
            <div className="network-top">
              <div>
                <div className="text-xs text-cyan-200 mb-1">
                  SOURCING SCENARIO
                </div>
                <h2 className="text-xl font-medium">{data.productName}</h2>
                <p className="text-slate-400 text-xs">
                  {data.routeLabel} · {parts.length} parts
                </p>
              </div>
              <RiskStrip data={data} />
            </div>
            <div className="network-map">
              <div className="network-line text-slate-400 text-xs">
                <span>Material</span>
                <span>Part</span>
                <span>Origin · est.</span>
              </div>
              {parts.map((p) => {
                const o = data.hubOverrides[p.id];
                const pct = o?.tariffPct ?? p.primaryTariffPct;
                const days = o?.transitDays ?? p.primaryTransitDays;
                const inspect =
                  (kind: string) => (e: React.MouseEvent<HTMLButtonElement>) =>
                    set({ kind, id: p.id, anchor: e.currentTarget });
                return (
                  <div className="network-line" key={p.id}>
                    <button onClick={inspect("Materials")}>
                      {p.rawMaterials[0]?.name ?? "Unknown"}
                      {p.rawMaterials.length > 1
                        ? " +" + (p.rawMaterials.length - 1)
                        : ""}
                      <small>
                        {p.rawMaterials.some((m) => m.riskLevel === "high")
                          ? "High risk"
                          : p.rawMaterials.some((m) => m.riskLevel === "medium")
                            ? "Medium risk"
                            : p.rawMaterials.length
                              ? "Low risk"
                              : "Unrated"}
                      </small>
                    </button>
                    <button
                      data-hand-part={p.id}
                      className="network-part"
                      data-drop={!!drag}
                      onDragOver={(e) => {
                        if (drag) e.preventDefault();
                      }}
                      onDrop={(e) => {
                        e.preventDefault();
                        change(p, e.dataTransfer.getData(SPATIAL_HUB_MIME));
                        setDrag("");
                      }}
                      onClick={inspect("Part")}
                    >
                      {p.component}
                      <small>{o ? "Scenario · reset ↗" : "Inspect ↗"}</small>
                    </button>
                    <button onClick={inspect("Origin")}>
                      {o?.hubName ?? p.primaryOriginName}
                      <small>
                        ~{pct}% · {days}d
                      </small>
                      <span className="block rounded h-1 bg-white/10 mt-2">
                        <span
                          className="block h-full bg-cyan-300 rounded"
                          style={{ width: Math.min(100, pct) + "%" }}
                        />
                      </span>
                    </button>
                  </div>
                );
              })}
            </div>
            <div className="text-xs text-slate-300 mt-auto">
              <p role="status" className="text-cyan-200 mb-1">
                {msg}
              </p>
              Tap a node for details or drag a country onto a blue part.
              Estimates only. The trade route stays unchanged.
            </div>
            <div className="flex flex-wrap gap-1.5 pb-2">
              {DRAGGABLE_HUBS.map((h) => (
                <button
                  className="text-xs px-3 py-2 border border-slate-600 rounded-lg hover:text-cyan-200"
                  draggable
                  key={h.id}
                  onDragStart={(e) => {
                    e.dataTransfer.setData(SPATIAL_HUB_MIME, h.id);
                    setDrag(h.id);
                  }}
                  onDragEnd={() => setDrag("")}
                  onClick={(e) =>
                    set({
                      kind: h.id,
                      id: parts[0].id,
                      anchor: e.currentTarget,
                    })
                  }
                >
                  {h.name}
                </button>
              ))}
            </div>
          </div>
          {pick &&
            part &&
            createPortal(
              <div
                ref={pop}
                role="dialog"
                aria-label="Node details"
                className="fixed z-[150] bg-[#091d2c] border border-cyan-200/40 rounded-xl p-4 text-slate-100 shadow-2xl w-[min(314px,calc(100vw-16px))] max-h-[60dvh] overflow-y-auto text-sm"
              >
                <button
                  className="float-right p-1"
                  aria-label="Close details"
                  onClick={() => set(null)}
                >
                  <X size={16} />
                </button>
                {findHubPreset(pick.kind) ? (
                  <>
                    <b>Use {findHubPreset(pick.kind)?.name} for which part?</b>
                    {parts.map((p) => (
                      <button
                        className="block w-full text-left py-3 border-b border-white/10"
                        key={p.id}
                        onClick={() => {
                          change(p, pick.kind);
                          set(null);
                        }}
                      >
                        {p.component}
                      </button>
                    ))}
                  </>
                ) : (
                  <>
                    <b>{part.component}</b>
                    <p className="text-slate-300 mt-2">{part.shareNote}</p>
                    {part.rawMaterials.map((m, i) => (
                      <p key={i} className="text-xs my-2 text-amber-100">
                        {m.name} · {m.origin} · {m.riskLevel} risk
                      </p>
                    ))}
                    <div className="grid grid-cols-[1fr_auto_auto] gap-x-3 gap-y-1 text-xs my-3 tabular-nums">
                      <span>Origin</span>
                      <span>Est. tariff</span>
                      <span>Transit</span>
                      <span>{part.primaryOriginName}</span>
                      <span>{part.primaryTariffPct}%</span>
                      <span>{part.primaryTransitDays}d</span>
                      <span>{part.alternateOriginName}</span>
                      <span>{part.alternateTariffPct}%</span>
                      <span>{part.alternateTransitDays}d</span>
                      {ov && (
                        <>
                          <span className="text-cyan-300">{ov.hubName} *</span>
                          <span>{ov.tariffPct}%</span>
                          <span>{ov.transitDays}d</span>
                        </>
                      )}
                    </div>
                    <label className="text-xs">
                      Try a different origin
                      <select
                        value={ov?.hubId ?? ""}
                        onChange={(e) => change(part, e.target.value)}
                        className="block w-full bg-slate-900 p-2 rounded mt-1 mb-2"
                      >
                        <option value="">
                          Original · {part.primaryOriginName}
                        </option>
                        {DRAGGABLE_HUBS.filter(
                          (h) => h.id !== part.primaryOriginId,
                        ).map((h) => (
                          <option key={h.id} value={h.id}>
                            {h.name} · ~{h.tariffPct}% · {h.transitDays}d
                          </option>
                        ))}
                      </select>
                    </label>
                    {ov && (
                      <button
                        className="text-xs text-amber-200 block mb-3"
                        onClick={() => change(part, "")}
                      >
                        Reset scenario
                      </button>
                    )}
                    <button
                      className="text-cyan-200"
                      onClick={() => {
                        set(null);
                        callbacks.onFocusStation("chat");
                        callbacks.onAskQuestion(
                          "Compare sourcing " +
                            part.component +
                            " for " +
                            data.productName +
                            " from " +
                            part.primaryOriginName +
                            " and " +
                            (ov?.hubName ?? part.alternateOriginName) +
                            ". Explain risks and uncertainties.",
                        );
                      }}
                    >
                      Ask about this part →
                    </button>
                  </>
                )}
              </div>,
              document.body,
            )}
        </>
      )}
    </div>
  );
}
