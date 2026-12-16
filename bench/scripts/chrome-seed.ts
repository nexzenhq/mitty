// Creates or copies a frozen Chrome profile seed (Default/History SQLite +
// Default/Bookmarks JSON) for the Tier-2 Playwright browser harness.
//
// When no real --seed directory is passed, Chromium itself initializes an empty
// Default/History schema for its exact installed version, then bun:sqlite bulk-
// inserts our deterministic ~18.3k synthetic URLs and visits in one transaction.

import { Database } from "bun:sqlite";
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import type { SyntheticBookmark, SyntheticDataset } from "./dataset";

export interface SeedInfo {
  dir: string;
  source: "synthetic" | "real";
  urls: number;
  visits: number;
  bookmarks: number;
  integrityCheck: string;
}

// Chrome timestamps are microseconds since 1601-01-01T00:00:00Z.
const CHROME_EPOCH_OFFSET_MS = 11_644_473_600_000;
const toChromeTime = (unixMs: number): bigint =>
  BigInt(Math.max(0, Math.round(unixMs) + CHROME_EPOCH_OFFSET_MS)) * 1000n;

interface ChromeBookmarkNode {
  date_added: string;
  date_last_used?: string;
  guid: string;
  id: string;
  name: string;
  type: "url" | "folder";
  url?: string;
  children?: ChromeBookmarkNode[];
}

const fakeGuid = (n: number): string =>
  `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

const buildBookmarksJson = (bookmarks: SyntheticBookmark[], now: number) => {
  let idCounter = 10;
  const rootBar: ChromeBookmarkNode = {
    children: [],
    date_added: String(toChromeTime(now - 365 * 86_400_000)),
    date_last_used: "0",
    guid: "0bc5d13f-2cba-5d74-951f-3f233fe6c908",
    id: "1",
    name: "Bookmarks bar",
    type: "folder",
  };
  const folders = new Map<string, ChromeBookmarkNode>();

  const ensureFolder = (segments: string[]): ChromeBookmarkNode => {
    let parent = rootBar;
    let key = "";
    for (const seg of segments) {
      key = key ? `${key}/${seg}` : seg;
      let folder = folders.get(key);
      if (!folder) {
        const id = idCounter++;
        folder = {
          children: [],
          date_added: String(toChromeTime(now - 180 * 86_400_000)),
          date_last_used: "0",
          guid: fakeGuid(id),
          id: String(id),
          name: seg,
          type: "folder",
        };
        folders.set(key, folder);
        parent.children!.push(folder);
      }
      parent = folder;
    }
    return parent;
  };

  for (const b of bookmarks) {
    const parent = ensureFolder(b.folder);
    const id = idCounter++;
    parent.children!.push({
      date_added: String(toChromeTime(b.dateAdded)),
      date_last_used: b.dateLastUsed
        ? String(toChromeTime(b.dateLastUsed))
        : "0",
      guid: fakeGuid(id),
      id: String(id),
      name: b.title,
      type: "url",
      url: b.url,
    });
  }

  return {
    checksum: "",
    roots: {
      bookmark_bar: rootBar,
      other: {
        children: [],
        date_added: String(toChromeTime(now - 365 * 86_400_000)),
        date_last_used: "0",
        guid: "82b081ec-3dd3-529c-8475-ab6c344590dd",
        id: "2",
        name: "Other bookmarks",
        type: "folder",
      },
      synced: {
        children: [],
        date_added: String(toChromeTime(now - 365 * 86_400_000)),
        date_last_used: "0",
        guid: "4cf2e351-0e85-532b-bb37-df045d8f8d0f",
        id: "3",
        name: "Mobile bookmarks",
        type: "folder",
      },
    },
    version: 1,
  };
};

/** Inspect an existing seed directory's SQLite History + Bookmarks counts. */
export const inspectSeed = async (
  seedDir: string,
  source: "synthetic" | "real",
): Promise<SeedInfo> => {
  const historyPath = join(seedDir, "History");
  const bookmarksPath = join(seedDir, "Bookmarks");
  if (!existsSync(historyPath)) {
    throw new Error(`Seed missing History SQLite file at ${historyPath}`);
  }
  const db = new Database(historyPath, { readonly: true });
  try {
    const integrity = (
      db.query("PRAGMA integrity_check").get() as { integrity_check: string }
    ).integrity_check;
    const urls = (
      db.query("SELECT COUNT(*) AS c FROM urls").get() as { c: number }
    ).c;
    const visits = (
      db.query("SELECT COUNT(*) AS c FROM visits").get() as { c: number }
    ).c;
    let bookmarks = 0;
    if (existsSync(bookmarksPath)) {
      const parsed = JSON.parse(await Bun.file(bookmarksPath).text()) as {
        roots?: Record<string, ChromeBookmarkNode>;
      };
      const walk = (n?: ChromeBookmarkNode) => {
        if (!n) return;
        if (n.type === "url" && n.url) bookmarks++;
        if (n.children) for (const c of n.children) walk(c);
      };
      if (parsed.roots) for (const r of Object.values(parsed.roots)) walk(r);
    }
    return {
      dir: seedDir,
      source,
      urls,
      visits,
      bookmarks,
      integrityCheck: integrity,
    };
  } finally {
    db.close();
  }
};

export const defaultChromeProfile = () => {
  const home = homedir();
  switch (process.platform) {
    case "win32":
      return join(
        process.env.LOCALAPPDATA ?? join(home, "AppData", "Local"),
        "Google",
        "Chrome",
        "User Data",
        "Default",
      );
    case "darwin":
      return join(
        home,
        "Library",
        "Application Support",
        "Google",
        "Chrome",
        "Default",
      );
    case "linux":
      return join(
        process.env.XDG_CONFIG_HOME ?? join(home, ".config"),
        "google-chrome",
        "Default",
      );
    default:
      throw new Error(
        "Specify --chrome-history <profile directory> on this platform.",
      );
  }
};

// Only open the disposable copy with SQLite. Chrome may hold an exclusive
// lock on Windows. Reject copies made during a write or journal recovery.
export const snapshotChromeHistory = async (
  profile: string,
  destination: string,
) => {
  mkdirSync(destination, { mode: 0o700 });
  const files = ["History", "History-wal", "History-journal"];
  const stamps = () =>
    files.map((name) => {
      const stat = statSync(join(profile, name), {
        throwIfNoEntry: false,
        bigint: true,
      });
      return stat ? [stat.ino, stat.size, stat.mtimeNs].join("/") : null;
    });
  const before = stamps();
  if (!before[0])
    throw new Error(
      "Chrome History not found. Specify --chrome-history <profile directory>.",
    );
  for (const [i, name] of files.entries()) {
    if (before[i]) copyFileSync(join(profile, name), join(destination, name));
  }
  if (stamps().some((stamp, i) => stamp !== before[i]))
    throw new Error(
      "Chrome History changed during the snapshot. Retry with Chrome closed.",
    );
  const info = await inspectSeed(destination, "real");
  if (info.integrityCheck !== "ok" || !info.urls || !info.visits)
    throw new Error(
      "Chrome History is empty or inconsistent. Retry with Chrome closed.",
    );
  return info;
};

/**
 * Populate a Chromium-initialized `History` SQLite DB with our deterministic
 * synthetic dataset, and write the matching `Bookmarks` JSON file.
 */
export const populateSyntheticSeed = async (
  seedDir: string,
  dataset: SyntheticDataset,
): Promise<SeedInfo> => {
  const historyPath = join(seedDir, "History");
  const bookmarksPath = join(seedDir, "Bookmarks");
  if (!existsSync(historyPath)) {
    throw new Error(
      `Expected Chromium-initialized History DB at ${historyPath}`,
    );
  }

  const db = new Database(historyPath);
  try {
    const urlCols = new Set(
      (db.query("PRAGMA table_info(urls)").all() as { name: string }[]).map(
        (r) => r.name,
      ),
    );
    const visitCols = new Set(
      (db.query("PRAGMA table_info(visits)").all() as { name: string }[]).map(
        (r) => r.name,
      ),
    );

    const hasHidden = urlCols.has("hidden");
    const urlSql = hasHidden
      ? "INSERT INTO urls (id, url, title, visit_count, typed_count, last_visit_time, hidden) VALUES (?, ?, ?, ?, ?, ?, 0)"
      : "INSERT INTO urls (id, url, title, visit_count, typed_count, last_visit_time) VALUES (?, ?, ?, ?, ?, ?)";
    const insertUrl = db.prepare(urlSql);

    // Build visits insert using only columns present in this Chromium version.
    const vCols: string[] = ["url", "visit_time", "from_visit", "transition"];
    const optionalZeroCols = [
      "segment_id",
      "visit_duration",
      "incremented_omnibox_typed_score",
      "opener_visit",
      "originator_cache_guid",
      "originator_visit_id",
      "originator_from_visit",
      "originator_opener_visit",
      "is_known_to_sync",
      "consider_for_ntp_most_visited",
    ];
    for (const col of optionalZeroCols) {
      if (visitCols.has(col)) vCols.push(col);
    }
    const vPlaceholders = vCols.map(() => "?").join(", ");
    const insertVisit = db.prepare(
      `INSERT INTO visits (${vCols.join(", ")}) VALUES (${vPlaceholders})`,
    );

    const extraDefaults = vCols
      .slice(4)
      .map((col) => (col === "originator_cache_guid" ? "" : 0));

    // Anchor history timestamps to real wall clock so Chromium never expires
    // synthetic rows as older than 90 days on launch.
    const clockShift = Date.now() - dataset.now;

    db.exec("DELETE FROM visits; DELETE FROM urls;");
    const tx = db.transaction(() => {
      for (let i = 0; i < dataset.history.length; i++) {
        const h = dataset.history[i]!;
        const id = i + 1;
        const lastMs = h.lastVisitTime + clockShift;
        const chromeLast = toChromeTime(lastMs);
        insertUrl.run(
          id,
          h.url,
          h.title,
          h.visitCount,
          h.typedCount,
          chromeLast,
        );
        // Add 2 visits per URL on average (matches ~46k visits for 18k URLs).
        const visitRows = Math.min(3, Math.max(1, h.visitCount > 10 ? 3 : 2));
        for (let v = 0; v < visitRows; v++) {
          const vt = toChromeTime(lastMs - v * 3_600_000);
          // 805306368 = PAGE_TRANSITION_TYPED | CHAIN_START | CHAIN_END
          insertVisit.run(id, vt, 0, 805306368, ...extraDefaults);
        }
      }
    });
    tx();
    db.exec("PRAGMA wal_checkpoint(TRUNCATE);");
  } finally {
    db.close();
  }

  const bookmarksJson = buildBookmarksJson(dataset.bookmarks, Date.now());
  writeFileSync(bookmarksPath, JSON.stringify(bookmarksJson, null, 2));
  return inspectSeed(seedDir, "synthetic");
};

/** Copy History (plus any journal/WAL sidecars) and Bookmarks into a fresh profile Default/. */
export const applySeedToProfile = (seedDir: string, profileDir: string) => {
  const defDir = join(profileDir, "Default");
  mkdirSync(defDir, { recursive: true });
  for (const name of [
    "History",
    "History-journal",
    "History-wal",
    "History-shm",
    "Bookmarks",
  ]) {
    const src = join(seedDir, name);
    if (existsSync(src)) copyFileSync(src, join(defDir, name));
  }
};
