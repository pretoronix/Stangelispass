import React from "react";
import { Alert, Platform, Share } from "react-native";
import { act, renderHook, waitFor } from "@testing-library/react-native";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import * as Haptics from "expo-haptics";
import { useHomeActions } from "@/hooks/home/useHomeActions";
import { useHomeEventData } from "@/hooks/home/useHomeEventData";
import { useHomeSubscriptions } from "@/hooks/home/useHomeSubscriptions";
import { useExportData } from "@/hooks/home/useExportData";
import { useScanHandler } from "@/hooks/home/useScanHandler";
import * as beerService from "@/services/beers";
import * as eventService from "@/services/events";
import { getBeers, redeemBeerStamp, supabase } from "@/services/supabase";
import { reportError } from "@/utils/logger";

jest.mock("@/services/beers", () => ({
  getBeers: jest.fn(async () => []),
  getBeerCountByEventMembers: jest.fn(async () => []),
}));
jest.mock("@/services/events", () => ({
  getEventMembers: jest.fn(async () => []),
  getEventGameStats: jest.fn(async () => ({ stats: [], missingTable: true })),
  getEventLeaderState: jest.fn(async () => ({ leader: null, missingTable: true })),
}));
jest.mock("@/services/notifications", () => ({}));
jest.mock("@/services/client", () => ({ supabase: {} }));
jest.mock("@/services/supabase", () => ({
  getBeers: jest.fn(),
  addBeer: jest.fn(),
  joinEvent: jest.fn(),
  redeemBeerStamp: jest.fn(),
  supabase: { channel: jest.fn(), removeChannel: jest.fn() },
}));
jest.mock("@/services/audio", () => ({ audioService: { playPsst: jest.fn() } }));
jest.mock("expo-file-system/legacy", () => ({
  cacheDirectory: "file:///cache/",
  writeAsStringAsync: jest.fn(async () => undefined),
}));
jest.mock("expo-sharing", () => ({
  isAvailableAsync: jest.fn(async () => true),
  shareAsync: jest.fn(async () => undefined),
}));
jest.mock("@/utils/links", () => ({
  getLeaderboardLinks: (id: string) => ({
    nativeUrl: `app://leaderboard/${id}`,
    webUrl: `https://web.test/leaderboard/${id}`,
  }),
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

/** Realtime channel double that records its listeners. */
const createChannel = () => {
  const listeners: Record<string, () => void> = {};
  const channel: any = {
    listeners,
    on: jest.fn((_type: string, filter: any, listener: () => void) => {
      listeners[filter.table] = listener;
      return channel;
    }),
    subscribe: jest.fn(() => channel),
  };
  return channel;
};

beforeEach(() => {
  jest.clearAllMocks();
  alertSpy.mockImplementation(() => undefined);
});

describe("useHomeActions", () => {
  const setup = async (overrides: object = {}) => {
    const props = {
      currentUser: { id: "u1" },
      activeEvent: { id: "e1" },
      eventPermissions: { canManageEvent: true },
      startEvent: jest.fn(async () => undefined),
      eventActions: { openNamePrompt: jest.fn() },
      beerCounts: [{ userId: "u1" }],
      selectRandomPayer: jest.fn(),
      showAdminRequired: jest.fn(),
      showNoActiveRound: jest.fn(),
      showPassRequired: jest.fn(),
      ...overrides,
    };
    const { result } = await renderHook(() => useHomeActions(props));
    return { props, result };
  };

  it("draws the payer from the current counts", async () => {
    const { props, result } = await setup();
    result.current.handleWhoPays();
    expect(props.selectRandomPayer).toHaveBeenCalledWith(props.beerCounts);
  });

  it("starts a round, or asks for a profile or admin rights first", async () => {
    const ok = await setup();
    await ok.result.current.handleStartRound();
    expect(ok.props.startEvent).toHaveBeenCalledWith("Night Out", "day");

    const noUser = await setup({ currentUser: null });
    await noUser.result.current.handleStartRound();
    expect(noUser.props.eventActions.openNamePrompt).toHaveBeenCalledWith("start_round");

    const member = await setup({ eventPermissions: { canManageEvent: false } });
    await member.result.current.handleStartRound();
    expect(member.props.showAdminRequired).toHaveBeenCalled();
    expect(noUser.props.startEvent).not.toHaveBeenCalled();
    expect(member.props.startEvent).not.toHaveBeenCalled();
  });

  it("opens the paywall without a pass and retries after the purchase", async () => {
    const startEvent = jest
      .fn()
      .mockRejectedValueOnce(new Error("NO_EVENT_CREDITS"))
      .mockResolvedValueOnce(undefined);
    const { props, result } = await setup({ startEvent });
    await result.current.handleStartRound();
    expect(alertSpy).not.toHaveBeenCalled();
    const retry = props.showPassRequired.mock.calls[0]?.[0] as () => void;
    retry();
    await waitFor(() => expect(startEvent).toHaveBeenCalledTimes(2));
  });

  it("survives a retry whose paywall cannot be shown", async () => {
    const startEvent = jest.fn().mockRejectedValue(new Error("NO_EVENT_CREDITS"));
    const showPassRequired = jest.fn().mockImplementationOnce(() => undefined);
    const { result } = await setup({ startEvent, showPassRequired });
    await result.current.handleStartRound();
    showPassRequired.mockImplementationOnce(() => {
      throw new Error("unmounted");
    });
    showPassRequired.mock.calls[0][0]();
    await waitFor(() => expect(showPassRequired).toHaveBeenCalledTimes(2));
  });

  it("reports any other start failure", async () => {
    const { props, result } = await setup({
      startEvent: jest.fn().mockRejectedValue(new Error("offline")),
    });
    await result.current.handleStartRound();
    expect(alertSpy).toHaveBeenCalledWith("Error", expect.stringContaining("start round"));
    expect(props.showPassRequired).not.toHaveBeenCalled();
  });

  it("shares the leaderboard of the active round", async () => {
    const share = jest.spyOn(Share, "share").mockResolvedValue({ action: "sharedAction" } as any);
    const { result } = await setup();
    await result.current.handleShareLeaderboard();
    expect(share).toHaveBeenCalledWith({
      message: "https://web.test/leaderboard/e1",
      url: "app://leaderboard/e1",
    });
    share.mockRejectedValueOnce(new Error("busy"));
    await result.current.handleShareLeaderboard();
    expect(alertSpy).toHaveBeenCalledWith("Error", "Failed to share leaderboard link.");

    const none = await setup({ activeEvent: null });
    await none.result.current.handleShareLeaderboard();
    expect(none.props.showNoActiveRound).toHaveBeenCalled();
    expect(share).toHaveBeenCalledTimes(2);
    share.mockRestore();
  });

  it("copies the link on web and shows it when the clipboard is blocked", async () => {
    const originalOS = Platform.OS;
    const originalNavigator = Object.getOwnPropertyDescriptor(globalThis, "navigator");
    const writeText = jest.fn().mockResolvedValue(undefined);
    Object.defineProperty(Platform, "OS", { value: "web", configurable: true });
    Object.defineProperty(globalThis, "navigator", {
      value: { clipboard: { writeText } },
      configurable: true,
    });
    try {
      const { result } = await setup();
      await result.current.handleShareLeaderboard();
      expect(writeText).toHaveBeenCalledWith("https://web.test/leaderboard/e1");
      expect(alertSpy).toHaveBeenLastCalledWith("Link Copied", expect.any(String));
      writeText.mockRejectedValueOnce(new Error("blocked"));
      await result.current.handleShareLeaderboard();
      expect(alertSpy).toHaveBeenLastCalledWith(
        "Leaderboard Link",
        "https://web.test/leaderboard/e1",
      );
    } finally {
      Object.defineProperty(Platform, "OS", { value: originalOS, configurable: true });
      if (originalNavigator) Object.defineProperty(globalThis, "navigator", originalNavigator);
    }
  });

  describe("round bill", () => {
    const round = {
      activeEvent: { id: "e1", name: "Friday", beer_price: 4 },
      beerCounts: [{ userId: "u1", name: "Alice", count: 2 }],
    };
    const bill = expect.stringMatching(
      /^Friday: round bill\n\nAlice: 8\.00 CHF\n\nTotal: 8\.00 CHF\n/,
    );

    it("is shared as text; a failure shows an alert", async () => {
      const share = jest
        .spyOn(Share, "share")
        .mockResolvedValue({ action: "dismissedAction" } as any);
      const { result } = await setup(round);
      await result.current.handleShareBill();
      expect(share).toHaveBeenCalledWith({ message: bill });
      expect(alertSpy).not.toHaveBeenCalled();
      share.mockRejectedValueOnce(new Error("busy"));
      await result.current.handleShareBill();
      expect(alertSpy).toHaveBeenCalledWith("Error", "Failed to share the bill.");
      share.mockRestore();
    });

    it("needs an active round with logged beers", async () => {
      const share = jest.spyOn(Share, "share");
      const none = await setup({ ...round, activeEvent: null });
      await none.result.current.handleShareBill();
      expect(none.props.showNoActiveRound).toHaveBeenCalled();
      const empty = await setup({ ...round, beerCounts: [] });
      await empty.result.current.handleShareBill();
      expect(alertSpy).toHaveBeenCalledWith("No Bill Yet", expect.any(String));
      expect(share).not.toHaveBeenCalled();
      share.mockRestore();
    });

    it("is copied on web and shown when the clipboard is blocked", async () => {
      const originalOS = Platform.OS;
      const originalNavigator = Object.getOwnPropertyDescriptor(globalThis, "navigator");
      const writeText = jest.fn().mockResolvedValue(undefined);
      Object.defineProperty(Platform, "OS", { value: "web", configurable: true });
      Object.defineProperty(globalThis, "navigator", {
        value: { clipboard: { writeText } },
        configurable: true,
      });
      try {
        const { result } = await setup(round);
        await result.current.handleShareBill();
        expect(writeText).toHaveBeenCalledWith(bill);
        expect(alertSpy).toHaveBeenLastCalledWith("Bill Copied", expect.any(String));
        writeText.mockRejectedValueOnce(new Error("blocked"));
        await result.current.handleShareBill();
        expect(alertSpy).toHaveBeenLastCalledWith("Round Bill", bill);
      } finally {
        Object.defineProperty(Platform, "OS", { value: originalOS, configurable: true });
        if (originalNavigator) Object.defineProperty(globalThis, "navigator", originalNavigator);
      }
    });
  });
});

describe("useHomeEventData", () => {
  const services = () => [
    beerService.getBeers,
    beerService.getBeerCountByEventMembers,
    eventService.getEventMembers,
    eventService.getEventGameStats,
    eventService.getEventLeaderState,
  ];

  it("refresh reloads all five sources, also when one of them fails", async () => {
    mocked(beerService.getBeers).mockResolvedValueOnce([{ id: "b1", created_at: "t1" }]);
    const { client, wrapper } = createWrapper();
    client.setQueryData(["beers", "user", "u1"], []);
    const { result } = await renderHook(() => useHomeEventData("e1"), { wrapper });
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.rawBeers).toEqual([{ created_at: "t1" }]);
    services().forEach((fn) => expect(fn).toHaveBeenCalledTimes(1));
    mocked(beerService.getBeers).mockRejectedValueOnce(new Error("offline"));
    await act(async () => result.current.refresh());
    await waitFor(() => expect(result.current.refreshing).toBe(false));
    services().forEach((fn) => expect(fn).toHaveBeenCalledTimes(2));
    expect(client.getQueryState(["beers", "user", "u1"])?.isInvalidated).toBe(true);
  });

  it("is empty and silent without a round", async () => {
    const { wrapper } = createWrapper();
    const { result } = await renderHook(() => useHomeEventData(null), { wrapper });
    expect(result.current).toMatchObject({ beerCounts: [], totalBeers: 0, leaderInfo: null });
    expect(eventService.getEventMembers).not.toHaveBeenCalled();
  });

  it("keeps refresh stable between renders", async () => {
    const { wrapper } = createWrapper();
    const { result, rerender } = await renderHook(() => useHomeEventData("e1"), { wrapper });
    await waitFor(() => expect(result.current.loading).toBe(false));
    const before = result.current.refresh;
    await rerender({});
    expect(result.current.refresh).toBe(before);
  });
});

describe("useHomeSubscriptions", () => {
  it("refreshes on changes of this round only and unsubscribes", async () => {
    const channel = createChannel();
    mocked(supabase.channel).mockReturnValue(channel);
    const refresh = jest.fn();
    const { unmount } = await renderHook(() => useHomeSubscriptions("e1", refresh));
    expect(Object.keys(channel.listeners)).toEqual([
      "beers",
      "event_game_stats",
      "event_leader_state",
    ]);
    channel.on.mock.calls.forEach(([, filter]: any[]) =>
      expect(filter.filter).toBe("event_id=eq.e1"),
    );
    Object.values(channel.listeners as Record<string, () => void>).forEach((fire) => fire());
    expect(refresh).toHaveBeenCalledTimes(3);
    await unmount();
    expect(supabase.removeChannel).toHaveBeenCalledWith(channel);
  });

  it("does not subscribe without a round", async () => {
    await renderHook(() => useHomeSubscriptions(undefined, jest.fn()));
    expect(supabase.channel).not.toHaveBeenCalled();
  });

  it("keeps one subscription across Home re-renders", async () => {
    mocked(supabase.channel).mockImplementation(createChannel);
    const { wrapper } = createWrapper();
    const { result, rerender } = await renderHook(
      () => {
        const data = useHomeEventData("e1");
        useHomeSubscriptions("e1", data.refresh);
        return data;
      },
      { wrapper },
    );
    await waitFor(() => expect(result.current.loading).toBe(false));
    await rerender({});
    await rerender({});
    expect(supabase.channel).toHaveBeenCalledTimes(1);
  });
});

describe("devices without haptics", () => {
  beforeEach(() => mocked(Haptics.impactAsync).mockRejectedValue(new Error("none")));
  afterEach(() => mocked(Haptics.impactAsync).mockResolvedValue(undefined));

  it("still export", async () => {
    mocked(getBeers).mockResolvedValueOnce([]);
    await useExportData().handleExportData({ id: "e1", name: "Round" });
    expect(alertSpy).toHaveBeenCalledWith("Export", "No beers logged for this event yet.");
    expect(reportError).not.toHaveBeenCalled();
  });

  it("still redeem a stamp", async () => {
    mocked(redeemBeerStamp).mockResolvedValueOnce({ ok: true, newBadges: [] });
    const refresh = jest.fn();
    const { result } = await renderHook(() =>
      useScanHandler(
        { id: "u1" } as any,
        { id: "e1" } as any,
        { canManageLogs: true },
        jest.fn(),
        jest.fn(),
        refresh,
      ),
    );
    const stampId = "11111111-1111-1111-1111-111111111111";
    await act(async () => {
      await result.current.handleScan(
        JSON.stringify({ v: 1, type: "STAMP_BEER", stampId, userId: stampId, eventId: stampId }),
      );
    });
    expect(redeemBeerStamp).toHaveBeenCalledWith(stampId, "u1");
    expect(refresh).toHaveBeenCalled();
  });
});

it("export pages with a tie-safe cursor", async () => {
  const page = Array.from({ length: 500 }, (_, i) => ({
    id: `b${i}`,
    event_id: "e1",
    created_at: "2026-01-01T00:00:00Z",
  }));
  mocked(getBeers).mockResolvedValueOnce(page).mockResolvedValueOnce([]);
  await useExportData().handleExportData({ id: "e1", name: "Round" });
  expect(getBeers).toHaveBeenLastCalledWith(
    "e1",
    expect.objectContaining({ cursorId: "b499" }),
  );
});
