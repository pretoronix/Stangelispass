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
});
