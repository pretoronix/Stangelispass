import {
  checkCommentText,
  OBJECTIONABLE_CONTENT_MESSAGE,
} from "@/services/contentFilter";

/**
 * App Store Guideline 1.2: apps with user-generated content need a method for
 * filtering objectionable material before it is posted. This is a deliberately
 * small local list (EN + DE); reports and moderation catch the rest.
 */
describe("services/contentFilter checkCommentText", () => {
  test.each([
    "Cheers everyone!",
    "Prost zäme, das Bier ist super",
    "Scunthorpe and Essex are nice", // no substring false positives
    "That was a classic pass",
    "Der Spass war gross",
    "Hat jemand meinen Schlüssel gesehen?",
  ])("allows normal text: %s", (text) => {
    expect(checkCommentText(text)).toEqual({ ok: true });
  });

  test.each([
    "fuck you",
    "you absolute CUNT",
    "what a f*u*c*k move", // separators inside a word
    "fvck off",
    "sh1t, you're a b1tch",
    "du Hurensohn",
    "so ein Wichser",
    "Halt die Fresse, du Fotze",
    "motherfucker",
    "fuuuuck",
  ])("rejects profanity / slurs: %s", (text) => {
    const result = checkCommentText(text);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.message).toBe(OBJECTIONABLE_CONTENT_MESSAGE);
  });

  test.each([
    "Je suis en retard",
    "Désolé, EN RETARD!",
    "J'ai un retard de dix minutes",
    "le retard, au retard, de retard",
  ])("allows the French word for a delay: %s", (text) => {
    expect(checkCommentText(text)).toEqual({ ok: true });
  });

  test.each([
    "retard",
    "you retard",
    "du retard",
    "what a retard",
    "en total retard",
    "retard en",
    "le retards",
    "un retarded",
    "en retaaard",
    "en retard, you retard",
  ])("still rejects the slur: %s", (text) => {
    expect(checkCommentText(text).ok).toBe(false);
  });

  test("the message is friendly and does not echo the word", () => {
    expect(OBJECTIONABLE_CONTENT_MESSAGE).not.toMatch(/fuck|cunt/i);
    expect(OBJECTIONABLE_CONTENT_MESSAGE.length).toBeGreaterThan(10);
  });

  test("empty input is fine (length checks live elsewhere)", () => {
    expect(checkCommentText("")).toEqual({ ok: true });
  });
});
