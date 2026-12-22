import {
  claimProfile,
  getOwnPrivateFields,
  releaseProfile,
} from "@/services/profileOwnership";

/**
 * Profiles are owned by the installation's anonymous auth identity
 * (`users.owner_auth_id`). Selecting a profile claims it: unowned legacy
 * profiles become ours, profiles of another device are refused by the server
 * with 42501.
 */
const mockRpc = jest.fn();
const mockEnsure = jest.fn();

jest.mock("@/services/client", () => ({
  supabase: { rpc: (...args: any[]) => mockRpc(...args) },
}));

jest.mock("@/services/authSession", () => ({
  ensureAnonymousSession: (...args: any[]) => mockEnsure(...args),
}));

beforeEach(() => {
  mockRpc.mockReset();
  mockEnsure.mockReset();
  mockEnsure.mockResolvedValue({ ok: true, userId: "anon-1" });
});

describe("claimProfile", () => {
  test("claims the profile via RPC after ensuring a session", async () => {
    mockRpc.mockResolvedValueOnce({ data: { ok: true, claimed: true }, error: null });

    await expect(claimProfile("p1")).resolves.toEqual({ ok: true });
    expect(mockEnsure).toHaveBeenCalled();
    expect(mockRpc).toHaveBeenCalledWith("claim_profile", { p_user_id: "p1" });
  });

  test("reports not_owner when the profile belongs to another device", async () => {
    mockRpc.mockResolvedValueOnce({
      data: null,
      error: { code: "42501", message: "profile belongs to another device" },
    });

    await expect(claimProfile("p1")).resolves.toEqual({
      ok: false,
      reason: "not_owner",
    });
  });

  test("reports invalid_user when the profile no longer exists", async () => {
    mockRpc.mockResolvedValueOnce({
      data: { ok: false, reason: "invalid_user" },
      error: null,
    });

    await expect(claimProfile("gone")).resolves.toEqual({
      ok: false,
      reason: "invalid_user",
    });
  });

  test("reports unavailable without calling the RPC when there is no session", async () => {
    mockEnsure.mockResolvedValueOnce({ ok: false, reason: "failed" });

    await expect(claimProfile("p1")).resolves.toEqual({
      ok: false,
      reason: "unavailable",
    });
    expect(mockRpc).not.toHaveBeenCalled();
  });

  test("reports unavailable when the backend lacks the RPC or the call fails", async () => {
    mockRpc.mockResolvedValueOnce({ data: null, error: { code: "PGRST202" } });
    await expect(claimProfile("p1")).resolves.toEqual({
      ok: false,
      reason: "unavailable",
    });

    mockRpc.mockRejectedValueOnce(new TypeError("Network request failed"));
    await expect(claimProfile("p1")).resolves.toEqual({
      ok: false,
      reason: "unavailable",
    });
  });
});

describe("releaseProfile", () => {
  test("releases the profile via RPC after ensuring a session", async () => {
    mockRpc.mockResolvedValueOnce({ data: { ok: true }, error: null });

    await expect(releaseProfile("p1")).resolves.toEqual({ ok: true });
    expect(mockEnsure).toHaveBeenCalled();
    expect(mockRpc).toHaveBeenCalledWith("release_profile", { p_user_id: "p1" });
  });

  test("reports not_owner when caller is not authorized", async () => {
    mockRpc.mockResolvedValueOnce({
      data: null,
      error: { code: "42501", message: "not authorized for this profile" },
    });

    await expect(releaseProfile("p1")).resolves.toEqual({
      ok: false,
      reason: "not_owner",
    });
  });

  test("reports invalid_user when profile does not exist", async () => {
    mockRpc.mockResolvedValueOnce({
      data: { ok: false },
      error: null,
    });

    await expect(releaseProfile("gone")).resolves.toEqual({
      ok: false,
      reason: "invalid_user",
    });
  });

  test("reports unavailable when session fails or RPC errors", async () => {
    mockEnsure.mockResolvedValueOnce({ ok: false, reason: "failed" });
    await expect(releaseProfile("p1")).resolves.toEqual({
      ok: false,
      reason: "unavailable",
    });
    expect(mockRpc).not.toHaveBeenCalled();

    mockRpc.mockRejectedValueOnce(new Error("offline"));
    await expect(releaseProfile("p1")).resolves.toEqual({
      ok: false,
      reason: "unavailable",
    });
  });
});

describe("getOwnPrivateFields", () => {
  const fields = { weight_kg: 62, gender: "female", notification_prefs: null };

  test("returns the private fields of the own profile", async () => {
    mockRpc.mockResolvedValueOnce({ data: fields, error: null });
    await expect(getOwnPrivateFields("p1")).resolves.toEqual(fields);
    expect(mockEnsure).toHaveBeenCalled();
    expect(mockRpc).toHaveBeenCalledWith("get_own_profile_private", {
      p_user_id: "p1",
    });
  });

  test.each([
    ["an older backend", { code: "PGRST202" }],
    ["a profile of another device", { code: "42501" }],
  ])("returns null for %s", async (_case, error) => {
    mockRpc.mockResolvedValueOnce({ data: null, error });
    await expect(getOwnPrivateFields("p1")).resolves.toBeNull();
  });

  test("returns null without a session or a connection", async () => {
    mockEnsure.mockResolvedValueOnce({ ok: false, reason: "failed" });
    await expect(getOwnPrivateFields("p1")).resolves.toBeNull();
    expect(mockRpc).not.toHaveBeenCalled();
    mockRpc.mockRejectedValueOnce(new TypeError("Network request failed"));
    await expect(getOwnPrivateFields("p1")).resolves.toBeNull();
  });
});
