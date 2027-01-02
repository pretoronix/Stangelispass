const mockReportError = jest.fn();

const mockCreateLeaderEventSnapshot = jest.fn(async (...args: any[]) => null);

const mockEventsSelect = jest.fn();
const mockEventsInsert = jest.fn();
const mockEventsUpdate = jest.fn();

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

  it("extends a round and tells whether the server did it", async () => {
    const { extendRoundInSupabase } = require("../lifecycle");
    mockRpc.mockResolvedValueOnce({ data: { ok: true }, error: null });
    await expect(extendRoundInSupabase("e1")).resolves.toBe(true);
    expect(mockRpc).toHaveBeenCalledWith("extend_round", { p_event_id: "e1" });
    mockRpc.mockResolvedValueOnce({
      data: { ok: false, reason: "not_extendable" },
      error: null,
    });
    await expect(extendRoundInSupabase("e1")).resolves.toBe(false);
    const error = { code: "PGRST202", message: "no such function" };
    mockRpc.mockResolvedValueOnce({ data: null, error });
    await expect(extendRoundInSupabase("e1")).rejects.toBe(error);
  });

  describe("closeEventInSupabase", () => {
    const close = () =>
      require("../lifecycle").closeEventInSupabase({ id: "e1" });

    it("lets the server crown the champion and close in one call", async () => {
      const order: string[] = [];
      mockCreateLeaderEventSnapshot.mockImplementationOnce(async () => {
        order.push("snapshot");
        return null;
      });
      mockRpc.mockImplementationOnce(async () => {
        order.push("close");
        return { data: { ok: true, closed: true }, error: null };
      });

      await expect(close()).resolves.toBeUndefined();

      expect(mockRpc.mock.calls).toEqual([
        ["close_round", { p_event_id: "e1" }],
      ]);
      expect(order).toEqual(["snapshot", "close"]);
      const { supabase } = require("../../client");
      expect(supabase.from).not.toHaveBeenCalled();
    });

    it("still closes when the leader snapshot fails", async () => {
      mockCreateLeaderEventSnapshot.mockRejectedValueOnce(new Error("snap"));
      mockRpc.mockResolvedValueOnce({
        data: { ok: true, closed: true },
        error: null,
      });

      await close();

      expect(mockReportError).toHaveBeenCalledWith(
        expect.any(Error),
        expect.objectContaining({ action: "leader_snapshot" }),
      );
      expect(mockRpc).toHaveBeenCalledTimes(1);
    });

    it("accepts a round that was already closed", async () => {
      mockRpc.mockResolvedValueOnce({
        data: { ok: true, closed: false },
        error: null,
      });
      await expect(close()).resolves.toBeUndefined();
    });

    it.each([
      ["a refusal", { code: "42501", message: "denied" }],
      ["a lost connection", { code: "", message: "Network request failed" }],
      ["a missing function", { code: "PGRST202", message: "no function" }],
    ])("throws on %s", async (_case, error) => {
      mockRpc.mockResolvedValueOnce({ data: null, error });
      await expect(close()).rejects.toBe(error);
    });

    it("throws when the server does not confirm the close", async () => {
      mockRpc.mockResolvedValueOnce({ data: null, error: null });
      await expect(close()).rejects.toThrow("not closed");
    });
  });
});
