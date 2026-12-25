import { supabase, isSupabaseConfigured } from "./client";
import { reportError } from "@/utils/logger";
import { checkCommentText } from "./contentFilter";
import {
  getPollPresetsForTemplate,
  type EventPollPreset,
  type EventTemplateId,
} from "@/utils/eventPresets";

export interface EventPollVote {
  poll_id: string;
  user_id: string;
  option_index: number;
  created_at: string;
}

export interface EventPoll {
  id: string;
  event_id: string;
  created_by: string | null;
  question: string;
  options: string[];
  is_closed: boolean;
  created_at: string;
  closed_at: string | null;
  votes: EventPollVote[];
}

export const POLL_PRESETS: EventPollPreset[] = [
  { question: "Next bar?", options: ["Stay here", "Walk to next spot", "Rooftop"] },
  { question: "Late-night food?", options: ["Kebab", "Pizza", "Burgers"] },
];

export function getPollPresets(
  templateId?: EventTemplateId | null,
): EventPollPreset[] {
  return getPollPresetsForTemplate(templateId);
}

const MISSING_TABLE_CODES = new Set(["PGRST205", "42P01", "PGRST202"]);
const isMissingSchemaError = (err: any) =>
  !!err?.code && MISSING_TABLE_CODES.has(err.code);

export function tallyPollVotes(
  poll: Pick<EventPoll, "options" | "votes">,
  currentUserId?: string | null,
): { counts: number[]; total: number; myVoteIndex: number | null } {
  const counts = poll.options.map(() => 0);
  let myVoteIndex: number | null = null;
  for (const vote of poll.votes) {
    if (vote.option_index >= 0 && vote.option_index < counts.length) {
      counts[vote.option_index] = (counts[vote.option_index] ?? 0) + 1;
    }
    if (currentUserId && vote.user_id === currentUserId) {
      myVoteIndex = vote.option_index;
    }
  }
  const total = counts.reduce((sum, c) => sum + c, 0);
  return { counts, total, myVoteIndex };
}

export async function getEventPolls(eventId: string): Promise<EventPoll[]> {
  if (!isSupabaseConfigured || !eventId) return [];
  try {
    const { data: polls, error } = await (supabase as any)
      .from("event_polls")
      .select("*")
      .eq("event_id", eventId)
      .order("created_at", { ascending: false });

    if (error) {
      if (isMissingSchemaError(error)) return [];
      throw error;
    }
    const rows: any[] = polls ?? [];
    if (rows.length === 0) return [];

    const pollIds = rows.map((p) => p.id);
    const VOTE_PAGE_SIZE = 1000;
    const MAX_VOTE_PAGES = 50;
    const allVotes: EventPollVote[] = [];
    for (let page = 0; page < MAX_VOTE_PAGES; page++) {
      let votesQuery = (supabase as any)
        .from("event_poll_votes")
        .select("*")
        .in("poll_id", pollIds);
      if (typeof votesQuery?.order === "function") {
        votesQuery = votesQuery
          .order("poll_id", { ascending: true })
          .order("user_id", { ascending: true });
      }
      const supportsRange = typeof votesQuery?.range === "function";
      if (supportsRange) {
        const offset = page * VOTE_PAGE_SIZE;
        votesQuery = votesQuery.range(offset, offset + VOTE_PAGE_SIZE - 1);
      }
      const { data: votes, error: votesError } = await votesQuery;

      if (votesError) {
        if (!isMissingSchemaError(votesError)) {
          throw votesError;
        }
        break;
      }
      if (!Array.isArray(votes) || votes.length === 0) break;
      allVotes.push(...(votes as EventPollVote[]));
      if (!supportsRange || votes.length < VOTE_PAGE_SIZE) break;
    }

    const votesByPoll = new Map<string, EventPollVote[]>();
    for (const v of allVotes) {
      const list = votesByPoll.get(v.poll_id) ?? [];
      list.push(v);
      votesByPoll.set(v.poll_id, list);
    }

    return rows.map((p) => ({
      ...p,
      options: Array.isArray(p.options) ? p.options.map(String) : [],
      votes: votesByPoll.get(p.id) ?? [],
    }));
  } catch (e) {
    reportError(e as Error, {
      scope: "polls",
      action: "get_event_polls",
      metadata: { eventId },
    });
    return [];
  }
}

export async function createEventPoll(params: {
  eventId: string;
  createdBy: string;
  question: string;
  options: string[];
}): Promise<{ poll: EventPoll | null; error?: string }> {
  const question = params.question.trim();
  const options = params.options.map((o) => o.trim()).filter(Boolean);

  if (question.length < 1 || question.length > 120) {
    return { poll: null, error: "Question must be 1 to 120 characters." };
  }
  if (options.length < 2 || options.length > 6) {
    return { poll: null, error: "Add between 2 and 6 options." };
  }
  const qCheck = checkCommentText(question);
  if (!qCheck.ok) {
    return { poll: null, error: qCheck.message };
  }
  for (const opt of options) {
    if (opt.length > 60) {
      return { poll: null, error: "Each option must be 60 characters or fewer." };
    }
    const oCheck = checkCommentText(opt);
    if (!oCheck.ok) {
      return { poll: null, error: oCheck.message };
    }
  }

  if (!isSupabaseConfigured) {
    return { poll: null, error: "Polls require a server connection." };
  }

  try {
    const { data, error } = await (supabase as any).rpc("create_event_poll", {
      p_event_id: params.eventId,
      p_created_by: params.createdBy,
      p_question: question,
      p_options: options,
    });
    if (error) {
      return {
        poll: null,
        error: isMissingSchemaError(error)
          ? "Polls are not enabled on the server yet."
          : error.message || "Could not create poll.",
      };
    }
    return {
      poll: {
        ...data,
        options: Array.isArray(data?.options) ? data.options.map(String) : options,
        votes: [],
      },
    };
  } catch (e: any) {
    reportError(e as Error, { scope: "polls", action: "create_event_poll" });
    return { poll: null, error: e?.message || "Could not create poll." };
  }
}

export async function voteEventPoll(
  pollId: string,
  userId: string,
  optionIndex: number,
): Promise<{ success: boolean; error?: string }> {
  if (!isSupabaseConfigured) {
    return { success: false, error: "Voting requires a server connection." };
  }
  try {
    const { error } = await (supabase as any).rpc("vote_event_poll", {
      p_poll_id: pollId,
      p_user_id: userId,
      p_option_index: optionIndex,
    });
    if (error) {
      return { success: false, error: error.message || "Could not record vote." };
    }
    return { success: true };
  } catch (e: any) {
    reportError(e as Error, { scope: "polls", action: "vote_event_poll" });
    return { success: false, error: e?.message || "Could not record vote." };
  }
}

export async function closeEventPoll(
  pollId: string,
  userId: string,
): Promise<{ success: boolean; error?: string }> {
  if (!isSupabaseConfigured) {
    return { success: false, error: "Closing a poll requires a server connection." };
  }
  try {
    const { error } = await (supabase as any).rpc("close_event_poll", {
      p_poll_id: pollId,
      p_user_id: userId,
    });
    if (error) {
      return { success: false, error: error.message || "Could not close poll." };
    }
    return { success: true };
  } catch (e: any) {
    reportError(e as Error, { scope: "polls", action: "close_event_poll" });
    return { success: false, error: e?.message || "Could not close poll." };
  }
}
