import React from "react";
import { Alert, Platform } from "react-native";
import { act, renderHook } from "@testing-library/react-native";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import * as FileSystem from "expo-file-system/legacy";
import * as Haptics from "expo-haptics";
import * as Sharing from "expo-sharing";
import { useAddBeerAction } from "@/hooks/add/useAddBeerAction";
import { useQrSharing } from "@/hooks/add/useQrSharing";
import { useStampQr } from "@/hooks/add/useStampQr";
import { useUserSelection } from "@/hooks/add/useUserSelection";
import { addBeer, createBeerStamp, getEventMembership } from "@/services/supabase";
import { reportError } from "@/utils/logger";

jest.mock("@/services/supabase", () => ({
  addBeer: jest.fn(),
  createBeerStamp: jest.fn(),
  getEventMembership: jest.fn(async () => ({ membership: null, missingTable: false })),
}));
jest.mock("@/services/client", () => ({ supabase: {} }));
jest.mock("expo-file-system/legacy", () => ({
  cacheDirectory: "file:///cache/",
  writeAsStringAsync: jest.fn(async () => undefined),
  deleteAsync: jest.fn(async () => undefined),
}));
jest.mock("expo-sharing", () => ({
  isAvailableAsync: jest.fn(async () => true),
  shareAsync: jest.fn(async () => undefined),
}));
const mockCapture = jest.fn();
jest.mock("@/utils/shareImage", () => ({
  captureView: (...args: any[]) => mockCapture(...args),
}));

const createWrapper = () => {
  const client = new QueryClient({
    defaultOptions: {
      queries: { retry: false, gcTime: Infinity },
      mutations: { retry: false },
    },
  });
  const wrapper = ({ children }: { children: React.ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  return { client, wrapper };
};

const ann = { id: "u1", name: "Ann" } as any;
const bob = { id: "u2", name: "Bob" } as any;
const event = { id: "e1", name: "Round" } as any;
const alertSpy = jest.spyOn(Alert, "alert");
const mocked = (fn: unknown) => fn as jest.Mock;

beforeEach(() => {
  jest.clearAllMocks();
  alertSpy.mockImplementation(() => undefined);
});

describe("useAddBeerAction", () => {
  const setup = async (overrides: object = {}) => {
    const { client, wrapper } = createWrapper();
    const props = {
      currentUser: ann,
      selectedUser: ann,
      activeEvent: event,
      memberIds: ["u1", "u2"],
      canManageLogs: false,
      canCloseEvent: false,
      isOnline: true,
      addOfflineMutation: jest.fn(async () => undefined),
      onAnimationStart: jest.fn(),
      onAnimationStop: jest.fn(),
      onUserCleared: jest.fn(),
      ...overrides,
    };
    const { result } = await renderHook(() => useAddBeerAction(props), { wrapper });
    return { client, props, run: () => act(async () => result.current.handleAddBeer()) };
  };
  afterEach(() => jest.useRealTimers());

  it.each([
    ["Select Profile", { currentUser: null }],
    ["No Active Round", { activeEvent: null }],
    ["Not Authorized", { selectedUser: bob }],
    ["Round Expired", { activeEvent: { ...event, expires_at: "2020-01-01T00:00:00Z" } }],
  ])("refuses with %p before writing", async (title, overrides) => {
    const { run, props } = await setup(overrides);
    await run();
    expect(alertSpy).toHaveBeenCalledWith(title, expect.any(String));
    expect(addBeer).not.toHaveBeenCalled();
    expect(props.onAnimationStart).not.toHaveBeenCalled();
  });

  it("queues the beer while offline", async () => {
    const { run, props } = await setup({ isOnline: false });
    await run();
    expect(props.addOfflineMutation).toHaveBeenCalledWith({
      type: "addBeer",
      data: { userId: "u1", addedBy: "u1", eventId: "e1", beerId: expect.any(String) },
    });
    expect(addBeer).not.toHaveBeenCalled();
    expect(props.onUserCleared).toHaveBeenCalledTimes(1);
  });

  it("logs for another user as admin, refreshes caches and announces badges", async () => {
    jest.useFakeTimers();
    mocked(addBeer).mockResolvedValue({
      beer: { id: "b1" },
      newBadges: ["hat_trick", "night_owl"],
    });
    const { run, client, props } = await setup({ canManageLogs: true, selectedUser: bob });
    client.setQueryData(["event-game-stats", "e1"], []);
    await run();
    expect(addBeer).toHaveBeenCalledWith("u2", "u1", "e1", expect.any(String));
    expect(client.getQueryState(["event-game-stats", "e1"])?.isInvalidated).toBe(true);
    expect(props.onUserCleared).toHaveBeenCalled();
    jest.advanceTimersByTime(500);
    expect(alertSpy.mock.calls[0]?.[1]).toBe(
      "You earned: Hat Trick, Night Owl\n\nAdded a beer for Bob!",
    );
  });

  it("sends a beer again with the same id after an error page", async () => {
    mocked(addBeer)
      .mockRejectedValueOnce({ message: "<h1>504 Gateway Time-out</h1>" })
      .mockResolvedValueOnce({ beer: { id: "b1" }, newBadges: [] });
    const { run } = await setup();
    await run();
    await run();
    const ids = mocked(addBeer).mock.calls.map((call) => call[3]);
    expect(ids[1]).toBe(ids[0]);
  });

  it("sends a beer again with the same id after a timeout", async () => {
    const timeout = { message: "TimeoutError: The server did not answer in time" };
    mocked(addBeer)
      .mockRejectedValueOnce(timeout)
      .mockResolvedValueOnce({ beer: { id: "b1" }, newBadges: [], alreadySaved: true })
      .mockResolvedValueOnce({ beer: { id: "b2" }, newBadges: [] });
    const { run } = await setup();
    await run();
    expect(alertSpy).toHaveBeenLastCalledWith("No Answer From the Server", expect.any(String));
    await run();
    expect(alertSpy).toHaveBeenLastCalledWith("Already Saved", expect.any(String));
    await run();
    const ids = mocked(addBeer).mock.calls.map((call) => call[3]);
    expect(ids[1]).toBe(ids[0]);
    expect(ids[2]).not.toBe(ids[0]);
  });

  it("adds nothing for a removed member: the server would refuse it", async () => {
    mocked(getEventMembership).mockResolvedValueOnce({ membership: { status: "removed" } });
    const { run, props } = await setup({ memberIds: [], canManageLogs: true, selectedUser: bob });
    await run();
    expect(alertSpy.mock.calls).toEqual([["Not in This Round", expect.stringMatching(/^Bob was removed/)]]);
    expect(addBeer).not.toHaveBeenCalled();
    expect(props.onAnimationStart).not.toHaveBeenCalled();
  });

  it("leaves the decision to the server if the check fails", async () => {
    mocked(getEventMembership).mockRejectedValueOnce(new Error("offline"));
    mocked(addBeer).mockResolvedValue({ beer: { id: "b1" }, newBadges: [] });
    const { run } = await setup({ memberIds: [], canManageLogs: true, selectedUser: bob });
    await run();
    expect(addBeer).toHaveBeenCalledTimes(1);
  });

  it("explains a missing database", async () => {
    mocked(addBeer).mockResolvedValue({ beer: null, newBadges: [] });
    const { run, props } = await setup();
    await run();
    expect(alertSpy).toHaveBeenCalledWith("Unavailable", expect.any(String));
    expect(props.onAnimationStop).toHaveBeenCalled();
    expect(props.onUserCleared).not.toHaveBeenCalled();
  });

  it.each([
    ["Not Authorized", { code: "42501" }],
    ["Error", new Error("offline")],
  ])("shows %p for a failed write, even without haptics", async (title, error) => {
    mocked(Haptics.notificationAsync).mockRejectedValueOnce(new Error("none"));
    mocked(addBeer).mockRejectedValue(error);
    const { run, props } = await setup();
    await run();
    expect(alertSpy).toHaveBeenCalledWith(title, expect.any(String));
    expect(reportError).toHaveBeenCalledWith(error, { scope: "add", action: "add_beer" });
    expect(props.onAnimationStop).toHaveBeenCalled();
  });

  it("says how somebody from outside the round gets in", async () => {
    mocked(addBeer).mockRejectedValue({ code: "42501" });
    const { run } = await setup({ selectedUser: bob, canManageLogs: true });
    await run();
    expect(alertSpy).toHaveBeenCalledWith(
      "Not Authorized",
      expect.stringMatching(/for Bob\..*scan the invite QR code/),
    );
  });

  it("does not report a saved beer as failed because of an unknown badge", async () => {
    jest.useFakeTimers();
    mocked(addBeer).mockResolvedValue({ beer: { id: "b1" }, newBadges: ["future_badge"] });
    const { run, props } = await setup();
    await run();
    expect(props.onUserCleared).toHaveBeenCalled();
    jest.advanceTimersByTime(500);
    expect(alertSpy.mock.calls[0]?.[0]).toBe("🏆 Achievement Unlocked!");
  });

  it("retains the same beerId on network errors and prevents concurrent taps", async () => {
    mocked(addBeer)
      .mockRejectedValueOnce(new TypeError("Network request failed"))
      .mockResolvedValueOnce({ beer: { id: "b1" }, newBadges: [] });
    const { run } = await setup();
    await run();
    await run();
    const ids = mocked(addBeer).mock.calls.map((c) => c[3]);
    expect(ids[1]).toBe(ids[0]);

    let resolveSlow: (v: any) => void = () => undefined;
    mocked(addBeer).mockReturnValueOnce(
      new Promise((r) => (resolveSlow = r)),
    );
    const { result } = await renderHook(
      () =>
        useAddBeerAction({
          currentUser: ann,
          selectedUser: ann,
          activeEvent: event,
          memberIds: ["u1"],
          canManageLogs: false,
          canCloseEvent: false,
          isOnline: true,
          addOfflineMutation: jest.fn(async () => undefined),
          onAnimationStart: jest.fn(),
          onAnimationStop: jest.fn(),
          onUserCleared: jest.fn(),
        }),
      { wrapper: createWrapper().wrapper },
    );
    mocked(addBeer).mockClear();
    await act(async () => {
      const p1 = result.current.handleAddBeer();
      const p2 = result.current.handleAddBeer();
      resolveSlow({ beer: { id: "b2" }, newBadges: [] });
      await Promise.all([p1, p2]);
    });
    expect(addBeer).toHaveBeenCalledTimes(1);
  });

  it("skips non-member warning while membersLoading is true", async () => {
    mocked(addBeer).mockResolvedValue({ beer: { id: "b1" }, newBadges: [] });
    const { run } = await setup({
      memberIds: [],
      membersLoading: true,
      canManageLogs: true,
      selectedUser: bob,
    });
    await run();
    expect(getEventMembership).not.toHaveBeenCalled();
    expect(addBeer).toHaveBeenCalledTimes(1);
  });

  it("clears the badge unlocked timer on unmount", async () => {
    jest.useFakeTimers();
    mocked(addBeer).mockResolvedValue({
      beer: { id: "b1" },
      newBadges: ["hat_trick"],
    });
    const { wrapper } = createWrapper();
    const { result, unmount } = await renderHook(
      () =>
        useAddBeerAction({
          currentUser: ann,
          selectedUser: ann,
          activeEvent: event,
          memberIds: ["u1"],
          canManageLogs: false,
          canCloseEvent: false,
          isOnline: true,
          addOfflineMutation: jest.fn(async () => undefined),
          onAnimationStart: jest.fn(),
          onAnimationStop: jest.fn(),
          onUserCleared: jest.fn(),
        }),
      { wrapper },
    );
    await act(async () => result.current.handleAddBeer());
    await unmount();
    jest.advanceTimersByTime(1000);
    expect(alertSpy).not.toHaveBeenCalled();
  });
});

describe("useQrSharing", () => {
  const ref = (current: any) => ({ current });
  const run = async (props: object) => {
    const { result } = await renderHook(() =>
      useQrSharing({
        selectedUser: ann,
        qrMode: "stamp",
        qrRef: ref({ toDataURL: (cb: (d: string) => void) => cb("BASE64") }),
        qrViewRef: ref({}),
        ...props,
      }),
    );
    await act(async () => result.current.handleShareQr());
    return result;
  };

  it("shares the stamp QR as a file and removes it afterwards", async () => {
    const result = await run({});
    const uri = mocked(FileSystem.writeAsStringAsync).mock.calls[0][0];
    expect(uri).toMatch(/^file:\/\/\/cache\/qr-u1-\d+\.png$/);
    expect(Sharing.shareAsync).toHaveBeenCalledWith(uri);
    expect(FileSystem.deleteAsync).toHaveBeenCalledWith(uri, { idempotent: true });
    expect(result.current.shareLoading).toBe(false);
  });

  it("captures the whole card in participant mode", async () => {
    mockCapture.mockResolvedValue("file:///cache/card.png");
    const qrViewRef = ref({});
    await run({ qrMode: "participant_log", qrViewRef });
    expect(mockCapture).toHaveBeenCalledWith(qrViewRef, { format: "png", quality: 1 });
    expect(Sharing.shareAsync).toHaveBeenCalledWith("file:///cache/card.png");
  });

  it.each([
    ["stamp QR not rendered", { qrRef: ref(null) }],
    ["card not rendered", { qrMode: "participant_log", qrViewRef: ref(null) }],
  ])("explains when the image is not ready (%s)", async (_name, props) => {
    await run(props);
    expect(alertSpy).toHaveBeenCalledWith("Unavailable", "QR code image is not ready yet.");
    expect(Sharing.shareAsync).not.toHaveBeenCalled();
  });

  it("does nothing without a user and refuses on web", async () => {
    await run({ selectedUser: null });
    expect(alertSpy).not.toHaveBeenCalled();
    const original = Platform.OS;
    Object.defineProperty(Platform, "OS", { value: "web", configurable: true });
    try {
      await run({});
      expect(alertSpy.mock.calls[0]?.[1]).toMatch(/not supported on web/);
    } finally {
      Object.defineProperty(Platform, "OS", { value: original, configurable: true });
    }
  });

  it("reports sharing problems and still cleans up", async () => {
    mocked(Sharing.isAvailableAsync).mockResolvedValueOnce(false);
    await run({});
    expect(alertSpy).toHaveBeenCalledWith("Unavailable", expect.any(String));
    mocked(Sharing.shareAsync).mockRejectedValueOnce(new Error("busy"));
    await run({});
    expect(alertSpy).toHaveBeenLastCalledWith("Error", "Could not share QR code.");
    expect(reportError).toHaveBeenCalledWith(
      expect.any(Error),
      expect.objectContaining({ metadata: { cause: "busy" } }),
    );
    expect(FileSystem.deleteAsync).toHaveBeenCalledTimes(2);
  });
});

describe("useStampQr", () => {
  const run = async (overrides: object = {}) => {
    const props = {
      activeEvent: event,
      currentUser: ann,
      selectedUser: bob,
      canIssueStamps: true,
      setQrMode: jest.fn(),
      setStampId: jest.fn(),
      openQrModal: jest.fn(),
      ...overrides,
    };
    const { result } = await renderHook(() => useStampQr(props));
    await act(async () => result.current.handleStampQr());
    expect(result.current.stampLoading).toBe(false);
    return props;
  };

  it("issues a one-time stamp and opens the QR", async () => {
    mocked(createBeerStamp).mockResolvedValue({ stamp: { id: "s1" }, fallbackLegacy: false });
    const props = await run();
    expect(createBeerStamp).toHaveBeenCalledWith("u2", "e1", "u1");
    expect(props.setQrMode).toHaveBeenCalledWith("stamp");
    expect(props.setStampId).toHaveBeenCalledWith("s1");
    expect(props.openQrModal).toHaveBeenCalled();
  });

  it("falls back to a legacy QR and says so", async () => {
    mocked(createBeerStamp).mockResolvedValue({ stamp: null, fallbackLegacy: true });
    const props = await run();
    expect(alertSpy).toHaveBeenCalledWith("Legacy QR", expect.any(String));
    expect(props.setStampId).toHaveBeenCalledWith(undefined);
    expect(props.openQrModal).toHaveBeenCalled();
  });

  it.each([
    ["Not Authorized", { canIssueStamps: false }],
    ["No Active Round", { activeEvent: null }],
  ])("refuses with %p", async (title, overrides) => {
    const props = await run(overrides);
    expect(alertSpy).toHaveBeenCalledWith(title, expect.any(String));
    expect(createBeerStamp).not.toHaveBeenCalled();
    expect(props.openQrModal).not.toHaveBeenCalled();
  });

  it("never opens a QR without a stamp", async () => {
    mocked(createBeerStamp).mockResolvedValueOnce({ stamp: null, fallbackLegacy: false });
    const unavailable = await run();
    expect(alertSpy).toHaveBeenLastCalledWith("Unavailable", expect.any(String));
    mocked(createBeerStamp).mockRejectedValueOnce(new Error("denied"));
    const failed = await run();
    expect(alertSpy).toHaveBeenLastCalledWith("Error", "Could not create stamp QR.");
    expect(unavailable.openQrModal).not.toHaveBeenCalled();
    expect(failed.openQrModal).not.toHaveBeenCalled();
    expect(unavailable.setQrMode).not.toHaveBeenCalled();
    expect(failed.setQrMode).not.toHaveBeenCalled();
  });

  it("says how somebody from outside the round gets a stamp", async () => {
    mocked(createBeerStamp).mockRejectedValueOnce({ code: "42501" });
    const props = await run();
    expect(alertSpy).toHaveBeenLastCalledWith(
      "Not Authorized",
      expect.stringMatching(/scan the invite QR code/),
    );
    expect(props.openQrModal).not.toHaveBeenCalled();
  });

  it("does not open QR modal if unmounted while stamp request is pending", async () => {
    let resolveStamp: (v: any) => void = () => undefined;
    mocked(createBeerStamp).mockReturnValueOnce(
      new Promise((r) => (resolveStamp = r)),
    );
    const props = {
      activeEvent: event,
      currentUser: ann,
      selectedUser: bob,
      canIssueStamps: true,
      setQrMode: jest.fn(),
      setStampId: jest.fn(),
      openQrModal: jest.fn(),
    };
    const { result, unmount } = await renderHook(() => useStampQr(props));
    let pending: Promise<void>;
    await act(async () => {
      pending = result.current.handleStampQr();
    });
    await unmount();
    await act(async () => {
      resolveStamp({ stamp: { id: "s1" }, fallbackLegacy: false });
      await pending;
    });
    expect(props.openQrModal).not.toHaveBeenCalled();
    expect(props.setQrMode).not.toHaveBeenCalled();
  });
});

it("useUserSelection selects and clears, without haptics hardware", async () => {
  mocked(Haptics.selectionAsync).mockRejectedValueOnce(new Error("none"));
  const { result } = await renderHook(() => useUserSelection());
  await act(async () => result.current.handleSelectUser(bob));
  expect(result.current.selectedUser).toBe(bob);
  await act(async () => result.current.clearSelection());
  expect(result.current.selectedUser).toBeNull();
});
