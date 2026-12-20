import { PAYMENTS_MODE, resolvePaymentsMode } from "@/config/payments";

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
