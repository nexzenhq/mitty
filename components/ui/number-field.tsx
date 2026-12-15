import { NumberField as BaseNumberField } from "@base-ui/react/number-field";
import type { ComponentProps } from "preact";
import { cn } from "./index";

type NumberFieldProps = Omit<
  ComponentProps<typeof BaseNumberField.Root>,
  "className" | "children"
> & {
  label: string;
  suffix?: string;
  className?: string;
};

const stepButton =
  "grid size-7 shrink-0 place-items-center rounded-full text-apricot transition hover:bg-cream/10 active:bg-primary/20 disabled:cursor-default disabled:opacity-35 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-primary";

export function NumberField({
  label,
  suffix,
  className,
  ...props
}: NumberFieldProps) {
  return (
    <BaseNumberField.Root className={cn("w-28 shrink-0", className)} {...props}>
      <BaseNumberField.Group className="flex h-9 items-center rounded-full bg-cream/5 p-1 text-sm text-cream backdrop-blur-xl transition hover:bg-cream/10 has-[input:focus-visible]:ring-1 has-[input:focus-visible]:ring-primary">
        <BaseNumberField.Decrement
          aria-label={`Decrease ${label}`}
          className={stepButton}
        >
          <svg
            aria-hidden="true"
            width="16"
            height="16"
            viewBox="0 0 16 16"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinecap="round"
          >
            <path d="M3 8h10" />
          </svg>
        </BaseNumberField.Decrement>
        <span className="flex min-w-0 flex-1 items-center justify-center gap-1">
          <BaseNumberField.Input
            aria-label={label}
            className={cn(
              "min-w-0 bg-transparent font-medium tabular-nums focus-visible:outline-none",
              suffix ? "w-[3ch] text-right" : "w-full text-center",
            )}
          />
          {suffix && (
            <span aria-hidden="true" className="text-xs text-cream/65">
              {suffix}
            </span>
          )}
        </span>
        <BaseNumberField.Increment
          aria-label={`Increase ${label}`}
          className={stepButton}
        >
          <svg
            aria-hidden="true"
            width="16"
            height="16"
            viewBox="0 0 16 16"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinecap="round"
          >
            <path d="M3 8h10M8 3v10" />
          </svg>
        </BaseNumberField.Increment>
      </BaseNumberField.Group>
    </BaseNumberField.Root>
  );
}
