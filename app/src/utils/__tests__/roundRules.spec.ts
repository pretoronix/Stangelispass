import { isRoundExpired } from "@/utils/roundExpiry";
import { getStartFailureMessage, parseBeerPrice } from "@/utils/startRound";
import { escapeLikePattern } from "@/utils/userName";

it.each([
  ["5,50", 5.5],
  ["", 5],
  ["0.001", null],
  ["1000", 1000],
  ["1001", null],
  ["abc", null],
])("parseBeerPrice(%p) is %p", (input, expected) => {
  expect(parseBeerPrice(input)).toBe(expected);
});

it("isRoundExpired compares with the clock; no date never expires", () => {
  const now = Date.parse("2026-12-23T12:00:00Z");
  expect(isRoundExpired({ expires_at: "2026-12-23T11:59:59Z" }, now)).toBe(
    true,
  );
  expect(isRoundExpired({ expires_at: "2026-12-23T12:00:01Z" }, now)).toBe(
    false,
  );
  expect(isRoundExpired({ expires_at: null }, now)).toBe(false);
  expect(isRoundExpired(null, now)).toBe(false);
});

it("getStartFailureMessage shows only reasons meant for users", () => {
  const rejected = (startRejection: string) =>
    Object.assign(new Error("Too long"), { startRejection });
  expect(getStartFailureMessage(rejected("invalid_name"), "x")).toBe(
    "Too long.",
  );
  expect(getStartFailureMessage(rejected("unavailable"), "x")).toBe("x");
  expect(getStartFailureMessage(new Error("socket"), "x")).toBe("x");
});

it("escapeLikePattern makes wildcards literal", () => {
  expect(escapeLikePattern("50%_a\\b")).toBe("50\\%\\_a\\\\b");
});
