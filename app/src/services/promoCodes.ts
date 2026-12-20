import { supabase } from "./client";
import { isMissingTableError } from "./helpers";
import type { User } from "./types";

export type PromoCodeType = "event_day" | "event_weekend" | "lifetime";

export type PromoCode = {
  id: string;
  code: string;
  type: PromoCodeType;
  credits?: number | null;
  active?: boolean | null;
  created_by?: string | null;
  redeemed_by?: string | null;
  redeemed_at?: string | null;
  expires_at?: string | null;
  created_at: string;
};

/**
 * Promo-Codes sind für den Anon-Key gesperrt (Migration 20261219000100_rls_hardening.sql).
 * Vorher war die Tabelle mit `USING (true)` öffentlich les- und schreibbar, der
 * Anon-Key liegt im App-Bundle — der gesamte Code-Bestand war damit abziehbar
 * und das Freischalt-Modell trivial umgehbar.
 *
 * Jeder Zugriff läuft jetzt über SECURITY-DEFINER-Funktionen:
 * Einlösen prüft und bucht atomar, Ausgeben und Auflisten setzt `is_admin`
 * voraus und zeigt nur die selbst erzeugten Codes.
 */

const isMissingFunctionError = (error: any) =>
  !!error &&
  (error.code === "PGRST202" ||
    error.code === "42883" ||
    isMissingTableError(error));

export const listPromoCodes = async (
  createdBy?: string | null,
): Promise<PromoCode[]> => {
  if (!createdBy) return [];
  try {
    const { data, error } = await (supabase as any).rpc("list_promo_codes", {
      p_created_by: createdBy,
    });
    if (error) {
      if (isMissingFunctionError(error)) return [];
      throw error;
    }
    return (data as PromoCode[]) || [];
  } catch (e: any) {
    if (isMissingFunctionError(e)) return [];
    throw e;
  }
};

export const createPromoCode = async (
  type: PromoCodeType,
  createdBy?: string | null,
  credits = 1,
): Promise<PromoCode | null> => {
  if (!createdBy) return null;

  const { data, error } = await (supabase as any).rpc("create_promo_code", {
    p_type: type,
    p_created_by: createdBy,
    p_credits: credits,
  });

  if (error) {
    if (isMissingFunctionError(error)) return null;
    throw error;
  }

  return (data as PromoCode) || null;
};

export const redeemPromoCode = async (
  code: string,
  userId: string,
): Promise<{
  ok: boolean;
  reason?: "invalid" | "already_redeemed" | "expired" | "codes_unavailable";
  type?: PromoCodeType;
  credits?: number;
  user?: User | null;
}> => {
  try {
    const { data, error } = await (supabase as any).rpc("redeem_promo_code", {
      p_code: code,
      p_user_id: userId,
    });

    if (error) {
      if (isMissingFunctionError(error))
        return { ok: false, reason: "codes_unavailable" };
      throw error;
    }

    const result = data as {
      ok: boolean;
      reason?: "invalid" | "already_redeemed" | "expired";
      type?: PromoCodeType;
      credits?: number;
      user?: User | null;
    } | null;

    if (!result) return { ok: false, reason: "invalid" };
    if (!result.ok) return { ok: false, reason: result.reason || "invalid" };

    return {
      ok: true,
      type: result.type,
      credits: result.credits || 1,
      user: result.user ?? null,
    };
  } catch (e: any) {
    if (isMissingFunctionError(e))
      return { ok: false, reason: "codes_unavailable" };
    throw e;
  }
};
