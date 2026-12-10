import { Box, MessageSquare, Sparkles } from "lucide-react";
import type { A2UIChoiceCard } from "../../../server/tanstackAiStream.js";

export function A2UIChoiceDeck({
  choices,
  onLoadInBlueprint,
  onDeepDive,
}: {
  choices: A2UIChoiceCard[];
  onLoadInBlueprint: (choice: A2UIChoiceCard) => void;
  onDeepDive: (choice: A2UIChoiceCard) => void;
}) {
  if (!choices || choices.length === 0) return null;

  return (
    <div className="grid gap-2 pt-1 fade-slide-in">
      <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[#7DD3FC]">
        <Sparkles size={12} className="text-[#00F59B]" />
        <span>Explore in 3D</span>
      </div>
      <div className="grid gap-2">
        {choices.map((c) => (
          <div
            key={c.id}
            className="rounded-[10px] border border-[#38BDF8]/30 bg-[#0A1824]/90 hover:border-[#00F59B]/55 p-3 grid gap-2 transition-colors"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="text-xs font-semibold text-[#EBF4FA] leading-snug">
                {c.title}
              </div>
              <span className="font-mono-code text-[10px] px-1.5 py-0.5 rounded-[5px] border border-[#00F59B]/35 bg-[#00F59B]/10 text-[#00F59B] shrink-0">
                {c.tag}
              </span>
            </div>

            {c.summary && (
              <p className="m-0 text-xs text-[#C2D6E6] leading-relaxed">
                {c.summary}
              </p>
            )}

            {c.keyAngle && (
              <div className="text-[11px] text-[#7DD3FC] leading-snug">
                {c.keyAngle}
              </div>
            )}

            <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
              <button
                type="button"
                onClick={() => onLoadInBlueprint(c)}
                className="px-2.5 py-1.5 rounded-[7px] border border-[#00F59B]/55 bg-[#00F59B]/14 text-[#00F59B] hover:bg-[#00F59B]/24 text-[11px] font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
              >
                <Box size={12} />
                <span>Load 3D Blueprint</span>
              </button>
              <button
                type="button"
                onClick={() => onDeepDive(c)}
                className="px-2.5 py-1.5 rounded-[7px] border border-[#94C5E8]/26 bg-[#081118]/85 text-[#EBF4FA] hover:border-[#38BDF8] text-[11px] font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
              >
                <MessageSquare size={11} />
                <span>Compare rules &amp; hubs</span>
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
