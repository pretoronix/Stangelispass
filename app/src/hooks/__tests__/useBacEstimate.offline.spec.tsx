import React from "react";
import { act, renderHook, waitFor } from "@testing-library/react-native";
import {
  onlineManager,
  QueryClient,
  QueryClientProvider,
} from "@tanstack/react-query";
import { useBacEstimate } from "@/hooks/useBacEstimate";

const mockGetBeers = jest.fn();
jest.mock("@/providers/AppProvider", () => ({
  useApp: () => ({ offlineQueue: [] }),
}));
jest.mock("@/services/beers", () => ({
  ...jest.requireActual("@/services/beers"),
  getBeersByUser: (...args: any[]) => mockGetBeers(...args),
}));

afterEach(() => onlineManager.setOnline(true));

it("gives no estimate while a due refresh waits for the network", async () => {
  const beers = (count: number) =>
    Array.from({ length: count }, (_, i) => ({
      id: String(i),
      event_id: "e1",
      created_at: new Date().toISOString(),
    }));
  mockGetBeers.mockResolvedValue(beers(1));
  const client = new QueryClient({
    defaultOptions: { queries: { gcTime: Infinity } },
  });
  const user = { id: "u1", weight_kg: 80, gender: "male" } as any;
  const { result } = await renderHook(() => useBacEstimate(user), {
    wrapper: ({ children }: any) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    ),
  });
  await waitFor(() => expect(result.current.stats.bac).toBeGreaterThan(0));

  mockGetBeers.mockResolvedValue(beers(5));
  onlineManager.setOnline(false);
  await act(async () => {
    void client.invalidateQueries({ queryKey: ["beers"] });
  });
  await waitFor(() =>
    expect(result.current.stats).toEqual({
      bac: 0,
      canDrive: false,
      clearInHours: 0,
    }),
  );
  await act(async () => onlineManager.setOnline(true));
  await waitFor(() => expect(result.current.stats.bac).toBeGreaterThan(1));
});
