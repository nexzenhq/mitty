import { Select as BaseSelect } from "@base-ui/react/select";
import { AltArrowDownIcon } from "@solar-icons/react/bold-duotone/alt-arrow-down";
import { CheckCircleIcon } from "@solar-icons/react/bold-duotone/check-circle";
import type { ComponentProps } from "preact";
import { cn } from "./index";

export const Select = BaseSelect.Root;
export const SelectValue = BaseSelect.Value;

type Styled<T> = Omit<T, "className"> & { className?: string };

export function SelectTrigger({
  className,
  children,
  ...props
}: Styled<ComponentProps<typeof BaseSelect.Trigger>>) {
  return (
    <BaseSelect.Trigger
      className={cn(
        "group inline-flex h-9 min-w-34 shrink-0 items-center justify-between gap-3 rounded-full bg-cream/5 pl-4 pr-3 text-sm text-cream backdrop-blur-xl transition hover:bg-cream/10 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-primary disabled:cursor-default",
        className,
      )}
      {...props}
    >
      {children}
      <BaseSelect.Icon className="text-apricot transition-transform group-data-popup-open:rotate-180">
        <AltArrowDownIcon size={16} aria-hidden="true" />
      </BaseSelect.Icon>
    </BaseSelect.Trigger>
  );
}

export function SelectContent({
  className,
  children,
  ...props
}: Styled<ComponentProps<typeof BaseSelect.Popup>>) {
  return (
    <BaseSelect.Portal>
      <BaseSelect.Positioner
        align="end"
        sideOffset={6}
        alignItemWithTrigger={false}
        className="z-50"
      >
        <BaseSelect.Popup
          className={cn(
            "min-w-(--anchor-width) rounded-2xl bg-cream/5 p-1 text-cream shadow-xl shadow-black/30 outline-none backdrop-blur-xl",
            className,
          )}
          {...props}
        >
          <BaseSelect.List className="max-h-(--available-height) overflow-y-auto">
            {children}
          </BaseSelect.List>
        </BaseSelect.Popup>
      </BaseSelect.Positioner>
    </BaseSelect.Portal>
  );
}

export function SelectItem({
  className,
  children,
  ...props
}: Styled<ComponentProps<typeof BaseSelect.Item>>) {
  return (
    <BaseSelect.Item
      className={cn(
        "flex cursor-pointer items-center justify-between gap-3 rounded-xl px-3 py-2 text-sm outline-none select-none data-highlighted:bg-cream/10 data-selected:text-apricot",
        className,
      )}
      {...props}
    >
      <BaseSelect.ItemText>{children}</BaseSelect.ItemText>
      <BaseSelect.ItemIndicator>
        <CheckCircleIcon size={16} aria-hidden="true" />
      </BaseSelect.ItemIndicator>
    </BaseSelect.Item>
  );
}
