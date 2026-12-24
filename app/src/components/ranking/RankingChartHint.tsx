import React from "react";
import { StyleSheet, Text } from "react-native";
import { colors, spacing, typography } from "@/lib/theme";

export function RankingChartHint({ text }: { text: string }) {
  return <Text style={styles.text}>{text}</Text>;
}

const styles = StyleSheet.create({
  text: {
    ...typography.callout,
    color: colors.textMuted,
    textAlign: "center",
    paddingVertical: spacing.xxl,
  },
});
