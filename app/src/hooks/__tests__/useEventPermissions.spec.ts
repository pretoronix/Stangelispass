import { renderHook } from "@testing-library/react-native";
import {
  useEventPermissions,
  useHasEventAdminRights,
} from "@/hooks/useEventPermissions";

const mockUseEventMembership = jest.fn();

jest.mock("@/hooks/useEventsQuery", () => ({
  useEventMembership: (...args: any[]) => mockUseEventMembership(...args),
}));

describe("useEventPermissions", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("returns default permissions when eventId or userId missing", async () => {
    mockUseEventMembership.mockReturnValue({ data: null, isLoading: false });

    const { result } = await renderHook(() =>
      useEventPermissions(null, "u1", false),
    );
    expect(result.current.role).toBeNull();
    expect(result.current.missingTable).toBe(false);
    expect(result.current.permissions.canManageEvent).toBe(false);

    const { result: result2 } = await renderHook(() =>
      useEventPermissions("e1", undefined, true),
    );
    expect(result2.current.permissions.canManageEvent).toBe(true);
  });

  it("computes permissions from active membership role", async () => {
    mockUseEventMembership.mockReturnValue({
      data: {
        membership: { role: "admin", status: "active" },
        missingTable: false,
      },
      isLoading: false,
    });

    const { result } = await renderHook(() =>
      useEventPermissions("e1", "u1", false),
    );
    expect(result.current.role).toBe("admin");
    expect(result.current.permissions.canManageEvent).toBe(true);
  });

  it("ignores role when membership status is not active", async () => {
    mockUseEventMembership.mockReturnValue({
      data: {
        membership: { role: "admin", status: "removed" },
        missingTable: false,
      },
      isLoading: false,
    });

    const { result } = await renderHook(() =>
      useEventPermissions("e1", "u1", false),
    );
    expect(result.current.role).toBeNull();
    expect(result.current.permissions.canManageEvent).toBe(false);
  });

  it("handles missing membership table by using role+global admin fallback", async () => {
    mockUseEventMembership.mockReturnValue({
      data: { membership: { role: null }, missingTable: true },
      isLoading: false,
    });

    const { result } = await renderHook(() =>
      useEventPermissions("e1", "u1", true),
    );
    expect(result.current.missingTable).toBe(true);
    expect(result.current.permissions.canManageLogs).toBe(true);
  });
});

describe("useHasEventAdminRights", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("returns true when permissions include admin rights", async () => {
    mockUseEventMembership.mockReturnValue({
      data: {
        membership: { role: "member", status: "active" },
        missingTable: false,
      },
      isLoading: false,
    });
    const { result } = await renderHook(() =>
      useHasEventAdminRights("e1", "u1", true),
    );
    expect(result.current).toBe(true);
  });

  it("returns false when not admin and no event role privileges", async () => {
    mockUseEventMembership.mockReturnValue({
      data: {
        membership: { role: "member", status: "active" },
        missingTable: false,
      },
      isLoading: false,
    });
    const { result } = await renderHook(() =>
      useHasEventAdminRights("e1", "u1", false),
    );
    expect(result.current).toBe(false);
  });
});
