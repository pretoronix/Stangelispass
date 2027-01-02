import React from "react";
import { Text } from "react-native";
import { act, render } from "@testing-library/react-native";
import { useQuery } from "@tanstack/react-query";
import { QueryProvider, queryClient } from "@/providers/QueryProvider";

// The real cache library, on a storage that survives the "restart" of the app.
jest.unmock("@tanstack/react-query-persist-client");
jest.unmock("@tanstack/query-async-storage-persister");
const mockStored = new Map<string, string>();
jest.mock("@react-native-async-storage/async-storage", () => ({
  __esModule: true,
  default: {
    getItem: jest.fn(async (key: string) => mockStored.get(key) ?? null),
    setItem: jest.fn(async (key: string, value: string) => {
      mockStored.set(key, value);
    }),
    removeItem: jest.fn(async (key: string) => {
      mockStored.delete(key);
    }),
    getAllKeys: jest.fn(async () => [...mockStored.keys()]),
    multiRemove: jest.fn(async () => undefined),
  },
}));

const DAY = 24 * 60 * 60 * 1000;
const people = [{ id: "u1", name: "Ann" }];
const mockLoad = jest.fn();

function People() {
  const { data } = useQuery<typeof people>({
    queryKey: ["users"],
    queryFn: mockLoad,
    retry: false,
  });
  return <Text>{data ? data.map((p) => p.name).join() : "nobody"}</Text>;
}

let app: Awaited<ReturnType<typeof render>>;
const openApp = async () => {
  app = await render(
    <QueryProvider>
      <People />
    </QueryProvider>,
  );
  await wait(3_000);
};
const wait = (ms: number) =>
  act(async () => {
    await jest.advanceTimersByTimeAsync(ms);
  });
const closeApp = async () => {
  await app.unmount();
  queryClient.clear();
};

// Only forward: the cache library limits its writes by the clock.
let start = Date.parse("2027-01-01T18:00:00.000Z");
beforeEach(() => {
  start += 30 * DAY;
  jest.useFakeTimers({ now: start });
  mockStored.clear();
  queryClient.clear();
});
afterEach(async () => {
  await closeApp();
  await wait(3_000);
  jest.useRealTimers();
});

const noSignal = () =>
  mockLoad.mockRejectedValue(new TypeError("Network request failed"));

it("knows the people of a weekend round after days without a connection", async () => {
  mockLoad.mockResolvedValue(people);
  await openApp();
  await closeApp();
  noSignal();
  jest.setSystemTime(Date.now() + 3 * DAY);
  await openApp();
  expect(app.getByText("Ann")).toBeTruthy();
});

it("knows them after a failed refresh and a restart", async () => {
  mockLoad.mockResolvedValue(people);
  await openApp();
  noSignal();
  await act(async () => {
    await queryClient.invalidateQueries();
  });
  await wait(3_000);
  expect(queryClient.getQueryState(["users"])?.status).toBe("error");
  await closeApp();
  await openApp();
  expect(app.getByText("Ann")).toBeTruthy();
});

it("forgets them a week after the app was last used", async () => {
  mockLoad.mockResolvedValue(people);
  await openApp();
  await closeApp();
  noSignal();
  jest.setSystemTime(Date.now() + 8 * DAY);
  await openApp();
  expect(app.getByText("nobody")).toBeTruthy();
});

it("keeps them for as long while the app stays open", () => {
  expect(queryClient.getDefaultOptions().queries?.gcTime).toBe(7 * DAY);
});
