import React from "react";
import { Alert } from "react-native";
import { act, render, renderHook, screen } from "@testing-library/react-native";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { SelectedUserCard } from "@/components/add/SelectedUserCard";
import { AddBeerModals } from "@/components/add/AddBeerModals";
import { SimplePourFeedback } from "@/components/animations/SimplePourFeedback";
import { QRGenerator } from "@/components/features/QRGenerator";
import { HomeEmptyState } from "@/components/home/HomeEmptyState";
import { RankingRow } from "@/components/ranking/RankingRow";
import { RankingSplit } from "@/components/ranking/RankingSplit";
import { RankingTimeline } from "@/components/ranking/RankingTimeline";
import { useAddBeerAction } from "@/hooks/add/useAddBeerAction";
import { useExportData } from "@/hooks/home/useExportData";
import { useHomeActions } from "@/hooks/home/useHomeActions";
import { useScanHandler } from "@/hooks/home/useScanHandler";
import {
  addBeer,
  getBeers,
  getEventMembership,
  redeemBeerStamp,
} from "@/services/supabase";
import { drinkWord, getDrinkMode } from "@/utils/eventPresets";
import { selectRandomPayer } from "@/utils/home/homeHelpers";

let mockBeers: any;

jest.mock("@expo/vector-icons", () => {
  const { Text } = jest.requireActual("react-native");
  return { Ionicons: ({ name }: any) => <Text>{`icon:${name}`}</Text> };
});
jest.mock("react-native-qrcode-svg", () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock("@/hooks/query", () => ({ useBeersQuery: () => mockBeers }));
jest.mock("@/services/audio", () => ({
  audioService: { playPsst: jest.fn() },
}));
jest.mock("@/services/supabase", () => ({
  addBeer: jest.fn(),
  getBeers: jest.fn(),
  getEventMembership: jest.fn(),
  redeemBeerStamp: jest.fn(),
}));

const mocked = (fn: unknown) => fn as jest.Mock;
const alertSpy = jest.spyOn(Alert, "alert");
const lastAlert = () => alertSpy.mock.calls.at(-1)?.slice(0, 2);

beforeEach(() => {
  jest.clearAllMocks();
  alertSpy.mockImplementation(() => undefined);
  mocked(getEventMembership).mockResolvedValue({ membership: null });
  mockBeers = {
    data: [
      { user_id: "u1", created_at: "2026-12-24T21:00:00.000Z" },
      { user_id: "u2", created_at: "2026-12-24T20:00:00.000Z" },
      { user_id: "u1", created_at: "2026-12-24T19:00:00.000Z" },
    ],
    isError: false,
  };
});

const COUNTS = [
  { userId: "u1", name: "Ann", count: 2, isAdmin: false },
  { userId: "u2", name: "Bob", count: 1, isAdmin: false },
];

/** Drink mode, then "Beer", "Beers", "beer", "beers", filled icon, outline icon. */
const MODES = [
  [undefined, "Beer", "Beers", "beer", "beers", "beer", "beer-outline"],
  [null, "Beer", "Beers", "beer", "beers", "beer", "beer-outline"],
  ["beer", "Beer", "Beers", "beer", "beers", "beer", "beer-outline"],
  ["prosecco", "Drink", "Drinks", "drink", "drinks", "wine", "wine-outline"],
  [
    "cocktails",
    "Cocktail",
    "Cocktails",
    "cocktail",
    "cocktails",
    "wine",
    "wine-outline",
  ],
  ["all_drinks", "Drink", "Drinks", "drink", "drinks", "cafe", "cafe-outline"],
] as const;

describe("a beer round keeps its texts character for character", () => {
  it.each([undefined, null, "beer", "unknown_mode"])(
    "mode %s",
    async (mode) => {
      await render(
        <>
          <SelectedUserCard
            user={{ id: "u1", name: "Ann" } as any}
            loading={false}
            canIssueStamps
            hasActiveEvent
            showParticipantQr
            drinkMode={mode}
            onAddBeer={jest.fn()}
            onStampQr={jest.fn()}
            onUserQr={jest.fn()}
            onParticipantQr={jest.fn()}
          />
          <SimplePourFeedback visible drinkMode={mode} onComplete={jest.fn()} />
          <RankingRow
            person={COUNTS[1]!}
            index={1}
            isLeader={false}
            topCount={2}
            drinkMode={mode}
          />
          <HomeEmptyState drinkMode={mode} />
        </>,
      );
      expect(screen.getByText("Ready for a beer?")).toBeTruthy();
      expect(screen.getByText("Add 1 Beer")).toBeTruthy();
      expect(screen.getByLabelText("Add beer")).toBeTruthy();
      expect(screen.getByText("Beer Logged!")).toBeTruthy();
      expect(
        screen.getByLabelText("Dismiss beer logged feedback"),
      ).toBeTruthy();
      expect(screen.getByLabelText("2. Bob, 1 beer")).toBeTruthy();
      expect(screen.getByText("No beers logged yet!")).toBeTruthy();
      expect(screen.queryByText(/drink|cocktail|wine|cafe/i)).toBeNull();
    },
  );
});

it("drinkWord follows the count", () => {
  expect([0, 1, 2].map((n) => drinkWord(getDrinkMode(null), n))).toEqual([
    "beers",
    "beer",
    "beers",
  ]);
  expect([0, 1, 2].map((n) => drinkWord(getDrinkMode("cocktails"), n))).toEqual(
    ["cocktails", "cocktail", "cocktails"],
  );
});

describe.each(MODES)(
  "drink mode %s",
  (drinkMode, One, Many, one, many, icon, outlineIcon) => {
    it("names the drink on the Add card", async () => {
      await render(
        <SelectedUserCard
          user={{ id: "u1", name: "Ann" } as any}
          loading={false}
          canIssueStamps
          hasActiveEvent
          showParticipantQr={false}
          drinkMode={drinkMode}
          onAddBeer={jest.fn()}
          onStampQr={jest.fn()}
          onUserQr={jest.fn()}
          onParticipantQr={jest.fn()}
        />,
      );
      expect(screen.getByText(`Ready for a ${one}?`)).toBeTruthy();
      expect(screen.getByText(`Add 1 ${One}`)).toBeTruthy();
      expect(screen.getByText(`icon:${icon}`)).toBeTruthy();
      expect(screen.getByTestId("add.add_beer").props.accessibilityLabel).toBe(
        `Add ${one}`,
      );
    });

    it("names the drink in the logged feedback of the Add screen", async () => {
      await render(
        <AddBeerModals
          showQR={false}
          closeQrModal={jest.fn()}
          selectedUser={null}
          activeEvent={{ id: "e1", name: "Round", drink_mode: drinkMode }}
          stampId={undefined}
          qrMode="log"
          handleShareQr={jest.fn()}
          shareLoading={false}
          qrRef={{ current: null }}
          qrViewRef={{ current: null }}
          useFullAnimation={false}
          showAnimation
          handleAnimationComplete={jest.fn()}
        />,
      );
      expect(screen.getByText(`${One} Logged!`)).toBeTruthy();
      expect(screen.getByText(`icon:${icon}`)).toBeTruthy();
      expect(
        screen.getByLabelText(`Dismiss ${one} logged feedback`),
      ).toBeTruthy();
    });

    it.each([
      ["log", `Log +1 ${one} for Ann`, `Admin scans to log a ${one}`],
      [
        "stamp",
        `Stamp +1 ${one} for Ann`,
        `Show this to the participant to claim one ${one}`,
      ],
      ["participant_log", "Ann — Round", `Organizer scans to log a ${one}`],
    ] as const)(
      "names the drink on the %s QR code",
      async (mode, label, hint) => {
        await render(
          <QRGenerator
            userId="u1"
            userName="Ann"
            eventName="Round"
            eventId="e1"
            mode={mode}
            drinkMode={drinkMode}
          />,
        );
        expect(screen.getByText(label)).toBeTruthy();
        expect(screen.getByText(hint)).toBeTruthy();
      },
    );

    it("names the drink in the ranking list", async () => {
      await render(
        <>
          {COUNTS.map((person, index) => (
            <RankingRow
              key={person.userId}
              person={person}
              index={index}
              isLeader={index === 0}
              topCount={2}
              drinkMode={drinkMode}
            />
          ))}
          <HomeEmptyState drinkMode={drinkMode} />
        </>,
      );
      expect(screen.getByLabelText(`1. Ann, 2 ${many}, leader`)).toBeTruthy();
      expect(screen.getByLabelText(`2. Bob, 1 ${one}`)).toBeTruthy();
      expect(screen.getByText(many)).toBeTruthy();
      expect(screen.getByText(one)).toBeTruthy();
      expect(screen.getByText(`No ${many} logged yet!`)).toBeTruthy();
      expect(screen.getByText(`icon:${outlineIcon}`)).toBeTruthy();
    });

    it("names the drink in the timeline", async () => {
      const timeline = (
        <RankingTimeline
          eventId="e1"
          counts={COUNTS}
          slots={["u1", "u2"]}
          drinkMode={drinkMode}
          onToggle={jest.fn()}
        />
      );
      const view = await render(timeline);
      expect(screen.getByText(`${Many} over time`)).toBeTruthy();
      expect(
        screen.getByLabelText(`${Many} over time. Ann 2, Bob 1`),
      ).toBeTruthy();
      await view.unmount();

      mockBeers = { data: [], isError: false };
      await render(timeline);
      expect(
        screen.getByText(`The timeline starts at three ${many}.`),
      ).toBeTruthy();
    });

    it("names the drink in the split", async () => {
      const view = await render(
        <RankingSplit counts={COUNTS} beerPrice={8} drinkMode={drinkMode} />,
      );
      expect(screen.getByText(`3 ${many} · 2 people`)).toBeTruthy();
      expect(screen.getByText(Many)).toBeTruthy();
      expect(screen.getByLabelText(`Ann: 2 ${many}, 67%`)).toBeTruthy();
      expect(screen.getByLabelText(`Bob: 1 ${one}, 33%`)).toBeTruthy();
      await view.unmount();

      await render(<RankingSplit counts={[]} drinkMode={drinkMode} />);
      expect(
        screen.getByText(`The split starts at three ${many}.`),
      ).toBeTruthy();
    });

    describe("messages after a tap on Add", () => {
      afterEach(() => jest.useRealTimers());
      const ann = { id: "u1", name: "Ann" } as any;
      const bob = { id: "u2", name: "Bob" } as any;
      const round = { id: "e1", name: "Round", drink_mode: drinkMode } as any;
      const add = async (overrides: object = {}) => {
        const client = new QueryClient();
        const { result } = await renderHook(
          () =>
            useAddBeerAction({
              currentUser: ann,
              selectedUser: ann,
              activeEvent: round,
              memberIds: ["u1", "u2"],
              canManageLogs: false,
              canCloseEvent: true,
              isOnline: true,
              addOfflineMutation: jest.fn(async () => undefined),
              onAnimationStart: jest.fn(),
              onAnimationStop: jest.fn(),
              onUserCleared: jest.fn(),
              ...overrides,
            }),
          {
            wrapper: ({ children }: { children: React.ReactNode }) => (
              <QueryClientProvider client={client}>
                {children}
              </QueryClientProvider>
            ),
          },
        );
        await act(async () => result.current.handleAddBeer());
      };

      it.each([
        [
          "Select Profile",
          `Please select your profile in Settings before logging ${many}.`,
          { currentUser: null },
        ],
        [
          "Round Expired",
          `The time of this round is over, so no more ${many} can be added. Please end it on the Home tab.`,
          { activeEvent: { ...round, expires_at: "2020-01-01T00:00:00Z" } },
        ],
        [
          "Round Expired",
          `The time of this round is over, so no more ${many} can be added. Please ask the organizer to end it.`,
          {
            canCloseEvent: false,
            activeEvent: { ...round, expires_at: "2020-01-01T00:00:00Z" },
          },
        ],
        [
          "Not Authorized",
          `Only admins can add ${many} for other users.`,
          { selectedUser: bob },
        ],
        [
          "Queued",
          `${One} will be logged when you reconnect.`,
          { isOnline: false },
        ],
      ])("%s: %s", async (title, message, overrides) => {
        await add(overrides);
        expect(lastAlert()).toEqual([title, message]);
      });

      it.each([
        [
          "Unavailable",
          `${One} logging is unavailable until the database is ready.`,
          { beer: null, newBadges: [] },
        ],
        [
          "Already Saved",
          `The first try had already saved this ${one} for Ann. It was not added again.`,
          { beer: { id: "b1" }, newBadges: [], alreadySaved: true },
        ],
      ])("%s: %s", async (title, message, saved) => {
        mocked(addBeer).mockResolvedValueOnce(saved);
        await add();
        expect(lastAlert()).toEqual([title, message]);
      });

      it.each([
        [
          "No Answer From the Server",
          `The ${one} may not have been saved. Please try again; it will not be counted twice.`,
          { message: "TimeoutError: The server did not answer in time" },
        ],
        [
          "Not Authorized",
          `Your selected profile does not have permission to log this ${one} on this device.`,
          { code: "42501" },
        ],
        [
          "Error",
          `Failed to add ${one}. Please try again.`,
          new Error("offline"),
        ],
      ])("%s: %s", async (title, message, error) => {
        mocked(addBeer).mockRejectedValueOnce(error);
        await add();
        expect(lastAlert()).toEqual([title, message]);
      });

      it("announces a badge", async () => {
        jest.useFakeTimers();
        mocked(addBeer).mockResolvedValueOnce({
          beer: { id: "b1" },
          newBadges: ["hat_trick"],
        });
        await add();
        jest.advanceTimersByTime(500);
        expect(lastAlert()?.[1]).toBe(
          `You earned: Hat Trick\n\nAdded a ${one} for Ann!`,
        );
      });

      it("asks about somebody who was removed from the round", async () => {
        mocked(getEventMembership).mockResolvedValueOnce({
          membership: { status: "removed" },
        });
        alertSpy.mockImplementationOnce((_title, _message, buttons) =>
          buttons?.[0]?.onPress?.(),
        );
        await add({ memberIds: [], selectedUser: bob, canManageLogs: true });
        const [, message, buttons] = alertSpy.mock.calls[0]!;
        expect(message).toBe(
          `Bob was removed from the round. Add the ${one} anyway?`,
        );
        expect(buttons?.map((b) => b.text)).toEqual(["Cancel", `Add ${One}`]);
      });
    });

    describe("Home", () => {
      const round = { id: "e1", name: "Round", drink_mode: drinkMode };

      it("draws who pays and names the drink when nobody has logged one", async () => {
        const { result } = await renderHook(() =>
          useHomeActions({
            currentUser: { id: "u1" },
            activeEvent: round,
            startEvent: jest.fn(),
            eventActions: {},
            beerCounts: [],
            selectRandomPayer,
            showNoActiveRound: jest.fn(),
            showPassRequired: jest.fn(),
          }),
        );
        result.current.handleWhoPays();
        expect(lastAlert()).toEqual([
          "Who Pays?",
          `Nobody has logged any ${many} yet!`,
        ]);
        await result.current.handleShareBill();
        expect(lastAlert()).toEqual([
          "No Bill Yet",
          `Nobody has logged a ${one} in this round.`,
        ]);
      });

      it("names the drink when there is nothing to export", async () => {
        mocked(getBeers).mockResolvedValueOnce([]);
        await useExportData().handleExportData(round);
        expect(lastAlert()).toEqual([
          "Export",
          `No ${many} logged for this event yet.`,
        ]);
      });

      const ID = "11111111-1111-1111-1111-111111111111";
      const scan = async (payload: object, canManageLogs = true) => {
        const { result } = await renderHook(() =>
          useScanHandler(
            { id: "u1" },
            { ...round, id: ID },
            { canManageLogs },
            jest.fn(),
            jest.fn(),
            jest.fn(),
          ),
        );
        await act(async () =>
          result.current.handleScan(
            JSON.stringify({ v: 1, type: "STAMP_BEER", ...payload }),
          ),
        );
      };

      it("names the drink after a redeemed stamp", async () => {
        mocked(redeemBeerStamp)
          .mockResolvedValueOnce({ ok: true, newBadges: [] })
          .mockResolvedValueOnce({ ok: true, newBadges: ["hat_trick"] });
        await scan({ stampId: ID });
        expect(lastAlert()).toEqual([
          "Stamp Redeemed",
          `+1 ${one} added successfully.`,
        ]);
        await scan({ stampId: ID });
        expect(lastAlert()).toEqual([
          "Stamp Redeemed",
          `+1 ${one} added.\nNew badges: Hat Trick`,
        ]);
      });

      it("names the drink after a scanned user QR code", async () => {
        mocked(addBeer)
          .mockResolvedValueOnce({ newBadges: ["hat_trick"] })
          .mockRejectedValueOnce(new Error("insert failed"))
          .mockRejectedValueOnce(new Error("offline"));
        await scan({ userId: ID, eventId: ID });
        expect(lastAlert()?.[1]).toBe(
          `You earned: Hat Trick\n\n${One} logged via scan!`,
        );
        await scan({ userId: ID, eventId: ID });
        expect(lastAlert()).toEqual([
          "Error",
          `Failed to log ${one}. Please try again.`,
        ]);
        await scan({ userId: ID, eventId: ID });
        expect(lastAlert()).toEqual([
          "No Answer From the Server",
          `The ${one} may not have been saved. Please scan the code again; it will not be counted twice.`,
        ]);
        await scan({ userId: ID }, false);
        expect(lastAlert()).toEqual([
          "Not Authorized",
          `Only admins can log ${many} for other users.`,
        ]);
      });
    });
  },
);

it("who pays: beer mugs and Prost only in a beer round", () => {
  selectRandomPayer(COUNTS.slice(0, 1));
  expect(alertSpy).toHaveBeenLastCalledWith(
    "🍻 The Round is On...",
    "Ann! \n\nGet ready to open that wallet.",
    [{ text: "Prost!" }],
  );
  selectRandomPayer(COUNTS.slice(0, 1), "prosecco");
  expect(alertSpy).toHaveBeenLastCalledWith(
    "🥂 The Round is On...",
    "Ann! \n\nGet ready to open that wallet.",
    [{ text: "Cheers!" }],
  );
});
