import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const badgeVariants = cva(
  "inline-flex items-center gap-1 whitespace-nowrap shrink-0 rounded-[6px] border px-2 py-0.5 text-xs font-medium transition-colors",
  {
    variants: {
      variant: {
        default: "border-[#111110]/20 bg-[#F1EFE9] text-[#111110]",
        secondary: "border-[#111110]/15 bg-[#EFECE4] text-[#3D3C38]",
        outline: "border-[#111110]/22 bg-[#FFFFFF] text-[#111110]",
        success: "border-[#083D2C]/25 bg-[#D7ECE2] text-[#083D2C]",
        warning: "border-[#4F3205]/25 bg-[#F6E4C4] text-[#4F3205]",
        danger: "border-[#7A2318]/25 bg-[#F8E3DF] text-[#7A2318]",
        info: "border-[#103252]/25 bg-[#DBE9F5] text-[#103252]",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  }
);

export interface BadgeProps
  extends React.HTMLAttributes<HTMLSpanElement>,
    VariantProps<typeof badgeVariants> {}

function Badge({ className, variant, ...props }: BadgeProps) {
  return <span className={cn(badgeVariants({ variant }), className)} {...props} />;
}

export { Badge, badgeVariants };
