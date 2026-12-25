import {
  addBeerReaction,
  getReactionsByEvent,
  removeBeerReaction,
} from "@/services/reactions";

const mockSelect = jest.fn();
const mockInsert = jest.fn();
const mockDelete = jest.fn();
const mockFrom = jest.fn((_table: string) => ({
  select: mockSelect,
  insert: mockInsert,
  delete: mockDelete,
}));

jest.mock("@/services/client", () => ({
  isSupabaseConfigured: true,
  supabase: {
    from: (table: string) => mockFrom(table),
  },
}));

beforeEach(() => {
  jest.clearAllMocks();
});

describe("services/reactions", () => {
  it("returns [] on local round without querying", async () => {
    expect(await getReactionsByEvent("local")).toEqual([]);
    expect(mockFrom).not.toHaveBeenCalled();
  });

  it("loads reactions for an event and degrades gracefully when table is missing", async () => {
    const rows = [
      {
        id: "r1",
        beer_id: "b1",
        event_id: "e1",
        user_id: "u1",
        emoji: "prost",
        created_at: "2026-12-25T20:00:00.000Z",
      },
    ];
    mockSelect.mockReturnValueOnce({
      eq: () => ({
        order: () => Promise.resolve({ data: rows, error: null }),
      }),
    });
    expect(await getReactionsByEvent("e1")).toEqual(rows);

    mockSelect.mockReturnValueOnce({
      eq: () => ({
        order: () =>
          Promise.resolve({
            data: null,
            error: { code: "PGRST205", message: "missing" },
          }),
      }),
    });
    expect(await getReactionsByEvent("e1")).toEqual([]);
  });

  // The server returns at most 1000 rows per request.
  it("loads every page of a round with more than 1000 reactions", async () => {
    const page = (size: number) =>
      Array.from({ length: size }, (_, i) => ({ id: `r${i}` }));
    const range = jest
      .fn()
      .mockResolvedValueOnce({ data: page(1000), error: null })
      .mockResolvedValueOnce({ data: page(5), error: null });
    mockSelect.mockReturnValue({ eq: () => ({ order: () => ({ range }) }) });
    expect(await getReactionsByEvent("e1")).toHaveLength(1005);
    expect(range.mock.calls).toEqual([
      [0, 999],
      [1000, 1999],
    ]);
  });

  it("adds a reaction and handles duplicate (23505) idempotently", async () => {
    mockInsert.mockReturnValueOnce({
      select: () => ({
        single: () =>
          Promise.resolve({
            data: {
              id: "r1",
              beer_id: "b1",
              event_id: "e1",
              user_id: "u1",
              emoji: "fire",
              created_at: "2026-12-25T20:00:00.000Z",
            },
            error: null,
          }),
      }),
    });
    const inserted = await addBeerReaction("b1", "u1", "fire");
    expect(inserted.id).toBe("r1");

    mockInsert.mockReturnValueOnce({
      select: () => ({
        single: () =>
          Promise.resolve({
            data: null,
            error: { code: "23505", message: "duplicate" },
          }),
      }),
    });
    const duplicate = await addBeerReaction("b1", "u1", "fire");
    expect(duplicate.emoji).toBe("fire");
  });

  it.each(["prost", "cheers", "ring", "crown", "laugh", "fire", "clap"] as const)(
    "accepts preset emoji '%s' when adding and removing reactions",
    async (emoji) => {
      mockInsert.mockReturnValueOnce({
        select: () => ({
          single: () =>
            Promise.resolve({
              data: {
                id: `r-${emoji}`,
                beer_id: "b1",
                event_id: "e1",
                user_id: "u1",
                emoji,
                created_at: "2026-12-25T20:00:00.000Z",
              },
              error: null,
            }),
        }),
      });
      const added = await addBeerReaction("b1", "u1", emoji);
      expect(added.emoji).toBe(emoji);

      mockDelete.mockReturnValueOnce({
        eq: () => ({
          eq: () => ({
            eq: () => Promise.resolve({ error: null }),
          }),
        }),
      });
      await expect(
        removeBeerReaction("b1", "u1", emoji),
      ).resolves.toBeUndefined();
    },
  );

  it("rejects emojis outside the preset allow-list", async () => {
    await expect(
      addBeerReaction("b1", "u1", "evil" as any),
    ).rejects.toThrow(/valid preset emoji/);
  });

  it("removes a reaction cleanly", async () => {
    mockDelete.mockReturnValueOnce({
      eq: () => ({
        eq: () => ({
          eq: () => Promise.resolve({ error: null }),
        }),
      }),
    });
    await expect(removeBeerReaction("b1", "u1", "clap")).resolves.toBeUndefined();
  });
});
