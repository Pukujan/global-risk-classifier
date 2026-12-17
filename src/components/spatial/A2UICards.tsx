import { Box, MessageSquare, Sparkles } from "lucide-react";
import type { A2UIChoiceCard } from "../../../server/tanstackAiStream.js";

export function A2UIChoiceDeck({
  choices,
  tone = "telemetry",
  onLoadInBlueprint,
  onDeepDive,
}: {
  choices: A2UIChoiceCard[];
  tone?: "clarity" | "telemetry";
  onLoadInBlueprint: (choice: A2UIChoiceCard) => void;
  onDeepDive: (choice: A2UIChoiceCard) => void;
}) {
  if (!choices || choices.length === 0) return null;
  const isClarity = tone === "clarity";

  return (
    <div className="grid gap-2 pt-1 fade-slide-in">
      <div className={`flex items-center gap-1.5 text-[11px] font-semibold ${isClarity ? "text-[#15368A]" : "text-[#78D5E3]"}`}>
        <Sparkles size={12} className={isClarity ? "text-[#15368A]" : "text-[#78D5E3]"} />
        <span>Explore in 3D</span>
      </div>
      <div className="grid gap-2">
        {choices.map((c) => (
          <div
            key={c.id}
            className={`rounded-[10px] border p-3 grid gap-2 transition-colors ${
              isClarity
                ? "border-[#DCE3EE] bg-[#F8FAFC] hover:border-[#15368A]"
                : "border-[#1E2936] bg-[#0E141C] hover:border-[#78D5E3]/55"
            }`}
          >
            <div className="flex items-start justify-between gap-2">
              <div className={`text-xs font-semibold leading-snug ${isClarity ? "text-[#0F172A]" : "text-[#F1F5F9]"}`}>
                {c.title}
              </div>
              <span
                className={`font-mono-code text-[10px] px-1.5 py-0.5 rounded-[5px] border shrink-0 ${
                  isClarity
                    ? "border-[#15368A]/25 bg-[#EEF2F7] text-[#15368A]"
                    : "border-[#78D5E3]/35 bg-[#78D5E3]/10 text-[#78D5E3]"
                }`}
              >
                {c.tag}
              </span>
            </div>

            {c.summary && (
              <p className={`m-0 text-xs leading-relaxed ${isClarity ? "text-[#475569]" : "text-[#94A3B8]"}`}>
                {c.summary}
              </p>
            )}

            {c.keyAngle && (
              <div className={`text-[11px] leading-snug ${isClarity ? "text-[#15368A]" : "text-[#78D5E3]"}`}>
                {c.keyAngle}
              </div>
            )}

            <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
              <button
                type="button"
                onClick={() => onLoadInBlueprint(c)}
                className={`px-2.5 py-1.5 rounded-[7px] border text-[11px] font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                  isClarity
                    ? "border-[#15368A] bg-[#15368A] text-[#FFFFFF] hover:bg-[#0F296B]"
                    : "border-[#78D5E3]/55 bg-[#78D5E3]/14 text-[#78D5E3] hover:bg-[#78D5E3]/24"
                }`}
              >
                <Box size={12} />
                <span>Load 3D Blueprint</span>
              </button>
              <button
                type="button"
                onClick={() => onDeepDive(c)}
                className={`px-2.5 py-1.5 rounded-[7px] border text-[11px] font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                  isClarity
                    ? "border-[#DCE3EE] bg-[#FFFFFF] text-[#0F172A] hover:border-[#15368A]"
                    : "border-[#94C5E8]/26 bg-[#081118]/85 text-[#EBF4FA] hover:border-[#38BDF8]"
                }`}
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
