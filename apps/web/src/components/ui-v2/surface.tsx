import * as React from "react";
import { cn } from "@/lib/utils";

export type SurfaceVariant = "default" | "elevated" | "glass" | "accent" | "interactive";

export interface SurfaceProps extends React.HTMLAttributes<HTMLDivElement> {
  variant?: SurfaceVariant;
  as?: React.ElementType;
}

export const Surface = React.forwardRef<HTMLDivElement, SurfaceProps>(
  ({ className, variant = "default", as: Component = "div", ...props }, ref) => {
    return (
      <Component
        ref={ref as React.Ref<HTMLElement>}
        className={cn(
          "rounded-2xl border border-border/75 dark:border-white/[0.08] transition-colors",
          variant === "default" && "bg-card dark:bg-[#08090c]/90 backdrop-blur-md",
          variant === "elevated" && "bg-card dark:bg-[#090b10]/94 shadow-md dark:shadow-[0_20px_50px_-24px_rgba(0,0,0,0.9)] backdrop-blur-xl",
          variant === "glass" && "surface-glass dark:bg-[#07080b]/88 dark:backdrop-blur-2xl",
          variant === "accent" && "surface-accent dark:border-orange-500/20",
          variant === "interactive" && "surface-interactive dark:bg-[#08090c]/90 dark:hover:border-white/[0.16]",
          className,
        )}
        {...props}
      />
    );
  },
);
Surface.displayName = "Surface";
