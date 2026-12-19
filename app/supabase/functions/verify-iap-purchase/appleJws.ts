/**
 * Verification of StoreKit 2 / App Store Server API signed data (JWS).
 *
 * Implements the checks Apple's own `SignedDataVerifier`
 * (app-store-server-library) performs, without network/OCSP:
 *   1. compact JWS with `alg: ES256` and an `x5c` chain of exactly three
 *      certificates [leaf, intermediate, root];
 *   2. the root is byte-identical to a pinned trust anchor (Apple Root CA - G3);
 *   3. intermediate is signed by the root, leaf by the intermediate, and
 *      issuer/subject names chain;
 *   4. the intermediate carries Apple's WWDR marker OID
 *      (1.2.840.113635.100.6.2.1) and the leaf the receipt-signing marker OID
 *      (1.2.840.113635.100.6.11.1);
 *   5. all certificates were valid at the payload's `signedDate`
 *      (Apple uses signedDate when online checks are off);
 *   6. the JWS signature verifies with the leaf's public key.
 *
 * Dependency-free on purpose (WebCrypto + a minimal DER reader) so it runs
 * unchanged on Deno (Supabase Edge Functions) and in the Node/Jest test suite.
 */

export const APPLE_ROOT_CA_G3_SHA256 =
  "63343abfb89a6a03ebb57e9b3f5fa7be7c4f5c756f3017b3a8c488c3653e9179";

// https://www.apple.com/certificateauthority/AppleRootCA-G3.cer (public certificate)
const APPLE_ROOT_CA_G3_B64 =
  "MIICQzCCAcmgAwIBAgIILcX8iNLFS5UwCgYIKoZIzj0EAwMwZzEbMBkGA1UEAwwSQXBwbGUgUm9vdCBDQSAtIEczMSYwJAYDVQQLDB1BcHBsZSBDZXJ0aWZpY2F0aW9uIEF1dGhvcml0eTETMBEGA1UECgwKQXBwbGUgSW5jLjELMAkGA1UEBhMCVVMwHhcNMTQwNDMwMTgxOTA2WhcNMzkwNDMwMTgxOTA2WjBnMRswGQYDVQQDDBJBcHBsZSBSb290IENBIC0gRzMxJjAkBgNVBAsMHUFwcGxlIENlcnRpZmljYXRpb24gQXV0aG9yaXR5MRMwEQYDVQQKDApBcHBsZSBJbmMuMQswCQYDVQQGEwJVUzB2MBAGByqGSM49AgEGBSuBBAAiA2IABJjpLz1AcqTtkyJygRMc3RCV8cWjTnHcFBbZDuWmBSp3ZHtfTjjTuxxEtX/1H7YyYl3J6YRbTzBPEVoA/VhYDKX1DyxNB0cTddqXl5dvMVztK517IDvYuVTZXpmkOlEKMaNCMEAwHQYDVR0OBBYEFLuw3qFYM4iapIqZ3r6966/ayySrMA8GA1UdEwEB/wQFMAMBAf8wDgYDVR0PAQH/BAQDAgEGMAoGCCqGSM49BAMDA2gAMGUCMQCD6cHEFl4aXTQY2e3v9GwOAEZLuN+yRhHFD/3meoyhpmvOwgPUnPWTxnS4at+qIxUCMG1mihDK1A3UT82NQz60imOlM27jbdoXt2QfyFMm+YhidDkLF1vLUagM6BgD56KyKA==";

const OID_WWDR_INTERMEDIATE = "1.2.840.113635.100.6.2.1";
const OID_RECEIPT_SIGNING_LEAF = "1.2.840.113635.100.6.11.1";
const OID_EC_PUBLIC_KEY = "1.2.840.10045.2.1";

const CURVES: Record<string, { name: "P-256" | "P-384"; size: number }> = {
  "1.2.840.10045.3.1.7": { name: "P-256", size: 32 },
  "1.3.132.0.34": { name: "P-384", size: 48 },
};

const SIG_HASHES: Record<string, "SHA-256" | "SHA-384"> = {
  "1.2.840.10045.4.3.2": "SHA-256",
  "1.2.840.10045.4.3.3": "SHA-384",
};

export type AppleJwsErrorCode =
  | "malformed"
  | "unsupported_alg"
  | "untrusted_root"
  | "bad_chain"
  | "missing_marker_oid"
  | "cert_expired"
  | "bad_signature";

export class AppleJwsError extends Error {
  readonly code: AppleJwsErrorCode;
  constructor(code: AppleJwsErrorCode, message?: string) {
    super(message ?? code);
    this.name = "AppleJwsError";
    this.code = code;
  }
}

export interface VerifyAppleJwsOptions {
  /** DER-encoded trust anchors. Defaults to Apple Root CA - G3. */
  trustedRoots?: Uint8Array[];
  /** Fallback validity date when the payload carries no `signedDate`. */
  now?: Date;
}

// ---------------------------------------------------------------------------
// Encoding helpers
// ---------------------------------------------------------------------------

const subtle = (): SubtleCrypto => {
  const s = (globalThis as any).crypto?.subtle as SubtleCrypto | undefined;
  if (!s) throw new Error("WebCrypto (crypto.subtle) is not available");
  return s;
};

const base64ToBytes = (b64: string): Uint8Array => {
  let bin: string;
  try {
    bin = atob(b64);
  } catch {
    throw new AppleJwsError("malformed", "invalid base64");
  }
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
};

const base64UrlToBytes = (s: string): Uint8Array => {
  if (!/^[A-Za-z0-9_-]*$/.test(s)) throw new AppleJwsError("malformed", "invalid base64url");
  const b64 = s.replace(/-/g, "+").replace(/_/g, "/");
  return base64ToBytes(b64 + "=".repeat((4 - (b64.length % 4)) % 4));
};

const decodeJson = (bytes: Uint8Array): any => {
  try {
    return JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    throw new AppleJwsError("malformed", "invalid JSON");
  }
};

/** WebCrypto typing helper (TS 5.9 distinguishes ArrayBuffer-backed views). */
const buf = (u: Uint8Array): BufferSource => u as unknown as BufferSource;

const bytesEqual = (a: Uint8Array, b: Uint8Array) =>
  a.length === b.length && a.every((v, i) => v === b[i]);

export const appleRootCaG3Der = (): Uint8Array => base64ToBytes(APPLE_ROOT_CA_G3_B64);

// ---------------------------------------------------------------------------
// Minimal DER reader (enough for X.509 certificates)
// ---------------------------------------------------------------------------

interface DerNode {
  tag: number;
  /** Complete TLV encoding. */
  raw: Uint8Array;
  /** Content octets. */
  value: Uint8Array;
}

const readDer = (buf: Uint8Array, offset = 0): DerNode => {
  const fail = () => {
    throw new AppleJwsError("malformed", "invalid DER");
  };
  if (offset + 2 > buf.length) fail();
  const tag = buf[offset]!;
  let len = buf[offset + 1]!;
  let header = 2;
  if (len & 0x80) {
    const n = len & 0x7f;
    if (n === 0 || n > 4 || offset + 2 + n > buf.length) fail();
    len = 0;
    for (let i = 0; i < n; i++) len = len * 256 + buf[offset + 2 + i]!;
    header += n;
  }
  const end = offset + header + len;
  if (end > buf.length) fail();
  return {
    tag,
    raw: buf.subarray(offset, end),
    value: buf.subarray(offset + header, end),
  };
};

const derChildren = (node: DerNode): DerNode[] => {
  const out: DerNode[] = [];
  let off = 0;
  while (off < node.value.length) {
    const child = readDer(node.value, off);
    out.push(child);
    off += child.raw.length;
  }
  return out;
};

const decodeOid = (bytes: Uint8Array): string => {
  if (bytes.length === 0) throw new AppleJwsError("malformed", "empty OID");
  const first = bytes[0]!;
  const parts = [Math.floor(first / 40), first % 40];
  let acc = 0;
  for (let i = 1; i < bytes.length; i++) {
    acc = acc * 128 + (bytes[i]! & 0x7f);
    if ((bytes[i]! & 0x80) === 0) {
      parts.push(acc);
      acc = 0;
    }
  }
  return parts.join(".");
};

const decodeTime = (node: DerNode): number => {
  const s = new TextDecoder().decode(node.value);
  let m: RegExpMatchArray | null;
  if (node.tag === 0x17 && (m = s.match(/^(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})Z$/))) {
    const yy = Number(m[1]);
    const year = yy >= 50 ? 1900 + yy : 2000 + yy;
    return Date.UTC(year, Number(m[2]) - 1, Number(m[3]), Number(m[4]), Number(m[5]), Number(m[6]));
  }
  if (node.tag === 0x18 && (m = s.match(/^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})Z$/))) {
    return Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]), Number(m[4]), Number(m[5]), Number(m[6]));
  }
  throw new AppleJwsError("malformed", "unsupported certificate time");
};

interface ParsedCert {
  der: Uint8Array;
  tbs: Uint8Array;
  sigHash: "SHA-256" | "SHA-384";
  signature: Uint8Array; // DER ECDSA-Sig-Value
  issuer: Uint8Array;
  subject: Uint8Array;
  notBefore: number;
  notAfter: number;
  spki: Uint8Array;
  curve: { name: "P-256" | "P-384"; size: number };
  extensionOids: string[];
}

const parseCertificate = (der: Uint8Array): ParsedCert => {
  const cert = readDer(der);
  if (cert.tag !== 0x30 || cert.raw.length !== der.length) {
    throw new AppleJwsError("malformed", "certificate is not a single SEQUENCE");
  }
  const [tbsNode, sigAlgNode, sigNode] = derChildren(cert);
  if (!tbsNode || !sigAlgNode || !sigNode || sigNode.tag !== 0x03) {
    throw new AppleJwsError("malformed", "certificate structure");
  }
  const sigAlgOid = decodeOid(derChildren(sigAlgNode)[0]?.value ?? new Uint8Array());
  const sigHash = SIG_HASHES[sigAlgOid];
  if (!sigHash) throw new AppleJwsError("bad_chain", `unsupported signature algorithm ${sigAlgOid}`);

  const tbs = derChildren(tbsNode);
  let i = 0;
  if (tbs[i]?.tag === 0xa0) i++; // [0] version
  i++; // serialNumber
  i++; // signature AlgorithmIdentifier
  const issuer = tbs[i++];
  const validity = tbs[i++];
  const subject = tbs[i++];
  const spki = tbs[i++];
  if (!issuer || !validity || !subject || !spki) {
    throw new AppleJwsError("malformed", "tbsCertificate structure");
  }
  const [nb, na] = derChildren(validity);
  if (!nb || !na) throw new AppleJwsError("malformed", "validity");

  const [spkiAlg] = derChildren(spki);
  const [keyAlgOid, curveOid] = derChildren(spkiAlg!).map((n) => decodeOid(n.value));
  const curve = curveOid ? CURVES[curveOid] : undefined;
  if (keyAlgOid !== OID_EC_PUBLIC_KEY || !curve) {
    throw new AppleJwsError("bad_chain", "certificate key is not an EC P-256/P-384 key");
  }

  const extensionOids: string[] = [];
  for (; i < tbs.length; i++) {
    if (tbs[i]!.tag !== 0xa3) continue; // [3] extensions
    const [extSeq] = derChildren(tbs[i]!);
    for (const ext of derChildren(extSeq!)) {
      const [oid] = derChildren(ext);
      if (oid) extensionOids.push(decodeOid(oid.value));
    }
  }

  // BIT STRING: first content octet = number of unused bits (0 for signatures)
  return {
    der,
    tbs: tbsNode.raw,
    sigHash,
    signature: sigNode.value.subarray(1),
    issuer: issuer.raw,
    subject: subject.raw,
    notBefore: decodeTime(nb),
    notAfter: decodeTime(na),
    spki: spki.raw,
    curve,
    extensionOids,
  };
};

/** DER ECDSA-Sig-Value (SEQUENCE { r INTEGER, s INTEGER }) -> raw r||s for WebCrypto. */
const ecdsaDerToRaw = (der: Uint8Array, size: number): Uint8Array => {
  const seq = readDer(der);
  const ints = derChildren(seq);
  if (seq.tag !== 0x30 || ints.length !== 2) throw new AppleJwsError("bad_chain", "signature encoding");
  const out = new Uint8Array(size * 2);
  ints.forEach((int, idx) => {
    let v = int.value;
    while (v.length > size && v[0] === 0) v = v.subarray(1);
    if (v.length > size) throw new AppleJwsError("bad_chain", "signature integer too large");
    out.set(v, idx * size + (size - v.length));
  });
  return out;
};

const importKey = (cert: ParsedCert) =>
  subtle().importKey("spki", buf(cert.spki), { name: "ECDSA", namedCurve: cert.curve.name }, false, [
    "verify",
  ]);

const verifyIssuedBy = async (child: ParsedCert, issuer: ParsedCert): Promise<boolean> => {
  if (!bytesEqual(child.issuer, issuer.subject)) return false;
  try {
    const key = await importKey(issuer);
    return await subtle().verify(
      { name: "ECDSA", hash: child.sigHash },
      key,
      buf(ecdsaDerToRaw(child.signature, issuer.curve.size)),
      buf(child.tbs),
    );
  } catch {
    return false;
  }
};

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/** Whether `childDer` was issued (names chain + signature) by `issuerDer`. */
export const verifyCertificateIssuedBy = (childDer: Uint8Array, issuerDer: Uint8Array) =>
  verifyIssuedBy(parseCertificate(childDer), parseCertificate(issuerDer));

/** Extension OIDs of a DER certificate. */
export const certificateExtensionOids = (der: Uint8Array) => parseCertificate(der).extensionOids;

/**
 * Verifies an Apple-signed JWS (e.g. `Transaction.jwsRepresentation`) and
 * returns its decoded payload. Throws `AppleJwsError` on any failure.
 */
export async function verifyAppleSignedPayload<T = Record<string, unknown>>(
  jws: string,
  options: VerifyAppleJwsOptions = {},
): Promise<T> {
  if (typeof jws !== "string") throw new AppleJwsError("malformed", "JWS must be a string");
  const parts = jws.split(".");
  if (parts.length !== 3 || parts.some((p) => p.length === 0)) {
    throw new AppleJwsError("malformed", "not a compact JWS");
  }
  const [headerB64, payloadB64, sigB64] = parts as [string, string, string];
  const header = decodeJson(base64UrlToBytes(headerB64));
  const payload = decodeJson(base64UrlToBytes(payloadB64));

  if (header?.alg !== "ES256") throw new AppleJwsError("unsupported_alg", String(header?.alg));
  if (!Array.isArray(header.x5c) || header.x5c.length !== 3) {
    throw new AppleJwsError("malformed", "x5c must contain exactly three certificates");
  }

  let ders: Uint8Array[];
  try {
    ders = header.x5c.map((c: unknown) => base64ToBytes(String(c)));
  } catch {
    throw new AppleJwsError("malformed", "x5c is not base64");
  }

  const trustedRoots = options.trustedRoots ?? [appleRootCaG3Der()];
  if (!trustedRoots.some((r) => bytesEqual(r, ders[2]!))) {
    throw new AppleJwsError("untrusted_root");
  }

  const [leaf, intermediate, root] = ders.map(parseCertificate) as [ParsedCert, ParsedCert, ParsedCert];

  if (!(await verifyIssuedBy(intermediate, root)) || !(await verifyIssuedBy(leaf, intermediate))) {
    throw new AppleJwsError("bad_chain");
  }
  if (!intermediate.extensionOids.includes(OID_WWDR_INTERMEDIATE)) {
    throw new AppleJwsError("missing_marker_oid", "intermediate");
  }
  if (!leaf.extensionOids.includes(OID_RECEIPT_SIGNING_LEAF)) {
    throw new AppleJwsError("missing_marker_oid", "leaf");
  }

  const signedDate = Number(payload?.signedDate);
  const effective = Number.isFinite(signedDate) && signedDate > 0
    ? signedDate
    : (options.now ?? new Date()).getTime();
  for (const c of [leaf, intermediate, root]) {
    if (effective < c.notBefore || effective > c.notAfter) {
      throw new AppleJwsError("cert_expired");
    }
  }

  let valid = false;
  try {
    const sig = base64UrlToBytes(sigB64);
    valid =
      sig.length === 64 &&
      (await subtle().verify(
        { name: "ECDSA", hash: "SHA-256" },
        await importKey(leaf),
        buf(sig),
        new TextEncoder().encode(`${headerB64}.${payloadB64}`),
      ));
  } catch {
    valid = false;
  }
  if (!valid) throw new AppleJwsError("bad_signature");

  return payload as T;
}
