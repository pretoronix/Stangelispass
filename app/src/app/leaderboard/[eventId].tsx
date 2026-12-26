import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  RefreshControl,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useLocalSearchParams } from "expo-router";
import { colors, spacing } from "@/lib/theme";
import {
  getBeerCountByEventMembers,
  getEventGameStats,
  supabase,
} from "@/services/supabase";
import { reportError } from "@/utils/logger";
import { Button } from "@/components/ui/Button";
import { LeaderboardItem } from "@/components/features/LeaderboardItem";
import { ResponsibleDrinkingNotice } from "@/components/features/ResponsibleDrinkingNotice";
import { buildCountsFromStats } from "@/utils/home/homeEventData";

const NOT_FOUND = "Event not found.";

type EventRow = {
  id: string;
  name: string;
};

export default function PublicLeaderboardScreen() {
  const params = useLocalSearchParams<{ eventId?: string }>();
  const eventId = typeof params.eventId === "string" ? params.eventId : "";
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [eventName, setEventName] = useState<string | null>(null);
  const [leaderboard, setLeaderboard] = useState<any[]>([]);
  const activeRef = useRef(true);

  const load = useCallback(
    async (isRefresh = false) => {
      if (isRefresh) {
        setRefreshing(true);
      } else {
        setLoading(true);
        setEventName(null);
        setLeaderboard([]);
      }
      setError(null);
      try {
        if (!eventId) {
          if (activeRef.current) setError(NOT_FOUND);
          return;
        }
        const { data, error: eventError } = await supabase
          .from("events")
          .select("id, name")
          .eq("id", eventId)
          .maybeSingle();
        if (eventError) {
          throw eventError;
        }
        if (!activeRef.current) return;
        if (!data) {
          setError(NOT_FOUND);
          return;
        }

        const counts = await getBeerCountByEventMembers(eventId);
        let rows: any[] = counts || [];

        if (typeof getEventGameStats === "function") {
          try {
            const statsResult = await getEventGameStats(eventId);
            if (statsResult && !statsResult.missingTable) {
              const membersFromCounts = rows.map((row) => ({
                user: {
                  id: row.userId,
                  name: row.name,
                  is_admin: !!row.isAdmin,
                },
              }));
              rows = buildCountsFromStats(
                membersFromCounts,
                statsResult.stats || [],
              );
            }
          } catch {
            // Fall back to raw beer counts if game stats cannot be loaded.
          }
        }

        if (!activeRef.current) return;
        setEventName((data as EventRow).name);
        setLeaderboard(rows);
      } catch (e) {
        reportError(e as Error, {
          scope: "public_leaderboard",
          action: "load",
        });
        if (activeRef.current) {
          setError("Unable to load leaderboard.");
        }
      } finally {
        if (activeRef.current) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [eventId],
  );

  useEffect(() => {
    activeRef.current = true;
    void load(false);
    return () => {
      activeRef.current = false;
    };
  }, [load]);

  if (loading) {
    return (
      <SafeAreaView
        edges={["top"]}
        style={{ flex: 1, backgroundColor: colors.background }}
      >
        <View
          style={{ flex: 1, alignItems: "center", justifyContent: "center" }}
        >
          <ActivityIndicator size="large" color={colors.primary} />
        </View>
      </SafeAreaView>
    );
  }

  if (error) {
    return (
      <SafeAreaView
        edges={["top"]}
        style={{ flex: 1, backgroundColor: colors.background }}
      >
        <View
          style={{
            flex: 1,
            alignItems: "center",
            justifyContent: "center",
            padding: spacing.lg,
            gap: spacing.md,
          }}
        >
          <Text style={{ color: colors.textPrimary, fontSize: 18 }}>
            {error}
          </Text>
          {error === NOT_FOUND ? (
            <Text style={{ color: colors.textSecondary, textAlign: "center" }}>
              Only people in the round can see its leaderboard. Scan the QR code
              of the round on the Home screen to join.
            </Text>
          ) : (
            <Button
              title="Retry"
              variant="secondary"
              onPress={() => void load(false)}
              testID="leaderboard.retry"
            />
          )}
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView
      edges={["top"]}
      style={{ flex: 1, backgroundColor: colors.background }}
    >
      <View style={{ padding: 20 }}>
        <Text
          style={{ color: colors.textPrimary, fontSize: 26, fontWeight: "700" }}
        >
          {eventName || "Leaderboard"}
        </Text>
        <Text style={{ color: colors.textMuted, marginTop: 4 }}>
          Total beers:{" "}
          {leaderboard.reduce((sum, row) => sum + (row.count || 0), 0)}
        </Text>
      </View>
      {leaderboard.length === 0 ? (
        <View
          style={{
            flex: 1,
            alignItems: "center",
            justifyContent: "center",
            paddingHorizontal: 20,
            gap: spacing.md,
          }}
        >
          <Text style={{ color: colors.textMuted }}>No beers logged yet.</Text>
          <ResponsibleDrinkingNotice />
        </View>
      ) : (
        <FlatList
          data={leaderboard}
          keyExtractor={(item) => item.userId}
          renderItem={({ item, index }) => (
            <LeaderboardItem
              item={item}
              index={index}
              isLeader={index === 0 && (item.points ?? item.count) > 0}
            />
          )}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => void load(true)}
              tintColor={colors.primary}
            />
          }
          ListFooterComponent={
            <View style={{ marginTop: spacing.lg }}>
              <ResponsibleDrinkingNotice />
            </View>
          }
          contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 40 }}
        />
      )}
    </SafeAreaView>
  );
}
