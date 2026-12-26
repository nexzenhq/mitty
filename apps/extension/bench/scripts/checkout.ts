import { symlinkSync } from "node:fs";
import { join } from "node:path";

const run = (cmd: string[], cwd: string, stdin?: Uint8Array) => {
  const proc = Bun.spawnSync(cmd, {
    cwd,
    stdin: stdin ?? "ignore",
    stdout: "pipe",
    stderr: "pipe",
  });
  if (proc.exitCode !== 0) {
    throw new Error(
      `${cmd.join(" ")} failed: ${proc.stderr.toString().trim()}`,
    );
  }
  return proc.stdout;
};

/**
 * Unpacks the extension as of `ref` into `dir`. `root` is the extension's
 * folder today; refs from before the monorepo kept it at the repo root, without
 * a src folder, so those get a `src` link that makes both layouts look alike.
 */
export const extractRef = (root: string, ref: string, dir: string) => {
  const isNested =
    Bun.spawnSync(["git", "cat-file", "-e", `${ref}:./wxt.config.ts`], {
      cwd: root,
      stderr: "ignore",
    }).exitCode === 0;
  const from = isNested
    ? root
    : run(["git", "rev-parse", "--show-toplevel"], root).toString().trim();

  run(["tar", "-xf", "-"], dir, run(["git", "archive", ref], from));
  if (isNested) return;
  const linkType = process.platform === "win32" ? "junction" : "dir";
  symlinkSync(dir, join(dir, "src"), linkType);
};
