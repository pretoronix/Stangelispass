import { renderHook, act } from "@testing-library/react-native";
import { Alert } from "react-native";
import { useUserManagement } from "@/hooks/settings/useUserManagement";

/**
 * Selecting a profile claims it for this installation
 * (docs/architecture/adr-0001-anonymous-auth-profile-ownership.md). A profile
 * owned by another device must not become the current user.
 */
const mockClaim = jest.fn();
const mockRegisterPush = jest.fn();

jest.mock("@/services/profileOwnership", () => ({
  claimProfile: (...args: any[]) => mockClaim(...args),
}));

jest.mock("@/services/supabase", () => ({
  addUser: jest.fn(),
  updateUser: jest.fn(),
}));

jest.mock("@/services/notifications", () => ({
  registerForPushNotificationsAsync: (...args: any[]) => mockRegisterPush(...args),
}));

jest.mock("@/services/account", () => ({
  deleteAccount: jest.fn(),
}));

jest.mock("@/utils/settings/settingsHelpers", () => ({
  playHapticSelection: jest.fn(),
  playHapticSuccess: jest.fn(),
  playHapticError: jest.fn(),
  playHapticImpact: jest.fn(),
}));

jest.mock("@/utils/logger", () => ({
  reportError: jest.fn(),
}));

const user = { id: "p1", name: "Ruedi" } as any;

const setup = async () => {
  const setCurrentUser = jest.fn().mockResolvedValue(undefined);
  const refreshUsers = jest.fn().mockResolvedValue(undefined);
  const { result } = await renderHook(() =>
    useUserManagement({ currentUser: null, setCurrentUser, refreshUsers }),
  );
  return { result, setCurrentUser };
};

beforeEach(() => {
  jest.clearAllMocks();
  mockRegisterPush.mockResolvedValue(null);
  jest.spyOn(Alert, "alert").mockImplementation(() => {});
});

describe("useUserManagement.handleSelectUser", () => {
  test("claims the profile and selects it", async () => {
    mockClaim.mockResolvedValueOnce({ ok: true });
    const { result, setCurrentUser } = await setup();

    await act(async () => {
      await result.current.handleSelectUser(user);
    });

    expect(mockClaim).toHaveBeenCalledWith("p1");
    expect(setCurrentUser).toHaveBeenCalledWith(user);
    expect(mockRegisterPush).toHaveBeenCalledWith("p1");
  });

  test("refuses a profile that belongs to another device", async () => {
    mockClaim.mockResolvedValueOnce({ ok: false, reason: "not_owner" });
    const { result, setCurrentUser } = await setup();

    await act(async () => {
      await result.current.handleSelectUser(user);
    });

    expect(setCurrentUser).not.toHaveBeenCalled();
    expect(mockRegisterPush).not.toHaveBeenCalled();
    expect(Alert.alert).toHaveBeenCalledWith(
      "Profile In Use",
      expect.stringContaining("another device"),
    );
  });

  test("still selects the profile when ownership cannot be checked (offline)", async () => {
    mockClaim.mockResolvedValueOnce({ ok: false, reason: "unavailable" });
    const { result, setCurrentUser } = await setup();

    await act(async () => {
      await result.current.handleSelectUser(user);
    });

    expect(setCurrentUser).toHaveBeenCalledWith(user);
  });
});
