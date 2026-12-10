import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0 rounded-[8px] text-sm font-medium transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0B4F3A] focus-visible:ring-offset-2 focus-visible:ring-offset-[#FAF9F6] disabled:pointer-events-none disabled:opacity-45 cursor-pointer select-none",
  {
    variants: {
      variant: {
        default:
          "bg-[#111110] text-[#FAF9F6] border-[1.5px] border-[#111110] hover:bg-[#2A2A28] shadow-[2px_2px_0_rgba(17,17,16,0.14)]",
        brand:
          "bg-[#0B4F3A] text-[#FAF9F6] border-[1.5px] border-[#0B4F3A] font-semibold hover:bg-[#083D2C] shadow-[2px_2px_0_rgba(17,17,16,0.16)]",
        emerald:
          "bg-[#0B4F3A] text-[#FAF9F6] border-[1.5px] border-[#0B4F3A] font-semibold hover:bg-[#083D2C] shadow-[2px_2px_0_rgba(17,17,16,0.16)]",
        secondary:
          "bg-[#FFFFFF] text-[#111110] border-[1.5px] border-[#111110]/20 hover:bg-[#F1EFE9] hover:border-[#111110]/35 shadow-[2px_2px_0_rgba(17,17,16,0.10)]",
        outline:
          "border-[1.5px] border-[#111110]/20 bg-[#FAF9F6] text-[#111110] hover:bg-[#F1EFE9] hover:border-[#111110]/35",
        ghost:
          "text-[#3D3C38] hover:bg-[#F1EFE9] hover:text-[#111110]",
        destructive:
          "bg-[#F8E3DF] text-[#7A2318] border-[1.5px] border-[#7A2318]/30 hover:bg-[#F2D1CA]",
      },
      size: {
        xs: "min-h-[34px] px-2.5 text-xs rounded-[8px]",
        sm: "min-h-[38px] px-3 text-xs rounded-[8px]",
        default: "min-h-[44px] px-4 py-2",
        lg: "min-h-[46px] px-5 text-sm rounded-[8px]",
        icon: "h-[44px] w-[44px] rounded-[8px]",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  asChild?: boolean;
}

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, asChild = false, ...props }, ref) => {
    const Comp = asChild ? Slot : "button";
    return (
      <Comp
        className={cn(buttonVariants({ variant, size, className }))}
        ref={ref}
        {...props}
      />
    );
  }
);
Button.displayName = "Button";

export { Button, buttonVariants };
