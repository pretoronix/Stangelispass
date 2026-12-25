import {
  VIP_TITLE_PRESETS,
  addVipQuote,
  setEventVip,
} from "@/services/vipSpotlight";
import { supabase } from "@/services/client";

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
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("exposes all 7 inclusive VIP title presets", () => {
    expect(VIP_TITLE_PRESETS).toEqual([
      "Bride",
      "Groom",
      "Bride & Groom",
      "Maid of Honor",
      "Best Man",
      "Birthday VIP",
      "Legend",
    ]);
  });

  it("sets a VIP spotlight via RPC", async () => {
    const res = await setEventVip({
      eventId: "e1",
      callerId: "u1",
      vipUserId: "u2",
      vipTitle: "Bride",
    });
    expect(res.success).toBe(true);
    expect(supabase.rpc).toHaveBeenCalledWith("set_event_vip", {
      p_event_id: "e1",
      p_caller_id: "u1",
      p_vip_user_id: "u2",
      p_vip_title: "Bride",
    });
  });

  it("falls back to gender-neutral 'VIP' when vipTitle is omitted or blank", async () => {
    await setEventVip({
      eventId: "e1",
      callerId: "u1",
      vipUserId: "u2",
    });
    expect(supabase.rpc).toHaveBeenLastCalledWith("set_event_vip", {
      p_event_id: "e1",
      p_caller_id: "u1",
      p_vip_user_id: "u2",
      p_vip_title: "VIP",
    });

    await setEventVip({
      eventId: "e1",
      callerId: "u1",
      vipUserId: "u2",
      vipTitle: "   ",
    });
    expect(supabase.rpc).toHaveBeenLastCalledWith("set_event_vip", {
      p_event_id: "e1",
      p_caller_id: "u1",
      p_vip_user_id: "u2",
      p_vip_title: "VIP",
    });
  });

  it("clears vip title when removing VIP", async () => {
    await setEventVip({
      eventId: "e1",
      callerId: "u1",
      vipUserId: null,
      vipTitle: "Bride",
    });
    expect(supabase.rpc).toHaveBeenLastCalledWith("set_event_vip", {
      p_event_id: "e1",
      p_caller_id: "u1",
      p_vip_user_id: null,
      p_vip_title: null,
    });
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
