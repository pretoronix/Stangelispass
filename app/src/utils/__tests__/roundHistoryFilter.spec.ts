import { filterRounds, getRoundYears } from "@/utils/roundHistoryFilter";

const round = (id: string, name: string | null, created_at: string) => ({
  id,
  created_at,
  event: name === null ? null : { name },
});

const rounds = [
  round("a", "Zürich Night", "2026-12-19T22:00:00"),
  round("b", "Friday", "2025-06-01T20:00:00"),
  round("c", "Friday Zurich", "2025-01-02T20:00:00"),
  round("d", "Broken", "not a date"),
];
const ids = (query: string, year: number | null = null) =>
  filterRounds(rounds, { query, year }).map((r) => r.id);

describe("getRoundYears", () => {
  it("lists each year once, newest first, without invalid dates", () => {
    expect(getRoundYears([...rounds].reverse())).toEqual([2026, 2025]);
  });

  it("uses the local date the card shows", () => {
    const newYear = new Date(2026, 0, 1, 0, 30).toISOString();
    const newYearsEve = new Date(2025, 11, 31, 23, 30).toISOString();
    expect(getRoundYears([round("x", "x", newYear)])).toEqual([2026]);
    expect(getRoundYears([round("x", "x", newYearsEve)])).toEqual([2025]);
  });
});

describe("filterRounds", () => {
  it("keeps every round in order without a filter", () => {
    expect(ids("")).toEqual(["a", "b", "c", "d"]);
    expect(ids("   ")).toEqual(["a", "b", "c", "d"]);
  });

  it("ignores case, accents and outer spaces", () => {
    expect(ids(" zurich ")).toEqual(["a", "c"]);
    expect(ids("ZÜRICH")).toEqual(["a", "c"]);
  });

  it("combines name and year; an invalid date has no year", () => {
    expect(ids("friday", 2025)).toEqual(["b", "c"]);
    expect(ids("zurich", 2025)).toEqual(["c"]);
    expect(ids("broken")).toEqual(["d"]);
    expect(ids("broken", 2025)).toEqual([]);
  });

  it("finds rounds by the name the card shows", () => {
    const old = { id: "o", created_at: "2024-01-01", event_name: "Old Pub" };
    const unnamed = round("n", null, "2024-01-01");
    const find = (query: string) =>
      filterRounds([old, unnamed], { query, year: null });
    expect(find("pub")).toEqual([old]);
    expect(find("round")).toEqual([unnamed]);
  });
});
