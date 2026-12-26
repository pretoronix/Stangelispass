import {
  buildCountsFromStats,
  computeLeaderLead,
  computeTotalBeers,
  resolveLeaderInfo,
} from "@/utils/home/homeEventData";

describe("homeEventData", () => {
  it("buildCountsFromStats merges members and stats-only participants", () => {
    const members = [
      { user: { id: "u1", name: "Alice", is_admin: false } },
      { user: { id: "u2", name: "Bob", is_admin: true } },
    ];
    const stats = [
      {
        user_id: "u1",
        beer_count: 2,
        points: 10,
        streak_count: 1,
        longest_streak: 2,
        lead_changes: 0,
        user: { id: "u1", name: "Alice", is_admin: false },
      },
      {
        user_id: "u3",
        beer_count: 4,
        points: 15,
        streak_count: 2,
        longest_streak: 2,
        lead_changes: 1,
        user: { id: "u3", name: "Charlie", is_admin: false },
      },
    ];

    const counts = buildCountsFromStats(members as any, stats as any);
    expect(counts.map((c) => c.userId)).toEqual(["u3", "u1", "u2"]);
    expect(counts.find((c) => c.userId === "u1")).toMatchObject({
      name: "Alice",
      count: 2,
      points: 10,
    });
    expect(counts.find((c) => c.userId === "u2")).toMatchObject({
      name: "Bob",
      count: 0,
      points: 0,
    });
    expect(counts.find((c) => c.userId === "u3")).toMatchObject({
      name: "Charlie",
      count: 4,
      points: 15,
    });
  });

  it("buildCountsFromStats falls back to stats list when members is empty", () => {
    const stats = [
      {
        user_id: "u1",
        beer_count: 1,
        points: 5,
        streak_count: 0,
        longest_streak: 0,
        lead_changes: 0,
        user: { id: "u1", name: "Alice", is_admin: false },
      },
      {
        user_id: "u2",
        beer_count: 3,
        points: 12,
        streak_count: 2,
        longest_streak: 2,
        lead_changes: 1,
        user: null,
      },
    ];

    const counts = buildCountsFromStats([], stats as any);
    expect(counts.map((c) => c.userId)).toEqual(["u2", "u1"]);
    expect(counts.find((c) => c.userId === "u2")?.name).toBe("Unknown");
  });

  it("buildCountsFromStats ranks by beers, whatever the points", () => {
    const stats = [
      {
        user_id: "u1",
        beer_count: 5,
        points: 10,
        streak_count: 0,
        longest_streak: 0,
        lead_changes: 0,
        user: { id: "u1", name: "A", is_admin: false },
      },
      {
        user_id: "u2",
        beer_count: 7,
        points: 10,
        streak_count: 0,
        longest_streak: 0,
        lead_changes: 0,
        user: { id: "u2", name: "B", is_admin: false },
      },
      {
        user_id: "u3",
        beer_count: 1,
        points: 20,
        streak_count: 0,
        longest_streak: 0,
        lead_changes: 0,
        user: { id: "u3", name: "C", is_admin: false },
      },
    ];

    const counts = buildCountsFromStats([], stats as any);
    expect(counts.map((c) => c.userId)).toEqual(["u2", "u1", "u3"]);
  });

  it("buildCountsFromStats puts 4 beers above 2 beers with a lead bonus", () => {
    const member = (id: string) => ({
      user: { id, name: id, is_admin: false },
    });
    const stat = (
      user_id: string,
      beer_count: number,
      points: number,
      last_beer_at: string,
    ) => ({
      user_id,
      beer_count,
      points,
      streak_count: 0,
      longest_streak: 0,
      lead_changes: 0,
      last_beer_at,
    });
    const counts = buildCountsFromStats(
      ["timo", "lena", "mira", "jonas"].map(member),
      [
        stat("lena", 2, 5, "2026-12-26T20:20:00Z"),
        stat("jonas", 4, 4, "2026-12-26T20:50:00Z"),
      ],
    );
    expect(counts.map((c) => c.userId)).toEqual([
      "jonas",
      "lena",
      "mira",
      "timo",
    ]);
  });

  it("buildCountsFromStats breaks a tie like the server: earlier last beer, then user id", () => {
    const stat = (user_id: string, last_beer_at: string | null) => ({
      user_id,
      beer_count: 2,
      points: 20,
      streak_count: 0,
      longest_streak: 0,
      lead_changes: 0,
      last_beer_at,
      user: { id: user_id, name: user_id, is_admin: false },
    });
    const counts = buildCountsFromStats(
      [],
      [
        stat("none", null),
        stat("late-b", "2026-12-23T20:10:00Z"),
        stat("late-a", "2026-12-23T20:10:00Z"),
        stat("early", "2026-12-23T20:05:00+00:00"),
      ],
    );
    expect(counts.map((c) => c.userId)).toEqual([
      "early",
      "late-a",
      "late-b",
      "none",
    ]);
  });

  it("computeTotalBeers sums counts", () => {
    expect(
      computeTotalBeers([
        { userId: "u1", name: "A", count: 2, isAdmin: false },
        { userId: "u2", name: "B", count: 3, isAdmin: false },
      ]),
    ).toBe(5);
  });

  it("resolveLeaderInfo returns requested leader or falls back", () => {
    const counts = [
      { userId: "u1", name: "A", count: 2, isAdmin: false, points: 5 },
      { userId: "u2", name: "B", count: 3, isAdmin: false, points: 10 },
    ];

    expect(resolveLeaderInfo(counts, "u2")?.userId).toBe("u2");
    expect(resolveLeaderInfo(counts, "missing")?.userId).toBe("u1");
    expect(resolveLeaderInfo([], "u2")).toBeNull();
  });

  it("computeLeaderLead computes lead over runner-up and clamps at 0", () => {
    const leader = {
      userId: "u1",
      name: "A",
      count: 1,
      isAdmin: false,
      points: 10,
    };
    expect(computeLeaderLead([leader], leader)).toBe(10);

    const runnerUp = {
      userId: "u2",
      name: "B",
      count: 1,
      isAdmin: false,
      points: 7,
    };
    expect(computeLeaderLead([leader, runnerUp], leader)).toBe(3);
    expect(computeLeaderLead([runnerUp, leader], runnerUp)).toBe(0);
  });

  it("computeLeaderLead claims no lead in points when anybody has more", () => {
    const row = (userId: string, count: number, points: number) => ({
      userId,
      name: userId,
      count,
      isAdmin: false,
      points,
    });
    const leader = row("u1", 5, 8);
    const second = row("u2", 4, 4);
    expect(
      computeLeaderLead([leader, second, row("u3", 3, 9)], leader),
    ).toBe(0);
    expect(
      computeLeaderLead([leader, second, row("u3", 3, 6)], leader),
    ).toBe(2);
  });
});
