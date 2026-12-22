import { act, renderHook, waitFor } from "@testing-library/react-native";
import { useProfileData } from "@/hooks/profile/useProfileData";
import { getBeersByUser, getUserAchievements } from "@/services/supabase";

jest.mock("@/services/supabase", () => ({
  getBeersByUser: jest.fn(),
  getUserAchievements: jest.fn(),
}));

it("pull-to-refresh reloads and keeps old data when it fails", async () => {
  const user = { id: "u1" } as any;
  const event = { id: "e1" } as any;
  const beers = [
    { id: "b1", event_id: "e1" },
    { id: "b2", event_id: "e0" },
  ];
  (getBeersByUser as jest.Mock).mockResolvedValueOnce([]).mockResolvedValueOnce(beers);
  (getUserAchievements as jest.Mock).mockResolvedValue([]);
  const { result } = await renderHook(() => useProfileData(user, event));
  await waitFor(() => expect(result.current.loading).toBe(false));

  await act(async () => result.current.refresh());
  expect(result.current.beers).toEqual(beers);
  expect(result.current.roundBeers).toEqual([beers[0]]);
  expect(result.current.refreshing).toBe(false);

  (getBeersByUser as jest.Mock).mockRejectedValueOnce(new Error("offline"));
  await act(async () => result.current.refresh());
  expect(result.current.beers).toEqual(beers);
  expect(result.current.refreshing).toBe(false);
});
