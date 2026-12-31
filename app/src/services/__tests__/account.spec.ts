import { deleteAccount } from "@/services/account";

/**
 * App Store Guideline 5.1.1(v): Apps, die Account-Erstellung unterstützen,
 * müssen die Löschung *in der App* anbieten. Der Löschlauf selbst liegt in der
 * SECURITY-DEFINER-Funktion `delete_user_account` (Migration 018), damit er
 * transaktional über alle abhängigen Tabellen geht.
 */
const mockRpc = jest.fn();
const mockUnregister = jest.fn();
const mockFrom = jest.fn();
const mockStorageRemove = jest.fn();
const mockStorageFrom = jest.fn(() => ({ remove: mockStorageRemove }));

jest.mock("@/services/client", () => ({
  supabase: {
    rpc: (...args: any[]) => mockRpc(...args),
    from: (...args: any[]) => mockFrom(...args),
    storage: {
      from: (...args: any[]) => (mockStorageFrom as any)(...args),
    },
  },
}));

jest.mock("@/services/notifications", () => ({
  unregisterPushToken: (...args: any[]) => mockUnregister(...args),
}));

beforeEach(() => {
  mockRpc.mockReset();
  mockUnregister.mockReset();
  mockFrom.mockReset();
  mockStorageRemove.mockReset();
  mockStorageFrom.mockClear();
  mockUnregister.mockResolvedValue(true);
  mockStorageRemove.mockResolvedValue({ data: [], error: null });
  mockFrom.mockReturnValue({
    select: jest.fn(() => ({
      eq: jest.fn().mockResolvedValue({ data: [], error: null }),
    })),
  });
});

describe("services/account deleteAccount", () => {
  test("calls the deletion RPC with the user id", async () => {
    mockRpc.mockResolvedValueOnce({ data: { ok: true }, error: null });

    await expect(deleteAccount("u1")).resolves.toEqual({ ok: true });
    expect(mockRpc).toHaveBeenCalledWith("delete_user_account", {
      p_user_id: "u1",
    });
  });

  test("unregisters the push token before deleting", async () => {
    const order: string[] = [];
    mockUnregister.mockImplementation(async () => {
      order.push("unregister");
      return true;
    });
    mockRpc.mockImplementation(async () => {
      order.push("rpc");
      return { data: { ok: true }, error: null };
    });

    await deleteAccount("u1", "ExponentPushToken[abc]");

    expect(mockUnregister).toHaveBeenCalledWith("u1", "ExponentPushToken[abc]");
    expect(order).toEqual(["unregister", "rpc"]);
  });

  test("still deletes when unregistering the push token fails", async () => {
    mockUnregister.mockRejectedValueOnce(new Error("network"));
    mockRpc.mockResolvedValueOnce({ data: { ok: true }, error: null });

    await expect(deleteAccount("u1", "token")).resolves.toEqual({ ok: true });
    expect(mockRpc).toHaveBeenCalled();
  });

  test("rejects an empty user id without touching the database", async () => {
    await expect(deleteAccount("")).resolves.toEqual({
      ok: false,
      reason: "invalid_user",
    });
    expect(mockRpc).not.toHaveBeenCalled();
  });

  test("reports unavailable when the function is missing", async () => {
    mockRpc.mockResolvedValueOnce({ data: null, error: { code: "PGRST202" } });

    await expect(deleteAccount("u1")).resolves.toEqual({
      ok: false,
      reason: "unavailable",
    });
  });

  test("reports failure when the RPC errors unexpectedly", async () => {
    mockRpc.mockResolvedValueOnce({ data: null, error: { code: "500" } });

    await expect(deleteAccount("u1")).resolves.toEqual({
      ok: false,
      reason: "failed",
    });
  });

  test("treats an already deleted account as success (idempotent)", async () => {
    mockRpc.mockResolvedValueOnce({
      data: { ok: true, reason: "already_deleted" },
      error: null,
    });

    await expect(deleteAccount("u1")).resolves.toEqual({ ok: true });
  });

  test("removes the user's event_moments storage objects only AFTER the deletion RPC succeeds", async () => {
    const order: string[] = [];
    const eq = jest.fn().mockResolvedValue({
      data: [{ storage_path: "e1/a.jpg" }, { storage_path: "e1/b.jpg" }],
      error: null,
    });
    mockFrom.mockReturnValueOnce({
      select: jest.fn(() => ({ eq })),
    });
    mockStorageRemove.mockImplementationOnce(async () => {
      order.push("storage_remove");
      return { data: [], error: null };
    });
    mockRpc.mockImplementationOnce(async () => {
      order.push("rpc");
      return { data: { ok: true }, error: null };
    });

    await expect(deleteAccount("u1")).resolves.toEqual({ ok: true });
    expect(mockFrom).toHaveBeenCalledWith("event_moments");
    expect(eq).toHaveBeenCalledWith("user_id", "u1");
    expect(mockStorageFrom).toHaveBeenCalledWith("event-moments");
    expect(mockStorageRemove).toHaveBeenCalledWith(["e1/a.jpg", "e1/b.jpg"]);
    expect(order).toEqual(["rpc", "storage_remove"]);
  });

  test("does NOT delete storage objects when the deletion RPC fails", async () => {
    const eq = jest.fn().mockResolvedValue({
      data: [{ storage_path: "e1/keep.jpg" }],
      error: null,
    });
    mockFrom.mockReturnValueOnce({
      select: jest.fn(() => ({ eq })),
    });
    mockRpc.mockResolvedValueOnce({ data: { ok: false, reason: "failed" }, error: null });

    await expect(deleteAccount("u1")).resolves.toEqual({ ok: false, reason: "failed" });
    expect(mockStorageRemove).not.toHaveBeenCalled();
  });

  test("paginates moment path collection and batches storage removals in chunks of 500", async () => {
    const page1 = Array.from({ length: 500 }, (_, i) => ({
      storage_path: `e1/p1-${i}.jpg`,
    }));
    const page2 = [{ storage_path: "e1/p2-0.jpg" }];
    const range = jest
      .fn()
      .mockResolvedValueOnce({ data: page1, error: null })
      .mockResolvedValueOnce({ data: page2, error: null });
    const orderFn = jest.fn(() => ({ range }));
    mockFrom.mockReturnValueOnce({
      select: jest.fn(() => ({
        eq: jest.fn(() => ({ order: orderFn })),
      })),
    });
    mockRpc.mockResolvedValueOnce({ data: { ok: true }, error: null });

    await expect(deleteAccount("u1")).resolves.toEqual({ ok: true });
    expect(range).toHaveBeenNthCalledWith(1, 0, 499);
    expect(range).toHaveBeenNthCalledWith(2, 500, 999);
    expect(mockStorageRemove).toHaveBeenCalledTimes(2);
    expect(mockStorageRemove.mock.calls[0][0]).toHaveLength(500);
    expect(mockStorageRemove.mock.calls[1][0]).toEqual(["e1/p2-0.jpg"]);
  });

  test("logs storage remove errors and still deletes account", async () => {
    const { reportError } = require("@/utils/logger");
    const eq = jest.fn().mockResolvedValue({
      data: [{ storage_path: "e1/fail.jpg" }],
      error: null,
    });
    mockFrom.mockReturnValueOnce({
      select: jest.fn(() => ({ eq })),
    });
    mockStorageRemove.mockResolvedValueOnce({
      data: null,
      error: { message: "remove failed" },
    });
    mockRpc.mockResolvedValueOnce({ data: { ok: true }, error: null });

    await expect(deleteAccount("u1")).resolves.toEqual({ ok: true });
    expect(reportError).toHaveBeenCalledWith(
      expect.any(Error),
      expect.objectContaining({
        scope: "account",
        action: "cleanup_moments",
      }),
    );
  });

  test("removes the photos named by the server, each one once", async () => {
    mockFrom.mockReturnValueOnce({
      select: jest.fn(() => ({
        eq: jest.fn().mockResolvedValue({
          data: [{ storage_path: "e1/a.jpg" }],
          error: null,
        }),
      })),
    });
    mockRpc.mockResolvedValueOnce({
      data: { ok: true, moment_paths: ["e1/a.jpg", "e2/left-round.jpg"] },
      error: null,
    });

    await expect(deleteAccount("u1")).resolves.toEqual({ ok: true });
    expect(mockStorageRemove.mock.calls).toEqual([
      [["e1/a.jpg", "e2/left-round.jpg"]],
    ]);
  });

  test("reports a failed photo lookup and still uses the server's list", async () => {
    const { reportError } = require("@/utils/logger");
    const lookupError = { code: "57014", message: "canceled" };
    mockFrom.mockReturnValueOnce({
      select: jest.fn(() => ({
        eq: jest.fn().mockResolvedValue({ data: null, error: lookupError }),
      })),
    });
    mockRpc.mockResolvedValueOnce({
      data: { ok: true, moment_paths: ["e1/a.jpg"] },
      error: null,
    });

    await expect(deleteAccount("u1")).resolves.toEqual({ ok: true });
    expect(reportError).toHaveBeenCalledWith(lookupError, {
      scope: "account",
      action: "collect_moments",
    });
    expect(mockStorageRemove).toHaveBeenCalledWith(["e1/a.jpg"]);
  });

  test("still deletes account when moment storage cleanup throws", async () => {
    mockFrom.mockImplementationOnce(() => {
      throw new Error("missing table");
    });
    mockRpc.mockResolvedValueOnce({ data: { ok: true }, error: null });

    await expect(deleteAccount("u1")).resolves.toEqual({ ok: true });
    expect(mockRpc).toHaveBeenCalledWith("delete_user_account", {
      p_user_id: "u1",
    });
  });
});
