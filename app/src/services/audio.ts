import { Platform } from "react-native";
import * as Haptics from "expo-haptics";
import { reportError } from "@/utils/logger";

// Local bundled bottle-opening sound (no external CDN dependency).
const PSST_SOUND_SOURCE: number = require("../../assets/audio/psst.m4a");

type AudioPlayerLike = {
  play?: () => void;
  pause?: () => void;
  seekTo?: (seconds: number) => void;
  replace?: (source: any) => void;
  release?: () => void;
};

class AudioService {
  private player: AudioPlayerLike | null = null;
  private isMuted: boolean = false;

  constructor() {
    // Initial setup (skip on web to avoid Audio API errors)
    if (Platform.OS !== "web") {
      this.loadSound();
    }
  }

  async loadSound(source: number | { uri: string } | null = PSST_SOUND_SOURCE) {
    if (Platform.OS === "web" || source === null) return;
    try {
      // Lazy require so lint/typecheck don't fail before deps are installed.

      const { createAudioPlayer } = require("expo-audio") as any;
      if (this.player?.release) {
        this.player.release();
      }
      this.player = createAudioPlayer(source);
    } catch (e) {
      const err = e instanceof Error ? e : new Error(String(e));
      reportError(new Error("Failed to load sound"), {
        scope: "audio",
        action: "load_sound",
        metadata: { cause: err.message },
      });
    }
  }

  private async triggerBeerHaptic() {
    try {
      await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    } catch {
      // Haptics may be unavailable on simulators/unsupported hardware.
    }
  }

  async playPsst() {
    if (Platform.OS === "web") return;
    // Tactile punch fires even if sound is muted for silent bar nights.
    await this.triggerBeerHaptic();
    if (this.isMuted || !this.player) return;

    try {
      if (this.player.seekTo) {
        this.player.seekTo(0);
      }
      if (this.player.play) {
        this.player.play();
      }
    } catch (e) {
      // If sound was unloaded or failed, try reloading once
      await this.loadSound();
      if (this.player?.seekTo) {
        this.player.seekTo(0);
      }
      this.player?.play?.();
    }
  }

  setMuted(muted: boolean) {
    this.isMuted = muted;
  }

  getMuted() {
    return this.isMuted;
  }
}

export const audioService = new AudioService();
