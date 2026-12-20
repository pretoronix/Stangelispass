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
