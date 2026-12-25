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
import { borderRadius, colors, spacing } from "@/lib/theme";
import { Button } from "@/components/ui/Button";
import { LEGAL_URLS, type LegalDocument } from "@/config/legal";
import { isCustomCodeRedemptionEnabled } from "@/config/payments";
import { getNoEventCreditsMessage, type IapProductKey } from "@/services/iap";
import { reportError } from "@/utils/logger";
import type { RoundPassStatus } from "@/utils/startRound";

export interface RoundPassPurchaseOptions {
  purchasesAvailable: boolean;
  eventPassPrice: string | null;
  lifetimePrice: string | null;
  productsLoading: boolean;
  purchasing: IapProductKey | null;
  restoring: boolean;
  onBuyEventPassAndStart: () => void;
  onBuyLifetimeAndStart: () => void;
  onRestorePurchases: () => void;
  onRetryProducts?: () => void;
  onOpenPromoSettings?: () => void;
}

interface RoundPassSectionProps {
  status: RoundPassStatus;
  durationLabel: string;
  accentColor: string;
  busy?: boolean;
  purchase?: RoundPassPurchaseOptions;
}

const getStatusSummary = (
  status: RoundPassStatus,
  durationLabel: string,
): { icon: keyof typeof Ionicons.glyphMap; text: string } => {
  switch (status.kind) {
    case "new_user":
      return {
        icon: "sparkles-outline",
        text: `First round is free · ${durationLabel}`,
      };
    case "lifetime":
      return {
        icon: "infinite",
        text: `Lifetime Pass active · ${durationLabel}`,
      };
    case "free":
      return {
        icon: "sparkles-outline",
        text:
          status.count === 1
            ? `1 free round available · ${durationLabel}`
            : `${status.count} free rounds available · ${durationLabel}`,
      };
    case "paid":
      return {
        icon: "ticket-outline",
        text:
          status.count === 1
            ? `1 event pass available · ${durationLabel} · uses 1 pass`
            : `${status.count} event passes available · ${durationLabel} · uses 1 pass`,
      };
    default:
      return {
        icon: "ticket-outline",
        text: `Unlimited features for this event · ${durationLabel} · uses 1 event pass`,
      };
  }
};

export function RoundPassSection({
  status,
  durationLabel,
  accentColor,
  busy = false,
  purchase,
}: RoundPassSectionProps) {
  const openLegal = async (doc: LegalDocument) => {
    const url = LEGAL_URLS[doc];
    try {
      await Linking.openURL(url);
    } catch (e) {
      reportError(e as Error, {
        scope: "round_pass_section",
        action: "open_legal_url",
        metadata: { url },
      });
      Alert.alert(
        "Unable to open link",
        "Please check your connection and try again.",
      );
    }
  };

  if (status.kind !== "needs_pass") {
    const summary = getStatusSummary(status, durationLabel);
    return (
      <View testID="start_round.pass_status" style={styles.statusRow}>
        <Ionicons name={summary.icon} size={16} color={accentColor} />
        <Text style={styles.statusText}>{summary.text}</Text>
      </View>
    );
  }

  const purchasesAvailable = purchase?.purchasesAvailable ?? false;
  const productsLoading = purchase?.productsLoading ?? false;
  const eventPassPrice = purchase?.eventPassPrice ?? null;
  const lifetimePrice = purchase?.lifetimePrice ?? null;
  const purchasing = purchase?.purchasing ?? null;
  const restoring = purchase?.restoring ?? false;
  const isActionBusy = busy || purchasing !== null || restoring;
  const noProducts =
    purchasesAvailable && !productsLoading && !eventPassPrice && !lifetimePrice;

  return (
    <View
      testID="start_round.paywall"
      style={[styles.paywallCard, { borderColor: `${accentColor}55` }]}
    >
      <View style={styles.paywallHeader}>
        <Ionicons name="ticket-outline" size={18} color={accentColor} />
        <Text style={styles.paywallTitle}>Event Pass Required</Text>
      </View>
      <Text style={styles.paywallSubtitle}>
        {purchasesAvailable
          ? `1 pass starts this round (${durationLabel}). Passes never expire.`
          : getNoEventCreditsMessage(false)}
      </Text>

      {purchasesAvailable && productsLoading && (
        <View style={styles.loaderRow}>
          <ActivityIndicator color={accentColor} size="small" />
          <Text style={styles.loaderText}>Loading App Store prices...</Text>
        </View>
      )}

      {noProducts && (
        <View style={styles.retryBox}>
          <Text style={styles.unavailableText}>
            Purchases are currently unavailable. Please try again later.
          </Text>
          {purchase?.onRetryProducts && (
            <Button
              title="Retry"
              variant="secondary"
              onPress={purchase.onRetryProducts}
              disabled={isActionBusy}
              testID="start_round.retry_products"
              style={styles.secondaryButton}
            />
          )}
        </View>
      )}

      {purchasesAvailable && !!eventPassPrice && purchase && (
        <Button
          title={
            purchasing === "eventPass1"
              ? "Purchasing..."
              : `Buy Event Pass (${eventPassPrice}) & Start`
          }
          testID="start_round.buy_event_pass"
          onPress={purchase.onBuyEventPassAndStart}
          disabled={isActionBusy}
          style={[styles.primaryBuyButton, { backgroundColor: accentColor }]}
        />
      )}

      {purchasesAvailable && !!lifetimePrice && purchase && (
        <Button
          title={
            purchasing === "lifetime"
              ? "Purchasing..."
              : `Buy Lifetime Pass (${lifetimePrice}) & Start`
          }
          testID="start_round.buy_lifetime_pass"
          variant="ghost"
          onPress={purchase.onBuyLifetimeAndStart}
          disabled={isActionBusy}
          style={styles.secondaryButton}
        />
      )}

      {purchasesAvailable && purchase && (
        <Button
          title={restoring ? "Restoring..." : "Restore Purchases"}
          testID="start_round.restore_purchases"
          variant="ghost"
          onPress={purchase.onRestorePurchases}
          disabled={isActionBusy}
          style={styles.secondaryButton}
        />
      )}

      {!purchasesAvailable &&
        isCustomCodeRedemptionEnabled() &&
        purchase?.onOpenPromoSettings && (
          <Button
            title="Redeem Promo Code"
            testID="start_round.redeem_promo"
            variant="secondary"
            onPress={purchase.onOpenPromoSettings}
            disabled={isActionBusy}
            style={styles.secondaryButton}
          />
        )}

      {purchasesAvailable && (
        <View style={styles.legalRow}>
          <Pressable
            onPress={() => openLegal("terms")}
            hitSlop={10}
            accessibilityRole="link"
            accessibilityLabel="Open Terms of Use"
            testID="start_round.paywall_terms_link"
          >
            <Text style={styles.legalLink}>Terms of Use</Text>
          </Pressable>
          <Text style={styles.legalSeparator}>·</Text>
          <Pressable
            onPress={() => openLegal("privacy")}
            hitSlop={10}
            accessibilityRole="link"
            accessibilityLabel="Open Privacy Policy"
            testID="start_round.paywall_privacy_link"
          >
            <Text style={styles.legalLink}>Privacy Policy</Text>
          </Pressable>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  statusRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs,
    backgroundColor: colors.surfaceLight,
    borderRadius: borderRadius.md,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.sm,
    marginBottom: spacing.md,
  },
  statusText: {
    flex: 1,
    fontSize: 13,
    color: colors.textSecondary,
    lineHeight: 18,
  },
  paywallCard: {
    backgroundColor: colors.surfaceLight,
    borderRadius: borderRadius.md,
    borderWidth: 1,
    padding: spacing.md,
    marginBottom: spacing.md,
    gap: spacing.xs,
  },
  paywallHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs,
  },
  paywallTitle: {
    fontSize: 15,
    fontWeight: "700",
    color: colors.textPrimary,
  },
  paywallSubtitle: {
    fontSize: 13,
    color: colors.textSecondary,
    marginBottom: spacing.xs,
    lineHeight: 18,
  },
  loaderRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.xs,
    paddingVertical: spacing.sm,
  },
  loaderText: {
    fontSize: 13,
    color: colors.textMuted,
  },
  retryBox: {
    alignItems: "center",
    gap: spacing.xs,
    marginBottom: spacing.xs,
  },
  unavailableText: {
    fontSize: 13,
    color: colors.textMuted,
    textAlign: "center",
  },
  primaryBuyButton: {
    height: 44,
  },
  secondaryButton: {
    height: 40,
  },
  legalRow: {
    flexDirection: "row",
    justifyContent: "center",
    alignItems: "center",
    gap: spacing.xs,
    marginTop: spacing.xs,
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
