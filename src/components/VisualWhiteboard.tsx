import { useMemo, useState } from "react";
import { ExternalLink, Maximize2, X } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type {
  VisualWhiteboardEdge,
  VisualWhiteboardNode,
} from "../../server/types.js";

const TONE_STYLE: Record<
  VisualWhiteboardNode["tone"],
  { fill: string; ink: string }
> = {
  origin: { fill: "#DBE9F5", ink: "#103252" },
  assemble: { fill: "#E0E7FF", ink: "#312E81" },
  transit: { fill: "#F6E4C4", ink: "#4F3205" },
  use: { fill: "#D1FAE5", ink: "#065F46" },
  sell: { fill: "#D7ECE2", ink: "#083D2C" },
  rule: { fill: "#FFFFFF", ink: "#111110" },
  unreviewed: { fill: "#EFECE4", ink: "#3D3C38" },
};

const NODE_W = 168;
const NODE_H = 74;
const COL_GAP = 64;
const ROW_GAP = 18;
const PAD_X = 18;
const PAD_Y = 20;

function layoutGraph(nodes: VisualWhiteboardNode[]) {
  const byCol = new Map<number, VisualWhiteboardNode[]>();
  for (const n of nodes) {
    const col = Number.isFinite(n.column) ? n.column : 0;
    const list = byCol.get(col) ?? [];
    list.push(n);
    byCol.set(col, list);
  }
  const cols = Array.from(byCol.keys()).sort((a, b) => a - b);
  const maxRows = Math.max(1, ...cols.map((c) => (byCol.get(c) ?? []).length));
  const totalH = Math.max(
    184,
    PAD_Y * 2 + maxRows * NODE_H + (maxRows - 1) * ROW_GAP
  );
  const totalW = Math.max(
    520,
    PAD_X * 2 + cols.length * NODE_W + Math.max(0, cols.length - 1) * COL_GAP
  );

  const positions = new Map<
    string,
    { x: number; y: number; node: VisualWhiteboardNode }
  >();
  cols.forEach((col, colIdx) => {
    const list = byCol.get(col) ?? [];
    const blockH = list.length * NODE_H + (list.length - 1) * ROW_GAP;
    const startY = (totalH - blockH) / 2;
    list.forEach((node, rowIdx) => {
      positions.set(node.id, {
        x: PAD_X + colIdx * (NODE_W + COL_GAP),
        y: startY + rowIdx * (NODE_H + ROW_GAP),
        node,
      });
    });
  });

  return { positions, totalW, totalH };
}

function WhiteboardCanvas({
  nodes,
  edges,
  patternId,
  selectedId,
  onSelect,
}: {
  nodes: VisualWhiteboardNode[];
  edges: VisualWhiteboardEdge[];
  patternId: string;
  selectedId: string | null;
  onSelect: (id: string) => void;
}) {
  const { positions, totalW, totalH } = useMemo(() => layoutGraph(nodes), [nodes]);

  return (
    <div className="p-3 overflow-x-auto">
      <svg
        viewBox={`0 0 ${totalW} ${totalH}`}
        className="w-full block"
        style={{ minWidth: Math.min(totalW, 560), height: Math.min(totalH, 260) }}
      >
        <defs>
          <pattern
            id={patternId}
            width="20"
            height="20"
            patternUnits="userSpaceOnUse"
          >
            <circle cx="2" cy="2" r="1" fill="rgba(17,17,16,0.14)" />
          </pattern>
        </defs>
        <rect width={totalW} height={totalH} fill={`url(#${patternId})`} />

        {edges.map((edge, idx) => {
          const from = positions.get(edge.from);
          const to = positions.get(edge.to);
          if (!from || !to) return null;
          const x1 = from.x + NODE_W;
          const y1 = from.y + NODE_H / 2;
          const x2 = to.x;
          const y2 = to.y + NODE_H / 2;
          const cx = (x1 + x2) / 2;
          return (
            <path
              key={`${edge.from}-${edge.to}-${idx}`}
              d={`M ${x1} ${y1} C ${cx} ${y1}, ${cx} ${y2}, ${x2} ${y2}`}
              fill="none"
              stroke="rgba(17,17,16,0.28)"
              strokeWidth={2}
              strokeDasharray="6 5"
              className="globe-arc-flow"
            />
          );
        })}

        {nodes.map((node) => {
          const pos = positions.get(node.id);
          if (!pos) return null;
          const tone = TONE_STYLE[node.tone] ?? TONE_STYLE.rule;
          const active = selectedId === node.id;
          return (
            <g
              key={node.id}
              onClick={() => onSelect(node.id)}
              className="cursor-pointer transition-transform hover:-translate-y-0.5"
              style={{ transformBox: "fill-box", transformOrigin: "center" }}
            >
              <rect
                x={pos.x}
                y={pos.y}
                width={NODE_W}
                height={NODE_H}
                rx={8}
                fill={tone.fill}
                stroke={active ? "#0B4F3A" : "rgba(17,17,16,0.22)"}
                strokeWidth={active ? 2 : 1.5}
              />
              <text
                x={pos.x + 14}
                y={pos.y + 30}
                fontSize={14.5}
                fontWeight={600}
                fill={tone.ink}
                fontFamily="Inter, sans-serif"
              >
                {node.title.length > 18 ? `${node.title.slice(0, 17)}…` : node.title}
              </text>
              <text
                x={pos.x + 14}
                y={pos.y + 52}
                fontSize={12}
                fontWeight={500}
                fill={tone.ink}
                fontFamily="JetBrains Mono, monospace"
              >
                {node.subtitle.length > 21
                  ? `${node.subtitle.slice(0, 20)}…`
                  : node.subtitle}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}

export function VisualWhiteboard({
  title,
  nodes,
  edges,
}: {
  title: string;
  nodes: VisualWhiteboardNode[];
  edges: VisualWhiteboardEdge[];
}) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [expanded, setExpanded] = useState(false);

  const selectedNode = useMemo(
    () => nodes.find((n) => n.id === selectedId) ?? null,
    [nodes, selectedId]
  );

  const patternId = useMemo(
    () => `wb-dots-${Math.random().toString(36).slice(2, 8)}`,
    []
  );

  return (
    <>
      <div className="rounded-[10px] border-[1.5px] border-[#111110]/20 bg-[#F6F4EE] shadow-[2px_2px_0_rgba(17,17,16,0.12)] overflow-hidden">
        <div className="px-3.5 py-2 bg-[#FFFFFF] border-b border-[#111110]/15 flex items-center justify-between gap-2">
          <span className="text-sm font-semibold text-[#111110] truncate">
            {title}
          </span>
          <button
            type="button"
            aria-label="Expand whiteboard"
            onClick={() => setExpanded(true)}
            className="h-9 w-9 rounded-[8px] border-[1.5px] border-[#111110]/20 bg-[#FAF9F6] text-[#111110] hover:bg-[#F1EFE9] flex items-center justify-center cursor-pointer"
          >
            <Maximize2 size={15} />
          </button>
        </div>

        <WhiteboardCanvas
          nodes={nodes}
          edges={edges}
          patternId={patternId}
          selectedId={selectedId}
          onSelect={(id) => setSelectedId((prev) => (prev === id ? null : id))}
        />

        {selectedNode && (
          <div className="px-4 py-3.5 bg-[#FFFFFF] border-t-[1.5px] border-[#111110]/18 flex items-start justify-between gap-3 fade-slide-in">
            <div className="grid gap-1.5">
              <strong className="text-sm font-semibold text-[#111110]">
                {selectedNode.title}
              </strong>
              <p className="m-0 text-sm text-[#3D3C38] leading-relaxed">
                {selectedNode.details}
              </p>
              {selectedNode.sourceUrl && selectedNode.sourceTitle && (
                <a
                  href={selectedNode.sourceUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-xs font-medium text-[#0B4F3A] underline underline-offset-2"
                >
                  <span>{selectedNode.sourceTitle}</span>
                  <ExternalLink size={12} />
                </a>
              )}
            </div>
            <button
              type="button"
              aria-label="Close"
              onClick={() => setSelectedId(null)}
              className="h-9 w-9 shrink-0 rounded-[8px] border-[1.5px] border-[#111110]/20 bg-[#FAF9F6] text-[#111110] hover:bg-[#F1EFE9] flex items-center justify-center cursor-pointer"
            >
              <X size={15} />
            </button>
          </div>
        )}
      </div>

      <Dialog open={expanded} onOpenChange={setExpanded}>
        <DialogContent className="max-w-4xl bg-[#FAF9F6] border-[1.5px] border-[#111110]/25 text-[#111110] rounded-[10px]">
          <DialogHeader>
            <DialogTitle className="font-serif-display text-2xl text-[#111110]">
              {title}
            </DialogTitle>
          </DialogHeader>
          <div className="rounded-[10px] border-[1.5px] border-[#111110]/20 bg-[#F6F4EE] overflow-hidden">
            <WhiteboardCanvas
              nodes={nodes}
              edges={edges}
              patternId={`${patternId}-lg`}
              selectedId={selectedId}
              onSelect={(id) => setSelectedId((prev) => (prev === id ? null : id))}
            />
            {selectedNode && (
              <div className="px-4 py-3.5 bg-[#FFFFFF] border-t-[1.5px] border-[#111110]/18 grid gap-1.5">
                <strong className="text-sm font-semibold text-[#111110]">
                  {selectedNode.title}
                </strong>
                <p className="m-0 text-sm text-[#3D3C38] leading-relaxed">
                  {selectedNode.details}
                </p>
                {selectedNode.sourceUrl && selectedNode.sourceTitle && (
                  <a
                    href={selectedNode.sourceUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-xs font-medium text-[#0B4F3A] underline underline-offset-2"
                  >
                    <span>{selectedNode.sourceTitle}</span>
                    <ExternalLink size={12} />
                  </a>
                )}
              </div>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
