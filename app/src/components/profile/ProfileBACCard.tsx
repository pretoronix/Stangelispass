import React from "react";
import { View, Text, StyleSheet } from "react-native";
import { Card } from "@/components/ui/Card";
import { colors, spacing, typography } from "@/lib/theme";
import type { BACStats } from "@/services/safety";
import { NO_BAC_ESTIMATE } from "@/utils/bacCalculator";

interface ProfileBACCardProps {
  stats: BACStats;
}

export function ProfileBACCard({ stats }: ProfileBACCardProps) {
  const hasEstimate = stats.bac > 0;
  const displayValue = hasEstimate ? `${stats.bac}‰` : NO_BAC_ESTIMATE;
  const progressPct = Math.min(100, stats.bac * 50);

  return (
    <Card style={styles.bacCard}>
      <View style={styles.bacHeader}>
        <Text style={styles.bacValue}>{displayValue}</Text>
        {hasEstimate && <Text style={styles.bacState}>Rough estimate</Text>}
      </View>

      {/* One neutral color: green would read as "fit to drive" (ADR 0004). */}
      <View
        style={styles.meterContainer}
        accessibilityRole="progressbar"
        accessibilityLabel={`Estimated blood alcohol content: ${displayValue}`}
        accessibilityValue={{ min: 0, max: 100, now: Math.round(progressPct) }}
      >
        <View style={[styles.meterFill, { width: `${progressPct}%` }]} />
      </View>

      <View style={styles.bacFooter}>
        <Text style={styles.bacDisclaimer}>
          Rough estimate based on the beers you logged. Strictly for
          entertainment. Never drive after drinking.
        </Text>
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  bacCard: {
    padding: spacing.md,
    alignItems: "center",
  },
  bacHeader: {
    alignItems: "center",
    marginBottom: spacing.md,
  },
  bacValue: {
    ...typography.largeTitle,
    color: colors.primary,
    fontSize: 40,
  },
  bacState: {
    ...typography.headline,
    color: colors.textPrimary,
  },
  meterContainer: {
    width: "100%",
    height: 12,
    backgroundColor: colors.surfaceLight,
    borderRadius: 6,
    overflow: "hidden",
    marginBottom: spacing.md,
  },
  meterFill: {
    backgroundColor: colors.primary,
    height: "100%",
    borderRadius: 6,
  },
  bacFooter: {
    width: "100%",
    borderTopWidth: 1,
    borderTopColor: colors.surfaceLight,
    paddingTop: spacing.sm,
  },
  bacDisclaimer: {
    ...typography.caption,
    color: colors.textMuted,
    textAlign: "center",
  },
});
