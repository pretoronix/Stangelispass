const load = (extra: object) => {
  let mod: typeof import("@/utils/links");
  jest.isolateModules(() => {
    jest.doMock("expo-constants", () => ({ expoConfig: { extra } }));
    // babel-preset-expo reads EXPO_PUBLIC_* from `expo/virtual/env`, which
    // jest.config.js maps to the shared expo mock (it has no `env`).
    require("expo").env = {};
    jest.doMock("expo-linking", () => ({
      createURL: (path: string) => `stangelispass://${path}`,
    }));
    mod = require("@/utils/links");
  });
  return mod!.getLeaderboardLinks("e1");
};

describe("getLeaderboardLinks", () => {
  it("builds an app link and a web link without a double slash", () => {
    expect(load({ webUrl: "https://web.test/" })).toEqual({
      nativeUrl: "stangelispass://leaderboard/e1",
      webUrl: "https://web.test/leaderboard/e1",
    });
  });

  it("falls back to the app link without a web address", () => {
    expect(load({}).webUrl).toBe("stangelispass://leaderboard/e1");
  });

  it("encodes eventId path segments safely", () => {
    let mod: typeof import("@/utils/links");
    jest.isolateModules(() => {
      jest.doMock("expo-constants", () => ({
        expoConfig: { extra: { webUrl: "https://web.test" } },
      }));
      require("expo").env = {};
      jest.doMock("expo-linking", () => ({
        createURL: (path: string) => `stangelispass://${path}`,
      }));
      mod = require("@/utils/links");
    });
    expect(mod!.getLeaderboardLinks("a/b?c=1#x")).toEqual({
      nativeUrl: "stangelispass://leaderboard/a%2Fb%3Fc%3D1%23x",
      webUrl: "https://web.test/leaderboard/a%2Fb%3Fc%3D1%23x",
    });
  });
});
