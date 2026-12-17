import { useEffect, useRef, useState } from "react";
import {
  Activity,
  ArrowLeft,
  ArrowUpRight,
  Box,
  Check,
  ChevronDown,
  ChevronRight,
  Database,
  FileText,
  FileUp,
  FolderOpen,
  Glasses,
  Globe,
  MessageSquare,
  MoreHorizontal,
  Network,
  PanelLeftClose,
  PanelLeftOpen,
  Play,
  Scale,
  Share2,
  ShieldCheck,
  Ship,
  Terminal,
  TrendingUp,
  X,
} from "lucide-react";
import type { SpatialWorkspace } from "../../state/appMachine.js";
import { BrandWordmark } from "./BrandMark.js";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";

export type ActivePanelKind = "none" | "chat" | "location" | "projects" | "api";
export type ActiveOverlayKind = "none" | "route";
export type HubTabId =
  | "overview"
  | "suppliers"
  | "tariffs"
  | "rulings"
  | "logistics"
  | "uploads"
  | "benchmarks";

export interface WorkspaceShellNavProps {
  shellRef?: React.Ref<HTMLDivElement>;
  workspace: SpatialWorkspace;
  activeHubTab: HubTabId;
  productName: string;
  hasProduct: boolean;
  routeLabel: string;
  hasRoute: boolean;
  activePanel: ActivePanelKind;
  overlay: ActiveOverlayKind;
  walkLoading: boolean;
  shareCopied: boolean;
  railExpanded: boolean;
  isClaritySurface?: boolean;
  onSetSurfaceMode?: (mode: "friendly" | "technical") => void;
  onExportReport?: () => void;
  onToggleRailExpanded: () => void;
  onSelectWorkspace: (ws: SpatialWorkspace) => void;
  onSelectHubTab: (tab: HubTabId) => void;
  onEnterVrLab: () => void;
  onTogglePanel: (panel: Exclude<ActivePanelKind, "none">) => void;
  onToggleRouteOverlay: () => void;
  onCloseActiveLayer: () => void;
  onStartWalk: () => void;
  onShareBrief: () => void;
  routePopover?: React.ReactNode;
}

const STUDIO_ITEMS: Array<{
  id: SpatialWorkspace;
  label: string;
  icon: typeof Globe;
}> = [
  { id: "globe", label: "Globe", icon: Globe },
  { id: "blueprint", label: "Blueprint", icon: Box },
  { id: "graph", label: "3D Graph", icon: Network },
];

export const HUB_ITEMS: Array<{
  id: HubTabId;
  label: string;
  shortLabel: string;
  eyebrow: string;
  icon: typeof Activity;
}> = [
  { id: "overview", label: "Risk Overview", shortLabel: "Overview", eyebrow: "01 / RISK OVERVIEW", icon: Activity },
  { id: "suppliers", label: "Suppliers & Factories", shortLabel: "Suppliers", eyebrow: "02 / SUPPLIERS & SCREENING", icon: ShieldCheck },
  { id: "tariffs", label: "Trade & Duties", shortLabel: "Tariffs", eyebrow: "03 / TRADE FLOWS & DUTIES", icon: TrendingUp },
  { id: "rulings", label: "Customs Rulings", shortLabel: "Rulings", eyebrow: "04 / CUSTOMS & LAWS", icon: Scale },
  { id: "logistics", label: "Logistics & Ports", shortLabel: "Logistics", eyebrow: "05 / LOGISTICS & PORTS", icon: Ship },
  { id: "uploads", label: "Uploads & Parts", shortLabel: "Uploads", eyebrow: "06 / UPLOADS & BOM TRUTH", icon: FileUp },
  { id: "benchmarks", label: "Data & Benchmarks", shortLabel: "Data & API", eyebrow: "07 / DATA, FORECASTS & BENCHMARKS", icon: Database },
];

/**
 * Studio Kit Depth-Driven Shell Navigation:
 * - Clarity mode (Paper & Precision Cobalt) on Intelligence Hub
 * - Telemetry mode (Obsidian & Sensor Ice) on 3D Studio
 * - Slim 3-anchor top bar, collapsible desktop rail, and thumb-first phone bar
 */
export function WorkspaceShellNav({
  shellRef,
  workspace,
  activeHubTab,
  productName,
  hasProduct,
  routeLabel,
  hasRoute,
  activePanel,
  overlay,
  walkLoading,
  shareCopied,
  railExpanded,
  isClaritySurface,
  onSetSurfaceMode,
  onExportReport,
  onToggleRailExpanded,
  onSelectWorkspace,
  onSelectHubTab,
  onEnterVrLab,
  onTogglePanel,
  onToggleRouteOverlay,
  onCloseActiveLayer,
  onStartWalk,
  onShareBrief,
  routePopover,
}: WorkspaceShellNavProps) {
  const [moreOpen, setMoreOpen] = useState(false);
  const [mobileMoreOpen, setMobileMoreOpen] = useState(false);
  const moreRef = useRef<HTMLDivElement | null>(null);
  const isClarity = isClaritySurface ?? workspace === "analytics";
  const hasOpenLayer = activePanel !== "none" || overlay !== "none" || mobileMoreOpen;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setMoreOpen(false);
        setMobileMoreOpen(false);
      }
    };
    const onPointerDown = (e: MouseEvent) => {
      if (moreRef.current && !moreRef.current.contains(e.target as Node)) {
        setMoreOpen(false);
      }
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("mousedown", onPointerDown);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("mousedown", onPointerDown);
    };
  }, []);

  const pillProductText = hasProduct ? productName : "Projects & Uploads";
  const pillRouteText = hasRoute ? routeLabel : "Add route";

  const topBarBg = isClarity
    ? "bg-[#FFFFFF]/96 border-[#DCE3EE] text-[#0F172A]"
    : "bg-[#070A0E]/96 border-[#1E2936] text-[#F1F5F9]";

  const pillShellCls = isClarity
    ? activePanel === "projects" || overlay === "route"
      ? "border-[#15368A] bg-[#F5F7FA]"
      : "border-[#DCE3EE] bg-[#F5F7FA]/85 hover:border-[#15368A]/50"
    : activePanel === "projects" || overlay === "route"
      ? "border-[#78D5E3]/55 bg-[#0E141C]"
      : "border-[#1E2936] bg-[#0E141C]/90 hover:border-[#78D5E3]/35";

  const railBg = isClarity
    ? "bg-[#FFFFFF] border-[#DCE3EE]"
    : "bg-[#090D13]/96 border-[#1E2936]";

  const mobileBarBg = isClarity
    ? "bg-[#FFFFFF]/98 border-[#DCE3EE]"
    : "bg-[#070A0E]/98 border-[#1E2936]";

  const tooltipCls = isClarity
    ? "border-[#DCE3EE] bg-[#FFFFFF] text-[#0F172A]"
    : "border-[#1E2936] bg-[#0E141C] text-[#F1F5F9]";

  return (
    <TooltipProvider delayDuration={150}>
      <div ref={shellRef} className={isClarity ? "surface-clarity" : ""}>
        {/* =================================================================
            SLIM 3-ANCHOR TOP BAR
           ================================================================= */}
        <header
          className={`workspace-bar fixed top-0 inset-x-0 h-[54px] z-[75] backdrop-blur-md border-b px-3 sm:px-4 flex items-center justify-between gap-2 transition-colors ${topBarBg}`}
        >
          {/* Left Anchor: Brand Lockup + Unified Active Research Pill */}
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => onSelectHubTab("overview")}
              aria-label="Global Risk Guide home"
              className="flex items-center shrink-0 rounded-[6px] py-1 pr-1 hover:opacity-85 transition-opacity cursor-pointer"
            >
              <BrandWordmark compact={false} tone={isClarity ? "clarity" : "telemetry"} />
            </button>

            <span
              className={`hidden sm:inline-block h-4 w-px shrink-0 ${
                isClarity ? "bg-[#DCE3EE]" : "bg-[#1E2936]"
              }`}
            />

            <div
              className={`flex items-center h-9 rounded-[8px] border transition-colors min-w-0 max-w-[185px] sm:max-w-[330px] md:max-w-[390px] ${pillShellCls}`}
            >
              <button
                type="button"
                aria-label="Projects & Uploads"
                title="Open Projects, Saved Research & File Uploads"
                aria-pressed={activePanel === "projects"}
                onClick={() => {
                  setMoreOpen(false);
                  onTogglePanel("projects");
                }}
                className={`h-full px-2.5 text-xs font-medium flex items-center gap-1.5 truncate cursor-pointer min-w-0 transition-colors ${
                  isClarity
                    ? activePanel === "projects"
                      ? "text-[#15368A]"
                      : "text-[#0F172A] hover:text-[#15368A]"
                    : activePanel === "projects"
                      ? "text-[#78D5E3]"
                      : "text-[#F1F5F9] hover:text-[#78D5E3]"
                }`}
              >
                <FolderOpen
                  size={13}
                  className={isClarity ? "text-[#15368A] shrink-0" : "text-[#78D5E3] shrink-0"}
                />
                <span className="truncate">{pillProductText}</span>
              </button>

              <span className={`h-4 w-px shrink-0 ${isClarity ? "bg-[#DCE3EE]" : "bg-[#1E2936]"}`} />

              <button
                type="button"
                aria-label={`Edit route · ${pillRouteText}`}
                title="Edit active trade route"
                aria-expanded={overlay === "route"}
                onClick={() => {
                  setMoreOpen(false);
                  onToggleRouteOverlay();
                }}
                className={`h-full px-2.5 text-[11px] font-mono-code font-medium flex items-center gap-1 cursor-pointer shrink-0 transition-colors ${
                  isClarity
                    ? overlay === "route"
                      ? "text-[#15368A] bg-[#15368A]/8"
                      : "text-[#5B677A] hover:text-[#15368A]"
                    : overlay === "route"
                      ? "text-[#78D5E3] bg-[#78D5E3]/10"
                      : "text-[#94A3B8] hover:text-[#F1F5F9]"
                }`}
              >
                <span className="truncate max-w-[84px] sm:max-w-[140px]">{pillRouteText}</span>
                <ChevronDown size={12} className="shrink-0" />
              </button>
            </div>
          </div>

          {/* Right Anchor: View Style Switcher + Quiet ... More Menu + Primary Chat CTA */}
          <div className="flex items-center gap-2 shrink-0">
            {onSetSurfaceMode && (
              <div
                role="group"
                aria-label="Workspace style"
                className={`hidden sm:inline-flex items-center rounded-[8px] border p-0.5 ${
                  isClarity
                    ? "border-[#DCE3EE] bg-[#F5F7FA]"
                    : "border-[#1E2936] bg-[#0E141C]"
                }`}
              >
                <button
                  type="button"
                  aria-pressed={isClarity}
                  onClick={() => onSetSurfaceMode("friendly")}
                  className={`h-7 px-2.5 rounded-[6px] text-[11px] font-semibold cursor-pointer transition-colors ${
                    isClarity
                      ? "bg-[#FFFFFF] text-[#15368A] shadow-xs"
                      : "text-[#94A3B8] hover:text-[#F1F5F9]"
                  }`}
                >
                  Friendly
                </button>
                <button
                  type="button"
                  aria-pressed={!isClarity}
                  onClick={() => onSetSurfaceMode("technical")}
                  className={`h-7 px-2.5 rounded-[6px] text-[11px] font-semibold cursor-pointer transition-colors ${
                    !isClarity
                      ? "bg-[#1E2936] text-[#78D5E3]"
                      : "text-[#5B677A] hover:text-[#0F172A]"
                  }`}
                >
                  Technical
                </button>
              </div>
            )}

            <div ref={moreRef} className="relative hidden md:block">
              <button
                type="button"
                aria-label="Workspace actions menu"
                aria-expanded={moreOpen}
                onClick={() => setMoreOpen((v) => !v)}
                className={`h-9 w-9 rounded-[8px] border flex items-center justify-center cursor-pointer transition-colors ${
                  isClarity
                    ? moreOpen || activePanel === "api"
                      ? "border-[#15368A] bg-[#EEF2F7] text-[#15368A]"
                      : "border-[#DCE3EE] bg-[#FFFFFF] text-[#5B677A] hover:text-[#15368A] hover:border-[#15368A]/40"
                    : moreOpen || activePanel === "api"
                      ? "border-[#78D5E3]/55 bg-[#141B24] text-[#78D5E3]"
                      : "border-[#1E2936] bg-[#0E141C] text-[#94A3B8] hover:text-[#F1F5F9] hover:border-[#78D5E3]/35"
                }`}
              >
                <MoreHorizontal size={16} />
              </button>

              {moreOpen && (
                <div
                  role="menu"
                  aria-label="More workspace tools"
                  className={`absolute right-0 top-[44px] w-56 rounded-[10px] border p-1.5 shadow-2xl grid gap-0.5 fade-slide-in z-[85] ${
                    isClarity
                      ? "border-[#DCE3EE] bg-[#FFFFFF] text-[#0F172A]"
                      : "border-[#1E2936] bg-[#090D13]/98 text-[#F1F5F9] backdrop-blur-xl"
                  }`}
                >
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMoreOpen(false);
                      onSelectHubTab("uploads");
                    }}
                    className={`px-2.5 py-2 rounded-[7px] text-left text-xs font-medium flex items-center gap-2 cursor-pointer ${
                      isClarity ? "hover:bg-[#F5F7FA]" : "hover:bg-[#141B24]"
                    }`}
                  >
                    <FileUp size={14} className={isClarity ? "text-[#15368A]" : "text-[#78D5E3]"} />
                    <span>Upload BOM &amp; Certificates</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMoreOpen(false);
                      onTogglePanel("projects");
                    }}
                    className={`px-2.5 py-2 rounded-[7px] text-left text-xs font-medium flex items-center gap-2 cursor-pointer ${
                      isClarity ? "hover:bg-[#F5F7FA]" : "hover:bg-[#141B24]"
                    }`}
                  >
                    <FolderOpen size={14} className={isClarity ? "text-[#15368A]" : "text-[#78D5E3]"} />
                    <span>Saved Projects</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    disabled={walkLoading}
                    onClick={() => {
                      setMoreOpen(false);
                      onStartWalk();
                    }}
                    className={`px-2.5 py-2 rounded-[7px] text-left text-xs font-medium flex items-center gap-2 cursor-pointer disabled:opacity-50 ${
                      isClarity ? "hover:bg-[#F5F7FA]" : "hover:bg-[#141B24]"
                    }`}
                  >
                    <Play size={14} className={isClarity ? "text-[#15368A]" : "text-[#78D5E3]"} />
                    <span>{walkLoading ? "Starting Walk..." : "Guided Walk"}</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMoreOpen(false);
                      onShareBrief();
                    }}
                    className={`px-2.5 py-2 rounded-[7px] text-left text-xs font-medium flex items-center gap-2 cursor-pointer ${
                      isClarity ? "hover:bg-[#F5F7FA]" : "hover:bg-[#141B24]"
                    }`}
                  >
                    {shareCopied ? (
                      <Check size={14} className={isClarity ? "text-[#15368A]" : "text-[#78D5E3]"} />
                    ) : (
                      <Share2 size={14} className={isClarity ? "text-[#5B677A]" : "text-[#94A3B8]"} />
                    )}
                    <span>{shareCopied ? "Brief Copied" : "Share Brief"}</span>
                  </button>
                  {onExportReport && (
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setMoreOpen(false);
                        onExportReport();
                      }}
                      className={`px-2.5 py-2 rounded-[7px] text-left text-xs font-medium flex items-center gap-2 cursor-pointer ${
                        isClarity ? "hover:bg-[#F5F7FA]" : "hover:bg-[#141B24]"
                      }`}
                    >
                      <FileText size={14} className={isClarity ? "text-[#15368A]" : "text-[#78D5E3]"} />
                      <span>Export PDF Briefing</span>
                    </button>
                  )}
                  <div className={`my-1 border-t ${isClarity ? "border-[#DCE3EE]" : "border-[#1E2936]"}`} />
                  <button
                    type="button"
                    role="menuitem"
                    aria-label="Inspect Data, Benchmarks and /v1 API"
                    onClick={() => {
                      setMoreOpen(false);
                      onSelectHubTab("benchmarks");
                    }}
                    className={`px-2.5 py-2 rounded-[7px] text-left text-xs font-medium flex items-center gap-2 cursor-pointer ${
                      isClarity ? "hover:bg-[#F5F7FA]" : "hover:bg-[#141B24]"
                    }`}
                  >
                    <Terminal size={14} className={isClarity ? "text-[#15368A]" : "text-[#78D5E3]"} />
                    <span>Data, Benchmarks &amp; /v1 API</span>
                  </button>
                </div>
              )}
            </div>

            <button
              type="button"
              aria-label="Research chat"
              title="Open research chat"
              aria-pressed={activePanel === "chat"}
              onClick={() => {
                setMoreOpen(false);
                onTogglePanel("chat");
              }}
              className={`h-9 px-3.5 rounded-[8px] text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors ${
                isClarity
                  ? activePanel === "chat"
                    ? "bg-[#0F296B] text-[#FFFFFF]"
                    : "bg-[#15368A] text-[#FFFFFF] hover:bg-[#0F296B]"
                  : activePanel === "chat"
                    ? "bg-[#78D5E3] text-[#070A0E]"
                    : "bg-[#F1F5F9] text-[#070A0E] hover:bg-[#FFFFFF]"
              }`}
            >
              <MessageSquare size={14} />
              <span>Chat</span>
              <ArrowUpRight size={13} className="opacity-85" />
            </button>
          </div>

          {routePopover}
        </header>

        {/* =================================================================
            COLLAPSIBLE DESKTOP LEFT RAIL
           ================================================================= */}
        <aside
          aria-label="Workspace navigation"
          className={`hidden md:flex flex-col justify-between fixed left-0 top-[54px] bottom-0 z-[70] border-r transition-[width,background-color,border-color] duration-200 ease-out select-none ${railBg} ${
            railExpanded ? "w-[220px]" : "w-[56px]"
          }`}
        >
          <div className="flex-1 overflow-y-auto overflow-x-hidden py-4 flex flex-col gap-4">
            {/* Group 1: 3D STUDIO */}
            <div className={railExpanded && isClarity ? "grid gap-0.5" : "px-2 grid gap-1"}>
              {railExpanded && (
                <div
                  className={`${
                    isClarity ? "px-5 pb-1.5 text-[10px] font-semibold tracking-[0.14em]" : "px-2 pb-1 text-[10px] font-mono-code tracking-[0.14em]"
                  } uppercase ${
                    isClarity ? "text-[#64748B]" : "text-[#64748B]"
                  }`}
                >
                  3D Studio
                </div>
              )}
              {STUDIO_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = workspace === item.id;
                const button = (
                  <button
                    key={item.id}
                    type="button"
                    data-hand-page={item.id}
                    aria-label={item.label}
                    aria-current={active ? "page" : undefined}
                    onClick={() => onSelectWorkspace(item.id)}
                    className={`relative w-full h-9 flex items-center cursor-pointer transition-colors ${
                      railExpanded
                        ? isClarity
                          ? "px-5 justify-start"
                          : "px-2.5 gap-2.5 justify-start rounded-[7px]"
                        : "justify-center rounded-[7px]"
                    } ${
                      isClarity
                        ? active
                          ? railExpanded
                            ? "text-[#15368A] font-semibold"
                            : "bg-[#EEF2F7] text-[#15368A]"
                          : railExpanded
                            ? "text-[#1E293B] hover:text-[#15368A] font-medium"
                            : "text-[#5B677A] hover:text-[#0F172A] hover:bg-[#F5F7FA]"
                        : active
                          ? "bg-[#141B24] text-[#F1F5F9]"
                          : "text-[#94A3B8] hover:text-[#F1F5F9] hover:bg-[#0E141C]"
                    }`}
                  >
                    {active && (
                      <span
                        aria-hidden="true"
                        className={`absolute left-0 ${
                          isClarity && railExpanded ? "top-1.5 bottom-1.5 w-[3px]" : "top-1.5 bottom-1.5 w-[2px] rounded-r"
                        } ${
                          isClarity ? "bg-[#15368A]" : "bg-[#78D5E3]"
                        }`}
                      />
                    )}
                    {!(isClarity && railExpanded) && (
                      <Icon
                        size={16}
                        className={
                          active
                            ? isClarity
                              ? "text-[#15368A] shrink-0"
                              : "text-[#78D5E3] shrink-0"
                            : "shrink-0"
                        }
                      />
                    )}
                    {railExpanded && <span className="text-[13px] truncate">{item.label}</span>}
                  </button>
                );

                if (railExpanded) return button;
                return (
                  <Tooltip key={item.id}>
                    <TooltipTrigger asChild>{button}</TooltipTrigger>
                    <TooltipContent side="right" className={tooltipCls}>
                      {item.label}
                    </TooltipContent>
                  </Tooltip>
                );
              })}
            </div>

            <div className={`${isClarity && railExpanded ? "mx-5" : "mx-2.5"} border-t ${isClarity ? "border-[#E2E8F0]" : "border-[#1E2936]"}`} />

            {/* Group 2: INTELLIGENCE HUB */}
            <div className={railExpanded && isClarity ? "grid gap-0.5" : "px-2 grid gap-1"}>
              {railExpanded ? (
                <>
                  <div
                    className={`${
                      isClarity ? "px-5 pb-1.5 text-[10px] font-semibold tracking-[0.14em]" : "px-2 pb-1 text-[10px] font-mono-code tracking-[0.14em]"
                    } uppercase ${
                      isClarity ? "text-[#64748B]" : "text-[#64748B]"
                    }`}
                  >
                    Intelligence Hub
                  </div>
                  {HUB_ITEMS.map((item) => {
                    const Icon = item.icon;
                    const active = workspace === "analytics" && activeHubTab === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        data-hand-page={item.id === "overview" ? "analytics" : undefined}
                        aria-current={active ? "page" : undefined}
                        onClick={() => onSelectHubTab(item.id)}
                        className={`relative w-full h-9 flex items-center text-left cursor-pointer transition-colors ${
                          isClarity
                            ? "px-5"
                            : "px-2.5 gap-2.5 rounded-[7px]"
                        } ${
                          isClarity
                            ? active
                              ? "text-[#15368A] font-semibold"
                              : "text-[#1E293B] hover:text-[#15368A] font-medium"
                            : active
                              ? "bg-[#141B24] text-[#F1F5F9]"
                              : "text-[#94A3B8] hover:text-[#F1F5F9] hover:bg-[#0E141C]"
                        }`}
                      >
                        {active && (
                          <span
                            aria-hidden="true"
                            className={`absolute left-0 ${
                              isClarity ? "top-1.5 bottom-1.5 w-[3px]" : "top-1.5 bottom-1.5 w-[2px] rounded-r"
                            } ${
                              isClarity ? "bg-[#15368A]" : "bg-[#78D5E3]"
                            }`}
                          />
                        )}
                        {!isClarity && (
                          <Icon
                            size={15}
                            className={active ? "text-[#78D5E3] shrink-0" : "shrink-0"}
                          />
                        )}
                        <span className="text-[13px] truncate">{item.label}</span>
                      </button>
                    );
                  })}
                </>
              ) : (
                <Tooltip>
                  <TooltipTrigger asChild>
                    <button
                      type="button"
                      data-hand-page="analytics"
                      aria-label="Intelligence Hub"
                      aria-current={workspace === "analytics" ? "page" : undefined}
                      onClick={() => onSelectHubTab("overview")}
                      className={`relative w-full h-9 rounded-[7px] flex items-center justify-center cursor-pointer transition-colors ${
                        workspace === "analytics"
                          ? isClarity
                            ? "bg-[#EEF2F7] text-[#15368A]"
                            : "bg-[#141B24] text-[#F1F5F9]"
                          : isClarity
                            ? "text-[#5B677A] hover:text-[#15368A] hover:bg-[#F5F7FA]"
                            : "text-[#94A3B8] hover:text-[#F1F5F9] hover:bg-[#0E141C]"
                      }`}
                    >
                      {workspace === "analytics" && (
                        <span
                          aria-hidden="true"
                          className={`absolute left-0 top-1.5 bottom-1.5 w-[2px] rounded-r ${
                            isClarity ? "bg-[#15368A]" : "bg-[#78D5E3]"
                          }`}
                        />
                      )}
                      <Activity
                        size={16}
                        className={
                          workspace === "analytics"
                            ? isClarity
                              ? "text-[#15368A]"
                              : "text-[#78D5E3]"
                            : ""
                        }
                      />
                    </button>
                  </TooltipTrigger>
                  <TooltipContent side="right" className={tooltipCls}>
                    Intelligence Hub
                  </TooltipContent>
                </Tooltip>
              )}
            </div>
          </div>

          {/* Footer: Isolated 360° VR Lab Entry + Collapse Toggle */}
          <div className={`border-t grid gap-1 ${isClarity && railExpanded ? "px-5 py-3 border-[#E2E8F0]" : `p-2 ${isClarity ? "border-[#DCE3EE]" : "border-[#1E2936]"}`}`}>
            {railExpanded ? (
              <button
                type="button"
                data-hand-page="vr"
                aria-label="Enter 360° VR Lab"
                onClick={onEnterVrLab}
                className={`w-full h-9 flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                  isClarity
                    ? "text-[13px] font-medium text-[#1E293B] hover:text-[#15368A]"
                    : "px-2.5 rounded-[7px] border border-[#1E2936] bg-[#0E141C]/80 hover:border-[#78D5E3]/45 text-xs font-medium text-[#CBD5E1] hover:text-[#F1F5F9]"
                }`}
              >
                <span className="inline-flex items-center gap-2 truncate">
                  {!isClarity && <Glasses size={15} className="text-[#78D5E3] shrink-0" />}
                  <span className="truncate">360° VR Lab</span>
                </span>
                <ArrowUpRight size={14} className="opacity-70 shrink-0" />
              </button>
            ) : (
              <Tooltip>
                <TooltipTrigger asChild>
                  <button
                    type="button"
                    data-hand-page="vr"
                    aria-label="Enter 360° VR Lab"
                    onClick={onEnterVrLab}
                    className={`w-full h-9 rounded-[7px] border flex items-center justify-center cursor-pointer transition-colors ${
                      isClarity
                        ? "border-[#DCE3EE] bg-[#F5F7FA] hover:border-[#15368A]/45 text-[#5B677A] hover:text-[#15368A]"
                        : "border-[#1E2936] bg-[#0E141C]/80 hover:border-[#78D5E3]/45 text-[#94A3B8] hover:text-[#78D5E3]"
                    }`}
                  >
                    <Glasses size={16} />
                  </button>
                </TooltipTrigger>
                <TooltipContent side="right" className={tooltipCls}>
                  Enter 360° VR Lab
                </TooltipContent>
              </Tooltip>
            )}

            <button
              type="button"
              aria-label={railExpanded ? "Collapse sidebar" : "Expand sidebar"}
              onClick={onToggleRailExpanded}
              className={`w-full h-8 rounded-[6px] flex items-center cursor-pointer transition-colors ${
                railExpanded ? "px-2.5 justify-between text-[11px]" : "justify-center"
              } ${
                isClarity
                  ? "text-[#5B677A] hover:text-[#0F172A] hover:bg-[#F5F7FA]"
                  : "text-[#64748B] hover:text-[#F1F5F9] hover:bg-[#0E141C]"
              }`}
            >
              {railExpanded ? (
                <>
                  <span>Collapse rail</span>
                  <PanelLeftClose size={14} />
                </>
              ) : (
                <PanelLeftOpen size={14} />
              )}
            </button>
          </div>
        </aside>

        {/* =================================================================
            MOBILE THUMB-FIRST BOTTOM BAR (< 768px)
           ================================================================= */}
        <nav
          aria-label="Mobile workspace navigation"
          className={`flex md:hidden fixed bottom-0 inset-x-0 h-[60px] z-[80] border-t px-1 items-center justify-around transition-colors ${mobileBarBg}`}
        >
          {hasOpenLayer ? (
            <button
              type="button"
              aria-label="Back to workspace"
              onClick={() => {
                setMobileMoreOpen(false);
                onCloseActiveLayer();
              }}
              className={`flex-1 h-full flex flex-col items-center justify-center gap-0.5 cursor-pointer ${
                isClarity ? "text-[#0F172A]" : "text-[#F1F5F9]"
              }`}
            >
              <ArrowLeft size={18} className={isClarity ? "text-[#15368A]" : "text-[#78D5E3]"} />
              <span className="text-[10px] font-medium">Back</span>
            </button>
          ) : (
            <button
              type="button"
              aria-label="Globe"
              aria-current={workspace === "globe" ? "page" : undefined}
              onClick={() => onSelectWorkspace("globe")}
              className={`flex-1 h-full flex flex-col items-center justify-center gap-0.5 cursor-pointer ${
                workspace === "globe"
                  ? isClarity
                    ? "text-[#15368A]"
                    : "text-[#78D5E3]"
                  : isClarity
                    ? "text-[#5B677A]"
                    : "text-[#94A3B8]"
              }`}
            >
              <Globe size={18} />
              <span className="text-[10px] font-medium">Globe</span>
            </button>
          )}

          <button
            type="button"
            aria-label="Blueprint"
            aria-current={workspace === "blueprint" ? "page" : undefined}
            onClick={() => {
              setMobileMoreOpen(false);
              onSelectWorkspace("blueprint");
            }}
            className={`flex-1 h-full flex flex-col items-center justify-center gap-0.5 cursor-pointer ${
              workspace === "blueprint"
                ? isClarity
                  ? "text-[#15368A]"
                  : "text-[#78D5E3]"
                : isClarity
                  ? "text-[#5B677A]"
                  : "text-[#94A3B8]"
            }`}
          >
            <Box size={18} />
            <span className="text-[10px] font-medium">Blueprint</span>
          </button>

          <button
            type="button"
            aria-label="Intelligence Hub"
            aria-current={workspace === "analytics" ? "page" : undefined}
            onClick={() => {
              setMobileMoreOpen(false);
              onSelectHubTab(activeHubTab);
            }}
            className={`flex-1 h-full flex flex-col items-center justify-center gap-0.5 cursor-pointer ${
              workspace === "analytics"
                ? isClarity
                  ? "text-[#15368A]"
                  : "text-[#78D5E3]"
                : isClarity
                  ? "text-[#5B677A]"
                  : "text-[#94A3B8]"
            }`}
          >
            <Activity size={18} />
            <span className="text-[10px] font-medium">Hub</span>
          </button>

          <button
            type="button"
            aria-label="Chat"
            aria-pressed={activePanel === "chat"}
            onClick={() => {
              setMobileMoreOpen(false);
              onTogglePanel("chat");
            }}
            className={`flex-1 h-full flex flex-col items-center justify-center gap-0.5 cursor-pointer ${
              activePanel === "chat"
                ? isClarity
                  ? "text-[#15368A]"
                  : "text-[#78D5E3]"
                : isClarity
                  ? "text-[#5B677A]"
                  : "text-[#94A3B8]"
            }`}
          >
            <MessageSquare size={18} />
            <span className="text-[10px] font-medium">Chat</span>
          </button>

          <button
            type="button"
            aria-label="More views and tools"
            aria-expanded={mobileMoreOpen}
            onClick={() => setMobileMoreOpen((v) => !v)}
            className={`flex-1 h-full flex flex-col items-center justify-center gap-0.5 cursor-pointer ${
              mobileMoreOpen
                ? isClarity
                  ? "text-[#15368A]"
                  : "text-[#78D5E3]"
                : isClarity
                  ? "text-[#5B677A]"
                  : "text-[#94A3B8]"
            }`}
          >
            <MoreHorizontal size={18} />
            <span className="text-[10px] font-medium">More</span>
          </button>
        </nav>

        {/* Mobile More Bottom Sheet */}
        {mobileMoreOpen && (
          <div
            className="fixed inset-0 bottom-[60px] z-[78] bg-black/60 backdrop-blur-xs flex items-end md:hidden"
            onClick={() => setMobileMoreOpen(false)}
          >
            <div
              className={`w-full rounded-t-[14px] border-t border-x p-4 grid gap-2 slide-in-bottom ${
                isClarity
                  ? "border-[#DCE3EE] bg-[#FFFFFF] text-[#0F172A]"
                  : "border-[#1E2936] bg-[#090D13] text-[#F1F5F9]"
              }`}
              onClick={(e) => e.stopPropagation()}
            >
              <div
                className={`flex items-center justify-between pb-1.5 border-b ${
                  isClarity ? "border-[#DCE3EE]" : "border-[#1E2936]"
                }`}
              >
                <span
                  className={`text-xs font-mono-code uppercase tracking-wider ${
                    isClarity ? "text-[#15368A]" : "text-[#78D5E3]"
                  }`}
                >
                  Views &amp; Tools
                </span>
                <button
                  type="button"
                  aria-label="Close menu"
                  onClick={() => setMobileMoreOpen(false)}
                  className="p-1 opacity-70 hover:opacity-100 cursor-pointer"
                >
                  <X size={16} />
                </button>
              </div>
              <button
                type="button"
                onClick={() => {
                  setMobileMoreOpen(false);
                  onSelectWorkspace("graph");
                }}
                className={`px-3 py-2.5 rounded-[8px] border text-left text-xs font-medium flex items-center justify-between cursor-pointer ${
                  isClarity
                    ? "border-[#DCE3EE] bg-[#F5F7FA]"
                    : "border-[#1E2936] bg-[#0E141C]"
                }`}
              >
                <span className="inline-flex items-center gap-2.5">
                  <Network size={15} className={isClarity ? "text-[#15368A]" : "text-[#78D5E3]"} />
                  3D Supply Graph
                </span>
                <ChevronRight size={14} className="opacity-50" />
              </button>
              <button
                type="button"
                onClick={() => {
                  setMobileMoreOpen(false);
                  onSelectHubTab("uploads");
                }}
                className={`px-3 py-2.5 rounded-[8px] border text-left text-xs font-medium flex items-center justify-between cursor-pointer ${
                  isClarity
                    ? "border-[#DCE3EE] bg-[#F5F7FA]"
                    : "border-[#1E2936] bg-[#0E141C]"
                }`}
              >
                <span className="inline-flex items-center gap-2.5">
                  <FileUp size={15} className={isClarity ? "text-[#15368A]" : "text-[#78D5E3]"} />
                  Uploads &amp; BOM Parts
                </span>
                <ChevronRight size={14} className="opacity-50" />
              </button>
              <button
                type="button"
                onClick={() => {
                  setMobileMoreOpen(false);
                  onSelectHubTab("benchmarks");
                }}
                className={`px-3 py-2.5 rounded-[8px] border text-left text-xs font-medium flex items-center justify-between cursor-pointer ${
                  isClarity
                    ? "border-[#DCE3EE] bg-[#F5F7FA]"
                    : "border-[#1E2936] bg-[#0E141C]"
                }`}
              >
                <span className="inline-flex items-center gap-2.5">
                  <Terminal size={15} className={isClarity ? "text-[#15368A]" : "text-[#78D5E3]"} />
                  Data, Benchmarks &amp; /v1 API
                </span>
                <ChevronRight size={14} className="opacity-50" />
              </button>
              <div className="grid grid-cols-2 gap-2">
                {onSetSurfaceMode && (
                  <>
                    <button
                      type="button"
                      aria-pressed={isClarity}
                      onClick={() => onSetSurfaceMode("friendly")}
                      className={`px-3 py-2 rounded-[8px] border text-xs font-semibold cursor-pointer ${
                        isClarity
                          ? "border-[#15368A] bg-[#EEF2F7] text-[#15368A]"
                          : "border-[#1E2936] bg-[#0E141C] text-[#94A3B8]"
                      }`}
                    >
                      Friendly View
                    </button>
                    <button
                      type="button"
                      aria-pressed={!isClarity}
                      onClick={() => onSetSurfaceMode("technical")}
                      className={`px-3 py-2 rounded-[8px] border text-xs font-semibold cursor-pointer ${
                        !isClarity
                          ? "border-[#78D5E3] bg-[#141B24] text-[#78D5E3]"
                          : "border-[#DCE3EE] bg-[#F5F7FA] text-[#5B677A]"
                      }`}
                    >
                      Technical View
                    </button>
                  </>
                )}
              </div>
              {onExportReport && (
                <button
                  type="button"
                  onClick={() => {
                    setMobileMoreOpen(false);
                    onExportReport();
                  }}
                  className={`px-3 py-2.5 rounded-[8px] border text-left text-xs font-medium flex items-center justify-between cursor-pointer ${
                    isClarity
                      ? "border-[#DCE3EE] bg-[#F5F7FA]"
                      : "border-[#1E2936] bg-[#0E141C]"
                  }`}
                >
                  <span className="inline-flex items-center gap-2.5">
                    <FileText size={15} className={isClarity ? "text-[#15368A]" : "text-[#78D5E3]"} />
                    Export PDF Briefing
                  </span>
                  <ChevronRight size={14} className="opacity-50" />
                </button>
              )}
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={walkLoading}
                  onClick={() => {
                    setMobileMoreOpen(false);
                    onStartWalk();
                  }}
                  className={`px-3 py-2.5 rounded-[8px] border text-xs font-medium flex items-center justify-center gap-2 cursor-pointer ${
                    isClarity
                      ? "border-[#DCE3EE] bg-[#F5F7FA]"
                      : "border-[#1E2936] bg-[#0E141C]"
                  }`}
                >
                  <Play size={14} className={isClarity ? "text-[#15368A]" : "text-[#78D5E3]"} />
                  Guided Walk
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMobileMoreOpen(false);
                    onShareBrief();
                  }}
                  className={`px-3 py-2.5 rounded-[8px] border text-xs font-medium flex items-center justify-center gap-2 cursor-pointer ${
                    isClarity
                      ? "border-[#DCE3EE] bg-[#F5F7FA]"
                      : "border-[#1E2936] bg-[#0E141C]"
                  }`}
                >
                  <Share2 size={14} className={isClarity ? "text-[#15368A]" : "text-[#78D5E3]"} />
                  Share Brief
                </button>
              </div>
              <button
                type="button"
                onClick={() => {
                  setMobileMoreOpen(false);
                  onEnterVrLab();
                }}
                className="px-3 py-3 rounded-[8px] border border-[#1E2936] bg-[#070A0E] text-xs font-semibold text-[#F1F5F9] flex items-center justify-between cursor-pointer"
              >
                <span className="inline-flex items-center gap-2.5">
                  <Glasses size={16} className="text-[#78D5E3]" />
                  Enter 360° VR Lab
                </span>
                <ArrowUpRight size={15} className="text-[#78D5E3]" />
              </button>
            </div>
          </div>
        )}
      </div>
    </TooltipProvider>
  );
}
