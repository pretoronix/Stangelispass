import { useRef, useState } from "react";
import { Alert } from "react-native";
import { addUser, joinEvent as joinEventService } from "@/services/supabase";
import type { User } from "@/services/types";
import { reportError } from "@/utils/logger";
import {
  DEFAULT_BEER_PRICE_INPUT,
  getStartFailureMessage,
  INVALID_BEER_PRICE_MESSAGE,
  parseBeerPrice,
} from "@/utils/startRound";
import { getNameErrorMessage } from "@/utils/userName";

type PendingAction = "start_round" | "join_event";
/** Starts the round; resolves to true when the prompt may close. */
type PriceSubmit = (beerPrice: number) => Promise<boolean>;

export function useEventActions(
  setCurrentUser: (user: User | null) => void | Promise<void>,
  startEvent: (
    name: string,
    passType: string,
    beerPrice?: number,
    userOverride?: User,
  ) => Promise<void>,
  refresh: () => void,
  onNoEventCredits?: () => void,
) {
  const [showStartRoundPrompt, setShowStartRoundPrompt] = useState(false);
  const [startRoundName, setStartRoundName] = useState("");
  const [beerPrice, setBeerPrice] = useState(DEFAULT_BEER_PRICE_INPUT);
  const [pendingAction, setPendingAction] =
    useState<PendingAction>("start_round");
  const [pendingJoinEventName, setPendingJoinEventName] = useState("");
  const [pendingJoinEventId, setPendingJoinEventId] = useState<
    string | undefined
  >(undefined);
  const [promptSubmitting, setPromptSubmitting] = useState(false);
  // Set while the prompt only asks a signed-in organizer for the price.
  const [priceSubmit, setPriceSubmit] = useState<PriceSubmit | null>(null);
  // Profile created by an earlier try of this prompt; creating it again would
  // fail as a duplicate.
  const createdUser = useRef<User | null>(null);

  const openNamePrompt = (
    action: PendingAction,
    joinEventName?: string,
    joinEventId?: string,
  ) => {
    createdUser.current = null;
    setPendingAction(action);
    setPendingJoinEventName(joinEventName || "");
    setPendingJoinEventId(joinEventId);
    setStartRoundName("");
    setBeerPrice(DEFAULT_BEER_PRICE_INPUT);
    setPriceSubmit(null);
    setShowStartRoundPrompt(true);
  };

  const openPricePrompt = (onSubmit: PriceSubmit) => {
    createdUser.current = null;
    setPendingAction("start_round");
    setBeerPrice(DEFAULT_BEER_PRICE_INPUT);
    setPriceSubmit(() => onSubmit);
    setShowStartRoundPrompt(true);
  };

  const submitNamePrompt = async () => {
    const cleanName = startRoundName.trim();
    if ((!cleanName && !priceSubmit) || promptSubmitting) return;

    // Before anything is saved: a rejected price must leave no profile behind.
    const price = parseBeerPrice(beerPrice);
    if (pendingAction === "start_round" && price === null) {
      Alert.alert("Invalid Price", INVALID_BEER_PRICE_MESSAGE);
      return;
    }

    setPromptSubmitting(true);
    try {
      if (priceSubmit) {
        if (await priceSubmit(price as number)) setShowStartRoundPrompt(false);
        return;
      }

      const user =
        createdUser.current?.name === cleanName
          ? createdUser.current
          : await addUser(cleanName, pendingAction === "start_round");
      if (!user) {
        Alert.alert("Error", "Could not create user. Please try again.");
        return;
      }

      createdUser.current = user;
      await setCurrentUser(user);
      if (pendingAction === "start_round") {
        if (!user.is_admin) {
          Alert.alert("Admin Required", "Only an admin can start a round.");
          return;
        }
        await startEvent("Night Out", "day", price as number, user);
      } else {
        if (pendingJoinEventId) {
          try {
            await joinEventService(pendingJoinEventId, user.id);
          } catch (e) {
            reportError(new Error("Failed to join event membership"), {
              scope: "useEventActions",
              action: "join_event",
              metadata: { cause: e instanceof Error ? e.message : String(e) },
            });
            Alert.alert(
              "Error",
              "Failed to join the round. Please try again.",
            );
            return;
          }
        }
        Alert.alert(
          "Joined!",
          `You are now part of ${pendingJoinEventName || "the round"}.`,
        );
      }

      createdUser.current = null;
      setShowStartRoundPrompt(false);
      setStartRoundName("");
      setBeerPrice(DEFAULT_BEER_PRICE_INPUT);
      refresh();
    } catch (e) {
      if ((e as Error)?.message === "NO_EVENT_CREDITS") {
        if (onNoEventCredits) {
          onNoEventCredits();
        } else {
          Alert.alert(
            "Event Pass Required",
            "You have no event passes left. Open Settings to get an event pass.",
          );
        }
        return;
      }
      const nameError = getNameErrorMessage(e);
      if (nameError) {
        Alert.alert("Name Not Available", nameError);
        return;
      }
      reportError(new Error("Failed to complete action after creating user"), {
        scope: "useEventActions",
        action: "submit_name_prompt",
        metadata: { cause: e instanceof Error ? e.message : String(e) },
      });
      Alert.alert(
        "Error",
        getStartFailureMessage(
          e,
          "Failed to complete this action. Please try again.",
        ),
      );
    } finally {
      setPromptSubmitting(false);
    }
  };

  return {
    showStartRoundPrompt,
    setShowStartRoundPrompt,
    startRoundName,
    setStartRoundName,
    beerPrice,
    setBeerPrice,
    pendingAction,
    pendingJoinEventName,
    promptSubmitting,
    asksForName: !priceSubmit,
    openNamePrompt,
    openPricePrompt,
    submitNamePrompt,
  };
}
