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

const SelectOptionLabel = ({
  value,
  label,
}: {
  value: Settings["weatherUnit" | "timeFormat"];
  label: string;
}) => {
  if (value === "12" || value === "24") return <>{label}</>;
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
      className={cn(disabled && "opacity-55")}
    >
      {input}
    </Row>
  );
};

const SelectSetting = <K extends Extract<Field, { type: "select" }>["key"]>({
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
