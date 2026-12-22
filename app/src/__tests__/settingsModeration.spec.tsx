import React from "react";
import { Alert } from "react-native";
import { render, fireEvent, screen } from "@testing-library/react-native";
import { BlockedMembersSection } from "@/components/settings/BlockedMembersSection";
import { ContentReportsModal } from "@/components/settings/ContentReportsModal";

/**
 * Settings side of Guideline 1.2: unblock members, and the admin report queue
 * with "Delete comment" / "Dismiss".
 */
const mockUnblock = jest.fn();
const mockResolve = jest.fn();
const mockPhotoUrl = jest.fn();
let mockBlocked: { userId: string; name: string | null }[] = [];
let mockReports: any[] = [];

jest.mock("@expo/vector-icons", () => ({ Ionicons: () => null }));
jest.mock("react-native-safe-area-context", () => {
  const { View } = jest.requireActual("react-native");
  return { SafeAreaView: View };
});
jest.mock("@/hooks/useModeration", () => ({
  useBlockedUsers: () => ({ data: mockBlocked, isLoading: false }),
  useUnblockUser: () => ({ mutate: mockUnblock }),
  useContentReports: () => ({
    data: mockReports,
    isLoading: false,
    isFetching: false,
    error: null,
    refetch: jest.fn(),
  }),
  useResolveReport: () => ({ mutate: mockResolve, isPending: false }),
}));

jest.mock("@/services/moderation", () => ({
  ...jest.requireActual("@/services/moderation"),
  getReportedPhotoUrl: (...args: any[]) => mockPhotoUrl(...args),
}));

const alertSpy = jest.spyOn(Alert, "alert").mockImplementation(() => {});

const pressAlertButton = (label: string) => {
  const lastCall = alertSpy.mock.calls[alertSpy.mock.calls.length - 1] as any[];
  const buttons = lastCall[2] as any[];
  buttons.find((b) => b.text === label).onPress();
};

beforeEach(() => {
  jest.clearAllMocks();
  mockBlocked = [];
  mockReports = [];
});

describe("BlockedMembersSection", () => {
  test("explains how to block when nobody is blocked", async () => {
    const { getByText } = await render(<BlockedMembersSection />);
    expect(getByText(/haven't blocked anyone/)).toBeTruthy();
  });

  test("unblocks a member after confirmation", async () => {
    mockBlocked = [{ userId: "u2", name: "Bob" }];
    const { getByText, getByTestId } = await render(<BlockedMembersSection />);
    expect(getByText("Bob")).toBeTruthy();
    await fireEvent.press(getByTestId("unblock-u2"));
    pressAlertButton("Unblock");
    expect(mockUnblock).toHaveBeenCalledWith("u2", expect.any(Object));
  });
});

describe("ContentReportsModal", () => {
  const commentReport = {
    id: "r1",
    createdAt: "2026-12-19T10:00:00Z",
    targetType: "comment",
    targetId: "c1",
    targetUserId: "u2",
    targetUserName: "Bob",
    targetText: "rude words",
    targetExists: true,
    reason: "harassment",
    note: "please check",
    status: "open",
    reporterName: "Alice",
  };
  const profileReport = {
    ...commentReport,
    id: "r2",
    targetType: "profile",
    targetId: "u2",
    targetText: "Bob",
    note: null,
  };

  test("lists open reports with the reported text and reporter", async () => {
    mockReports = [commentReport];
    const { getByText } = await render(
      <ContentReportsModal visible onClose={jest.fn()} />,
    );
    expect(getByText("“rude words”")).toBeTruthy();
    expect(getByText("Reported by Alice")).toBeTruthy();
    expect(getByText("Note: please check")).toBeTruthy();
  });

  test("delete comment asks for confirmation and resolves with delete_content", async () => {
    mockReports = [commentReport];
    const { getByTestId } = await render(
      <ContentReportsModal visible onClose={jest.fn()} />,
    );
    await fireEvent.press(getByTestId("report-delete-r1"));
    pressAlertButton("Delete");
    expect(mockResolve).toHaveBeenCalledWith(
      { reportId: "r1", action: "delete_content" },
      expect.any(Object),
    );
  });

  test("dismiss resolves directly", async () => {
    mockReports = [profileReport];
    const { getByTestId, queryByTestId } = await render(
      <ContentReportsModal visible onClose={jest.fn()} />,
    );
    expect(queryByTestId("report-delete-r2")).toBeNull();
    await fireEvent.press(getByTestId("report-dismiss-r2"));
    expect(mockResolve).toHaveBeenCalledWith(
      { reportId: "r2", action: "dismiss" },
      expect.any(Object),
    );
  });

  describe("reported photos", () => {
    const photoReport = {
      ...commentReport,
      id: "r3",
      targetType: "moment",
      targetId: "m1",
      targetText: "[photo moment]",
    };
    const open = async (over = {}) => {
      mockReports = [{ ...photoReport, ...over }];
      await render(<ContentReportsModal visible onClose={jest.fn()} />);
    };

    test("shows the photo through its signed URL", async () => {
      mockPhotoUrl.mockResolvedValue("https://signed/m1.jpg");
      await open();
      const photo = await screen.findByTestId("reported-photo-m1");
      expect(photo.props.source).toEqual({ uri: "https://signed/m1.jpg" });
      expect(mockPhotoUrl).toHaveBeenCalledWith("m1");
      await fireEvent(photo, "error");
      expect(screen.getByText(/photo is not available/)).toBeTruthy();
    });

    test("stays usable when the photo is gone or cannot be loaded", async () => {
      mockPhotoUrl.mockResolvedValue(null);
      await open();
      expect(await screen.findByText(/photo is not available/)).toBeTruthy();
      expect(screen.getByTestId("report-dismiss-r3")).toBeTruthy();
      await screen.unmount();
      mockPhotoUrl.mockRejectedValue(new Error("offline"));
      await open();
      expect(await screen.findByText(/photo is not available/)).toBeTruthy();
    });

    test("requests nothing for an already deleted moment", async () => {
      await open({ targetExists: false });
      expect(screen.getByText("Already deleted.")).toBeTruthy();
      expect(mockPhotoUrl).not.toHaveBeenCalled();
    });
  });

  test("shows the reported name when the member has renamed since", async () => {
    mockReports = [{ ...profileReport, targetText: "Rude Bob" }];
    await render(<ContentReportsModal visible onClose={jest.fn()} />);
    expect(screen.getByText("Bob")).toBeTruthy();
    expect(screen.getByText("Reported name: “Rude Bob”")).toBeTruthy();
  });

  test("shows an empty state", async () => {
    const { getByText } = await render(
      <ContentReportsModal visible onClose={jest.fn()} />,
    );
    expect(getByText("No open reports.")).toBeTruthy();
  });
});
