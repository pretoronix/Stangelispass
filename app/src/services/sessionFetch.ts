import { signInAnonymouslyOnce, type AuthClient } from "./anonymousSession";

const urlOf = (input: unknown) =>
  typeof input === "string" ? input : ((input as Request).url ?? String(input));

/**
 * fetch for the Supabase client that sends database requests only with the
 * session of this installation. Without a session the server answers every list
 * with an empty one, which the app could not tell from "there is nothing": the
 * request waits for the sign-in and fails if there is none.
 */
export const createSessionFetch =
  (
    fetchFn: typeof fetch,
    anonKey: string,
    getClient: () => AuthClient,
  ): typeof fetch =>
  async (input, init) => {
    const headers = new Headers(init?.headers);
    if (
      !urlOf(input).includes("/rest/v1/") ||
      headers.get("Authorization") !== `Bearer ${anonKey}`
    ) {
      return fetchFn(input, init);
    }

    const client = getClient();
    const signedIn = await signInAnonymouslyOnce(client);
    const { data } = signedIn.ok ? await client.auth.getSession() : {};
    const token: string | undefined = data?.session?.access_token;
    // Nothing was sent, so this must not look like a lost answer.
    if (!token) throw new Error("Not signed in yet");
    headers.set("Authorization", `Bearer ${token}`);
    return fetchFn(input, { ...init, headers });
  };
