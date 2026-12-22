import { buildRoundBillText } from "@/utils/roundBill";

const counts = [
  { name: "Bob", count: 3 },
  { name: "Alice", count: 1 },
  { name: "Carol", count: 0 },
];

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
});
