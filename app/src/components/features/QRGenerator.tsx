import React from "react";
import { View, StyleSheet, Text } from "react-native";
import QRCode from "react-native-qrcode-svg";
import { colors, spacing, borderRadius, typography } from "@/lib/theme";
import { QR_ACTIONS, QR_PAYLOAD_VERSION } from "@/constants/qr";
import { drinkWord, getDrinkMode } from "@/utils/eventPresets";

interface QRGeneratorProps {
  userId: string;
  userName: string;
  eventName?: string;
  participantName?: string;
  eventId?: string;
  stampId?: string;
  mode?: "stamp" | "log" | "participant_log";
  /** Drink of the round; beer when missing. */
  drinkMode?: string | null;
  onQrRef?: (ref: any) => void;
}

export const QRGenerator: React.FC<QRGeneratorProps> = ({
  userId,
  userName,
  eventName,
  participantName,
  eventId,
  stampId,
  mode = "stamp",
  drinkMode,
  onQrRef,
}) => {
  const payloadObject =
    mode === "participant_log"
      ? {
          type: QR_ACTIONS.PARTICIPANT_LOG,
          eventId: eventId || "",
          userId,
          v: QR_PAYLOAD_VERSION,
        }
      : mode === "log"
        ? {
            type: QR_ACTIONS.STAMP_BEER,
            userId,
            eventId: eventId || "",
            v: QR_PAYLOAD_VERSION,
          }
        : stampId
          ? { type: QR_ACTIONS.STAMP_BEER, stampId, v: QR_PAYLOAD_VERSION }
          : {
              type: QR_ACTIONS.STAMP_BEER,
              userId,
              eventId: eventId || "",
              v: QR_PAYLOAD_VERSION,
            };

  const payload = JSON.stringify(payloadObject);

  const displayName = participantName || userName;
  const displayEventName = eventName || "";
  const word = drinkWord(getDrinkMode(drinkMode));
  const labelText =
    mode === "participant_log"
      ? `${displayName} — ${displayEventName}`
      : mode === "log"
        ? `Log +1 ${word} for ${userName}`
        : `Stamp +1 ${word} for ${userName}`;
  const hintText =
    mode === "participant_log"
      ? `Organizer scans to log a ${word}`
      : mode === "log"
        ? `Admin scans to log a ${word}`
        : `Show this to the participant to claim one ${word}`;

  return (
    <View style={styles.container}>
      <Text style={styles.label}>{labelText}</Text>
      <View style={styles.qrWrapper}>
        <QRCode
          value={payload}
          size={200}
          color="#000000"
          backgroundColor="#FFFFFF"
          quietZone={8}
          getRef={onQrRef}
        />
      </View>
      <Text style={styles.hint}>{hintText}</Text>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    alignItems: "center",
    padding: spacing.xl,
    backgroundColor: colors.surface,
    borderRadius: borderRadius.lg,
  },
  label: {
    ...typography.headline,
    marginBottom: spacing.lg,
    textAlign: "center",
  },
  qrWrapper: {
    padding: spacing.md,
    backgroundColor: "#FFFFFF", // High contrast for scanner
    borderRadius: borderRadius.md,
  },
  hint: {
    ...typography.caption,
    color: colors.textMuted,
    marginTop: spacing.lg,
  },
});
