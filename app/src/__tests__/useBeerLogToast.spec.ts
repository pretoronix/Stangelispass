import { renderHook, act } from "@testing-library/react-native";
import { useBeerLogToast } from "@/hooks/useBeerLogToast";

let mockOnCallback: ((payload: any) => void) | null = null;

jest.mock("@/services/supabase", () => {
  const actual = jest.requireActual("@/services/supabase");
  const mockRemoveChannel = jest.fn();
  const mockSubscribe = jest.fn(() => ({}));
  let mockOn: jest.Mock;
  mockOn = jest.fn((_event: any, _filter: any, callback: any) => {
    mockOnCallback = callback;
    return { on: mockOn, subscribe: mockSubscribe };
  });
  const mockChannel = jest.fn(() => ({ on: mockOn, subscribe: mockSubscribe }));
  return {
    ...actual,
    isSupabaseConfigured: true,
    supabase: {
      channel: mockChannel,
      removeChannel: mockRemoveChannel,
    },
  };
});

jest.mock("@/utils/logger", () => ({
  reportError: jest.fn(),
}));

describe("useBeerLogToast", () => {
  beforeEach(() => {
    jest.useFakeTimers();
    mockOnCallback = null;
  });

  afterEach(() => {
    jest.runOnlyPendingTimers();
    jest.useRealTimers();
  });

  it("shows toast when current user gets a beer log", async () => {
    const { result } = await renderHook(() => useBeerLogToast("u1", "e1"));

    await act(() => {
      mockOnCallback?.({ new: { id: "b1", user_id: "u1", event_id: "e1" } });
    });

    expect(result.current.visible).toBe(true);
    expect(result.current.message).toBe("Beer logged!");

    await act(() => {
      jest.advanceTimersByTime(2500);
    });

    expect(result.current.visible).toBe(false);
  });

  it.each([
    [undefined, "Beer logged!"],
    ["beer", "Beer logged!"],
    ["prosecco", "Drink logged!"],
    ["cocktails", "Cocktail logged!"],
  ])("names the drink of the round (%s)", async (drinkMode, message) => {
    const { result } = await renderHook(() =>
      useBeerLogToast("u1", "e1", drinkMode),
    );
    await act(() => {
      mockOnCallback?.({ new: { id: "b1", user_id: "u1", event_id: "e1" } });
    });
    expect(result.current).toEqual({ visible: true, message });
  });

  it("ignores beer logs for other users", async () => {
    const { result } = await renderHook(() => useBeerLogToast("u1", "e1"));

    await act(() => {
      mockOnCallback?.({ new: { id: "b2", user_id: "u2", event_id: "e1" } });
    });

    expect(result.current.visible).toBe(false);
  });

  it("does nothing without required ids", async () => {
    await renderHook(() => useBeerLogToast(null, "e1"));
    await renderHook(() => useBeerLogToast("u1", null));
    expect(mockOnCallback).toBeNull();
  });
});
