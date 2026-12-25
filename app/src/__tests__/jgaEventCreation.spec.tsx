import React from "react";
import { Alert } from "react-native";
import { act, renderHook, waitFor } from "@testing-library/react-native";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useEventManagement } from "@/hooks/settings/useEventManagement";
import { useHomeActions } from "@/hooks/home/useHomeActions";

jest.mock("@/services/supabase", () => ({
  resetEventData: jest.fn(),
  upsertEventMemberRole: jest.fn(),
  removeEventMember: jest.fn(),
}));
jest.mock("@/services/events", () => ({
  closeEventInSupabase: jest.fn(),
}));
jest.mock("@/services/iap", () => ({
  getNoEventCreditsMessage: () => "No pass",
  isIapAvailable: () => false,
}));
jest.mock("@/utils/logger", () => ({
  reportError: jest.fn(),
}));

const alertSpy = jest.spyOn(Alert, "alert").mockImplementation(() => {});

const createWrapper = () => {
  const client = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
      mutations: { retry: false },
    },
  });
  const QueryWrapper = ({ children }: { children: React.ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  return QueryWrapper;
};

beforeEach(() => {
  jest.clearAllMocks();
});

describe("useEventManagement JGA presets", () => {
  const setup = async (overrides: Record<string, unknown> = {}) => {
    const startEvent = jest.fn(async () => undefined);
    const props = {
      currentUser: { id: "u1", name: "Alice", is_admin: true } as any,
      isAdmin: true,
      startEvent,
      activeEvent: null,
      eventPermissions: {
        canManageEvent: true,
        canManageMembers: true,
        canCloseEvent: true,
      },
      eventMembers: [],
      refreshEventMembers: jest.fn(async () => undefined),
      users: [],
      ...overrides,
    };
    const { result } = await renderHook(() => useEventManagement(props), {
      wrapper: createWrapper(),
    });
    return { props, result };
  };

  it("auto-fills name, drink mode, accent theme, and default price on template selection", async () => {
    const { props, result } = await setup();

    await act(() => {
      result.current.handleSelectEventTemplate("bride");
    });

    expect(result.current.newEventTemplate).toBe("bride");
    expect(result.current.newEventDrinkMode).toBe("prosecco");
    expect(result.current.newEventAccentTheme).toBe("rose_gold");
    expect(result.current.newEventName).toBe("Bachelorette Party");
    expect(result.current.newEventBeerPrice).toBe("8.00");

    // Switching to another template updates auto-filled name and default price
    await act(() => {
      result.current.handleSelectEventTemplate("couple");
    });
    expect(result.current.newEventName).toBe("Wedding Bash");
    expect(result.current.newEventDrinkMode).toBe("all_drinks");
    expect(result.current.newEventAccentTheme).toBe("midnight_gold");
    expect(result.current.newEventBeerPrice).toBe("6.00");

    // Switching drink mode updates default price
    await act(() => {
      result.current.handleSelectDrinkMode("cocktails");
    });
    expect(result.current.newEventBeerPrice).toBe("14.00");

    await act(async () => {
      await result.current.handleStartEvent();
    });

    expect(props.startEvent).toHaveBeenCalledWith(
      "Wedding Bash",
      "day",
      14,
      undefined,
      {
        eventTemplate: "couple",
        drinkMode: "cocktails",
        accentTheme: "midnight_gold",
      },
    );
    // Resets presets after successful start
    expect(result.current.newEventTemplate).toBe("classic");
    expect(result.current.newEventDrinkMode).toBe("beer");
    expect(result.current.newEventAccentTheme).toBe("amber");
    expect(result.current.newEventBeerPrice).toBe("5.00");
    expect(alertSpy).toHaveBeenCalledWith(
      "Event Started",
      "A new event is now active.",
    );
  });

  it("preserves custom event name and custom price when changing templates", async () => {
    const { result } = await setup();

    await act(() => {
      result.current.setNewEventName("Lukas's Epic JGA");
      result.current.setNewEventBeerPrice("7.50");
    });

    await act(() => {
      result.current.handleSelectEventTemplate("groom");
    });

    expect(result.current.newEventName).toBe("Lukas's Epic JGA");
    expect(result.current.newEventBeerPrice).toBe("7.50");
    expect(result.current.newEventTemplate).toBe("groom");
    expect(result.current.newEventAccentTheme).toBe("midnight_gold");
  });

  it("reverts auto-filled name to Night Out when switching back to classic, and keeps empty name empty", async () => {
    const { result } = await setup();

    // Empty stays empty when selecting classic directly
    await act(() => {
      result.current.handleSelectEventTemplate("classic");
    });
    expect(result.current.newEventName).toBe("");

    // Auto-filled name becomes Night Out when returning to classic
    await act(() => {
      result.current.handleSelectEventTemplate("groom");
    });
    expect(result.current.newEventName).toBe("Bachelor Party");

    await act(() => {
      result.current.handleSelectEventTemplate("classic");
    });
    expect(result.current.newEventName).toBe("Night Out");
  });
});

describe("useHomeActions JGA options", () => {
  it("forwards JGA template name and options through startRound and paywall retry", async () => {
    const startEvent = jest
      .fn()
      .mockRejectedValueOnce(new Error("NO_EVENT_CREDITS"))
      .mockResolvedValueOnce(undefined);
    const openPricePrompt = jest.fn();
    const showPassRequired = jest.fn();

    const { result } = await renderHook(() =>
      useHomeActions({
        currentUser: { id: "u1" },
        activeEvent: null,
        eventPermissions: { canManageEvent: true },
        startEvent,
        eventActions: { openNamePrompt: jest.fn(), openPricePrompt },
        beerCounts: [],
        selectRandomPayer: jest.fn(),
        showAdminRequired: jest.fn(),
        showNoActiveRound: jest.fn(),
        showPassRequired,
      }),
    );

    result.current.handleStartRound();
    const submit = openPricePrompt.mock.calls[0][0];

    const options = {
      eventTemplate: "bride" as const,
      drinkMode: "prosecco" as const,
      accentTheme: "rose_gold" as const,
    };

    await expect(submit(8, options)).resolves.toBe(true);
    expect(startEvent).toHaveBeenCalledWith(
      "Bachelorette Party",
      "day",
      8,
      undefined,
      options,
    );

    // Trigger paywall retry and ensure template + options are preserved
    const retry = showPassRequired.mock.calls[0][0] as () => void;
    retry();
    await waitFor(() => expect(startEvent).toHaveBeenCalledTimes(2));
    expect(startEvent).toHaveBeenLastCalledWith(
      "Bachelorette Party",
      "day",
      8,
      undefined,
      options,
    );
  });
});
