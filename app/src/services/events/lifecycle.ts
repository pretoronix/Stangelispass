import { supabase } from "../client";
import { Event } from "../types";
import { isMissingTableError } from "../helpers";
import {
  checkCommentText,
  OBJECTIONABLE_CONTENT_MESSAGE,
} from "../contentFilter";
import { createLeaderEventSnapshot } from "./leaderSnapshots";
import { reportError } from "@/utils/logger";
import { getPassExpiresAt } from "@/providers/appProviderUtils";
import { isPaymentsUiOnly } from "@/config/payments";

interface StartEventInput {
  name: string;
  userId: string;
  passType: Event["pass_type"];
  beerPrice?: number;
  /** Repeating a start with the same id never spends a second pass. */
  requestId?: string;
}

/** Reasons of `start_round` (20261221001000_start_round.sql). */
const START_REJECTED_MESSAGES: Record<string, string> = {
  no_credits: "NO_EVENT_CREDITS",
  not_allowed: "Only admins can start a round",
  objectionable_name: OBJECTIONABLE_CONTENT_MESSAGE,
  invalid_name: "The round name is empty or too long",
  invalid_pass_type: "This event pass type is not available",
  invalid_price: "The beer price is not valid",
  request_used: "This round was already closed",
};

/** The server declined the start; repeating the same request is pointless. */
const startRejected = (reason: string, message?: string) =>
  Object.assign(
    new Error(message ?? START_REJECTED_MESSAGES[reason] ?? "Round start rejected"),
    { startRejection: reason },
  );

export const getStartRejection = (error: unknown): string | undefined =>
  (error as { startRejection?: string } | null)?.startRejection;

/** UUID v4. Only has to be unique per profile, so Math.random is enough. */
export const createStartRequestId = (): string =>
  "xxxxxxxx-xxxx-4xxx-8xxx-xxxxxxxxxxxx".replace(/x/g, () =>
    Math.floor(Math.random() * 16).toString(16),
  );

/**
 * Starts a round. The server checks the permission, spends the pass and creates
 * the event in one transaction (ADR 0011).
 */
export async function startEventInSupabase(
  input: StartEventInput,
): Promise<Event> {
  const nameCheck = checkCommentText(input.name);
  if (!nameCheck.ok) {
    throw startRejected("objectionable_name", nameCheck.message);
  }
  if (isPaymentsUiOnly()) return insertEventWithoutPass(input);

  const { data, error } = await (supabase as any).rpc("start_round", {
    p_user_id: input.userId,
    p_name: input.name,
    p_pass_type: input.passType,
    p_request_id: input.requestId ?? createStartRequestId(),
    p_beer_price: input.beerPrice ?? null,
  });

  if (error) {
    // No fallback to "spend a pass, then insert": that can lose a paid pass.
    if (error.code === "PGRST202" || error.code === "42883") {
      throw startRejected(
        "unavailable",
        "The server cannot start rounds yet: migration 20261221001000 is missing.",
      );
    }
    throw error;
  }
  if (data && !data.ok) throw startRejected(data.reason);
  if (!data?.event?.id) {
    throw new Error(
      "Failed to create event: Supabase returned no data. Check database connection and migrations (start_round).",
    );
  }
  return data.event as Event;
}

/** Development preview (EXPO_PUBLIC_PAYMENTS_MODE=ui_only): no pass is spent. */
async function insertEventWithoutPass({
  name,
  userId,
  passType,
  beerPrice,
}: StartEventInput): Promise<Event> {
  let resolvedPassType: Event["pass_type"] = passType;

  if (passType !== "free") {
    try {
      const { count, error: countError } = await (
        supabase.from("events") as any
      ).select("*", { count: "exact", head: true });
      if (countError) {
        if (!isMissingTableError(countError)) {
          throw countError;
        }
      } else if ((count as number) === 0) {
        resolvedPassType = "free";
      }
    } catch (countErr) {
      reportError(countErr as Error, {
        scope: "app_provider",
        action: "resolve_pass_type",
      });
    }
  }

  const { data, error } = await (supabase.from("events") as any)
    .insert({
      name,
      created_by: userId,
      is_active: true,
      pass_type: resolvedPassType,
      beer_price: beerPrice ?? 5.0,
      expires_at: getPassExpiresAt(resolvedPassType),
    })
    .select()
    .single();

  if (error) {
    throw error;
  }

  if (!data || !(data as any).id) {
    throw new Error(
      "Failed to create event: Supabase returned no data. Check database connection, migrations (beer_price), and RLS policies.",
    );
  }

  return data as Event;
}

export async function closeEventInSupabase(activeEvent: Event): Promise<void> {
  const { data: eventBeers, error: countError } = await (
    supabase.from("beers") as any
  )
    .select("user_id")
    .eq("event_id", activeEvent.id);

  if (countError) {
    reportError(countError as Error, {
      scope: "app_provider",
      action: "close_event_count_beers",
    });
  } else if (Array.isArray(eventBeers) && eventBeers.length > 0) {
    const beerCounts = new Map<string, number>();
    for (const row of eventBeers) {
      if (!row?.user_id) continue;
      beerCounts.set(row.user_id, (beerCounts.get(row.user_id) || 0) + 1);
    }

    let winnerId: string | null = null;
    let winnerCount = 0;
    for (const [userId, count] of beerCounts.entries()) {
      if (count > winnerCount) {
        winnerId = userId;
        winnerCount = count;
      }
    }

    if (winnerId && winnerCount > 0) {
      const { error: wallError } = await (
        supabase.from("wall_of_fame") as any
      ).insert({
        event_id: activeEvent.id,
        winner_id: winnerId,
        total_stängeli: winnerCount,
      });

      if (wallError && wallError.code !== "23505") {
        reportError(wallError as Error, {
          scope: "app_provider",
          action: "wall_of_fame_insert",
        });
      }
    }
  }

  try {
    await createLeaderEventSnapshot(activeEvent.id);
  } catch (snapshotError) {
    reportError(snapshotError as Error, {
      scope: "app_provider",
      action: "leader_snapshot",
    });
  }

  const { error } = await (supabase.from("events") as any)
    .update({ is_active: false } as Partial<Event>)
    .eq("id", activeEvent.id);

  if (error) {
    throw error;
  }
}
