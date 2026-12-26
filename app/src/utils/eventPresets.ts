import {
  DEFAULT_EVENT_THEME,
  getEventAccentPalette,
  isEventThemeId,
  type EventAccentPalette,
  type EventThemeId,
} from "@/lib/theme";

export type EventTemplateId = "classic" | "groom" | "bride" | "couple";
export type DrinkMode = "beer" | "prosecco" | "cocktails" | "all_drinks";

export interface EventTemplateConfig {
  id: EventTemplateId;
  label: string;
  shortLabel: string;
  emoji: string;
  defaultEventName: string;
  defaultDrinkMode: DrinkMode;
  defaultTheme: EventThemeId;
  defaultVipTitle: string;
  recapFallbackEventName: string;
  toastLabel: string;
  toastBackLabel: string;
  toastWord: string;
}

export interface DrinkModeConfig {
  id: DrinkMode;
  label: string;
  shortLabel: string;
  emoji: string;
  icon: "beer-outline" | "wine-outline" | "cafe-outline";
  filledIcon: "beer" | "wine" | "cafe";
  singular: string;
  plural: string;
  totalLabel: string;
  priceLabel: string;
  priceAccessibilityLabel: string;
  defaultPriceInput: string;
  billUnit: string;
  toastVerb: string;
  defaultToastWord: string;
}

export interface EventPollPreset {
  question: string;
  options: string[];
}

export interface EventCreationOptions {
  eventTemplate?: EventTemplateId;
  drinkMode?: DrinkMode;
  accentTheme?: EventThemeId;
}

export const DEFAULT_EVENT_TEMPLATE: EventTemplateId = "classic";
export const DEFAULT_DRINK_MODE: DrinkMode = "beer";

export const EVENT_TEMPLATES: Record<EventTemplateId, EventTemplateConfig> = {
  classic: {
    id: "classic",
    label: "Classic Round",
    shortLabel: "Classic",
    emoji: "🍺",
    defaultEventName: "Night Out",
    defaultDrinkMode: "beer",
    defaultTheme: "amber",
    defaultVipTitle: "Legend",
    recapFallbackEventName: "Round",
    toastLabel: "Prost!",
    toastBackLabel: "Prost back!",
    toastWord: "Prost!",
  },
  groom: {
    id: "groom",
    label: "Bachelor Party (Groom)",
    shortLabel: "Groom JGA",
    emoji: "🤵",
    defaultEventName: "Bachelor Party",
    defaultDrinkMode: "beer",
    defaultTheme: "midnight_gold",
    defaultVipTitle: "Groom",
    recapFallbackEventName: "Bachelor Party",
    toastLabel: "To the Groom!",
    toastBackLabel: "Cheers!",
    toastWord: "To the Groom!",
  },
  bride: {
    id: "bride",
    label: "Bachelorette Party (Bride)",
    shortLabel: "Bride JGA",
    emoji: "👰",
    defaultEventName: "Bachelorette Party",
    defaultDrinkMode: "prosecco",
    defaultTheme: "rose_gold",
    defaultVipTitle: "Bride",
    recapFallbackEventName: "Bachelorette Party",
    toastLabel: "To the Bride!",
    toastBackLabel: "Cheers!",
    toastWord: "To the Bride!",
  },
  couple: {
    id: "couple",
    label: "Joint Party (Bride & Groom)",
    shortLabel: "Joint JGA",
    emoji: "💍",
    defaultEventName: "Wedding Bash",
    defaultDrinkMode: "all_drinks",
    defaultTheme: "midnight_gold",
    defaultVipTitle: "Bride & Groom",
    recapFallbackEventName: "Wedding Bash",
    toastLabel: "To the Couple!",
    toastBackLabel: "Cheers!",
    toastWord: "To the Couple!",
  },
};

export const EVENT_TEMPLATE_LIST: readonly EventTemplateConfig[] = [
  EVENT_TEMPLATES.classic,
  EVENT_TEMPLATES.groom,
  EVENT_TEMPLATES.bride,
  EVENT_TEMPLATES.couple,
];

export const DRINK_MODES: Record<DrinkMode, DrinkModeConfig> = {
  beer: {
    id: "beer",
    label: "Beer / Stängeli",
    shortLabel: "Beer",
    emoji: "🍺",
    icon: "beer-outline",
    filledIcon: "beer",
    singular: "Beer",
    plural: "Beers",
    totalLabel: "Stängeli Total",
    priceLabel: "Beer Price (CHF):",
    priceAccessibilityLabel: "Beer price in CHF",
    defaultPriceInput: "5.00",
    billUnit: "beers",
    toastVerb: "raised a glass",
    defaultToastWord: "Prost!",
  },
  prosecco: {
    id: "prosecco",
    label: "Prosecco & Spritz",
    shortLabel: "Spritz",
    emoji: "🥂",
    icon: "wine-outline",
    filledIcon: "wine",
    singular: "Drink",
    plural: "Drinks",
    totalLabel: "Drinks Total",
    priceLabel: "Drink Price (CHF):",
    priceAccessibilityLabel: "Drink price in CHF",
    defaultPriceInput: "8.00",
    billUnit: "drinks",
    toastVerb: "clinked glasses",
    defaultToastWord: "Cheers!",
  },
  cocktails: {
    id: "cocktails",
    label: "Cocktails",
    shortLabel: "Cocktails",
    emoji: "🍸",
    icon: "wine-outline",
    filledIcon: "wine",
    singular: "Cocktail",
    plural: "Cocktails",
    totalLabel: "Cocktails Total",
    priceLabel: "Cocktail Price (CHF):",
    priceAccessibilityLabel: "Cocktail price in CHF",
    defaultPriceInput: "14.00",
    billUnit: "cocktails",
    toastVerb: "raised a cocktail",
    defaultToastWord: "Cheers!",
  },
  all_drinks: {
    id: "all_drinks",
    label: "All Drinks (incl. Non-Alcoholic)",
    shortLabel: "All Drinks",
    emoji: "🥤",
    icon: "cafe-outline",
    filledIcon: "cafe",
    singular: "Drink",
    plural: "Drinks",
    totalLabel: "Drinks Total",
    priceLabel: "Drink Price (CHF):",
    priceAccessibilityLabel: "Drink price in CHF",
    defaultPriceInput: "6.00",
    billUnit: "drinks",
    toastVerb: "raised a glass",
    defaultToastWord: "Cheers!",
  },
};

export const DRINK_MODE_LIST: readonly DrinkModeConfig[] = [
  DRINK_MODES.beer,
  DRINK_MODES.prosecco,
  DRINK_MODES.cocktails,
  DRINK_MODES.all_drinks,
];

/**
 * Guideline 1.4.3 safe poll presets: social moments, stops, snacks, and group
 * fun — never speed-drinking or consumption pressure.
 */
export const POLL_PRESETS_BY_TEMPLATE: Record<
  EventTemplateId,
  EventPollPreset[]
> = {
  classic: [
    {
      question: "Next bar?",
      options: ["Stay here", "Walk to next spot", "Rooftop"],
    },
    { question: "Late-night food?", options: ["Kebab", "Pizza", "Burgers"] },
  ],
  groom: [
    {
      question: "Next bar?",
      options: ["Stay here", "Walk to next spot", "Rooftop"],
    },
    {
      question: "Next Groom challenge?",
      options: ["30s thank-you speech", "Group album-cover photo", "Pick next song"],
    },
    {
      question: "Who knows the Groom best?",
      options: ["Best Man", "School crew", "Work crew"],
    },
    { question: "Late-night food?", options: ["Kebab", "Pizza", "Burgers"] },
  ],
  bride: [
    {
      question: "Next spot?",
      options: ["Stay here", "Cocktail bar", "Rooftop"],
    },
    {
      question: "Next Bride challenge?",
      options: ["30s crew toast", "Catwalk group photo", "Pick next song"],
    },
    {
      question: "Who cries first at the wedding?",
      options: ["Bride", "Maid of Honor", "Everyone"],
    },
    { question: "Late-night snack?", options: ["Pizza", "Crêpes", "Tacos"] },
  ],
  couple: [
    {
      question: "Next stop for the crew?",
      options: ["Stay here", "Next bar", "Dance floor"],
    },
    {
      question: "Next couple challenge?",
      options: ["Couple toast", "Group selfie", "First-dance preview"],
    },
    {
      question: "Team Bride vs. Team Groom?",
      options: ["Team Bride", "Team Groom", "It's a tie!"],
    },
    { question: "Late-night food?", options: ["Pizza", "Kebab", "Burgers"] },
  ],
};

export function isEventTemplateId(value: unknown): value is EventTemplateId {
  return (
    value === "classic" ||
    value === "groom" ||
    value === "bride" ||
    value === "couple"
  );
}

export function isDrinkMode(value: unknown): value is DrinkMode {
  return (
    value === "beer" ||
    value === "prosecco" ||
    value === "cocktails" ||
    value === "all_drinks"
  );
}

export function normalizeEventTemplate(
  value?: string | null,
): EventTemplateId {
  return isEventTemplateId(value) ? value : DEFAULT_EVENT_TEMPLATE;
}

export function normalizeDrinkMode(value?: string | null): DrinkMode {
  return isDrinkMode(value) ? value : DEFAULT_DRINK_MODE;
}

export function normalizeEventTheme(value?: string | null): EventThemeId {
  return isEventThemeId(value) ? value : DEFAULT_EVENT_THEME;
}

export function getEventTemplate(
  templateId?: string | null,
): EventTemplateConfig {
  return EVENT_TEMPLATES[normalizeEventTemplate(templateId)];
}

export function getDrinkMode(drinkMode?: string | null): DrinkModeConfig {
  return DRINK_MODES[normalizeDrinkMode(drinkMode)];
}

/** The drink inside a sentence: "beer" for one, "beers" for any other count. */
export function drinkWord(drink: DrinkModeConfig, count = 1): string {
  return count === 1 ? drink.singular.toLowerCase() : drink.billUnit;
}

export function getEventAccent(
  themeId?: string | null,
  templateId?: string | null,
): EventAccentPalette {
  if (isEventThemeId(themeId)) {
    return getEventAccentPalette(themeId);
  }
  const template = getEventTemplate(templateId);
  return getEventAccentPalette(template.defaultTheme);
}

export function getPollPresetsForTemplate(
  templateId?: string | null,
): EventPollPreset[] {
  return POLL_PRESETS_BY_TEMPLATE[normalizeEventTemplate(templateId)];
}

export function getDefaultVipTitle(templateId?: string | null): string {
  if (isEventTemplateId(templateId)) {
    return EVENT_TEMPLATES[templateId].defaultVipTitle;
  }
  return "VIP";
}

export function getEventToastConfig(
  templateId?: string | null,
  drinkMode?: string | null,
): {
  buttonLabel: string;
  backLabel: string;
  toastWord: string;
  toastVerb: string;
  emoji: string;
  icon: DrinkModeConfig["icon"];
} {
  const template = getEventTemplate(templateId);
  const drink = getDrinkMode(drinkMode);
  const isClassic = template.id === "classic";

  return {
    buttonLabel: isClassic ? drink.defaultToastWord : template.toastLabel,
    backLabel: isClassic
      ? drink.id === "beer"
        ? "Prost back!"
        : "Cheers back!"
      : template.toastBackLabel,
    toastWord: isClassic ? drink.defaultToastWord : template.toastWord,
    toastVerb: drink.toastVerb,
    emoji: isClassic && drink.id === "beer" ? "🍻" : drink.emoji,
    icon: drink.icon,
  };
}

export function isDefaultTemplateName(name: string): boolean {
  const trimmed = name.trim();
  if (!trimmed) return true;
  return EVENT_TEMPLATE_LIST.some((t) => t.defaultEventName === trimmed);
}
