import { browser } from "wxt/browser";
import { useEffect, useState } from "preact/hooks";
import { Brand, mountSettings, Row } from "@/components/settings";
import { SettingRow } from "./setting-row";
import { PAGES } from "@/components/pages";
import { Button, Card, Switch, Title, cn } from "@/components/ui";
import { DEFAULTS, saveSetting } from "@/lib/settings";

browser.runtime.getPlatformInfo().then(({ os }) => {
  document.body.dataset.os = os;
});

function General() {
  const [shortcut, setShortcut] = useState("");
  useEffect(() => {
    async function refresh() {
      const commands = await browser.commands.getAll();
      setShortcut(
        commands.find((c) => c.name === "toggle-panel")?.shortcut ?? "",
      );
    }
    refresh();
    window.addEventListener("focus", refresh);
    return () => window.removeEventListener("focus", refresh);
  }, []);
  return (
    <>
      <Row label="Open Mitty" desc={shortcut || "No shortcut set"}>
        <Button
          className="shrink-0"
          onClick={() =>
            browser.tabs.create({ url: "chrome://extensions/shortcuts" })
          }
        >
          Change shortcut
        </Button>
      </Row>
      <Row
        label="Reset settings"
        desc="Restore defaults and enable all add-ons."
      >
        <Button
          className="bg-transparent"
          onClick={() => {
            if (confirm("Restore all Mitty settings to their defaults?"))
              browser.storage.sync.remove(Object.keys(DEFAULTS));
          }}
        >
          Reset
        </Button>
      </Row>
    </>
  );
}

mountSettings(({ settings }) => {
  const [hash, setHash] = useState(location.hash);
  useEffect(() => {
    const navigate = () => setHash(location.hash);
    window.addEventListener("hashchange", navigate);
    return () => window.removeEventListener("hashchange", navigate);
  }, []);
  const page = PAGES.find((p) => "#" + p.id === hash) ?? PAGES[0]!;
  const addon = page.addon;
  const off = addon && !settings[addon];
  return (
    <div className="settings-surface grid grid-cols-1 h-[calc(100dvh-10px)] grid-rows-[auto_minmax(0,1fr)] gap-3 overflow-hidden rounded-[14px] p-2 min-[720px]:grid-cols-[218px_minmax(0,1fr)] min-[720px]:grid-rows-1 min-[720px]:gap-6">
      <aside className="sidebar min-h-0 overflow-auto p-4">
        <Brand />
        <nav
          aria-label="Settings"
          className="mt-4 flex gap-1 overflow-auto font-nav font-medium min-[720px]:flex-col"
        >
          {PAGES.map(({ id, Icon, title, addon }, i) => (
            <div key={id}>
              {i === 1 && (
                <h2 className="mb-1 hidden px-1 py-1.5 text-cream/50 min-[720px]:block">
                  Add-ons
                </h2>
              )}
              <a
                href={"#" + id}
                aria-current={id === page.id ? "page" : undefined}
                className={cn(
                  "flex h-9 items-center gap-2 whitespace-nowrap rounded-[10px] px-2.5 transition-colors",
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
      <main
        key={page.id}
        className="min-w-0 overflow-y-auto px-1 pb-4 pt-2 min-[720px]:pl-0 min-[720px]:pr-4 min-[720px]:pt-8"
      >
        <header className="mb-4 flex items-center justify-between gap-4">
          <div className="min-w-0 flex-1">
            <Title>{page.title}</Title>
            <p className="mt-1 pl-1 leading-[19px] text-cream/65">
              {page.desc}
            </p>
          </div>
          {addon && (
            <Switch
              aria-label={page.title}
              checked={settings[addon]}
              onCheckedChange={(v) => saveSetting(addon, v)}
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
        {page.fields.length > 0 && (
          <Card>
            {page.fields.map((field) => (
              <SettingRow
                key={field.key}
                field={field}
                settings={settings}
                disabled={field.key !== "calcHistory" && off}
              />
            ))}
            {!addon && <General />}
          </Card>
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
        {!addon && (
          <p className="mt-4 px-1 text-xs text-cream/60">
            <a
              href="https://solar-icons.dev/icons"
              target="_blank"
              rel="noreferrer"
            >
              Solar icons
            </a>{" "}
            by 480 Design ·{" "}
            <a
              href="https://creativecommons.org/licenses/by/4.0/"
              target="_blank"
              rel="noreferrer"
            >
              CC BY 4.0
            </a>
          </p>
        )}
      </main>
    </div>
  );
});
