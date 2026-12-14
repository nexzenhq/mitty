import { useState } from "preact/hooks";
import { NumberField } from "@/components/ui/number-field";
import { DEFAULTS, saveSetting, type Settings } from "@/lib/settings";
import { GlobalIcon } from "@solar-icons/react/bold-duotone/global";
import type { Field } from "@/components/pages";
import { Row, ToggleRow } from "@/components/settings";
import { cn } from "@/components/ui";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

function TemperatureLabel({
  value,
  label,
}: {
  value: Settings["weatherUnit"];
  label: string;
}) {
  return (
    <span className="inline-flex items-center gap-2">
      {value === "auto" ? (
        <GlobalIcon
          size={18}
          aria-hidden="true"
          className="shrink-0 text-apricot"
        />
      ) : (
        <span
          aria-hidden="true"
          className="inline-grid size-[18px] shrink-0 place-items-center text-xs font-semibold text-apricot"
        >
          {value === "c" ? "°C" : "°F"}
        </span>
      )}
      {label}
    </span>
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
  if (field.type === "toggle")
    return <ToggleRow field={field} settings={settings} disabled={disabled} />;
  const input =
    field.type === "number" ? (
      <NumberSetting
        field={field}
        value={settings[field.key]}
        disabled={disabled}
      />
    ) : (
      <Select<Settings["weatherUnit"]>
        disabled={disabled}
        items={Object.fromEntries(
          field.options.map(([value, label]) => [
            value,
            <TemperatureLabel value={value} label={label} />,
          ]),
        )}
        value={settings[field.key]}
        onValueChange={(value) => {
          if (value !== null) saveSetting(field.key, value);
        }}
      >
        <SelectTrigger aria-label={field.label}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {field.options.map(([value, label]) => (
            <SelectItem key={value} value={value}>
              <TemperatureLabel value={value} label={label} />
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    );
  return (
    <Row
      label={field.label}
      desc={field.desc}
      className={cn(disabled && "opacity-55")}
    >
      {input}
    </Row>
  );
}

function NumberSetting({
  field,
  value,
  disabled,
}: {
  field: Extract<Field, { type: "number" }>;
  value: number;
  disabled: boolean;
}) {
  // Keep partial edits local until blur or a completed step.
  const [draft, setDraft] = useState<number | null>();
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
      onValueCommitted={(next) => {
        const rounded = Math.round(next ?? DEFAULTS[field.key]);
        const saved =
          rounded >= field.min && rounded <= field.max
            ? rounded
            : DEFAULTS[field.key];
        setDraft(undefined);
        if (saved !== value) saveSetting(field.key, saved);
      }}
    />
  );
}
