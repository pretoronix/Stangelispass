import { Alert } from "react-native";
import * as Haptics from "expo-haptics";
import { estimateBacFromTimestamps } from "@/utils/bacCalculator";
import { parseScanPayload } from "@/utils/scanPayload";
import { selectRandomPayer } from "@/utils/home/homeHelpers";
import { isCustomCodeRedemptionEnabled } from "@/config/payments";

const HOUR = 60 * 60 * 1000;

describe("selectRandomPayer", () => {
  const alert = jest.spyOn(Alert, "alert").mockImplementation(() => undefined);
  const counts = [
    { userId: "u1", name: "Ann", count: 1 },
    { userId: "u2", name: "Bob", count: 2 },
  ];
  beforeEach(() => alert.mockClear());
  afterEach(() => jest.spyOn(Math, "random").mockRestore());

  it("picks one participant", () => {
    (Haptics.notificationAsync as jest.Mock).mockRejectedValueOnce(new Error("none"));
    jest.spyOn(Math, "random").mockReturnValue(0.99);
    selectRandomPayer(counts);
    expect(alert.mock.calls[0]?.[1]).toContain("Bob");
    jest.spyOn(Math, "random").mockReturnValue(0);
    selectRandomPayer(counts);
    expect(alert.mock.calls[1]?.[1]).toContain("Ann");
  });

  it("explains an empty round", () => {
    selectRandomPayer([]);
    expect(alert).toHaveBeenCalledWith("Who Pays?", expect.stringContaining("Nobody"));
  });

  it("explains a round in which nobody has a drink yet", () => {
    selectRandomPayer(counts.map((c) => ({ ...c, count: 0 })));
    expect(alert.mock.calls).toEqual([
      ["Who Pays?", expect.stringContaining("Nobody")],
    ]);
  });

  it("can pick somebody without a drink as soon as one is logged", () => {
    jest.spyOn(Math, "random").mockReturnValue(0);
    selectRandomPayer(counts.map((c, i) => ({ ...c, count: i })));
    expect(alert.mock.calls[0]?.[1]).toContain("Ann");
  });
});

describe("isCustomCodeRedemptionEnabled", () => {
  it("is off on iOS unless enabled explicitly (Guideline 3.1.1)", () => {
    expect(isCustomCodeRedemptionEnabled()).toBe(false);
  });
});

describe("BAC estimates never drop below what was just drunk", () => {
  it("profile card: one beer at noon, five just now", () => {
    const now = Date.now();
    const drink = (time: number) => ({ loggedAt: new Date(time).toISOString() });
    const justNow = Array.from({ length: 5 }, () => drink(now));
    const noon = drink(now - 10 * HOUR);
    expect(
      estimateBacFromTimestamps([noon, ...justNow], 80, "male", now),
    ).toBeGreaterThanOrEqual(
      estimateBacFromTimestamps(justNow, 80, "male", now) - 0.01,
    );
  });
});

describe("parseScanPayload sentinel ids", () => {
  const id = "11111111-1111-1111-1111-111111111111";

  it("rejects a local event id in untyped JSON payloads", () => {
    expect(parseScanPayload(JSON.stringify({ userId: id, eventId: "local" }))).toEqual({
      type: "unknown",
    });
  });

  it("rejects a local event id in join payloads", () => {
    expect(
      parseScanPayload(JSON.stringify({ type: "JOIN_EVENT", eventId: "local" })),
    ).toEqual({ type: "unknown" });
  });
});
