import { estimateBAC } from "../services/safety";
import { User } from "../services/types";

const HOUR = 60 * 60 * 1000;
const beers = (count: number, at = Date.now(), drinkMode?: string) =>
  Array.from({ length: count }, () => ({
    loggedAt: new Date(at).toISOString(),
    drinkMode,
  }));

describe("Safe Ride: BAC Estimation", () => {
  const mockUser: User = {
    id: "user-1",
    name: "Test User",
    is_admin: false,
    created_at: new Date().toISOString(),
    weight_kg: 80,
    gender: "male",
  } as any;

  test("returns 0 BAC when no beers are consumed", () => {
    const stats = estimateBAC([], mockUser);
    expect(stats.bac).toBe(0);
    expect(stats.canDrive).toBe(true);
  });

  test("calculates BAC correctly for 4 beers", () => {
    // 4 beers * 13g = 52g alcohol
    // Weight 80kg, r 0.68 -> 54.4
    // 52 / 54.4 = ~0.95 ‰
    // Instantaneous (0 hours since start)
    const stats = estimateBAC(beers(4), mockUser);
    expect(stats.bac).toBeCloseTo(0.96, 1);
    expect(stats.canDrive).toBe(false);
  });

  test("gives a higher estimate for cocktails than for beers", () => {
    const now = Date.now();
    jest.spyOn(Date, "now").mockReturnValue(now);
    // 4 * 20 g / 54.4 = 1.47 per mille; four beers give 0.96.
    expect(estimateBAC(beers(4, now, "cocktails"), mockUser)).toEqual({
      bac: 1.47,
      canDrive: false,
      clearInHours: 9.9,
    });
    expect(estimateBAC(beers(4, now, "beer"), mockUser).bac).toBe(0.96);
    jest.restoreAllMocks();
  });

  test("does not cap absurd amounts itself", () => {
    const stats = estimateBAC(beers(768), mockUser);
    expect(stats.bac).toBeGreaterThan(180);
    expect(stats.clearInHours).toBeGreaterThan(1200);
  });

  test("accounts for metabolism over time", () => {
    const stats = estimateBAC(beers(4, Date.now() - 2 * HOUR), mockUser);
    // ~0.96 - (0.15 * 2) = 0.66
    expect(stats.bac).toBeLessThan(0.96);
    expect(stats.bac).toBeCloseTo(0.66, 1);
  });

  test("returns accurate clearInHours", () => {
    const stats = estimateBAC(beers(4), mockUser);
    // 0.96 / 0.15 = ~6.4 hours
    expect(stats.clearInHours).toBeGreaterThan(6);
  });

  test("uses the user's stored weight_kg and gender columns", () => {
    // Female, 50kg: r 0.55 -> 27.5; 52g / 27.5 = ~1.89 per mille.
    const light = estimateBAC(beers(4), {
      ...mockUser,
      weight_kg: 50,
      gender: "female",
    } as User);
    // Male 80kg is ~0.96; a light female must be clearly higher, which only
    // happens if the real columns (not defaults) are read.
    expect(light.bac).toBeGreaterThan(1.5);
  });

  test("falls back to defaults when weight/gender are missing", () => {
    const stats = estimateBAC(beers(4), {
      ...mockUser,
      weight_kg: null,
      gender: null,
    } as any);
    // 75kg, r 0.55 -> 41.25; 52g / 41.25 = ~1.26 per mille.
    expect(stats.bac).toBe(1.26);
  });

  test("never clears anyone to drive while the beers are unknown", () => {
    const unknown = { bac: 0, canDrive: false, clearInHours: 0 };
    expect(estimateBAC(null, mockUser)).toEqual(unknown);
    expect(estimateBAC(beers(4), null)).toEqual(unknown);
    // Undefined: not loaded. Assuming the default could be far too low.
    expect(
      estimateBAC(beers(4), { ...mockUser, weight_kg: undefined }),
    ).toEqual(unknown);
  });

  test("computes canDrive consistently with the rounded bac value", () => {
    // 1 beer (13g) on weight giving raw BAC = 0.496 -> rounds to 0.50 -> canDrive must be false.
    const weightFor496 = 13 / (0.68 * 0.496);
    const stats = estimateBAC(beers(1), {
      ...mockUser,
      weight_kg: weightFor496,
      gender: "male",
    } as any);
    expect(stats.bac).toBe(0.5);
    expect(stats.canDrive).toBe(false);
  });

  test("returns a finite conservative estimate for non-finite weight", () => {
    const stats = estimateBAC(beers(2), {
      ...mockUser,
      weight_kg: Number.NaN,
    } as any);
    expect(Number.isFinite(stats.bac)).toBe(true);
    expect(stats.bac).toBeGreaterThan(0);
    expect(stats.canDrive).toBe(false);
  });
});
