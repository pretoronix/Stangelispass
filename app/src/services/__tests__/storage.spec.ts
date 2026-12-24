import * as SecureStore from "expo-secure-store";
import { Platform } from "react-native";
import { ExpoSecureStoreAdapter as adapter } from "@/services/storage";

const store = new Map<string, string>();
const LIMIT = 1800;
const bytes = (value: string) => Buffer.byteLength(value, "utf8");

const withPlatform = (os: string) =>
  Object.defineProperty(Platform, "OS", { value: os, configurable: true });

describe("ExpoSecureStoreAdapter", () => {
  beforeEach(() => {
    store.clear();
    withPlatform("ios");
    (SecureStore.getItemAsync as jest.Mock).mockImplementation(
      async (key: string) => store.get(key) ?? null,
    );
    (SecureStore.setItemAsync as jest.Mock).mockImplementation(
      async (key: string, value: string) => void store.set(key, value),
    );
    (SecureStore.deleteItemAsync as jest.Mock).mockImplementation(
      async (key: string) => void store.delete(key),
    );
  });
  afterAll(() => withPlatform("ios"));

  it("stores small values under the plain key", async () => {
    await adapter.setItem("session", "small");
    expect([...store]).toEqual([["session", "small"]]);
    await expect(adapter.getItem("session")).resolves.toBe("small");
    await expect(adapter.getItem("missing")).resolves.toBeNull();
  });

  it("keeps exactly 1800 bytes in one entry and splits above", async () => {
    await adapter.setItem("k", "x".repeat(LIMIT));
    expect(store.size).toBe(1);
    await adapter.setItem("k", "x".repeat(LIMIT + 1));
    expect(store.size).toBe(3);
  });

  it("round-trips multi-byte text without exceeding the entry limit", async () => {
    const value = "aé€🍺".repeat(700);
    await adapter.setItem("session", value);
    for (const stored of store.values()) {
      expect(bytes(stored)).toBeLessThanOrEqual(LIMIT);
    }
    await expect(adapter.getItem("session")).resolves.toBe(value);
  });

  it("removes stale chunks when the value shrinks", async () => {
    await adapter.setItem("k", "x".repeat(LIMIT * 4));
    expect(store.size).toBe(5);
    await adapter.setItem("k", "y".repeat(LIMIT * 2));
    expect(store.size).toBe(3);
    await expect(adapter.getItem("k")).resolves.toBe("y".repeat(LIMIT * 2));
    await adapter.setItem("k", "z");
    expect([...store]).toEqual([["k", "z"]]);
  });

  it("still stores the new value when cleaning old chunks fails", async () => {
    await adapter.setItem("k", "x".repeat(LIMIT * 3));
    (SecureStore.deleteItemAsync as jest.Mock).mockRejectedValue(
      new Error("keychain"),
    );
    await expect(
      adapter.setItem("k", "y".repeat(LIMIT * 2)),
    ).resolves.toBeUndefined();
    await expect(adapter.setItem("k", "z")).resolves.toBeUndefined();
    await expect(adapter.getItem("k")).resolves.toBe("z");
  });

  it("returns null when a chunk is missing instead of a truncated session", async () => {
    await adapter.setItem("k", "x".repeat(LIMIT * 2));
    expect(store.delete("k.__chunk_b_1")).toBe(true);
    await expect(adapter.getItem("k")).resolves.toBeNull();
    store.clear();
    store.set("k", "__securestore_chunks__:2");
    store.set("k.__chunk_0", "x");
    await expect(adapter.getItem("k")).resolves.toBeNull();
  });

  it("removes the value together with its chunks", async () => {
    await adapter.setItem("k", "x".repeat(LIMIT * 2));
    await adapter.removeItem("k");
    expect(store.size).toBe(0);
    await adapter.setItem("k", "small");
    await adapter.removeItem("k");
    expect(store.size).toBe(0);
  });

  it("never returns a mix of two sessions after an interrupted write", async () => {
    const before = "a".repeat(LIMIT * 2);
    await adapter.setItem("k", before);
    (SecureStore.setItemAsync as jest.Mock).mockImplementation(
      async (key: string, value: string) => {
        if (key === "k.__chunk_1") throw new Error("app killed");
        store.set(key, value);
      },
    );
    await adapter.setItem("k", "b".repeat(LIMIT * 2)).catch(() => undefined);
    expect([before, null]).toContain(await adapter.getItem("k"));
  });

  // Sessions saved by earlier app versions: header with a count, chunks under
  // `<key>.__chunk_<i>`.
  const seedOldFormat = (first: string, second: string) => {
    store.set("k.__chunk_0", first);
    store.set("k.__chunk_1", second);
    store.set("k", "__securestore_chunks__:2");
  };

  it("reads a session saved in the earlier chunk format", async () => {
    seedOldFormat("a".repeat(LIMIT), "c".repeat(10));
    await expect(adapter.getItem("k")).resolves.toBe(
      "a".repeat(LIMIT) + "c".repeat(10),
    );
    await adapter.removeItem("k");
    expect(store.size).toBe(0);
  });

  it("alternates between two chunk slots without leftovers", async () => {
    seedOldFormat("a".repeat(LIMIT), "a");
    for (const letter of ["b", "c", "d"]) {
      const value = letter.repeat(LIMIT * 2);
      await adapter.setItem("k", value);
      expect(store.size).toBe(3);
      await expect(adapter.getItem("k")).resolves.toBe(value);
    }
  });

  describe.each([
    ["the earlier format", async () => seedOldFormat("a".repeat(LIMIT), "a")],
    ["slot b", async () => adapter.setItem("k", "a".repeat(LIMIT + 1))],
    [
      "slot a",
      async () => {
        await adapter.setItem("k", "x".repeat(LIMIT + 1));
        await adapter.setItem("k", "a".repeat(LIMIT + 1));
      },
    ],
    ["a single entry", async () => adapter.setItem("k", "a")],
  ])("interrupted write over %s", (_name, seed) => {
    it.each([1, LIMIT * 3])(
      "keeps the old or the new value (%i characters)",
      async (length) => {
        const next = "n".repeat(length);
        // The app dies after `survived` keychain mutations.
        for (let survived = 0; survived < 12; survived += 1) {
          store.clear();
          await seed();
          const before = await adapter.getItem("k");
          let left = survived;
          const mutate = (change: () => void) => {
            if (left <= 0) throw new Error("app killed");
            left -= 1;
            change();
          };
          (SecureStore.setItemAsync as jest.Mock).mockImplementation(
            async (key: string, value: string) =>
              mutate(() => store.set(key, value)),
          );
          (SecureStore.deleteItemAsync as jest.Mock).mockImplementation(
            async (key: string) => mutate(() => store.delete(key)),
          );

          await adapter.setItem("k", next).catch(() => undefined);
          expect([before, next]).toContain(await adapter.getItem("k"));

          // Signing out afterwards leaves no fragment behind.
          left = Number.POSITIVE_INFINITY;
          await adapter.removeItem("k");
          expect(store.size).toBe(0);
        }
      },
    );
  });

  it("does not mix overlapping writes", async () => {
    const first = "a".repeat(LIMIT * 3);
    const second = "b".repeat(LIMIT * 2);
    await Promise.all([
      adapter.setItem("k", first),
      adapter.setItem("k", second),
    ]);
    await expect(adapter.getItem("k")).resolves.toBe(second);
    expect(store.size).toBe(3);
  });

  it("uses localStorage on web", async () => {
    withPlatform("web");
    const originalWindow = (globalThis as any).window;
    const web = new Map<string, string>();
    (globalThis as any).window = {
      localStorage: {
        getItem: (k: string) => web.get(k) ?? null,
        setItem: (k: string, v: string) => void web.set(k, v),
        removeItem: (k: string) => void web.delete(k),
      },
    };
    try {
      await adapter.setItem("k", "v");
      await expect(adapter.getItem("k")).resolves.toBe("v");
      await adapter.removeItem("k");
      await expect(adapter.getItem("k")).resolves.toBeNull();
      expect(store.size).toBe(0);
    } finally {
      (globalThis as any).window = originalWindow;
    }
  });

  it("handles throwing localStorage gracefully on web", async () => {
    withPlatform("web");
    const originalWindow = (globalThis as any).window;
    (globalThis as any).window = {
      localStorage: {
        getItem: () => {
          throw new Error("SecurityError");
        },
        setItem: () => {
          throw new Error("QuotaExceededError");
        },
        removeItem: () => {
          throw new Error("SecurityError");
        },
      },
    };
    try {
      await expect(adapter.getItem("k")).resolves.toBeNull();
      await expect(adapter.setItem("k", "v")).resolves.toBeUndefined();
      await expect(adapter.removeItem("k")).resolves.toBeUndefined();
    } finally {
      (globalThis as any).window = originalWindow;
    }
  });
});
