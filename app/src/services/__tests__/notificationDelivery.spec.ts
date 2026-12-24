import { processNotificationsBatch } from "@/services/notificationProcessor";
import { NotificationTemplates } from "@/services/notificationTemplates";

type Reply = { ok?: boolean; status?: number; body?: unknown; reject?: boolean };

const notification = (overrides: object = {}) => ({
  id: "n1",
  target_user: "u1",
  event_id: "e1",
  attempts: 0,
  payload: { type: "new_round", event_name: "Friday" },
  ...overrides,
});

/** In-memory Supabase REST + Expo push endpoints. */
const run = async (replies: {
  queue?: unknown[];
  user?: Reply;
  tokens?: Reply;
  push?: (token: string) => Reply;
  patch?: Reply;
}) => {
  const patches: any[] = [];
  const pushes: any[] = [];
  const deletedTokens: string[] = [];
  const respond = ({ ok = true, status = 200, body = null, reject }: Reply) => {
    if (reject) return Promise.reject(new Error("offline"));
    return Promise.resolve({
      ok,
      status,
      json: async () => {
        if (body === "invalid-json") throw new SyntaxError("json");
        return body;
      },
      text: async () => "",
    });
  };
  const fetchFn = jest.fn((url: string, init?: any) => {
    if (url.includes("/rpc/claim_pending_notifications")) {
      return respond({ ok: false, status: 404 });
    }
    if (init?.method === "DELETE" && url.includes("/device_tokens?")) {
      deletedTokens.push(url);
      return respond({ ok: true, status: 204, body: {} });
    }
    if (init?.method === "PATCH") {
      patches.push(JSON.parse(init.body));
      return respond(replies.patch ?? {});
    }
    if (url.includes("/notifications?")) {
      return respond({ body: replies.queue ?? [notification()] });
    }
    if (url.includes("/users?")) return respond(replies.user ?? { body: [{}] });
    if (url.includes("/device_tokens?")) {
      return respond(replies.tokens ?? { body: [{ token: "t1" }] });
    }
    const parsed = JSON.parse(init.body);
    if (Array.isArray(parsed)) {
      pushes.push(...parsed);
      const tickets: any[] = [];
      for (const message of parsed) {
        const reply = replies.push?.(message.to) ?? { body: { data: { status: "ok" } } };
        if (reply.reject) return Promise.reject(new Error("offline"));
        if (reply.body === "invalid-json") return respond(reply);
        const ticket = Array.isArray((reply.body as any)?.data)
          ? (reply.body as any).data[0]
          : (reply.body as any)?.data;
        tickets.push(ticket ?? { status: "ok" });
      }
      return respond({ body: { data: tickets } });
    }
    pushes.push(parsed);
    return respond(replies.push?.(parsed.to) ?? { body: { data: { status: "ok" } } });
  });
  const result = await processNotificationsBatch({
    fetchFn,
    supabaseUrl: "https://db.test/",
    serviceKey: "sb_secret_x",
  });
  return { result, patches, pushes, deletedTokens };
};

describe("push delivery failure handling", () => {
  it.each([
    ["network failure", { reject: true }],
    ["non-JSON answer", { body: "invalid-json" }],
    ["Expo error ticket", { body: { data: [{ status: "error" }] } }],
  ])("retries after a %s, up to three attempts", async (_name, reply) => {
    const first = await run({ push: () => reply });
    expect(first.patches).toEqual([{ attempts: 1 }]);
    expect(first.result.results[0].reason).toBe("send failures (will retry)");

    const last = await run({
      queue: [notification({ attempts: 2 })],
      push: () => reply,
    });
    expect(last.patches).toEqual([
      expect.objectContaining({ processed: true, attempts: 3 }),
    ]);
    expect(last.result.results[0].success).toBe(false);
  });

  it("does not crash the batch when bookkeeping requests fail", async () => {
    const failing = { patch: { reject: true } };
    await expect(run({ ...failing, push: () => ({ reject: true }) })).resolves.toMatchObject({
      result: { processed: 1 },
    });
    await expect(run({ ...failing, tokens: { ok: false } })).resolves.toMatchObject({
      result: { results: [{ reason: "failed to fetch tokens" }] },
    });
    await expect(run(failing)).resolves.toMatchObject({
      result: { results: [{ success: true }] },
    });
  });

  it("does not send when the profile answer is not JSON", async () => {
    const { pushes, patches } = await run({ user: { body: "invalid-json" } });
    expect(pushes).toEqual([]);
    expect(patches).toEqual([{ attempts: 1 }]);
  });

  it("respects an opt-out", async () => {
    const { pushes, result } = await run({
      user: { body: [{ notification_prefs: { new_round: false } }] },
    });
    expect(pushes).toEqual([]);
    expect(result.results[0].reason).toBe("disabled by preference");
  });

  // Guideline 4.5.4: the user may have opted out.
  it("does not send while preferences cannot be read", async () => {
    const { pushes } = await run({ user: { ok: false, status: 500 } });
    expect(pushes).toEqual([]);
  });

  it("retries only the devices that failed", async () => {
    const dead = { body: { data: { status: "error", details: { error: "DeviceNotRegistered" } } } };
    const tokens = { body: [{ token: "alive" }, { token: "dead" }] };
    const push = (token: string) => (token === "dead" ? dead : { body: { data: { status: "ok" } } });
    const received: string[] = [];
    for (const attempts of [0, 1]) {
      const { pushes, patches } = await run({
        queue: [notification({ attempts })],
        tokens,
        push,
      });
      received.push(...pushes.map((p) => p.to).filter((t) => t === "alive"));
      if (patches.some((p) => p.processed)) break;
    }
    expect(received).toEqual(["alive"]);
  });
});

describe("retry bookkeeping", () => {
  const ok = { body: { data: { status: "ok" } } };
  const busy = { body: { data: { status: "error" } } };
  const tokens = { body: [{ token: "a" }, { token: "b" }] };
  const queued = (attempts: number, retry_tokens?: string[]) => [
    notification({
      attempts,
      payload: { type: "new_round", event_name: "Friday", retry_tokens },
    }),
  ];

  it("retries a preference lookup, then gives up without sending", async () => {
    const user = { ok: false, status: 500 };
    const first = await run({ user });
    expect(first.patches).toEqual([{ attempts: 1 }]);

    const last = await run({ user, queue: queued(2) });
    expect(last.pushes).toEqual([]);
    expect(last.patches).toEqual([
      expect.objectContaining({ processed: true, attempts: 3 }),
    ]);
  });

  it("remembers the devices still to be reached", async () => {
    const { patches } = await run({
      tokens,
      push: (token) => (token === "a" ? ok : busy),
    });
    expect(patches).toEqual([
      {
        attempts: 1,
        payload: { type: "new_round", event_name: "Friday", retry_tokens: ["b"] },
      },
    ]);
  });

  it("sends a retry to the remembered registered devices only", async () => {
    const { pushes } = await run({ tokens, queue: queued(1, ["b", "foreign"]) });
    expect(pushes.map((p) => p.to)).toEqual(["b"]);
  });

  it("ignores a device list on a notification never sent before", async () => {
    const { pushes } = await run({ tokens, queue: queued(0, ["b"]) });
    expect(pushes.map((p) => p.to)).toEqual(["a", "b"]);
  });

  it("closes a notification when only dead devices fail and deletes dead tokens", async () => {
    const dead = {
      body: {
        data: [{ status: "error", details: { error: "DeviceNotRegistered" } }],
      },
    };
    const { patches, result, deletedTokens } = await run({ push: () => dead });
    expect(patches).toEqual([
      expect.objectContaining({ processed: true, attempts: 1 }),
    ]);
    expect(deletedTokens).toHaveLength(1);
    expect(deletedTokens[0]).toContain("user_id=eq.u1");
    expect(deletedTokens[0]).toContain("token=eq.t1");
    expect(result.results[0].success).toBe(false);
    expect(result.results[0].reason).toBe("device not registered");
  });

  it("claims via RPC when available and prevents payload.data from spoofing type/event_id", async () => {
    const sentBodies: any[] = [];
    const fetchFn = jest.fn(async (url: string, init?: any) => {
      if (url.includes("/rpc/claim_pending_notifications")) {
        return {
          ok: true,
          status: 200,
          json: async () => [
            notification({
              payload: {
                type: "admin_broadcast",
                title: "Hi",
                body: "Body",
                data: { type: "spoofed", event_id: "evil", custom: "ok" },
              },
            }),
          ],
          text: async () => "",
        };
      }
      if (url.includes("/users?")) {
        return { ok: true, status: 200, json: async () => [{}], text: async () => "" };
      }
      if (url.includes("/device_tokens?")) {
        return {
          ok: true,
          status: 200,
          json: async () => [{ token: "t1" }],
          text: async () => "",
        };
      }
      if (url.includes("exp.host")) {
        sentBodies.push({ body: JSON.parse(init.body), signal: init.signal });
        return {
          ok: true,
          status: 200,
          json: async () => ({ data: { status: "ok" } }),
          text: async () => "",
        };
      }
      return { ok: true, status: 200, json: async () => ({}), text: async () => "" };
    });

    await processNotificationsBatch({
      fetchFn,
      supabaseUrl: "https://db.test/",
      serviceKey: "sb_secret_x",
    });

    expect(sentBodies).toHaveLength(1);
    expect(sentBodies[0].signal).toBeInstanceOf(AbortSignal);
    expect(sentBodies[0].body.data).toEqual({
      custom: "ok",
      type: "admin_broadcast",
      event_id: "e1",
    });
  });

  it("logs a warning when a bookkeeping PATCH returns non-ok", async () => {
    const warnSpy = jest.spyOn(console, "warn").mockImplementation(() => undefined);
    try {
      await run({ patch: { ok: false, status: 500 } });
      expect(warnSpy).toHaveBeenCalledWith(
        expect.stringContaining("PATCH failed"),
      );
    } finally {
      warnSpy.mockRestore();
    }
  });
});

describe("notification templates", () => {
  it("builds the badge template with routing data", () => {
    expect(NotificationTemplates.newBadge("Early Bird")).toEqual({
      title: "🏆 New Achievement!",
      body: "You unlocked: Early Bird",
      sound: "default",
      priority: "high",
      data: { type: "badge", badgeName: "Early Bird" },
    });
  });
});
