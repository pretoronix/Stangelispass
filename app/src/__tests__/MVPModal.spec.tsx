import React from "react";
import { Share } from "react-native";
import { fireEvent, render } from "@testing-library/react-native";
import { MVPModal } from "@/components/features/MVPModal";

jest.mock("@expo/vector-icons", () => {
  const { Text } = jest.requireActual("react-native");
  return {
    Ionicons: ({ name, color }: any) => (
      <Text testID="mvp.icon">{`${name}:${color}`}</Text>
    ),
  };
});

// App Store Guideline 1.4.3: the end-of-round recap must not crown the
// person who drank the most or celebrate quantity.
const QUANTITY_HYPE =
  /brewmaster|mvp|crush|chug|champion|winner|stängeli!/i;

describe("MVPModal (round recap)", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("shows a neutral round recap without crowning a top drinker", async () => {
    const screen = await render(<MVPModal visible onClose={jest.fn()} />);
    expect(screen.getByText("ROUND CLOSED")).toBeTruthy();
    expect(screen.queryByText(QUANTITY_HYPE)).toBeNull();
    expect(screen.getByText(/never drive after drinking/i)).toBeTruthy();
    expect(screen.getByTestId("mvp.icon").props.children).toContain(
      "beer-outline",
    );
  });

  it("shares neutral text for classic beer round", async () => {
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

  it.each([
    ["prosecco", "🥂", "wine-outline"],
    ["cocktails", "🍸", "wine-outline"],
    ["all_drinks", "🥤", "cafe-outline"],
  ] as const)(
    "uses %s drink mode emoji and icon in non-VIP recap",
    async (drinkMode, expectedEmoji, expectedIcon) => {
      const shareSpy = jest
        .spyOn(Share, "share")
        .mockResolvedValue({ action: "sharedAction" } as any);
      const screen = await render(
        <MVPModal
          visible
          onClose={jest.fn()}
          drinkMode={drinkMode}
          accentColor="#F2A7B5"
        />,
      );

      expect(screen.getByTestId("mvp.icon").props.children).toBe(
        `${expectedIcon}:#F2A7B5`,
      );
      await fireEvent.press(screen.getByText("Share & Close"));
      const message = (shareSpy.mock.calls[0]?.[0] as any)?.message as string;
      expect(message).toBe(
        `${expectedEmoji} We just wrapped up a round on Stängelispass. Cheers, and get home safe! #Stängelispass`,
      );
      expect(message).not.toMatch(QUANTITY_HYPE);
    },
  );

  it("shares Bachelorette Party recap for Bride template without Bachelor Party leak", async () => {
    const shareSpy = jest
      .spyOn(Share, "share")
      .mockResolvedValue({ action: "sharedAction" } as any);
    const screen = await render(
      <MVPModal
        visible
        onClose={jest.fn()}
        eventTemplate="bride"
        vipName="Lena"
        featuredQuote="Best crew ever!"
        accentColor="#F2A7B5"
      />,
    );

    expect(screen.getByText("👑")).toBeTruthy();
    expect(screen.getByText("BRIDE RECAP")).toBeTruthy();
    expect(screen.getByText("Cheers to Lena!")).toBeTruthy();
    expect(screen.getByText("“Best crew ever!”")).toBeTruthy();

    await fireEvent.press(screen.getByText("Share & Close"));
    const message = (shareSpy.mock.calls[0]?.[0] as any)?.message as string;
    expect(message).toBe(
      [
        "👑 Bachelorette Party — celebrating Bride Lena!",
        "“Best crew ever!”",
        "Thanks for an unforgettable night. Get home safe! #Stängelispass",
      ].join("\n"),
    );
    expect(message).not.toMatch(/Bachelor Party/i);
    expect(message).not.toMatch(/Groom/i);
    expect(message).not.toMatch(QUANTITY_HYPE);
  });

  it("shares Bachelor Party recap for Groom template", async () => {
    const shareSpy = jest
      .spyOn(Share, "share")
      .mockResolvedValue({ action: "sharedAction" } as any);
    const screen = await render(
      <MVPModal
        visible
        onClose={jest.fn()}
        eventTemplate="groom"
        vipName="Marco"
      />,
    );

    expect(screen.getByText("👑")).toBeTruthy();
    expect(screen.getByText("GROOM RECAP")).toBeTruthy();
    await fireEvent.press(screen.getByText("Share & Close"));
    const message = (shareSpy.mock.calls[0]?.[0] as any)?.message as string;
    expect(message).toBe(
      [
        "👑 Bachelor Party — celebrating Groom Marco!",
        "Thanks for an unforgettable night. Get home safe! #Stängelispass",
      ].join("\n"),
    );
    expect(message).not.toMatch(QUANTITY_HYPE);
  });

  it("shares Wedding Bash recap with ring icon for Couple template without Bachelor Party leak", async () => {
    const shareSpy = jest
      .spyOn(Share, "share")
      .mockResolvedValue({ action: "sharedAction" } as any);
    const screen = await render(
      <MVPModal
        visible
        onClose={jest.fn()}
        eventTemplate="couple"
        vipName="Lena & Marco"
      />,
    );

    expect(screen.getByText("💍")).toBeTruthy();
    expect(screen.getByText("BRIDE & GROOM RECAP")).toBeTruthy();
    await fireEvent.press(screen.getByText("Share & Close"));
    const message = (shareSpy.mock.calls[0]?.[0] as any)?.message as string;
    expect(message).toBe(
      [
        "💍 Wedding Bash — celebrating Bride & Groom Lena & Marco!",
        "Thanks for an unforgettable night. Get home safe! #Stängelispass",
      ].join("\n"),
    );
    expect(message).not.toMatch(/Bachelor Party/i);
    expect(message).not.toMatch(QUANTITY_HYPE);
  });

  it("uses neutral Round / VIP fallback when eventTemplate and vipTitle are omitted", async () => {
    const shareSpy = jest
      .spyOn(Share, "share")
      .mockResolvedValue({ action: "sharedAction" } as any);
    const screen = await render(
      <MVPModal visible onClose={jest.fn()} vipName="Alex" />,
    );

    expect(screen.getByText("VIP RECAP")).toBeTruthy();
    await fireEvent.press(screen.getByText("Share & Close"));
    const message = (shareSpy.mock.calls[0]?.[0] as any)?.message as string;
    expect(message).toBe(
      [
        "👑 Round — celebrating VIP Alex!",
        "Thanks for an unforgettable night. Get home safe! #Stängelispass",
      ].join("\n"),
    );
    expect(message).not.toMatch(/Bachelor Party|Groom/i);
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
