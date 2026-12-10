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
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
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
  onClose,
  onStartNew,
  onOpenSession,
  onDeleteSession,
  onCopyShareBrief,
  onOpenOntology,
}: {
  sessions: ChatSession[];
  activeSessionId: string | null;
  shareCopied: boolean;
  onClose: () => void;
  onStartNew: () => void;
  onOpenSession: (session: ChatSession) => void;
  onDeleteSession: (sessionId: string) => void;
  onCopyShareBrief: () => void;
  onOpenOntology: () => void;
}) {
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});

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
    <>
      <div
        onClick={onClose}
        className="fixed inset-0 bg-[#111110]/45 z-40"
      />
      <aside className="fixed inset-y-0 left-0 w-84 max-w-[88vw] bg-[#FFFFFF] border-r-[1.5px] border-[#111110]/22 z-50 flex flex-col p-4 gap-3 shadow-xl fade-slide-in">
        <div className="flex items-center justify-between shrink-0">
          <h2 className="font-serif-display text-2xl text-[#111110] m-0">
            Projects &amp; Chats
          </h2>
          <button
            type="button"
            aria-label="Close"
            onClick={onClose}
            className="h-9 w-9 rounded-[8px] border border-[#111110]/18 bg-[#FAF9F6] flex items-center justify-center text-[#111110] hover:bg-[#F1EFE9] cursor-pointer"
          >
            <X size={16} />
          </button>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <Button
            type="button"
            variant="brand"
            className="flex-1 justify-start"
            onClick={onStartNew}
          >
            <Plus size={15} />
            <span>New research</span>
          </Button>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={onCopyShareBrief}
          >
            {shareCopied ? <Check size={14} /> : <Share2 size={14} />}
            <span>{shareCopied ? "Copied" : "Share"}</span>
          </Button>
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
                  className="flex items-center justify-between px-2 py-1.5 rounded-[6px] bg-[#F1EFE9] text-xs font-semibold text-[#111110] hover:bg-[#E7E4DC] cursor-pointer shrink-0"
                >
                  <span className="flex items-center gap-1.5 truncate">
                    <FolderOpen size={13} className="text-[#0B4F3A] shrink-0" />
                    <span className="truncate">{projectName}</span>
                  </span>
                  <span className="flex items-center gap-1 text-[11px] text-[#3D3C38] shrink-0">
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
                        className={`shrink-0 min-h-[40px] rounded-[8px] border flex items-center gap-1 pl-3 pr-1.5 transition-colors ${
                          s.id === activeSessionId
                            ? "bg-[#D7ECE2] text-[#083D2C] border-[#083D2C]/25"
                            : "bg-[#FAF9F6] text-[#111110] border-[#111110]/14 hover:bg-[#F1EFE9]"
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
                          onClick={() => onDeleteSession(s.id)}
                          className="h-7 w-7 rounded-[6px] text-[#3D3C38] hover:text-[#7A2318] hover:bg-[#F8E3DF] flex items-center justify-center cursor-pointer shrink-0"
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

        <div className="pt-3 border-t border-[#111110]/14 grid gap-1.5 shrink-0">
          <button
            type="button"
            onClick={onOpenOntology}
            className="w-full flex items-center justify-between px-3 py-2.5 rounded-[8px] border border-[#111110]/16 bg-[#FAF9F6] text-xs font-semibold text-[#111110] hover:bg-[#F1EFE9] cursor-pointer"
          >
            <span>Sources &amp; Ontology</span>
            <ChevronRight size={14} className="text-[#3D3C38]" />
          </button>
          <a
            href="/moodboard.html"
            target="_blank"
            rel="noreferrer"
            onClick={onClose}
            className="w-full flex items-center justify-between px-3 py-2.5 rounded-[8px] border border-[#111110]/16 bg-[#FAF9F6] text-xs font-semibold text-[#0B4F3A] hover:bg-[#F1EFE9]"
          >
            <span>Brand Board</span>
            <ExternalLink size={14} />
          </a>
        </div>
      </aside>
    </>
  );
}
