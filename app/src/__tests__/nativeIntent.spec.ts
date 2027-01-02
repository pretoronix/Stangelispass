import { act, renderHook } from "@testing-library/react-native";
import { redirectSystemPath } from "@/app/+native-intent";
import { buildInviteLink } from "@/utils/inviteLink";
import { setPendingInvite, usePendingInvite } from "@/utils/pendingInvite";

const LINK = buildInviteLink("22222222-2222-4222-8222-222222222222");

describe("links that open the app", () => {
  beforeEach(() => setPendingInvite(null));

  it("opens Home for an invitation and keeps it until Home is ready", async () => {
    expect(redirectSystemPath({ path: LINK, initial: true })).toBe("/");
    const { result } = await renderHook(() => usePendingInvite());
    expect(result.current).toBe(LINK);
  });

  it("tells Home when one arrives while the app is open", async () => {
    const { result } = await renderHook(() => usePendingInvite());
    expect(result.current).toBeNull();
    await act(async () => {
      redirectSystemPath({ path: LINK, initial: false });
    });
    expect(result.current).toBe(LINK);
    await act(async () => setPendingInvite(null));
    expect(result.current).toBeNull();
  });

  it("opens Home for an invitation without a readable round", async () => {
    const damaged = LINK.slice(0, -5);
    expect(redirectSystemPath({ path: damaged, initial: true })).toBe("/");
    const { result } = await renderHook(() => usePendingInvite());
    expect(result.current).toBeNull();
  });

  it.each(["stangelispass://settings", "/", "/ranking"])(
    "leaves %s as it is",
    (path) => {
      expect(redirectSystemPath({ path, initial: true })).toBe(path);
    },
  );
});
