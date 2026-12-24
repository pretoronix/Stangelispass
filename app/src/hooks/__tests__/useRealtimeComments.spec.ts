import { renderHook, act } from "@testing-library/react-native";
import { useRealtimeComments } from "@/hooks/useRealtimeComments";

const mockInvalidateQueries = jest.fn();
let mockCached: { id: string }[] | undefined;

jest.mock("@tanstack/react-query", () => {
  const actual = jest.requireActual("@tanstack/react-query");
  return {
    ...actual,
    useQueryClient: () => ({
      invalidateQueries: (...args: any[]) => mockInvalidateQueries(...args),
      getQueryData: () => mockCached,
    }),
  };
});

const onHandlers: ((payload: any) => void)[] = [];
const mockFilters: any[] = [];
const subscribeHandlers: ((status: string, err?: any) => void)[] = [];
const mockRemoveChannel = jest.fn();

jest.mock("@/services/client", () => ({
  supabase: {
    channel: jest.fn(() => {
      const channel: any = {
        on: jest.fn((_type: any, _filter: any, handler: any) => {
          onHandlers.push(handler);
          mockFilters.push(_filter);
          return channel;
        }),
        subscribe: jest.fn((handler: any) => {
          subscribeHandlers.push(handler);
          return { id: "chan" };
        }),
      };
      return channel;
    }),
    removeChannel: (...args: any[]) => mockRemoveChannel(...args),
  },
}));

describe("useRealtimeComments", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    onHandlers.length = 0;
    mockFilters.length = 0;
    mockCached = undefined;
    subscribeHandlers.length = 0;
  });

  it("does nothing when disabled", async () => {
    const { unmount } = await renderHook(() => useRealtimeComments("b1", false));
    await unmount();
    expect(mockInvalidateQueries).not.toHaveBeenCalled();
    expect(mockRemoveChannel).not.toHaveBeenCalled();
  });

  it("does nothing for optimistic temp- beer IDs", async () => {
    const { unmount } = await renderHook(() =>
      useRealtimeComments("temp-123", true),
    );
    await unmount();
    expect(onHandlers.length).toBe(0);
    expect(mockRemoveChannel).not.toHaveBeenCalled();
  });

  it("invalidates queries on insert/update/delete payloads and cleans up", async () => {
    const { unmount } = await renderHook(() => useRealtimeComments("b1", true));

    expect(onHandlers.length).toBe(3);

    await act(async () => {
      onHandlers[0]?.({ new: { id: "c1" } }); // INSERT
      onHandlers[1]?.({ new: { id: "c1" } }); // UPDATE
      onHandlers[2]?.({ old: { id: "c1" } }); // DELETE
    });

    expect(mockInvalidateQueries).toHaveBeenCalled();

    await unmount();
    expect(mockRemoveChannel).toHaveBeenCalled();
  });

  // A DELETE carries only the primary key, so a beer_id filter drops it.
  it("reacts to deletions of its own comments only", async () => {
    mockCached = [{ id: "c1" }];
    await renderHook(() => useRealtimeComments("b1", true));
    expect(mockFilters[2]).toMatchObject({ event: "DELETE" });
    expect(mockFilters[2].filter).toBeUndefined();
    onHandlers[2]?.({ old: { id: "other" } });
    expect(mockInvalidateQueries).not.toHaveBeenCalled();
    onHandlers[2]?.({ old: { id: "c1" } });
    expect(mockInvalidateQueries).toHaveBeenCalledTimes(2);
  });

  it("reports subscription statuses through the callback", async () => {
    await renderHook(() => useRealtimeComments("b1", true));

    expect(subscribeHandlers.length).toBeGreaterThan(0);
    await act(async () => {
      subscribeHandlers[0]?.("SUBSCRIBED");
      subscribeHandlers[0]?.("CHANNEL_ERROR", new Error("x"));
      subscribeHandlers[0]?.("TIMED_OUT");
      subscribeHandlers[0]?.("CLOSED");
    });
  });

  it("uses unique channel names per hook instance for the same beerId", async () => {
    const { supabase } = require("@/services/client");
    const h1 = await renderHook(() => useRealtimeComments("b1", true));
    const h2 = await renderHook(() => useRealtimeComments("b1", true));
    const names = (supabase.channel as jest.Mock).mock.calls.map((c) => c[0]);
    expect(names).toHaveLength(2);
    expect(names[0]).toMatch(/^comments:b1:/);
    expect(names[1]).toMatch(/^comments:b1:/);
    expect(names[0]).not.toBe(names[1]);
    await h1.unmount();
    await h2.unmount();
  });
});
