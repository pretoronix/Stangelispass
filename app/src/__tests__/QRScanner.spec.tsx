import React from "react";
import { Alert, Linking } from "react-native";
import { act, fireEvent, render, screen } from "@testing-library/react-native";
import * as Haptics from "expo-haptics";
import { QRScanner } from "@/components/features/QRScanner";

let mockPermission: any = null;
const mockRequest = jest.fn();
const mockCamera = jest.fn();

jest.mock("expo-camera", () => ({
  useCameraPermissions: () => [mockPermission, mockRequest],
  CameraView: (props: any) => {
    mockCamera(props);
    return null;
  },
}));
jest.mock("@expo/vector-icons", () => {
  const { Text } = jest.requireActual("react-native");
  return { Ionicons: ({ name }: any) => <Text>{`icon:${name}`}</Text> };
});

const alertSpy = jest.spyOn(Alert, "alert").mockImplementation(() => {});
const camera = () => mockCamera.mock.calls.at(-1)?.[0];
const scan = (data: string) =>
  act(async () => camera().onBarcodeScanned({ data }));

const onScan = jest.fn();
const onClose = jest.fn();
const renderScanner = () =>
  render(<QRScanner onScan={onScan} onClose={onClose} />);

beforeEach(() => {
  jest.clearAllMocks();
  jest.useFakeTimers();
  mockPermission = { granted: true, canAskAgain: true };
  onScan.mockResolvedValue(undefined);
});
afterEach(() => jest.useRealTimers());

describe("QRScanner: permission", () => {
  it("asks for permission while the status is unknown", async () => {
    mockPermission = null;
    await renderScanner();
    expect(mockRequest).toHaveBeenCalledTimes(1);
    expect(screen.getByText(/Requesting camera permission/)).toBeTruthy();
    expect(mockCamera).not.toHaveBeenCalled();
  });

  it("can ask again and be cancelled after a refusal", async () => {
    mockPermission = { granted: false, canAskAgain: true };
    await renderScanner();
    expect(mockRequest).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByText("Grant Permission"));
    expect(mockRequest).toHaveBeenCalledTimes(1);
    await fireEvent.press(screen.getByText("Cancel"));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("links to the system settings when denied for good", async () => {
    const settings = jest
      .spyOn(Linking, "openSettings")
      .mockResolvedValue(undefined);
    mockPermission = { granted: false, canAskAgain: false };
    await renderScanner();
    expect(screen.queryByText("Grant Permission")).toBeNull();
    await fireEvent.press(screen.getByText("Open Settings"));
    expect(settings).toHaveBeenCalledTimes(1);
  });
});

describe("QRScanner: scanning", () => {
  it("passes the code on and pauses for two seconds", async () => {
    await renderScanner();
    expect(camera().barcodeScannerSettings).toEqual({ barcodeTypes: ["qr"] });
    await scan("payload");
    expect(onScan).toHaveBeenCalledWith("payload");
    expect(camera().onBarcodeScanned).toBeUndefined();
    await act(async () => jest.advanceTimersByTime(1999));
    expect(camera().onBarcodeScanned).toBeUndefined();
    await act(async () => jest.advanceTimersByTime(1));
    expect(camera().onBarcodeScanned).toEqual(expect.any(Function));
  });

  it("recovers when handling the scan fails or haptics are missing", async () => {
    (Haptics.notificationAsync as jest.Mock).mockRejectedValueOnce(
      new Error("none"),
    );
    onScan.mockRejectedValue(new Error("network"));
    await renderScanner();
    await scan("payload");
    await act(async () => jest.advanceTimersByTime(2000));
    expect(camera().onBarcodeScanned).toEqual(expect.any(Function));
  });

  it("rejects empty codes, then scans again", async () => {
    await renderScanner();
    await scan("   ");
    expect(onScan).not.toHaveBeenCalled();
    expect(alertSpy).toHaveBeenCalledWith("Invalid QR", expect.any(String));
    await act(async () => jest.advanceTimersByTime(2000));
    expect(camera().onBarcodeScanned).toEqual(expect.any(Function));
  });

  it("restarts the pause instead of stacking timers", async () => {
    await renderScanner();
    const handler = camera().onBarcodeScanned;
    await act(async () => handler({ data: "" }));
    await act(async () => jest.advanceTimersByTime(1500));
    await act(async () => handler({ data: "" }));
    await act(async () => jest.advanceTimersByTime(1000));
    expect(camera().onBarcodeScanned).toBeUndefined();
    await act(async () => jest.advanceTimersByTime(1000));
    expect(camera().onBarcodeScanned).toEqual(expect.any(Function));
  });

  it("does not schedule a reset after closing mid-scan", async () => {
    let finish: () => void = () => {};
    onScan.mockReturnValue(new Promise<void>((r) => (finish = r)));
    const view = await renderScanner();
    await scan("payload");
    await view.unmount();
    const setTimer = jest.spyOn(globalThis, "setTimeout");
    await act(async () => finish());
    expect(setTimer.mock.calls.filter((c) => c[1] === 2000)).toEqual([]);
  });

  it("clears a pending pause on unmount", async () => {
    const view = await renderScanner();
    const setTimer = jest.spyOn(globalThis, "setTimeout");
    const clearTimer = jest.spyOn(globalThis, "clearTimeout");
    await scan("");
    const index = setTimer.mock.calls.findIndex((c) => c[1] === 2000);
    const timer = setTimer.mock.results[index]?.value;
    expect(timer).toBeDefined();
    expect(clearTimer).not.toHaveBeenCalledWith(timer);
    await view.unmount();
    expect(clearTimer).toHaveBeenCalledWith(timer);
  });

  it("toggles the torch and closes", async () => {
    await renderScanner();
    expect(camera().enableTorch).toBe(false);
    await fireEvent.press(screen.getByText("icon:flash-off"));
    expect(camera().enableTorch).toBe(true);
    await fireEvent.press(screen.getByText("icon:flash"));
    expect(camera().enableTorch).toBe(false);
    await fireEvent.press(screen.getByText("icon:close-circle"));
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});

describe("QRScanner: rapid events and labels", () => {
  // Two camera events can arrive before React re-renders.
  it("handles only one of two events fired in the same frame", async () => {
    await renderScanner();
    const handler = camera().onBarcodeScanned;
    await act(async () => {
      handler({ data: "a" });
      handler({ data: "b" });
    });
    expect(onScan).toHaveBeenCalledTimes(1);
  });

  it("labels the icon-only torch button for VoiceOver", async () => {
    await renderScanner();
    expect(screen.getByLabelText(/flash|torch|light/i)).toBeTruthy();
  });
});
