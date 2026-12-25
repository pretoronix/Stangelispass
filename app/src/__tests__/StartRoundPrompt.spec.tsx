import React from "react";
import { fireEvent, render } from "@testing-library/react-native";
import { StartRoundPrompt } from "@/components/home/StartRoundPrompt";
import { EVENT_THEMES } from "@/lib/theme";
import { labels } from "@/ui/labels";

describe("StartRoundPrompt JGA presets", () => {
  const baseProps = {
    visible: true,
    asksForName: false,
    pendingAction: "start_round" as const,
    startRoundName: "",
    setStartRoundName: jest.fn(),
    beerPrice: "5.00",
    setBeerPrice: jest.fn(),
    pendingJoinEventName: "",
    promptSubmitting: false,
    onSubmit: jest.fn(),
    onCancel: jest.fn(),
  };

  it("renders template, drink mode, and theme chips when handlers are provided", async () => {
    const onSelectEventTemplate = jest.fn();
    const onSelectDrinkMode = jest.fn();
    const onSelectAccentTheme = jest.fn();

    const { getByTestId, getByText } = await render(
      <StartRoundPrompt
        {...baseProps}
        eventTemplate="classic"
        onSelectEventTemplate={onSelectEventTemplate}
        drinkMode="beer"
        onSelectDrinkMode={onSelectDrinkMode}
        accentTheme="amber"
        onSelectAccentTheme={onSelectAccentTheme}
      />,
    );

    expect(getByText("Beer Price (CHF):")).toBeTruthy();
    expect(getByTestId("start_round.price")).toBeTruthy();

    await fireEvent.press(getByTestId(labels.settings.eventTemplate("bride").testID));
    expect(onSelectEventTemplate).toHaveBeenCalledWith("bride");

    await fireEvent.press(getByTestId(labels.settings.eventTemplate("groom").testID));
    expect(onSelectEventTemplate).toHaveBeenCalledWith("groom");

    await fireEvent.press(getByTestId(labels.settings.eventTemplate("couple").testID));
    expect(onSelectEventTemplate).toHaveBeenCalledWith("couple");

    await fireEvent.press(getByTestId(labels.settings.drinkMode("prosecco").testID));
    expect(onSelectDrinkMode).toHaveBeenCalledWith("prosecco");

    await fireEvent.press(getByTestId(labels.settings.accentTheme("rose_gold").testID));
    expect(onSelectAccentTheme).toHaveBeenCalledWith("rose_gold");
  });

  it("updates price label and accent highlight for prosecco / rose_gold", async () => {
    const { getByText, getByTestId } = await render(
      <StartRoundPrompt
        {...baseProps}
        beerPrice="8.00"
        eventTemplate="bride"
        onSelectEventTemplate={jest.fn()}
        drinkMode="prosecco"
        onSelectDrinkMode={jest.fn()}
        accentTheme="rose_gold"
        onSelectAccentTheme={jest.fn()}
      />,
    );

    expect(getByText("Drink Price (CHF):")).toBeTruthy();
    expect(getByTestId("start_round.price").props.accessibilityLabel).toBe(
      "Drink price in CHF",
    );
    expect(
      getByTestId(labels.settings.eventTemplate("bride").testID),
    ).toHaveStyle({ backgroundColor: EVENT_THEMES.rose_gold.primary });
  });

  it("hides preset chips when joining an existing event", async () => {
    const { queryByTestId } = await render(
      <StartRoundPrompt
        {...baseProps}
        asksForName={true}
        pendingAction="join_event"
        eventTemplate="bride"
        onSelectEventTemplate={jest.fn()}
        drinkMode="prosecco"
        onSelectDrinkMode={jest.fn()}
        accentTheme="rose_gold"
        onSelectAccentTheme={jest.fn()}
      />,
    );

    expect(queryByTestId(labels.settings.eventTemplate("bride").testID)).toBeNull();
    expect(queryByTestId(labels.settings.drinkMode("prosecco").testID)).toBeNull();
    expect(queryByTestId(labels.settings.accentTheme("rose_gold").testID)).toBeNull();
  });
});
