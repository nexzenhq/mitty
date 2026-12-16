import { expect, test } from "bun:test";
import {
  browserComparison,
  compareTuples,
  summarize,
  verdict,
  type TimingTuple,
} from "./stats";

const base: TimingTuple = [10, 12, 16, 48];

test("missing measurements on either side cannot win or regress", () => {
  for (const [a, b] of [
    [base, summarize([])],
    [summarize([]), base],
  ] as const) {
    const row = compareTuples("open", a, b);
    expect(verdict(row)).toBe("INVALID");
    expect(row.improved || row.regression || row.tailWarning).toBe(false);
  }
});

test("a material slowdown with mixed pairs warrants investigation", () => {
  const head: TimingTuple = [12, 12, 16, 48];
  const compare = (pairDeltasMs: number[]) =>
    verdict(compareTuples("open", base, head, { pairDeltasMs }));
  expect(compare([2])).toBe("INVESTIGATE");
  expect(compare([2, 3, -1])).toBe("INVESTIGATE");
  expect(compare([2, 3, 1])).toBe("REGRESS");
});

test("browser comparisons distinguish repeated material changes from quick or noisy runs", () => {
  const check = (values: number[], complete = true) =>
    browserComparison(
      "query",
      base,
      [12, 12, 16, 48],
      values.map((headMs) => ({ baseMs: 10, headMs })),
      complete,
    );
  const slow = [12, 12, 12, 12, 12, 12];
  expect(check([12, 12]).investigate).toBe(true);
  expect(check(slow, false).regression).toBe(false);
  expect(check([12, 12, 12, 10.1, 10.2, 10.3]).investigate).toBe(true);
  expect(check([12, 12, 12, 12, 12, 9]).regression).toBe(false);
  expect(check([12, 12, 12, 12, 12, 10.00000000186]).investigate).toBe(true);
  expect(check([12, 12, 12, 12, 12, 10.1]).investigate).toBe(true);
  expect(check([12, 12, 12, 12, 12, 10.2]).regression).toBe(true);
  expect(check(slow).regression).toBe(true);
  const speedup = (n: number) =>
    browserComparison(
      "query",
      base,
      [8, 10, 12, 48],
      Array.from({ length: n }, () => ({ baseMs: 10, headMs: 8 })),
      true,
    );
  expect(speedup(2).improved).toBe(false);
  expect(speedup(6).improved).toBe(true);
});
