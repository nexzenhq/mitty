import { ScrollArea as BaseScrollArea } from "@base-ui/react/scroll-area";
import type { ComponentProps } from "preact";
import { cn } from "./index";

export function ScrollArea({
  className,
  children,
  ...props
}: Omit<ComponentProps<typeof BaseScrollArea.Root>, "className"> & {
  className?: string;
}) {
  return (
    <BaseScrollArea.Root
      className={cn("relative min-h-0 min-w-0 overflow-hidden", className)}
      {...props}
    >
      <BaseScrollArea.Viewport className="h-full w-full rounded-[inherit]">
        <BaseScrollArea.Content>{children}</BaseScrollArea.Content>
      </BaseScrollArea.Viewport>
      <BaseScrollArea.Scrollbar className="flex w-1.5 touch-none select-none opacity-0 transition-opacity data-hovering:opacity-100 data-scrolling:opacity-100">
        <BaseScrollArea.Thumb className="relative flex-1 rounded-full bg-cream/25 transition-colors hover:bg-cream/40 active:bg-cream/50" />
      </BaseScrollArea.Scrollbar>
    </BaseScrollArea.Root>
  );
}
