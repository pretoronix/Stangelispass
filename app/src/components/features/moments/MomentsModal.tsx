import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  ActivityIndicator,
  Alert,
  Image,
  Linking,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { CameraView, useCameraPermissions } from "expo-camera";
import * as FileSystem from "expo-file-system/legacy";
import * as Haptics from "expo-haptics";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { colors, spacing, typography } from "@/lib/theme";
import { Button } from "@/components/ui/Button";
import { KeyboardOverlay } from "@/components/ui/KeyboardOverlay";
import {
  deleteEventMoment,
  getEventMoments,
  saveMomentToPhotos,
  shareMomentPhoto,
  uploadEventMoment,
  type EventMoment,
} from "@/services/moments";
import { useHiddenContent } from "@/hooks/useModeration";
import { filterVisibleItems } from "@/services/moderation";
import {
  ContentModerationSheet,
  type ModerationTarget,
} from "@/components/features/moderation/ContentModerationSheet";

interface MomentsModalProps {
  visible: boolean;
  onClose: () => void;
  eventId: string;
  eventName: string;
  currentUserId: string;
  canManageEvent: boolean;
}

type ModalMode = "strip" | "camera" | "preview" | "detail";

const ZERO_INSETS = { top: 0, right: 0, bottom: 0, left: 0 };
function useSafeInsets() {
  try {
    return useSafeAreaInsets?.() ?? ZERO_INSETS;
  } catch {
    return ZERO_INSETS;
  }
}

export function MomentsModal({
  visible,
  onClose,
  eventId,
  eventName,
  currentUserId,
  canManageEvent,
}: MomentsModalProps) {
  const insets = useSafeInsets();
  const [permission, requestPermission] = useCameraPermissions();
  const cameraRef = useRef<CameraView | null>(null);
  const previewScrollRef = useRef<ScrollView>(null);
  const captionFocused = useRef(false);

  const [mode, setMode] = useState<ModalMode>("strip");
  const [facing, setFacing] = useState<"back" | "front">("back");
  const [moments, setMoments] = useState<EventMoment[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [capturing, setCapturing] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [busyAction, setBusyAction] = useState(false);

  const [draftUri, setDraftUri] = useState<string | null>(null);
  const [caption, setCaption] = useState("");
  const [saveToCameraRoll, setSaveToCameraRoll] = useState(true);
  const [selectedMoment, setSelectedMoment] = useState<EventMoment | null>(
    null,
  );
  const [moderationTarget, setModerationTarget] =
    useState<ModerationTarget | null>(null);
  const hiddenContent = useHiddenContent();
  const visibleMoments = useMemo(
    () =>
      filterVisibleItems(
        moments,
        hiddenContent.blockedUserIds,
        hiddenContent.reportedMomentIds,
      ),
    [moments, hiddenContent.blockedUserIds, hiddenContent.reportedMomentIds],
  );

  const loadMoments = useCallback(async () => {
    if (!eventId) return;
    setLoading(true);
    setLoadError(null);
    try {
      const data = await getEventMoments(eventId);
      setMoments(data);
    } catch {
      setLoadError("Could not load moments. Please try again.");
    } finally {
      setLoading(false);
    }
  }, [eventId]);

  useEffect(() => {
    if (visible) {
      setMode("strip");
      setDraftUri(null);
      setCaption("");
      setSelectedMoment(null);
      loadMoments();
    }
  }, [visible, loadMoments]);

  const openCamera = async () => {
    if (!permission?.granted) {
      const res = await requestPermission();
      if (!res.granted) {
        if (!res.canAskAgain) {
          Alert.alert(
            "Camera Permission Needed",
            "Please enable camera access in Settings to snap event moments.",
            [
              { text: "Cancel", style: "cancel" },
              { text: "Open Settings", onPress: () => Linking.openSettings() },
            ],
          );
        }
        return;
      }
    }
    setMode("camera");
  };

  const handleCapture = async () => {
    if (!cameraRef.current || capturing) return;
    setCapturing(true);
    try {
      const photo = await cameraRef.current.takePictureAsync({
        quality: 0.6,
        skipProcessing: false,
      });
      if (photo?.uri) {
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
        setDraftUri(photo.uri);
        setCaption("");
        setMode("preview");
      }
    } catch {
      Alert.alert("Camera Error", "Could not take photo. Please try again.");
    } finally {
      setCapturing(false);
    }
  };

  const handlePost = async () => {
    if (!draftUri || uploading) return;
    setUploading(true);
    const res = await uploadEventMoment({
      eventId,
      userId: currentUserId,
      localUri: draftUri,
      caption,
    });
    if (res.error) {
      setUploading(false);
      Alert.alert("Upload failed", res.error);
      return;
    }

    if (saveToCameraRoll) {
      const saveRes = await saveMomentToPhotos(draftUri);
      if (!saveRes.success) {
        Alert.alert(
          "Posted, not saved to Photos",
          saveRes.error ||
            "Your moment was posted to the event strip, but could not be saved to your Photos app.",
        );
      }
    }

    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(
      () => {},
    );
    setUploading(false);
    setDraftUri(null);
    setCaption("");
    setMode("strip");
    await loadMoments();
  };

  const resolveLocalFile = async (
    uri: string,
  ): Promise<{ localUri: string; isTemp: boolean }> => {
    if (!/^https?:/.test(uri)) return { localUri: uri, isTemp: false };
    if (!FileSystem.cacheDirectory) {
      throw new Error("Temporary cache directory is unavailable.");
    }
    const target = `${FileSystem.cacheDirectory}moment-${Date.now()}.jpg`;
    const downloaded = await FileSystem.downloadAsync(uri, target);
    // HTTP errors resolve too; the file then holds the error body, not a photo.
    if (downloaded.status >= 400) {
      await FileSystem.deleteAsync(downloaded.uri, { idempotent: true }).catch(
        () => {},
      );
      throw new Error(`Download failed with status ${downloaded.status}.`);
    }
    return { localUri: downloaded.uri, isTemp: true };
  };

  const handleSaveSelected = async () => {
    if (!selectedMoment?.signed_url || busyAction) return;
    setBusyAction(true);
    let tempUri: string | null = null;
    try {
      const resolved = await resolveLocalFile(selectedMoment.signed_url);
      if (resolved.isTemp) tempUri = resolved.localUri;
      const res = await saveMomentToPhotos(resolved.localUri);
      if (res.success) {
        Alert.alert("Saved!", "Photo saved to your iPhone Photos app.");
      } else {
        Alert.alert("Could not save", res.error || "Please try again.");
      }
    } catch {
      Alert.alert("Error", "Could not download photo to save.");
    } finally {
      if (tempUri) {
        await FileSystem.deleteAsync(tempUri, { idempotent: true }).catch(
          () => {},
        );
      }
      setBusyAction(false);
    }
  };

  const handleShareSelected = async () => {
    if (!selectedMoment?.signed_url || busyAction) return;
    setBusyAction(true);
    let tempUri: string | null = null;
    try {
      const resolved = await resolveLocalFile(selectedMoment.signed_url);
      if (resolved.isTemp) tempUri = resolved.localUri;
      const res = await shareMomentPhoto(resolved.localUri, eventName);
      if (!res.success) {
        Alert.alert("Could not share", res.error || "Please try again.");
      }
    } catch {
      Alert.alert("Error", "Could not share photo.");
    } finally {
      if (tempUri) {
        await FileSystem.deleteAsync(tempUri, { idempotent: true }).catch(
          () => {},
        );
      }
      setBusyAction(false);
    }
  };

  const handleDeleteSelected = async () => {
    if (!selectedMoment || busyAction) return;
    Alert.alert("Delete Moment", "Remove this photo from the event strip?", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Delete",
        style: "destructive",
        onPress: async () => {
          setBusyAction(true);
          try {
            const res = await deleteEventMoment(selectedMoment.id, currentUserId);
            if (!res.success) {
              Alert.alert("Error", res.error || "Could not delete moment.");
              return;
            }
            setSelectedMoment(null);
            setMode("strip");
            await loadMoments();
          } catch {
            Alert.alert("Error", "Could not delete moment.");
          } finally {
            setBusyAction(false);
          }
        },
      },
    ]);
  };

  const canDeleteSelected =
    !!selectedMoment &&
    (canManageEvent || selectedMoment.user_id === currentUserId);
  const canReportSelected =
    !!selectedMoment && selectedMoment.user_id !== currentUserId;

  return (
    <Modal
      visible={visible}
      animationType="slide"
      transparent={mode !== "camera"}
      onRequestClose={() => {
        if (moderationTarget) {
          setModerationTarget(null);
          return;
        }
        onClose();
      }}
    >
      {mode === "camera" ? (
        <View style={styles.cameraContainer}>
          <CameraView ref={cameraRef} style={styles.camera} facing={facing} />
          <View
            style={[
              styles.cameraTopBar,
              { top: Math.max(spacing.xl, insets.top + spacing.sm) },
            ]}
          >
            <Pressable
              onPress={() => setMode("strip")}
              style={styles.cameraIconBtn}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel="Back to moments"
            >
              <Ionicons name="close" size={26} color="#fff" />
            </Pressable>
            <Pressable
              onPress={() =>
                setFacing((f) => (f === "back" ? "front" : "back"))
              }
              style={styles.cameraIconBtn}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel="Flip camera"
            >
              <Ionicons name="camera-reverse" size={24} color="#fff" />
            </Pressable>
          </View>
          <View
            style={[
              styles.cameraBottomBar,
              { bottom: Math.max(spacing.xl, insets.bottom + spacing.lg) },
            ]}
          >
            <Pressable
              onPress={handleCapture}
              style={styles.shutterOuter}
              disabled={capturing}
              testID="moments.capture"
              accessibilityRole="button"
              accessibilityLabel="Take photo"
            >
              <View style={styles.shutterInner} />
            </Pressable>
          </View>
        </View>
      ) : (
        <KeyboardOverlay style={styles.overlay}>
          <View
            style={[
              styles.sheet,
              { paddingBottom: Math.max(spacing.xl, insets.bottom + spacing.md) },
            ]}
          >
            <View style={styles.header}>
              <View style={styles.titleRow}>
                <Ionicons name="images" size={20} color={colors.primary} />
                <Text style={styles.title}>
                  {mode === "preview"
                    ? "Post Moment"
                    : mode === "detail"
                      ? "Moment"
                      : "Event Moments"}
                </Text>
              </View>
              <Pressable
                onPress={
                  mode === "strip"
                    ? onClose
                    : () => {
                        setSelectedMoment(null);
                        setDraftUri(null);
                        setMode("strip");
                      }
                }
                hitSlop={12}
                testID="moments.close"
                accessibilityRole="button"
                accessibilityLabel={
                  mode === "strip" ? "Close moments" : "Back to moments"
                }
              >
                <Ionicons
                  name={mode === "strip" ? "close" : "arrow-back"}
                  size={24}
                  color={colors.textSecondary}
                />
              </Pressable>
            </View>

            {mode === "preview" && draftUri ? (
              <>
                <ScrollView
                  ref={previewScrollRef}
                  style={styles.previewScroll}
                  contentContainerStyle={styles.previewContent}
                  keyboardShouldPersistTaps="handled"
                  // The keyboard makes the sheet smaller: keep the caption in
                  // view. The button is outside, so it always is.
                  onLayout={() => {
                    if (captionFocused.current) {
                      previewScrollRef.current?.scrollToEnd();
                    }
                  }}
                >
                  <Image
                    source={{ uri: draftUri }}
                    style={styles.previewImage}
                  />
                  <TextInput
                    style={styles.captionInput}
                    placeholder="Add a caption (optional)"
                    placeholderTextColor={colors.textMuted}
                    value={caption}
                    onChangeText={setCaption}
                    onFocus={() => {
                      captionFocused.current = true;
                    }}
                    onBlur={() => {
                      captionFocused.current = false;
                    }}
                    maxLength={120}
                    testID="moments.caption_input"
                  />
                </ScrollView>
                <View style={styles.previewFooter}>
                  <Pressable
                    onPress={() => setSaveToCameraRoll((v) => !v)}
                    style={styles.toggleRow}
                    testID="moments.save_toggle"
                  >
                    <Ionicons
                      name={saveToCameraRoll ? "checkbox" : "square-outline"}
                      size={20}
                      color={colors.primary}
                    />
                    <Text style={styles.toggleLabel}>
                      Also save to my iPhone Photos app
                    </Text>
                  </Pressable>
                  <Button
                    title={uploading ? "Posting..." : "Post to Event Strip"}
                    onPress={handlePost}
                    disabled={uploading}
                    testID="moments.post"
                  />
                </View>
              </>
            ) : mode === "detail" && selectedMoment ? (
              <ScrollView contentContainerStyle={styles.previewContent}>
                {selectedMoment.signed_url ? (
                  <Image
                    source={{ uri: selectedMoment.signed_url }}
                    style={styles.previewImage}
                  />
                ) : (
                  <View style={styles.missingImage}>
                    <Ionicons
                      name="image-outline"
                      size={40}
                      color={colors.textMuted}
                    />
                  </View>
                )}
                {!!selectedMoment.caption && (
                  <Text style={styles.detailCaption}>
                    {selectedMoment.caption}
                  </Text>
                )}
                <View style={styles.detailActions}>
                  <Button
                    title={busyAction ? "Working..." : "Save to Photos"}
                    icon="download-outline"
                    onPress={handleSaveSelected}
                    disabled={busyAction || !selectedMoment.signed_url}
                    testID="moments.save_to_photos"
                  />
                  <Button
                    title="Share"
                    icon="share-social-outline"
                    variant="ghost"
                    onPress={handleShareSelected}
                    disabled={busyAction || !selectedMoment.signed_url}
                    testID="moments.share"
                  />
                  {canReportSelected && selectedMoment && (
                    <Button
                      title="Report / Block"
                      icon="flag-outline"
                      variant="ghost"
                      onPress={() =>
                        setModerationTarget({
                          momentId: selectedMoment.id,
                          userId: selectedMoment.user_id,
                          userName: "this member",
                        })
                      }
                      disabled={busyAction}
                      testID="moments.report"
                    />
                  )}
                  {canDeleteSelected && (
                    <Button
                      title="Delete"
                      icon="trash-outline"
                      variant="ghost"
                      onPress={handleDeleteSelected}
                      disabled={busyAction}
                      testID="moments.delete"
                    />
                  )}
                </View>
              </ScrollView>
            ) : (
              <ScrollView contentContainerStyle={styles.stripContent}>
                <Button
                  title="Snap a Moment"
                  icon="camera"
                  onPress={openCamera}
                  testID="moments.snap_button"
                />

                {loading ? (
                  <ActivityIndicator
                    color={colors.primary}
                    style={styles.loader}
                  />
                ) : loadError ? (
                  <View style={styles.errorBox}>
                    <Text style={styles.emptyText}>{loadError}</Text>
                    <Button
                      title="Retry"
                      variant="secondary"
                      onPress={loadMoments}
                      testID="moments.retry"
                    />
                  </View>
                ) : visibleMoments.length === 0 ? (
                  <Text style={styles.emptyText}>
                    No moments yet. Snap the first group memory of the night!
                  </Text>
                ) : (
                  <View style={styles.grid}>
                    {visibleMoments.map((m) => (
                      <Pressable
                        key={m.id}
                        style={styles.thumbCard}
                        onPress={() => {
                          setSelectedMoment(m);
                          setMode("detail");
                        }}
                        testID={`moments.item.${m.id}`}
                      >
                        {m.signed_url ? (
                          <Image
                            source={{ uri: m.signed_url }}
                            style={styles.thumbImage}
                          />
                        ) : (
                          <View style={styles.thumbPlaceholder}>
                            <Ionicons
                              name="image-outline"
                              size={24}
                              color={colors.textMuted}
                            />
                          </View>
                        )}
                        {!!m.caption && (
                          <Text style={styles.thumbCaption} numberOfLines={1}>
                            {m.caption}
                          </Text>
                        )}
                      </Pressable>
                    ))}
                  </View>
                )}
              </ScrollView>
            )}
          </View>
        </KeyboardOverlay>
      )}
      <ContentModerationSheet
        target={moderationTarget}
        reporterId={currentUserId}
        inlineOverlay
        onClose={() => setModerationTarget(null)}
        onActioned={() => {
          setSelectedMoment(null);
          setMode("strip");
        }}
      />
    </Modal>
  );
}

const styles = StyleSheet.create({
  cameraContainer: {
    flex: 1,
    backgroundColor: "#000",
  },
  camera: {
    flex: 1,
  },
  cameraTopBar: {
    position: "absolute",
    top: 56,
    left: 20,
    right: 20,
    flexDirection: "row",
    justifyContent: "space-between",
  },
  cameraIconBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: "rgba(0,0,0,0.5)",
    alignItems: "center",
    justifyContent: "center",
  },
  cameraBottomBar: {
    position: "absolute",
    bottom: 48,
    left: 0,
    right: 0,
    alignItems: "center",
  },
  shutterOuter: {
    width: 78,
    height: 78,
    borderRadius: 39,
    borderWidth: 4,
    borderColor: "#fff",
    alignItems: "center",
    justifyContent: "center",
  },
  shutterInner: {
    width: 62,
    height: 62,
    borderRadius: 31,
    backgroundColor: "#fff",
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
    maxHeight: "88%",
    paddingBottom: spacing.xl,
  },
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    padding: spacing.lg,
    borderBottomWidth: 1,
    borderBottomColor: colors.surfaceLight,
  },
  titleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
  },
  title: {
    ...typography.title,
    color: colors.textPrimary,
    fontWeight: "700",
  },
  stripContent: {
    padding: spacing.lg,
    gap: spacing.md,
  },
  loader: {
    marginVertical: spacing.xl,
  },
  errorBox: {
    alignItems: "center",
    gap: spacing.sm,
    marginVertical: spacing.md,
  },
  emptyText: {
    ...typography.body,
    color: colors.textMuted,
    textAlign: "center",
    marginVertical: spacing.lg,
  },
  grid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.sm,
  },
  thumbCard: {
    width: "48%",
    borderRadius: 12,
    overflow: "hidden",
    backgroundColor: colors.background,
  },
  thumbImage: {
    width: "100%",
    aspectRatio: 1,
  },
  thumbPlaceholder: {
    width: "100%",
    aspectRatio: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  thumbCaption: {
    paddingHorizontal: spacing.xs,
    paddingVertical: 6,
    fontSize: 12,
    color: colors.textSecondary,
  },
  previewScroll: {
    flexShrink: 1,
  },
  previewFooter: {
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.lg,
    gap: spacing.md,
  },
  previewContent: {
    padding: spacing.lg,
    gap: spacing.md,
  },
  previewImage: {
    width: "100%",
    aspectRatio: 3 / 4,
    borderRadius: 16,
    backgroundColor: colors.background,
  },
  missingImage: {
    width: "100%",
    aspectRatio: 1,
    borderRadius: 16,
    backgroundColor: colors.background,
    alignItems: "center",
    justifyContent: "center",
  },
  captionInput: {
    backgroundColor: colors.background,
    color: colors.textPrimary,
    borderRadius: 10,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderWidth: 1,
    borderColor: colors.surfaceLight,
  },
  toggleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
  },
  toggleLabel: {
    color: colors.textSecondary,
    fontSize: 13,
  },
  detailCaption: {
    ...typography.body,
    color: colors.textPrimary,
    textAlign: "center",
  },
  detailActions: {
    gap: spacing.sm,
  },
});
