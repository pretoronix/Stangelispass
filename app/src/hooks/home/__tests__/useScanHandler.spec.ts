import { Alert } from "react-native";
import { renderHook, waitFor } from "@testing-library/react-native";
import { useScanHandler } from "@/hooks/home/useScanHandler";
import { parseScanPayload } from "@/utils/scanPayload";
import { addBeer, joinEvent, redeemBeerStamp } from "@/services/supabase";
import { audioService } from "@/services/audio";
import { reportError } from "@/utils/logger";
import * as Haptics from "expo-haptics";

jest.mock("@/utils/scanPayload", () => ({
  parseScanPayload: jest.fn(),
}));

jest.mock("@/services/supabase", () => ({
  addBeer: jest.fn(),
  joinEvent: jest.fn(),
  redeemBeerStamp: jest.fn(),
}));

jest.mock("@/services/audio", () => ({
  audioService: { playPsst: jest.fn() },
}));

jest.mock("@/services/achievements", () => ({
  BADGES: {
    badge1: { name: "Badge One" },
  },
}));

// useScanHandler relies on React hooks (useRef) for its cross-render de-dupe
// guard, so it must be invoked inside a render. This helper renders the hook
// and returns its current value so each test can keep calling it positionally.
const renderScanHandler = async (...args: Parameters<typeof useScanHandler>) =>
  (await renderHook(() => useScanHandler(...args))).result.current;

describe("useScanHandler", () => {
  const alertSpy = jest.spyOn(Alert, "alert").mockImplementation(() => {});

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("alerts on unknown payload", async () => {
    (parseScanPayload as jest.Mock).mockReturnValueOnce({ type: "unknown" });
    const setScanning = jest.fn();
    const refresh = jest.fn();
    const openNamePrompt = jest.fn();

    const { handleScan } = await renderScanHandler(
      null,
      null,
      { canManageLogs: false },
      openNamePrompt,
      setScanning,
      refresh,
    );
    await handleScan("x");

    expect(alertSpy).toHaveBeenCalledWith("Invalid QR", expect.any(String));
    expect(setScanning).toHaveBeenCalledWith(false);
  });

  it("join_event prompts for name when user is missing", async () => {
    (parseScanPayload as jest.Mock).mockReturnValueOnce({
      type: "join_event",
      eventName: "Round",
      eventId: "e1",
    });
    const setScanning = jest.fn();
    const refresh = jest.fn();
    const openNamePrompt = jest.fn();

    const { handleScan } = await renderScanHandler(
      null,
      null,
      { canManageLogs: false },
      openNamePrompt,
      setScanning,
      refresh,
    );
    await handleScan("x");

    expect(openNamePrompt).toHaveBeenCalledWith("join_event", "Round", "e1");
    expect(setScanning).toHaveBeenCalledWith(false);
  });

  it("join_event calls joinEvent when user exists and reports join errors", async () => {
    (parseScanPayload as jest.Mock).mockReturnValueOnce({
      type: "join_event",
      eventName: "Round",
      eventId: "e1",
    });
    (joinEvent as jest.Mock).mockRejectedValueOnce("fail");

    const setScanning = jest.fn();
    const refresh = jest.fn();
    const openNamePrompt = jest.fn();

    const { handleScan } = await renderScanHandler(
      { id: "u1" },
      null,
      { canManageLogs: false },
      openNamePrompt,
      setScanning,
      refresh,
    );
    await handleScan("x");

    expect(joinEvent).toHaveBeenCalledWith("e1", "u1");
    expect(reportError).toHaveBeenCalled();
    expect(setScanning).toHaveBeenCalledWith(false);
  });

  it("says so when the round of the code is over", async () => {
    (parseScanPayload as jest.Mock).mockReturnValueOnce({
      type: "join_event",
      eventId: "e1",
    });
    (joinEvent as jest.Mock).mockRejectedValueOnce({
      code: "P0001",
      message: "round_over",
    });
    const { handleScan } = await renderScanHandler(
      { id: "u1" },
      null,
      { canManageLogs: false },
      jest.fn(),
      jest.fn(),
      jest.fn(),
    );
    await handleScan("x");
    expect(Alert.alert).toHaveBeenLastCalledWith(
      "Round Over",
      expect.any(String),
    );
  });

  it("stamp_redeem blocks when user is missing", async () => {
    (parseScanPayload as jest.Mock).mockReturnValueOnce({
      type: "stamp_redeem",
      stampId: "s1",
    });

    const setScanning = jest.fn();
    const { handleScan } = await renderScanHandler(
      null,
      null,
      { canManageLogs: false },
      jest.fn(),
      setScanning,
      jest.fn(),
    );
    await handleScan("x");

    expect(alertSpy).toHaveBeenCalledWith("Select User", expect.any(String));
    expect(setScanning).toHaveBeenCalledWith(false);
  });

  it("stamp_redeem alerts on invalid stamp and completes on success", async () => {
    (parseScanPayload as jest.Mock)
      .mockReturnValueOnce({ type: "stamp_redeem", stampId: "s1" })
      .mockReturnValueOnce({ type: "stamp_redeem", stampId: "s2" });

    (redeemBeerStamp as jest.Mock)
      .mockResolvedValueOnce({ ok: false, reason: "invalid_stamp" })
      .mockResolvedValueOnce({ ok: true, newBadges: ["badge1"] });

    const setScanning = jest.fn();
    const refresh = jest.fn();
    const { handleScan } = await renderScanHandler(
      { id: "u1" },
      null,
      { canManageLogs: false },
      jest.fn(),
      setScanning,
      refresh,
    );

    await handleScan("x");
    expect(alertSpy).toHaveBeenCalledWith("Stamp", expect.any(String));
    expect(setScanning).toHaveBeenCalledWith(false);

    await handleScan("y");
    expect(audioService.playPsst).toHaveBeenCalled();
    expect(refresh).toHaveBeenCalled();
  });

  it("logs beer via scan when authorized", async () => {
    (parseScanPayload as jest.Mock).mockReturnValueOnce({
      type: "beer_log",
      userId: "u2",
      eventId: "e1",
    });
    (addBeer as jest.Mock).mockResolvedValueOnce({ newBadges: [] });

    const setScanning = jest.fn();
    const refresh = jest.fn();

    const { handleScan } = await renderScanHandler(
      { id: "u1" },
      { id: "e1" },
      { canManageLogs: true },
      jest.fn(),
      setScanning,
      refresh,
    );

    await handleScan("x");

    expect(addBeer).toHaveBeenCalledWith(
      "u2",
      "u1",
      "e1",
      expect.any(String),
    );
    expect(setScanning).toHaveBeenCalledWith(false);
    expect(refresh).toHaveBeenCalled();
  });

  it("blocks participant QR scan for non-organizers", async () => {
    (parseScanPayload as jest.Mock).mockReturnValueOnce({
      type: "beer_log",
      userId: "u2",
      eventId: "e1",
    });

    const setScanning = jest.fn();
    const refresh = jest.fn();

    const { handleScan } = await renderScanHandler(
      { id: "u1" },
      { id: "e1" },
      { canManageLogs: false },
      jest.fn(),
      setScanning,
      refresh,
    );

    await handleScan("x");

    expect(alertSpy).toHaveBeenCalledWith(
      "Not Authorized",
      expect.stringContaining("organizers"),
    );
    expect(setScanning).toHaveBeenCalledWith(false);
    expect(addBeer).not.toHaveBeenCalled();
  });

  it("tells the organizer that somebody from outside has to join first", async () => {
    (parseScanPayload as jest.Mock).mockReturnValueOnce({
      type: "beer_log",
      userId: "u2",
      eventId: "e1",
    });
    (addBeer as jest.Mock).mockRejectedValueOnce({ code: "42501" });
    const { handleScan } = await renderScanHandler(
      { id: "u1" },
      { id: "e1" },
      { canManageLogs: true },
      jest.fn(),
      jest.fn(),
      jest.fn(),
    );
    await handleScan("x");
    expect(alertSpy).toHaveBeenCalledWith(
      "Not Authorized",
      expect.stringMatching(/scan the invite QR code/),
    );
  });

  it("alerts when organizer scans without an active event", async () => {
    (parseScanPayload as jest.Mock).mockReturnValueOnce({
      type: "beer_log",
      userId: "u2",
      eventId: "e1",
    });

    const setScanning = jest.fn();
    const { handleScan } = await renderScanHandler(
      { id: "u1" },
      null,
      { canManageLogs: true },
      jest.fn(),
      setScanning,
      jest.fn(),
    );

    await handleScan("x");

    expect(alertSpy).toHaveBeenCalledWith(
      "No Active Round",
      expect.any(String),
    );
    expect(setScanning).toHaveBeenCalledWith(false);
    expect(addBeer).not.toHaveBeenCalled();
  });

  it("alerts when organizer scans the wrong round", async () => {
    (parseScanPayload as jest.Mock).mockReturnValueOnce({
      type: "beer_log",
      userId: "u2",
      eventId: "e2",
    });

    const setScanning = jest.fn();
    const { handleScan } = await renderScanHandler(
      { id: "u1" },
      { id: "e1" },
      { canManageLogs: true },
      jest.fn(),
      setScanning,
      jest.fn(),
    );

    await handleScan("x");

    expect(alertSpy).toHaveBeenCalledWith("Wrong Round", expect.any(String));
    expect(setScanning).toHaveBeenCalledWith(false);
    expect(addBeer).not.toHaveBeenCalled();
  });

  it("closes scanner when beer_log fails authorization or misses user/event", async () => {
    (parseScanPayload as jest.Mock)
      .mockReturnValueOnce({ type: "beer_log", userId: "u2" })
      .mockReturnValueOnce({ type: "beer_log", userId: "u2" })
      .mockReturnValueOnce({ type: "beer_log", userId: "u2" });

    const setScanning1 = jest.fn();
    const handlerNoUser = await renderScanHandler(
      null,
      { id: "e1" },
      { canManageLogs: false },
      jest.fn(),
      setScanning1,
      jest.fn(),
    );
    await handlerNoUser.handleScan("no-user");
    expect(setScanning1).toHaveBeenCalledWith(false);

    const setScanning2 = jest.fn();
    const handlerNoEvent = await renderScanHandler(
      { id: "u1" },
      null,
      { canManageLogs: false },
      jest.fn(),
      setScanning2,
      jest.fn(),
    );
    await handlerNoEvent.handleScan("no-event");
    expect(setScanning2).toHaveBeenCalledWith(false);

    const setScanning3 = jest.fn();
    const handlerNotAdmin = await renderScanHandler(
      { id: "u1" },
      { id: "e1" },
      { canManageLogs: false },
      jest.fn(),
      setScanning3,
      jest.fn(),
    );
    await handlerNotAdmin.handleScan("not-admin");
    expect(setScanning3).toHaveBeenCalledWith(false);
    expect(addBeer).not.toHaveBeenCalled();
  });

  it("closes scanner when parseScanPayload throws unexpectedly", async () => {
    (parseScanPayload as jest.Mock).mockImplementationOnce(() => {
      throw new Error("boom");
    });

    const setScanning = jest.fn();
    const { handleScan } = await renderScanHandler(
      { id: "u1" },
      { id: "e1" },
      { canManageLogs: true },
      jest.fn(),
      setScanning,
      jest.fn(),
    );

    await handleScan("bad-data");

    expect(alertSpy).toHaveBeenCalledWith("Error", "Failed to process scan.");
    expect(setScanning).toHaveBeenCalledWith(false);
  });

  it("debounces duplicate scans within the window", async () => {
    (parseScanPayload as jest.Mock).mockReturnValue({
      type: "beer_log",
      userId: "u2",
      eventId: "e1",
    });
    (addBeer as jest.Mock).mockResolvedValue({ newBadges: [] });

    const setScanning = jest.fn();
    const refresh = jest.fn();
    const { handleScan } = await renderScanHandler(
      { id: "u1" },
      { id: "e1" },
      { canManageLogs: true },
      jest.fn(),
      setScanning,
      refresh,
    );

    const nowSpy = jest.spyOn(Date, "now");
    nowSpy.mockReturnValue(1000);
    await handleScan("same");
    nowSpy.mockReturnValue(1500);
    await handleScan("same");
    nowSpy.mockRestore();

    expect(addBeer).toHaveBeenCalledTimes(1);
  });

  it("keeps debouncing duplicate scans across re-renders", async () => {
    // Regression: the de-dupe marker must live in a ref so it survives the
    // re-render that logging a beer triggers. With a plain `let` the second
    // scan would re-process the same QR and log a duplicate beer.
    (parseScanPayload as jest.Mock).mockReturnValue({
      type: "beer_log",
      userId: "u2",
      eventId: "e1",
    });
    (addBeer as jest.Mock).mockResolvedValue({ newBadges: [] });

    const setScanning = jest.fn();
    const refresh = jest.fn();
    const args: Parameters<typeof useScanHandler> = [
      { id: "u1" } as any,
      { id: "e1" } as any,
      { canManageLogs: true },
      jest.fn(),
      setScanning,
      refresh,
    ];
    const { result, rerender } = await renderHook(() => useScanHandler(...args));

    const nowSpy = jest.spyOn(Date, "now");
    nowSpy.mockReturnValue(1000);
    await result.current.handleScan("same");

    // Simulate the re-render caused by logging a beer, then scan again within
    // the 800ms window using the freshly-rendered handler.
    rerender({});
    nowSpy.mockReturnValue(1400);
    await result.current.handleScan("same");
    nowSpy.mockRestore();

    expect(addBeer).toHaveBeenCalledTimes(1);
  });

  it("handles haptics failures and still completes badge path", async () => {
    (parseScanPayload as jest.Mock).mockReturnValueOnce({
      type: "beer_log",
      userId: "u2",
      eventId: "e1",
    });
    (addBeer as jest.Mock).mockResolvedValueOnce({ newBadges: ["badge1"] });
    (Haptics.impactAsync as jest.Mock).mockRejectedValueOnce(
      new Error("no haptics"),
    );
    (Haptics.notificationAsync as jest.Mock).mockRejectedValueOnce(
      new Error("no haptics"),
    );

    const setScanning = jest.fn();
    const refresh = jest.fn();

    const { handleScan } = await renderScanHandler(
      { id: "u1" },
      { id: "e1" },
      { canManageLogs: true },
      jest.fn(),
      setScanning,
      refresh,
    );

    await handleScan("x");

    expect(addBeer).toHaveBeenCalled();
    expect(setScanning).toHaveBeenCalledWith(false);
    expect(refresh).toHaveBeenCalled();
    expect(audioService.playPsst).toHaveBeenCalled();
  });

  it("blocks beer logging against the offline local placeholder round", async () => {
    (parseScanPayload as jest.Mock).mockReturnValueOnce({
      type: "beer_log",
      userId: "u2",
    });
    const setScanning = jest.fn();
    const { handleScan } = await renderScanHandler(
      { id: "u1" },
      { id: "local" },
      { canManageLogs: true },
      jest.fn(),
      setScanning,
      jest.fn(),
    );
    await handleScan("local-qr");
    expect(alertSpy).toHaveBeenCalledWith("You're Offline", expect.any(String));
    expect(addBeer).not.toHaveBeenCalled();
    expect(setScanning).toHaveBeenCalledWith(false);
  });

  it("refreshes after a successful join_event scan", async () => {
    (parseScanPayload as jest.Mock).mockReturnValueOnce({
      type: "join_event",
      eventName: "Round",
      eventId: "e1",
    });
    (joinEvent as jest.Mock).mockResolvedValueOnce({ ok: true });
    const refresh = jest.fn().mockResolvedValue(undefined);
    const setScanning = jest.fn();
    const { handleScan } = await renderScanHandler(
      { id: "u1" },
      null,
      { canManageLogs: false },
      jest.fn(),
      setScanning,
      refresh,
    );
    await handleScan("join-qr");
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(alertSpy).toHaveBeenCalledWith("Joined!", expect.any(String));
  });

  it("blocks overlapping scans while one scan is still in flight", async () => {
    let finishBeer: (v: any) => void = () => undefined;
    (parseScanPayload as jest.Mock).mockReturnValue({
      type: "beer_log",
      userId: "u2",
      eventId: "e1",
    });
    (addBeer as jest.Mock).mockReturnValueOnce(
      new Promise((resolve) => (finishBeer = resolve)),
    );
    const { handleScan } = await renderScanHandler(
      { id: "u1" },
      { id: "e1" },
      { canManageLogs: true },
      jest.fn(),
      jest.fn(),
      jest.fn(),
    );
    const first = handleScan("qr-1");
    const second = handleScan("qr-2");
    finishBeer({ newBadges: [] });
    await Promise.all([first, second]);
    expect(addBeer).toHaveBeenCalledTimes(1);
  });

  it.each([
    [
      "drink",
      { type: "beer_log", userId: "u2", eventId: "e1" },
      { type: "beer_log", userId: "u3", eventId: "e1" },
      addBeer as jest.Mock,
      { newBadges: [] },
    ],
    [
      "stamp",
      { type: "stamp_redeem", stampId: "s1" },
      { type: "stamp_redeem", stampId: "s2" },
      redeemBeerStamp as jest.Mock,
      { ok: true, newBadges: [] },
    ],
  ])(
    "takes the next %s while the round still loads after the last one",
    async (_kind, firstCode, secondCode, save, saved) => {
      (parseScanPayload as jest.Mock)
        .mockReturnValueOnce(firstCode)
        .mockReturnValueOnce(secondCode);
      save.mockResolvedValueOnce(saved).mockResolvedValueOnce(saved);
      const setScanning = jest.fn();
      // The network hangs: loading the round again never ends.
      const refresh = jest.fn(() => new Promise<void>(() => undefined));
      const { handleScan } = await renderScanHandler(
        { id: "u1" },
        { id: "e1" },
        { canManageLogs: true },
        jest.fn(),
        setScanning,
        refresh,
      );
      void handleScan("qr-1");
      await waitFor(() => expect(refresh).toHaveBeenCalledTimes(1));
      expect(setScanning).toHaveBeenCalledWith(false);

      void handleScan("qr-2");
      await waitFor(() => expect(refresh).toHaveBeenCalledTimes(2));
      expect(save).toHaveBeenCalledTimes(2);
    },
  );

  describe("after a try without an answer", () => {
    const START = 1_000_000;
    const MINUTE = 60_000;
    const lost = { message: "TypeError: Network request failed", code: "" };
    const refused = { message: "denied", code: "42501" };
    const saved = { beer: { id: "b1" }, newBadges: [] };
    const sentIds = () =>
      (addBeer as jest.Mock).mock.calls.map(([, , , id]) => id);
    let nowSpy: jest.SpyInstance;

    beforeEach(() => {
      nowSpy = jest.spyOn(Date, "now").mockReturnValue(START);
      (addBeer as jest.Mock).mockReset();
      (parseScanPayload as jest.Mock)
        .mockReset()
        .mockImplementation((userId: string) => ({
          type: "beer_log",
          userId,
          eventId: "e1",
        }));
    });
    afterEach(() => nowSpy.mockRestore());

    const renderOrganizer = () =>
      renderScanHandler(
        { id: "u1" },
        { id: "e1" },
        { canManageLogs: true },
        jest.fn(),
        jest.fn(),
        jest.fn(),
      );

    it("sends the same drink again and tells that it was already saved", async () => {
      (addBeer as jest.Mock)
        .mockRejectedValueOnce(lost)
        .mockResolvedValueOnce({ ...saved, alreadySaved: true });
      const { handleScan } = await renderOrganizer();

      await handleScan("u2");
      expect(alertSpy).toHaveBeenLastCalledWith(
        "No Answer From the Server",
        "The beer may not have been saved. Please scan the code again; it will not be counted twice.",
      );

      nowSpy.mockReturnValue(START + 5 * MINUTE - 1);
      await handleScan("u2");
      expect(sentIds()[1]).toBe(sentIds()[0]);
      expect(alertSpy).toHaveBeenLastCalledWith(
        "Already Saved",
        "The first try had already saved this beer. It was not added again.",
      );
    });

    it("keeps the drink after an error page, too", async () => {
      (addBeer as jest.Mock)
        .mockRejectedValueOnce({ message: "<h1>504 Gateway Time-out</h1>" })
        .mockResolvedValueOnce(saved);
      const { handleScan } = await renderOrganizer();
      await handleScan("u2");
      expect(alertSpy).toHaveBeenLastCalledWith(
        "No Answer From the Server",
        expect.any(String),
      );
      nowSpy.mockReturnValue(START + 10_000);
      await handleScan("u2");
      expect(sentIds()[1]).toBe(sentIds()[0]);
    });

    it("counts a scan after 5 minutes as a new drink", async () => {
      (addBeer as jest.Mock)
        .mockRejectedValueOnce(lost)
        .mockResolvedValueOnce(saved);
      const { handleScan } = await renderOrganizer();
      await handleScan("u2");
      nowSpy.mockReturnValue(START + 5 * MINUTE);
      await handleScan("u2");
      expect(sentIds()[1]).not.toBe(sentIds()[0]);
    });

    it.each([
      ["saved", () => Promise.resolve(saved)],
      ["refused", () => Promise.reject(refused)],
    ])("counts the scan after a %s drink as a new one", async (_c, answer) => {
      (addBeer as jest.Mock)
        .mockRejectedValueOnce(lost)
        .mockImplementationOnce(answer)
        .mockResolvedValueOnce(saved);
      const { handleScan } = await renderOrganizer();
      for (const seconds of [0, 10, 20]) {
        nowSpy.mockReturnValue(START + seconds * 1000);
        await handleScan("u2");
      }
      const [first, second, third] = sentIds();
      expect(second).toBe(first);
      expect(third).not.toBe(first);
    });

    it("keeps the drinks of several people apart", async () => {
      (addBeer as jest.Mock)
        .mockRejectedValueOnce(lost)
        .mockRejectedValueOnce(lost)
        .mockResolvedValue(saved);
      const { handleScan } = await renderOrganizer();
      for (const userId of ["u2", "u3", "u2", "u3"]) await handleScan(userId);
      const [ann, bob, annAgain, bobAgain] = sentIds();
      expect(bob).not.toBe(ann);
      expect(annAgain).toBe(ann);
      expect(bobAgain).toBe(bob);
    });
  });

  it.each([
    [
      "is already saved",
      () => Promise.resolve({ ok: false, reason: "already_logged" }),
      "Stamp",
      "The beer for this stamp is already saved. It was not added again.",
    ],
    [
      "got no answer",
      () => Promise.reject({ message: "TimeoutError: no answer", code: "" }),
      "No Answer From the Server",
      "The beer may not have been saved. Please scan the stamp again; it will not be counted twice.",
    ],
    [
      "got an error page",
      () => Promise.reject({ message: "<h1>502 Bad Gateway</h1>" }),
      "No Answer From the Server",
      "The beer may not have been saved. Please scan the stamp again; it will not be counted twice.",
    ],
    [
      "failed",
      () => Promise.reject({ message: "denied", code: "42501" }),
      "Error",
      "An error occurred while redeeming the stamp.",
    ],
  ])("tells when a stamp %s", async (_case, answer, title, message) => {
    (parseScanPayload as jest.Mock).mockReturnValueOnce({
      type: "stamp_redeem",
      stampId: "s1",
    });
    (redeemBeerStamp as jest.Mock).mockImplementationOnce(answer);
    const { handleScan } = await renderScanHandler(
      { id: "u1" },
      { id: "e1" },
      { canManageLogs: false },
      jest.fn(),
      jest.fn(),
      jest.fn(),
    );
    await handleScan("stamp-qr");
    expect(alertSpy).toHaveBeenLastCalledWith(title, message);
    expect(audioService.playPsst).not.toHaveBeenCalled();
  });
});
