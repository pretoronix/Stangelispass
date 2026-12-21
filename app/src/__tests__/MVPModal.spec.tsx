import React from "react";
import { Share } from "react-native";
import { fireEvent, render } from "@testing-library/react-native";
import { MVPModal } from "@/components/features/MVPModal";

jest.mock("@expo/vector-icons", () => ({
  Ionicons: "Ionicons",
}));

// App Store Guideline 1.4.3: the end-of-round recap must not crown the
// person who drank the most or celebrate quantity.
const QUANTITY_HYPE =
  /brewmaster|mvp|legend|crush|chug|champion|winner|stängeli!/i;

describe("MVPModal (round recap)", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("shows a neutral round recap without crowning a top drinker", async () => {
    const screen = await render(<MVPModal visible onClose={jest.fn()} />);
    expect(screen.getByText("ROUND CLOSED")).toBeTruthy();
    expect(screen.queryByText(QUANTITY_HYPE)).toBeNull();
    expect(screen.getByText(/never drive after drinking/i)).toBeTruthy();
  });

  it("shares neutral text", async () => {
    const shareSpy = jest
      .spyOn(Share, "share")
      .mockResolvedValue({ action: "sharedAction" } as any);
    const onClose = jest.fn();
    const screen = await render(<MVPModal visible onClose={onClose} />);

    await fireEvent.press(screen.getByText("Share & Close"));

    expect(shareSpy).toHaveBeenCalledTimes(1);
    const message = (shareSpy.mock.calls[0]?.[0] as any)?.message as string;
    expect(message).toBe(
      "🍻 We just wrapped up a round on Stängelispass. Cheers, and get home safe! #Stängelispass",
    );
    expect(message).not.toMatch(QUANTITY_HYPE);
  });

  it("only calls onClose when share completes with sharedAction", async () => {
    const shareSpy = jest
      .spyOn(Share, "share")
      .mockResolvedValueOnce({ action: Share.dismissedAction } as any)
      .mockResolvedValueOnce({ action: Share.sharedAction } as any);
    const onClose = jest.fn();
    const screen = await render(<MVPModal visible onClose={onClose} />);

    await fireEvent.press(screen.getByText("Share & Close"));
    expect(shareSpy).toHaveBeenCalledTimes(1);
    expect(onClose).not.toHaveBeenCalled();

    await fireEvent.press(screen.getByText("Share & Close"));
    expect(shareSpy).toHaveBeenCalledTimes(2);
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
