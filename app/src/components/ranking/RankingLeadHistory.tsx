import React, { useMemo } from "react";
import { StyleSheet, Text, View } from "react-native";
import { format } from "date-fns";
import { borderRadius, colors, spacing, typography } from "@/lib/theme";
import {
  TIMELINE_LINE_COLORS,
  axisTimeFormat,
  computeLead,
  computeLeadDurations,
  formatDurationShort,
  type LeadPhase,
  type TimedBeer,
  type TimelineSlots,
} from "@/utils/rankingCharts";
import type { UserBeerCount } from "@/utils/home/homeEventData";

/** Keeps a lead visible that lasted a moment, or began with the last beer. */
const MIN_BAR_WIDTH = 4;
const NAME_WIDTH = 84;
const DURATION_WIDTH = 46;

interface RankingLeadHistoryProps {
  beers: TimedBeer[];
  counts: UserBeerCount[];
  /** Optional timeline slots so bar colours match each person's line above. */
  slots?: TimelineSlots;
}

/** Who led when: one row per person, bars on the round's time axis. */
export function RankingLeadHistory({
  beers,
  counts,
  slots = [],
}: RankingLeadHistoryProps) {
  const lead = useMemo(() => computeLead(beers), [beers]);
  const durations = useMemo(
    () => (lead ? computeLeadDurations(lead.phases) : new Map<string, number>()),
    [lead],
  );

  // One leader all along would be a single full bar.
  if (!lead || lead.changes === 0) return null;

  const { start, end, phases } = lead;
  const timeFormat = axisTimeFormat(start, end);
  const percent = (ms: number) => (ms / (end - start)) * 100;

  const rows = new Map<string, LeadPhase[]>();
  for (const phase of phases) {
    rows.set(phase.userId, [...(rows.get(phase.userId) ?? []), phase]);
  }

  return (
    <View style={styles.card} testID="ranking.lead_history">
      <Text style={styles.title}>Who led when</Text>
      {[...rows].map(([userId, own]) => {
        const name = counts.find((c) => c.userId === userId)?.name ?? "Unknown";
        const slot = slots.indexOf(userId);
        const barColor =
          slot !== -1 ? TIMELINE_LINE_COLORS[slot] : colors.primary;
        const durationLabel = formatDurationShort(durations.get(userId) ?? 0);
        const spoken = own
          .map(
            (p) =>
              `${format(p.start, timeFormat)} to ${format(p.end, timeFormat)}`,
          )
          .join(", ");
        return (
          <View
            key={userId}
            style={styles.row}
            accessible
            accessibilityLabel={`${name} led ${spoken}`}
          >
            <Text style={styles.name} numberOfLines={1}>
              {name}
            </Text>
            <View style={styles.track}>
              {own.map((phase) => (
                <View
                  key={phase.start}
                  testID={`ranking.lead_history.bar.${userId}`}
                  style={[
                    styles.bar,
                    {
                      backgroundColor: barColor,
                      left: `${percent(phase.start - start)}%`,
                      width: `${percent(phase.end - phase.start)}%`,
                    },
                  ]}
                />
              ))}
            </View>
            <Text style={styles.duration}>{durationLabel}</Text>
          </View>
        );
      })}
      <View style={styles.axis}>
        <Text style={styles.time}>{format(start, timeFormat)}</Text>
        <Text style={styles.time}>{format(end, timeFormat)}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.surface,
    borderRadius: borderRadius.lg,
    padding: spacing.md,
    marginTop: spacing.md,
    gap: spacing.sm,
  },
  title: {
    ...typography.headline,
    marginBottom: spacing.xs,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
  },
  name: {
    ...typography.caption,
    color: colors.textPrimary,
    width: NAME_WIDTH,
  },
  track: {
    flex: 1,
    height: 16,
    // Room for a minimum-width bar at the very end.
    marginRight: MIN_BAR_WIDTH,
  },
  bar: {
    position: "absolute",
    top: 0,
    bottom: 0,
    minWidth: MIN_BAR_WIDTH,
    borderRadius: 2,
    backgroundColor: colors.primary,
  },
  duration: {
    ...typography.small,
    width: DURATION_WIDTH,
    textAlign: "right",
    fontVariant: ["tabular-nums"],
  },
  axis: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginLeft: NAME_WIDTH + spacing.sm,
    marginRight: DURATION_WIDTH + spacing.sm,
    borderTopWidth: 1,
    borderTopColor: colors.surfaceLight,
    paddingTop: spacing.xs,
  },
  time: {
    ...typography.small,
  },
});
