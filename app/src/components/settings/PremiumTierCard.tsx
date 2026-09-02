import React from "react";
import { View, Text, StyleSheet } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { colors, spacing } from "@/lib/theme";
import { User } from "@/services/supabase";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";

interface PremiumTierCardProps {
  subscriptionTier?: User["subscription_tier"];
  lifetimePass?: boolean;
  freeCredits?: number;
  dayCredits?: number;
  weekendCredits?: number;
  /**
   * Whether the purchase call-to-actions are shown at all. Driven by the
   * `IAP_ENABLED` feature flag — in-app purchases are deferred to v1.1, so v1.0
   * must not render any "Buy" button.
   */
  purchasesEnabled?: boolean;
  onBuyDayPass: () => void;
  onBuyWeekendPass: () => void;
  onBuyLifetime: () => void;
}

export const PremiumTierCard: React.FC<PremiumTierCardProps> = ({
  subscriptionTier,
  lifetimePass,
  freeCredits = 0,
  dayCredits = 0,
  weekendCredits = 0,
  purchasesEnabled = false,
  onBuyDayPass,
  onBuyWeekendPass,
  onBuyLifetime,
}) => {
  const isLifetime = lifetimePass || subscriptionTier === "lifetime";
  const isCraft = subscriptionTier === "craft";
  const tierLabel = isLifetime
    ? "Supporter (Lifetime)"
    : isCraft
      ? "Craft (Premium)"
      : "Pilsner (Free)";
  const tierIcon = isLifetime ? "infinite" : isCraft ? "star" : "beer-outline";

  return (
    <Card style={styles.premiumCard}>
      <View style={styles.premiumHeader}>
        <View>
          <Text style={styles.premiumLabel}>Current Tier</Text>
          <Text style={styles.premiumTitle}>{tierLabel}</Text>
        </View>
        <Ionicons name={tierIcon as any} size={32} color={colors.primary} />
      </View>

      {/*
        Ohne aktive Käufe (IAP kommt erst in v1.1) gäbe es keinen Weg, Day- oder
        Weekend-Pässe zu erwerben. Zähler für nicht erwerbbare Pässe lesen sich
        für einen Reviewer wie ein halbfertiges Feature (Guideline 2.1), deshalb
        werden sie ausgeblendet und der einzige echte Weg wird benannt.
      */}
      <View style={styles.creditRow}>
        <View style={styles.creditItem}>
          <Text style={styles.creditLabel}>Free Events</Text>
          <Text style={styles.creditValue}>{freeCredits}</Text>
        </View>
        {purchasesEnabled && (
          <>
            <View style={styles.creditItem}>
              <Text style={styles.creditLabel}>Day Passes</Text>
              <Text style={styles.creditValue}>{dayCredits}</Text>
            </View>
            <View style={styles.creditItem}>
              <Text style={styles.creditLabel}>Weekend Passes</Text>
              <Text style={styles.creditValue}>{weekendCredits}</Text>
            </View>
          </>
        )}
      </View>

      {!purchasesEnabled && !isLifetime && (
        <Text style={styles.passHint}>
          Event passes are unlocked with a promo code — see Promo Codes below.
        </Text>
      )}

      {purchasesEnabled && !isLifetime && (
        <>
          <Button
            title="Buy Single Event (CHF 10)"
            onPress={onBuyDayPass}
            style={styles.upgradeButton}
          />
          <Button
            title="Buy Weekend Unlimited (CHF 15)"
            onPress={onBuyWeekendPass}
            variant="ghost"
            style={styles.supporterButton}
          />
          <Button
            title="Become a Supporter (CHF 100)"
            variant="ghost"
            onPress={onBuyLifetime}
            style={styles.supporterButton}
          />
        </>
      )}
    </Card>
  );
};

const styles = StyleSheet.create({
  passHint: {
    fontSize: 13,
    color: colors.textMuted,
    textAlign: "center",
    marginTop: spacing.sm,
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
});
