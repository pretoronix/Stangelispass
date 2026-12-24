import {
  assignSlots,
  buildTimeline,
  computeSplit,
  defaultTimelineIds,
  spreadLabels,
} from "@/utils/rankingCharts";

const beer = (user_id: string, time: string) => ({
  user_id,
  created_at: `2026-12-24T${time}:00.000Z`,
});
const at = (time: string) => Date.parse(`2026-12-24T${time}:00.000Z`);
const person = (userId: string, count: number) => ({
  userId,
  name: userId.toUpperCase(),
  count,
});

describe("defaultTimelineIds", () => {
  const counts = ["a", "b", "c", "d", "e", "f"].map((id) => person(id, 1));

  it("takes the top 4 and adds yourself when you are further down", () => {
    expect(defaultTimelineIds(counts, "b")).toEqual(["a", "b", "c", "d"]);
    expect(defaultTimelineIds(counts, "f")).toEqual(["a", "b", "c", "d", "f"]);
  });

  it("ignores a user who is not in the round", () => {
    expect(defaultTimelineIds(counts, "x")).toEqual(["a", "b", "c", "d"]);
    expect(defaultTimelineIds(counts)).toEqual(["a", "b", "c", "d"]);
  });
});

describe("assignSlots", () => {
  it("keeps the slot, and so the colour, of everyone who stays", () => {
    const first = assignSlots([], ["a", "b", "c"]);
    expect(first).toEqual(["a", "b", "c", null, null]);
    expect(assignSlots(first, ["c", "d", "a"])).toEqual([
      "a",
      "d",
      "c",
      null,
      null,
    ]);
  });

  it("never holds more than 5 people", () => {
    expect(assignSlots([], ["a", "b", "c", "d", "e", "f"])).toEqual([
      "a",
      "b",
      "c",
      "d",
      "e",
    ]);
  });
});

describe("buildTimeline", () => {
  it("adds beers up per person in time order, whatever the input order", () => {
    const result = buildTimeline(
      [beer("a", "21:00"), beer("b", "20:00"), beer("a", "19:00")],
      [person("a", 2), person("b", 1), person("c", 0)],
    );
    expect(result).toMatchObject({ start: at("19:00"), end: at("21:00") });
    expect(result?.series.get("a")).toEqual([
      { time: at("19:00"), total: 0 },
      { time: at("19:00"), total: 1 },
      { time: at("21:00"), total: 2 },
    ]);
    expect(result?.series.get("b")).toEqual([
      { time: at("19:00"), total: 0 },
      { time: at("20:00"), total: 1 },
    ]);
    expect(result?.series.get("c")).toEqual([{ time: at("19:00"), total: 0 }]);
  });

  it("returns null below three beers and skips unreadable dates", () => {
    const people = [person("a", 3)];
    const two = [beer("a", "19:00"), beer("a", "20:00")];
    expect(buildTimeline(two, people)).toBeNull();
    expect(
      buildTimeline([...two, { user_id: "a", created_at: "?" }], people),
    ).toBeNull();
  });

  it("keeps a time span when all beers share one moment", () => {
    const beers = Array(3).fill(beer("a", "19:00"));
    const result = buildTimeline(beers, [person("a", 3)]);
    expect(result!.end).toBeGreaterThan(result!.start);
  });

  it("starts at the older count when the server cut the list at 1000", () => {
    const beers = Array(1000).fill(beer("a", "19:00"));
    const cut = buildTimeline(beers, [person("a", 1200)]);
    expect(cut?.series.get("a")?.[0]?.total).toBe(200);
    // Below the limit a difference only means the count is about to refresh.
    const complete = buildTimeline(beers.slice(1), [person("a", 1200)]);
    expect(complete?.series.get("a")?.[0]?.total).toBe(0);
  });
});

describe("computeSplit", () => {
  it("gives the percentage of the round and the bar relative to the top", () => {
    expect(computeSplit([person("a", 6), person("b", 2)])).toEqual([
      { userId: "a", name: "A", count: 6, percent: 75, barRatio: 1 },
      { userId: "b", name: "B", count: 2, percent: 25, barRatio: 2 / 6 },
    ]);
  });

  it("is empty below three beers", () => {
    expect(computeSplit([person("a", 2), person("b", 0)])).toEqual([]);
  });
});

describe("spreadLabels", () => {
  it("separates labels that would overlap and stays inside the plot", () => {
    expect(spreadLabels([100, 100, 20], 14, 0, 100)).toEqual([86, 100, 20]);
    expect(spreadLabels([0, 0], 14, 0, 100)).toEqual([0, 14]);
  });
});
