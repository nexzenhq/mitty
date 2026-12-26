import type { JSX, TargetedEvent } from "preact";
import { useState } from "preact/hooks";
import { NumberField } from "@/components/ui/number-field";
import { Slider } from "@/components/ui/slider";
import {
  DEFAULTS,
  THEME_OPACITY,
  resetSettings,
  saveSetting,
  type Settings,
} from "@/lib/settings";
import { GlobalIcon } from "@solar-icons/react/bold-duotone/global";
import { MoonIcon } from "@solar-icons/react/bold-duotone/moon";
import { SunIcon } from "@solar-icons/react/bold-duotone/sun";
import type { Field } from "@/components/pages";
import { Row, ToggleRow } from "@/components/settings";
import { Button, cn } from "@/components/ui";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

const iconClass = "shrink-0 text-apricot";
const unitBadge = (unit: string) => (
  <span
    aria-hidden="true"
    className="inline-grid size-[18px] shrink-0 place-items-center text-xs font-semibold text-apricot"
  >
    {unit}
  </span>
);

const OPTION_ICONS: Partial<
  Record<Settings["weatherUnit" | "timeFormat" | "theme"], JSX.Element>
> = {
  auto: <GlobalIcon size={18} aria-hidden="true" className={iconClass} />,
  c: unitBadge("°C"),
  f: unitBadge("°F"),
  light: <SunIcon size={18} aria-hidden="true" className={iconClass} />,
  dark: <MoonIcon size={18} aria-hidden="true" className={iconClass} />,
};

const SelectOptionLabel = ({
  value,
  label,
}: {
  value: Settings["weatherUnit" | "timeFormat" | "theme"];
  label: string;
}) => {
  const icon = OPTION_ICONS[value];
  if (!icon) return <>{label}</>;
  return (
    <span className="inline-flex items-center gap-2">
      {icon}
      {label}
    </span>
  );
};

export const SettingRow = ({
  field,
  settings,
  disabled = false,
}: {
  field: Field;
  settings: Settings;
  disabled?: boolean;
}) => {
  if (field.type === "toggle")
    return <ToggleRow field={field} settings={settings} disabled={disabled} />;
  const input =
    field.type === "number" ? (
      <NumberSetting
        field={field}
        value={settings[field.key]}
        disabled={disabled}
      />
    ) : field.type === "color" ? (
      <ColorSetting field={field} value={settings[field.key]} />
    ) : field.type === "range" ? (
      <RangeSetting field={field} settings={settings} />
    ) : (
      <SelectSetting
        field={field}
        value={settings[field.key]}
        disabled={disabled}
      />
    );
  return (
    <Row
      label={field.label}
      desc={field.desc}
      className={cn(
        disabled && "opacity-55",
        // Colors pair up in two columns (the Card grid); label above swatches.
        field.type === "color" && "col-span-1! flex-col items-start gap-3",
      )}
    >
      {input}
    </Row>
  );
};

export const SelectSetting = <
  K extends Extract<Field, { type: "select" }>["key"],
>({
  field,
  value,
  disabled,
}: {
  field: { key: K; label: string; options: [Settings[K], string][] };
  value: Settings[K];
  disabled: boolean;
}) => {
  const handleValueChange = (next: Settings[K] | null) => {
    if (next !== null) void saveSetting(field.key, next);
  };

  return (
    <Select<Settings[K]>
      disabled={disabled}
      items={Object.fromEntries(
        field.options.map(([value, label]) => [
          value,
          <SelectOptionLabel key={value} value={value} label={label} />,
        ]),
      )}
      value={value}
      onValueChange={handleValueChange}
    >
      <SelectTrigger aria-label={field.label}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {field.options.map(([value, label]) => (
          <SelectItem key={value} value={value}>
            <SelectOptionLabel value={value} label={label} />
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
};

const NumberSetting = ({
  field,
  value,
  disabled,
}: {
  field: Extract<Field, { type: "number" }>;
  value: number;
  disabled: boolean;
}) => {
  // Keep partial edits local until blur or a completed step.
  const [draft, setDraft] = useState<number | null>();

  const handleValueCommitted = (next: number | null) => {
    const rounded = Math.round(next ?? DEFAULTS[field.key]);
    const saved =
      rounded >= field.min && rounded <= field.max
        ? rounded
        : DEFAULTS[field.key];
    setDraft(undefined);
    if (saved !== value) void saveSetting(field.key, saved);
  };

  return (
    <NumberField
      label={field.label}
      suffix="px"
      className="w-32"
      disabled={disabled}
      min={field.min}
      max={field.max}
      smallStep={1}
      allowOutOfRange
      value={draft === undefined ? value : draft}
      onValueChange={setDraft}
      onValueCommitted={handleValueCommitted}
    />
  );
};

const swatch =
  "size-5 shrink-0 cursor-pointer rounded-full ring-1 ring-cream/25 transition hover:scale-110 aria-pressed:ring-2 aria-pressed:ring-cream aria-pressed:ring-offset-2 aria-pressed:ring-offset-night";

const ColorSetting = ({
  field,
  value,
}: {
  field: Extract<Field, { type: "color" }>;
  value: string;
}) => {
  const isCustom = !!value && !field.presets.some(([hex]) => hex === value);
  const handlePick = (hex: string) => () => void saveSetting(field.key, hex);
  const handleDefault = () => void resetSettings([field.key]);
  // "change" fires once the picker closes; "input" would write to
  // storage.sync on every drag step and hit its write quota.
  const handleCustomChange = (e: TargetedEvent<HTMLInputElement>) =>
    void saveSetting(field.key, e.currentTarget.value);

  return (
    <div className="flex shrink-0 items-center gap-1.5">
      <button
        type="button"
        aria-label="Default"
        title="Default"
        aria-pressed={!value}
        className={cn(
          swatch,
          "bg-[linear-gradient(135deg,transparent_45%,var(--color-cream)_45%,var(--color-cream)_55%,transparent_55%)] opacity-70",
        )}
        onClick={handleDefault}
      />
      {field.presets.map(([hex, name]) => (
        <button
          key={hex}
          type="button"
          aria-label={name}
          title={name}
          aria-pressed={value === hex}
          className={swatch}
          style={{ background: hex }}
          onClick={handlePick(hex)}
        />
      ))}
      <label
        title="Custom color"
        aria-pressed={isCustom}
        className={cn(
          swatch,
          "relative has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-primary",
        )}
        style={{
          background: isCustom
            ? value
            : "conic-gradient(red, yellow, lime, cyan, blue, magenta, red)",
        }}
      >
        <input
          type="color"
          aria-label={`Custom ${field.label.toLowerCase()}`}
          className="absolute inset-0 cursor-pointer opacity-0"
          value={value || "#ff9d52"}
          onChange={handleCustomChange}
        />
      </label>
    </div>
  );
};

const RangeSetting = ({
  field,
  settings,
}: {
  field: Extract<Field, { type: "range" }>;
  settings: Settings;
}) => {
  // Keep drag steps local; storage.sync only gets the released value.
  const [draft, setDraft] = useState<number>();
  const saved = settings[field.key];
  const value = draft ?? saved ?? THEME_OPACITY[settings.theme];

  const handleValueCommitted = (next: number) => {
    setDraft(undefined);
    if (next !== saved) void saveSetting(field.key, next);
  };
  const handleReset = () => void resetSettings([field.key]);

  return (
    <div className="flex items-center gap-3">
      {/* Hidden, not removed, at the default so the slider never shifts. */}
      <Button
        aria-label={`Reset ${field.label}`}
        className={cn(
          "bg-transparent px-3 py-1 text-xs",
          saved === DEFAULTS[field.key] && "invisible",
        )}
        onClick={handleReset}
      >
        Reset
      </Button>
      <Slider
        label={field.label}
        min={field.min}
        max={field.max}
        value={value}
        onValueChange={setDraft}
        onValueCommitted={handleValueCommitted}
      />
      <span className="w-12 text-right text-sm text-cream/65 tabular-nums">
        {value}
        {field.unit}
      </span>
    </div>
  );
};
