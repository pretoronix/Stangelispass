import React from "react";
import { render, act, waitFor } from "@testing-library/react-native";
import { QueryProvider } from "@/providers/QueryProvider";
import { Text } from "react-native";
import { reportError } from "@/utils/logger";

let capturedPersistOptions: any = null;

jest.mock("@tanstack/react-query-persist-client", () => ({
  PersistQueryClientProvider: ({ children, persistOptions }: any) => {
    capturedPersistOptions = persistOptions;
    return children;
  },
}));

jest.mock("@tanstack/react-query-devtools", () => ({
  ReactQueryDevtools: () => null,
}));

// Mock AsyncStorage
jest.mock("@react-native-async-storage/async-storage", () => ({
  getItem: jest.fn(),
  setItem: jest.fn(),
  removeItem: jest.fn(),
  getAllKeys: jest.fn(() => Promise.resolve([])),
  multiRemove: jest.fn(() => Promise.resolve()),
}));

// Mock Expo Constants
jest.mock("expo-constants", () => ({
  __esModule: true,
  default: {
    expoConfig: {
      version: "1.0.0",
    },
  },
}));

describe("QueryProvider", () => {
  const CURRENT_KEY = "STANGELISPASS_QUERY_CACHE_1.0.0_v4";

  beforeEach(() => {
    capturedPersistOptions = null;
    jest.clearAllMocks();
  });

  it("should render children", async () => {
    const { getByText } = await render(
      <QueryProvider>
        <Text>Test Child</Text>
      </QueryProvider>,
    );
    await act(async () => {});
    await waitFor(() => {
      expect(getByText("Test Child")).toBeTruthy();
    });
  });

  it("should provide query client context", async () => {
    // Simply verify it renders without crashing
    const result = await render(
      <QueryProvider>
        <Text>Query Provider Test</Text>
      </QueryProvider>,
    );

    await act(async () => {});
    await waitFor(() => {
      expect(result.getByText("Query Provider Test")).toBeTruthy();
    });
  });

  it("clears old cache versions on mount", async () => {
    const AsyncStorage =
      require("@react-native-async-storage/async-storage").default ||
      require("@react-native-async-storage/async-storage");
    AsyncStorage.getAllKeys.mockResolvedValueOnce([
      CURRENT_KEY,
      "STANGELISPASS_QUERY_CACHE_0.9.0_v1",
    ]);

    await render(
      <QueryProvider>
        <Text>Cache</Text>
      </QueryProvider>,
    );

    await waitFor(() => {
      expect(AsyncStorage.multiRemove).toHaveBeenCalledWith([
        "STANGELISPASS_QUERY_CACHE_0.9.0_v1",
      ]);
    });
  });

  it("does not clear cache when no old keys exist", async () => {
    const AsyncStorage =
      require("@react-native-async-storage/async-storage").default ||
      require("@react-native-async-storage/async-storage");
    AsyncStorage.getAllKeys.mockResolvedValueOnce([CURRENT_KEY]);

    await render(
      <QueryProvider>
        <Text>Noop</Text>
      </QueryProvider>,
    );

    await act(async () => {});
    expect(AsyncStorage.multiRemove).not.toHaveBeenCalled();
  });

  it("reports errors when clearing old cache fails", async () => {
    const AsyncStorage =
      require("@react-native-async-storage/async-storage").default ||
      require("@react-native-async-storage/async-storage");
    AsyncStorage.getAllKeys.mockRejectedValueOnce("fail");

    await render(
      <QueryProvider>
        <Text>Err</Text>
      </QueryProvider>,
    );

    await waitFor(() => {
      expect(reportError).toHaveBeenCalled();
    });
  });

  it("configures shouldDehydrateQuery to skip sensitive keys and require success", async () => {
    await render(
      <QueryProvider>
        <Text>Persist</Text>
      </QueryProvider>,
    );

    expect(capturedPersistOptions).toBeTruthy();
    const shouldDehydrateQuery =
      capturedPersistOptions.dehydrateOptions?.shouldDehydrateQuery;
    expect(typeof shouldDehydrateQuery).toBe("function");

    expect(
      shouldDehydrateQuery({
        queryKey: ["device-token"],
        state: { status: "success" },
      }),
    ).toBe(false);
    expect(
      shouldDehydrateQuery({ queryKey: ["foo"], state: { status: "loading" } }),
    ).toBe(false);
    expect(
      shouldDehydrateQuery({ queryKey: ["foo"], state: { status: "success" } }),
    ).toBe(true);
  });

  it.each(["active-event", "users", "event-membership", "event-members"])(
    "keeps what is known of %p when a refresh fails",
    async (key) => {
      await render(
        <QueryProvider>
          <Text>Weak signal</Text>
        </QueryProvider>,
      );
      const { shouldDehydrateQuery } = capturedPersistOptions.dehydrateOptions;
      const failed = {
        status: "error",
        error: new Error("Network request failed"),
      };
      const isKept = (queryKey: string[], state: object) =>
        shouldDehydrateQuery({ queryKey, state });

      expect(isKept([key, "e1"], { ...failed, data: [{ id: "u1" }] })).toBe(
        true,
      );
      expect(isKept([key, "e1"], { ...failed, data: undefined })).toBe(false);
      // The alcohol estimate must know that its drinks are not up to date.
      expect(isKept(["beers", "user", "u1"], { ...failed, data: [] })).toBe(
        false,
      );
    },
  );

  it("busts persisted caches of older formats", async () => {
    await render(
      <QueryProvider>
        <Text>Buster</Text>
      </QueryProvider>,
    );

    // v1 caches may hold a flat array under the infinite beer key, which
    // crashes the History tab; v2 caches hold whole `users` rows. Both must be
    // discarded on restore.
    expect(capturedPersistOptions.buster).toBe("v4");
  });

  it("removes v1 caches of the current app version", async () => {
    const AsyncStorage =
      require("@react-native-async-storage/async-storage").default ||
      require("@react-native-async-storage/async-storage");
    AsyncStorage.getAllKeys.mockResolvedValueOnce([
      CURRENT_KEY,
      "STANGELISPASS_QUERY_CACHE_1.0.0_v1",
    ]);

    await render(
      <QueryProvider>
        <Text>Legacy</Text>
      </QueryProvider>,
    );

    await waitFor(() => {
      expect(AsyncStorage.multiRemove).toHaveBeenCalledWith([
        "STANGELISPASS_QUERY_CACHE_1.0.0_v1",
      ]);
    });
  });

  it("does not persist an infinite query whose data is not { pages, pageParams }", async () => {
    await render(
      <QueryProvider>
        <Text>Shape</Text>
      </QueryProvider>,
    );
    const shouldDehydrateQuery =
      capturedPersistOptions.dehydrateOptions.shouldDehydrateQuery;
    const infiniteKey = ["beers", "e1", "infinite", 50];

    expect(
      shouldDehydrateQuery({
        queryKey: infiniteKey,
        state: { status: "success", data: [{ id: "b1" }] },
      }),
    ).toBe(false);
    expect(
      shouldDehydrateQuery({
        queryKey: infiniteKey,
        state: {
          status: "success",
          data: { pages: [[{ id: "b1" }]], pageParams: [null] },
        },
      }),
    ).toBe(true);
  });
});
