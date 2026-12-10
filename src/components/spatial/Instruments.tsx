import { memo, useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import {
  ArrowLeftRight,
  ArrowUpDown,
  ChevronDown,
  ChevronRight,
  GripHorizontal,
  Maximize2,
  Minimize2,
  X,
} from "lucide-react";

export const ORBIT_ACCENT = "#00F59B";
export const ORBIT_CYAN = "#38BDF8";
export const ORBIT_WARN = "#F59E0B";
export const ORBIT_DANGER = "#F87171";
export const ORBIT_NEUTRAL = "#7C8E9E";

export type PanelPlacement = "left" | "right" | "top" | "bottom";

export const MetricGauge = memo(function MetricGauge({
  value,
  max = 100,
  displayValue,
  label,
  sub,
  tone = "accent",
  size = 94,
  thickness = 7,
}: {
  value: number;
  max?: number;
  displayValue?: string;
  label: string;
  sub?: string;
  tone?: "accent" | "cyan" | "warn" | "danger" | "neutral";
  size?: number;
  thickness?: number;
}) {
  const pct = Math.max(0, Math.min(100, (value / Math.max(1, max)) * 100));
  const radius = (size - thickness) / 2;
  const circumference = 2 * Math.PI * radius;
  const color =
    tone === "accent"
      ? ORBIT_ACCENT
      : tone === "cyan"
      ? ORBIT_CYAN
      : tone === "warn"
      ? ORBIT_WARN
      : tone === "danger"
      ? ORBIT_DANGER
      : ORBIT_NEUTRAL;

  return (
    <div className="flex flex-col items-center">
      <div className="relative" style={{ width: size, height: size }}>
        <svg width={size} height={size} className="-rotate-90">
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke="rgba(148, 197, 232, 0.14)"
            strokeWidth={thickness}
          />
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke={color}
            strokeWidth={thickness}
            strokeLinecap="round"
            strokeDasharray={`${(circumference * pct) / 100} ${circumference}`}
            style={{
              filter: `drop-shadow(0 0 6px ${color}66)`,
              transition: "stroke-dasharray 500ms cubic-bezier(0.22, 1, 0.36, 1)",
            }}
          />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
          <span className="font-mono-code text-base font-semibold text-[#EBF4FA] leading-none">
            {displayValue ?? Math.round(value)}
          </span>
          {sub && (
            <span className="mt-1 font-mono-code text-[10px] text-[#90A8BC] leading-none">
              {sub}
            </span>
          )}
        </div>
      </div>
      <span className="mt-1.5 text-[11px] font-medium text-[#90A8BC] text-center">
        {label}
      </span>
    </div>
  );
});

export const MeterBar = memo(function MeterBar({
  label,
  value,
  max = 100,
  detail,
  tone = "cyan",
  onClick,
}: {
  label: string;
  value: number;
  max?: number;
  detail?: string;
  tone?: "accent" | "cyan" | "warn" | "danger";
  onClick?: () => void;
}) {
  const pct = Math.max(4, Math.min(100, (value / Math.max(1, max)) * 100));
  const fill =
    tone === "accent"
      ? ORBIT_ACCENT
      : tone === "warn"
      ? ORBIT_WARN
      : tone === "danger"
      ? ORBIT_DANGER
      : ORBIT_CYAN;

  const content = (
    <div className="grid gap-1.5">
      <div className="flex items-baseline justify-between gap-2 text-xs">
        <span className="font-medium text-[#EBF4FA] truncate">{label}</span>
        {detail && (
          <span className="font-mono-code text-[11px] text-[#90A8BC] shrink-0">
            {detail}
          </span>
        )}
      </div>
      <div className="h-2 w-full rounded-[4px] bg-[#04080B] border border-[#94C5E8]/15 overflow-hidden">
        <div
          className="h-full rounded-[3px] transition-all duration-500"
          style={{ width: `${pct}%`, backgroundColor: fill }}
        />
      </div>
    </div>
  );

  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        className="w-full text-left rounded-[8px] border border-[#94C5E8]/15 bg-[#0D1924]/70 hover:border-[#38BDF8]/45 px-3 py-2 cursor-pointer transition-colors"
      >
        {content}
      </button>
    );
  }

  return (
    <div className="rounded-[8px] border border-[#94C5E8]/15 bg-[#0D1924]/60 px-3 py-2">
      {content}
    </div>
  );
});

export const Readout = memo(function Readout({
  label,
  value,
  accent = false,
}: {
  label: string;
  value: ReactNode;
  accent?: boolean;
}) {
  return (
    <div className="rounded-[8px] border border-[#94C5E8]/16 bg-[#0D1924]/70 px-3 py-2">
      <div className="text-[11px] text-[#90A8BC] truncate">{label}</div>
      <div
        className={`mt-0.5 font-mono-code text-sm font-semibold truncate ${
          accent ? "text-[#00F59B]" : "text-[#EBF4FA]"
        }`}
      >
        {value}
      </div>
    </div>
  );
});

export const Disclosure = memo(function Disclosure({
  label = "Details",
  defaultOpen = false,
  children,
}: {
  label?: string;
  defaultOpen?: boolean;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className="grid gap-2">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className={`inline-flex w-fit items-center gap-1.5 rounded-[8px] border px-2.5 py-1.5 text-xs font-medium cursor-pointer transition-colors ${
          open
            ? "border-[#00F59B]/40 bg-[#00F59B]/10 text-[#00F59B]"
            : "border-[#94C5E8]/20 bg-[#0D1924]/75 text-[#90A8BC] hover:text-[#EBF4FA] hover:border-[#38BDF8]/40"
        }`}
      >
        {open ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
        <span>{open ? `Hide ${label.toLowerCase()}` : label}</span>
      </button>
      {open && (
        <div className="rounded-[8px] border border-[#94C5E8]/16 bg-[#0D1924]/65 px-3 py-2.5 text-xs leading-relaxed text-[#C2D6E6] fade-slide-in">
          {children}
        </div>
      )}
    </div>
  );
});

const PANEL_SHELL: Record<PanelPlacement, string> = {
  left: "left-3 top-[64px] bottom-3 w-[440px] xl:w-[480px] max-w-[calc(100vw-24px)] slide-in-left",
  right: "right-3 top-[64px] bottom-3 w-[440px] xl:w-[480px] max-w-[calc(100vw-24px)] slide-in-right",
  top: "inset-x-3 top-[62px] h-[min(52vh,440px)] slide-in-top",
  bottom: "inset-x-3 bottom-3 h-[min(52vh,440px)] slide-in-bottom",
};

export const SpatialPanelHost = memo(function SpatialPanelHost({
  title,
  icon,
  placement,
  fullscreen,
  defaultFullscreen = false,
  canFullscreen = true,
  headerExtra,
  onFlip,
  onToggleFullscreen,
  onClose,
  children,
}: {
  title: string;
  icon: ReactNode;
  placement: PanelPlacement;
  fullscreen?: boolean;
  defaultFullscreen?: boolean;
  canFullscreen?: boolean;
  headerExtra?: ReactNode;
  onFlip: () => void;
  onToggleFullscreen?: () => void;
  onClose: () => void;
  children: ReactNode;
}) {
  const [localFullscreen, setLocalFullscreen] = useState(defaultFullscreen);
  const isControlledFullscreen =
    fullscreen !== undefined && onToggleFullscreen !== undefined;
  const isFullscreen = isControlledFullscreen
    ? Boolean(fullscreen)
    : localFullscreen;

  const handleToggleFullscreen = () => {
    if (isControlledFullscreen) {
      onToggleFullscreen?.();
    } else {
      setLocalFullscreen((v) => !v);
    }
  };

  useEffect(() => {
    setLocalFullscreen(defaultFullscreen);
  }, [defaultFullscreen]);

  // Capture Escape when in Full-Screen Focus view so it cleanly exits Focus first
  // without dismissing the underlying panel or workspace.
  useEffect(() => {
    if (!isFullscreen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopImmediatePropagation();
        if (isControlledFullscreen) {
          onToggleFullscreen?.();
        } else {
          setLocalFullscreen(false);
        }
      }
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [isFullscreen, isControlledFullscreen, onToggleFullscreen]);

  const vertical = placement === "top" || placement === "bottom";
  const [dragOffset, setDragOffset] = useState<{ x: number; y: number }>({
    x: 0,
    y: 0,
  });
  const [isDraggingPanel, setIsDraggingPanel] = useState(false);
  const dragStartRef = useRef<{
    pointerId: number;
    x: number;
    y: number;
    t: number;
  } | null>(null);

  const handleHeaderPointerDown = (e: React.PointerEvent<HTMLElement>) => {
    if (isFullscreen) return;
    const target = e.target as HTMLElement | null;
    if (target?.closest("button, a, input")) return;
    dragStartRef.current = {
      pointerId: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      t: Date.now(),
    };
    setIsDraggingPanel(true);
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore pointer capture errors
    }
  };

  const handleHeaderPointerMove = (e: React.PointerEvent<HTMLElement>) => {
    const start = dragStartRef.current;
    if (!start || start.pointerId !== e.pointerId) return;
    const dx = e.clientX - start.x;
    const dy = e.clientY - start.y;
    setDragOffset(vertical ? { x: 0, y: dy } : { x: dx, y: dy * 0.12 });
  };

  const handleHeaderPointerUp = (e: React.PointerEvent<HTMLElement>) => {
    const start = dragStartRef.current;
    if (!start || start.pointerId !== e.pointerId) return;
    dragStartRef.current = null;
    setIsDraggingPanel(false);
    const dx = e.clientX - start.x;
    const dy = e.clientY - start.y;
    const dt = Math.max(16, Date.now() - start.t);
    setDragOffset({ x: 0, y: 0 });

    if (vertical) {
      const outward = placement === "bottom" ? dy : -dy;
      const inward = -outward;
      if (outward > 85 || (outward > 45 && outward / dt > 0.45)) {
        onClose();
      } else if (inward > 120) {
        onFlip();
      }
    } else {
      const outward = placement === "left" ? -dx : dx;
      const inward = -outward;
      if (outward > 95 || (outward > 50 && outward / dt > 0.5)) {
        onClose();
      } else if (inward > 155) {
        onFlip();
      }
    }
  };

  const dragStyle =
    !isFullscreen && (dragOffset.x !== 0 || dragOffset.y !== 0)
      ? {
          transform: `translate3d(${dragOffset.x.toFixed(1)}px, ${dragOffset.y.toFixed(1)}px, 0)`,
          opacity: Math.max(
            0.42,
            1 - Math.abs(vertical ? dragOffset.y : dragOffset.x) / 360
          ),
          transition: "none",
        }
      : undefined;

  const panelNode = (
    <>
      {isFullscreen && (
        <div
          aria-hidden="true"
          data-spatial-panel="true"
          onClick={handleToggleFullscreen}
          className="fixed inset-0 z-[80] bg-[#04080B]/78 backdrop-blur-md"
        />
      )}
      <aside
        data-spatial-panel="true"
        data-panel-fullscreen={isFullscreen ? "true" : "false"}
        aria-label={title}
        style={dragStyle}
        className={
          isFullscreen
            ? "fixed inset-3 sm:inset-5 z-[85] rounded-[14px] spatial-glass !bg-[#050D15]/98 border-[#00F59B]/35 shadow-[0_36px_110px_rgba(0,0,0,0.88)] flex flex-col overflow-hidden fade-slide-in"
            : `fixed z-[60] rounded-[12px] spatial-glass !bg-[#050D15]/97 shadow-[0_32px_90px_rgba(0,0,0,0.75)] flex flex-col overflow-hidden ${PANEL_SHELL[placement]}`
        }
      >
      <header
        onPointerDown={handleHeaderPointerDown}
        onPointerMove={handleHeaderPointerMove}
        onPointerUp={handleHeaderPointerUp}
        onPointerCancel={handleHeaderPointerUp}
        className={`px-3.5 py-2.5 shrink-0 border-b border-[#94C5E8]/15 bg-[#081118]/92 flex items-center justify-between gap-2 select-none ${
          isFullscreen
            ? ""
            : isDraggingPanel
            ? "cursor-grabbing"
            : "cursor-grab"
        }`}
      >
        <div className="flex items-center gap-2 min-w-0">
          {!isFullscreen && (
            <GripHorizontal
              size={13}
              className="text-[#7C8E9E] shrink-0 opacity-65"
            />
          )}
          <span className="h-8 w-8 rounded-[8px] border border-[#00F59B]/30 bg-[#00F59B]/10 text-[#00F59B] flex items-center justify-center shrink-0">
            {icon}
          </span>
          <h2 className="text-sm font-semibold text-[#EBF4FA] truncate m-0">
            {title}
          </h2>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {headerExtra}
          {!isFullscreen && (
            <button
              type="button"
              onClick={onFlip}
              aria-label={vertical ? "Flip panel vertically" : "Flip panel side"}
              className="h-8 w-8 rounded-[8px] border border-[#94C5E8]/20 bg-[#0D1924]/80 text-[#90A8BC] hover:text-[#00F59B] hover:border-[#00F59B]/40 flex items-center justify-center cursor-pointer transition-colors"
            >
              {vertical ? (
                <ArrowUpDown size={14} />
              ) : (
                <ArrowLeftRight size={14} />
              )}
            </button>
          )}
          {canFullscreen && (
            <button
              type="button"
              onClick={handleToggleFullscreen}
              aria-pressed={isFullscreen}
              aria-label={
                isFullscreen
                  ? `Exit focus view for ${title}`
                  : `Full screen focus view for ${title}`
              }
              className={`h-8 px-2.5 rounded-[8px] border text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                isFullscreen
                  ? "border-[#00F59B]/55 bg-[#00F59B]/16 text-[#00F59B] hover:bg-[#00F59B]/24"
                  : "border-[#38BDF8]/32 bg-[#0D1924]/85 text-[#BAE6FD] hover:text-[#00F59B] hover:border-[#00F59B]/50"
              }`}
            >
              {isFullscreen ? (
                <>
                  <Minimize2 size={13} />
                  <span className="hidden sm:inline">Exit focus</span>
                </>
              ) : (
                <>
                  <Maximize2 size={13} />
                  <span className="hidden sm:inline">Focus</span>
                </>
              )}
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            aria-label={`Close ${title}`}
            className="h-8 px-2 rounded-[8px] border border-[#94C5E8]/24 bg-[#0D1924]/85 text-[#C2D6E6] hover:text-[#FECACA] hover:border-[#F87171]/55 hover:bg-[#3F1215]/60 flex items-center justify-center gap-1 text-xs font-medium cursor-pointer transition-colors"
          >
            <X size={14} />
            <span className="hidden sm:inline">Close</span>
          </button>
        </div>
      </header>

      <div className="flex-1 flex flex-col overflow-hidden">{children}</div>
    </aside>
    </>
  );

  if (typeof document !== "undefined") {
    return createPortal(panelNode, document.body);
  }
  return panelNode;
});
