import React from "react";
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { borderRadius, colors, spacing, typography } from "@/lib/theme";

interface RoundHistoryFilterProps {
  query: string;
  onQueryChange: (query: string) => void;
  /** Years to choose from; with fewer than two there is no choice to show. */
  years: number[];
  /** null means all years. */
  year: number | null;
  onYearChange: (year: number | null) => void;
}

export function RoundHistoryFilter({
  query,
  onQueryChange,
  years,
  year,
  onYearChange,
}: RoundHistoryFilterProps) {
  return (
    <View style={styles.container}>
      <TextInput
        testID="history.search"
        style={styles.input}
        value={query}
        onChangeText={onQueryChange}
        placeholder="Search rounds"
        placeholderTextColor={colors.textSecondary}
        accessibilityLabel="Search rounds"
        autoCorrect={false}
        returnKeyType="search"
        clearButtonMode="while-editing"
      />
      {years.length > 1 && (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={styles.chips}
        >
          {[null, ...years].map((option) => {
            const selected = option === year;
            return (
              <Pressable
                key={option ?? "all"}
                testID={`history.year.${option ?? "all"}`}
                style={[styles.chip, selected && styles.chipSelected]}
                onPress={() => onYearChange(option)}
                accessibilityRole="button"
                accessibilityState={{ selected }}
              >
                <Text
                  style={[styles.chipText, selected && styles.chipTextSelected]}
                >
                  {option ?? "All"}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    paddingHorizontal: spacing.md,
    gap: spacing.sm,
  },
  input: {
    ...typography.callout,
    color: colors.textPrimary,
    backgroundColor: colors.surface,
    borderRadius: borderRadius.md,
    paddingHorizontal: spacing.md,
    minHeight: 44,
  },
  chips: {
    gap: spacing.sm,
  },
  chip: {
    minHeight: 44,
    justifyContent: "center",
    paddingHorizontal: spacing.md,
    borderRadius: borderRadius.full,
    backgroundColor: colors.surface,
  },
  chipSelected: {
    backgroundColor: colors.primary,
  },
  chipText: {
    ...typography.callout,
    color: colors.textPrimary,
  },
  chipTextSelected: {
    color: colors.background,
    fontWeight: "600",
  },
});
