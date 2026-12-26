import React from "react";
import { Alert, Linking } from "react-native";
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react-native";
import * as Haptics from "expo-haptics";
import * as FileSystem from "expo-file-system/legacy";
import { MomentsModal } from "@/components/features/moments/MomentsModal";
import {
  deleteEventMoment,
  getEventMoments,
  saveMomentToPhotos,
  shareMomentPhoto,
  uploadEventMoment,
} from "@/services/moments";

let mockPermission: any = { granted: true };
const mockRequestPermission = jest.fn();
const mockTakePicture = jest.fn();
const mockCameraProps = jest.fn();
let mockHidden = {
  blockedUserIds: [] as string[],
  reportedMomentIds: [] as string[],
};
const mockSheet = jest.fn();

jest.mock("expo-camera", () => {
  const ReactActual = jest.requireActual("react");
  return {
    useCameraPermissions: () => [mockPermission, mockRequestPermission],
    CameraView: function MockCameraView({ ref, ...props }: any) {
      mockCameraProps(props);
      ReactActual.useImperativeHandle(ref, () => ({
        takePictureAsync: mockTakePicture,
      }));
      return null;
    },
  };
});
jest.mock("expo-file-system/legacy", () => ({
  cacheDirectory: "file:///cache/",
  downloadAsync: jest.fn(),
  deleteAsync: jest.fn(),
}));
jest.mock("@/services/moments", () => ({
  getEventMoments: jest.fn(),
  uploadEventMoment: jest.fn(),
  deleteEventMoment: jest.fn(),
  saveMomentToPhotos: jest.fn(),
  shareMomentPhoto: jest.fn(),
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

const m = {
  get: getEventMoments as jest.Mock,
  upload: uploadEventMoment as jest.Mock,
  del: deleteEventMoment as jest.Mock,
  save: saveMomentToPhotos as jest.Mock,
  share: shareMomentPhoto as jest.Mock,
  download: FileSystem.downloadAsync as jest.Mock,
  cleanup: FileSystem.deleteAsync as jest.Mock,
};
const alertSpy = jest.spyOn(Alert, "alert").mockImplementation(() => {});
const pressAlert = (label: string) => {
  const buttons = alertSpy.mock.calls.at(-1)?.[2] as any[];
  return act(async () => buttons.find((b) => b.text === label).onPress());
};

const moment = (over: Record<string, unknown> = {}) => ({
  id: "m1",
  event_id: "e1",
  user_id: "bob",
  storage_path: "e1/bob.jpg",
  caption: "Group pic",
  created_at: "2026-12-20T20:00:00Z",
  signed_url: "https://cdn.test/m1.jpg",
  ...over,
});
const props = {
  visible: true,
  onClose: jest.fn(),
  eventId: "e1",
  eventName: "Night Out",
  currentUserId: "me",
  canManageEvent: false,
};
const renderMoments = async (over: Partial<typeof props> = {}) => {
  await render(<MomentsModal {...props} {...over} />);
};
const openDetail = async (over: Partial<typeof props> = {}) => {
  await renderMoments(over);
  await fireEvent.press(await screen.findByTestId("moments.item.m1"));
};
const openPreview = async () => {
  await renderMoments();
  await fireEvent.press(screen.getByTestId("moments.snap_button"));
  await fireEvent.press(screen.getByTestId("moments.capture"));
  await screen.findByTestId("moments.caption_input");
};

beforeEach(() => {
  jest.clearAllMocks();
  mockPermission = { granted: true };
  mockHidden = { blockedUserIds: [], reportedMomentIds: [] };
  m.get.mockResolvedValue([moment()]);
  m.upload.mockResolvedValue({ moment: moment() });
  m.del.mockResolvedValue({ success: true });
  m.save.mockResolvedValue({ success: true });
  m.share.mockResolvedValue({ success: true });
  m.download.mockResolvedValue({ uri: "file:///cache/tmp.jpg", status: 200 });
  m.cleanup.mockResolvedValue(undefined);
  mockTakePicture.mockResolvedValue({ uri: "file:///photo.jpg" });
});

describe("MomentsModal: strip", () => {
  it("does not load while hidden or without an event", async () => {
    await renderMoments({ visible: false });
    await renderMoments({ eventId: "" });
    expect(m.get).not.toHaveBeenCalled();
  });

  it("shows the empty hint", async () => {
    m.get.mockResolvedValue([]);
    await renderMoments();
    expect(await screen.findByText(/No moments yet/)).toBeTruthy();
  });

  it("hides photos of blocked members and reported photos (1.2)", async () => {
    m.get.mockResolvedValue([
      moment(),
      moment({ id: "m2", user_id: "eve" }),
      moment({ id: "m3", user_id: "eve", signed_url: null, caption: null }),
    ]);
    mockHidden = { blockedUserIds: ["bob"], reportedMomentIds: ["m2"] };
    await renderMoments();
    expect(await screen.findByTestId("moments.item.m3")).toBeTruthy();
    expect(screen.queryByTestId("moments.item.m1")).toBeNull();
    expect(screen.queryByTestId("moments.item.m2")).toBeNull();
  });

  it("closes from the strip but goes back from the detail view", async () => {
    await openDetail();
    await fireEvent.press(screen.getByTestId("moments.close"));
    expect(props.onClose).not.toHaveBeenCalled();
    expect(screen.getByText("Event Moments")).toBeTruthy();
    await fireEvent.press(screen.getByTestId("moments.close"));
    expect(props.onClose).toHaveBeenCalledTimes(1);
  });
});

describe("MomentsModal: camera permission", () => {
  it("asks for access and opens the camera once granted", async () => {
    mockPermission = { granted: false };
    mockRequestPermission.mockResolvedValue({ granted: true });
    await renderMoments();
    await fireEvent.press(screen.getByTestId("moments.snap_button"));
    expect(mockRequestPermission).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId("moments.capture")).toBeTruthy();
  });

  it("stays on the strip after a first refusal", async () => {
    mockPermission = null;
    mockRequestPermission.mockResolvedValue({
      granted: false,
      canAskAgain: true,
    });
    await renderMoments();
    await fireEvent.press(screen.getByTestId("moments.snap_button"));
    expect(screen.queryByTestId("moments.capture")).toBeNull();
    expect(alertSpy).not.toHaveBeenCalled();
  });

  it("offers the system settings when access is permanently denied", async () => {
    const settings = jest
      .spyOn(Linking, "openSettings")
      .mockResolvedValue(undefined);
    mockPermission = { granted: false };
    mockRequestPermission.mockResolvedValue({
      granted: false,
      canAskAgain: false,
    });
    await renderMoments();
    await fireEvent.press(screen.getByTestId("moments.snap_button"));
    expect(alertSpy.mock.calls[0]?.[0]).toBe("Camera Permission Needed");
    await pressAlert("Open Settings");
    expect(settings).toHaveBeenCalledTimes(1);
  });
});

describe("MomentsModal: camera", () => {
  it("flips the camera and goes back to the strip", async () => {
    await renderMoments();
    await fireEvent.press(screen.getByTestId("moments.snap_button"));
    expect(mockCameraProps.mock.calls.at(-1)?.[0].facing).toBe("back");
    await fireEvent.press(screen.getByLabelText("Flip camera"));
    expect(mockCameraProps.mock.calls.at(-1)?.[0].facing).toBe("front");
    await fireEvent.press(screen.getByLabelText("Flip camera"));
    expect(mockCameraProps.mock.calls.at(-1)?.[0].facing).toBe("back");
    await fireEvent.press(screen.getByLabelText("Back to moments"));
    expect(screen.getByText("Event Moments")).toBeTruthy();
  });

  it("reports a camera failure and allows another try", async () => {
    mockTakePicture.mockRejectedValueOnce(new Error("busy"));
    await renderMoments();
    await fireEvent.press(screen.getByTestId("moments.snap_button"));
    await fireEvent.press(screen.getByTestId("moments.capture"));
    expect(alertSpy).toHaveBeenCalledWith("Camera Error", expect.any(String));
    await fireEvent.press(screen.getByTestId("moments.capture"));
    expect(await screen.findByText("Post Moment")).toBeTruthy();
  });

  it("stays in the camera when no photo came back", async () => {
    mockTakePicture.mockResolvedValue(undefined);
    await renderMoments();
    await fireEvent.press(screen.getByTestId("moments.snap_button"));
    await fireEvent.press(screen.getByTestId("moments.capture"));
    expect(screen.getByTestId("moments.capture")).toBeTruthy();
  });
});

describe("MomentsModal: posting", () => {
  it("uploads with caption, saves to Photos by default and reloads", async () => {
    await openPreview();
    await fireEvent.changeText(
      screen.getByTestId("moments.caption_input"),
      "Cheers",
    );
    await fireEvent.press(screen.getByTestId("moments.post"));
    expect(m.upload).toHaveBeenCalledWith({
      eventId: "e1",
      userId: "me",
      localUri: "file:///photo.jpg",
      caption: "Cheers",
    });
    expect(m.save).toHaveBeenCalledWith("file:///photo.jpg");
    await waitFor(() => expect(m.get).toHaveBeenCalledTimes(2));
    expect(screen.getByText("Event Moments")).toBeTruthy();
  });

  it("does not touch the photo library when the toggle is off", async () => {
    await openPreview();
    await fireEvent.press(screen.getByTestId("moments.save_toggle"));
    await fireEvent.press(screen.getByTestId("moments.post"));
    expect(m.upload).toHaveBeenCalled();
    expect(m.save).not.toHaveBeenCalled();
  });

  it("keeps the draft when the upload fails", async () => {
    m.upload.mockResolvedValue({ moment: null, error: "Too large" });
    await openPreview();
    await fireEvent.press(screen.getByTestId("moments.post"));
    expect(alertSpy).toHaveBeenCalledWith("Upload failed", "Too large");
    expect(m.save).not.toHaveBeenCalled();
    expect(screen.getByTestId("moments.caption_input")).toBeTruthy();
  });

  it.each([
    ["Please allow Photos", "Please allow Photos"],
    [undefined, expect.stringContaining("could not be saved")],
  ])("still posts when Photos access is denied (%s)", async (error, shown) => {
    m.save.mockResolvedValue({ success: false, error });
    await openPreview();
    await fireEvent.press(screen.getByTestId("moments.post"));
    expect(alertSpy).toHaveBeenCalledWith("Posted, not saved to Photos", shown);
    await waitFor(() => expect(m.get).toHaveBeenCalledTimes(2));
  });
});

it("posts on devices without haptics", async () => {
  // Buttons use impactAsync as well, so fail every call.
  const impact = Haptics.impactAsync as jest.Mock;
  impact.mockRejectedValue(new Error("none"));
  try {
    await openPreview();
  } finally {
    impact.mockResolvedValue(undefined);
  }
  (Haptics.notificationAsync as jest.Mock).mockRejectedValueOnce(
    new Error("none"),
  );
  await fireEvent.press(screen.getByTestId("moments.post"));
  expect(Haptics.notificationAsync).toHaveBeenCalled();
  expect(m.upload).toHaveBeenCalledTimes(1);
  await waitFor(() => expect(m.get).toHaveBeenCalledTimes(2));
  expect(alertSpy).not.toHaveBeenCalled();
});

describe("MomentsModal: detail actions", () => {
  it("downloads, saves and removes the temp file", async () => {
    await openDetail();
    await fireEvent.press(screen.getByTestId("moments.save_to_photos"));
    await waitFor(() =>
      expect(m.save).toHaveBeenCalledWith("file:///cache/tmp.jpg"),
    );
    expect(m.download).toHaveBeenCalledWith(
      "https://cdn.test/m1.jpg",
      expect.stringMatching(/^file:\/\/\/cache\/moment-\d+\.jpg$/),
    );
    expect(alertSpy).toHaveBeenCalledWith("Saved!", expect.any(String));
    expect(m.cleanup).toHaveBeenCalledWith("file:///cache/tmp.jpg", {
      idempotent: true,
    });
  });

  it("uses local files directly without deleting them", async () => {
    m.get.mockResolvedValue([moment({ signed_url: "file:///local.jpg" })]);
    await openDetail();
    await fireEvent.press(screen.getByTestId("moments.share"));
    expect(m.share).toHaveBeenCalledWith("file:///local.jpg", "Night Out");
    expect(m.download).not.toHaveBeenCalled();
    expect(m.cleanup).not.toHaveBeenCalled();
  });

  it.each([
    ["denied", "denied"],
    [undefined, "Please try again."],
  ])("explains why saving / sharing failed (%s)", async (error, shown) => {
    m.save.mockResolvedValue({ success: false, error });
    m.share.mockResolvedValue({ success: false, error });
    await openDetail();
    await fireEvent.press(screen.getByTestId("moments.save_to_photos"));
    await waitFor(() =>
      expect(alertSpy).toHaveBeenCalledWith("Could not save", shown),
    );
    await fireEvent.press(screen.getByTestId("moments.share"));
    await waitFor(() =>
      expect(alertSpy).toHaveBeenCalledWith("Could not share", shown),
    );
  });

  it("handles download errors and failing temp cleanup", async () => {
    m.cleanup.mockRejectedValue(new Error("locked"));
    await openDetail();
    await fireEvent.press(screen.getByTestId("moments.save_to_photos"));
    await waitFor(() => expect(m.cleanup).toHaveBeenCalledTimes(1));
    await fireEvent.press(screen.getByTestId("moments.share"));
    await waitFor(() => expect(m.cleanup).toHaveBeenCalledTimes(2));

    m.download.mockRejectedValue(new Error("offline"));
    await fireEvent.press(screen.getByTestId("moments.save_to_photos"));
    expect(alertSpy).toHaveBeenCalledWith(
      "Error",
      "Could not download photo to save.",
    );
    await fireEvent.press(screen.getByTestId("moments.share"));
    expect(alertSpy).toHaveBeenCalledWith("Error", "Could not share photo.");
  });

  it("only lets the author or an organizer delete", async () => {
    await openDetail();
    expect(screen.queryByTestId("moments.delete")).toBeNull();
    expect(screen.getByTestId("moments.report")).toBeTruthy();
  });

  it("deletes own photos after confirmation; no report button for them", async () => {
    m.get.mockResolvedValue([moment({ user_id: "me" })]);
    await openDetail();
    expect(screen.queryByTestId("moments.report")).toBeNull();
    await fireEvent.press(screen.getByTestId("moments.delete"));
    expect(m.del).not.toHaveBeenCalled();
    await pressAlert("Delete");
    expect(m.del).toHaveBeenCalledWith("m1", "me");
    await waitFor(() => expect(m.get).toHaveBeenCalledTimes(2));
    expect(screen.getByText("Event Moments")).toBeTruthy();
  });

  it.each([
    ["Not allowed", "Not allowed"],
    [undefined, "Could not delete moment."],
  ])("stays on the photo when deletion fails (%s)", async (error, shown) => {
    m.del.mockResolvedValue({ success: false, error });
    await openDetail({ canManageEvent: true });
    await fireEvent.press(screen.getByTestId("moments.delete"));
    await pressAlert("Delete");
    expect(alertSpy).toHaveBeenLastCalledWith("Error", shown);
    expect(screen.getByTestId("moments.delete")).toBeTruthy();
  });

  it("opens the inline moderation overlay and leaves the photo once actioned", async () => {
    await openDetail();
    await fireEvent.press(screen.getByTestId("moments.report"));
    const sheet = () => mockSheet.mock.calls.at(-1)?.[0];
    expect(sheet()).toMatchObject({
      inlineOverlay: true,
      reporterId: "me",
      target: { momentId: "m1", userId: "bob" },
    });
    await act(async () => {
      sheet().onActioned();
      sheet().onClose();
    });
    expect(sheet().target).toBeNull();
    expect(screen.getByText("Event Moments")).toBeTruthy();
  });

  it("shows an error and retries when loading moments fails", async () => {
    m.get.mockRejectedValueOnce(new Error("offline"));
    await renderMoments();
    expect(await screen.findByText(/Could not load moments/i)).toBeTruthy();
    await fireEvent.press(screen.getByTestId("moments.retry"));
    expect(await screen.findByTestId("moments.item.m1")).toBeTruthy();
  });
});

describe("MomentsModal: failed reload", () => {
  const failReload = () =>
    m.get
      .mockResolvedValueOnce([moment({ user_id: "me" })])
      .mockRejectedValueOnce({ message: "offline" });
  const expectOnlyLoadError = async () => {
    expect(await screen.findByText(/Could not load moments/)).toBeTruthy();
    expect(alertSpy).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByTestId("moments.retry"));
    expect(await screen.findByTestId("moments.item.m1")).toBeTruthy();
  };

  it("does not claim that a posted photo failed", async () => {
    failReload();
    await openPreview();
    await fireEvent.press(screen.getByTestId("moments.post"));
    expect(m.upload).toHaveBeenCalledTimes(1);
    await expectOnlyLoadError();
  });

  it("does not claim that a deletion failed", async () => {
    failReload();
    await openDetail();
    await fireEvent.press(screen.getByTestId("moments.delete"));
    const buttons = alertSpy.mock.calls.at(-1)?.[2] as any[];
    alertSpy.mockClear();
    await act(async () => buttons.find((b) => b.text === "Delete").onPress());
    expect(m.del).toHaveBeenCalledTimes(1);
    await expectOnlyLoadError();
  });
});

describe("MomentsModal: unavailable photos", () => {
  // The signed URL can be missing (createSignedUrls failed).
  it("disables Save when the photo has no URL", async () => {
    m.get.mockResolvedValue([moment({ signed_url: null })]);
    await openDetail();
    expect(screen.getByTestId("moments.save_to_photos")).toBeDisabled();
  });

  // Signed URLs expire after 1 h; downloadAsync then resolves with status 400.
  it("does not save an expired download to Photos", async () => {
    m.download.mockResolvedValue({ uri: "file:///cache/tmp.jpg", status: 400 });
    await openDetail();
    await fireEvent.press(screen.getByTestId("moments.save_to_photos"));
    await waitFor(() => expect(alertSpy).toHaveBeenCalled());
    expect(m.save).not.toHaveBeenCalled();
  });
});
