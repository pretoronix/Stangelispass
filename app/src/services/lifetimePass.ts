import { supabase } from "./client";
import { isMissingTableError } from "./helpers";
import type { User } from "./types";
import { logExpected, reportError } from "@/utils/logger";

export type LifetimePassCode = {
  id: string;
  code: string;
  created_by: string | null;
  redeemed_by: string | null;
  redeemed_at: string | null;
  expires_at: string | null;
  created_at: string;
};

/**
 * Lifetime-Pass-Codes sind für den Anon-Key gesperrt (Migration 20261219000100_rls_hardening.sql).
 * Vorher lagen alle Codes offen les- und schreibbar hinter dem im App-Bundle
 * enthaltenen Anon-Key. Ausgabe, Auflistung und Einlösung laufen jetzt über
 * SECURITY-DEFINER-RPCs; der Client bekommt den Bestand nie zu sehen und kann
 * `users.lifetime_pass` auch nicht mehr selbst setzen.
 */

const isMissingFunctionError = (error: any) =>
  !!error &&
  (error.code === "PGRST202" ||
    error.code === "42883" ||
    isMissingTableError(error));

export const listLifetimePassCodes = async (
  createdBy?: string | null,
): Promise<LifetimePassCode[]> => {
  if (!createdBy) return [];

  const { data, error } = await (supabase as any).rpc(
    "list_lifetime_pass_codes",
    { p_created_by: createdBy },
  );

  if (error) {
    if (isMissingFunctionError(error)) {
      logExpected(
        "rpc `list_lifetime_pass_codes` not available. Returning empty codes list.",
        "lifetime_pass",
      );
      return [];
    }
    throw error;
  }
  return (data as LifetimePassCode[]) || [];
};

export const createLifetimePassCode = async (
  createdBy: string,
): Promise<LifetimePassCode | null> => {
  const { data, error } = await (supabase as any).rpc(
    "create_lifetime_pass_code",
    { p_created_by: createdBy },
  );

  if (error) {
    if (isMissingFunctionError(error)) {
      logExpected(
        "rpc `create_lifetime_pass_code` not available. Cannot create code.",
        "lifetime_pass",
      );
      return null;
    }
    throw error;
  }

  return (data as LifetimePassCode) || null;
};

export const redeemLifetimePassCode = async (
  code: string,
  userId: string,
): Promise<{ ok: boolean; reason?: string; user?: User | null }> => {
  const normalizedCode = code.trim().toUpperCase();
  if (!normalizedCode) {
    return { ok: false, reason: "empty_code" };
  }

  const { data, error } = await (supabase as any).rpc(
    "redeem_lifetime_pass_code",
    { p_code: normalizedCode, p_user_id: userId },
  );

  if (error) {
    if (isMissingFunctionError(error)) {
      logExpected(
        "rpc `redeem_lifetime_pass_code` not available. Cannot redeem code.",
        "lifetime_pass",
      );
      return { ok: false, reason: "codes_unavailable" };
    }
    reportError(error as Error, { scope: "lifetime_pass", action: "redeem" });
    return { ok: false, reason: "redeem_failed" };
  }

  const result = data as {
    ok: boolean;
    reason?: string;
    user?: User | null;
  } | null;

  if (!result) return { ok: false, reason: "codes_unavailable" };
  if (!result.ok) return { ok: false, reason: result.reason || "invalid_code" };

  return { ok: true, user: result.user ?? null };
};
