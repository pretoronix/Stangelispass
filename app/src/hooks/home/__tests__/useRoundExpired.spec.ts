import { act, renderHook } from "@testing-library/react-native";
import { useRoundExpired } from "@/hooks/home/useRoundExpired";

const NOW = Date.parse("2026-12-28T20:00:00Z");
const inMs = (ms: number) => ({ expires_at: new Date(NOW + ms).toISOString() });
const HOUR = 3_600_000;

describe("useRoundExpired", () => {
  beforeEach(() => jest.useFakeTimers({ now: NOW }));
  afterEach(() => jest.useRealTimers());

  it("turns true by itself when the time is over", async () => {
    const { result } = await renderHook(() => useRoundExpired(inMs(HOUR)));
    expect(result.current).toBe(false);
    await act(async () => jest.advanceTimersByTime(HOUR - 1));
    expect(result.current).toBe(false);
    await act(async () => jest.advanceTimersByTime(1));
    expect(result.current).toBe(true);
  });

  it("follows a round that ends earlier", async () => {
    const { result, rerender } = await renderHook(useRoundExpired, { initialProps: inMs(HOUR) });
    await rerender(inMs(1000));
    await act(async () => jest.advanceTimersByTime(1000));
    expect(result.current).toBe(true);
  });

  it("waits longer than a timer can count (24.8 days)", async () => {
    const { result } = await renderHook(() => useRoundExpired(inMs(30 * 24 * HOUR)));
    await act(async () => jest.advanceTimersByTime(29 * 24 * HOUR));
    expect(result.current).toBe(false);
    await act(async () => jest.advanceTimersByTime(24 * HOUR));
    expect(result.current).toBe(true);
  });

  it.each([[null], [{ expires_at: null }], [{ expires_at: "nonsense" }]])(
    "never expires without a valid end: %p",
    async (round) => {
      const { result } = await renderHook(() => useRoundExpired(round));
      await act(async () => jest.advanceTimersByTime(24 * HOUR));
      expect(result.current).toBe(false);
    },
  );
});
