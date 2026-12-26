import { render, type ComponentChildren, type ComponentType } from "preact";
import { useEffect, useState } from "preact/hooks";
import { browser } from "wxt/browser";
import {
  NEW_TAB_ACCESS,
  loadSettings,
  onSettingsChange,
  saveSetting,
  type Settings,
} from "@/lib/settings";
import type { Field } from "./pages";
import { Switch, cn } from "./ui";
import "./ui/theme.css";

export const mountSettings = (App: ComponentType<{ settings: Settings }>) => {
  const update = (settings: Settings) =>
    render(<App settings={settings} />, document.body);
  onSettingsChange(update);
  loadSettings().then(update);
};

export const Row = ({
  label,
  desc,
  children,
  className,
}: {
  label: string;
  desc?: string;
  children: ComponentChildren;
  className?: string;
}) => (
  <div
    className={cn(
      "flex items-center justify-between gap-4 border-b border-cream/10 py-3 last:border-0",
      className,
    )}
  >
    <div>
      <div className="font-semibold tracking-tight">{label}</div>
      {desc && (
        <p className="mt-0.5 text-[13px] leading-snug text-cream/65">{desc}</p>
      )}
    </div>
    {children}
  </div>
);

export const ToggleRow = ({
  field,
  settings,
  disabled = false,
}: {
  field: Extract<Field, { type: "toggle" }>;
  settings: Settings;
  disabled?: boolean;
}) => {
  const handleCheckedChange = (value: boolean) =>
    void saveSetting(field.key, value);

  return (
    <Row
      label={field.label}
      desc={field.desc}
      className={cn(disabled && "opacity-55")}
    >
      <Switch
        aria-label={field.label}
        disabled={disabled}
        checked={settings[field.key]}
        onCheckedChange={handleCheckedChange}
      />
    </Row>
  );
};

/**
 * "Open on new tab", backed by Chrome's optional host permission instead of
 * storage. The popup closes while Chrome's prompt is up, so nothing here may
 * depend on the request resolving; the listeners pick up the result.
 */
export const NewTabToggle = () => {
  const [granted, setGranted] = useState<boolean>();
  // oxlint-disable-next-line mitty/no-unreasoned-state-sync -- mirror Chrome's permission, which chrome://extensions can also change
  useEffect(() => {
    const sync = () =>
      void browser.permissions.contains(NEW_TAB_ACCESS).then(setGranted);
    sync();
    browser.permissions.onAdded.addListener(sync);
    browser.permissions.onRemoved.addListener(sync);
    return () => {
      browser.permissions.onAdded.removeListener(sync);
      browser.permissions.onRemoved.removeListener(sync);
    };
  }, []);

  const handleCheckedChange = (on: boolean) =>
    void (on
      ? browser.permissions.request(NEW_TAB_ACCESS)
      : browser.permissions.remove(NEW_TAB_ACCESS));

  return (
    <Row
      label="Open on new tab"
      desc="Show Mitty instead of a blank tab. Chrome asks for access to all sites."
    >
      <Switch
        aria-label="Open on new tab"
        // Hidden until Chrome answers so the thumb doesn't slide on open.
        className={cn(granted === undefined && "invisible")}
        checked={granted ?? false}
        onCheckedChange={handleCheckedChange}
      />
    </Row>
  );
};

export const Brand = () => (
  <div className="flex items-center gap-1 text-xl leading-[27px] font-bold">
    <img src="/icon-48.png" width="24" height="24" alt="" />
    Mitty Search
  </div>
);
