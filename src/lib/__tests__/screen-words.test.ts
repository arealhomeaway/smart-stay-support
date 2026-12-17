import { describe, expect, it } from "bun:test";
import ts from "typescript";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";

/**
 * Words and names sweep (fix batch 3). Reads every piece of text a person can see in the app
 * source: strings, template text and JSX text in components, routes, templates, seed text,
 * alerts and error messages. A banned word or a staff first name fails the test.
 *
 * Allowed on purpose (documented exceptions):
 * - Code comments: never shown, so they are not read at all.
 * - Test fixtures: the __tests__ folders and *.test.ts files are not read.
 * - Database identifiers and internal column names: a string with no spaces in lower case,
 *   snake_case or camelCase (for example "seat", "median_ack", "invoice_sample") is an
 *   identifier, not screen text. Import paths and type-only strings are skipped too.
 * - Imported Notion history: it lives only in the database and keeps its original names.
 *   It is not in the app source, so nothing here needs an exception for it.
 * - The generated database types (src/integrations) and generated route tree.
 * - FROZEN below: text that needs its own approval to change. Its count may only go down.
 *
 * Punctuation and urgency rules (Build 7, register H3 and H4), read from the same text:
 * - longDash: a long dash (\u2014) anywhere. shortDash: an en dash (\u2013) anywhere.
 * - hyphenDash: a hyphen with a space on both sides between words ("a - b"). A hyphen
 *   alone ("-") still marks an empty value where space is tight; joined words like
 *   "follow-up" or "2-3" are ordinary words.
 * - symbol: emoji, arrows, check marks and stars used as words. The middle dot and the
 *   ellipsis are allowed separators.
 * - urgencyCode: P4, which is retired. Since Nov 24 (register H4) screens say P1, P2 and P3
 *   (Priority 1, 2, 3 where there is room); values stay lower case (p1, p2, p3).
 * - Text that code compares or searches with (=== "\u2014", .replace("\u2014", ...),
 *   .includes, .split, .startsWith) is logic, not screen text, and is skipped.
 */
const ROOT = join(process.cwd(), "src");

const WORDS: Record<string, RegExp> = {
  seat: /\bseats?\b/i,
  median: /\bmedians?\b/i,
  threshold: /\bthresholds?\b/i,
  sample: /\bsamples?\b/i,
  // Where a rule came from. Plain "proposed amount/remedy/value/date" for something
  // waiting on a decision is ordinary language and stays allowed.
  proposal:
    /\bproposals?\b|\bsigned off\b|\bproposed (standard|standards|wording|requirements?|removal|rules?|policy)\b|\bProposed\.(\s|$)|\bproposed (by|from)\b/i,
};
const PUNCTUATION: Record<string, RegExp> = {
  longDash: /\u2014/,
  shortDash: /\u2013/,
  hyphenDash: /\S\s+-\s+\S|^\s*-\s+\S|\S\s+-\s*$/,
  symbol: /[\p{Extended_Pictographic}\u2190-\u21FF\u2713\u2714\u2716\u2605\u2606]/u,
  urgencyCode: /\bP4\b/,
};
Object.assign(WORDS, PUNCTUATION);
const NAMES = ["Emily", "Micah", "Kati", "James", "Josh", "Avy", "Nelson", "Qym", "Mike", "Romeo", "Roms"];
for (const n of NAMES) WORDS[n] = new RegExp(`\\b${n}\\b`);

/**
 * Text that stays until it is approved separately. Each entry is the exact number of hits
 * today; a new hit fails, a removed hit means the number here should be lowered.
 */
const FROZEN: Record<string, Record<string, number>> = {
  // Protected onboarding template Task text (Full Furnishing plan). Changing it needs its own
  // approval; the matching database template rows are not touched either.
  // Its punctuation is frozen with it (Build 7): the plan's own approval covers rewording.
  "src/lib/onboarding-template.ts": {
    James: 2, Josh: 3, Kati: 4, Micah: 3, longDash: 10, shortDash: 5, hyphenDash: 36, symbol: 7,
  },
  // Recovery policy version stamp. It is saved on every refund and credit record, so
  // renaming it would split their history.
  // Weather Watch connection test (Dec 17): the approved wording is "Sample only. No action
  // needed." with three made-up homes named Sample ..., so nobody reads it as a real alert.
  "src/lib/weather-watch/plan.ts": { sample: 4 },
  "src/lib/recovery-policy.ts": { threshold: 1, longDash: 1 },
  // The previous repair policy version stamp, saved on older Work Orders and matched by
  // policyForVersion; renaming it would lose which policy they were decided under.
  "src/lib/maintenance-policy.ts": { longDash: 1 },
  // A saved reason prefix on skipped onboarding work. Screens read it back and show "Not needed:",
  // so the saved form stays the same for old and new rows.
  "src/lib/onboarding.server.ts": { longDash: 1 },
  // Instructions sent to the AI models (Coach and evidence review). They are never shown on
  // a screen; the model is told to answer in Right now, Today and Routine.
  "src/lib/coach.server.ts": { longDash: 7, shortDash: 1, hyphenDash: 10, symbol: 1 },
  "src/lib/coach-field-notes.ts": { longDash: 1, shortDash: 1, hyphenDash: 1 },
  "src/lib/evidence.server.ts": { longDash: 1 },
  // The Outlook category name. It must match the category that already exists in the
  // shared mailbox, so it cannot be reworded here.
  "src/lib/mail-categories.ts": { hyphenDash: 1 },
  // The OpenStreetMap credit line. The map's licence requires the copyright sign.
  "src/lib/search-map.ts": { symbol: 1 },
  "src/components/direct-bookings/SearchMap.tsx": { symbol: 1 },
  // A Notion PID field name the nightly copy reads by its exact name; it cannot be reworded here.
  "src/lib/pid-sync/mapping-v1.ts": { hyphenDash: 1 },
};

function files(dir: string, out: string[] = []) {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) {
      if (name === "__tests__" || name === "integrations") continue;
      files(path, out);
    } else if (/\.(ts|tsx)$/.test(name) && !/\.test\.tsx?$/.test(name) && name !== "routeTree.gen.ts") {
      out.push(path);
    }
  }
  return out;
}

const isIdentifier = (s: string) =>
  /^[a-z0-9_.:\-/]+$/.test(s) || /^[a-z]+[A-Z][A-Za-z0-9]*$/.test(s);

const MATCH_CALLS = new Set(["replace", "replaceAll", "includes", "split", "startsWith", "endsWith", "indexOf"]);
/** Text code compares or searches with, not text a person sees. */
function isMatcher(node: ts.Node): boolean {
  const p = node.parent;
  if (ts.isBinaryExpression(p)) {
    const k = p.operatorToken.kind;
    return (
      k === ts.SyntaxKind.EqualsEqualsEqualsToken ||
      k === ts.SyntaxKind.ExclamationEqualsEqualsToken ||
      k === ts.SyntaxKind.EqualsEqualsToken ||
      k === ts.SyntaxKind.ExclamationEqualsToken
    );
  }
  if (ts.isCallExpression(p) && p.arguments[0] === node && ts.isPropertyAccessExpression(p.expression)) {
    return MATCH_CALLS.has(p.expression.name.text);
  }
  return false;
}

type Hit = { file: string; line: number; word: string; text: string };

function scan(): Hit[] {
  const hits: Hit[] = [];
  for (const path of files(ROOT)) {
    const file = relative(join(ROOT, ".."), path);
    const sf = ts.createSourceFile(
      path,
      readFileSync(path, "utf8"),
      ts.ScriptTarget.Latest,
      true,
      path.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
    );
    const visit = (node: ts.Node) => {
      let text: string | null = null;
      if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) {
        const p = node.parent;
        const skip =
          ts.isImportDeclaration(p) ||
          ts.isExportDeclaration(p) ||
          ts.isLiteralTypeNode(p) ||
          (ts.isCallExpression(p) && p.expression.kind === ts.SyntaxKind.ImportKeyword);
        if (!skip && !isMatcher(node)) text = node.text;
      } else if (ts.isTemplateHead(node) || ts.isTemplateMiddle(node) || ts.isTemplateTail(node)) {
        text = node.text;
      } else if (ts.isJsxText(node)) {
        text = node.text;
      }
      if (text && !isIdentifier(text.trim())) {
        for (const [word, re] of Object.entries(WORDS)) {
          if (re.test(text)) {
            hits.push({
              file,
              line: sf.getLineAndCharacterOfPosition(node.getStart()).line + 1,
              word,
              text: text.replace(/\s+/g, " ").trim().slice(0, 120),
            });
          }
        }
      }
      ts.forEachChild(node, visit);
    };
    visit(sf);
  }
  return hits;
}

describe("screen words and names", () => {
  const hits = scan();

  it("no banned word or staff name appears in screen text outside the frozen list", () => {
    const loose = hits.filter((h) => !FROZEN[h.file]?.[h.word]);
    expect(loose.map((h) => `${h.file}:${h.line} [${h.word}] ${h.text}`)).toEqual([]);
  });

  it("frozen text never grows", () => {
    for (const [file, words] of Object.entries(FROZEN)) {
      for (const [word, max] of Object.entries(words)) {
        const n = hits.filter((h) => h.file === file && h.word === word).length;
        expect({ file, word, n }).toEqual({ file, word, n: max });
      }
    }
  });

  it("the scanner itself catches each word and name", () => {
    const samples = [
      "Seat holder",
      "Median close",
      "the owner threshold",
      "Sample guest",
      "Proposed. Waiting.",
      "a proposal only",
      "have not signed off",
      "Waiting \u2014 owner",
      "9\u201310 AM",
      "Owner - reply",
      "Done \u2705",
      "Open \u2192",
      "Unresolved P4",
      ...NAMES.map((n) => `Ask ${n} first`),
    ];
    for (const s of samples) expect(Object.values(WORDS).some((re) => re.test(s))).toBe(true);
    for (const ok of ["Proposed amount", "Typical close", "Team and shift", "seatHolder", "median_ack", "Right now", "follow-up", "2-3 homes", "-", "Home \u00b7 Team", "Loading\u2026", "p1"]) {
      expect(isIdentifier(ok) || !Object.values(WORDS).some((re) => re.test(ok))).toBe(true);
    }
  });
});
