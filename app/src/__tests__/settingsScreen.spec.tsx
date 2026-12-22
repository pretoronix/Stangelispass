import React from "react";
import { Alert } from "react-native";
import { act, render } from "@testing-library/react-native";
import SettingsScreen from "@/app/settings";
import { reportError } from "@/utils/logger";

let mockApp: any;
const mockSections = jest.fn();
const mockModal = jest.fn();
const mockUpdateField = jest.fn();
const mockSetShowEventModal = jest.fn();

jest.mock("react-native-safe-area-context", () => ({
  SafeAreaView: ({ children }: any) => <>{children}</>,
}));
jest.mock("@/providers/AppProvider", () => ({ useApp: () => mockApp }));
jest.mock("@/services/supabase", () => ({
  normalizeNotificationPrefs: (prefs: any) => prefs ?? {},
}));
jest.mock("@/hooks/settings", () => ({
  useUserManagement: () => ({ handleUpdateUserField: mockUpdateField }),
  useNotificationPreferences: () => ({}),
  useCacheManagement: () => ({}),
  useAnimationPreferences: () => ({}),
  useEventManagement: () => ({
    showEventModal: true,
    setShowEventModal: mockSetShowEventModal,
  }),
  useEventPasses: () => ({}),
  useLifetimePasses: () => ({}),
  useLiveBeerLogPreference: () => ({}),
}));
jest.mock("@/components/settings", () => ({
  StartEventModal: (props: any) => {
    mockModal(props);
    return null;
  },
}));
jest.mock("@/screens/settings/SettingsSections", () => ({
  SettingsSections: (props: any) => {
    mockSections(props);
    return null;
  },
}));

const alertSpy = jest.spyOn(Alert, "alert").mockImplementation(() => {});
const sections = () => mockSections.mock.calls.at(-1)?.[0];

beforeEach(() => {
  jest.clearAllMocks();
  mockUpdateField.mockResolvedValue(undefined);
  mockApp = {
    currentUser: { id: "u1", name: "Alice" },
    users: [{ id: "u1" }],
  };
});

describe("SettingsScreen", () => {
  it("explains profile ownership, naming the active profile", async () => {
    await render(<SettingsScreen />);
    sections().onManageUsers();
    const [title, text] = alertSpy.mock.calls[0]!;
    expect(title).toBe("Manage Users");
    expect(text).toContain("1 profile available");
    expect(text).toContain('Signed in as "Alice"');
    expect(text).toContain("owned by the device");
  });

  it("explains it without a profile, too", async () => {
    mockApp = { currentUser: null, users: [] };
    await render(<SettingsScreen />);
    sections().onManageUsers();
    expect(alertSpy.mock.calls[0]![1]).toMatch(
      /0 profiles available[^]*No profile currently selected/,
    );
  });

  it("saves weight and gender", async () => {
    await render(<SettingsScreen />);
    await act(async () => {
      await sections().onUpdateWeight(82);
      await sections().onUpdateGender("female");
    });
    expect(mockUpdateField.mock.calls).toEqual([
      [{ weight_kg: 82 }],
      [{ gender: "female" }],
    ]);
  });

  it.each([[new Error("offline")], ["offline"]])(
    "does not crash when saving fails (%s)",
    async (cause) => {
      mockUpdateField.mockRejectedValue(cause);
      await render(<SettingsScreen />);
      await act(async () => {
        await sections().onUpdateWeight(82);
        await sections().onUpdateGender("male");
      });
      expect(
        (reportError as jest.Mock).mock.calls.map((c) => [
          c[1].action,
          c[1].metadata.cause,
        ]),
      ).toEqual([
        ["update_weight", "offline"],
        ["update_gender", "offline"],
      ]);
    },
  );

  it("closes the start-event dialog on cancel", async () => {
    await render(<SettingsScreen />);
    mockModal.mock.calls[0][0].onCancel();
    expect(mockSetShowEventModal).toHaveBeenCalledWith(false);
  });

  it("tells the user when weight could not be saved", async () => {
    mockUpdateField.mockRejectedValue(new Error("offline"));
    await render(<SettingsScreen />);
    await act(async () => sections().onUpdateWeight(82));
    expect(alertSpy).toHaveBeenCalled();
  });
});
