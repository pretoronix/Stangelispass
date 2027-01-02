import React from "react";
import { Alert, Platform, Share } from "react-native";
import { act, fireEvent, render, screen } from "@testing-library/react-native";
import * as FileSystem from "expo-file-system/legacy";
import * as Sharing from "expo-sharing";
import { InviteModal } from "@/components/features/InviteModal";

const mockCapture = jest.fn();
jest.mock("@/utils/shareImage", () => ({
  captureView: (...args: any[]) => mockCapture(...args),
}));
jest.mock("expo-sharing", () => ({
  isAvailableAsync: jest.fn(),
  shareAsync: jest.fn(),
}));
jest.mock("expo-file-system/legacy", () => ({ deleteAsync: jest.fn() }));
jest.mock("react-native-qrcode-svg", () => () => null);

const alertSpy = jest.spyOn(Alert, "alert").mockImplementation(() => {});
const shareText = jest.spyOn(Share, "share");
const shareFile = Sharing.shareAsync as jest.Mock;
const FILE = "file:///tmp/invite.png";
const originalOS = Platform.OS;

const renderInvite = () =>
  render(
    <InviteModal
      visible
      onClose={jest.fn()}
      eventId="e1"
      eventName="Pub Night"
    />,
  );
const pressShare = () => fireEvent.press(screen.getByTestId("invite.share"));

beforeEach(() => {
  jest.clearAllMocks();
  shareText.mockResolvedValue({ action: Share.sharedAction } as any);
  shareFile.mockResolvedValue(undefined);
  mockCapture.mockResolvedValue(FILE);
  (Sharing.isAvailableAsync as jest.Mock).mockResolvedValue(true);
  (FileSystem.deleteAsync as jest.Mock).mockResolvedValue(undefined);
});
afterEach(() =>
  Object.defineProperty(Platform, "OS", {
    value: originalOS,
    configurable: true,
  }),
);

describe("InviteModal: Share Invite", () => {
  it("shares the QR code as an image and removes the file afterwards", async () => {
    await renderInvite();
    await pressShare();
    // The captured view exists, i.e. the ref is attached.
    expect(mockCapture.mock.calls[0][0].current).toBeTruthy();
    expect(shareFile).toHaveBeenCalledWith(FILE);
    expect(shareText).not.toHaveBeenCalled();
    expect(FileSystem.deleteAsync).toHaveBeenCalledWith(FILE, {
      idempotent: true,
    });
  });

  it("tells on the image which round it is for and how to use it", async () => {
    await renderInvite();
    expect(screen.getByTestId("invite.qr_image")).toHaveTextContent(
      /Pub Night.*phone's camera.*Stängelispass/,
    );
  });

  it.each([
    ["the capture fails", () => mockCapture.mockResolvedValue(null)],
    [
      "files cannot be shared",
      () => (Sharing.isAvailableAsync as jest.Mock).mockResolvedValue(false),
    ],
    [
      "it runs on the web",
      () =>
        Object.defineProperty(Platform, "OS", {
          value: "web",
          configurable: true,
        }),
    ],
  ])("shares the text when %s", async (_case, arrange) => {
    arrange();
    await renderInvite();
    await pressShare();
    expect(shareFile).not.toHaveBeenCalled();
    expect(shareText).toHaveBeenCalledWith({
      message: expect.stringMatching(/"Pub Night".*https:\/\/.*\/join#e1$/),
    });
  });

  it("reports a failure and can be used again", async () => {
    shareFile.mockRejectedValueOnce(new Error("busy"));
    await renderInvite();
    await pressShare();
    expect(alertSpy).toHaveBeenCalledWith(
      "Could not share",
      expect.any(String),
    );
    await pressShare();
    expect(shareFile).toHaveBeenCalledTimes(2);
  });

  it("opens one share sheet for two taps", async () => {
    let finish: (uri: string) => void = () => undefined;
    mockCapture.mockReturnValue(new Promise((resolve) => (finish = resolve)));
    await renderInvite();
    await pressShare();
    await pressShare();
    expect(mockCapture).toHaveBeenCalledTimes(1);
    await act(async () => finish(FILE));
    expect(shareFile).toHaveBeenCalledTimes(1);
  });
});
