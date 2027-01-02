import { useEffect } from "react";
import { act, renderHook, waitFor } from "@testing-library/react-native";
import { useProfileData } from "@/hooks/profile/useProfileData";
import { getBeersByUser, getUserAchievements } from "@/services/supabase";
import { reportError } from "@/utils/logger";

jest.mock("@/services/supabase", () => ({
  getBeersByUser: jest.fn(),
  getUserAchievements: jest.fn(),
}));

describe("useProfileData", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("returns empty data when currentUser is null", async () => {
    const { result } = await renderHook(() =>
      useProfileData(null as any, { id: "e1" } as any),
    );

    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.beers).toEqual([]);
    expect(result.current.roundBeers).toEqual([]);
    expect(result.current.achievements).toEqual([]);
  });

  it("fetches beers and achievements and filters round beers", async () => {
    (getBeersByUser as jest.Mock).mockResolvedValue([
      { id: "b1", event_id: "e1" },
      { id: "b2", event_id: "e2" },
    ]);
    (getUserAchievements as jest.Mock).mockResolvedValue([{ id: "a1" }]);

    const currentUser = { id: "u1" } as any;
    const activeEvent = { id: "e1" } as any;

    const { result } = await renderHook(() =>
      useProfileData(currentUser, activeEvent),
    );

    await waitFor(() => expect(result.current.beers).toHaveLength(2));
    expect(result.current.roundBeers).toHaveLength(1);
    expect(result.current.roundBeers[0]?.id).toBe("b1");
    expect(result.current.achievements).toEqual([{ id: "a1" }]);
  });

  it("reports errors and finishes loading on failure", async () => {
    (getBeersByUser as jest.Mock).mockRejectedValue(new Error("fail"));
    (getUserAchievements as jest.Mock).mockResolvedValue([]);

    const currentUser = { id: "u1" } as any;
    const activeEvent = { id: "e1" } as any;

    const { result } = await renderHook(() =>
      useProfileData(currentUser, activeEvent),
    );

    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(reportError).toHaveBeenCalled();
  });

  it("clears previous user arrays when currentUser becomes null and ignores stale responses", async () => {
    let resolveSlow: (v: any) => void = () => undefined;
    (getBeersByUser as jest.Mock)
      .mockResolvedValueOnce([{ id: "b1", event_id: "e1" }])
      .mockReturnValueOnce(new Promise((r) => (resolveSlow = r)));
    (getUserAchievements as jest.Mock).mockResolvedValue([{ id: "a1" }]);

    const { result, rerender } = await renderHook(
      ({ user }: { user: any }) =>
        useProfileData(user, { id: "e1" } as any),
      { initialProps: { user: { id: "u1" } as any } },
    );
    await waitFor(() => expect(result.current.beers).toHaveLength(1));

    await rerender({ user: { id: "u2" } });
    await rerender({ user: null });
    expect(result.current.beers).toEqual([]);
    expect(result.current.roundBeers).toEqual([]);
    expect(result.current.achievements).toEqual([]);

    resolveSlow([{ id: "stale", event_id: "e1" }]);
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.beers).toEqual([]);
  });

  describe("after switching to another person", () => {
    const setup = async (nextBeers: () => Promise<any>) => {
      (getBeersByUser as jest.Mock)
        .mockResolvedValueOnce([{ id: "b1", event_id: "e1" }])
        .mockImplementationOnce(nextBeers);
      (getUserAchievements as jest.Mock).mockResolvedValue([{ id: "a1" }]);
      const activeEvent = { id: "e1" } as any;
      const seen: { userId: string; beers: any[] }[] = [];
      const view = await renderHook(
        ({ user }: { user: any }) => {
          const data = useProfileData(user, activeEvent);
          // Only what is really shown, not discarded renders.
          useEffect(() => {
            seen.push({ userId: user.id, beers: data.beers });
          });
          return data;
        },
        { initialProps: { user: { id: "u1" } as any } },
      );
      await waitFor(() => expect(view.result.current.beers).toHaveLength(1));
      await view.rerender({ user: { id: "u2" } });
      return { ...view, seen };
    };

    it("shows nothing of the previous one while loading", async () => {
      let resolve: (v: any) => void = () => undefined;
      const { result, seen } = await setup(
        () => new Promise((r) => (resolve = r)),
      );
      expect(result.current).toMatchObject({
        beers: [],
        roundBeers: [],
        achievements: [],
        loading: true,
      });
      await act(async () => resolve([{ id: "b2", event_id: "e1" }]));
      expect(result.current.beers).toEqual([{ id: "b2", event_id: "e1" }]);
      expect(result.current.loading).toBe(false);
      expect(
        seen.some((s) => s.userId === "u2" && s.beers.some((b) => b.id === "b1")),
      ).toBe(false);
    });

    it("shows nothing of the previous one when loading fails", async () => {
      const { result } = await setup(async () => {
        throw new Error("offline");
      });
      await waitFor(() => expect(result.current.loading).toBe(false));
      expect(result.current.beers).toEqual([]);
      expect(result.current.achievements).toEqual([]);
    });
  });
});
