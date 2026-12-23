import { ExpoSecureStoreAdapter } from "@/services/storage";

/**
 * Load a fresh copy of the client module with the given Expo config extras.
 * (babel-preset-expo rewrites EXPO_PUBLIC_* reads to `expo/virtual/env`, which
 * Jest stubs, so the extras are the only configuration source here.)
 */
const loadClient = (extra: object = {}) => {
  let mod: any;
  let createClient: any;
  jest.isolateModules(() => {
    jest.doMock("expo-constants", () => ({ expoConfig: { extra } }));
    createClient = require("@supabase/supabase-js").createClient;
    mod = require("@/services/client");
  });
  return { ...mod, createClient };
};

describe("services/client", () => {
  afterEach(() => {
    jest.dontMock("expo-constants");
  });

  it("creates a persistent client from the app config", () => {
    const { createClient, isSupabaseConfigured } = loadClient({
      supabaseUrl: "https://app.supabase.co",
      supabaseAnonKey: "anon-key",
    });
    expect(isSupabaseConfigured).toBe(true);
    expect(createClient).toHaveBeenCalledWith(
      "https://app.supabase.co",
      "anon-key",
      {
        auth: {
          storage: expect.objectContaining({
            getItem: expect.any(Function),
            setItem: expect.any(Function),
            removeItem: expect.any(Function),
          }),
          autoRefreshToken: true,
          persistSession: true,
          detectSessionInUrl: false,
        },
        global: { fetch: expect.any(Function) },
      },
    );
    expect(Object.keys(ExpoSecureStoreAdapter)).toEqual([
      "getItem",
      "setItem",
      "removeItem",
    ]);
  });

  describe("without configuration (decision 0006: never crash)", () => {
    it("exports a noop client even in production", () => {
      const env = process.env as Record<string, string | undefined>;
      const previous = env.NODE_ENV;
      env.NODE_ENV = "production";
      try {
        const { supabase, isSupabaseConfigured, createClient } = loadClient();
        expect(isSupabaseConfigured).toBe(false);
        expect(createClient).not.toHaveBeenCalled();
        expect(supabase).toBeDefined();
      } finally {
        env.NODE_ENV = previous;
      }
    });

    it("resolves chained queries to an empty result", async () => {
      const { supabase } = loadClient();
      const empty = { data: null, error: null, count: 0 };
      await expect(
        supabase
          .from("beers")
          .select("*")
          .eq("a", 1)
          .neq("a", 2)
          .is("b", null)
          .match({})
          .filter("a", "eq", 1)
          .order("a")
          .limit(1)
          .maybeSingle(),
      ).resolves.toEqual(empty);
      await expect(
        supabase.from("beers").insert({}).select().single(),
      ).resolves.toEqual(empty);
      await expect(supabase.from("beers").upsert({})).resolves.toEqual(empty);
      await expect(supabase.from("beers").update({})).resolves.toEqual(empty);
      await expect(supabase.from("beers").delete()).resolves.toEqual(empty);
      await expect(supabase.rpc("claim_profile", {})).resolves.toEqual(empty);
      await expect(
        supabase.from("beers").select("*").catch(jest.fn()),
      ).resolves.toEqual(empty);
    });

    it("reports no session and tolerates realtime subscriptions", async () => {
      const { supabase } = loadClient();
      await expect(supabase.auth.getSession()).resolves.toEqual({
        data: null,
        error: null,
      });
      expect(supabase.auth.onAuthStateChange()).toEqual({ data: null });
      const channel = supabase
        .channel("c")
        .on("postgres_changes", {}, jest.fn())
        .subscribe();
      expect(() => channel.unsubscribe()).not.toThrow();
      expect(() => supabase.removeChannel(channel)).not.toThrow();
    });

    it("supports several chained realtime listeners", () => {
      const { supabase } = loadClient();
      expect(() =>
        supabase
          .channel("c")
          .on("postgres_changes", {}, jest.fn())
          .on("postgres_changes", {}, jest.fn())
          .subscribe(),
      ).not.toThrow();
    });

    it.each(["in", "or", "lt"])(
      "supports the %s filter used by the services",
      (method) => {
        const { supabase } = loadClient();
        expect(typeof supabase.from("beers").select("*")[method]).toBe(
          "function",
        );
      },
    );
  });
});
