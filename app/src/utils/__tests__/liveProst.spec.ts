import {
  PROST_COOLDOWN_MS,
  PROST_MAX_AGE_MS,
  addProstSender,
  formatProstBannerText,
  getCooldownRemainingMs,
  parseProstPayload,
  sanitizeSenderName,
  shouldAcceptProst,
} from "@/utils/liveProst";

describe("utils/liveProst", () => {
  const now = 1_700_000_000_000;

  describe("sanitizeSenderName", () => {
    it("trims whitespace, falls back to Someone, and caps long names", () => {
      expect(sanitizeSenderName("  Anna   M. ")).toBe("Anna M.");
      expect(sanitizeSenderName("   ")).toBe("Someone");
      expect(sanitizeSenderName(null)).toBe("Someone");
      const long = "A".repeat(50);
      expect(Array.from(sanitizeSenderName(long)).length).toBe(40);
      expect(sanitizeSenderName(long).endsWith("…")).toBe(true);
    });
  });

  describe("parseProstPayload", () => {
    it("accepts a valid recent payload", () => {
      expect(
        parseProstPayload(
          { senderId: "u1", senderName: "Anna", sentAt: now - 1000 },
          now,
        ),
      ).toEqual({
        senderId: "u1",
        senderName: "Anna",
        sentAt: now - 1000,
      });
    });

    it("rejects malformed or stale payloads", () => {
      expect(parseProstPayload(null, now)).toBeNull();
      expect(
        parseProstPayload({ senderId: "", senderName: "Anna", sentAt: now }, now),
      ).toBeNull();
      expect(
        parseProstPayload(
          {
            senderId: "u1",
            senderName: "Anna",
            sentAt: now - PROST_MAX_AGE_MS - 1,
          },
          now,
        ),
      ).toBeNull();
      expect(
        parseProstPayload(
          { senderId: "u1", senderName: "Anna", sentAt: Number.NaN },
          now,
        ),
      ).toBeNull();
    });
  });

  describe("shouldAcceptProst", () => {
    const payload = { senderId: "u2", senderName: "Bob", sentAt: now };

    it("accepts other unblocked users and ignores self or blocked users", () => {
      expect(
        shouldAcceptProst(payload, { selfId: "u1", blockedUserIds: [] }),
      ).toBe(true);
      expect(
        shouldAcceptProst(payload, { selfId: "u2", blockedUserIds: [] }),
      ).toBe(false);
      expect(
        shouldAcceptProst(payload, { selfId: "u1", blockedUserIds: ["u2"] }),
      ).toBe(false);
    });
  });

  describe("addProstSender & formatProstBannerText", () => {
    it("deduplicates senders and coalesces 1, 2, or 3+ senders", () => {
      expect(formatProstBannerText([])).toBe("");
      let senders = addProstSender([], { id: "u1", name: "Anna" });
      expect(formatProstBannerText(senders)).toBe("Anna raised a glass — Prost!");

      // Duplicate sender updates name without duplicating entry
      senders = addProstSender(senders, { id: "u1", name: "Anna" });
      expect(senders).toHaveLength(1);

      senders = addProstSender(senders, { id: "u2", name: "Bob" });
      expect(formatProstBannerText(senders)).toBe(
        "Anna & Bob raised a glass — Prost!",
      );

      senders = addProstSender(senders, { id: "u3", name: "Cleo" });
      expect(formatProstBannerText(senders)).toBe("Anna + 2 others — Prost!");
    });

    it("supports custom toastWord and toastVerb for JGA templates and drink modes", () => {
      const brideOpts = {
        toastWord: "To the Bride!",
        toastVerb: "clinked glasses",
      };
      expect(
        formatProstBannerText([{ id: "u1", name: "Lea" }], brideOpts),
      ).toBe("Lea clinked glasses — To the Bride!");
      expect(
        formatProstBannerText(
          [
            { id: "u1", name: "Lea" },
            { id: "u2", name: "Mia" },
          ],
          brideOpts,
        ),
      ).toBe("Lea & Mia clinked glasses — To the Bride!");
      expect(
        formatProstBannerText(
          [
            { id: "u1", name: "Lea" },
            { id: "u2", name: "Mia" },
            { id: "u3", name: "Nora" },
          ],
          brideOpts,
        ),
      ).toBe("Lea + 2 others — To the Bride!");

      expect(
        formatProstBannerText([{ id: "u1", name: "Sam" }], {
          toastWord: "To the Couple!",
        }),
      ).toBe("Sam raised a glass — To the Couple!");
    });
  });

  describe("getCooldownRemainingMs", () => {
    it("computes remaining cooldown bounded at 0", () => {
      expect(getCooldownRemainingMs(null, now)).toBe(0);
      expect(getCooldownRemainingMs(now - 5_000, now)).toBe(
        PROST_COOLDOWN_MS - 5_000,
      );
      expect(getCooldownRemainingMs(now - PROST_COOLDOWN_MS - 10, now)).toBe(0);
    });
  });
});
