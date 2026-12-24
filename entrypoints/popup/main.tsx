import { browser } from "wxt/browser";
import { MoonIcon } from "@solar-icons/react/bold-duotone/moon";
import { SettingsIcon } from "@solar-icons/react/bold-duotone/settings";
import { SunIcon } from "@solar-icons/react/bold-duotone/sun";
import { mountSettings, ToggleRow } from "@/components/settings";
import { openOnNewTab, suggestions } from "@/components/pages";
import { Button, Card, Title } from "@/components/ui";
import { saveSetting } from "@/lib/settings";

const handleOpenSettings = async () => {
  if (await browser.runtime.sendMessage({ type: "openSettings" }))
    window.close();
};

const headerButton =
  "size-9 shrink-0 bg-transparent p-0 ring-0 hover:bg-transparent hover:text-apricot";

mountSettings(({ settings }) => {
  const dark = settings.theme === "dark";
  const handleThemeToggle = () =>
    void saveSetting("theme", dark ? "light" : "dark");

  return (
    <main className="settings-surface w-[348px] px-3 pb-3">
      <header className="flex items-center gap-3 px-2 pt-6 pb-4">
        <img src="/icon-48.png" width="26" height="26" alt="Mitty" />
        <Title className="text-[32px]">Mitty</Title>
        <div className="ml-auto flex">
          <Button
            className={headerButton}
            aria-label="Dark palette"
            aria-pressed={dark}
            title={dark ? "Switch palette to light" : "Switch palette to dark"}
            onClick={handleThemeToggle}
          >
            {dark ? (
              <MoonIcon size={26} aria-hidden="true" />
            ) : (
              <SunIcon size={26} aria-hidden="true" />
            )}
          </Button>
          <Button
            className={headerButton}
            aria-label="Open settings"
            title="Open settings"
            onClick={handleOpenSettings}
          >
            <SettingsIcon size={28} aria-hidden="true" />
          </Button>
        </div>
      </header>
      <Card className="px-5 py-0">
        <ToggleRow field={openOnNewTab} settings={settings} />
        <ToggleRow field={suggestions} settings={settings} />
      </Card>
    </main>
  );
});
