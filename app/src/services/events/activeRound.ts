import { supabase } from "../client";
import type { Event } from "../types";
import { isRoundExpired } from "@/utils/roundExpiry";

/**
 * Active memberships of one profile in rounds that were not ended, the one
 * joined last first. The profile is part of the query and not left to the server, because
 * a moderator may read the rounds of everybody.
 */
const activeRounds = (profileId: string, eventColumns: string) =>
  (supabase.from("event_memberships") as any)
    .select(`event_id, joined_at, event:events!event_id!inner(${eventColumns})`)
    .eq("user_id", profileId)
    .eq("status", "active")
    .eq("event.is_active", true)
    .order("joined_at", { ascending: false, nullsFirst: false });

/**
 * Rounds whose time is over stay active until their organizer ends them. They
 * must not hide a running one, so they count only if there is no other.
 */
const preferRunning = <T extends { event: Pick<Event, "expires_at"> }>(
  rounds: T[],
  at?: number,
): T[] => {
  const running = rounds.filter(({ event }) => !isRoundExpired(event, at));
  return running.length > 0 ? running : rounds;
};

/** The round the profile is in: the one it joined last, or null. */
export const getActiveRound = async (
  profileId: string,
): Promise<Event | null> => {
  const { data, error } = await activeRounds(profileId, "*");
  if (error) throw error;
  const rounds: { event: Event }[] = data ?? [];
  return preferRunning(rounds)[0]?.event ?? null;
};

/**
 * Id of the profile's active round that was already running at `at` (ms), or
 * null. While the server is unreachable the app shows a placeholder round
 * instead of the real one; its beers belong to the round it was covering.
 */
export const findRoundRunningAt = async (
  at: number,
  profileId: string,
): Promise<string | null> => {
  const { data, error } = await activeRounds(
    profileId,
    "created_at, expires_at",
  ).lte("event.created_at", new Date(at).toISOString());
  if (error) throw error;
  const rounds = preferRunning<{
    event_id: string;
    joined_at: string;
    event: Pick<Event, "expires_at">;
  }>(data ?? [], at);
  // Joined only after the beer (e.g. offline at the time): the first of those.
  const round =
    rounds.find(({ joined_at }) => Date.parse(joined_at) <= at) ??
    rounds.at(-1);
  return round?.event_id ?? null;
};
