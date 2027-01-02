import { renderHook, act, waitFor } from "@testing-library/react-native";
import { Alert } from "react-native";
import { useEventActions } from "@/hooks/home/useEventActions";
import { addUser, joinEvent } from "@/services/supabase";
import { reportError } from "@/utils/logger";

jest.mock("@/services/supabase", () => ({
  addUser: jest.fn(),
  joinEvent: jest.fn(),
}));

describe("useEventActions", () => {
  const alertSpy = jest.spyOn(Alert, "alert").mockImplementation(() => {});

  const THURSDAY = 4;
  const FRIDAY = 5;
  const weekday = jest.spyOn(Date.prototype, "getDay");
  afterAll(() => weekday.mockRestore());

  beforeEach(() => {
    jest.clearAllMocks();
    weekday.mockReturnValue(THURSDAY);
    (addUser as jest.Mock).mockResolvedValue({
      id: "u1",
      name: "X",
      is_admin: true,
    });
    (joinEvent as jest.Mock).mockResolvedValue({ ok: true });
  });

  it("submits start_round and calls startEvent with validated price", async () => {
    const setCurrentUser = jest.fn();
    const startEvent = jest.fn().mockResolvedValue(undefined);
    const refresh = jest.fn();

    const { result } = await renderHook(() =>
      useEventActions(setCurrentUser, startEvent, refresh),
    );

    await act(() => {
      result.current.openNamePrompt("start_round");
      result.current.setStartRoundName("Alice");
      result.current.setBeerPrice("6.50");
    });

    await act(async () => {
      await result.current.submitNamePrompt();
    });

    expect(setCurrentUser).toHaveBeenCalledWith(
      expect.objectContaining({ id: "u1" }),
    );
    expect(startEvent).toHaveBeenCalledWith(
      "Night Out",
      "day",
      6.5,
      expect.objectContaining({ id: "u1", is_admin: true }),
    );
    expect(refresh).toHaveBeenCalled();
  });

  it("preselects the weekend by the day the prompt is opened", async () => {
    const submit = jest.fn().mockResolvedValue(true);
    const { result } = await renderHook(() =>
      useEventActions(jest.fn(), jest.fn(), jest.fn()),
    );
    await act(() => result.current.openPricePrompt(submit));
    expect(result.current.passType).toBe("day");

    weekday.mockReturnValue(FRIDAY);
    await act(() => result.current.openPricePrompt(submit));
    expect(result.current.passType).toBe("week");
    await act(async () => result.current.submitNamePrompt());
    expect(submit).toHaveBeenLastCalledWith(5, undefined, {
      name: "Night Out",
      passType: "week",
    });

    await act(() => result.current.openNamePrompt("start_round"));
    expect(result.current.passType).toBe("week");
  });

  it("keeps a single event that was chosen on a weekend", async () => {
    weekday.mockReturnValue(FRIDAY);
    const startEvent = jest.fn().mockResolvedValue(undefined);
    const { result } = await renderHook(() =>
      useEventActions(jest.fn(), startEvent, jest.fn()),
    );
    await act(() => result.current.openNamePrompt("start_round"));
    await act(() => {
      result.current.setStartRoundName("Alice");
      result.current.setPassType("day");
    });
    await act(async () => result.current.submitNamePrompt());
    expect(startEvent).toHaveBeenCalledWith(
      "Night Out",
      "day",
      5,
      expect.any(Object),
    );
  });

  it("starts a round for a new profile without admin rights", async () => {
    const guest = { id: "u2", name: "Newcomer", is_admin: false };
    (addUser as jest.Mock).mockResolvedValueOnce(guest);
    const startEvent = jest.fn().mockResolvedValue(undefined);
    const refresh = jest.fn();
    const { result } = await renderHook(() =>
      useEventActions(jest.fn(), startEvent, refresh),
    );

    await act(() => {
      result.current.openNamePrompt("start_round");
      result.current.setStartRoundName("Newcomer");
      result.current.setRoundName("Max's JGA");
      result.current.setPassType("week");
    });
    await act(async () => {
      await result.current.submitNamePrompt();
    });

    expect(addUser).toHaveBeenCalledWith("Newcomer");
    expect(startEvent).toHaveBeenCalledWith("Max's JGA", "week", 5, guest);
    expect(alertSpy).not.toHaveBeenCalled();
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(result.current.showStartRoundPrompt).toBe(false);
  });

  it("shows the joined round before it says so", async () => {
    let loaded = false;
    const refresh = jest.fn(async () => {
      await Promise.resolve();
      loaded = true;
    });
    alertSpy.mockImplementationOnce(() => expect(loaded).toBe(true));
    const { result } = await renderHook(() =>
      useEventActions(jest.fn(), jest.fn(), refresh),
    );
    await act(() => {
      result.current.openNamePrompt("join_event", "My Event", "evt1");
      result.current.setStartRoundName("Bob");
    });
    await act(async () => result.current.submitNamePrompt());
    expect(addUser).toHaveBeenCalledWith("Bob");
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(alertSpy).toHaveBeenCalledWith("Joined!", expect.any(String));
  });

  it("blocks start_round when price is invalid", async () => {
    const setCurrentUser = jest.fn();
    const startEvent = jest.fn().mockResolvedValue(undefined);
    const refresh = jest.fn();

    const { result } = await renderHook(() =>
      useEventActions(setCurrentUser, startEvent, refresh),
    );

    await act(() => {
      result.current.openNamePrompt("start_round");
      result.current.setStartRoundName("Alice");
      result.current.setBeerPrice("0");
    });

    await act(async () => {
      await result.current.submitNamePrompt();
    });

    expect(alertSpy).toHaveBeenCalledWith("Invalid Price", expect.any(String));
    expect(startEvent).not.toHaveBeenCalled();
    // Nothing may be saved yet, or the next try fails as a duplicate.
    expect(addUser).not.toHaveBeenCalled();
    expect(setCurrentUser).not.toHaveBeenCalled();
  });

  it("does not create the profile twice when the start is repeated", async () => {
    const startEvent = jest
      .fn()
      .mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValueOnce(undefined);
    const { result } = await renderHook(() =>
      useEventActions(jest.fn(), startEvent, jest.fn()),
    );
    await act(() => {
      result.current.openNamePrompt("start_round");
      result.current.setStartRoundName("X");
    });
    await act(async () => result.current.submitNamePrompt());
    await act(async () => result.current.submitNamePrompt());
    expect(addUser).toHaveBeenCalledTimes(1);
    expect(startEvent).toHaveBeenCalledTimes(2);
  });

  it("asks a signed-in organizer only for the price", async () => {
    const onSubmit = jest
      .fn()
      .mockResolvedValueOnce(false)
      .mockResolvedValueOnce(true);
    const { result } = await renderHook(() =>
      useEventActions(jest.fn(), jest.fn(), jest.fn()),
    );
    await act(() => result.current.openPricePrompt(onSubmit));
    expect(result.current.asksForName).toBe(false);
    await act(() => result.current.setBeerPrice("5,50"));
    await act(async () => result.current.submitNamePrompt());
    expect(onSubmit).toHaveBeenCalledWith(5.5);
    expect(result.current.showStartRoundPrompt).toBe(true);
    await act(async () => result.current.submitNamePrompt());
    expect(result.current.showStartRoundPrompt).toBe(false);
    expect(addUser).not.toHaveBeenCalled();
  });

  it("passes a price typed with a decimal comma on unchanged", async () => {
    const startEvent = jest.fn().mockResolvedValue(undefined);
    const { result } = await renderHook(() =>
      useEventActions(jest.fn(), startEvent, jest.fn()),
    );

    await act(() => {
      result.current.openNamePrompt("start_round");
      result.current.setStartRoundName("Alice");
      result.current.setBeerPrice("5,50");
    });

    await act(async () => {
      await result.current.submitNamePrompt();
    });

    expect(startEvent).toHaveBeenCalledWith(
      "Night Out",
      "day",
      5.5,
      expect.objectContaining({ id: "u1" }),
    );
  });

  it("submits join_event and calls joinEvent when eventId provided", async () => {
    const setCurrentUser = jest.fn();
    const startEvent = jest.fn().mockResolvedValue(undefined);
    const refresh = jest.fn();

    const { result } = await renderHook(() =>
      useEventActions(setCurrentUser, startEvent, refresh),
    );

    await act(() => {
      result.current.openNamePrompt("join_event", "My Event", "evt1");
      result.current.setStartRoundName("Bob");
    });

    await act(async () => {
      await result.current.submitNamePrompt();
    });

    expect(joinEvent).toHaveBeenCalledWith("evt1", "u1");
    expect(alertSpy).toHaveBeenCalledWith(
      "Joined!",
      expect.stringContaining("My Event"),
    );
    expect(refresh).toHaveBeenCalled();
  });

  it("reports joinEvent errors and alerts instead of pretending Joined!", async () => {
    (joinEvent as jest.Mock).mockRejectedValueOnce("fail");

    const setCurrentUser = jest.fn();
    const startEvent = jest.fn().mockResolvedValue(undefined);
    const refresh = jest.fn();

    const { result } = await renderHook(() =>
      useEventActions(setCurrentUser, startEvent, refresh),
    );

    await act(() => {
      result.current.openNamePrompt("join_event", "My Event", "evt1");
      result.current.setStartRoundName("Bob");
    });

    await act(async () => {
      await result.current.submitNamePrompt();
    });

    expect(reportError).toHaveBeenCalled();
    expect(alertSpy).toHaveBeenCalledWith(
      "Error",
      "Failed to join the round. Please try again.",
    );
    expect(alertSpy).not.toHaveBeenCalledWith("Joined!", expect.anything());
  });

  it("says so when the round one wants to join is over", async () => {
    (joinEvent as jest.Mock).mockRejectedValueOnce({
      code: "P0001",
      message: "round_over",
    });
    const { result } = await renderHook(() =>
      useEventActions(jest.fn(), jest.fn(), jest.fn()),
    );
    await act(() => {
      result.current.openNamePrompt("join_event", "My Event", "evt1");
      result.current.setStartRoundName("Bob");
    });
    await act(async () => result.current.submitNamePrompt());
    expect(alertSpy).toHaveBeenLastCalledWith(
      "Round Over",
      expect.any(String),
    );
  });

  it("routes NO_EVENT_CREDITS to onNoEventCredits callback or fallback alert", async () => {
    const startEvent = jest
      .fn()
      .mockRejectedValue(new Error("NO_EVENT_CREDITS"));
    const onNoEventCredits = jest.fn();
    const { result } = await renderHook(() =>
      useEventActions(jest.fn(), startEvent, jest.fn(), onNoEventCredits),
    );
    await act(() => {
      result.current.openNamePrompt("start_round");
      result.current.setStartRoundName("Alice");
    });
    await act(async () => {
      await result.current.submitNamePrompt();
    });
    expect(onNoEventCredits).toHaveBeenCalledTimes(1);
    expect(result.current.passRequiredInPrompt).toBe(true);

    const { result: fallback } = await renderHook(() =>
      useEventActions(jest.fn(), startEvent, jest.fn()),
    );
    await act(() => {
      fallback.current.openNamePrompt("start_round");
      fallback.current.setStartRoundName("Alice");
    });
    await act(async () => {
      await fallback.current.submitNamePrompt();
    });
    expect(alertSpy).toHaveBeenCalledWith(
      "Event Pass Required",
      expect.any(String),
    );
  });

  it("resets cached createdUser when reopening the prompt", async () => {
    const startEvent = jest
      .fn()
      .mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValueOnce(undefined);
    const { result } = await renderHook(() =>
      useEventActions(jest.fn(), startEvent, jest.fn()),
    );
    await act(() => {
      result.current.openNamePrompt("start_round");
      result.current.setStartRoundName("X");
    });
    await act(async () => result.current.submitNamePrompt());
    // Reopen prompt with the same name -> must create user again rather than reusing stale ref
    await act(() => {
      result.current.openNamePrompt("start_round");
      result.current.setStartRoundName("X");
    });
    await act(async () => result.current.submitNamePrompt());
    expect(addUser).toHaveBeenCalledTimes(2);
  });

  it("does nothing when name is empty", async () => {
    const setCurrentUser = jest.fn();
    const startEvent = jest.fn().mockResolvedValue(undefined);
    const refresh = jest.fn();

    const { result } = await renderHook(() =>
      useEventActions(setCurrentUser, startEvent, refresh),
    );

    await act(() => {
      result.current.openNamePrompt("start_round");
      result.current.setStartRoundName("   ");
    });

    await act(async () => {
      await result.current.submitNamePrompt();
    });

    expect(addUser).not.toHaveBeenCalled();
    await waitFor(() => expect(result.current.promptSubmitting).toBe(false));
  });

  it("applies JGA template presets, updates default price, and forwards options", async () => {
    const startEvent = jest.fn().mockResolvedValue(undefined);
    const { result } = await renderHook(() =>
      useEventActions(jest.fn(), startEvent, jest.fn()),
    );

    await act(() => {
      result.current.openNamePrompt("start_round");
      result.current.setStartRoundName("Sophie");
      result.current.selectEventTemplate("bride");
    });

    expect(result.current.eventTemplate).toBe("bride");
    expect(result.current.drinkMode).toBe("prosecco");
    expect(result.current.accentTheme).toBe("rose_gold");
    expect(result.current.beerPrice).toBe("8.00");

    await act(() => {
      result.current.selectDrinkMode("cocktails");
    });
    expect(result.current.beerPrice).toBe("14.00");

    await act(async () => {
      await result.current.submitNamePrompt();
    });

    expect(startEvent).toHaveBeenCalledWith(
      "Bachelorette Party",
      "day",
      14,
      expect.objectContaining({ id: "u1" }),
      {
        eventTemplate: "bride",
        drinkMode: "cocktails",
        accentTheme: "rose_gold",
      },
    );
    // Resets back to defaults after successful start
    expect(result.current.eventTemplate).toBe("classic");
    expect(result.current.drinkMode).toBe("beer");
    expect(result.current.accentTheme).toBe("amber");
  });

  it("passes custom options to priceSubmit without overwriting custom price", async () => {
    const onSubmit = jest.fn().mockResolvedValue(true);
    const { result } = await renderHook(() =>
      useEventActions(jest.fn(), jest.fn(), jest.fn()),
    );

    await act(() => result.current.openPricePrompt(onSubmit));
    await act(() => result.current.setBeerPrice("9.50"));
    await act(() => result.current.selectEventTemplate("couple"));

    // Custom price is preserved when switching templates
    expect(result.current.beerPrice).toBe("9.50");
    expect(result.current.drinkMode).toBe("all_drinks");
    expect(result.current.accentTheme).toBe("midnight_gold");

    await act(async () => {
      await result.current.submitNamePrompt();
    });

    expect(onSubmit).toHaveBeenCalledWith(9.5, {
      eventTemplate: "couple",
      drinkMode: "all_drinks",
      accentTheme: "midnight_gold",
    });
    expect(result.current.showStartRoundPrompt).toBe(false);
  });
});
