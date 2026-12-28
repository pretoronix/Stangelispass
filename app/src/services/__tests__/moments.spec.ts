import * as MediaLibrary from "expo-media-library";
import * as Sharing from "expo-sharing";
import { supabase } from "@/services/client";
import {
  buildMomentStoragePath,
  deleteEventMoment,
  getEventMoments,
  saveMomentToPhotos,
  shareMomentPhoto,
  uploadEventMoment,
} from "@/services/moments";

jest.mock("expo-media-library");
jest.mock("expo-sharing");
const mockUpload = jest.fn(async () => ({ error: null }));
const mockRemove = jest.fn(async (): Promise<{ error: { message: string } | null }> => ({
  error: null,
}));
const mockSignedUrls = jest.fn();
const mockOrder = jest.fn();
jest.mock("@/services/client", () => ({
  isSupabaseConfigured: true,
  supabase: {
    from: () => ({ select: () => ({ eq: () => ({ order: mockOrder }) }) }),
    storage: {
      from: jest.fn(() => ({
        upload: mockUpload,
        remove: mockRemove,
        createSignedUrls: mockSignedUrls,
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
  const originalFetch = global.fetch;

  beforeEach(() => {
    jest.clearAllMocks();
  });

  afterEach(() => {
    global.fetch = originalFetch;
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

  it("uploads photo bytes using arrayBuffer instead of blob", async () => {
    const bytes = new ArrayBuffer(8);
    const arrayBuffer = jest.fn(async () => bytes);
    const blob = jest.fn(async () => {
      throw new Error("blob should not be called");
    });
    global.fetch = jest.fn(async () => ({
      ok: true,
      arrayBuffer,
      blob,
    })) as unknown as typeof fetch;

    const res = await uploadEventMoment({
      eventId: "e1",
      userId: "u1",
      localUri: "file:///photo.jpg",
      caption: "Cheers!",
    });

    expect(res.error).toBeUndefined();
    expect(res.moment?.signed_url).toBe("file:///photo.jpg");
    expect(arrayBuffer).toHaveBeenCalledTimes(1);
    expect(blob).not.toHaveBeenCalled();
    expect((supabase as any).storage.from).toHaveBeenCalledWith("event-moments");
    expect(mockUpload).toHaveBeenCalledWith(
      expect.stringMatching(/^e1\/u1-\d+-[a-z0-9]+\.jpg$/),
      bytes,
      { contentType: "image/jpeg", upsert: false },
    );
  });

  it("returns an error when fetch response.ok is false", async () => {
    const arrayBuffer = jest.fn(async () => new ArrayBuffer(0));
    global.fetch = jest.fn(async () => ({
      ok: false,
      arrayBuffer,
    })) as unknown as typeof fetch;

    const res = await uploadEventMoment({
      eventId: "e1",
      userId: "u1",
      localUri: "file:///missing.jpg",
    });

    expect(res.moment).toBeNull();
    expect(res.error).toBe("Could not read photo from device.");
    expect(arrayBuffer).not.toHaveBeenCalled();
    expect(mockUpload).not.toHaveBeenCalled();
  });

  it("logs storage remove errors during deleteEventMoment", async () => {
    const { reportError } = require("@/utils/logger");
    (supabase as any).rpc.mockResolvedValueOnce({
      data: "e1/to-delete.jpg",
      error: null,
    });
    mockRemove.mockResolvedValueOnce({
      error: { message: "storage delete failed" },
    });

    const res = await deleteEventMoment("m1", "u1");
    expect(res.success).toBe(true);
    expect(reportError).toHaveBeenCalledWith(
      expect.any(Error),
      expect.objectContaining({
        scope: "moments",
        action: "delete_moment_storage",
      }),
    );
  });

  it("reports a failed load and passes the error on", async () => {
    const { reportError } = require("@/utils/logger");
    const denied = { code: "42501", message: "denied" };
    mockOrder.mockResolvedValueOnce({ data: null, error: denied });
    await expect(getEventMoments("e1")).rejects.toBe(denied);
    expect(reportError).toHaveBeenCalledTimes(1);
    expect(reportError).toHaveBeenCalledWith(
      denied,
      expect.objectContaining({ action: "get_event_moments" }),
    );
  });

  it("returns [] when the table is missing", async () => {
    const { reportError } = require("@/utils/logger");
    mockOrder.mockResolvedValueOnce({ data: null, error: { code: "PGRST205" } });
    await expect(getEventMoments("e1")).resolves.toEqual([]);
    expect(reportError).not.toHaveBeenCalled();
  });

  it("still lists moments when only their signed URLs fail", async () => {
    mockOrder.mockResolvedValueOnce({
      data: [{ id: "m1", storage_path: "e1/a.jpg" }],
      error: null,
    });
    mockSignedUrls.mockResolvedValueOnce({
      data: null,
      error: { message: "storage down" },
    });
    await expect(getEventMoments("e1")).resolves.toEqual([
      { id: "m1", storage_path: "e1/a.jpg", signed_url: null },
    ]);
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
