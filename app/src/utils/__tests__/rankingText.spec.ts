import { buildRankingText } from "@/utils/rankingText";

describe("buildRankingText", () => {
  it("lists place, name and count, with one place for equal counts", () => {
    expect(
      buildRankingText({
        eventName: "Night Out",
        counts: [
          { name: "Alice", count: 5 },
          { name: "Bob", count: 3 },
          { name: "Mira", count: 3 },
          { name: "Lena", count: 1 },
        ],
      }),
    ).toBe(
      [
        "Night Out: ranking",
        "",
        "1. Alice: 5 beers",
        "2. Bob: 3 beers",
        "2. Mira: 3 beers",
        "4. Lena: 1 beer",
        "",
        "Get home safe!",
      ].join("\n"),
    );
  });

  it("names the drink of the round", () => {
    const text = buildRankingText({
      eventName: "Brunch",
      drinkMode: "cocktails",
      counts: [
        { name: "Alice", count: 2 },
        { name: "Bob", count: 1 },
      ],
    });
    expect(text).toContain("1. Alice: 2 cocktails");
    expect(text).toContain("2. Bob: 1 cocktail\n");
  });

  it("leaves out people who have not logged a drink", () => {
    const text = buildRankingText({
      eventName: "Night Out",
      counts: [
        { name: "Alice", count: 1 },
        { name: "Bob", count: 0 },
      ],
    });
    expect(text).toContain("Alice");
    expect(text).not.toContain("Bob");
  });

  it("is empty when nobody has logged a drink", () => {
    expect(
      buildRankingText({
        eventName: "Night Out",
        counts: [{ name: "Alice", count: 0 }],
      }),
    ).toBeNull();
    expect(buildRankingText({ eventName: "Night Out", counts: [] })).toBeNull();
  });
});
