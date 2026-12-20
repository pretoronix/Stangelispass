import {
  createPromoCode,
  listPromoCodes,
  redeemPromoCode,
} from "@/services/promoCodes";

/**
 * Seit Migration 20261219000100_rls_hardening.sql ist die Tabelle `promo_codes` für den
 * Anon-Key gesperrt — der Code-Bestand war vorher über den im Bundle liegenden
 * Schlüssel vollständig auslesbar. Der Service spricht deshalb ausschliesslich
 * SECURITY-DEFINER-RPCs an. Getestet wird entsprechend der RPC-Vertrag:
 * Name, Parameter und die Auswertung der zurückgegebenen JSON-Antwort.
 */
const mockRpc = jest.fn();

jest.mock("@/services/client", () => ({
  supabase: {
    rpc: (...args: any[]) => mockRpc(...args),
  },
}));

beforeEach(() => {
  mockRpc.mockReset();
});

describe("services/promoCodes", () => {
  describe("listPromoCodes", () => {
    test("returns the caller's own codes", async () => {
      const rows = [{ id: "p1", code: "ABC", type: "lifetime" }];
      mockRpc.mockResolvedValueOnce({ data: rows, error: null });

      await expect(listPromoCodes("admin-1")).resolves.toEqual(rows);
      expect(mockRpc).toHaveBeenCalledWith("list_promo_codes", {
        p_created_by: "admin-1",
      });
    });

    test("returns [] without hitting the database when no user is given", async () => {
      await expect(listPromoCodes(null)).resolves.toEqual([]);
      expect(mockRpc).not.toHaveBeenCalled();
    });

    test("returns [] when the function is missing", async () => {
      mockRpc.mockResolvedValueOnce({ data: null, error: { code: "PGRST202" } });

      await expect(listPromoCodes("admin-1")).resolves.toEqual([]);
    });

    test("rethrows unexpected errors", async () => {
      mockRpc.mockResolvedValueOnce({ data: null, error: { code: "12345" } });

      await expect(listPromoCodes("admin-1")).rejects.toBeTruthy();
    });
  });

  describe("createPromoCode", () => {
    test("creates a code through the RPC and returns the created row", async () => {
      const created = { id: "p2", code: "NEW", type: "event_day", credits: 1 };
      mockRpc.mockResolvedValueOnce({ data: created, error: null });

      const result = await createPromoCode("event_day", "admin-1", 1);

      expect(result).toEqual(created);
      expect(mockRpc).toHaveBeenCalledWith("create_promo_code", {
        p_type: "event_day",
        p_created_by: "admin-1",
        p_credits: 1,
      });
    });

    test("returns null when no creator is given", async () => {
      await expect(createPromoCode("lifetime")).resolves.toBeNull();
      expect(mockRpc).not.toHaveBeenCalled();
    });

    test("returns null when the function is missing", async () => {
      mockRpc.mockResolvedValueOnce({ data: null, error: { code: "PGRST202" } });

      await expect(createPromoCode("lifetime", "admin-1")).resolves.toBeNull();
    });
  });

  describe("redeemPromoCode", () => {
    test("rejects an unknown code", async () => {
      mockRpc.mockResolvedValueOnce({
        data: { ok: false, reason: "invalid" },
        error: null,
      });

      const res = await redeemPromoCode("NOPE", "user-1");
      expect(res).toEqual({ ok: false, reason: "invalid" });
      expect(mockRpc).toHaveBeenCalledWith("redeem_promo_code", {
        p_code: "NOPE",
        p_user_id: "user-1",
      });
    });

    test("rejects a code that is already redeemed", async () => {
      mockRpc.mockResolvedValueOnce({
        data: { ok: false, reason: "already_redeemed" },
        error: null,
      });

      const res = await redeemPromoCode("USED", "user-1");
      expect(res).toEqual({ ok: false, reason: "already_redeemed" });
    });

    test("rejects an expired code", async () => {
      mockRpc.mockResolvedValueOnce({
        data: { ok: false, reason: "expired" },
        error: null,
      });

      const res = await redeemPromoCode("OLD", "user-1");
      expect(res).toEqual({ ok: false, reason: "expired" });
    });

    test("redeems a valid code and passes the updated user through", async () => {
      const user = { id: "user-1", name: "Test", lifetime_pass: true };
      mockRpc.mockResolvedValueOnce({
        data: { ok: true, type: "lifetime", credits: 3, user },
        error: null,
      });

      const res = await redeemPromoCode("GOOD", "user-1");

      // Die Gutschrift passiert serverseitig in derselben Transaktion wie das
      // Einlösen; der Client darf nichts nachbuchen.
      expect(res).toEqual({ ok: true, type: "lifetime", credits: 3, user });
    });

    test("defaults credits to 1 when the server omits them", async () => {
      mockRpc.mockResolvedValueOnce({
        data: { ok: true, type: "event_day" },
        error: null,
      });

      const res = await redeemPromoCode("GOOD", "user-1");
      expect(res).toEqual({
        ok: true,
        type: "event_day",
        credits: 1,
        user: null,
      });
    });

    test("reports codes_unavailable when the function is missing", async () => {
      mockRpc.mockResolvedValueOnce({ data: null, error: { code: "PGRST202" } });

      const res = await redeemPromoCode("ANY", "user-1");
      expect(res).toEqual({ ok: false, reason: "codes_unavailable" });
    });
  });
});
