import React from "react";
import { StyleSheet, Text } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { colors, spacing, typography } from "@/lib/theme";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { drinkWord, getDrinkMode } from "@/utils/eventPresets";

interface RoundLoadErrorProps {
  /** Drink of the round; beer when missing. */
  drinkMode?: string | null;
  onRetry: () => void;
}

/** Instead of zeros and an empty list, which would say that nobody drank. */
export function RoundLoadError({ drinkMode, onRetry }: RoundLoadErrorProps) {
  return (
    <Card style={styles.card}>
      <Ionicons name="alert-circle-outline" size={40} color={colors.error} />
      <Text style={styles.text}>
        {`Could not load the ${drinkWord(getDrinkMode(drinkMode), 0)}.`}
      </Text>
      <Button
        title="Retry"
        variant="secondary"
        onPress={onRetry}
        testID="round.load_retry"
      />
    </Card>
  );
}

const styles = StyleSheet.create({
  card: {
    alignItems: "center",
    gap: spacing.sm,
  },
  text: {
    ...typography.body,
    color: colors.textSecondary,
    textAlign: "center",
  },
});
