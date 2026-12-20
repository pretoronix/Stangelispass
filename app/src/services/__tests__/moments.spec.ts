import * as MediaLibrary from "expo-media-library";
import * as Sharing from "expo-sharing";
import {
  buildMomentStoragePath,
  saveMomentToPhotos,
  shareMomentPhoto,
  uploadEventMoment,
} from "@/services/moments";

jest.mock("expo-media-library");
jest.mock("expo-sharing");
jest.mock("@/services/client", () => ({
  isSupabaseConfigured: true,
  supabase: {
    storage: {
      from: jest.fn(() => ({
        upload: jest.fn(async () => ({ error: null })),
        remove: jest.fn(async () => ({ error: null })),
      })),
    },
    rpc: jest.fn(async () => ({
      data: {
        id: "m1",
        event_id: "e1",
        user_id: "u1",
        storage_path: "e1/u1.jpg",
        caption: "Cheers!",
        created_at: "2026-12-20T09:00:00Z",
      },
      error: null,
    })),
  },
}));

describe("services/moments", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("builds a scoped JPEG storage path", () => {
    const path = buildMomentStoragePath("event-1", "user-1", 12345);
    expect(path).toMatch(/^event-1\/user-1-12345-[a-z0-9]+\.jpg$/);
  });

  it("rejects captions longer than 120 characters", async () => {
    const res = await uploadEventMoment({
      eventId: "e1",
      userId: "u1",
      localUri: "file:///photo.jpg",
      caption: "x".repeat(121),
    });
    expect(res.moment).toBeNull();
    expect(res.error).toMatch(/120/);
  });

  it("saves to iPhone Photos using write-only permission", async () => {
    (MediaLibrary.requestPermissionsAsync as jest.Mock).mockResolvedValue({
      status: "granted",
    });
    (MediaLibrary.saveToLibraryAsync as jest.Mock).mockResolvedValue(undefined);

    const res = await saveMomentToPhotos("file:///photo.jpg");
    expect(res.success).toBe(true);
    expect(MediaLibrary.requestPermissionsAsync).toHaveBeenCalledWith(true);
    expect(MediaLibrary.saveToLibraryAsync).toHaveBeenCalledWith(
      "file:///photo.jpg",
    );
  });

  it("shares photo via native share sheet", async () => {
    (Sharing.isAvailableAsync as jest.Mock).mockResolvedValue(true);
    (Sharing.shareAsync as jest.Mock).mockResolvedValue(undefined);

    const res = await shareMomentPhoto("file:///photo.jpg", "Bachelor Night");
    expect(res.success).toBe(true);
    expect(Sharing.shareAsync).toHaveBeenCalledWith("file:///photo.jpg", {
      mimeType: "image/jpeg",
      dialogTitle: "Share Bachelor Night Moment",
    });
  });
});
