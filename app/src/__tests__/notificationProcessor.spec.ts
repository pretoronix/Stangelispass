import { processNotificationsBatch } from "@/services/notificationProcessor";

/** A readable profile without stored preferences, i.e. the defaults apply. */
const noPrefsRow = {
  ok: true,
  status: 200,
  json: async (): Promise<any> => [{}],
  text: async (): Promise<string> => "[{}]",
};

describe("processNotificationsBatch", () => {
  test("no notifications -> processed 0", async () => {
    const calls: any[] = [];
    const fetchFn = jest.fn(async (url: string, init?: any) => {
      calls.push({ url, init });
      if (url.includes("/rest/v1/notifications")) {
        return {
          ok: true,
          status: 200,
          json: async (): Promise<any> => [],
          text: async (): Promise<string> => "[]",
        };
      }
      if (url.includes("/rest/v1/users?")) return noPrefsRow;
      return {
        ok: false,
        status: 404,
        json: async (): Promise<any> => null,
        text: async (): Promise<string> => "not found",
      };
    });

    const res = await processNotificationsBatch({
      fetchFn,
      supabaseUrl: "https://supabase.test",
      serviceKey: "key",
    });
    expect(res.processed).toBe(0);
    expect(res.results).toEqual([]);
  });

  test("tokens fetch failure -> attempts incremented", async () => {
    const notif = [{
        id: "n1",
        target_user: "u1",
        event_id: "e1",
        payload: { type: "new_round", event_name: "Friday" },
        attempts: 0,
      }];
    const calls: any[] = [];
    const fetchFn = jest.fn(async (url: string, init?: any) => {
      calls.push({ url, init });
      if (url.includes("/rest/v1/notifications")) {
        // First call: fetch notifications
        if (url.includes("processed=eq.false"))
          return {
            ok: true,
            status: 200,
            json: async (): Promise<any> => notif,
            text: async (): Promise<string> => JSON.stringify(notif),
          };
        // PATCH calls should be accepted
        if (init?.method === "PATCH")
          return {
            ok: true,
            status: 200,
            json: async (): Promise<any> => ({}),
            text: async (): Promise<string> => "{}",
          };
      }
      if (url.includes("/rest/v1/device_tokens")) {
        return {
          ok: false,
          status: 500,
          json: async (): Promise<any> => null,
          text: async (): Promise<string> => "db error",
        };
      }
      if (url.includes("/rest/v1/users?")) return noPrefsRow;
      return {
        ok: false,
        status: 404,
        json: async (): Promise<any> => null,
        text: async (): Promise<string> => "not found",
      };
    });

    const res = await processNotificationsBatch({
      fetchFn,
      supabaseUrl: "https://supabase.test",
      serviceKey: "key",
    });
    expect(res.processed).toBe(1);
    expect(res.results[0].success).toBe(false);
    expect(res.results[0].reason).toBe("failed to fetch tokens");

    // Ensure a PATCH to notifications was called (third call)
    const patchCall = calls.find(
      (c) =>
        c.init &&
        c.init.method === "PATCH" &&
        c.url.includes("/rest/v1/notifications?id=eq.n1"),
    );
    expect(patchCall).toBeTruthy();
  });

  test("no tokens -> mark processed", async () => {
    const notif = [{
        id: "n2",
        target_user: "u2",
        event_id: "e2",
        payload: { type: "new_round", event_name: "Friday" },
        attempts: 0,
      }];
    const calls: any[] = [];
    const fetchFn = jest.fn(async (url: string, init?: any) => {
      calls.push({ url, init });
      if (
        url.includes("/rest/v1/notifications") &&
        url.includes("processed=eq.false")
      ) {
        return {
          ok: true,
          status: 200,
          json: async (): Promise<any> => notif,
          text: async (): Promise<string> => JSON.stringify(notif),
        };
      }
      if (url.includes("/rest/v1/device_tokens")) {
        return {
          ok: true,
          status: 200,
          json: async (): Promise<any> => [],
          text: async (): Promise<string> => "[]",
        };
      }
      if (
        init?.method === "PATCH" &&
        url.includes("/rest/v1/notifications?id=eq.n2")
      ) {
        return {
          ok: true,
          status: 200,
          json: async (): Promise<any> => ({ processed: true }),
          text: async (): Promise<string> => "{}",
        };
      }
      if (url.includes("/rest/v1/users?")) return noPrefsRow;
      return {
        ok: false,
        status: 404,
        json: async (): Promise<any> => null,
        text: async (): Promise<string> => "not found",
      };
    });

    const res = await processNotificationsBatch({
      fetchFn,
      supabaseUrl: "https://supabase.test",
      serviceKey: "key",
    });
    expect(res.processed).toBe(1);
    expect(res.results[0].success).toBe(true);
    expect(res.results[0].reason).toBe("no tokens");

    const patchCall = calls.find(
      (c) =>
        c.init &&
        c.init.method === "PATCH" &&
        c.url.includes("/rest/v1/notifications?id=eq.n2"),
    );
    expect(patchCall).toBeTruthy();
  });

  test.each([
    ["leader_change", { type: "leader_change" }],
    ["milestone", { type: "milestone", milestone: 10, user_id: "u4" }],
    ["unknown type", { type: "weird" }],
    ["legacy row without payload", null],
  ])(
    "retired/unknown type (%s) -> marked processed, never sent (Guideline 1.4.3)",
    async (_label, payload) => {
      const notif = [
        {
          id: "n4",
          event_id: "e4",
          target_user: "u4",
          new_leader: "u4",
          payload,
          attempts: 0,
        },
      ];
      const calls: any[] = [];
      const fetchFn = jest.fn(async (url: string, init?: any) => {
        calls.push({ url, init });
        if (url.includes("/rpc/claim_pending_notifications")) {
          return {
            ok: false,
            status: 404,
            json: async (): Promise<any> => null,
            text: async (): Promise<string> => "not found",
          };
        }
        if (url.includes("processed=eq.false")) {
          return {
            ok: true,
            status: 200,
            json: async (): Promise<any> => notif,
            text: async (): Promise<string> => JSON.stringify(notif),
          };
        }
        return {
          ok: true,
          status: 200,
          json: async (): Promise<any> => [{ token: "t4" }],
          text: async (): Promise<string> => "[]",
        };
      });

      const res = await processNotificationsBatch({
        fetchFn,
        supabaseUrl: "https://supabase.test",
        serviceKey: "key",
      });
      expect(res.processed).toBe(1);
      expect(res.results[0].success).toBe(true);
      expect(res.results[0].reason).toBe("retired notification type");
      expect(calls.some((c) => c.url.includes("exp.host"))).toBe(false);
      expect(calls.some((c) => c.url.includes("/rest/v1/device_tokens"))).toBe(
        false,
      );
      const patch = calls.find(
        (c) =>
          c.init?.method === "PATCH" &&
          c.url.includes("/rest/v1/notifications?id=eq.n4"),
      );
      expect(JSON.parse(patch.init.body).processed).toBe(true);
    },
  );

  test("admin_broadcast sends push using payload fields", async () => {
    const notif = [
      {
        id: "n9",
        event_id: "e9",
        target_user: "u9",
        payload: {
          type: "admin_broadcast",
          title: "Admin",
          body: "Hello",
          data: { foo: "bar" },
          sound: "default",
          priority: "high",
        },
        attempts: 0,
      },
    ];
    const tokens = [{ token: "t9" }];
    const calls: any[] = [];
    const fetchFn = jest.fn(async (url: string, init?: any) => {
      calls.push({ url, init });
      if (
        url.includes("/rest/v1/notifications") &&
        url.includes("processed=eq.false")
      ) {
        return {
          ok: true,
          status: 200,
          json: async (): Promise<any> => notif,
          text: async (): Promise<string> => JSON.stringify(notif),
        };
      }
      if (url.includes("/rest/v1/users?id=eq.u9")) {
        return {
          ok: true,
          status: 200,
          json: async (): Promise<any> => [
            {
              notification_prefs: {
                admin_broadcasts: true,
                new_round: true,
              },
            },
          ],
          text: async (): Promise<string> => "[]",
        };
      }
      if (url.includes("/rest/v1/device_tokens")) {
        return {
          ok: true,
          status: 200,
          json: async (): Promise<any> => tokens,
          text: async (): Promise<string> => JSON.stringify(tokens),
        };
      }
      if (url.includes("exp.host")) {
        return {
          ok: true,
          status: 200,
          json: async (): Promise<any> => ({ data: "ok" }),
          text: async (): Promise<string> => "{}",
        };
      }
      if (
        init?.method === "PATCH" &&
        url.includes("/rest/v1/notifications?id=eq.n9")
      ) {
        return {
          ok: true,
          status: 200,
          json: async (): Promise<any> => ({ processed: true }),
          text: async (): Promise<string> => "{}",
        };
      }
      if (url.includes("/rest/v1/users?")) return noPrefsRow;
      return {
        ok: false,
        status: 404,
        json: async (): Promise<any> => null,
        text: async (): Promise<string> => "not found",
      };
    });

    const res = await processNotificationsBatch({
      fetchFn,
      supabaseUrl: "https://supabase.test",
      serviceKey: "key",
    });
    expect(res.processed).toBe(1);
    expect(res.results[0].success).toBe(true);
    const pushCall = calls.find((c) => c.url.includes("exp.host"));
    expect(pushCall.init.body).toContain('"title":"Admin"');
    expect(pushCall.init.body).toContain('"type":"admin_broadcast"');
  });

  test("missing recipient -> mark processed and skip send", async () => {
    const notif = [
      {
        id: "n6",
        event_id: "e6",
        payload: { type: "admin_broadcast", title: "Hi", body: "Yo" },
        attempts: 0,
      },
    ];
    const calls: any[] = [];
    const fetchFn = jest.fn(async (url: string, init?: any) => {
      calls.push({ url, init });
      if (
        url.includes("/rest/v1/notifications") &&
        url.includes("processed=eq.false")
      ) {
        return {
          ok: true,
          status: 200,
          json: async (): Promise<any> => notif,
          text: async (): Promise<string> => JSON.stringify(notif),
        };
      }
      if (
        init?.method === "PATCH" &&
        url.includes("/rest/v1/notifications?id=eq.n6")
      ) {
        return {
          ok: true,
          status: 200,
          json: async (): Promise<any> => ({ processed: true }),
          text: async (): Promise<string> => "{}",
        };
      }
      if (url.includes("/rest/v1/users?")) return noPrefsRow;
      return {
        ok: false,
        status: 404,
        json: async (): Promise<any> => null,
        text: async (): Promise<string> => "not found",
      };
    });

    const res = await processNotificationsBatch({
      fetchFn,
      supabaseUrl: "https://supabase.test",
      serviceKey: "key",
    });
    expect(res.processed).toBe(1);
    expect(res.results[0].success).toBe(false);
    expect(res.results[0].reason).toBe("missing recipient");
    expect(calls.some((c) => c.url.includes("/rest/v1/device_tokens"))).toBe(
      false,
    );
  });

  test("markProcessed failures are tolerated", async () => {
    const notif = [
      {
        id: "n11",
        event_id: "e11",
        payload: { type: "admin_broadcast", title: "Hi", body: "Yo" },
        attempts: 0,
      },
    ];
    const calls: any[] = [];
    const fetchFn = jest.fn(async (url: string, init?: any) => {
      calls.push({ url, init });
      if (
        url.includes("/rest/v1/notifications") &&
        url.includes("processed=eq.false")
      ) {
        return {
          ok: true,
          status: 200,
          json: async (): Promise<any> => notif,
          text: async (): Promise<string> => JSON.stringify(notif),
        };
      }
      if (
        init?.method === "PATCH" &&
        url.includes("/rest/v1/notifications?id=eq.n11")
      ) {
        throw new Error("patch failed");
      }
      if (url.includes("/rest/v1/users?")) return noPrefsRow;
      return {
        ok: false,
        status: 404,
        json: async (): Promise<any> => null,
        text: async (): Promise<string> => "not found",
      };
    });

    const res = await processNotificationsBatch({
      fetchFn,
      supabaseUrl: "https://supabase.test",
      serviceKey: "key",
    });
    expect(res.processed).toBe(1);
    expect(res.results[0].success).toBe(false);
    expect(res.results[0].reason).toBe("missing recipient");
  });

  test("prefs fetch failure -> nothing sent, left queued for retry", async () => {
    const notif = [{
        id: "n7",
        target_user: "u7",
        event_id: "e7",
        payload: { type: "new_round", event_name: "Friday" },
        attempts: 0,
      }];
    const calls: any[] = [];
    const fetchFn = jest.fn(async (url: string, init?: any) => {
      calls.push({ url, init });
      if (
        url.includes("/rest/v1/notifications") &&
        url.includes("processed=eq.false")
      ) {
        return {
          ok: true,
          status: 200,
          json: async (): Promise<any> => notif,
          text: async (): Promise<string> => JSON.stringify(notif),
        };
      }
      if (url.includes("/rest/v1/users?id=eq.u7")) {
        return {
          ok: false,
          status: 404,
          json: async (): Promise<any> => null,
          text: async (): Promise<string> => "not found",
        };
      }
      if (url.includes("/rest/v1/device_tokens")) {
        return {
          ok: true,
          status: 200,
          json: async (): Promise<any> => [],
          text: async (): Promise<string> => "[]",
        };
      }
      if (
        init?.method === "PATCH" &&
        url.includes("/rest/v1/notifications?id=eq.n7")
      ) {
        return {
          ok: true,
          status: 200,
          json: async (): Promise<any> => ({ processed: true }),
          text: async (): Promise<string> => "{}",
        };
      }
      if (url.includes("/rest/v1/users?")) return noPrefsRow;
      return {
        ok: false,
        status: 404,
        json: async (): Promise<any> => null,
        text: async (): Promise<string> => "not found",
      };
    });

    const res = await processNotificationsBatch({
      fetchFn,
      supabaseUrl: "https://supabase.test",
      serviceKey: "key",
    });
    expect(res.processed).toBe(1);
    expect(res.results[0].success).toBe(false);
    expect(res.results[0].reason).toBe("failed to fetch preferences");
    expect(calls.some((c) => c.url.includes("/rest/v1/device_tokens"))).toBe(
      false,
    );
    const patch = calls.find((c) => c.init?.method === "PATCH");
    expect(JSON.parse(patch.init.body)).toEqual({ attempts: 1 });
  });

  test("new_round disabled by new_round pref -> skip send and mark processed", async () => {
    const notif = [
      {
        id: "n5",
        event_id: "e5",
        target_user: "u5",
        payload: { type: "new_round", event_name: "Friday Night" },
        attempts: 0,
      },
    ];
    const calls: any[] = [];
    const fetchFn = jest.fn(async (url: string, init?: any) => {
      calls.push({ url, init });
      if (
        url.includes("/rest/v1/notifications") &&
        url.includes("processed=eq.false")
      ) {
        return {
          ok: true,
          status: 200,
          json: async (): Promise<any> => notif,
          text: async (): Promise<string> => JSON.stringify(notif),
        };
      }
      if (url.includes("/rest/v1/users?id=eq.u5")) {
        return {
          ok: true,
          status: 200,
          json: async (): Promise<any> => [
            {
              notification_prefs: {
                admin_broadcasts: true,
                new_round: false,
              },
            },
          ],
          text: async (): Promise<string> => "[]",
        };
      }
      if (
        init?.method === "PATCH" &&
        url.includes("/rest/v1/notifications?id=eq.n5")
      ) {
        return {
          ok: true,
          status: 200,
          json: async (): Promise<any> => ({ processed: true }),
          text: async (): Promise<string> => "{}",
        };
      }
      if (url.includes("/rest/v1/users?")) return noPrefsRow;
      return {
        ok: false,
        status: 404,
        json: async (): Promise<any> => null,
        text: async (): Promise<string> => "not found",
      };
    });

    const res = await processNotificationsBatch({
      fetchFn,
      supabaseUrl: "https://supabase.test",
      serviceKey: "key",
    });
    expect(res.processed).toBe(1);
    expect(res.results[0].success).toBe(true);
    expect(res.results[0].reason).toBe("disabled by preference");
    expect(calls.some((c) => c.url.includes("/rest/v1/device_tokens"))).toBe(
      false,
    );
  });

  test("sends pushes and marks processed", async () => {
    const notif = [{
        id: "n3",
        target_user: "u3",
        event_id: "e3",
        payload: { type: "new_round", event_name: "Friday" },
        attempts: 0,
      }];
    const tokens = [{ token: "t1" }, { token: "t2" }];
    const calls: any[] = [];
    const fetchFn = jest.fn(async (url: string, init?: any) => {
      calls.push({ url, init });
      if (
        url.includes("/rest/v1/notifications") &&
        url.includes("processed=eq.false")
      ) {
        return {
          ok: true,
          status: 200,
          json: async (): Promise<any> => notif,
          text: async (): Promise<string> => JSON.stringify(notif),
        };
      }
      if (url.includes("/rest/v1/device_tokens")) {
        return {
          ok: true,
          status: 200,
          json: async (): Promise<any> => tokens,
          text: async (): Promise<string> => JSON.stringify(tokens),
        };
      }
      if (url.includes("exp.host")) {
        return {
          ok: true,
          status: 200,
          json: async (): Promise<any> => ({ data: "ok" }),
          text: async (): Promise<string> => "{}",
        };
      }
      if (
        init?.method === "PATCH" &&
        url.includes("/rest/v1/notifications?id=eq.n3")
      ) {
        return {
          ok: true,
          status: 200,
          json: async (): Promise<any> => ({ processed: true }),
          text: async (): Promise<string> => "{}",
        };
      }
      if (url.includes("/rest/v1/users?")) return noPrefsRow;
      return {
        ok: false,
        status: 404,
        json: async (): Promise<any> => null,
        text: async (): Promise<string> => "not found",
      };
    });

    const res = await processNotificationsBatch({
      fetchFn,
      supabaseUrl: "https://supabase.test",
      serviceKey: "key",
    });
    expect(res.processed).toBe(1);
    expect(res.results[0].success).toBe(true);
    expect(Array.isArray(res.results[0].sendResults)).toBe(true);
    // ensure both tokens were sent in a single batched Expo POST
    const pushCalls = calls.filter((c) => c.url.includes("exp.host"));
    expect(pushCalls.length).toBe(1);
    expect(JSON.parse(pushCalls[0].init.body)).toHaveLength(2);

    const patchCall = calls.find(
      (c) =>
        c.init &&
        c.init.method === "PATCH" &&
        c.url.includes("/rest/v1/notifications?id=eq.n3"),
    );
    expect(patchCall).toBeTruthy();
  });

  // Helper that fails the Expo push send for a given notification, so we can
  // exercise the retry / give-up branches.
  const makeSendFailureFetch = (notif: any[], calls: any[]) =>
    jest.fn(async (url: string, init?: any) => {
      calls.push({ url, init });
      if (
        url.includes("/rest/v1/notifications") &&
        url.includes("processed=eq.false")
      ) {
        return {
          ok: true,
          status: 200,
          json: async (): Promise<any> => notif,
          text: async (): Promise<string> => JSON.stringify(notif),
        };
      }
      if (url.includes("/rest/v1/device_tokens")) {
        return {
          ok: true,
          status: 200,
          json: async (): Promise<any> => [{ token: "tok" }],
          text: async (): Promise<string> => "[]",
        };
      }
      if (url.includes("exp.host")) {
        // Expo reports a per-message error -> counts as a failed send.
        return {
          ok: true,
          status: 200,
          json: async (): Promise<any> => ({ error: "DeviceNotRegistered" }),
          text: async (): Promise<string> => "{}",
        };
      }
      if (init?.method === "PATCH") {
        return {
          ok: true,
          status: 200,
          json: async (): Promise<any> => ({}),
          text: async (): Promise<string> => "{}",
        };
      }
      if (url.includes("/rest/v1/users?")) return noPrefsRow;
      return {
        ok: false,
        status: 404,
        json: async (): Promise<any> => null,
        text: async (): Promise<string> => "not found",
      };
    });

  test("transient send failure -> bumps attempts and leaves processed=false for retry", async () => {
    const notif = [
      {
        id: "n12",
        target_user: "u12",
        event_id: "e12",
        payload: { type: "new_round", event_name: "Friday" },
        attempts: 0,
      },
    ];
    const calls: any[] = [];
    const fetchFn = makeSendFailureFetch(notif, calls);

    const res = await processNotificationsBatch({
      fetchFn,
      supabaseUrl: "https://supabase.test",
      serviceKey: "key",
    });

    expect(res.results[0].success).toBe(false);
    expect(res.results[0].reason).toBe("send failures (will retry)");

    const patchCall = calls.find(
      (c) =>
        c.init?.method === "PATCH" &&
        c.url.includes("/rest/v1/notifications?id=eq.n12"),
    );
    expect(patchCall).toBeTruthy();
    const body = JSON.parse(patchCall.init.body);
    // Attempts bumped, but NOT marked processed -> next run will retry.
    expect(body.attempts).toBe(1);
    expect(body.processed).toBeUndefined();
  });

  test("send failure after exhausting retries -> marks processed and gives up", async () => {
    const notif = [
      {
        id: "n13",
        target_user: "u13",
        event_id: "e13",
        payload: { type: "new_round", event_name: "Friday" },
        attempts: 2,
      },
    ];
    const calls: any[] = [];
    const fetchFn = makeSendFailureFetch(notif, calls);

    const res = await processNotificationsBatch({
      fetchFn,
      supabaseUrl: "https://supabase.test",
      serviceKey: "key",
    });

    expect(res.results[0].success).toBe(false);
    expect(res.results[0].reason).toBe("send failures (retries exhausted)");

    const patchCall = calls.find(
      (c) =>
        c.init?.method === "PATCH" &&
        c.url.includes("/rest/v1/notifications?id=eq.n13"),
    );
    expect(patchCall).toBeTruthy();
    const body = JSON.parse(patchCall.init.body);
    // Retry budget exhausted (attempts 2 -> 3 == MAX) -> mark processed.
    expect(body.processed).toBe(true);
  });

  test("event_poll sends push with poll_id and payload fields", async () => {
    const notif = [
      {
        id: "n14",
        event_id: "e14",
        target_user: "u14",
        payload: {
          type: "event_poll",
          title: "Next round?",
          body: "Vote now",
          poll_id: "p14",
          data: { extra: "val" },
          sound: "default",
          priority: "high",
        },
        attempts: 0,
      },
    ];
    const calls: any[] = [];
    const fetchFn = jest.fn(async (url: string, init?: any) => {
      calls.push({ url, init });
      if (url.includes("processed=eq.false")) {
        return {
          ok: true,
          status: 200,
          json: async (): Promise<any> => notif,
          text: async (): Promise<string> => JSON.stringify(notif),
        };
      }
      if (url.includes("/rest/v1/users?id=eq.u14")) {
        return {
          ok: true,
          status: 200,
          json: async (): Promise<any> => [
            {
              notification_prefs: {
                admin_broadcasts: true,
                new_round: false,
              },
            },
          ],
          text: async (): Promise<string> => "[]",
        };
      }
      if (url.includes("/rest/v1/device_tokens")) {
        return {
          ok: true,
          status: 200,
          json: async (): Promise<any> => [{ token: "t14" }],
          text: async (): Promise<string> => "[]",
        };
      }
      if (url.includes("exp.host")) {
        return {
          ok: true,
          status: 200,
          json: async (): Promise<any> => ({ data: [{ status: "ok" }] }),
          text: async (): Promise<string> => "{}",
        };
      }
      if (init?.method === "PATCH") {
        return {
          ok: true,
          status: 200,
          json: async (): Promise<any> => ({ processed: true }),
          text: async (): Promise<string> => "{}",
        };
      }
      if (url.includes("/rest/v1/users?")) return noPrefsRow;
      return {
        ok: false,
        status: 404,
        json: async (): Promise<any> => null,
        text: async (): Promise<string> => "not found",
      };
    });

    const res = await processNotificationsBatch({
      fetchFn,
      supabaseUrl: "https://supabase.test",
      serviceKey: "key",
    });

    expect(res.processed).toBe(1);
    expect(res.results[0].success).toBe(true);
    const pushCall = calls.find((c) => c.url.includes("exp.host"));
    expect(pushCall).toBeTruthy();
    const sent = JSON.parse(pushCall.init.body);
    expect(sent.title).toBe("Next round?");
    expect(sent.body).toBe("Vote now");
    expect(sent.data).toEqual({
      type: "event_poll",
      event_id: "e14",
      poll_id: "p14",
      extra: "val",
    });
    expect(sent.sound).toBe("default");
    expect(sent.priority).toBe("high");
  });

  test("event_poll uses default title when omitted", async () => {
    const notif = [
      {
        id: "n14b",
        event_id: "e14b",
        target_user: "u14b",
        payload: {
          type: "event_poll",
          poll_id: "p14b",
        },
        attempts: 0,
      },
    ];
    const calls: any[] = [];
    const fetchFn = jest.fn(async (url: string, init?: any) => {
      calls.push({ url, init });
      if (url.includes("/rpc/claim_pending_notifications")) {
        return {
          ok: false,
          status: 404,
          json: async (): Promise<any> => null,
          text: async (): Promise<string> => "not found",
        };
      }
      if (url.includes("processed=eq.false")) {
        return {
          ok: true,
          status: 200,
          json: async (): Promise<any> => notif,
          text: async (): Promise<string> => JSON.stringify(notif),
        };
      }
      if (url.includes("/rest/v1/device_tokens")) {
        return {
          ok: true,
          status: 200,
          json: async (): Promise<any> => [{ token: "t14b" }],
          text: async (): Promise<string> => "[]",
        };
      }
      if (url.includes("exp.host")) {
        return {
          ok: true,
          status: 200,
          json: async (): Promise<any> => ({ data: { status: "ok" } }),
          text: async (): Promise<string> => "{}",
        };
      }
      return {
        ok: true,
        status: 200,
        json: async (): Promise<any> => ({}),
        text: async (): Promise<string> => "{}",
      };
    });

    const res = await processNotificationsBatch({
      fetchFn,
      supabaseUrl: "https://supabase.test",
      serviceKey: "key",
    });

    expect(res.results[0].success).toBe(true);
    const pushCall = calls.find((c) => c.url.includes("exp.host"));
    const sent = JSON.parse(pushCall.init.body);
    expect(sent.title).toBe("New poll");
    expect(sent.body).toBe("");
    expect(sent.data).toEqual({
      type: "event_poll",
      event_id: "e14b",
      poll_id: "p14b",
    });
  });

  test("event_poll disabled by admin_broadcasts pref -> skip send and mark processed", async () => {
    const notif = [
      {
        id: "n15",
        event_id: "e15",
        target_user: "u15",
        payload: { type: "event_poll", poll_id: "p15" },
        attempts: 0,
      },
    ];
    const calls: any[] = [];
    const fetchFn = jest.fn(async (url: string, init?: any) => {
      calls.push({ url, init });
      if (url.includes("processed=eq.false")) {
        return {
          ok: true,
          status: 200,
          json: async (): Promise<any> => notif,
          text: async (): Promise<string> => JSON.stringify(notif),
        };
      }
      if (url.includes("/rest/v1/users?id=eq.u15")) {
        return {
          ok: true,
          status: 200,
          json: async (): Promise<any> => [
            {
              notification_prefs: {
                admin_broadcasts: false,
                new_round: true,
              },
            },
          ],
          text: async (): Promise<string> => "[]",
        };
      }
      if (init?.method === "PATCH") {
        return {
          ok: true,
          status: 200,
          json: async (): Promise<any> => ({ processed: true }),
          text: async (): Promise<string> => "{}",
        };
      }
      if (url.includes("/rest/v1/users?")) return noPrefsRow;
      return {
        ok: false,
        status: 404,
        json: async (): Promise<any> => null,
        text: async (): Promise<string> => "not found",
      };
    });

    const res = await processNotificationsBatch({
      fetchFn,
      supabaseUrl: "https://supabase.test",
      serviceKey: "key",
    });

    expect(res.results[0].success).toBe(true);
    expect(res.results[0].reason).toBe("disabled by preference");
    expect(calls.some((c) => c.url.includes("/rest/v1/device_tokens"))).toBe(
      false,
    );
  });

  test.each([
    ["single error ticket object", { data: { status: "error", message: "bad" } }],
    [
      "ticket array containing error",
      { data: [{ status: "ok" }, { status: "error", message: "not reg" }] },
    ],
  ])(
    "Expo HTTP 200 per-ticket error (%s) -> treated as failed send",
    async (_label, expoBody) => {
      const notif = [
        {
          id: "n16",
          target_user: "u16",
          event_id: "e16",
          payload: { type: "new_round", event_name: "Friday" },
          attempts: 0,
        },
      ];
      const calls: any[] = [];
      const fetchFn = jest.fn(async (url: string, init?: any) => {
        calls.push({ url, init });
        if (url.includes("processed=eq.false")) {
          return {
            ok: true,
            status: 200,
            json: async (): Promise<any> => notif,
            text: async (): Promise<string> => JSON.stringify(notif),
          };
        }
        if (url.includes("/rest/v1/users?")) return noPrefsRow;
        if (url.includes("/rest/v1/device_tokens")) {
          return {
            ok: true,
            status: 200,
            json: async (): Promise<any> => [{ token: "t16" }],
            text: async (): Promise<string> => "[]",
          };
        }
        if (url.includes("exp.host")) {
          return {
            ok: true,
            status: 200,
            json: async (): Promise<any> => expoBody,
            text: async (): Promise<string> => JSON.stringify(expoBody),
          };
        }
        if (init?.method === "PATCH") {
          return {
            ok: true,
            status: 200,
            json: async (): Promise<any> => ({}),
            text: async (): Promise<string> => "{}",
          };
        }
        return {
          ok: false,
          status: 404,
          json: async (): Promise<any> => null,
          text: async (): Promise<string> => "not found",
        };
      });

      const res = await processNotificationsBatch({
        fetchFn,
        supabaseUrl: "https://supabase.test",
        serviceKey: "key",
      });

      expect(res.results[0].success).toBe(false);
      expect(res.results[0].failedCount).toBe(1);
      expect(res.results[0].reason).toBe("send failures (will retry)");
      const patchCall = calls.find(
        (c) =>
          c.init?.method === "PATCH" &&
          c.url.includes("/rest/v1/notifications?id=eq.n16"),
      );
      const body = JSON.parse(patchCall.init.body);
      expect(body.attempts).toBe(1);
      expect(body.processed).toBeUndefined();
    },
  );

  test("tokens fetch failure after exhausting retries -> marks processed", async () => {
    const notif = [
      {
        id: "n17",
        target_user: "u17",
        event_id: "e17",
        payload: { type: "new_round", event_name: "Friday" },
        attempts: 2,
      },
    ];
    const calls: any[] = [];
    const fetchFn = jest.fn(async (url: string, init?: any) => {
      calls.push({ url, init });
      if (url.includes("processed=eq.false")) {
        return {
          ok: true,
          status: 200,
          json: async (): Promise<any> => notif,
          text: async (): Promise<string> => JSON.stringify(notif),
        };
      }
      if (url.includes("/rest/v1/device_tokens")) {
        return {
          ok: false,
          status: 500,
          json: async (): Promise<any> => null,
          text: async (): Promise<string> => "db error",
        };
      }
      if (init?.method === "PATCH") {
        return {
          ok: true,
          status: 200,
          json: async (): Promise<any> => ({}),
          text: async (): Promise<string> => "{}",
        };
      }
      if (url.includes("/rest/v1/users?")) return noPrefsRow;
      return {
        ok: false,
        status: 404,
        json: async (): Promise<any> => null,
        text: async (): Promise<string> => "not found",
      };
    });

    const res = await processNotificationsBatch({
      fetchFn,
      supabaseUrl: "https://supabase.test",
      serviceKey: "key",
    });

    expect(res.results[0].success).toBe(false);
    expect(res.results[0].reason).toBe(
      "failed to fetch tokens (retries exhausted)",
    );
    const patchCall = calls.find(
      (c) =>
        c.init?.method === "PATCH" &&
        c.url.includes("/rest/v1/notifications?id=eq.n17"),
    );
    expect(patchCall).toBeTruthy();
    const body = JSON.parse(patchCall.init.body);
    expect(body.processed).toBe(true);
    expect(body.attempts).toBe(3);
  });
});
