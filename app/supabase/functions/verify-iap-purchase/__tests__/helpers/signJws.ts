import { webcrypto } from "crypto";
import { TEST_CERTS, TEST_KEYS } from "../fixtures/testChain";

const subtle = (globalThis.crypto?.subtle ?? webcrypto.subtle) as SubtleCrypto;

const b64ToBytes = (b64: string) => new Uint8Array(Buffer.from(b64, "base64"));

export const b64url = (data: Uint8Array | string) =>
  Buffer.from(typeof data === "string" ? Buffer.from(data, "utf8") : data)
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");

export const derOf = (cert: keyof typeof TEST_CERTS) => b64ToBytes(TEST_CERTS[cert]);

interface SignOptions {
  x5c?: string[];
  alg?: string;
  key?: keyof typeof TEST_KEYS;
}

/** Signs `payload` like StoreKit 2 does (ES256 compact JWS with an x5c header). */
export async function signTestJws(
  payload: Record<string, unknown>,
  options: SignOptions = {},
): Promise<string> {
  const header = {
    alg: options.alg ?? "ES256",
    x5c: options.x5c ?? [TEST_CERTS.leaf, TEST_CERTS.intermediate, TEST_CERTS.root],
  };
  const signingInput = `${b64url(JSON.stringify(header))}.${b64url(JSON.stringify(payload))}`;
  const key = await subtle.importKey(
    "pkcs8",
    b64ToBytes(TEST_KEYS[options.key ?? "leaf"]),
    { name: "ECDSA", namedCurve: "P-256" },
    false,
    ["sign"],
  );
  const sig = await subtle.sign(
    { name: "ECDSA", hash: "SHA-256" },
    key,
    new TextEncoder().encode(signingInput),
  );
  return `${signingInput}.${b64url(new Uint8Array(sig))}`;
}
