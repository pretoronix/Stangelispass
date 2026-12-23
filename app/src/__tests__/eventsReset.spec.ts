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

  const remove = jest.fn();
  let photos: { storage_path: string }[];

  beforeEach(() => {
    jest.clearAllMocks();
    mockRpc.mockReset();
    photos = [];
    const query: any = {
      select: () => query,
      order: () => query,
      range: async () => ({ data: photos, error: null }),
    };
    mockFrom.mockReset();
    mockFrom.mockReturnValue(query);
    remove.mockReset();
    remove.mockResolvedValue({ error: null });
    (supabase as any).storage = { from: () => ({ remove }) };
  });

  test("deletes the photo files after the rows", async () => {
    photos = [{ storage_path: "e1/a.jpg" }, { storage_path: "e1/b.jpg" }];
    mockRpc.mockImplementationOnce(async () => {
      expect(remove).not.toHaveBeenCalled();
      return { data: { deleted: { events: 1 } }, error: null };
    });
    await expect(resetEventData()).resolves.toEqual([{ table: "events", ok: true }]);
    expect(remove).toHaveBeenCalledWith(["e1/a.jpg", "e1/b.jpg"]);
  });

  test("keeps the photo files when the reset fails", async () => {
    photos = [{ storage_path: "e1/a.jpg" }];
    mockRpc.mockResolvedValueOnce({ data: null, error: new Error("x") } as any);
    await resetEventData();
    expect(remove).not.toHaveBeenCalled();
  });

  test("tells when photo files are left over", async () => {
    photos = [{ storage_path: "e1/a.jpg" }];
    mockRpc.mockResolvedValueOnce({ data: { deleted: { events: 1 } }, error: null } as any);
    remove.mockResolvedValueOnce({ error: new Error("denied") });
    const results = await resetEventData();
    expect(results).toContainEqual(expect.objectContaining({ table: "photos", ok: false }));
  });

  test("resets all event data through the admin RPC", async () => {
    mockRpc.mockResolvedValueOnce({
      data: { ok: true, deleted: { beers: 3, events: 1 } },
      error: null,
    } as any);

    const results = await resetEventData();

    expect(mockRpc).toHaveBeenCalledWith("admin_reset_event_data");
    // Only reads the photo paths; no table is written from here.
    expect(mockFrom.mock.calls).toEqual([["event_moments"]]);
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
