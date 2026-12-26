import React from "react";
import { View, Text } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { colors } from "@/lib/theme";
import { homeScreenStyles as styles } from "@/styles/screens/homeScreenStyles";
import { drinkWord, getDrinkMode } from "@/utils/eventPresets";

interface HomeEmptyStateProps {
  /** Drink of the round; beer when missing. */
  drinkMode?: string | null;
}

export function HomeEmptyState({ drinkMode }: HomeEmptyStateProps) {
  const drink = getDrinkMode(drinkMode);
  return (
    <View style={styles.emptyContainer}>
      <Ionicons name={drink.icon} size={64} color={colors.textMuted} />
      <Text style={styles.emptyText}>
        {`No ${drinkWord(drink, 0)} logged yet!`}
      </Text>
      <Text style={styles.emptySubtext}>Time to start tracking?</Text>
    </View>
  );
}
