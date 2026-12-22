import { estimateBacFromTimestamps, formatBAC } from "@/utils/bacCalculator";
import { DEFAULT_WEIGHT_KG } from "@/utils/parseWeightKg";

const at = (iso: string) => Date.parse(iso);
// Man, 80 kg: one beer is 13 g / (80 kg * 0.68) = 0.238971 per mille.
const man = (beers: string[], now: string) =>
  estimateBacFromTimestamps(beers, 80, "male", at(now));

describe("estimateBacFromTimestamps", () => {
  it("is 0 without beers", () => {
    expect(man([], "2026-01-01T10:00:00Z")).toBe(0);
  });

  it("eliminates 0.15 per mille an hour after one beer, down to 0", () => {
    const beer = ["2026-01-01T10:00:00Z"];
    expect(man(beer, "2026-01-01T10:00:00Z")).toBeCloseTo(0.238971, 5);
    expect(man(beer, "2026-01-01T11:00:00Z")).toBeCloseTo(0.088971, 5);
    expect(man(beer, "2026-01-01T12:00:00Z")).toBe(0);
    expect(man(beer, "2026-01-05T10:00:00Z")).toBe(0);
  });

  it("does not carry a break over to the next beer", () => {
    // The first beer is gone after 1.6 h; the other 1.4 h must not count.
    const beers = ["2026-01-01T12:00:00Z", "2026-01-01T15:00:00Z"];
    expect(man(beers, "2026-01-01T15:00:00Z")).toBeCloseTo(0.238971, 5);
    expect(man(beers, "2026-01-01T15:30:00Z")).toBeCloseTo(0.163971, 5);
  });

  it("follows a long evening across midnight", () => {
    // Never reaches 0 in between: 5 * 0.238971 - 5 h * 0.15 = 0.444853.
    const beers = [
      "2026-01-01T20:00:00+00:00",
      "2026-01-01T21:00:00+00:00",
      "2026-01-01T22:00:00+00:00",
      "2026-01-01T23:30:00+00:00",
      "2026-01-02T00:30:00+00:00",
    ];
    expect(man(beers, "2026-01-02T01:00:00Z")).toBeCloseTo(0.444853, 5);
    expect(man([...beers].reverse(), "2026-01-02T01:00:00Z")).toBeCloseTo(
      0.444853,
      5,
    );
  });

  it("orders by time, not by text, when offsets differ", () => {
    // 01:00+02:00 is 23:00Z and thus the earlier beer.
    const beers = ["2026-01-02T01:00:00+02:00", "2026-01-01T23:30:00Z"];
    expect(man(beers, "2026-01-02T00:00:00Z")).toBeCloseTo(0.327941, 5);
  });

  it("counts equal timestamps as separate beers", () => {
    const now = "2026-01-01T10:00:00Z";
    expect(man([now, now, now, now], now)).toBeCloseTo(0.955882, 5);
  });

  it.each(["2026-01-01T18:00:00Z", "", "not a date", null as any])(
    "counts %p as drunk just now",
    (timestamp) => {
      expect(man([timestamp], "2026-01-01T10:00:00Z")).toBeCloseTo(0.238971, 5);
    },
  );

  it.each([undefined, null, 0, -1, 8, 800, NaN])(
    "uses the default weight for %p",
    (weight) => {
      const now = "2026-01-01T10:00:00Z";
      expect(DEFAULT_WEIGHT_KG).toBe(75);
      // 13 g / (75 kg * 0.68)
      expect(
        estimateBacFromTimestamps([now], weight, "male", at(now)),
      ).toBeCloseTo(0.254902, 5);
    },
  );

  it.each([undefined, null, "neutral", "nope"])(
    "gives the higher estimate for gender %p",
    (gender) => {
      const now = "2026-01-01T10:00:00Z";
      // 13 g / (80 kg * 0.55)
      expect(
        estimateBacFromTimestamps([now], 80, gender, at(now)),
      ).toBeCloseTo(0.295455, 5);
    },
  );
});

describe("formatBAC", () => {
  it("renders three decimal places with a percent sign", () => {
    expect(formatBAC(0.0956)).toBe("0.096%");
    expect(formatBAC(0.123456)).toBe("0.123%");
  });

  it("shows no number at 0", () => {
    expect(formatBAC(0)).toBe("No estimate");
  });
});
