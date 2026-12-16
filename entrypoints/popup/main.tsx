import { browser } from "wxt/browser";
import { SettingsIcon } from "@solar-icons/react/bold-duotone/settings";
import { mountSettings, ToggleRow } from "@/components/settings";
import { openOnNewTab, suggestions } from "@/components/pages";
import { Button, Card, Title } from "@/components/ui";

const handleOpenSettings = async () => {
  if (await browser.runtime.sendMessage({ type: "openSettings" }))
    window.close();
};

mountSettings(({ settings }) => (
  <main className="settings-surface w-[348px] px-3 pb-3">
    <header className="flex items-center gap-3 px-2 pt-6 pb-4">
      <img src="/icon-48.png" width="26" height="26" alt="Mitty" />
      <Title className="text-[32px]">Mitty</Title>
      <Button
        className="ml-auto size-9 shrink-0 bg-transparent p-0 ring-0 hover:bg-transparent hover:text-apricot"
        aria-label="Open settings"
        title="Open settings"
        onClick={handleOpenSettings}
      >
        <SettingsIcon size={28} aria-hidden="true" />
      </Button>
    </header>
    <Card className="px-5 py-0">
      <ToggleRow field={openOnNewTab} settings={settings} />
      <ToggleRow field={suggestions} settings={settings} />
    </Card>
  </main>
));
