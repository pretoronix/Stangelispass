import { parseWeightKg } from "@/utils/parseWeightKg";

describe("parseWeightKg", () => {
  it.each([
    ["82", 82],
    [" 82.5 ", 82.5],
    ["82,5", 82.5],
    ["30", 30],
    ["300", 300],
  ])("accepts %p", (input, weight) => {
    expect(parseWeightKg(input)).toBe(weight);
  });

  it.each(["", "abc", "82kg", "-5", "0", "8", "29.9", "300.1", "1e2", "8,2,5"])(
    "rejects %p",
    (input) => {
      expect(parseWeightKg(input)).toBeNull();
    },
  );
});
