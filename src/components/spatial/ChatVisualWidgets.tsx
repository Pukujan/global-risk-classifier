import { useState } from "react";
import {
  AlertTriangle,
  ArrowUpRight,
  BarChart3,
  BookOpen,
  Box,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ClipboardCheck,
  Compass,
  ExternalLink,
  FileDown,
  GitCompare,
  Globe,
  Info,
  Layers,
  ShieldCheck,
} from "lucide-react";
import type { AgentUiPayload } from "../../../server/tanstackAiStream.js";

export type ChatQuickAction = "blueprint" | "globe" | "walk" | "hub" | "export";

type MiniDrawerKey = "metrics" | "comparison" | "checklist" | "sources";

const ACTION_META: Record<
  ChatQuickAction,
  { label: string; icon: typeof Box }
> = {
  blueprint: { label: "3D Blueprint", icon: Box },
  globe: { label: "Globe Route", icon: Globe },
  walk: { label: "Guided Walk", icon: Compass },
  hub: { label: "Risk Hub", icon: Layers },
  export: { label: "PDF Brief", icon: FileDown },
};

function normalizeCompare(text: string): string {
  return text.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

export function ChatVisualWidgets({
  agentUi,
  sources = [],
  answerText = "",
  tone = "telemetry",
  hasSources = false,
  hasActiveProduct = false,
  streaming = false,
  onNavigateAction,
}: {
  agentUi?: AgentUiPayload | null;
  sources?: Array<{ title: string; url: string; kind?: string }>;
  answerText?: string;
  tone?: "clarity" | "telemetry";
  hasSources?: boolean;
  hasActiveProduct?: boolean;
  streaming?: boolean;
  onNavigateAction?: (action: ChatQuickAction) => void;
}) {
  const isClarity = tone === "clarity";
  const [openSections, setOpenSections] = useState<Record<MiniDrawerKey, boolean>>({
    metrics: false,
    comparison: false,
    checklist: false,
    sources: false,
  });

  const toggleSection = (key: MiniDrawerKey) => {
    setOpenSections((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const validSources = sources.filter((s) => s.url && /^https?:\/\//i.test(s.url));
  const hasAnySection =
    Boolean(agentUi?.takeaway) ||
    Boolean(agentUi?.metrics?.length) ||
    Boolean(agentUi?.comparison?.length) ||
    Boolean(agentUi?.checklist?.length) ||
    validSources.length > 0;

  if (!hasAnySection && (streaming || !hasActiveProduct)) return null;

  const normAnswer = normalizeCompare(answerText);
  const normTakeawayBody = normalizeCompare(agentUi?.takeaway?.body ?? "");
  const normTakeawayTitle = normalizeCompare(agentUi?.takeaway?.title ?? "");
  const takeawayBodyDuplicate =
    normTakeawayBody.length > 0 &&
    normAnswer.length > 0 &&
    (normAnswer.includes(normTakeawayBody) || normTakeawayBody.includes(normAnswer));
  const showFullTakeaway = Boolean(agentUi?.takeaway && !takeawayBodyDuplicate);
  const showHeadlineOnly = Boolean(
    agentUi?.takeaway?.title &&
      takeawayBodyDuplicate &&
      !normAnswer.includes(normTakeawayTitle)
  );

  const metrics = agentUi?.metrics ?? [];
  const comparisons = agentUi?.comparison ?? [];
  const checklist = agentUi?.checklist ?? [];
  const requiredCount = checklist.filter((item) => item.priority === "must").length;
  const hasVerifiedMetric = metrics.some((m) => m.source === "verified");
  const allMetricsVerified = metrics.length > 0 && metrics.every((m) => m.source === "verified");

  const metricToneDot = (t?: "neutral" | "good" | "warn" | "risk") => {
    if (t === "good") return "bg-[#10B981]";
    if (t === "warn") return "bg-[#F59E0B]";
    if (t === "risk") return "bg-[#EF4444]";
    return isClarity ? "bg-[#15368A]" : "bg-[#78D5E3]";
  };

  const takeawayStyle = (t?: "info" | "warn" | "success") => {
    if (isClarity) {
      if (t === "warn") {
        return "border-[#D97706]/35 border-l-[3px] border-l-[#D97706] bg-[#FFFBEB] text-[#0F172A]";
      }
      if (t === "success") {
        return "border-[#059669]/35 border-l-[3px] border-l-[#059669] bg-[#ECFDF5] text-[#0F172A]";
      }
      return "border-[#15368A]/25 border-l-[3px] border-l-[#15368A] bg-[#EEF2F7]/75 text-[#0F172A]";
    }
    if (t === "warn") {
      return "border-[#F59E0B]/40 border-l-[3px] border-l-[#F59E0B] bg-[#3B2609]/45 text-[#F1F5F9]";
    }
    if (t === "success") {
      return "border-[#10B981]/40 border-l-[3px] border-l-[#10B981] bg-[#064E3B]/40 text-[#F1F5F9]";
    }
    return "border-[#78D5E3]/30 border-l-[3px] border-l-[#78D5E3] bg-[#0D1924]/90 text-[#F1F5F9]";
  };

  const TakeawayIcon =
    agentUi?.takeaway?.tone === "warn"
      ? AlertTriangle
      : agentUi?.takeaway?.tone === "success"
      ? ShieldCheck
      : Info;

  const drawerShellCls = isClarity
    ? "rounded-[9px] border border-[#DCE3EE] bg-[#F8FAFC] overflow-hidden"
    : "rounded-[9px] border border-[#1E2936] bg-[#0B121A]/90 overflow-hidden";

  const drawerTriggerCls = isClarity
    ? "w-full px-3 py-2 flex items-center justify-between gap-2 text-left text-xs font-medium text-[#0F172A] hover:bg-[#EEF2F7]/80 cursor-pointer transition-colors"
    : "w-full px-3 py-2 flex items-center justify-between gap-2 text-left text-xs font-medium text-[#F1F5F9] hover:bg-[#131F2C]/80 cursor-pointer transition-colors";

  const drawerBodyBorderCls = isClarity
    ? "border-t border-[#DCE3EE] p-2.5"
    : "border-t border-[#1E2936] p-2.5";

  const iconAccentCls = isClarity ? "text-[#15368A]" : "text-[#78D5E3]";
  const mutedCls = isClarity ? "text-[#5B677A]" : "text-[#94A3B8]";

  return (
    <div className="grid gap-1.5 fade-slide-in">
      {/* Deduplicated Takeaway: full card only if distinct from chat prose; slim headline if prose already matches body */}
      {showFullTakeaway && agentUi?.takeaway && (
        <div
          className={`rounded-[9px] border px-3 py-2 grid gap-1 ${takeawayStyle(
            agentUi.takeaway.tone
          )}`}
        >
          <div className="flex items-center gap-1.5 text-xs font-semibold">
            <TakeawayIcon
              size={13}
              className={
                agentUi.takeaway.tone === "warn"
                  ? isClarity
                    ? "text-[#B45309]"
                    : "text-[#FBBF24]"
                  : agentUi.takeaway.tone === "success"
                  ? isClarity
                    ? "text-[#047857]"
                    : "text-[#34D399]"
                  : iconAccentCls
              }
            />
            <span>{agentUi.takeaway.title}</span>
          </div>
          {agentUi.takeaway.body && (
            <p
              className={`m-0 text-xs leading-relaxed ${
                isClarity ? "text-[#334155]" : "text-[#C4D7E6]"
              }`}
            >
              {agentUi.takeaway.body}
            </p>
          )}
        </div>
      )}

      {showHeadlineOnly && agentUi?.takeaway && (
        <div
          className={`rounded-[8px] border px-2.5 py-1.5 flex items-center gap-1.5 text-[11.5px] font-semibold ${takeawayStyle(
            agentUi.takeaway.tone
          )}`}
        >
          <TakeawayIcon size={12} className={iconAccentCls} />
          <span className="truncate">{agentUi.takeaway.title}</span>
        </div>
      )}

      {/* Collapsible Mini-Drawer 1: Key Figures */}
      {metrics.length > 0 && (
        <div className={drawerShellCls}>
          <button
            type="button"
            aria-expanded={openSections.metrics}
            onClick={() => toggleSection("metrics")}
            className={drawerTriggerCls}
          >
            <span className="inline-flex items-center gap-1.5 min-w-0">
              <BarChart3 size={13} className={`${iconAccentCls} shrink-0`} />
              <span className="truncate font-semibold">Key Figures ({metrics.length})</span>
            </span>
            <span className="inline-flex items-center gap-1.5 shrink-0">
              <span
                className={`text-[9.5px] font-mono-code px-1.5 py-0.5 rounded-[4px] border ${
                  allMetricsVerified
                    ? isClarity
                      ? "border-[#059669]/30 bg-[#ECFDF5] text-[#047857]"
                      : "border-[#10B981]/35 bg-[#064E3B]/45 text-[#6EE7B7]"
                    : isClarity
                    ? "border-[#DCE3EE] bg-[#FFFFFF] text-[#5B677A]"
                    : "border-[#1E2936] bg-[#0E141C] text-[#94A3B8]"
                }`}
              >
                {allMetricsVerified
                  ? "Verified"
                  : hasVerifiedMetric
                  ? "Mixed"
                  : "Est."}
              </span>
              {openSections.metrics ? (
                <ChevronDown size={13} className={mutedCls} />
              ) : (
                <ChevronRight size={13} className={mutedCls} />
              )}
            </span>
          </button>

          {openSections.metrics && (
            <div className={`${drawerBodyBorderCls} grid grid-cols-2 gap-2`}>
              {metrics.map((m, idx) => (
                <div
                  key={`${m.label}-${idx}`}
                  className={`rounded-[8px] border px-2.5 py-2 grid gap-1 min-w-0 ${
                    isClarity
                      ? "border-[#DCE3EE] bg-[#FFFFFF]"
                      : "border-[#1E2936] bg-[#0E141C]"
                  }`}
                >
                  <div className="flex items-center justify-between gap-1.5">
                    <span
                      className={`inline-flex items-center gap-1.5 text-[10.5px] font-medium truncate ${mutedCls}`}
                    >
                      <span
                        aria-hidden
                        className={`size-1.5 rounded-full shrink-0 ${metricToneDot(m.tone)}`}
                      />
                      <span className="truncate">{m.label}</span>
                    </span>
                    <span
                      className={`text-[9.5px] font-mono-code px-1 py-0.5 rounded-[4px] border shrink-0 ${
                        m.source === "verified"
                          ? isClarity
                            ? "border-[#059669]/30 bg-[#ECFDF5] text-[#047857]"
                            : "border-[#10B981]/35 bg-[#064E3B]/45 text-[#6EE7B7]"
                          : isClarity
                          ? "border-[#DCE3EE] bg-[#F8FAFC] text-[#5B677A]"
                          : "border-[#1E2936] bg-[#070A0E] text-[#94A3B8]"
                      }`}
                    >
                      {m.source === "verified" ? "Verified" : "Est."}
                    </span>
                  </div>
                  <div
                    className={`text-[13px] font-semibold tracking-tight tabular-nums leading-snug break-words ${
                      isClarity ? "text-[#0F172A]" : "text-[#F1F5F9]"
                    }`}
                  >
                    {m.value}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Collapsible Mini-Drawer 2: Comparisons */}
      {comparisons.length > 0 && (
        <div className={drawerShellCls}>
          <button
            type="button"
            aria-expanded={openSections.comparison}
            onClick={() => toggleSection("comparison")}
            className={drawerTriggerCls}
          >
            <span className="inline-flex items-center gap-1.5 min-w-0">
              <GitCompare size={13} className={`${iconAccentCls} shrink-0`} />
              <span className="truncate font-semibold">
                Comparisons ({comparisons.length} option{comparisons.length === 1 ? "" : "s"})
              </span>
            </span>
            {openSections.comparison ? (
              <ChevronDown size={13} className={`${mutedCls} shrink-0`} />
            ) : (
              <ChevronRight size={13} className={`${mutedCls} shrink-0`} />
            )}
          </button>

          {openSections.comparison && (
            <div className={`${drawerBodyBorderCls} grid gap-2`}>
              {comparisons.map((opt, idx) => (
                <div
                  key={`${opt.name}-${idx}`}
                  className={`rounded-[8px] border p-2.5 grid gap-1.5 ${
                    isClarity
                      ? "border-[#DCE3EE] bg-[#FFFFFF]"
                      : "border-[#1E2936] bg-[#0C141D]"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`text-xs font-semibold ${
                        isClarity ? "text-[#0F172A]" : "text-[#F1F5F9]"
                      }`}
                    >
                      {opt.name}
                    </span>
                    {opt.badge && (
                      <span
                        className={`px-1.5 py-0.5 rounded-[5px] border text-[10px] font-semibold shrink-0 ${
                          isClarity
                            ? "border-[#15368A]/25 bg-[#EEF2F7] text-[#15368A]"
                            : "border-[#78D5E3]/35 bg-[#78D5E3]/12 text-[#78D5E3]"
                        }`}
                      >
                        {opt.badge}
                      </span>
                    )}
                  </div>

                  {typeof opt.riskScore === "number" && (
                    <div className="flex items-center gap-2">
                      <div
                        className={`h-1.5 flex-1 rounded-full overflow-hidden ${
                          isClarity ? "bg-[#E2E8F0]" : "bg-[#1E2936]"
                        }`}
                      >
                        <div
                          className={`h-full rounded-full ${
                            opt.riskScore >= 65
                              ? "bg-[#EF4444]"
                              : opt.riskScore >= 40
                              ? "bg-[#F59E0B]"
                              : "bg-[#10B981]"
                          }`}
                          style={{ width: `${Math.max(8, Math.min(100, opt.riskScore))}%` }}
                        />
                      </div>
                      <span className={`text-[10.5px] font-mono-code tabular-nums shrink-0 ${mutedCls}`}>
                        Risk {opt.riskScore}/100
                      </span>
                    </div>
                  )}

                  <p
                    className={`m-0 text-xs leading-relaxed ${
                      isClarity ? "text-[#334155]" : "text-[#C4D7E6]"
                    }`}
                  >
                    {opt.verdict}
                  </p>

                  {opt.pros.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 pt-0.5">
                      {opt.pros.map((pro, pIdx) => (
                        <span
                          key={pIdx}
                          className={`inline-flex items-center gap-1 text-[11px] px-1.5 py-0.5 rounded-[5px] ${
                            isClarity
                              ? "bg-[#ECFDF5] text-[#047857]"
                              : "bg-[#064E3B]/40 text-[#6EE7B7]"
                          }`}
                        >
                          <CheckCircle2 size={10} className="shrink-0" />
                          <span>{pro}</span>
                        </span>
                      ))}
                    </div>
                  )}

                  {opt.tradeoff && (
                    <div
                      className={`text-[11px] leading-snug ${
                        isClarity ? "text-[#B45309]" : "text-[#FBBF24]"
                      }`}
                    >
                      Catch: {opt.tradeoff}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Collapsible Mini-Drawer 3: Action Checklist */}
      {checklist.length > 0 && (
        <div className={drawerShellCls}>
          <button
            type="button"
            aria-expanded={openSections.checklist}
            onClick={() => toggleSection("checklist")}
            className={drawerTriggerCls}
          >
            <span className="inline-flex items-center gap-1.5 min-w-0">
              <ClipboardCheck size={13} className={`${iconAccentCls} shrink-0`} />
              <span className="truncate font-semibold">
                Action Checklist ({checklist.length} step{checklist.length === 1 ? "" : "s"})
              </span>
            </span>
            <span className="inline-flex items-center gap-1.5 shrink-0">
              {requiredCount > 0 && (
                <span
                  className={`text-[9.5px] font-semibold uppercase px-1.5 py-0.5 rounded-[4px] ${
                    isClarity
                      ? "bg-[#FEF2F2] text-[#B91C1C]"
                      : "bg-[#7F1D1D]/45 text-[#FCA5A5]"
                  }`}
                >
                  {requiredCount} required
                </span>
              )}
              {openSections.checklist ? (
                <ChevronDown size={13} className={mutedCls} />
              ) : (
                <ChevronRight size={13} className={mutedCls} />
              )}
            </span>
          </button>

          {openSections.checklist && (
            <div className={`${drawerBodyBorderCls} grid gap-1.5`}>
              {checklist.map((item, idx) => (
                <div
                  key={`${item.title}-${idx}`}
                  className={`rounded-[7px] border px-2.5 py-2 flex items-start justify-between gap-2 ${
                    isClarity
                      ? "border-[#E2E8F0] bg-[#FFFFFF]"
                      : "border-[#1E2936] bg-[#0E141C]"
                  }`}
                >
                  <div className="min-w-0 grid gap-0.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={`text-[9.5px] font-semibold uppercase px-1.5 py-0.5 rounded-[4px] ${
                          item.priority === "must"
                            ? isClarity
                              ? "bg-[#FEF2F2] text-[#B91C1C]"
                              : "bg-[#7F1D1D]/45 text-[#FCA5A5]"
                            : isClarity
                            ? "bg-[#EEF2F7] text-[#15368A]"
                            : "bg-[#1E2936] text-[#94A3B8]"
                        }`}
                      >
                        {item.priority === "must"
                          ? "Required"
                          : item.priority === "optional"
                          ? "Optional"
                          : "Recommended"}
                      </span>
                      <span
                        className={`text-xs font-semibold ${
                          isClarity ? "text-[#0F172A]" : "text-[#F1F5F9]"
                        }`}
                      >
                        {item.title}
                      </span>
                    </div>
                    {item.detail && (
                      <span className={`text-[11px] leading-snug ${mutedCls}`}>
                        {item.detail}
                      </span>
                    )}
                  </div>

                  {item.action && onNavigateAction && (
                    <button
                      type="button"
                      onClick={() => onNavigateAction(item.action!)}
                      className={`shrink-0 px-2 py-1 rounded-[6px] border text-[10.5px] font-semibold inline-flex items-center gap-1 cursor-pointer transition-colors ${
                        isClarity
                          ? "border-[#DCE3EE] bg-[#F5F7FA] text-[#15368A] hover:border-[#15368A]"
                          : "border-[#78D5E3]/35 bg-[#081118] text-[#78D5E3] hover:border-[#78D5E3]"
                      }`}
                    >
                      <span>{ACTION_META[item.action].label}</span>
                      <ArrowUpRight size={10} />
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Collapsible Mini-Drawer 4: Verified Sources */}
      {validSources.length > 0 && (
        <div className={drawerShellCls}>
          <button
            type="button"
            aria-expanded={openSections.sources}
            onClick={() => toggleSection("sources")}
            className={drawerTriggerCls}
          >
            <span className="inline-flex items-center gap-1.5 min-w-0">
              <BookOpen size={13} className={`${iconAccentCls} shrink-0`} />
              <span className="truncate font-semibold">Sources ({validSources.length})</span>
            </span>
            {openSections.sources ? (
              <ChevronDown size={13} className={`${mutedCls} shrink-0`} />
            ) : (
              <ChevronRight size={13} className={`${mutedCls} shrink-0`} />
            )}
          </button>

          {openSections.sources && (
            <div className={`${drawerBodyBorderCls} grid gap-1.5`}>
              {validSources.map((src, idx) => (
                <a
                  key={`${src.url}-${idx}`}
                  href={src.url}
                  target="_blank"
                  rel="noreferrer"
                  className={`rounded-[7px] border px-2.5 py-1.5 flex items-center justify-between gap-2 text-xs transition-colors ${
                    isClarity
                      ? "border-[#E2E8F0] bg-[#FFFFFF] text-[#0F172A] hover:border-[#15368A] hover:text-[#15368A]"
                      : "border-[#1E2936] bg-[#0E141C] text-[#E2E8F0] hover:border-[#78D5E3]/60 hover:text-[#78D5E3]"
                  }`}
                >
                  <span className="truncate font-medium">{src.title}</span>
                  <ExternalLink size={11} className={`${mutedCls} shrink-0`} />
                </a>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Compact Quick Workspace Jump Row */}
      {!streaming && onNavigateAction && hasActiveProduct && (
        <div className="flex flex-wrap items-center justify-between gap-1.5 pt-0.5">
          <div className="flex flex-wrap items-center gap-1">
            {(["blueprint", "globe", "hub", "export"] as ChatQuickAction[]).map(
              (act) => {
                const Icon = ACTION_META[act].icon;
                return (
                  <button
                    key={act}
                    type="button"
                    onClick={() => onNavigateAction(act)}
                    className={`px-2 py-1 rounded-[6px] border text-[10.5px] font-medium inline-flex items-center gap-1 cursor-pointer transition-colors ${
                      isClarity
                        ? "border-[#DCE3EE] bg-[#FFFFFF] text-[#334155] hover:border-[#15368A] hover:text-[#15368A]"
                        : "border-[#1E2936] bg-[#0D1620] text-[#94A3B8] hover:border-[#78D5E3]/60 hover:text-[#78D5E3]"
                    }`}
                  >
                    <Icon size={10} />
                    <span>{ACTION_META[act].label}</span>
                  </button>
                );
              }
            )}
          </div>
          {!hasSources && validSources.length === 0 && (
            <span className={`text-[10px] ${mutedCls}`}>
              Upload supplier docs for verified numbers
            </span>
          )}
        </div>
      )}
    </div>
  );
}
