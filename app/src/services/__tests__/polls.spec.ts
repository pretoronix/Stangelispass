import {
  createEventPoll,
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
});
