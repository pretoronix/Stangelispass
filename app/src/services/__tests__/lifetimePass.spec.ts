import {
  createLifetimePassCode,
  listLifetimePassCodes,
  redeemLifetimePassCode,
} from "@/services/lifetimePass";

const mockRpc = jest.fn();
jest.mock("@/services/client", () => ({
  supabase: { rpc: (...args: any[]) => mockRpc(...args) },
}));

const code = { id: "1", code: "ABC" };
const denied = { code: "42501", message: "not allowed" };

describe("services/lifetimePass", () => {
  beforeEach(() => jest.resetAllMocks());

  it("lists only the caller's codes", async () => {
    await expect(listLifetimePassCodes(null)).resolves.toEqual([]);
    expect(mockRpc).not.toHaveBeenCalled();
    mockRpc.mockResolvedValueOnce({ data: [code], error: null });
    await expect(listLifetimePassCodes("u1")).resolves.toEqual([code]);
    expect(mockRpc).toHaveBeenCalledWith("list_lifetime_pass_codes", {
      p_created_by: "u1",
    });
    mockRpc.mockResolvedValueOnce({ data: null, error: null });
    await expect(listLifetimePassCodes("u1")).resolves.toEqual([]);
  });

  it("creates a code through the RPC", async () => {
    mockRpc.mockResolvedValueOnce({ data: code, error: null });
    await expect(createLifetimePassCode("u1")).resolves.toEqual(code);
    expect(mockRpc).toHaveBeenCalledWith("create_lifetime_pass_code", {
      p_created_by: "u1",
    });
    mockRpc.mockResolvedValueOnce({ data: null, error: null });
    await expect(createLifetimePassCode("u1")).resolves.toBeNull();
  });

  it.each(["PGRST202", "42883", "PGRST205"])(
    "degrades when the backend is missing (%s)",
    async (errorCode) => {
      mockRpc.mockResolvedValue({ data: null, error: { code: errorCode } });
      await expect(listLifetimePassCodes("u1")).resolves.toEqual([]);
      await expect(createLifetimePassCode("u1")).resolves.toBeNull();
      await expect(redeemLifetimePassCode("abc", "u1")).resolves.toEqual({
        ok: false,
        reason: "codes_unavailable",
      });
    },
  );

  it("throws when a non-admin lists or creates codes", async () => {
    mockRpc.mockResolvedValue({ data: null, error: denied });
    await expect(listLifetimePassCodes("u1")).rejects.toBe(denied);
    await expect(createLifetimePassCode("u1")).rejects.toBe(denied);
  });

  it("normalizes the code before redeeming", async () => {
    const user = { id: "u1", lifetime_pass: true };
    mockRpc.mockResolvedValueOnce({ data: { ok: true, user }, error: null });
    await expect(redeemLifetimePassCode("  ab-12 ", "u1")).resolves.toEqual({
      ok: true,
      user,
    });
    expect(mockRpc).toHaveBeenCalledWith("redeem_lifetime_pass_code", {
      p_code: "AB-12",
      p_user_id: "u1",
    });
    mockRpc.mockResolvedValueOnce({ data: { ok: true }, error: null });
    await expect(redeemLifetimePassCode("x", "u1")).resolves.toEqual({
      ok: true,
      user: null,
    });
  });

  it("explains refused redemptions", async () => {
    await expect(redeemLifetimePassCode("  ", "u1")).resolves.toEqual({
      ok: false,
      reason: "empty_code",
    });
    expect(mockRpc).not.toHaveBeenCalled();

    mockRpc.mockResolvedValueOnce({ data: { ok: false, reason: "expired" }, error: null });
    await expect(redeemLifetimePassCode("x", "u1")).resolves.toMatchObject({
      reason: "expired",
    });
    mockRpc.mockResolvedValueOnce({ data: { ok: false }, error: null });
    await expect(redeemLifetimePassCode("x", "u1")).resolves.toMatchObject({
      reason: "invalid_code",
    });
    mockRpc.mockResolvedValueOnce({ data: null, error: null });
    await expect(redeemLifetimePassCode("x", "u1")).resolves.toMatchObject({
      reason: "codes_unavailable",
    });
  });

  it.each([
    ["the server refuses the request", denied],
    ["the connection is lost", { code: "", message: "Network request failed" }],
  ])("throws instead of blaming the code when %s", async (_case, error) => {
    mockRpc.mockResolvedValueOnce({ data: null, error });
    await expect(redeemLifetimePassCode("x", "u1")).rejects.toBe(error);
  });
});
