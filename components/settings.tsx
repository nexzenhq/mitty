import { render, type ComponentChildren, type ComponentType } from "preact";
import {
  DEFAULTS,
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
        "flex items-center justify-between gap-4 border-b border-cream/10 py-4 last:border-0",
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

export function SettingRow({
  field,
  settings,
  disabled = false,
}: {
  field: Field;
  settings: Settings;
  disabled?: boolean;
}) {
  const props = { "aria-label": field.label, disabled };
  const inputClass =
    "rounded-full border border-cream/15 bg-night/40 px-3 py-2 text-sm";
  function control() {
    switch (field.type) {
      case "toggle":
        return (
          <Switch
            {...props}
            checked={settings[field.key]}
            onCheckedChange={(value) => saveSetting(field.key, value)}
          />
        );
      case "number":
        return (
          <input
            {...props}
            className={cn(inputClass, "w-20")}
            type="number"
            min={field.min}
            max={field.max}
            value={settings[field.key]}
            onChange={(e) => {
              const input = e.currentTarget;
              const n = Math.round(input.valueAsNumber);
              const value =
                n >= field.min && n <= field.max ? n : DEFAULTS[field.key];
              input.value = String(value);
              saveSetting(field.key, value);
            }}
          />
        );
      case "select":
        return (
          <select
            {...props}
            className={inputClass}
            value={settings[field.key]}
            onChange={(e) => {
              const option = field.options.find(
                ([value]) => value === e.currentTarget.value,
              );
              if (option) saveSetting(field.key, option[0]);
            }}
          >
            {field.options.map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        );
    }
  }
  return (
    <Row
      label={field.label}
      desc={field.desc}
      className={cn(disabled && "opacity-55")}
    >
      {control()}
    </Row>
  );
}

export function Brand() {
  return (
    <div className="flex items-center gap-2.5 text-xl font-bold tracking-tight">
      <img src="/icon-48.png" width="30" height="30" alt="" />
      Mitty
    </div>
  );
}
