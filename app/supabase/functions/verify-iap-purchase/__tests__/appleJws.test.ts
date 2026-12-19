/**
 * @jest-environment node
 */
import {
  APPLE_ROOT_CA_G3_SHA256,
  AppleJwsError,
  appleRootCaG3Der,
  certificateExtensionOids,
  verifyAppleSignedPayload,
  verifyCertificateIssuedBy,
} from "../appleJws.ts";
import { APPLE_WWDR_G6, TEST_CERTS } from "./fixtures/testChain";
import { derOf, signTestJws } from "./helpers/signJws";
import { createHash } from "crypto";

const trustedRoots = [derOf("root")];
const payload = {
  transactionId: "2000000000000001",
  bundleId: "com.stangelispass.app",
  signedDate: Date.parse("2027-01-01T00:00:00Z"),
};

const expectCode = async (promise: Promise<unknown>, code: string) => {
  await expect(promise).rejects.toBeInstanceOf(AppleJwsError);
  await expect(promise).rejects.toMatchObject({ code });
};

describe("verifyAppleSignedPayload", () => {
  it("returns the payload of a correctly signed transaction", async () => {
    const jws = await signTestJws(payload);
    await expect(verifyAppleSignedPayload(jws, { trustedRoots })).resolves.toEqual(payload);
  });

  it("pins Apple Root CA - G3 by default", async () => {
    const fp = createHash("sha256").update(appleRootCaG3Der()).digest("hex");
    expect(fp).toBe(APPLE_ROOT_CA_G3_SHA256);
    // The test chain is not Apple's, so the default trust store must refuse it.
    await expectCode(verifyAppleSignedPayload(await signTestJws(payload)), "untrusted_root");
  });

  it("parses Apple's real certificates: WWDR G6 is issued by Root CA - G3", async () => {
    const g6 = new Uint8Array(Buffer.from(APPLE_WWDR_G6, "base64"));
    await expect(verifyCertificateIssuedBy(g6, appleRootCaG3Der())).resolves.toBe(true);
    await expect(verifyCertificateIssuedBy(g6, derOf("root"))).resolves.toBe(false);
    expect(certificateExtensionOids(g6)).toContain("1.2.840.113635.100.6.2.1");
  });

  it("rejects a chain that ends in an untrusted root", async () => {
    const jws = await signTestJws(payload, {
      x5c: [TEST_CERTS.leaf, TEST_CERTS.intermediate, TEST_CERTS.rogueRoot],
    });
    await expectCode(verifyAppleSignedPayload(jws, { trustedRoots }), "untrusted_root");
  });

  it("rejects an intermediate that was not signed by the trusted root", async () => {
    const jws = await signTestJws(payload, {
      x5c: [TEST_CERTS.leaf, TEST_CERTS.rogueIntermediate, TEST_CERTS.root],
    });
    await expectCode(verifyAppleSignedPayload(jws, { trustedRoots }), "bad_chain");
  });

  it("rejects a leaf without Apple's receipt-signing marker OID", async () => {
    const jws = await signTestJws(payload, {
      key: "leafWithoutMarker",
      x5c: [TEST_CERTS.leafWithoutMarker, TEST_CERTS.intermediate, TEST_CERTS.root],
    });
    await expectCode(verifyAppleSignedPayload(jws, { trustedRoots }), "missing_marker_oid");
  });

  it("rejects an intermediate used as the leaf (marker OIDs swapped)", async () => {
    const jws = await signTestJws(payload, {
      x5c: [TEST_CERTS.intermediate, TEST_CERTS.root, TEST_CERTS.root],
    });
    await expect(verifyAppleSignedPayload(jws, { trustedRoots })).rejects.toBeInstanceOf(
      AppleJwsError,
    );
  });

  it("rejects a payload signed by a different key than the leaf certificate", async () => {
    const jws = await signTestJws(payload, { key: "leafWithoutMarker" });
    await expectCode(verifyAppleSignedPayload(jws, { trustedRoots }), "bad_signature");
  });

  it("rejects a tampered payload", async () => {
    const jws = await signTestJws(payload);
    const [h, , s] = jws.split(".");
    const forged = Buffer.from(JSON.stringify({ ...payload, transactionId: "999" }))
      .toString("base64url");
    await expectCode(verifyAppleSignedPayload(`${h}.${forged}.${s}`, { trustedRoots }), "bad_signature");
  });

  it("rejects certificates that were not valid at the signing date", async () => {
    const jws = await signTestJws({ ...payload, signedDate: Date.parse("2001-01-01T00:00:00Z") });
    await expectCode(verifyAppleSignedPayload(jws, { trustedRoots }), "cert_expired");
  });

  it("rejects algorithms other than ES256", async () => {
    const jws = await signTestJws(payload, { alg: "HS256" });
    await expectCode(verifyAppleSignedPayload(jws, { trustedRoots }), "unsupported_alg");
  });

  it("rejects malformed input", async () => {
    await expectCode(verifyAppleSignedPayload("not-a-jws", { trustedRoots }), "malformed");
    await expectCode(verifyAppleSignedPayload("a.b.c", { trustedRoots }), "malformed");
    const jws = await signTestJws(payload, { x5c: [TEST_CERTS.leaf] });
    await expectCode(verifyAppleSignedPayload(jws, { trustedRoots }), "malformed");
  });
});
