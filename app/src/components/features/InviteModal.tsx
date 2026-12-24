import React, { useMemo } from "react";
import {
  Alert,
  Modal,
  Pressable,
  Share,
  StyleSheet,
  Text,
  View,
} from "react-native";
import QRCode from "react-native-qrcode-svg";
import { colors, spacing, borderRadius, typography } from "@/lib/theme";
import { Ionicons } from "@expo/vector-icons";
import { Button } from "@/components/ui/Button";

interface InviteModalProps {
  visible: boolean;
  onClose: () => void;
  eventId: string;
  eventName: string;
}

export const InviteModal = ({
  visible,
  onClose,
  eventId,
  eventName,
}: InviteModalProps) => {
  const expire = useMemo(
    () => (visible ? new Date(Date.now() + 2 * 3600000).toISOString() : ""),
    [visible],
  );

  // Encodes the join data. In a real app, this would be a deep link.
  const joinData = useMemo(
    () =>
      JSON.stringify({
        type: "JOIN_EVENT",
        eventId,
        eventName,
        expire,
      }),
    [eventId, eventName, expire],
  );

  const handleShareInvite = async () => {
    try {
      await Share.share({
        message: `Join "${eventName}" on Stängelispass! Scan the QR code in the app to join this round.`,
      });
    } catch {
      Alert.alert(
        "Could not share",
        "Unable to open the share sheet. Please try again.",
      );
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
        <View style={styles.content}>
          <Pressable
            style={styles.closeButton}
            onPress={onClose}
            hitSlop={12}
            accessibilityRole="button"
            accessibilityLabel="Close invite modal"
          >
            <Ionicons name="close" size={24} color={colors.textSecondary} />
          </Pressable>

          <Text style={styles.title}>Invite a Friend</Text>
          <Text style={styles.subtitle}>
            Let them scan this to join "{eventName}"
          </Text>

          <View style={styles.qrContainer}>
            <QRCode
              value={joinData}
              size={200}
              color="#000000"
              backgroundColor="#FFFFFF"
            />
          </View>

          <Button
            title="Share Invite"
            icon="share-outline"
            variant="secondary"
            onPress={handleShareInvite}
            style={styles.shareButton}
            testID="invite.share"
          />

          <View style={styles.footer}>
            <Ionicons
              name="qr-code-outline"
              size={16}
              color={colors.success}
            />
            <Text style={styles.secureText}>Scan to Join This Round</Text>
          </View>
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.85)",
    justifyContent: "center",
    alignItems: "center",
  },
  content: {
    width: "85%",
    backgroundColor: colors.surface,
    borderRadius: borderRadius.xl,
    padding: spacing.xl,
    alignItems: "center",
    borderWidth: 1,
    borderColor: colors.surfaceLight,
  },
  closeButton: {
    position: "absolute",
    top: spacing.md,
    right: spacing.md,
  },
  title: {
    ...typography.title,
    color: colors.textPrimary,
    marginBottom: spacing.xs,
  },
  subtitle: {
    ...typography.body,
    color: colors.textSecondary,
    textAlign: "center",
    marginBottom: spacing.xl,
  },
  qrContainer: {
    padding: spacing.lg,
    backgroundColor: "#FFFFFF", // White BG for the QR to be scannable
    borderRadius: borderRadius.lg,
    marginBottom: spacing.lg,
  },
  shareButton: {
    width: "100%",
    marginBottom: spacing.md,
  },
  footer: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  secureText: {
    ...typography.caption,
    color: colors.textMuted,
  },
});
