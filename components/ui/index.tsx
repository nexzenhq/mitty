import { Button as BaseButton } from "@base-ui/react/button";
import { Switch as BaseSwitch } from "@base-ui/react/switch";
import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";
import type { ComponentProps } from "preact";

export const cn = (...inputs: ClassValue[]) => twMerge(clsx(inputs));

type Styled<T> = Omit<T, "className"> & { className?: string };

export const Button = ({
  className,
  ...props
}: Styled<ComponentProps<typeof BaseButton>>) => (
  <BaseButton
    className={cn(
      "inline-flex items-center justify-center gap-2 rounded-full bg-cream/10 px-4 py-2 text-sm font-medium text-cream ring-1 ring-cream/15 transition ring-inset hover:bg-cream/20 disabled:opacity-50",
      className,
    )}
    {...props}
  />
);

export const Switch = ({
  className,
  ...props
}: Styled<ComponentProps<typeof BaseSwitch.Root>>) => (
  <BaseSwitch.Root
    className={cn(
      "group inline-flex h-6 w-10 shrink-0 items-center rounded-full bg-cream/20 p-0.5 ring-1 ring-cream/15 transition-colors ring-inset data-checked:bg-primary data-checked:glow data-disabled:cursor-default data-disabled:opacity-50",
      className,
    )}
    {...props}
  >
    <BaseSwitch.Thumb className="size-5 rounded-full bg-cream shadow-sm transition-transform group-data-checked:translate-x-4 group-data-checked:bg-ink" />
  </BaseSwitch.Root>
);

export const Card = ({ className, ...props }: ComponentProps<"section">) => (
  <section
    className={cn("rounded-2xl bg-black/35 px-6 py-2 text-cream", className)}
    {...props}
  />
);

export const Title = ({
  className,
  children,
  ...props
}: ComponentProps<"h1">) => (
  <h1
    className={cn("display-title text-[clamp(2rem,6vw,3rem)]", className)}
    {...props}
  >
    {children}
  </h1>
);
