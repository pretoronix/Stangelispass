import React from "react";
import { Alert, Platform, Share } from "react-native";
import { act, renderHook, waitFor } from "@testing-library/react-native";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import * as Haptics from "expo-haptics";
import { useHomeActions } from "@/hooks/home/useHomeActions";
import { useHomeEventData } from "@/hooks/home/useHomeEventData";
import { useHomeSubscriptions } from "@/hooks/home/useHomeSubscriptions";
import { useBeersQuery } from "@/hooks/useBeersQuery";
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
  const listeners: Record<string, (payload?: any) => void> = {};
  const channel: any = {
    listeners,
    on: jest.fn((type: string, filter: any, listener: () => void) => {
      const key =
        type === "system"
          ? type
          : filter.event === "*"
            ? filter.table
            : `${filter.table}:${filter.event}`;
      listeners[key] = listener;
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
      startEvent: jest.fn(async () => undefined),
      eventActions: { openNamePrompt: jest.fn(), openPricePrompt: jest.fn() },
      beerCounts: [{ userId: "u1" }],
      selectRandomPayer: jest.fn(),
      showNoActiveRound: jest.fn(),
      showPassRequired: jest.fn(),
      ...overrides,
    };
    const { result } = await renderHook(() => useHomeActions(props));
    return { props, result };
  };

  it("draws the payer from the current counts, in the words of the round", async () => {
    const { props, result } = await setup({
      activeEvent: { id: "e1", drink_mode: "prosecco" },
    });
    result.current.handleWhoPays();
    expect(props.selectRandomPayer).toHaveBeenCalledWith(
      props.beerCounts,
      "prosecco",
    );
  });

  /** Opens the price prompt and submits it with `price`. */
  const startWithPrice = async (ok: any, price = 5.5): Promise<boolean> => {
    ok.result.current.handleStartRound();
    return ok.props.eventActions.openPricePrompt.mock.lastCall[0](price);
  };

  it("starts a round for any signed-in profile, or asks for a profile first", async () => {
    const ok = await setup();
    await expect(startWithPrice(ok)).resolves.toBe(true);
    expect(ok.props.startEvent).toHaveBeenCalledWith("Night Out", "day", 5.5);

    const noUser = await setup({ currentUser: null });
    await noUser.result.current.handleStartRound();
    expect(noUser.props.eventActions.openNamePrompt).toHaveBeenCalledWith(
      "start_round",
    );
    expect(noUser.props.startEvent).not.toHaveBeenCalled();

    const member = await setup({ eventPermissions: { canManageEvent: false } });
    await member.result.current.handleStartRound();
    expect(member.props.eventActions.openPricePrompt).toHaveBeenCalledTimes(1);
    const submit = member.props.eventActions.openPricePrompt.mock.lastCall[0];
    await expect(
      submit(7, undefined, { name: "Weekend Trip", passType: "week" }),
    ).resolves.toBe(true);
    expect(member.props.startEvent).toHaveBeenCalledWith(
      "Weekend Trip",
      "week",
      7,
    );
  });

  it("flips inline paywall without closing when eventActions supports passRequiredInPrompt", async () => {
    const setPassRequiredInPrompt = jest.fn();
    const hook = await setup({
      startEvent: jest.fn().mockRejectedValue(new Error("NO_EVENT_CREDITS")),
      eventActions: {
        openNamePrompt: jest.fn(),
        openPricePrompt: jest.fn(),
        setPassRequiredInPrompt,
      },
    });
    await expect(startWithPrice(hook)).resolves.toBe(false);
    expect(setPassRequiredInPrompt).toHaveBeenCalledWith(true);
    expect(hook.props.showPassRequired).not.toHaveBeenCalled();
  });

  it("opens the paywall without a pass and retries after the purchase", async () => {
    const startEvent = jest
      .fn()
      .mockRejectedValueOnce(new Error("NO_EVENT_CREDITS"))
      .mockResolvedValueOnce(undefined);
    const hook = await setup({ startEvent });
    const { props } = hook;
    await expect(startWithPrice(hook)).resolves.toBe(true);
    expect(alertSpy).not.toHaveBeenCalled();
    const retry = props.showPassRequired.mock.calls[0]?.[0] as () => void;
    retry();
    await waitFor(() => expect(startEvent).toHaveBeenCalledTimes(2));
    expect(startEvent).toHaveBeenLastCalledWith("Night Out", "day", 5.5);
  });

  it("survives a retry whose paywall cannot be shown", async () => {
    const startEvent = jest.fn().mockRejectedValue(new Error("NO_EVENT_CREDITS"));
    const showPassRequired = jest.fn().mockImplementationOnce(() => undefined);
    await startWithPrice(await setup({ startEvent, showPassRequired }));
    showPassRequired.mockImplementationOnce(() => {
      throw new Error("unmounted");
    });
    showPassRequired.mock.calls[0][0]();
    await waitFor(() => expect(showPassRequired).toHaveBeenCalledTimes(2));
  });

  it("reports any other start failure", async () => {
    const hook = await setup({
      startEvent: jest.fn().mockRejectedValue(new Error("offline")),
    });
    const { props } = hook;
    await expect(startWithPrice(hook)).resolves.toBe(false);
    expect(alertSpy).toHaveBeenCalledWith("Error", expect.stringContaining("start round"));
    expect(props.showPassRequired).not.toHaveBeenCalled();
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
    beerService.getBeerCountByEventMembers,
    eventService.getEventMembers,
    eventService.getEventGameStats,
    eventService.getEventLeaderState,
  ];

  it("refresh reloads all its sources, also when one of them fails", async () => {
    const { client, wrapper } = createWrapper();
    client.setQueryData(["beers", "user", "u1"], []);
    const { result } = await renderHook(() => useHomeEventData("e1"), { wrapper });
    await waitFor(() => expect(result.current.loading).toBe(false));
    services().forEach((fn) => expect(fn).toHaveBeenCalledTimes(1));
    mocked(eventService.getEventMembers).mockRejectedValueOnce(new Error("offline"));
    await act(async () => result.current.refresh());
    await waitFor(() => expect(result.current.refreshing).toBe(false));
    services().forEach((fn) => expect(fn).toHaveBeenCalledTimes(2));
    expect(client.getQueryState(["beers", "user", "u1"])?.isInvalidated).toBe(true);
  });

  // "local" stands in for the round while the server cannot be reached.
  it.each([null, "local"])("is empty and silent without a round: %s", async (round) => {
    const { wrapper } = createWrapper();
    const { result } = await renderHook(() => useHomeEventData(round), { wrapper });
    expect(result.current).toMatchObject({ beerCounts: [], totalBeers: 0, leaderInfo: null, loading: false });
    await act(async () => result.current.pullToRefresh());
    await waitFor(() => expect(result.current.refreshing).toBe(false));
    services().forEach((fn) => expect(fn).not.toHaveBeenCalled());
    expect(beerService.getBeers).not.toHaveBeenCalled();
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

describe("useHomeEventData", () => {
  const members = (count: number) => [
    { userId: "u1", name: "Lena", count, isAdmin: false },
  ];
  const setup = async (count: number) => {
    mocked(beerService.getBeerCountByEventMembers).mockResolvedValue(members(count));
    const { client, wrapper } = createWrapper();
    const { result } = await renderHook(() => useHomeEventData("e1"), { wrapper });
    await waitFor(() => expect(result.current.beerCounts).toHaveLength(1));
    return { client, result };
  };
  afterEach(() => mocked(beerService.getBeerCountByEventMembers).mockResolvedValue([]));

  it("names no leader before the first beer", async () => {
    expect((await setup(0)).result.current.leaderInfo).toBeNull();
    expect((await setup(1)).result.current.leaderInfo?.name).toBe("Lena");
  });

  it("shows the spinner for a pull only, not for a background refresh", async () => {
    const { result } = await setup(1);
    let answer: (value: unknown[]) => void = () => undefined;
    const hang = () =>
      mocked(eventService.getEventMembers).mockImplementationOnce(
        () => new Promise((resolve) => (answer = resolve)),
      );
    hang();
    await act(async () => result.current.refresh());
    expect(result.current.refreshing).toBe(false);
    await act(async () => answer([]));
    hang();
    await act(async () => result.current.pullToRefresh());
    expect(result.current.refreshing).toBe(true);
    await act(async () => answer([]));
    await waitFor(() => expect(result.current.refreshing).toBe(false));
  });

  it.each([
    ["with a round", "e1"],
    ["without a round, when a pull looks for one", null],
  ])("keeps the spinner until the caller's own loading is done: %s", async (_name, id) => {
    const { wrapper } = createWrapper();
    const { result } = await renderHook(() => useHomeEventData(id), { wrapper });
    await waitFor(() => expect(result.current.loading).toBe(false));
    for (const failed of [false, true]) {
      let done: () => void = () => undefined;
      const round = new Promise<void>((resolve, reject) => {
        done = failed ? () => reject(new Error("offline")) : resolve;
      });
      await act(async () => result.current.pullToRefresh(round));
      expect(result.current.refreshing).toBe(true);
      await act(async () => done());
      await waitFor(() => expect(result.current.refreshing).toBe(false));
    }
  });
});

describe("useHomeEventData sources", () => {
  const lena = { userId: "u1", name: "Lena", count: 2, isAdmin: false };
  const stats = [{ user_id: "u1", beer_count: 3, points: 3, user: { id: "u1", name: "Lena" } }];
  const deferred = () => {
    let resolve: (value: unknown) => void = () => undefined;
    const promise = new Promise((done) => (resolve = done));
    return { promise, resolve };
  };
  /** Renders the hook next to `other` and records what every render showed. */
  const setup = async (other: () => unknown = () => undefined) => {
    const { client, wrapper } = createWrapper();
    const shown: { loading: boolean; people: number }[] = [];
    const { result } = await renderHook(
      () => {
        other();
        const data = useHomeEventData("e1");
        shown.push({ loading: data.loading, people: data.beerCounts.length });
        return data;
      },
      { wrapper },
    );
    return { client, result, shown };
  };
  afterEach(() => {
    mocked(beerService.getBeers).mockResolvedValue([]);
    mocked(beerService.getBeerCountByEventMembers).mockResolvedValue([]);
    mocked(eventService.getEventGameStats).mockResolvedValue({ stats: [], missingTable: true });
  });

  it("loads neither the drinks nor the counts when there are stats", async () => {
    mocked(eventService.getEventGameStats).mockResolvedValue({ stats, missingTable: false });
    const { result } = await setup();
    await waitFor(() => expect(result.current.loading).toBe(false));
    await act(async () => result.current.pullToRefresh());
    await waitFor(() => expect(result.current.refreshing).toBe(false));
    expect(result.current).toMatchObject({
      totalBeers: 3,
      leaderInfo: { name: "Lena" },
      gameStatsAvailable: true,
      isError: false,
      error: null,
    });
    expect(eventService.getEventGameStats).toHaveBeenCalledTimes(2);
    expect(beerService.getBeers).not.toHaveBeenCalled();
    expect(beerService.getBeerCountByEventMembers).not.toHaveBeenCalled();
  });

  const offline = new Error("offline");
  it.each([
    ["the stats table is missing", async () => ({ stats: [], missingTable: true }), null],
    ["the stats failed", async () => Promise.reject(offline), offline],
  ])("shows the counts when %s, and no empty list before", async (_name, answer, error) => {
    const counts = deferred();
    mocked(eventService.getEventGameStats).mockImplementation(answer);
    mocked(beerService.getBeerCountByEventMembers).mockReturnValueOnce(counts.promise);
    const { result, shown } = await setup();
    await waitFor(() => expect(beerService.getBeerCountByEventMembers).toHaveBeenCalledTimes(1));
    await act(async () => undefined);
    expect(result.current.loading).toBe(true);
    await act(async () => counts.resolve([lena]));
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current).toMatchObject({
      beerCounts: [lena],
      totalBeers: 2,
      leaderInfo: lena,
      leaderLead: 2,
      gameStatsAvailable: false,
      isError: !!error,
      error,
    });
    expect(shown.filter((s) => !s.loading && s.people === 0)).toEqual([]);

    // The list stays while a pull asks for the stats again.
    mocked(beerService.getBeerCountByEventMembers).mockResolvedValue([{ ...lena, count: 5 }]);
    const again = deferred();
    mocked(eventService.getEventGameStats).mockReturnValueOnce(again.promise);
    shown.length = 0;
    await act(async () => result.current.pullToRefresh());
    expect(result.current.refreshing).toBe(true);
    await act(async () => again.resolve({ stats: [], missingTable: true }));
    await waitFor(() => expect(result.current.refreshing).toBe(false));
    expect(result.current.totalBeers).toBe(5);
    expect(shown.filter((s) => s.people === 0)).toEqual([]);
  });

  it("asks for the counts after the first failed try, not after the last", async () => {
    mocked(eventService.getEventGameStats)
      .mockRejectedValueOnce(new Error("offline"))
      .mockReturnValueOnce(deferred().promise as any);
    const { client, wrapper } = createWrapper();
    client.setDefaultOptions({ queries: { retry: 2, retryDelay: 0 } });
    await renderHook(() => useHomeEventData("e1"), { wrapper });
    await waitFor(() => expect(eventService.getEventGameStats).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(beerService.getBeerCountByEventMembers).toHaveBeenCalledTimes(1));
  });

  it("switches from the counts to the stats once they are back", async () => {
    mocked(beerService.getBeerCountByEventMembers).mockResolvedValue([lena]);
    const { result, shown } = await setup();
    await waitFor(() => expect(result.current.totalBeers).toBe(2));
    mocked(eventService.getEventGameStats).mockResolvedValue({ stats, missingTable: false });
    shown.length = 0;
    await act(async () => result.current.pullToRefresh());
    await waitFor(() => expect(result.current.totalBeers).toBe(3));
    expect(shown.filter((s) => s.people === 0)).toEqual([]);
    mocked(beerService.getBeerCountByEventMembers).mockClear();
    await act(async () => result.current.pullToRefresh());
    await waitFor(() => expect(result.current.refreshing).toBe(false));
    expect(beerService.getBeerCountByEventMembers).not.toHaveBeenCalled();
  });

  // Ranking shows the drinks of the round, but pulls through this hook.
  it("a pull reloads the drinks where a screen shows them and waits for them", async () => {
    const { client, result } = await setup(() => useBeersQuery("e1"));
    client.setQueryData(["beers", "e1", "infinite", 50], { pages: [], pageParams: [] });
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(beerService.getBeers).toHaveBeenCalledTimes(1);
    const drinks = deferred();
    mocked(beerService.getBeers).mockReturnValueOnce(drinks.promise);
    await act(async () => result.current.pullToRefresh());
    await act(async () => undefined);
    expect(beerService.getBeers).toHaveBeenCalledTimes(2);
    expect(result.current.refreshing).toBe(true);
    await act(async () => drinks.resolve([{ id: "b1" }]));
    await waitFor(() => expect(result.current.refreshing).toBe(false));
    expect(client.getQueryData(["beers", "e1"])).toEqual([{ id: "b1" }]);
    // The History list has its own pull.
    expect(client.getQueryState(["beers", "e1", "infinite", 50])?.isInvalidated).toBe(false);
  });
});

describe("useHomeSubscriptions", () => {
  it("refreshes on changes of this round only and unsubscribes", async () => {
    const channel = createChannel();
    mocked(supabase.channel).mockReturnValue(channel);
    const refresh = jest.fn();
    const { wrapper } = createWrapper();
    const { unmount } = await renderHook(() => useHomeSubscriptions("e1", refresh), { wrapper });
    const tables = ["beers", "event_game_stats", "event_leader_state"];
    expect(Object.keys(channel.listeners)).toEqual([
      ...tables,
      "event_leader_state:DELETE",
      "system",
    ]);
    channel.on.mock.calls
      .filter(([, filter]: any[]) => filter.event === "*")
      .forEach(([, filter]: any[]) => expect(filter.filter).toBe("event_id=eq.e1"));
    tables.forEach((table) => channel.listeners[table]());
    expect(refresh).toHaveBeenCalledTimes(3);
    await unmount();
    expect(supabase.removeChannel).toHaveBeenCalledWith(channel);
  });

  // Beers logged between loading the round and this moment are not reported.
  it("catches up once the server reports changes, also after a reconnect", async () => {
    const channel = createChannel();
    mocked(supabase.channel).mockReturnValue(channel);
    const refresh = jest.fn();
    const { wrapper } = createWrapper();
    await renderHook(() => useHomeSubscriptions("e1", refresh), { wrapper });
    expect(refresh).not.toHaveBeenCalled();
    const live = { extension: "postgres_changes", status: "ok" };
    channel.listeners.system(live);
    expect(refresh).toHaveBeenCalledTimes(1);
    channel.listeners.system({ ...live, status: "error" });
    channel.listeners.system({ extension: "presence", status: "ok" });
    expect(refresh).toHaveBeenCalledTimes(1);
    channel.listeners.system(live);
    expect(refresh).toHaveBeenCalledTimes(2);
  });

  // The server reports a deleted row with its id only, and of every round.
  it.each([
    ["the last beer of this round was undone", { leader: { id: "l1" } }, 1],
    ["another round lost its leader", { leader: { id: "other" } }, 0],
    ["this round has no leader anyway", { leader: null }, 0],
    ["the leader is not known yet", undefined, 1],
    ["the cached leader has no id yet", { leader: { user_id: "u1" } }, 1],
  ])("on a deleted leader: %s", async (_name, cached, times) => {
    const channel = createChannel();
    mocked(supabase.channel).mockReturnValue(channel);
    const refresh = jest.fn();
    const { client, wrapper } = createWrapper();
    client.setQueryData(["event-leader-state", "e1"], cached);
    await renderHook(() => useHomeSubscriptions("e1", refresh), { wrapper });
    const call = channel.on.mock.calls.find(([, f]: any[]) => f.event === "DELETE");
    expect(call[1]).not.toHaveProperty("filter");
    channel.listeners["event_leader_state:DELETE"]({ old: { id: "l1" } });
    expect(refresh).toHaveBeenCalledTimes(times);
  });

  it("does not subscribe without a round", async () => {
    const { wrapper } = createWrapper();
    await renderHook(() => useHomeSubscriptions(undefined, jest.fn()), { wrapper });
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
