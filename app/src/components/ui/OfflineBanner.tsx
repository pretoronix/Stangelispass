import React from "react";
import { Text, StyleSheet, Animated } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useNetworkStatus } from "@/hooks/useNetworkStatus";
import { spacing } from "@/lib/theme";
import { Ionicons } from "@expo/vector-icons";

function useTopInset(): number {
  try {
    return useSafeAreaInsets()?.top ?? 0;
  } catch {
    return 0;
  }
}

export function OfflineBanner() {
  const { isOnline, isReconnecting } = useNetworkStatus();
  const topInset = useTopInset();
  const visible = !isOnline || isReconnecting;
  const hiddenTranslateY = -(50 + topInset);
  const [rendered, setRendered] = React.useState(visible);
  const [slideAnim] = React.useState(
    () => new Animated.Value(visible ? 0 : hiddenTranslateY),
  );

  React.useEffect(() => {
    if (visible) {
      setRendered(true);
      Animated.timing(slideAnim, {
        toValue: 0,
        duration: 300,
        useNativeDriver: true,
      }).start();
      return;
    }

    if (!rendered) return;

    Animated.timing(slideAnim, {
      toValue: hiddenTranslateY,
      duration: 300,
      useNativeDriver: true,
    }).start(({ finished }) => {
      if (finished) {
        setRendered(false);
      }
    });
  }, [visible, rendered, hiddenTranslateY, slideAnim]);

  if (!rendered) return null;

  return (
    <Animated.View
      accessibilityRole="alert"
      accessibilityLiveRegion="polite"
      style={[
        styles.banner,
        { paddingTop: spacing.md + topInset },
        isReconnecting && styles.reconnecting,
        { transform: [{ translateY: slideAnim }] },
      ]}
    >
      <Ionicons
        name={isReconnecting ? "cloud-done" : "cloud-offline"}
        size={20}
        color="#fff"
      />
      <Text style={styles.text}>
        {isReconnecting ? "✓ Back online" : "📶 Offline - viewing cached data"}
      </Text>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  banner: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    backgroundColor: "#ff6b6b",
    padding: spacing.md,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    zIndex: 9999,
  },
  reconnecting: {
    backgroundColor: "#51cf66",
  },
  text: {
    color: "#fff",
    fontWeight: "600",
    marginLeft: spacing.sm,
  },
});
