import {
  findRoundRunningAt,
  getActiveRound,
} from "@/services/events/activeRound";

const mockFrom = jest.fn();
jest.mock("@/services/client", () => ({
  supabase: { from: (...args: any[]) => mockFrom(...args) },
}));

const respond = (result: any) => {
  const calls: any[][] = [];
  const query: any = new Proxy(
    {},
    {
      get: (_target, key) =>
        key === "then"
          ? (ok: any, fail: any) => Promise.resolve(result).then(ok, fail)
          : (...args: any[]) => {
              calls.push([key, ...args]);
              return query;
            },
    },
  );
  mockFrom.mockReturnValueOnce(query);
  return calls;
};

const ownActiveMemberships = [
  ["eq", "user_id", "u1"],
  ["eq", "status", "active"],
  ["eq", "event.is_active", true],
  ["order", "joined_at", { ascending: false, nullsFirst: false }],
];

beforeEach(() => mockFrom.mockReset());

describe("getActiveRound", () => {
  it("is the active round the profile joined last", async () => {
    const event = { id: "e1", name: "Friday", is_active: true };
    const older = { id: "e0", name: "Thursday", is_active: true };
    const calls = respond({ data: [{ event }, { event: older }], error: null });
    await expect(getActiveRound("u1")).resolves.toEqual(event);
    // The filter is in the query: a moderator may read every round.
    expect(mockFrom).toHaveBeenCalledWith("event_memberships");
    expect(calls).toEqual(
      expect.arrayContaining(ownActiveMemberships),
    );
    expect(calls[0]?.[1]).toContain("event:events!event_id!inner(*)");
  });

  it("prefers a running round to one whose time is over", async () => {
    // Joined later, never ended by its organizer.
    const expired = { id: "e2", expires_at: "2026-01-01T00:00:00.000Z" };
    const running = {
      id: "e1",
      expires_at: new Date(Date.now() + 60_000).toISOString(),
    };
    respond({ data: [{ event: expired }, { event: running }], error: null });
    await expect(getActiveRound("u1")).resolves.toEqual(running);
    respond({ data: [{ event: expired }], error: null });
    await expect(getActiveRound("u1")).resolves.toEqual(expired);
  });

  it("is null without a round and throws on errors", async () => {
    respond({ data: [], error: null });
    await expect(getActiveRound("u1")).resolves.toBeNull();
    respond({ data: null, error: null });
    await expect(getActiveRound("u1")).resolves.toBeNull();
    const error = { message: "offline" };
    respond({ data: null, error });
    await expect(getActiveRound("u1")).rejects.toBe(error);
  });
});

describe("findRoundRunningAt", () => {
  const at = Date.parse("2026-12-20T21:00:00.000Z");
  const joined = (event_id: string, time: string, expires = "23:59") => ({
    event_id,
    joined_at: `2026-12-20T${time}:00.000Z`,
    event: { expires_at: `2026-12-20T${expires}:00.000Z` },
  });

  it("looks only at rounds of the profile that had started by then", async () => {
    const calls = respond({ data: [joined("e1", "20:00")], error: null });
    await expect(findRoundRunningAt(at, "u1")).resolves.toBe("e1");
    expect(mockFrom).toHaveBeenCalledWith("event_memberships");
    expect(calls).toEqual(
      expect.arrayContaining([
        ...ownActiveMemberships,
        ["lte", "event.created_at", "2026-12-20T21:00:00.000Z"],
      ]),
    );
  });

  it.each([
    [
      "the round joined last before that time",
      [joined("later", "22:00"), joined("then", "20:30"), joined("old", "19:00")],
      "then",
    ],
    [
      "the first one joined afterwards if there was none yet",
      [joined("e3", "23:00"), joined("e2", "21:30")],
      "e2",
    ],
    [
      "the running round, not one whose time was over",
      [joined("over", "20:30", "20:45"), joined("running", "19:00")],
      "running",
    ],
    [
      "a round whose time was over if there is no other",
      [joined("over", "20:30", "20:45")],
      "over",
    ],
    ["nothing without a round", [], null],
  ])("picks %s", async (_name, data, expected) => {
    respond({ data, error: null });
    await expect(findRoundRunningAt(at, "u1")).resolves.toBe(expected);
  });

  it("throws on errors", async () => {
    const error = { message: "offline" };
    respond({ data: null, error });
    await expect(findRoundRunningAt(at, "u1")).rejects.toBe(error);
  });
});
