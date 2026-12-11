// Inline calculator: "34 + 24 * (2 / 3)" in the search bar shows the answer
// above the results. A tiny recursive-descent parser, since pages' CSP
// often blocks eval.

export type Token = { num: number; text: string } | { op: string };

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

const OPS: Record<string, string> = {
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
function evaluate(tokens: Token[]): number | null {
  let i = 0;
  const peek = () => {
    const t = tokens[i];
    return t && "op" in t ? t.op : undefined;
  };
  const expr = (): number => {
    let v = term();
    for (let op = peek(); op === "+" || op === "-"; op = peek()) {
      i++;
      v = op === "+" ? v + term() : v - term();
    }
    return v;
  };
  const term = (): number => {
    let v = unary();
    for (let op = peek(); op === "*" || op === "/"; op = peek()) {
      i++;
      v = op === "*" ? v * unary() : v / unary();
    }
    return v;
  };
  const unary = (): number => {
    if (peek() === "-") {
      i++;
      return -unary();
    }
    const base = atom();
    if (peek() !== "^") return base;
    i++;
    return base ** unary();
  };
  const atom = (): number => {
    const t = tokens[i++];
    if (t && "num" in t) return t.num;
    if (t?.op !== "(") throw 0;
    const v = expr();
    if (peek() !== ")") throw 0;
    i++;
    return v;
  };
  try {
    const v = expr();
    return i === tokens.length ? v : null;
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
  if (v === null || !Number.isFinite(v)) return null;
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
