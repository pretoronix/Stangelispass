// Use `jest.Mock` directly to avoid importing type-only modules in this environment.

// Helpers to load the module with per-test mocks.
const loadModule = async (opts: {
  platformOS: "web" | "ios" | "android";
  isDevice: boolean;
  permissions?: { existing: string; requested: string };
  token?: string | null;
  upsertError?: any;
  deleteError?: any;
  membershipRole?: "owner" | "admin" | "member" | null;
  senderName?: string | null;
  senderIsAdmin?: boolean;
  members?: { user_id: string }[];
  beerRows?: { user_id: string }[];
  queued?: number;
  insertError?: any;
}) => {
  jest.resetModules();

  jest.doMock("react-native", () => {
    return {
      Platform: { OS: opts.platformOS },
    };
  });

  jest.doMock("expo-device", () => ({ isDevice: opts.isDevice }));

  jest.doMock("expo-notifications", () => ({
    AndroidImportance: { DEFAULT: 3 },
    setNotificationChannelAsync: jest.fn(async () => undefined),
    getPermissionsAsync: jest.fn(async () => ({
      status: opts.permissions?.existing ?? "granted",
    })),
    requestPermissionsAsync: jest.fn(async () => ({
      status: opts.permissions?.requested ?? "granted",
    })),
    getExpoPushTokenAsync: jest.fn(async () => ({
      data: opts.token ?? "ExponentPushToken[test]",
    })),
    // Cover transforms that wrap CommonJS exports under `default` or `default.default`.
    default: {
      AndroidImportance: { DEFAULT: 3 },
      setNotificationChannelAsync: jest.fn(async () => undefined),
      getPermissionsAsync: jest.fn(async () => ({
        status: opts.permissions?.existing ?? "granted",
      })),
      requestPermissionsAsync: jest.fn(async () => ({
        status: opts.permissions?.requested ?? "granted",
      })),
      getExpoPushTokenAsync: jest.fn(async () => ({
        data: opts.token ?? "ExponentPushToken[test]",
      })),
      default: {
        AndroidImportance: { DEFAULT: 3 },
        setNotificationChannelAsync: jest.fn(async () => undefined),
        getPermissionsAsync: jest.fn(async () => ({
          status: opts.permissions?.existing ?? "granted",
        })),
        requestPermissionsAsync: jest.fn(async () => ({
          status: opts.permissions?.requested ?? "granted",
        })),
        getExpoPushTokenAsync: jest.fn(async () => ({
          data: opts.token ?? "ExponentPushToken[test]",
        })),
      },
    },
  }));

  const fromCalls: { table: string; args?: any }[] = [];
  const rpcCalls: { name: string; params: any }[] = [];

  const supabase = {
    from: jest.fn((table: string) => {
      fromCalls.push({ table });

      if (table === "event_memberships") {
        return {
          select: jest.fn().mockReturnThis(),
          eq: jest.fn().mockReturnThis(),
          maybeSingle: jest.fn(async () => ({
            data: opts.membershipRole ? { role: opts.membershipRole } : null,
            error: null,
          })),
        };
      }

      if (table === "users") {
        const builder: any = {
          select: jest.fn(() => builder),
          eq: jest.fn(() => builder),
          single: jest.fn(async () => ({
            data: opts.senderName
              ? { name: opts.senderName, is_admin: !!opts.senderIsAdmin }
              : null,
            error: null,
          })),
        };
        return builder;
      }

      if (table === "beers") {
        return {
          select: jest.fn().mockReturnValue({
            eq: jest.fn(async () => ({
              data: opts.beerRows ?? [],
              error: null,
            })),
          }),
        };
      }

      if (table === "notifications") {
        return {
          insert: jest.fn(async (payload: any) => {
            fromCalls.push({ table: "notifications.insert", args: payload });
            return { error: opts.insertError ?? null };
          }),
        };
      }

      return {};
    }),
    // `device_tokens` ist seit Migration 20261219000100_rls_hardening.sql für den Anon-Key
    // gesperrt — Push-Token aller Nutzer waren vorher öffentlich lesbar.
    // Registrierung und Abmeldung laufen deshalb über SECURITY-DEFINER-RPCs.
    rpc: jest.fn(async (name: string, params: any) => {
      rpcCalls.push({ name, params });
      if (name === "register_device_token") {
        return { data: null, error: opts.upsertError ?? null };
      }
      if (name === "unregister_device_token") {
        return { data: null, error: opts.deleteError ?? null };
      }
      // `notifications` is locked for clients (20261219000600_rls_owner_policies.sql);
      // broadcasts/new-round notices go through an RPC that checks the sender.
      if (name === "enqueue_event_notifications") {
        if (opts.insertError) return { data: null, error: opts.insertError };
        return { data: opts.queued ?? 0, error: null };
      }
      return { data: null, error: null };
    }),
  };

  jest.doMock("../supabase", () => ({ supabase }));
  jest.doMock("../events", () => ({
    getEventMembers: jest.fn(async () => opts.members ?? []),
  }));

  const logger = require("@/utils/logger") as {
    reportError: jest.Mock;
    logExpected: jest.Mock;
  };

  // Require after mocks are in place (Jest in this repo does not support TS dynamic import()).

  const mod = require("../notifications");
  return { mod, supabase, fromCalls, rpcCalls, logger };
};

describe("services/notifications", () => {
  it("registerForPushNotificationsAsync returns null on web and logs expected", async () => {
    const { mod, supabase, logger } = await loadModule({
      platformOS: "web",
      isDevice: true,
    });

    const token = await mod.registerForPushNotificationsAsync("u1");
    expect(token).toBeNull();
    expect(logger.logExpected).toHaveBeenCalled();
    expect((supabase.from as unknown as jest.Mock).mock.calls.length).toBe(0);
  });

  it("registerForPushNotificationsAsync returns null on simulator and logs expected", async () => {
    const { mod, supabase, logger } = await loadModule({
      platformOS: "ios",
      isDevice: false,
    });

    const token = await mod.registerForPushNotificationsAsync("u1");
    expect(token).toBeNull();
    expect(logger.logExpected).toHaveBeenCalled();
    expect((supabase.from as unknown as jest.Mock).mock.calls.length).toBe(0);
  });

  it("registerForPushNotificationsAsync logs expected denial when permissions are denied", async () => {
    const { mod, logger } = await loadModule({
      platformOS: "ios",
      isDevice: true,
      permissions: { existing: "denied", requested: "denied" },
    });

    const token = await mod.registerForPushNotificationsAsync("u1");
    expect(token).toBeNull();
    expect(logger.reportError).not.toHaveBeenCalled();
    expect(logger.logExpected).toHaveBeenCalled();
  });

  it("registerForPushNotificationsAsync returns token and registers it through the RPC", async () => {
    const { mod, rpcCalls } = await loadModule({
      platformOS: "ios",
      isDevice: true,
      permissions: { existing: "granted", requested: "granted" },
      token: "ExponentPushToken[abc]",
    });

    const token = await mod.registerForPushNotificationsAsync("u1");
    expect(token).toBe("ExponentPushToken[abc]");
    expect(rpcCalls).toContainEqual({
      name: "register_device_token",
      params: {
        p_user_id: "u1",
        p_token: "ExponentPushToken[abc]",
        p_platform: "ios",
      },
    });
  });

  it("registerForPushNotificationsAsync returns null on a missing register_device_token function", async () => {
    const { mod, logger } = await loadModule({
      platformOS: "ios",
      isDevice: true,
      token: "ExponentPushToken[abc]",
      upsertError: { code: "42P01", message: "missing table" },
    });

    const token = await mod.registerForPushNotificationsAsync("u1");
    expect(token).toBeNull();
    expect(logger.logExpected).toHaveBeenCalled();
  });

  it("registerForPushNotificationsAsync reports error and returns null on an unexpected registration error", async () => {
    const { mod, logger } = await loadModule({
      platformOS: "ios",
      isDevice: true,
      token: "ExponentPushToken[abc]",
      upsertError: { code: "500", message: "boom" },
    });

    const token = await mod.registerForPushNotificationsAsync("u1");
    expect(token).toBeNull();
    expect(logger.reportError).toHaveBeenCalled();
  });

  it("registerForPushNotificationsAsync configures the default Android channel", async () => {
    const { mod } = await loadModule({
      platformOS: "android",
      isDevice: true,
      token: "ExponentPushToken[android]",
    });
    const Notifications = require("expo-notifications");
    const token = await mod.registerForPushNotificationsAsync("u1");
    expect(token).toBe("ExponentPushToken[android]");
    expect(
      Notifications.default.default.setNotificationChannelAsync,
    ).toHaveBeenCalledWith("default", { name: "Default", importance: 3 });
  });

  it("sendAdminBroadcast chunks recipients into batches of at most 1000", async () => {
    const members = Array.from({ length: 1205 }, (_, i) => ({
      user_id: `member-${i}`,
    }));
    const { mod, rpcCalls } = await loadModule({
      platformOS: "ios",
      isDevice: true,
      membershipRole: "admin",
      senderName: "Alice",
      members,
      queued: 5,
    });

    const res = await mod.sendAdminBroadcast("evt1", "Hello", "u1");
    expect(res).toEqual({ success: true, count: 10 });
    const enqueueCalls = rpcCalls.filter(
      (c) => c.name === "enqueue_event_notifications",
    );
    expect(enqueueCalls).toHaveLength(2);
    expect(enqueueCalls[0]!.params.p_target_user_ids).toHaveLength(1000);
    expect(enqueueCalls[1]!.params.p_target_user_ids).toHaveLength(205);
  });

  it("sendAdminBroadcast reports and surfaces lookup errors", async () => {
    const { mod, supabase, logger } = await loadModule({
      platformOS: "ios",
      isDevice: true,
      membershipRole: "admin",
      senderName: "Alice",
    });
    supabase.from.mockImplementationOnce(() => ({
      select: jest.fn().mockReturnThis(),
      eq: jest.fn().mockReturnThis(),
      maybeSingle: jest.fn(async () => ({
        data: null,
        error: new Error("membership lookup failed"),
      })),
    }));

    const res = await mod.sendAdminBroadcast("evt1", "Hello", "u1");
    expect(res.success).toBe(false);
    expect(logger.reportError).toHaveBeenCalledWith(
      expect.any(Error),
      expect.objectContaining({ action: "fetch_membership_role" }),
    );
  });

  it("unregisterPushToken reports error and returns false when delete fails", async () => {
    const { mod, logger } = await loadModule({
      platformOS: "ios",
      isDevice: true,
      deleteError: { code: "500", message: "boom" },
    });

    const ok = await mod.unregisterPushToken("u1", "ExponentPushToken[abc]");
    expect(ok).toBe(false);
    expect(logger.reportError).toHaveBeenCalled();
  });

  it("unregisterDeviceForProfile removes this device's token for that profile", async () => {
    const { mod, rpcCalls } = await loadModule({
      platformOS: "ios",
      isDevice: true,
      token: "ExponentPushToken[abc]",
    });

    await expect(mod.unregisterDeviceForProfile("u1")).resolves.toBe(true);
    expect(rpcCalls).toEqual([
      {
        name: "unregister_device_token",
        params: { p_user_id: "u1", p_token: "ExponentPushToken[abc]" },
      },
    ]);
  });

  it.each([
    ["on web", { platformOS: "web" as const, isDevice: true }],
    ["on a simulator", { platformOS: "ios" as const, isDevice: false }],
    [
      "without permission",
      {
        platformOS: "ios" as const,
        isDevice: true,
        permissions: { existing: "denied", requested: "granted" },
      },
    ],
  ])("unregisterDeviceForProfile does nothing %s", async (_name, opts) => {
    const { mod, rpcCalls } = await loadModule(opts);

    await expect(mod.unregisterDeviceForProfile("u1")).resolves.toBe(false);
    expect(rpcCalls).toEqual([]);
  });

  it("unregisterDeviceForProfile reports a failure instead of throwing", async () => {
    const { mod, logger } = await loadModule({
      platformOS: "ios",
      isDevice: true,
    });
    jest.doMock("expo-notifications", () => ({
      getPermissionsAsync: jest.fn(async () => {
        throw new Error("native");
      }),
    }));

    await expect(mod.unregisterDeviceForProfile("u1")).resolves.toBe(false);
    expect(logger.reportError).toHaveBeenCalled();
  });

  it("sendAdminBroadcast rejects empty message", async () => {
    const { mod } = await loadModule({
      platformOS: "ios",
      isDevice: true,
    });

    const res = await mod.sendAdminBroadcast("evt1", "   ", "u1");
    expect(res.success).toBe(false);
    expect(res.error).toMatch(/empty/i);
  });

  it("sendAdminBroadcast rejects messages longer than 100 characters", async () => {
    const { mod } = await loadModule({
      platformOS: "ios",
      isDevice: true,
    });

    const long = "x".repeat(101);
    const res = await mod.sendAdminBroadcast("evt1", long, "u1");
    expect(res.success).toBe(false);
    expect(res.error).toMatch(/too long/i);
  });

  it("sendAdminBroadcast requires admin role", async () => {
    const { mod, logger } = await loadModule({
      platformOS: "ios",
      isDevice: true,
      membershipRole: "member",
    });

    const res = await mod.sendAdminBroadcast("evt1", "Hello", "u1");
    expect(res.success).toBe(false);
    expect(res.error).toMatch(/admins/i);
    expect(logger.reportError).toHaveBeenCalled();
  });

  it("sendAdminBroadcast names the members and reports what the server queued", async () => {
    const { mod, fromCalls, rpcCalls } = await loadModule({
      platformOS: "ios",
      isDevice: true,
      membershipRole: "admin",
      senderName: "Alice",
      members: [{ user_id: "u1" }, { user_id: "u2" }, { user_id: "u3" }],
      queued: 1, // u3 opted out, which only the server knows
    });

    const res = await mod.sendAdminBroadcast("evt1", "Hello", "u1");
    expect(res.success).toBe(true);
    expect(res.count).toBe(1);

    expect(fromCalls.find((c) => c.table === "notifications")).toBeUndefined();
    const call = rpcCalls.find((c) => c.name === "enqueue_event_notifications");
    expect(call?.params).toMatchObject({
      p_sender_id: "u1",
      p_event_id: "evt1",
      p_type: "admin_broadcast",
      p_target_user_ids: ["u2", "u3"],
    });
    expect(call?.params.p_payload).toMatchObject({ type: "admin_broadcast" });
  });

  it("sendAdminBroadcast includes beer participants missing from event_memberships and allows global admins", async () => {
    const { mod, rpcCalls } = await loadModule({
      platformOS: "ios",
      isDevice: true,
      membershipRole: null,
      senderName: "Global Admin",
      senderIsAdmin: true,
      members: [{ user_id: "u1" }],
      beerRows: [{ user_id: "u4" }, { user_id: "u4" }, { user_id: "u1" }],
      queued: 1,
    });

    const res = await mod.sendAdminBroadcast("evt1", "Last call!", "u1");
    expect(res.success).toBe(true);
    expect(res.count).toBe(1);

    const call = rpcCalls.find((c) => c.name === "enqueue_event_notifications");
    expect(call?.params).toMatchObject({
      p_sender_id: "u1",
      p_event_id: "evt1",
      p_type: "admin_broadcast",
      p_target_user_ids: ["u4"],
    });
  });

  it("sendAdminBroadcast returns a friendly error when the notifications RPC is missing", async () => {
    const { mod, logger } = await loadModule({
      platformOS: "ios",
      isDevice: true,
      membershipRole: "admin",
      senderName: "Alice",
      members: [{ user_id: "u1" }, { user_id: "u2" }],
      insertError: { code: "PGRST202", message: "missing function" },
    });

    const res = await mod.sendAdminBroadcast("evt1", "Hello", "u1");
    expect(res.success).toBe(false);
    expect(res.error).toMatch(/not available/i);
    expect(logger.reportError).toHaveBeenCalled();
  });

  it("enqueueNewRoundNotifications leaves the choice of recipients to the server", async () => {
    const { mod, fromCalls, rpcCalls } = await loadModule({
      platformOS: "ios",
      isDevice: true,
      queued: 2,
    });

    const res = await mod.enqueueNewRoundNotifications(
      "evt1",
      "Event Name",
      "u1",
    );
    expect(res).toEqual({ success: true, count: 2 });

    expect(fromCalls).toEqual([]);
    const call = rpcCalls.find((c) => c.name === "enqueue_event_notifications");
    expect(call?.params).toMatchObject({
      p_sender_id: "u1",
      p_event_id: "evt1",
      p_type: "new_round",
      p_target_user_ids: null,
    });
  });

  it("enqueueNewRoundNotifications returns a friendly error when the notifications RPC is missing", async () => {
    const { mod, logger } = await loadModule({
      platformOS: "ios",
      isDevice: true,
      insertError: { code: "PGRST202", message: "missing function" },
    });

    const res = await mod.enqueueNewRoundNotifications(
      "evt1",
      "Event Name",
      "u1",
    );
    expect(res.success).toBe(false);
    expect(res.error).toMatch(/not available/i);
    expect(logger.reportError).toHaveBeenCalled();
  });
});
