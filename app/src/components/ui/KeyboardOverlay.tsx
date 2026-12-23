import React from "react";
import {
  KeyboardAvoidingView,
  Platform,
  StyleSheet,
  View,
  type StyleProp,
  type ViewStyle,
} from "react-native";

interface KeyboardOverlayProps {
  style?: StyleProp<ViewStyle>;
  children: React.ReactNode;
}

/** Full-screen background of a modal; its content stays above the keyboard. */
export function KeyboardOverlay({ style, children }: KeyboardOverlayProps) {
  return (
    <KeyboardAvoidingView
      style={styles.fill}
      behavior={Platform.OS === "ios" ? "padding" : "height"}
    >
      <View style={[styles.fill, style]}>{children}</View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
});
