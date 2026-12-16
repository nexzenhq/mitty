import { useId, useMemo, useRef, useState } from "preact/hooks";
import { Combobox } from "@base-ui/react/combobox";
import { AltArrowDownIcon } from "@solar-icons/react/bold-duotone/alt-arrow-down";
import { CheckCircleIcon } from "@solar-icons/react/bold-duotone/check-circle";
import { Button, Card } from "@/components/ui";
import { saveSetting, type Settings } from "@/lib/settings";
import { timeAliasError, timePlaces } from "@/lib/palette/time";

type Aliases = Settings["timeAliases"];
const inputStyle =
  "mt-1 h-9 w-full rounded-full bg-cream/5 px-4 py-2 text-sm text-cream backdrop-blur-xl transition placeholder:text-cream/40 hover:bg-cream/10 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-primary";

export const TimeAliases = ({
  aliases,
  enabled,
}: {
  aliases: Aliases;
  enabled: boolean;
}) => {
  const places = useMemo(() => timePlaces(), []);
  const placeId = useId();
  const input = useRef<HTMLInputElement>(null);
  const [editing, setEditing] = useState<string>();
  const [code, setCode] = useState("");
  const [target, setTarget] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  const editAlias = (key?: string) => {
    setEditing(key);
    setCode(key ?? "");
    setTarget(key ? aliases[key]! : "");
    setError("");
    input.current?.focus();
  };

  const saveAliases = async (next: Aliases, resetDraft = true) => {
    setSaving(true);
    try {
      await saveSetting("timeAliases", next);
      if (resetDraft) editAlias();
    } catch {
      setError(
        "Couldn’t save abbreviations. Check your browser’s sync storage and try again.",
      );
    } finally {
      setSaving(false);
    }
  };

  const handleSubmit = (event: SubmitEvent) => {
    event.preventDefault();
    const key = code.trim().toLowerCase();
    const place = target.trim().replace(/\s+/g, " ");
    const message = timeAliasError(key, place, aliases, editing);
    if (message) return setError(message);
    const next = { ...aliases };
    if (editing) delete next[editing];
    next[key] = place;
    void saveAliases(next);
  };

  const handleCodeInput = (event: { currentTarget: HTMLInputElement }) => {
    setCode(event.currentTarget.value);
    setError("");
  };

  const handlePlaceInputChange = (
    value: string,
    details: { reason: string; cancel: () => void },
  ) => {
    // Keep free-form zones such as EST when the suggestion list closes.
    if (details.reason !== "input-change") {
      details.cancel();
      return;
    }
    setTarget(value);
    setError("");
  };

  const handlePlaceValueChange = (value: string | null) => {
    if (value !== null) setTarget(value);
    setError("");
  };

  const handleRemoveAlias = (key: string) => {
    const next = { ...aliases };
    delete next[key];
    void saveAliases(next, key === editing);
  };

  return (
    <Card className="mt-4 py-5">
      <h2 className="text-lg font-semibold tracking-tight">
        Custom time abbreviations
      </h2>
      <p className="mt-1 text-[13px] text-cream/65">
        Use a shortcut like <code className="text-apricot">home</code> for
        Dhaka, then try <code className="text-apricot">3pm home to London</code>
        .
        {!enabled && " Enable Calculator and Time zones to use your shortcuts."}
      </p>
      <form
        className="mt-4 flex flex-wrap items-end gap-2"
        onSubmit={handleSubmit}
      >
        <label className="min-w-0 flex-[1_1_7rem]">
          Abbreviation
          <input
            ref={input}
            className={inputStyle}
            value={code}
            required
            placeholder="home"
            autoComplete="off"
            spellcheck={false}
            onInput={handleCodeInput}
          />
        </label>
        <div className="min-w-0 flex-[2_1_12rem]">
          <label htmlFor={placeId}>City or time zone</label>
          <Combobox.Root
            items={places}
            inputValue={target}
            value={places.includes(target) ? target : null}
            autoComplete="off"
            onInputValueChange={handlePlaceInputChange}
            onValueChange={handlePlaceValueChange}
          >
            <Combobox.InputGroup className="mt-1 flex h-9 items-center rounded-full bg-cream/5 pr-3 pl-4 text-sm text-cream backdrop-blur-xl transition focus-within:ring-1 focus-within:ring-primary hover:bg-cream/10">
              <Combobox.Input
                id={placeId}
                className="min-w-0 flex-1 bg-transparent py-2 outline-none placeholder:text-cream/40 focus-visible:outline-none"
                required
                placeholder="Dhaka"
                spellcheck={false}
              />
              <Combobox.Trigger
                className="group ml-3 flex items-center text-apricot"
                aria-label="Show cities and time zones"
              >
                <AltArrowDownIcon
                  size={16}
                  aria-hidden="true"
                  className="transition-transform group-data-popup-open:rotate-180"
                />
              </Combobox.Trigger>
            </Combobox.InputGroup>
            <Combobox.Portal>
              <Combobox.Positioner align="end" sideOffset={6} className="z-50">
                <Combobox.Popup className="w-(--anchor-width) rounded-2xl bg-cream/5 p-1 text-cream shadow-xl shadow-black/30 backdrop-blur-xl outline-none">
                  <Combobox.Empty className="text-sm text-cream/65">
                    <p className="px-3 py-2">
                      No matching cities. You can also enter a time zone like
                      EST.
                    </p>
                  </Combobox.Empty>
                  <Combobox.List className="max-h-[min(18rem,var(--available-height))] overflow-y-auto">
                    {(place: string) => (
                      <Combobox.Item
                        key={place}
                        value={place}
                        className="flex cursor-pointer items-center justify-between gap-3 rounded-xl px-3 py-2 text-sm outline-none select-none data-highlighted:bg-cream/10 data-selected:text-apricot"
                      >
                        {place}
                        <Combobox.ItemIndicator>
                          <CheckCircleIcon size={16} aria-hidden="true" />
                        </Combobox.ItemIndicator>
                      </Combobox.Item>
                    )}
                  </Combobox.List>
                </Combobox.Popup>
              </Combobox.Positioner>
            </Combobox.Portal>
          </Combobox.Root>
        </div>
        <Button
          type="submit"
          disabled={saving}
          className="glow text-ink ring-0 hover:brightness-110"
        >
          {editing ? "Save" : "Add"}
        </Button>
        {editing && (
          <Button type="button" disabled={saving} onClick={() => editAlias()}>
            Cancel
          </Button>
        )}
      </form>
      {error && (
        <p className="mt-2 text-apricot" role="alert">
          {error}
        </p>
      )}
      {Object.entries(aliases).map(([key, name]) => (
        <div
          key={key}
          className="mt-3 flex items-center gap-2 border-t border-cream/10 pt-3"
        >
          <span className="min-w-0 flex-1 wrap-anywhere">
            <code className="text-apricot">{key}</code> → {name}
          </span>
          <Button
            type="button"
            disabled={saving}
            aria-label={`Edit ${key}`}
            onClick={() => editAlias(key)}
          >
            Edit
          </Button>
          <Button
            type="button"
            disabled={saving}
            aria-label={`Remove ${key}`}
            onClick={() => handleRemoveAlias(key)}
          >
            Remove
          </Button>
        </div>
      ))}
    </Card>
  );
};
