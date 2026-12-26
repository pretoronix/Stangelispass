type UserBeerCount = {
  userId: string;
  name: string;
  count: number;
  isAdmin: boolean;
  points?: number;
  streakCount?: number;
  longestStreak?: number;
  leadChanges?: number;
};

type EventMemberUser = {
  id: string;
  name: string;
  is_admin: boolean;
};

type EventMember = {
  user?: EventMemberUser | null;
};

type GameStat = {
  user_id: string;
  beer_count: number;
  points: number;
  streak_count: number;
  longest_streak: number;
  lead_changes: number;
  last_beer_at?: string | null;
  user?: { id: string; name: string; is_admin: boolean } | null;
};

export const buildCountsFromStats = (
  members: EventMember[],
  stats: GameStat[],
): UserBeerCount[] => {
  const statsByUser = new Map(stats.map((stat) => [stat.user_id, stat]));
  const mergedByUser = new Map<string, UserBeerCount>();

  for (const member of members) {
    const user = member.user;
    if (!user?.id || mergedByUser.has(user.id)) continue;
    const stat = statsByUser.get(user.id);
    mergedByUser.set(user.id, {
      userId: user.id,
      name: user.name,
      count: stat?.beer_count ?? 0,
      isAdmin: !!user.is_admin,
      points: stat?.points ?? 0,
      streakCount: stat?.streak_count ?? 0,
      longestStreak: stat?.longest_streak ?? 0,
      leadChanges: stat?.lead_changes ?? 0,
    });
  }

  for (const stat of stats) {
    if (!stat.user_id || mergedByUser.has(stat.user_id)) continue;
    mergedByUser.set(stat.user_id, {
      userId: stat.user_id,
      name: stat.user?.name || "Unknown",
      count: stat.beer_count ?? 0,
      isAdmin: !!stat.user?.is_admin,
      points: stat.points ?? 0,
      streakCount: stat.streak_count ?? 0,
      longestStreak: stat.longest_streak ?? 0,
      leadChanges: stat.lead_changes ?? 0,
    });
  }

  // Same order as the server's leader (refresh_event_leader, ADR 0014): beers,
  // then the earlier last beer, then the user id. Points do not count.
  const lastBeerAt = (userId: string) => {
    const value = statsByUser.get(userId)?.last_beer_at;
    return value ? new Date(value).getTime() : Number.MAX_SAFE_INTEGER;
  };
  return Array.from(mergedByUser.values()).sort(
    (a, b) =>
      b.count - a.count ||
      lastBeerAt(a.userId) - lastBeerAt(b.userId) ||
      (a.userId < b.userId ? -1 : 1),
  );
};

export const computeTotalBeers = (counts: UserBeerCount[]) =>
  counts.reduce((sum, u) => sum + u.count, 0);

export const resolveLeaderInfo = (
  counts: UserBeerCount[],
  leaderUserId?: string | null,
) => {
  const fallback = counts[0] || null;
  if (!leaderUserId) return fallback;
  return counts.find((u) => u.userId === leaderUserId) || fallback;
};

/**
 * Points the leader has more than anybody else. 0 means there is none to show:
 * beers decide who leads (ADR 0014), so somebody else can have more points.
 */
export const computeLeaderLead = (
  counts: UserBeerCount[],
  leaderInfo: UserBeerCount | null,
) => {
  if (!leaderInfo) return 0;
  const otherPoints = counts
    .filter((u) => u.userId !== leaderInfo.userId)
    .map((u) => u.points || 0);
  return Math.max((leaderInfo.points || 0) - Math.max(0, ...otherPoints), 0);
};

export type { UserBeerCount };
