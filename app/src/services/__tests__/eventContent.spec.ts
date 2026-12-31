import {
  deleteEventMoment,
  getEventMoments,
  uploadEventMoment,
} from "@/services/moments";
import { closeEventPoll, getEventPolls, voteEventPoll } from "@/services/polls";
import { deleteVipQuote, getVipQuotes } from "@/services/vipSpotlight";
import { reportError } from "@/utils/logger";

const mockFrom = jest.fn();
const mockRpc = jest.fn();
const mockSignedUrls = jest.fn();
const mockRemove = jest.fn();
const mockUpload = jest.fn();
let mockConfigured = true;

jest.mock("@/services/client", () => ({
  get isSupabaseConfigured() {
    return mockConfigured;
  },
  supabase: {
    from: (...args: any[]) => mockFrom(...args),
    rpc: (...args: any[]) => mockRpc(...args),
    storage: {
      from: () => ({
        createSignedUrls: (...args: any[]) => mockSignedUrls(...args),
        remove: (...args: any[]) => mockRemove(...args),
        upload: (...args: any[]) => mockUpload(...args),
      }),
    },
  },
}));

const createQuery = (result: any) => {
  const calls: any[][] = [];
  const query: any = new Proxy(
    {},
    {
      get: (_t, key) => {
        if (key === "calls") return calls;
        if (key === "then")
          return (ok: any, fail: any) => Promise.resolve(result).then(ok, fail);
        return (...args: any[]) => {
          calls.push([key, ...args]);
          return query;
        };
      },
    },
  );
  return query;
};

const respond = (result: any) => {
  const query = createQuery({ data: null, error: null, ...result });
  mockFrom.mockReturnValueOnce(query);
  return query;
};
const missing = { code: "PGRST205", message: "no table" };
const denied = { code: "42501", message: "denied" };

beforeEach(() => {
  jest.resetAllMocks();
  mockConfigured = true;
});

describe.each([
  ["getEventMoments", getEventMoments, "event_moments"],
  ["getEventPolls", getEventPolls, "event_polls"],
  ["getVipQuotes", getVipQuotes, "event_vip_quotes"],
] as [string, (id: string) => Promise<unknown[]>, string][])(
  "%s",
  (_name, load, table) => {
    it("reads only the given event, newest first", async () => {
      const query = respond({ data: [] });
      await expect(load("e1")).resolves.toEqual([]);
      expect(mockFrom).toHaveBeenCalledWith(table);
      expect(query.calls).toEqual([
        ["select", "*"],
        ["eq", "event_id", "e1"],
        ["order", "created_at", { ascending: false }],
      ]);
    });

    it("sends no request without event or configuration", async () => {
      await expect(load("")).resolves.toEqual([]);
      mockConfigured = false;
      await expect(load("e1")).resolves.toEqual([]);
      expect(mockFrom).not.toHaveBeenCalled();
    });

    it("stays quiet about a missing table and reports real errors", async () => {
      respond({ error: missing });
      await expect(load("e1")).resolves.toEqual([]);
      expect(reportError).not.toHaveBeenCalled();
      respond({ error: denied });
      await expect(load("e1")).rejects.toBe(denied);
      expect(reportError).toHaveBeenCalledWith(
        denied,
        expect.objectContaining({ metadata: { eventId: "e1" } }),
      );
    });
  },
);

describe("moments", () => {
  it("attaches one-hour signed URLs by path", async () => {
    respond({
      data: [
        { id: "m1", storage_path: "e1/a.jpg" },
        { id: "m2", storage_path: "e1/b.jpg" },
      ],
    });
    mockSignedUrls.mockResolvedValueOnce({
      data: [
        { path: "e1/b.jpg", signedUrl: "https://signed/b" },
        { path: "e1/a.jpg", signedUrl: null, error: "not found" },
      ],
    });
    await expect(getEventMoments("e1")).resolves.toEqual([
      { id: "m1", storage_path: "e1/a.jpg", signed_url: null },
      { id: "m2", storage_path: "e1/b.jpg", signed_url: "https://signed/b" },
    ]);
    expect(mockSignedUrls).toHaveBeenCalledWith(["e1/a.jpg", "e1/b.jpg"], 3600);
  });

  it("reports an orphaned photo when both the row and the cleanup fail", async () => {
    const originalFetch = global.fetch;
    global.fetch = jest.fn(async () => ({
      ok: true,
      arrayBuffer: async () => new ArrayBuffer(1),
    })) as any;
    try {
      mockUpload.mockResolvedValueOnce({ error: null });
      mockRpc.mockResolvedValueOnce({ data: null, error: denied });
      const offline = new Error("offline");
      mockRemove.mockRejectedValueOnce(offline);
      await expect(
        uploadEventMoment({ eventId: "e1", userId: "u1", localUri: "file://a" }),
      ).resolves.toEqual({ moment: null, error: "denied" });
      expect(mockRemove).toHaveBeenCalledWith([mockUpload.mock.calls[0][0]]);
      expect(reportError).toHaveBeenCalledWith(
        offline,
        expect.objectContaining({ action: "cleanup_orphaned_upload" }),
      );
    } finally {
      global.fetch = originalFetch;
    }
  });

  describe("when the server does not answer whether the moment was saved", () => {
    const originalFetch = global.fetch;
    const lost = { code: "", message: "TypeError: Network request failed" };
    let photo = 0;
    let post: () => ReturnType<typeof uploadEventMoment>;

    beforeEach(() => {
      global.fetch = jest.fn(async () => ({
        ok: true,
        arrayBuffer: async () => new ArrayBuffer(1),
      })) as any;
      mockUpload.mockResolvedValue({ error: null });
      mockRemove.mockResolvedValue({ error: null });
      const localUri = `file://lost-${++photo}`;
      post = () => uploadEventMoment({ eventId: "e1", userId: "u1", localUri });
      mockRpc.mockResolvedValueOnce({ data: null, error: lost });
    });
    afterEach(() => {
      global.fetch = originalFetch;
    });
    const uploadedPath = () => mockUpload.mock.calls[0][0];

    it("succeeds and keeps the photo when the moment is there", async () => {
      const query = respond({ data: { id: "m1" } });
      const { moment, error } = await post();
      expect(error).toBeUndefined();
      expect(moment).toMatchObject({
        id: "m1",
        signed_url: expect.stringContaining("file://lost"),
      });
      expect(mockFrom).toHaveBeenCalledWith("event_moments");
      expect(query.calls).toContainEqual(["eq", "storage_path", uploadedPath()]);
      expect(mockRemove).not.toHaveBeenCalled();
    });

    it("removes the photo when the moment is not there", async () => {
      respond({ data: null });
      await expect(post()).resolves.toEqual({
        moment: null,
        error: lost.message,
      });
      expect(mockRemove).toHaveBeenCalledWith([uploadedPath()]);
    });

    it("keeps the photo when the lookup fails too", async () => {
      respond({ error: lost });
      const { moment, error } = await post();
      expect(moment).toBeNull();
      expect(error).toMatch(/try again/i);
      expect(mockRemove).not.toHaveBeenCalled();
    });

    it("does not post twice when the next try finds the moment", async () => {
      respond({ error: lost });
      await post();
      respond({ data: { id: "m1" } });
      expect((await post()).moment).toMatchObject({ id: "m1" });
      expect(mockUpload).toHaveBeenCalledTimes(1);
      expect(mockRpc).toHaveBeenCalledTimes(1);
    });

    it("saves the uploaded photo when the next try finds no moment", async () => {
      respond({ error: lost });
      await post();
      respond({ data: null });
      mockRpc.mockResolvedValueOnce({ data: { id: "m2" }, error: null });
      expect((await post()).moment).toMatchObject({ id: "m2" });
      expect(mockUpload).toHaveBeenCalledTimes(1);
      expect(mockRpc).toHaveBeenLastCalledWith(
        "create_event_moment",
        expect.objectContaining({ p_storage_path: uploadedPath() }),
      );
    });

    it("sends nothing while it is still unknown", async () => {
      respond({ error: lost });
      await post();
      respond({ error: lost });
      expect((await post()).error).toMatch(/try again/i);
      expect(mockUpload).toHaveBeenCalledTimes(1);
      expect(mockRpc).toHaveBeenCalledTimes(1);
    });
  });

  it("succeeds but reports when the photo of a deleted moment stays behind", async () => {
    mockRpc.mockResolvedValueOnce({ data: "e1/a.jpg", error: null });
    const offline = new Error("offline");
    mockRemove.mockRejectedValueOnce(offline);
    await expect(deleteEventMoment("m1", "u1")).resolves.toEqual({ success: true });
    expect(mockRemove).toHaveBeenCalledWith(["e1/a.jpg"]);
    expect(reportError).toHaveBeenCalledWith(
      offline,
      expect.objectContaining({ metadata: { storagePath: "e1/a.jpg" } }),
    );
  });
});

describe("polls", () => {
  it("attaches votes to their poll and normalizes options", async () => {
    respond({
      data: [
        { id: "p1", options: ["A", 2] },
        { id: "p2", options: null },
      ],
    });
    const votes = respond({
      data: [
        { poll_id: "p1", user_id: "u1", option_index: 0 },
        { poll_id: "p1", user_id: "u2", option_index: 1 },
      ],
    });
    const [first, second] = await getEventPolls("e1");
    expect(votes.calls).toContainEqual(["in", "poll_id", ["p1", "p2"]]);
    expect(first).toMatchObject({ options: ["A", "2"] });
    expect(first?.votes.map((v) => v.user_id)).toEqual(["u1", "u2"]);
    expect(second).toMatchObject({ options: [], votes: [] });
  });

  it("does not present polls without votes when loading votes fails", async () => {
    respond({ data: [{ id: "p1", options: [] }] });
    respond({ error: denied });
    await expect(getEventPolls("e1")).rejects.toBe(denied);
    expect(reportError).toHaveBeenCalledWith(denied, expect.any(Object));
  });
});

describe.each([
  [
    "voteEventPoll",
    () => voteEventPoll("p1", "u1", 2),
    "vote_event_poll",
    { p_poll_id: "p1", p_user_id: "u1", p_option_index: 2 },
  ],
  [
    "closeEventPoll",
    () => closeEventPoll("p1", "u1"),
    "close_event_poll",
    { p_poll_id: "p1", p_user_id: "u1" },
  ],
  [
    "deleteVipQuote",
    () => deleteVipQuote("q1", "u1"),
    "delete_event_vip_quote",
    { p_quote_id: "q1", p_caller_id: "u1" },
  ],
] as [string, () => Promise<{ success: boolean; error?: string }>, string, object][])(
  "%s",
  (_name, run, fn, args) => {
    it("calls the ownership-checking RPC", async () => {
      mockRpc.mockResolvedValueOnce({ error: null });
      await expect(run()).resolves.toEqual({ success: true });
      expect(mockRpc).toHaveBeenCalledWith(fn, args);
    });

    it("returns errors instead of throwing", async () => {
      mockRpc.mockResolvedValueOnce({ error: denied });
      await expect(run()).resolves.toEqual({ success: false, error: "denied" });
      mockRpc.mockResolvedValueOnce({ error: {} });
      expect((await run()).error).toMatch(/^Could not/);
      mockRpc.mockRejectedValueOnce(new Error("offline"));
      await expect(run()).resolves.toEqual({ success: false, error: "offline" });
      expect(reportError).toHaveBeenCalledTimes(1);
    });

    it("needs a server", async () => {
      mockConfigured = false;
      expect((await run()).error).toMatch(/requires a server connection/);
      expect(mockRpc).not.toHaveBeenCalled();
    });
  },
);
