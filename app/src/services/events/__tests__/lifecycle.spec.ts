const mockReportError = jest.fn();

const mockCreateLeaderEventSnapshot = jest.fn(async (...args: any[]) => null);

const mockEventsSelect = jest.fn();
const mockEventsInsert = jest.fn();
const mockEventsUpdate = jest.fn();

const mockWallInsert = jest.fn();
const mockRpc = jest.fn();
let mockUiOnly = false;

jest.mock("@/config/payments", () => ({ isPaymentsUiOnly: () => mockUiOnly }));

jest.mock("@/utils/logger", () => ({
  reportError: (...args: any[]) => mockReportError(...args),
}));

jest.mock("../../client", () => {
  const supabase = {
    from: jest.fn((table: string) => {
      if (table === "events") {
        return {
          select: (...args: any[]) => {
            mockEventsSelect(...args);
            return Promise.resolve({ count: 0, error: null });
          },
          insert: (...args: any[]) => {
            mockEventsInsert(...args);
            return {
              select: () => ({
                single: async () => ({
                  data: { id: "e1", name: "Round", pass_type: "free" },
                  error: null,
                }),
              }),
            };
          },
          update: (...args: any[]) => {
            mockEventsUpdate(...args);
            return { eq: async () => ({ error: null }) };
          },
        };
      }

      if (table === "beers") {
        return {
          select: () => ({
            eq: async () => ({
              data: [
                { user_id: "u1" },
                { user_id: "u2" },
                { user_id: "u2" },
                { user_id: "u2" },
              ],
              error: null,
            }),
          }),
        };
      }

      if (table === "wall_of_fame") {
        return {
          insert: (...args: any[]) => (
            mockWallInsert(...args),
            Promise.resolve({ error: null })
          ),
        };
      }

      return {};
    }),
  };
  return { supabase: { ...supabase, rpc: (...args: any[]) => mockRpc(...args) } };
});

jest.mock("../leaderSnapshots", () => ({
  createLeaderEventSnapshot: (...args: any[]) =>
    mockCreateLeaderEventSnapshot(...args),
}));

describe("services/events/lifecycle", () => {
  beforeEach(() => {
    jest.resetModules();
    jest.clearAllMocks();
    mockUiOnly = false;
    mockRpc.mockReset();
  });

  describe("startEventInSupabase", () => {
    const input = { name: "Round", userId: "u1", passType: "week", requestId: "r1" };
    const start = (overrides = {}) =>
      require("../lifecycle").startEventInSupabase({ ...input, ...overrides });

    it("starts the round with one server call and returns the event", async () => {
      const event = { id: "e1", name: "Round" };
      mockRpc.mockResolvedValue({ data: { ok: true, created: true, event }, error: null });
      await expect(start({ beerPrice: 7 })).resolves.toEqual(event);
      expect(mockRpc.mock.calls).toEqual([
        [
          "start_round",
          {
            p_user_id: "u1",
            p_name: "Round",
            p_pass_type: "week",
            p_request_id: "r1",
            p_beer_price: 7,
          },
        ],
      ]);
      expect(mockEventsInsert).not.toHaveBeenCalled();
    });

    it.each([
      ["no_credits", "NO_EVENT_CREDITS"],
      ["request_used", "This round was already closed"],
      ["invalid_event_template", "This event template is not available"],
      ["invalid_drink_mode", "This drink profile is not available"],
      ["invalid_accent_theme", "This event theme is not available"],
      ["something_new", "Round start rejected"],
    ])("maps the rejection %s", async (reason, message) => {
      mockRpc.mockResolvedValue({ data: { ok: false, reason }, error: null });
      await expect(start()).rejects.toMatchObject({ message, startRejection: reason });
    });

    it("passes JGA template, drink mode, and accent theme when customized", async () => {
      const event = {
        id: "e2",
        name: "Bachelorette Party",
        event_template: "bride",
        drink_mode: "prosecco",
        accent_theme: "rose_gold",
      };
      mockRpc.mockResolvedValueOnce({
        data: { ok: true, created: true, event },
        error: null,
      });

      await expect(
        start({
          name: "Bachelorette Party",
          beerPrice: 8,
          eventTemplate: "bride",
          drinkMode: "prosecco",
          accentTheme: "rose_gold",
        }),
      ).resolves.toEqual(event);

      expect(mockRpc.mock.calls).toEqual([
        [
          "start_round",
          {
            p_user_id: "u1",
            p_name: "Bachelorette Party",
            p_pass_type: "week",
            p_request_id: "r1",
            p_beer_price: 8,
            p_event_template: "bride",
            p_drink_mode: "prosecco",
            p_accent_theme: "rose_gold",
          },
        ],
      ]);
    });

    it("falls back to 5-param start_round when server lacks migration 20261225000300", async () => {
      const legacyEvent = { id: "e3", name: "Wedding Bash" };
      mockRpc
        .mockResolvedValueOnce({ data: null, error: { code: "PGRST202" } })
        .mockResolvedValueOnce({
          data: { ok: true, created: true, event: legacyEvent },
          error: null,
        });

      await expect(
        start({
          name: "Wedding Bash",
          beerPrice: 6,
          eventTemplate: "couple",
          drinkMode: "all_drinks",
          accentTheme: "midnight_gold",
        }),
      ).resolves.toEqual({
        ...legacyEvent,
        event_template: "couple",
        drink_mode: "all_drinks",
        accent_theme: "midnight_gold",
      });

      expect(mockRpc).toHaveBeenCalledTimes(2);
      expect(mockRpc.mock.calls[1]).toEqual([
        "start_round",
        {
          p_user_id: "u1",
          p_name: "Wedding Bash",
          p_pass_type: "week",
          p_request_id: "r1",
          p_beer_price: 6,
        },
      ]);
    });

    it("reports unavailable if both 8-param and 5-param start_round fail with 42883", async () => {
      mockRpc
        .mockResolvedValueOnce({ data: null, error: { code: "42883" } })
        .mockResolvedValueOnce({ data: null, error: { code: "42883" } });

      await expect(
        start({
          eventTemplate: "groom",
          accentTheme: "midnight_gold",
        }),
      ).rejects.toMatchObject({ startRejection: "unavailable" });
      expect(mockRpc).toHaveBeenCalledTimes(2);
    });

    it("rejects an objectionable name without a server call", async () => {
      await expect(start({ name: "fuck night" })).rejects.toThrow();
      expect(mockRpc).not.toHaveBeenCalled();
    });

    it("a server without start_round is a clear error, not an unsafe start", async () => {
      mockRpc.mockResolvedValue({ data: null, error: { code: "PGRST202" } });
      await expect(start()).rejects.toMatchObject({ startRejection: "unavailable" });
      expect(mockRpc).toHaveBeenCalledTimes(1);
      expect(mockEventsInsert).not.toHaveBeenCalled();
    });

    it("passes on other server errors and an empty answer", async () => {
      const error = { code: "42501", message: "denied" };
      mockRpc.mockResolvedValueOnce({ data: null, error });
      await expect(start()).rejects.toBe(error);
      mockRpc.mockResolvedValueOnce({ data: null, error: null });
      await expect(start()).rejects.toThrow("Supabase returned no data");
    });

    it("creates distinct UUIDs as request ids", () => {
      const { createStartRequestId } = require("../lifecycle");
      const ids = Array.from({ length: 100 }, () => createStartRequestId());
      expect(new Set(ids).size).toBe(100);
      ids.forEach((id) =>
        expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-8[0-9a-f]{3}-[0-9a-f]{12}$/),
      );
    });
  });

  it("never inserts a round itself, also not in the ui_only preview", async () => {
    mockUiOnly = true;
    const event = { id: "e1", name: "Round" };
    mockRpc.mockResolvedValue({ data: { ok: true, created: true, event }, error: null });
    const { startEventInSupabase } = require("../lifecycle");
    await expect(
      startEventInSupabase({ name: "Round", userId: "u1", passType: "day" }),
    ).resolves.toEqual(event);
    expect(mockRpc).toHaveBeenCalledWith("start_round", expect.any(Object));
    expect(mockEventsInsert).not.toHaveBeenCalled();
  });

  it("startEventInSupabase rejects objectionable event names", async () => {
    const { startEventInSupabase } = require("../lifecycle");

    await expect(
      startEventInSupabase({
        name: "fuck night",
        userId: "u1",
        passType: "free",
      }),
    ).rejects.toThrow();

    expect(mockEventsInsert).not.toHaveBeenCalled();
  });

  it("closeEventInSupabase inserts wall_of_fame, tolerates snapshot errors, and updates event", async () => {
    mockCreateLeaderEventSnapshot.mockRejectedValueOnce(new Error("snap"));

    const { closeEventInSupabase } = require("../lifecycle");
    await closeEventInSupabase({ id: "e1" });

    expect(mockWallInsert).toHaveBeenCalledWith(
      expect.objectContaining({
        event_id: "e1",
        winner_id: "u2",
        total_stängeli: 3,
      }),
    );
    expect(mockReportError).toHaveBeenCalledWith(
      expect.any(Error),
      expect.objectContaining({ action: "leader_snapshot" }),
    );
    expect(mockEventsUpdate).toHaveBeenCalled();
  });

  it("closeEventInSupabase skips duplicate wall_of_fame error and reports other errors", async () => {
    const { supabase } = require("../../client");
    const baseImpl = (supabase.from as jest.Mock).getMockImplementation();

    (supabase.from as jest.Mock).mockImplementation((table: string) => {
      if (table === "wall_of_fame") {
        return {
          insert: async () => ({ error: { code: "23505" } }),
        };
      }
      return baseImpl?.(table);
    });

    const { closeEventInSupabase } = require("../lifecycle");
    await closeEventInSupabase({ id: "e1" });
    expect(mockReportError).not.toHaveBeenCalled();

    const dbError = { code: "500", message: "boom" };
    (supabase.from as jest.Mock).mockImplementation((table: string) => {
      if (table === "wall_of_fame") {
        return {
          insert: async () => ({ error: dbError }),
        };
      }
      return baseImpl?.(table);
    });

    await closeEventInSupabase({ id: "e1" });
    expect(mockReportError).toHaveBeenCalledWith(
      dbError,
      expect.objectContaining({ action: "wall_of_fame_insert" }),
    );
  });

  it("closeEventInSupabase paginates beer queries and breaks ties deterministically", async () => {
    const { supabase } = require("../../client");
    const page1 = Array.from({ length: 1000 }, (_, i) => ({
      user_id: i < 500 ? "u_z" : "u_a",
      created_at:
        i === 499
          ? "2026-12-20T22:00:00Z"
          : i === 999
            ? "2026-12-20T21:00:00Z"
            : "2026-12-20T20:00:00Z",
    }));
    const page2 = [
      { user_id: "u_tie1", created_at: "2026-12-20T21:00:00Z" },
    ];
    const range = jest
      .fn()
      .mockResolvedValueOnce({ data: page1, error: null })
      .mockResolvedValueOnce({ data: page2, error: null });

    const baseImpl = (supabase.from as jest.Mock).getMockImplementation();
    (supabase.from as jest.Mock).mockImplementation((table: string) => {
      if (table === "beers") {
        return {
          select: () => ({
            eq: () => ({
              order: () => ({
                order: () => ({ range }),
              }),
            }),
          }),
        };
      }
      return baseImpl?.(table);
    });

    const { closeEventInSupabase } = require("../lifecycle");
    await closeEventInSupabase({ id: "e1" });

    expect(range).toHaveBeenNthCalledWith(1, 0, 999);
    expect(range).toHaveBeenNthCalledWith(2, 1000, 1999);
    // u_a and u_z both have 500 beers; u_a finished earlier (21:00 vs 22:00).
    expect(mockWallInsert).toHaveBeenCalledWith({
      event_id: "e1",
      winner_id: "u_a",
      total_stängeli: 500,
    });
  });
});
