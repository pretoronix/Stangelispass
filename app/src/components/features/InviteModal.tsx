import React, { useMemo, useRef, useState } from "react";
import {
  Alert,
  Modal,
  Platform,
  Pressable,
  Share,
  StyleSheet,
  Text,
  View,
} from "react-native";
import QRCode from "react-native-qrcode-svg";
import * as Sharing from "expo-sharing";
import { format } from "date-fns";
import { colors, spacing, borderRadius, typography } from "@/lib/theme";
import { Ionicons } from "@expo/vector-icons";
import { Button } from "@/components/ui/Button";
import { captureView } from "@/utils/shareImage";
import { cleanupSharedFile } from "@/utils/add/addHelpers";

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

  const qrViewRef = useRef<View | null>(null);
  const sharingRef = useRef(false);
  const [sharing, setSharing] = useState(false);

  const handleShareInvite = async () => {
    if (sharingRef.current) return;
    sharingRef.current = true;
    setSharing(true);
    let fileUri: string | null = null;
    try {
      if (Platform.OS !== "web") {
        fileUri = await captureView(qrViewRef, { format: "png", quality: 1 });
      }
      if (fileUri && (await Sharing.isAvailableAsync())) {
        await Sharing.shareAsync(fileUri);
      } else {
        await Share.share({
          message: `Join "${eventName}" on Stängelispass! Scan the QR code in the app to join this round.`,
        });
      }
    } catch {
      Alert.alert(
        "Could not share",
        "Unable to open the share sheet. Please try again.",
      );
    } finally {
      cleanupSharedFile(fileUri);
      sharingRef.current = false;
      setSharing(false);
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

          <View
            ref={qrViewRef}
            collapsable={false}
            style={styles.qrContainer}
            testID="invite.qr_image"
          >
            <QRCode
              value={joinData}
              size={200}
              color="#000000"
              backgroundColor="#FFFFFF"
            />
            {/* Part of the shared image, which has to explain itself. */}
            <Text style={styles.qrCaption}>
              {`${eventName}\nScan in the Stängelispass app`}
              {!!expire && ` until ${format(new Date(expire), "HH:mm")}`}
            </Text>
          </View>

          <Button
            title="Share Invite"
            icon="share-outline"
            variant="secondary"
            onPress={handleShareInvite}
            disabled={sharing}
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
  qrCaption: {
    ...typography.caption,
    color: "#000000",
    textAlign: "center",
    marginTop: spacing.md,
    maxWidth: 200,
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
