import { getBeers } from "@/services/beers/beerQueries";
import { getWallOfFame } from "@/services/events/wallOfFame";
import { addUser, getUsers, updateUser } from "@/services/users";
import { PUBLIC_USER_COLUMNS, USER_REF_COLUMNS } from "@/services/userColumns";

const mockSelect = jest.fn();
jest.mock("@/services/client", () => {
  const query: any = new Proxy(
    {},
    {
      get: (_target, key) => {
        if (key === "then") {
          return (ok: any) =>
            Promise.resolve({ data: [], error: null }).then(ok);
        }
        return (...args: any[]) => {
          if (key === "select") mockSelect(...args);
          return query;
        };
      },
    },
  );
  return { supabase: { from: () => query } };
});

const PRIVATE = [
  "weight_kg",
  "gender",
  "notification_prefs",
  "owner_auth_id",
  "lifetime_pass_code",
];

beforeEach(() => mockSelect.mockClear());

it("the shared column lists have no private column", () => {
  const columns = `${PUBLIC_USER_COLUMNS}, ${USER_REF_COLUMNS}`.split(", ");
  expect(columns.filter((c) => PRIVATE.includes(c) || c === "*")).toEqual([]);
});

it.each([
  ["getUsers", () => getUsers(), PUBLIC_USER_COLUMNS],
  [
    "updateUser",
    () => updateUser("u1", { weight_kg: 62 }),
    PUBLIC_USER_COLUMNS,
  ],
])("%s asks for the public columns", async (_name, run, columns) => {
  await run();
  expect(mockSelect.mock.calls).toEqual([[columns]]);
});

it("addUser asks for the public columns and counts by id", async () => {
  await addUser("Bob");
  expect(mockSelect.mock.calls).toEqual([
    ["name"],
    ["id", { count: "exact", head: true }],
    [PUBLIC_USER_COLUMNS],
  ]);
});

it.each([
  [
    "getBeers",
    () => getBeers("e1"),
    ["user:users!user_id", "added_by_user:users!added_by"],
  ],
  ["getWallOfFame", () => getWallOfFame(), ["winner:users!winner_id"]],
])("%s joins people by id, name and role", async (_name, run, joins) => {
  await run();
  const columns = mockSelect.mock.calls[0][0] as string;
  expect(columns.match(/\w+:users!\w+\([^)]*\)/g)).toEqual(
    joins.map((join) => `${join}(${USER_REF_COLUMNS})`),
  );
});
