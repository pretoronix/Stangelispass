import React from "react";
import {
  ActivityIndicator,
  Alert,
  Linking,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { colors, spacing } from "@/lib/theme";
import { LEGAL_URLS, type LegalDocument } from "@/config/legal";
import { User } from "@/services/supabase";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { reportError } from "@/utils/logger";

interface PremiumTierCardProps {
  subscriptionTier?: User["subscription_tier"];
  lifetimePass?: boolean;
  freeCredits?: number;
  dayCredits?: number;
  weekendCredits?: number;
  /**
   * Whether in-app purchases are possible on this device (iOS build with
   * StoreKit). Web/Android show the balance without purchase buttons.
   */
  purchasesEnabled?: boolean;
  /** Localized StoreKit prices. `null` = product not available, no button. */
  eventPassPrice?: string | null;
  lifetimePrice?: string | null;
  productsLoading?: boolean;
  purchasing?: "eventPass1" | "lifetime" | null;
  restoring?: boolean;
  onBuyEventPass: () => void;
  onBuyLifetime: () => void;
  onRestorePurchases: () => void;
  onRetryProducts?: () => void;
}

export const PremiumTierCard: React.FC<PremiumTierCardProps> = ({
  subscriptionTier,
  lifetimePass,
  freeCredits = 0,
  dayCredits = 0,
  weekendCredits = 0,
  purchasesEnabled = false,
  eventPassPrice = null,
  lifetimePrice = null,
  productsLoading = false,
  purchasing = null,
  restoring = false,
  onBuyEventPass,
  onBuyLifetime,
  onRestorePurchases,
  onRetryProducts,
}) => {
  const isLifetime = lifetimePass || subscriptionTier === "lifetime";
  const isCraft = subscriptionTier === "craft";
  const tierLabel = isLifetime
    ? "Lifetime Pass"
    : isCraft
      ? "Craft (Premium)"
      : "Pilsner (Free)";
  const tierIcon = isLifetime ? "infinite" : isCraft ? "star" : "beer-outline";
  // Paid passes can be spent on any day (day and weekend balances are pooled).
  const eventPasses = dayCredits + weekendCredits;
  const busy = purchasing !== null || restoring;
  const noProducts = !productsLoading && !eventPassPrice && !lifetimePrice;

  const openLegal = async (doc: LegalDocument) => {
    const url = LEGAL_URLS[doc];
    try {
      await Linking.openURL(url);
    } catch (e) {
      reportError(e as Error, {
        scope: "premium_tier_card",
        action: "open_legal_url",
        metadata: { url },
      });
      Alert.alert(
        "Unable to open link",
        "Please check your connection and try again.",
      );
    }
  };

  return (
    <Card style={styles.premiumCard}>
      <View style={styles.premiumHeader}>
        <View>
          <Text style={styles.premiumLabel}>Current Tier</Text>
          <Text style={styles.premiumTitle}>{tierLabel}</Text>
        </View>
        <Ionicons name={tierIcon as any} size={32} color={colors.primary} />
      </View>

      <View style={styles.creditRow}>
        <View style={styles.creditItem}>
          <Text style={styles.creditLabel}>Free Events</Text>
          <Text style={styles.creditValue}>{freeCredits}</Text>
        </View>
        <View style={styles.creditItem}>
          <Text style={styles.creditLabel}>Event Passes</Text>
          <Text style={styles.creditValue}>{eventPasses}</Text>
        </View>
      </View>

      {!isLifetime && (
        <Text style={styles.passHint}>
          {purchasesEnabled
            ? "One event pass starts one round. Passes never expire."
            : "Event passes can be bought in the iOS app."}
        </Text>
      )}

      {purchasesEnabled && !isLifetime && productsLoading && (
        <ActivityIndicator color={colors.primary} style={styles.loader} />
      )}

      {purchasesEnabled && !isLifetime && noProducts && (
        <View style={styles.retryBox}>
          <Text style={styles.passHint}>
            Purchases are currently unavailable. Please try again later.
          </Text>
          {onRetryProducts && (
            <Button
              title="Retry"
              variant="secondary"
              onPress={onRetryProducts}
              style={styles.retryButton}
              testID="settings.retry_products"
            />
          )}
        </View>
      )}

      {purchasesEnabled && !isLifetime && !!eventPassPrice && (
        <Button
          title={
            purchasing === "eventPass1"
              ? "Purchasing..."
              : `Buy Event Pass (${eventPassPrice})`
          }
          testID="settings.buy_event_pass"
          onPress={onBuyEventPass}
          disabled={busy}
          style={styles.upgradeButton}
        />
      )}
      {purchasesEnabled && !isLifetime && !!lifetimePrice && (
        <Button
          title={
            purchasing === "lifetime"
              ? "Purchasing..."
              : `Buy Lifetime Pass (${lifetimePrice})`
          }
          testID="settings.buy_lifetime_pass"
          variant="ghost"
          onPress={onBuyLifetime}
          disabled={busy}
          style={styles.supporterButton}
        />
      )}
      {purchasesEnabled && (
        <Button
          title={restoring ? "Restoring..." : "Restore Purchases"}
          testID="settings.restore_purchases"
          variant="ghost"
          onPress={onRestorePurchases}
          disabled={busy}
          style={styles.supporterButton}
        />
      )}

      {purchasesEnabled && (
        <View style={styles.legalRow}>
          <Pressable
            onPress={() => openLegal("terms")}
            hitSlop={10}
            accessibilityRole="link"
            accessibilityLabel="Open Terms of Use"
            testID="settings.paywall_terms_link"
          >
            <Text style={styles.legalLink}>Terms of Use</Text>
          </Pressable>
          <Text style={styles.legalSeparator}>·</Text>
          <Pressable
            onPress={() => openLegal("privacy")}
            hitSlop={10}
            accessibilityRole="link"
            accessibilityLabel="Open Privacy Policy"
            testID="settings.paywall_privacy_link"
          >
            <Text style={styles.legalLink}>Privacy Policy</Text>
          </Pressable>
        </View>
      )}
    </Card>
  );
};

const styles = StyleSheet.create({
  loader: {
    marginBottom: spacing.sm,
  },
  passHint: {
    fontSize: 13,
    color: colors.textMuted,
    textAlign: "center",
    marginBottom: spacing.sm,
  },
  retryBox: {
    alignItems: "center",
    marginBottom: spacing.sm,
  },
  retryButton: {
    minWidth: 120,
  },
  premiumCard: {
    marginBottom: spacing.lg,
    borderWidth: 1,
    borderColor: colors.primary + "40",
  },
  premiumHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: spacing.md,
  },
  creditRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginBottom: spacing.md,
    paddingVertical: spacing.sm,
    borderTopWidth: 1,
    borderBottomWidth: 1,
    borderColor: colors.surfaceLight,
  },
  creditItem: {
    alignItems: "center",
    flex: 1,
  },
  creditLabel: {
    fontSize: 12,
    color: colors.textMuted,
    textTransform: "uppercase",
    letterSpacing: 0.8,
  },
  creditValue: {
    fontSize: 16,
    color: colors.textPrimary,
    fontWeight: "700",
    marginTop: 4,
  },
  premiumLabel: {
    fontSize: 13,
    color: colors.textMuted,
    textTransform: "uppercase",
    letterSpacing: 1,
  },
  premiumTitle: {
    fontSize: 18,
    color: colors.primary,
    fontWeight: "bold",
    marginTop: 2,
  },
  upgradeButton: {
    height: 44,
  },
  supporterButton: {
    height: 44,
    marginTop: spacing.sm,
  },
  legalRow: {
    flexDirection: "row",
    justifyContent: "center",
    alignItems: "center",
    gap: spacing.xs,
    marginTop: spacing.sm,
  },
  legalLink: {
    fontSize: 12,
    color: colors.textMuted,
    textDecorationLine: "underline",
  },
  legalSeparator: {
    fontSize: 12,
    color: colors.textMuted,
  },
});
