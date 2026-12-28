import React from "react";
import {
  act,
  fireEvent,
  render,
  renderHook,
  screen,
  waitFor,
} from "@testing-library/react-native";
import {
  QueryClient,
  QueryClientProvider,
  onlineManager,
} from "@tanstack/react-query";
import {
  useBeerClink,
  useWallOfFame,
  useUserToasts,
} from "@/hooks/useWallOfFame";
import * as wallOfFameService from "@/services/wallOfFame";
import * as Haptics from "expo-haptics";
import LegendsScreen from "@/app/legends";
import { queryClient as appQueryClient } from "@/providers/QueryProvider";

jest.mock("@/services/wallOfFame");
jest.mock("@/services/supabase", () => {
  const channel: any = { on: () => channel, subscribe: () => channel };
  return { supabase: { channel: () => channel, removeChannel: jest.fn() } };
});
jest.mock("@/providers/AppProvider", () => ({
  useApp: () => ({ currentUser: null }),
}));
jest.mock("react-native-safe-area-context", () => ({
  SafeAreaView: ({ children }: any) => <>{children}</>,
}));
jest.mock("expo-haptics", () => ({
  notificationAsync: jest.fn(() => Promise.resolve()),
  impactAsync: jest.fn(() => Promise.resolve()),
  ImpactFeedbackStyle: {
    Medium: "medium",
  },
}));

const createWrapper = () => {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
      mutations: { retry: false },
    },
  });

  const Wrapper = ({ children }: { children: React.ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );

  return Wrapper;
};

describe("useWallOfFame", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("should fetch wall of fame entries", async () => {
    const mockEntries = [
      {
        id: "1",
        event_id: "event1",
        winner_id: "user1",
        total_stängeli: 10,
        created_at: new Date().toISOString(),
        winner_name: "John",
        event_name: "Friday Night",
        toast_count: 5,
      },
    ];

    (wallOfFameService.getWallOfFame as jest.Mock).mockResolvedValue(
      mockEntries,
    );

    const { result } = await renderHook(() => useWallOfFame(), {
      wrapper: createWrapper(),
    });

    await waitFor(() => {
      expect(result.current.data).toEqual(mockEntries);
    });

    expect(wallOfFameService.getWallOfFame).toHaveBeenCalled();
  });

  it("should handle empty wall of fame", async () => {
    (wallOfFameService.getWallOfFame as jest.Mock).mockResolvedValue([]);

    const { result } = await renderHook(() => useWallOfFame(), {
      wrapper: createWrapper(),
    });

    await waitFor(() => {
      expect(result.current.data).toEqual([]);
    });
  });
});

describe("Round History with the app's query settings", () => {
  const getWall = wallOfFameService.getWallOfFame as jest.Mock;
  // supabase-js returns plain objects, not Error instances.
  const offline = { message: "TypeError: Network request failed", code: "" };
  const round = {
    id: "w1",
    event_name: "Friday",
    created_at: "2026-12-19T22:00:00",
  };
  const wait = (ms: number) =>
    act(async () => {
      await jest.advanceTimersByTimeAsync(ms);
    });
  const renderScreen = () =>
    render(
      <QueryClientProvider client={appQueryClient}>
        <LegendsScreen />
      </QueryClientProvider>,
    );

  beforeEach(() => {
    jest.useFakeTimers();
    getWall.mockReset();
    appQueryClient.clear();
  });
  afterEach(() => {
    onlineManager.setOnline(true);
    appQueryClient.clear();
    jest.useRealTimers();
  });

  it("shows the error after two retries and loads the rounds on Try Again", async () => {
    getWall.mockRejectedValue(offline);
    await renderScreen();
    await wait(2900);
    expect(screen.queryByText("Try Again")).toBeNull();
    expect(screen.queryByText("No past rounds yet.")).toBeNull();
    await wait(200);
    expect(getWall).toHaveBeenCalledTimes(3);
    expect(screen.getByText("Failed to load round history.")).toBeTruthy();

    getWall.mockResolvedValue([round]);
    await fireEvent.press(screen.getByText("Try Again"));
    await wait(0);
    expect(screen.getByText("Friday")).toBeTruthy();
    expect(screen.queryByText("Try Again")).toBeNull();
  });

  it("shows the error while offline and loads once back online", async () => {
    getWall.mockResolvedValue([round]);
    onlineManager.setOnline(false);
    await renderScreen();
    await wait(0);
    expect(getWall).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByText("Try Again"));
    await wait(0);
    expect(screen.getByText("Failed to load round history.")).toBeTruthy();

    await act(async () => onlineManager.setOnline(true));
    await wait(0);
    expect(screen.getByText("Friday")).toBeTruthy();
  });

  it("keeps the loaded rounds when a later refresh fails", async () => {
    getWall.mockResolvedValueOnce([round]).mockRejectedValue(offline);
    await renderScreen();
    await wait(0);
    expect(screen.getByText("Friday")).toBeTruthy();
    await act(async () => {
      appQueryClient.invalidateQueries({ queryKey: ["wall-of-fame"] });
    });
    await wait(4000);
    expect(getWall).toHaveBeenCalledTimes(4);
    expect(appQueryClient.getQueryState(["wall-of-fame"])?.status).toBe("error");
    expect(screen.getByText("Friday")).toBeTruthy();
    expect(screen.queryByText("Try Again")).toBeNull();
  });
});

describe("useUserToasts", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("should fetch user toasts", async () => {
    const mockToasts = ["wall1", "wall2", "wall3"];
    (wallOfFameService.getUserToasts as jest.Mock).mockResolvedValue(
      mockToasts,
    );

    const { result } = await renderHook(() => useUserToasts("user123"), {
      wrapper: createWrapper(),
    });

    await waitFor(() => {
      expect(result.current.data).toEqual(mockToasts);
    });

    expect(wallOfFameService.getUserToasts).toHaveBeenCalledWith("user123");
  });

  it("should not fetch when userId is null", async () => {
    const { result } = await renderHook(() => useUserToasts(null), {
      wrapper: createWrapper(),
    });

    expect(wallOfFameService.getUserToasts).not.toHaveBeenCalled();
    expect(result.current.data).toBeUndefined();
  });
});

describe("useBeerClink", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("should add toast when not already toasted", async () => {
    (wallOfFameService.addToast as jest.Mock).mockResolvedValue(true);

    const { result } = await renderHook(() => useBeerClink("user123"), {
      wrapper: createWrapper(),
    });

    result.current.toggleToast({ wallId: "wall1", isToasted: false });

    await waitFor(() => {
      expect(wallOfFameService.addToast).toHaveBeenCalledWith(
        "wall1",
        "user123",
      );
    });

    expect(Haptics.impactAsync).toHaveBeenCalled();
  });

  it("should remove toast when already toasted", async () => {
    (wallOfFameService.removeToast as jest.Mock).mockResolvedValue(true);

    const { result } = await renderHook(() => useBeerClink("user123"), {
      wrapper: createWrapper(),
    });

    result.current.toggleToast({ wallId: "wall1", isToasted: true });

    await waitFor(() => {
      expect(wallOfFameService.removeToast).toHaveBeenCalledWith(
        "wall1",
        "user123",
      );
    });

    expect(Haptics.impactAsync).toHaveBeenCalled();
  });

  it("should handle error when userId is null", async () => {
    const { result } = await renderHook(() => useBeerClink(null), {
      wrapper: createWrapper(),
    });

    result.current.toggleToast({ wallId: "wall1", isToasted: false });

    await waitFor(() => {
      expect(result.current.isLoading).toBe(false);
    });

    expect(wallOfFameService.addToast).not.toHaveBeenCalled();
  });

  it("should provide loading state", async () => {
    const { result } = await renderHook(() => useBeerClink("user123"), {
      wrapper: createWrapper(),
    });

    expect(result.current.isLoading).toBeDefined();
    expect(typeof result.current.isLoading).toBe("boolean");
  });

  it("should provide toggleToast function", async () => {
    const { result } = await renderHook(() => useBeerClink("user123"), {
      wrapper: createWrapper(),
    });

    expect(result.current.toggleToast).toBeDefined();
    expect(typeof result.current.toggleToast).toBe("function");
  });

  it("optimistically updates user-toasts even when cache is undefined and rolls back on error", async () => {
    const queryClient = new QueryClient({
      defaultOptions: {
        queries: { retry: false },
        mutations: { retry: false },
      },
    });
    const wrapper = ({ children }: { children: React.ReactNode }) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );

    let rejectToast: (err: Error) => void;
    (wallOfFameService.addToast as jest.Mock).mockImplementation(
      () =>
        new Promise((_resolve, reject) => {
          rejectToast = reject;
        }),
    );

    const { result } = await renderHook(() => useBeerClink("user123"), {
      wrapper,
    });

    expect(queryClient.getQueryData(["user-toasts", "user123"])).toBeUndefined();

    result.current.toggleToast({ wallId: "wall1", isToasted: false });

    await waitFor(() => {
      expect(queryClient.getQueryData(["user-toasts", "user123"])).toEqual([
        "wall1",
      ]);
    });

    rejectToast!(new Error("db error"));

    await waitFor(() => {
      expect(queryClient.getQueryData(["user-toasts", "user123"])).toBeUndefined();
    });
  });
});
