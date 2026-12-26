import {
  POLL_PRESETS,
  createEventPoll,
  getEventPolls,
  getPollPresets,
  tallyPollVotes,
  type EventPoll,
} from "@/services/polls";
import { NotificationTemplates } from "@/services/notificationTemplates";

jest.mock("@/services/client", () => ({
  isSupabaseConfigured: true,
  supabase: {
    rpc: jest.fn(async (name: string, params: any) => {
      if (name === "create_event_poll") {
        return {
          data: {
            id: "poll-1",
            event_id: params.p_event_id,
            created_by: params.p_created_by,
            question: params.p_question,
            options: params.p_options,
            is_closed: false,
            created_at: "2026-12-20T09:00:00Z",
            closed_at: null,
          },
          error: null,
        };
      }
      return { data: null, error: null };
    }),
    from: jest.fn(),
  },
}));

describe("services/polls", () => {
  it("returns template-specific poll presets and keeps POLL_PRESETS backward compatible", () => {
    expect(POLL_PRESETS.length).toBeGreaterThanOrEqual(2);
    expect(getPollPresets("classic")).toEqual(getPollPresets(null));
    expect(getPollPresets("groom").map((p) => p.question)).toContain(
      "Next Groom challenge?",
    );
    expect(getPollPresets("bride").map((p) => p.question)).toContain(
      "Next Bride challenge?",
    );
    expect(getPollPresets("couple").map((p) => p.question)).toContain(
      "Team Bride vs. Team Groom?",
    );
  });

  it("tallies votes and identifies current user's vote", () => {
    const poll: Pick<EventPoll, "options" | "votes"> = {
      options: ["Kebab", "Pizza", "Burgers"],
      votes: [
        { poll_id: "p1", user_id: "u1", option_index: 0, created_at: "" },
        { poll_id: "p1", user_id: "u2", option_index: 1, created_at: "" },
        { poll_id: "p1", user_id: "u3", option_index: 0, created_at: "" },
      ],
    };

    const result = tallyPollVotes(poll, "u2");
    expect(result.counts).toEqual([2, 1, 0]);
    expect(result.total).toBe(3);
    expect(result.myVoteIndex).toBe(1);
  });

  it("rejects poll with fewer than 2 options", async () => {
    const res = await createEventPoll({
      eventId: "e1",
      createdBy: "u1",
      question: "Next bar?",
      options: ["Only one"],
    });
    expect(res.poll).toBeNull();
    expect(res.error).toMatch(/2 and 6/);
  });

  it("creates a valid poll via RPC", async () => {
    const res = await createEventPoll({
      eventId: "e1",
      createdBy: "u1",
      question: "Next bar?",
      options: ["Stay here", "Rooftop"],
    });
    expect(res.error).toBeUndefined();
    expect(res.poll?.question).toBe("Next bar?");
    expect(res.poll?.options).toEqual(["Stay here", "Rooftop"]);
  });

  it("formats neutral eventPoll notification template", () => {
    const tpl = NotificationTemplates.eventPoll(
      "Kebab vs. pizza?",
      "Patrick",
      "e1",
      "p1",
    );
    expect(tpl.title).toContain("Patrick");
    expect(tpl.body).toBe("Kebab vs. pizza?");
    expect(tpl.data?.type).toBe("event_poll");
  });

  it("paginates event_poll_votes across 1000-row pages", async () => {
    const { supabase } = require("@/services/client");
    const page1 = Array.from({ length: 1000 }, (_, i) => ({
      poll_id: "p1",
      user_id: `u-${i}`,
      option_index: 0,
      created_at: "",
    }));
    const page2 = [
      { poll_id: "p1", user_id: "u-1000", option_index: 1, created_at: "" },
    ];
    const range = jest
      .fn()
      .mockResolvedValueOnce({ data: page1, error: null })
      .mockResolvedValueOnce({ data: page2, error: null });

    (supabase.from as jest.Mock).mockImplementation((table: string) => {
      if (table === "event_polls") {
        return {
          select: () => ({
            eq: () => ({
              order: async () => ({
                data: [
                  {
                    id: "p1",
                    event_id: "e1",
                    created_by: "u1",
                    question: "Food?",
                    options: ["A", "B"],
                    is_closed: false,
                    created_at: "",
                    closed_at: null,
                  },
                ],
                error: null,
              }),
            }),
          }),
        };
      }
      return {
        select: () => ({
          in: () => ({
            order: () => ({
              order: () => ({ range }),
            }),
          }),
        }),
      };
    });

    const polls = await getEventPolls("e1");
    expect(range).toHaveBeenNthCalledWith(1, 0, 999);
    expect(range).toHaveBeenNthCalledWith(2, 1000, 1999);
    expect(polls[0]?.votes).toHaveLength(1001);
  });

  describe("getEventPolls: errors", () => {
    const { supabase } = require("@/services/client");
    const { reportError } = require("@/utils/logger");
    const denied = { code: "42501", message: "denied" };
    const pollsResult = (result: any) => ({
      select: () => ({ eq: () => ({ order: async () => result }) }),
    });
    beforeEach(() => reportError.mockClear());

    it("reports a failed load and passes the error on", async () => {
      supabase.from.mockImplementation(() =>
        pollsResult({ data: null, error: denied }),
      );
      await expect(getEventPolls("e1")).rejects.toBe(denied);
      expect(reportError).toHaveBeenCalledTimes(1);
      expect(reportError).toHaveBeenCalledWith(
        denied,
        expect.objectContaining({ action: "get_event_polls" }),
      );
    });

    it("fails when only the votes cannot be loaded", async () => {
      supabase.from.mockImplementation((table: string) =>
        table === "event_polls"
          ? pollsResult({ data: [{ id: "p1", options: [] }], error: null })
          : {
              select: () => ({
                in: async () => ({ data: null, error: denied }),
              }),
            },
      );
      await expect(getEventPolls("e1")).rejects.toBe(denied);
    });

    it("returns [] when the table is missing", async () => {
      supabase.from.mockImplementation(() =>
        pollsResult({ data: null, error: { code: "PGRST205" } }),
      );
      await expect(getEventPolls("e1")).resolves.toEqual([]);
      expect(reportError).not.toHaveBeenCalled();
    });
  });
});
