import { Platform } from "react-native";
import {
  MAX_MEETING_POINT_LENGTH,
  MAX_MEETING_POINT_NOTE_LENGTH,
  MISSING_SCHEMA_CODES,
  buildMapsSearchUrl,
  setEventMeetingPoint,
  setMemberSafeHome,
  summarizeSafeHomeMembers,
} from "@/services/groupSafety";
import * as clientModule from "@/services/client";
import { reportError } from "@/utils/logger";

let mockIsSupabaseConfigured = true;

jest.mock("@/services/client", () => ({
  get isSupabaseConfigured() {
    return mockIsSupabaseConfigured;
  },
  supabase: {
    rpc: jest.fn(),
  },
}));

jest.mock("@/utils/logger", () => ({
  reportError: jest.fn(),
}));

const mockRpc = (clientModule.supabase as any).rpc as jest.Mock;

describe("services/groupSafety", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockIsSupabaseConfigured = true;
  });

  describe("constants & pure helpers", () => {
    it("exports expected length limits and missing schema codes", () => {
      expect(MAX_MEETING_POINT_LENGTH).toBe(120);
      expect(MAX_MEETING_POINT_NOTE_LENGTH).toBe(120);
      expect(Array.from(MISSING_SCHEMA_CODES)).toEqual(
        expect.arrayContaining(["PGRST205", "42P01", "PGRST202", "42883"]),
      );
    });

    it("builds platform-appropriate maps search URLs", () => {
      expect(buildMapsSearchUrl("  Niederdorf Fountain & Bar ", "ios")).toBe(
        "https://maps.apple.com/?q=Niederdorf%20Fountain%20%26%20Bar",
      );
      expect(buildMapsSearchUrl("Bar Bahnhof", "android")).toBe(
        "geo:0,0?q=Bar%20Bahnhof",
      );
      expect(buildMapsSearchUrl("Bar Bahnhof", "web")).toBe(
        "https://www.google.com/maps/search/?api=1&query=Bar%20Bahnhof",
      );
      // Uses Platform.OS when platform is omitted
      const defaultUrl = buildMapsSearchUrl("Central");
      if (Platform.OS === "ios") {
        expect(defaultUrl).toBe("https://maps.apple.com/?q=Central");
      } else if (Platform.OS === "android") {
        expect(defaultUrl).toBe("geo:0,0?q=Central");
      } else {
        expect(defaultUrl).toBe(
          "https://www.google.com/maps/search/?api=1&query=Central",
        );
      }
    });

    it("summarizes safe home members accurately", () => {
      const members = [
        { userId: "u1", name: "Anna", safeHomeAt: "2026-12-25T23:30:00Z" },
        { userId: "u2", name: "Lukas", safeHomeAt: null },
        { userId: "u3", name: "Mina", safeHomeAt: "   " },
        { userId: "u4", name: "Tom", safeHomeAt: "2026-12-25T23:45:00Z" },
      ];

      expect(summarizeSafeHomeMembers(members, "u1")).toEqual({
        safeMembers: [members[0], members[3]],
        totalMembers: 4,
        safeCount: 2,
        isCurrentUserSafe: true,
      });

      expect(summarizeSafeHomeMembers(members, "u2")).toEqual({
        safeMembers: [members[0], members[3]],
        totalMembers: 4,
        safeCount: 2,
        isCurrentUserSafe: false,
      });

      expect(summarizeSafeHomeMembers([], null)).toEqual({
        safeMembers: [],
        totalMembers: 0,
        safeCount: 0,
        isCurrentUserSafe: false,
      });
    });
  });

  describe("setEventMeetingPoint", () => {
    it("rejects location or note exceeding 120 characters", async () => {
      const longLoc = await setEventMeetingPoint({
        eventId: "e1",
        callerId: "u1",
        location: "a".repeat(121),
      });
      expect(longLoc.success).toBe(false);
      expect(longLoc.error).toMatch(/120 characters/);

      const longNote = await setEventMeetingPoint({
        eventId: "e1",
        callerId: "u1",
        location: "Bar Bahnhof",
        note: "b".repeat(121),
      });
      expect(longNote.success).toBe(false);
      expect(longNote.error).toMatch(/120 characters/);
      expect(mockRpc).not.toHaveBeenCalled();
    });

    it("rejects objectionable content in location or note", async () => {
      const badLoc = await setEventMeetingPoint({
        eventId: "e1",
        callerId: "u1",
        location: "fuck this place",
      });
      expect(badLoc.success).toBe(false);
      expect(badLoc.error).toMatch(/friendly/i);

      const badNote = await setEventMeetingPoint({
        eventId: "e1",
        callerId: "u1",
        location: "Central Fountain",
        note: "you asshole",
      });
      expect(badNote.success).toBe(false);
      expect(badNote.error).toMatch(/friendly/i);
      expect(mockRpc).not.toHaveBeenCalled();
    });

    it("fails gracefully when Supabase is not configured", async () => {
      mockIsSupabaseConfigured = false;
      const res = await setEventMeetingPoint({
        eventId: "e1",
        callerId: "u1",
        location: "Central",
      });
      expect(res).toEqual({
        success: false,
        error: "Meeting point requires a server connection.",
      });
      expect(mockRpc).not.toHaveBeenCalled();
    });

    it("trims and saves meeting point & note via RPC", async () => {
      mockRpc.mockResolvedValueOnce({ data: {}, error: null });
      const res = await setEventMeetingPoint({
        eventId: "e1",
        callerId: "u1",
        location: "  Niederdorf Fountain  ",
        note: "  Meet at 22:30  ",
      });
      expect(res).toEqual({ success: true });
      expect(mockRpc).toHaveBeenCalledWith("set_event_meeting_point", {
        p_event_id: "e1",
        p_caller_id: "u1",
        p_location: "Niederdorf Fountain",
        p_note: "Meet at 22:30",
      });
    });

    it("clears both location and note when location is null or blank", async () => {
      mockRpc.mockResolvedValueOnce({ data: {}, error: null });
      const res = await setEventMeetingPoint({
        eventId: "e1",
        callerId: "u1",
        location: "   ",
        note: "Old note",
      });
      expect(res).toEqual({ success: true });
      expect(mockRpc).toHaveBeenCalledWith("set_event_meeting_point", {
        p_event_id: "e1",
        p_caller_id: "u1",
        p_location: null,
        p_note: null,
      });
    });

    it("handles missing schema codes and generic RPC errors", async () => {
      mockRpc.mockResolvedValueOnce({
        data: null,
        error: { code: "42883", message: "function not found" },
      });
      const missing = await setEventMeetingPoint({
        eventId: "e1",
        callerId: "u1",
        location: "Bar",
      });
      expect(missing).toEqual({
        success: false,
        error: "Meeting point is not enabled on the server yet.",
      });

      mockRpc.mockResolvedValueOnce({
        data: null,
        error: { code: "42501", message: "Not authorized" },
      });
      const authErr = await setEventMeetingPoint({
        eventId: "e1",
        callerId: "u1",
        location: "Bar",
      });
      expect(authErr).toEqual({
        success: false,
        error: "Not authorized",
      });

      mockRpc.mockResolvedValueOnce({
        data: null,
        error: { code: "99999" },
      });
      const fallbackErr = await setEventMeetingPoint({
        eventId: "e1",
        callerId: "u1",
        location: "Bar",
      });
      expect(fallbackErr).toEqual({
        success: false,
        error: "Could not update meeting point.",
      });
    });

    it("reports unexpected exceptions via reportError", async () => {
      mockRpc.mockRejectedValueOnce(new Error("Network down"));
      const res = await setEventMeetingPoint({
        eventId: "e1",
        callerId: "u1",
        location: "Bar",
      });
      expect(res).toEqual({ success: false, error: "Network down" });
      expect(reportError).toHaveBeenCalledWith(
        expect.any(Error),
        expect.objectContaining({
          scope: "group_safety",
          action: "set_event_meeting_point",
        }),
      );

      mockRpc.mockRejectedValueOnce({});
      const fallbackRes = await setEventMeetingPoint({
        eventId: "e1",
        callerId: "u1",
        location: "Bar",
      });
      expect(fallbackRes).toEqual({
        success: false,
        error: "Could not update meeting point.",
      });
    });
  });

  describe("setMemberSafeHome", () => {
    it("fails gracefully when Supabase is not configured", async () => {
      mockIsSupabaseConfigured = false;
      const res = await setMemberSafeHome({
        eventId: "e1",
        userId: "u1",
        isSafeHome: true,
      });
      expect(res).toEqual({
        success: false,
        error: "Home safe check-in requires a server connection.",
      });
      expect(mockRpc).not.toHaveBeenCalled();
    });

    it("checks in and undoes via RPC and returns safeHomeAt", async () => {
      mockRpc.mockResolvedValueOnce({
        data: {
          event_id: "e1",
          user_id: "u1",
          safe_home_at: "2026-12-25T23:55:00Z",
        },
        error: null,
      });
      const checkedIn = await setMemberSafeHome({
        eventId: "e1",
        userId: "u1",
        isSafeHome: true,
      });
      expect(checkedIn).toEqual({
        success: true,
        safeHomeAt: "2026-12-25T23:55:00Z",
      });
      expect(mockRpc).toHaveBeenCalledWith("set_member_safe_home", {
        p_event_id: "e1",
        p_user_id: "u1",
        p_is_safe_home: true,
      });

      mockRpc.mockResolvedValueOnce({
        data: { event_id: "e1", user_id: "u1", safe_home_at: null },
        error: null,
      });
      const undone = await setMemberSafeHome({
        eventId: "e1",
        userId: "u1",
        isSafeHome: false,
      });
      expect(undone).toEqual({ success: true, safeHomeAt: null });

      mockRpc.mockResolvedValueOnce({ data: null, error: null });
      const emptyData = await setMemberSafeHome({
        eventId: "e1",
        userId: "u1",
        isSafeHome: true,
      });
      expect(emptyData).toEqual({ success: true, safeHomeAt: null });
    });

    it("handles missing schema codes and generic RPC errors", async () => {
      mockRpc.mockResolvedValueOnce({
        data: null,
        error: { code: "PGRST202", message: "missing rpc" },
      });
      const missing = await setMemberSafeHome({
        eventId: "e1",
        userId: "u1",
        isSafeHome: true,
      });
      expect(missing).toEqual({
        success: false,
        error: "Home safe check-in is not enabled on the server yet.",
      });

      mockRpc.mockResolvedValueOnce({
        data: null,
        error: { code: "42501", message: "Not active member" },
      });
      const authErr = await setMemberSafeHome({
        eventId: "e1",
        userId: "u1",
        isSafeHome: true,
      });
      expect(authErr).toEqual({
        success: false,
        error: "Not active member",
      });

      mockRpc.mockResolvedValueOnce({
        data: null,
        error: { code: "99999" },
      });
      const fallbackErr = await setMemberSafeHome({
        eventId: "e1",
        userId: "u1",
        isSafeHome: true,
      });
      expect(fallbackErr).toEqual({
        success: false,
        error: "Could not update check-in status.",
      });
    });

    it("reports unexpected exceptions via reportError", async () => {
      mockRpc.mockRejectedValueOnce(new Error("Timeout"));
      const res = await setMemberSafeHome({
        eventId: "e1",
        userId: "u1",
        isSafeHome: true,
      });
      expect(res).toEqual({ success: false, error: "Timeout" });
      expect(reportError).toHaveBeenCalledWith(
        expect.any(Error),
        expect.objectContaining({
          scope: "group_safety",
          action: "set_member_safe_home",
        }),
      );

      mockRpc.mockRejectedValueOnce({});
      const fallbackRes = await setMemberSafeHome({
        eventId: "e1",
        userId: "u1",
        isSafeHome: true,
      });
      expect(fallbackRes).toEqual({
        success: false,
        error: "Could not update check-in status.",
      });
    });
  });
});
