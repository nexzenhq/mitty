import { test, expect } from "bun:test";
import { Database } from "bun:sqlite";
import { mkdtempSync, rmSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { snapshotChromeHistory, inspectSeed } from "./chrome-seed";

test("history snapshot includes committed WAL visits, excludes unrelated files and stays frozen", async () => {
  const dir = mkdtempSync(join(tmpdir(), "mitty-history-test-"));
  const db = new Database(join(dir, "History"));
  try {
    db.exec(
      "PRAGMA journal_mode=WAL; CREATE TABLE urls(id); CREATE TABLE visits(id); INSERT INTO urls VALUES(1); INSERT INTO visits VALUES(1)",
    );
    writeFileSync(join(dir, "Bookmarks"), "unrelated");
    const seed = await snapshotChromeHistory(dir, join(dir, "snapshot"));
    db.exec("INSERT INTO visits VALUES(2)");
    expect(seed.visits).toBe(1);
    expect((await inspectSeed(seed.dir, "real")).visits).toBe(1);
    expect(readdirSync(seed.dir)).not.toContain("Bookmarks");
  } finally {
    db.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
