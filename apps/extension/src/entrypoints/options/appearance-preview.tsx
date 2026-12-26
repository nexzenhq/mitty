import { renderPreview } from "@/lib/palette/preview";
import type { Settings } from "@/lib/settings";

interface Tile {
  h: number;
  bg: string;
  caption?: string;
  /** Big poster text drawn on the tile. */
  text?: string;
  textClass?: string;
}

// A busy, colorful pin board, so tint, opacity and blur are easy to judge.
const COLUMNS: Tile[][] = [
  [
    {
      h: 300,
      bg: "linear-gradient(160deg,#fde68a,#f97316 55%,#9a3412)",
      caption: "Golden hour studies",
    },
    {
      h: 240,
      bg: "radial-gradient(circle at 30% 30%,#a5f3fc,#0e7490 60%,#083344)",
      caption: "Ocean palette",
    },
  ],
  [
    {
      h: 190,
      bg: "#f4f4f5",
      text: "Have a plant",
      textClass: "text-4xl font-black text-zinc-900",
      caption: "Selected logos 2020–24",
    },
    {
      h: 200,
      bg: "linear-gradient(135deg,#7f1d1d,#1c1917)",
      caption: "Moody interiors",
    },
    {
      h: 220,
      bg: "repeating-linear-gradient(45deg,#c084fc 0 14px,#f0abfc 14px 28px)",
    },
  ],
  [
    {
      h: 400,
      bg: "#1c1917",
      text: "Open Source apps",
      textClass: "text-6xl leading-none font-black text-yellow-300",
      caption: "App design inspiration",
    },
    {
      h: 180,
      bg: "linear-gradient(200deg,#1e3a8a,#6d28d9 60%,#db2777)",
    },
  ],
  [
    {
      h: 330,
      bg: "radial-gradient(circle at 70% 20%,#fef3c7,#fca5a5 35%,#be123c 75%)",
      caption: "Poster colors",
    },
    {
      h: 260,
      bg: "#e4e4e7",
      text: "Type & Grid",
      textClass: "text-5xl font-black text-indigo-600",
    },
  ],
  [
    {
      h: 380,
      bg: "repeating-linear-gradient(0deg,#2563eb 0 3px,#dbeafe 3px 22px)",
      caption: "A pixel artist's daily",
    },
    {
      h: 220,
      bg: "conic-gradient(from 90deg,#22c55e,#14b8a6,#3b82f6,#22c55e)",
    },
  ],
];

const CHIPS = [
  "All",
  "desktop wallpaper",
  "logo ideas",
  "website inspiration",
  "design ideas",
  "component ideas",
  "color palette",
];

/** The palette over a mock pin board, styled by the current settings. */
export const AppearancePreview = ({ settings }: { settings: Settings }) => {
  // Runs on every render (a new ref each time), restyling the same preview.
  const handlePaletteRef = (host: HTMLDivElement | null) => {
    if (host) renderPreview(host, settings);
  };

  return (
    <div
      aria-hidden="true"
      className="[container-type:inline-size] isolate mb-4 overflow-hidden rounded-2xl ring-1 ring-cream/10 select-none"
    >
      {/* A fixed canvas scaled to fit, so the preview keeps its layout. */}
      <div className="pointer-events-none relative flex h-[560px] w-[1280px] [zoom:calc(100cqw/1280px)] bg-black font-sans text-white">
        <nav className="flex w-[76px] shrink-0 flex-col items-center gap-7 border-r border-white/10 py-6">
          <div className="size-9 rounded-full bg-red-600" />
          {[0, 1, 2, 3, 4].map((i) => (
            <div
              key={i}
              className="size-7 rounded-lg border-[2.5px] border-white/85"
            />
          ))}
        </nav>
        <div className="min-w-0 flex-1 px-5 pt-5">
          <div className="flex items-center gap-5">
            <div className="flex h-14 flex-1 items-center gap-3 rounded-2xl bg-white/10 px-5 text-xl text-white/60">
              <div className="size-5 rounded-full border-2 border-white/60" />
              Search
            </div>
            <div className="size-12 rounded-full bg-[linear-gradient(135deg,#a8a29e,#44403c)]" />
          </div>
          <div className="mt-6 flex gap-8 text-[17px] font-semibold whitespace-nowrap">
            {CHIPS.map((chip, i) => (
              <span
                key={chip}
                className={i === 0 ? "border-b-2 border-white pb-1" : ""}
              >
                {chip}
              </span>
            ))}
          </div>
          <div className="mt-6 grid grid-cols-5 gap-4">
            {COLUMNS.map((column, i) => (
              <div key={i} className="flex flex-col gap-4">
                {column.map((tile) => (
                  <div key={tile.bg}>
                    <div
                      className="grid place-items-center rounded-2xl p-6 text-center"
                      style={{ height: tile.h, background: tile.bg }}
                    >
                      {tile.text && (
                        <span className={tile.textClass}>{tile.text}</span>
                      )}
                    </div>
                    {tile.caption && (
                      <p className="mt-2 px-1 text-[15px] font-semibold">
                        {tile.caption}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            ))}
          </div>
        </div>
        <div ref={handlePaletteRef} className="absolute inset-0" />
      </div>
    </div>
  );
};
