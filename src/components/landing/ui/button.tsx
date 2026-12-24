import * as React from "react";
import { Slot } from "radix-ui";
import { cva, type VariantProps } from "class-variance-authority";

import { cn } from "@/lib/utils";

const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-md text-sm font-medium no-underline transition-all disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg:not([class*='size-'])]:size-4 shrink-0 [&_svg]:shrink-0 outline-none focus-visible:ring-ring/50 focus-visible:ring-[3px] aria-invalid:ring-destructive/20 aria-invalid:border-destructive",
  {
    variants: {
      variant: {
        default: "bg-primary text-primary-foreground shadow-lp-xs hover:bg-primary/90",
        destructive: "bg-destructive text-white shadow-lp-xs hover:bg-destructive/90 focus-visible:ring-destructive/20",
        outline: "border bg-background shadow-lp-xs hover:bg-accent hover:text-accent-foreground",
        secondary: "bg-secondary text-secondary-foreground shadow-lp-xs hover:bg-secondary/80",
        ghost: "hover:bg-accent hover:text-accent-foreground",
        link: "text-primary underline-offset-4 hover:underline",
        // Variantes de la marca Facilapr (sólidas)
        glass: "bg-white text-deep shadow-[0_1px_2px_rgb(10_4_60/0.2),0_10px_24px_-12px_rgb(10_4_60/0.55)] hover:bg-[#f4f2ff] focus-visible:ring-white/60",
        brand: "bg-[linear-gradient(180deg,#4b22fb,#3607f3)] text-white shadow-[inset_0_1px_0_rgb(255_255_255/0.22),0_1px_2px_rgb(29_15_134/0.3),0_10px_22px_-12px_rgb(54_7_243/0.7)] hover:bg-[linear-gradient(180deg,#4216f5,#2c05d1)] focus-visible:ring-primary/25",
        whatsapp: "bg-[#1f9d5c] text-white shadow-[inset_0_1px_0_rgb(255_255_255/0.2),0_1px_2px_rgb(10_60_30/0.25),0_10px_22px_-12px_rgb(10_60_30/0.6)] hover:bg-[#188a50] focus-visible:ring-white/60",
        outlineLight:
          "bg-transparent text-white shadow-[inset_0_0_0_1.5px_rgb(255_255_255/0.45)] hover:bg-white/12 hover:shadow-[inset_0_0_0_1.5px_#fff] focus-visible:ring-white/60",
      },
      size: {
        default: "h-9 px-4 py-2 has-[>svg]:px-3",
        sm: "h-8 rounded-md gap-1.5 px-3 has-[>svg]:px-2.5",
        lg: "h-10 rounded-md px-6 has-[>svg]:px-4",
        icon: "size-9",
        pill: "h-12 rounded-full px-6 text-base font-semibold [&_svg:not([class*='size-'])]:size-[18px]",
        pillSm: "h-10 rounded-full px-[18px] text-[15px] font-semibold max-[700px]:px-3 max-[700px]:text-sm",
        fab: "size-[58px] rounded-full [&_svg:not([class*='size-'])]:size-7",
      },
    },
    defaultVariants: { variant: "default", size: "default" },
  },
);

function Button({
  className,
  variant,
  size,
  asChild = false,
  ...props
}: React.ComponentProps<"button"> & VariantProps<typeof buttonVariants> & { asChild?: boolean }) {
  const Comp = asChild ? Slot.Root : "button";
  return <Comp data-slot="button" className={cn(buttonVariants({ variant, size, className }))} {...props} />;
}

export { Button, buttonVariants };
