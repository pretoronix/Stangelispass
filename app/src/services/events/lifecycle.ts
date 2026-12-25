import { supabase } from "../client";
import { Event } from "../types";
import { isMissingTableError } from "../helpers";
import { checkCommentText } from "../contentFilter";
import { createLeaderEventSnapshot } from "./leaderSnapshots";
import { reportError } from "@/utils/logger";
import { getPassExpiresAt } from "@/providers/appProviderUtils";
import { isPaymentsUiOnly } from "@/config/payments";
import { createUuid } from "@/utils/uuid";
import { DEFAULT_EVENT_THEME, type EventThemeId } from "@/lib/theme";
import {
  DEFAULT_DRINK_MODE,
  DEFAULT_EVENT_TEMPLATE,
  normalizeDrinkMode,
  normalizeEventTemplate,
  normalizeEventTheme,
  type DrinkMode,
  type EventTemplateId,
} from "@/utils/eventPresets";

export interface StartEventInput {
  name: string;
  userId: string;
  passType: Event["pass_type"];
  beerPrice?: number;
  /** Repeating a start with the same id never spends a second pass. */
  requestId?: string;
  eventTemplate?: EventTemplateId;
  drinkMode?: DrinkMode;
  accentTheme?: EventThemeId;
}

/** Reasons of `start_round` (20261221001000_start_round.sql / 20261225000300). */
const START_REJECTED_MESSAGES: Record<string, string> = {
  no_credits: "NO_EVENT_CREDITS",
  not_allowed: "Only admins can start a round",
  objectionable_name:
    "The round name contains language that isn't allowed here. Please choose another one.",
  invalid_name: "The round name is empty or too long",
  invalid_pass_type: "This event pass type is not available",
  invalid_price: "The beer price is not valid",
  invalid_event_template: "This event template is not available",
  invalid_drink_mode: "This drink profile is not available",
  invalid_accent_theme: "This event theme is not available",
  request_used: "This round was already closed",
};

const isMissingRpcSignatureError = (error: { code?: string } | null | undefined) =>
  error?.code === "PGRST202" || error?.code === "42883";

const isMissingPresetColumnError = (
  error: { code?: string; message?: string } | null | undefined,
) =>
  error?.code === "42703" ||
  error?.code === "PGRST204" ||
  /event_template|drink_mode|accent_theme/i.test(String(error?.message ?? ""));

/** The server declined the start; repeating the same request is pointless. */
const startRejected = (reason: string, message?: string) =>
  Object.assign(
    new Error(message ?? START_REJECTED_MESSAGES[reason] ?? "Round start rejected"),
    { startRejection: reason },
  );

export const getStartRejection = (error: unknown): string | undefined =>
  (error as { startRejection?: string } | null)?.startRejection;

export const createStartRequestId = createUuid;

/**
 * Starts a round. The server checks the permission, spends the pass and creates
 * the event in one transaction (ADR 0011).
 */
export async function startEventInSupabase(
  input: StartEventInput,
): Promise<Event> {
  if (!checkCommentText(input.name).ok) {
    throw startRejected("objectionable_name");
  }
  if (isPaymentsUiOnly()) return insertEventWithoutPass(input);

  const resolvedTemplate = normalizeEventTemplate(input.eventTemplate);
  const resolvedDrinkMode = normalizeDrinkMode(input.drinkMode);
  const resolvedAccentTheme = normalizeEventTheme(input.accentTheme);
  const hasCustomPresets =
    resolvedTemplate !== DEFAULT_EVENT_TEMPLATE ||
    resolvedDrinkMode !== DEFAULT_DRINK_MODE ||
    resolvedAccentTheme !== DEFAULT_EVENT_THEME;

  const baseParams = {
    p_user_id: input.userId,
    p_name: input.name,
    p_pass_type: input.passType,
    p_request_id: input.requestId ?? createStartRequestId(),
    p_beer_price: input.beerPrice ?? null,
  };

  let data: any;
  let error: any;
  let usedLegacyRpcFallback = false;

  if (hasCustomPresets) {
    ({ data, error } = await (supabase as any).rpc("start_round", {
      ...baseParams,
      p_event_template: resolvedTemplate,
      p_drink_mode: resolvedDrinkMode,
      p_accent_theme: resolvedAccentTheme,
    }));

    // Older server without migration 20261225000300: retry with the 5-param
    // signature and attach the selected presets client-side.
    if (error && isMissingRpcSignatureError(error)) {
      usedLegacyRpcFallback = true;
      ({ data, error } = await (supabase as any).rpc("start_round", baseParams));
    }
  } else {
    ({ data, error } = await (supabase as any).rpc("start_round", baseParams));
  }

  if (error) {
    // No fallback to "spend a pass, then insert": that can lose a paid pass.
    if (isMissingRpcSignatureError(error)) {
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
  if (usedLegacyRpcFallback) {
    return {
      ...(data.event as Event),
      event_template: resolvedTemplate,
      drink_mode: resolvedDrinkMode,
      accent_theme: resolvedAccentTheme,
    };
  }
  return data.event as Event;
}

/** Development preview (EXPO_PUBLIC_PAYMENTS_MODE=ui_only): no pass is spent. */
async function insertEventWithoutPass({
  name,
  userId,
  passType,
  beerPrice,
  eventTemplate,
  drinkMode,
  accentTheme,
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

  const resolvedTemplate = normalizeEventTemplate(eventTemplate);
  const resolvedDrinkMode = normalizeDrinkMode(drinkMode);
  const resolvedAccentTheme = normalizeEventTheme(accentTheme);
  const hasCustomPresets =
    resolvedTemplate !== DEFAULT_EVENT_TEMPLATE ||
    resolvedDrinkMode !== DEFAULT_DRINK_MODE ||
    resolvedAccentTheme !== DEFAULT_EVENT_THEME;

  const basePayload = {
    name,
    created_by: userId,
    is_active: true,
    pass_type: resolvedPassType,
    beer_price: beerPrice ?? 5.0,
    expires_at: getPassExpiresAt(resolvedPassType),
  };

  let data: any;
  let error: any;
  let usedLegacyInsertFallback = false;

  if (hasCustomPresets) {
    ({ data, error } = await (supabase.from("events") as any)
      .insert({
        ...basePayload,
        event_template: resolvedTemplate,
        drink_mode: resolvedDrinkMode,
        accent_theme: resolvedAccentTheme,
      })
      .select()
      .single());

    if (error && isMissingPresetColumnError(error)) {
      usedLegacyInsertFallback = true;
      ({ data, error } = await (supabase.from("events") as any)
        .insert(basePayload)
        .select()
        .single());
    }
  } else {
    ({ data, error } = await (supabase.from("events") as any)
      .insert(basePayload)
      .select()
      .single());
  }

  if (error) {
    throw error;
  }

  if (!data || !(data as any).id) {
    throw new Error(
      "Failed to create event: Supabase returned no data. Check database connection, migrations (beer_price), and RLS policies.",
    );
  }

  if (usedLegacyInsertFallback) {
    return {
      ...(data as Event),
      event_template: resolvedTemplate,
      drink_mode: resolvedDrinkMode,
      accent_theme: resolvedAccentTheme,
    };
  }

  return data as Event;
}

export async function closeEventInSupabase(activeEvent: Event): Promise<void> {
  const PAGE_SIZE = 1000;
  const MAX_PAGES = 50;
  const eventBeers: { user_id?: string; created_at?: string }[] = [];
  let countError: any = null;

  for (let page = 0; page < MAX_PAGES; page++) {
    let query = (supabase.from("beers") as any)
      .select("user_id, created_at")
      .eq("event_id", activeEvent.id);
    if (typeof query?.order === "function") {
      query = query
        .order("created_at", { ascending: true })
        .order("id", { ascending: true });
    }
    const supportsRange = typeof query?.range === "function";
    if (supportsRange) {
      const offset = page * PAGE_SIZE;
      query = query.range(offset, offset + PAGE_SIZE - 1);
    }
    const { data, error } = await query;
    if (error) {
      countError = error;
      break;
    }
    if (!Array.isArray(data) || data.length === 0) break;
    eventBeers.push(...data);
    if (!supportsRange || data.length < PAGE_SIZE) break;
  }

  if (countError) {
    reportError(countError as Error, {
      scope: "app_provider",
      action: "close_event_count_beers",
    });
  } else if (eventBeers.length > 0) {
    const stats = new Map<string, { count: number; lastTs: number }>();
    for (const row of eventBeers) {
      if (!row?.user_id) continue;
      const parsed = row.created_at ? Date.parse(row.created_at) : NaN;
      const ts = Number.isFinite(parsed) ? parsed : Number.POSITIVE_INFINITY;
      const prev = stats.get(row.user_id);
      if (prev) {
        prev.count += 1;
        // Keep the latest beer timestamp for the user (ignore unknown timestamps
        // if we already have a real timestamp).
        if (ts !== Number.POSITIVE_INFINITY) {
          prev.lastTs =
            prev.lastTs === Number.POSITIVE_INFINITY
              ? ts
              : Math.max(prev.lastTs, ts);
        }
      } else {
        stats.set(row.user_id, { count: 1, lastTs: ts });
      }
    }

    // Deterministic winner: count DESC, last beer timestamp ASC, userId ASC.
    let winnerId: string | null = null;
    let winnerCount = 0;
    let winnerLastTs = Number.POSITIVE_INFINITY;
    for (const [userId, s] of stats.entries()) {
      const isBetter =
        s.count > winnerCount ||
        (s.count === winnerCount &&
          (s.lastTs < winnerLastTs ||
            (s.lastTs === winnerLastTs &&
              (winnerId === null || userId < winnerId))));
      if (isBetter) {
        winnerId = userId;
        winnerCount = s.count;
        winnerLastTs = s.lastTs;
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
