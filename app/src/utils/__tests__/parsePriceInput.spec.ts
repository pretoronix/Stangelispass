import { parsePriceInput } from "@/utils/parsePriceInput";

describe("parsePriceInput", () => {
  it.each([
    ["5,50", 5.5],
    ["5.50", 5.5],
    ["5", 5],
    [" 4,2 ", 4.2],
    ["0", 0],
  ])("parses %p", (input, expected) => {
    expect(parsePriceInput(input)).toBe(expected);
  });

  it.each(["", "   ", "abc", "5abc", "1,2,3", "-3", "-0,5", "."])(
    "rejects %p",
    (input) => {
      expect(parsePriceInput(input)).toBeNull();
    },
  );
});
