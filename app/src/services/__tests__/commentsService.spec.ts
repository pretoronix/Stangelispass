import {
  addComment,
  deleteComment,
  getCommentCount,
  getComments,
  getCommentsByEvent,
  updateComment,
} from "@/services/comments";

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

const missingTable = { code: "PGRST205", message: "no table" };
const denied = { code: "42501", message: "row-level security" };
const respond = (result: any) => {
  const query = createQuery({ data: null, error: null, ...result });
  mockFrom.mockReturnValueOnce(query);
  return query;
};

describe("services/comments", () => {
  beforeEach(() => mockFrom.mockReset());

  it("loads a beer's comments oldest first", async () => {
    const rows = [{ id: "c1" }];
    const query = respond({ data: rows });
    await expect(getComments("b1")).resolves.toBe(rows);
    expect(mockFrom).toHaveBeenCalledWith("comments");
    expect(query.calls).toContainEqual(["eq", "beer_id", "b1"]);
    expect(query.calls).toContainEqual(["order", "created_at", { ascending: true }]);
  });

  it("loads an event's comments newest first through the beer relation", async () => {
    const query = respond({ data: [{ id: "c1" }] });
    await expect(getCommentsByEvent("e1")).resolves.toHaveLength(1);
    expect(query.calls).toContainEqual(["eq", "beer.event_id", "e1"]);
    expect(query.calls).toContainEqual(["order", "created_at", { ascending: false }]);
  });

  it("counts without transferring rows", async () => {
    const query = respond({ count: 4 });
    await expect(getCommentCount("b1")).resolves.toBe(4);
    expect(query.calls[0]).toEqual(["select", "*", { count: "exact", head: true }]);
    respond({ count: null });
    await expect(getCommentCount("b1")).resolves.toBe(0);
  });

  it.each([
    ["getComments", () => getComments("b1"), []],
    ["getCommentsByEvent", () => getCommentsByEvent("e1"), []],
    ["getCommentCount", () => getCommentCount("b1"), 0],
  ] as [string, () => Promise<unknown>, unknown][])(
    "%s is empty without the table, but throws other errors",
    async (_name, run, empty) => {
      respond({ error: missingTable });
      await expect(run()).resolves.toEqual(empty);
      respond({ error: denied });
      await expect(run()).rejects.toBe(denied);
      respond({ data: null });
      await expect(run()).resolves.toEqual(empty);
    },
  );

  it("trims and inserts a comment", async () => {
    const query = respond({ data: { id: "c1", text: "Prost" } });
    await expect(
      addComment({ beer_id: "b1", user_id: "u1", text: "  Prost " }),
    ).resolves.toEqual({ id: "c1", text: "Prost" });
    expect(query.calls[0]).toEqual([
      "insert",
      { beer_id: "b1", user_id: "u1", text: "Prost" },
    ]);
  });

  it("treats a comment that is already stored as saved", async () => {
    const input = { id: "c1", beer_id: "b1", user_id: "u1", text: "Prost" };
    const duplicate = { code: "23505", message: "duplicate key" };
    respond({ error: duplicate });
    await expect(addComment(input)).resolves.toMatchObject({ id: "c1" });
    respond({ error: denied });
    await expect(addComment(input)).rejects.toBe(denied);
  });

  it("rejects invalid comments before any request", async () => {
    await expect(
      addComment({ beer_id: "b1", user_id: "u1", text: "   " }),
    ).rejects.toThrow("are required");
    await expect(
      addComment({ beer_id: "b1", user_id: "u1", text: "x".repeat(501) }),
    ).rejects.toThrow("500 characters");
    await expect(updateComment("c1", { text: " " })).rejects.toThrow("cannot be empty");
    await expect(updateComment("c1", { text: "x".repeat(501) })).rejects.toThrow(
      "500 characters",
    );
    expect(mockFrom).not.toHaveBeenCalled();
  });

  it("updates and deletes by id", async () => {
    const update = respond({ data: { id: "c1", text: "new" } });
    await expect(updateComment("c1", { text: " new " })).resolves.toEqual({
      id: "c1",
      text: "new",
    });
    expect(update.calls.slice(0, 2)).toEqual([
      ["update", { text: "new" }],
      ["eq", "id", "c1"],
    ]);
    const remove = respond({});
    await expect(deleteComment("c1")).resolves.toBeUndefined();
    expect(remove.calls).toEqual([["delete"], ["eq", "id", "c1"]]);
  });

  it("surfaces permission errors of writes", async () => {
    respond({ error: denied });
    await expect(
      addComment({ beer_id: "b1", user_id: "u1", text: "hi" }),
    ).rejects.toBe(denied);
    respond({ error: denied });
    await expect(updateComment("c1", { text: "hi" })).rejects.toBe(denied);
    respond({ error: denied });
    await expect(deleteComment("c1")).rejects.toBe(denied);
  });

  it("filters objectionable text in the service", async () => {
    await expect(
      addComment({ beer_id: "b1", user_id: "u1", text: "fuck you" }),
    ).rejects.toThrow();
    await expect(updateComment("c1", { text: "fuck you" })).rejects.toThrow(
      "keep it friendly",
    );
    expect(mockFrom).not.toHaveBeenCalled();
  });
});
