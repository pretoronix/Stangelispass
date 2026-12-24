import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { borderRadius, colors, spacing, typography } from "@/lib/theme";

const VIEWS = [
  { id: "list", title: "List" },
  { id: "timeline", title: "Timeline" },
  { id: "split", title: "Split" },
] as const;

export type RankingView = (typeof VIEWS)[number]["id"];

interface RankingViewSwitchProps {
  value: RankingView;
  onChange: (view: RankingView) => void;
}

export function RankingViewSwitch({ value, onChange }: RankingViewSwitchProps) {
  return (
    <View style={styles.container}>
      {VIEWS.map(({ id, title }) => {
        const selected = id === value;
        return (
          <Pressable
            key={id}
            testID={`ranking.view.${id}`}
            onPress={() => onChange(id)}
            accessibilityRole="button"
            accessibilityState={{ selected }}
            style={[styles.option, selected && styles.optionSelected]}
          >
            <Text style={[styles.text, selected && styles.textSelected]}>
              {title}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: "row",
    width: "100%",
    marginTop: spacing.md,
    borderRadius: borderRadius.md,
    backgroundColor: colors.surface,
  },
  option: {
    flex: 1,
    minHeight: 44,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: borderRadius.md,
  },
  optionSelected: {
    backgroundColor: colors.primary,
  },
  text: {
    ...typography.caption,
    color: colors.textPrimary,
  },
  textSelected: {
    color: colors.background,
    fontWeight: "600",
  },
});
