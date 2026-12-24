import React from "react";
import {
  ActivityIndicator,
  Pressable,
  Text,
  StyleSheet,
  ViewStyle,
  Platform,
  StyleProp,
} from "react-native";
import { colors, borderRadius, spacing, typography } from "@/lib/theme";
import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";

interface ButtonProps {
  title: string;
  onPress: () => void;
  icon?: keyof typeof Ionicons.glyphMap;
  variant?: "primary" | "secondary" | "danger" | "ghost";
  disabled?: boolean;
  loading?: boolean;
  style?: StyleProp<ViewStyle>;
  haptic?: boolean;
  testID?: string;
  accessibilityLabel?: string;
}

export const Button = ({
  title,
  onPress,
  icon,
  variant = "primary",
  disabled,
  loading = false,
  style,
  haptic = true,
  testID,
  accessibilityLabel,
}: ButtonProps) => {
  const isDisabled = !!(disabled || loading);

  const handlePress = () => {
    if (haptic && Platform.OS === "ios") {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy).catch(() => null);
    }
    onPress();
  };

  const getButtonStyle = (pressed: boolean): StyleProp<ViewStyle> => {
    const styles_list: StyleProp<ViewStyle>[] = [styles.button];

    switch (variant) {
      case "secondary":
        styles_list.push(styles.buttonSecondary);
        break;
      case "danger":
        styles_list.push(styles.buttonDanger);
        break;
      case "ghost":
        styles_list.push(styles.buttonGhost);
        break;
      default:
        styles_list.push(styles.buttonPrimary);
    }

    if (isDisabled) styles_list.push(styles.disabled);
    if (pressed && !isDisabled) styles_list.push(styles.pressed);

    return styles_list as StyleProp<ViewStyle>;
  };

  const getIconColor = () => {
    if (variant === "primary" || variant === "danger") return colors.background;
    return colors.primary;
  };

  return (
    <Pressable
      style={({ pressed }) => [getButtonStyle(pressed), style]}
      onPress={handlePress}
      disabled={isDisabled}
      accessibilityRole="button"
      accessibilityState={{ disabled: isDisabled, busy: loading }}
      testID={testID}
      accessibilityLabel={accessibilityLabel}
    >
      {loading ? (
        <ActivityIndicator size="small" color={getIconColor()} />
      ) : (
        icon && <Ionicons name={icon} size={20} color={getIconColor()} />
      )}
      <Text
        style={[
          styles.text,
          variant === "primary" || variant === "danger"
            ? styles.textLight
            : styles.textPrimary,
        ]}
      >
        {title}
      </Text>
    </Pressable>
  );
};

const styles = StyleSheet.create({
  button: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    minHeight: 50,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.lg,
    borderRadius: borderRadius.md,
    gap: spacing.sm,
  },
  buttonPrimary: {
    backgroundColor: colors.primary,
  },
  buttonSecondary: {
    backgroundColor: colors.surfaceLight,
  },
  buttonDanger: {
    backgroundColor: colors.error,
  },
  buttonGhost: {
    backgroundColor: "transparent",
  },
  pressed: {
    opacity: 0.8,
    transform: [{ scale: 0.98 }],
  },
  disabled: {
    opacity: 0.4,
  },
  text: {
    ...typography.headline,
    fontWeight: "600",
  },
  textLight: {
    color: colors.background,
  },
  textPrimary: {
    color: colors.primary,
  },
});
