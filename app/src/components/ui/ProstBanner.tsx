import React, { useEffect, useState } from "react";
import { Animated, Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useProst } from "@/providers/ProstProvider";
import { borderRadius, colors, spacing, typography } from "@/lib/theme";

function useTopInset(): number {
  try {
    return useSafeAreaInsets()?.top ?? 0;
  } catch {
    return 0;
  }
}

export function ProstBanner() {
  const {
    bannerText,
    canProstBack,
    sendProst,
    dismissBanner,
    toastEmoji = "🍻",
    toastBackLabel = "Prost back!",
    accentColor = colors.primary,
  } = useProst();
  const topInset = useTopInset();
  const visible = !!bannerText;
  const hiddenY = -(100 + topInset);
  const [rendered, setRendered] = useState(visible);
  const [lastText, setLastText] = useState(bannerText ?? "");
  const [slideAnim] = useState(() => new Animated.Value(visible ? 0 : hiddenY));

  useEffect(() => {
    if (bannerText) {
      setLastText(bannerText);
    }
  }, [bannerText]);

  useEffect(() => {
    if (visible) {
      setRendered(true);
      Animated.spring(slideAnim, {
        toValue: 0,
        useNativeDriver: true,
        speed: 18,
        bounciness: 6,
      }).start();
      return;
    }
    if (!rendered) return;
    Animated.timing(slideAnim, {
      toValue: hiddenY,
      duration: 220,
      useNativeDriver: true,
    }).start(({ finished }) => {
      if (finished) setRendered(false);
    });
  }, [visible, rendered, hiddenY, slideAnim]);

  if (!rendered) return null;

  return (
    <Animated.View
      testID="prost.banner"
      accessibilityRole="alert"
      accessibilityLiveRegion="polite"
      style={[
        styles.wrapper,
        { top: topInset + spacing.sm, transform: [{ translateY: slideAnim }] },
      ]}
    >
      <Pressable
        onPress={dismissBanner}
        accessibilityRole="button"
        accessibilityLabel={`${lastText}. Tap to dismiss`}
        style={[styles.card, { borderColor: accentColor }]}
      >
        <Text style={styles.emoji}>{toastEmoji}</Text>
        <View style={styles.textWrap}>
          <Text style={styles.text} numberOfLines={2}>
            {lastText}
          </Text>
        </View>
        {canProstBack && (
          <Pressable
            testID="prost.banner.back"
            onPress={sendProst}
            accessibilityRole="button"
            accessibilityLabel={toastBackLabel.replace(/!$/, "")}
            hitSlop={8}
            style={[styles.backButton, { backgroundColor: accentColor }]}
          >
            <Text style={styles.backText}>{toastBackLabel}</Text>
          </Pressable>
        )}
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    position: "absolute",
    left: spacing.md,
    right: spacing.md,
    zIndex: 9998,
  },
  card: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    backgroundColor: colors.surface,
    borderWidth: 1.5,
    borderColor: colors.primary,
    borderRadius: borderRadius.lg,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm + 2,
    shadowColor: "#000",
    shadowOpacity: 0.35,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 4 },
    elevation: 6,
  },
  emoji: {
    fontSize: 22,
  },
  textWrap: {
    flex: 1,
  },
  text: {
    ...typography.callout,
    color: colors.textPrimary,
    fontWeight: "600",
  },
  backButton: {
    backgroundColor: colors.primary,
    borderRadius: borderRadius.full,
    paddingHorizontal: spacing.sm + 4,
    paddingVertical: spacing.xs + 2,
    minHeight: 32,
    justifyContent: "center",
  },
  backText: {
    ...typography.small,
    color: colors.background,
    fontWeight: "700",
  },
});
