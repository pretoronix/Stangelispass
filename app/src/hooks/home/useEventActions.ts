import { useRef, useState } from "react";
import { Alert } from "react-native";
import { addUser, joinEvent as joinEventService } from "@/services/supabase";
import type { User } from "@/services/types";
import { DEFAULT_EVENT_THEME, type EventThemeId } from "@/lib/theme";
import {
  DEFAULT_DRINK_MODE,
  DEFAULT_EVENT_TEMPLATE,
  DRINK_MODES,
  DRINK_MODE_LIST,
  EVENT_TEMPLATES,
  type DrinkMode,
  type EventCreationOptions,
  type EventTemplateId,
} from "@/utils/eventPresets";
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
export type PriceSubmit = (
  beerPrice: number,
  options?: EventCreationOptions,
) => Promise<boolean>;

const isDefaultDrinkPrice = (price: string): boolean => {
  const trimmed = price.trim();
  return (
    trimmed === DEFAULT_BEER_PRICE_INPUT ||
    DRINK_MODE_LIST.some((mode) => mode.defaultPriceInput === trimmed)
  );
};

export function useEventActions(
  setCurrentUser: (user: User | null) => void | Promise<void>,
  startEvent: (
    name: string,
    passType: string,
    beerPrice?: number,
    userOverride?: User,
    options?: EventCreationOptions,
  ) => Promise<void>,
  refresh: () => void,
  onNoEventCredits?: () => void,
) {
  const [showStartRoundPrompt, setShowStartRoundPrompt] = useState(false);
  const [startRoundName, setStartRoundName] = useState("");
  const [beerPrice, setBeerPrice] = useState(DEFAULT_BEER_PRICE_INPUT);
  const [eventTemplate, setEventTemplate] = useState<EventTemplateId>(
    DEFAULT_EVENT_TEMPLATE,
  );
  const [drinkMode, setDrinkMode] = useState<DrinkMode>(DEFAULT_DRINK_MODE);
  const [accentTheme, setAccentTheme] =
    useState<EventThemeId>(DEFAULT_EVENT_THEME);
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

  const resetEventPresets = () => {
    setEventTemplate(DEFAULT_EVENT_TEMPLATE);
    setDrinkMode(DEFAULT_DRINK_MODE);
    setAccentTheme(DEFAULT_EVENT_THEME);
  };

  const selectEventTemplate = (templateId: EventTemplateId) => {
    const template = EVENT_TEMPLATES[templateId];
    setEventTemplate(templateId);
    setDrinkMode(template.defaultDrinkMode);
    setAccentTheme(template.defaultTheme);
    if (isDefaultDrinkPrice(beerPrice)) {
      setBeerPrice(DRINK_MODES[template.defaultDrinkMode].defaultPriceInput);
    }
  };

  const selectDrinkMode = (mode: DrinkMode) => {
    setDrinkMode(mode);
    if (isDefaultDrinkPrice(beerPrice)) {
      setBeerPrice(DRINK_MODES[mode].defaultPriceInput);
    }
  };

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
    resetEventPresets();
    setPriceSubmit(null);
    setShowStartRoundPrompt(true);
  };

  const openPricePrompt = (onSubmit: PriceSubmit) => {
    createdUser.current = null;
    setPendingAction("start_round");
    setBeerPrice(DEFAULT_BEER_PRICE_INPUT);
    resetEventPresets();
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

    const hasCustomOptions =
      eventTemplate !== DEFAULT_EVENT_TEMPLATE ||
      drinkMode !== DEFAULT_DRINK_MODE ||
      accentTheme !== DEFAULT_EVENT_THEME;
    const creationOptions: EventCreationOptions | undefined = hasCustomOptions
      ? { eventTemplate, drinkMode, accentTheme }
      : undefined;

    setPromptSubmitting(true);
    try {
      if (priceSubmit) {
        const closed = creationOptions
          ? await priceSubmit(price as number, creationOptions)
          : await priceSubmit(price as number);
        if (closed) {
          setShowStartRoundPrompt(false);
          setBeerPrice(DEFAULT_BEER_PRICE_INPUT);
          resetEventPresets();
        }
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
        const eventName = EVENT_TEMPLATES[eventTemplate].defaultEventName;
        if (creationOptions) {
          await startEvent(
            eventName,
            "day",
            price as number,
            user,
            creationOptions,
          );
        } else {
          await startEvent(eventName, "day", price as number, user);
        }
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
      resetEventPresets();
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
    eventTemplate,
    selectEventTemplate,
    drinkMode,
    selectDrinkMode,
    accentTheme,
    setAccentTheme,
    pendingAction,
    pendingJoinEventName,
    promptSubmitting,
    asksForName: !priceSubmit,
    openNamePrompt,
    openPricePrompt,
    submitNamePrompt,
  };
}
