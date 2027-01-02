import React, { ReactNode, useEffect } from "react";
import { QueryClient } from "@tanstack/react-query";
import { PersistQueryClientProvider } from "@tanstack/react-query-persist-client";
import { createAsyncStoragePersister } from "@tanstack/query-async-storage-persister";
import { ReactQueryDevtools } from "@tanstack/react-query-devtools";
import AsyncStorage from "@react-native-async-storage/async-storage";
import Constants from "expo-constants";
import { Platform } from "react-native";
import { logInfo, reportError } from "@/utils/logger";
import { isInfiniteData } from "@/hooks/useBeersQuery";
import { ROUND_QUERIES } from "@/utils/roundQueryKeys";

/**
 * React Query provider configuration with persistent cache
 * Enables offline data viewing and instant app startup
 */

const APP_VERSION = Constants.expoConfig?.version || "1.0.0";
// Increment when breaking changes to schema. v2: v1 caches may hold a flat
// array under the infinite beer list key, which crashes the History tab.
// v3: older caches hold whole `users` rows of other people.
// v4: older caches hold people and rounds of other groups.
export const CACHE_VERSION = "v4";
export const QUERY_CACHE_KEY = `STANGELISPASS_QUERY_CACHE_${APP_VERSION}_${CACHE_VERSION}`;

// Rounds last up to 3 days. Without reception, adding a drink needs the round
// and its people from here, also when the app was closed for most of the time.
const KEEP_MS = 7 * 24 * 60 * 60 * 1000;

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 2,
      staleTime: 30 * 1000, // 30 seconds
      gcTime: KEEP_MS,
      refetchOnWindowFocus: true,
      refetchOnReconnect: true,
    },
    mutations: {
      retry: 0,
    },
  },
});

const persister = createAsyncStoragePersister({
  storage: AsyncStorage,
  key: QUERY_CACHE_KEY,
  throttleTime: 1000, // Only persist once per second
});

interface QueryProviderProps {
  children: ReactNode;
}

export function QueryProvider({ children }: QueryProviderProps) {
  // Clear old cache versions on app start
  useEffect(() => {
    const clearOldCache = async () => {
      try {
        const keys = await AsyncStorage.getAllKeys();
        const oldCacheKeys = keys.filter(
          (key) =>
            key.startsWith("STANGELISPASS_QUERY_CACHE_") &&
            key !== QUERY_CACHE_KEY,
        );

        if (oldCacheKeys.length > 0) {
          await AsyncStorage.multiRemove(oldCacheKeys);
          logInfo("[QueryProvider] Cleared old cache versions", {
            scope: "QueryProvider",
            action: "clear_old_cache",
            metadata: { removedKeys: oldCacheKeys.length },
          });
        }
      } catch (error) {
        reportError(new Error("[QueryProvider] Error clearing old cache"), {
          scope: "QueryProvider",
          action: "clear_old_cache",
          metadata: {
            cause: error instanceof Error ? error.message : String(error),
          },
        });
      }
    };

    clearOldCache();
  }, []);

  return (
    <PersistQueryClientProvider
      client={queryClient}
      persistOptions={{
        persister,
        maxAge: KEEP_MS,
        // Restored caches with a different buster are discarded.
        buster: CACHE_VERSION,
        dehydrateOptions: {
          shouldDehydrateQuery: (query) => {
            const queryKey = query.queryKey[0] as string;

            // Don't persist sensitive data
            const skipPersist = [
              "device-token",
              "auth-session",
              "currentUser",
              "moderation",
            ];

            if (skipPersist.some((skip) => queryKey?.includes?.(skip))) {
              return false;
            }

            // Never persist a malformed infinite query (it would crash
            // useInfiniteQuery on the next app start).
            if (
              query.queryKey.includes("infinite") &&
              !isInfiniteData(query.state.data)
            ) {
              return false;
            }

            // A failed refresh does not change who is in the round.
            if (ROUND_QUERIES.includes(queryKey)) {
              return query.state.data !== undefined;
            }

            // Only persist successful queries
            return query.state.status === "success";
          },
        },
      }}
    >
      {children}

      {/* DevTools: web-only for best compatibility */}
      {__DEV__ && Platform.OS === "web" && (
        <ReactQueryDevtools initialIsOpen={false} position="bottom" />
      )}
    </PersistQueryClientProvider>
  );
}

export { queryClient };
