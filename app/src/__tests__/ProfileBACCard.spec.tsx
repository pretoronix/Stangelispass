import React from "react";
import { render, screen } from "@testing-library/react-native";
import { ProfileBACCard } from "@/components/profile";

const stats = (bac: number) => ({ bac, canDrive: false, clearInHours: 1223.1 });

describe("ProfileBACCard", () => {
  it.each([
    [0, "No estimate"],
    [0.63, "0.63‰"],
    [5, "5‰"],
    [183.45, "> 5‰"],
  ])("shows %p as %p, also to screen readers", async (bac, text) => {
    await render(<ProfileBACCard stats={stats(bac)} />);
    expect(screen.getByText(text)).toBeTruthy();
    expect(
      screen.getByLabelText(`Estimated blood alcohol content: ${text}`),
    ).toBeTruthy();
    expect(screen.queryByText(/183/)).toBeNull();
  });

  it("talks about drinks and keeps the warning", async () => {
    await render(<ProfileBACCard stats={stats(0.63)} />);
    const disclaimer = screen.getByText(/based on the drinks you logged/);
    expect(disclaimer.props.children).toBe(
      "Rough estimate based on the drinks you logged. Strictly for entertainment. Never drive after drinking.",
    );
  });
});
