import React from "react";
import { Alert } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { act, renderHook, waitFor } from "@testing-library/react-native";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import * as Haptics from "expo-haptics";
import { useAnimationPreferences } from "@/hooks/settings/useAnimationPreferences";
import { useCacheManagement } from "@/hooks/settings/useCacheManagement";
import { useEventManagement } from "@/hooks/settings/useEventManagement";
import { useEventPasses } from "@/hooks/settings/useEventPasses";
import { useLifetimePasses } from "@/hooks/settings/useLifetimePasses";
import { useLiveBeerLogPreference } from "@/hooks/settings/useLiveBeerLogPreference";
import { useUserManagement } from "@/hooks/settings/useUserManagement";
import { closeEventInSupabase } from "@/services/events";
import { deleteAccount } from "@/services/account";
import { audioService } from "@/services/audio";
import { consumeEventCredit } from "@/services/eventPasses";
import { iapService, isIapAvailable } from "@/services/iap";
import * as lifetime from "@/services/lifetimePass";
import * as promo from "@/services/promoCodes";
import {
  removeEventMember,
  resetEventData,
  upsertEventMemberRole,
} from "@/services/supabase";
import { clearCache, getCacheStats } from "@/utils/cacheManager";
import { reportError } from "@/utils/logger";

jest.mock("@/services/events", () => ({
  closeEventInSupabase: jest.fn(async () => undefined),
}));
jest.mock("@/services/supabase", () => ({
  addUser: jest.fn(),
  updateUser: jest.fn(),
  resetEventData: jest.fn(),
  upsertEventMemberRole: jest.fn(),
  removeEventMember: jest.fn(),
}));
jest.mock("@/services/account", () => ({ deleteAccount: jest.fn() }));
jest.mock("@/services/profileOwnership", () => ({ claimProfile: jest.fn() }));
jest.mock("@/services/notifications", () => ({
  registerForPushNotificationsAsync: jest.fn(),
  unregisterDeviceForProfile: jest.fn(),
}));
jest.mock("@/services/audio", () => ({
  audioService: {
    setMuted: jest.fn(),
    getMuted: jest.fn(),
    playPsst: jest.fn(),
    ready: Promise.resolve(),
  },
}));
jest.mock("@/services/eventPasses", () => ({
  consumeEventCredit: jest.fn(),
  hasLifetimeAccess: (user: any) => !!user?.lifetime_pass,
}));
jest.mock("@/services/iap", () => ({
  isIapAvailable: jest.fn(() => false),
  getNoEventCreditsMessage: jest.fn(() => "No pass"),
  onIapGranted: jest.fn(),
  iapService: { purchase: jest.fn(), loadProducts: jest.fn(async () => ({})) },
}));
jest.mock("@/services/promoCodes", () => ({
  createPromoCode: jest.fn(),
  listPromoCodes: jest.fn(),
  redeemPromoCode: jest.fn(),
}));
jest.mock("@/services/lifetimePass", () => ({
  createLifetimePassCode: jest.fn(),
  listLifetimePassCodes: jest.fn(),
  redeemLifetimePassCode: jest.fn(),
}));
jest.mock("@/utils/cacheManager", () => ({
  clearCache: jest.fn(),
  getCacheStats: jest.fn(),
}));

const createWrapper = () => {
  const client = new QueryClient({
    defaultOptions: {
      queries: { retry: false, gcTime: Infinity },
      mutations: { retry: false },
    },
  });
  const wrapper = ({ children }: { children: React.ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  return { client, wrapper };
};

const mocked = (fn: unknown) => fn as jest.Mock;
const alertSpy = jest.spyOn(Alert, "alert");
const titles = () => alertSpy.mock.calls.map((call) => call[0]);
/** Press a button of the latest alert. */
const press = async (text: string) => {
  const buttons = alertSpy.mock.calls[alertSpy.mock.calls.length - 1]?.[2];
  const button = buttons?.find((b) => b.text === text);
  if (!button) throw new Error(`No button "${text}"`);
  await act(async () => {
    await button.onPress?.();
  });
};

const admin = { id: "u1", name: "Ann", is_admin: true } as any;
const member = { id: "u2", name: "Bob", is_admin: false } as any;

beforeEach(() => {
  jest.clearAllMocks();
  alertSpy.mockImplementation(() => undefined);
  mocked(AsyncStorage.getItem).mockResolvedValue(null);
  mocked(AsyncStorage.setItem).mockResolvedValue(undefined);
});

describe("device preferences", () => {
  it("pour animation: on by default, stored choice wins, toggling persists", async () => {
    const byDefault = await renderHook(() => useAnimationPreferences());
    expect(byDefault.result.current.pourAnimationEnabled).toBe(true);
    mocked(AsyncStorage.getItem).mockResolvedValue("false");
    const { result } = await renderHook(() => useAnimationPreferences());
    await waitFor(() => expect(result.current.pourAnimationEnabled).toBe(false));
    await act(async () => result.current.togglePourAnimation(true));
    expect(result.current.pourAnimationEnabled).toBe(true);
    expect(AsyncStorage.setItem).toHaveBeenCalledWith("enable_pour_animation", "true");
    expect(Haptics.notificationAsync).toHaveBeenCalledTimes(1);
    await act(async () => result.current.togglePourAnimation(false));
    expect(AsyncStorage.setItem).toHaveBeenLastCalledWith("enable_pour_animation", "false");
    expect(Haptics.notificationAsync).toHaveBeenCalledTimes(1);
  });

  it("sound switch: enabling unmutes and previews, disabling is silent", async () => {
    const { result } = await renderHook(() => useAnimationPreferences());
    await act(async () => result.current.toggleAudioMuted(true));
    expect(result.current.audioEnabled).toBe(true);
    expect(audioService.setMuted).toHaveBeenLastCalledWith(false);
    expect(audioService.playPsst).toHaveBeenCalledTimes(1);
    await act(async () => result.current.toggleAudioMuted(false));
    expect(audioService.setMuted).toHaveBeenLastCalledWith(true);
    expect(audioService.playPsst).toHaveBeenCalledTimes(1);
    expect(result.current.audioEnabled).toBe(false);
  });

  it("sound switch shows the saved setting", async () => {
    mocked(audioService.getMuted).mockReturnValue(true);
    const { result } = await renderHook(() => useAnimationPreferences());
    await waitFor(() => expect(result.current.audioEnabled).toBe(false));
    mocked(audioService.getMuted).mockReset();
  });

  it("live beer log: off by default, toggling persists", async () => {
    const { result } = await renderHook(() => useLiveBeerLogPreference());
    await waitFor(() => expect(result.current.loaded).toBe(true));
    expect(result.current.enabled).toBe(false);
    await act(async () => result.current.toggle(true));
    expect(result.current.enabled).toBe(true);
    expect(AsyncStorage.setItem).toHaveBeenCalledWith("enable_live_beer_log_updates", "true");
  });
});

describe("useCacheManagement", () => {
  it("clears only after confirmation and shows the new size", async () => {
    mocked(getCacheStats).mockResolvedValueOnce({ size: 9 }).mockResolvedValueOnce({ size: 0 });
    const { result } = await renderHook(() => useCacheManagement());
    await waitFor(() => expect(result.current.cacheStats).toEqual({ size: 9 }));
    result.current.handleClearCache();
    await press("Cancel");
    expect(clearCache).not.toHaveBeenCalled();
    await press("Clear");
    expect(clearCache).toHaveBeenCalledTimes(1);
    expect(result.current.cacheStats).toMatchObject({ sizeKB: 0, queriesCount: 0 });
    expect(titles()).toEqual(["Clear Cache", "Success"]);
  });

  it("reports a failure", async () => {
    mocked(getCacheStats).mockResolvedValue({ size: 9 });
    mocked(clearCache).mockRejectedValueOnce(new Error("disk"));
    const { result } = await renderHook(() => useCacheManagement());
    result.current.handleClearCache();
    await press("Clear");
    expect(titles()).toEqual(["Clear Cache", "Error"]);
  });
});

describe("useEventManagement", () => {
  const owner = { user_id: "u1", role: "owner" } as any;
  const guest = { user_id: "u2", role: "member", user: { name: "Bob" } } as any;
  const setup = async (overrides: object = {}) => {
    const { client, wrapper } = createWrapper();
    const props = {
      currentUser: admin,
      isAdmin: true,
      startEvent: jest.fn(async () => undefined),
      activeEvent: { id: "e1" },
      eventPermissions: {
        canManageEvent: true,
        canManageMembers: true,
        canCloseEvent: true,
      },
      eventMembers: [owner],
      refreshEventMembers: jest.fn(async () => undefined),
      users: [admin, member],
      ...overrides,
    };
    const { result } = await renderHook(() => useEventManagement(props), { wrapper });
    return { client, props, result };
  };

  const weekday = jest.spyOn(Date.prototype, "getDay");
  beforeEach(() => weekday.mockReturnValue(4));
  afterAll(() => weekday.mockRestore());

  it("preselects the weekend by the day the dialog is opened", async () => {
    const { props, result } = await setup({ activeEvent: null });
    await act(async () => result.current.setShowEventModal(true));
    expect(result.current.newEventPassType).toBe("day");
    await act(async () => result.current.setShowEventModal(false));

    weekday.mockReturnValue(5);
    await act(async () => result.current.setShowEventModal(true));
    expect(result.current.newEventPassType).toBe("week");
    await act(async () => result.current.handleStartEvent());
    expect(props.startEvent).toHaveBeenCalledWith("Night Out", "week", 5);
  });

  it("offers only users who are not in the round yet", async () => {
    const { result } = await setup();
    expect(result.current.availableUsersForEvent).toEqual([member]);
    const idle = await setup({ activeEvent: null });
    expect(idle.result.current.availableUsersForEvent).toEqual([]);
  });

  it.each([
    ["No User", { currentUser: null }, "Round"],
    ["Error", {}, "   "],
  ])("does not start: %s", async (title, overrides, name) => {
    const { props, result } = await setup(overrides);
    await act(async () => result.current.setNewEventName(name));
    await act(async () => result.current.handleStartEvent());
    expect(titles()).toEqual([title]);
    expect(props.startEvent).not.toHaveBeenCalled();
  });

  it("allows a non-admin profile owner to start a round when no other round is active", async () => {
    const { props, result } = await setup({
      currentUser: member,
      isAdmin: false,
      activeEvent: null,
      eventPermissions: {
        canManageEvent: false,
        canManageMembers: false,
        canCloseEvent: false,
      },
    });
    await act(async () => result.current.setShowEventModal(true));
    expect(result.current.newEventName).toBe("Night Out");
    await act(async () => result.current.handleStartEvent());
    expect(props.startEvent).toHaveBeenCalledWith("Night Out", "day", 5);
  });

  it("starts with the trimmed name and closes the dialog", async () => {
    const { props, result } = await setup({ activeEvent: null });
    await act(async () => {
      result.current.setShowEventModal(true);
      result.current.setNewEventName("  Friday ");
      result.current.setNewEventPassType("week");
      result.current.setNewEventBeerPrice("5,50");
    });
    await act(async () => result.current.handleStartEvent());
    expect(props.startEvent).toHaveBeenCalledWith("Friday", "week", 5.5);
    expect(result.current.showEventModal).toBe(false);
    expect(result.current.newEventName).toBe("");
    expect(titles()).toEqual(["Event Started"]);
  });

  it("refuses an invalid price", async () => {
    const { props, result } = await setup({ activeEvent: null });
    await act(async () => {
      result.current.setNewEventName("Friday");
      result.current.setNewEventBeerPrice("0");
    });
    await act(async () => result.current.handleStartEvent());
    expect(titles()).toEqual(["Invalid Price"]);
    expect(props.startEvent).not.toHaveBeenCalled();
  });

  it("shows why the server declined the start", async () => {
    const declined = Object.assign(new Error("The round name is not allowed"), {
      startRejection: "invalid_name",
    });
    const { result } = await setup({
      activeEvent: null,
      startEvent: jest.fn().mockRejectedValue(declined),
    });
    await act(async () => result.current.setNewEventName("Friday"));
    await act(async () => result.current.handleStartEvent());
    expect(alertSpy).toHaveBeenLastCalledWith("Error", "The round name is not allowed.");
  });

  describe("while another round is active", () => {
    const start = async (button: string | null, overrides: object = {}) => {
      const hook = await setup({ activeEvent: { id: "e1", name: "Old" }, ...overrides });
      await act(async () => hook.result.current.setNewEventName("New"));
      await act(async () => {
        const done = hook.result.current.handleStartEvent();
        if (button) {
          const buttons = alertSpy.mock.lastCall?.[2] as any[];
          buttons.find((b) => b.text === button).onPress();
        }
        await done;
      });
      return hook;
    };

    it("warns first; cancel starts and ends nothing", async () => {
      const { props } = await start("Cancel");
      expect(titles()).toEqual(["Round Still Active"]);
      expect(props.startEvent).not.toHaveBeenCalled();
      expect(closeEventInSupabase).not.toHaveBeenCalled();
    });

    it("ends the old round once the new one exists", async () => {
      const { props } = await start("End and Start");
      expect(props.startEvent).toHaveBeenCalledTimes(1);
      expect(closeEventInSupabase).toHaveBeenCalledWith({ id: "e1", name: "Old" });
      expect(titles()).toEqual(["Round Still Active", "Event Started"]);
    });

    it("keeps the old round when the new one cannot start", async () => {
      await start("End and Start", {
        startEvent: jest.fn().mockRejectedValue(new Error("NO_EVENT_CREDITS")),
      });
      expect(closeEventInSupabase).not.toHaveBeenCalled();
    });

    it("says so when the old round could not be ended", async () => {
      mocked(closeEventInSupabase).mockRejectedValueOnce(new Error("offline"));
      await start("End and Start");
      expect(alertSpy.mock.lastCall?.[1]).toMatch(/"Old" could not be ended/);
    });

    describe("that somebody else organizes", () => {
      const guestRights = {
        currentUser: member,
        eventPermissions: { canManageMembers: false, canCloseEvent: false },
      };

      it("starts an own round and leaves the other one running", async () => {
        const { props } = await start("Start Own Round", guestRights);
        expect(alertSpy.mock.calls[0]?.[1]).toMatch(/"Old" is not ended and goes on/);
        expect(props.startEvent).toHaveBeenCalledTimes(1);
        expect(closeEventInSupabase).not.toHaveBeenCalled();
        expect(titles().at(-1)).toBe("Event Started");
      });

      it("starts nothing without the confirmation", async () => {
        const { props } = await start("Cancel", guestRights);
        expect(props.startEvent).not.toHaveBeenCalled();
      });
    });
  });

  it("keeps the input and explains why starting failed", async () => {
    const startEvent = jest
      .fn()
      .mockRejectedValueOnce(new Error("NO_EVENT_CREDITS"))
      .mockRejectedValueOnce(new Error("NO_EVENT_CREDITS"))
      .mockRejectedValueOnce(new Error("offline"));
    const { result } = await setup({ startEvent, activeEvent: null });
    await act(async () => result.current.setNewEventName("Friday"));
    await act(async () => result.current.handleStartEvent());
    expect(alertSpy).toHaveBeenLastCalledWith("Event Pass Required", "No pass");
    mocked(isIapAvailable).mockReturnValueOnce(true);
    await act(async () => result.current.handleStartEvent());
    expect(alertSpy.mock.calls[1]?.[1]).toMatch(/Buy one/);
    expect(reportError).not.toHaveBeenCalled();
    await act(async () => result.current.handleStartEvent());
    expect(alertSpy).toHaveBeenLastCalledWith("Error", "Failed to start event. Please try again.");
    expect(reportError).toHaveBeenCalledTimes(1);
    expect(result.current.newEventName).toBe("Friday");
  });

  it("resets event data only for admins, after confirmation", async () => {
    const denied = await setup({ isAdmin: false });
    denied.result.current.handleResetEventData();
    expect(titles()).toEqual(["Not Authorized"]);

    mocked(resetEventData).mockResolvedValue([{ table: "all", ok: true }]);
    const { client, props, result } = await setup();
    client.setQueryData(["beers", "e1"], []);
    client.setQueryData(["wall-of-fame"], []);
    result.current.handleResetEventData();
    expect(resetEventData).not.toHaveBeenCalled();
    await press("Delete Everything");
    expect(client.getQueryState(["beers", "e1"])?.isInvalidated).toBe(true);
    expect(client.getQueryState(["wall-of-fame"])?.isInvalidated).toBe(true);
    expect(props.refreshEventMembers).toHaveBeenCalled();
    expect(titles()).toContain("Reset Complete");
  });

  it.each([
    [[{ table: "all", ok: false, error: new Error("denied") }], "Reset Failed", "denied"],
    [[{ table: "beers", ok: false, error: { message: "locked" } }], "Partial Reset", "locked"],
    [[{ table: "beers", ok: false, error: "timeout" }], "Partial Reset", "timeout"],
    [
      [{ table: "beers", ok: false }],
      "Partial Reset",
      "Some tables could not be cleared. Check logs.",
    ],
  ])("shows why a reset was incomplete (%#)", async (results, title, detail) => {
    mocked(resetEventData).mockResolvedValue(results);
    const { props, result } = await setup();
    result.current.handleResetEventData();
    await press("Delete Everything");
    expect(alertSpy).toHaveBeenLastCalledWith(title, detail);
    expect(props.refreshEventMembers).not.toHaveBeenCalled();
  });

  it("shows a crashed reset", async () => {
    const { result } = await setup();
    for (const [error, text] of [
      [new Error("boom"), "boom"],
      ["x", "Failed to reset event data."],
    ]) {
      mocked(resetEventData).mockRejectedValueOnce(error);
      result.current.handleResetEventData();
      await press("Delete Everything");
      expect(alertSpy).toHaveBeenLastCalledWith("Error", text);
    }
  });

  it("refreshes achievements, comments, currentUser, moderation, and toasts and clears offline queue after a reset", async () => {
    mocked(resetEventData).mockResolvedValue([{ table: "all", ok: true }]);
    const { client, result } = await setup();
    client.setQueryData(["achievements", "u1"], []);
    client.setQueryData(["comments", "b1"], []);
    client.setQueryData(["currentUser"], { id: "u1" });
    client.setQueryData(["moderation", "blocks"], []);
    client.setQueryData(["user-toasts", "u1"], []);
    result.current.handleResetEventData();
    await press("Delete Everything");
    expect(client.getQueryState(["achievements", "u1"])?.isInvalidated).toBe(true);
    expect(client.getQueryState(["comments", "b1"])?.isInvalidated).toBe(true);
    expect(client.getQueryState(["currentUser"])?.isInvalidated).toBe(true);
    expect(client.getQueryState(["moderation", "blocks"])?.isInvalidated).toBe(true);
    expect(client.getQueryState(["user-toasts", "u1"])?.isInvalidated).toBe(true);
    expect(AsyncStorage.removeItem).toHaveBeenCalledWith("offline_mutations_queue");
  });

  it("prevents overlapping handleStartEvent calls and exposes isStarting", async () => {
    let resolveStart: () => void = () => undefined;
    const startEvent = jest.fn(
      () => new Promise<void>((r) => (resolveStart = r)),
    );
    const { result } = await setup({ activeEvent: null, startEvent });
    await act(async () => result.current.setNewEventName("Friday"));
    let p1: Promise<void>;
    let p2: Promise<void>;
    await act(async () => {
      p1 = result.current.handleStartEvent();
      p2 = result.current.handleStartEvent();
    });
    expect(result.current.isStarting).toBe(true);
    expect(startEvent).toHaveBeenCalledTimes(1);
    await act(async () => {
      resolveStart();
      await Promise.all([p1, p2]);
    });
    expect(result.current.isStarting).toBe(false);
  });

  it("changes, adds and removes members of the active round", async () => {
    const { props, result } = await setup();
    await act(async () => result.current.handleEventRoleChange(guest, "admin"));
    expect(upsertEventMemberRole).toHaveBeenLastCalledWith("e1", "u2", "admin", "u1");
    await act(async () => result.current.handleAddEventMember("u3", "viewer"));
    expect(upsertEventMemberRole).toHaveBeenLastCalledWith("e1", "u3", "viewer", "u1");
    expect(titles()).toEqual(["Added"]);
    await act(async () => result.current.handleRemoveEventMember(guest));
    expect(alertSpy.mock.calls[1]?.[1]).toBe("Remove Bob from the event?");
    expect(removeEventMember).not.toHaveBeenCalled();
    await press("Remove");
    expect(removeEventMember).toHaveBeenCalledWith("e1", "u2");
    expect(props.refreshEventMembers).toHaveBeenCalledTimes(3);
  });

  it("looks up the round again after removing somebody, possibly yourself", async () => {
    const { client, result } = await setup();
    client.setQueryData(["active-event", "u1"], { event: { id: "e1" } });
    await act(async () => result.current.handleRemoveEventMember(guest));
    await press("Remove");
    expect(client.getQueryState(["active-event", "u1"])?.isInvalidated).toBe(true);
  });

  it("says how somebody the server does not let in can join", async () => {
    mocked(upsertEventMemberRole).mockRejectedValue({ code: "42501" });
    const { result } = await setup();
    await act(async () => result.current.handleAddEventMember("u3", "viewer"));
    expect(alertSpy).toHaveBeenCalledWith(
      "Not Authorized",
      expect.stringMatching(/scan the invite QR code/),
    );
  });

  it("protects the owner", async () => {
    const { result } = await setup();
    await act(async () => result.current.handleEventRoleChange(owner, "member"));
    await act(async () => result.current.handleRemoveEventMember(owner));
    expect(titles()).toEqual(["Not Allowed", "Not Allowed"]);
    expect(upsertEventMemberRole).not.toHaveBeenCalled();
  });

  it("ignores member changes without a round", async () => {
    const { result } = await setup({ activeEvent: null });
    await act(async () => {
      await result.current.handleEventRoleChange(guest, "admin");
      await result.current.handleAddEventMember("u3", "viewer");
      await result.current.handleRemoveEventMember(guest);
    });
    expect(alertSpy).not.toHaveBeenCalled();
    expect(upsertEventMemberRole).not.toHaveBeenCalled();
  });

  it("reports refused member changes", async () => {
    mocked(upsertEventMemberRole).mockRejectedValue(new Error("denied"));
    mocked(removeEventMember).mockRejectedValue(new Error("denied"));
    const { props, result } = await setup();
    await act(async () => result.current.handleEventRoleChange(guest, "admin"));
    await act(async () => result.current.handleAddEventMember("u3", "viewer"));
    await act(async () => result.current.handleRemoveEventMember(guest));
    await press("Remove");
    expect(titles()).toEqual(["Error", "Error", "Remove Member", "Error"]);
    expect(reportError).toHaveBeenCalledTimes(3);
    expect(props.refreshEventMembers).not.toHaveBeenCalled();
  });
});

type CodeApi = {
  codes: any[];
  list: () => Promise<void>;
  generate: () => Promise<void>;
  setCode: (code: string) => void;
  redeem: () => Promise<void>;
};
const usePromoApi = (props: any): CodeApi => {
  const hook = useEventPasses(props);
  return {
    codes: hook.promoCodes,
    list: hook.refreshPromoCodes,
    generate: () => hook.handleGeneratePromoCode("day" as any),
    setCode: hook.setRedeemCode,
    redeem: hook.handleRedeemPromoCode,
  };
};
const useLifetimeApi = (props: any): CodeApi => {
  const hook = useLifetimePasses(props);
  return {
    codes: hook.codes,
    list: hook.refreshCodes,
    generate: hook.handleGenerateCode,
    setCode: hook.setRedeemCode,
    redeem: hook.handleRedeemCode,
  };
};

describe.each([
  [
    "promo codes",
    usePromoApi,
    promo.listPromoCodes,
    promo.createPromoCode,
    ["day", "u1", 1],
    promo.redeemPromoCode,
  ],
  [
    "lifetime codes",
    useLifetimeApi,
    lifetime.listLifetimePassCodes,
    lifetime.createLifetimePassCode,
    ["u1"],
    lifetime.redeemLifetimePassCode,
  ],
] as [string, (props: any) => CodeApi, unknown, unknown, unknown[], unknown][])(
  "%s",
  (_name, useApi, listFn, createFn, createArgs, redeemFn) => {
    const list = mocked(listFn);
    const create = mocked(createFn);
    const redeem = mocked(redeemFn);
    const setup = async (currentUser: any = admin) => {
      const props = {
        currentUser,
        setCurrentUser: jest.fn(),
        refreshUsers: jest.fn(async () => undefined),
      };
      const { result } = await renderHook(() => useApi(props));
      return { props, result };
    };
    beforeEach(() => list.mockResolvedValue([{ code: "OLD" }]));

    it("lists own codes for admins only", async () => {
      const { result } = await setup();
      await waitFor(() => expect(result.current.codes).toEqual([{ code: "OLD" }]));
      expect(list).toHaveBeenCalledWith("u1");
      list.mockClear();
      const other = await setup(member);
      await act(async () => other.result.current.list());
      await act(async () => other.result.current.generate());
      expect(list).not.toHaveBeenCalled();
      expect(create).not.toHaveBeenCalled();
      expect(titles()).toEqual(["Not Authorized"]);
      list.mockRejectedValueOnce(new Error("offline"));
      await setup();
      await waitFor(() => expect(reportError).toHaveBeenCalledTimes(1));
    });

    it("generates a code and puts it first", async () => {
      const { result } = await setup();
      await waitFor(() => expect(result.current.codes).toHaveLength(1));
      create.mockResolvedValueOnce({ code: "NEW" });
      await act(async () => result.current.generate());
      expect(create).toHaveBeenCalledWith(...createArgs);
      expect(result.current.codes).toEqual([{ code: "NEW" }, { code: "OLD" }]);
      expect(alertSpy).toHaveBeenLastCalledWith("Code Generated", expect.stringContaining("NEW"));
      create.mockResolvedValueOnce(null);
      await act(async () => result.current.generate());
      create.mockRejectedValueOnce(new Error("denied"));
      await act(async () => result.current.generate());
      expect(titles()).toEqual(["Code Generated", "Unavailable", "Error"]);
      expect(result.current.codes).toHaveLength(2);
    });

    it("redeems for the current profile and takes over the server's user", async () => {
      const { props, result } = await setup(member);
      const updated = { ...member, lifetime_pass: true };
      redeem.mockResolvedValueOnce({ ok: true, user: updated });
      await act(async () => result.current.setCode("  abc "));
      await act(async () => result.current.redeem());
      expect(redeem).toHaveBeenCalledWith("abc", "u2");
      expect(props.setCurrentUser).toHaveBeenCalledWith(updated);
      expect(props.refreshUsers).toHaveBeenCalled();
      expect(titles()).toEqual(["Success"]);
      // Input was cleared: the same code cannot be sent twice.
      await act(async () => result.current.redeem());
      expect(alertSpy).toHaveBeenLastCalledWith("Enter Code", expect.any(String));
      expect(redeem).toHaveBeenCalledTimes(1);
    });

    it("explains refusals and changes nothing", async () => {
      const nobody = await setup(null);
      await act(async () => nobody.result.current.redeem());
      expect(titles()).toEqual(["Select User"]);

      const { props, result } = await setup(member);
      await act(async () => result.current.setCode("abc"));
      for (const [reason, text] of [
        ["already_redeemed", /already been redeemed/],
        ["expired", /expired/],
        ["codes_unavailable", /not available yet/],
        ["invalid_code", /Invalid code/],
      ] as [string, RegExp][]) {
        redeem.mockResolvedValueOnce({ ok: false, reason });
        await act(async () => result.current.redeem());
        expect(alertSpy).toHaveBeenLastCalledWith("Redeem Failed", expect.stringMatching(text));
      }
      redeem.mockRejectedValueOnce(new Error("offline"));
      await act(async () => result.current.redeem());
      expect(alertSpy).toHaveBeenLastCalledWith("Error", "Failed to redeem code.");
      expect(props.setCurrentUser).not.toHaveBeenCalled();
    });
  },
);

describe("useEventPasses purchases", () => {
  const setup = async (currentUser: any) => {
    const { result } = await renderHook(() =>
      useEventPasses({
        currentUser,
        setCurrentUser: jest.fn(),
        refreshUsers: jest.fn(async () => undefined),
      }),
    );
    return result.current;
  };

  it("maps each button to its App Store product", async () => {
    mocked(iapService.purchase).mockResolvedValue({ status: "cancelled" });
    const hook = await setup(member);
    await act(async () => void (await hook.handleBuyEventPass()));
    await act(async () => void (await hook.handleBuyLifetime()));
    expect(mocked(iapService.purchase).mock.calls).toEqual([
      ["eventPass1", "u2"],
      ["lifetime", "u2"],
    ]);
  });

  it("spends a credit only without lifetime access", async () => {
    await expect((await setup(null)).handleConsumeForStart()).resolves.toEqual({
      ok: false,
      reason: "no_user",
    });
    await expect(
      (await setup({ ...member, lifetime_pass: true })).handleConsumeForStart(),
    ).resolves.toEqual({ ok: true, used: "lifetime" });
    expect(consumeEventCredit).not.toHaveBeenCalled();
    mocked(consumeEventCredit).mockResolvedValue({ ok: true, used: "day" });
    const result = await (await setup(member)).handleConsumeForStart();
    expect(result).toMatchObject({ ok: true, used: "day" });
    expect(consumeEventCredit).toHaveBeenCalledWith("u2", (result as any).pricingType);
  });
});

describe("account deletion (Guideline 5.1.1(v))", () => {
  const setup = async (currentUser: any = member) => {
    const props = {
      currentUser,
      setCurrentUser: jest.fn(),
      refreshUsers: jest.fn(async () => undefined),
    };
    const { result } = await renderHook(() => useUserManagement(props));
    await act(async () => result.current.handleDeleteAccount());
    return { props, result };
  };

  it("deletes only after two confirmations, clears cache & offline queue entries for that user, then signs out", async () => {
    mocked(AsyncStorage.getItem).mockResolvedValueOnce(
      JSON.stringify([
        { id: "m1", type: "addBeer", data: { userId: "u2", addedBy: "u1" } },
        { id: "m2", type: "addBeer", data: { userId: "u1", addedBy: "u1" } },
      ]),
    );
    mocked(deleteAccount).mockResolvedValue({ ok: true });
    const { props, result } = await setup();
    expect(alertSpy.mock.calls[0]?.[1]).toContain('"Bob"');
    await press("Continue");
    expect(deleteAccount).not.toHaveBeenCalled();
    await press("Delete Permanently");
    expect(deleteAccount).toHaveBeenCalledWith("u2");
    expect(AsyncStorage.removeItem).toHaveBeenCalledWith(
      expect.stringMatching(/^STANGELISPASS_QUERY_CACHE_/),
    );
    expect(AsyncStorage.setItem).toHaveBeenCalledWith(
      "offline_mutations_queue",
      JSON.stringify([
        { id: "m2", type: "addBeer", data: { userId: "u1", addedBy: "u1" } },
      ]),
    );
    expect(props.setCurrentUser).toHaveBeenCalledWith(null);
    expect(props.refreshUsers).toHaveBeenCalled();
    expect(titles()).toEqual(["Delete Account", "Delete permanently?", "Account Deleted"]);
    expect(result.current.deletingAccount).toBe(false);
  });

  it.each([
    ["unavailable", { ok: false, reason: "unavailable" }, /temporarily unavailable/],
    ["refused", { ok: false, reason: "failed" }, /could not delete your account/],
  ])("keeps the user signed in when deletion is %s", async (_name, outcome, text) => {
    mocked(deleteAccount).mockResolvedValue(outcome);
    const { props } = await setup();
    await press("Continue");
    await press("Delete Permanently");
    expect(alertSpy).toHaveBeenLastCalledWith("Deletion Failed", expect.stringMatching(text));
    expect(props.setCurrentUser).not.toHaveBeenCalled();
  });

  it("reports a crash", async () => {
    mocked(deleteAccount).mockRejectedValue(new Error("offline"));
    const { props } = await setup();
    await press("Continue");
    await press("Delete Permanently");
    expect(titles()).toContain("Deletion Failed");
    expect(reportError).toHaveBeenCalledWith(expect.any(Error), {
      scope: "useUserManagement",
      action: "delete_account",
    });
    expect(props.setCurrentUser).not.toHaveBeenCalled();
  });

  it("needs a selected profile", async () => {
    await setup(null);
    expect(titles()).toEqual(["No Account"]);
  });
});
