import React from "react";
import { render } from "@testing-library/react-native";
import { StartEventModal } from "@/components/settings/StartEventModal";

jest.mock("@/utils/eventPricing", () => ({
  getEventPricingType: () => "day",
  getEventPriceCHF: () => 10,
}));

describe("StartEventModal", () => {
  it("renders pass type buttons and pricing hint", async () => {
    const { getByText, queryByText } = await render(
      <StartEventModal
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
    expect(queryByText(/CHF/)).toBeNull();
  });
});
