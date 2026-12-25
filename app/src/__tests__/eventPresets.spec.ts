import {
  DEFAULT_EVENT_THEME,
  EVENT_THEMES,
  EVENT_THEME_LIST,
  getEventAccentPalette,
  isEventThemeId,
} from "@/lib/theme";
import {
  DEFAULT_DRINK_MODE,
  DEFAULT_EVENT_TEMPLATE,
  DRINK_MODES,
  DRINK_MODE_LIST,
  EVENT_TEMPLATES,
  EVENT_TEMPLATE_LIST,
  POLL_PRESETS_BY_TEMPLATE,
  getDefaultVipTitle,
  getDrinkMode,
  getEventAccent,
  getEventTemplate,
  getEventToastConfig,
  getPollPresetsForTemplate,
  isDefaultTemplateName,
  isDrinkMode,
  isEventTemplateId,
  normalizeDrinkMode,
  normalizeEventTemplate,
  normalizeEventTheme,
} from "@/utils/eventPresets";

describe("theme event accent helpers", () => {
  it("lists all three accent themes", () => {
    expect(EVENT_THEME_LIST.map((t) => t.id)).toEqual([
      "amber",
      "rose_gold",
      "midnight_gold",
    ]);
    expect(DEFAULT_EVENT_THEME).toBe("amber");
  });

  it("validates theme ids and falls back to amber", () => {
    expect(isEventThemeId("amber")).toBe(true);
    expect(isEventThemeId("rose_gold")).toBe(true);
    expect(isEventThemeId("midnight_gold")).toBe(true);
    expect(isEventThemeId("neon")).toBe(false);
    expect(isEventThemeId(null)).toBe(false);

    expect(getEventAccentPalette("rose_gold")).toEqual(EVENT_THEMES.rose_gold);
    expect(getEventAccentPalette("midnight_gold")).toEqual(
      EVENT_THEMES.midnight_gold,
    );
    expect(getEventAccentPalette("unknown")).toEqual(EVENT_THEMES.amber);
    expect(getEventAccentPalette(undefined)).toEqual(EVENT_THEMES.amber);
  });
});

describe("eventPresets", () => {
  it("exposes all four JGA/classic templates and four drink modes", () => {
    expect(EVENT_TEMPLATE_LIST.map((t) => t.id)).toEqual([
      "classic",
      "groom",
      "bride",
      "couple",
    ]);
    expect(DRINK_MODE_LIST.map((d) => d.id)).toEqual([
      "beer",
      "prosecco",
      "cocktails",
      "all_drinks",
    ]);
    expect(DEFAULT_EVENT_TEMPLATE).toBe("classic");
    expect(DEFAULT_DRINK_MODE).toBe("beer");
  });

  it("validates and normalizes template, drink mode, and theme ids", () => {
    expect(isEventTemplateId("groom")).toBe(true);
    expect(isEventTemplateId("bride")).toBe(true);
    expect(isEventTemplateId("couple")).toBe(true);
    expect(isEventTemplateId("invalid")).toBe(false);

    expect(isDrinkMode("prosecco")).toBe(true);
    expect(isDrinkMode("cocktails")).toBe(true);
    expect(isDrinkMode("all_drinks")).toBe(true);
    expect(isDrinkMode("shots")).toBe(false);

    expect(normalizeEventTemplate("bride")).toBe("bride");
    expect(normalizeEventTemplate("bad")).toBe("classic");
    expect(normalizeEventTemplate(null)).toBe("classic");

    expect(normalizeDrinkMode("cocktails")).toBe("cocktails");
    expect(normalizeDrinkMode("bad")).toBe("beer");
    expect(normalizeDrinkMode(undefined)).toBe("beer");

    expect(normalizeEventTheme("rose_gold")).toBe("rose_gold");
    expect(normalizeEventTheme("bad")).toBe("amber");
  });

  it("returns template and drink mode configs with safe defaults", () => {
    expect(getEventTemplate("groom")).toEqual(EVENT_TEMPLATES.groom);
    expect(getEventTemplate("bride")).toEqual(EVENT_TEMPLATES.bride);
    expect(getEventTemplate("couple")).toEqual(EVENT_TEMPLATES.couple);
    expect(getEventTemplate("other")).toEqual(EVENT_TEMPLATES.classic);

    expect(getDrinkMode("prosecco")).toEqual(DRINK_MODES.prosecco);
    expect(getDrinkMode("cocktails")).toEqual(DRINK_MODES.cocktails);
    expect(getDrinkMode("all_drinks")).toEqual(DRINK_MODES.all_drinks);
    expect(getDrinkMode(null)).toEqual(DRINK_MODES.beer);
  });

  it("resolves event accent from explicit theme first, then template default", () => {
    expect(getEventAccent("rose_gold", "groom")).toEqual(
      EVENT_THEMES.rose_gold,
    );
    expect(getEventAccent(null, "bride")).toEqual(EVENT_THEMES.rose_gold);
    expect(getEventAccent(undefined, "groom")).toEqual(
      EVENT_THEMES.midnight_gold,
    );
    expect(getEventAccent(undefined, "couple")).toEqual(
      EVENT_THEMES.midnight_gold,
    );
    expect(getEventAccent(undefined, undefined)).toEqual(EVENT_THEMES.amber);
  });

  it("returns template-specific poll presets and VIP titles", () => {
    expect(getPollPresetsForTemplate("bride")).toEqual(
      POLL_PRESETS_BY_TEMPLATE.bride,
    );
    expect(getPollPresetsForTemplate("couple")).toEqual(
      POLL_PRESETS_BY_TEMPLATE.couple,
    );
    expect(getPollPresetsForTemplate("unknown")).toEqual(
      POLL_PRESETS_BY_TEMPLATE.classic,
    );

    expect(getDefaultVipTitle("classic")).toBe("Legend");
    expect(getDefaultVipTitle("groom")).toBe("Groom");
    expect(getDefaultVipTitle("bride")).toBe("Bride");
    expect(getDefaultVipTitle("couple")).toBe("Bride & Groom");
    expect(getDefaultVipTitle(null)).toBe("VIP");
  });

  it("computes toast config per template and drink mode", () => {
    expect(getEventToastConfig("classic", "beer")).toMatchObject({
      buttonLabel: "Prost!",
      backLabel: "Prost back!",
      toastWord: "Prost!",
      emoji: "🍻",
    });
    expect(getEventToastConfig("classic", "prosecco")).toMatchObject({
      buttonLabel: "Cheers!",
      backLabel: "Cheers back!",
      toastWord: "Cheers!",
      emoji: "🥂",
    });
    expect(getEventToastConfig("bride", "prosecco")).toMatchObject({
      buttonLabel: "To the Bride!",
      backLabel: "Cheers!",
      toastWord: "To the Bride!",
      emoji: "🥂",
    });
    expect(getEventToastConfig("groom", "beer")).toMatchObject({
      buttonLabel: "To the Groom!",
      backLabel: "Cheers!",
      toastWord: "To the Groom!",
    });
    expect(getEventToastConfig("couple", "all_drinks")).toMatchObject({
      buttonLabel: "To the Couple!",
      backLabel: "Cheers!",
      toastWord: "To the Couple!",
      emoji: "🥤",
    });
  });

  it("detects empty and default template names without matching custom names", () => {
    expect(isDefaultTemplateName("")).toBe(true);
    expect(isDefaultTemplateName("   ")).toBe(true);
    expect(isDefaultTemplateName("Night Out")).toBe(true);
    expect(isDefaultTemplateName("Bachelor Party")).toBe(true);
    expect(isDefaultTemplateName("Bachelorette Party")).toBe(true);
    expect(isDefaultTemplateName("Wedding Bash")).toBe(true);
    expect(isDefaultTemplateName("Anna's Hens Night")).toBe(false);
  });
});
