import type { SVGProps } from "react";

export type BrandTone = "clarity" | "telemetry";

interface BrandEmblemProps extends SVGProps<SVGSVGElement> {
  size?: number;
  tone?: BrandTone;
}

/**
 * Crosshair-globe emblem adapting cleanly between Clarity (Paper + Cobalt + Lime spark)
 * and Telemetry (Obsidian + Signal White + Sensor Ice arc).
 */
export function BrandEmblem({
  size = 22,
  tone = "telemetry",
  className = "",
  ...rest
}: BrandEmblemProps) {
  const strokeMain = tone === "clarity" ? "#15368A" : "#F1F5F9";
  const arcColor = tone === "clarity" ? "#9CD615" : "#78D5E3";

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      className={className}
      {...rest}
    >
      <circle cx="12" cy="12" r="7.5" stroke={strokeMain} strokeWidth="1.45" />
      <ellipse cx="12" cy="12" rx="3.4" ry="7.5" stroke={strokeMain} strokeWidth="1.2" />
      <path d="M4.8 12H19.2" stroke={strokeMain} strokeWidth="1.2" />
      <path d="M12 2.2V5.2M12 18.8V21.8M2.2 12H5.2M18.8 12H21.8" stroke={strokeMain} strokeWidth="1.45" />
      <path
        d="M14.2 3.1A9.2 9.2 0 0 1 20.9 9.8"
        stroke={arcColor}
        strokeWidth="2.1"
        strokeLinecap="round"
      />
    </svg>
  );
}

interface BrandWordmarkProps {
  compact?: boolean;
  tone?: BrandTone;
}

/**
 * Global Risk Guide brand lockup matching the Depth-Driven Hybrid identity.
 */
export function BrandWordmark({
  compact = false,
  tone = "telemetry",
}: BrandWordmarkProps) {
  const wordmarkColor = tone === "clarity" ? "text-[#15368A]" : "text-[#F1F5F9]";

  return (
    <span className="inline-flex items-center gap-2.5 select-none">
      <BrandEmblem size={20} tone={tone} className="shrink-0" />
      {!compact && (
        <span
          className={`hidden sm:inline text-[12px] font-semibold tracking-[0.12em] uppercase whitespace-nowrap ${wordmarkColor}`}
        >
          Global Risk Guide
        </span>
      )}
    </span>
  );
}
