import { isPermanentMutationError } from "@/hooks/useOfflineMutations";
import { addBeer } from "@/services/beers/addBeer";

const mockResults: Record<string, any[]> = {};
const mockInsert = jest.fn();
jest.mock("@/services/client", () => ({
  supabase: {
    from: (table: string) => {
      const answer = async () => mockResults[table]?.shift();
      return {
        select: () => ({ eq: answer }),
        insert: (row: unknown) => {
          mockInsert(row);
          return { select: () => ({ single: answer }) };
        },
      };
    },
  },
}));

const timeout = { message: "TimeoutError: The server did not answer in time" };
const badges = (...types: string[]) => ({
  data: types.map((badge_type) => ({ badge_type })),
  error: null,
});

beforeEach(() => mockInsert.mockClear());

it("stores the given id and returns the badges won by this beer", async () => {
  mockResults.achievements = [badges("a"), badges("a", "b")];
  mockResults.beers = [{ data: { id: "b1" }, error: null }];
  await expect(addBeer("u1", "u2", "e1", "b1")).resolves.toEqual({
    beer: { id: "b1" },
    newBadges: ["b"],
  });
  expect(mockInsert).toHaveBeenCalledWith({
    id: "b1",
    user_id: "u1",
    added_by: "u2",
    event_id: "e1",
  });
});

it("sends the time of a beer that was logged earlier", async () => {
  mockResults.achievements = [badges(), badges()];
  mockResults.beers = [{ data: { id: "b1" }, error: null }];
  await addBeer("u1", "u2", "e1", "b1", "2026-12-26T21:00:00.000Z");
  expect(mockInsert).toHaveBeenCalledWith({
    id: "b1",
    user_id: "u1",
    added_by: "u2",
    event_id: "e1",
    created_at: "2026-12-26T21:00:00.000Z",
  });
});

it("reports a repeated beer as already saved, not as an error", async () => {
  mockResults.achievements = [badges()];
  mockResults.beers = [{ data: null, error: { code: "23505" } }];
  await expect(addBeer("u1", "u1", "e1", "b1")).resolves.toMatchObject({
    alreadySaved: true,
  });
});

const duplicate = (constraint: string) => ({
  code: "23505",
  message: `duplicate key value violates unique constraint "${constraint}"`,
});

it("recognizes the repeated beer by its primary key", async () => {
  mockResults.achievements = [badges()];
  mockResults.beers = [{ data: null, error: duplicate("beers_pkey") }];
  await expect(addBeer("u1", "u1", "e1", "b1")).resolves.toMatchObject({
    alreadySaved: true,
  });
});

it("does not call a beer saved when another table had the duplicate", async () => {
  const error = duplicate("achievements_user_id_badge_type_key");
  mockResults.achievements = [badges()];
  mockResults.beers = [{ data: null, error }];
  const thrown = await addBeer("u1", "u1", "e1", "b1").catch((e) => e);
  expect(thrown).toBeInstanceOf(Error);
  expect(thrown.message).toBe(error.message);
  // The offline queue has to repeat it: the beer is not stored.
  expect(isPermanentMutationError(thrown)).toBe(false);
});

it("does not insert when the server does not answer", async () => {
  mockResults.achievements = [{ data: null, error: timeout }];
  await expect(addBeer("u1", "u1", "e1", "b1")).rejects.toBe(timeout);
  expect(mockInsert).not.toHaveBeenCalled();
});

it("does not report a stored beer as failed when the badges time out", async () => {
  mockResults.achievements = [badges(), { data: null, error: timeout }];
  mockResults.beers = [{ data: { id: "b1" }, error: null }];
  await expect(addBeer("u1", "u1", "e1", "b1")).resolves.toEqual({
    beer: { id: "b1" },
    newBadges: [],
  });
});
