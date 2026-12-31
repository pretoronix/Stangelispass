import { renderHook, act } from "@testing-library/react-native";
import { Alert } from "react-native";
import { useUserManagement } from "@/hooks/settings/useUserManagement";
import { deleteAccount } from "@/services/account";
import { updateUser } from "@/services/supabase";

/**
 * Selecting a profile claims it for this installation
 * (docs/architecture/adr-0001-anonymous-auth-profile-ownership.md). A profile
 * owned by another device must not become the current user.
 */
const mockClaim = jest.fn();
const mockPrivateFields = jest.fn();
const mockRegisterPush = jest.fn();
const mockUnregisterDevice = jest.fn();

jest.mock("@/services/profileOwnership", () => ({
  claimProfile: (...args: any[]) => mockClaim(...args),
  getOwnPrivateFields: (...args: any[]) => mockPrivateFields(...args),
}));

jest.mock("@/services/supabase", () => ({
  addUser: jest.fn(),
  updateUser: jest.fn(),
}));

jest.mock("@/services/notifications", () => ({
  registerForPushNotificationsAsync: (...args: any[]) =>
    mockRegisterPush(...args),
  unregisterDeviceForProfile: (...args: any[]) => mockUnregisterDevice(...args),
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

const setup = async (currentUser: any = null) => {
  const setCurrentUser = jest.fn().mockResolvedValue(undefined);
  const refreshUsers = jest.fn().mockResolvedValue(undefined);
  const { result } = await renderHook(() =>
    useUserManagement({ currentUser, setCurrentUser, refreshUsers }),
  );
  return { result, setCurrentUser };
};

beforeEach(() => {
  jest.clearAllMocks();
  mockRegisterPush.mockResolvedValue(null);
  mockPrivateFields.mockResolvedValue(null);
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

  test("selects the profile with its own weight and gender", async () => {
    mockClaim.mockResolvedValueOnce({ ok: true });
    mockPrivateFields.mockResolvedValueOnce({ weight_kg: 62, gender: "female" });
    const { result, setCurrentUser } = await setup({ id: "p0", weight_kg: 99 });

    await act(async () => result.current.handleSelectUser(user));

    expect(mockPrivateFields).toHaveBeenCalledWith("p1");
    expect(setCurrentUser).toHaveBeenCalledWith({
      ...user,
      weight_kg: 62,
      gender: "female",
    });
  });

  test("selecting the current profile again keeps its stored values", async () => {
    mockClaim.mockResolvedValueOnce({ ok: true });
    const { result, setCurrentUser } = await setup({ ...user, weight_kg: 62 });

    await act(async () => result.current.handleSelectUser(user));

    expect(setCurrentUser).toHaveBeenCalledWith({ ...user, weight_kg: 62 });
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

describe("useUserManagement push token on profile switch", () => {
  const previous = { id: "p0", name: "Vreni" };

  test("unregisters the profile being left", async () => {
    mockClaim.mockResolvedValueOnce({ ok: true });
    const { result } = await setup(previous);

    await act(async () => {
      await result.current.handleSelectUser(user);
    });

    expect(mockUnregisterDevice).toHaveBeenCalledWith("p0");
  });

  test("keeps the token when the switch is refused or changes nothing", async () => {
    mockClaim.mockResolvedValueOnce({ ok: false, reason: "not_owner" });
    mockClaim.mockResolvedValueOnce({ ok: true });
    const { result } = await setup(previous);

    await act(async () => {
      await result.current.handleSelectUser(user);
      await result.current.handleSelectUser(previous as any);
    });

    expect(mockUnregisterDevice).not.toHaveBeenCalled();
  });

  test("unregisters on sign-out without waiting for it", async () => {
    mockUnregisterDevice.mockReturnValueOnce(new Promise(() => {}));
    const { result, setCurrentUser } = await setup(previous);

    await act(async () => {
      result.current.handleLogout();
    });

    expect(mockUnregisterDevice).toHaveBeenCalledWith("p0");
    expect(setCurrentUser).toHaveBeenCalledWith(null);
  });
});

describe("useUserManagement.handleUpdateUserField", () => {
  const setupSave = async () => {
    let finishSave = () => {};
    (updateUser as jest.Mock).mockReturnValueOnce(
      new Promise<void>((resolve) => {
        finishSave = resolve;
      }),
    );
    const setCurrentUser = jest.fn();
    const refreshUsers = jest.fn().mockResolvedValue(undefined);
    const { result, rerender } = await renderHook(
      ({ currentUser }: { currentUser: any }) =>
        useUserManagement({ currentUser, setCurrentUser, refreshUsers }),
      { initialProps: { currentUser: user } },
    );
    let saving = Promise.resolve();
    await act(async () => {
      saving = result.current.handleUpdateUserField({ weight_kg: 70 } as any);
    });
    const finish = () =>
      act(async () => {
        finishSave();
        await saving;
      });
    return { rerender, setCurrentUser, finish };
  };

  test.each([
    ["signing out", null],
    ["switching profile", { id: "p2", name: "Vreni" }],
  ])("a late save does not undo %s", async (_name, next) => {
    const { rerender, setCurrentUser, finish } = await setupSave();
    await rerender({ currentUser: next });
    await finish();
    expect(setCurrentUser).not.toHaveBeenCalled();
  });

  test("a late save keeps profile changes made meanwhile", async () => {
    const { rerender, setCurrentUser, finish } = await setupSave();
    await rerender({ currentUser: { ...user, gender: "female" } });
    await finish();
    expect(setCurrentUser).toHaveBeenCalledWith({
      ...user,
      gender: "female",
      weight_kg: 70,
    });
  });
});

describe("useUserManagement: a profile selection still being checked", () => {
  const previous = { id: "p0", name: "Vreni" };
  const press = (text: string) =>
    act(async () =>
      (Alert.alert as jest.Mock).mock.calls
        .at(-1)[2]
        .find((b: any) => b.text === text)
        .onPress(),
    );
  const selectSlowly = async () => {
    let answer: (claim: any) => void = () => {};
    mockClaim.mockReturnValueOnce(new Promise((r) => (answer = r)));
    const { result, setCurrentUser } = await setup(previous);
    let selecting = Promise.resolve();
    await act(async () => {
      selecting = result.current.handleSelectUser(user);
    });
    const finish = () =>
      act(async () => {
        answer({ ok: true });
        await selecting;
      });
    return { result, setCurrentUser, finish };
  };

  test("does not sign in again after a sign-out", async () => {
    const { result, setCurrentUser, finish } = await selectSlowly();
    await act(async () => result.current.handleLogout());
    await finish();
    expect(setCurrentUser.mock.calls).toEqual([[null]]);
    expect(mockRegisterPush).not.toHaveBeenCalled();
  });

  test("does not sign in again after deleting the account", async () => {
    (deleteAccount as jest.Mock).mockResolvedValueOnce({ ok: true });
    const { result, setCurrentUser, finish } = await selectSlowly();
    await act(async () => result.current.handleDeleteAccount());
    await press("Continue");
    await press("Delete Permanently");
    await finish();
    expect(setCurrentUser.mock.calls).toEqual([[null]]);
    expect(mockRegisterPush).not.toHaveBeenCalled();
  });
});
