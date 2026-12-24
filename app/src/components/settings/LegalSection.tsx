import React, { useCallback } from "react";
import {
  Alert,
  View,
  Text,
  StyleSheet,
  Pressable,
  Linking,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { colors, spacing } from "@/lib/theme";
import { Card } from "@/components/ui/Card";
import { LEGAL_URLS, type LegalDocument } from "@/config/legal";
import { reportError } from "@/utils/logger";

const ENTRIES: {
  key: LegalDocument;
  title: string;
  icon: keyof typeof Ionicons.glyphMap;
}[] = [
  { key: "privacy", title: "Privacy Policy", icon: "lock-closed-outline" },
  { key: "terms", title: "Terms of Use", icon: "document-text-outline" },
  { key: "imprint", title: "Imprint", icon: "business-outline" },
  { key: "support", title: "Support", icon: "help-circle-outline" },
];

/**
 * In-App-Links auf die Rechtstexte (Audit-Befund 5.5). Die Datenschutzerklärung
 * behauptet, sie sei in der App verlinkt — bis hierher stimmte das nicht.
 */
export const LegalSection: React.FC = () => {
  const open = useCallback(async (key: LegalDocument) => {
    const url = LEGAL_URLS[key];
    try {
      await Linking.openURL(url);
    } catch (e) {
      reportError(e as Error, {
        scope: "legal",
        action: "open_url",
        metadata: { url },
      });
      Alert.alert(
        "Unable to open link",
        "Please check your connection and try again.",
      );
    }
  }, []);

  return (
    <Card>
      {ENTRIES.map((entry, index) => (
        <Pressable
          key={entry.key}
          onPress={() => open(entry.key)}
          style={[styles.row, index === ENTRIES.length - 1 && styles.lastRow]}
          testID={`legal-link-${entry.key}`}
          accessibilityRole="link"
          accessibilityLabel={`Open ${entry.title}`}
        >
          <View style={styles.rowLeft}>
            <Ionicons name={entry.icon} size={18} color={colors.textSecondary} />
            <Text style={styles.rowTitle}>{entry.title}</Text>
          </View>
          <Ionicons name="open-outline" size={16} color={colors.textMuted} />
        </Pressable>
      ))}
    </Card>
  );
};

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: colors.surfaceLight,
  },
  lastRow: {
    borderBottomWidth: 0,
  },
  rowLeft: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
  },
  rowTitle: {
    fontSize: 16,
    fontWeight: "600",
    color: colors.textPrimary,
  },
});
