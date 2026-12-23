import React from "react";
import { render } from "@testing-library/react-native";
import { StartEventModal } from "@/components/settings/StartEventModal";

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
});
