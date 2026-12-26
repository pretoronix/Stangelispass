import "../polyfills";
import { useEffect } from "react";
import { Tabs } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import {
  useFonts,
  Inter_400Regular,
  Inter_500Medium,
  Inter_600SemiBold,
  Inter_700Bold,
} from "@expo-google-fonts/inter";

SplashScreen.preventAutoHideAsync();
import { AppProvider } from "@/providers/AppProvider";
import { QueryProvider } from "@/providers/QueryProvider";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { AppErrorBoundary } from "@/components/AppErrorBoundary";
import { AgeGate } from "@/components/AgeGate";
import { OfflineBanner } from "@/components/ui/OfflineBanner";
import { ProstBanner } from "@/components/ui/ProstBanner";
import { ProstProvider } from "@/providers/ProstProvider";
import { Ionicons, MaterialCommunityIcons } from "@expo/vector-icons";
import { colors } from "@/lib/theme";
import { useNotificationHandler } from "@/hooks/useNotificationHandler";
import { useRoundLiveUpdates } from "@/hooks/useRoundLiveUpdates";
import { useIapTransactionObserver } from "@/hooks/iap/useIapTransactionObserver";
import { useApp } from "@/providers/AppProvider";
import { queryClient } from "@/providers/QueryProvider";
import { prefetchEventQueries } from "@/hooks/prefetchEventQueries";
import { logInfo, reportError } from "@/utils/logger";

export default function RootLayout() {
  const [loaded, fontError] = useFonts({
    Inter_400Regular,
    Inter_500Medium,
    Inter_600SemiBold,
    Inter_700Bold,
    // Icons load their font on first use otherwise. Doing that while other icons
    // ask which fonts are loaded can crash expo-font (not thread-safe on iOS).
    ...Ionicons.font,
    ...MaterialCommunityIcons.font,
  });

  // A failed font load must not trap the user on the splash screen.
  const ready = loaded || Boolean(fontError);

  useEffect(() => {
    if (ready) {
      SplashScreen.hideAsync();
    }
  }, [ready]);

  useEffect(() => {
    if (fontError) {
      reportError(fontError, { scope: "root_layout", action: "load_fonts" });
    }
  }, [fontError]);

  if (!ready) {
    return null;
  }

  return (
    <SafeAreaProvider>
      <AppErrorBoundary>
        <QueryProvider>
          <AppProvider>
            {/*
              Age-Gate umschliesst die gesamte App: Guideline 1.1.7 / 5.1.1
              erwartet bei einer reinen Alkohol-Tracking-App eine blockierende
              Altersabfrage, nicht nur ein Age-Rating in App Store Connect.
            */}
            <AgeGate>
              <RootLayoutContent />
            </AgeGate>
          </AppProvider>
        </QueryProvider>
      </AppErrorBoundary>
    </SafeAreaProvider>
  );
}

function RootLayoutContent() {
  useNotificationHandler();
  const { activeEvent, currentUser, refreshUsers } = useApp();
  // StoreKit: finish deferred / interrupted purchases once verified.
  useIapTransactionObserver(currentUser?.id, refreshUsers);
  useRoundLiveUpdates(activeEvent?.id);

  useEffect(() => {
    if (!activeEvent?.id) return;
    const eventId = activeEvent.id;
    const pageSize = 50;

    const prefetch = async () => {
      try {
        await prefetchEventQueries(queryClient, eventId, pageSize);

        if (__DEV__) {
          logInfo("[Prefetch] Warmed event queries", {
            scope: "prefetch",
            action: "warm_cache",
            metadata: { eventId },
          });
        }
      } catch (e) {
        reportError(new Error("Prefetch failed"), {
          scope: "prefetch",
          action: "warm_cache",
          metadata: { cause: e instanceof Error ? e.message : String(e) },
        });
      }
    };

    prefetch().catch(() => null);
  }, [activeEvent?.id]);

  return (
    <ProstProvider>
      <OfflineBanner />
      <ProstBanner />
      <Tabs
        screenOptions={{
          headerShown: false,
          tabBarActiveTintColor: colors.primary,
          tabBarInactiveTintColor: colors.textMuted,
          tabBarStyle: {
            backgroundColor: colors.surface,
            borderTopColor: colors.surfaceLight,
          },
        }}
      >
        <Tabs.Screen
          name="index"
          options={{
            title: "Home",
            tabBarIcon: ({ color, size }) => (
              <Ionicons name="home" color={color} size={size} />
            ),
          }}
        />
        <Tabs.Screen
          name="add"
          options={{
            title: "Add",
            tabBarIcon: ({ color, size }) => (
              <Ionicons name="beer" color={color} size={size} />
            ),
          }}
        />
        <Tabs.Screen
          name="ranking"
          options={{
            title: "Ranking",
            tabBarIcon: ({ color, size }) => (
              <Ionicons name="trophy" color={color} size={size} />
            ),
          }}
        />
        <Tabs.Screen
          name="history"
          options={{
            title: "History",
            tabBarIcon: ({ color, size }) => (
              <Ionicons name="time" color={color} size={size} />
            ),
          }}
        />
        <Tabs.Screen
          name="legends"
          options={{
            title: "Rounds",
            tabBarIcon: ({ color, size }) => (
              <Ionicons name="albums" color={color} size={size} />
            ),
          }}
        />
        <Tabs.Screen
          name="settings"
          options={{
            title: "Settings",
            tabBarIcon: ({ color, size }) => (
              <Ionicons name="settings" color={color} size={size} />
            ),
          }}
        />
        <Tabs.Screen
          name="profile"
          options={{
            href: null,
          }}
        />
        {/* Deep-link-only route (shared leaderboard); keep it out of the tab bar. */}
        <Tabs.Screen
          name="leaderboard/[eventId]"
          options={{
            href: null,
          }}
        />
      </Tabs>
    </ProstProvider>
  );
}
