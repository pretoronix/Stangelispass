import React from "react";
import {
  View,
  Text,
  StyleSheet,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import { colors, MAX_FONT_SCALE, spacing, typography } from "@/lib/theme";

interface ResponsibleDrinkingNoticeProps {
  style?: StyleProp<ViewStyle>;
  compact?: boolean;
}

/**
 * Dauerhafter Hinweis auf verantwortungsvollen Konsum (Audit-Befund 4.4).
 *
 * Die App belohnt Menge (Leaderboards, Achievements), aber kein Tempo (ADR 0010). Apple
 * reagiert darauf empfindlich; ein sichtbarer, unaufdringlicher Hinweis in den
 * zentralen Screens entschärft das spürbar und kostet nichts.
 */
export const ResponsibleDrinkingNotice: React.FC<
  ResponsibleDrinkingNoticeProps
> = ({ style, compact = false }) => {
  return (
    <View
      style={[styles.container, compact && styles.compact, style]}
      accessibilityRole="text"
    >
      <MaterialCommunityIcons
        name="information-outline"
        size={14}
        color={colors.textMuted}
      />
      <Text
        style={styles.text}
        maxFontSizeMultiplier={compact ? MAX_FONT_SCALE : undefined}
      >
        {compact
          ? "Drink responsibly. Never drive after drinking."
          : "Drink responsibly. Know your limit, look after each other, and never drive after drinking."}
      </Text>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.xs,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  compact: {
    paddingVertical: spacing.xs,
  },
  text: {
    ...typography.caption,
    color: colors.textMuted,
    textAlign: "center",
    flexShrink: 1,
  },
});
