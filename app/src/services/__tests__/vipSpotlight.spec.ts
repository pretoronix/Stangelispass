import { addVipQuote, setEventVip } from "@/services/vipSpotlight";

jest.mock("@/services/client", () => ({
  isSupabaseConfigured: true,
  supabase: {
    rpc: jest.fn(async (name: string, params: any) => {
      if (name === "add_event_vip_quote") {
        return {
          data: {
            id: "q1",
            event_id: params.p_event_id,
            author_id: params.p_author_id,
            quote: params.p_quote,
            created_at: "2026-12-20T09:00:00Z",
          },
          error: null,
        };
      }
      return { data: null, error: null };
    }),
    from: jest.fn(),
  },
}));

describe("services/vipSpotlight", () => {
  it("sets a VIP spotlight via RPC", async () => {
    const res = await setEventVip({
      eventId: "e1",
      callerId: "u1",
      vipUserId: "u2",
      vipTitle: "Groom",
    });
    expect(res.success).toBe(true);
  });

  it("rejects empty quotes", async () => {
    const res = await addVipQuote({
      eventId: "e1",
      authorId: "u1",
      quote: "   ",
    });
    expect(res.quote).toBeNull();
    expect(res.error).toMatch(/1 to 240/);
  });

  it("saves valid quotes via RPC", async () => {
    const res = await addVipQuote({
      eventId: "e1",
      authorId: "u1",
      quote: "Best night of the year!",
    });
    expect(res.error).toBeUndefined();
    expect(res.quote?.quote).toBe("Best night of the year!");
  });
});
