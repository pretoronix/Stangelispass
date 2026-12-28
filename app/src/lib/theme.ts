import { Platform } from "react-native";

// iOS-inspired semantic color palette for dark mode
export const colors = {
  // Primary - Amber/Gold for the beer theme
  primary: "#F59E0B",
  primaryDark: "#D97706",
  primaryLight: "#FBBF24",

  // System Backgrounds (iOS Semantic style)
  background: "#000000", // True Black for OLED depth
  surface: "#1C1C1E", // System Material (Secondary)
  surfaceLight: "#2C2C2E", // System Material (Tertiary)

  // Text (iOS Dynamic Scale compatible)
  textPrimary: "#FFFFFF",
  textSecondary: "#EBEBF599", // Secondary Label (60% opacity)
  textMuted: "#8E8E93", // iOS System Gray (~5.1:1 on #1C1C1E)

  // Accents
  success: "#34C759", // iOS Green
  error: "#FF3B30", // iOS Red
  warning: "#FF9500", // iOS Orange
  info: "#007AFF", // iOS Blue

  // Feature colors
  beerAmber: "#F59E0B",
  beerDark: "#92400E",
};

export type EventThemeId = "amber" | "rose_gold" | "midnight_gold";

export interface EventAccentPalette {
  id: EventThemeId;
  label: string;
  primary: string;
  primaryDark: string;
  primaryLight: string;
}

export const DEFAULT_EVENT_THEME: EventThemeId = "amber";

export const EVENT_THEMES: Record<EventThemeId, EventAccentPalette> = {
  amber: {
    id: "amber",
    label: "Amber Gold",
    primary: "#F59E0B",
    primaryDark: "#D97706",
    primaryLight: "#FBBF24",
  },
  rose_gold: {
    id: "rose_gold",
    label: "Champagne Rose",
    primary: "#F2A7B5",
    primaryDark: "#C97B8B",
    primaryLight: "#FAD2DA",
  },
  midnight_gold: {
    id: "midnight_gold",
    label: "Midnight Gold",
    primary: "#E5C158",
    primaryDark: "#C49E35",
    primaryLight: "#F5DF99",
  },
};

export const EVENT_THEME_LIST: readonly EventAccentPalette[] = [
  EVENT_THEMES.amber,
  EVENT_THEMES.rose_gold,
  EVENT_THEMES.midnight_gold,
];

export function isEventThemeId(value: unknown): value is EventThemeId {
  return (
    value === "amber" || value === "rose_gold" || value === "midnight_gold"
  );
}

export function getEventAccentPalette(
  themeId?: string | null,
): EventAccentPalette {
  if (isEventThemeId(themeId)) {
    return EVENT_THEMES[themeId];
  }
  return EVENT_THEMES[DEFAULT_EVENT_THEME];
}

export const spacing = {
  xs: 4,
  sm: 8,
  md: 16,
  lg: 24,
  xl: 32,
  xxl: 48,
};

export const borderRadius = {
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  full: 9999,
};

// Typography aligned with iOS HIG Dynamic Type
export const typography = {
  largeTitle: {
    fontFamily: "Inter_700Bold",
    fontSize: 34,
    fontWeight: "700" as const,
    letterSpacing: 0.37,
    color: colors.textPrimary,
  },
  title: {
    fontFamily: "Inter_700Bold",
    fontSize: 28,
    fontWeight: "700" as const,
    letterSpacing: 0.36,
    color: colors.textPrimary,
  },
  subtitle: {
    fontFamily: "Inter_600SemiBold",
    fontSize: 20,
    fontWeight: "600" as const,
    letterSpacing: 0.38,
    color: colors.textPrimary,
  },
  headline: {
    fontFamily: "Inter_600SemiBold",
    fontSize: 17,
    fontWeight: "600" as const,
    letterSpacing: -0.41,
    color: colors.textPrimary,
  },
  body: {
    fontFamily: "Inter_400Regular",
    fontSize: 17,
    fontWeight: "400" as const,
    letterSpacing: -0.41,
    color: colors.textPrimary,
  },
  callout: {
    fontFamily: "Inter_400Regular",
    fontSize: 16,
    fontWeight: "400" as const,
    letterSpacing: -0.32,
    color: colors.textSecondary,
  },
  caption: {
    fontFamily: "Inter_400Regular",
    fontSize: 14,
    fontWeight: "400" as const,
    letterSpacing: -0.15,
    color: colors.textSecondary,
  },
  small: {
    fontFamily: "Inter_500Medium",
    fontSize: 12,
    fontWeight: "500" as const,
    letterSpacing: 0,
    color: colors.textMuted,
  },
};

/**
 * Largest growth of text that shares a screen of fixed height with a list. At
 * the largest accessibility sizes it would cover the list otherwise.
 */
export const MAX_FONT_SCALE = 1.4;
