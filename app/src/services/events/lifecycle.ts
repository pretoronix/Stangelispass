import { supabase } from "../client";
import { Event } from "../types";
import { isMissingTableError } from "../helpers";
import { checkCommentText } from "../contentFilter";
import { createLeaderEventSnapshot } from "./leaderSnapshots";
import { reportError } from "@/utils/logger";
import { getPassExpiresAt } from "@/providers/appProviderUtils";

interface StartEventInput {
  name: string;
  userId: string;
  passType: Event["pass_type"];
  beerPrice?: number;
}

export async function startEventInSupabase({
  name,
  userId,
  passType,
  beerPrice,
}: StartEventInput): Promise<Event> {
  const nameCheck = checkCommentText(name);
  if (!nameCheck.ok) {
    throw new Error(nameCheck.message);
  }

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
