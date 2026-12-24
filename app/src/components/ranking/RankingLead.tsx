import React, { useMemo } from "react";
import { StyleSheet, Text } from "react-native";
import { format, isToday } from "date-fns";
import { useBeersQuery } from "@/hooks/query";
import { spacing, typography } from "@/lib/theme";
import { computeLead } from "@/utils/rankingCharts";
import type { UserBeerCount } from "@/utils/home/homeEventData";

const changesText = (changes: number) => {
  if (changes === 0) return "No lead changes";
  return changes === 1 ? "1 lead change" : `${changes} lead changes`;
};

interface RankingLeadProps {
  eventId: string;
  /** The leader shown with the trophy in the list. */
  leader: UserBeerCount;
}

export function RankingLead({ eventId, leader }: RankingLeadProps) {
  const { data: beers } = useBeersQuery(eventId);
  const lead = useMemo(() => computeLead(beers || []), [beers]);

  // Beers and leader load separately; never contradict the trophy meanwhile.
  if (!lead || lead.userId !== leader.userId) return null;

  const since = format(
    lead.since,
    isToday(lead.since) ? "HH:mm" : "d MMM, HH:mm",
  );
  return (
    <Text style={styles.text} testID="ranking.lead">
      {`${leader.name} has led since ${since} · ${changesText(lead.changes)}`}
    </Text>
  );
}

const styles = StyleSheet.create({
  text: {
    ...typography.caption,
    alignSelf: "flex-start",
    marginTop: spacing.md,
  },
});
