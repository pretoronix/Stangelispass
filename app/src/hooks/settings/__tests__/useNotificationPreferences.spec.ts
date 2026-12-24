import { renderHook, act } from "@testing-library/react-native";
import { Alert } from "react-native";
import { useNotificationPreferences } from "@/hooks/settings/useNotificationPreferences";
import { updateUser } from "@/services/supabase";
import { reportError } from "@/utils/logger";

jest.mock("@/services/supabase", () => ({
  updateUser: jest.fn(),
}));

describe("useNotificationPreferences", () => {
  const alertSpy = jest.spyOn(Alert, "alert").mockImplementation(() => {});

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("does nothing when currentUser is null", async () => {
    const setCurrentUser = jest.fn();
    const { result } = await renderHook(() =>
      useNotificationPreferences({
        currentUser: null,
        setCurrentUser,
        notificationPrefs: {
          admin_broadcasts: true,
          new_round: true,
        },
      }),
    );

    await act(async () => {
      await result.current.updateNotificationPrefs({
        admin_broadcasts: false,
        new_round: false,
      });
    });

    expect(updateUser).not.toHaveBeenCalled();
    expect(setCurrentUser).not.toHaveBeenCalled();
  });

  it("updates prefs optimistically and persists", async () => {
    (updateUser as jest.Mock).mockResolvedValueOnce(true);
    const setCurrentUser = jest.fn();
    const currentUser = { id: "u1", name: "A", notification_prefs: {} } as any;

    const { result } = await renderHook(() =>
      useNotificationPreferences({
        currentUser,
        setCurrentUser,
        notificationPrefs: {
          admin_broadcasts: false,
          new_round: true,
        },
      }),
    );

    await act(async () => {
      result.current.toggleAdminBroadcasts(true);
    });

    expect(setCurrentUser).toHaveBeenCalledWith(
      expect.objectContaining({ id: "u1" }),
    );
    expect(updateUser).toHaveBeenCalledWith("u1", expect.any(Object));
  });

  it("reverts on update error and alerts", async () => {
    (updateUser as jest.Mock).mockRejectedValueOnce(new Error("nope"));
    const setCurrentUser = jest.fn();
    const currentUser = {
      id: "u1",
      name: "A",
      notification_prefs: {
        admin_broadcasts: false,
        new_round: true,
      },
    } as any;

    const { result } = await renderHook(() =>
      useNotificationPreferences({
        currentUser,
        setCurrentUser,
        notificationPrefs: {
          admin_broadcasts: false,
          new_round: true,
        },
      }),
    );

    await act(async () => {
      result.current.toggleAdminBroadcasts(true);
    });

    expect(reportError).toHaveBeenCalled();
    expect(alertSpy).toHaveBeenCalled();
    // previous user restore
    expect(setCurrentUser).toHaveBeenCalledWith(currentUser);
  });

  it("no longer exposes leader-change or milestone toggles", async () => {
    const { result } = await renderHook(() =>
      useNotificationPreferences({
        currentUser: null,
        setCurrentUser: jest.fn(),
        notificationPrefs: { admin_broadcasts: true, new_round: true },
      }),
    );
    expect((result.current as any).toggleLeaderChange).toBeUndefined();
    expect((result.current as any).toggleMilestone).toBeUndefined();
    expect((result.current as any).milestones).toBeUndefined();
  });

  it("toggleNewRound persists the new_round flag", async () => {
    (updateUser as jest.Mock).mockResolvedValueOnce(true);
    const setCurrentUser = jest.fn();
    const currentUser = { id: "u1", name: "A", notification_prefs: {} } as any;
    const { result } = await renderHook(() =>
      useNotificationPreferences({
        currentUser,
        setCurrentUser,
        notificationPrefs: { admin_broadcasts: true, new_round: true },
      }),
    );
    await act(async () => {
      result.current.toggleNewRound(false);
    });
    expect(updateUser).toHaveBeenCalledWith("u1", {
      notification_prefs: { admin_broadcasts: true, new_round: false },
    });
  });

  it("does not save over settings that were never loaded", async () => {
    const setCurrentUser = jest.fn();
    const { result } = await renderHook(() =>
      useNotificationPreferences({
        currentUser: { id: "u1", name: "A" } as any,
        setCurrentUser,
        notificationPrefs: { admin_broadcasts: true, new_round: true },
      }),
    );
    await act(async () => result.current.toggleAdminBroadcasts(false));
    expect(updateUser).not.toHaveBeenCalled();
    expect(setCurrentUser).not.toHaveBeenCalled();
    expect(alertSpy).toHaveBeenCalledWith(
      "Settings Not Loaded",
      expect.any(String),
    );
  });

  it("does not bring back the old profile when a late save fails", async () => {
    let fail: (e: Error) => void = () => undefined;
    (updateUser as jest.Mock).mockReturnValueOnce(
      new Promise((_, reject) => (fail = reject)),
    );
    const setCurrentUser = jest.fn();
    const { result, rerender } = await renderHook(
      ({ id }: { id: string }) =>
        useNotificationPreferences({
          currentUser: { id, name: id, notification_prefs: null } as any,
          setCurrentUser,
          notificationPrefs: { admin_broadcasts: true, new_round: true },
        }),
      { initialProps: { id: "u1" } },
    );
    await act(async () => result.current.toggleNewRound(false));
    await rerender({ id: "u2" });
    setCurrentUser.mockClear();
    await act(async () => fail(new Error("offline")));
    expect(setCurrentUser).not.toHaveBeenCalled();
  });

  it("preserves both changes during rapid back-to-back toggles", async () => {
    (updateUser as jest.Mock).mockResolvedValue(true);
    const setCurrentUser = jest.fn();
    const currentUser = {
      id: "u1",
      name: "A",
      notification_prefs: { admin_broadcasts: true, new_round: true },
    } as any;
    const { result } = await renderHook(() =>
      useNotificationPreferences({
        currentUser,
        setCurrentUser,
        notificationPrefs: { admin_broadcasts: true, new_round: true },
      }),
    );
    await act(async () => {
      result.current.toggleAdminBroadcasts(false);
      result.current.toggleNewRound(false);
    });
    expect(updateUser).toHaveBeenLastCalledWith("u1", {
      notification_prefs: { admin_broadcasts: false, new_round: false },
    });
  });
});
