import * as SecureStore from "expo-secure-store";
import { Platform } from "react-native";
import { getAgeGateStatus, setAgeGateStatus } from "@/services/ageGate";
import { reportError } from "@/utils/logger";

const KEY = "stangelispass_age_gate";
const setOS = (os: string) =>
  Object.defineProperty(Platform, "OS", { value: os, configurable: true });

describe("services/ageGate", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    setOS("ios");
    (SecureStore.getItemAsync as jest.Mock).mockResolvedValue(null);
    (SecureStore.setItemAsync as jest.Mock).mockResolvedValue(undefined);
  });
  afterAll(() => setOS("ios"));

  it.each([
    ["confirmed", "confirmed"],
    ["declined", "declined"],
    [null, "unknown"],
    ["true", "unknown"],
  ])("reads stored %p as %s", async (stored, expected) => {
    (SecureStore.getItemAsync as jest.Mock).mockResolvedValue(stored);
    await expect(getAgeGateStatus()).resolves.toBe(expected);
    expect(SecureStore.getItemAsync).toHaveBeenCalledWith(KEY);
  });

  it("asks again (never skips the gate) when reading fails", async () => {
    const error = new Error("keychain locked");
    (SecureStore.getItemAsync as jest.Mock).mockRejectedValue(error);
    await expect(getAgeGateStatus()).resolves.toBe("unknown");
    expect(reportError).toHaveBeenCalledWith(error, {
      scope: "age_gate",
      action: "read",
    });
  });

  it("stores only the answer and survives write errors", async () => {
    await setAgeGateStatus("declined");
    expect(SecureStore.setItemAsync).toHaveBeenCalledWith(KEY, "declined");

    (SecureStore.setItemAsync as jest.Mock).mockRejectedValue(new Error("full"));
    await expect(setAgeGateStatus("confirmed")).resolves.toBeUndefined();
    expect(reportError).toHaveBeenCalledWith(expect.any(Error), {
      scope: "age_gate",
      action: "write",
    });
  });

  it("uses localStorage on web", async () => {
    setOS("web");
    const originalWindow = (globalThis as any).window;
    const localStorage = { getItem: jest.fn(() => "confirmed"), setItem: jest.fn() };
    (globalThis as any).window = { localStorage };
    try {
      await setAgeGateStatus("confirmed");
      expect(localStorage.setItem).toHaveBeenCalledWith(KEY, "confirmed");
      await expect(getAgeGateStatus()).resolves.toBe("confirmed");
      expect(SecureStore.getItemAsync).not.toHaveBeenCalled();
    } finally {
      (globalThis as any).window = originalWindow;
    }
  });
});
