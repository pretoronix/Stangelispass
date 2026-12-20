import { addBeer } from "@/services/beers/addBeer";
import { supabase } from "@/services/client";

jest.mock("@/services/client");

describe("addBeer - Crash Prevention Tests", () => {
  const mockSupabase = supabase as jest.Mocked<typeof supabase>;

  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe("Critical Crash Scenarios", () => {
    it("should not crash when insert returns null data", async () => {
      mockSupabase.from = jest.fn((table: string) => {
        if (table === "achievements") {
          return {
            select: jest.fn().mockReturnValue({
              eq: jest.fn().mockResolvedValue({ data: [], error: null }),
            }),
          };
        }
        return {
          insert: jest.fn().mockReturnValue({
            select: jest.fn().mockReturnValue({
              single: jest.fn().mockResolvedValue({
                data: null,
                error: null,
              }),
            }),
          }),
        };
      }) as any;

      await expect(
        addBeer("user-123", "admin-456", "event-789"),
      ).rejects.toThrow();
    });

    it("should not crash when newBeer.created_at is undefined", async () => {
      mockSupabase.from = jest.fn((table: string) => {
        if (table === "beers") {
          return {
            insert: jest.fn().mockReturnValue({
              select: jest.fn().mockReturnValue({
                single: jest.fn().mockResolvedValue({
                  data: { id: "beer-123", user_id: "user-123" },
                  error: null,
                }),
              }),
            }),
          };
        }
        if (table === "achievements") {
          return {
            select: jest.fn().mockReturnValue({
              eq: jest.fn().mockResolvedValue({ data: [], error: null }),
            }),
          };
        }
        return {} as any;
      }) as any;

      const result = await addBeer("user-123", "admin-456", "event-789");
      expect(result).toBeDefined();
      expect(result.newBadges).toEqual([]);
    });

    it("should throw clear error when eventId is missing", async () => {
      await expect(addBeer("user-123", "admin-456", "")).rejects.toThrow(
        "eventId is required to log a beer",
      );
    });

    it("should return only badges newly awarded by the server trigger", async () => {
      let achievementReads = 0;
      mockSupabase.from = jest.fn((table: string) => {
        if (table === "beers") {
          return {
            insert: jest.fn().mockReturnValue({
              select: jest.fn().mockReturnValue({
                single: jest.fn().mockResolvedValue({
                  data: {
                    id: "beer-123",
                    user_id: "user-123",
                    created_at: new Date().toISOString(),
                  },
                  error: null,
                }),
              }),
            }),
          };
        }
        if (table === "achievements") {
          return {
            select: jest.fn().mockReturnValue({
              eq: jest.fn().mockImplementation(async () => {
                achievementReads += 1;
                if (achievementReads === 1) {
                  return {
                    data: [{ badge_type: "early_bird" }],
                    error: null,
                  };
                }
                return {
                  data: [
                    { badge_type: "early_bird" },
                    { badge_type: "hat_trick" },
                  ],
                  error: null,
                };
              }),
            }),
          };
        }
        return {} as any;
      }) as any;

      const result = await addBeer("user-123", "admin-456", "event-789");
      expect(result.beer).toBeDefined();
      expect(result.newBadges).toEqual(["hat_trick"]);
    });

    it("should not fail beer log when achievements table is missing", async () => {
      mockSupabase.from = jest.fn((table: string) => {
        if (table === "beers") {
          return {
            insert: jest.fn().mockReturnValue({
              select: jest.fn().mockReturnValue({
                single: jest.fn().mockResolvedValue({
                  data: {
                    id: "beer-123",
                    user_id: "user-123",
                    created_at: new Date().toISOString(),
                  },
                  error: null,
                }),
              }),
            }),
          };
        }
        if (table === "achievements") {
          return {
            select: jest.fn().mockReturnValue({
              eq: jest.fn().mockResolvedValue({
                data: null,
                error: { code: "PGRST205", message: "table not found" },
              }),
            }),
          };
        }
        return {} as any;
      }) as any;

      const result = await addBeer("user-123", "admin-456", "event-789");
      expect(result.beer).toBeDefined();
      expect(result.newBadges).toEqual([]);
    });

    it("should return empty newBadges when ownedBefore query throws", async () => {
      mockSupabase.from = jest.fn((table: string) => {
        if (table === "beers") {
          return {
            insert: jest.fn().mockReturnValue({
              select: jest.fn().mockReturnValue({
                single: jest.fn().mockResolvedValue({
                  data: {
                    id: "beer-123",
                    user_id: "user-123",
                    created_at: new Date().toISOString(),
                  },
                  error: null,
                }),
              }),
            }),
          };
        }
        if (table === "achievements") {
          return {
            select: jest.fn().mockReturnValue({
              eq: jest.fn().mockRejectedValue(new Error("network error")),
            }),
          };
        }
        return {} as any;
      }) as any;

      const result = await addBeer("user-123", "admin-456", "event-789");
      expect(result.beer).toBeDefined();
      expect(result.newBadges).toEqual([]);
    });

    it("should return empty newBadges when ownedAfter query fails", async () => {
      let achievementReads = 0;
      mockSupabase.from = jest.fn((table: string) => {
        if (table === "beers") {
          return {
            insert: jest.fn().mockReturnValue({
              select: jest.fn().mockReturnValue({
                single: jest.fn().mockResolvedValue({
                  data: {
                    id: "beer-123",
                    user_id: "user-123",
                    created_at: new Date().toISOString(),
                  },
                  error: null,
                }),
              }),
            }),
          };
        }
        if (table === "achievements") {
          return {
            select: jest.fn().mockReturnValue({
              eq: jest.fn().mockImplementation(async () => {
                achievementReads += 1;
                if (achievementReads === 1) {
                  return {
                    data: [{ badge_type: "early_bird" }],
                    error: null,
                  };
                }
                return {
                  data: null,
                  error: { code: "500", message: "read failed" },
                };
              }),
            }),
          };
        }
        return {} as any;
      }) as any;

      const result = await addBeer("user-123", "admin-456", "event-789");
      expect(result.beer).toBeDefined();
      expect(result.newBadges).toEqual([]);
    });

    it("should not crash when achievements data is null without error", async () => {
      mockSupabase.from = jest.fn((table: string) => {
        if (table === "beers") {
          return {
            insert: jest.fn().mockReturnValue({
              select: jest.fn().mockReturnValue({
                single: jest.fn().mockResolvedValue({
                  data: {
                    id: "beer-123",
                    user_id: "user-123",
                    created_at: new Date().toISOString(),
                  },
                  error: null,
                }),
              }),
            }),
          };
        }
        if (table === "achievements") {
          return {
            select: jest.fn().mockReturnValue({
              eq: jest.fn().mockResolvedValue({ data: null, error: null }),
            }),
          };
        }
        return {} as any;
      }) as any;

      const result = await addBeer("user-123", "admin-456", "event-789");
      expect(result.beer).toBeDefined();
      expect(result.newBadges).toEqual([]);
    });
  });

  describe("Edge Cases", () => {
    it("should handle empty userId", async () => {
      await expect(addBeer("", "admin-456", "event-789")).rejects.toThrow(
        "userId is required to log a beer",
      );
    });

    it("should handle empty addedBy", async () => {
      await expect(addBeer("user-123", "", "event-789")).rejects.toThrow(
        "addedBy is required to log a beer",
      );
    });
  });
});
