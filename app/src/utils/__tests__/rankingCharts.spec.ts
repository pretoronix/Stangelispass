import {
  assignSlots,
  buildTimeline,
  computeLead,
  computeLeadDurations,
  computePersonDetails,
  computeSplit,
  computeStackedSplit,
  computeTiedRanks,
  defaultTimelineIds,
  formatDurationShort,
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

describe("computeLead", () => {
  it("changes only when someone overtakes, not on a tie", () => {
    const beers = [
      beer("a", "19:00"),
      beer("b", "19:10"), // tie, a still leads
      beer("b", "19:20"), // b overtakes
      beer("a", "19:30"), // tie
      beer("a", "19:40"), // a overtakes
      beer("a", "19:50"),
    ];
    expect(computeLead([...beers].reverse())).toEqual({
      userId: "a",
      since: at("19:40"),
      changes: 2,
      start: at("19:00"),
      end: at("19:50"),
      phases: [
        { userId: "a", start: at("19:00"), end: at("19:20") },
        { userId: "b", start: at("19:20"), end: at("19:40") },
        { userId: "a", start: at("19:40"), end: at("19:50") },
      ],
    });
  });

  it("counts the first leader as no change", () => {
    const beers = Array(3).fill(beer("a", "19:00"));
    expect(computeLead(beers)).toMatchObject({
      userId: "a",
      since: at("19:00"),
      changes: 0,
    });
  });

  it("is unknown below three beers and when the server cut the list", () => {
    expect(computeLead([beer("a", "19:00"), beer("a", "19:10")])).toBeNull();
    expect(computeLead(Array(1000).fill(beer("a", "19:00")))).toBeNull();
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

describe("computeTiedRanks", () => {
  it("assigns standard competition ranks for equal counts", () => {
    expect(
      computeTiedRanks([
        { count: 5 },
        { count: 3 },
        { count: 3 },
        { count: 1 },
        { count: 0 },
      ]),
    ).toEqual([1, 2, 2, 4, 5]);
  });
});

describe("computeLeadDurations & formatDurationShort", () => {
  it("sums lead phases per user and formats durations cleanly", () => {
    const durations = computeLeadDurations([
      { userId: "a", start: at("19:00"), end: at("19:20") },
      { userId: "b", start: at("19:20"), end: at("20:20") },
      { userId: "a", start: at("20:20"), end: at("20:45") },
    ]);
    expect(formatDurationShort(durations.get("a") ?? 0)).toBe("45m");
    expect(formatDurationShort(durations.get("b") ?? 0)).toBe("1h");
    expect(formatDurationShort(20_000)).toBe("<1m");
    expect(formatDurationShort(95 * 60_000)).toBe("1h 35m");
  });
});

describe("computePersonDetails", () => {
  it("computes share, first/last timestamps, and lead duration without pace", () => {
    const beers = [
      beer("a", "19:00"),
      beer("b", "19:15"),
      beer("b", "19:30"),
      beer("a", "20:00"),
    ];
    const counts = [person("a", 2), person("b", 2)];
    expect(computePersonDetails(beers, counts, "b")).toEqual({
      sharePercent: 50,
      firstBeerAt: at("19:15"),
      lastBeerAt: at("19:30"),
      leadDurationMs: 30 * 60_000,
    });
  });
});

describe("computeStackedSplit", () => {
  it("buckets remaining contributors into Others beyond maxNamed", () => {
    const counts = [
      person("a", 4),
      person("b", 3),
      person("c", 2),
      person("d", 1),
      person("e", 1),
      person("f", 1),
    ];
    const slices = computeStackedSplit(counts, 4);
    expect(slices).toHaveLength(5);
    expect(slices[4]).toMatchObject({
      id: "others",
      label: "Others",
      percent: 17,
    });
  });
});
