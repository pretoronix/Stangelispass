import React from "react";
import { Alert, Linking } from "react-native";
import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import {
  MeetingPointCard,
  type MeetingPointCardProps,
} from "@/components/features/MeetingPointCard";
import { setEventMeetingPoint } from "@/services/groupSafety";

jest.mock("@expo/vector-icons", () => {
  const { Text } = jest.requireActual("react-native");
  return { Ionicons: ({ name }: any) => <Text>{`icon:${name}`}</Text> };
});

jest.mock("@/services/groupSafety", () => ({
  ...jest.requireActual("@/services/groupSafety"),
  setEventMeetingPoint: jest.fn(),
}));

const mockSetMeetingPoint = setEventMeetingPoint as jest.Mock;
const alertSpy = jest.spyOn(Alert, "alert").mockImplementation(() => {});
const canOpenSpy = jest.spyOn(Linking, "canOpenURL");
const openSpy = jest.spyOn(Linking, "openURL");

const baseProps: MeetingPointCardProps = {
  eventId: "e1",
  currentUserId: "u1",
  canManageEvent: false,
  meetingPoint: "Niederdorf Fountain",
  meetingPointNote: "Meet at 22:30",
  meetingPointUpdatedAt: "2026-12-25T21:15:00.000Z",
  onMeetingPointUpdated: jest.fn(),
};

const renderCard = (over: Partial<MeetingPointCardProps> = {}) =>
  render(<MeetingPointCard {...baseProps} {...over} />);

beforeEach(() => {
  jest.clearAllMocks();
  mockSetMeetingPoint.mockResolvedValue({ success: true });
  canOpenSpy.mockResolvedValue(true);
  openSpy.mockResolvedValue(true as any);
});

describe("MeetingPointCard", () => {
  it("returns null for non-admins when no meeting point is pinned", async () => {
    await renderCard({ meetingPoint: null, canManageEvent: false });
    expect(screen.toJSON()).toBeNull();
  });

  it("renders a compact prompt for admins when no meeting point is pinned", async () => {
    await renderCard({
      meetingPoint: null,
      meetingPointNote: null,
      canManageEvent: true,
    });
    expect(screen.getByTestId("meeting_point.empty_prompt")).toBeTruthy();
    expect(screen.getByText("Pin a Meeting Point")).toBeTruthy();
    expect(
      screen.getByText("Keep the crew together between stops"),
    ).toBeTruthy();

    await fireEvent.press(screen.getByTestId("meeting_point.empty_prompt"));
    expect(screen.getByTestId("meeting_point.location_input")).toBeTruthy();
    expect(screen.queryByTestId("meeting_point.clear")).toBeNull();
  });

  it("renders pinned location, note, updated time and hides Edit for non-admins", async () => {
    await renderCard({ accentColor: "#F2A7B5" });
    expect(screen.getByTestId("meeting_point.card")).toBeTruthy();
    expect(screen.getByText("MEETING POINT")).toBeTruthy();
    expect(screen.getByText("Niederdorf Fountain")).toBeTruthy();
    expect(screen.getByText("Meet at 22:30")).toBeTruthy();
    expect(screen.getByText(/^\d{2}:\d{2}$/)).toBeTruthy();
    expect(screen.queryByTestId("meeting_point.edit")).toBeNull();
  });

  it("handles missing or invalid updatedAt timestamp gracefully", async () => {
    await renderCard({
      meetingPointNote: null,
      meetingPointUpdatedAt: "not-a-date",
    });
    expect(screen.getByText("Niederdorf Fountain")).toBeTruthy();
    expect(screen.queryByText(/^\d{2}:\d{2}$/)).toBeNull();
  });

  it.each([
    [true, "https://maps.apple.com/?q=Niederdorf%20Fountain"],
    [
      false,
      "https://www.google.com/maps/search/?api=1&query=Niederdorf%20Fountain",
    ],
  ])("opens maps when tapping Open in Maps (supported=%s)", async (supported, expectedUrl) => {
    canOpenSpy.mockResolvedValue(supported);
    await renderCard();
    await fireEvent.press(screen.getByTestId("meeting_point.open_maps"));
    expect(openSpy).toHaveBeenCalledWith(expectedUrl);
  });

  it("falls back to web maps and alerts when both open attempts fail", async () => {
    openSpy.mockRejectedValue(new Error("cannot open"));
    await renderCard();
    await fireEvent.press(screen.getByTestId("meeting_point.open_maps"));
    await waitFor(() =>
      expect(alertSpy).toHaveBeenCalledWith(
        "Unable to open Maps",
        "Please open your Maps app and search for the meeting point.",
      ),
    );
  });

  it("saves a new meeting point via the modal and notifies parent", async () => {
    await renderCard({
      meetingPoint: null,
      meetingPointNote: null,
      canManageEvent: true,
    });
    await fireEvent.press(screen.getByTestId("meeting_point.empty_prompt"));
    await fireEvent.changeText(
      screen.getByTestId("meeting_point.location_input"),
      "Bar Bahnhof",
    );
    await fireEvent.changeText(
      screen.getByTestId("meeting_point.note_input"),
      "Back terrace",
    );
    await fireEvent.press(screen.getByTestId("meeting_point.save"));

    expect(mockSetMeetingPoint).toHaveBeenCalledWith({
      eventId: "e1",
      callerId: "u1",
      location: "Bar Bahnhof",
      note: "Back terrace",
    });
    expect(baseProps.onMeetingPointUpdated).toHaveBeenCalledTimes(1);
  });

  it("clears an existing meeting point via the modal", async () => {
    await renderCard({ canManageEvent: true });
    await fireEvent.press(screen.getByTestId("meeting_point.edit"));
    await fireEvent.press(screen.getByTestId("meeting_point.clear"));

    expect(mockSetMeetingPoint).toHaveBeenCalledWith({
      eventId: "e1",
      callerId: "u1",
      location: null,
      note: null,
    });
    expect(baseProps.onMeetingPointUpdated).toHaveBeenCalledTimes(1);
  });

  it("keeps modal open and alerts when save or clear fails", async () => {
    mockSetMeetingPoint.mockResolvedValueOnce({
      success: false,
      error: "Not authorized",
    });
    await renderCard({ canManageEvent: true });
    await fireEvent.press(screen.getByTestId("meeting_point.edit"));
    await fireEvent.press(screen.getByTestId("meeting_point.save"));

    expect(alertSpy).toHaveBeenCalledWith(
      "Could not update meeting point",
      "Not authorized",
    );
    expect(baseProps.onMeetingPointUpdated).not.toHaveBeenCalled();

    mockSetMeetingPoint.mockResolvedValueOnce({ success: false });
    await fireEvent.press(screen.getByTestId("meeting_point.clear"));
    expect(alertSpy).toHaveBeenLastCalledWith(
      "Could not clear meeting point",
      "Please try again.",
    );
  });

  it("does not call service when currentUserId is missing", async () => {
    await renderCard({ canManageEvent: true, currentUserId: null });
    await fireEvent.press(screen.getByTestId("meeting_point.edit"));
    await fireEvent.press(screen.getByTestId("meeting_point.save"));
    await fireEvent.press(screen.getByTestId("meeting_point.clear"));
    expect(mockSetMeetingPoint).not.toHaveBeenCalled();
  });

  it("closes modal via Cancel, close button, and system back request", async () => {
    await renderCard({ canManageEvent: true });
    await fireEvent.press(screen.getByTestId("meeting_point.edit"));
    await fireEvent.press(screen.getByText("Cancel"));
    expect(screen.queryByTestId("meeting_point.location_input")).toBeNull();

    await fireEvent.press(screen.getByTestId("meeting_point.edit"));
    await fireEvent.press(screen.getByLabelText("Close"));
    expect(screen.queryByTestId("meeting_point.location_input")).toBeNull();

    await fireEvent.press(screen.getByTestId("meeting_point.edit"));
    await fireEvent(screen.getByTestId("meeting_point.modal"), "requestClose");
    expect(screen.queryByTestId("meeting_point.location_input")).toBeNull();
  });

  it("ignores haptics failures on save and clear", async () => {
    const Haptics = require("expo-haptics");
    Haptics.notificationAsync.mockRejectedValueOnce(new Error("no haptics"));
    Haptics.notificationAsync.mockRejectedValueOnce(new Error("no haptics"));

    await renderCard({ canManageEvent: true });
    await fireEvent.press(screen.getByTestId("meeting_point.edit"));
    await fireEvent.press(screen.getByTestId("meeting_point.save"));
    expect(baseProps.onMeetingPointUpdated).toHaveBeenCalledTimes(1);

    await fireEvent.press(screen.getByTestId("meeting_point.edit"));
    await fireEvent.press(screen.getByTestId("meeting_point.clear"));
    expect(baseProps.onMeetingPointUpdated).toHaveBeenCalledTimes(2);
    expect(alertSpy).not.toHaveBeenCalled();
  });
});
