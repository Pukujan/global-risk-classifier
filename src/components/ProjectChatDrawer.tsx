import { useMemo, useState } from "react";
import {
  Check,
  ChevronDown,
  ChevronRight,
  ExternalLink,
  FolderOpen,
  Plus,
  Share2,
  Trash2,
} from "lucide-react";
import type { ChatSession } from "../../server/types.js";

function classifyProject(session: ChatSession): string {
  const prodType = session.selectedProduct?.type ?? "";
  const title = session.title.toLowerCase();
  if (
    prodType === "semiconductor" ||
    /\b(chip|silicon|semi|hardware|wafer|gpu)\b/.test(title)
  ) {
    return "Silicon & Hardware";
  }
  if (
    prodType === "replacement_battery" ||
    prodType === "charger" ||
    /\b(battery|charger|lithium)\b/.test(title)
  ) {
    return "Batteries & Power";
  }
  if (prodType === "ebike" || /\b(e-?bike|ebike|bike)\b/.test(title)) {
    return "E-bike & Mobility";
  }
  return "Custom Research";
}

export function ProjectChatDrawer({
  sessions,
  activeSessionId,
  shareCopied,
  examples = [],
  tone = "telemetry",
  onStartNew,
  onOpenSession,
  onDeleteSession,
  onRunExample,
  onCopyShareBrief,
  onOpenOntology,
}: {
  sessions: ChatSession[];
  activeSessionId: string | null;
  shareCopied: boolean;
  examples?: Array<{ id: string; label: string; prompt: string }>;
  tone?: "clarity" | "telemetry";
  onStartNew: () => void;
  onOpenSession: (session: ChatSession) => void;
  onDeleteSession: (sessionId: string) => void;
  onRunExample?: (prompt: string) => void;
  onCopyShareBrief: () => void;
  onOpenOntology: () => void;
}) {
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const isClarity = tone === "clarity";

  const grouped = useMemo(() => {
    const map = new Map<string, ChatSession[]>();
    for (const s of sessions) {
      const group = classifyProject(s);
      const list = map.get(group) ?? [];
      list.push(s);
      map.set(group, list);
    }
    return Array.from(map.entries());
  }, [sessions]);

  return (
    <div
      className={`flex-1 flex flex-col gap-3 p-3.5 overflow-hidden ${
        isClarity ? "bg-[#FFFFFF] text-[#0F172A]" : ""
      }`}
    >
      <div className="flex items-center gap-2 shrink-0">
        <button
          type="button"
          onClick={onStartNew}
          className={`flex-1 h-9 px-3 rounded-[8px] border text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors ${
            isClarity
              ? "border-[#15368A] bg-[#15368A] text-[#FFFFFF] hover:bg-[#0F296B]"
              : "border-[#00F59B]/55 bg-[#00F59B]/14 text-[#00F59B] hover:bg-[#00F59B]/22"
          }`}
        >
          <Plus size={14} />
          <span>New research</span>
        </button>
        <button
          type="button"
          onClick={onCopyShareBrief}
          className={`h-9 px-3 rounded-[8px] border text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors ${
            isClarity
              ? "border-[#DCE3EE] bg-[#F5F7FA] text-[#0F172A] hover:border-[#15368A]"
              : "border-[#94C5E8]/22 bg-[#0D1924] text-[#EBF4FA] hover:border-[#38BDF8]/50"
          }`}
        >
          {shareCopied ? (
            <Check size={14} className={isClarity ? "text-[#047857]" : "text-[#00F59B]"} />
          ) : (
            <Share2 size={14} className={isClarity ? "text-[#15368A]" : "text-[#38BDF8]"} />
          )}
          <span>{shareCopied ? "Copied" : "Share"}</span>
        </button>
      </div>

      <div className="flex-1 overflow-y-auto flex flex-col gap-3 pr-0.5">
        {grouped.map(([projectName, items]) => {
          const isClosed = Boolean(collapsed[projectName]);
          return (
            <div key={projectName} className="flex flex-col gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() =>
                  setCollapsed((prev) => ({
                    ...prev,
                    [projectName]: !prev[projectName],
                  }))
                }
                className={`flex items-center justify-between px-2.5 py-2 rounded-[7px] border text-xs font-semibold cursor-pointer shrink-0 ${
                  isClarity
                    ? "bg-[#F5F7FA] border-[#DCE3EE] text-[#0F172A] hover:border-[#15368A]/50"
                    : "bg-[#0D1924] border-[#94C5E8]/15 text-[#EBF4FA] hover:border-[#38BDF8]/40"
                }`}
              >
                <span className="flex items-center gap-1.5 truncate">
                  <FolderOpen size={13} className={isClarity ? "text-[#15368A] shrink-0" : "text-[#00F59B] shrink-0"} />
                  <span className="truncate">{projectName}</span>
                </span>
                <span className={`flex items-center gap-1 font-mono-code text-[11px] shrink-0 ${isClarity ? "text-[#5B677A]" : "text-[#90A8BC]"}`}>
                  <span>{items.length}</span>
                  {isClosed ? (
                    <ChevronRight size={13} />
                  ) : (
                    <ChevronDown size={13} />
                  )}
                </span>
              </button>

              {!isClosed && (
                <div className="flex flex-col gap-1">
                  {items.map((s) => (
                    <div
                      key={s.id}
                      className={`shrink-0 min-h-[42px] rounded-[8px] border flex items-center gap-1 pl-3 pr-1.5 transition-colors ${
                        s.id === activeSessionId
                          ? isClarity
                            ? "bg-[#EEF2F7] text-[#15368A] border-[#15368A]/45"
                            : "bg-[#00F59B]/14 text-[#00F59B] border-[#00F59B]/40"
                          : isClarity
                            ? "bg-[#FFFFFF] text-[#0F172A] border-[#DCE3EE] hover:border-[#15368A]/45"
                            : "bg-[#081118]/70 text-[#EBF4FA] border-[#94C5E8]/15 hover:border-[#38BDF8]/40"
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => onOpenSession(s)}
                        className="flex-1 min-w-0 text-left py-2 text-xs font-medium truncate cursor-pointer"
                      >
                        {s.title}
                      </button>
                      <button
                        type="button"
                        aria-label={`Delete ${s.title}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          onDeleteSession(s.id);
                        }}
                        className={`h-7 w-7 rounded-[6px] flex items-center justify-center cursor-pointer shrink-0 ${
                          isClarity
                            ? "text-[#5B677A] hover:text-[#DC2626] hover:bg-[#FEF2F2]"
                            : "text-[#90A8BC] hover:text-[#FECACA] hover:bg-[#3F1215]"
                        }`}
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </div>

      <div className={`pt-3 border-t grid gap-1.5 shrink-0 ${isClarity ? "border-[#DCE3EE]" : "border-[#94C5E8]/15"}`}>
        {examples.length > 0 && onRunExample && (
          <details
            className={`rounded-[8px] border px-2.5 py-1.5 ${
              isClarity
                ? "border-[#DCE3EE] bg-[#F5F7FA]"
                : "border-[#94C5E8]/15 bg-[#0D1924]/55"
            }`}
          >
            <summary
              className={`cursor-pointer text-xs font-semibold py-1 ${
                isClarity
                  ? "text-[#0F172A] hover:text-[#15368A]"
                  : "text-[#C2D6E6] hover:text-[#00F59B]"
              }`}
            >
              Starter example guides ({examples.length})
            </summary>
            <div className="mt-1.5 grid gap-1 pb-1">
              {examples.map((ex) => (
                <button
                  key={ex.id}
                  type="button"
                  onClick={() => onRunExample(ex.prompt)}
                  className={`w-full text-left px-2.5 py-1.5 rounded-[6px] border text-[11px] font-medium cursor-pointer transition-colors ${
                    isClarity
                      ? "border-[#DCE3EE] bg-[#FFFFFF] text-[#0F172A] hover:border-[#15368A] hover:text-[#15368A]"
                      : "border-[#94C5E8]/14 bg-[#081118]/80 text-[#C2D6E6] hover:border-[#00F59B]/50 hover:text-[#00F59B]"
                  }`}
                >
                  {ex.label}
                </button>
              ))}
            </div>
          </details>
        )}
        <button
          type="button"
          onClick={onOpenOntology}
          className={`w-full flex items-center justify-between px-3 py-2.5 rounded-[8px] border text-xs font-semibold cursor-pointer ${
            isClarity
              ? "border-[#DCE3EE] bg-[#F5F7FA] text-[#0F172A] hover:border-[#15368A]"
              : "border-[#94C5E8]/18 bg-[#0D1924]/75 text-[#EBF4FA] hover:border-[#38BDF8]/45"
          }`}
        >
          <span>Sources &amp; Ontology</span>
          <ChevronRight size={14} className={isClarity ? "text-[#5B677A]" : "text-[#90A8BC]"} />
        </button>
        <a
          href="/moodboard.html"
          target="_blank"
          rel="noreferrer"
          className={`w-full flex items-center justify-between px-3 py-2.5 rounded-[8px] border text-xs font-semibold ${
            isClarity
              ? "border-[#DCE3EE] bg-[#FFFFFF] text-[#15368A] hover:border-[#15368A]"
              : "border-[#94C5E8]/18 bg-[#0D1924]/75 text-[#00F59B] hover:border-[#00F59B]/45"
          }`}
        >
          <span>Brand Board</span>
          <ExternalLink size={14} />
        </a>
      </div>
    </div>
  );
}
