import { act, renderHook } from "@testing-library/react-native";
import { Alert } from "react-native";
import { useExtendRound } from "@/hooks/home/useExtendRound";
import { extendRoundInSupabase } from "@/services/events/lifecycle";
import { reportError } from "@/utils/logger";

jest.mock("@/services/events/lifecycle", () => ({
  extendRoundInSupabase: jest.fn(),
}));
jest.mock("@/utils/logger", () => ({ reportError: jest.fn() }));

const HOUR = 3600_000;
const extendRound = extendRoundInSupabase as jest.Mock;

describe("useExtendRound", () => {
  const alertSpy = jest.spyOn(Alert, "alert").mockImplementation(() => {});
  const onExtended = jest.fn(async () => undefined);
  // Sunday 18:30 on this phone
  const now = new Date(2027, 0, 3, 18, 30).getTime();
  const round = {
    id: "e1",
    name: "Ski Trip",
    pass_type: "day",
    expires_at: new Date(now).toISOString(),
  } as any;

  beforeEach(() => {
    jest.clearAllMocks();
    extendRound.mockResolvedValue(true);
    jest.spyOn(Date, "now").mockReturnValue(now - HOUR);
  });
  afterEach(() => (Date.now as jest.Mock).mockRestore());

  const setup = async (event: any = round, canCloseEvent = true) =>
    (
      await renderHook(() =>
        useExtendRound({ activeEvent: event, canCloseEvent, onExtended }),
      )
    ).result.current;
  const confirm = async () => {
    (await setup())?.();
    const buttons = alertSpy.mock.calls[0]?.[2] as any[];
    await act(async () => buttons.find((b) => b.text === "Extend").onPress());
  };

  it("offers nothing to members or for a round that cannot be extended", async () => {
    expect(await setup(round, false)).toBeUndefined();
    expect(await setup({ ...round, pass_type: "week" })).toBeUndefined();
    expect(await setup(null)).toBeUndefined();
  });

  it("says first until when the round goes on and that it is free", async () => {
    (await setup())?.();
    const [title, message] = alertSpy.mock.calls[0] ?? [];
    expect(title).toBe("Extend Round?");
    expect(message).toMatch(/^"Ski Trip" goes on until Tuesday.*5 January.*18:30/);
    expect(message).toMatch(/no extra pass/);
    expect(extendRound).not.toHaveBeenCalled();
  });

  it("extends it and loads it again", async () => {
    await confirm();
    expect(extendRound).toHaveBeenCalledWith("e1");
    expect(onExtended).toHaveBeenCalledTimes(1);
    expect(alertSpy).toHaveBeenCalledTimes(1);
  });

  it("explains when it was too late, and loads the current state", async () => {
    extendRound.mockResolvedValue(false);
    await confirm();
    expect(alertSpy).toHaveBeenLastCalledWith(
      "Not Extended",
      "This round has ended or its 3 days are over.",
    );
    expect(onExtended).toHaveBeenCalledTimes(1);
  });

  it("says so when the server cannot be reached", async () => {
    extendRound.mockRejectedValue({ message: "Network request failed" });
    await confirm();
    expect(alertSpy).toHaveBeenLastCalledWith(
      "Error",
      "Could not extend the round. Please check your connection and try again.",
    );
    expect(reportError).toHaveBeenCalledWith(
      expect.any(Error),
      expect.objectContaining({ metadata: { cause: "Network request failed" } }),
    );
    expect(onExtended).not.toHaveBeenCalled();
  });
});
