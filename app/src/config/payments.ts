import { Platform } from "react-native";

export type PaymentsMode = "ui_only" | "enabled";

export const resolvePaymentsMode = (raw: string | undefined | null): PaymentsMode =>
  (raw || "").trim().toLowerCase() === "ui_only" ? "ui_only" : "enabled";

/**
 * `enabled` (default): starting a round spends an event pass on the server.
 * `ui_only`: development preview that skips all credit RPCs. Must be opted
 * into explicitly (EXPO_PUBLIC_PAYMENTS_MODE=ui_only) — with real in-app
 * purchases a missing env variable must never make every round free.
 */
export const PAYMENTS_MODE: PaymentsMode = resolvePaymentsMode(
  process?.env?.EXPO_PUBLIC_PAYMENTS_MODE,
);

export const isPaymentsUiOnly = () => PAYMENTS_MODE === "ui_only";

/**
 * Guideline 3.1.1: custom in-app promo / lifetime-pass code redemption inputs
 * are disabled on iOS App Store builds by default so digital unlocks go only
 * through Apple In-App Purchase (or Apple's native Offer Codes).
 * Set EXPO_PUBLIC_ENABLE_CODE_REDEMPTION=true explicitly for non-Store builds.
 */
export const resolveCodeRedemptionEnabled = (
  raw: string | undefined | null,
  platformOs: string = Platform.OS,
): boolean => {
  const normalized = (raw || "").trim().toLowerCase();
  if (normalized === "true" || normalized === "1") return true;
  if (normalized === "false" || normalized === "0") return false;
  return platformOs !== "ios";
};

export const isCustomCodeRedemptionEnabled = () =>
  resolveCodeRedemptionEnabled(process?.env?.EXPO_PUBLIC_ENABLE_CODE_REDEMPTION);
