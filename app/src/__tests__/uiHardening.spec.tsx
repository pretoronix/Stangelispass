import React from "react";
import { Alert, Share } from "react-native";
import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { colors } from "@/lib/theme";
import { ContentModerationSheet } from "@/components/features/moderation/ContentModerationSheet";
import { QRGenerator } from "@/components/features/QRGenerator";
import { InviteModal } from "@/components/features/InviteModal";
import { StartEventModal } from "@/components/settings/StartEventModal";
import { SafeRideCard } from "@/components/features/SafeRideCard";
import { BlockedMembersSection } from "@/components/settings/BlockedMembersSection";
import { SimplePourFeedback } from "@/components/animations/SimplePourFeedback";

const mockQrProps = jest.fn();
jest.mock("react-native-qrcode-svg", () => (props: any) => {
  mockQrProps(props);
  return null;
});

const mockReport = jest.fn();
const mockBlock = jest.fn();
let mockBlockedState: any = {
  data: [],
  isLoading: false,
  error: null,
  refetch: jest.fn(),
};
let mockUnblockPending = false;
const mockUnblock = jest.fn();

jest.mock("@/hooks/useModeration", () => ({
  useReportContent: () => ({ mutate: mockReport, isPending: false }),
  useBlockUser: () => ({ mutate: mockBlock }),
  useBlockedUsers: () => mockBlockedState,
  useUnblockUser: () => ({
    mutate: mockUnblock,
    isPending: mockUnblockPending,
  }),
}));

const relativeLuminance = (hex: string): number => {
  const clean = hex.replace("#", "").slice(0, 6);
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  const lin = (c: number) =>
    c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
};

const contrastRatio = (fg: string, bg: string): number => {
  const l1 = relativeLuminance(fg);
  const l2 = relativeLuminance(bg);
  const [light, dark] = l1 >= l2 ? [l1, l2] : [l2, l1];
  return (light + 0.05) / (dark + 0.05);
};

beforeEach(() => {
  jest.clearAllMocks();
  mockBlockedState = {
    data: [],
    isLoading: false,
    error: null,
    refetch: jest.fn(),
  };
  mockUnblockPending = false;
});

describe("UI Hardening", () => {
  it("keeps theme.textMuted at WCAG AA contrast on surface", () => {
    expect(colors.textMuted).toBe("#8E8E93");
    expect(contrastRatio(colors.textMuted, colors.surface)).toBeGreaterThanOrEqual(
      4.5,
    );
  });

  it("renders ContentModerationSheet inline without nesting a Modal and alerts on report error", async () => {
    const alertSpy = jest.spyOn(Alert, "alert").mockImplementation(() => {});
    const view = await render(
      <ContentModerationSheet
        target={{ momentId: "m1", userId: "bob", userName: "Bob" }}
        reporterId="me"
        inlineOverlay
        onClose={jest.fn()}
      />,
    );
    expect((view.toJSON() as any)?.type).toBe("View");
    expect(screen.getByTestId("moderation-sheet")).toBeTruthy();

    await fireEvent.press(screen.getByTestId("moderation-report-moment"));
    await fireEvent.press(
      screen.getByTestId("moderation-reason-inappropriate"),
    );
    await fireEvent.press(screen.getByTestId("moderation-submit"));
    await act(async () => mockReport.mock.calls[0][1].onError(new Error("net")));
    expect(alertSpy).toHaveBeenCalledWith(
      "Report not sent",
      expect.stringContaining("could not be sent"),
    );
  });

  it("renders high-contrast black-on-white QR codes in QRGenerator and InviteModal", async () => {
    const shareSpy = jest
      .spyOn(Share, "share")
      .mockResolvedValue({ action: Share.sharedAction } as any);

    await render(
      <QRGenerator userId="u1" userName="Alice" eventId="e1" mode="log" />,
    );
    expect(mockQrProps).toHaveBeenCalledWith(
      expect.objectContaining({
        color: "#000000",
        backgroundColor: "#FFFFFF",
      }),
    );

    mockQrProps.mockClear();
    await render(
      <InviteModal
        visible
        onClose={jest.fn()}
        eventId="e1"
        eventName="Pub Night"
      />,
    );
    expect(mockQrProps).toHaveBeenCalledWith(
      expect.objectContaining({
        color: "#000000",
        backgroundColor: "#FFFFFF",
      }),
    );
    expect(screen.getByText("Scan to Join This Round")).toBeTruthy();
    expect(screen.queryByText(/Secure Peer-to-Peer/i)).toBeNull();

    await fireEvent.press(screen.getByTestId("invite.share"));
    expect(shareSpy).toHaveBeenCalledWith({
      message: expect.stringContaining("Pub Night"),
    });
  });

  it("disables both buttons and shows Starting... when StartEventModal is starting", async () => {
    const onCancel = jest.fn();
    const onStart = jest.fn();
    await render(
      <StartEventModal
        visible
        eventName="Friday"
        passType="day"
        beerPrice="5.00"
        starting
        onChangeEventName={jest.fn()}
        onChangePassType={jest.fn()}
        onChangeBeerPrice={jest.fn()}
        onCancel={onCancel}
        onStart={onStart}
      />,
    );
    expect(screen.getByText("Starting...")).toBeTruthy();
    await fireEvent.press(screen.getByText("Starting..."));
    await fireEvent.press(screen.getByText("Cancel"));
    expect(onStart).not.toHaveBeenCalled();
    expect(onCancel).not.toHaveBeenCalled();
  });

  it("uses dark text on amber Taxi button in SafeRideCard", async () => {
    await render(
      <SafeRideCard
        stats={{ bac: 0.5, canDrive: false, clearInHours: 3.3 } as any}
        roundHasBeers
      />,
    );
    expect(screen.getByText("Find a Taxi")).toHaveStyle({
      color: colors.background,
    });
  });

  it("shows error + retry and disables Unblock while pending in BlockedMembersSection", async () => {
    const refetch = jest.fn();
    mockBlockedState = {
      data: [],
      isLoading: false,
      error: new Error("offline"),
      refetch,
    };
    const view = await render(<BlockedMembersSection />);
    await fireEvent.press(screen.getByTestId("blocked-members-retry"));
    expect(refetch).toHaveBeenCalledTimes(1);

    mockBlockedState = {
      data: [{ userId: "u2", name: "Bob" }],
      isLoading: false,
      error: null,
      refetch,
    };
    mockUnblockPending = true;
    await view.rerender(<BlockedMembersSection />);
    expect(screen.getByTestId("unblock-u2")).toBeDisabled();
  });

  it("allows tapping SimplePourFeedback to dismiss immediately", async () => {
    const onComplete = jest.fn();
    await render(<SimplePourFeedback visible onComplete={onComplete} />);
    await fireEvent.press(screen.getByLabelText("Dismiss beer logged feedback"));
    expect(onComplete).toHaveBeenCalledTimes(1);
  });
});
