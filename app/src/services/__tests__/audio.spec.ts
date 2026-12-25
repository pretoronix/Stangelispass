describe("services/audio", () => {
  beforeEach(() => {
    jest.resetModules();
    jest.clearAllMocks();
  });

  test("preloads bundled local psst.m4a on startup", () => {
    const expoAudio = require("expo-audio");
    require("@/services/audio");

    expect(expoAudio.createAudioPlayer).toHaveBeenCalledTimes(1);
    const arg = expoAudio.createAudioPlayer.mock.calls[0][0];
    // Never a remote http(s) URL.
    expect(typeof arg?.uri === "string" && /^https?:/.test(arg.uri)).toBe(false);
  });

  test("loadSound reports errors when player creation fails", async () => {
    const expoAudio = require("expo-audio");
    const { reportError } = require("@/utils/logger");

    expoAudio.createAudioPlayer.mockImplementationOnce(() => {
      throw new Error("boom");
    });

    const { audioService } = require("@/services/audio");
    await audioService.loadSound();

    expect(reportError).toHaveBeenCalled();
  });

  test("keeps the sound setting across a restart", async () => {
    let storage = require("@react-native-async-storage/async-storage");
    storage = storage.default ?? storage;
    require("@/services/audio").audioService.setMuted(true);
    expect(storage.setItem).toHaveBeenCalledWith("psst_sound_muted", "true");

    jest.resetModules();
    let restarted = require("@react-native-async-storage/async-storage");
    restarted = restarted.default ?? restarted;
    restarted.getItem.mockResolvedValueOnce("true");
    const { audioService } = require("@/services/audio");
    await audioService.ready;
    expect(audioService.getMuted()).toBe(true);
  });

  test("playPsst skips sound when muted but still triggers haptic punch", async () => {
    const expoAudio = require("expo-audio");
    const Haptics = require("expo-haptics");
    const { audioService } = require("@/services/audio");

    audioService.setMuted(true);
    await audioService.playPsst();

    expect(Haptics.impactAsync).toHaveBeenCalled();
    const player = expoAudio.createAudioPlayer.mock.results[0].value;
    expect(player.play).not.toHaveBeenCalled();
  });

  test("playPsst seeks to 0, plays sound, and triggers haptic punch when unmuted", async () => {
    const expoAudio = require("expo-audio");
    const Haptics = require("expo-haptics");
    const { audioService } = require("@/services/audio");

    audioService.setMuted(false);
    await audioService.playPsst();

    expect(Haptics.impactAsync).toHaveBeenCalled();
    const player = expoAudio.createAudioPlayer.mock.results[0].value;
    expect(player.seekTo).toHaveBeenCalledWith(0);
    expect(player.play).toHaveBeenCalled();
  });

  test("playPsst reloads on play failure", async () => {
    const expoAudio = require("expo-audio");

    expoAudio.createAudioPlayer
      .mockImplementationOnce(() => ({
        play: jest.fn(() => {
          throw new Error("fail");
        }),
        seekTo: jest.fn(),
        release: jest.fn(),
      }))
      .mockImplementationOnce(() => ({
        play: jest.fn(),
        seekTo: jest.fn(),
        release: jest.fn(),
      }));

    const { audioService } = require("@/services/audio");
    audioService.setMuted(false);
    await audioService.playPsst();

    expect(expoAudio.createAudioPlayer).toHaveBeenCalledTimes(2);
    const recovered = expoAudio.createAudioPlayer.mock.results[1].value;
    expect(recovered.seekTo).toHaveBeenCalledWith(0);
    expect(recovered.play).toHaveBeenCalled();
  });

  test("playPsst catches async seekTo rejections and reports retry failure without throwing", async () => {
    const expoAudio = require("expo-audio");
    const { reportError } = require("@/utils/logger");

    expoAudio.createAudioPlayer
      .mockImplementationOnce(() => ({
        play: jest.fn(),
        seekTo: jest.fn(() => Promise.reject(new Error("seek rejected"))),
        release: jest.fn(),
      }))
      .mockImplementationOnce(() => ({
        play: jest.fn(() => {
          throw new Error("retry play failed");
        }),
        seekTo: jest.fn(() => Promise.resolve()),
        release: jest.fn(),
      }));

    const { audioService } = require("@/services/audio");
    audioService.setMuted(false);
    await expect(audioService.playPsst()).resolves.toBeUndefined();
    expect(expoAudio.createAudioPlayer).toHaveBeenCalledTimes(2);
    expect(reportError).toHaveBeenCalledWith(
      expect.any(Error),
      expect.objectContaining({ scope: "audio", action: "play_psst" }),
    );
  });

  test("playClink triggers double haptic when muted without playing audio", async () => {
    const expoAudio = require("expo-audio");
    const Haptics = require("expo-haptics");
    const { audioService } = require("@/services/audio");

    audioService.setMuted(true);
    await audioService.playClink();

    expect(Haptics.impactAsync).toHaveBeenCalledTimes(2);
    // Clink player is never lazily created while muted.
    expect(expoAudio.createAudioPlayer).toHaveBeenCalledTimes(1);
  });

  test("playClink lazily loads clink.m4a, seeks to 0, and plays when unmuted", async () => {
    const expoAudio = require("expo-audio");
    const Haptics = require("expo-haptics");
    const { audioService } = require("@/services/audio");

    audioService.setMuted(false);
    await audioService.playClink();

    expect(Haptics.impactAsync).toHaveBeenCalledTimes(2);
    expect(expoAudio.createAudioPlayer).toHaveBeenCalledTimes(2);
    const clinkPlayer = expoAudio.createAudioPlayer.mock.results[1].value;
    expect(clinkPlayer.seekTo).toHaveBeenCalledWith(0);
    expect(clinkPlayer.play).toHaveBeenCalledTimes(1);
  });

  test("playClink reloads on failure and reports error if retry fails", async () => {
    const expoAudio = require("expo-audio");
    const { reportError } = require("@/utils/logger");

    expoAudio.createAudioPlayer
      .mockImplementationOnce(() => ({
        play: jest.fn(),
        seekTo: jest.fn(),
        release: jest.fn(),
      }))
      .mockImplementationOnce(() => ({
        play: jest.fn(() => {
          throw new Error("clink fail");
        }),
        seekTo: jest.fn(),
        release: jest.fn(),
      }))
      .mockImplementationOnce(() => ({
        play: jest.fn(() => {
          throw new Error("clink retry fail");
        }),
        seekTo: jest.fn(),
        release: jest.fn(),
      }));

    const { audioService } = require("@/services/audio");
    audioService.setMuted(false);
    await expect(audioService.playClink()).resolves.toBeUndefined();
    expect(reportError).toHaveBeenCalledWith(
      expect.any(Error),
      expect.objectContaining({ scope: "audio", action: "play_clink" }),
    );
  });
});
