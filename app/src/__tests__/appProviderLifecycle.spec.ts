import { supabase } from "@/services/supabase";
import {
  bootstrapAppProvider,
  subscribeEventMemberships,
  subscribeOwnMemberships,
  subscribeUsersAndEvents,
} from "@/providers/appProviderLifecycle";
import { clearStoredUser, readStoredUser } from "@/providers/appProviderUtils";

jest.mock("@/providers/appProviderUtils", () => ({
  readStoredUser: jest.fn(),
  clearStoredUser: jest.fn(),
}));

jest.mock("@/utils/logger", () => ({
  reportError: jest.fn(),
}));

/** Realtime channel double; `goLive` is the server reporting changes from now on. */
const createChannel = (channelName: string) => {
  const system: ((message: any) => void)[] = [];
  const channel: any = {
    channelName,
    on: (type: string, _filter: any, listener: (message: any) => void) => {
      if (type === "system") system.push(listener);
      return channel;
    },
    subscribe: () => channel,
    goLive: () =>
      system.forEach((listener) =>
        listener({ extension: "postgres_changes", status: "ok" }),
      ),
  };
  return channel;
};

describe("appProviderLifecycle", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  test("bootstrapAppProvider restores user and refreshes data", async () => {
    (readStoredUser as jest.Mock).mockResolvedValue(
      JSON.stringify({ id: "u1", name: "Test" }),
    );

    const setCurrentUserState = jest.fn();
    const refreshUsers = jest.fn().mockResolvedValue(undefined);
    const fetchActiveEvent = jest.fn().mockResolvedValue(undefined);
    const setLoading = jest.fn();

    await bootstrapAppProvider({
      setCurrentUserState,
      refreshUsers,
      fetchActiveEvent,
      setLoading,
    });

    expect(setCurrentUserState).toHaveBeenCalledWith({
      id: "u1",
      name: "Test",
    });
    expect(refreshUsers).toHaveBeenCalled();
    expect(fetchActiveEvent).toHaveBeenCalled();
    expect(setLoading).toHaveBeenCalledWith(false);
  });

  test("bootstrapAppProvider clears invalid stored user payload", async () => {
    (readStoredUser as jest.Mock).mockResolvedValue("not-json");

    await bootstrapAppProvider({
      setCurrentUserState: jest.fn(),
      refreshUsers: jest.fn().mockResolvedValue(undefined),
      fetchActiveEvent: jest.fn().mockResolvedValue(undefined),
      setLoading: jest.fn(),
    });

    expect(clearStoredUser).toHaveBeenCalled();
  });

  test("subscribeUsersAndEvents cleans up channels", () => {
    const channelSpy = jest.spyOn(supabase, "channel");
    const removeSpy = jest
      .spyOn(supabase, "removeChannel")
      .mockResolvedValue("ok" as any);

    channelSpy.mockImplementation(
      (name: string) =>
        createChannel(name) as any,
    );

    const cleanup = subscribeUsersAndEvents(jest.fn(), jest.fn());
    cleanup();

    expect(channelSpy).toHaveBeenCalledWith("app_users");
    expect(channelSpy).toHaveBeenCalledWith("app_events");
    expect(removeSpy).toHaveBeenCalledTimes(2);
  });

  test("subscribeEventMemberships cleans up channel", () => {
    const channelSpy = jest.spyOn(supabase, "channel");
    const removeSpy = jest
      .spyOn(supabase, "removeChannel")
      .mockResolvedValue("ok" as any);

    channelSpy.mockImplementation(
      (name: string) =>
        createChannel(name) as any,
    );

    const cleanup = subscribeEventMemberships("event-1", jest.fn(), jest.fn());
    cleanup();

    expect(channelSpy).toHaveBeenCalledWith("event_memberships_event-1");
    expect(removeSpy).toHaveBeenCalledTimes(1);
  });

  // What changed between loading and this moment is not reported.
  test("catches up as soon as each channel reports changes", () => {
    const channels: Record<string, any> = {};
    jest
      .spyOn(supabase, "channel")
      .mockImplementation(
        (name: string) => (channels[name] = createChannel(name)),
      );
    const event = jest.fn(async () => undefined);
    const members = jest.fn(async () => undefined);
    const access = jest.fn(async () => undefined);
    const own = jest.fn(async () => undefined);
    subscribeUsersAndEvents(jest.fn(), event);
    subscribeEventMemberships("e1", members, access);
    subscribeOwnMemberships("u1", own);
    const all = [event, members, access, own];
    all.forEach((refresh) => expect(refresh).not.toHaveBeenCalled());

    channels.app_events.goLive();
    channels.event_memberships_e1.goLive();
    channels.own_memberships_u1.goLive();
    all.forEach((refresh) => expect(refresh).toHaveBeenCalledTimes(1));
  });

  test("subscribeOwnMemberships follows the memberships of one profile", () => {
    let filter: any;
    let fire: () => void = () => undefined;
    const channel: any = {
      on: (type: string, options: any, listener: () => void) => {
        if (type === "system") return channel;
        filter = options;
        fire = listener;
        return channel;
      },
      subscribe: () => channel,
    };
    const channelSpy = jest.spyOn(supabase, "channel").mockReturnValue(channel);
    const removeSpy = jest
      .spyOn(supabase, "removeChannel")
      .mockResolvedValue("ok" as any);
    const onChange = jest.fn(async () => undefined);

    const cleanup = subscribeOwnMemberships("u1", onChange);
    expect(channelSpy).toHaveBeenCalledWith("own_memberships_u1");
    expect(filter).toMatchObject({
      event: "*",
      table: "event_memberships",
      filter: "user_id=eq.u1",
    });
    fire();
    expect(onChange).toHaveBeenCalledTimes(1);
    cleanup();
    expect(removeSpy).toHaveBeenCalledWith(channel);
  });
});
