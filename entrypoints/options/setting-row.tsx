import { DEFAULTS, saveSetting, type Settings } from "@/lib/settings";
import { GlobalIcon } from "@solar-icons/react/bold-duotone/global";
import { TemperatureIcon } from "@solar-icons/react/bold-duotone/temperature";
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
  const Icon = value === "auto" ? GlobalIcon : TemperatureIcon;
  return (
    <span className="inline-flex items-center gap-2">
      <Icon size={18} aria-hidden="true" className="shrink-0 text-apricot" />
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
      <input
        aria-label={field.label}
        disabled={disabled}
        className="w-20 rounded-full border border-cream/15 bg-night/40 px-3 py-2 text-sm"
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
