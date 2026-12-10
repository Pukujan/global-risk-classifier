import { Bar, BarChart, Cell, ResponsiveContainer, XAxis, YAxis } from "recharts";
import { Activity, Globe, X } from "lucide-react";
import { Button } from "@/components/ui/button";

export interface TraceItem {
  id: string;
  traceId: string;
  name: string;
  startTime: string;
  endTime: string;
  durationMs: number;
  model?: string;
  provider?: string;
  question?: string;
}

export interface AnalyticsDropdownData {
  totalSessions: number;
  totalResearchRuns: number;
  byMarket?: Record<string, number>;
}

export function AnalyticsDropdown({
  analytics,
  traces,
  totalVertices,
  onOpenFullGlobe,
  onOpenOntology,
  onClose,
}: {
  analytics: AnalyticsDropdownData | null;
  traces: TraceItem[];
  totalVertices: number;
  onOpenFullGlobe: () => void;
  onOpenOntology: () => void;
  onClose: () => void;
}) {
  const marketBars = Object.entries(analytics?.byMarket ?? {})
    .filter(([k]) => !k.includes(","))
    .sort((a, b) => b[1] - a[1])
    .slice(0, 6)
    .map(([code, count]) => ({
      code: code.toUpperCase(),
      count,
    }));

  return (
    <div className="absolute right-0 top-12 w-[360px] max-w-[calc(100vw-32px)] rounded-[10px] border-[1.5px] border-[#111110]/22 bg-[#FFFFFF] shadow-[3px_3px_0_rgba(17,17,16,0.14)] z-40 overflow-hidden fade-slide-in">
      <div className="px-4 py-3 border-b border-[#111110]/14 flex items-center justify-between gap-2 bg-[#FAF9F6]">
        <div className="flex items-center gap-2">
          <Activity size={15} className="text-[#0B4F3A]" />
          <span className="text-sm font-semibold text-[#111110]">
            Analytics &amp; Traces
          </span>
        </div>
        <button
          type="button"
          aria-label="Close"
          onClick={onClose}
          className="h-8 w-8 rounded-[8px] border border-[#111110]/18 bg-[#FFFFFF] text-[#111110] hover:bg-[#F1EFE9] flex items-center justify-center cursor-pointer"
        >
          <X size={14} />
        </button>
      </div>

      <div className="p-4 grid gap-4 max-h-[75vh] overflow-y-auto">
        {/* Key Numbers */}
        <div className="grid grid-cols-2 gap-2">
          <div className="rounded-[8px] border-[1.5px] border-[#111110]/16 bg-[#FAF9F6] p-2.5 grid gap-0.5">
            <span className="text-xs text-[#3D3C38]">Guides</span>
            <strong className="text-lg font-semibold text-[#111110]">
              {analytics?.totalSessions ?? 0}
            </strong>
          </div>
          <div className="rounded-[8px] border-[1.5px] border-[#111110]/16 bg-[#FAF9F6] p-2.5 grid gap-0.5">
            <span className="text-xs text-[#3D3C38]">Checks</span>
            <strong className="text-lg font-semibold text-[#111110]">
              {analytics?.totalResearchRuns ?? 0}
            </strong>
          </div>
          <div className="rounded-[8px] border-[1.5px] border-[#111110]/16 bg-[#D7ECE2] p-2.5 grid gap-0.5">
            <span className="text-xs text-[#083D2C]">Traces</span>
            <strong className="text-lg font-semibold text-[#083D2C]">
              {traces.length}
            </strong>
          </div>
          <div className="rounded-[8px] border-[1.5px] border-[#111110]/16 bg-[#DBE9F5] p-2.5 grid gap-0.5">
            <span className="text-xs text-[#103252]">Graph nodes</span>
            <strong className="text-lg font-semibold text-[#103252]">
              {totalVertices}
            </strong>
          </div>
        </div>

        {/* Top Markets Chart */}
        {marketBars.length > 0 && (
          <div className="grid gap-1.5">
            <span className="text-xs font-semibold text-[#111110]">
              Most checked places
            </span>
            <div className="h-32 w-full rounded-[8px] border border-[#111110]/14 bg-[#FAF9F6] p-2">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={marketBars} margin={{ top: 4, right: 6, left: -24, bottom: 0 }}>
                  <XAxis
                    dataKey="code"
                    tick={{ fill: "#3D3C38", fontSize: 11 }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    tick={{ fill: "#3D3C38", fontSize: 10 }}
                    axisLine={false}
                    tickLine={false}
                    allowDecimals={false}
                  />
                  <Bar dataKey="count" radius={[4, 4, 0, 0]}>
                    {marketBars.map((entry, idx) => (
                      <Cell
                        key={entry.code}
                        fill={idx === 0 ? "#0B4F3A" : "#3FA37A"}
                      />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        )}

        {/* Recent Live Traces */}
        <div className="grid gap-1.5">
          <span className="text-xs font-semibold text-[#111110]">
            Recent traces
          </span>
          {traces.length === 0 ? (
            <div className="rounded-[8px] border border-[#111110]/14 bg-[#FAF9F6] px-3 py-2.5 text-xs text-[#3D3C38]">
              None yet
            </div>
          ) : (
            <div className="grid gap-1.5">
              {traces.slice(0, 5).map((tr) => (
                <div
                  key={tr.id || tr.traceId}
                  className="rounded-[8px] border border-[#111110]/14 bg-[#FAF9F6] px-3 py-2 flex items-center justify-between gap-2"
                >
                  <span className="text-xs font-medium text-[#111110] truncate">
                    {tr.question || tr.name}
                  </span>
                  <span className="font-mono-code text-[11px] font-medium text-[#083D2C] shrink-0">
                    {tr.durationMs >= 1000
                      ? `${(tr.durationMs / 1000).toFixed(1)}s`
                      : `${tr.durationMs}ms`}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Actions */}
        <div className="grid grid-cols-2 gap-2 pt-1 border-t border-[#111110]/12">
          <Button
            type="button"
            variant="brand"
            size="sm"
            onClick={() => {
              onClose();
              onOpenFullGlobe();
            }}
          >
            <Globe size={14} />
            <span>Full globe</span>
          </Button>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={() => {
              onClose();
              onOpenOntology();
            }}
          >
            <span>Ontology</span>
          </Button>
        </div>
      </div>
    </div>
  );
}
