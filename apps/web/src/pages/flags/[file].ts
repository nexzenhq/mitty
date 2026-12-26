import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { currencyFlag } from "@mitty/extension/src/lib/palette/currency";
import type { APIRoute } from "astro";

const root = dirname(
  createRequire(import.meta.url).resolve("flag-icons/package.json"),
);

/** The currency flags the calculator card asks for, plus their license. */
export const getStaticPaths = () => {
  const flags = new Set(Intl.supportedValuesOf("currency").map(currencyFlag));
  return [
    { params: { file: "LICENSE.txt" }, props: { path: "LICENSE" } },
    ...[...flags].flatMap((flag) =>
      flag
        ? [
            {
              params: { file: `${flag}.svg` },
              props: { path: `flags/4x3/${flag}.svg` },
            },
          ]
        : [],
    ),
  ];
};

export const GET: APIRoute<{ path: string }> = async ({ props }) =>
  new Response(await readFile(join(root, props.path)), {
    headers: {
      "Content-Type": props.path.endsWith(".svg")
        ? "image/svg+xml"
        : "text/plain",
    },
  });
