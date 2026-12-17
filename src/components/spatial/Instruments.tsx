import { memo, useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import {
  MoreHorizontal,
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
  value: number | null;
  max?: number;
  detail?: string;
  tone?: "accent" | "cyan" | "warn" | "danger";
  onClick?: () => void;
}) {
  const pct = value === null ? 0 : Math.max(0, Math.min(100, (value / Math.max(1, max)) * 100));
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
  left: "left-3 md:left-[calc(var(--workspace-rail-w,56px)+12px)] top-[64px] bottom-[72px] md:bottom-3 w-[440px] xl:w-[480px] max-w-[calc(100vw-24px)] md:max-w-[calc(100vw-var(--workspace-rail-w,56px)-24px)] slide-in-left",
  right: "right-3 top-[64px] bottom-[72px] md:bottom-3 w-[440px] xl:w-[480px] max-w-[calc(100vw-24px)] slide-in-right",
  top: "inset-x-3 md:left-[calc(var(--workspace-rail-w,56px)+12px)] top-[62px] h-[min(52vh,440px)] slide-in-top",
  bottom: "inset-x-3 bottom-[72px] md:bottom-3 h-[min(52vh,440px)] slide-in-bottom",
};

export const SpatialPanelHost = memo(function SpatialPanelHost({
  title,
  icon,
  placement,
  tone = "telemetry",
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
  tone?: "clarity" | "telemetry";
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

  const isClarity = tone === "clarity";

  const panelNode = (
    <>
      {isFullscreen && (
        <div
          aria-hidden="true"
          data-spatial-panel="true"
          data-panel-tone={tone}
          onClick={handleToggleFullscreen}
          className={`fixed inset-0 z-[80] backdrop-blur-md ${
            isClarity ? "bg-[#0F172A]/30" : "bg-[#04080B]/78"
          }`}
        />
      )}
      <aside
        data-spatial-panel="true"
        data-panel-tone={tone}
        data-panel-fullscreen={isFullscreen ? "true" : "false"}
        aria-label={title}
        style={dragStyle}
        className={
          isFullscreen
            ? `fixed inset-0 min-[960px]:inset-5 z-[85] min-[960px]:rounded-[14px] flex flex-col overflow-hidden fade-slide-in ${
                isClarity
                  ? "bg-[#FFFFFF] border border-[#DCE3EE] text-[#0F172A] shadow-[0_28px_80px_rgba(15,23,42,0.18)]"
                  : "spatial-glass !bg-[#050D15]/98 border-[#78D5E3]/35 text-[#F1F5F9] shadow-[0_36px_110px_rgba(0,0,0,0.88)]"
              }`
            : `fixed z-[60] rounded-[12px] flex flex-col overflow-hidden ${
                isClarity
                  ? "bg-[#FFFFFF] border border-[#DCE3EE] text-[#0F172A] shadow-[0_24px_64px_rgba(15,23,42,0.12)]"
                  : "spatial-glass !bg-[#070A0E]/97 border border-[#1E2936] text-[#F1F5F9] shadow-[0_32px_90px_rgba(0,0,0,0.75)]"
              } ${PANEL_SHELL[placement]}`
        }
      >
      <header
        onPointerDown={handleHeaderPointerDown}
        onPointerMove={handleHeaderPointerMove}
        onPointerUp={handleHeaderPointerUp}
        onPointerCancel={handleHeaderPointerUp}
        className={`px-3.5 py-2.5 shrink-0 border-b flex items-center justify-between gap-2 select-none ${
          isClarity
            ? "border-[#DCE3EE] bg-[#F5F7FA] text-[#0F172A]"
            : "border-[#1E2936] bg-[#090D13]/96 text-[#F1F5F9]"
        } ${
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
              className={isClarity ? "text-[#7B8FB5] shrink-0" : "text-[#7C8E9E] shrink-0 opacity-65"}
            />
          )}
          <span
            className={`h-8 w-8 rounded-[8px] border flex items-center justify-center shrink-0 ${
              isClarity
                ? "border-[#15368A]/20 bg-[#EEF2F7] text-[#15368A]"
                : "border-[#78D5E3]/30 bg-[#78D5E3]/10 text-[#78D5E3]"
            }`}
          >
            {icon}
          </span>
          <h2 className={`text-sm font-semibold truncate m-0 ${isClarity ? "text-[#0F172A]" : "text-[#F1F5F9]"}`}>
            {title}
          </h2>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {(headerExtra || !isFullscreen || canFullscreen) && (
            <details className="panel-actions relative" onPointerDown={e=>e.stopPropagation()}
              onBlur={e=>{if(!e.currentTarget.contains(e.relatedTarget))e.currentTarget.open=false}}
              onKeyDown={e=>{if(e.key==="Escape"){e.currentTarget.open=false;e.stopPropagation()}}}>
              <summary
                className={`cursor-pointer list-none rounded-full p-2 ${
                  isClarity
                    ? "text-[#5B677A] hover:bg-[#DCE3EE]/55 hover:text-[#15368A]"
                    : "text-slate-300 hover:bg-white/10"
                }`}
                aria-label="Panel actions"
              >
                <MoreHorizontal size={18}/>
              </summary>
              <div
                className={`absolute right-0 top-full z-50 mt-1 grid gap-1 min-w-44 rounded-xl border p-1.5 shadow-2xl ${
                  isClarity
                    ? "border-[#DCE3EE] bg-[#FFFFFF] text-[#0F172A]"
                    : "border-white/10 bg-[#101e2b] text-[#EBF4FA]"
                }`}
                onClick={e=>{if((e.target as Element).closest("button"))e.currentTarget.closest("details")?.removeAttribute("open")}}
              >
                {headerExtra}
                {!isFullscreen && <button type="button" onClick={onFlip}>
                  {vertical?<ArrowUpDown size={14}/>:<ArrowLeftRight size={14}/>}Move panel
                </button>}
                {canFullscreen && <button type="button" onClick={handleToggleFullscreen}>
                  {isFullscreen?<Minimize2 size={14}/>:<Maximize2 size={14}/>}{isFullscreen?"Exit focus":"Full screen"}
                </button>}
              </div>
            </details>
          )}
          <button
            type="button"
            onClick={onClose}
            aria-label={`Close ${title}`}
            className={`h-8 px-2 rounded-[8px] border flex items-center justify-center gap-1 text-xs font-medium cursor-pointer transition-colors ${
              isClarity
                ? "border-[#DCE3EE] bg-[#FFFFFF] text-[#5B677A] hover:text-[#DC2626] hover:border-[#FCA5A5] hover:bg-[#FEF2F2]"
                : "border-[#94C5E8]/24 bg-[#0D1924]/85 text-[#C2D6E6] hover:text-[#FECACA] hover:border-[#F87171]/55 hover:bg-[#3F1215]/60"
            }`}
          >
            <X size={14} />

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
