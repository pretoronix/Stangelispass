import React, { useEffect, useState } from "react";
import {
  Alert,
  Linking,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { colors, spacing, typography } from "@/lib/theme";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { KeyboardOverlay } from "@/components/ui/KeyboardOverlay";
import {
  MAX_MEETING_POINT_LENGTH,
  MAX_MEETING_POINT_NOTE_LENGTH,
  buildMapsSearchUrl,
  setEventMeetingPoint,
} from "@/services/groupSafety";

export interface MeetingPointCardProps {
  eventId: string;
  currentUserId?: string | null;
  canManageEvent: boolean;
  meetingPoint?: string | null;
  meetingPointNote?: string | null;
  meetingPointUpdatedAt?: string | null;
  accentColor?: string;
  onMeetingPointUpdated?: () => void;
}

function formatUpdatedTime(iso?: string | null): string | null {
  if (!iso) return null;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  const hours = String(date.getHours()).padStart(2, "0");
  const minutes = String(date.getMinutes()).padStart(2, "0");
  return `${hours}:${minutes}`;
}

export function MeetingPointCard({
  eventId,
  currentUserId,
  canManageEvent,
  meetingPoint,
  meetingPointNote,
  meetingPointUpdatedAt,
  accentColor,
  onMeetingPointUpdated,
}: MeetingPointCardProps) {
  const resolvedAccent = accentColor || colors.primary;
  const trimmedPoint = meetingPoint?.trim() || "";
  const trimmedNote = meetingPointNote?.trim() || "";
  const updatedTime = formatUpdatedTime(meetingPointUpdatedAt);

  const [modalVisible, setModalVisible] = useState(false);
  const [draftLocation, setDraftLocation] = useState(trimmedPoint);
  const [draftNote, setDraftNote] = useState(trimmedNote);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!modalVisible) {
      setDraftLocation(trimmedPoint);
      setDraftNote(trimmedNote);
    }
  }, [trimmedPoint, trimmedNote, modalVisible]);

  if (!trimmedPoint && !canManageEvent) {
    return null;
  }

  const openModal = () => {
    setDraftLocation(trimmedPoint);
    setDraftNote(trimmedNote);
    setModalVisible(true);
  };

  const closeModal = () => {
    if (saving) return;
    setModalVisible(false);
  };

  const handleOpenMaps = () => {
    if (!trimmedPoint) return;
    const url = buildMapsSearchUrl(trimmedPoint);
    const webUrl = buildMapsSearchUrl(trimmedPoint, "web");

    Linking.canOpenURL(url)
      .then((supported) => Linking.openURL(supported ? url : webUrl))
      .catch(() => {
        Linking.openURL(webUrl).catch(() => {
          Alert.alert(
            "Unable to open Maps",
            "Please open your Maps app and search for the meeting point.",
          );
        });
      });
  };

  const handleSave = async () => {
    if (!currentUserId || !draftLocation.trim()) return;
    setSaving(true);
    const res = await setEventMeetingPoint({
      eventId,
      callerId: currentUserId,
      location: draftLocation,
      note: draftNote,
    });
    setSaving(false);

    if (!res.success) {
      Alert.alert(
        "Could not update meeting point",
        res.error || "Please try again.",
      );
      return;
    }

    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(
      () => {},
    );
    setModalVisible(false);
    onMeetingPointUpdated?.();
  };

  const handleClear = async () => {
    if (!currentUserId) return;
    setSaving(true);
    const res = await setEventMeetingPoint({
      eventId,
      callerId: currentUserId,
      location: null,
      note: null,
    });
    setSaving(false);

    if (!res.success) {
      Alert.alert(
        "Could not clear meeting point",
        res.error || "Please try again.",
      );
      return;
    }

    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(
      () => {},
    );
    setModalVisible(false);
    onMeetingPointUpdated?.();
  };

  return (
    <Card
      style={[styles.card, { borderColor: `${resolvedAccent}60` }]}
      testID={trimmedPoint ? "meeting_point.card" : undefined}
    >
      {!trimmedPoint ? (
        <Pressable
          style={styles.emptyRow}
          onPress={openModal}
          testID="meeting_point.empty_prompt"
          accessibilityRole="button"
        >
          <Ionicons name="location-outline" size={20} color={resolvedAccent} />
          <View style={styles.emptyTextCol}>
            <Text style={styles.emptyTitle}>Pin a Meeting Point</Text>
            <Text style={styles.emptySubtitle}>
              Keep the crew together between stops
            </Text>
          </View>
          <Ionicons
            name="chevron-forward"
            size={16}
            color={colors.textMuted}
          />
        </Pressable>
      ) : (
        <View>
          <View style={styles.headerRow}>
            <View style={styles.labelRow}>
              <View
                style={[
                  styles.badge,
                  { backgroundColor: `${resolvedAccent}22` },
                ]}
              >
                <Ionicons name="location" size={13} color={resolvedAccent} />
                <Text style={[styles.badgeText, { color: resolvedAccent }]}>
                  MEETING POINT
                </Text>
              </View>
              {updatedTime && (
                <Text style={styles.updatedText}>{updatedTime}</Text>
              )}
            </View>
            {canManageEvent && (
              <Pressable
                onPress={openModal}
                testID="meeting_point.edit"
                accessibilityRole="button"
                hitSlop={8}
              >
                <Text style={[styles.editText, { color: resolvedAccent }]}>
                  Edit
                </Text>
              </Pressable>
            )}
          </View>

          <Text style={styles.locationText}>{trimmedPoint}</Text>
          {trimmedNote ? (
            <Text style={styles.noteText}>{trimmedNote}</Text>
          ) : null}

          <Pressable
            style={[
              styles.mapsButton,
              { backgroundColor: `${resolvedAccent}20`, borderColor: `${resolvedAccent}60` },
            ]}
            onPress={handleOpenMaps}
            testID="meeting_point.open_maps"
            accessibilityRole="button"
          >
            <Ionicons name="map-outline" size={16} color={resolvedAccent} />
            <Text style={[styles.mapsButtonText, { color: resolvedAccent }]}>
              Open in Maps
            </Text>
          </Pressable>
        </View>
      )}

      <Modal
        visible={modalVisible}
        transparent
        animationType="slide"
        onRequestClose={closeModal}
        testID="meeting_point.modal"
      >
        <KeyboardOverlay style={styles.overlay}>
          <View style={styles.sheet}>
            <View style={styles.sheetHeader}>
              <Text style={styles.sheetTitle}>Meeting Point</Text>
              <Pressable
                onPress={closeModal}
                hitSlop={12}
                accessibilityRole="button"
                accessibilityLabel="Close"
              >
                <Ionicons
                  name="close"
                  size={24}
                  color={colors.textSecondary}
                />
              </Pressable>
            </View>

            <View style={styles.inputGroup}>
              <Text style={styles.inputLabel}>Location</Text>
              <TextInput
                style={styles.input}
                placeholder="e.g. Niederdorf Fountain or Bar Bahnhof"
                placeholderTextColor={colors.textMuted}
                value={draftLocation}
                onChangeText={setDraftLocation}
                maxLength={MAX_MEETING_POINT_LENGTH}
                testID="meeting_point.location_input"
              />
            </View>

            <View style={styles.inputGroup}>
              <Text style={styles.inputLabel}>Note</Text>
              <TextInput
                style={styles.input}
                placeholder="Optional note (e.g. Meet at 22:30)"
                placeholderTextColor={colors.textMuted}
                value={draftNote}
                onChangeText={setDraftNote}
                maxLength={MAX_MEETING_POINT_NOTE_LENGTH}
                testID="meeting_point.note_input"
              />
            </View>

            <View style={styles.modalActions}>
              <Button
                title="Save"
                onPress={handleSave}
                loading={saving}
                disabled={!draftLocation.trim() || saving}
                style={{ backgroundColor: resolvedAccent }}
                testID="meeting_point.save"
              />

              {trimmedPoint ? (
                <Button
                  title="Clear Pin"
                  variant="danger"
                  onPress={handleClear}
                  disabled={saving}
                  testID="meeting_point.clear"
                />
              ) : null}

              <Button
                title="Cancel"
                variant="ghost"
                onPress={closeModal}
                disabled={saving}
              />
            </View>
          </View>
        </KeyboardOverlay>
      </Modal>
    </Card>
  );
}

const styles = StyleSheet.create({
  card: {
    marginBottom: spacing.md,
    borderWidth: 1,
    borderColor: colors.primary + "60",
  },
  emptyRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    paddingVertical: 2,
  },
  emptyTextCol: {
    flex: 1,
  },
  emptyTitle: {
    fontSize: 14,
    fontWeight: "600",
    color: colors.textPrimary,
  },
  emptySubtitle: {
    fontSize: 12,
    color: colors.textSecondary,
    marginTop: 2,
  },
  headerRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 6,
  },
  labelRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs,
  },
  badge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: spacing.sm,
    paddingVertical: 3,
    borderRadius: 12,
  },
  badgeText: {
    fontSize: 11,
    fontWeight: "800",
    letterSpacing: 1,
  },
  updatedText: {
    fontSize: 11,
    color: colors.textMuted,
    fontWeight: "500",
  },
  editText: {
    fontSize: 12,
    fontWeight: "600",
  },
  locationText: {
    fontSize: 17,
    fontWeight: "700",
    color: colors.textPrimary,
    marginTop: 2,
  },
  noteText: {
    fontSize: 13,
    color: colors.textSecondary,
    marginTop: 4,
  },
  mapsButton: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.xs,
    marginTop: spacing.sm,
    paddingVertical: spacing.sm,
    borderRadius: 10,
    borderWidth: 1,
  },
  mapsButtonText: {
    fontSize: 14,
    fontWeight: "600",
  },
  overlay: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.75)",
    justifyContent: "flex-end",
  },
  sheet: {
    backgroundColor: colors.surface,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: spacing.lg,
    gap: spacing.md,
  },
  sheetHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  sheetTitle: {
    ...typography.title,
    color: colors.textPrimary,
    fontWeight: "700",
  },
  inputGroup: {
    gap: 6,
  },
  inputLabel: {
    fontSize: 12,
    fontWeight: "600",
    color: colors.textSecondary,
    textTransform: "uppercase",
    letterSpacing: 0.6,
  },
  input: {
    backgroundColor: colors.background,
    color: colors.textPrimary,
    borderRadius: 10,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderWidth: 1,
    borderColor: colors.surfaceLight,
    fontSize: 15,
  },
  modalActions: {
    gap: spacing.xs,
    marginTop: spacing.xs,
  },
});
