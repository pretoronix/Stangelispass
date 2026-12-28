import React from "react";
import { Alert } from "react-native";
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react-native";
import { PollsModal } from "@/components/features/polls/PollsModal";
import {
  POLL_PRESETS,
  closeEventPoll,
  createEventPoll,
  getEventPolls,
  voteEventPoll,
} from "@/services/polls";

let mockHidden = {
  blockedUserIds: [] as string[],
  reportedPollIds: [] as string[],
};
const mockSheet = jest.fn();

jest.mock("@/services/polls", () => ({
  ...jest.requireActual("@/services/polls"),
  getEventPolls: jest.fn(),
  createEventPoll: jest.fn(),
  voteEventPoll: jest.fn(),
  closeEventPoll: jest.fn(),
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

const mocked = {
  get: getEventPolls as jest.Mock,
  create: createEventPoll as jest.Mock,
  vote: voteEventPoll as jest.Mock,
  close: closeEventPoll as jest.Mock,
};
const alertSpy = jest.spyOn(Alert, "alert").mockImplementation(() => {});

const poll = (over: Record<string, unknown> = {}) => ({
  id: "p1",
  event_id: "e1",
  created_by: "bob",
  question: "Next bar?",
  options: ["Stay", "Move"],
  is_closed: false,
  created_at: "2026-12-20T20:00:00Z",
  closed_at: null,
  votes: [
    { poll_id: "p1", user_id: "me", option_index: 0, created_at: "" },
    { poll_id: "p1", user_id: "bob", option_index: 1, created_at: "" },
    { poll_id: "p1", user_id: "eve", option_index: 0, created_at: "" },
  ],
  ...over,
});

const props: React.ComponentProps<typeof PollsModal> = {
  visible: true,
  onClose: jest.fn(),
  eventId: "e1",
  currentUserId: "me",
  canManageEvent: false,
};
const renderPolls = async (over: Partial<typeof props> = {}) => {
  await render(<PollsModal {...props} {...over} />);
  if (over.visible !== false && over.eventId !== "") {
    await waitFor(() => expect(mocked.get).toHaveBeenCalled());
  }
};
const lastTarget = () => mockSheet.mock.calls.at(-1)?.[0].target;

beforeEach(() => {
  jest.clearAllMocks();
  mockHidden = { blockedUserIds: [], reportedPollIds: [] };
  mocked.get.mockResolvedValue([poll()]);
  mocked.create.mockResolvedValue({ poll: poll() });
  mocked.vote.mockResolvedValue({ success: true });
  mocked.close.mockResolvedValue({ success: true });
});

describe("PollsModal: loading and list", () => {
  it("does not load while hidden or without an event", async () => {
    await renderPolls({ visible: false });
    expect(mocked.get).not.toHaveBeenCalled();
    await render(<PollsModal {...props} eventId="" />);
    expect(mocked.get).not.toHaveBeenCalled();
  });

  it("shows a hint when there are no polls", async () => {
    mocked.get.mockResolvedValue([]);
    await renderPolls();
    expect(await screen.findByText(/No polls yet/)).toBeTruthy();
  });

  it("shows counts, percentages and the viewer's own vote", async () => {
    await renderPolls();
    expect(await screen.findByText("3 votes")).toBeTruthy();
    expect(screen.getByText("2 (67%)")).toBeTruthy();
    expect(screen.getByText("1 (33%)")).toBeTruthy();
    expect(screen.getByText("✓ Stay")).toBeTruthy();
  });

  it("uses the singular and 0% when only one / no vote exists", async () => {
    mocked.get.mockResolvedValue([
      poll({ votes: [poll().votes[0]] }),
      poll({ id: "p2", votes: [] }),
    ]);
    await renderPolls();
    expect(await screen.findByText("1 vote")).toBeTruthy();
    expect(screen.getByText("0 votes")).toBeTruthy();
    expect(screen.getAllByText("0 (0%)").length).toBeGreaterThan(1);
  });

  it("hides polls of blocked members and polls the viewer reported (1.2)", async () => {
    mocked.get.mockResolvedValue([
      poll({ id: "p1", question: "from Bob" }),
      poll({ id: "p2", created_by: "eve", question: "reported" }),
      poll({ id: "p3", created_by: "eve", question: "still visible" }),
    ]);
    mockHidden = { blockedUserIds: ["bob"], reportedPollIds: ["p2"] };
    await renderPolls();
    expect(await screen.findByText("still visible")).toBeTruthy();
    expect(screen.queryByText("from Bob")).toBeNull();
    expect(screen.queryByText("reported")).toBeNull();
  });

  it("closes via the header button", async () => {
    await renderPolls();
    await fireEvent.press(screen.getByTestId("polls.close"));
    expect(props.onClose).toHaveBeenCalledTimes(1);
  });
});

describe("PollsModal: voting", () => {
  it("votes for the pressed option and reloads", async () => {
    await renderPolls();
    await fireEvent.press(await screen.findByTestId("polls.vote.p1.1"));
    expect(mocked.vote).toHaveBeenCalledWith("p1", "me", 1);
    await waitFor(() => expect(mocked.get).toHaveBeenCalledTimes(2));
  });

  it.each([
    ["Poll is closed", "Poll is closed"],
    [undefined, "Please try again."],
  ])("reports a failed vote (%s) without reloading", async (error, shown) => {
    mocked.vote.mockResolvedValue({ success: false, error });
    await renderPolls();
    await fireEvent.press(await screen.findByTestId("polls.vote.p1.1"));
    expect(alertSpy).toHaveBeenCalledWith("Vote failed", shown);
    expect(mocked.get).toHaveBeenCalledTimes(1);
  });

  it("blocks a second vote while the first one is in flight", async () => {
    let finish: (v: unknown) => void = () => {};
    mocked.vote.mockReturnValue(new Promise((r) => (finish = r)));
    await renderPolls();
    // Not awaited: fireEvent resolves only once the handler's promise settles.
    const first = fireEvent.press(await screen.findByTestId("polls.vote.p1.1"));
    await waitFor(() =>
      expect(screen.getByTestId("polls.vote.p1.0")).toBeDisabled(),
    );
    await fireEvent.press(screen.getByTestId("polls.vote.p1.0"));
    expect(mocked.vote).toHaveBeenCalledTimes(1);
    await act(async () => finish({ success: true }));
    await first;
  });

  it("does not allow votes on closed polls", async () => {
    mocked.get.mockResolvedValue([poll({ is_closed: true })]);
    await renderPolls({ canManageEvent: true });
    expect(await screen.findByText("Closed")).toBeTruthy();
    await fireEvent.press(screen.getByTestId("polls.vote.p1.0"));
    expect(mocked.vote).not.toHaveBeenCalled();
    expect(screen.queryByTestId("polls.close_poll.p1")).toBeNull();
  });
});

describe("PollsModal: closing and reporting", () => {
  it("lets only the author or an organizer close a poll", async () => {
    await renderPolls();
    await screen.findByText("3 votes");
    expect(screen.queryByTestId("polls.close_poll.p1")).toBeNull();
  });

  it("closes a poll as organizer after confirmation and reloads", async () => {
    await renderPolls({ canManageEvent: true });
    await fireEvent.press(await screen.findByTestId("polls.close_poll.p1"));
    expect(mocked.close).not.toHaveBeenCalled();
    const buttons = alertSpy.mock.calls.at(-1)?.[2] as any[];
    await act(async () =>
      buttons.find((b) => b.text === "Close Poll").onPress(),
    );
    expect(mocked.close).toHaveBeenCalledWith("p1", "me");
    await waitFor(() => expect(mocked.get).toHaveBeenCalledTimes(2));
  });

  it.each([
    ["Not allowed", "Not allowed"],
    [undefined, "Could not close poll."],
  ])("shows an error when closing fails (%s)", async (error, shown) => {
    mocked.close.mockResolvedValue({ success: false, error });
    await renderPolls({ canManageEvent: true });
    await fireEvent.press(await screen.findByTestId("polls.close_poll.p1"));
    const buttons = alertSpy.mock.calls.at(-1)?.[2] as any[];
    await act(async () =>
      buttons.find((b) => b.text === "Close Poll").onPress(),
    );
    expect(alertSpy).toHaveBeenLastCalledWith("Error", shown);
    expect(mocked.get).toHaveBeenCalledTimes(1);
  });

  it("opens the inline moderation overlay for polls of others and dismisses it", async () => {
    await renderPolls();
    await fireEvent.press(await screen.findByTestId("polls.report.p1"));
    expect(mockSheet.mock.calls.at(-1)?.[0].inlineOverlay).toBe(true);
    expect(lastTarget()).toEqual({
      pollId: "p1",
      userId: "bob",
      userName: "this member",
    });
    expect(mockSheet.mock.calls.at(-1)?.[0].reporterId).toBe("me");
    await act(async () => mockSheet.mock.calls.at(-1)?.[0].onClose());
    expect(lastTarget()).toBeNull();
  });

  it("shows an error and retries when loading polls fails", async () => {
    mocked.get.mockRejectedValueOnce(new Error("offline"));
    await renderPolls();
    expect(await screen.findByText(/Could not load polls/i)).toBeTruthy();
    await fireEvent.press(screen.getByTestId("polls.retry"));
    expect(await screen.findByText("3 votes")).toBeTruthy();
  });

  it.each([
    [
      "vote",
      async () => {
        await fireEvent.press(await screen.findByTestId("polls.vote.p1.1"));
        expect(mocked.vote).toHaveBeenCalledTimes(1);
      },
    ],
    [
      "new poll",
      async () => {
        await fireEvent.press(
          screen.getByTestId(`polls.preset.${POLL_PRESETS[0]!.question}`),
        );
        await fireEvent.press(screen.getByTestId("polls.submit"));
        expect(mocked.create).toHaveBeenCalledTimes(1);
      },
    ],
    [
      "closed poll",
      async () => {
        await fireEvent.press(await screen.findByTestId("polls.close_poll.p1"));
        const buttons = alertSpy.mock.calls.at(-1)?.[2] as any[];
        alertSpy.mockClear();
        await act(async () =>
          buttons.find((b) => b.text === "Close Poll").onPress(),
        );
        expect(mocked.close).toHaveBeenCalledTimes(1);
      },
    ],
  ])(
    "only reports the reload when it fails after a successful %s",
    async (_name, action) => {
      mocked.get
        .mockResolvedValueOnce([poll()])
        .mockRejectedValueOnce({ message: "offline" });
      await renderPolls({ canManageEvent: true });
      await action();
      expect(await screen.findByText(/Could not load polls/)).toBeTruthy();
      expect(alertSpy).not.toHaveBeenCalled();
      await fireEvent.press(screen.getByTestId("polls.retry"));
      expect(await screen.findByText("3 votes")).toBeTruthy();
    },
  );

  it("does not offer reporting the viewer's own poll", async () => {
    mocked.get.mockResolvedValue([poll({ created_by: "me" })]);
    await renderPolls();
    expect(await screen.findByTestId("polls.close_poll.p1")).toBeTruthy();
    expect(screen.queryByTestId("polls.report.p1")).toBeNull();
  });
});

describe("PollsModal: creating", () => {
  it("fills the form from a preset and submits it", async () => {
    const preset = POLL_PRESETS[0]!;
    await renderPolls();
    await fireEvent.press(
      screen.getByTestId(`polls.preset.${preset.question}`),
    );
    expect(screen.getByTestId("polls.question_input").props.value).toBe(
      preset.question,
    );
    await fireEvent.press(screen.getByTestId("polls.submit"));
    expect(mocked.create).toHaveBeenCalledWith({
      eventId: "e1",
      createdBy: "me",
      question: preset.question,
      options: preset.options,
    });
    await waitFor(() =>
      expect(screen.queryByTestId("polls.question_input")).toBeNull(),
    );
    expect(mocked.get).toHaveBeenCalledTimes(2);
  });

  it("edits, adds (max 6) and removes (min 2) options of a custom poll", async () => {
    await renderPolls();
    await fireEvent.press(screen.getByTestId("polls.toggle_form"));
    expect(screen.queryByTestId("polls.remove_option.0")).toBeNull();
    for (let i = 0; i < 4; i++) {
      await fireEvent.press(screen.getByText("Add option"));
    }
    expect(screen.getByTestId("polls.option_input.5")).toBeTruthy();
    expect(screen.queryByText("Add option")).toBeNull();

    for (const last of [5, 4, 3]) {
      await fireEvent.press(screen.getByTestId(`polls.remove_option.${last}`));
    }
    await fireEvent.changeText(
      screen.getByTestId("polls.question_input"),
      "Who drives?",
    );
    await fireEvent.changeText(screen.getByTestId("polls.option_input.0"), "A");
    await fireEvent.changeText(screen.getByTestId("polls.option_input.1"), "B");
    await fireEvent.changeText(screen.getByTestId("polls.option_input.2"), "C");
    await fireEvent.press(screen.getByTestId("polls.remove_option.1"));
    expect(screen.queryByTestId("polls.remove_option.0")).toBeNull();
    await fireEvent.press(screen.getByTestId("polls.submit"));
    expect(mocked.create).toHaveBeenCalledWith(
      expect.objectContaining({ question: "Who drives?", options: ["A", "C"] }),
    );
  });

  it("keeps the draft when the service rejects the text", async () => {
    mocked.create.mockResolvedValue({ poll: null, error: "Please rephrase" });
    await renderPolls();
    await fireEvent.press(screen.getByTestId("polls.toggle_form"));
    await fireEvent.changeText(
      screen.getByTestId("polls.question_input"),
      "bad words",
    );
    await fireEvent.press(screen.getByTestId("polls.submit"));
    expect(alertSpy).toHaveBeenCalledWith(
      "Could not create poll",
      "Please rephrase",
    );
    expect(screen.getByTestId("polls.question_input").props.value).toBe(
      "bad words",
    );
  });

  it("renders template-tailored presets for bride, groom, and couple rounds", async () => {
    await renderPolls({ eventTemplate: "bride", accentColor: "#F2A7B5" });
    expect(
      screen.getByTestId("polls.preset.Next Bride challenge?"),
    ).toBeTruthy();
    expect(
      screen.getByTestId("polls.preset.Who cries first at the wedding?"),
    ).toBeTruthy();
    expect(screen.queryByTestId("polls.preset.Next Groom challenge?")).toBeNull();

    await fireEvent.press(
      screen.getByTestId("polls.preset.Next Bride challenge?"),
    );
    expect(screen.getByTestId("polls.question_input").props.value).toBe(
      "Next Bride challenge?",
    );
  });

  it("renders groom and couple presets for those templates", async () => {
    const view = await render(
      <PollsModal {...props} eventTemplate="groom" />,
    );
    await waitFor(() => expect(mocked.get).toHaveBeenCalled());
    expect(
      screen.getByTestId("polls.preset.Next Groom challenge?"),
    ).toBeTruthy();

    await view.rerender(
      <PollsModal {...props} eventTemplate="couple" accentColor="#E5C158" />,
    );
    expect(
      screen.getByTestId("polls.preset.Team Bride vs. Team Groom?"),
    ).toBeTruthy();
  });

  it("cancels the form again", async () => {
    await renderPolls();
    await fireEvent.press(screen.getByTestId("polls.toggle_form"));
    await fireEvent.press(screen.getByText("Cancel"));
    expect(screen.queryByTestId("polls.question_input")).toBeNull();
  });
});

it("still works when haptics are unavailable", async () => {
  const Haptics = require("expo-haptics");
  Haptics.selectionAsync.mockRejectedValue(new Error("none"));
  Haptics.notificationAsync.mockRejectedValueOnce(new Error("none"));
  await renderPolls();
  await fireEvent.press(await screen.findByTestId("polls.vote.p1.1"));
  expect(mocked.vote).toHaveBeenCalled();
  await fireEvent.press(
    screen.getByTestId(`polls.preset.${POLL_PRESETS[0]!.question}`),
  );
  await fireEvent.press(screen.getByTestId("polls.submit"));
  await waitFor(() => expect(mocked.get).toHaveBeenCalledTimes(3));
  expect(alertSpy).not.toHaveBeenCalled();
  Haptics.selectionAsync.mockResolvedValue(undefined);
});
