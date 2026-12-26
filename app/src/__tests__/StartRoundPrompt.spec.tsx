import React from "react";
import { StyleSheet } from "react-native";
import { fireEvent, render } from "@testing-library/react-native";
import { StartRoundPrompt } from "@/components/home/StartRoundPrompt";
import { EVENT_THEMES } from "@/lib/theme";
import { labels } from "@/ui/labels";

describe("StartRoundPrompt", () => {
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

  it("renders template chips immediately and expands drink mode and theme chips on customize toggle", async () => {
    const onSelectEventTemplate = jest.fn();
    const onSelectDrinkMode = jest.fn();
    const onSelectAccentTheme = jest.fn();

    const { getByTestId, getByText, queryByTestId } = await render(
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

    await fireEvent.press(
      getByTestId(labels.settings.eventTemplate("bride").testID),
    );
    expect(onSelectEventTemplate).toHaveBeenCalledWith("bride");

    await fireEvent.press(
      getByTestId(labels.settings.eventTemplate("groom").testID),
    );
    expect(onSelectEventTemplate).toHaveBeenCalledWith("groom");

    await fireEvent.press(
      getByTestId(labels.settings.eventTemplate("couple").testID),
    );
    expect(onSelectEventTemplate).toHaveBeenCalledWith("couple");

    // Drinks & theme are collapsed by default to keep the prompt compact
    expect(
      queryByTestId(labels.settings.drinkMode("prosecco").testID),
    ).toBeNull();
    await fireEvent.press(getByTestId("start_round.customize_toggle"));

    await fireEvent.press(
      getByTestId(labels.settings.drinkMode("prosecco").testID),
    );
    expect(onSelectDrinkMode).toHaveBeenCalledWith("prosecco");

    await fireEvent.press(
      getByTestId(labels.settings.accentTheme("rose_gold").testID),
    );
    expect(onSelectAccentTheme).toHaveBeenCalledWith("rose_gold");
  });

  // A fixed height cuts titles that wrap at larger text sizes.
  it.each(["Cancel", "Start"])("lets %s grow with its title", async (name) => {
    const { getByRole } = await render(<StartRoundPrompt {...baseProps} />);
    const { style } = getByRole("button", { name }).props;
    expect(StyleSheet.flatten(style).height).toBeUndefined();
  });

  it("supports editing round name and choosing Single Event or Weekend duration", async () => {
    const setRoundName = jest.fn();
    const setPassType = jest.fn();

    const { getByTestId } = await render(
      <StartRoundPrompt
        {...baseProps}
        roundName="Night Out"
        setRoundName={setRoundName}
        passType="day"
        setPassType={setPassType}
      />,
    );

    await fireEvent.changeText(getByTestId("start_round.name"), "Max's JGA");
    expect(setRoundName).toHaveBeenCalledWith("Max's JGA");

    await fireEvent.press(getByTestId("start_round.pass_type.week"));
    expect(setPassType).toHaveBeenCalledWith("week");
  });

  it("shows inline purchase actions and hides Start when a pass is required", async () => {
    const onBuyEventPassAndStart = jest.fn();
    const onBuyLifetimeAndStart = jest.fn();
    const onRestorePurchases = jest.fn();

    const { getByTestId, getByText, queryByText } = await render(
      <StartRoundPrompt
        {...baseProps}
        passType="week"
        passStatus={{ kind: "needs_pass" }}
        purchase={{
          purchasesAvailable: true,
          eventPassPrice: "CHF 4.00",
          lifetimePrice: "CHF 49.00",
          productsLoading: false,
          purchasing: null,
          restoring: false,
          onBuyEventPassAndStart,
          onBuyLifetimeAndStart,
          onRestorePurchases,
        }}
      />,
    );

    expect(getByTestId("start_round.paywall")).toBeTruthy();
    expect(getByText(/3 days/i)).toBeTruthy();
    expect(queryByText("Start")).toBeNull();

    await fireEvent.press(getByTestId("start_round.buy_event_pass"));
    expect(onBuyEventPassAndStart).toHaveBeenCalledTimes(1);

    await fireEvent.press(getByTestId("start_round.buy_lifetime_pass"));
    expect(onBuyLifetimeAndStart).toHaveBeenCalledTimes(1);

    await fireEvent.press(getByTestId("start_round.restore_purchases"));
    expect(onRestorePurchases).toHaveBeenCalledTimes(1);
  });

  it("shows a retry button when StoreKit products fail to load", async () => {
    const onRetryProducts = jest.fn();
    const { getByTestId } = await render(
      <StartRoundPrompt
        {...baseProps}
        passStatus={{ kind: "needs_pass" }}
        purchase={{
          purchasesAvailable: true,
          eventPassPrice: null,
          lifetimePrice: null,
          productsLoading: false,
          purchasing: null,
          restoring: false,
          onBuyEventPassAndStart: jest.fn(),
          onBuyLifetimeAndStart: jest.fn(),
          onRestorePurchases: jest.fn(),
          onRetryProducts,
        }}
      />,
    );

    await fireEvent.press(getByTestId("start_round.retry_products"));
    expect(onRetryProducts).toHaveBeenCalledTimes(1);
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

  it("hides preset chips and customize toggle when joining an existing event", async () => {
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

    expect(
      queryByTestId(labels.settings.eventTemplate("bride").testID),
    ).toBeNull();
    expect(queryByTestId("start_round.customize_toggle")).toBeNull();
  });
});
