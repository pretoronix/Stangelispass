import {
  addUser,
  getUsers,
  normalizeNotificationPrefs,
  updateUser,
} from "@/services/users";

jest.mock("@/services/client", () => {
  const chain: any = {};

  chain.select = jest.fn(() => chain);

  chain.order = jest.fn(async () => ({
    data: [{ id: "u1", name: "Alice", is_admin: true }],
    error: null,
  }));
  chain.insert = jest.fn(() => chain);
  chain.update = jest.fn(() => chain);
  chain.eq = jest.fn(() => chain);
  chain.ilike = jest.fn(() => chain);
  chain.limit = jest.fn(async () => ({ data: [], error: null }));
  chain.single = jest.fn(async () => ({
    data: { id: "u2", name: "Bob", is_admin: true },
    error: null,
  }));

  return {
    supabase: {
      from: jest.fn(() => chain),
    },
    __chain: chain,
  };
});

describe("services/users", () => {
  test("getUsers returns rows", async () => {
    const users = await getUsers();
    expect(users.length).toBe(1);
    expect(users[0]?.name).toBe("Alice");
  });

  test("getUsers returns empty list on missing table", async () => {
    const client: any = require("@/services/client");
    client.__chain.order.mockResolvedValueOnce({
      data: null,
      error: { code: "PGRST205" },
    });

    const users = await getUsers();
    expect(users).toEqual([]);
  });

  test("getUsers propagates non-PGRST205 errors", async () => {
    const client: any = require("@/services/client");
    const dbError = { code: "42501", message: "permission denied" };
    client.__chain.order.mockResolvedValueOnce({
      data: null,
      error: dbError,
    });

    await expect(getUsers()).rejects.toBe(dbError);
  });

  test("addUser leaves the admin role to the server", async () => {
    const { __chain: chain }: any = require("@/services/client");
    chain.insert.mockClear();
    chain.select.mockClear();
    const user = await addUser("Bob");
    expect(user?.name).toBe("Bob");
    expect(chain.insert).toHaveBeenCalledWith({ name: "Bob" });
    // Not even a look at how many profiles there are.
    for (const [, options] of chain.select.mock.calls) {
      expect(options).toBeUndefined();
    }
  });

  test("addUser rejects objectionable names before inserting", async () => {
    const client: any = require("@/services/client");
    client.__chain.insert.mockClear();

    await expect(addUser("fuck you")).rejects.toThrow();
    expect(client.__chain.insert).not.toHaveBeenCalled();
  });

  test.each([
    ["a".repeat(41), /at most 40/],
    ["   ", /enter a name/],
  ])("addUser rejects the name %p before inserting", async (name, message) => {
    const client: any = require("@/services/client");
    client.__chain.insert.mockClear();
    await expect(addUser(name)).rejects.toThrow(message);
    expect(client.__chain.insert).not.toHaveBeenCalled();
  });

  test("addUser finds a duplicate in another case, wildcards are literal", async () => {
    const { __chain: chain }: any = require("@/services/client");
    chain.insert.mockClear();
    chain.limit.mockResolvedValueOnce({
      data: [{ name: "Lena_K" }],
      error: null,
    });
    await expect(addUser(" lena_k ")).rejects.toThrow(/called "Lena_K"/);
    expect(chain.ilike).toHaveBeenLastCalledWith("name", "lena\\_k");
    expect(chain.insert).not.toHaveBeenCalled();
  });

  test("addUser explains a duplicate the server found", async () => {
    const { __chain: chain }: any = require("@/services/client");
    chain.single.mockResolvedValueOnce({
      data: null,
      error: { code: "23505" },
    });
    await expect(addUser("Lena")).rejects.toThrow(
      /already a member called "Lena"/,
    );
  });

  test("addUser returns null on missing table", async () => {
    const client: any = require("@/services/client");
    client.__chain.single.mockResolvedValueOnce({
      data: null,
      error: { code: "PGRST205" },
    });

    const user = await addUser("Bob");
    expect(user).toBe(null);
  });

  test("updateUser returns updated row", async () => {
    const user = await updateUser("u2", { name: "Bobby" } as any);
    expect(user?.id).toBe("u2");
  });

  test.each([
    ["   ", /enter a name/],
    ["a".repeat(41), /at most 40/],
    ["fuck you", /not allowed|isn't allowed/i],
  ])("updateUser rejects invalid name %p before updating", async (name, msg) => {
    const client: any = require("@/services/client");
    client.__chain.update.mockClear();
    await expect(updateUser("u2", { name } as any)).rejects.toThrow(msg);
    expect(client.__chain.update).not.toHaveBeenCalled();
  });

  test("updateUser returns null on missing table", async () => {
    const client: any = require("@/services/client");
    client.__chain.single.mockResolvedValueOnce({
      data: null,
      error: { code: "PGRST205" },
    });

    const user = await updateUser("u2", { name: "Bobby" } as any);
    expect(user).toBe(null);
  });

  test("normalizeNotificationPrefs includes new_round and defaults", () => {
    const prefs = normalizeNotificationPrefs({
      admin_broadcasts: false,
      new_round: false,
    });
    expect(prefs).toEqual({ admin_broadcasts: false, new_round: false });

    const defaults = normalizeNotificationPrefs(null);
    expect(defaults).toEqual({ admin_broadcasts: true, new_round: true });
  });

  test("normalizeNotificationPrefs drops retired leader/milestone keys", () => {
    const prefs = normalizeNotificationPrefs({
      leader_change: true,
      milestones: [5, 10],
      admin_broadcasts: true,
      new_round: false,
    });
    expect(prefs).toEqual({ admin_broadcasts: true, new_round: false });
  });
});
