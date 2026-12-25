import React from "react";
import { Text, Pressable } from "react-native";
import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { ProstProvider, useProst } from "@/providers/ProstProvider";
import { PROST_BANNER_DURATION_MS, PROST_COOLDOWN_MS } from "@/utils/liveProst";

let mockApp: any;
let mockBlocked: any[] = [];
const mockPlayClink = jest.fn().mockResolvedValue(undefined);
let broadcastHandler: ((msg: any) => void) | null = null;
const mockSend = jest.fn().mockResolvedValue("ok");
const mockChannel: any = {
  on: jest.fn((_type: string, _filter: any, cb: (msg: any) => void) => {
    broadcastHandler = cb;
    return mockChannel;
  }),
  subscribe: jest.fn(() => mockChannel),
  send: mockSend,
};
const mockRemoveChannel = jest.fn();

jest.mock("@/services/client", () => ({
  isSupabaseConfigured: true,
  supabase: {
    channel: jest.fn(() => mockChannel),
    removeChannel: (...args: any[]) => mockRemoveChannel(...args),
  },
}));
jest.mock("@/services/audio", () => ({
  audioService: {
    playClink: () => mockPlayClink(),
  },
}));
jest.mock("@/providers/AppProvider", () => ({
  useApp: () => mockApp,
}));
jest.mock("@/hooks/useModeration", () => ({
  useBlockedUsers: () => ({ data: mockBlocked }),
}));

function Consumer() {
  const {
    bannerText,
    canProstBack,
    canSendProst,
    isProstAvailable,
    cooldownSeconds,
    sendProst,
    dismissBanner,
  } = useProst();
  return (
    <>
      <Text testID="banner">{bannerText ?? ""}</Text>
      <Text testID="available">{String(isProstAvailable)}</Text>
      <Text testID="canSend">{String(canSendProst)}</Text>
      <Text testID="canBack">{String(canProstBack)}</Text>
      <Text testID="cooldown">{String(cooldownSeconds)}</Text>
      <Pressable testID="send" onPress={sendProst} />
      <Pressable testID="dismiss" onPress={dismissBanner} />
    </>
  );
}

beforeEach(() => {
  jest.useFakeTimers();
  jest.clearAllMocks();
  broadcastHandler = null;
  mockBlocked = [];
  mockApp = {
    activeEvent: { id: "e1", name: "Round" },
    currentUser: { id: "u1", name: "Alice" },
  };
});

afterEach(() => {
  jest.useRealTimers();
});

describe("ProstProvider", () => {
  it("subscribes to the round broadcast channel and cleans up on unmount", async () => {
    const view = await render(
      <ProstProvider>
        <Consumer />
      </ProstProvider>,
    );
    expect(screen.getByTestId("available").props.children).toBe("true");
    expect(mockChannel.subscribe).toHaveBeenCalledTimes(1);
    await view.unmount();
    expect(mockRemoveChannel).toHaveBeenCalledWith(mockChannel);
  });

  it("is unavailable on offline local rounds", async () => {
    mockApp.activeEvent = { id: "local", name: "Offline" };
    await render(
      <ProstProvider>
        <Consumer />
      </ProstProvider>,
    );
    expect(screen.getByTestId("available").props.children).toBe("false");
    expect(mockChannel.subscribe).not.toHaveBeenCalled();
  });

  it("sends a broadcast, plays clink, enforces 15s cooldown, and auto-dismisses", async () => {
    await render(
      <ProstProvider>
        <Consumer />
      </ProstProvider>,
    );

    await fireEvent.press(screen.getByTestId("send"));
    expect(screen.getByTestId("banner").props.children).toBe(
      "Alice raised a glass — Prost!",
    );
    expect(screen.getByTestId("canBack").props.children).toBe("false");
    expect(screen.getByTestId("canSend").props.children).toBe("false");
    expect(mockPlayClink).toHaveBeenCalledTimes(1);
    expect(mockSend).toHaveBeenCalledWith(
      expect.objectContaining({
        type: "broadcast",
        event: "prost",
        payload: expect.objectContaining({
          senderId: "u1",
          senderName: "Alice",
        }),
      }),
    );

    // Second tap during cooldown is ignored
    await fireEvent.press(screen.getByTestId("send"));
    expect(mockSend).toHaveBeenCalledTimes(1);

    // Banner auto-dismisses after duration
    await act(async () => {
      jest.advanceTimersByTime(PROST_BANNER_DURATION_MS + 10);
    });
    expect(screen.getByTestId("banner").props.children).toBe("");

    // Cooldown clears after 15s
    await act(async () => {
      jest.advanceTimersByTime(PROST_COOLDOWN_MS);
    });
    expect(screen.getByTestId("canSend").props.children).toBe("true");
  });

  it("coalesces incoming toasts, throttles sound, and ignores blocked users", async () => {
    mockBlocked = [{ userId: "u9", name: "Blocked" }];
    await render(
      <ProstProvider>
        <Consumer />
      </ProstProvider>,
    );

    const now = Date.now();
    // Blocked sender ignored
    await act(async () => {
      broadcastHandler?.({
        payload: { senderId: "u9", senderName: "Blocked", sentAt: now },
      });
    });
    expect(screen.getByTestId("banner").props.children).toBe("");
    expect(mockPlayClink).not.toHaveBeenCalled();

    // Two valid senders within 3s coalesce with only one clink
    await act(async () => {
      broadcastHandler?.({
        payload: { senderId: "u2", senderName: "Bob", sentAt: now },
      });
    });
    expect(screen.getByTestId("banner").props.children).toBe(
      "Bob raised a glass — Prost!",
    );
    expect(screen.getByTestId("canBack").props.children).toBe("true");
    expect(mockPlayClink).toHaveBeenCalledTimes(1);

    await act(async () => {
      jest.advanceTimersByTime(1000);
      broadcastHandler?.({
        payload: { senderId: "u3", senderName: "Cleo", sentAt: now + 1000 },
      });
    });
    expect(screen.getByTestId("banner").props.children).toBe(
      "Bob & Cleo raised a glass — Prost!",
    );
    expect(mockPlayClink).toHaveBeenCalledTimes(1);
  });
});
