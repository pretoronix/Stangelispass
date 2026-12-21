import React from "react";
import {
  View,
  Text,
  StyleSheet,
  Modal,
  Pressable,
  Dimensions,
  Share,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { colors, spacing, typography } from "@/lib/theme";
import { Button } from "@/components/ui/Button";
import * as Haptics from "expo-haptics";
import { reportError } from "@/utils/logger";

const { width } = Dimensions.get("window");

interface MVPModalProps {
  visible: boolean;
  onClose: () => void;
  /** Optional Bachelor Party / VIP Spotlight recap details (Guideline 1.4.3 safe). */
  eventName?: string;
  vipName?: string | null;
  vipTitle?: string | null;
  featuredQuote?: string | null;
}

/**
 * End-of-round recap. Intentionally does not crown the person who drank the
 * most or show beer counts (App Store Guideline 1.4.3).
 * When a VIP Spotlight is set, switches to the Bachelor Party / VIP Recap template.
 */
export function MVPModal({
  visible,
  onClose,
  eventName,
  vipName,
  vipTitle,
  featuredQuote,
}: MVPModalProps) {
  const isVipRecap = !!vipName;
  const resolvedTitle = vipTitle || "Groom";

  const handleShare = async () => {
    Haptics.selectionAsync().catch(() => null);
    try {
      const message = isVipRecap
        ? [
            `👑 ${eventName || "Bachelor Party"} — celebrating ${resolvedTitle} ${vipName}!`,
            featuredQuote ? `“${featuredQuote}”` : null,
            "Thanks for an unforgettable night. Get home safe! #Stängelispass",
          ]
            .filter(Boolean)
            .join("\n")
        : "🍻 We just wrapped up a round on Stängelispass. Cheers, and get home safe! #Stängelispass";

      const result = await Share.share({ message });
      if (result.action === Share.sharedAction) {
        onClose();
      }
    } catch (error) {
      reportError(error as Error, {
        scope: "MVPModal",
        action: "replace_console",
      });
    }
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
    >
      <View style={styles.overlay}>
        <View style={styles.container}>
          <View style={styles.card}>
            <View style={styles.iconContainer}>
              {isVipRecap ? (
                <Text style={styles.crownIcon}>👑</Text>
              ) : (
                <Ionicons name="beer-outline" size={72} color={colors.primary} />
              )}
            </View>

            <Text style={styles.label}>
              {isVipRecap
                ? `${resolvedTitle.toUpperCase()} RECAP`
                : "ROUND CLOSED"}
            </Text>

            <Text style={styles.headline}>
              {isVipRecap
                ? `Cheers to ${vipName}!`
                : "Thanks for keeping the tab!"}
            </Text>

            {isVipRecap && !!featuredQuote && (
              <Text style={styles.quoteText}>“{featuredQuote}”</Text>
            )}

            <Text style={styles.congratsText}>
              Get home safe. Never drive after drinking.
            </Text>
          </View>

          <View style={styles.actions}>
            <Button
              title="Share & Close"
              onPress={handleShare}
              variant="primary"
            />
            <Pressable onPress={onClose} style={styles.closeLink}>
              <Text style={styles.closeText}>Close</Text>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.85)",
    justifyContent: "center",
    alignItems: "center",
  },
  container: {
    width: width * 0.85,
    alignItems: "center",
  },
  card: {
    width: "100%",
    backgroundColor: colors.surface,
    borderRadius: 30,
    padding: spacing.xl,
    alignItems: "center",
    borderWidth: 2,
    borderColor: colors.primary,
    overflow: "hidden",
  },
  iconContainer: {
    marginBottom: spacing.md,
  },
  crownIcon: {
    fontSize: 64,
  },
  quoteText: {
    ...typography.body,
    color: colors.textSecondary,
    textAlign: "center",
    fontStyle: "italic",
    marginTop: spacing.md,
  },
  label: {
    ...typography.caption,
    color: colors.primary,
    fontWeight: "900",
    letterSpacing: 2,
    marginBottom: spacing.lg,
  },
  headline: {
    ...typography.title,
    color: colors.textPrimary,
    fontWeight: "800",
    textAlign: "center",
  },
  congratsText: {
    ...typography.body,
    color: colors.textMuted,
    textAlign: "center",
    marginTop: spacing.xl,
    fontStyle: "italic",
  },
  actions: {
    width: "100%",
    marginTop: spacing.xl,
    gap: spacing.md,
  },
  closeLink: {
    alignItems: "center",
    padding: spacing.sm,
  },
  closeText: {
    ...typography.callout,
    color: colors.textMuted,
  },
});
