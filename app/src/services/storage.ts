import * as SecureStore from "expo-secure-store";
import { Platform } from "react-native";

const MAX_CHUNK_BYTES = 1800;
const CHUNK_META_PREFIX = "__securestore_chunks__:";
const CHUNK_META_PATTERN = /^__securestore_chunks__:(\d+)$/;

const getChunkKey = (key: string, index: number) => `${key}.__chunk_${index}`;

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

const parseChunkCount = (raw: string | null): number | null => {
  if (!raw) return null;
  const match = CHUNK_META_PATTERN.exec(raw);
  if (!match) return null;
  const count = Number(match[1]);
  return Number.isInteger(count) && count > 0 ? count : null;
};

const deleteChunks = async (key: string, fromIndex: number, toIndex: number) => {
  const tasks: Promise<void>[] = [];
  for (let i = fromIndex; i < toIndex; i += 1) {
    tasks.push(SecureStore.deleteItemAsync(getChunkKey(key, i)));
  }
  if (tasks.length > 0) {
    await Promise.all(tasks);
  }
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
      if (typeof window !== "undefined") {
        return window.localStorage.getItem(key);
      }
      return null;
    }

    const raw = await SecureStore.getItemAsync(key);
    const chunkCount = parseChunkCount(raw);
    if (chunkCount === null) {
      return raw;
    }

    const chunks = await Promise.all(
      Array.from({ length: chunkCount }, (_, i) =>
        SecureStore.getItemAsync(getChunkKey(key, i)),
      ),
    );
    if (chunks.some((chunk) => chunk === null)) {
      return null;
    }
    return chunks.join("");
  },
  setItem: async (key: string, value: string) => {
    if (Platform.OS === "web") {
      if (typeof window !== "undefined") {
        window.localStorage.setItem(key, value);
      }
      return;
    }

    const existingRaw = await SecureStore.getItemAsync(key);
    const existingChunkCount = parseChunkCount(existingRaw) ?? 0;

    if (getUtf8ByteLength(value) <= MAX_CHUNK_BYTES) {
      await SecureStore.setItemAsync(key, value);
      if (existingChunkCount > 0) {
        await deleteChunks(key, 0, existingChunkCount).catch(() => undefined);
      }
      return;
    }

    const chunks = chunkStringByUtf8Bytes(value, MAX_CHUNK_BYTES);
    await Promise.all(
      chunks.map((chunk, i) =>
        SecureStore.setItemAsync(getChunkKey(key, i), chunk),
      ),
    );
    await SecureStore.setItemAsync(key, `${CHUNK_META_PREFIX}${chunks.length}`);
    if (existingChunkCount > chunks.length) {
      await deleteChunks(key, chunks.length, existingChunkCount).catch(
        () => undefined,
      );
    }
  },
  removeItem: async (key: string) => {
    if (Platform.OS === "web") {
      if (typeof window !== "undefined") {
        window.localStorage.removeItem(key);
      }
      return;
    }

    const existingRaw = await SecureStore.getItemAsync(key);
    const existingChunkCount = parseChunkCount(existingRaw) ?? 0;
    await SecureStore.deleteItemAsync(key);
    if (existingChunkCount > 0) {
      await deleteChunks(key, 0, existingChunkCount);
    }
  },
};
