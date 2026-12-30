import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const button = cva(
  "inline-flex items-center justify-center gap-2 font-medium whitespace-nowrap transition-all disabled:opacity-50 disabled:pointer-events-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink/15 active:scale-[0.98]",
  {
    variants: {
      variant: {
        primary: "bg-night text-on-night hover:opacity-90 shadow-sm",
        brand: "bg-brand text-white hover:brightness-110 shadow-sm",
        secondary:
          "bg-surface text-ink border border-line hover:border-line-strong hover:bg-surface-2",
        ghost: "text-ink hover:bg-black/5",
        emerald: "bg-emerald text-white hover:brightness-105 shadow-sm",
      },
      size: {
        sm: "h-8 px-3 text-[13px] rounded-full",
        md: "h-10 px-4 text-sm rounded-full",
        lg: "h-12 px-6 text-[15px] rounded-full",
        icon: "h-9 w-9 rounded-full",
      },
    },
    defaultVariants: { variant: "primary", size: "md" },
  }
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof button> {}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, ...props }, ref) => (
    <button
      ref={ref}
      className={cn(button({ variant, size }), className)}
      {...props}
    />
  )
);
Button.displayName = "Button";
