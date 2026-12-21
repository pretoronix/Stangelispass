import {
  addUser,
  getUsers,
  normalizeNotificationPrefs,
  updateUser,
} from "@/services/users";

jest.mock("@/services/client", () => {
  const chain: any = {};

  chain.select = jest.fn((...args: any[]) => {
    // Count/head pre-check: terminal promise
    if (args?.[1]?.count === "exact" && args?.[1]?.head === true) {
      return Promise.resolve({ count: 0, error: null });
    }
    return chain;
  });

  chain.order = jest.fn(async () => ({
    data: [{ id: "u1", name: "Alice", is_admin: true }],
    error: null,
  }));
  chain.insert = jest.fn(() => chain);
  chain.update = jest.fn(() => chain);
  chain.eq = jest.fn(() => chain);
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

  test("addUser promotes first user to admin", async () => {
    const user = await addUser("Bob", false);
    expect(user?.name).toBe("Bob");
    expect(user?.is_admin).toBe(true);
  });

  test("addUser rejects objectionable names before inserting", async () => {
    const client: any = require("@/services/client");
    client.__chain.insert.mockClear();

    await expect(addUser("fuck you", false)).rejects.toThrow();
    expect(client.__chain.insert).not.toHaveBeenCalled();
  });

  test("addUser returns null on missing table", async () => {
    const client: any = require("@/services/client");
    client.__chain.single.mockResolvedValueOnce({
      data: null,
      error: { code: "PGRST205" },
    });

    const user = await addUser("Bob", false);
    expect(user).toBe(null);
  });

  test("updateUser returns updated row", async () => {
    const user = await updateUser("u2", { name: "Bobby" } as any);
    expect(user?.id).toBe("u2");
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
