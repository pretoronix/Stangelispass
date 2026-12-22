/**
 * The only place that lists which `users` columns the app reads for any
 * profile. Weight, gender and notification settings are private: they are read
 * for the own profile only, through getOwnPrivateFields().
 */
export const PUBLIC_USER_COLUMNS =
  "id, name, is_admin, subscription_tier, lifetime_pass, free_event_credits, paid_event_credits_day, paid_event_credits_weekend, created_at";

/** Author details joined to beers, wall of fame entries etc. */
export const USER_REF_COLUMNS = "id, name, is_admin";
