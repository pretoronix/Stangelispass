import AsyncStorage from "@react-native-async-storage/async-storage";
import { onlineManager, QueryObserver } from "@tanstack/react-query";
import { queryClient } from "@/providers/QueryProvider";
import {
  getCacheStats,
  clearCache,
  checkAndClearIfOversized,
} from "@/utils/cacheManager";
import { reportError } from "@/utils/logger";

// Mock AsyncStorage
jest.mock("@react-native-async-storage/async-storage", () => ({
  getItem: jest.fn(),
  setItem: jest.fn(),
  removeItem: jest.fn(),
  getAllKeys: jest.fn(() => Promise.resolve([])),
  multiRemove: jest.fn(() => Promise.resolve()),
}));

// Mock expo-constants
jest.mock("expo-constants", () => ({
  __esModule: true,
  default: {
    expoConfig: {
      version: "1.0.0",
    },
  },
}));

describe("Cache Persistence", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("should get cache stats", async () => {
    const mockCache = JSON.stringify({
      clientState: {
        queries: [
          { queryKey: ["users"], state: { status: "success" } },
          { queryKey: ["events"], state: { status: "success" } },
        ],
      },
    });

    (AsyncStorage.getItem as jest.Mock).mockResolvedValue(mockCache);

    const stats = await getCacheStats();

    expect(stats.queriesCount).toBe(2);
    expect(stats.sizeKB).toBeGreaterThan(0);
  });

  it("should return empty stats when no cache exists", async () => {
    (AsyncStorage.getItem as jest.Mock).mockResolvedValue(null);

    const stats = await getCacheStats();

    expect(stats.sizeKB).toBe(0);
    expect(stats.queriesCount).toBe(0);
    expect(stats.lastUpdated).toBeNull();
  });

  it("should clear cache", async () => {
    await clearCache();

    expect(AsyncStorage.removeItem).toHaveBeenCalledWith(
      expect.stringContaining("STANGELISPASS_QUERY_CACHE_"),
    );
  });

  it("should check and clear oversized cache", async () => {
    // Mock large cache size by creating realistic JSON data
    const largeMockData = JSON.stringify({
      clientState: {
        queries: Array(1000)
          .fill(null)
          .map((_, i) => ({
            queryKey: [`query-${i}`],
            state: { status: "success", data: "x".repeat(10000) },
          })),
      },
    });
    (AsyncStorage.getItem as jest.Mock).mockResolvedValue(largeMockData);

    // Use smaller limit to ensure we exceed it
    const wasCleared = await checkAndClearIfOversized(0.5); // 0.5MB limit

    expect(wasCleared).toBe(true);
    expect(AsyncStorage.removeItem).toHaveBeenCalled();
  });

  it("should not clear cache if within size limit", async () => {
    // Mock small cache
    const smallMockData = JSON.stringify({ data: "small" });
    (AsyncStorage.getItem as jest.Mock).mockResolvedValue(smallMockData);

    const wasCleared = await checkAndClearIfOversized(5);

    expect(wasCleared).toBe(false);
    expect(AsyncStorage.removeItem).not.toHaveBeenCalled();
  });

  it("getCacheStats returns empty stats and reports when storage throws", async () => {
    (AsyncStorage.getItem as jest.Mock).mockRejectedValueOnce("fail");

    const stats = await getCacheStats();

    expect(stats).toEqual({ sizeKB: 0, queriesCount: 0, lastUpdated: null });
    expect(reportError).toHaveBeenCalled();
  });

  it("clearCache rethrows and reports on failure", async () => {
    (AsyncStorage.removeItem as jest.Mock).mockRejectedValueOnce("boom");

    await expect(clearCache()).rejects.toBeTruthy();
    expect(reportError).toHaveBeenCalled();
  });

  describe("clearCache with screens on display", () => {
    let server: number;
    const load = jest.fn(async () => server);
    const shown = jest.fn();
    let stop: () => void;

    beforeEach(async () => {
      queryClient.clear();
      server = 1;
      const observer = new QueryObserver(queryClient, {
        queryKey: ["beer-counts", "e1"],
        queryFn: load,
        staleTime: Infinity,
      });
      stop = observer.subscribe(({ data }) => shown(data));
      await settle();
      expect(shown).toHaveBeenLastCalledWith(1);
    });
    afterEach(() => {
      stop();
      onlineManager.setOnline(true);
      queryClient.clear();
    });

    const settle = () => new Promise((resolve) => setTimeout(resolve, 5));

    it("loads them again and keeps them up to date", async () => {
      server = 2;
      await clearCache();
      await settle();
      expect(shown).toHaveBeenLastCalledWith(2);

      // What a live update does.
      server = 3;
      await queryClient.invalidateQueries({ queryKey: ["beer-counts"] });
      await settle();
      expect(shown).toHaveBeenLastCalledWith(3);
    });

    it("forgets what no screen shows, but not who is signed in", async () => {
      queryClient.setQueryData(["beers", "e0"], []);
      queryClient.setQueryData(["currentUser"], { id: "u1" });
      await clearCache();
      expect(queryClient.getQueryData(["beers", "e0"])).toBeUndefined();
      expect(queryClient.getQueryData(["currentUser"])).toEqual({ id: "u1" });
    });

    it("neither waits for a connection nor empties the screens without one", async () => {
      onlineManager.setOnline(false);
      await clearCache();
      expect(AsyncStorage.removeItem).toHaveBeenCalledTimes(1);
      expect(queryClient.getQueryData(["beer-counts", "e1"])).toBe(1);
    });
  });
});
