import React from "react";
import { supabase } from "@/services/supabase";

export const useHomeSubscriptions = (
  activeEventId: string | undefined,
  refresh: () => void,
) => {
  React.useEffect(() => {
    if (!activeEventId) return;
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
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [activeEventId, refresh]);
};
