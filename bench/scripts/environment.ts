import { cpus, platform, release, arch } from "node:os";
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { SyntheticDataset } from "./dataset";

export const environment = (dataset: SyntheticDataset, seedDir?: string) => {
  const hash = createHash("sha256").update(JSON.stringify(dataset));
  if (seedDir) {
    for (const name of ["History", "History-wal", "Bookmarks"]) {
      const path = join(seedDir, name);
      if (existsSync(path)) hash.update(name).update(readFileSync(path));
    }
  }
  return {
    cpu: cpus()[0]?.model,
    os: [platform(), release(), arch()].join(" "),
    bun: Bun.version,
    datasetHash: hash.digest("hex"),
  };
};
