// The palette's query when it last closed, so reopening it soon after (in
// any tab) picks up where you left off, like Raycast's "pop to root" delay.
// storage.session outlives the worker sleeping, not a browser restart.

import { browser } from "wxt/browser";
import type { Draft } from "../types";

const KEY = "paletteDraft";
const KEEP_MS = 90_000;

export function saveDraft(draft: Draft) {
  return browser.storage.session.set({ [KEY]: { ...draft, at: Date.now() } });
}

/** The last draft, or null once it is older than KEEP_MS. */
export async function loadDraft(now = Date.now()): Promise<Draft | null> {
  const { [KEY]: saved } = await browser.storage.session.get(KEY);
  const draft = saved as (Draft & { at: number }) | undefined;
  if (!draft || now - draft.at >= KEEP_MS) return null;
  const { q, scope, sel, range } = draft;
  return { q, scope, sel, range };
}
