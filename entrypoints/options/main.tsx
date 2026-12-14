import { browser } from "wxt/browser";
import { useEffect, useState } from "preact/hooks";
import { Brand, mountSettings, Row, SettingRow } from "@/components/settings";
import { PAGES } from "@/components/pages";
import { Button, Card, Switch, Title, cn } from "@/components/ui";
import { DEFAULTS, saveSetting } from "@/lib/settings";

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
    <div className="mx-auto grid max-w-[1100px] items-start gap-5 p-4 min-[720px]:grid-cols-[224px_1fr] min-[720px]:p-7">
      <aside className="min-[720px]:sticky min-[720px]:top-7 min-[720px]:glass min-[720px]:rounded-[30px] min-[720px]:bg-night/25 min-[720px]:p-2">
        <div className="mb-5 px-3 pt-3">
          <Brand />
        </div>
        <nav
          aria-label="Settings"
          className="flex gap-1 overflow-auto min-[720px]:flex-col"
        >
          {PAGES.map((item, i) => (
            <div key={item.id}>
              {i === 1 && (
                <h2 className="mb-2 mt-6 hidden px-3 text-xs font-medium text-cream/60 min-[720px]:block">
                  Add-ons
                </h2>
              )}
              <a
                href={"#" + item.id}
                aria-current={item === page ? "page" : undefined}
                className={cn(
                  "flex items-center gap-2.5 whitespace-nowrap rounded-full px-3 py-3 text-[13px] font-medium transition",
                  item === page
                    ? "bg-cream/15 text-cream ring-1 ring-inset ring-cream/15"
                    : "text-cream/90 hover:bg-cream/10",
                )}
              >
                <span
                  aria-hidden="true"
                  className="[&_svg]:size-[18px]"
                  dangerouslySetInnerHTML={{ __html: item.icon }}
                />
                {item.title}
                {item.addon && !settings[item.addon] && (
                  <span className="ml-auto text-xs opacity-65">Off</span>
                )}
              </a>
            </div>
          ))}
        </nav>
      </aside>
      <main key={page.id} className="min-w-0">
        <div className="rounded-[32px]">
          <header className="flex items-center justify-between gap-4 px-3 pb-7 pt-5">
            <div>
              <Title>{page.title}</Title>
              <p className="mt-1.5 max-w-md text-cream/85">{page.desc}</p>
            </div>
            {addon && (
              <Switch
                aria-label={page.title}
                className="scale-110"
                checked={settings[addon]}
                onCheckedChange={(v) => saveSetting(addon, v)}
              />
            )}
          </header>
          {page.fields.length > 0 && (
            <Card>
              {page.fields.map((field) => (
                <SettingRow
                  key={field.key}
                  field={field}
                  settings={settings}
                  disabled={off}
                />
              ))}
              {!addon && <General />}
            </Card>
          )}
        </div>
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
    </div>
  );
});
