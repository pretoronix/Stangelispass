import { useCallback } from "react";
import { Platform, Alert, Share } from "react-native";
import { reportError } from "@/utils/logger";
import { buildRoundBillText } from "@/utils/roundBill";
import { getStartFailureMessage } from "@/utils/startRound";
import type { StartRoundMeta } from "@/hooks/home/useEventActions";
import {
  EVENT_TEMPLATES,
  getDrinkMode,
  normalizeEventTemplate,
  type EventCreationOptions,
} from "@/utils/eventPresets";

interface UseHomeActionsProps {
  currentUser: any;
  activeEvent: any;
  eventPermissions: any;
  startEvent: (
    name: string,
    type: string,
    beerPrice: number,
    userOverride?: any,
    options?: EventCreationOptions,
  ) => Promise<void>;
  eventActions: any;
  beerCounts: any[];
  selectRandomPayer: (counts: any[]) => any;
  showAdminRequired?: (msg: string) => void;
  showNoActiveRound: (msg: string) => void;
  /** Paywall; `retry` re-runs the action after a successful purchase. */
  showPassRequired: (retry: () => void) => void;
}

export function useHomeActions({
  currentUser,
  activeEvent,
  startEvent,
  eventActions,
  beerCounts,
  selectRandomPayer,
  showNoActiveRound,
  showPassRequired,
}: UseHomeActionsProps) {
  const handleWhoPays = useCallback(
    () => selectRandomPayer(beerCounts),
    [beerCounts, selectRandomPayer],
  );

  const handleShareBill = useCallback(async () => {
    if (!activeEvent) {
      showNoActiveRound("Start a round before sharing the bill.");
      return;
    }
    const bill = buildRoundBillText({
      eventName: activeEvent.name,
      pricePerBeer: activeEvent.beer_price,
      counts: beerCounts,
      drinkUnit: getDrinkMode(activeEvent.drink_mode).billUnit,
    });
    if (!bill) {
      Alert.alert("No Bill Yet", "Nobody has logged a beer in this round.");
      return;
    }

    if (Platform.OS === "web") {
      if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
        try {
          await navigator.clipboard.writeText(bill);
          Alert.alert("Bill Copied", "The round bill is on your clipboard.");
          return;
        } catch (error) {
          reportError(error as Error, {
            scope: "useHomeActions",
            action: "copy_bill",
          });
        }
      }
      Alert.alert("Round Bill", bill);
      return;
    }

    try {
      await Share.share({ message: bill });
    } catch (error) {
      reportError(error as Error, {
        scope: "useHomeActions",
        action: "share_bill",
      });
      Alert.alert("Error", "Failed to share the bill.");
    }
  }, [activeEvent, beerCounts, showNoActiveRound]);

  /** Resolves to true when the start prompt may close. */
  const startRound = useCallback(
    async (
      beerPrice: number,
      options?: EventCreationOptions,
      meta?: StartRoundMeta,
    ): Promise<boolean> => {
      const templateId = normalizeEventTemplate(options?.eventTemplate);
      const eventName =
        meta?.name?.trim() || EVENT_TEMPLATES[templateId].defaultEventName;
      const passType = meta?.passType ?? "day";
      try {
        if (options) {
          await startEvent(eventName, passType, beerPrice, undefined, options);
        } else {
          await startEvent(eventName, passType, beerPrice);
        }
        return true;
      } catch (e) {
        if ((e as Error)?.message === "NO_EVENT_CREDITS") {
          if (typeof eventActions?.setPassRequiredInPrompt === "function") {
            eventActions.setPassRequiredInPrompt(true);
            return false;
          }
          showPassRequired(() => {
            startRound(beerPrice, options, meta).catch(() => undefined);
          });
          return true;
        }
        Alert.alert(
          "Error",
          getStartFailureMessage(e, "Failed to start round. Please try again."),
        );
        return false;
      }
    },
    [eventActions, startEvent, showPassRequired],
  );

  const handleStartRound = useCallback(() => {
    if (!currentUser) {
      eventActions.openNamePrompt("start_round");
      return;
    }
    eventActions.openPricePrompt(startRound);
  }, [currentUser, eventActions, startRound]);

  return {
    handleWhoPays,
    handleShareBill,
    handleStartRound,
  };
}
