import React from "react";
import { Platform } from "react-native";
import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { HomeModals } from "@/components/home/HomeModals";

/** Every modal must close through its own setter and nothing else. */
const mockProps: Record<string, any> = {};
const mockCapture = (name: string) => (props: any) => {
  mockProps[name] = props;
  return null;
};
jest.mock("@/components/features/MVPModal", () => ({
  MVPModal: (p: any) => mockCapture("recap")(p),
}));
jest.mock("@/components/features/QRScanner", () => ({
  QRScanner: (p: any) => mockCapture("scanner")(p),
}));
jest.mock("@/components/home/StartRoundPrompt", () => ({
  StartRoundPrompt: (p: any) => mockCapture("start")(p),
}));
jest.mock("@/components/features/InviteModal", () => ({
  InviteModal: (p: any) => mockCapture("invite")(p),
}));
jest.mock("@/components/notifications/BroadcastModal", () => ({
  BroadcastModal: (p: any) => mockCapture("broadcast")(p),
}));
jest.mock("@/components/features/polls/PollsModal", () => ({
  PollsModal: (p: any) => mockCapture("polls")(p),
}));
jest.mock("@/components/features/moments/MomentsModal", () => ({
  MomentsModal: (p: any) => mockCapture("moments")(p),
}));

// Keeps the scanner modal reachable after `visible` went false, like iOS does
// until the slide out ends.
jest.mock("react-native/Libraries/Modal/Modal", () => {
  const { View } = jest.requireActual("react-native");
  return {
    __esModule: true,
    default: (p: any) => {
      mockProps.scannerModal = p;
      return <View onRequestClose={p.onRequestClose}>{p.children}</View>;
    },
  };
});

const setters = {
  setShowRecap: jest.fn(),
  setScanning: jest.fn(),
  setShowInvite: jest.fn(),
  setShowBroadcast: jest.fn(),
  setShowPolls: jest.fn(),
  setShowMoments: jest.fn(),
};
const eventActions = {
  setStartRoundName: jest.fn(),
  setBeerPrice: jest.fn(),
  setShowStartRoundPrompt: jest.fn(),
  submitNamePrompt: jest.fn(),
};
const props: React.ComponentProps<typeof HomeModals> = {
  ...setters,
  showRecap: true,
  scanning: true,
  handleScan: jest.fn(),
  eventActions,
  activeEvent: { id: "e1", name: "Night Out" },
  currentUser: { id: "u1" },
  showInvite: true,
  showBroadcast: true,
  showPolls: true,
  showMoments: true,
};

beforeEach(() => {
  jest.clearAllMocks();
  Object.keys(mockProps).forEach((k) => delete mockProps[k]);
});

describe("HomeModals callbacks", () => {
  it.each([
    ["recap", "setShowRecap"],
    ["scanner", "setScanning"],
    ["invite", "setShowInvite"],
    ["broadcast", "setShowBroadcast"],
    ["polls", "setShowPolls"],
    ["moments", "setShowMoments"],
  ] as const)("%s closes via %s", async (modal, setter) => {
    await render(<HomeModals {...props} />);
    await act(async () => mockProps[modal].onClose());
    for (const [name, fn] of Object.entries(setters)) {
      expect(fn).toHaveBeenCalledTimes(name === setter ? 1 : 0);
    }
    expect(setters[setter]).toHaveBeenCalledWith(false);
  });

  it("closes the scanner with the system back gesture", async () => {
    await render(<HomeModals {...props} />);
    const modal = screen.root;
    expect(modal).toBeTruthy();
    await fireEvent(modal!, "requestClose");
    expect(setters.setScanning).toHaveBeenCalledWith(false);
  });

  it("resets the start-round form on cancel", async () => {
    await render(<HomeModals {...props} />);
    await act(async () => mockProps.start.onCancel());
    expect(eventActions.setStartRoundName).toHaveBeenCalledWith("");
    expect(eventActions.setBeerPrice).toHaveBeenCalledWith("5.00");
    expect(eventActions.setShowStartRoundPrompt).toHaveBeenCalledWith(false);
  });

  it("needs a round, a profile and a setter for polls and moments", async () => {
    const view = await render(<HomeModals {...props} currentUser={null} />);
    expect(mockProps.polls).toBeUndefined();
    await view.rerender(<HomeModals {...props} activeEvent={null} />);
    await view.rerender(
      <HomeModals
        {...props}
        setShowPolls={undefined}
        setShowMoments={undefined}
      />,
    );
    expect(mockProps.polls).toBeUndefined();
    expect(mockProps.moments).toBeUndefined();
    expect(mockProps.broadcast).toBeDefined();
  });
});

// iOS shows no second modal while the first one is still sliding out.
describe("name prompt after scanning an invitation", () => {
  const originalOS = Platform.OS;
  const setOS = (os: string) =>
    Object.defineProperty(Platform, "OS", { value: os, configurable: true });
  const home = (scanning: boolean, showStartRoundPrompt: boolean) => (
    <HomeModals
      {...props}
      showRecap={false}
      scanning={scanning}
      eventActions={{ ...eventActions, showStartRoundPrompt }}
    />
  );
  const prompt = () => mockProps.start.visible;
  const scannerIsGone = () =>
    act(async () => mockProps.scannerModal.onDismiss?.());

  beforeEach(() => {
    jest.useFakeTimers();
    setOS("ios");
  });
  afterEach(() => {
    jest.useRealTimers();
    setOS(originalOS);
  });

  it("waits until the scanner has gone, then opens once and closes for good", async () => {
    const view = await render(home(true, false));
    await view.rerender(home(false, true));
    expect(prompt()).toBe(false);

    await scannerIsGone();
    expect(prompt()).toBe(true);

    await view.rerender(home(false, false));
    expect(prompt()).toBe(false);
    await act(async () => jest.advanceTimersByTime(5000));
    expect(prompt()).toBe(false);
  });

  it("never covers an open scanner", async () => {
    await render(home(true, true));
    await act(async () => jest.advanceTimersByTime(5000));
    expect(prompt()).toBe(false);
  });

  it("opens at once without a scanner", async () => {
    await render(home(false, true));
    expect(prompt()).toBe(true);
  });

  it("stays closed when the scanner was only closed", async () => {
    const view = await render(home(true, false));
    await view.rerender(home(false, false));
    await scannerIsGone();
    await act(async () => jest.advanceTimersByTime(5000));
    expect(prompt()).toBe(false);
  });

  it("waits again when the scanner is used a second time", async () => {
    const view = await render(home(true, false));
    await view.rerender(home(false, false));
    await scannerIsGone();
    await view.rerender(home(true, false));
    await view.rerender(home(false, true));
    expect(prompt()).toBe(false);
  });

  it("opens even if iOS never reports that the scanner has gone", async () => {
    const view = await render(home(true, false));
    await view.rerender(home(false, true));
    await act(async () => jest.advanceTimersByTime(5000));
    expect(prompt()).toBe(true);
  });

  it("opens at once on Android, which reports nothing", async () => {
    setOS("android");
    const view = await render(home(true, false));
    await view.rerender(home(false, true));
    expect(prompt()).toBe(true);
  });
});
