import { supabase, isSupabaseConfigured } from "./client";
import { reportError } from "@/utils/logger";
import { checkCommentText } from "./contentFilter";

export interface VipQuote {
  id: string;
  event_id: string;
  author_id: string | null;
  quote: string;
  created_at: string;
}

const MISSING_SCHEMA_CODES = new Set(["PGRST205", "42P01", "PGRST202"]);
const isMissingSchemaError = (err: any) =>
  !!err?.code && MISSING_SCHEMA_CODES.has(err.code);

export const VIP_TITLE_PRESETS = [
  "Bride",
  "Groom",
  "Bride & Groom",
  "Maid of Honor",
  "Best Man",
  "Birthday VIP",
  "Legend",
];

export async function getVipQuotes(eventId: string): Promise<VipQuote[]> {
  if (!isSupabaseConfigured || !eventId) return [];
  try {
    const { data, error } = await (supabase as any)
      .from("event_vip_quotes")
      .select("*")
      .eq("event_id", eventId)
      .order("created_at", { ascending: false });

    if (error) {
      if (isMissingSchemaError(error)) return [];
      throw error;
    }
    return (data ?? []) as VipQuote[];
  } catch (e) {
    reportError(e as Error, {
      scope: "vip_spotlight",
      action: "get_vip_quotes",
      metadata: { eventId },
    });
    return [];
  }
}

export async function setEventVip(params: {
  eventId: string;
  callerId: string;
  vipUserId: string | null;
  vipTitle?: string;
}): Promise<{ success: boolean; error?: string }> {
  const title = (params.vipTitle ?? "VIP").trim();
  if (params.vipUserId && title.length > 40) {
    return { success: false, error: "Title must be 40 characters or fewer." };
  }
  if (params.vipUserId && title) {
    const check = checkCommentText(title);
    if (!check.ok) {
      return { success: false, error: check.message };
    }
  }
  if (!isSupabaseConfigured) {
    return { success: false, error: "VIP Spotlight requires a server connection." };
  }
  try {
    const { error } = await (supabase as any).rpc("set_event_vip", {
      p_event_id: params.eventId,
      p_caller_id: params.callerId,
      p_vip_user_id: params.vipUserId,
      p_vip_title: params.vipUserId ? title || "VIP" : null,
    });
    if (error) {
      return {
        success: false,
        error: isMissingSchemaError(error)
          ? "VIP Spotlight is not enabled on the server yet."
          : error.message || "Could not update VIP.",
      };
    }
    return { success: true };
  } catch (e: any) {
    reportError(e as Error, { scope: "vip_spotlight", action: "set_event_vip" });
    return { success: false, error: e?.message || "Could not update VIP." };
  }
}

export async function addVipQuote(params: {
  eventId: string;
  authorId: string;
  quote: string;
}): Promise<{ quote: VipQuote | null; error?: string }> {
  const trimmed = params.quote.trim();
  if (trimmed.length < 1 || trimmed.length > 240) {
    return { quote: null, error: "Quote must be 1 to 240 characters." };
  }
  const check = checkCommentText(trimmed);
  if (!check.ok) {
    return { quote: null, error: check.message };
  }
  if (!isSupabaseConfigured) {
    return { quote: null, error: "Quote wall requires a server connection." };
  }
  try {
    const { data, error } = await (supabase as any).rpc("add_event_vip_quote", {
      p_event_id: params.eventId,
      p_author_id: params.authorId,
      p_quote: trimmed,
    });
    if (error) {
      return {
        quote: null,
        error: isMissingSchemaError(error)
          ? "Quote wall is not enabled on the server yet."
          : error.message || "Could not save quote.",
      };
    }
    return { quote: data as VipQuote };
  } catch (e: any) {
    reportError(e as Error, { scope: "vip_spotlight", action: "add_vip_quote" });
    return { quote: null, error: e?.message || "Could not save quote." };
  }
}

export async function deleteVipQuote(
  quoteId: string,
  callerId: string,
): Promise<{ success: boolean; error?: string }> {
  if (!isSupabaseConfigured) {
    return { success: false, error: "Quote wall requires a server connection." };
  }
  try {
    const { error } = await (supabase as any).rpc("delete_event_vip_quote", {
      p_quote_id: quoteId,
      p_caller_id: callerId,
    });
    if (error) {
      return { success: false, error: error.message || "Could not delete quote." };
    }
    return { success: true };
  } catch (e: any) {
    reportError(e as Error, { scope: "vip_spotlight", action: "delete_vip_quote" });
    return { success: false, error: e?.message || "Could not delete quote." };
  }
}
