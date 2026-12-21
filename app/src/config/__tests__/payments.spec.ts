import {
  PAYMENTS_MODE,
  resolveCodeRedemptionEnabled,
  resolvePaymentsMode,
} from "@/config/payments";

describe("payments mode", () => {
  // With real IAP in v1.0, rounds must spend passes by default; otherwise a
  // build without the env variable would give every round away for free.
  it("defaults to enabled", () => {
    expect(resolvePaymentsMode(undefined)).toBe("enabled");
    expect(resolvePaymentsMode("")).toBe("enabled");
    expect(PAYMENTS_MODE).toBe("enabled");
  });

  it("can be switched to the UI-only preview explicitly (development)", () => {
    expect(resolvePaymentsMode("ui_only")).toBe("ui_only");
    expect(resolvePaymentsMode(" UI_ONLY ")).toBe("ui_only");
  });

  it("treats other values as enabled", () => {
    expect(resolvePaymentsMode("enabled")).toBe("enabled");
    expect(resolvePaymentsMode("whatever")).toBe("enabled");
  });
});

describe("custom code redemption gating (Guideline 3.1.1)", () => {
  it("defaults to disabled on iOS App Store builds", () => {
    expect(resolveCodeRedemptionEnabled(undefined, "ios")).toBe(false);
    expect(resolveCodeRedemptionEnabled("", "ios")).toBe(false);
  });

  it("defaults to enabled on non-iOS platforms", () => {
    expect(resolveCodeRedemptionEnabled(undefined, "android")).toBe(true);
    expect(resolveCodeRedemptionEnabled(undefined, "web")).toBe(true);
  });

  it("honors explicit true/false env overrides", () => {
    expect(resolveCodeRedemptionEnabled("true", "ios")).toBe(true);
    expect(resolveCodeRedemptionEnabled("1", "ios")).toBe(true);
    expect(resolveCodeRedemptionEnabled("false", "android")).toBe(false);
    expect(resolveCodeRedemptionEnabled("0", "web")).toBe(false);
  });
});
