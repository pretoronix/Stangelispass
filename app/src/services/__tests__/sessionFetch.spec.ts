import {
  createSessionFetch,
  isNotSignedInError,
} from "@/services/sessionFetch";
import { isUnansweredRequest } from "@/utils/unansweredRequest";

const { createClient } = jest.requireActual("@supabase/supabase-js");

const ANON_KEY = "anon-key";
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });

/**
 * The real client against a server that, like the RLS policies, answers a
 * request without a user session with an empty list.
 */
const setup = (signUp: () => Promise<Response>) => {
  const requests: { path: string; token: string | null }[] = [];
  const server = jest.fn(async (input: any, init: any) => {
    const { pathname } = new URL(String(input));
    const token = new Headers(init?.headers).get("Authorization");
    requests.push({ path: pathname, token });
    if (pathname === "/auth/v1/signup") return signUp();
    return json(token === "Bearer user-token" ? [{ id: "u1" }] : []);
  });
  const stored = new Map<string, string>();
  const client: any = createClient("https://app.supabase.co", ANON_KEY, {
    auth: {
      autoRefreshToken: false,
      persistSession: true,
      detectSessionInUrl: false,
      storage: {
        getItem: async (key: string) => stored.get(key) ?? null,
        setItem: async (key: string, value: string) => void stored.set(key, value),
        removeItem: async (key: string) => void stored.delete(key),
      },
    },
    global: {
      fetch: createSessionFetch(server as any, ANON_KEY, () => client),
    },
  });
  const reads = () => requests.filter((r) => r.path.startsWith("/rest/v1/"));
  return { client, reads, requests };
};

const session = () =>
  json({
    access_token: "user-token",
    refresh_token: "refresh",
    token_type: "bearer",
    expires_in: 3600,
    user: { id: "auth-1" },
  });

describe("createSessionFetch", () => {
  it("holds back reads until the installation is signed in", async () => {
    let signIn: (response: Response) => void = () => undefined;
    const { client, reads, requests } = setup(
      () => new Promise((resolve) => (signIn = resolve)),
    );
    const users = client.from("users").select("id");
    const rounds = client.from("events").select("id");
    const answers = Promise.all([users, rounds]);
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(reads()).toEqual([]);

    signIn(session());
    const [first, second] = await answers;
    expect(first).toMatchObject({ data: [{ id: "u1" }], error: null });
    expect(second).toMatchObject({ data: [{ id: "u1" }], error: null });
    expect(reads().map((r) => r.token)).toEqual([
      "Bearer user-token",
      "Bearer user-token",
    ]);
    expect(requests.filter((r) => r.path === "/auth/v1/signup")).toHaveLength(1);
  });

  it("fails instead of answering with an empty list when sign-in fails", async () => {
    const { client, reads } = setup(async () => json({ msg: "down" }, 500));
    const { data, error } = await client.from("users").select("id");
    expect(data).toBeNull();
    expect(error).toBeTruthy();
    expect(reads()).toEqual([]);
  });

  it("does not delay requests that already have the session", async () => {
    const { client, reads } = setup(async () => session());
    await client.auth.signInAnonymously();
    await client.rpc("claim_profile", { p_user_id: "u1" });
    expect(reads()).toEqual([
      { path: "/rest/v1/rpc/claim_profile", token: "Bearer user-token" },
    ]);
  });

  it("fails recognizably, and not like a lost answer, without a session", async () => {
    const { client, reads } = setup(async () => {
      throw new TypeError("Network request failed");
    });
    const { error } = await client.from("beers").insert({ id: "b1" });
    expect(reads()).toEqual([]);
    expect(isNotSignedInError(error)).toBe(true);
    expect(isUnansweredRequest(error)).toBe(false);

    const thrown = await createSessionFetch(
      jest.fn(),
      ANON_KEY,
      () => client,
    )("https://app.supabase.co/rest/v1/beers", {
      headers: { Authorization: `Bearer ${ANON_KEY}` },
    }).catch((e) => e);
    expect(thrown).toBeInstanceOf(Error);
    expect(isNotSignedInError(thrown)).toBe(true);
    expect(isUnansweredRequest(thrown)).toBe(false);
  });

  it.each([
    null,
    undefined,
    "Not signed in yet",
    new Error("Network request failed"),
    { message: "permission denied", code: "42501" },
  ])("does not take other errors for a missing session (%p)", (error) => {
    expect(isNotSignedInError(error)).toBe(false);
  });
});
