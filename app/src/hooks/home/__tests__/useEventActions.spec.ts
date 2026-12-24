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

  beforeEach(() => {
    jest.clearAllMocks();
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

  it("starts a round for a new profile without admin rights", async () => {
    const guest = { id: "u2", name: "Newcomer", is_admin: false };
    (addUser as jest.Mock).mockResolvedValueOnce(guest);
    const startEvent = jest.fn().mockResolvedValue(undefined);
    const { result } = await renderHook(() =>
      useEventActions(jest.fn(), startEvent, jest.fn()),
    );

    await act(() => {
      result.current.openNamePrompt("start_round");
      result.current.setStartRoundName("Newcomer");
    });
    await act(async () => {
      await result.current.submitNamePrompt();
    });

    expect(addUser).toHaveBeenCalledWith("Newcomer");
    expect(startEvent).toHaveBeenCalledWith("Night Out", "day", 5, guest);
    expect(alertSpy).not.toHaveBeenCalled();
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
});
