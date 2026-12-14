import { render, type ComponentChildren, type ComponentType } from "preact";
import {
  loadSettings,
  onSettingsChange,
  saveSetting,
  type Settings,
} from "@/lib/settings";
import type { Field } from "./pages";
import { Switch, cn } from "./ui";
import "./ui/theme.css";

export function mountSettings(App: ComponentType<{ settings: Settings }>) {
  const update = (settings: Settings) =>
    render(<App settings={settings} />, document.body);
  onSettingsChange(update);
  loadSettings().then(update);
}

export function Row({
  label,
  desc,
  children,
  className,
}: {
  label: string;
  desc?: string;
  children: ComponentChildren;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "flex items-center justify-between gap-4 border-b border-cream/10 py-3 last:border-0",
        className,
      )}
    >
      <div>
        <div className="font-semibold tracking-tight">{label}</div>
        {desc && (
          <p className="mt-0.5 text-[13px] leading-snug text-cream/65">
            {desc}
          </p>
        )}
      </div>
      {children}
    </div>
  );
}

export function ToggleRow({
  field,
  settings,
  disabled = false,
}: {
  field: Extract<Field, { type: "toggle" }>;
  settings: Settings;
  disabled?: boolean;
}) {
  return (
    <Row
      label={field.label}
      desc={field.desc}
      className={cn(disabled && "opacity-55")}
    >
      {" "}
      <Switch
        aria-label={field.label}
        disabled={disabled}
        checked={settings[field.key]}
        onCheckedChange={(value) => saveSetting(field.key, value)}
      />
    </Row>
  );
}

export function Brand() {
  return (
    <div className="flex items-center gap-1 text-xl font-bold leading-[27px]">
      <img src="/icon-48.png" width="24" height="24" alt="" />
      Mitty Search
    </div>
  );
}
