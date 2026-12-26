import React from "react";
import { act, fireEvent, render, screen } from "@testing-library/react-native";
import AddBeerScreen from "@/app/add";
import { showNoActiveRound, showNotAuthorized } from "@/utils/add/addHelpers";

let mockApp: any;
let mockSelected: any;
let mockOnline = true;
const mockClear = jest.fn();
const mockModals = jest.fn();
const mockAction = jest.fn();
const mockStamp = jest.fn();
const mockShouldAnimate = jest.fn();
let mockStampLoading = false;

jest.mock("react-native-safe-area-context", () => ({
  SafeAreaView: ({ children }: any) => <>{children}</>,
}));
jest.mock("@/providers/AppProvider", () => ({ useApp: () => mockApp }));
jest.mock("@/hooks/useNetworkStatus", () => ({
  useNetworkStatus: () => ({ isOnline: mockOnline }),
}));
jest.mock("@/utils/deviceInfo", () => ({
  shouldShowAnimations: () => mockShouldAnimate(),
  onAnimationPreferenceChange: () => () => undefined,
}));
jest.mock("@/utils/add/addHelpers", () => ({
  showNoActiveRound: jest.fn(),
  showNotAuthorized: jest.fn(),
}));
jest.mock("@/hooks/add/useUserSelection", () => ({
  useUserSelection: () => ({
    selectedUser: mockSelected,
    handleSelectUser: jest.fn(),
    clearSelection: mockClear,
  }),
}));
jest.mock("@/hooks/add/useQrSharing", () => ({
  useQrSharing: () => ({ shareLoading: false, handleShareQr: jest.fn() }),
}));
jest.mock("@/hooks/add/useStampQr", () => ({
  useStampQr: (args: any) => {
    mockStamp(args);
    return { stampLoading: mockStampLoading, handleStampQr: jest.fn() };
  },
}));
jest.mock("@/hooks/add/useAddBeerAction", () => ({
  useAddBeerAction: (args: any) => {
    mockAction(args);
    return { loading: false, handleAddBeer: jest.fn() };
  },
}));
jest.mock("@/components/ui/SyncIndicator", () => ({
  SyncIndicator: () => null,
}));
jest.mock("@/components/animations/PourAnimation", () => ({
  PourAnimation: () => null,
}));
jest.mock("@/components/animations/SimplePourFeedback", () => ({
  SimplePourFeedback: () => null,
}));
jest.mock("@/components/add/AddBeerModals", () => ({
  AddBeerModals: (props: any) => {
    mockModals(props);
    return null;
  },
}));

const modals = () => mockModals.mock.calls.at(-1)?.[0];

beforeEach(() => {
  jest.clearAllMocks();
  mockOnline = true;
  mockStampLoading = false;
  mockShouldAnimate.mockResolvedValue(true);
  mockSelected = { id: "u1", name: "Alice" };
  mockApp = {
    currentUser: mockSelected,
    users: [mockSelected],
    activeEvent: { id: "e1", name: "Night Out" },
    eventPermissions: { canManageLogs: true, canIssueStamps: true },
    addOfflineMutation: jest.fn(),
  };
});

describe("AddBeerScreen", () => {
  it("shows the offline hint and the responsible-drinking notice", async () => {
    mockOnline = false;
    await render(<AddBeerScreen />);
    expect(screen.getByText(/Offline - changes will sync/)).toBeTruthy();
    expect(screen.getByText(/responsibly/i)).toBeTruthy();
  });

  it("hides the actions until someone is selected", async () => {
    mockSelected = null;
    await render(<AddBeerScreen />);
    expect(screen.queryByTestId("add.add_beer")).toBeNull();
  });

  it.each([
    [undefined, "Ready for a beer?", "Add 1 Beer"],
    ["prosecco", "Ready for a drink?", "Add 1 Drink"],
    ["cocktails", "Ready for a cocktail?", "Add 1 Cocktail"],
  ])(
    "offers the drink of the round (%s)",
    async (drinkMode, subtitle, title) => {
      mockApp.activeEvent.drink_mode = drinkMode;
      await render(<AddBeerScreen />);
      expect(screen.getByText(subtitle)).toBeTruthy();
      expect(screen.getByText(title)).toBeTruthy();
    },
  );

  it("uses the simple feedback on weak devices", async () => {
    mockShouldAnimate.mockResolvedValue(false);
    await render(<AddBeerScreen />);
    expect(modals().useFullAnimation).toBe(false);
  });

  it("starts, stops and completes the pour animation", async () => {
    await render(<AddBeerScreen />);
    const action = () => mockAction.mock.calls.at(-1)?.[0];
    await act(async () => action().onAnimationStart());
    expect(modals().showAnimation).toBe(true);
    await act(async () => action().onAnimationStop());
    expect(modals().showAnimation).toBe(false);
    await act(async () => action().onAnimationStart());
    await act(async () => modals().handleAnimationComplete());
    expect(modals().showAnimation).toBe(false);
    action().onUserCleared();
    expect(mockClear).toHaveBeenCalledTimes(1);
  });

  it("opens the user QR and closes it again", async () => {
    await render(<AddBeerScreen />);
    await fireEvent.press(screen.getByTestId("add.user_qr"));
    expect(modals()).toMatchObject({ showQR: true, qrMode: "log" });
    await act(async () => modals().closeQrModal());
    expect(modals().showQR).toBe(false);
  });

  it("drops an old stamp when another QR type is opened", async () => {
    await render(<AddBeerScreen />);
    await act(async () => {
      mockStamp.mock.calls.at(-1)?.[0].setStampId("s1");
      mockStamp.mock.calls.at(-1)?.[0].openQrModal();
    });
    expect(modals().stampId).toBe("s1");
    await fireEvent.press(screen.getByTestId("add.participant_qr"));
    expect(modals()).toMatchObject({
      showQR: true,
      qrMode: "participant_log",
      stampId: undefined,
    });
  });

  it("offers no participant QR without rights or while a stamp is created", async () => {
    mockApp.eventPermissions.canManageLogs = false;
    const view = await render(<AddBeerScreen />);
    expect(screen.queryByTestId("add.participant_qr")).toBeNull();
    mockApp = {
      ...mockApp,
      eventPermissions: { canManageLogs: true, canIssueStamps: true },
    };
    mockStampLoading = true;
    await view.rerender(<AddBeerScreen />);
    expect(screen.queryByTestId("add.participant_qr")).toBeNull();
    expect(screen.getByTestId("add.stamp_qr")).toBeDisabled();
  });

  it("disables the user QR without a round", async () => {
    mockApp.activeEvent = null;
    await render(<AddBeerScreen />);
    expect(screen.getByTestId("add.user_qr")).toBeDisabled();
    expect(showNoActiveRound).not.toHaveBeenCalled();
    expect(showNotAuthorized).not.toHaveBeenCalled();
  });
});
