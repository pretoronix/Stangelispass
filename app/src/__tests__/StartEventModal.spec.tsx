import React from "react";
import { StyleSheet } from "react-native";
import { fireEvent, render } from "@testing-library/react-native";
import { StartEventModal } from "@/components/settings/StartEventModal";
import { EVENT_THEMES } from "@/lib/theme";
import { labels } from "@/ui/labels";

jest.mock("@/utils/eventPricing", () => ({
  getEventPricingType: () => "day",
  getEventPriceCHF: () => 10,
}));

describe("StartEventModal", () => {
  it("renders pass type buttons and pricing hint", async () => {
    const { getAllByText, getByText, getByTestId } = await render(
      <StartEventModal
        beerPrice="5.00"
        onChangeBeerPrice={jest.fn()}
        visible={true}
        eventName="Friday Beers"
        passType="day"
        onChangeEventName={jest.fn()}
        onChangePassType={jest.fn()}
        onCancel={jest.fn()}
        onStart={jest.fn()}
      />,
    );

    expect(getByText(/Single Event/i)).toBeTruthy();
    expect(getByText(/Weekend/i)).toBeTruthy();
    expect(getByText(/uses 1 event pass/i)).toBeTruthy();
    // The beer price is the only price; the round itself shows none.
    expect(getAllByText(/CHF/)).toHaveLength(1);
    expect(getByText("Beer Price (CHF):")).toBeTruthy();
    expect(getByTestId("start_event.price").props.value).toBe("5.00");
  });

  it("renders JGA templates, drink profiles, and accent themes and invokes handlers", async () => {
    const onChangeEventTemplate = jest.fn();
    const onChangeDrinkMode = jest.fn();
    const onChangeAccentTheme = jest.fn();

    const { getByTestId } = await render(
      <StartEventModal
        visible={true}
        eventName="Bachelorette Party"
        passType="day"
        beerPrice="8.00"
        eventTemplate="classic"
        onChangeEventTemplate={onChangeEventTemplate}
        drinkMode="beer"
        onChangeDrinkMode={onChangeDrinkMode}
        accentTheme="amber"
        onChangeAccentTheme={onChangeAccentTheme}
        onChangeEventName={jest.fn()}
        onChangePassType={jest.fn()}
        onChangeBeerPrice={jest.fn()}
        onCancel={jest.fn()}
        onStart={jest.fn()}
      />,
    );

    await fireEvent.press(getByTestId(labels.settings.eventTemplate("bride").testID));
    expect(onChangeEventTemplate).toHaveBeenCalledWith("bride");

    await fireEvent.press(getByTestId(labels.settings.eventTemplate("groom").testID));
    expect(onChangeEventTemplate).toHaveBeenCalledWith("groom");

    await fireEvent.press(
      getByTestId(labels.settings.eventTemplate("couple").testID),
    );
    expect(onChangeEventTemplate).toHaveBeenCalledWith("couple");

    await fireEvent.press(getByTestId("start_event.customize_toggle"));

    await fireEvent.press(
      getByTestId(labels.settings.drinkMode("prosecco").testID),
    );
    expect(onChangeDrinkMode).toHaveBeenCalledWith("prosecco");

    await fireEvent.press(
      getByTestId(labels.settings.drinkMode("cocktails").testID),
    );
    expect(onChangeDrinkMode).toHaveBeenCalledWith("cocktails");

    await fireEvent.press(
      getByTestId(labels.settings.drinkMode("all_drinks").testID),
    );
    expect(onChangeDrinkMode).toHaveBeenCalledWith("all_drinks");

    await fireEvent.press(
      getByTestId(labels.settings.accentTheme("rose_gold").testID),
    );
    expect(onChangeAccentTheme).toHaveBeenCalledWith("rose_gold");

    await fireEvent.press(
      getByTestId(labels.settings.accentTheme("midnight_gold").testID),
    );
    expect(onChangeAccentTheme).toHaveBeenCalledWith("midnight_gold");
  });

  it("updates price label and accent highlight for cocktails and Champagne Rose theme", async () => {
    const { getByText, getByTestId } = await render(
      <StartEventModal
        visible={true}
        eventName="Bachelorette Party"
        passType="day"
        beerPrice="14.00"
        eventTemplate="bride"
        drinkMode="cocktails"
        accentTheme="rose_gold"
        onChangeEventName={jest.fn()}
        onChangePassType={jest.fn()}
        onChangeBeerPrice={jest.fn()}
        onCancel={jest.fn()}
        onStart={jest.fn()}
      />,
    );

    expect(getByText("Cocktail Price (CHF):")).toBeTruthy();
    expect(getByTestId("start_event.price").props.accessibilityLabel).toBe(
      "Cocktail price in CHF",
    );
    await fireEvent.press(getByTestId("start_event.customize_toggle"));
    expect(
      getByTestId(labels.settings.accentTheme("rose_gold").testID).props
        .accessibilityState,
    ).toEqual({ selected: true });
    expect(
      getByTestId(labels.settings.eventTemplate("bride").testID),
    ).toHaveStyle({ backgroundColor: EVENT_THEMES.rose_gold.primary });
  });

  it("renders inline paywall inside StartEventModal when no passes are left", async () => {
    const onBuyEventPassAndStart = jest.fn();
    const { getByTestId, queryByText } = await render(
      <StartEventModal
        visible={true}
        eventName="Weekend Bash"
        passType="week"
        beerPrice="5.00"
        passStatus={{ kind: "needs_pass" }}
        purchase={{
          purchasesAvailable: true,
          eventPassPrice: "CHF 4.00",
          lifetimePrice: "CHF 49.00",
          productsLoading: false,
          purchasing: null,
          restoring: false,
          onBuyEventPassAndStart,
          onBuyLifetimeAndStart: jest.fn(),
          onRestorePurchases: jest.fn(),
        }}
        onChangeEventName={jest.fn()}
        onChangePassType={jest.fn()}
        onChangeBeerPrice={jest.fn()}
        onCancel={jest.fn()}
        onStart={jest.fn()}
      />,
    );

    expect(queryByText("Start")).toBeNull();
    await fireEvent.press(getByTestId("start_round.buy_event_pass"));
    expect(onBuyEventPassAndStart).toHaveBeenCalledTimes(1);
  });

  it("does not fix the height of the Cancel and Start buttons", async () => {
    const { getByRole } = await render(
      <StartEventModal
        visible={true}
        eventName="Friday Beers"
        passType="day"
        beerPrice="5.00"
        onChangeEventName={jest.fn()}
        onChangePassType={jest.fn()}
        onChangeBeerPrice={jest.fn()}
        onCancel={jest.fn()}
        onStart={jest.fn()}
      />,
    );

    const cancel = getByRole("button", { name: "Cancel" });
    const start = getByRole("button", { name: "Start" });
    for (const button of [cancel, start]) {
      const style = StyleSheet.flatten(button.props.style);
      expect(style.minHeight).toBe(50);
      expect(style.height).toBeUndefined();
      expect(style.maxHeight).toBeUndefined();
    }
    // Side by side when they fit, below each other at large text sizes.
    expect(StyleSheet.flatten(cancel.parent?.props.style)).toMatchObject({
      flexDirection: "row",
      flexWrap: "wrap",
    });
  });
});
