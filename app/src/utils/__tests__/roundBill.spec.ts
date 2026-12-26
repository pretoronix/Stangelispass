import {
  buildRoundBillText,
  calculateRoundBill,
  ROUND_BILL_EXTRA_PRESETS,
  splitAmountEquallyInCents,
} from "@/utils/roundBill";

const counts = [
  { name: "Bob", count: 3 },
  { name: "Alice", count: 1 },
  { name: "Carol", count: 0 },
];

describe("splitAmountEquallyInCents", () => {
  it("distributes odd cents deterministically so the sum is always conserved", () => {
    expect(splitAmountEquallyInCents(1000, 3)).toEqual([334, 333, 333]);
    expect(splitAmountEquallyInCents(1001, 3)).toEqual([334, 334, 333]);
    expect(splitAmountEquallyInCents(999, 3)).toEqual([333, 333, 333]);
    expect(splitAmountEquallyInCents(1, 4)).toEqual([1, 0, 0, 0]);
    expect(splitAmountEquallyInCents(0, 3)).toEqual([0, 0, 0]);
  });

  it("handles zero, negative, and non-finite inputs safely", () => {
    expect(splitAmountEquallyInCents(500, 0)).toEqual([]);
    expect(splitAmountEquallyInCents(500, -2)).toEqual([]);
    expect(splitAmountEquallyInCents(500, Number.NaN)).toEqual([]);
    expect(splitAmountEquallyInCents(-100, 2)).toEqual([0, 0]);
    expect(splitAmountEquallyInCents(Number.POSITIVE_INFINITY, 2)).toEqual([
      0, 0,
    ]);
  });
});

describe("ROUND_BILL_EXTRA_PRESETS", () => {
  it("exports the four standard JGA/group kitty presets", () => {
    expect(ROUND_BILL_EXTRA_PRESETS).toEqual([
      "Taxi",
      "Boat",
      "Brunch",
      "Deco",
    ]);
  });
});

describe("calculateRoundBill", () => {
  it("splits VIP drinks across non-VIP payers and sets VIP totalCost to 0", () => {
    const summary = calculateRoundBill({
      eventName: "Sarah's JGA",
      pricePerBeer: 10,
      counts: [
        { userId: "u-sarah", name: "Sarah", count: 2 },
        { userId: "u-bob", name: "Bob", count: 1 },
        { userId: "u-alice", name: "Alice", count: 1 },
      ],
      vipUserId: "u-sarah",
      vipName: "Sarah",
      vipDrinksFree: true,
    });

    expect(summary).not.toBeNull();
    expect(summary!.vipDrinksFreeApplied).toBe(true);
    expect(summary!.vipName).toBe("Sarah");
    expect(summary!.vipCoveredAmount).toBe(20);
    expect(summary!.drinksTotal).toBe(40);
    expect(summary!.extrasTotal).toBe(0);
    expect(summary!.grandTotal).toBe(40);
    expect(summary!.shares).toEqual([
      {
        userId: "u-alice",
        name: "Alice",
        drinkCost: 10,
        vipSplitShare: 10,
        extraShare: 0,
        totalCost: 20,
        isVipFree: false,
      },
      {
        userId: "u-bob",
        name: "Bob",
        drinkCost: 10,
        vipSplitShare: 10,
        extraShare: 0,
        totalCost: 20,
        isVipFree: false,
      },
      {
        userId: "u-sarah",
        name: "Sarah",
        drinkCost: 20,
        vipSplitShare: 0,
        extraShare: 0,
        totalCost: 0,
        isVipFree: true,
      },
    ]);
  });

  it("matches VIP case-insensitively by vipName when vipUserId is absent", () => {
    const summary = calculateRoundBill({
      eventName: "Party",
      pricePerBeer: 6,
      counts: [
        { name: "Lena", count: 2 },
        { name: "Mia", count: 1 },
      ],
      vipName: "  lena ",
      vipDrinksFree: true,
    });

    expect(summary?.vipDrinksFreeApplied).toBe(true);
    expect(summary?.vipName).toBe("Lena");
    expect(summary?.shares.find((s) => s.name === "Lena")?.isVipFree).toBe(
      true,
    );
    expect(summary?.shares.find((s) => s.name === "Mia")?.totalCost).toBe(18);
  });

  it("falls back to vipName when vipUserId is set but participants lack userId", () => {
    const summary = calculateRoundBill({
      eventName: "Party",
      pricePerBeer: 5,
      counts: [
        { name: "Lena", count: 1 },
        { name: "Mia", count: 1 },
      ],
      vipUserId: "u-lena",
      vipName: "Lena",
      vipDrinksFree: true,
    });

    expect(summary?.vipDrinksFreeApplied).toBe(true);
    expect(summary?.shares.find((s) => s.name === "Lena")?.totalCost).toBe(0);
    expect(summary?.shares.find((s) => s.name === "Mia")?.totalCost).toBe(10);
  });

  it("does not apply VIP-free when VIP is the sole participant in the round", () => {
    const summary = calculateRoundBill({
      eventName: "Solo Warmup",
      pricePerBeer: 7,
      counts: [{ userId: "u-1", name: "Sarah", count: 2 }],
      vipUserId: "u-1",
      vipName: "Sarah",
      vipDrinksFree: true,
    });

    expect(summary).not.toBeNull();
    expect(summary!.vipDrinksFreeApplied).toBe(false);
    expect(summary!.vipCoveredAmount).toBe(0);
    expect(summary!.shares).toEqual([
      {
        userId: "u-1",
        name: "Sarah",
        drinkCost: 14,
        vipSplitShare: 0,
        extraShare: 0,
        totalCost: 14,
        isVipFree: false,
      },
    ]);
  });

  describe("extras and the VIP's drinks", () => {
    const lena = { userId: "u-lena", name: "Lena", count: 4 };
    const jonas = { userId: "u-jonas", name: "Jonas", count: 3 };
    const mira = { userId: "u-mira", name: "Mira", count: 1 };
    const timo = { userId: "u-timo", name: "Timo", count: 0 };
    const bill = (
      counts: (typeof lena)[],
      extras?: { id: string; label: string; amount: number }[],
      pricePerBeer = 4.5,
    ) =>
      calculateRoundBill({
        eventName: "Night Out",
        pricePerBeer,
        counts,
        vipUserId: "u-mira",
        vipName: "Mira",
        vipDrinksFree: true,
        extras,
      })!;
    const taxi = [{ id: "e1", label: "Taxi", amount: 30.5 }];
    const column = (
      summary: ReturnType<typeof bill>,
      key: "vipSplitShare" | "extraShare" | "totalCost",
    ) => Object.fromEntries(summary.shares.map((s) => [s.name, s[key]]));
    const sumInCents = (summary: ReturnType<typeof bill>) =>
      summary.shares.reduce((sum, s) => sum + Math.round(s.totalCost * 100), 0);

    it("does not charge people without a drink for the VIP's drinks", () => {
      const everybody = [lena, jonas, mira, timo];
      expect(column(bill(everybody), "vipSplitShare")).toEqual({
        Jonas: 2.25,
        Lena: 2.25,
        Mira: 0,
      });

      const withTaxi = bill(everybody, taxi);
      expect(column(withTaxi, "vipSplitShare")).toEqual({
        Jonas: 2.25,
        Lena: 2.25,
        Mira: 0,
        Timo: 0,
      });
      expect(column(withTaxi, "extraShare")).toEqual({
        Jonas: 10.17,
        Lena: 10.17,
        Mira: 0,
        Timo: 10.16,
      });
      expect(column(withTaxi, "totalCost")).toEqual({
        Jonas: 25.92,
        Lena: 30.42,
        Mira: 0,
        Timo: 10.16,
      });
      expect(withTaxi.grandTotal).toBe(66.5);
      expect(sumInCents(withTaxi)).toBe(6650);
    });

    it("keeps odd cents of the VIP's drinks with the same people", () => {
      // 10.00 among three drinkers; Aaron comes first but drank nothing.
      const people = [
        { userId: "u-aaron", name: "Aaron", count: 0 },
        { ...jonas, count: 1 },
        { ...lena, count: 1 },
        mira,
        { ...timo, count: 1 },
      ];
      const split = { Jonas: 3.34, Lena: 3.33, Mira: 0, Timo: 3.33 };
      expect(column(bill(people, undefined, 10), "vipSplitShare")).toEqual(split);

      const withTaxi = bill(people, taxi, 10);
      expect(column(withTaxi, "vipSplitShare")).toEqual({ Aaron: 0, ...split });
      expect(sumInCents(withTaxi)).toBe(7050);
    });

    it("splits the VIP's drinks among everybody else when only the VIP drank", () => {
      const summary = bill(
        [{ ...lena, count: 0 }, { ...jonas, count: 0 }, mira],
        taxi,
      );
      expect(summary.vipDrinksFreeApplied).toBe(true);
      expect(column(summary, "vipSplitShare")).toEqual({
        Jonas: 2.25,
        Lena: 2.25,
        Mira: 0,
      });
      expect(sumInCents(summary)).toBe(3500);
    });
  });

  it("conserves cents exactly when splitting VIP drinks among drinkers + extras across 3 non-VIP payers", () => {
    const summary = calculateRoundBill({
      eventName: "JGA Weekend",
      pricePerBeer: 10,
      counts: [
        { userId: "u-vip", name: "Zoe", count: 1 }, // 10.00 CHF -> 5.00 each for Anna and Clara
        { userId: "u-1", name: "Anna", count: 1 }, // 10.00 CHF
        { userId: "u-2", name: "Ben", count: 0 }, // 0.00 CHF (included because extras exist)
        { userId: "u-3", name: "Clara", count: 2 }, // 20.00 CHF
      ],
      vipUserId: "u-vip",
      vipName: "Zoe",
      vipDrinksFree: true,
      extras: [
        { id: "e1", label: "Taxi", amount: 10 }, // 3.34, 3.33, 3.33
        { id: "e2", label: "Invalid", amount: 0 },
        { id: "e3", label: "Negative", amount: -5 },
        { id: "e4", label: "NaN", amount: Number.NaN },
      ],
    });

    expect(summary).not.toBeNull();
    expect(summary!.vipDrinksFreeApplied).toBe(true);
    expect(summary!.drinksTotal).toBe(40);
    expect(summary!.extrasTotal).toBe(10);
    expect(summary!.vipCoveredAmount).toBe(10);
    expect(summary!.grandTotal).toBe(50);

    // Sum of all individual shares must match grandTotal to the exact cent
    const sumCents = summary!.shares.reduce(
      (sum, s) => sum + Math.round(s.totalCost * 100),
      0,
    );
    expect(sumCents).toBe(5000);

    expect(summary!.shares.map((s) => [s.name, s.totalCost, s.isVipFree])).toEqual([
      ["Anna", 18.34, false],
      ["Ben", 3.33, false],
      ["Clara", 28.33, false],
      ["Zoe", 0, true],
    ]);
  });

  it("splits extras-only bills across all participants including 0-drink members", () => {
    const summary = calculateRoundBill({
      eventName: "Boat Day",
      pricePerBeer: 8,
      counts: [
        { name: "Cara", count: 0 },
        { name: "Alice", count: 0 },
        { name: "Bob", count: 0 },
      ],
      extras: [{ id: "e1", label: "Boat", amount: 100 }],
    });

    expect(summary).not.toBeNull();
    expect(summary!.drinksTotal).toBe(0);
    expect(summary!.extrasTotal).toBe(100);
    expect(summary!.grandTotal).toBe(100);
    expect(summary!.shares.map((s) => [s.name, s.extraShare, s.totalCost])).toEqual([
      ["Alice", 33.34, 33.34],
      ["Bob", 33.33, 33.33],
      ["Cara", 33.33, 33.33],
    ]);
  });

  it("returns null when no participants exist even if extras are supplied", () => {
    expect(
      calculateRoundBill({
        eventName: "Empty",
        counts: [],
        extras: [{ id: "e1", label: "Taxi", amount: 30 }],
      }),
    ).toBeNull();
  });

  it("returns null when all drinks are 0 and all extras are invalid", () => {
    expect(
      calculateRoundBill({
        eventName: "Empty",
        counts: [{ name: "Alice", count: 0 }],
        extras: [{ id: "e1", label: "Zero", amount: 0 }],
      }),
    ).toBeNull();
  });

  it("preserves vipName as null when VIP is not matched and vipName is omitted", () => {
    const summary = calculateRoundBill({
      eventName: "Round",
      pricePerBeer: 5,
      counts: [{ userId: "u-1", name: "Alice", count: 2 }],
      vipUserId: "u-missing",
      vipDrinksFree: true,
    });
    expect(summary?.vipDrinksFreeApplied).toBe(false);
    expect(summary?.vipName).toBeNull();
  });
});

describe("buildRoundBillText", () => {
  it("lists what each person owes, alphabetically and without beer counts", () => {
    expect(
      buildRoundBillText({ eventName: "Night Out", pricePerBeer: 6.5, counts }),
    ).toBe(
      [
        "Night Out: round bill",
        "",
        "Alice: 6.50 CHF",
        "Bob: 19.50 CHF",
        "",
        "Total: 26.00 CHF",
        "Based on the beers logged in Stängelispass at 6.50 CHF each.",
      ].join("\n"),
    );
  });

  it.each([[undefined], [null]])(
    "uses the default price when the round has none (%s)",
    (pricePerBeer) => {
      const text = buildRoundBillText({ eventName: "X", pricePerBeer, counts });
      expect(text).toContain("Total: 20.00 CHF");
      expect(text).toContain("at 5.00 CHF each");
    },
  );

  it("keeps two people with the same name apart", () => {
    const text = buildRoundBillText({
      eventName: "X",
      counts: [
        { name: "Alex", count: 1 },
        { name: "Alex", count: 2 },
      ],
    });
    expect(text?.match(/^Alex: .*$/gm)).toHaveLength(2);
    expect(text).toContain("Total: 15.00 CHF");
  });

  it("returns null when nothing was logged", () => {
    expect(buildRoundBillText({ eventName: "X", counts: [] })).toBeNull();
    expect(
      buildRoundBillText({ eventName: "X", counts: [{ name: "A", count: 0 }] }),
    ).toBeNull();
  });

  it("supports custom drinkUnit while staying alphabetically sorted and count-free", () => {
    expect(
      buildRoundBillText({
        eventName: "Sarah's JGA",
        pricePerBeer: 8,
        counts,
        drinkUnit: "drinks",
      }),
    ).toBe(
      [
        "Sarah's JGA: round bill",
        "",
        "Alice: 8.00 CHF",
        "Bob: 24.00 CHF",
        "",
        "Total: 32.00 CHF",
        "Based on the drinks logged in Stängelispass at 8.00 CHF each.",
      ].join("\n"),
    );

    const cocktailBill = buildRoundBillText({
      eventName: "Cocktail Night",
      pricePerBeer: 14,
      counts,
      drinkUnit: "cocktails",
    });
    expect(cocktailBill).toContain(
      "Based on the cocktails logged in Stängelispass at 14.00 CHF each.",
    );
  });

  it("formats VIP-free + extras bill alphabetically without leaking drink counts (Guideline 1.4.3)", () => {
    const text = buildRoundBillText({
      eventName: "Sarah's JGA",
      pricePerBeer: 10,
      drinkUnit: "drinks",
      counts: [
        { userId: "u-sarah", name: "Sarah", count: 4 },
        { userId: "u-bob", name: "Bob", count: 2 },
        { userId: "u-alice", name: "Alice", count: 1 },
      ],
      vipUserId: "u-sarah",
      vipName: "Sarah",
      vipDrinksFree: true,
      extras: [
        { id: "1", label: "Taxi", amount: 40 },
        { id: "2", label: "  ", amount: 20 },
      ],
    });

    expect(text).toBe(
      [
        "Sarah's JGA: round bill",
        "VIP pays nothing: Sarah's share is split across the crew.",
        "",
        "Extras:",
        "- Taxi: 40.00 CHF",
        "- Extra: 20.00 CHF",
        "",
        "Alice: 60.00 CHF",
        "Bob: 70.00 CHF",
        "Sarah: 0.00 CHF (VIP — on the crew!)",
        "",
        "Total: 130.00 CHF",
        "Based on the drinks logged in Stängelispass at 10.00 CHF each.",
      ].join("\n"),
    );

    // Guideline 1.4.3: never print individual drink counts or rank order
    expect(text).not.toMatch(/\b(1|2|4)\s*(beer|beers|drink|drinks)\b/i);
    expect(text).not.toMatch(/#1|rank|most/i);
  });

  it("omits drinks basis line for extras-only bills", () => {
    const text = buildRoundBillText({
      eventName: "Brunch Club",
      pricePerBeer: 8,
      counts: [
        { name: "Bob", count: 0 },
        { name: "Alice", count: 0 },
      ],
      extras: [{ id: "1", label: "Brunch", amount: 80 }],
    });

    expect(text).toBe(
      [
        "Brunch Club: round bill",
        "",
        "Extras:",
        "- Brunch: 80.00 CHF",
        "",
        "Alice: 40.00 CHF",
        "Bob: 40.00 CHF",
        "",
        "Total: 80.00 CHF",
      ].join("\n"),
    );
    expect(text).not.toContain("Based on the");
  });

  it("falls back to default drink unit when drinkUnit is blank whitespace", () => {
    const text = buildRoundBillText({
      eventName: "Round",
      pricePerBeer: 5,
      counts: [{ name: "Alice", count: 2 }],
      drinkUnit: "   ",
    });

    expect(text).toContain(
      "Based on the beers logged in Stängelispass at 5.00 CHF each.",
    );
  });
});
