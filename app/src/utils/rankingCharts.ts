/** Lines shown at once; more are unreadable on a phone. */
export const MAX_LINES = 5;
/** Below this a chart says nothing. */
const MIN_BEERS = 3;
/** Supabase returns at most this many rows; getBeers sorts newest first. */
const SERVER_ROW_LIMIT = 1000;
const MIN_SPAN_MS = 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

type Person = { userId: string; name: string; count: number };
export type TimedBeer = { user_id: string; created_at: string };
export type TimelinePoint = { time: number; total: number };
export type LeadPhase = { userId: string; start: number; end: number };
/** Position = colour; null is free. */
export type TimelineSlots = (string | null)[];

/** `counts` is in ranking order. */
export const defaultTimelineIds = (
  counts: Person[],
  selfId?: string,
): string[] => {
  const ids = counts.slice(0, MAX_LINES - 1).map((c) => c.userId);
  const selfIsBelow =
    !!selfId &&
    !ids.includes(selfId) &&
    counts.some((c) => c.userId === selfId);
  return selfIsBelow ? [...ids, selfId] : ids;
};

/** People who stay keep their slot, so their colour never changes. */
export const assignSlots = (
  previous: TimelineSlots,
  ids: string[],
): TimelineSlots => {
  const slots = Array.from({ length: MAX_LINES }, (_, i) => {
    const id = previous[i];
    return id && ids.includes(id) ? id : null;
  });
  for (const id of ids) {
    if (slots.includes(id)) continue;
    const free = slots.indexOf(null);
    if (free === -1) break;
    slots[free] = id;
  }
  return slots;
};

const sortByTime = (beers: TimedBeer[]) =>
  beers
    .map((b) => ({ userId: b.user_id, time: Date.parse(b.created_at) }))
    .filter((b) => Number.isFinite(b.time))
    .sort((a, b) => a.time - b.time);

/** From the first to the last beer, never empty. */
const timeSpan = (sorted: { time: number }[]) => {
  const start = sorted[0]?.time ?? 0;
  const last = sorted.at(-1)?.time ?? start;
  return { start, end: Math.max(last, start + MIN_SPAN_MS) };
};

export const axisTimeFormat = (start: number, end: number) =>
  end - start < DAY_MS ? "HH:mm" : "d MMM";

export const buildTimeline = (beers: TimedBeer[], people: Person[]) => {
  const sorted = sortByTime(beers);
  if (sorted.length < MIN_BEERS) return null;

  const { start, end } = timeSpan(sorted);
  const isCut = beers.length >= SERVER_ROW_LIMIT;

  const series = new Map<string, TimelinePoint[]>();
  for (const person of people) {
    const own = sorted.filter((b) => b.userId === person.userId);
    const older = isCut ? Math.max(0, person.count - own.length) : 0;
    series.set(person.userId, [
      { time: start, total: older },
      ...own.map((b, i) => ({ time: b.time, total: older + i + 1 })),
    ]);
  }
  return { start, end, series };
};

/**
 * Who leads, since when, and every phase of the lead. Same rule as the
 * server (update_event_game_stats): on a tie, whoever got there first leads.
 */
export const computeLead = (beers: TimedBeer[]) => {
  // Without the oldest beers the changes cannot be counted.
  if (beers.length >= SERVER_ROW_LIMIT) return null;
  const sorted = sortByTime(beers);
  if (sorted.length < MIN_BEERS) return null;

  const { start, end } = timeSpan(sorted);
  const totals = new Map<string, number>();
  const phases: LeadPhase[] = [];
  let leadTotal = 0;
  for (const { userId, time } of sorted) {
    const total = (totals.get(userId) ?? 0) + 1;
    totals.set(userId, total);
    if (total <= leadTotal) continue;
    leadTotal = total;
    const current = phases.at(-1);
    if (current?.userId === userId) continue;
    if (current) current.end = time;
    phases.push({ userId, start: time, end });
  }
  const current = phases.at(-1);
  if (!current) return null;
  return {
    userId: current.userId,
    since: current.start,
    changes: phases.length - 1,
    start,
    end,
    phases,
  };
};

export const computeSplit = (counts: Person[]) => {
  const total = counts.reduce((sum, c) => sum + c.count, 0);
  if (total < MIN_BEERS) return [];
  const top = Math.max(...counts.map((c) => c.count));
  return counts.map(({ userId, name, count }) => ({
    userId,
    name,
    count,
    percent: Math.round((count / total) * 100),
    barRatio: count / top,
  }));
};

/** Moves label positions apart by at least `gap`, within `min` and `max`. */
export const spreadLabels = (
  positions: number[],
  gap: number,
  min: number,
  max: number,
): number[] => {
  // Bottom up; for equal positions the first one (better rank) ends on top.
  const labels = positions
    .map((y, index) => ({ y, index }))
    .sort((a, b) => b.y - a.y || b.index - a.index);
  let limit = max;
  for (const label of labels) {
    label.y = Math.min(label.y, limit);
    limit = label.y - gap;
  }
  let floor = min;
  for (const label of labels.reverse()) {
    label.y = Math.max(label.y, floor);
    floor = label.y + gap;
  }
  return labels.sort((a, b) => a.index - b.index).map((label) => label.y);
};
