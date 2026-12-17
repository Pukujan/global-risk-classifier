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
import type { GyroState } from "./useGyroscope.js";
import { VRRoom360, type StationId } from "./VRRoom360.js";
import type {
  VRLiveDashboardCallbacks,
  VRLiveDashboardData,
} from "./VRStationDashboards.js";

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
  vrFocusRequest?: { station: StationId; seq: number } | null;
  chatOpen: boolean;
  leftOccupied?: boolean;
  rightOccupied?: boolean;
  isCompact: boolean;
  gyroRootRef: React.RefObject<HTMLDivElement>;
  gyroRef: React.MutableRefObject<GyroState>;
  gyroEnabled: boolean;
  onToggleGyro?: () => void;
  railWidthPx?: number;
  requestMotion: () => Promise<boolean>;
  gestureCue: string | null;
  stats: CockpitPreviewStats;
  vrLiveData: VRLiveDashboardData;
  vrCallbacks: VRLiveDashboardCallbacks;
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
  vrFocusRequest = null,
  chatOpen,
  leftOccupied = false,
  rightOccupied = false,
  isCompact,
  gyroRootRef,
  gyroRef,
  gyroEnabled,
  onToggleGyro,
  railWidthPx = 0,
  requestMotion,
  gestureCue,
  stats,
  vrLiveData,
  vrCallbacks,
  onSwitchWorkspace,
  onOpenChat,
  onSetOverview,
  onEmitCue,
  stage,
  children,
}: SpatialCockpitProps) {
  const [transitionDir, setTransitionDir] = useState<string>("");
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

      // Let VRRoom360 own 3D flight & warp zoom whenever 360° VR is open
      if (overviewOpen) return;

      const mod = e.ctrlKey || e.metaKey;
      // Horizontal Cmd/Ctrl+swipe switches screens in the 3D cockpit
      if (mod && !e.altKey) {
        const ax = Math.abs(e.deltaX);
        const ay = Math.abs(e.deltaY);
        // Only hijack predominantly horizontal or diagonal swipes when Cmd/Ctrl is held;
        // pure vertical Cmd/Ctrl+scroll belongs to Blueprint explode / Graph ring expand / Globe altitude.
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

      // Cmd/Ctrl + Alt + scroll pulls back into VR Room Overview or dives back in
      if (mod && e.altKey && Math.abs(e.deltaY) > 10) {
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

    const is3DWorkspace =
      workspace === "globe" ||
      workspace === "blueprint" ||
      workspace === "graph";
    if (!is3DWorkspace) {
      onEmitCue(null);
    }

    let cueTimer = 0;
    const emitTransientCue = (msg: string | null) => {
      window.clearTimeout(cueTimer);
      onEmitCue(msg);
      if (msg) {
        cueTimer = window.setTimeout(() => onEmitCue(null), 2000);
      }
    };

    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;

      if (e.key === "0") {
        e.preventDefault();
        onSetOverview(!overviewOpen);
        return;
      }

      const mod = e.ctrlKey || e.metaKey;
      if (overviewOpen || !is3DWorkspace) return;

      if (mod && e.shiftKey) {
        emitTransientCue("Tilt 3D");
      } else if (e.shiftKey && !mod) {
        emitTransientCue("Pan 3D");
      } else if (mod) {
        emitTransientCue(
          workspace === "blueprint"
            ? "Explode / Swipe view"
            : workspace === "graph"
            ? "Expand rings / Swipe view"
            : "Depth / Swipe view"
        );
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      const mod = e.ctrlKey || e.metaKey;
      if (!is3DWorkspace || overviewOpen || (!mod && !e.shiftKey)) {
        emitTransientCue(null);
      } else if (e.shiftKey && !mod) {
        emitTransientCue("Pan 3D");
      } else if (mod && !e.shiftKey) {
        emitTransientCue(
          workspace === "blueprint"
            ? "Explode / Swipe view"
            : workspace === "graph"
            ? "Expand rings / Swipe view"
            : "Depth / Swipe view"
        );
      }
    };

    const clearCue = () => emitTransientCue(null);

    window.addEventListener("wheel", onWheel, { passive: false });
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", clearCue);
    window.addEventListener("pointerdown", clearCue);
    document.addEventListener("visibilitychange", clearCue);
    return () => {
      window.clearTimeout(cueTimer);
      window.removeEventListener("wheel", onWheel);
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", clearCue);
      window.removeEventListener("pointerdown", clearCue);
      document.removeEventListener("visibilitychange", clearCue);
    };
  }, [
    workspace,
    overviewOpen,
    onSwitchWorkspace,
    onOpenChat,
    onSetOverview,
    onEmitCue,
  ]);

  // Peripheral edge portals are intentionally hidden on flat workspaces so Chat & tab controls stay in the top bar without overlapping cards.
  const showPeripherals = false;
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
      style={{ "--workspace-rail-w": `${railWidthPx}px` } as React.CSSProperties}
      className="vr-cockpit-root fixed inset-0 overflow-hidden bg-[#070A0E] text-[#F1F5F9]"
    >
      {/* Shared Lightweight Ambient VR Depth Grid (GPU-composited via CSS vars) */}
      <div
        aria-hidden="true"
        className={`vr-ambient-backdrop pointer-events-none fixed inset-[-40px] z-0 ${
          gyroEnabled ? "vr-gyro-ambient" : ""
        }`}
      />

      {/* Focused Active Workspace Stage (Full 60fps Crisp Render — Never CSS-scaled so WebGL keeps exact 100% size) */}
      <div
        {...(overviewOpen ? { inert: "" } : {})}
        className={`fixed inset-0 z-10 transition-opacity duration-200 ease-out ${transitionDir} ${
          overviewOpen
            ? "opacity-0 pointer-events-none"
            : "opacity-100"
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

          {/* Overhead Top Angled Display: Analytics / Globe (hidden when side panel shifts stage) */}
          {!leftOccupied && !rightOccupied && (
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
          )}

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
          REAL 360° VR/AR SPHERICAL ROOM (7 Openable Live Dashboards + Auto Zoom)
         ===================================================================== */}
      {overviewOpen && (
        <VRRoom360
          requestMotion={requestMotion}
          workspace={workspace}
          focusRequest={vrFocusRequest}
          stats={stats}
          liveData={vrLiveData}
          callbacks={vrCallbacks}
          gyroRef={gyroRef}
          gyroEnabled={gyroEnabled}
          onToggleGyro={onToggleGyro}
          onExit={() => onSetOverview(false)}
        />
      )}

      {/* Ephemeral Whisper-Quiet Gesture Mode Cue (Cleanly positioned under top bar, never overlapping Hubs or Ask bar) */}
      {gestureCue && !overviewOpen && (
        <div className="pointer-events-none fixed top-[64px] left-1/2 -translate-x-1/2 z-[76] rounded-full border border-[#00F59B]/45 bg-[#081118]/92 backdrop-blur-md px-3.5 py-1 font-mono-code text-[11px] font-semibold text-[#00F59B] shadow-[0_8px_28px_rgba(0,0,0,0.6)] fade-slide-in">
          {gestureCue}
        </div>
      )}
    </div>
  );
}
