import React from "react";
import { useQueryClient } from "@tanstack/react-query";
import { supabase, type EventLeaderState } from "@/services/supabase";
import { catchUpWhenLive } from "@/utils/realtimeCatchUp";

export const useHomeSubscriptions = (
  activeEventId: string | undefined,
  refresh: () => void,
) => {
  const queryClient = useQueryClient();

  React.useEffect(() => {
    if (!activeEventId) return;
    // Undoing the last beer of a round deletes its leader. A deletion comes with
    // the row id only: the filter never matches it, and those of other rounds
    // arrive as well.
    const onLeaderDeleted = (payload: { old?: { id?: string } }) => {
      const cached = queryClient.getQueryData<{
        leader: EventLeaderState | null;
      }>(["event-leader-state", activeEventId]);
      if (cached && !cached.leader) return;
      const leaderId = cached?.leader?.id;
      if (leaderId && leaderId !== payload.old?.id) return;
      refresh();
    };
    const filter = `event_id=eq.${activeEventId}`;
    const channel = supabase
      .channel(`home_beers_changes_${activeEventId}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "beers", filter },
        () => refresh(),
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "event_game_stats", filter },
        () => refresh(),
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "event_leader_state", filter },
        () => refresh(),
      )
      .on(
        "postgres_changes",
        { event: "DELETE", schema: "public", table: "event_leader_state" },
        onLeaderDeleted,
      )
      .on("system", {}, catchUpWhenLive(refresh))
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [activeEventId, queryClient, refresh]);
};
