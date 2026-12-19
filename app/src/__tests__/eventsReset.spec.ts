import { supabase } from "@/services/supabase";
import { resetEventData } from "@/services/events/reset";

/**
 * Event tables only accept owner-scoped writes for clients and some
 * (notifications, stats) none at all (20261219000600_rls_owner_policies.sql).
 * The admin reset therefore runs server-side in one transaction via
 * `admin_reset_event_data`, which checks that this installation owns an admin
 * profile.
 */
describe("resetEventData", () => {
  const mockRpc = jest.spyOn(supabase as any, "rpc");
  const mockFrom = jest.spyOn(supabase, "from");

  beforeEach(() => {
    jest.clearAllMocks();
    mockRpc.mockReset();
    mockFrom.mockReset();
  });

  test("resets all event data through the admin RPC", async () => {
    mockRpc.mockResolvedValueOnce({
      data: { ok: true, deleted: { beers: 3, events: 1 } },
      error: null,
    } as any);

    const results = await resetEventData();

    expect(mockRpc).toHaveBeenCalledWith("admin_reset_event_data");
    expect(mockFrom).not.toHaveBeenCalled();
    expect(results).toEqual([
      { table: "beers", ok: true },
      { table: "events", ok: true },
    ]);
  });

  test("reports a failure when the caller is not an admin", async () => {
    const error = { code: "42501", message: "only admins can reset event data" };
    mockRpc.mockResolvedValueOnce({ data: null, error } as any);

    const results = await resetEventData();

    expect(results).toEqual([{ table: "all", ok: false, error }]);
  });

  test("reports a failure instead of throwing when offline", async () => {
    mockRpc.mockRejectedValueOnce(new TypeError("Network request failed"));

    const results = await resetEventData();

    expect(results).toHaveLength(1);
    expect(results[0]).toMatchObject({ table: "all", ok: false });
  });
});
