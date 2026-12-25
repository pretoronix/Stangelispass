import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import * as Haptics from "expo-haptics";
import {
  addBeerReaction,
  getReactionsByEvent,
  removeBeerReaction,
} from "@/services/reactions";
import type { BeerReaction, ReactionEmoji } from "@/services/types";

export const REACTION_QUERY_KEYS = {
  all: ["beer-reactions"] as const,
  byEvent: (eventId?: string) =>
    eventId
      ? (["beer-reactions", eventId] as const)
      : (["beer-reactions"] as const),
};

export function useEventReactions(eventId?: string) {
  const validEventId = !!eventId && eventId !== "local";
  return useQuery({
    queryKey: REACTION_QUERY_KEYS.byEvent(eventId),
    queryFn: () => getReactionsByEvent(eventId as string),
    enabled: validEventId,
    staleTime: 15 * 1000,
  });
}

export interface ToggleReactionVariables {
  beerId: string;
  userId: string;
  emoji: ReactionEmoji;
  currentlyReacted: boolean;
}

export function useToggleReaction(eventId?: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({
      beerId,
      userId,
      emoji,
      currentlyReacted,
    }: ToggleReactionVariables) => {
      if (currentlyReacted) {
        await removeBeerReaction(beerId, userId, emoji);
      } else {
        await addBeerReaction(beerId, userId, emoji);
      }
    },

    onMutate: async (variables) => {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => null);
      if (!eventId) return undefined;

      const queryKey = REACTION_QUERY_KEYS.byEvent(eventId);
      await queryClient.cancelQueries({ queryKey });
      const previous = queryClient.getQueryData<BeerReaction[]>(queryKey);

      queryClient.setQueryData<BeerReaction[]>(queryKey, (old = []) => {
        if (variables.currentlyReacted) {
          return old.filter(
            (r) =>
              !(
                r.beer_id === variables.beerId &&
                r.user_id === variables.userId &&
                r.emoji === variables.emoji
              ),
          );
        }
        const alreadyExists = old.some(
          (r) =>
            r.beer_id === variables.beerId &&
            r.user_id === variables.userId &&
            r.emoji === variables.emoji,
        );
        if (alreadyExists) return old;
        return [
          ...old,
          {
            id: `temp-${Date.now()}-${variables.emoji}`,
            beer_id: variables.beerId,
            event_id: eventId,
            user_id: variables.userId,
            emoji: variables.emoji,
            created_at: new Date().toISOString(),
          },
        ];
      });

      return { previous, queryKey };
    },

    onError: (_err, _vars, context) => {
      if (!context) return;
      if (context.previous === undefined) {
        queryClient.resetQueries({ queryKey: context.queryKey, exact: true });
      } else {
        queryClient.setQueryData(context.queryKey, context.previous);
      }
    },

    onSettled: () => {
      if (eventId) {
        queryClient.invalidateQueries({
          queryKey: REACTION_QUERY_KEYS.byEvent(eventId),
        });
      }
    },
  });
}
