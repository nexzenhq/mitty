import { browser } from "wxt/browser";
import { useEffect, useState } from "preact/hooks";
import { Brand, mountSettings, NewTabToggle, Row } from "@/components/settings";
import { AppearancePreview } from "./appearance-preview";
import { TimeAliases } from "./time-aliases";
import { SelectSetting, SettingRow } from "./setting-row";
import { PAGES, theme } from "@/components/pages";
import { Button, Card, Switch, Title, cn } from "@/components/ui";
import {
  APPEARANCE_KEYS,
  DEFAULTS,
  resetSettings,
  saveSetting,
} from "@/lib/settings";
import { ScrollArea } from "@/components/ui/scroll-area";

browser.runtime.getPlatformInfo().then(({ os }) => {
  document.body.dataset.os = os;
});

const General = () => {
  const [shortcut, setShortcut] = useState("");
  // oxlint-disable-next-line mitty/no-unreasoned-state-sync -- sync Chrome shortcut from browser.commands on window focus
  useEffect(() => {
    const handleWindowFocus = async () => {
      const commands = await browser.commands.getAll();
      setShortcut(
        commands.find((c) => c.name === "toggle-panel")?.shortcut ?? "",
      );
    };
    void handleWindowFocus();
    window.addEventListener("focus", handleWindowFocus);
    return () => window.removeEventListener("focus", handleWindowFocus);
  }, []);

  const handleChangeShortcut = () =>
    browser.tabs.create({ url: "chrome://extensions/shortcuts" });

  const handleResetSettings = () => {
    if (confirm("Restore all Mitty settings to their defaults?"))
      browser.storage.sync.remove(Object.keys(DEFAULTS));
  };

  return (
    <>
      <Row label="Open Mitty" desc={shortcut || "No shortcut set"}>
        <Button className="shrink-0" onClick={handleChangeShortcut}>
          Change shortcut
        </Button>
      </Row>
      <Row
        label="Reset settings"
        desc="Restore defaults and enable all add-ons."
      >
        <Button className="bg-transparent" onClick={handleResetSettings}>
          Reset
        </Button>
      </Row>
    </>
  );
};

const ResetAppearance = () => {
  const handleReset = () => void resetSettings(APPEARANCE_KEYS);
  return (
    <Row label="Reset appearance" desc="Back to Mitty's built-in look.">
      <Button className="bg-transparent" onClick={handleReset}>
        Reset all
      </Button>
    </Row>
  );
};

mountSettings(({ settings }) => {
  const [hash, setHash] = useState(location.hash);
  // oxlint-disable-next-line mitty/no-unreasoned-state-sync -- subscribe to window hashchange for settings page routing
  useEffect(() => {
    const handleHashChange = () => setHash(location.hash);
    window.addEventListener("hashchange", handleHashChange);
    return () => window.removeEventListener("hashchange", handleHashChange);
  }, []);
  const page = PAGES.find((p) => "#" + p.id === hash) ?? PAGES[0]!;
  const addon = page.addon;
  const off = addon && !settings[addon];
  const handleAddonToggle = (enabled: boolean) => {
    if (addon) void saveSetting(addon, enabled);
  };
  return (
    <div className="settings-surface grid h-[calc(100dvh-10px)] grid-cols-1 grid-rows-[auto_minmax(0,1fr)] gap-3 overflow-hidden rounded-[14px] p-2 min-[720px]:grid-cols-[218px_minmax(0,1fr)] min-[720px]:grid-rows-1 min-[720px]:gap-6">
      <aside className="min-h-0 overflow-auto sidebar p-4">
        <Brand />
        <nav
          aria-label="Settings"
          className="mt-4 flex gap-1 overflow-auto font-nav font-medium min-[720px]:flex-col"
        >
          {PAGES.map(({ id, Icon, title, addon }, i) => (
            <div key={id}>
              {addon && !PAGES[i - 1]?.addon && (
                <h2 className="mb-1 hidden px-1 py-1.5 text-cream/50 min-[720px]:block">
                  Add-ons
                </h2>
              )}
              <a
                href={"#" + id}
                aria-current={id === page.id ? "page" : undefined}
                className={cn(
                  "flex h-9 items-center gap-2 rounded-[10px] px-2.5 whitespace-nowrap transition-colors",
                  id === page.id ? "bg-cream/15" : "hover:bg-cream/10",
                )}
              >
                <Icon size={20} aria-hidden="true" />
                {title}
                {addon && !settings[addon] && (
                  <span className="ml-auto text-xs opacity-65">Off</span>
                )}
              </a>
            </div>
          ))}
        </nav>
      </aside>
      <ScrollArea key={page.id} className="-mr-2">
        <main className="min-w-0 px-1 pt-2 pb-4 min-[720px]:pt-8 min-[720px]:pr-4 min-[720px]:pl-0">
          <header className="mb-4 flex items-center justify-between gap-4">
            <div className="min-w-0 flex-1">
              <Title>{page.title}</Title>
              <p className="mt-1 pl-1 leading-[19px] text-cream/65">
                {page.desc}
              </p>
            </div>
            {page.id === "appearance" && (
              <div className="self-end">
                <SelectSetting
                  field={theme}
                  value={settings.theme}
                  disabled={false}
                />
              </div>
            )}
            {addon && (
              <Switch
                aria-label={page.title}
                checked={settings[addon]}
                onCheckedChange={handleAddonToggle}
              />
            )}
          </header>
          {page.id === "weather" && !settings.calculator && (
            <p className="mb-4">
              Enable{" "}
              <a className="underline" href="#calculator">
                Calculator
              </a>{" "}
              to see weather results.
            </p>
          )}
          {page.id === "appearance" && (
            <AppearancePreview settings={settings} />
          )}
          {/* Two columns whenever a column fits a row of swatches (228px),
              else one; rows span both unless they opt into a single column. */}
          {page.fields.length > 0 && (
            <Card className="grid grid-cols-[repeat(auto-fit,minmax(max(228px,calc((100%_-_24px)/2)),1fr))] gap-x-6 *:col-span-full">
              {page.id === "general" && <NewTabToggle />}
              {page.fields.map((field) => (
                <SettingRow
                  key={field.key}
                  field={field}
                  settings={settings}
                  disabled={field.key !== "calcHistory" && off}
                />
              ))}
              {page.id === "general" && <General />}
              {page.id === "appearance" && <ResetAppearance />}
            </Card>
          )}
          {page.id === "calculator" && (
            <TimeAliases
              aliases={settings.timeAliases}
              enabled={settings.calculator && settings.calcTime}
            />
          )}
          {page.examples && (
            <Card className="mt-4 py-6">
              <h2 className="mb-3 text-lg font-semibold tracking-tight">
                Try in Mitty
              </h2>
              <div className="flex flex-wrap gap-2">
                {page.examples.map((q) => (
                  <code
                    key={q}
                    className="rounded-full bg-cream/10 px-3 py-2 text-xs text-apricot"
                  >
                    {q}
                  </code>
                ))}
              </div>
            </Card>
          )}
        </main>
      </ScrollArea>
    </div>
  );
});
