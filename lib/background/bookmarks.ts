// Flat, cached copy of the bookmark tree with folder paths, for the
// "Search Bookmarks" view. Rebuilt lazily after any bookmark change.

import { browser, type Browser } from "wxt/browser";
import { matches, textFields, textScore, type TextFields } from "./ranking";

export interface BookmarkEntry {
  url: string;
  title: string;
  /** Folder path below the root folders, e.g. "Dev / Frontend". */
  path: string;
  /** Last used, or added when never used. */
  last: number;
  /** Last used; 0 when never used. */
  used: number;
  f: TextFields;
}

let load: Promise<BookmarkEntry[]> | null = null;

const flatten = (
  nodes: Browser.bookmarks.BookmarkTreeNode[],
  path: string[],
  out: BookmarkEntry[],
) => {
  for (const n of nodes) {
    if (n.url) {
      out.push({
        url: n.url,
        title: n.title || n.url,
        path: path.join(" / "),
        last: n.dateLastUsed || n.dateAdded || 0,
        used: n.dateLastUsed || 0,
        f: textFields(n.title, n.url),
      });
    } else if (n.children) {
      // The root and its folders (Bookmarks bar, Other bookmarks) carry no
      // useful path; start from the folders inside them.
      const isTop = !n.parentId || n.parentId === "0";
      flatten(n.children, isTop ? path : [...path, n.title], out);
    }
  }
};

const bookmarkIndex = (): Promise<BookmarkEntry[]> => {
  load ??= browser.bookmarks.getTree().then((tree) => {
    const out: BookmarkEntry[] = [];
    flatten(tree, [], out);
    return out;
  });
  load.catch(() => (load = null));
  return load;
};

/** Best matches for the words, or the most recent ones for no words. */
export const searchBookmarks = async (
  words: string[],
  limit: number,
): Promise<BookmarkEntry[]> => {
  const all = await bookmarkIndex();
  if (!words.length) {
    return [...all].sort((a, b) => b.last - a.last).slice(0, limit);
  }
  const hits: { e: BookmarkEntry; text: number }[] = [];
  for (const e of all) {
    // Title/URL matches rank first; a folder-name match still counts.
    const text =
      textScore(words, e.f) ||
      (matches(words, e.title, e.url, e.path) ? 0.1 : 0);
    if (text > 0) hits.push({ e, text });
  }
  // Better match first; recently used breaks ties.
  return hits
    .sort((a, b) => b.text - a.text || b.e.last - a.e.last)
    .slice(0, limit)
    .map((h) => h.e);
};

/** Call synchronously from the background's main(). */
export const registerBookmarks = () => {
  const reset = () => (load = null);
  browser.bookmarks.onCreated.addListener(reset);
  browser.bookmarks.onRemoved.addListener(reset);
  browser.bookmarks.onChanged.addListener(reset);
  browser.bookmarks.onMoved.addListener(reset);
  browser.bookmarks.onImportEnded.addListener(reset);
};
