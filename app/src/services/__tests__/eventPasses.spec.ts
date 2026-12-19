import {
  consumeEventCredit,
  getAvailableCredits,
  grantEventCredits,
  hasLifetimeAccess,
} from "@/services/eventPasses";

// Force the real (DB-touching) code path; UI-only mode short-circuits it.
jest.mock("@/config/payments", () => ({
  isPaymentsUiOnly: () => false,
}));

/**
 * Guthaben werden nicht mehr per Compare-and-Swap aus dem Client geschrieben:
 * `users.paid_event_credits_*` ist seit Migration 20261219000100_rls_hardening.sql gegen
 * direkte Client-Updates gesperrt, sonst könnte sich mit dem im Bundle
 * liegenden Anon-Key jeder beliebig Pässe gutschreiben.
 *
 * Der Mock bildet deshalb die SECURITY-DEFINER-RPCs nach: jeder Aufruf bucht
 * die Zeile in einem Schritt, so wie es die SQL-Funktionen unter Zeilensperre
 * tun. Damit prüfen die Nebenläufigkeits-Tests weiterhin die Eigenschaft, auf
 * die es ankommt — kein doppelt ausgegebenes und kein verlorenes Guthaben.
 */
type Row = Record<string, any>;

let row: Row;
let rpcError: any = null;

const consumeRpc = (pricingType: "day" | "weekend") => {
  if ((row.free_event_credits ?? 0) > 0) {
    row.free_event_credits -= 1;
    return { ok: true, used: "free" };
  }
  const column =
    pricingType === "day"
      ? "paid_event_credits_day"
      : "paid_event_credits_weekend";
  if ((row[column] ?? 0) > 0) {
    row[column] -= 1;
    return { ok: true, used: pricingType };
  }
  return { ok: false, reason: "no_credits" };
};

const grantRpc = (pricingType: "day" | "weekend", amount: number) => {
  const column =
    pricingType === "day"
      ? "paid_event_credits_day"
      : "paid_event_credits_weekend";
  row[column] = (row[column] ?? 0) + Math.max(amount, 1);
  return { ok: true };
};

const mockRpc = jest.fn(async (name: string, params: any) => {
  if (rpcError) return { data: null, error: rpcError };
  if (name === "consume_event_credit") {
    return { data: consumeRpc(params.p_pricing_type), error: null };
  }
  if (name === "grant_event_credits") {
    return {
      data: grantRpc(params.p_pricing_type, params.p_amount),
      error: null,
    };
  }
  throw new Error(`unexpected rpc: ${name}`);
});

jest.mock("@/services/client", () => ({
  supabase: {
    rpc: (...args: any[]) => (mockRpc as any)(...args),
  },
}));

beforeEach(() => {
  row = {
    id: "u1",
    free_event_credits: 0,
    paid_event_credits_day: 0,
    paid_event_credits_weekend: 0,
  };
  rpcError = null;
  mockRpc.mockClear();
});

describe("services/eventPasses pure helpers", () => {
  test("hasLifetimeAccess reflects flag or tier", () => {
    expect(hasLifetimeAccess(null)).toBe(false);
    expect(hasLifetimeAccess({ lifetime_pass: true } as any)).toBe(true);
    expect(hasLifetimeAccess({ subscription_tier: "lifetime" } as any)).toBe(
      true,
    );
    expect(hasLifetimeAccess({ subscription_tier: "craft" } as any)).toBe(
      false,
    );
  });

  test("getAvailableCredits defaults missing balances to 0", () => {
    expect(getAvailableCredits(null)).toEqual({ free: 0, day: 0, weekend: 0 });
    expect(
      getAvailableCredits({
        free_event_credits: 2,
        paid_event_credits_day: 1,
      } as any),
    ).toEqual({ free: 2, day: 1, weekend: 0 });
  });
});

describe("consumeEventCredit", () => {
  test("calls the RPC with the user and pricing type", async () => {
    row.free_event_credits = 1;

    await consumeEventCredit("u1", "day");

    expect(mockRpc).toHaveBeenCalledWith("consume_event_credit", {
      p_user_id: "u1",
      p_pricing_type: "day",
    });
  });

  test("spends a free credit first", async () => {
    row.free_event_credits = 1;
    row.paid_event_credits_day = 3;

    const res = await consumeEventCredit("u1", "day");

    expect(res).toEqual({ ok: true, used: "free" });
    expect(row.free_event_credits).toBe(0);
    expect(row.paid_event_credits_day).toBe(3);
  });

  test("spends the paid credit matching the pricing type when no free credits", async () => {
    row.paid_event_credits_weekend = 2;

    const res = await consumeEventCredit("u1", "weekend");

    expect(res).toEqual({ ok: true, used: "weekend" });
    expect(row.paid_event_credits_weekend).toBe(1);
  });

  // One purchased event pass = one round on any day (IAP product
  // com.stangelispass.app.eventpass.1). Day and weekend balances are pooled.
  test("falls back to a weekend pass on a weekday", async () => {
    row.paid_event_credits_weekend = 2;

    const res = await consumeEventCredit("u1", "day");

    expect(res).toEqual({ ok: true, used: "weekend" });
    expect(row.paid_event_credits_weekend).toBe(1);
  });

  test("falls back to a day pass (where IAP credits land) on a weekend", async () => {
    row.paid_event_credits_day = 1;

    const res = await consumeEventCredit("u1", "weekend");

    expect(res).toEqual({ ok: true, used: "day" });
    expect(row.paid_event_credits_day).toBe(0);
  });

  test("prefers the matching pricing type", async () => {
    row.paid_event_credits_day = 1;
    row.paid_event_credits_weekend = 1;

    await consumeEventCredit("u1", "weekend");

    expect(row.paid_event_credits_weekend).toBe(0);
    expect(row.paid_event_credits_day).toBe(1);
  });

  test("returns no_credits when the balance is empty", async () => {
    const res = await consumeEventCredit("u1", "day");
    expect(res).toEqual({ ok: false, reason: "no_credits" });
  });

  test("surfaces credits_unavailable when the function is missing", async () => {
    rpcError = { code: "PGRST202", message: "function does not exist" };
    const res = await consumeEventCredit("u1", "day");
    expect(res).toEqual({ ok: false, reason: "credits_unavailable" });
  });

  test("surfaces credits_unavailable when the column is missing", async () => {
    rpcError = { code: "42703", message: "column ... does not exist" };
    const res = await consumeEventCredit("u1", "day");
    expect(res).toEqual({ ok: false, reason: "credits_unavailable" });
  });

  test("cannot double-spend a single free credit under a concurrent start", async () => {
    row.free_event_credits = 1;

    const [a, b] = await Promise.all([
      consumeEventCredit("u1", "day"),
      consumeEventCredit("u1", "day"),
    ]);

    const successes = [a, b].filter((r) => r.ok);
    expect(successes).toHaveLength(1);
    expect(row.free_event_credits).toBe(0);
    const loser = [a, b].find((r) => !r.ok);
    expect(loser).toEqual({ ok: false, reason: "no_credits" });
  });
});

describe("grantEventCredits", () => {
  test("initialises a null balance", async () => {
    row.paid_event_credits_day = null;

    const res = await grantEventCredits("u1", "day", 2);

    expect(res).toEqual({ ok: true });
    expect(row.paid_event_credits_day).toBe(2);
  });

  test("adds to an existing balance", async () => {
    row.paid_event_credits_weekend = 1;

    const res = await grantEventCredits("u1", "weekend", 3);

    expect(res).toEqual({ ok: true });
    expect(row.paid_event_credits_weekend).toBe(4);
  });

  test("does not lose an increment under concurrent grants", async () => {
    row.paid_event_credits_day = 0;

    const [a, b] = await Promise.all([
      grantEventCredits("u1", "day", 1),
      grantEventCredits("u1", "day", 1),
    ]);

    expect(a.ok && b.ok).toBe(true);
    expect(row.paid_event_credits_day).toBe(2);
  });

  test("surfaces credits_unavailable when the table is missing", async () => {
    rpcError = { code: "PGRST205" };
    const res = await grantEventCredits("u1", "day", 1);
    expect(res).toEqual({ ok: false, reason: "credits_unavailable" });
  });

  // grant_event_credits is service_role only (20261219000500): the app cannot
  // mint credits; IAP verification will grant them from an edge function.
  test("surfaces credits_unavailable instead of throwing when the server refuses", async () => {
    rpcError = { code: "42501", message: "permission denied for function grant_event_credits" };
    const res = await grantEventCredits("u1", "day", 1);
    expect(res).toEqual({ ok: false, reason: "credits_unavailable" });
  });
});
