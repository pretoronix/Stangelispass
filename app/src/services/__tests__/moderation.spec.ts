import {
  reportContent,
  getMyReportedContent,
  getBlockedUsers,
  blockUser,
  unblockUser,
  adminListReports,
  getReportedPhotoUrl,
  resolveReport,
  adminDeleteComment,
  adminDeleteMoment,
  adminDeletePoll,
  adminDeleteVipQuote,
  filterVisibleComments,
  filterVisibleItems,
} from "@/services/moderation";

/**
 * App Store Guideline 1.2: report, block and moderate user-generated content.
 * Server side: migration 20261219002000_ugc_reports_blocks.sql &
 * 20261221000100_appstore_compliance_hardening.sql.
 */
const mockRpc = jest.fn();
const mockFrom = jest.fn();
const mockStorageRemove = jest.fn();
const mockStorageFrom = jest.fn(() => ({ remove: mockStorageRemove }));

jest.mock("@/services/client", () => ({
  supabase: {
    rpc: (...args: any[]) => mockRpc(...args),
    from: (...args: any[]) => mockFrom(...args),
    storage: {
      from: (...args: any[]) => (mockStorageFrom as any)(...args),
    },
  },
}));

jest.mock("@/utils/logger", () => ({
  reportError: jest.fn(),
  logExpected: jest.fn(),
}));

beforeEach(() => {
  mockRpc.mockReset();
  mockFrom.mockReset();
  mockStorageRemove.mockReset();
  mockStorageFrom.mockClear();
  mockStorageRemove.mockResolvedValue({ data: [], error: null });
});

describe("reportContent", () => {
  test("calls report_content with the reporter profile and trimmed note", async () => {
    mockRpc.mockResolvedValueOnce({ data: { ok: true, id: "r1" }, error: null });

    await expect(
      reportContent({
        reporterId: "p1",
        targetType: "comment",
        targetId: "c1",
        reason: "harassment",
        note: "  mean  ",
      }),
    ).resolves.toEqual({ ok: true });

    expect(mockRpc).toHaveBeenCalledWith("report_content", {
      p_reporter_id: "p1",
      p_target_type: "comment",
      p_target_id: "c1",
      p_reason: "harassment",
      p_note: "mean",
    });
  });

  test("sends null for an empty note", async () => {
    mockRpc.mockResolvedValueOnce({ data: { ok: true }, error: null });
    await reportContent({
      reporterId: "p1",
      targetType: "profile",
      targetId: "u2",
      reason: "spam",
      note: "   ",
    });
    expect(mockRpc.mock.calls[0][1].p_note).toBeNull();
  });

  test("maps server refusals", async () => {
    mockRpc.mockResolvedValueOnce({
      data: { ok: false, reason: "target_not_found" },
      error: null,
    });
    await expect(
      reportContent({
        reporterId: "p1",
        targetType: "comment",
        targetId: "gone",
        reason: "spam",
      }),
    ).resolves.toEqual({ ok: false, reason: "not_found" });

    mockRpc.mockResolvedValueOnce({
      data: { ok: false, reason: "rate_limited" },
      error: null,
    });
    await expect(
      reportContent({
        reporterId: "p1",
        targetType: "comment",
        targetId: "c1",
        reason: "spam",
      }),
    ).resolves.toEqual({ ok: false, reason: "rate_limited" });
  });

  test("a missing RPC is reported as unavailable, other errors as failed", async () => {
    mockRpc.mockResolvedValueOnce({ data: null, error: { code: "PGRST202" } });
    await expect(
      reportContent({
        reporterId: "p1",
        targetType: "comment",
        targetId: "c1",
        reason: "spam",
      }),
    ).resolves.toEqual({ ok: false, reason: "unavailable" });

    mockRpc.mockResolvedValueOnce({ data: null, error: { code: "42501" } });
    await expect(
      reportContent({
        reporterId: "p1",
        targetType: "comment",
        targetId: "c1",
        reason: "spam",
      }),
    ).resolves.toEqual({ ok: false, reason: "failed" });
  });
});

describe("getMyReportedContent", () => {
  test("splits reported targets into all 5 content buckets", async () => {
    mockRpc.mockResolvedValueOnce({
      data: [
        { target_type: "comment", target_id: "c1" },
        { target_type: "profile", target_id: "u2" },
        { target_type: "comment", target_id: "c2" },
        { target_type: "moment", target_id: "m1" },
        { target_type: "poll", target_id: "p1" },
        { target_type: "vip_quote", target_id: "q1" },
      ],
      error: null,
    });
    await expect(getMyReportedContent()).resolves.toEqual({
      commentIds: ["c1", "c2"],
      profileIds: ["u2"],
      momentIds: ["m1"],
      pollIds: ["p1"],
      vipQuoteIds: ["q1"],
    });
    expect(mockRpc).toHaveBeenCalledWith("list_my_reported_content");
  });

  test("returns empty lists when the RPC is missing", async () => {
    mockRpc.mockResolvedValueOnce({ data: null, error: { code: "PGRST202" } });
    await expect(getMyReportedContent()).resolves.toEqual({
      commentIds: [],
      profileIds: [],
      momentIds: [],
      pollIds: [],
      vipQuoteIds: [],
    });
  });
});

describe("blocks", () => {
  test("getBlockedUsers reads the caller's blocks with names", async () => {
    const order = jest.fn().mockResolvedValue({
      data: [
        { blocked_user_id: "u2", blocked: { id: "u2", name: "Bob" } },
        { blocked_user_id: "u3", blocked: null },
      ],
      error: null,
    });
    const select = jest.fn(() => ({ order }));
    mockFrom.mockReturnValueOnce({ select });

    await expect(getBlockedUsers()).resolves.toEqual([
      { userId: "u2", name: "Bob" },
      { userId: "u3", name: null },
    ]);
    expect(mockFrom).toHaveBeenCalledWith("user_blocks");
  });

  test("getBlockedUsers returns [] when the table is missing", async () => {
    const order = jest
      .fn()
      .mockResolvedValue({ data: null, error: { code: "PGRST205" } });
    mockFrom.mockReturnValueOnce({ select: jest.fn(() => ({ order })) });
    await expect(getBlockedUsers()).resolves.toEqual([]);
  });

  test("blockUser inserts only the blocked id (owner comes from auth.uid())", async () => {
    const insert = jest.fn().mockResolvedValue({ error: null });
    mockFrom.mockReturnValueOnce({ insert });
    await blockUser("u2");
    expect(insert).toHaveBeenCalledWith({ blocked_user_id: "u2" });
  });

  test("blocking twice is not an error", async () => {
    const insert = jest.fn().mockResolvedValue({ error: { code: "23505" } });
    mockFrom.mockReturnValueOnce({ insert });
    await expect(blockUser("u2")).resolves.toBeUndefined();
  });

  test("blockUser throws on other errors", async () => {
    const insert = jest.fn().mockResolvedValue({ error: { code: "42501" } });
    mockFrom.mockReturnValueOnce({ insert });
    await expect(blockUser("u2")).rejects.toBeTruthy();
  });

  test("unblockUser deletes the row for that member", async () => {
    const eq = jest.fn().mockResolvedValue({ error: null });
    const del = jest.fn(() => ({ eq }));
    mockFrom.mockReturnValueOnce({ delete: del });
    await unblockUser("u2");
    expect(eq).toHaveBeenCalledWith("blocked_user_id", "u2");
  });
});

describe("admin moderation", () => {
  test("adminListReports maps rows", async () => {
    mockRpc.mockResolvedValueOnce({
      data: [
        {
          id: "r1",
          created_at: "2026-12-19T10:00:00Z",
          target_type: "comment",
          target_id: "c1",
          target_user_id: "u2",
          target_user_name: "Bob",
          target_text: "rude",
          target_exists: true,
          reason: "spam",
          note: null,
          status: "open",
          reporter_name: "Alice",
        },
      ],
      error: null,
    });
    const rows = await adminListReports();
    expect(mockRpc).toHaveBeenCalledWith("admin_list_content_reports", {
      p_status: "open",
    });
    expect(rows).toEqual([
      expect.objectContaining({
        id: "r1",
        targetType: "comment",
        targetUserName: "Bob",
        targetText: "rude",
        targetExists: true,
        reporterName: "Alice",
      }),
    ]);
  });

  test("adminListReports throws on errors (the screen shows them)", async () => {
    mockRpc.mockResolvedValueOnce({ data: null, error: { code: "42501" } });
    await expect(adminListReports()).rejects.toBeTruthy();
  });

  test("resolveReport passes the action and cleans up moment storage", async () => {
    mockRpc.mockResolvedValueOnce({
      data: { ok: true, status: "actioned", storage_path: "e1/m1.jpg" },
      error: null,
    });
    const result = await resolveReport("r1", "delete_content");
    expect(mockRpc).toHaveBeenCalledWith("resolve_content_report", {
      p_report_id: "r1",
      p_action: "delete_content",
    });
    expect(mockStorageFrom).toHaveBeenCalledWith("event-moments");
    expect(mockStorageRemove).toHaveBeenCalledWith(["e1/m1.jpg"]);
    expect(result).toEqual({
      ok: true,
      status: "actioned",
      storagePath: "e1/m1.jpg",
    });
  });

  test("resolveReport ignores storage cleanup failures", async () => {
    mockRpc.mockResolvedValueOnce({
      data: { ok: true, status: "actioned", storage_path: "e1/m2.jpg" },
      error: null,
    });
    mockStorageRemove.mockRejectedValueOnce(new Error("storage down"));
    await expect(resolveReport("r2", "delete_content")).resolves.toEqual({
      ok: true,
      status: "actioned",
      storagePath: "e1/m2.jpg",
    });
  });

  test("resolveReport logs storage cleanup errors returned by remove()", async () => {
    const { reportError } = require("@/utils/logger");
    mockRpc.mockResolvedValueOnce({
      data: { ok: true, status: "actioned", storage_path: "e1/m3.jpg" },
      error: null,
    });
    mockStorageRemove.mockResolvedValueOnce({
      data: null,
      error: { message: "bucket denied" },
    });
    await expect(resolveReport("r3", "delete_content")).resolves.toEqual({
      ok: true,
      status: "actioned",
      storagePath: "e1/m3.jpg",
    });
    expect(reportError).toHaveBeenCalledWith(
      expect.any(Error),
      expect.objectContaining({
        scope: "moderation",
        action: "remove_moment_storage",
      }),
    );
  });

  test("adminDeleteComment calls the admin RPC", async () => {
    mockRpc.mockResolvedValueOnce({
      data: { ok: true, deleted: true },
      error: null,
    });
    await adminDeleteComment("c1");
    expect(mockRpc).toHaveBeenCalledWith("admin_delete_comment", {
      p_comment_id: "c1",
    });
  });

  test("adminDeleteMoment deletes metadata and removes storage object", async () => {
    mockRpc.mockResolvedValueOnce({
      data: { ok: true, deleted: true, storage_path: "e1/photo.jpg" },
      error: null,
    });
    await expect(adminDeleteMoment("m1")).resolves.toEqual({
      storagePath: "e1/photo.jpg",
    });
    expect(mockRpc).toHaveBeenCalledWith("admin_delete_moment", {
      p_moment_id: "m1",
    });
    expect(mockStorageFrom).toHaveBeenCalledWith("event-moments");
    expect(mockStorageRemove).toHaveBeenCalledWith(["e1/photo.jpg"]);
  });

  test("adminDeletePoll and adminDeleteVipQuote call their admin RPCs", async () => {
    mockRpc.mockResolvedValueOnce({ data: { ok: true, deleted: true }, error: null });
    await adminDeletePoll("p1");
    expect(mockRpc).toHaveBeenCalledWith("admin_delete_poll", {
      p_poll_id: "p1",
    });

    mockRpc.mockResolvedValueOnce({ data: { ok: true, deleted: true }, error: null });
    await adminDeleteVipQuote("q1");
    expect(mockRpc).toHaveBeenCalledWith("admin_delete_vip_quote", {
      p_quote_id: "q1",
    });
  });
});

describe("filterVisibleItems", () => {
  const items = [
    { id: "i1", user_id: "u1" },
    { id: "i2", user_id: "u2" },
    { id: "i3", user_id: "u3" },
    { id: "i4", user_id: null },
  ];

  test("hides items from blocked users and reported item ids while keeping null-author items", () => {
    expect(filterVisibleItems(items, ["u2"], ["i3"]).map((i) => i.id)).toEqual([
      "i1",
      "i4",
    ]);
  });

  test("returns the same array reference when nothing is hidden", () => {
    expect(filterVisibleItems(items, [], [])).toBe(items);
  });
});

describe("filterVisibleComments", () => {
  const comments = [
    { id: "c1", user_id: "u1" },
    { id: "c2", user_id: "u2" },
    { id: "c3", user_id: "u3" },
  ];

  test("hides comments of blocked members and comments the viewer reported", () => {
    expect(
      filterVisibleComments(comments, {
        blockedUserIds: ["u2"],
        reportedCommentIds: ["c3"],
      }).map((c) => c.id),
    ).toEqual(["c1"]);
  });

  test("returns the same list when nothing is hidden", () => {
    expect(
      filterVisibleComments(comments, {
        blockedUserIds: [],
        reportedCommentIds: [],
      }),
    ).toBe(comments);
  });
});

describe("getReportedPhotoUrl", () => {
  const moment = (result: any) => {
    const query: any = {
      select: jest.fn(() => query),
      eq: jest.fn(() => query),
      maybeSingle: jest.fn().mockResolvedValue(result),
    };
    mockFrom.mockReturnValueOnce(query);
    return query;
  };
  const signing = (result: any) => {
    const createSignedUrls = jest.fn().mockResolvedValue(result);
    mockStorageFrom.mockReturnValueOnce({ createSignedUrls } as any);
    return createSignedUrls;
  };

  test("signs the file of the reported moment", async () => {
    const query = moment({ data: { storage_path: "e1/m1.jpg" }, error: null });
    const sign = signing({ data: [{ signedUrl: "https://signed" }], error: null });
    await expect(getReportedPhotoUrl("m1")).resolves.toBe("https://signed");
    expect(query.eq).toHaveBeenCalledWith("id", "m1");
    expect(mockStorageFrom).toHaveBeenCalledWith("event-moments");
    expect(sign).toHaveBeenCalledWith(["e1/m1.jpg"], 3600);
  });

  test("is null without the moment or its file, and throws other errors", async () => {
    moment({ data: null, error: null });
    await expect(getReportedPhotoUrl("m1")).resolves.toBeNull();
    moment({ data: { storage_path: "e1/m1.jpg" }, error: null });
    signing({ data: [{ signedUrl: "", error: "not found" }], error: null });
    await expect(getReportedPhotoUrl("m1")).resolves.toBeNull();
    const denied = { code: "42501" };
    moment({ data: null, error: denied });
    await expect(getReportedPhotoUrl("m1")).rejects.toBe(denied);
  });
});
