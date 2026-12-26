import React from "react";
import { Alert, Animated } from "react-native";
import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { CommentsList } from "@/components/features/CommentsList";
import { CommentsEmptyState } from "@/components/features/comments/CommentsEmptyState";
import { CommentItem } from "@/components/features/comments/CommentItem";
import { BeerLogItemWithComments } from "@/components/features/BeerLogItemWithComments";
import { reportError } from "@/utils/logger";

const mockAdd = jest.fn();
const mockDelete = jest.fn();
const mockAdminDelete = jest.fn();
let mockComments: any = { data: [], isLoading: false, error: null };
let mockCount: any = { data: 0, isLoading: false };

jest.mock("@expo/vector-icons", () => {
  const { Text: T } = jest.requireActual("react-native");
  return { Ionicons: ({ name }: any) => <T>{`icon:${name}`}</T> };
});
jest.mock("@/hooks/useCommentsQuery", () => ({
  useComments: () => mockComments,
  useCommentCount: () => mockCount,
  useAddComment: () => ({ mutate: mockAdd, isPending: false }),
  useDeleteComment: () => ({ mutate: mockDelete }),
}));
jest.mock("@/hooks/useRealtimeComments", () => ({
  useRealtimeComments: jest.fn(),
}));
jest.mock("@/hooks/useModeration", () => ({
  useHiddenContent: () => ({ blockedUserIds: [], reportedCommentIds: [] }),
  useAdminDeleteComment: () => ({ mutate: mockAdminDelete }),
  useReportContent: () => ({ mutate: jest.fn(), isPending: false }),
  useBlockUser: () => ({ mutate: jest.fn() }),
}));

const alertSpy = jest.spyOn(Alert, "alert").mockImplementation(() => {});
const pressAlert = (label: string) =>
  act(async () =>
    (alertSpy.mock.calls.at(-1)?.[2] as any[])
      .find((b) => b.text === label)
      .onPress(),
  );
const comment = (id: string, userId: string, name?: string): any => ({
  id,
  beer_id: "b1",
  user_id: userId,
  text: `text ${id}`,
  created_at: new Date().toISOString(),
  user: name ? { id: userId, name, is_admin: name === "Admin" } : null,
});

beforeEach(() => {
  jest.clearAllMocks();
  mockComments = { data: [], isLoading: false, error: null };
  mockCount = { data: 0, isLoading: false };
});

describe("CommentsList: posting", () => {
  const type = (text: string) =>
    fireEvent.changeText(screen.getByPlaceholderText("Add a comment..."), text);

  it("clears the input only after the comment was saved", async () => {
    await render(<CommentsList beerId="b1" currentUserId="me" />);
    await type("Prost");
    await fireEvent.press(screen.getByTestId("comments.submit_button"));
    const input = () => screen.getByPlaceholderText("Add a comment...");
    expect(input().props.value).toBe("Prost");
    await act(async () => mockAdd.mock.calls[0][1].onSuccess());
    expect(input().props.value).toBe("");
  });

  it.each([[new Error("offline")], ["offline"]])(
    "keeps the text and reports a failed post (%s)",
    async (error) => {
      await render(<CommentsList beerId="b1" currentUserId="me" />);
      await type("Prost");
      await fireEvent.press(screen.getByTestId("comments.submit_button"));
      await act(async () => mockAdd.mock.calls[0][1].onError(error));
      expect(alertSpy).toHaveBeenCalledWith(
        "Error",
        expect.stringContaining("Failed to add comment"),
      );
      expect(reportError).toHaveBeenCalledWith(
        expect.any(Error),
        expect.objectContaining({ metadata: { cause: "offline" } }),
      );
      expect(screen.getByDisplayValue("Prost")).toBeTruthy();
    },
  );

  it("sends a comment again with the same id after a timeout", async () => {
    await render(<CommentsList beerId="b1" currentUserId="me" />);
    const submit = () => fireEvent.press(screen.getByTestId("comments.submit_button"));
    await type("Prost");
    await submit();
    await act(async () =>
      mockAdd.mock.calls[0][1].onError({ message: "TimeoutError: no answer" }),
    );
    await submit();
    await type("Another one");
    await submit();
    const ids = mockAdd.mock.calls.map(([input]) => input.id);
    expect(ids[1]).toBe(ids[0]);
    expect(ids[2]).not.toBe(ids[0]);
  });

  it("warns near the limit and blocks submitting above it", async () => {
    await render(<CommentsList beerId="b1" currentUserId="me" />);
    await type("a".repeat(501));
    expect(screen.getByText("501/500")).toBeTruthy();
    await fireEvent.press(screen.getByTestId("comments.submit_button"));
    expect(mockAdd).not.toHaveBeenCalled();
  });

  it("has no composer without a selected profile", async () => {
    await render(<CommentsList beerId="b1" />);
    expect(screen.queryByPlaceholderText("Add a comment...")).toBeNull();
  });
});

describe("CommentsList: deleting", () => {
  it("deletes an own comment after confirmation", async () => {
    mockComments.data = [comment("c1", "me", "Me")];
    await render(<CommentsList beerId="b1" currentUserId="me" />);
    await fireEvent.press(screen.getByText("icon:trash-outline"));
    expect(mockDelete).not.toHaveBeenCalled();
    await pressAlert("Delete");
    expect(mockDelete).toHaveBeenCalledWith("c1", expect.any(Object));
    expect(mockAdminDelete).not.toHaveBeenCalled();
  });

  it("uses the admin RPC for comments of others and reports failures", async () => {
    mockComments.data = [comment("c2", "bob", "Bob")];
    await render(
      <CommentsList beerId="b1" currentUserId="me" currentUserIsAdmin />,
    );
    await fireEvent.press(screen.getByText("icon:trash-outline"));
    expect(alertSpy.mock.calls[0]?.[1]).toContain("by Bob");
    await pressAlert("Delete");
    expect(mockDelete).not.toHaveBeenCalled();
    for (const error of [new Error("42501"), "42501"]) {
      mockAdminDelete.mock.calls[0][1].onError(error);
      expect(reportError).toHaveBeenLastCalledWith(
        expect.any(Error),
        expect.objectContaining({ metadata: { cause: "42501" } }),
      );
    }
    expect(alertSpy).toHaveBeenLastCalledWith(
      "Error",
      expect.stringContaining("Failed to delete comment"),
    );
  });

  it("offers no actions on unsaved comments or to plain members", async () => {
    mockComments.data = [
      comment("temp-1", "me", "Me"),
      comment("temp-2", "bob", "Bob"),
      comment("c3", "eve"),
    ];
    await render(<CommentsList beerId="b1" currentUserId="me" />);
    expect(screen.queryByText("icon:trash-outline")).toBeNull();
    expect(screen.queryByTestId("comment-actions-temp-2")).toBeNull();
    expect(screen.getByText("Unknown User")).toBeTruthy();
  });

  it("closes the report menu again", async () => {
    mockComments.data = [comment("c3", "eve")];
    await render(<CommentsList beerId="b1" currentUserId="me" />);
    await fireEvent.press(screen.getByTestId("comment-actions-c3"));
    expect(screen.getByText("Block this member")).toBeTruthy();
    await fireEvent.press(screen.getByText("Cancel"));
    expect(screen.queryByTestId("moderation-sheet")).toBeNull();
  });
});

it("CommentItem names deleted authors neutrally when deleting", async () => {
  const onDelete = jest.fn();
  await render(
    <CommentItem comment={comment("c1", "gone")} canDelete onDelete={onDelete} />,
  );
  await fireEvent.press(screen.getByText("icon:trash-outline"));
  expect(onDelete).toHaveBeenCalledWith("c1", "this user");
});

describe("CommentsEmptyState", () => {
  it.each([
    [true, null, "Loading comments..."],
    [false, new Error("x"), "Failed to load comments"],
    [false, null, "No comments yet"],
  ])("loading=%s error=%s", async (isLoading, error, text) => {
    await render(<CommentsEmptyState isLoading={isLoading} error={error} />);
    expect(screen.getByText(text)).toBeTruthy();
  });
});

describe("BeerLogItemWithComments", () => {
  const beer: any = {
    id: "b1",
    user_id: "bob",
    created_at: new Date().toISOString(),
    user: { name: "Bob" },
  };
  beforeEach(() => {
    // Keep the height spring from ticking after the test.
    jest
      .spyOn(Animated, "spring")
      .mockReturnValue({ start: jest.fn() } as any);
  });
  const toggle = () =>
    fireEvent.press(screen.getByTestId("comments.toggle_button"));

  it.each([
    [0, "Comment"],
    [1, "1 comment"],
    [120, "120 comments"],
  ])("labels %s comments", async (count, label) => {
    mockCount = { data: count, isLoading: false };
    await render(<BeerLogItemWithComments beer={beer} />);
    expect(screen.getByText(label)).toBeTruthy();
    if (count > 99) expect(screen.getByText("99+")).toBeTruthy();
  });

  it("shows no count while it is loading", async () => {
    mockCount = { data: undefined, isLoading: true };
    await render(<BeerLogItemWithComments beer={beer} />);
    expect(screen.queryByText("Comment")).toBeNull();
  });

  it("expands and collapses the comments", async () => {
    await render(<BeerLogItemWithComments beer={beer} currentUserId="me" />);
    expect(screen.queryByPlaceholderText("Add a comment...")).toBeNull();
    await toggle();
    expect(screen.getByPlaceholderText("Add a comment...")).toBeTruthy();
    await toggle();
    expect(screen.queryByPlaceholderText("Add a comment...")).toBeNull();
  });

  it("offers deletion to the owner and to admins only", async () => {
    const onDelete = jest.fn();
    const view = await render(
      <BeerLogItemWithComments
        beer={beer}
        currentUserId="me"
        onDelete={onDelete}
      />,
    );
    expect(screen.queryByText("icon:trash-outline")).toBeNull();
    await view.rerender(
      <BeerLogItemWithComments
        beer={beer}
        currentUserId="me"
        currentUserIsAdmin
        onDelete={onDelete}
      />,
    );
    await fireEvent.press(screen.getByText("icon:trash-outline"));
    expect(onDelete).toHaveBeenCalledWith("b1");
  });

  it.each([
    [undefined, "Remove beer", "beer"],
    ["beer", "Remove beer", "beer"],
    ["prosecco", "Remove drink", "wine"],
    ["cocktails", "Remove cocktail", "wine"],
  ])("names the drink of the round (%s)", async (drinkMode, label, icon) => {
    await render(
      <BeerLogItemWithComments
        beer={beer}
        currentUserId="bob"
        drinkMode={drinkMode}
      />,
    );
    expect(screen.getByLabelText(label)).toBeTruthy();
    expect(screen.getByText(`icon:${icon}`)).toBeTruthy();
  });

  it("marks unsaved beers and does not let them be deleted", async () => {
    await render(
      <BeerLogItemWithComments
        beer={{ ...beer, id: "temp-1", user: undefined }}
        currentUserId="bob"
      />,
    );
    expect(screen.getByText("⏳ Saving...")).toBeTruthy();
    expect(screen.getByText("Unknown User")).toBeTruthy();
    expect(screen.queryByText("icon:trash-outline")).toBeNull();
  });
});
