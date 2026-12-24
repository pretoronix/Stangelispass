import * as SecureStore from "expo-secure-store";
import { Platform } from "react-native";

const MAX_CHUNK_BYTES = 1800;
const CHUNK_META_PREFIX = "__securestore_chunks__:";
const CHUNK_META_PATTERN = /^__securestore_chunks__:(b:)?(\d+)$/;

/**
 * A chunked value lives in one of two slots, and the header under `key` names
 * the live one: `__securestore_chunks__:<count>` (slot "", the format already
 * on users' devices) or `__securestore_chunks__:b:<count>` (slot "b"). A write
 * fills the other slot and then replaces the header in one step, so an
 * interrupted write leaves the previous value untouched.
 */
type Slot = "" | "b";
type ChunkHeader = { slot: Slot; count: number };

const getChunkKey = (key: string, slot: Slot, index: number) =>
  `${key}.__chunk_${slot ? `${slot}_` : ""}${index}`;

const utf8ByteLengthForCodePoint = (codePoint: number): number => {
  if (codePoint <= 0x7f) return 1;
  if (codePoint <= 0x7ff) return 2;
  if (codePoint <= 0xffff) return 3;
  return 4;
};

const getUtf8ByteLength = (value: string): number => {
  let bytes = 0;
  for (const char of value) {
    bytes += utf8ByteLengthForCodePoint(char.codePointAt(0) ?? 0);
  }
  return bytes;
};

const chunkStringByUtf8Bytes = (value: string, maxBytes: number): string[] => {
  const chunks: string[] = [];
  let current = "";
  let currentBytes = 0;

  for (const char of value) {
    const charBytes = utf8ByteLengthForCodePoint(char.codePointAt(0) ?? 0);
    if (currentBytes + charBytes > maxBytes && current.length > 0) {
      chunks.push(current);
      current = char;
      currentBytes = charBytes;
    } else {
      current += char;
      currentBytes += charBytes;
    }
  }

  if (current.length > 0 || chunks.length === 0) {
    chunks.push(current);
  }

  return chunks;
};

const parseChunkHeader = (raw: string | null): ChunkHeader | null => {
  if (!raw) return null;
  const match = CHUNK_META_PATTERN.exec(raw);
  if (!match) return null;
  const count = Number(match[2]);
  if (!Number.isInteger(count) || count <= 0) return null;
  return { slot: match[1] ? "b" : "", count };
};

/**
 * Deletes every chunk of a slot, including leftovers of an interrupted write
 * that no header counts. Chunks are written first to last and deleted last to
 * first, so the leftovers never have gaps.
 */
const deleteSlot = async (key: string, slot: Slot, knownCount = 0) => {
  let end = knownCount;
  while (
    (await SecureStore.getItemAsync(getChunkKey(key, slot, end))) !== null
  ) {
    end += 1;
  }
  for (let i = end - 1; i >= 0; i -= 1) {
    await SecureStore.deleteItemAsync(getChunkKey(key, slot, i));
  }
};

// Reads and writes of one key run one after another: two overlapping writes
// would otherwise fill the same slot.
const queues = new Map<string, Promise<unknown>>();
const serialized = <T>(key: string, task: () => Promise<T>): Promise<T> => {
  const result = (queues.get(key) ?? Promise.resolve()).then(task, task);
  const tail = result.then(
    () => undefined,
    () => undefined,
  );
  queues.set(key, tail);
  tail.then(() => {
    if (queues.get(key) === tail) {
      queues.delete(key);
    }
  });
  return result;
};

/**
 * Storage adapter for Expo SecureStore (Native) / LocalStorage (Web)
 */
export type StorageAdapter = {
  getItem: (key: string) => Promise<string | null>;
  setItem: (key: string, value: string) => Promise<void>;
  removeItem: (key: string) => Promise<void>;
};

export const ExpoSecureStoreAdapter: StorageAdapter = {
  getItem: async (key: string) => {
    if (Platform.OS === "web") {
      try {
        if (typeof window !== "undefined") {
          return window.localStorage.getItem(key);
        }
      } catch {
        return null;
      }
      return null;
    }

    return serialized(key, async () => {
      const raw = await SecureStore.getItemAsync(key);
      const header = parseChunkHeader(raw);
      if (header === null) {
        return raw;
      }

      const chunks = await Promise.all(
        Array.from({ length: header.count }, (_, i) =>
          SecureStore.getItemAsync(getChunkKey(key, header.slot, i)),
        ),
      );
      if (chunks.some((chunk) => chunk === null)) {
        return null;
      }
      return chunks.join("");
    });
  },
  setItem: async (key: string, value: string) => {
    if (Platform.OS === "web") {
      try {
        if (typeof window !== "undefined") {
          window.localStorage.setItem(key, value);
        }
      } catch {
        // Ignore unavailable/full localStorage (e.g. private browsing).
      }
      return;
    }

    return serialized(key, async () => {
      const previous = parseChunkHeader(await SecureStore.getItemAsync(key));
      const cleanUp = (slot: Slot) =>
        deleteSlot(
          key,
          slot,
          previous?.slot === slot ? previous.count : 0,
        ).catch(() => undefined);

      if (getUtf8ByteLength(value) <= MAX_CHUNK_BYTES) {
        await SecureStore.setItemAsync(key, value);
        await cleanUp("");
        await cleanUp("b");
        return;
      }

      const slot: Slot = previous?.slot === "b" ? "" : "b";
      const chunks = chunkStringByUtf8Bytes(value, MAX_CHUNK_BYTES);
      for (let i = 0; i < chunks.length; i += 1) {
        await SecureStore.setItemAsync(getChunkKey(key, slot, i), chunks[i]!);
      }
      await SecureStore.setItemAsync(
        key,
        `${CHUNK_META_PREFIX}${slot ? `${slot}:` : ""}${chunks.length}`,
      );
      await cleanUp(slot === "b" ? "" : "b");
    });
  },
  removeItem: async (key: string) => {
    if (Platform.OS === "web") {
      try {
        if (typeof window !== "undefined") {
          window.localStorage.removeItem(key);
        }
      } catch {
        // Ignore unavailable localStorage (e.g. private browsing).
      }
      return;
    }

    return serialized(key, async () => {
      const previous = parseChunkHeader(await SecureStore.getItemAsync(key));
      await SecureStore.deleteItemAsync(key);
      for (const slot of ["", "b"] as const) {
        await deleteSlot(
          key,
          slot,
          previous?.slot === slot ? previous.count : 0,
        );
      }
    });
  },
};
