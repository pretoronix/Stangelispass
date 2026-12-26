import { renderHook, waitFor, act } from "@testing-library/react-native";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  useActiveEventQuery,
  useStartEvent,
  useCloseEvent,
} from "@/hooks/useEventsQuery";
import { getActiveRound } from "@/services/events/activeRound";
import React from "react";

// Mock services
jest.mock("@/services/events", () => ({
  startEventInSupabase: jest.fn(),
  closeEventInSupabase: jest.fn(),
  getEventMembership: jest.fn(),
  getEventGameStats: jest.fn(),
  getEventLeaderState: jest.fn(),
  getEventMembers: jest.fn(),
  getWallOfFame: jest.fn(),
}));

jest.mock("@/services/notifications", () => ({
  enqueueNewRoundNotifications: jest.fn().mockResolvedValue({ success: true }),
}));

jest.mock("@/services/events/activeRound", () => ({
  getActiveRound: jest.fn(),
}));

let queryClient: QueryClient;

const createTestQueryClient = () =>
  new QueryClient({
    defaultOptions: {
      queries: {
        retry: false,
      },
    },
  });

const wrapper = ({ children }: { children: React.ReactNode }) => (
  <QueryClientProvider client={queryClient}>
    {children}
  </QueryClientProvider>
);

describe("useEventsQuery Hooks", () => {
  afterEach(() => {
    if (queryClient) queryClient.clear();
  });

  beforeEach(() => {
    queryClient = createTestQueryClient();
    jest.clearAllMocks();
  });

  describe("useActiveEventQuery", () => {
    const round = (id: string) => ({ id, name: id, is_active: true });
    const load = getActiveRound as jest.Mock;
    beforeEach(() => load.mockReset());

    it("fetches the active round of the profile", async () => {
      load.mockResolvedValueOnce(round("e1"));
      const { result } = await renderHook(() => useActiveEventQuery("u1"), { wrapper });
      await waitFor(() => expect(result.current.isSuccess).toBe(true));
      expect(load).toHaveBeenCalledWith("u1");
      expect(result.current.data).toEqual({ event: round("e1"), missingSchema: false });
    });

    it("has no round and asks for none without a profile", async () => {
      const { result } = await renderHook(() => ({ ...useActiveEventQuery(null) }), { wrapper });
      await act(async () => {
        await result.current.refetch();
      });
      await waitFor(() => expect(result.current.data?.event).toBeNull());
      expect(load).not.toHaveBeenCalled();
    });

    it("never shows the round of another profile, also not while loading", async () => {
      queryClient.setQueryData(["active-event", "u1"], {
        event: round("e1"),
        missingSchema: false,
      });
      // As stored by versions that knew one round for everybody.
      queryClient.setQueryData(["active-event"], {
        event: round("old"),
        missingSchema: false,
      });
      let answer: (event: unknown) => void = () => undefined;
      load.mockImplementation((id) =>
        id === "u1" ? round("e1") : new Promise((resolve) => (answer = resolve)),
      );
      const { result, rerender } = await renderHook(
        ({ id }: { id: string }) => useActiveEventQuery(id),
        { wrapper, initialProps: { id: "u1" } },
      );
      expect(result.current.data?.event?.id).toBe("e1");
      await rerender({ id: "u2" });
      expect(result.current.data).toBeUndefined();
      expect(result.current.isPending).toBe(true);
      await act(async () => answer(null));
      await waitFor(() => expect(result.current.isSuccess).toBe(true));
      expect(result.current.data?.event).toBeNull();
    });

    it("loads again when all active rounds are invalidated", async () => {
      load.mockResolvedValueOnce(null).mockResolvedValueOnce(round("e2"));
      const { result } = await renderHook(() => ({ ...useActiveEventQuery("u1") }), { wrapper });
      await waitFor(() => expect(result.current.isSuccess).toBe(true));
      await act(async () => {
        await queryClient.invalidateQueries({ queryKey: ["active-event"] });
      });
      await waitFor(() => expect(result.current.data?.event?.id).toBe("e2"));
    });

    it("handles missing schema scenario", async () => {
      load.mockRejectedValueOnce({ code: "PGRST205", message: "no table" });
      const { result } = await renderHook(() => useActiveEventQuery("u1"), { wrapper });
      await waitFor(() => expect(result.current.isSuccess).toBe(true));
      expect(result.current.data).toEqual({ event: null, missingSchema: true });
    });
  });

  describe("useStartEvent", () => {
    it("starts an event and enqueues notifications", async () => {
      const { startEventInSupabase } = require("@/services/events");
      const {
        enqueueNewRoundNotifications,
      } = require("@/services/notifications");

      const mockEvent = { id: "e1", name: "New Event", created_by: "u1" };
      startEventInSupabase.mockResolvedValueOnce(mockEvent);

      const { result } = await renderHook(() => useStartEvent(), { wrapper });

      await act(async () => {
        await result.current.mutateAsync({
          name: "New Event",
          userId: "u1",
          passType: "free",
        });
      });

      expect(startEventInSupabase).toHaveBeenCalledWith(
        expect.objectContaining({
          name: "New Event",
          userId: "u1",
          passType: "free",
        }),
        expect.anything(),
      );
      expect(enqueueNewRoundNotifications).toHaveBeenCalledWith(
        "e1",
        "New Event",
        "u1",
      );
    });
  });

  describe("useCloseEvent", () => {
    it("closes an event successfully", async () => {
      const { closeEventInSupabase } = require("@/services/events");
      const mockEvent = { id: "e1", name: "Active Event" };
      closeEventInSupabase.mockResolvedValueOnce(undefined);

      const { result } = await renderHook(() => useCloseEvent(), { wrapper });

      await act(async () => {
        await result.current.mutateAsync(mockEvent as any);
      });

      expect(closeEventInSupabase).toHaveBeenCalledWith(
        expect.objectContaining(mockEvent),
        expect.anything(),
      );
    });
  });
});
