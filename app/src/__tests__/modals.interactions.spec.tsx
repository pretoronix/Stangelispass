import React from "react";
import { Alert, Linking, Share } from "react-native";
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react-native";
import * as Haptics from "expo-haptics";
import { AgeGate } from "@/components/AgeGate";
import { InviteModal } from "@/components/features/InviteModal";
import { MVPModal } from "@/components/features/MVPModal";
import { StartRoundPrompt } from "@/components/home/StartRoundPrompt";
import { BroadcastModal } from "@/components/notifications/BroadcastModal";
import { LEGAL_URLS } from "@/config/legal";
import { reportError } from "@/utils/logger";

const mockSend = jest.fn();
const mockQr = jest.fn();

jest.mock("@expo/vector-icons", () => {
  const { Text } = jest.requireActual("react-native");
  const Icon = ({ name }: any) => <Text>{`icon:${name}`}</Text>;
  return { Ionicons: Icon, MaterialCommunityIcons: Icon };
});
jest.mock("react-native-qrcode-svg", () => (props: any) => {
  mockQr(props);
  return null;
});
jest.mock("@/services/ageGate", () => ({
  MINIMUM_AGE: 18,
  getAgeGateStatus: jest.fn(async () => "unknown"),
  setAgeGateStatus: jest.fn(),
}));
jest.mock("@/hooks/useNotificationsQuery", () => ({
  useSendBroadcast: () => ({ mutateAsync: mockSend, isPending: false }),
}));

const alertSpy = jest.spyOn(Alert, "alert").mockImplementation(() => {});

beforeEach(() => jest.clearAllMocks());

describe("AgeGate links", () => {
  it.each(["resolves", "rejects"])(
    "opens terms and privacy without leaving the gate (openURL %s)",
    async (outcome) => {
      const open = jest.spyOn(Linking, "openURL");
      if (outcome === "resolves") open.mockResolvedValue(true as any);
      else open.mockRejectedValue(new Error("no browser"));
      await render(<AgeGate>{null}</AgeGate>);
      await fireEvent.press(await screen.findByTestId("age-gate-terms-link"));
      await fireEvent.press(screen.getByText("Privacy Policy"));
      expect(open.mock.calls).toEqual([
        [LEGAL_URLS.terms],
        [LEGAL_URLS.privacy],
      ]);
      expect(screen.getByTestId("age-gate")).toBeTruthy();
    },
  );
});

it("InviteModal encodes a join code valid for two hours and closes", async () => {
  const onClose = jest.fn();
  const before = Date.now();
  await render(
    <InviteModal visible onClose={onClose} eventId="e1" eventName="Night Out" />,
  );
  const data = JSON.parse(mockQr.mock.calls[0][0].value);
  expect(data).toMatchObject({
    type: "JOIN_EVENT",
    eventId: "e1",
    eventName: "Night Out",
  });
  const validMs = Date.parse(data.expire) - before;
  expect(validMs).toBeGreaterThanOrEqual(2 * 3600000);
  expect(validMs).toBeLessThan(2 * 3600000 + 10000);
  await fireEvent.press(screen.getByText("icon:close"));
  expect(onClose).toHaveBeenCalledTimes(1);
});

describe("MVPModal", () => {
  it("shares the VIP recap with quote but no drink counts (1.4.3)", async () => {
    (Haptics.selectionAsync as jest.Mock).mockRejectedValueOnce(
      new Error("none"),
    );
    const share = jest
      .spyOn(Share, "share")
      .mockResolvedValue({ action: Share.sharedAction } as any);
    const onClose = jest.fn();
    await render(
      <MVPModal
        visible
        onClose={onClose}
        vipName="Bob"
        featuredQuote="To love!"
      />,
    );
    expect(screen.getByText("GROOM RECAP")).toBeTruthy();
    await fireEvent.press(screen.getByText("Share & Close"));
    const message = (share.mock.calls[0]![0] as any).message as string;
    expect(message).toContain("celebrating Groom Bob");
    expect(message).toContain("“To love!”");
    expect(message).not.toMatch(/\d/);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("stays open when sharing fails", async () => {
    jest.spyOn(Share, "share").mockRejectedValue(new Error("no share"));
    const onClose = jest.fn();
    await render(<MVPModal visible onClose={onClose} />);
    await fireEvent.press(screen.getByText("Share & Close"));
    expect(reportError).toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByText("Close"));
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});

describe("StartRoundPrompt", () => {
  const onSubmit = jest.fn();
  const onCancel = jest.fn();
  const renderPrompt = (over: Record<string, unknown> = {}) =>
    render(
      <StartRoundPrompt
        visible
        pendingAction="join_event"
        startRoundName=""
        setStartRoundName={jest.fn()}
        beerPrice="5.00"
        setBeerPrice={jest.fn()}
        pendingJoinEventName=""
        promptSubmitting={false}
        onSubmit={onSubmit}
        onCancel={onCancel}
        {...over}
      />,
    );

  it("joins with the return key", async () => {
    await renderPrompt();
    expect(screen.getByText(/to join this round/)).toBeTruthy();
    expect(screen.queryByPlaceholderText("5.00")).toBeNull();
    await fireEvent(
      screen.getByPlaceholderText("Your name"),
      "submitEditing",
    );
    expect(onSubmit).toHaveBeenCalledTimes(1);
  });

  it("asks for the price before starting a round", async () => {
    await renderPrompt({ pendingAction: "start_round" });
    await fireEvent(
      screen.getByPlaceholderText("Your name"),
      "submitEditing",
    );
    expect(onSubmit).not.toHaveBeenCalled();
    await fireEvent(screen.getByPlaceholderText("5.00"), "submitEditing");
    expect(onSubmit).toHaveBeenCalledTimes(1);
  });

  it("disables the button while submitting", async () => {
    await renderPrompt({ promptSubmitting: true });
    await fireEvent.press(screen.getByText("Please wait..."));
    expect(onSubmit).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByText("Cancel"));
    expect(onCancel).toHaveBeenCalledTimes(1);
  });
});

describe("BroadcastModal", () => {
  const onClose = jest.fn();
  const renderModal = () =>
    render(
      <BroadcastModal
        visible
        onClose={onClose}
        eventId="e1"
        senderId="u1"
        eventName="Night Out"
      />,
    );
  const type = (text: string) =>
    fireEvent.changeText(
      screen.getByPlaceholderText("Type your message..."),
      text,
    );

  it("asks before discarding a draft", async () => {
    await renderModal();
    await type("Next bar!");
    await fireEvent.press(screen.getByTestId("broadcast-cancel-button"));
    expect(onClose).not.toHaveBeenCalled();
    const [title, , buttons] = alertSpy.mock.calls[0] as any[];
    expect(title).toBe("Discard Message?");
    await act(async () =>
      buttons.find((b: any) => b.text === "Discard").onPress(),
    );
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(screen.queryByDisplayValue("Next bar!")).toBeNull();
  });

  it("closes directly without a draft", async () => {
    await renderModal();
    await fireEvent.press(screen.getByText("icon:close"));
    expect(alertSpy).not.toHaveBeenCalled();
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("shows unexpected errors", async () => {
    mockSend.mockRejectedValue(new Error(""));
    await renderModal();
    await type("Next bar!");
    await fireEvent.press(screen.getByTestId("broadcast-send-button"));
    await waitFor(() =>
      expect(alertSpy).toHaveBeenCalledWith(
        "Error",
        "An unexpected error occurred.",
        expect.any(Array),
      ),
    );
    expect(onClose).not.toHaveBeenCalled();
  });

  // Haptics are optional feedback around sending.
  it("shows success, not an error, when only haptics fail", async () => {
    const notify = Haptics.notificationAsync as jest.Mock;
    notify.mockRejectedValueOnce(new Error("none"));
    mockSend.mockResolvedValue({ success: true, count: 1 });
    await renderModal();
    await type("Next bar!");
    await fireEvent.press(screen.getByTestId("broadcast-send-button"));
    expect(mockSend).toHaveBeenCalledTimes(1);
    expect(alertSpy.mock.calls.map((c) => c[0])).not.toContain("Error");
  });

  it("sends the broadcast even if haptics fail", async () => {
    const impact = Haptics.impactAsync as jest.Mock;
    impact.mockRejectedValue(new Error("none"));
    mockSend.mockResolvedValue({ success: true, count: 1 });
    try {
      await renderModal();
      await type("Next bar!");
      await fireEvent.press(screen.getByTestId("broadcast-send-button"));
    } finally {
      impact.mockResolvedValue(undefined);
    }
    expect(mockSend).toHaveBeenCalled();
  });
});
