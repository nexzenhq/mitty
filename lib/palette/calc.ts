// Inline calculator: "34 + 24 * (2 / 3)" in the search bar shows the answer
// above the results. A tiny recursive-descent parser, since pages' CSP
// often blocks eval.

export type Token =
  | { num: number; text: string; currency?: string }
  | { op: string; currency?: string };

export interface Calc {
  /** The expression, tokenized, for display. */
  tokens: Token[];
  /** The answer as shown and copied, e.g. "60.1176470588". */
  answer: string;
  /** The answer in words, e.g. "Sixty Point One One Seven...". */
  words: string;
  /** Caption under the expression: "Sum" for only +, and so on. */
  label: string;
}

const NAMES: Record<string, string> = {
  "+": "Sum",
  "-": "Difference",
  "*": "Product",
  "/": "Quotient",
  "^": "Power",
};

// Names the one operation an expression uses; "-" after nothing, another
// operator or "(" is a sign, not a subtraction.
function labelFor(tokens: Token[]): string {
  const ops = new Set<string>();
  tokens.forEach((t, i) => {
    const prev = tokens[i - 1];
    const sign = !prev || ("op" in prev && prev.op !== ")");
    if ("op" in t && NAMES[t.op] && !(t.op === "-" && sign)) ops.add(t.op);
  });
  const [only] = ops;
  return ops.size === 1 && only ? NAMES[only]! : "Expression";
}

export const OPS: Record<string, string> = {
  "+": "+",
  "-": "-",
  "−": "-",
  "*": "*",
  "×": "*",
  "/": "/",
  "÷": "/",
  "^": "^",
  "(": "(",
  ")": ")",
};

function tokenize(q: string): Token[] | null {
  const out: Token[] = [];
  const re = /\s*(?:(\d+(?:\.\d*)?|\.\d+)|(\S))/gy;
  let m: RegExpExecArray | null;
  while (re.lastIndex < q.length && (m = re.exec(q))) {
    const [, num, ch = ""] = m;
    const op = OPS[ch];
    if (num) out.push({ num: Number(num), text: num });
    else if (op) out.push({ op });
    else return null;
  }
  return out;
}

// expr := term (("+" | "-") term)*
// term := unary (("*" | "/") unary)*
// unary := "-" unary | power
// power := atom ("^" unary)?        right-associative, binds tighter than -
// atom := number | "(" expr ")"
export function evaluate(
  tokens: Token[],
  rates?: Map<string, number>,
): number | null {
  let i = 0;
  // A single trailing unit can label the entire expression ("100 / 2 USD").
  // With multiple units, only scalars can multiply or divide an amount.
  const units = tokens.filter((t) => t.currency).length;
  type Value = { n: number; money: boolean };
  const peek = () => {
    const t = tokens[i];
    return t && "op" in t ? t.op : undefined;
  };
  const expr = (): Value => {
    let v = term();
    for (let op = peek(); op === "+" || op === "-"; op = peek()) {
      i++;
      const r = term();
      const n = op === "+" ? v.n + r.n : v.n - r.n;
      // Cancelling decimal amounts can leave a fraction of a cent from
      // floating-point noise (e.g. $0.10 + $0.20 - $0.30).
      const noise = units
        ? Math.min(1e-10, Number.EPSILON * (Math.abs(v.n) + Math.abs(r.n)))
        : 0;
      v = { n: Math.abs(n) <= noise ? 0 : n, money: v.money || r.money };
    }
    return v;
  };
  const term = (): Value => {
    let v = unary();
    for (let op = peek(); op === "*" || op === "/"; op = peek()) {
      i++;
      const r = unary();
      if (r.money && (v.money || op === "/")) throw 0;
      v = { n: op === "*" ? v.n * r.n : v.n / r.n, money: v.money || r.money };
    }
    return v;
  };
  const unary = (): Value => {
    if (peek() === "-") {
      i++;
      const v = unary();
      return { n: -v.n, money: v.money };
    }
    const base = atom();
    if (peek() !== "^") return base;
    i++;
    const exponent = unary();
    if (base.money || exponent.money) throw 0;
    return { n: base.n ** exponent.n, money: false };
  };
  const withUnit = (v: Value, currency?: string): Value => {
    if (!currency) return v;
    const rate = rates ? rates.get(currency) : 1;
    if (!rate || v.money) throw 0;
    return { n: v.n / rate, money: units > 1 };
  };
  const atom = (): Value => {
    const t = tokens[i++];
    if (t && "num" in t)
      return withUnit({ n: t.num, money: false }, t.currency);
    if (t?.op !== "(") throw 0;
    const v = expr();
    if (peek() !== ")") throw 0;
    return withUnit(v, tokens[i++]?.currency);
  };
  try {
    const v = expr();
    return i === tokens.length && Number.isFinite(v.n) ? v.n : null;
  } catch {
    return null;
  }
}

/** The calculator result for a query, or null when it isn't math. */
export function calculate(q: string): Calc | null {
  const tokens = tokenize(q);
  // Needs an operator between two numbers: "42" or "-5" alone isn't a sum.
  if (!tokens || tokens.filter((t) => "num" in t).length < 2) return null;
  const v = evaluate(tokens);
  if (v === null) return null;
  // 12 significant digits hides float noise: 0.1 + 0.2 shows 0.3.
  const answer = String(Number(v.toPrecision(12)));
  return { tokens, answer, words: toWords(answer), label: labelFor(tokens) };
}

const ONES =
  "Zero One Two Three Four Five Six Seven Eight Nine Ten Eleven Twelve Thirteen Fourteen Fifteen Sixteen Seventeen Eighteen Nineteen".split(
    " ",
  );
const TENS = "  Twenty Thirty Forty Fifty Sixty Seventy Eighty Ninety".split(
  " ",
);
const SCALES = ["", "Thousand", "Million", "Billion", "Trillion"];

function under1000(n: number): string[] {
  const out: string[] = [];
  if (n >= 100) out.push(ONES[Math.floor(n / 100)]!, "Hundred");
  n %= 100;
  if (n >= 20) {
    const tens = TENS[Math.floor(n / 10)]!;
    out.push(n % 10 ? `${tens}-${ONES[n % 10]}` : tens);
  } else if (n || !out.length) out.push(ONES[n]!);
  return out;
}

// "60.1176" -> "Sixty Point One One Seven Six". Empty past the trillions
// or in exponent form.
function toWords(answer: string): string {
  const m = /^(-?)(\d+)(?:\.(\d+))?$/.exec(answer);
  if (!m || m[2]!.length > 15) return "";
  const [, sign, int, frac] = m;
  let n = Number(int);
  const words: string[] = [];
  for (let s = 0; n > 0 || s === 0; s++, n = Math.floor(n / 1000)) {
    const chunk = n % 1000;
    if (chunk || (s === 0 && !words.length && n === 0))
      words.unshift(...under1000(chunk), ...(SCALES[s] ? [SCALES[s]!] : []));
  }
  if (sign) words.unshift("Minus");
  if (frac) words.push("Point", ...[...frac].map((d) => ONES[Number(d)]!));
  return words.join(" ");
}
