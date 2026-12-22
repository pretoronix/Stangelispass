import { supabase } from "../client";

/**
 * Id of the active round that was already running at `at` (ms), or null.
 * While the server is unreachable the app shows a placeholder round instead of
 * the real one; its beers belong to the round it was covering.
 */
export const findRoundRunningAt = async (
  at: number,
): Promise<string | null> => {
  const { data, error } = await (supabase.from("events") as any)
    .select("id")
    .eq("is_active", true)
    .lte("created_at", new Date(at).toISOString())
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw error;
  return data?.id ?? null;
};
