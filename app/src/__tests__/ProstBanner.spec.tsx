import React from "react";
import { fireEvent, render, screen } from "@testing-library/react-native";
import { ProstBanner } from "@/components/ui/ProstBanner";

let mockProst: any;

jest.mock("@/providers/ProstProvider", () => ({
  useProst: () => mockProst,
}));

beforeEach(() => {
  mockProst = {
    bannerText: null,
    canProstBack: false,
    canSendProst: true,
    isProstAvailable: true,
    cooldownSeconds: 0,
    sendProst: jest.fn(),
    dismissBanner: jest.fn(),
  };
});

describe("ProstBanner", () => {
  it("renders nothing when inactive", async () => {
    await render(<ProstBanner />);
    expect(screen.queryByTestId("prost.banner")).toBeNull();
  });

  it("renders banner text, dismisses on tap, and triggers Prost back when allowed", async () => {
    mockProst.bannerText = "Bob raised a glass — Prost!";
    mockProst.canProstBack = true;
    await render(<ProstBanner />);

    expect(screen.getByText("Bob raised a glass — Prost!")).toBeTruthy();
    await fireEvent.press(screen.getByTestId("prost.banner.back"));
    expect(mockProst.sendProst).toHaveBeenCalledTimes(1);

    await fireEvent.press(
      screen.getByLabelText("Bob raised a glass — Prost!. Tap to dismiss"),
    );
    expect(mockProst.dismissBanner).toHaveBeenCalledTimes(1);
  });

  it("hides Prost back button when sender is self or on cooldown", async () => {
    mockProst.bannerText = "Alice raised a glass — Prost!";
    mockProst.canProstBack = false;
    await render(<ProstBanner />);
    expect(screen.queryByTestId("prost.banner.back")).toBeNull();
  });

  it("renders event-aware toast emoji, reply label, and accent color", async () => {
    mockProst.bannerText = "Lea clinked glasses — To the Bride!";
    mockProst.canProstBack = true;
    mockProst.toastEmoji = "🥂";
    mockProst.toastBackLabel = "Cheers!";
    mockProst.accentColor = "#F2A7B5";
    await render(<ProstBanner />);

    expect(screen.getByText("🥂")).toBeTruthy();
    expect(screen.getByText("Cheers!")).toBeTruthy();
    const card = screen.getByLabelText(
      "Lea clinked glasses — To the Bride!. Tap to dismiss",
    );
    expect(card.props.style).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ borderColor: "#F2A7B5" }),
      ]),
    );
    const backBtn = screen.getByTestId("prost.banner.back");
    expect(backBtn.props.style).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ backgroundColor: "#F2A7B5" }),
      ]),
    );
  });
});
