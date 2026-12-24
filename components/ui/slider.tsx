import { Slider as BaseSlider } from "@base-ui/react/slider";
import type { ComponentProps } from "preact";
import { cn } from "./index";

type SliderProps = Omit<
  ComponentProps<typeof BaseSlider.Root<number>>,
  "className" | "children"
> & {
  label: string;
  className?: string;
};

/** A single-value slider; `label` names the thumb for screen readers. */
export const Slider = ({ label, className, ...props }: SliderProps) => (
  <BaseSlider.Root className={cn("w-40 shrink-0", className)} {...props}>
    <BaseSlider.Control className="flex h-6 cursor-pointer touch-none items-center select-none">
      <BaseSlider.Track className="h-1.5 w-full rounded-full bg-cream/15">
        <BaseSlider.Indicator className="rounded-full bg-primary" />
        <BaseSlider.Thumb
          getAriaLabel={() => label}
          className="size-4 rounded-full bg-cream shadow-sm ring-1 ring-black/20 transition-shadow has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-primary"
        />
      </BaseSlider.Track>
    </BaseSlider.Control>
  </BaseSlider.Root>
);
