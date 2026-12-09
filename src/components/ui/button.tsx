import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0 rounded-lg text-sm font-medium transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400/60 disabled:pointer-events-none disabled:opacity-45 cursor-pointer select-none",
  {
    variants: {
      variant: {
        default:
          "bg-zinc-100 text-zinc-950 hover:bg-white shadow-xs",
        emerald:
          "bg-emerald-400 text-emerald-950 font-semibold hover:bg-emerald-300 shadow-sm shadow-emerald-950/30",
        secondary:
          "bg-zinc-800/90 text-zinc-100 border border-zinc-700/80 hover:bg-zinc-700/80 hover:border-zinc-600",
        outline:
          "border border-zinc-700/80 bg-zinc-950/40 text-zinc-200 hover:bg-zinc-800/70 hover:text-white hover:border-zinc-600",
        ghost:
          "text-zinc-300 hover:bg-zinc-800/70 hover:text-white",
        destructive:
          "bg-red-500/15 text-red-300 border border-red-500/35 hover:bg-red-500/25",
      },
      size: {
        xs: "h-7 px-2.5 text-xs rounded-md",
        sm: "h-8 px-3 text-xs rounded-lg",
        default: "h-9 px-4 py-2",
        lg: "h-10 px-5 text-sm rounded-xl",
        icon: "h-8 w-8 rounded-lg",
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
