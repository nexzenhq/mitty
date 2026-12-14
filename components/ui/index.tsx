import { Button as BaseButton } from "@base-ui/react/button";
import { Switch as BaseSwitch } from "@base-ui/react/switch";
import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";
import type { ComponentProps } from "preact";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

type Styled<T> = Omit<T, "className"> & { className?: string };

export function Button({
  className,
  ...props
}: Styled<ComponentProps<typeof BaseButton>>) {
  return (
    <BaseButton
      className={cn(
        "inline-flex items-center justify-center gap-2 rounded-full bg-cream/10 px-4 py-2 text-sm font-medium text-cream ring-1 ring-inset ring-cream/15 transition hover:bg-cream/20 disabled:opacity-50",
        className,
      )}
      {...props}
    />
  );
}

export function Switch({
  className,
  ...props
}: Styled<ComponentProps<typeof BaseSwitch.Root>>) {
  return (
    <BaseSwitch.Root
      className={cn(
        "group inline-flex h-6 w-10 shrink-0 items-center rounded-full bg-cream/20 p-0.5 ring-1 ring-inset ring-cream/15 transition-colors data-checked:bg-primary data-checked:glow data-disabled:cursor-default data-disabled:opacity-50",
        className,
      )}
      {...props}
    >
      <BaseSwitch.Thumb className="size-5 rounded-full bg-cream shadow-sm transition-transform group-data-checked:translate-x-4 group-data-checked:bg-ink" />
    </BaseSwitch.Root>
  );
}

export function Card({ className, ...props }: ComponentProps<"section">) {
  return (
    <section
      className={cn(
        "glass rounded-[28px] bg-night/35 px-6 py-2 text-cream",
        className,
      )}
      {...props}
    />
  );
}

export function Title({ className, ...props }: ComponentProps<"h1">) {
  return (
    <h1
      className={cn(
        "display-title w-fit max-w-full pb-1 pr-1 text-[clamp(2.5rem,7vw,4.75rem)]",
        className,
      )}
      {...props}
    />
  );
}
