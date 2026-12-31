/**
 * Basic objectionable-content filter for comments (App Store Guideline 1.2:
 * "a method for filtering objectionable material from being posted").
 *
 * Deliberately small and local: a short EN + DE list of slurs and strong
 * profanity, matched per word so that e.g. "Scunthorpe" or "Spass" pass.
 * Mild swearing ("shit", "Scheisse") is allowed on purpose — this is a casual
 * group app. Everything the list misses is covered by Report / Block and the
 * admin moderation queue.
 *
 * For comments the server applies the same rules in
 * `contains_objectionable_text()`. A change here needs a migration there, and
 * the server must never reject text that this filter accepts.
 */

export const OBJECTIONABLE_CONTENT_MESSAGE =
  "Let's keep it friendly — your comment contains language that isn't allowed here. Please rephrase it.";

export type ContentCheckResult = { ok: true } | { ok: false; message: string };

// Matched against whole words.
const BLOCKED_WORDS = new Set([
  // EN
  "cunt",
  "cunts",
  "bitch",
  "bitches",
  "whore",
  "whores",
  "slut",
  "sluts",
  "fag",
  "fags",
  "faggot",
  "faggots",
  "nigger",
  "niggers",
  "nigga",
  "niggas",
  "retard",
  "retards",
  "retarded",
  "kike",
  "spic",
  "chink",
  "tranny",
  "twat",
  "wanker",
  "asshole",
  "assholes",
  "dickhead",
  // DE
  "hure",
  "huren",
  "nutte",
  "schlampe",
  "arschloch",
  "arschlöcher",
  "missgeburt",
  "spast",
  "spasti",
  "neger",
  "kanake",
  "kanaken",
  "fick",
  "ficken",
  "fickt",
]);

// Matched anywhere inside a word (no innocent words contain these).
const BLOCKED_STEMS = [
  "fuck",
  "fvck",
  "motherf",
  "hurensohn",
  "wichser",
  "fotze",
  "schwuchtel",
];

// French "retard" (delay) follows one of these words: "en retard". Not "du",
// which is German for "you". The server has the same rule.
const BEFORE_FRENCH_RETARD = new Set(["en", "de", "le", "un", "au"]);

const LEET: Record<string, string> = {
  "0": "o",
  "1": "i",
  "3": "e",
  "4": "a",
  "5": "s",
  "7": "t",
  "@": "a",
  $: "s",
};

const tokenize = (text: string): string[] => {
  const normalized = text
    .toLowerCase()
    .replace(/[013457@$]/g, (c) => LEET[c] ?? c);
  const parts = normalized.split(/[^a-zäöüß]+/).filter(Boolean);

  // Re-join words spelled with separators ("f*u*c*k", "f u c k").
  const tokens: string[] = [];
  let run = "";
  for (const part of parts) {
    if (part.length === 1) {
      run += part;
      continue;
    }
    if (run) tokens.push(run);
    run = "";
    tokens.push(part);
  }
  if (run) tokens.push(run);
  return tokens;
};

// "fuuuuck" -> "fuuck" / "fuck"; only runs of 3+ are collapsed so that
// ordinary double letters keep their meaning.
const variants = (token: string): string[] => [
  token,
  token.replace(/(.)\1{2,}/g, "$1$1"),
  token.replace(/(.)\1{2,}/g, "$1"),
];

const isBlocked = (token: string, index: number, tokens: string[]): boolean =>
  !(token === "retard" && BEFORE_FRENCH_RETARD.has(tokens[index - 1] ?? "")) &&
  variants(token).some(
    (v) =>
      BLOCKED_WORDS.has(v) || BLOCKED_STEMS.some((stem) => v.includes(stem)),
  );

export const checkCommentText = (text: string): ContentCheckResult => {
  if (!text) return { ok: true };
  return tokenize(text).some(isBlocked)
    ? { ok: false, message: OBJECTIONABLE_CONTENT_MESSAGE }
    : { ok: true };
};
