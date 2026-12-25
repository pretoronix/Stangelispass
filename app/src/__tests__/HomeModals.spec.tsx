import React from "react";
import { render } from "@testing-library/react-native";
import { HomeModals } from "@/components/home/HomeModals";

// Mock sub-components
jest.mock("@/components/features/MVPModal", () => ({
  MVPModal: jest.fn(() => null),
}));
jest.mock("@/components/features/QRScanner", () => ({
  QRScanner: jest.fn(() => null),
}));
jest.mock("@/components/home/StartRoundPrompt", () => ({
  StartRoundPrompt: jest.fn(() => null),
}));
jest.mock("@/components/features/InviteModal", () => ({
  InviteModal: jest.fn(() => null),
}));
jest.mock("@/components/notifications/BroadcastModal", () => ({
  BroadcastModal: jest.fn(() => null),
}));
jest.mock("@/components/features/polls/PollsModal", () => ({
  PollsModal: jest.fn(() => null),
}));
jest.mock("@/components/features/RoundBillModal", () => ({
  RoundBillModal: jest.fn(() => null),
}));

describe("HomeModals", () => {
  const defaultProps = {
    showRecap: false,
    setShowRecap: jest.fn(),
    scanning: false,
    setScanning: jest.fn(),
    handleScan: jest.fn(),
    eventActions: {
      showStartRoundPrompt: false,
      pendingAction: null,
      startRoundName: "",
      setStartRoundName: jest.fn(),
      beerPrice: "5.0",
      setBeerPrice: jest.fn(),
      pendingJoinEventName: "",
      promptSubmitting: false,
      submitNamePrompt: jest.fn(),
      setShowStartRoundPrompt: jest.fn(),
    },
    activeEvent: { id: "e1", name: "Event 1" },
    currentUser: { id: "u1" },
    showInvite: false,
    setShowInvite: jest.fn(),
    showBroadcast: false,
    setShowBroadcast: jest.fn(),
  };

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("renders without crashing", async () => {
    await render(<HomeModals {...defaultProps} />);
  });

  it("passes correct props to MVPModal", async () => {
    const { MVPModal } = require("@/components/features/MVPModal");
    await render(<HomeModals {...defaultProps} showRecap={true} />);
    expect(MVPModal.mock.calls[0][0]).toEqual(
      expect.objectContaining({
        visible: true,
      }),
    );
  });

  it("renders QRScanner when scanning is true", async () => {
    const { QRScanner } = require("@/components/features/QRScanner");
    await render(<HomeModals {...defaultProps} scanning={true} />);
    expect(QRScanner.mock.calls[0][0]).toEqual(
      expect.objectContaining({ onScan: defaultProps.handleScan }),
    );
  });

  it("passes correct props to StartRoundPrompt", async () => {
    const { StartRoundPrompt } = require("@/components/home/StartRoundPrompt");
    const eventActions = {
      ...defaultProps.eventActions,
      showStartRoundPrompt: true,
    };
    await render(<HomeModals {...defaultProps} eventActions={eventActions} />);
    expect(StartRoundPrompt.mock.calls[0][0]).toEqual(
      expect.objectContaining({
        visible: true,
        beerPrice: "5.0",
      }),
    );
  });

  it("renders InviteModal with correct props", async () => {
    const { InviteModal } = require("@/components/features/InviteModal");
    await render(<HomeModals {...defaultProps} showInvite={true} />);
    expect(InviteModal.mock.calls[0][0]).toEqual(
      expect.objectContaining({
        visible: true,
        eventId: "e1",
        eventName: "Event 1",
      }),
    );
  });

  it("renders BroadcastModal when showBroadcast is true and event is active", async () => {
    const {
      BroadcastModal,
    } = require("@/components/notifications/BroadcastModal");
    await render(<HomeModals {...defaultProps} showBroadcast={true} />);
    expect(BroadcastModal.mock.calls[0][0]).toEqual(
      expect.objectContaining({
        visible: true,
        eventId: "e1",
        senderId: "u1",
      }),
    );
  });

  it("does not render BroadcastModal when activeEvent is null", async () => {
    const {
      BroadcastModal,
    } = require("@/components/notifications/BroadcastModal");
    await render(
      <HomeModals {...defaultProps} showBroadcast={true} activeEvent={null} />,
    );
    expect(BroadcastModal).not.toHaveBeenCalled();
  });

  it("forwards JGA template, drink mode, and accent props to MVPModal, PollsModal, and StartRoundPrompt", async () => {
    const { MVPModal } = require("@/components/features/MVPModal");
    const { PollsModal } = require("@/components/features/polls/PollsModal");
    const { StartRoundPrompt } = require("@/components/home/StartRoundPrompt");

    const selectEventTemplate = jest.fn();
    const selectDrinkMode = jest.fn();
    const setAccentTheme = jest.fn();

    await render(
      <HomeModals
        {...defaultProps}
        showRecap={true}
        showPolls={true}
        setShowPolls={jest.fn()}
        activeEvent={{
          id: "e1",
          name: "Sarah's JGA",
          event_template: "bride",
          drink_mode: "prosecco",
          accent_theme: "rose_gold",
        }}
        recapEventTemplate="bride"
        recapDrinkMode="prosecco"
        recapAccentColor="#F2A7B5"
        accentColor="#F2A7B5"
        eventActions={{
          ...defaultProps.eventActions,
          eventTemplate: "bride",
          selectEventTemplate,
          drinkMode: "prosecco",
          selectDrinkMode,
          accentTheme: "rose_gold",
          setAccentTheme,
        }}
      />,
    );

    expect(MVPModal.mock.calls[0][0]).toEqual(
      expect.objectContaining({
        eventTemplate: "bride",
        drinkMode: "prosecco",
        accentColor: "#F2A7B5",
      }),
    );
    expect(PollsModal.mock.calls[0][0]).toEqual(
      expect.objectContaining({
        eventTemplate: "bride",
        accentColor: "#F2A7B5",
      }),
    );
    expect(StartRoundPrompt.mock.calls[0][0]).toEqual(
      expect.objectContaining({
        eventTemplate: "bride",
        onSelectEventTemplate: selectEventTemplate,
        drinkMode: "prosecco",
        onSelectDrinkMode: selectDrinkMode,
        accentTheme: "rose_gold",
        onSelectAccentTheme: setAccentTheme,
      }),
    );
  });

  it("renders RoundBillModal with VIP and drink unit props when showRoundBill is true", async () => {
    const { RoundBillModal } = require("@/components/features/RoundBillModal");
    await render(
      <HomeModals
        {...defaultProps}
        showRoundBill={true}
        setShowRoundBill={jest.fn()}
        billCounts={[{ userId: "u1", name: "Alice", count: 2 }]}
        vipName="Sarah"
        vipTitle="Bride"
        activeEvent={{
          id: "e1",
          name: "Sarah's JGA",
          beer_price: 8,
          drink_mode: "prosecco",
          vip_user_id: "u2",
          vip_title: "Bride",
          accent_theme: "rose_gold",
        }}
      />,
    );
    expect(RoundBillModal.mock.calls[0][0]).toEqual(
      expect.objectContaining({
        visible: true,
        eventId: "e1",
        eventName: "Sarah's JGA",
        drinkUnit: "drinks",
        vipUserId: "u2",
        vipName: "Sarah",
        vipTitle: "Bride",
        accentColor: "#F2A7B5",
      }),
    );
  });
});
