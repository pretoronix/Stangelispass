const logger: typeof import("@/utils/logger") = jest.requireActual("@/utils/logger");

describe("logger", () => {
  let log: jest.SpyInstance;
  let warn: jest.SpyInstance;
  let error: jest.SpyInstance;
  beforeEach(() => {
    log = jest.spyOn(console, "log").mockImplementation(() => undefined);
    warn = jest.spyOn(console, "warn").mockImplementation(() => undefined);
    error = jest.spyOn(console, "error").mockImplementation(() => undefined);
  });
  afterEach(() => jest.restoreAllMocks());

  it("routes each level to its console method with a structured payload", () => {
    const info = logger.logInfo("started", { scope: "a", action: "b", userId: "u1" });
    expect(info).toMatchObject({
      level: "info",
      message: "started",
      scope: "a",
      action: "b",
      userId: "u1",
      eventId: null,
    });
    expect(log).toHaveBeenCalledWith(info);
    const warning = logger.logWarn("careful", { scope: "a", action: "b" });
    expect(warn).toHaveBeenCalledWith(warning);
    expect(error).not.toHaveBeenCalled();
  });

  it("marks expected conditions", () => {
    logger.logExpected("table missing", "users");
    expect(log).toHaveBeenCalledWith("[users] table missing (expected)");
  });

  it("attaches the latest 20 breadcrumbs to errors only", () => {
    for (let i = 0; i < 25; i += 1) logger.addBreadcrumb(`step ${i}`);
    expect(logger.logInfo("x", { scope: "a", action: "b" }).metadata.breadcrumbs).toBeUndefined();
    const { breadcrumbs } = logger.logError("boom", { scope: "a", action: "b" }).metadata;
    expect(breadcrumbs).toHaveLength(20);
    expect(breadcrumbs?.[19]?.message).toBe("boom");
  });

  it("derives a message from any thrown value", () => {
    const message = (value: unknown) => logger.reportError(value, {}).message;
    expect(message({ details: "row missing" })).toBe("row missing");
    expect(message({ status: 500 })).toBe('{"status":500}');
    const circular: any = {};
    circular.self = circular;
    expect(message(circular)).toBe("[unserializable]");
    expect(message(undefined)).toBe("error");
    expect(message("text")).toBe("text");
  });

  it("recursively redacts sensitive PII and secret keys in metadata", () => {
    const circular: any = { token: "secret-top" };
    circular.self = circular;
    const payload = logger.reportError("boom", {
      scope: "iap",
      action: "verify",
      metadata: {
        authorization: "Bearer jwt",
        signedTransaction: "jws-payload",
        pushToken: "ExponentPushToken[abc]",
        nested: {
          apiKey: "sb_secret",
          weight_kg: 82,
          email: "user@example.com",
          password: "pw",
          jws: "x.y.z",
          safe: "visible",
        },
        circular,
      },
    });
    expect(payload.metadata.authorization).toBe("[REDACTED]");
    expect(payload.metadata.signedTransaction).toBe("[REDACTED]");
    expect(payload.metadata.pushToken).toBe("[REDACTED]");
    expect(payload.metadata.nested).toEqual({
      apiKey: "[REDACTED]",
      weight_kg: "[REDACTED]",
      email: "[REDACTED]",
      password: "[REDACTED]",
      jws: "[REDACTED]",
      safe: "visible",
    });
    expect(payload.metadata.circular.token).toBe("[REDACTED]");
    expect(payload.metadata.circular.self).toBe("[circular]");
  });

  it("suppresses info/logExpected output and drops raw errors when __DEV__ is false", () => {
    const originalDev = (global as any).__DEV__;
    (global as any).__DEV__ = false;
    try {
      logger.logInfo("quiet", { scope: "a", action: "b" });
      logger.logExpected("missing", "users");
      expect(log).not.toHaveBeenCalled();

      const payload = logger.reportError(new Error("prod boom"), {
        scope: "a",
        action: "b",
      });
      expect(payload.metadata.raw).toBeUndefined();
      expect(error).toHaveBeenCalled();
    } finally {
      (global as any).__DEV__ = originalDev;
    }
  });
});
