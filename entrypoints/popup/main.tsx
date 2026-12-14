import { browser } from "wxt/browser";
import { mountSettings, SettingRow } from "@/components/settings";
import { openOnNewTab, suggestions } from "@/components/pages";
import { Button, Card, Title } from "@/components/ui";

mountSettings(({ settings }) => (
  <main className="w-[348px] px-3 pb-3">
    <header className="flex items-center gap-3 px-2 pb-4 pt-6">
      <img src="/icon-48.png" width="34" height="34" alt="Mitty" />
      <Title className="text-[38px]">Quick settings</Title>
    </header>
    <Card className="px-5 py-0">
      <SettingRow field={openOnNewTab} settings={settings} />
      <SettingRow field={suggestions} settings={settings} />
    </Card>
    <Button
      className="mt-3 w-full justify-between bg-cream/10 py-1.5 pl-5 pr-1.5"
      onClick={async () => {
        if (await browser.runtime.sendMessage({ type: "openSettings" }))
          window.close();
      }}
    >
      All settings
      <span
        aria-hidden="true"
        className="glow grid size-9 place-items-center rounded-full text-xl leading-none text-ink"
      >
        ↗
      </span>
    </Button>
  </main>
));
