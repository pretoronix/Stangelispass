import React from "react";
import { Alert } from "react-native";
import { act, fireEvent, render, screen } from "@testing-library/react-native";
import {
  ContentModerationSheet,
  type ModerationTarget,
} from "@/components/features/moderation/ContentModerationSheet";

const mockReport = jest.fn();
const mockBlock = jest.fn();
let mockPending = false;

jest.mock("@/hooks/useModeration", () => ({
  useReportContent: () => ({ mutate: mockReport, isPending: mockPending }),
  useBlockUser: () => ({ mutate: mockBlock }),
}));

const alertSpy = jest.spyOn(Alert, "alert").mockImplementation(() => {});
const onClose = jest.fn();
const onActioned = jest.fn();
const renderSheet = (
  target: ModerationTarget | null,
  reporterId: string | undefined = "me",
) =>
  render(
    <ContentModerationSheet
      target={target}
      reporterId={reporterId}
      onClose={onClose}
      onActioned={onActioned}
    />,
  );
const pressAlert = (label: string) =>
  (alertSpy.mock.calls.at(-1)?.[2] as any[])
    .find((b) => b.text === label)
    .onPress();

const TARGETS = [
  ["moment", { momentId: "m1" }, "moderation-report-moment", "Report photo"],
  ["poll", { pollId: "p1" }, "moderation-report-poll", "Report poll"],
  [
    "vip_quote",
    { vipQuoteId: "q1" },
    "moderation-report-vip-quote",
    "Report quote",
  ],
] as const;

beforeEach(() => {
  jest.clearAllMocks();
  mockPending = false;
});

describe("ContentModerationSheet (Guideline 1.2)", () => {
  it("is closed without a target", async () => {
    await renderSheet(null);
    expect(screen.queryByTestId("moderation-sheet")).toBeNull();
  });

  it.each(TARGETS)(
    "reports a %s and tells the reporter it is hidden",
    async (targetType, ids, rowId, title) => {
      await renderSheet({ ...ids, userId: "bob", userName: "Bob" });
      await fireEvent.press(screen.getByTestId(rowId));
      expect(screen.getByText(title)).toBeTruthy();
      await fireEvent.press(screen.getByTestId("moderation-submit"));
      expect(mockReport).not.toHaveBeenCalled();

      await fireEvent.press(
        screen.getByTestId("moderation-reason-inappropriate"),
      );
      await fireEvent.press(screen.getByTestId("moderation-submit"));
      expect(mockReport.mock.calls[0][0]).toEqual({
        reporterId: "me",
        targetType,
        targetId: Object.values(ids)[0],
        reason: "inappropriate",
        note: "",
      });

      await act(async () => mockReport.mock.calls[0][1].onSuccess({ ok: true }));
      expect(onActioned).toHaveBeenCalledTimes(1);
      expect(onClose).toHaveBeenCalledTimes(1);
      expect(alertSpy).toHaveBeenCalledWith(
        "Thanks for reporting",
        expect.stringContaining("now hidden for you"),
      );
    },
  );

  it.each([
    ["not_found", /no longer exists/],
    ["rate_limited", /a lot of reports/],
    ["unavailable", /not available right now/],
    ["failed", /could not be sent/],
  ])("keeps the sheet open when a report fails: %s", async (reason, text) => {
    await renderSheet({ commentId: "c1", userId: "bob", userName: "Bob" });
    await fireEvent.press(screen.getByTestId("moderation-report-comment"));
    await fireEvent.press(screen.getByTestId("moderation-reason-spam"));
    await fireEvent.press(screen.getByTestId("moderation-submit"));
    await act(async () =>
      mockReport.mock.calls[0][1].onSuccess({ ok: false, reason }),
    );
    expect(alertSpy).toHaveBeenCalledWith(
      "Report not sent",
      expect.stringMatching(text),
    );
    expect(onClose).not.toHaveBeenCalled();
    expect(onActioned).not.toHaveBeenCalled();
  });

  it("goes back from the reason step and cancels from the menu", async () => {
    await renderSheet({ pollId: "p1", userId: "bob", userName: "Bob" });
    await fireEvent.press(screen.getByTestId("moderation-report-poll"));
    await fireEvent.press(screen.getByText("Back"));
    expect(screen.getByTestId("moderation-block")).toBeTruthy();
    await fireEvent.press(screen.getByText("Cancel"));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("asks for a profile first when none is selected", async () => {
    await render(
      <ContentModerationSheet
        target={{ pollId: "p1", userId: "bob", userName: "Bob" }}
        onClose={onClose}
      />,
    );
    await fireEvent.press(screen.getByTestId("moderation-report-poll"));
    expect(alertSpy).toHaveBeenCalledWith(
      "Select a profile",
      expect.any(String),
    );
    expect(screen.queryByTestId("moderation-submit")).toBeNull();
  });

  it("offers no member actions when the author's account is deleted", async () => {
    await renderSheet({ pollId: "p1", userId: null, userName: "this member" });
    expect(screen.queryByTestId("moderation-block")).toBeNull();
    expect(screen.queryByTestId("moderation-report-profile")).toBeNull();
    expect(screen.getByTestId("moderation-report-poll")).toBeTruthy();
  });

  it("cannot send twice while a report is pending", async () => {
    mockPending = true;
    await renderSheet({ pollId: "p1", userId: "bob", userName: "Bob" });
    await fireEvent.press(screen.getByTestId("moderation-report-poll"));
    await fireEvent.press(screen.getByTestId("moderation-reason-spam"));
    expect(screen.getByText("Sending…")).toBeTruthy();
    await fireEvent.press(screen.getByTestId("moderation-submit"));
    expect(mockReport).not.toHaveBeenCalled();
  });

  it("blocks after confirmation and reports a failed block", async () => {
    await renderSheet({ momentId: "m1", userId: "bob", userName: "Bob" });
    await fireEvent.press(screen.getByTestId("moderation-block"));
    expect(mockBlock).not.toHaveBeenCalled();
    await act(async () => pressAlert("Block"));
    expect(mockBlock.mock.calls[0][0]).toEqual({ userId: "bob", name: "Bob" });
    expect(onActioned).toHaveBeenCalledTimes(1);
    expect(onClose).toHaveBeenCalledTimes(1);
    mockBlock.mock.calls[0][1].onError();
    expect(alertSpy).toHaveBeenLastCalledWith(
      "Error",
      expect.stringContaining("Could not block"),
    );
  });

  it("starts at the menu again for the next target", async () => {
    const view = await renderSheet({
      pollId: "p1",
      userId: "bob",
      userName: "Bob",
    });
    await fireEvent.press(screen.getByTestId("moderation-report-poll"));
    await fireEvent.press(screen.getByTestId("moderation-reason-spam"));
    await view.rerender(
      <ContentModerationSheet
        target={{ pollId: "p2", userId: "eve", userName: "Eve" }}
        reporterId="me"
        onClose={onClose}
      />,
    );
    await fireEvent.press(screen.getByTestId("moderation-report-poll"));
    await fireEvent.press(screen.getByTestId("moderation-submit"));
    expect(mockReport).not.toHaveBeenCalled();
  });
});
