import { supabase } from "../client";
import { Event } from "../types";
import { checkCommentText } from "../contentFilter";
import { createLeaderEventSnapshot } from "./leaderSnapshots";
import { reportError } from "@/utils/logger";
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

const isMissingRpcSignatureError = (
  error: { code?: string } | null | undefined,
) => error?.code === "PGRST202" || error?.code === "42883";

const isMissingPresetColumnError = (
  error: { code?: string; message?: string } | null | undefined,
) =>
  error?.code === "42703" ||
  error?.code === "PGRST204" ||
  /event_template|drink_mode|accent_theme/i.test(String(error?.message ?? ""));

/** The server declined the start; repeating the same request is pointless. */
const startRejected = (reason: string, message?: string) =>
  Object.assign(
    new Error(
      message ?? START_REJECTED_MESSAGES[reason] ?? "Round start rejected",
    ),
    { startRejection: reason },
  );

export const getStartRejection = (error: unknown): string | undefined =>
  (error as { startRejection?: string } | null)?.startRejection;

export const createStartRequestId = createUuid;

/**
 * Starts a round of a profile this device owns. Anybody may start one; the
 * server spends the pass and creates the event in one transaction (ADR 0011).
 */
export async function startEventInSupabase(
  input: StartEventInput,
): Promise<Event> {
  if (!checkCommentText(input.name).ok) {
    throw startRejected("objectionable_name");
  }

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
      ({ data, error } = await (supabase as any).rpc(
        "start_round",
        baseParams,
      ));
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

/**
 * Extends a one-day round to 3 days. Resolves to false when the server says it
 * is too late. Repeating it changes nothing.
 */
export async function extendRoundInSupabase(eventId: string): Promise<boolean> {
  const { data, error } = await (supabase as any).rpc("extend_round", {
    p_event_id: eventId,
  });
  if (error) throw error;
  return data?.ok === true;
}

/**
 * Closes the round. The server counts the beers, stores the champion and closes
 * in one transaction (`close_round`), so a round never closes without one.
 */
export async function closeEventInSupabase(activeEvent: Event): Promise<void> {
  try {
    await createLeaderEventSnapshot(activeEvent.id);
  } catch (snapshotError) {
    reportError(snapshotError as Error, {
      scope: "app_provider",
      action: "leader_snapshot",
    });
  }

  const { data, error } = await (supabase as any).rpc("close_round", {
    p_event_id: activeEvent.id,
  });
  if (error) throw error;
  if (!data?.ok) throw new Error("The round was not closed.");
}
