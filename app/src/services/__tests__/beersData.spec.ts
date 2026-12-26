import {
  getBeerCountByEventMembers,
  getBeers,
  getBeersByUser,
  getUserAchievements,
} from "@/services/beers/beerQueries";
import { redeemBeerStamp } from "@/services/beers/beerStamps";
import { reportError } from "@/utils/logger";

const mockFrom = jest.fn();
const mockGetEventMembers = jest.fn();
const mockAddBeer = jest.fn();
jest.mock("@/services/client", () => ({
  supabase: { from: (...args: any[]) => mockFrom(...args) },
}));
jest.mock("@/services/events/memberships", () => ({
  getEventMembers: (...args: any[]) => mockGetEventMembers(...args),
}));
jest.mock("@/services/beers/addBeer", () => ({
  addBeer: (...args: any[]) => mockAddBeer(...args),
}));

const createQuery = (result: any) => {
  const calls: any[][] = [];
  const query: any = new Proxy(
    {},
    {
      get: (_t, key) => {
        if (key === "calls") return calls;
        if (key === "then")
          return (ok: any, fail: any) => Promise.resolve(result).then(ok, fail);
        return (...args: any[]) => {
          calls.push([key, ...args]);
          return query;
        };
      },
    },
  );
  return query;
};

const respond = (result: any) => {
  const query = createQuery({ data: null, error: null, ...result });
  mockFrom.mockReturnValueOnce(query);
  return query;
};
const missing = { code: "PGRST205" };
const denied = { code: "42501", message: "denied" };

beforeEach(() => jest.resetAllMocks());

describe("beer queries", () => {
  it.each([
    ["getBeersByUser", getBeersByUser, "beers"],
    ["getUserAchievements", getUserAchievements, "achievements"],
  ] as [string, (id: string) => Promise<unknown[]>, string][])(
    "%s reads one user's rows",
    async (_name, load, table) => {
      const query = respond({ data: [{ id: "1" }] });
      await expect(load("u1")).resolves.toEqual([{ id: "1" }]);
      expect(mockFrom).toHaveBeenCalledWith(table);
      expect(query.calls).toContainEqual(["eq", "user_id", "u1"]);
      respond({ error: missing });
      await expect(load("u1")).resolves.toEqual([]);
      respond({});
      await expect(load("u1")).resolves.toEqual([]);
      respond({ error: denied });
      await expect(load("u1")).rejects.toBe(denied);
    },
  );

  it("getBeersByUser reads newest first and returns oldest first", async () => {
    const query = respond({ data: [{ id: "new" }, { id: "old" }] });
    await expect(getBeersByUser("u1")).resolves.toEqual([{ id: "old" }, { id: "new" }]);
    expect(query.calls).toContainEqual(["order", "created_at", { ascending: false }]);
  });

  it("getBeersByUser reads the drink mode of each drink's round", async () => {
    const rows = [{ id: "b1", event: { drink_mode: "cocktails" } }];
    const query = respond({ data: rows });
    await expect(getBeersByUser("u1")).resolves.toEqual(rows);
    expect(query.calls).toContainEqual([
      "select",
      "*, event:events!event_id(drink_mode)",
    ]);
  });

  it("getBeersByUser works on a server without drink modes", async () => {
    respond({ error: { code: "42703" } });
    const plain = respond({ data: [{ id: "b1" }] });
    await expect(getBeersByUser("u1")).resolves.toEqual([{ id: "b1" }]);
    expect(plain.calls).toContainEqual(["select", "*"]);
    respond({ error: { code: "42703" } });
    respond({ error: denied });
    await expect(getBeersByUser("u1")).rejects.toBe(denied);
  });

  it("sorts pages by the same columns the cursor compares", async () => {
    const query = respond({ data: [] });
    await getBeers("e1", { limit: 2, cursor: "t1", cursorId: "b2" });
    expect(query.calls.filter(([method]: any[]) => method === "order")).toEqual(
      [
        ["order", "created_at", { ascending: false }],
        ["order", "id", { ascending: false }],
      ],
    );
    expect(query.calls).toContainEqual([
      "or",
      "created_at.lt.t1,and(created_at.eq.t1,id.lt.b2)",
    ]);
  });

  it("lists members with zero beers when the beers table is missing", async () => {
    mockGetEventMembers.mockResolvedValueOnce([
      { user: { id: "u1", name: "Ann", is_admin: true } },
      { user: null },
    ]);
    respond({ error: missing });
    await expect(getBeerCountByEventMembers("e1")).resolves.toEqual([
      { userId: "u1", name: "Ann", count: 0, isAdmin: true },
    ]);
  });
});

describe("redeemBeerStamp", () => {
  const stamp = {
    id: "s1",
    user_id: "u1",
    event_id: "e1",
    consumed_at: null as string | null,
    expires_at: new Date(Date.now() + 60_000).toISOString(),
  };

  it("claims an open stamp, then logs one beer for its owner", async () => {
    respond({ data: stamp });
    const claim = respond({ data: stamp });
    mockAddBeer.mockResolvedValueOnce({
      beer: { id: "b1" },
      newBadges: ["hat_trick"],
    });
    await expect(redeemBeerStamp("s1", "bar")).resolves.toEqual({
      ok: true,
      reason: "redeemed",
      beer: { id: "b1" },
      newBadges: ["hat_trick"],
    });
    expect(claim.calls).toContainEqual(["is", "consumed_at", null]);
    expect(claim.calls).toContainEqual(["gt", "expires_at", expect.any(String)]);
    expect(mockAddBeer).toHaveBeenCalledWith("u1", "bar", "e1", "s1");
  });

  it("rolls back and refuses when addBeer returns no beer", async () => {
    respond({ data: stamp });
    respond({ data: stamp });
    const rollback = respond({});
    mockAddBeer.mockResolvedValueOnce({ beer: null, newBadges: [] });
    await expect(redeemBeerStamp("s1", "bar")).resolves.toEqual({
      ok: false,
      reason: "beer_not_created",
      beer: null,
      newBadges: [],
    });
    expect(rollback.calls).toContainEqual([
      "update",
      { consumed_at: null, consumed_by: null },
    ]);
  });

  it("does not call a beer new that was already saved", async () => {
    respond({ data: stamp });
    respond({ data: stamp });
    mockAddBeer.mockResolvedValueOnce({
      beer: { id: "s1" },
      newBadges: [],
      alreadySaved: true,
    });
    await expect(redeemBeerStamp("s1", "bar")).resolves.toMatchObject({
      ok: false,
      reason: "already_logged",
    });
    expect(mockFrom).toHaveBeenCalledTimes(2);
  });

  it.each([
    ["invalid_stamp", { data: null }],
    ["already_redeemed", { data: { ...stamp, consumed_at: "2026-01-01" } }],
    ["expired_stamp", { data: { ...stamp, expires_at: "2020-01-01" } }],
    ["stamps_unavailable", { error: missing }],
  ])("refuses with %s without claiming", async (reason, response) => {
    respond(response);
    await expect(redeemBeerStamp("s1", "bar")).resolves.toMatchObject({
      ok: false,
      reason,
    });
    expect(mockFrom).toHaveBeenCalledTimes(1);
    expect(mockAddBeer).not.toHaveBeenCalled();
  });

  it("loses the race against another device without logging a beer", async () => {
    respond({ data: stamp });
    respond({ error: { code: "PGRST116" } });
    await expect(redeemBeerStamp("s1", "bar")).resolves.toMatchObject({
      reason: "already_redeemed",
    });
    respond({ data: stamp });
    respond({ data: null });
    await expect(redeemBeerStamp("s1", "bar")).resolves.toMatchObject({
      reason: "already_redeemed",
    });
    expect(mockAddBeer).not.toHaveBeenCalled();
  });

  it("propagates lookup and claim errors", async () => {
    respond({ error: denied });
    await expect(redeemBeerStamp("s1", "bar")).rejects.toBe(denied);
    respond({ data: stamp });
    respond({ error: denied });
    await expect(redeemBeerStamp("s1", "bar")).rejects.toBe(denied);
  });

  it("reopens only its own claim when logging the beer fails", async () => {
    const failure = new Error("insert failed");
    respond({ data: stamp });
    respond({ data: stamp });
    const rollback = respond({});
    mockAddBeer.mockRejectedValueOnce(failure);
    await expect(redeemBeerStamp("s1", "bar")).rejects.toBe(failure);
    expect(rollback.calls).toEqual([
      ["update", { consumed_at: null, consumed_by: null }],
      ["eq", "id", "s1"],
      ["eq", "consumed_by", "bar"],
    ]);
    expect(reportError).not.toHaveBeenCalled();
  });

  describe("a stamp marked as redeemed without an answer", () => {
    const minutesAgo = (minutes: number) =>
      new Date(Date.now() - minutes * 60_000).toISOString();
    const marked = {
      ...stamp,
      consumed_by: "bar",
      consumed_at: minutesAgo(1),
    };

    it("logs the beer on the next scan when the marking got no answer", async () => {
      const lost = { message: "TypeError: Network request failed", code: "" };
      respond({ data: stamp });
      respond({ error: lost });
      await expect(redeemBeerStamp("s1", "bar")).rejects.toBe(lost);

      respond({ data: marked });
      const lookup = respond({ data: null });
      mockAddBeer.mockResolvedValueOnce({ beer: { id: "s1" }, newBadges: [] });
      await expect(redeemBeerStamp("s1", "bar")).resolves.toEqual({
        ok: true,
        reason: "redeemed",
        beer: { id: "s1" },
        newBadges: [],
      });
      expect(mockFrom).toHaveBeenLastCalledWith("beers");
      expect(lookup.calls).toContainEqual(["eq", "id", "s1"]);
      expect(mockAddBeer).toHaveBeenCalledTimes(1);
      expect(mockAddBeer).toHaveBeenCalledWith("u1", "bar", "e1", "s1");
    });

    it("finishes a stamp that has expired since it was marked", async () => {
      respond({ data: { ...marked, expires_at: minutesAgo(0.5) } });
      respond({ data: null });
      mockAddBeer.mockResolvedValueOnce({ beer: { id: "s1" }, newBadges: [] });
      await expect(redeemBeerStamp("s1", "bar")).resolves.toMatchObject({
        ok: true,
      });
    });

    it("does not log the beer again when it is already saved", async () => {
      respond({ data: marked });
      respond({ data: { id: "s1" } });
      await expect(redeemBeerStamp("s1", "bar")).resolves.toEqual({
        ok: false,
        reason: "already_logged",
        beer: null,
        newBadges: [],
      });
      expect(mockAddBeer).not.toHaveBeenCalled();
    });

    it("says the same when the beer was saved after the lookup", async () => {
      respond({ data: marked });
      respond({ data: null });
      mockAddBeer.mockResolvedValueOnce({
        beer: { id: "s1" },
        newBadges: [],
        alreadySaved: true,
      });
      await expect(redeemBeerStamp("s1", "bar")).resolves.toMatchObject({
        ok: false,
        reason: "already_logged",
      });
      expect(mockFrom).toHaveBeenCalledTimes(2);
    });

    it("does not guess when the lookup fails", async () => {
      respond({ data: marked });
      respond({ error: denied });
      await expect(redeemBeerStamp("s1", "bar")).rejects.toBe(denied);
      expect(mockFrom).toHaveBeenCalledTimes(2);
      expect(mockAddBeer).not.toHaveBeenCalled();
    });

    it("opens the stamp again when logging the beer fails once more", async () => {
      const failure = new Error("insert failed");
      respond({ data: marked });
      respond({ data: null });
      const rollback = respond({});
      mockAddBeer.mockRejectedValueOnce(failure);
      await expect(redeemBeerStamp("s1", "bar")).rejects.toBe(failure);
      expect(rollback.calls).toContainEqual([
        "update",
        { consumed_at: null, consumed_by: null },
      ]);
    });

    it("keeps the mark on an expired stamp, so it can still be finished", async () => {
      const failure = new Error("insert failed");
      respond({ data: { ...marked, expires_at: minutesAgo(0.5) } });
      respond({ data: null });
      const rollback = respond({});
      mockAddBeer.mockRejectedValueOnce(failure);
      await expect(redeemBeerStamp("s1", "bar")).rejects.toBe(failure);
      expect(rollback.calls).toEqual([]);
    });

    it.each([
      ["somebody else redeemed it", { consumed_by: "other" }],
      ["the 10 minutes are over", { consumed_at: minutesAgo(10) }],
    ])("stays redeemed when %s", async (_case, change) => {
      respond({ data: { ...marked, ...change } });
      await expect(redeemBeerStamp("s1", "bar")).resolves.toMatchObject({
        ok: false,
        reason: "already_redeemed",
      });
      expect(mockFrom).toHaveBeenCalledTimes(1);
      expect(mockAddBeer).not.toHaveBeenCalled();
    });
  });

  it("reports a failed rollback but keeps the original error", async () => {
    const failure = new Error("insert failed");
    mockAddBeer.mockRejectedValue(failure);
    respond({ data: stamp });
    respond({ data: stamp });
    respond({ error: denied });
    await expect(redeemBeerStamp("s1", "bar")).rejects.toBe(failure);
    respond({ data: stamp });
    respond({ data: stamp });
    mockFrom.mockImplementationOnce(() => {
      throw new Error("offline");
    });
    await expect(redeemBeerStamp("s1", "bar")).rejects.toBe(failure);
    expect(
      (reportError as jest.Mock).mock.calls.map((c) => c[1].metadata.cause),
    ).toEqual(["denied", "offline"]);
  });
});
