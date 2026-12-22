import { audioService } from "@/services/audio";
import { getPricingTypeForStart } from "@/services/eventPasses";

jest.mock("@/services/client", () => ({ supabase: {} }));

describe("audioService mute state", () => {
  afterEach(() => audioService.setMuted(false));

  it("exposes what was set and keeps a muted app silent", async () => {
    const player = { play: jest.fn(), seekTo: jest.fn() };
    (audioService as any).player = player;
    expect(audioService.getMuted()).toBe(false);
    audioService.setMuted(true);
    expect(audioService.getMuted()).toBe(true);
    await audioService.playPsst();
    expect(player.play).not.toHaveBeenCalled();
    audioService.setMuted(false);
    await audioService.playPsst();
    expect(player.play).toHaveBeenCalledTimes(1);
  });
});

describe("getPricingTypeForStart", () => {
  afterEach(() => jest.useRealTimers());

  it.each([
    ["2026-12-17T12:00:00", "day"], // Thursday
    ["2026-12-18T12:00:00", "weekend"], // Friday
    ["2026-12-20T12:00:00", "weekend"], // Sunday
    ["2026-12-21T12:00:00", "day"], // Monday
  ])("uses today's date (%s -> %s)", (now, expected) => {
    jest.useFakeTimers({ now: new Date(now) });
    expect(getPricingTypeForStart()).toBe(expected);
  });
});
