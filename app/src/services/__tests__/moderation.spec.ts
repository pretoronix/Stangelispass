import {
  reportContent,
  getMyReportedContent,
  getBlockedUsers,
  blockUser,
  unblockUser,
  adminListReports,
  resolveReport,
  adminDeleteComment,
  filterVisibleComments,
} from "@/services/moderation";

/**
 * App Store Guideline 1.2: report, block and moderate user-generated content.
 * Server side: migration 20261219002000_ugc_reports_blocks.sql.
 */
const mockRpc = jest.fn();
const mockFrom = jest.fn();

jest.mock("@/services/client", () => ({
  supabase: {
    rpc: (...args: any[]) => mockRpc(...args),
    from: (...args: any[]) => mockFrom(...args),
  },
}));

jest.mock("@/utils/logger", () => ({
  reportError: jest.fn(),
  logExpected: jest.fn(),
}));

beforeEach(() => {
  mockRpc.mockReset();
  mockFrom.mockReset();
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
  test("splits reported targets into comment and profile ids", async () => {
    mockRpc.mockResolvedValueOnce({
      data: [
        { target_type: "comment", target_id: "c1" },
        { target_type: "profile", target_id: "u2" },
        { target_type: "comment", target_id: "c2" },
      ],
      error: null,
    });
    await expect(getMyReportedContent()).resolves.toEqual({
      commentIds: ["c1", "c2"],
      profileIds: ["u2"],
    });
    expect(mockRpc).toHaveBeenCalledWith("list_my_reported_content");
  });

  test("returns empty lists when the RPC is missing", async () => {
    mockRpc.mockResolvedValueOnce({ data: null, error: { code: "PGRST202" } });
    await expect(getMyReportedContent()).resolves.toEqual({
      commentIds: [],
      profileIds: [],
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

  test("resolveReport passes the action", async () => {
    mockRpc.mockResolvedValueOnce({ data: { ok: true }, error: null });
    await resolveReport("r1", "delete_content");
    expect(mockRpc).toHaveBeenCalledWith("resolve_content_report", {
      p_report_id: "r1",
      p_action: "delete_content",
    });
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
