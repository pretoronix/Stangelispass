import { act, renderHook } from "@testing-library/react-native";
import { Alert } from "react-native";
import { useInviteLink } from "@/hooks/home/useInviteLink";
import { buildInviteLink } from "@/utils/inviteLink";
import { setPendingInvite } from "@/utils/pendingInvite";

const ROUND = "22222222-2222-4222-8222-222222222222";
const LINK = buildInviteLink(ROUND);

describe("useInviteLink", () => {
  const alertSpy = jest.spyOn(Alert, "alert").mockImplementation(() => {});
  const onJoin = jest.fn();
  const base = {
    ready: true,
    currentUser: { id: "u1" },
    activeEvent: null as { id: string; name: string } | null,
    onJoin,
  };
  const setup = (overrides: Partial<Parameters<typeof useInviteLink>[0]> = {}) =>
    renderHook(useInviteLink, { initialProps: { ...base, ...overrides } });
  const press = (text: string) => {
    const buttons = alertSpy.mock.calls.at(-1)?.[2] as any[];
    buttons.find((b) => b.text === text).onPress?.();
  };

  beforeEach(() => {
    jest.clearAllMocks();
    setPendingInvite(null);
  });

  it("does nothing without an invitation", async () => {
    await setup();
    expect(alertSpy).not.toHaveBeenCalled();
    expect(onJoin).not.toHaveBeenCalled();
  });

  it("waits for the profile, asks once and joins", async () => {
    setPendingInvite(LINK);
    const { rerender } = await setup({ ready: false, currentUser: null });
    expect(alertSpy).not.toHaveBeenCalled();
    expect(onJoin).not.toHaveBeenCalled();

    await rerender(base);
    await rerender({ ...base });
    expect(alertSpy).toHaveBeenCalledTimes(1);
    expect(alertSpy).toHaveBeenCalledWith(
      "Join Round?",
      "You were invited to a round. Its members will see your name and your drinks in it.",
      expect.any(Array),
    );
    expect(onJoin).not.toHaveBeenCalled();
    press("Join");
    expect(onJoin).toHaveBeenCalledWith(LINK);
  });

  it("joins nothing when cancelled, and asks again for the next scan", async () => {
    await setup();
    await act(async () => setPendingInvite(LINK));
    press("Cancel");
    expect(onJoin).not.toHaveBeenCalled();
    await act(async () => setPendingInvite(LINK));
    expect(alertSpy).toHaveBeenCalledTimes(2);
  });

  it("says what happens to the round one is in", async () => {
    setPendingInvite(LINK);
    await setup({ activeEvent: { id: "e9", name: "Ski Trip" } });
    expect(alertSpy.mock.calls[0]?.[1]).toContain(
      '"Ski Trip" goes on, but you see the new round from now on.',
    );
  });

  it("names no round for the offline placeholder", async () => {
    setPendingInvite(LINK);
    await setup({ activeEvent: { id: "local", name: "Offline" } });
    expect(alertSpy.mock.calls[0]?.[1]).not.toContain("Offline");
  });

  it("asks nothing when one is in that round already", async () => {
    setPendingInvite(LINK);
    await setup({ activeEvent: { id: ROUND, name: "Ski Trip" } });
    expect(alertSpy).not.toHaveBeenCalled();
    expect(onJoin).not.toHaveBeenCalled();
  });

  it("goes on at once without a profile: the name is asked next", async () => {
    setPendingInvite(LINK);
    await setup({ currentUser: null });
    expect(alertSpy).not.toHaveBeenCalled();
    expect(onJoin).toHaveBeenCalledWith(LINK);
  });
});
