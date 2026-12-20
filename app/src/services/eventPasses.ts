import { supabase } from "./client";
import { isMissingColumnError, isMissingTableError } from "./helpers";
import type { User } from "./types";
import { getEventPricingType } from "@/utils/eventPricing";
import { isPaymentsUiOnly } from "@/config/payments";

export type EventCreditType = "day" | "weekend";

export const hasLifetimeAccess = (user: User | null) => {
  return !!user?.lifetime_pass || user?.subscription_tier === "lifetime";
};

export const getAvailableCredits = (user: User | null) => {
  return {
    free: user?.free_event_credits ?? 0,
    day: user?.paid_event_credits_day ?? 0,
    weekend: user?.paid_event_credits_weekend ?? 0,
  };
};

const isCreditsSchemaError = (error: any) =>
  isMissingTableError(error) ||
  isMissingColumnError(error) ||
  error?.code === "PGRST202" ||
  error?.code === "42883";

// Guthaben liegen auf `users.paid_event_credits_*`. Diese Spalten sind seit
// Migration 20261219000100_rls_hardening.sql gegen direkte Client-Updates gesperrt, sonst
// könnte sich jeder mit dem im Bundle liegenden Anon-Key beliebig Pässe gutschreiben.
// Verbrauch und Gutschrift laufen deshalb über SECURITY-DEFINER-RPCs, die die
// Buchung in einer einzigen Anweisung erledigen. Damit entfällt auch die frühere
// Compare-and-Swap-Schleife: die Bedingung `> 0` bzw. der `+`-Ausdruck werden
// serverseitig unter Zeilensperre ausgewertet und können nicht mehr racen.

// One purchased event pass is one round on any day: the IAP product
// (com.stangelispass.app.eventpass.1) is credited to `paid_event_credits_day`,
// and older promo codes may have left weekend credits. So when the balance for
// the requested pricing type is empty, the other paid balance is spent. Each
// RPC call is atomic on the server; the fallback is a second, independent call.
export const consumeEventCredit = async (
  userId: string,
  pricingType: EventCreditType,
) => {
  const first = await consumeEventCreditOfType(userId, pricingType);
  if (first.ok || first.reason !== "no_credits") return first;
  return consumeEventCreditOfType(userId, pricingType === "day" ? "weekend" : "day");
};

const consumeEventCreditOfType = async (
  userId: string,
  pricingType: EventCreditType,
) => {
  if (isPaymentsUiOnly()) {
    // UI-only mode: allow event start without touching the database.
    return { ok: true, used: "free" as const };
  }

  const { data, error } = await (supabase as any).rpc("consume_event_credit", {
    p_user_id: userId,
    p_pricing_type: pricingType,
  });

  if (error) {
    if (isCreditsSchemaError(error)) {
      return { ok: false, reason: "credits_unavailable" as const };
    }
    throw error;
  }

  const result = data as {
    ok: boolean;
    used?: "free" | "day" | "weekend";
    reason?: string;
  } | null;

  if (!result) return { ok: false, reason: "credits_unavailable" as const };
  if (!result.ok) return { ok: false, reason: "no_credits" as const };
  return { ok: true, used: (result.used ?? "free") as "free" | "day" | "weekend" };
};

export const grantEventCredits = async (
  userId: string,
  pricingType: EventCreditType,
  amount: number,
) => {
  if (isPaymentsUiOnly()) {
    // UI-only mode: don't touch the database yet.
    return { ok: true };
  }

  // `grant_event_credits` is service_role only (20261219000500_rpc_caller_verification.sql):
  // clients must not be able to mint credits. Once IAP is live, purchases are
  // verified and credited by an edge function; until then the server refuses
  // this call (42501) and we report the credits as unavailable.
  const { data, error } = await (supabase as any).rpc("grant_event_credits", {
    p_user_id: userId,
    p_pricing_type: pricingType,
    p_amount: amount,
  });

  if (error) {
    if (isCreditsSchemaError(error) || error?.code === "42501") {
      return { ok: false, reason: "credits_unavailable" as const };
    }
    throw error;
  }

  const result = data as { ok: boolean; reason?: string } | null;
  if (!result) return { ok: false, reason: "credits_unavailable" as const };
  if (!result.ok) return { ok: false, reason: "credits_unavailable" as const };
  return { ok: true };
};

export const getPricingTypeForStart = () => getEventPricingType(new Date());
