import React from "react";
import { View, Text, StyleSheet } from "react-native";
import { colors, MAX_FONT_SCALE, spacing, typography } from "@/lib/theme";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Avatar } from "@/components/ui/Avatar";
import { labels } from "@/ui/labels";
import { drinkWord, getDrinkMode } from "@/utils/eventPresets";
import type { User } from "@/services/supabase";

interface SelectedUserCardProps {
  user: User;
  loading: boolean;
  canIssueStamps: boolean;
  hasActiveEvent: boolean;
  showParticipantQr: boolean;
  /** Drink of the active round; beer when missing. */
  drinkMode?: string | null;
  onAddBeer: () => void;
  onStampQr: () => void;
  onUserQr: () => void;
  onParticipantQr: () => void;
}

export function SelectedUserCard({
  user,
  loading,
  canIssueStamps,
  hasActiveEvent,
  showParticipantQr,
  drinkMode,
  onAddBeer,
  onStampQr,
  onUserQr,
  onParticipantQr,
}: SelectedUserCardProps) {
  const drink = getDrinkMode(drinkMode);
  const word = drinkWord(drink);

  return (
    <Card style={styles.selectedCard}>
      <View style={styles.cardHeader}>
        <Avatar name={user.name} size={60} />
        <View style={styles.cardInfo}>
          <Text style={styles.cardTitle} maxFontSizeMultiplier={MAX_FONT_SCALE}>
            {user.name}
          </Text>
          <Text
            style={styles.cardSubtitle}
            maxFontSizeMultiplier={MAX_FONT_SCALE}
          >
            {`Ready for a ${word}?`}
          </Text>
        </View>
      </View>
      <View style={styles.buttonContainer}>
        <Button
          title={`Add 1 ${drink.singular}`}
          icon={drink.filledIcon}
          variant="primary"
          onPress={onAddBeer}
          testID={labels.add.addBeer.testID}
          accessibilityLabel={`Add ${word}`}
          disabled={loading}
          style={styles.actionButton}
          maxFontSizeMultiplier={MAX_FONT_SCALE}
        />
        <Button
          title="Stamp QR (+1)"
          icon="qr-code"
          variant="ghost"
          testID={labels.add.stampQr.testID}
          accessibilityLabel={labels.add.stampQr.accessibilityLabel}
          onPress={onStampQr}
          disabled={!canIssueStamps}
          style={styles.actionButton}
          maxFontSizeMultiplier={MAX_FONT_SCALE}
        />
        <Button
          title="User QR (Admin Log)"
          icon="qr-code"
          variant="secondary"
          testID={labels.add.userQr.testID}
          accessibilityLabel={labels.add.userQr.accessibilityLabel}
          onPress={onUserQr}
          disabled={!hasActiveEvent}
          style={styles.actionButton}
          maxFontSizeMultiplier={MAX_FONT_SCALE}
        />
        {showParticipantQr && (
          <Button
            title="Participant QR"
            icon="qr-code"
            variant="ghost"
            testID={labels.add.participantQr.testID}
            accessibilityLabel={labels.add.participantQr.accessibilityLabel}
            onPress={onParticipantQr}
            style={styles.actionButton}
            maxFontSizeMultiplier={MAX_FONT_SCALE}
          />
        )}
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  selectedCard: {
    marginTop: spacing.sm,
    padding: spacing.lg,
    elevation: 10,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 5 },
    shadowOpacity: 0.3,
    shadowRadius: 10,
  },
  cardHeader: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: spacing.lg,
  },
  cardInfo: {
    flex: 1,
    marginLeft: spacing.md,
  },
  cardTitle: {
    ...typography.title,
    color: colors.textPrimary,
  },
  cardSubtitle: {
    ...typography.body,
    color: colors.textMuted,
  },
  buttonContainer: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.sm,
  },
  actionButton: {
    flexGrow: 1,
    flexBasis: "48%",
    // Two in a row are narrow: the full padding breaks "Participant" in two.
    paddingHorizontal: spacing.sm,
  },
});
