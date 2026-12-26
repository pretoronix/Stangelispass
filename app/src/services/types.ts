import { Database } from "@/types/database.types";
import type { EventThemeId } from "@/lib/theme";
import type { DrinkMode, EventTemplateId } from "@/utils/eventPresets";
/**
 * Type definitions for Supabase entities
 * Centralizes all type exports for better organization
 */

export type BadgeType =
  | "hat_trick"
  | "early_bird"
  | "night_owl"
  | "century_club"
  | "first_blood"
  | "weekend_warrior";

// Leader-change and milestone pushes were retired (Guideline 1.4.3); older
// rows may still carry `leader_change` / `milestones` keys, which are ignored.
export type NotificationPrefs = {
  admin_broadcasts: boolean;
  new_round: boolean;
};

export const DEFAULT_NOTIFICATION_PREFS: NotificationPrefs = {
  admin_broadcasts: true,
  new_round: true,
};

export type EventRole = "owner" | "admin" | "member" | "viewer";

export type EventPermissions = {
  canManageEvent: boolean;
  canManageMembers: boolean;
  canManageLogs: boolean;
  canIssueStamps: boolean;
  canCloseEvent: boolean;
  canInvite: boolean;
  canResetEventData: boolean;
};

type UserRow = Database["public"]["Tables"]["users"]["Row"];

/** Known for the own profile only; the user list does not contain them. */
export type OwnPrivateFields = {
  weight_kg?: UserRow["weight_kg"] | null;
  gender?: UserRow["gender"] | null;
  notification_prefs?: NotificationPrefs | null;
};

export type User = Omit<UserRow, keyof OwnPrivateFields> &
  OwnPrivateFields & {
    subscription_tier?: "pilsner" | "craft" | "brewmaster" | "lifetime";
    lifetime_pass?: boolean;
    lifetime_pass_granted_at?: string | null;
    lifetime_pass_code?: string | null;
    free_event_credits?: number | null;
    paid_event_credits_day?: number | null;
    paid_event_credits_weekend?: number | null;
  };

export type Event = {
  id: string;
  name: string;
  created_by: string;
  is_active: boolean;
  pass_type: "free" | "day" | "week" | "year";
  expires_at: string;
  created_at: string;
  beer_price?: number; // Price per drink in CHF (default: 5.00)
  vip_user_id?: string | null;
  vip_title?: string | null;
  event_template?: EventTemplateId | null;
  drink_mode?: DrinkMode | null;
  accent_theme?: EventThemeId | null;
  meeting_point?: string | null;
  meeting_point_note?: string | null;
  meeting_point_updated_at?: string | null;
};

export type EventMembership = {
  id: string;
  event_id: string;
  user_id: string;
  role: EventRole;
  status: "active" | "invited" | "removed";
  invited_by: string | null;
  joined_at: string;
  created_at: string;
  safe_home_at?: string | null;
  user?: Pick<User, "id" | "name" | "is_admin"> | null;
};

export type EventGameStats = {
  event_id: string;
  user_id: string;
  beer_count: number;
  points: number;
  streak_count: number;
  longest_streak: number;
  last_beer_at: string | null;
  lead_changes: number;
  user?: Pick<User, "id" | "name" | "is_admin"> | null;
};

export type EventLeaderState = {
  /** Missing in answers of a server without 20261224000500. */
  id?: string;
  event_id: string;
  user_id: string | null;
  beer_count: number;
  updated_at: string;
  user?: Pick<User, "id" | "name" | "is_admin"> | null;
};

export type EventLeaderSnapshot = {
  id: string;
  event_id: string;
  leader_id: string | null;
  leader_beer_count: number;
  leader_points: number;
  leader_last_beer_at: string | null;
  leaderboard:
    | {
        user_id: string;
        name: string;
        beer_count: number;
        points?: number;
        last_beer_at?: string | null;
      }[]
    | null;
  snapshot_at: string;
  created_at: string;
};

export type Beer = Database["public"]["Tables"]["beers"]["Row"] & {
  event_id?: string;
  user?: Pick<User, "id" | "name" | "is_admin"> | null;
  added_by_user?: Pick<User, "id" | "name" | "is_admin"> | null;
};

export type BeerStamp = {
  id: string;
  user_id: string;
  event_id: string;
  issued_by: string | null;
  consumed_by: string | null;
  consumed_at: string | null;
  expires_at: string;
  created_at: string;
};

export type BeerStampIssueResult = {
  stamp: BeerStamp | null;
  fallbackLegacy: boolean;
};

export type Achievement = {
  id: string;
  user_id: string;
  badge_type: BadgeType;
  created_at: string;
};

export type Comment = {
  id: string;
  beer_id: string;
  user_id: string;
  text: string;
  created_at: string;
  updated_at: string;
  user?: Pick<User, "id" | "name" | "is_admin"> | null;
  beer?: Pick<Beer, "id" | "user_id" | "event_id"> | null;
};

export type CommentInput = {
  /** Client-generated; sending it again cannot store a second comment. */
  id?: string;
  beer_id: string;
  user_id: string;
  text: string;
};

export type CommentUpdate = {
  text: string;
};

export type ReactionEmoji =
  | "prost"
  | "cheers"
  | "ring"
  | "crown"
  | "laugh"
  | "fire"
  | "clap";

export type BeerReaction = {
  id: string;
  beer_id: string;
  event_id: string | null;
  user_id: string;
  emoji: ReactionEmoji;
  created_at: string;
};
