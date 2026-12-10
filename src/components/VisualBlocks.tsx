import { useState } from "react";
import { ExternalLink } from "lucide-react";
import { VisualWhiteboard } from "./VisualWhiteboard.js";
import type { VisualBlock } from "../../server/types.js";

export function VisualBlockView({ block }: { block: VisualBlock }) {
  const [selectedPart, setSelectedPart] = useState(
    block.anatomy?.parts[0]?.id ?? ""
  );
  const [selectedBranch, setSelectedBranch] = useState(
    block.branch?.options[0]?.id ?? ""
  );

  if (block.type === "whiteboard" && block.whiteboard) {
    return (
      <VisualWhiteboard
        title={block.title}
        nodes={block.whiteboard.nodes}
        edges={block.whiteboard.edges}
      />
    );
  }

  if (block.type === "comparison" && block.comparison) {
    return (
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {block.comparison.map((row, idx) => (
          <div
            key={`${row.name}-${idx}`}
            className="rounded-[10px] border-[1.5px] border-[#111110]/20 bg-[#FFFFFF] shadow-[2px_2px_0_rgba(17,17,16,0.12)] overflow-hidden"
          >
            <div
              className={`px-3.5 py-2.5 flex items-center justify-between gap-2 border-b border-[#111110]/15 ${
                row.coverage === "unreviewed"
                  ? "bg-[#EFECE4] text-[#3D3C38]"
                  : "bg-[#D7ECE2] text-[#083D2C]"
              }`}
            >
              <span className="text-sm font-semibold">{row.name}</span>
              <span className="font-mono-code text-xs font-medium">
                {row.code}
              </span>
            </div>
            <div className="p-3.5 grid gap-2 text-sm text-[#3D3C38]">
              <p className="m-0 leading-relaxed">{row.explanation}</p>
              {row.sourceUrl && row.sourceTitle && (
                <a
                  href={row.sourceUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-xs font-medium text-[#0B4F3A] underline underline-offset-2"
                >
                  <span>{row.sourceTitle}</span>
                  <ExternalLink size={12} />
                </a>
              )}
            </div>
          </div>
        ))}
      </div>
    );
  }

  if (block.type === "anatomy" && block.anatomy) {
    const active =
      block.anatomy.parts.find((p) => p.id === selectedPart) ??
      block.anatomy.parts[0];
    return (
      <div className="rounded-[10px] border-[1.5px] border-[#111110]/20 bg-[#FFFFFF] shadow-[2px_2px_0_rgba(17,17,16,0.12)] p-4 grid gap-3">
        <div className="grid grid-cols-3 gap-2.5">
          {block.anatomy.parts.map((part) => {
            const on = part.id === active?.id;
            return (
              <button
                key={part.id}
                type="button"
                onClick={() => setSelectedPart(part.id)}
                className={`min-h-[68px] p-2.5 rounded-[8px] border-[1.5px] text-left flex flex-col justify-between cursor-pointer transition-colors ${
                  on
                    ? "bg-[#D7ECE2] text-[#083D2C] border-[#083D2C]/35"
                    : "bg-[#F1EFE9] text-[#111110] border-[#111110]/18 hover:bg-[#E8E4DA]"
                }`}
              >
                <span className="text-sm font-semibold">{part.label}</span>
                <span className="font-mono-code text-xs">{part.code}</span>
              </button>
            );
          })}
        </div>
        {active && (
          <p className="m-0 text-sm text-[#3D3C38] leading-relaxed">
            {active.explanation}
          </p>
        )}
      </div>
    );
  }

  if (block.type === "branch" && block.branch) {
    const active =
      block.branch.options.find((o) => o.id === selectedBranch) ??
      block.branch.options[0];
    return (
      <div className="rounded-[10px] border-[1.5px] border-[#111110]/20 bg-[#FFFFFF] shadow-[2px_2px_0_rgba(17,17,16,0.12)] p-4 grid gap-3">
        <div className="grid grid-cols-2 gap-2">
          {block.branch.options.map((opt) => {
            const on = opt.id === active?.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => setSelectedBranch(opt.id)}
                className={`min-h-[44px] px-3 rounded-[8px] border-[1.5px] text-sm font-semibold cursor-pointer transition-colors ${
                  on
                    ? "bg-[#0B4F3A] text-[#FAF9F6] border-[#0B4F3A]"
                    : "bg-[#FAF9F6] text-[#111110] border-[#111110]/20 hover:bg-[#F1EFE9]"
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
        {active && (
          <p className="m-0 text-sm text-[#3D3C38] leading-relaxed">
            {active.explanation}
          </p>
        )}
      </div>
    );
  }

  return null;
}
