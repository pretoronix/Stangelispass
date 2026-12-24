import { supabase } from "./client";
import { User, NotificationPrefs, DEFAULT_NOTIFICATION_PREFS } from "./types";
import { checkCommentText } from "./contentFilter";
import { PUBLIC_USER_COLUMNS } from "./userColumns";
import { logExpected } from "@/utils/logger";
import {
  escapeLikePattern,
  MAX_NAME_LENGTH,
  UserNameError,
} from "@/utils/userName";

// Re-export types for convenience
export type { User, NotificationPrefs } from "./types";
export { DEFAULT_NOTIFICATION_PREFS } from "./types";

/**
 * User operations module
 * Handles all user-related database operations
 */

export const getUsers = async (): Promise<User[]> => {
  const from = (supabase as any).from && (supabase as any).from("users");
  if (!from || typeof from.select !== "function") {
    // Supabase noop client or incompatible client — return safe default
    return [];
  }
  const { data, error } = await from
    .select(PUBLIC_USER_COLUMNS)
    .order("name");

  if (error) {
    if ((error as any).code === "PGRST205") {
      logExpected(
        "table `users` not found. Returning empty users list.",
        "users",
      );
      return [];
    }
    throw error;
  }

  return data || [];
};

const validateUserName = (rawName: string): string => {
  const name = rawName.trim();
  if (!name) throw new UserNameError("Please enter a name.");
  if (name.length > MAX_NAME_LENGTH) {
    throw new UserNameError(
      `Names can have at most ${MAX_NAME_LENGTH} characters.`,
    );
  }
  if (!checkCommentText(name).ok) {
    throw new UserNameError(
      "This name contains language that isn't allowed here. Please choose another one.",
    );
  }
  return name;
};

const nameTaken = (name: string) =>
  new UserNameError(
    `There is already a member called "${name}". Please choose another name.`,
  );

/** Throws a UserNameError when the name is not allowed or already in use. */
export const addUser = async (
  rawName: string,
  isAdmin: boolean = false,
): Promise<User | null> => {
  const name = validateUserName(rawName);

  // The unique constraint on the server is case-sensitive.
  let existing: { name: string } | undefined;
  try {
    const { data } = await (supabase.from("users") as any)
      .select("name")
      .ilike("name", escapeLikePattern(name))
      .limit(1);
    existing = data?.[0];
  } catch (_e) {
    // Without an answer the server still rejects an identical name.
  }
  if (existing) throw nameTaken(existing.name);

  let shouldBeAdmin = isAdmin;
  try {
    // Ensure first user in an empty project becomes admin by default.
    const { count, error } = await (supabase.from("users") as any).select(
      "id",
      {
        count: "exact",
        head: true,
      },
    );
    if (!error && Number(count || 0) === 0) {
      shouldBeAdmin = true;
    }
  } catch (_e) {
    // Ignore pre-check failures and continue with requested role.
  }

  const { data, error } = await (supabase.from("users") as any)
    .insert({ name, is_admin: shouldBeAdmin })
    .select(PUBLIC_USER_COLUMNS)
    .single();

  if (error) {
    if ((error as any).code === "PGRST205") {
      logExpected("table `users` not found. addUser skipped.", "users");
      return null;
    }
    if ((error as any).code === "23505") throw nameTaken(name);
    throw error;
  }
  return data;
};

export const updateUser = async (
  userId: string,
  updates: Partial<User>,
): Promise<User | null> => {
  const sanitizedUpdates =
    updates.name !== undefined || "name" in updates
      ? { ...updates, name: validateUserName(String(updates.name ?? "")) }
      : updates;
  const { data, error } = await (supabase.from("users") as any)
    .update(sanitizedUpdates)
    .eq("id", userId)
    .select(PUBLIC_USER_COLUMNS)
    .single();

  if (error) {
    if ((error as any).code === "PGRST205") {
      logExpected("table `users` not found. updateUser skipped.", "users");
      return null;
    }
    throw error;
  }
  return data || null;
};

export const normalizeNotificationPrefs = (input: any): NotificationPrefs => {
  const prefs = input && typeof input === "object" ? input : {};
  const adminBroadcasts =
    typeof prefs.admin_broadcasts === "boolean"
      ? prefs.admin_broadcasts
      : DEFAULT_NOTIFICATION_PREFS.admin_broadcasts;

  const newRound =
    typeof prefs.new_round === "boolean"
      ? prefs.new_round
      : DEFAULT_NOTIFICATION_PREFS.new_round;

  return {
    admin_broadcasts: adminBroadcasts,
    new_round: newRound,
  };
};
