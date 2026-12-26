import { renderHook, act } from "@testing-library/react-native";
import { useAuthBootstrap } from "@/hooks/useAuthBootstrap";

/**
 * App start: ensure the anonymous session, then claim the profile that was
 * already selected on this device (legacy installs created it before
 * anonymous sign-ins existed, so it has no owner yet).
 */
const mockStart = jest.fn();
const mockStop = jest.fn();
const mockClaim = jest.fn();

jest.mock("@/services/authSession", () => ({
  startAuthSessionBootstrap: (...args: any[]) => mockStart(...args),
}));

jest.mock("@/services/profileOwnership", () => ({
  claimProfile: (...args: any[]) => mockClaim(...args),
}));

let onReady: ((userId: string) => void) | undefined;

beforeEach(() => {
  jest.clearAllMocks();
  onReady = undefined;
  mockStart.mockImplementation((opts: any) => {
    onReady = opts?.onReady;
    return mockStop;
  });
  mockClaim.mockResolvedValue({ ok: true });
});

describe("useAuthBootstrap", () => {
  test("starts the session bootstrap once and stops it on unmount", async () => {
    const { unmount, rerender } = await renderHook(
      ({ id }: { id: string | null }) => useAuthBootstrap(id),
      { initialProps: { id: null } },
    );
    await rerender({ id: null });

    expect(mockStart).toHaveBeenCalledTimes(1);
    await unmount();
    expect(mockStop).toHaveBeenCalled();
  });

  test("claims the stored profile once the session is ready", async () => {
    await renderHook(() => useAuthBootstrap("p1"));
    expect(mockClaim).not.toHaveBeenCalled();

    await act(async () => {
      onReady?.("anon-1");
    });

    expect(mockClaim).toHaveBeenCalledWith("p1");
  });

  test("does not claim anything without a selected profile", async () => {
    await renderHook(() => useAuthBootstrap(null));

    await act(async () => {
      onReady?.("anon-1");
    });

    expect(mockClaim).not.toHaveBeenCalled();
  });

  test("tries again at once when the connection is back, not after the session", async () => {
    const { rerender } = await renderHook(
      ({ online }: { online: boolean }) => useAuthBootstrap("p1", online),
      { initialProps: { online: false } },
    );
    await rerender({ online: true });
    expect(mockStart).toHaveBeenCalledTimes(2);
    expect(mockStop).toHaveBeenCalledTimes(1);

    await act(async () => onReady?.("anon-1"));
    await rerender({ online: false });
    await rerender({ online: true });
    expect(mockStart).toHaveBeenCalledTimes(2);
  });
});
