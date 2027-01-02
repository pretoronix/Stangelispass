import { existsSync, readFileSync } from "fs";
import path from "path";
import {
  buildInviteLink,
  isInviteUrl,
  parseInviteLink,
} from "@/utils/inviteLink";
import { parseScanPayload } from "@/utils/scanPayload";

const ROUND = "22222222-2222-4222-8222-22222222abcd";
const PAGE = "https://legal-nu-fawn.vercel.app/join";

describe("invite link", () => {
  it("keeps the round behind the #, which browsers do not send", () => {
    expect(buildInviteLink(ROUND)).toBe(`${PAGE}#${ROUND}`);
  });

  it.each([
    ["as built", buildInviteLink(ROUND)],
    ["with spaces around it", ` ${PAGE}#${ROUND}\n`],
    ["with parameters added by a messenger", `${PAGE}?utm=x#${ROUND}`],
    ["with a slash at the end of the address", `${PAGE}/#${ROUND}`],
  ])("is read %s", (_case, link) => {
    expect(parseInviteLink(link)).toEqual({ eventId: ROUND });
    expect(parseScanPayload(link)).toEqual({
      type: "join_event",
      eventId: ROUND,
    });
  });

  it.each([
    ["another website", `https://example.com/join#${ROUND}`],
    ["a similar website", `${PAGE.replace("/join", ".example.com/join")}#${ROUND}`],
    ["no secure connection", `http://legal-nu-fawn.vercel.app/join#${ROUND}`],
    ["another page", `https://legal-nu-fawn.vercel.app/support#${ROUND}`],
    ["no round", PAGE],
    ["a damaged round", `${PAGE}#${ROUND.slice(0, 20)}`],
    ["the placeholder round", `${PAGE}#local`],
    ["nothing", ""],
  ])("is not one: %s", (_case, link) => {
    expect(parseInviteLink(link)).toBeNull();
    expect(parseScanPayload(link)).toEqual({ type: "unknown" });
  });

  it("recognizes its page also when the round is missing", () => {
    expect(isInviteUrl(PAGE)).toBe(true);
    expect(isInviteUrl(`${PAGE}#x`)).toBe(true);
    expect(isInviteUrl("stangelispass://settings")).toBe(false);
  });
});

// iOS opens the app only if all of these belong together.
describe("the website and the app", () => {
  const root = path.resolve(__dirname, "../../..");
  const read = (file: string) => readFileSync(path.join(root, file), "utf8");
  const site = "../web/legal";
  const association = "/.well-known/apple-app-site-association";
  const { ios } = JSON.parse(read("app.json")).expo;
  const { ascAppId, appleTeamId } = JSON.parse(read("eas.json")).submit
    .production.ios;

  it("name each other", () => {
    expect(ios.associatedDomains).toEqual([
      `applinks:${new URL(PAGE).hostname}`,
    ]);
    expect(JSON.parse(read(`${site}/public${association}`))).toEqual({
      applinks: {
        details: [
          {
            appIDs: [`${appleTeamId}.${ios.bundleIdentifier}`],
            components: [{ "/": "/join" }],
          },
        ],
      },
    });
  });

  it("serves that file as JSON", () => {
    const { headers } = JSON.parse(read(`${site}/vercel.json`));
    expect(headers).toContainEqual({
      source: association,
      headers: [{ key: "Content-Type", value: "application/json" }],
    });
  });

  it("offers the app in the store to everybody else, without scripts", () => {
    expect(existsSync(path.join(root, site, "public/join.html"))).toBe(true);
    const page = read(`${site}/public/join.html`);
    expect(page).toContain(`https://apps.apple.com/app/id${ascAppId}`);
    expect(page).not.toMatch(/<script|javascript:/i);
  });
});
