import React from "react";
import { render } from "@testing-library/react-native";
import { ProfileAchievements } from "@/components/profile/ProfileAchievements";

jest.mock("@/components/features/BadgeIcon", () => ({
  BadgeIcon: () => null,
}));

describe("ProfileAchievements", () => {
  it("uses a neutral empty state that does not encourage drinking", async () => {
    const screen = await render(<ProfileAchievements achievements={[]} />);
    expect(screen.getByText("No badges yet.")).toBeTruthy();
    expect(screen.queryByText(/drink/i)).toBeNull();
  });
});
