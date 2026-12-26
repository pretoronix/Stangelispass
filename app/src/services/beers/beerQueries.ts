import { supabase } from "../client";
import { Beer, Achievement } from "../types";
import { isMissingColumnError, isMissingTableError } from "../helpers";
import { logMissingTable } from "./beerUtils";
import { getEventMembers } from "@/services/events/memberships";
import { USER_REF_COLUMNS } from "../userColumns";

type BeerQueryOptions = {
  limit?: number;
  cursor?: string;
  cursorId?: string;
};

export const getBeers = async (
  eventId?: string,
  options?: BeerQueryOptions,
): Promise<Beer[]> => {
  let query = supabase
    .from("beers")
    .select(
      `
            *,
            user:users!user_id(${USER_REF_COLUMNS}),
            added_by_user:users!added_by(${USER_REF_COLUMNS})
        `,
    )
    .order("created_at", { ascending: false })
    // Tie-breaker: must match the `cursorId` filter below.
    .order("id", { ascending: false });

  if (eventId) {
    query = query.eq("event_id", eventId);
  }

  if (options?.cursor && options?.cursorId) {
    query = query.or(
      `created_at.lt.${options.cursor},and(created_at.eq.${options.cursor},id.lt.${options.cursorId})`,
    );
  } else if (options?.cursor) {
    query = query.lt("created_at", options.cursor);
  }

  if (options?.limit) {
    query = query.limit(options.limit);
  }

  const { data, error } = await query;

  if (error) {
    if (isMissingTableError(error)) {
      logMissingTable("beers", "Returning empty beers list (expected)");
      return [];
    }
    throw error;
  }
  return (data as unknown as Beer[]) || [];
};

const PAGE_SIZE = 1000;
const MAX_PAGES = 50;

export const fetchAllPages = async <T>(
  buildQuery: () => any,
): Promise<{ data: T[]; error: any }> => {
  const rows: T[] = [];
  for (let page = 0; page < MAX_PAGES; page++) {
    const baseQuery = buildQuery();
    const supportsRange = typeof baseQuery?.range === "function";
    const query = supportsRange
      ? baseQuery.range(page * PAGE_SIZE, (page + 1) * PAGE_SIZE - 1)
      : baseQuery;
    const { data, error } = await query;
    if (error) return { data: [], error };
    if (!Array.isArray(data) || data.length === 0) break;
    rows.push(...(data as T[]));
    if (!supportsRange || data.length < PAGE_SIZE) break;
  }
  return { data: rows, error: null };
};

/** A beer with the drink mode of its round; the round may be missing. */
export type UserBeer = Beer & {
  event?: { drink_mode?: string | null } | null;
};

export const getBeersByUser = async (userId: string): Promise<UserBeer[]> => {
  const fetchBeers = (columns: string) =>
    fetchAllPages<UserBeer>(() => {
      const base = (supabase.from("beers") as any)
        .select(columns)
        .eq("user_id", userId)
        // Read newest first with a stable tie-breaker so pagination never skips
        // or duplicates rows. Callers get them oldest first.
        .order("created_at", { ascending: false });
      return typeof base.order === "function"
        ? base.order("id", { ascending: false })
        : base;
    });

  let { data, error } = await fetchBeers("*, event:events!event_id(drink_mode)");
  // Older server without migration 20261225000300.
  if (error && isMissingColumnError(error)) {
    ({ data, error } = await fetchBeers("*"));
  }

  if (error) {
    if (isMissingTableError(error)) {
      logMissingTable("beers", "Returning empty beers list (expected)");
      return [];
    }
    throw error;
  }
  return [...data].reverse();
};

export const removeBeer = async (beerId: string): Promise<void> => {
  const { data, error } = await supabase
    .from("beers")
    .delete()
    .eq("id", beerId)
    .select("id");

  if (error) {
    if (isMissingTableError(error)) {
      logMissingTable("beers", "removeBeer skipped (expected)");
      return;
    }
    throw error;
  }
  if (data?.length) return;

  // The server skips a beer the caller may not remove, without an error. It also
  // finds none when the beer is already gone, which is what the caller wanted.
  // (Somebody just removed from the round cannot see it either; the reload that
  // follows every removal puts that right.)
  const { data: kept, error: lookupError } = await supabase
    .from("beers")
    .select("id")
    .eq("id", beerId)
    .maybeSingle();
  if (lookupError) throw lookupError;
  if (kept) {
    throw Object.assign(new Error("Not allowed to remove this beer"), {
      code: "42501",
    });
  }
};

export const getBeerCountByUser = async (
  eventId?: string,
): Promise<
  { userId: string; name: string; count: number; isAdmin: boolean }[]
> => {
  const { data: users, error: usersError } = await (
    supabase.from("users") as any
  ).select("id,name,is_admin");

  if (usersError) {
    if (isMissingTableError(usersError)) {
      logMissingTable("users", "Returning empty beer counts (expected)");
      return [];
    }
    throw usersError;
  }

  const { data: beers, error: beersError } = await fetchAllPages<any>(() => {
    let beersQuery = (supabase.from("beers") as any).select("user_id");
    if (eventId) {
      beersQuery = beersQuery.eq("event_id", eventId);
    }
    if (typeof beersQuery?.order === "function") {
      beersQuery = beersQuery.order("id", { ascending: true });
    }
    return beersQuery;
  });
  const safeUsers =
    (users as { id: string; name: string; is_admin: boolean }[] | null) || [];
  if (beersError) {
    if (isMissingTableError(beersError)) {
      logMissingTable("beers", "Returning zero beer counts (expected)");
      return safeUsers.map((u) => ({
        userId: u.id,
        name: u.name,
        count: 0,
        isAdmin: !!u.is_admin,
      }));
    }
    throw beersError;
  }

  const counts = new Map<string, number>();
  for (const row of beers || []) {
    const key = (row as any).user_id as string;
    counts.set(key, (counts.get(key) || 0) + 1);
  }

  return safeUsers.map((u) => ({
    userId: u.id,
    name: u.name,
    count: counts.get(u.id) || 0,
    isAdmin: !!u.is_admin,
  }));
};

export const getBeerCountByEventMembers = async (
  eventId: string,
): Promise<
  { userId: string; name: string; count: number; isAdmin: boolean }[]
> => {
  const members = await getEventMembers(eventId);
  const memberUsers = members
    .map((member) => member.user)
    .filter(
      (user): user is { id: string; name: string; is_admin: boolean } =>
        !!user?.id,
    );

  const { data: beers, error: beersError } = await fetchAllPages<any>(() => {
    const query = (supabase.from("beers") as any)
      .select("user_id, user:users!user_id(id,name,is_admin)")
      .eq("event_id", eventId);
    return typeof query?.order === "function"
      ? query.order("id", { ascending: true })
      : query;
  });

  if (beersError) {
    if (isMissingTableError(beersError)) {
      logMissingTable("beers", "Returning zero beer counts (expected)");
      return memberUsers.map((user) => ({
        userId: user.id,
        name: user.name,
        count: 0,
        isAdmin: !!user.is_admin,
      }));
    }
    throw beersError;
  }

  const users = new Map<string, { name: string; is_admin: boolean }>();
  for (const user of memberUsers) {
    if (!users.has(user.id)) {
      users.set(user.id, {
        name: user.name || "Unknown",
        is_admin: !!user.is_admin,
      });
    }
  }

  const counts = new Map<string, number>();
  for (const row of beers || []) {
    const userId = (row as any).user_id as string | undefined;
    if (!userId) continue;
    counts.set(userId, (counts.get(userId) || 0) + 1);
    const user = (row as any).user;
    if (user && !users.has(userId)) {
      users.set(userId, {
        name: user.name || "Unknown",
        is_admin: !!user.is_admin,
      });
    }
  }

  return Array.from(users.entries())
    .map(([userId, user]) => ({
      userId,
      name: user.name,
      count: counts.get(userId) || 0,
      isAdmin: user.is_admin,
    }))
    .sort((a, b) => b.count - a.count);
};

export const getUserAchievements = async (
  userId: string,
): Promise<Achievement[]> => {
  const { data, error } = await supabase
    .from("achievements")
    .select("*")
    .eq("user_id", userId);

  if (error) {
    if (isMissingTableError(error)) {
      logMissingTable(
        "achievements",
        "Returning empty achievements (expected)",
      );
      return [];
    }
    throw error;
  }
  return (data as Achievement[]) || [];
};
