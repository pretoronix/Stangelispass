import { Platform } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Haptics from "expo-haptics";
import { reportError } from "@/utils/logger";

// Local bundled sounds (no external CDN dependency).
const PSST_SOUND_SOURCE: number = require("../../assets/audio/psst.m4a");
const CLINK_SOUND_SOURCE: number = require("../../assets/audio/clink.m4a");

const MUTED_KEY = "psst_sound_muted";

type AudioPlayerLike = {
  play?: () => void;
  pause?: () => void;
  seekTo?: (seconds: number) => void;
  replace?: (source: any) => void;
  release?: () => void;
};

class AudioService {
  private player: AudioPlayerLike | null = null;
  private clinkPlayer: AudioPlayerLike | null = null;
  private isMuted: boolean = false;
  private mutedChanged = false;
  /** Resolves once the saved setting is in place. */
  readonly ready: Promise<void>;

  constructor() {
    this.ready = this.loadMuted();
    // Initial setup (skip on web to avoid Audio API errors)
    if (Platform.OS !== "web") {
      this.loadSound();
    }
  }

  private async loadMuted() {
    try {
      const saved = await AsyncStorage.getItem(MUTED_KEY);
      // A change made while loading wins.
      if (saved !== null && !this.mutedChanged) this.isMuted = saved === "true";
    } catch {
      // Keep the default: sound on.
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
    await this.ready;
    if (this.isMuted || !this.player) return;

    try {
      if (this.player.seekTo) {
        await Promise.resolve(this.player.seekTo(0));
      }
      if (this.player.play) {
        this.player.play();
      }
    } catch {
      // If sound was unloaded or failed, try reloading once
      try {
        await this.loadSound();
        if (this.player?.seekTo) {
          await Promise.resolve(this.player.seekTo(0));
        }
        this.player?.play?.();
      } catch (retryError) {
        reportError(new Error("Failed to replay sound"), {
          scope: "audio",
          action: "play_psst",
          metadata: {
            cause:
              retryError instanceof Error
                ? retryError.message
                : String(retryError),
          },
        });
      }
    }
  }

  private async triggerClinkHaptic() {
    try {
      await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      await new Promise((resolve) => setTimeout(resolve, 75));
      await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    } catch {
      // Haptics may be unavailable on simulators/unsupported hardware.
    }
  }

  private async loadClinkSound(
    source: number | { uri: string } | null = CLINK_SOUND_SOURCE,
  ) {
    if (Platform.OS === "web" || source === null) return;
    try {
      const { createAudioPlayer } = require("expo-audio") as any;
      if (this.clinkPlayer?.release) {
        this.clinkPlayer.release();
      }
      this.clinkPlayer = createAudioPlayer(source);
    } catch (e) {
      const err = e instanceof Error ? e : new Error(String(e));
      reportError(new Error("Failed to load clink sound"), {
        scope: "audio",
        action: "load_clink",
        metadata: { cause: err.message },
      });
    }
  }

  async playClink() {
    if (Platform.OS === "web") return;
    // Double-tap clink haptic fires even if sound is muted for silent bar nights.
    await this.triggerClinkHaptic();
    await this.ready;
    if (this.isMuted) return;

    if (!this.clinkPlayer) {
      await this.loadClinkSound();
    }
    if (!this.clinkPlayer) return;

    try {
      if (this.clinkPlayer.seekTo) {
        await Promise.resolve(this.clinkPlayer.seekTo(0));
      }
      this.clinkPlayer.play?.();
    } catch {
      try {
        await this.loadClinkSound();
        if (this.clinkPlayer?.seekTo) {
          await Promise.resolve(this.clinkPlayer.seekTo(0));
        }
        this.clinkPlayer?.play?.();
      } catch (retryError) {
        reportError(new Error("Failed to replay clink sound"), {
          scope: "audio",
          action: "play_clink",
          metadata: {
            cause:
              retryError instanceof Error
                ? retryError.message
                : String(retryError),
          },
        });
      }
    }
  }

  setMuted(muted: boolean) {
    this.isMuted = muted;
    this.mutedChanged = true;
    AsyncStorage.setItem(MUTED_KEY, String(muted)).catch((e) =>
      reportError(new Error("Failed to save sound setting"), {
        scope: "audio",
        action: "save_muted",
        metadata: { cause: e instanceof Error ? e.message : String(e) },
      }),
    );
  }

  getMuted() {
    return this.isMuted;
  }
}

export const audioService = new AudioService();
