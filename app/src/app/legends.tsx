import React, { useEffect, useCallback, useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  ActivityIndicator,
  TouchableOpacity,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { colors, spacing, typography } from "@/lib/theme";
import { SafeAreaView } from "react-native-safe-area-context";
import { useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/services/supabase";
import { useWallOfFame } from "@/hooks/useWallOfFame";
import { WallOfFame } from "@/components/features/WallOfFame";
import { RoundHistoryFilter } from "@/components/features/RoundHistoryFilter";
import { filterRounds, getRoundYears } from "@/utils/roundHistoryFilter";
import { reportError } from "@/utils/logger";

export default function LegendsScreen() {
  const queryClient = useQueryClient();
  const { data, isError, isPaused, isRefetching, refetch } = useWallOfFame();
  const entries = data ?? [];

  const [query, setQuery] = useState("");
  const [year, setYear] = useState<number | null>(null);
  const years = getRoundYears(entries);
  // A filter only counts while its control is on screen, so a refresh can
  // never leave rounds hidden without a way to get them back.
  const canFilter = entries.length > 1;
  const activeYear =
    years.length > 1 && year !== null && years.includes(year) ? year : null;
  const visibleEntries = canFilter
    ? filterRounds(entries, { query, year: activeYear })
    : entries;

  const onRefresh = useCallback(() => {
    refetch().catch((e) => {
      reportError(new Error("Failed to refresh Wall of Fame"), {
        scope: "legends",
        action: "refresh_wall_of_fame",
        metadata: { cause: e instanceof Error ? e.message : String(e) },
      });
    });
  }, [refetch]);

  useEffect(() => {
    const channel = supabase
      .channel("wall_changes")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "wall_of_fame" },
        () => {
          queryClient.invalidateQueries({ queryKey: ["wall-of-fame"] });
        },
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "toasts" },
        () => {
          queryClient.invalidateQueries({ queryKey: ["wall-of-fame"] });
        },
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [queryClient]);

  return (
    <SafeAreaView style={styles.safeArea} edges={["top"]}>
      <View style={styles.container}>
        <View style={styles.header}>
          <Text style={styles.title}>Round History</Text>
          <Text style={styles.subtitle}>Past rounds with your crew</Text>
        </View>

        {/* Rounds already loaded stay visible when a later refresh fails.
            isPaused: offline, the first load waits for the connection. */}
        {!data && !isError && !isPaused ? (
          <View style={styles.centered}>
            <ActivityIndicator size="large" color={colors.primary} />
          </View>
        ) : !data ? (
          <View style={styles.centered}>
            <Ionicons
              name="alert-circle-outline"
              size={64}
              color={colors.error}
            />
            <Text style={styles.errorText}>Failed to load round history.</Text>
            <TouchableOpacity style={styles.retryButton} onPress={onRefresh}>
              <Text style={styles.retryText}>Try Again</Text>
            </TouchableOpacity>
          </View>
        ) : (
          <>
            {canFilter && (
              <RoundHistoryFilter
                query={query}
                onQueryChange={setQuery}
                years={years}
                year={activeYear}
                onYearChange={setYear}
              />
            )}
            {entries.length > 0 && visibleEntries.length === 0 ? (
              <View style={[styles.centered, styles.noMatch]}>
                <Text style={styles.errorText}>
                  No rounds match your search.
                </Text>
                <TouchableOpacity
                  style={styles.retryButton}
                  accessibilityRole="button"
                  onPress={() => {
                    setQuery("");
                    setYear(null);
                  }}
                >
                  <Text style={styles.retryText}>Clear filters</Text>
                </TouchableOpacity>
              </View>
            ) : (
              <WallOfFame
                entries={visibleEntries}
                refreshing={isRefetching}
                onRefresh={onRefresh}
              />
            )}
          </>
        )}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: colors.background,
  },
  container: {
    flex: 1,
  },
  header: {
    padding: spacing.md,
    marginBottom: spacing.sm,
  },
  title: {
    ...typography.largeTitle,
  },
  subtitle: {
    ...typography.callout,
    color: colors.textMuted,
    marginTop: 4,
  },
  centered: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    padding: spacing.xl,
  },
  // At the top: the keyboard of the search field covers the lower half.
  noMatch: {
    justifyContent: "flex-start",
  },
  errorText: {
    ...typography.subtitle,
    color: colors.textMuted,
    textAlign: "center",
    marginTop: spacing.md,
  },
  retryButton: {
    marginTop: spacing.md,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    borderRadius: 8,
    backgroundColor: colors.primary,
  },
  retryText: {
    ...typography.callout,
    color: colors.background,
    fontWeight: "600",
  },
});
