import type { ProductType } from "../../server/types.js";

export function ProductSvgIcon({ type }: { type: ProductType }) {
  if (type === "ebike") {
    return (
      <svg width="34" height="24" viewBox="0 0 36 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">
        <circle cx="8" cy="17" r="5" />
        <circle cx="28" cy="17" r="5" />
        <path d="M8 17l7-9h8l5 9M15 8l-2-3h-3M23 8l2-3h3M15 17h6" />
      </svg>
    );
  }
  if (type === "replacement_battery") {
    return (
      <svg width="34" height="24" viewBox="0 0 36 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">
        <rect x="6" y="6" width="22" height="13" rx="2.5" />
        <path d="M28 10h2.5v5H28M17 9l-2.5 3.5h3.5L15.5 16" />
      </svg>
    );
  }
  if (type === "semiconductor") {
    return (
      <svg width="34" height="24" viewBox="0 0 36 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">
        <rect x="10" y="5" width="16" height="14" rx="2" />
        <rect x="14" y="9" width="8" height="6" rx="1" />
        <path d="M14 2v3M18 2v3M22 2v3M14 19v3M18 19v3M22 19v3M7 9h3M7 15h3M26 9h3M26 15h3" />
      </svg>
    );
  }
  return (
    <svg width="34" height="24" viewBox="0 0 36 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">
      <rect x="10" y="7" width="14" height="11" rx="2" />
      <path d="M14 7V4M20 7V4M6 13h4M24 13h6" />
    </svg>
  );
}
