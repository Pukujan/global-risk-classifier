import {
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  Activity,
  Box,
  Globe,
  MessageSquare,
  Network,
} from "lucide-react";
import type { SpatialWorkspace } from "../../state/appMachine.js";

export interface CockpitPreviewStats {
  productName: string;
  routeLabel: string;
  stopCount: number;
  partCount: number;
  nodeCount: number;
  activeRules: number;
  liveRecalls: number;
  upcomingCount: number;
  latestChatLine: string;
}

interface SpatialCockpitProps {
  workspace: SpatialWorkspace;
  overviewOpen: boolean;
  chatOpen: boolean;
  leftOccupied?: boolean;
  rightOccupied?: boolean;
  isCompact: boolean;
  gyroRootRef: React.RefObject<HTMLDivElement>;
  gyroEnabled: boolean;
  gestureCue: string | null;
  stats: CockpitPreviewStats;
  onSwitchWorkspace: (ws: SpatialWorkspace) => void;
  onOpenChat: () => void;
  onSetOverview: (open: boolean) => void;
  onEmitCue: (cue: string | null) => void;
  stage: ReactNode;
  children: ReactNode;
}

type Direction = "left" | "right" | "up" | "down" | "diag-ur" | "diag-dl";

/**
 * Spatial adjacency map of our VR 3D room:
 *                 [ Overhead: Analytics ]       [ Diagonal UR: 3D Graph ]
 *   [ Left: Chat ]      [ Center: Globe ]       [ Right: Blueprint ]
 */
function resolveDirectionalTarget(
  current: SpatialWorkspace,
  dir: Direction
): { workspace?: SpatialWorkspace; openChat?: boolean; overview?: boolean } | null {
  if (dir === "up") {
    if (current === "analytics") return { overview: true };
    return { workspace: "analytics" };
  }
  if (dir === "down") {
    if (current === "analytics") return { workspace: "globe" };
    if (current === "graph") return { workspace: "blueprint" };
    return { overview: true };
  }
  if (dir === "diag-ur") {
    return { workspace: "graph" };
  }
  if (dir === "diag-dl") {
    return { workspace: "globe" };
  }
  if (dir === "right") {
    if (current === "globe") return { workspace: "blueprint" };
    if (current === "blueprint") return { workspace: "graph" };
    if (current === "analytics") return { workspace: "graph" };
    return null;
  }
  if (dir === "left") {
    if (current === "graph") return { workspace: "blueprint" };
    if (current === "blueprint") return { workspace: "globe" };
    if (current === "analytics") return { workspace: "globe" };
    if (current === "globe") return { openChat: true };
    return null;
  }
  return null;
}

export function SpatialCockpit({
  workspace,
  overviewOpen,
  chatOpen,
  leftOccupied = false,
  rightOccupied = false,
  isCompact,
  gyroRootRef,
  gyroEnabled,
  gestureCue,
  stats,
  onSwitchWorkspace,
  onOpenChat,
  onSetOverview,
  onEmitCue,
  stage,
  children,
}: SpatialCockpitProps) {
  const [transitionDir, setTransitionDir] = useState<string>("");
  const [hoveredScreen, setHoveredScreen] = useState<string | null>(null);
  const swipeAccumRef = useRef({ dx: 0, dy: 0, lockedUntil: 0, timer: 0 });
  const prevWorkspaceRef = useRef<SpatialWorkspace>(workspace);

  // Subtle 3D spatial glide animation when switching active screens
  useEffect(() => {
    if (prevWorkspaceRef.current === workspace) return;
    const prev = prevWorkspaceRef.current;
    prevWorkspaceRef.current = workspace;
    const order: SpatialWorkspace[] = ["globe", "blueprint", "graph", "analytics"];
    const dir =
      workspace === "analytics"
        ? "cockpit-enter-from-top"
        : prev === "analytics"
        ? "cockpit-enter-from-bottom"
        : order.indexOf(workspace) > order.indexOf(prev)
        ? "cockpit-enter-from-right"
        : "cockpit-enter-from-left";
    setTransitionDir(dir);
    const id = window.setTimeout(() => setTransitionDir(""), 360);
    return () => window.clearTimeout(id);
  }, [workspace]);

  // Global VR Room Gesture Listener:
  // - Ctrl + horizontal/diagonal swipe or trackpad scroll -> fly to neighboring screen in 3D room
  // - Ctrl + Shift + wheel -> glide horizontally between screens
  // - Tab / 0 -> pull back into full 3D VR Cockpit Overview
  // - Live modifier key cues (appear quietly while held, vanish instantly on release)
  useEffect(() => {
    const onWheel = (e: WheelEvent) => {
      const target = e.target as HTMLElement | null;
      if (target?.closest('[data-spatial-panel="true"]')) return;

      // Horizontal Ctrl+swipe switches screens in the 3D cockpit
      if (e.ctrlKey && !e.altKey) {
        const ax = Math.abs(e.deltaX);
        const ay = Math.abs(e.deltaY);
        // Only hijack predominantly horizontal or diagonal swipes when Ctrl is held;
        // pure vertical Ctrl+scroll belongs to Blueprint explode / Graph ring expand / Globe altitude.
        if (ax > 6 && ax >= ay * 0.72) {
          e.preventDefault();
          const now = Date.now();
          const acc = swipeAccumRef.current;
          if (now < acc.lockedUntil) return;
          acc.dx += e.deltaX;
          acc.dy += e.deltaY;
          window.clearTimeout(acc.timer);
          acc.timer = window.setTimeout(() => {
            acc.dx = 0;
            acc.dy = 0;
          }, 220);

          if (Math.abs(acc.dx) > 75) {
            let dir: Direction;
            if (acc.dx > 0 && acc.dy < -42) dir = "diag-ur";
            else if (acc.dx < 0 && acc.dy > 42) dir = "diag-dl";
            else dir = acc.dx > 0 ? "right" : "left";

            acc.dx = 0;
            acc.dy = 0;
            acc.lockedUntil = now + 420;

            if (overviewOpen) {
              onSetOverview(false);
            }
            const next = resolveDirectionalTarget(workspace, dir);
            if (next?.workspace) {
              onSwitchWorkspace(next.workspace);
              onEmitCue(`→ ${next.workspace.toUpperCase()}`);
              window.setTimeout(() => onEmitCue(null), 900);
            } else if (next?.openChat) {
              onOpenChat();
              onEmitCue("→ CHAT");
              window.setTimeout(() => onEmitCue(null), 900);
            } else if (next?.overview) {
              onSetOverview(true);
            }
          }
        }
      }

      // Ctrl + Alt + scroll pulls back into VR Room Overview or dives back in
      if (e.ctrlKey && e.altKey && Math.abs(e.deltaY) > 10) {
        e.preventDefault();
        const now = Date.now();
        if (now < swipeAccumRef.current.lockedUntil) return;
        swipeAccumRef.current.lockedUntil = now + 420;
        if (e.deltaY > 0 && !overviewOpen) {
          onSetOverview(true);
        } else if (e.deltaY < 0 && overviewOpen) {
          onSetOverview(false);
        }
      }
    };

    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;

      if (e.key === "0" || (e.key === "Tab" && !e.shiftKey && !e.ctrlKey && !e.metaKey)) {
        e.preventDefault();
        onSetOverview(!overviewOpen);
        return;
      }

      if (e.ctrlKey && e.shiftKey) {
        onEmitCue("Tilt 3D");
      } else if (e.shiftKey && !e.metaKey) {
        onEmitCue("Pan 3D");
      } else if (e.ctrlKey && !e.metaKey) {
        onEmitCue(
          workspace === "blueprint"
            ? "Explode / Swipe view"
            : workspace === "graph"
            ? "Expand rings / Swipe view"
            : "Depth / Swipe view"
        );
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (!e.ctrlKey && !e.shiftKey) {
        onEmitCue(null);
      } else if (e.shiftKey && !e.ctrlKey) {
        onEmitCue("Pan 3D");
      } else if (e.ctrlKey && !e.shiftKey) {
        onEmitCue(
          workspace === "blueprint"
            ? "Explode / Swipe view"
            : workspace === "graph"
            ? "Expand rings / Swipe view"
            : "Depth / Swipe view"
        );
      }
    };

    const onBlur = () => onEmitCue(null);

    window.addEventListener("wheel", onWheel, { passive: false });
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", onBlur);
    return () => {
      window.removeEventListener("wheel", onWheel);
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", onBlur);
    };
  }, [
    workspace,
    overviewOpen,
    onSwitchWorkspace,
    onOpenChat,
    onSetOverview,
    onEmitCue,
  ]);

  // Peripheral wing portals visible around the active screen on desktop/tablet
  const showPeripherals = !overviewOpen && !isCompact;
  const rightTarget: {
    id: SpatialWorkspace;
    label: string;
    metric: string;
    icon: typeof Box;
  } =
    workspace === "blueprint"
      ? {
          id: "globe",
          label: "Globe",
          metric: `${stats.stopCount} stops`,
          icon: Globe,
        }
      : {
          id: "blueprint",
          label: "Blueprint",
          metric: `${stats.partCount} parts`,
          icon: Box,
        };

  const diagTarget: {
    id: SpatialWorkspace;
    label: string;
    metric: string;
    icon: typeof Network;
  } =
    workspace === "graph"
      ? {
          id: "globe",
          label: "Globe",
          metric: `${stats.stopCount} stops`,
          icon: Globe,
        }
      : {
          id: "graph",
          label: "3D Graph",
          metric: `${stats.nodeCount} nodes`,
          icon: Network,
        };

  const topTarget: {
    id: SpatialWorkspace;
    label: string;
    metric: string;
    icon: typeof Activity;
  } =
    workspace === "analytics"
      ? {
          id: "globe",
          label: "Globe",
          metric: stats.routeLabel,
          icon: Globe,
        }
      : {
          id: "analytics",
          label: "Analytics",
          metric: `${stats.activeRules} rules · ${stats.liveRecalls} recalls`,
          icon: Activity,
        };

  const RightIcon = rightTarget.icon;
  const DiagIcon = diagTarget.icon;
  const TopIcon = topTarget.icon;

  return (
    <div
      ref={gyroRootRef}
      className="vr-cockpit-root fixed inset-0 overflow-hidden bg-[#04080B] text-[#EBF4FA]"
    >
      {/* Shared Lightweight Ambient VR Depth Grid (GPU-composited via CSS vars) */}
      <div
        aria-hidden="true"
        className={`vr-ambient-backdrop pointer-events-none fixed inset-[-40px] z-0 ${
          gyroEnabled ? "vr-gyro-ambient" : ""
        }`}
      />

      {/* Focused Active Workspace Stage (Full 60fps Crisp Render — Scales Out Cleanly Into VR Overview) */}
      <div
        className={`fixed inset-0 z-10 transition-all duration-300 ease-out ${transitionDir} ${
          overviewOpen
            ? "scale-[0.48] opacity-0 pointer-events-none"
            : "scale-100 opacity-100"
        }`}
      >
        {stage}
      </div>

      {/* Persistent Command Chrome, Floating Panels & Modals */}
      {children}

      {/* =====================================================================
          3D PERIPHERAL EDGE PORTALS (Left, Right, Overhead, Diagonal Upper-Right)
          Angled in true 3D perspective & gently tilting with your gyroscope
         ===================================================================== */}
      {showPeripherals && (
        <div
          aria-label="Surrounding 3D workspaces"
          className="pointer-events-none fixed inset-0 z-20 overflow-hidden vr-perspective-layer"
        >
          {/* Left Angled Wing: Research Chat (hidden while a left panel is open) */}
          {!chatOpen && !leftOccupied && (
            <button
              type="button"
              onClick={onOpenChat}
              className="vr-wing vr-wing-left pointer-events-auto group"
              aria-label="Open Research Chat wing"
            >
              <div className="flex items-center gap-1.5 text-[#00F59B]">
                <MessageSquare size={13} />
                <span className="text-[11px] font-semibold">Chat</span>
              </div>
              <span className="text-[10px] text-[#90A8BC] truncate max-w-[110px]">
                {stats.productName}
              </span>
            </button>
          )}

          {/* Right Angled Wing: Next 3D Space (hidden while right panel is open) */}
          {!rightOccupied && (
            <button
              type="button"
              onClick={() => onSwitchWorkspace(rightTarget.id)}
              className="vr-wing vr-wing-right pointer-events-auto group"
              aria-label={`Switch to ${rightTarget.label}`}
            >
              <div className="flex items-center gap-1.5 text-[#38BDF8] group-hover:text-[#00F59B] transition-colors">
                <RightIcon size={13} />
                <span className="text-[11px] font-semibold">
                  {rightTarget.label}
                </span>
              </div>
              <span className="font-mono-code text-[10px] text-[#90A8BC]">
                {rightTarget.metric}
              </span>
            </button>
          )}

          {/* Overhead Top Angled Display: Analytics / Globe */}
          <button
            type="button"
            onClick={() => onSwitchWorkspace(topTarget.id)}
            className="vr-wing vr-wing-top pointer-events-auto group"
            aria-label={`Switch to ${topTarget.label}`}
          >
            <TopIcon
              size={12}
              className="text-[#F59E0B] group-hover:text-[#00F59B] transition-colors shrink-0"
            />
            <span className="text-[11px] font-semibold text-[#EBF4FA]">
              {topTarget.label}
            </span>
            <span className="font-mono-code text-[10px] text-[#90A8BC]">
              {topTarget.metric}
            </span>
          </button>

          {/* Diagonal Upper-Right Angled Screen: 3D Graph / Globe */}
          {!rightOccupied && (
            <button
              type="button"
              onClick={() => onSwitchWorkspace(diagTarget.id)}
              className="vr-wing vr-wing-diag pointer-events-auto group"
              aria-label={`Switch to ${diagTarget.label}`}
            >
              <div className="flex items-center gap-1.5 text-[#7DD3FC] group-hover:text-[#00F59B] transition-colors">
                <DiagIcon size={12} />
                <span className="text-[11px] font-semibold">
                  {diagTarget.label}
                </span>
              </div>
              <span className="font-mono-code text-[10px] text-[#90A8BC]">
                {diagTarget.metric}
              </span>
            </button>
          )}
        </div>
      )}

      {/* =====================================================================
          FULL 3D VR COCKPIT OVERVIEW (All 5 Screens Suspended Around You)
         ===================================================================== */}
      {overviewOpen && (
        <div
          data-vr-overview="true"
          onClick={(e) => {
            if (e.target === e.currentTarget) onSetOverview(false);
          }}
          className="fixed inset-0 z-30 pt-[62px] pb-6 px-4 flex items-center justify-center vr-overview-backdrop fade-slide-in"
        >
          <div className="vr-overview-stage relative w-full max-w-[1140px] h-[min(78vh,640px)]">
            {/* TOP OVERHEAD SCREEN — Analytics & Outlook */}
            <button
              type="button"
              onMouseEnter={() => setHoveredScreen("analytics")}
              onMouseLeave={() => setHoveredScreen(null)}
              onClick={() => {
                onSwitchWorkspace("analytics");
                onSetOverview(false);
              }}
              className={`vr-deck-card vr-deck-top ${
                workspace === "analytics" ? "vr-deck-active" : ""
              } ${hoveredScreen === "analytics" ? "vr-deck-hover" : ""}`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#FDE68A]">
                  <Activity size={14} className="text-[#F59E0B]" />
                  <span>Analytics · Overhead</span>
                </span>
                <span className="font-mono-code text-[10px] text-[#90A8BC]">
                  4
                </span>
              </div>
              <div className="grid grid-cols-3 gap-2 pt-2">
                <div className="rounded-[7px] bg-[#04080B]/70 border border-[#00F59B]/25 px-2.5 py-1.5 text-left">
                  <div className="font-mono-code text-base font-semibold text-[#00F59B]">
                    {stats.activeRules}
                  </div>
                  <div className="text-[10px] text-[#90A8BC]">Rules</div>
                </div>
                <div className="rounded-[7px] bg-[#04080B]/70 border border-[#F87171]/25 px-2.5 py-1.5 text-left">
                  <div className="font-mono-code text-base font-semibold text-[#F87171]">
                    {stats.liveRecalls}
                  </div>
                  <div className="text-[10px] text-[#90A8BC]">Recalls</div>
                </div>
                <div className="rounded-[7px] bg-[#04080B]/70 border border-[#F59E0B]/25 px-2.5 py-1.5 text-left">
                  <div className="font-mono-code text-base font-semibold text-[#F59E0B]">
                    {stats.upcomingCount}
                  </div>
                  <div className="text-[10px] text-[#90A8BC]">Upcoming</div>
                </div>
              </div>
            </button>

            {/* LEFT ANGLED WING — Research Chat */}
            <button
              type="button"
              onMouseEnter={() => setHoveredScreen("chat")}
              onMouseLeave={() => setHoveredScreen(null)}
              onClick={() => {
                onSetOverview(false);
                onOpenChat();
              }}
              className={`vr-deck-card vr-deck-left ${
                chatOpen ? "vr-deck-active" : ""
              } ${hoveredScreen === "chat" ? "vr-deck-hover" : ""}`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#00F59B]">
                  <MessageSquare size={14} />
                  <span>Research Chat</span>
                </span>
                <span className="font-mono-code text-[10px] text-[#90A8BC]">
                  Left
                </span>
              </div>
              <div className="mt-3 text-left grid gap-1.5">
                <div className="text-sm font-semibold text-[#EBF4FA] truncate">
                  {stats.productName}
                </div>
                <p className="m-0 text-xs text-[#90A8BC] line-clamp-3 leading-relaxed">
                  {stats.latestChatLine}
                </p>
              </div>
            </button>

            {/* CENTER STAGE — 3D Global Route */}
            <button
              type="button"
              onMouseEnter={() => setHoveredScreen("globe")}
              onMouseLeave={() => setHoveredScreen(null)}
              onClick={() => {
                onSwitchWorkspace("globe");
                onSetOverview(false);
              }}
              className={`vr-deck-card vr-deck-center ${
                workspace === "globe" ? "vr-deck-active" : ""
              } ${hoveredScreen === "globe" ? "vr-deck-hover" : ""}`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#00F59B]">
                  <Globe size={15} />
                  <span>3D Globe · Center</span>
                </span>
                <span className="font-mono-code text-[10px] text-[#90A8BC]">
                  1
                </span>
              </div>

              {/* Minimal holographic orbit emblem */}
              <div className="my-auto flex flex-col items-center justify-center py-3">
                <div className="relative h-24 w-24 flex items-center justify-center">
                  <div className="absolute inset-0 rounded-full border border-[#38BDF8]/45 vr-slow-spin" />
                  <div className="absolute inset-2.5 rounded-full border border-dashed border-[#00F59B]/55 vr-reverse-spin" />
                  <div className="h-12 w-12 rounded-full bg-radial from-[#38BDF8]/30 to-[#081118] border border-[#7DD3FC]/40 flex items-center justify-center">
                    <Globe size={22} className="text-[#7DD3FC]" />
                  </div>
                </div>
                <div className="mt-3 font-mono-code text-sm font-semibold text-[#EBF4FA]">
                  {stats.routeLabel}
                </div>
                <div className="text-[11px] text-[#90A8BC]">
                  {stats.stopCount} active stops
                </div>
              </div>
            </button>

            {/* RIGHT ANGLED WING — 3D Blueprint */}
            <button
              type="button"
              onMouseEnter={() => setHoveredScreen("blueprint")}
              onMouseLeave={() => setHoveredScreen(null)}
              onClick={() => {
                onSwitchWorkspace("blueprint");
                onSetOverview(false);
              }}
              className={`vr-deck-card vr-deck-right ${
                workspace === "blueprint" ? "vr-deck-active" : ""
              } ${hoveredScreen === "blueprint" ? "vr-deck-hover" : ""}`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#38BDF8]">
                  <Box size={14} />
                  <span>3D Blueprint</span>
                </span>
                <span className="font-mono-code text-[10px] text-[#90A8BC]">
                  2
                </span>
              </div>
              <div className="mt-3 text-left grid gap-2">
                <div className="text-sm font-semibold text-[#EBF4FA] truncate">
                  {stats.productName}
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  <div className="rounded-[7px] bg-[#04080B]/70 border border-[#38BDF8]/25 px-2.5 py-1.5">
                    <div className="font-mono-code text-base font-semibold text-[#38BDF8]">
                      {stats.partCount}
                    </div>
                    <div className="text-[10px] text-[#90A8BC]">Parts</div>
                  </div>
                  <div className="rounded-[7px] bg-[#04080B]/70 border border-[#00F59B]/25 px-2.5 py-1.5">
                    <div className="font-mono-code text-base font-semibold text-[#00F59B]">
                      3D
                    </div>
                    <div className="text-[10px] text-[#90A8BC]">Explode</div>
                  </div>
                </div>
              </div>
            </button>

            {/* DIAGONAL UPPER-RIGHT SCREEN — 3D Supply Network Graph */}
            <button
              type="button"
              onMouseEnter={() => setHoveredScreen("graph")}
              onMouseLeave={() => setHoveredScreen(null)}
              onClick={() => {
                onSwitchWorkspace("graph");
                onSetOverview(false);
              }}
              className={`vr-deck-card vr-deck-diag ${
                workspace === "graph" ? "vr-deck-active" : ""
              } ${hoveredScreen === "graph" ? "vr-deck-hover" : ""}`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#7DD3FC]">
                  <Network size={14} className="text-[#00F59B]" />
                  <span>3D Graph · Diagonal</span>
                </span>
                <span className="font-mono-code text-[10px] text-[#90A8BC]">
                  3
                </span>
              </div>
              <div className="mt-2 flex items-baseline justify-between gap-2">
                <span className="font-mono-code text-lg font-semibold text-[#EBF4FA]">
                  {stats.nodeCount}
                </span>
                <span className="text-[11px] text-[#90A8BC]">
                  orbital nodes
                </span>
              </div>
            </button>
          </div>
        </div>
      )}

      {/* Ephemeral Whisper-Quiet Gesture Mode Cue (ONLY visible while holding modifier or dragging) */}
      {gestureCue && (
        <div className="pointer-events-none fixed bottom-16 left-1/2 -translate-x-1/2 z-50 rounded-full border border-[#00F59B]/45 bg-[#081118]/90 backdrop-blur-md px-3.5 py-1 font-mono-code text-[11px] font-semibold text-[#00F59B] shadow-[0_8px_28px_rgba(0,0,0,0.6)] fade-slide-in">
          {gestureCue}
        </div>
      )}
    </div>
  );
}
