import AsyncStorage from "@react-native-async-storage/async-storage";
import { queryClient } from "@/providers/QueryProvider";
import { getAllCacheKeys, clearAllCacheVersions } from "@/utils/cacheManager";
import { reportError } from "@/utils/logger";

jest.mock("@react-native-async-storage/async-storage", () => ({
  getAllKeys: jest.fn(() => Promise.resolve([])),
  multiRemove: jest.fn(() => Promise.resolve()),
}));

describe("cacheManager (utils)", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });
  afterEach(() => queryClient.clear());

  it("filters cache keys by prefix", async () => {
    (AsyncStorage.getAllKeys as jest.Mock).mockResolvedValue([
      "STANGELISPASS_QUERY_CACHE_1.0.0_v1",
      "STANGELISPASS_QUERY_CACHE_0.9.0_v1",
      "other_key",
    ]);

    const keys = await getAllCacheKeys();

    expect(keys).toHaveLength(2);
    expect(
      keys.every((key) => key.startsWith("STANGELISPASS_QUERY_CACHE_")),
    ).toBe(true);
  });

  it("clears all cache versions when keys exist", async () => {
    queryClient.setQueryData(["beers", "e1"], []);
    (AsyncStorage.getAllKeys as jest.Mock).mockResolvedValue([
      "STANGELISPASS_QUERY_CACHE_1.0.0_v1",
      "STANGELISPASS_QUERY_CACHE_0.9.0_v1",
    ]);

    await clearAllCacheVersions();

    expect(AsyncStorage.multiRemove).toHaveBeenCalledWith([
      "STANGELISPASS_QUERY_CACHE_1.0.0_v1",
      "STANGELISPASS_QUERY_CACHE_0.9.0_v1",
    ]);
    expect(queryClient.getQueryData(["beers", "e1"])).toBeUndefined();
  });

  it("skips clear when no cache keys exist", async () => {
    queryClient.setQueryData(["beers", "e1"], []);
    (AsyncStorage.getAllKeys as jest.Mock).mockResolvedValue([]);

    await clearAllCacheVersions();

    expect(AsyncStorage.multiRemove).not.toHaveBeenCalled();
    expect(queryClient.getQueryData(["beers", "e1"])).toEqual([]);
  });

  it("returns [] and reports when listing keys fails", async () => {
    (AsyncStorage.getAllKeys as jest.Mock).mockRejectedValueOnce("fail");

    const keys = await getAllCacheKeys();

    expect(keys).toEqual([]);
    expect(reportError).toHaveBeenCalled();
  });
});
