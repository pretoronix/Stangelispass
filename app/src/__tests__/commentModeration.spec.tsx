import React from "react";
import { Alert } from "react-native";
import { render, fireEvent, waitFor } from "@testing-library/react-native";
import { CommentsList } from "@/components/features/CommentsList";

/**
 * App Store Guideline 1.2 in the comments UI: report, block, hide blocked
 * members, and filter objectionable text before posting.
 */
const mockAddMutate = jest.fn();
const mockReportMutate = jest.fn();
const mockBlockMutate = jest.fn();
let mockHidden = { blockedUserIds: [] as string[], reportedCommentIds: [] as string[] };

const COMMENTS = [
  {
    id: "c1",
    beer_id: "b1",
    user_id: "u2",
    text: "Cheers from Bob",
    created_at: "2026-12-19T10:00:00Z",
    updated_at: "2026-12-19T10:00:00Z",
    user: { id: "u2", name: "Bob", is_admin: false },
  },
  {
    id: "c2",
    beer_id: "b1",
    user_id: "u3",
    text: "Message from Mallory",
    created_at: "2026-12-19T10:01:00Z",
    updated_at: "2026-12-19T10:01:00Z",
    user: { id: "u3", name: "Mallory", is_admin: false },
  },
  {
    id: "c3",
    beer_id: "b1",
    user_id: "me",
    text: "My own comment",
    created_at: "2026-12-19T10:02:00Z",
    updated_at: "2026-12-19T10:02:00Z",
    user: { id: "me", name: "Me", is_admin: false },
  },
];

jest.mock("@expo/vector-icons", () => ({ Ionicons: () => null }));

jest.mock("@/hooks/useCommentsQuery", () => ({
  useComments: () => ({ data: COMMENTS, isLoading: false, error: null }),
  useAddComment: () => ({ mutate: mockAddMutate, isPending: false }),
  useDeleteComment: () => ({ mutate: jest.fn(), isPending: false }),
}));
jest.mock("@/hooks/useRealtimeComments", () => ({
  useRealtimeComments: () => undefined,
}));
jest.mock("@/hooks/useModeration", () => ({
  useHiddenContent: () => mockHidden,
  useAdminDeleteComment: () => ({ mutate: jest.fn() }),
  useReportContent: () => ({ mutate: mockReportMutate, isPending: false }),
  useBlockUser: () => ({ mutate: mockBlockMutate }),
}));

const alertSpy = jest.spyOn(Alert, "alert").mockImplementation(() => {});

beforeEach(() => {
  jest.clearAllMocks();
  mockHidden = { blockedUserIds: [], reportedCommentIds: [] };
});

describe("CommentsList moderation", () => {
  test("hides comments of blocked members and comments the viewer reported", async () => {
    mockHidden = { blockedUserIds: ["u3"], reportedCommentIds: ["c1"] };
    const { queryByText, getByText } = await render(
      <CommentsList beerId="b1" currentUserId="me" />,
    );
    expect(queryByText("Message from Mallory")).toBeNull();
    expect(queryByText("Mallory")).toBeNull();
    expect(queryByText("Cheers from Bob")).toBeNull();
    expect(getByText("My own comment")).toBeTruthy();
  });

  test("offers report/block on other members' comments only", async () => {
    const { queryByTestId } = await render(
      <CommentsList beerId="b1" currentUserId="me" />,
    );
    expect(queryByTestId("comment-actions-c1")).toBeTruthy();
    expect(queryByTestId("comment-actions-c3")).toBeNull();
  });

  test("reporting a comment sends reason, note and the viewer as reporter", async () => {
    const { getByTestId } = await render(
      <CommentsList beerId="b1" currentUserId="me" />,
    );
    await fireEvent.press(getByTestId("comment-actions-c1"));
    await waitFor(() => expect(getByTestId("moderation-sheet")).toBeTruthy());
    await fireEvent.press(getByTestId("moderation-report-comment"));
    await fireEvent.press(getByTestId("moderation-reason-harassment"));
    await fireEvent.changeText(getByTestId("moderation-note"), "not nice");
    await fireEvent.press(getByTestId("moderation-submit"));

    expect(mockReportMutate).toHaveBeenCalledWith(
      {
        reporterId: "me",
        targetType: "comment",
        targetId: "c1",
        reason: "harassment",
        note: "not nice",
      },
      expect.any(Object),
    );
  });

  test("long-press also opens the menu and can report the member", async () => {
    const { getByTestId } = await render(
      <CommentsList beerId="b1" currentUserId="me" />,
    );
    await fireEvent(getByTestId("comment-item-c1"), "onLongPress");
    await waitFor(() => expect(getByTestId("moderation-sheet")).toBeTruthy());
    await fireEvent.press(getByTestId("moderation-report-profile"));
    await fireEvent.press(getByTestId("moderation-reason-spam"));
    await fireEvent.press(getByTestId("moderation-submit"));
    expect(mockReportMutate.mock.calls[0][0]).toMatchObject({
      targetType: "profile",
      targetId: "u2",
      reason: "spam",
    });
  });

  test("blocking asks for confirmation, then blocks the author", async () => {
    const { getByTestId } = await render(
      <CommentsList beerId="b1" currentUserId="me" />,
    );
    await fireEvent.press(getByTestId("comment-actions-c1"));
    await waitFor(() => expect(getByTestId("moderation-block")).toBeTruthy());
    await fireEvent.press(getByTestId("moderation-block"));

    const [title, , buttons] = alertSpy.mock.calls[0] as any[];
    expect(title).toBe("Block Bob?");
    buttons.find((b: any) => b.text === "Block").onPress();
    expect(mockBlockMutate).toHaveBeenCalledWith(
      { userId: "u2", name: "Bob" },
      expect.any(Object),
    );
  });

  test("objectionable comments are rejected with a friendly message", async () => {
    const { getByPlaceholderText, getByTestId } = await render(
      <CommentsList beerId="b1" currentUserId="me" />,
    );
    await fireEvent.changeText(getByPlaceholderText("Add a comment..."), "fuck you");
    await fireEvent.press(getByTestId("comments.submit_button"));
    expect(mockAddMutate).not.toHaveBeenCalled();
    expect(alertSpy).toHaveBeenCalledWith("Please rephrase", expect.any(String));
  });

  test("normal comments are still posted", async () => {
    const { getByPlaceholderText, getByTestId } = await render(
      <CommentsList beerId="b1" currentUserId="me" />,
    );
    await fireEvent.changeText(getByPlaceholderText("Add a comment..."), "Prost!");
    await fireEvent.press(getByTestId("comments.submit_button"));
    expect(mockAddMutate).toHaveBeenCalledWith(
      { id: expect.any(String), beer_id: "b1", user_id: "me", text: "Prost!" },
      expect.any(Object),
    );
  });
});
