import { findRoundRunningAt } from "@/services/events/activeRound";

const mockFrom = jest.fn();
jest.mock("@/services/client", () => ({
  supabase: { from: (...args: any[]) => mockFrom(...args) },
}));

const respond = (result: any) => {
  const calls: any[][] = [];
  const query: any = {};
  for (const method of ["select", "eq", "lte", "order", "limit"]) {
    query[method] = (...args: any[]) => {
      calls.push([method, ...args]);
      return query;
    };
  }
  query.maybeSingle = async () => result;
  mockFrom.mockReturnValueOnce(query);
  return calls;
};

describe("findRoundRunningAt", () => {
  it("returns the newest active round started before that time", async () => {
    const calls = respond({ data: { id: "e1" }, error: null });
    await expect(findRoundRunningAt(0)).resolves.toBe("e1");
    expect(mockFrom).toHaveBeenCalledWith("events");
    expect(calls).toEqual(
      expect.arrayContaining([
        ["eq", "is_active", true],
        ["lte", "created_at", "1970-01-01T00:00:00.000Z"],
        ["order", "created_at", { ascending: false }],
      ]),
    );
  });

  it("returns null without a round and throws on errors", async () => {
    respond({ data: null, error: null });
    await expect(findRoundRunningAt(0)).resolves.toBeNull();
    const error = { message: "offline" };
    respond({ data: null, error });
    await expect(findRoundRunningAt(0)).rejects.toBe(error);
  });
});
