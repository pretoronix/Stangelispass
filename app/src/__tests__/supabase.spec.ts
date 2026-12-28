import {
  supabase,
  getUsers,
  addBeer,
  removeBeer,
  getBeers,
  getBeerCountByUser,
  createBeerStamp,
  joinEvent,
  getPermissionsForRole,
  getEventGameStats,
  getEventLeaderState,
} from "../services/supabase";

describe("Supabase Service Helpers", () => {
  const mockFrom = jest.spyOn(supabase, "from");

  beforeEach(() => {
    jest.clearAllMocks();
    mockFrom.mockReset();
  });

  test("getUsers fetches and orders users", async () => {
    const mockData = [{ id: "1", name: "Alice" }];
    const order = jest.fn().mockResolvedValue({ data: mockData, error: null });
    const select = jest.fn().mockReturnValue({ order });

    mockFrom.mockReturnValue({ select } as any);

    const result = await getUsers();
    expect(result).toEqual(mockData);
    expect(supabase.from).toHaveBeenCalledWith("users");
  });

  test("addBeer inserts a new beer record and diffs server-awarded badges", async () => {
    const mockBeer = { id: "beer1", user_id: "u1" };

    const achievementsBeforeSelect = jest.fn().mockReturnValue({
      eq: jest
        .fn()
        .mockResolvedValue({
          data: [{ badge_type: "early_bird" }],
          error: null,
        }),
    });

    const insert = jest.fn().mockReturnValue({
      select: jest.fn().mockReturnValue({
        single: jest.fn().mockResolvedValue({ data: mockBeer, error: null }),
      }),
    });

    const achievementsAfterSelect = jest.fn().mockReturnValue({
      eq: jest.fn().mockResolvedValue({
        data: [{ badge_type: "early_bird" }, { badge_type: "hat_trick" }],
        error: null,
      }),
    });

    mockFrom
      .mockReturnValueOnce({ select: achievementsBeforeSelect } as any)
      .mockReturnValueOnce({ insert } as any)
      .mockReturnValueOnce({ select: achievementsAfterSelect } as any);

    const result = await addBeer("u1", "admin1", "event1");
    expect(result).toEqual({ beer: mockBeer, newBadges: ["hat_trick"] });
    expect(supabase.from).toHaveBeenCalledWith("beers");
    expect(supabase.from).toHaveBeenCalledWith("achievements");
  });

  test("addBeer requires event id", async () => {
    await expect(addBeer("u1", "admin1", "" as any)).rejects.toThrow(
      "eventId is required",
    );
  });

  describe("removeBeer", () => {
    const stillThere = jest.fn();
    const mockDeletion = (result: { data: any; error: any }) => {
      const select = jest.fn().mockResolvedValue(result);
      const eq = jest.fn().mockReturnValue({ select });
      mockFrom.mockReturnValue({
        delete: jest.fn().mockReturnValue({ eq }),
        select: () => ({ eq: () => ({ maybeSingle: stillThere }) }),
      } as any);
      return eq;
    };

    test("deletes a record by id", async () => {
      const eq = mockDeletion({ data: [{ id: "beer1" }], error: null });
      await expect(removeBeer("beer1")).resolves.toBeUndefined();
      expect(supabase.from).toHaveBeenCalledWith("beers");
      expect(eq).toHaveBeenCalledWith("id", "beer1");
      expect(stillThere).not.toHaveBeenCalled();
    });

    test("fails when the server kept the beer without an error", async () => {
      mockDeletion({ data: [], error: null });
      stillThere.mockResolvedValue({ data: { id: "beer1" }, error: null });
      await expect(removeBeer("beer1")).rejects.toMatchObject({
        code: "42501",
      });
    });

    test("counts a beer that is already gone as removed", async () => {
      mockDeletion({ data: [], error: null });
      stillThere.mockResolvedValue({ data: null, error: null });
      await expect(removeBeer("beer1")).resolves.toBeUndefined();
    });

    test("fails when it cannot tell whether the beer is gone", async () => {
      mockDeletion({ data: [], error: null });
      stillThere.mockResolvedValue({ data: null, error: new Error("offline") });
      await expect(removeBeer("beer1")).rejects.toThrow("offline");
    });

    test("passes on errors of the server", async () => {
      mockDeletion({ data: null, error: new Error("boom") });
      await expect(removeBeer("beer1")).rejects.toThrow("boom");
    });
  });

  test("getBeers filters by event id when provided", async () => {
    const eventRows = [{ id: "b1", event_id: "e1" }];
    const eq = jest.fn().mockResolvedValue({ data: eventRows, error: null });
    const order = jest.fn();
    order.mockReturnValue({ order, eq });
    const select = jest.fn().mockReturnValue({ order });

    mockFrom.mockReturnValue({ select } as any);

    const result = await getBeers("e1");
    expect(result).toEqual(eventRows);
    expect(eq).toHaveBeenCalledWith("event_id", "e1");
  });

  test("createBeerStamp falls back to legacy mode when table is missing", async () => {
    const single = jest
      .fn()
      .mockResolvedValue({ data: null, error: { code: "PGRST205" } });
    const select = jest.fn().mockReturnValue({ single });
    const insert = jest.fn().mockReturnValue({ select });
    mockFrom.mockReturnValue({ insert } as any);

    const result = await createBeerStamp("u1", "e1", "admin1");

    expect(result).toEqual({ stamp: null, fallbackLegacy: true });
    expect(supabase.from).toHaveBeenCalledWith("beer_stamps");
  });

  test("getBeerCountByUser returns zero counts when beers table is missing", async () => {
    const users = [{ id: "u1", name: "Alice", is_admin: false }];
    const usersSelect = jest
      .fn()
      .mockResolvedValue({ data: users, error: null });
    const beersEq = jest
      .fn()
      .mockResolvedValue({ data: null, error: { code: "PGRST205" } });
    const beersSelect = jest.fn().mockReturnValue({ eq: beersEq });

    mockFrom
      .mockReturnValueOnce({ select: usersSelect } as any)
      .mockReturnValueOnce({ select: beersSelect } as any);

    const result = await getBeerCountByUser("event1");
    expect(result).toEqual([
      { userId: "u1", name: "Alice", count: 0, isAdmin: false },
    ]);
    expect(beersEq).toHaveBeenCalledWith("event_id", "event1");
  });

  test("joinEvent falls back gracefully when event_memberships table is missing", async () => {
    const upsert = jest
      .fn()
      .mockResolvedValue({ data: null, error: { code: "PGRST205" } });
    mockFrom.mockReturnValue({ upsert } as any);

    const result = await joinEvent("event1", "user1", "admin1");

    expect(result).toEqual({ ok: true, fallbackLegacy: true });
    expect(supabase.from).toHaveBeenCalledWith("event_memberships");
  });

  test("getPermissionsForRole keeps admin rights even with restrictive event role", () => {
    const perms = getPermissionsForRole("member", true);

    expect(perms.canManageEvent).toBe(true);
    expect(perms.canManageMembers).toBe(true);
    expect(perms.canManageLogs).toBe(true);
    expect(perms.canInvite).toBe(true);
  });

  test("getEventGameStats returns missingTable when table is unavailable", async () => {
    const orderFinal = jest
      .fn()
      .mockResolvedValue({ data: null, error: { code: "PGRST205" } });
    const order = jest.fn().mockReturnValue({ order: orderFinal });
    const eq = jest.fn().mockReturnValue({ order });
    const select = jest.fn().mockReturnValue({ eq });

    mockFrom.mockReturnValue({ select } as any);

    const result = await getEventGameStats("event-1");
    expect(result.missingTable).toBe(true);
    expect(result.stats).toEqual([]);
    expect(supabase.from).toHaveBeenCalledWith("event_game_stats");
  });

  test("getEventLeaderState returns missingTable when table is unavailable", async () => {
    const maybeSingle = jest
      .fn()
      .mockResolvedValue({ data: null, error: { code: "PGRST205" } });
    const eq = jest.fn().mockReturnValue({ maybeSingle });
    const select = jest.fn().mockReturnValue({ eq });

    mockFrom.mockReturnValue({ select } as any);

    const result = await getEventLeaderState("event-1");
    expect(result.missingTable).toBe(true);
    expect(result.leader).toBeNull();
    expect(supabase.from).toHaveBeenCalledWith("event_leader_state");
  });
});
