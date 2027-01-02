import { Alert } from "react-native";
import {
  getExtendedEnd,
  isRoundExpired,
  showRoundExpired,
} from "@/utils/roundExpiry";
import {
  getDefaultPassType,
  getStartFailureMessage,
  parseBeerPrice,
} from "@/utils/startRound";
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

it.each([
  ["Thursday evening", "day", new Date(2026, 11, 31, 23, 59)],
  ["Friday", "week", new Date(2027, 0, 1, 0, 0)],
  ["Saturday", "week", new Date(2027, 0, 2, 12, 0)],
  ["Sunday evening", "week", new Date(2027, 0, 3, 23, 59)],
  ["Monday", "day", new Date(2027, 0, 4, 0, 0)],
])("on %s the duration %p is preselected", (_day, expected, date) => {
  expect(getDefaultPassType(date)).toBe(expected);
});

describe("extending a one-day round", () => {
  const round = {
    id: "e1",
    pass_type: "day",
    expires_at: "2027-01-02T18:00:00.000Z",
  };
  const end = "2027-01-04T18:00:00.000Z";

  it.each([
    ["while it is running", "2027-01-01T20:00:00Z"],
    ["when its day is over", "2027-01-03T20:00:00Z"],
  ])("adds 2 days %s", (_when, now) => {
    expect(getExtendedEnd(round, Date.parse(now))?.toISOString()).toBe(end);
  });

  it.each([
    ["after the third day", round, end],
    ["for a weekend round", { ...round, pass_type: "week" }, round.expires_at],
    ["for the placeholder round", { ...round, id: "local" }, round.expires_at],
    ["without an end", { ...round, expires_at: null }, round.expires_at],
    ["with an unreadable end", { ...round, expires_at: "?" }, round.expires_at],
    ["without a round", null, round.expires_at],
  ])("is not possible %s", (_when, event, now) => {
    expect(getExtendedEnd(event, Date.parse(now))).toBeNull();
  });

  it.each([
    [true, "Please extend or end it on the Home tab."],
    [false, "Please ask the organizer to extend or end it."],
  ])("is offered when the time is over (organizer: %p)", (organizer, text) => {
    const alertSpy = jest.spyOn(Alert, "alert").mockImplementation(() => {});
    showRoundExpired(
      { ...round, expires_at: new Date(Date.now() - 1000).toISOString() },
      organizer,
    );
    expect(alertSpy).toHaveBeenCalledWith(
      "Round Expired",
      expect.stringContaining(text),
    );
    alertSpy.mockRestore();
  });
});
