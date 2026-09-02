import { deleteAccount } from "@/services/account";

/**
 * App Store Guideline 5.1.1(v): Apps, die Account-Erstellung unterstützen,
 * müssen die Löschung *in der App* anbieten. Der Löschlauf selbst liegt in der
 * SECURITY-DEFINER-Funktion `delete_user_account` (Migration 018), damit er
 * transaktional über alle abhängigen Tabellen geht.
 */
const mockRpc = jest.fn();
const mockUnregister = jest.fn();

jest.mock("@/services/client", () => ({
  supabase: {
    rpc: (...args: any[]) => mockRpc(...args),
  },
}));

jest.mock("@/services/notifications", () => ({
  unregisterPushToken: (...args: any[]) => mockUnregister(...args),
}));

beforeEach(() => {
  mockRpc.mockReset();
  mockUnregister.mockReset();
  mockUnregister.mockResolvedValue(true);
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
});
