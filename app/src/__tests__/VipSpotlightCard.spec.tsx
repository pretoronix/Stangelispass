import React from "react";
import { Alert } from "react-native";
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react-native";
import { VipSpotlightCard } from "@/components/features/vip/VipSpotlightCard";
import {
  addVipQuote,
  deleteVipQuote,
  getVipQuotes,
  setEventVip,
} from "@/services/vipSpotlight";

let mockHidden = {
  blockedUserIds: [] as string[],
  reportedVipQuoteIds: [] as string[],
};
const mockSheet = jest.fn();

jest.mock("@expo/vector-icons", () => {
  const { Text } = jest.requireActual("react-native");
  return { Ionicons: ({ name }: any) => <Text>{`icon:${name}`}</Text> };
});
jest.mock("@/services/vipSpotlight", () => ({
  VIP_TITLE_PRESETS: jest.requireActual("@/services/vipSpotlight")
    .VIP_TITLE_PRESETS,
  getVipQuotes: jest.fn(),
  addVipQuote: jest.fn(),
  deleteVipQuote: jest.fn(),
  setEventVip: jest.fn(),
}));
jest.mock("@/hooks/useModeration", () => ({
  useHiddenContent: () => mockHidden,
}));
jest.mock("@/components/features/moderation/ContentModerationSheet", () => ({
  ContentModerationSheet: (props: any) => {
    mockSheet(props);
    return null;
  },
}));

const s = {
  get: getVipQuotes as jest.Mock,
  add: addVipQuote as jest.Mock,
  del: deleteVipQuote as jest.Mock,
  set: setEventVip as jest.Mock,
};
const alertSpy = jest.spyOn(Alert, "alert").mockImplementation(() => {});

const quotes = [
  { id: "q1", event_id: "e1", author_id: "bob", quote: "To love!" },
  { id: "q2", event_id: "e1", author_id: "me", quote: "My line" },
  { id: "q3", event_id: "e1", author_id: "gone", quote: "Old line" },
];
type Props = React.ComponentProps<typeof VipSpotlightCard>;
const props: Props = {
  eventId: "e1",
  currentUserId: "me",
  canManageEvent: false,
  vipUserId: "vip",
  vipTitle: "Bride",
  members: [
    { userId: "vip", name: "Vera" },
    { userId: "bob", name: "Bob" },
  ],
  onVipUpdated: jest.fn(),
};
const renderCard = (over: Partial<Props> = {}) =>
  render(<VipSpotlightCard {...props} {...over} />);
const expand = () => fireEvent.press(screen.getByTestId("vip.toggle_quotes"));

beforeEach(() => {
  jest.clearAllMocks();
  mockHidden = { blockedUserIds: [], reportedVipQuoteIds: [] };
  s.get.mockResolvedValue(quotes);
  s.add.mockResolvedValue({ quote: quotes[1] });
  s.del.mockResolvedValue({ success: true });
  s.set.mockResolvedValue({ success: true });
});

describe("VipSpotlightCard: display", () => {
  it("renders nothing for members when no VIP is pinned", async () => {
    await renderCard({ vipUserId: null });
    expect(screen.toJSON()).toBeNull();
    expect(s.get).not.toHaveBeenCalled();
  });

  it("shows title, name and latest quote; members cannot change the VIP", async () => {
    await renderCard();
    expect(screen.getByText("BRIDE")).toBeTruthy();
    expect(screen.getByText("Vera")).toBeTruthy();
    expect(await screen.findByText("“To love!”")).toBeTruthy();
    expect(screen.queryByTestId("vip.edit_button")).toBeNull();
  });

  it("falls back to neutral texts for an unknown VIP without title", async () => {
    await renderCard({ vipUserId: "left", vipTitle: null });
    expect(screen.getAllByText("VIP")).toHaveLength(2);
  });

  it.each([
    ["bride", "BRIDE"],
    ["groom", "GROOM"],
    ["couple", "BRIDE & GROOM"],
    ["classic", "LEGEND"],
  ] as const)(
    "uses template-aware default title for %s when vipTitle is missing",
    async (eventTemplate, expectedBadge) => {
      await renderCard({
        vipUserId: "vip",
        vipTitle: null,
        eventTemplate,
      });
      expect(screen.getByText(expectedBadge)).toBeTruthy();
    },
  );

  it("hides quotes of blocked members and reported quotes (1.2)", async () => {
    mockHidden = { blockedUserIds: ["bob"], reportedVipQuoteIds: ["q3"] };
    await renderCard();
    await expand();
    expect(await screen.findByText("Quote Wall (1)")).toBeTruthy();
    expect(screen.queryByText("“To love!”")).toBeNull();
    expect(screen.queryByText("“Old line”")).toBeNull();
  });

  it("shows an empty quote wall and collapses again", async () => {
    s.get.mockResolvedValue([]);
    await renderCard();
    await expand();
    expect(screen.getByText(/No quotes yet/)).toBeTruthy();
    await expand();
    expect(screen.queryByText(/No quotes yet/)).toBeNull();
  });
});

describe("VipSpotlightCard: quotes", () => {
  it("posts a quote, clears the input and reloads", async () => {
    await renderCard();
    await expand();
    await fireEvent.press(screen.getByTestId("vip.quote_submit"));
    await fireEvent.changeText(screen.getByTestId("vip.quote_input"), "  ");
    await fireEvent.press(screen.getByTestId("vip.quote_submit"));
    expect(s.add).not.toHaveBeenCalled();

    await fireEvent.changeText(screen.getByTestId("vip.quote_input"), "Yes!");
    await fireEvent.press(screen.getByTestId("vip.quote_submit"));
    expect(s.add).toHaveBeenCalledWith({
      eventId: "e1",
      authorId: "me",
      quote: "Yes!",
    });
    expect(screen.getByTestId("vip.quote_input").props.value).toBe("");
    // On mount, on opening the wall and after posting.
    await waitFor(() => expect(s.get).toHaveBeenCalledTimes(3));
  });

  it("loads quotes of the others on pull to refresh", async () => {
    const view = await renderCard();
    expect(s.get).toHaveBeenCalledTimes(1);
    await view.rerender(<VipSpotlightCard {...props} refreshKey={1} />);
    expect(s.get).toHaveBeenCalledTimes(2);
  });

  it("keeps the quotes when loading them again fails", async () => {
    const view = await renderCard();
    await expand();
    expect(await screen.findByText("Quote Wall (3)")).toBeTruthy();
    s.get.mockRejectedValue(new Error("offline"));
    await view.rerender(<VipSpotlightCard {...props} refreshKey={1} />);
    await waitFor(() => expect(s.get).toHaveBeenCalledTimes(3));
    expect(screen.getByText("Quote Wall (3)")).toBeTruthy();
    expect(screen.getByTestId("vip.delete_quote.q2")).toBeTruthy();
    expect(screen.queryByText("Could not load quotes.")).toBeNull();
  });

  it("offers a retry when there are no quotes to show", async () => {
    s.get.mockRejectedValue(new Error("offline"));
    await renderCard();
    await expand();
    expect(await screen.findByText("Could not load quotes.")).toBeTruthy();
    expect(screen.queryByText(/No quotes yet/)).toBeNull();
    s.get.mockResolvedValue(quotes);
    await fireEvent.press(screen.getByTestId("vip.quotes_retry"));
    expect(await screen.findByText("Quote Wall (3)")).toBeTruthy();
    expect(screen.queryByText("Could not load quotes.")).toBeNull();
  });

  it("keeps the text when the quote is rejected", async () => {
    s.add.mockResolvedValue({ quote: null, error: "Please rephrase" });
    await renderCard();
    await expand();
    await fireEvent.changeText(screen.getByTestId("vip.quote_input"), "bad");
    await fireEvent.press(screen.getByTestId("vip.quote_submit"));
    expect(alertSpy).toHaveBeenCalledWith(
      "Could not post quote",
      "Please rephrase",
    );
    expect(screen.getByTestId("vip.quote_input").props.value).toBe("bad");
  });

  it("lets members delete only their own and report only others' quotes", async () => {
    await renderCard();
    await expand();
    expect(await screen.findByTestId("vip.delete_quote.q2")).toBeTruthy();
    expect(screen.queryByTestId("vip.delete_quote.q1")).toBeNull();
    expect(screen.queryByTestId("vip.report_quote.q2")).toBeNull();
    await fireEvent.press(screen.getByTestId("vip.delete_quote.q2"));
    expect(s.del).not.toHaveBeenCalled();
    const deleteButtons = alertSpy.mock.calls.at(-1)?.[2] as any[];
    await act(async () =>
      deleteButtons.find((b) => b.text === "Delete").onPress(),
    );
    expect(s.del).toHaveBeenCalledWith("q2", "me");
    await waitFor(() => expect(s.get).toHaveBeenCalledTimes(3));
  });

  it.each([
    ["No rights", "No rights"],
    [undefined, "Could not delete quote."],
  ])("shows an error when deletion fails (%s)", async (error, shown) => {
    s.del.mockResolvedValue({ success: false, error });
    await renderCard({ canManageEvent: true });
    await expand();
    await fireEvent.press(await screen.findByTestId("vip.delete_quote.q1"));
    const deleteButtons = alertSpy.mock.calls.at(-1)?.[2] as any[];
    await act(async () =>
      deleteButtons.find((b) => b.text === "Delete").onPress(),
    );
    expect(alertSpy).toHaveBeenLastCalledWith("Error", shown);
    // On mount and on opening the wall; a failed deletion does not reload.
    expect(s.get).toHaveBeenCalledTimes(2);
  });

  it("opens and closes the report sheet with the author's name", async () => {
    await renderCard();
    await expand();
    await fireEvent.press(await screen.findByTestId("vip.report_quote.q1"));
    const sheet = () => mockSheet.mock.calls.at(-1)?.[0];
    expect(sheet().target).toEqual({
      vipQuoteId: "q1",
      userId: "bob",
      userName: "Bob",
    });
    await fireEvent.press(screen.getByTestId("vip.report_quote.q3"));
    expect(sheet().target.userName).toBe("this member");
    await act(async () => sheet().onClose());
    expect(sheet().target).toBeNull();
  });

  it("is read-only without a selected profile", async () => {
    await renderCard({ currentUserId: null, canManageEvent: true });
    await expand();
    expect(screen.queryByTestId("vip.quote_input")).toBeNull();
    expect(screen.queryByTestId("vip.report_quote.q1")).toBeNull();
    await fireEvent.press(await screen.findByTestId("vip.delete_quote.q1"));
    expect(s.del).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByTestId("vip.edit_button"));
    await fireEvent.press(screen.getByTestId("vip.select.bob"));
    expect(s.set).not.toHaveBeenCalled();
  });
});

describe("VipSpotlightCard: organizer picker", () => {
  it("pins a VIP with a preset title", async () => {
    await renderCard({ canManageEvent: true, vipUserId: null, vipTitle: null });
    await fireEvent.press(screen.getByTestId("vip.pin_button"));
    expect(screen.queryByText("Remove VIP Spotlight")).toBeNull();
    await fireEvent.press(screen.getByText("Bride"));
    await fireEvent.press(screen.getByTestId("vip.select.bob"));
    expect(s.set).toHaveBeenCalledWith({
      eventId: "e1",
      callerId: "me",
      vipUserId: "bob",
      vipTitle: "Bride",
    });
    expect(props.onVipUpdated).toHaveBeenCalledTimes(1);
    expect(screen.queryByText("👑 VIP Spotlight")).toBeNull();
  });

  it("renders all 7 VIP title presets and applies template default in picker", async () => {
    await renderCard({
      canManageEvent: true,
      vipUserId: null,
      vipTitle: null,
      eventTemplate: "bride",
      accentColor: "#F2A7B5",
    });
    expect(
      screen.getByText("Pin a Bride / VIP Spotlight for the night"),
    ).toBeTruthy();
    await fireEvent.press(screen.getByTestId("vip.pin_button"));

    for (const preset of [
      "Bride",
      "Groom",
      "Bride & Groom",
      "Maid of Honor",
      "Best Man",
      "Birthday VIP",
      "Legend",
    ]) {
      expect(screen.getByText(preset)).toBeTruthy();
    }
    const input = screen.getByPlaceholderText(/Custom title/);
    expect(input.props.value).toBe("Bride");
  });

  it("changes to a custom title, starting from the current one", async () => {
    await renderCard({ canManageEvent: true, vipTitle: null });
    await fireEvent.press(screen.getByTestId("vip.edit_button"));
    const input = screen.getByPlaceholderText(/Custom title/);
    expect(input.props.value).toBe("VIP");
    await fireEvent.changeText(input, "Captain");
    await fireEvent.press(screen.getByTestId("vip.select.vip"));
    expect(s.set).toHaveBeenCalledWith(
      expect.objectContaining({ vipUserId: "vip", vipTitle: "Captain" }),
    );
  });

  it("removes the spotlight", async () => {
    await renderCard({ canManageEvent: true });
    await fireEvent.press(screen.getByTestId("vip.edit_button"));
    await fireEvent.press(screen.getByText("Remove VIP Spotlight"));
    expect(s.set).toHaveBeenCalledWith(
      expect.objectContaining({ vipUserId: null }),
    );
  });

  it.each([
    ["No rights", "No rights"],
    [undefined, "Please try again."],
  ])("keeps the picker open when saving fails (%s)", async (error, shown) => {
    s.set.mockResolvedValue({ success: false, error });
    await renderCard({ canManageEvent: true });
    await fireEvent.press(screen.getByTestId("vip.edit_button"));
    await fireEvent.press(screen.getByTestId("vip.select.bob"));
    expect(alertSpy).toHaveBeenCalledWith("Could not update VIP", shown);
    expect(props.onVipUpdated).not.toHaveBeenCalled();
    expect(screen.getByText("👑 VIP Spotlight")).toBeTruthy();
  });

  it("closes without changes via the X and the system back gesture", async () => {
    await renderCard({ canManageEvent: true });
    const title = () => screen.queryByText("👑 VIP Spotlight");
    await fireEvent.press(screen.getByTestId("vip.edit_button"));
    await fireEvent.press(screen.getByText("icon:close"));
    expect(title()).toBeNull();
    await fireEvent.press(screen.getByTestId("vip.edit_button"));
    await fireEvent(title()!, "requestClose");
    expect(title()).toBeNull();
    expect(s.set).not.toHaveBeenCalled();
  });

  // Icon-only button.
  it("labels the picker's close button", async () => {
    await renderCard({ canManageEvent: true });
    await fireEvent.press(screen.getByTestId("vip.edit_button"));
    expect(screen.getByLabelText(/close/i)).toBeTruthy();
  });
});

it("ignores haptics failures", async () => {
  const Haptics = require("expo-haptics");
  Haptics.selectionAsync.mockRejectedValueOnce(new Error("none"));
  Haptics.notificationAsync.mockRejectedValueOnce(new Error("none"));
  await renderCard({ canManageEvent: true });
  await expand();
  await fireEvent.changeText(screen.getByTestId("vip.quote_input"), "Hi");
  await fireEvent.press(screen.getByTestId("vip.quote_submit"));
  await fireEvent.press(screen.getByTestId("vip.edit_button"));
  await fireEvent.press(screen.getByTestId("vip.select.bob"));
  expect(props.onVipUpdated).toHaveBeenCalled();
  expect(alertSpy).not.toHaveBeenCalled();
});
