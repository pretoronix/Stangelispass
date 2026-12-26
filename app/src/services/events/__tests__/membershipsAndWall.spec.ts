import {
  getEventMembers,
  getEventMembership,
  joinEvent,
  removeEventMember,
  upsertEventMemberRole,
} from "@/services/events/memberships";
import { addToWallOfFame, getWallOfFame } from "@/services/events/wallOfFame";

const mockFrom = jest.fn();
jest.mock("@/services/client", () => ({
  supabase: { from: (...args: any[]) => mockFrom(...args) },
}));

const createQuery = (result: any) => {
  const calls: any[][] = [];
  const query: any = new Proxy(
    {},
    {
      get: (_t, key) => {
        if (key === "calls") return calls;
        if (key === "then")
          return (ok: any, fail: any) => Promise.resolve(result).then(ok, fail);
        return (...args: any[]) => {
          calls.push([key, ...args]);
          return query;
        };
      },
    },
  );
  return query;
};

const missingTable = { code: "42P01", message: "undefined table" };
const denied = { code: "42501", message: "row-level security" };
const respond = (result: any) => {
  const query = createQuery({ data: null, error: null, ...result });
  mockFrom.mockReturnValueOnce(query);
  return query;
};
const rejectWith = (error: unknown) =>
  mockFrom.mockImplementationOnce(() => {
    throw error;
  });

beforeEach(() => mockFrom.mockReset());

describe("services/events/memberships", () => {
  it("reads one membership", async () => {
    const membership = { id: "m1", role: "admin", status: "active" };
    const query = respond({ data: membership });
    await expect(getEventMembership("e1", "u1")).resolves.toEqual({
      membership,
      missingTable: false,
    });
    expect(query.calls.slice(1, 3)).toEqual([
      ["eq", "event_id", "e1"],
      ["eq", "user_id", "u1"],
    ]);
    respond({ data: null });
    await expect(getEventMembership("e1", "u1")).resolves.toEqual({
      membership: null,
      missingTable: false,
    });
  });

  it("flags a missing table and rethrows everything else", async () => {
    const missing = { membership: null, missingTable: true };
    respond({ error: missingTable });
    await expect(getEventMembership("e1", "u1")).resolves.toEqual(missing);
    rejectWith(missingTable);
    await expect(getEventMembership("e1", "u1")).resolves.toEqual(missing);
    respond({ error: denied });
    await expect(getEventMembership("e1", "u1")).rejects.toBe(denied);
  });

  it("lists active members in join order", async () => {
    const query = respond({ data: [{ user_id: "u1" }] });
    await expect(getEventMembers("e1")).resolves.toEqual([{ user_id: "u1" }]);
    expect(query.calls).toContainEqual(["eq", "status", "active"]);
    respond({ error: missingTable });
    await expect(getEventMembers("e1")).resolves.toEqual([]);
    rejectWith(missingTable);
    await expect(getEventMembers("e1")).resolves.toEqual([]);
    respond({ error: denied });
    await expect(getEventMembers("e1")).rejects.toBe(denied);
  });

  it("upserts a role on the event/user pair", async () => {
    const query = respond({ data: { id: "m1" } });
    await expect(
      upsertEventMemberRole("e1", "u2", "admin", "u1"),
    ).resolves.toEqual({ id: "m1" });
    expect(query.calls[0]).toEqual([
      "upsert",
      expect.objectContaining({
        event_id: "e1",
        user_id: "u2",
        role: "admin",
        status: "active",
        invited_by: "u1",
      }),
      { onConflict: "event_id,user_id" },
    ]);
    respond({ error: missingTable });
    await expect(upsertEventMemberRole("e1", "u2", "admin")).resolves.toBeNull();
    respond({ error: denied });
    await expect(upsertEventMemberRole("e1", "u2", "admin")).rejects.toBe(denied);
  });

  it("removes exactly one member", async () => {
    const query = respond({});
    await expect(removeEventMember("e1", "u2")).resolves.toBe(true);
    expect(query.calls).toEqual(
      expect.arrayContaining([
        ["eq", "event_id", "e1"],
        ["eq", "user_id", "u2"],
      ]),
    );
    respond({ error: missingTable });
    await expect(removeEventMember("e1", "u2")).resolves.toBe(false);
    respond({ error: denied });
    await expect(removeEventMember("e1", "u2")).rejects.toBe(denied);
  });

  it("marks removed members so the server can block rejoining", async () => {
    const query = respond({});
    await removeEventMember("e1", "u2");
    expect(query.calls).toContainEqual([
      "update",
      expect.objectContaining({ status: "removed" }),
    ]);
  });

  it("joins as member, with a legacy fallback without the table", async () => {
    const query = respond({ data: { id: "m1" } });
    await expect(joinEvent("e1", "u2", "u1")).resolves.toEqual({
      ok: true,
      fallbackLegacy: false,
    });
    expect(query.calls[0][1]).toMatchObject({ role: "member", invited_by: "u1" });
    respond({ error: missingTable });
    await expect(joinEvent("e1", "u2")).resolves.toEqual({
      ok: true,
      fallbackLegacy: true,
    });
  });

  // The newest `joined_at` decides which round a profile sees.
  it("leaves the time of joining to the server, and to the first time", async () => {
    const joining = respond({ data: { id: "m1" } });
    await joinEvent("e1", "u2");
    expect(joining.calls[0][1]).not.toHaveProperty("joined_at");
    const changingRole = respond({ data: { id: "m1" } });
    await upsertEventMemberRole("e1", "u2", "admin", "u1");
    expect(changingRole.calls[0][1]).not.toHaveProperty("joined_at");
  });

  it("does not overwrite the role of an existing member", async () => {
    const query = respond({ data: { id: "m1", role: "owner" } });
    await joinEvent("e1", "owner-id");
    expect(query.calls[0][2]).toMatchObject({ ignoreDuplicates: true });
  });

  it("succeeds on a repeated join, which returns no row, and surfaces a refusal", async () => {
    respond({ data: null });
    await expect(joinEvent("e1", "u2")).resolves.toEqual({
      ok: true,
      fallbackLegacy: false,
    });
    respond({ error: denied });
    await expect(joinEvent("e1", "u2")).rejects.toBe(denied);
  });
});

describe("services/events/wallOfFame", () => {
  it("lists entries newest first", async () => {
    const query = respond({ data: [{ id: "w1" }] });
    await expect(getWallOfFame()).resolves.toEqual([{ id: "w1" }]);
    expect(query.calls).toContainEqual(["order", "created_at", { ascending: false }]);
    respond({ error: missingTable });
    await expect(getWallOfFame()).resolves.toEqual([]);
    respond({ error: denied });
    await expect(getWallOfFame()).rejects.toBe(denied);
    respond({});
    await expect(getWallOfFame()).resolves.toEqual([]);
  });

  it("adds a winner", async () => {
    const query = respond({ data: { id: "w1" } });
    await expect(addToWallOfFame("e1", "u1", 7)).resolves.toEqual({ id: "w1" });
    expect(query.calls[0]).toEqual([
      "insert",
      { event_id: "e1", winner_id: "u1", total_stängeli: 7 },
    ]);
    respond({ error: missingTable });
    await expect(addToWallOfFame("e1", "u1", 7)).resolves.toBeNull();
    respond({ error: denied });
    await expect(addToWallOfFame("e1", "u1", 7)).rejects.toBe(denied);
    respond({});
    await expect(addToWallOfFame("e1", "u1", 7)).resolves.toBeNull();
  });
});
